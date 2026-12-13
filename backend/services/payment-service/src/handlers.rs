use std::sync::Arc;

use axum::{
    extract::{Path, State},
    http::HeaderMap,
    response::IntoResponse,
    Json,
};
use farnovix_common::{
    auth::{AuthUser, OptionalAuthUser, Role},
    crypto::verify_hmac_sha256_hex,
    error::{AppError, AppResult},
    messaging::routing,
    outbox,
    response::{created, ok},
};
use serde_json::json;
use sqlx::{PgPool, Postgres, Transaction};
use uuid::Uuid;

use crate::{
    gateway::{midtrans_signature, verify_midtrans_signature, GatewayChargeInput, PaymentGateway},
    models::{
        CreateChargeRequest, DecideRefundRequest, DecideWithdrawalRequest, MidtransWebhookPayload,
        PaymentDto, PlatformSettingsDto, RefundDto, RequestRefundRequest, RequestWithdrawalRequest,
        WalletDto, WalletLedgerDto, WithdrawalDto,
    },
};

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub gateway: Arc<dyn PaymentGateway>,
    pub midtrans_server_key: String,
    pub booking_hmac_secret: String,
    pub allow_mock_simulate: bool,
}

const PAYMENT_COLS: &str = "id, booking_id, order_code, owner_user_id, organizer_id, event_id,
    ticket_category_id, ticket_name, qty, buyer_name, buyer_email, provider, provider_tx_id,
    payment_method, payment_channel, payment_code, payment_url, snap_token, gross_amount,
    service_fee, platform_commission, net_organizer_amount, status, expires_at, paid_at, created_at";

async fn load_settings(pool: &PgPool) -> AppResult<PlatformSettingsDto> {
    let row: PlatformSettingsDto = sqlx::query_as(
        "SELECT commission_pct, service_fee_per_ticket, min_withdraw, support_email,
                require_otp, auto_approve_event, maintenance_mode
           FROM platform_settings
          WHERE id = 1",
    )
    .fetch_one(pool)
    .await?;
    Ok(row)
}

async fn ensure_wallet(tx: &mut Transaction<'_, Postgres>, organizer_id: Uuid) -> AppResult<()> {
    sqlx::query(
        "INSERT INTO organizer_wallets (organizer_id, available_balance, pending_balance, total_withdrawn)
         VALUES ($1, 0, 0, 0)
         ON CONFLICT (organizer_id) DO NOTHING",
    )
    .bind(organizer_id)
    .execute(&mut **tx)
    .await?;
    Ok(())
}

async fn credit_wallet(
    tx: &mut Transaction<'_, Postgres>,
    organizer_id: Uuid,
    amount: i64,
    entry_type: &str,
    reference_id: Uuid,
    description: &str,
) -> AppResult<()> {
    if amount <= 0 {
        return Ok(());
    }
    ensure_wallet(tx, organizer_id).await?;
    let balance_after: i64 = sqlx::query_scalar(
        "UPDATE organizer_wallets
            SET available_balance = available_balance + $2, updated_at = now()
          WHERE organizer_id = $1
          RETURNING available_balance",
    )
    .bind(organizer_id)
    .bind(amount)
    .fetch_one(&mut **tx)
    .await?;

    sqlx::query(
        "INSERT INTO wallet_ledgers (id, organizer_id, entry_type, amount, balance_after, reference_id, description)
         VALUES ($1, $2, $3, $4, $5, $6, $7)",
    )
    .bind(Uuid::new_v4())
    .bind(organizer_id)
    .bind(entry_type)
    .bind(amount)
    .bind(balance_after)
    .bind(reference_id)
    .bind(description)
    .execute(&mut **tx)
    .await?;
    Ok(())
}

async fn debit_wallet(
    tx: &mut Transaction<'_, Postgres>,
    organizer_id: Uuid,
    amount: i64,
    entry_type: &str,
    reference_id: Uuid,
    description: &str,
) -> AppResult<()> {
    if amount <= 0 {
        return Ok(());
    }
    ensure_wallet(tx, organizer_id).await?;
    let next: Option<i64> = sqlx::query_scalar(
        "UPDATE organizer_wallets
            SET available_balance = available_balance - $2, updated_at = now()
          WHERE organizer_id = $1 AND available_balance >= $2
          RETURNING available_balance",
    )
    .bind(organizer_id)
    .bind(amount)
    .fetch_optional(&mut **tx)
    .await?;

    let balance_after =
        next.ok_or_else(|| AppError::conflict("Saldo tersedia organizer tidak mencukupi"))?;

    sqlx::query(
        "INSERT INTO wallet_ledgers (id, organizer_id, entry_type, amount, balance_after, reference_id, description)
         VALUES ($1, $2, $3, $4, $5, $6, $7)",
    )
    .bind(Uuid::new_v4())
    .bind(organizer_id)
    .bind(entry_type)
    .bind(amount)
    .bind(balance_after)
    .bind(reference_id)
    .bind(description)
    .execute(&mut **tx)
    .await?;
    Ok(())
}

