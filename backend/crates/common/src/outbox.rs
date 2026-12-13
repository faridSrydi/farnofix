//! Transactional Outbox.
//!
//! Masalah: menyimpan status `paid` ke DB lalu mem-publish ke RabbitMQ adalah dua langkah;
//! bila RabbitMQ putus di antaranya, DB & antrean tidak sinkron.
//! Solusi: tulis event ke tabel `outbox_events` DI TRANSAKSI YANG SAMA dengan perubahan bisnis.
//! Worker (`run_outbox_relay`) lalu mengirimnya ke RabbitMQ sampai sukses (at-least-once).
//! Consumer dedup memakai `event_id` (lihat `inbox`).

use std::{sync::Arc, time::Duration};

use chrono::{DateTime, Utc};
use sqlx::{PgExecutor, PgPool};
use uuid::Uuid;

use crate::messaging::{EventEnvelope, Publisher};

/// DDL standar yang disalin ke migrasi service yang memakai outbox.
pub const OUTBOX_DDL: &str = r#"
CREATE TABLE IF NOT EXISTS outbox_events (
    id           UUID PRIMARY KEY,
    event_type   TEXT        NOT NULL,
    payload      JSONB       NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    published_at TIMESTAMPTZ,
    attempts     INT         NOT NULL DEFAULT 0,
    last_error   TEXT
);
CREATE INDEX IF NOT EXISTS idx_outbox_unpublished
    ON outbox_events (created_at, id) WHERE published_at IS NULL;
"#;

/// Simpan event ke outbox. Panggil dengan `&mut *tx` agar ikut transaksi bisnis.
pub async fn enqueue<'e, E>(executor: E, event_type: &str, payload: &serde_json::Value) -> Result<Uuid, sqlx::Error>
where
    E: PgExecutor<'e>,
{
    let id = Uuid::new_v4();
    sqlx::query("INSERT INTO outbox_events (id, event_type, payload) VALUES ($1, $2, $3)")
        .bind(id)
        .bind(event_type)
        .bind(payload)
        .execute(executor)
        .await?;
    Ok(id)
}

#[derive(Debug, Clone)]
pub struct RelayConfig {
    pub batch_size: i64,
    /// Jeda polling saat outbox kosong.
    pub poll_interval: Duration,
    /// Jeda setelah gagal publish (broker mati).
    pub failure_backoff: Duration,
}

impl Default for RelayConfig {
    fn default() -> Self {
        Self {
            batch_size: 50,
            poll_interval: Duration::from_millis(500),
            failure_backoff: Duration::from_secs(2),
        }
    }
}

type OutboxRow = (Uuid, String, serde_json::Value, DateTime<Utc>);

/// Kirim satu batch event yang belum terpublish, berurutan. Mengembalikan jumlah yang sukses.
/// Memakai `FOR UPDATE SKIP LOCKED` sehingga aman dijalankan oleh banyak instance service.
/// Bila publish gagal: catat error, hentikan batch (urutan terjaga), kembalikan `Err`.
pub async fn relay_once(pool: &PgPool, publisher: &Publisher, batch_size: i64) -> anyhow::Result<usize> {
    let mut tx = pool.begin().await?;
    let rows: Vec<OutboxRow> = sqlx::query_as(
        "SELECT id, event_type, payload, created_at
           FROM outbox_events
          WHERE published_at IS NULL
          ORDER BY created_at, id
          LIMIT $1
          FOR UPDATE SKIP LOCKED",
    )
    .bind(batch_size)
    .fetch_all(&mut *tx)
    .await?;

    let mut published = 0usize;
    for (id, event_type, payload, created_at) in rows {
        let envelope = EventEnvelope { event_id: id, event_type, occurred_at: created_at, payload };
        match publisher.publish(&envelope).await {
            Ok(()) => {
                sqlx::query(
                    "UPDATE outbox_events
                        SET published_at = now(), attempts = attempts + 1, last_error = NULL
                      WHERE id = $1",
                )
                .bind(id)
                .execute(&mut *tx)
                .await?;
                published += 1;
            }
            Err(e) => {
                sqlx::query("UPDATE outbox_events SET attempts = attempts + 1, last_error = $2 WHERE id = $1")
                    .bind(id)
                    .bind(e.to_string())
                    .execute(&mut *tx)
                    .await?;
                tx.commit().await?;
                return Err(e);
            }
        }
    }
    tx.commit().await?;
    Ok(published)
}

/// Worker latar belakang: jalankan dengan `tokio::spawn(run_outbox_relay(...))`.
pub async fn run_outbox_relay(pool: PgPool, publisher: Arc<Publisher>, cfg: RelayConfig) {
    loop {
        match relay_once(&pool, &publisher, cfg.batch_size).await {
            Ok(0) => tokio::time::sleep(cfg.poll_interval).await,
            Ok(n) => tracing::debug!(count = n, "outbox: event terkirim"),
            Err(e) => {
                tracing::warn!(error = %e, "outbox relay gagal; mencoba lagi");
                tokio::time::sleep(cfg.failure_backoff).await;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ddl_defines_unpublished_partial_index() {
        assert!(OUTBOX_DDL.contains("outbox_events"));
        assert!(OUTBOX_DDL.contains("WHERE published_at IS NULL"));
    }

    #[test]
    fn relay_defaults_are_sane() {
        let cfg = RelayConfig::default();
        assert!(cfg.batch_size > 0);
        assert!(cfg.poll_interval < cfg.failure_backoff);
    }
}
