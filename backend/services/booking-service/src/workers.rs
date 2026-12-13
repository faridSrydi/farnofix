use std::time::Duration;

use farnovix_common::{
    inbox,
    messaging::{routing, ConsumerConfig, EventEnvelope, HandlerError, run_consumer},
};
use serde::Deserialize;
use sqlx::PgPool;
use uuid::Uuid;

const CONSUMER_NAME: &str = "booking-service.sync";

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TicketQuotaSyncPayload {
    ticket_category_id: Uuid,
    event_id: Uuid,
    organizer_id: Uuid,
    ticket_name: String,
    unit_price: i64,
    quota: i32,
    sold: i32,
    active: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PaymentSettlementPayload {
    booking_id: Uuid,
    ticket_category_id: Uuid,
    qty: i32,
}

/// RabbitMQ consumer keeping `ticket_quotas` & `bookings.status` synced asynchronously.
pub fn spawn_booking_consumer(rmq_url: String, pool: PgPool) {
    let cfg = ConsumerConfig::new(
        "booking.events_sync",
        &[
            routing::TICKET_QUOTA_SYNCED,
            routing::PAYMENT_COMPLETED,
            routing::REFUND_APPROVED,
        ],
    );
    tokio::spawn(async move {
        run_consumer(rmq_url, cfg, move |envelope: EventEnvelope| {
            let pool = pool.clone();
            async move { handle_event(&pool, envelope).await }
        })
        .await;
    });
}

async fn handle_event(pool: &PgPool, envelope: EventEnvelope) -> Result<(), HandlerError> {
    let mut tx = pool.begin().await?;
    if !inbox::mark_processed(&mut *tx, envelope.event_id, CONSUMER_NAME).await? {
        return Ok(());
    }

    match envelope.event_type.as_str() {
        routing::TICKET_QUOTA_SYNCED => {
            let p: TicketQuotaSyncPayload = envelope
                .decode()
                .map_err(|e| HandlerError::fatal(anyhow::anyhow!("invalid quota sync payload: {e}")))?;
            sqlx::query(
                "INSERT INTO ticket_quotas
                    (ticket_category_id, event_id, organizer_id, ticket_name, unit_price, quota, reserved, sold, active, updated_at)
                 VALUES ($1,$2,$3,$4,$5,$6,0,$7,$8,now())
                 ON CONFLICT (ticket_category_id) DO UPDATE
                    SET ticket_name = EXCLUDED.ticket_name,
                        unit_price = EXCLUDED.unit_price,
                        quota = EXCLUDED.quota,
                        active = EXCLUDED.active,
                        updated_at = now()",
            )
            .bind(p.ticket_category_id)
            .bind(p.event_id)
            .bind(p.organizer_id)
            .bind(&p.ticket_name)
            .bind(p.unit_price)
            .bind(p.quota)
            .bind(p.sold)
            .bind(p.active)
            .execute(&mut *tx)
            .await?;
        }
        routing::PAYMENT_COMPLETED => {
            let p: PaymentSettlementPayload = envelope
                .decode()
                .map_err(|e| HandlerError::fatal(anyhow::anyhow!("invalid payment payload: {e}")))?;
            let updated: Option<(String,)> = sqlx::query_as(
                "UPDATE bookings
                    SET status = 'paid', updated_at = now()
                  WHERE id = $1 AND status = 'pending'
                  RETURNING order_code",
            )
            .bind(p.booking_id)
            .fetch_optional(&mut *tx)
            .await?;

            if updated.is_some() {
                sqlx::query(
                    "UPDATE ticket_quotas
                        SET reserved = GREATEST(0, reserved - $2),
                            sold = LEAST(quota, sold + $2),
                            updated_at = now()
                      WHERE ticket_category_id = $1",
                )
                .bind(p.ticket_category_id)
                .bind(p.qty)
                .execute(&mut *tx)
                .await?;
            }
        }
        routing::REFUND_APPROVED => {
            let p: PaymentSettlementPayload = envelope
                .decode()
                .map_err(|e| HandlerError::fatal(anyhow::anyhow!("invalid refund payload: {e}")))?;
            let updated: Option<(String,)> = sqlx::query_as(
                "UPDATE bookings
                    SET status = 'refunded', updated_at = now()
                  WHERE id = $1 AND status IN ('paid', 'refund_requested')
                  RETURNING order_code",
            )
            .bind(p.booking_id)
            .fetch_optional(&mut *tx)
            .await?;

            if updated.is_some() {
                sqlx::query(
                    "UPDATE ticket_quotas
                        SET sold = GREATEST(0, sold - $2),
                            updated_at = now()
                      WHERE ticket_category_id = $1",
                )
                .bind(p.ticket_category_id)
                .bind(p.qty)
                .execute(&mut *tx)
                .await?;
            }
        }
        _ => {}
    }

    tx.commit().await?;
    Ok(())
}

/// Background worker: releases expired `pending` bookings back into available quota.
pub fn spawn_expiry_worker(pool: PgPool) {
    tokio::spawn(async move {
        loop {
            if let Err(e) = release_expired_once(&pool).await {
                tracing::warn!(error = %e, "gagal melepas booking kedaluwarsa");
            }
            tokio::time::sleep(Duration::from_secs(15)).await;
        }
    });
}

pub async fn release_expired_once(pool: &PgPool) -> anyhow::Result<usize> {
    let mut tx = pool.begin().await?;
    let expired: Vec<(Uuid, Uuid, i32, Option<Uuid>)> = sqlx::query_as(
        "SELECT id, ticket_category_id, qty, voucher_id
           FROM bookings
          WHERE status = 'pending' AND expires_at <= now()
          ORDER BY expires_at ASC
          LIMIT 50
          FOR UPDATE SKIP LOCKED",
    )
    .fetch_all(&mut *tx)
    .await?;

    let count = expired.len();
    for (booking_id, tc_id, qty, voucher_id) in expired {
        sqlx::query("UPDATE bookings SET status = 'expired', updated_at = now() WHERE id = $1")
            .bind(booking_id)
            .execute(&mut *tx)
            .await?;
        sqlx::query(
            "UPDATE ticket_quotas
                SET reserved = GREATEST(0, reserved - $2), updated_at = now()
              WHERE ticket_category_id = $1",
        )
        .bind(tc_id)
        .bind(qty)
        .execute(&mut *tx)
        .await?;
        if let Some(vid) = voucher_id {
            sqlx::query("UPDATE vouchers SET used = GREATEST(0, used - 1), updated_at = now() WHERE id = $1")
                .bind(vid)
                .execute(&mut *tx)
                .await?;
        }
    }

    tx.commit().await?;
    if count > 0 {
        tracing::info!(count, "booking kedaluwarsa dilepas kembali ke kuota");
    }
    Ok(count)
}
