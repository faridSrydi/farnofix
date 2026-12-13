use axum::{
    extract::{Path, Query, State},
    http::HeaderMap,
    response::IntoResponse,
    Json,
};
use chrono::{DateTime, Duration, Utc};
use farnovix_common::{
    auth::{AuthUser, OptionalAuthUser, Role},
    error::{AppError, AppResult},
    redis_lock::{LockMode, QuotaLock},
    response::{created, ok},
};
use serde::Deserialize;
use sqlx::PgPool;
use uuid::Uuid;

use crate::models::{
    compute_discount, sign_booking_payment, BookingDto, CreateBookingRequest, CreateVoucherRequest,
    ParticipantDto, QuotaStatusDto, ResetBenchmarkQuotaRequest, ValidateVoucherRequest, VoucherDto,
    SERVICE_FEE_PER_TICKET,
};

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub quota_lock: QuotaLock,
    pub hold_seconds: i64,
    pub booking_hmac_secret: String,
}

#[derive(sqlx::FromRow)]
struct BookingRow {
    id: Uuid,
    order_code: String,
    user_id: Option<Uuid>,
    organizer_id: Uuid,
    event_id: Uuid,
    ticket_category_id: Uuid,
    ticket_name_snapshot: String,
    buyer_name: String,
    buyer_email: String,
    buyer_phone: String,
    qty: i32,
    unit_price: i64,
    subtotal: i64,
    voucher_code: Option<String>,
    discount: i64,
    service_fee: i64,
    total: i64,
    status: String,
    expires_at: DateTime<Utc>,
    created_at: DateTime<Utc>,
}

async fn hydrate_bookings(pool: &PgPool, rows: Vec<BookingRow>, hmac_secret: &str) -> AppResult<Vec<BookingDto>> {
    if rows.is_empty() {
        return Ok(Vec::new());
    }
    let ids: Vec<Uuid> = rows.iter().map(|r| r.id).collect();
    let p_rows: Vec<(Uuid, i32, String, String)> = sqlx::query_as(
        "SELECT booking_id, seq_no, participant_name, participant_email
           FROM booking_participants
          WHERE booking_id = ANY($1)
          ORDER BY seq_no ASC",
    )
    .bind(&ids)
    .fetch_all(pool)
    .await?;

    let mut by_booking: std::collections::HashMap<Uuid, Vec<ParticipantDto>> =
        std::collections::HashMap::new();
    for (bid, seq_no, name, email) in p_rows {
        by_booking.entry(bid).or_default().push(ParticipantDto {
            seq_no,
            participant_name: name,
            participant_email: email,
        });
    }

    Ok(rows
        .into_iter()
        .map(|b| {
            let payment_signature = sign_booking_payment(
                hmac_secret,
                b.id,
                &b.order_code,
                b.organizer_id,
                b.event_id,
                b.ticket_category_id,
                b.qty,
                b.total,
                b.service_fee,
            );
            BookingDto {
                participants: by_booking.remove(&b.id).unwrap_or_default(),
                id: b.id,
                order_code: b.order_code,
                user_id: b.user_id,
                organizer_id: b.organizer_id,
                event_id: b.event_id,
                ticket_category_id: b.ticket_category_id,
                ticket_name: b.ticket_name_snapshot,
                buyer_name: b.buyer_name,
                buyer_email: b.buyer_email,
                buyer_phone: b.buyer_phone,
                qty: b.qty,
                unit_price: b.unit_price,
                subtotal: b.subtotal,
                voucher_code: b.voucher_code,
                discount: b.discount,
                fee: b.service_fee,
                total: b.total,
                status: b.status,
                expires_at: b.expires_at,
                created_at: b.created_at,
                payment_signature,
            }
        })
        .collect())
}

async fn load_booking_by_id(pool: &PgPool, id: Uuid, hmac_secret: &str) -> AppResult<BookingDto> {
    let row: BookingRow = sqlx::query_as(
        "SELECT id, order_code, user_id, organizer_id, event_id, ticket_category_id,
                ticket_name_snapshot, buyer_name, buyer_email, buyer_phone, qty, unit_price,
                subtotal, voucher_code, discount, service_fee, total, status, expires_at, created_at
           FROM bookings
          WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::not_found("Pesanan tidak ditemukan"))?;
    let mut list = hydrate_bookings(pool, vec![row], hmac_secret).await?;
    list.pop()
        .ok_or_else(|| AppError::not_found("Pesanan tidak ditemukan"))
}

