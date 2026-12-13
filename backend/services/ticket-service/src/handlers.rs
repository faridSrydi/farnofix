use std::sync::Arc;

use axum::{
    extract::{Path, Query, State},
    response::IntoResponse,
    Json,
};
use farnovix_common::{
    auth::{AuthUser, OptionalAuthUser, Role},
    error::{AppError, AppResult},
    messaging::{routing, EventEnvelope, Publisher},
    response::{created, ok},
};
use serde::Deserialize;
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use crate::models::{
    parse_scan_input, sign_qr, CheckinReportRow, IssueInvitationRequest, ParsedScanInput,
    ScanLogDto, ScanTicketRequest, TicketDto, TicketWithQrDto,
};

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub qr_secret: String,
    pub publisher: Arc<Publisher>,
}

const TICKET_COLS: &str = "id, ticket_code, order_code, booking_id, owner_user_id, organizer_id,
    event_id, ticket_category_id, ticket_name, is_invitation, buyer_email, attendee_name,
    attendee_email, qr_signature, payment_status, checked_in, checked_in_at, created_at";

pub async fn health_ready(State(state): State<AppState>) -> AppResult<impl IntoResponse> {
    sqlx::query_scalar::<_, i32>("SELECT 1")
        .fetch_one(&state.pool)
        .await
        .map_err(|_| AppError::service_unavailable("ticket_db tidak tersedia"))?;
    Ok(ok(json!({ "service": "ticket-service", "db": "ok" })))
}

// -----------------------------------------------------------------------------
// Customer My Tickets & Guest Lookup (with Anti-IDOR Protection)
// -----------------------------------------------------------------------------

pub async fn list_my_tickets(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> AppResult<impl IntoResponse> {
    let sql = format!(
        "SELECT {TICKET_COLS}
           FROM tickets
          WHERE owner_user_id = $1 OR LOWER(buyer_email) = LOWER($2)
          ORDER BY created_at DESC"
    );
    let rows: Vec<TicketDto> = sqlx::query_as(&sql)
        .bind(claims.user_id())
        .bind(&claims.email)
        .fetch_all(&state.pool)
        .await?;
    let wrapped: Vec<TicketWithQrDto> = rows.into_iter().map(TicketWithQrDto::from_ticket).collect();
    Ok(ok(wrapped))
}

#[derive(Debug, Deserialize)]
pub struct OrderLookupQuery {
    pub email: Option<String>,
}

pub async fn get_tickets_by_order(
    State(state): State<AppState>,
    OptionalAuthUser(claims): OptionalAuthUser,
    Path(order_code): Path<String>,
    Query(q): Query<OrderLookupQuery>,
) -> AppResult<impl IntoResponse> {
    let sql = format!(
        "SELECT {TICKET_COLS}
           FROM tickets
          WHERE UPPER(order_code) = UPPER($1)
          ORDER BY ticket_code ASC"
    );
    let rows: Vec<TicketDto> = sqlx::query_as(&sql)
        .bind(order_code.trim())
        .fetch_all(&state.pool)
        .await?;

    if let Some(first) = rows.first() {
        // Anti-IDOR check for logged-in Customers attempting to inspect another user's order.
        if let Some(ref c) = claims {
            if c.role == Role::Customer {
                let is_owner = first.owner_user_id == Some(c.user_id())
                    || first.buyer_email.eq_ignore_ascii_case(&c.email);
                if !is_owner {
                    return Err(AppError::forbidden("Kamu tidak memiliki akses ke tiket pesanan ini"));
                }
            }
        }
        if let Some(email) = q.email.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            if !first.buyer_email.eq_ignore_ascii_case(email) {
                return Err(AppError::forbidden("Email tidak cocok dengan pemilik tiket"));
            }
        }
    }

    let wrapped: Vec<TicketWithQrDto> = rows.into_iter().map(TicketWithQrDto::from_ticket).collect();
    Ok(ok(wrapped))
}