async fn load_payment_by_order(pool: &PgPool, order_code: &str) -> AppResult<PaymentDto> {
    let sql = format!("SELECT {PAYMENT_COLS} FROM payments WHERE UPPER(order_code) = UPPER($1)");
    sqlx::query_as::<_, PaymentDto>(&sql)
        .bind(order_code.trim())
        .fetch_optional(pool)
        .await?
        .ok_or_else(|| AppError::not_found("Data pembayaran tidak ditemukan"))
}

pub async fn health_ready(State(state): State<AppState>) -> AppResult<impl IntoResponse> {
    sqlx::query_scalar::<_, i32>("SELECT 1")
        .fetch_one(&state.pool)
        .await
        .map_err(|_| AppError::service_unavailable("payment_db tidak tersedia"))?;
    Ok(ok(json!({
        "service": "payment-service",
        "db": "ok",
        "provider": state.gateway.provider_name()
    })))
}

// -----------------------------------------------------------------------------
// 1. Create Charge (Midtrans Snap / Mock Gateway, Idempotent, Free-Ticket Instant)
// -----------------------------------------------------------------------------

pub async fn create_charge(
    State(state): State<AppState>,
    OptionalAuthUser(claims): OptionalAuthUser,
    headers: HeaderMap,
    Json(req): Json<CreateChargeRequest>,
) -> AppResult<impl IntoResponse> {
    if req.gross_amount < 0 || req.qty < 1 {
        return Err(AppError::bad_request("Nominal pembayaran atau jumlah tiket tidak valid"));
    }

    // Verify cryptographic booking signature issued by booking-service (prevents client price tampering!)
    let canonical = format!(
        "{}|{}|{}|{}|{}|{}|{}|{}",
        req.booking_id,
        req.order_code,
        req.organizer_id,
        req.event_id,
        req.ticket_category_id,
        req.qty,
        req.gross_amount,
        req.service_fee
    );
    if !verify_hmac_sha256_hex(
        state.booking_hmac_secret.as_bytes(),
        canonical.as_bytes(),
        req.payment_signature.trim(),
    ) {
        return Err(AppError::forbidden(
            "Tanda tangan nominal booking tidak valid (potensi manipulasi harga)",
        ));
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

    if let Some(ref key) = idem_key {
        let sql = format!("SELECT {PAYMENT_COLS} FROM payments WHERE idempotency_key = $1");
        if let Some(existing) = sqlx::query_as::<_, PaymentDto>(&sql)
            .bind(key)
            .fetch_optional(&state.pool)
            .await?
        {
            return Ok(ok(existing).into_response());
        }
    }

    // Also idempotent by booking_id (refreshing checkout won't create duplicate charges).
    {
        let sql = format!("SELECT {PAYMENT_COLS} FROM payments WHERE booking_id = $1");
        if let Some(existing) = sqlx::query_as::<_, PaymentDto>(&sql)
            .bind(req.booking_id)
            .fetch_optional(&state.pool)
            .await?
        {
            return Ok(ok(existing).into_response());
        }
    }

    let settings = load_settings(&state.pool).await?;
    let ticket_subtotal = (req.gross_amount - req.service_fee).max(0);
    let platform_commission =
        ((ticket_subtotal as f64) * (settings.commission_pct / 100.0)).round() as i64;
    let net_organizer_amount = (ticket_subtotal - platform_commission).max(0);

    let payment_method = req.payment_method.trim().to_ascii_lowercase();
    let payment_channel = req
        .payment_channel
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| match payment_method.as_str() {
            "va" => "bca_va",
            "ewallet" => "gopay",
            "card" => "credit_card",
            _ => "qris",
        })
        .to_ascii_lowercase();

    let owner_user_id = claims.as_ref().map(|c| c.user_id());
    let payment_id = Uuid::new_v4();
    let participants_json = serde_json::to_value(&req.participants).unwrap_or_else(|_| json!([]));

    // Free ticket (Rp 0): settle immediately in 1 ACID tx + publish payment.completed.
    if req.gross_amount == 0 {
        let mut tx = state.pool.begin().await?;
        sqlx::query(
            "INSERT INTO payments
                (id, booking_id, order_code, idempotency_key, owner_user_id, organizer_id, event_id,
                 ticket_category_id, ticket_name, qty, buyer_name, buyer_email, participants,
                 provider, provider_tx_id, payment_method, payment_channel, gross_amount,
                 service_fee, platform_commission, net_organizer_amount, status, expires_at, paid_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'mock',$14,'free','free',0,0,0,0,'paid',$15,now())",
        )
        .bind(payment_id)
        .bind(req.booking_id)
        .bind(&req.order_code)
        .bind(&idem_key)
        .bind(owner_user_id)
        .bind(req.organizer_id)
        .bind(req.event_id)
        .bind(req.ticket_category_id)
        .bind(&req.ticket_name)
        .bind(req.qty)
        .bind(req.buyer_name.trim())
        .bind(req.buyer_email.trim().to_ascii_lowercase())
        .bind(&participants_json)
        .bind(format!("free-{}", payment_id.simple()))
        .bind(req.expires_at)
        .execute(&mut *tx)
        .await?;

        let event_payload = json!({
            "paymentId": payment_id,
            "bookingId": req.booking_id,
            "orderCode": req.order_code,
            "ownerUserId": owner_user_id,
            "organizerId": req.organizer_id,
            "eventId": req.event_id,
            "ticketCategoryId": req.ticket_category_id,
            "ticketName": req.ticket_name,
            "qty": req.qty,
            "buyerName": req.buyer_name.trim(),
            "buyerEmail": req.buyer_email.trim().to_ascii_lowercase(),
            "participants": participants_json,
            "total": 0
        });
        outbox::enqueue(&mut *tx, routing::PAYMENT_COMPLETED, &event_payload).await?;
        tx.commit().await?;

        let created_pay = load_payment_by_order(&state.pool, &req.order_code).await?;
        return Ok(created(created_pay).into_response());
    }

    let gw_out = state
        .gateway
        .create_charge(&GatewayChargeInput {
            order_code: req.order_code.clone(),
            gross_amount: req.gross_amount,
            buyer_name: req.buyer_name.trim().to_string(),
            buyer_email: req.buyer_email.trim().to_ascii_lowercase(),
            payment_method: payment_method.clone(),
            payment_channel: payment_channel.clone(),
        })
        .await?;

    sqlx::query(
        "INSERT INTO payments
            (id, booking_id, order_code, idempotency_key, owner_user_id, organizer_id, event_id,
             ticket_category_id, ticket_name, qty, buyer_name, buyer_email, participants,
             provider, provider_tx_id, payment_method, payment_channel, payment_code, payment_url,
             snap_token, gross_amount, service_fee, platform_commission, net_organizer_amount,
             status, raw_gateway_response, expires_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,'pending',$25,$26)",
    )
    .bind(payment_id)
    .bind(req.booking_id)
    .bind(&req.order_code)
    .bind(&idem_key)
    .bind(owner_user_id)
    .bind(req.organizer_id)
    .bind(req.event_id)
    .bind(req.ticket_category_id)
    .bind(&req.ticket_name)
    .bind(req.qty)
    .bind(req.buyer_name.trim())
    .bind(req.buyer_email.trim().to_ascii_lowercase())
    .bind(&participants_json)
    .bind(gw_out.provider)
    .bind(&gw_out.provider_tx_id)
    .bind(&payment_method)
    .bind(&payment_channel)
    .bind(&gw_out.payment_code)
    .bind(&gw_out.payment_url)
    .bind(&gw_out.snap_token)
    .bind(req.gross_amount)
    .bind(req.service_fee)
    .bind(platform_commission)
    .bind(net_organizer_amount)
    .bind(&gw_out.raw_response)
    .bind(req.expires_at)
    .execute(&state.pool)
    .await?;

    let created_pay = load_payment_by_order(&state.pool, &req.order_code).await?;
    Ok(created(created_pay).into_response())
}