fn generate_order_code() -> String {
    let short = Uuid::new_v4().simple().to_string();
    format!("FNX-{}", short[..8].to_ascii_uppercase())
}

pub async fn health_ready(State(state): State<AppState>) -> AppResult<impl IntoResponse> {
    sqlx::query_scalar::<_, i32>("SELECT 1")
        .fetch_one(&state.pool)
        .await
        .map_err(|_| AppError::service_unavailable("booking_db tidak tersedia"))?;
    let lock_mode = match state.quota_lock.mode() {
        LockMode::Redis => "redis",
        LockMode::None => "none",
    };
    Ok(ok(serde_json::json!({
        "service": "booking-service",
        "db": "ok",
        "lockMode": lock_mode
    })))
}

// -----------------------------------------------------------------------------
// Core Critical Path: Create Booking (Redis Distributed Lock + Idempotency + Hold)
// -----------------------------------------------------------------------------

pub async fn create_booking(
    State(state): State<AppState>,
    OptionalAuthUser(claims): OptionalAuthUser,
    headers: HeaderMap,
    Json(req): Json<CreateBookingRequest>,
) -> AppResult<impl IntoResponse> {
    if req.qty < 1 || req.qty > 10 {
        return Err(AppError::bad_request("Jumlah tiket harus antara 1 sampai 10"));
    }
    let buyer_name = req.buyer_name.trim().to_string();
    let buyer_email = req.buyer_email.trim().to_ascii_lowercase();
    if buyer_name.len() < 2 || !buyer_email.contains('@') {
        return Err(AppError::bad_request("Nama dan email pembeli wajib valid"));
    }

    let idem_key = headers
        .get("idempotency-key")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .or_else(|| {
            req.idempotency_key
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_string)
        });

    // Fast-path idempotency check: duplicate click returns original booking cleanly.
    if let Some(ref key) = idem_key {
        if let Some(existing_id) =
            sqlx::query_scalar::<_, Uuid>("SELECT id FROM bookings WHERE idempotency_key = $1")
                .bind(key)
                .fetch_optional(&state.pool)
                .await?
        {
            let existing = load_booking_by_id(&state.pool, existing_id, &state.booking_hmac_secret).await?;
            return Ok(ok(existing).into_response());
        }
    }

    let owner_user_id = claims.as_ref().map(|c| c.user_id());
    let resource_key = req.ticket_category_id.to_string();

    // Critical section protected by Redis Distributed Lock (+ TTL + atomic Lua release).
    // In `LOCK_MODE=none`, `run` skips Redis locking (journal baseline mode).
    let booking_id = state
        .quota_lock
        .run(&resource_key, || async {
            let mut tx = state.pool.begin().await?;

            // Re-check idempotency inside lock.
            if let Some(ref key) = idem_key {
                if let Some(existing_id) = sqlx::query_scalar::<_, Uuid>(
                    "SELECT id FROM bookings WHERE idempotency_key = $1",
                )
                .bind(key)
                .fetch_optional(&mut *tx)
                .await?
                {
                    tx.commit().await?;
                    return Ok(existing_id);
                }
            }

            let q_row: Option<(Uuid, Uuid, String, i64, i32, i32, i32, bool)> = sqlx::query_as(
                "SELECT event_id, organizer_id, ticket_name, unit_price, quota, reserved, sold, active
                   FROM ticket_quotas
                  WHERE ticket_category_id = $1",
            )
            .bind(req.ticket_category_id)
            .fetch_optional(&mut *tx)
            .await?;

            let Some((event_id, organizer_id, ticket_name, unit_price, quota, reserved, sold, active)) =
                q_row
            else {
                return Err(AppError::not_found("Kategori tiket tidak ditemukan"));
            };

            if !active {
                return Err(AppError::conflict("Penjualan kategori tiket ini sedang nonaktif"));
            }
            let available = quota - reserved - sold;
            if available < req.qty {
                return Err(AppError::conflict(format!(
                    "Kuota tiket tidak mencukupi (tersisa {available})"
                )));
            }

            let subtotal = unit_price * i64::from(req.qty);
            let mut voucher_id: Option<Uuid> = None;
            let mut voucher_code: Option<String> = None;
            let mut discount = 0i64;

            if let Some(raw_code) = req
                .voucher_code
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                let code_upper = raw_code.to_ascii_uppercase();
                let v_row: Option<(Uuid, Option<Uuid>, String, i64, i32, i32, bool)> =
                    sqlx::query_as(
                        "SELECT id, event_id, discount_type, discount_value, quota, used, active
                           FROM vouchers
                          WHERE UPPER(code) = $1 AND deleted_at IS NULL",
                    )
                    .bind(&code_upper)
                    .fetch_optional(&mut *tx)
                    .await?;

                let Some((vid, v_ev, v_type, v_val, v_quota, v_used, v_active)) = v_row else {
                    return Err(AppError::bad_request("Kode voucher tidak valid"));
                };
                if !v_active || v_used >= v_quota || (v_ev.is_some() && v_ev != Some(event_id)) {
                    return Err(AppError::bad_request(
                        "Kode voucher tidak berlaku untuk event ini atau kuotanya sudah habis",
                    ));
                }
                discount = compute_discount(&v_type, v_val, subtotal);
                sqlx::query("UPDATE vouchers SET used = used + 1, updated_at = now() WHERE id = $1")
                    .bind(vid)
                    .execute(&mut *tx)
                    .await?;
                voucher_id = Some(vid);
                voucher_code = Some(code_upper);
            }

            let service_fee = if subtotal > 0 {
                i64::from(req.qty) * SERVICE_FEE_PER_TICKET
            } else {
                0
            };
            let total = (subtotal - discount).max(0) + service_fee;
            let id = Uuid::new_v4();
            let order_code = generate_order_code();
            let expires_at = Utc::now() + Duration::seconds(state.hold_seconds);

            // Reserve quota atomically within DB transaction.
            sqlx::query(
                "UPDATE ticket_quotas
                    SET reserved = reserved + $2, updated_at = now()
                  WHERE ticket_category_id = $1",
            )
            .bind(req.ticket_category_id)
            .bind(req.qty)
            .execute(&mut *tx)
            .await?;

            sqlx::query(
                "INSERT INTO bookings
                    (id, order_code, idempotency_key, user_id, organizer_id, event_id,
                     ticket_category_id, ticket_name_snapshot, buyer_name, buyer_email, buyer_phone,
                     qty, unit_price, subtotal, voucher_id, voucher_code, discount, service_fee,
                     total, status, expires_at)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,'pending',$20)",
            )
            .bind(id)
            .bind(&order_code)
            .bind(&idem_key)
            .bind(owner_user_id)
            .bind(organizer_id)
            .bind(event_id)
            .bind(req.ticket_category_id)
            .bind(&ticket_name)
            .bind(&buyer_name)
            .bind(&buyer_email)
            .bind(req.buyer_phone.trim())
            .bind(req.qty)
            .bind(unit_price)
            .bind(subtotal)
            .bind(voucher_id)
            .bind(&voucher_code)
            .bind(discount)
            .bind(service_fee)
            .bind(total)
            .bind(expires_at)
            .execute(&mut *tx)
            .await?;

            for i in 0..req.qty {
                let p_name = req
                    .participant_names
                    .get(i as usize)
                    .map(|s| s.trim())
                    .filter(|s| !s.is_empty())
                    .map(str::to_string)
                    .unwrap_or_else(|| {
                        if i == 0 {
                            buyer_name.clone()
                        } else {
                            format!("Peserta {}", i + 1)
                        }
                    });
                sqlx::query(
                    "INSERT INTO booking_participants (id, booking_id, seq_no, participant_name, participant_email)
                     VALUES ($1, $2, $3, $4, $5)",
                )
                .bind(Uuid::new_v4())
                .bind(id)
                .bind(i + 1)
                .bind(p_name)
                .bind(&buyer_email)
                .execute(&mut *tx)
                .await?;
            }

            tx.commit().await?;
            Ok(id)
        })
        .await?;

    let booking = load_booking_by_id(&state.pool, booking_id, &state.booking_hmac_secret).await?;
    Ok(created(booking).into_response())
}

