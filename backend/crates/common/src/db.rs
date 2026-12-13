//! Helper koneksi PostgreSQL (satu pool per service, database-per-service).

use std::time::Duration;

use sqlx::{postgres::PgPoolOptions, PgPool};

/// Buat pool Postgres. Service sengaja TIDAK crash bila DB belum siap saat start:
/// mencoba beberapa kali dengan jeda, lalu menyerah dengan error jelas.
pub async fn connect_pool(url: &str, max_connections: u32, attempts: u32) -> anyhow::Result<PgPool> {
    let attempts = attempts.max(1);
    let mut last_err = None;
    for attempt in 1..=attempts {
        match PgPoolOptions::new()
            .max_connections(max_connections)
            .acquire_timeout(Duration::from_secs(5))
            .connect(url)
            .await
        {
            Ok(pool) => return Ok(pool),
            Err(e) => {
                tracing::warn!(attempt, attempts, error = %e, "gagal terhubung ke database, mencoba lagi");
                last_err = Some(e);
                if attempt < attempts {
                    tokio::time::sleep(Duration::from_secs(2)).await;
                }
            }
        }
    }
    Err(anyhow::anyhow!(
        "tidak dapat terhubung ke database setelah {attempts} percobaan: {}",
        last_err.map(|e| e.to_string()).unwrap_or_default()
    ))
}