// -----------------------------------------------------------------------------
// 2. Midtrans Webhook Handler (SHA-512 Verification + Audit Log + Wallet + Outbox)
// -----------------------------------------------------------------------------

pub async fn midtrans_webhook(
    State(state): State<AppState>,
    Json(payload): Json<MidtransWebhookPayload>,
) -> AppResult<impl IntoResponse> {
    let result = process_webhook_internal(&state, payload).await?;
    Ok(ok(result))
}

/// High-speed simulated settlement endpoint (ONLY active when `PAYMENT_PROVIDER=mock`).
/// Generates a real SHA-512 Midtrans signature and executes the exact same webhook pipeline.
pub async fn simulate_mock_pay(
    State(state): State<AppState>,
    Path(order_code): Path<String>,
) -> AppResult<impl IntoResponse> {
    if !state.allow_mock_simulate {
        return Err(AppError::forbidden(
            "Simulasi bayar dinonaktifkan pada mode Midtrans live",
        ));
    }
    let payment = load_payment_by_order(&state.pool, &order_code).await?;
    let gross_str = format!("{}.00", payment.gross_amount);
    let sig = midtrans_signature(&payment.order_code, "200", &gross_str, &state.midtrans_server_key);
    let payload = MidtransWebhookPayload {
        order_id: payment.order_code.clone(),
        status_code: "200".to_string(),
        gross_amount: gross_str,
        signature_key: sig,
        transaction_status: "settlement".to_string(),
        transaction_id: payment.provider_tx_id,
        payment_type: Some(payment.payment_channel),
        fraud_status: Some("accept".to_string()),
    };
    let result = process_webhook_internal(&state, payload).await?;
    Ok(ok(result))
}