// -----------------------------------------------------------------------------
// Booking Queries & Quota Inspection
// -----------------------------------------------------------------------------

pub async fn get_quota_status(
    State(state): State<AppState>,
    Path(tc_id): Path<Uuid>,
) -> AppResult<impl IntoResponse> {
    let row: Option<(Uuid, String, i64, i32, i32, i32, bool)> = sqlx::query_as(
        "SELECT event_id, ticket_name, unit_price, quota, reserved, sold, active
           FROM ticket_quotas
          WHERE ticket_category_id = $1",
    )
    .bind(tc_id)
    .fetch_optional(&state.pool)
    .await?;

    let Some((event_id, ticket_name, unit_price, quota, reserved, sold, active)) = row else {
        return Err(AppError::not_found("Kuota tiket tidak ditemukan"));
    };
    let used = reserved + sold;
    let available = (quota - used).max(0);
    let oversold = (used - quota).max(0);
    let lock_mode = match state.quota_lock.mode() {
        LockMode::Redis => "redis",
        LockMode::None => "none",
    };

    Ok(ok(QuotaStatusDto {
        ticket_category_id: tc_id,
        event_id,
        ticket_name,
        unit_price,
        quota,
        reserved,
        sold,
        available,
        oversold,
        active,
        lock_mode,
    }))
}