// -----------------------------------------------------------------------------
// Organizer Attendees, Check-in Report & VIP Invitations
// -----------------------------------------------------------------------------

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EventFilterQuery {
    pub event_id: Option<Uuid>,
}

pub async fn list_attendees(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Query(q): Query<EventFilterQuery>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer, Role::Staff, Role::Admin])?;
    let rows: Vec<TicketDto> = if claims.role == Role::Organizer {
        let org_id = claims.organizer_id_required()?;
        let sql = format!(
            "SELECT {TICKET_COLS}
               FROM tickets
              WHERE organizer_id = $1 AND ($2::uuid IS NULL OR event_id = $2)
              ORDER BY created_at DESC
              LIMIT 500"
        );
        sqlx::query_as(&sql)
            .bind(org_id)
            .bind(q.event_id)
            .fetch_all(&state.pool)
            .await?
    } else {
        let sql = format!(
            "SELECT {TICKET_COLS}
               FROM tickets
              WHERE ($1::uuid IS NULL OR event_id = $1)
              ORDER BY created_at DESC
              LIMIT 500"
        );
        sqlx::query_as(&sql)
            .bind(q.event_id)
            .fetch_all(&state.pool)
            .await?
    };
    Ok(ok(rows))
}

pub async fn checkin_report(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer, Role::Admin])?;
    let rows: Vec<CheckinReportRow> = if claims.role == Role::Admin {
        sqlx::query_as(
            "SELECT event_id,
                    COUNT(*)::BIGINT AS total_paid,
                    COUNT(*) FILTER (WHERE checked_in)::BIGINT AS checked_in
               FROM tickets
              WHERE payment_status = 'paid'
              GROUP BY event_id",
        )
        .fetch_all(&state.pool)
        .await?
    } else {
        let org_id = claims.organizer_id_required()?;
        sqlx::query_as(
            "SELECT event_id,
                    COUNT(*)::BIGINT AS total_paid,
                    COUNT(*) FILTER (WHERE checked_in)::BIGINT AS checked_in
               FROM tickets
              WHERE organizer_id = $1 AND payment_status = 'paid'
              GROUP BY event_id",
        )
        .bind(org_id)
        .fetch_all(&state.pool)
        .await?
    };
    Ok(ok(rows))
}

pub async fn issue_invitations(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(req): Json<IssueInvitationRequest>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer])?;
    let organizer_id = claims.organizer_id_required()?;
    if req.qty < 1 || req.qty > 20 || req.recipient_name.trim().is_empty() || !req.recipient_email.contains('@') {
        return Err(AppError::bad_request("Data tiket undangan tidak valid (jumlah 1-20)"));
    }

    let order_code = format!("INV-{}", &Uuid::new_v4().simple().to_string()[..6].to_ascii_uppercase());
    let email = req.recipient_email.trim().to_ascii_lowercase();
    let name = req.recipient_name.trim().to_string();

    let mut tx = state.pool.begin().await?;
    let mut issued = Vec::with_capacity(req.qty as usize);

    for i in 1..=req.qty {
        let ticket_code = format!("{order_code}-{i:02}");
        let qr_sig = sign_qr(&state.qr_secret, &ticket_code, req.event_id);
        let id = Uuid::new_v4();
        let sql = format!(
            "INSERT INTO tickets
                (id, ticket_code, order_code, booking_id, owner_user_id, organizer_id,
                 event_id, ticket_category_id, ticket_name, is_invitation, buyer_email,
                 attendee_name, attendee_email, qr_signature, payment_status)
             VALUES ($1,$2,$3,NULL,NULL,$4,$5,$6,$7,TRUE,$8,$9,$8,$10,'paid')
             RETURNING {TICKET_COLS}"
        );
        let row: TicketDto = sqlx::query_as(&sql)
            .bind(id)
            .bind(&ticket_code)
            .bind(&order_code)
            .bind(organizer_id)
            .bind(req.event_id)
            .bind(req.ticket_category_id)
            .bind(req.ticket_name.trim())
            .bind(&email)
            .bind(&name)
            .bind(&qr_sig)
            .fetch_one(&mut *tx)
            .await?;
        issued.push(TicketWithQrDto::from_ticket(row));
    }

    tx.commit().await?;

    // Best-effort async notification via RabbitMQ
    let envelope = EventEnvelope::new(
        routing::INVITATION_SENT,
        json!({
            "orderCode": order_code,
            "recipientName": name,
            "recipientEmail": email,
            "eventId": req.event_id,
            "ticketName": req.ticket_name,
            "qty": req.qty
        }),
    );
    let pub_clone = state.publisher.clone();
    tokio::spawn(async move {
        if let Err(e) = pub_clone.publish(&envelope).await {
            tracing::warn!(error = %e, "gagal publish invitation.sent ke RabbitMQ");
        }
    });

    Ok(created(issued))
}