async fn process_webhook_internal(
    state: &AppState,
    payload: MidtransWebhookPayload,
) -> AppResult<serde_json::Value> {
    let sig_valid = verify_midtrans_signature(
        &payload.order_id,
        &payload.status_code,
        &payload.gross_amount,
        &state.midtrans_server_key,
        &payload.signature_key,
    );
    let raw_json = serde_json::to_value(&payload).unwrap_or_else(|_| json!({}));
    let event_key = format!(
        "{}:{}:{}",
        payload.order_id,
        payload.transaction_status,
        payload.transaction_id.as_deref().unwrap_or("-")
    );

    if !sig_valid {
        let _ = sqlx::query(
            "INSERT INTO payment_webhook_logs
                (id, provider, order_code, provider_event_key, signature_valid, raw_payload, processing_status)
             VALUES ($1, $2, $3, $4, FALSE, $5, 'rejected_signature')",
        )
        .bind(Uuid::new_v4())
        .bind(state.gateway.provider_name())
        .bind(&payload.order_id)
        .bind(&event_key)
        .bind(&raw_json)
        .execute(&state.pool)
        .await;
        return Err(AppError::forbidden("Signature webhook Midtrans tidak valid"));
    }

    let next_status = match payload.transaction_status.as_str() {
        "settlement" => Some("paid"),
        "capture" if payload.fraud_status.as_deref() != Some("challenge") => Some("paid"),
        "expire" => Some("expired"),
        "cancel" => Some("cancelled"),
        "deny" => Some("failed"),
        _ => None,
    };

    let mut tx = state.pool.begin().await?;
    type PayLockRow = (
        Uuid,
        Uuid,
        String,
        Option<Uuid>,
        Uuid,
        Uuid,
        Uuid,
        String,
        i32,
        String,
        String,
        serde_json::Value,
        i64,
        i64,
        String,
    );

    let pay_row: Option<PayLockRow> = sqlx::query_as(
        "SELECT id, booking_id, order_code, owner_user_id, organizer_id, event_id,
                ticket_category_id, ticket_name, qty, buyer_name, buyer_email, participants,
                gross_amount, net_organizer_amount, status
           FROM payments
          WHERE UPPER(order_code) = UPPER($1)
          FOR UPDATE",
    )
    .bind(&payload.order_id)
    .fetch_optional(&mut *tx)
    .await?;

    let Some((
        payment_id,
        booking_id,
        order_code,
        owner_user_id,
        organizer_id,
        event_id,
        ticket_category_id,
        ticket_name,
        qty,
        buyer_name,
        buyer_email,
        participants,
        gross_amount,
        net_organizer_amount,
        current_status,
    )) = pay_row
    else {
        tx.rollback().await?;
        return Err(AppError::not_found("Order tidak ditemukan pada payment_db"));
    };

    let processing_status = if current_status != "pending" || next_status.is_none() {
        "ignored_duplicate"
    } else {
        let target = next_status.unwrap();
        if target == "paid" {
            sqlx::query(
                "UPDATE payments
                    SET status = 'paid',
                        paid_at = now(),
                        provider_tx_id = COALESCE($2, provider_tx_id),
                        updated_at = now()
                  WHERE id = $1",
            )
            .bind(payment_id)
            .bind(payload.transaction_id.as_deref())
            .execute(&mut *tx)
            .await?;

            // Credit organizer wallet & write immutable financial ledger entry.
            credit_wallet(
                &mut tx,
                organizer_id,
                net_organizer_amount,
                "credit_sale",
                payment_id,
                &format!("Penjualan tiket {order_code} ({qty}x {ticket_name})"),
            )
            .await?;

            // Write payment.completed to Transactional Outbox in the SAME ACID transaction!
            let outbox_payload = json!({
                "paymentId": payment_id,
                "bookingId": booking_id,
                "orderCode": order_code,
                "ownerUserId": owner_user_id,
                "organizerId": organizer_id,
                "eventId": event_id,
                "ticketCategoryId": ticket_category_id,
                "ticketName": ticket_name,
                "qty": qty,
                "buyerName": buyer_name,
                "buyerEmail": buyer_email,
                "participants": participants,
                "total": gross_amount
            });
            outbox::enqueue(&mut *tx, routing::PAYMENT_COMPLETED, &outbox_payload).await?;
        } else {
            sqlx::query("UPDATE payments SET status = $2, updated_at = now() WHERE id = $1")
                .bind(payment_id)
                .bind(target)
                .execute(&mut *tx)
                .await?;
        }
        "processed"
    };

    sqlx::query(
        "INSERT INTO payment_webhook_logs
            (id, provider, order_code, provider_event_key, signature_valid, raw_payload, processing_status)
         VALUES ($1, $2, $3, $4, TRUE, $5, $6)",
    )
    .bind(Uuid::new_v4())
    .bind(state.gateway.provider_name())
    .bind(&order_code)
    .bind(&event_key)
    .bind(&raw_json)
    .bind(processing_status)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;
    Ok(json!({
        "orderCode": order_code,
        "processingStatus": processing_status,
        "status": next_status.unwrap_or(&current_status)
    }))
}