pub async fn reset_benchmark_quota(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(tc_id): Path<Uuid>,
    Json(req): Json<ResetBenchmarkQuotaRequest>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Admin])?;
    if req.quota < 1 {
        return Err(AppError::bad_request("Kuota minimal 1"));
    }
    let res = sqlx::query(
        "UPDATE ticket_quotas
            SET quota = $2, reserved = 0, sold = 0, active = TRUE, updated_at = now()
          WHERE ticket_category_id = $1",
    )
    .bind(tc_id)
    .bind(req.quota)
    .execute(&state.pool)
    .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::not_found("Kategori tiket tidak ditemukan"));
    }
    Ok(ok(serde_json::json!({
        "ticketCategoryId": tc_id,
        "quota": req.quota,
        "reserved": 0,
        "sold": 0
    })))
}

pub async fn list_my_bookings(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> AppResult<impl IntoResponse> {
    let rows: Vec<BookingRow> = sqlx::query_as(
        "SELECT id, order_code, user_id, organizer_id, event_id, ticket_category_id,
                ticket_name_snapshot, buyer_name, buyer_email, buyer_phone, qty, unit_price,
                subtotal, voucher_code, discount, service_fee, total, status, expires_at, created_at
           FROM bookings
          WHERE user_id = $1 OR LOWER(buyer_email) = LOWER($2)
          ORDER BY created_at DESC",
    )
    .bind(claims.user_id())
    .bind(&claims.email)
    .fetch_all(&state.pool)
    .await?;
    Ok(ok(hydrate_bookings(&state.pool, rows, &state.booking_hmac_secret).await?))
}

/// Membatalkan booking berstatus `pending` dan langsung melepas kuota tiket yang ditahan.
pub async fn cancel_booking(
    State(state): State<AppState>,
    OptionalAuthUser(claims): OptionalAuthUser,
    Path(order_code): Path<String>,
) -> AppResult<impl IntoResponse> {
    let code = order_code.trim().to_uppercase();
    let row: Option<(Uuid, Option<Uuid>, String, Uuid, i32, String, Option<String>)> = sqlx::query_as(
        "SELECT id, user_id, buyer_email, ticket_category_id, qty, status, voucher_code
           FROM bookings
          WHERE UPPER(order_code) = $1",
    )
    .bind(&code)
    .fetch_optional(&state.pool)
    .await?;

    let Some((booking_id, owner_id, buyer_email, tc_id, qty, status, voucher_code)) = row else {
        return Err(AppError::not_found("Pesanan tidak ditemukan"));
    };

    if let Some(ref c) = claims {
        let is_owner = owner_id == Some(c.user_id()) || buyer_email.eq_ignore_ascii_case(&c.email);
        if !is_owner && c.role != Role::Admin {
            return Err(AppError::forbidden("Kamu tidak memiliki akses membatalkan pesanan ini"));
        }
    }

    if status == "cancelled" || status == "expired" {
        return Ok(ok(serde_json::json!({ "orderCode": code, "status": status })));
    }
    if status != "pending" {
        return Err(AppError::bad_request(
            "Hanya pesanan berstatus menunggu pembayaran (pending) yang dapat dibatalkan.",
        ));
    }

    let mut tx = state.pool.begin().await?;
    let updated: Option<(Uuid,)> = sqlx::query_as(
        "UPDATE bookings
            SET status = 'cancelled', updated_at = now()
          WHERE id = $1 AND status = 'pending'
          RETURNING id",
    )
    .bind(booking_id)
    .fetch_optional(&mut *tx)
    .await?;

    if updated.is_some() {
        sqlx::query(
            "UPDATE ticket_quotas
                SET reserved = GREATEST(0, reserved - $2), updated_at = now()
              WHERE ticket_category_id = $1",
        )
        .bind(tc_id)
        .bind(qty)
        .execute(&mut *tx)
        .await?;

        if let Some(ref vcode) = voucher_code {
            sqlx::query(
                "UPDATE vouchers
                    SET used = GREATEST(0, used - 1), updated_at = now()
                  WHERE UPPER(code) = UPPER($1)",
            )
            .bind(vcode)
            .execute(&mut *tx)
            .await?;
        }
    }

    tx.commit().await?;
    Ok(ok(serde_json::json!({ "orderCode": code, "status": "cancelled" })))
}

#[derive(Debug, Deserialize)]
pub struct LookupQuery {
    pub email: Option<String>,
}

pub async fn lookup_booking_by_code(
    State(state): State<AppState>,
    Path(order_code): Path<String>,
    Query(q): Query<LookupQuery>,
) -> AppResult<impl IntoResponse> {
    let row: BookingRow = sqlx::query_as(
        "SELECT id, order_code, user_id, organizer_id, event_id, ticket_category_id,
                ticket_name_snapshot, buyer_name, buyer_email, buyer_phone, qty, unit_price,
                subtotal, voucher_code, discount, service_fee, total, status, expires_at, created_at
           FROM bookings
          WHERE UPPER(order_code) = UPPER($1)",
    )
    .bind(order_code.trim())
    .fetch_optional(&state.pool)
    .await?
    .ok_or_else(|| AppError::not_found("Pesanan tidak ditemukan"))?;

    if let Some(email) = q.email.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        if !row.buyer_email.eq_ignore_ascii_case(email) {
            return Err(AppError::forbidden("Email tidak cocok dengan kode pesanan"));
        }
    }

    let mut list = hydrate_bookings(&state.pool, vec![row], &state.booking_hmac_secret).await?;
    Ok(ok(list.pop().unwrap()))
}

