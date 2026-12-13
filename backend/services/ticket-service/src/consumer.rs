use std::sync::Arc;

use farnovix_common::{
    inbox,
    messaging::{routing, ConsumerConfig, EventEnvelope, HandlerError, Publisher, run_consumer},
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use crate::models::{format_qr_payload, sign_qr};

const CONSUMER_NAME: &str = "ticket-service.issuance";

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ParticipantItem {
    seq_no: i32,
    participant_name: String,
    participant_email: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PaymentCompletedPayload {
    booking_id: Uuid,
    order_code: String,
    owner_user_id: Option<Uuid>,
    organizer_id: Uuid,
    event_id: Uuid,
    ticket_category_id: Uuid,
    ticket_name: String,
    qty: i32,
    buyer_name: String,
    buyer_email: String,
    #[serde(default)]
    total: i64,
    #[serde(default)]
    participants: Vec<ParticipantItem>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct IssuedTicketItem {
    ticket_code: String,
    attendee_name: String,
    attendee_email: String,
    qr_payload: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RefundApprovedPayload {
    order_code: String,
}

pub fn spawn_ticket_consumer(
    rmq_url: String,
    pool: PgPool,
    qr_secret: String,
    publisher: Arc<Publisher>,
) {
    let cfg = ConsumerConfig::new(
        "ticket.payment_events",
        &[routing::PAYMENT_COMPLETED, routing::REFUND_APPROVED],
    );
    tokio::spawn(async move {
        run_consumer(rmq_url, cfg, move |envelope: EventEnvelope| {
            let pool = pool.clone();
            let secret = qr_secret.clone();
            let publisher = publisher.clone();
            async move { handle_event(&pool, &secret, &publisher, envelope).await }
        })
        .await;
    });
}

async fn handle_event(
    pool: &PgPool,
    qr_secret: &str,
    publisher: &Publisher,
    envelope: EventEnvelope,
) -> Result<(), HandlerError> {
    let mut tx = pool.begin().await?;
    if !inbox::mark_processed(&mut *tx, envelope.event_id, CONSUMER_NAME).await? {
        return Ok(());
    }

    let mut issued_envelope: Option<EventEnvelope> = None;

    match envelope.event_type.as_str() {
        routing::PAYMENT_COMPLETED => {
            let p: PaymentCompletedPayload = envelope
                .decode()
                .map_err(|e| HandlerError::fatal(anyhow::anyhow!("invalid payment.completed payload: {e}")))?;

            let count = p.qty.max(1);
            let order_upper = p.order_code.to_ascii_uppercase();
            let mut issued_items: Vec<IssuedTicketItem> = Vec::with_capacity(count as usize);

            for i in 0..count {
                let seq = i + 1;
                let (att_name, att_email) = p
                    .participants
                    .iter()
                    .find(|x| x.seq_no == seq)
                    .map(|x| (x.participant_name.clone(), x.participant_email.clone()))
                    .unwrap_or_else(|| {
                        let name = if i == 0 {
                            p.buyer_name.clone()
                        } else {
                            format!("Peserta {seq}")
                        };
                        (name, p.buyer_email.clone())
                    });

                let ticket_code = format!("{order_upper}-{seq:02}");
                let qr_sig = sign_qr(qr_secret, &ticket_code, p.event_id);
                let qr_payload = format_qr_payload(&ticket_code, p.event_id, &qr_sig);

                sqlx::query(
                    "INSERT INTO tickets
                        (id, ticket_code, order_code, booking_id, owner_user_id, organizer_id,
                         event_id, ticket_category_id, ticket_name, is_invitation, buyer_email,
                         attendee_name, attendee_email, qr_signature, payment_status)
                     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,FALSE,$10,$11,$12,$13,'paid')
                     ON CONFLICT (ticket_code) DO NOTHING",
                )
                .bind(Uuid::new_v4())
                .bind(&ticket_code)
                .bind(&order_upper)
                .bind(p.booking_id)
                .bind(p.owner_user_id)
                .bind(p.organizer_id)
                .bind(p.event_id)
                .bind(p.ticket_category_id)
                .bind(&p.ticket_name)
                .bind(p.buyer_email.to_ascii_lowercase())
                .bind(&att_name)
                .bind(att_email.to_ascii_lowercase())
                .bind(&qr_sig)
                .execute(&mut *tx)
                .await?;

                issued_items.push(IssuedTicketItem {
                    ticket_code,
                    attendee_name: att_name,
                    attendee_email: att_email.to_ascii_lowercase(),
                    qr_payload,
                });
            }

            // Prepare ticket.issued event for notification-service (E-Ticket + QR Code email)
            let issued_payload = json!({
                "orderCode": order_upper,
                "bookingId": p.booking_id,
                "eventId": p.event_id,
                "ticketName": p.ticket_name,
                "qty": count,
                "total": p.total,
                "buyerName": p.buyer_name,
                "buyerEmail": p.buyer_email.to_ascii_lowercase(),
                "tickets": issued_items,
            });
            issued_envelope = Some(EventEnvelope::new(routing::TICKET_ISSUED, issued_payload));

            tracing::info!(order_code = %p.order_code, qty = count, "e-tickets generated via RabbitMQ");
        }
        routing::REFUND_APPROVED => {
            let p: RefundApprovedPayload = envelope
                .decode()
                .map_err(|e| HandlerError::fatal(anyhow::anyhow!("invalid refund.approved payload: {e}")))?;

            sqlx::query(
                "UPDATE tickets
                    SET payment_status = 'refunded'
                  WHERE UPPER(order_code) = UPPER($1)",
            )
            .bind(&p.order_code)
            .execute(&mut *tx)
            .await?;
            tracing::info!(order_code = %p.order_code, "tickets voided after refund");
        }
        _ => {}
    }

    // Publish ticket.issued with broker confirm BEFORE committing inbox tx so transient broker errors trigger clean retry
    if let Some(ref ev) = issued_envelope {
        publisher
            .publish(ev)
            .await
            .map_err(|e| HandlerError::retry(anyhow::anyhow!("failed publishing ticket.issued: {e}")))?;
    }

    tx.commit().await?;
    Ok(())
}