// -----------------------------------------------------------------------------
// 3. Payment Queries, Refunds, Wallets, Withdrawals, Platform Settings
// -----------------------------------------------------------------------------

pub async fn get_payment_by_order(
    State(state): State<AppState>,
    Path(order_code): Path<String>,
) -> AppResult<impl IntoResponse> {
    Ok(ok(load_payment_by_order(&state.pool, &order_code).await?))
}

/// Membatalkan pembayaran berstatus `pending` saat pembeli menekan tombol Cancel Order.
pub async fn cancel_payment(
    State(state): State<AppState>,
    OptionalAuthUser(claims): OptionalAuthUser,
    Path(order_code): Path<String>,
) -> AppResult<impl IntoResponse> {
    let code = order_code.trim().to_uppercase();
    let row: Option<(Uuid, Option<Uuid>, String, String)> = sqlx::query_as(
        "SELECT id, owner_user_id, buyer_email, status
           FROM payments
          WHERE UPPER(order_code) = $1",
    )
    .bind(&code)
    .fetch_optional(&state.pool)
    .await?;

    let Some((pay_id, owner_id, buyer_email, status)) = row else {
        return Ok(ok(serde_json::json!({ "orderCode": code, "status": "cancelled" })));
    };

    if let Some(ref c) = claims {
        let is_owner = owner_id == Some(c.user_id()) || buyer_email.eq_ignore_ascii_case(&c.email);
        if !is_owner && c.role != Role::Admin {
            return Err(AppError::forbidden("Kamu tidak memiliki akses membatalkan pembayaran ini"));
        }
    }

    if status == "pending" {
        sqlx::query(
            "UPDATE payments
                SET status = 'cancelled', updated_at = now()
              WHERE id = $1 AND status = 'pending'",
        )
        .bind(pay_id)
        .execute(&state.pool)
        .await?;
        return Ok(ok(serde_json::json!({ "orderCode": code, "status": "cancelled" })));
    }
    if status == "cancelled" || status == "expired" || status == "failed" {
        return Ok(ok(serde_json::json!({ "orderCode": code, "status": status })));
    }

    Err(AppError::bad_request(
        "Pembayaran yang sudah lunas tidak dapat dibatalkan langsung. Gunakan fitur Refund.",
    ))
}

pub async fn list_payments(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer, Role::Admin])?;
    let rows: Vec<PaymentDto> = if claims.role == Role::Admin {
        let sql = format!("SELECT {PAYMENT_COLS} FROM payments ORDER BY created_at DESC LIMIT 500");
        sqlx::query_as(&sql).fetch_all(&state.pool).await?
    } else {
        let org_id = claims.organizer_id_required()?;
        let sql = format!(
            "SELECT {PAYMENT_COLS} FROM payments WHERE organizer_id = $1 ORDER BY created_at DESC LIMIT 500"
        );
        sqlx::query_as(&sql).bind(org_id).fetch_all(&state.pool).await?
    };
    Ok(ok(rows))
}