pub async fn list_organizer_bookings(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer, Role::Admin])?;
    let rows: Vec<BookingRow> = if claims.role == Role::Admin {
        sqlx::query_as(
            "SELECT id, order_code, user_id, organizer_id, event_id, ticket_category_id,
                    ticket_name_snapshot, buyer_name, buyer_email, buyer_phone, qty, unit_price,
                    subtotal, voucher_code, discount, service_fee, total, status, expires_at, created_at
               FROM bookings
              ORDER BY created_at DESC
              LIMIT 500",
        )
        .fetch_all(&state.pool)
        .await?
    } else {
        let org_id = claims.organizer_id_required()?;
        sqlx::query_as(
            "SELECT id, order_code, user_id, organizer_id, event_id, ticket_category_id,
                    ticket_name_snapshot, buyer_name, buyer_email, buyer_phone, qty, unit_price,
                    subtotal, voucher_code, discount, service_fee, total, status, expires_at, created_at
               FROM bookings
              WHERE organizer_id = $1
              ORDER BY created_at DESC
              LIMIT 500",
        )
        .bind(org_id)
        .fetch_all(&state.pool)
        .await?
    };
    Ok(ok(hydrate_bookings(&state.pool, rows, &state.booking_hmac_secret).await?))
}

// -----------------------------------------------------------------------------
// Vouchers (Organizer CRUD + Public Validation)
// -----------------------------------------------------------------------------

