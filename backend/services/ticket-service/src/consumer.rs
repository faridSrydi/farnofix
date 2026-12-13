use farnovix_common::{
    inbox,
    messaging::{routing, ConsumerConfig, EventEnvelope, HandlerError, run_consumer},
};
use serde::Deserialize;
use sqlx::PgPool;
use uuid::Uuid;

use crate::models::sign_qr;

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
    participants: Vec<ParticipantItem>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RefundApprovedPayload {
    order_code: String,
}

pub fn spawn_ticket_consumer(rmq_url: String, pool: PgPool, qr_secret: String) {
    let cfg = ConsumerConfig::new(
        "ticket.payment_events",
        &[routing::PAYMENT_COMPLETED, routing::REFUND_APPROVED],
    );
    tokio::spawn(async move {
        run_consumer(rmq_url, cfg, move |envelope: EventEnvelope| {
            let pool = pool.clone();
            let secret = qr_secret.clone();
            async move { handle_event(&pool, &secret, envelope).await }
        })
        .await;
    });
}

async fn handle_event(pool: &PgPool, qr_secret: &str, envelope: EventEnvelope) -> Result<(), HandlerError> {
    let mut tx = pool.begin().await?;
    if !inbox::mark_processed(&mut *tx, envelope.event_id, CONSUMER_NAME).await? {
        return Ok(());
    }

    match envelope.event_type.as_str() {
        routing::PAYMENT_COMPLETED => {
            let p: PaymentCompletedPayload = envelope
                .decode()
                .map_err(|e| HandlerError::fatal(anyhow::anyhow!("invalid payment.completed payload: {e}")))?;

            let count = p.qty.max(1);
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

                let ticket_code = format!("{}-{:02}", p.order_code.to_ascii_uppercase(), seq);
                let qr_sig = sign_qr(qr_secret, &ticket_code, p.event_id);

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
                .bind(p.order_code.to_ascii_uppercase())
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
            }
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

    tx.commit().await?;
    Ok(())
}