pub async fn request_refund(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(req): Json<RequestRefundRequest>,
) -> AppResult<impl IntoResponse> {
    let mut tx = state.pool.begin().await?;
    let pay: Option<(Uuid, Option<Uuid>, String, i64, String)> = sqlx::query_as(
        "SELECT id, owner_user_id, buyer_email, gross_amount, status
           FROM payments
          WHERE UPPER(order_code) = UPPER($1)
          FOR UPDATE",
    )
    .bind(req.order_code.trim())
    .fetch_optional(&mut *tx)
    .await?;

    let Some((payment_id, owner_id, buyer_email, gross_amount, status)) = pay else {
        return Err(AppError::not_found("Transaksi tidak ditemukan"));
    };
    let is_owner = owner_id == Some(claims.user_id()) || buyer_email.eq_ignore_ascii_case(&claims.email);
    if !is_owner && claims.role != Role::Admin {
        return Err(AppError::forbidden("Kamu tidak berhak mengajukan refund untuk pesanan ini"));
    }
    if status != "paid" {
        return Err(AppError::conflict("Hanya transaksi berstatus lunas yang dapat diajukan refund"));
    }

    sqlx::query("UPDATE payments SET status = 'refund_requested', updated_at = now() WHERE id = $1")
        .bind(payment_id)
        .execute(&mut *tx)
        .await?;

    let refund_id = Uuid::new_v4();
    let row: RefundDto = sqlx::query_as(
        "INSERT INTO refunds (id, payment_id, order_code, idempotency_key, requested_by, amount, reason, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'requested')
         RETURNING id, payment_id, order_code, requested_by, amount, reason, status, decided_by, decided_at, created_at",
    )
    .bind(refund_id)
    .bind(payment_id)
    .bind(req.order_code.trim().to_ascii_uppercase())
    .bind(req.idempotency_key.as_deref())
    .bind(claims.user_id())
    .bind(gross_amount)
    .bind(req.reason.trim())
    .fetch_one(&mut *tx)
    .await?;

    tx.commit().await?;
    Ok(created(row))
}

pub async fn list_refunds(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer, Role::Admin])?;
    let rows: Vec<RefundDto> = if claims.role == Role::Admin {
        sqlx::query_as(
            "SELECT id, payment_id, order_code, requested_by, amount, reason, status, decided_by, decided_at, created_at
               FROM refunds
              ORDER BY created_at DESC",
        )
        .fetch_all(&state.pool)
        .await?
    } else {
        let org_id = claims.organizer_id_required()?;
        sqlx::query_as(
            "SELECT r.id, r.payment_id, r.order_code, r.requested_by, r.amount, r.reason, r.status, r.decided_by, r.decided_at, r.created_at
               FROM refunds r
               JOIN payments p ON p.id = r.payment_id
              WHERE p.organizer_id = $1
              ORDER BY r.created_at DESC",
        )
        .bind(org_id)
        .fetch_all(&state.pool)
        .await?
    };
    Ok(ok(rows))
}

pub async fn decide_refund(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(refund_id): Path<Uuid>,
    Json(req): Json<DecideRefundRequest>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer, Role::Admin])?;
    if !matches!(req.decision.as_str(), "approved" | "rejected") {
        return Err(AppError::bad_request("Keputusan harus 'approved' atau 'rejected'"));
    }

    let mut tx = state.pool.begin().await?;
    type RefRow = (Uuid, Uuid, Uuid, Uuid, Uuid, String, i32, i64, String);
    let row: Option<RefRow> = sqlx::query_as(
        "SELECT r.payment_id, p.booking_id, p.organizer_id, p.event_id, p.ticket_category_id,
                p.order_code, p.qty, p.net_organizer_amount, r.status
           FROM refunds r
           JOIN payments p ON p.id = r.payment_id
          WHERE r.id = $1
          FOR UPDATE",
    )
    .bind(refund_id)
    .fetch_optional(&mut *tx)
    .await?;

    let Some((payment_id, booking_id, organizer_id, event_id, tc_id, order_code, qty, net_amt, cur)) = row else {
        return Err(AppError::not_found("Pengajuan refund tidak ditemukan"));
    };
    if claims.role == Role::Organizer && claims.organizer_id != Some(organizer_id) {
        return Err(AppError::forbidden("Refund bukan milik organizer kamu"));
    }
    if cur != "requested" {
        return Err(AppError::conflict("Pengajuan refund sudah diputuskan sebelumnya"));
    }

    sqlx::query(
        "UPDATE refunds SET status = $2, decided_by = $3, decided_at = now() WHERE id = $1",
    )
    .bind(refund_id)
    .bind(&req.decision)
    .bind(claims.user_id())
    .execute(&mut *tx)
    .await?;

    if req.decision == "approved" {
        sqlx::query("UPDATE payments SET status = 'refunded', updated_at = now() WHERE id = $1")
            .bind(payment_id)
            .execute(&mut *tx)
            .await?;

        debit_wallet(
            &mut tx,
            organizer_id,
            net_amt,
            "debit_refund",
            refund_id,
            &format!("Refund disetujui untuk pesanan {order_code}"),
        )
        .await?;

        let payload = json!({
            "refundId": refund_id,
            "paymentId": payment_id,
            "bookingId": booking_id,
            "orderCode": order_code,
            "eventId": event_id,
            "ticketCategoryId": tc_id,
            "qty": qty
        });
        outbox::enqueue(&mut *tx, routing::REFUND_APPROVED, &payload).await?;
    } else {
        sqlx::query("UPDATE payments SET status = 'paid', updated_at = now() WHERE id = $1")
            .bind(payment_id)
            .execute(&mut *tx)
            .await?;
    }

    tx.commit().await?;
    Ok(ok(json!({ "id": refund_id, "status": req.decision })))
}