pub async fn list_vouchers(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer, Role::Admin])?;
    let rows: Vec<VoucherDto> = if claims.role == Role::Admin {
        sqlx::query_as(
            "SELECT id, organizer_id, event_id, code, discount_type, discount_value, quota, used, active
               FROM vouchers
              WHERE deleted_at IS NULL
              ORDER BY created_at DESC",
        )
        .fetch_all(&state.pool)
        .await?
    } else {
        let org_id = claims.organizer_id_required()?;
        sqlx::query_as(
            "SELECT id, organizer_id, event_id, code, discount_type, discount_value, quota, used, active
               FROM vouchers
              WHERE organizer_id = $1 AND deleted_at IS NULL
              ORDER BY created_at DESC",
        )
        .bind(org_id)
        .fetch_all(&state.pool)
        .await?
    };
    Ok(ok(rows))
}

pub async fn create_voucher(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(req): Json<CreateVoucherRequest>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer])?;
    let org_id = claims.organizer_id_required()?;
    let code = req.code.trim().to_ascii_uppercase();
    if code.len() < 4 {
        return Err(AppError::bad_request("Kode voucher minimal 4 karakter"));
    }
    if !matches!(req.discount_type.as_str(), "percent" | "flat") || req.discount_value < 1 || req.quota < 1 {
        return Err(AppError::bad_request("Konfigurasi voucher tidak valid"));
    }

    let id = Uuid::new_v4();
    let row: VoucherDto = sqlx::query_as(
        "INSERT INTO vouchers (id, organizer_id, event_id, code, discount_type, discount_value, quota, used, active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,0,TRUE)
         RETURNING id, organizer_id, event_id, code, discount_type, discount_value, quota, used, active",
    )
    .bind(id)
    .bind(org_id)
    .bind(req.event_id)
    .bind(&code)
    .bind(&req.discount_type)
    .bind(req.discount_value)
    .bind(req.quota)
    .fetch_one(&state.pool)
    .await?;

    Ok(created(row))
}

pub async fn toggle_voucher(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(voucher_id): Path<Uuid>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer, Role::Admin])?;
    let row: Option<(Uuid, bool)> = sqlx::query_as(
        "SELECT organizer_id, active FROM vouchers WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(voucher_id)
    .fetch_optional(&state.pool)
    .await?;
    let Some((org_id, current)) = row else {
        return Err(AppError::not_found("Voucher tidak ditemukan"));
    };
    if claims.role == Role::Organizer && claims.organizer_id != Some(org_id) {
        return Err(AppError::forbidden("Voucher bukan milik organizer kamu"));
    }

    let next = !current;
    sqlx::query("UPDATE vouchers SET active = $2, updated_at = now() WHERE id = $1")
        .bind(voucher_id)
        .bind(next)
        .execute(&state.pool)
        .await?;
    Ok(ok(serde_json::json!({ "id": voucher_id, "active": next })))
}

pub async fn validate_voucher(
    State(state): State<AppState>,
    Json(req): Json<ValidateVoucherRequest>,
) -> AppResult<impl IntoResponse> {
    let code = req.code.trim().to_ascii_uppercase();
    let v: VoucherDto = sqlx::query_as(
        "SELECT id, organizer_id, event_id, code, discount_type, discount_value, quota, used, active
           FROM vouchers
          WHERE UPPER(code) = $1 AND deleted_at IS NULL",
    )
    .bind(&code)
    .fetch_optional(&state.pool)
    .await?
    .ok_or_else(|| AppError::bad_request("Kode voucher tidak ditemukan"))?;

    if !v.active || v.used >= v.quota || (v.event_id.is_some() && v.event_id != Some(req.event_id)) {
        return Err(AppError::bad_request(
            "Kode voucher tidak berlaku untuk event ini atau sudah habis",
        ));
    }

    let discount = compute_discount(&v.discount_type, v.discount_value, req.subtotal);
    Ok(ok(serde_json::json!({
        "voucher": v,
        "discount": discount
    })))
}
