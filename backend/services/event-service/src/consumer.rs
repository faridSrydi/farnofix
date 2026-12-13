use farnovix_common::{
    inbox,
    messaging::{routing, ConsumerConfig, EventEnvelope, HandlerError, run_consumer},
};
use serde::Deserialize;
use uuid::Uuid;

use crate::handlers::AppState;

const CONSUMER_NAME: &str = "event-service.sold-sync";

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SoldDeltaEvent {
    ticket_category_id: Uuid,
    qty: i32,
}

pub fn spawn_sold_sync_consumer(rmq_url: String, state: AppState) {
    let cfg = ConsumerConfig::new(
        "event.sold_sync",
        &[routing::PAYMENT_COMPLETED, routing::REFUND_APPROVED],
    );
    tokio::spawn(async move {
        run_consumer(rmq_url, cfg, move |envelope: EventEnvelope| {
            let state = state.clone();
            async move { handle_event(&state, envelope).await }
        })
        .await;
    });
}

async fn handle_event(state: &AppState, envelope: EventEnvelope) -> Result<(), HandlerError> {
    let payload: SoldDeltaEvent = envelope
        .decode()
        .map_err(|e| HandlerError::fatal(anyhow::anyhow!("invalid sold sync payload: {e}")))?;

    let mut tx = state.pool.begin().await?;
    if !inbox::mark_processed(&mut *tx, envelope.event_id, CONSUMER_NAME).await? {
        return Ok(());
    }

    match envelope.event_type.as_str() {
        routing::PAYMENT_COMPLETED => {
            sqlx::query(
                "UPDATE ticket_categories
                    SET sold = LEAST(quota, sold + $2), updated_at = now()
                  WHERE id = $1",
            )
            .bind(payload.ticket_category_id)
            .bind(payload.qty)
            .execute(&mut *tx)
            .await?;
        }
        routing::REFUND_APPROVED => {
            sqlx::query(
                "UPDATE ticket_categories
                    SET sold = GREATEST(0, sold - $2), updated_at = now()
                  WHERE id = $1",
            )
            .bind(payload.ticket_category_id)
            .bind(payload.qty)
            .execute(&mut *tx)
            .await?;
        }
        _ => {}
    }

    tx.commit().await?;
    state.invalidate_catalog_cache().await;
    Ok(())
}
