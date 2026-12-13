//! Idempotent Inbox: mencegah satu event diproses dua kali.
//!
//! RabbitMQ menjamin *at-least-once*, jadi duplikat bisa terjadi (retry, redelivery,
//! crash setelah proses sebelum ack). Consumer harus memanggil [`mark_processed`]
//! DI DALAM transaksi yang sama dengan efek bisnisnya:
//!
//! ```ignore
//! let mut tx = pool.begin().await?;
//! if !inbox::mark_processed(&mut *tx, envelope.event_id, "ticket-service").await? {
//!     return Ok(()); // duplikat → abaikan (tetap ack)
//! }
//! // ... efek bisnis (mis. terbitkan tiket) memakai &mut *tx ...
//! tx.commit().await?;
//! ```

use sqlx::PgExecutor;
use uuid::Uuid;

/// DDL standar yang disalin ke migrasi service consumer.
pub const INBOX_DDL: &str = r#"
CREATE TABLE IF NOT EXISTS processed_events (
    event_id     UUID        NOT NULL,
    consumer     TEXT        NOT NULL,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (event_id, consumer)
);
"#;

/// `true` bila event BARU (berhasil dicatat); `false` bila sudah pernah diproses oleh `consumer` ini.
pub async fn mark_processed<'e, E>(executor: E, event_id: Uuid, consumer: &str) -> Result<bool, sqlx::Error>
where
    E: PgExecutor<'e>,
{
    let result = sqlx::query(
        "INSERT INTO processed_events (event_id, consumer) VALUES ($1, $2)
         ON CONFLICT (event_id, consumer) DO NOTHING",
    )
    .bind(event_id)
    .bind(consumer)
    .execute(executor)
    .await?;
    Ok(result.rows_affected() == 1)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ddl_uses_composite_primary_key() {
        assert!(INBOX_DDL.contains("PRIMARY KEY (event_id, consumer)"));
    }
}