pub async fn get_my_wallet(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer])?;
    let org_id = claims.organizer_id_required()?;

    let mut tx = state.pool.begin().await?;
    ensure_wallet(&mut tx, org_id).await?;
    tx.commit().await?;

    let wallet: WalletDto = sqlx::query_as(
        "SELECT organizer_id, available_balance, pending_balance, total_withdrawn, updated_at
           FROM organizer_wallets
          WHERE organizer_id = $1",
    )
    .bind(org_id)
    .fetch_one(&state.pool)
    .await?;

    let ledgers: Vec<WalletLedgerDto> = sqlx::query_as(
        "SELECT id, organizer_id, entry_type, amount, balance_after, reference_id, description, created_at
           FROM wallet_ledgers
          WHERE organizer_id = $1
          ORDER BY created_at DESC
          LIMIT 100",
    )
    .bind(org_id)
    .fetch_all(&state.pool)
    .await?;

    Ok(ok(json!({ "wallet": wallet, "ledgers": ledgers })))
}

pub async fn list_withdrawals(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer, Role::Admin])?;
    let rows: Vec<WithdrawalDto> = if claims.role == Role::Admin {
        sqlx::query_as(
            "SELECT id, organizer_id, organizer_name, amount, bank_code, account_number,
                    account_holder_name, payout_reference, status, created_at, processed_at
               FROM withdrawals
              ORDER BY created_at DESC",
        )
        .fetch_all(&state.pool)
        .await?
    } else {
        let org_id = claims.organizer_id_required()?;
        sqlx::query_as(
            "SELECT id, organizer_id, organizer_name, amount, bank_code, account_number,
                    account_holder_name, payout_reference, status, created_at, processed_at
               FROM withdrawals
              WHERE organizer_id = $1
              ORDER BY created_at DESC",
        )
        .bind(org_id)
        .fetch_all(&state.pool)
        .await?
    };
    Ok(ok(rows))
}

pub async fn request_withdrawal(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(req): Json<RequestWithdrawalRequest>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer])?;
    let org_id = claims.organizer_id_required()?;
    let settings = load_settings(&state.pool).await?;
    if req.amount < settings.min_withdraw {
        return Err(AppError::bad_request(format!(
            "Nominal pencairan minimal Rp{}",
            settings.min_withdraw
        )));
    }
    if req.bank_code.trim().is_empty() || req.account_number.trim().len() < 6 {
        return Err(AppError::bad_request("Data rekening bank tidak valid"));
    }

    let wd_id = Uuid::new_v4();
    let org_name = req
        .organizer_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(&claims.name);

    let mut tx = state.pool.begin().await?;
    debit_wallet(
        &mut tx,
        org_id,
        req.amount,
        "debit_withdrawal",
        wd_id,
        &format!("Pengajuan pencairan ke {} {}", req.bank_code.trim(), req.account_number.trim()),
    )
    .await?;

    let row: WithdrawalDto = sqlx::query_as(
        "INSERT INTO withdrawals
            (id, organizer_id, organizer_name, amount, bank_code, account_number, account_holder_name, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'pending')
         RETURNING id, organizer_id, organizer_name, amount, bank_code, account_number,
                   account_holder_name, payout_reference, status, created_at, processed_at",
    )
    .bind(wd_id)
    .bind(org_id)
    .bind(org_name)
    .bind(req.amount)
    .bind(req.bank_code.trim().to_ascii_uppercase())
    .bind(req.account_number.trim())
    .bind(req.account_holder_name.trim())
    .fetch_one(&mut *tx)
    .await?;

    tx.commit().await?;
    Ok(created(row))
}