pub async fn list_invitations(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer, Role::Admin])?;
    let rows: Vec<TicketDto> = if claims.role == Role::Admin {
        let sql = format!(
            "SELECT {TICKET_COLS} FROM tickets WHERE is_invitation = TRUE ORDER BY created_at DESC LIMIT 200"
        );
        sqlx::query_as(&sql).fetch_all(&state.pool).await?
    } else {
        let org_id = claims.organizer_id_required()?;
        let sql = format!(
            "SELECT {TICKET_COLS} FROM tickets WHERE organizer_id = $1 AND is_invitation = TRUE ORDER BY created_at DESC LIMIT 200"
        );
        sqlx::query_as(&sql).bind(org_id).fetch_all(&state.pool).await?
    };
    Ok(ok(rows))
}

// -----------------------------------------------------------------------------
// Staff Atomic Check-in Scanner (Anti Double-Scan + HMAC QR Verification)
// -----------------------------------------------------------------------------

pub async fn scan_ticket(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(req): Json<ScanTicketRequest>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Staff, Role::Organizer, Role::Admin])?;
    let staff_actor_id = claims.staff_id.unwrap_or_else(|| claims.user_id());
    if req.code.trim().is_empty() {
        return Err(AppError::bad_request("Kode tiket wajib diisi"));
    }

    let parsed = parse_scan_input(&state.qr_secret, &req.code);
    let ticket_code = match &parsed {
        ParsedScanInput::Signed { ticket_code, event_id, valid_sig } => {
            if !valid_sig || *event_id != req.event_id {
                let _ = sqlx::query(
                    "INSERT INTO scan_logs (id, ticket_id, ticket_code, attendee_name, event_id, staff_id, result)
                     VALUES ($1, NULL, $2, '-', $3, $4, 'invalid')",
                )
                .bind(Uuid::new_v4())
                .bind(ticket_code)
                .bind(req.event_id)
                .bind(staff_actor_id)
                .execute(&state.pool)
                .await;

                return Ok(ok(json!({
                    "status": "invalid",
                    "message": "Tanda tangan QR tidak valid atau tiket bukan untuk event ini.",
                    "attendee": null
                })));
            }
            ticket_code.clone()
        }
        ParsedScanInput::Manual { ticket_code } => ticket_code.clone(),
    };

    let mut tx = state.pool.begin().await?;

    // Atomic conditional UPDATE prevents double check-in even if two gates scan simultaneously!
    let update_sql = format!(
        "UPDATE tickets
            SET checked_in = TRUE, checked_in_at = now(), checked_in_by = $2
          WHERE UPPER(ticket_code) = UPPER($1)
            AND event_id = $3
            AND payment_status = 'paid'
            AND checked_in = FALSE
          RETURNING {TICKET_COLS}"
    );
    let checked_row: Option<TicketDto> = sqlx::query_as(&update_sql)
        .bind(&ticket_code)
        .bind(staff_actor_id)
        .bind(req.event_id)
        .fetch_optional(&mut *tx)
        .await?;

    if let Some(ticket) = checked_row {
        sqlx::query(
            "INSERT INTO scan_logs (id, ticket_id, ticket_code, attendee_name, event_id, staff_id, result)
             VALUES ($1, $2, $3, $4, $5, $6, 'valid')",
        )
        .bind(Uuid::new_v4())
        .bind(ticket.id)
        .bind(&ticket.ticket_code)
        .bind(&ticket.attendee_name)
        .bind(req.event_id)
        .bind(staff_actor_id)
        .execute(&mut *tx)
        .await?;
        tx.commit().await?;

        return Ok(ok(json!({
            "status": "valid",
            "message": format!("Check-in berhasil untuk {}.", ticket.attendee_name),
            "attendee": ticket
        })));
    }

    // Not updated: inspect why (already used vs invalid/wrong-event/refunded)
    let find_sql = format!(
        "SELECT {TICKET_COLS} FROM tickets WHERE UPPER(ticket_code) = UPPER($1)"
    );
    let existing: Option<TicketDto> = sqlx::query_as(&find_sql)
        .bind(&ticket_code)
        .fetch_optional(&mut *tx)
        .await?;

    let (result_status, message, ticket_id, att_name) = match existing.as_ref() {
        Some(t) if t.event_id != req.event_id => (
            "invalid",
            "Tiket ini terdaftar untuk event lain.".to_string(),
            Some(t.id),
            t.attendee_name.clone(),
        ),
        Some(t) if t.payment_status != "paid" => (
            "invalid",
            "Tiket tidak berlaku karena telah direfund / belum lunas.".to_string(),
            Some(t.id),
            t.attendee_name.clone(),
        ),
        Some(t) if t.checked_in => (
            "used",
            format!("Tiket atas nama {} sudah digunakan sebelumnya.", t.attendee_name),
            Some(t.id),
            t.attendee_name.clone(),
        ),
        _ => (
            "invalid",
            "Kode tiket tidak ditemukan.".to_string(),
            None,
            "-".to_string(),
        ),
    };

    sqlx::query(
        "INSERT INTO scan_logs (id, ticket_id, ticket_code, attendee_name, event_id, staff_id, result)
         VALUES ($1, $2, $3, $4, $5, $6, $7)",
    )
    .bind(Uuid::new_v4())
    .bind(ticket_id)
    .bind(&ticket_code)
    .bind(&att_name)
    .bind(req.event_id)
    .bind(staff_actor_id)
    .bind(result_status)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;
    Ok(ok(json!({
        "status": result_status,
        "message": message,
        "attendee": existing
    })))
}

pub async fn list_scan_logs(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Query(q): Query<EventFilterQuery>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Staff, Role::Organizer, Role::Admin])?;
    let rows: Vec<ScanLogDto> = if claims.role == Role::Staff {
        let staff_actor_id = claims.staff_id.unwrap_or_else(|| claims.user_id());
        sqlx::query_as(
            "SELECT id, ticket_code, attendee_name, event_id, staff_id, result, scanned_at
               FROM scan_logs
              WHERE staff_id = $1 AND ($2::uuid IS NULL OR event_id = $2)
              ORDER BY scanned_at DESC
              LIMIT 200",
        )
        .bind(staff_actor_id)
        .bind(q.event_id)
        .fetch_all(&state.pool)
        .await?
    } else {
        sqlx::query_as(
            "SELECT id, ticket_code, attendee_name, event_id, staff_id, result, scanned_at
               FROM scan_logs
              WHERE ($1::uuid IS NULL OR event_id = $1)
              ORDER BY scanned_at DESC
              LIMIT 200",
        )
        .bind(q.event_id)
        .fetch_all(&state.pool)
        .await?
    };
    Ok(ok(rows))
}