pub async fn decide_withdrawal(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(wd_id): Path<Uuid>,
    Json(req): Json<DecideWithdrawalRequest>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Admin])?;
    if !matches!(req.decision.as_str(), "processed" | "rejected") {
        return Err(AppError::bad_request("Keputusan harus 'processed' atau 'rejected'"));
    }

    let mut tx = state.pool.begin().await?;
    let row: Option<(Uuid, i64, String)> = sqlx::query_as(
        "SELECT organizer_id, amount, status FROM withdrawals WHERE id = $1 FOR UPDATE",
    )
    .bind(wd_id)
    .fetch_optional(&mut *tx)
    .await?;

    let Some((org_id, amount, cur_status)) = row else {
        return Err(AppError::not_found("Pengajuan pencairan tidak ditemukan"));
    };
    if cur_status != "pending" {
        return Err(AppError::conflict("Pengajuan pencairan sudah diproses"));
    }

    let payout_ref = if req.decision == "processed" {
        Some(
            req.payout_reference
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_string)
                .unwrap_or_else(|| format!("PAYOUT-{}", &wd_id.simple().to_string()[..8].to_ascii_uppercase())),
        )
    } else {
        None
    };

    sqlx::query(
        "UPDATE withdrawals
            SET status = $2, payout_reference = $3, processed_by = $4, processed_at = now()
          WHERE id = $1",
    )
    .bind(wd_id)
    .bind(&req.decision)
    .bind(&payout_ref)
    .bind(claims.user_id())
    .execute(&mut *tx)
    .await?;

    if req.decision == "processed" {
        sqlx::query(
            "UPDATE organizer_wallets
                SET total_withdrawn = total_withdrawn + $2, updated_at = now()
              WHERE organizer_id = $1",
        )
        .bind(org_id)
        .bind(amount)
        .execute(&mut *tx)
        .await?;
    } else {
        credit_wallet(
            &mut tx,
            org_id,
            amount,
            "credit_withdrawal_rejected",
            wd_id,
            "Pengembalian saldo: pengajuan pencairan ditolak",
        )
        .await?;
    }

    tx.commit().await?;
    Ok(ok(json!({ "id": wd_id, "status": req.decision, "payoutReference": payout_ref })))
}

pub async fn admin_revenue(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Admin])?;
    let totals: (i64, i64, i64, i64, i64) = sqlx::query_as(
        "SELECT COALESCE(SUM(gross_amount), 0)::BIGINT,
                COALESCE(SUM(service_fee), 0)::BIGINT,
                COALESCE(SUM(platform_commission), 0)::BIGINT,
                COALESCE(SUM(net_organizer_amount), 0)::BIGINT,
                COUNT(*)::BIGINT
           FROM payments
          WHERE status = 'paid'",
    )
    .fetch_one(&state.pool)
    .await?;

    let pending_wd: i64 = sqlx::query_scalar(
        "SELECT COALESCE(SUM(amount), 0)::BIGINT FROM withdrawals WHERE status = 'pending'",
    )
    .fetch_one(&state.pool)
    .await?;

    Ok(ok(json!({
        "gmv": totals.0,
        "serviceFeeRevenue": totals.1,
        "commissionRevenue": totals.2,
        "platformRevenue": totals.1 + totals.2,
        "netOrganizerPayout": totals.3,
        "paidTransactions": totals.4,
        "pendingWithdrawals": pending_wd
    })))
}

pub async fn get_settings(State(state): State<AppState>) -> AppResult<impl IntoResponse> {
    Ok(ok(load_settings(&state.pool).await?))
}

pub async fn update_settings(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(req): Json<PlatformSettingsDto>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Admin])?;
    if req.commission_pct < 0.0 || req.commission_pct > 30.0 || req.min_withdraw < 10_000 {
        return Err(AppError::bad_request("Parameter pengaturan platform tidak valid"));
    }
    sqlx::query(
        "UPDATE platform_settings
            SET commission_pct = $1,
                service_fee_per_ticket = $2,
                min_withdraw = $3,
                support_email = $4,
                require_otp = $5,
                auto_approve_event = $6,
                maintenance_mode = $7,
                updated_at = now()
          WHERE id = 1",
    )
    .bind(req.commission_pct)
    .bind(req.service_fee_per_ticket)
    .bind(req.min_withdraw)
    .bind(req.support_email.trim())
    .bind(req.require_otp)
    .bind(req.auto_approve_event)
    .bind(req.maintenance_mode)
    .execute(&state.pool)
    .await?;

    Ok(ok(load_settings(&state.pool).await?))
}
