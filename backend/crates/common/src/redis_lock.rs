//! Redis Distributed Lock untuk kuota tiket (inti eksperimen jurnal).
//!
//! * Acquire : `SET lock:quota:{id} {token} NX PX {ttl}` (atomik, ber-TTL → anti-deadlock).
//! * Release : Lua script atomik — hanya menghapus kunci bila token MASIH milik pemanggil,
//!   sehingga lock yang sudah kedaluwarsa dan diambil pihak lain tidak ikut terhapus.
//! * Mode eksperimen `LOCK_MODE=redis|none`: `none` melewati lock sepenuhnya
//!   (baseline pembanding untuk membuktikan race condition / overselling).
//!
//! Redis mati → `503` cepat (bukan hang), sehingga kegagalan terisolasi.

use std::{future::Future, sync::OnceLock, time::Duration};

use redis::{aio::ConnectionManager, Script};
use uuid::Uuid;

use crate::{
    config::{env_or, env_parse},
    error::{AppError, AppResult},
};

const RELEASE_LUA: &str = r#"
if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("del", KEYS[1])
else
    return 0
end
"#;

static RELEASE_SCRIPT: OnceLock<Script> = OnceLock::new();

fn release_script() -> &'static Script {
    RELEASE_SCRIPT.get_or_init(|| Script::new(RELEASE_LUA))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LockMode {
    /// Pakai Redis Distributed Lock (produksi).
    Redis,
    /// Tanpa lock (baseline eksperimen race condition).
    None,
}

impl LockMode {
    pub fn parse(raw: &str) -> anyhow::Result<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "redis" => Ok(Self::Redis),
            "none" => Ok(Self::None),
            other => anyhow::bail!("LOCK_MODE tidak valid: `{other}` (gunakan `redis` atau `none`)"),
        }
    }
}

#[derive(Debug, Clone)]
pub struct LockConfig {
    pub mode: LockMode,
    /// Umur lock (TTL) dalam ms. Lock otomatis lepas bila pemegangnya crash.
    pub ttl_ms: u64,
    /// Maksimum percobaan acquire sebelum menyerah (`429`).
    pub retry_max: u32,
    /// Jeda dasar antar percobaan (ms); ditambah jitter acak 0..=jeda.
    pub retry_delay_ms: u64,
    /// Batas waktu tiap perintah Redis (ms) agar Redis mati tidak membuat request menggantung.
    pub command_timeout_ms: u64,
}

impl Default for LockConfig {
    fn default() -> Self {
        Self {
            mode: LockMode::Redis,
            ttl_ms: 5_000,
            retry_max: 40,
            retry_delay_ms: 25,
            command_timeout_ms: 1_500,
        }
    }
}

impl LockConfig {
    /// `LOCK_MODE`, `LOCK_TTL_MS`, `LOCK_RETRY_MAX`, `LOCK_RETRY_DELAY_MS`, `LOCK_CMD_TIMEOUT_MS`.
    pub fn from_env() -> anyhow::Result<Self> {
        let d = Self::default();
        Ok(Self {
            mode: LockMode::parse(&env_or("LOCK_MODE", "redis"))?,
            ttl_ms: env_parse("LOCK_TTL_MS", d.ttl_ms),
            retry_max: env_parse("LOCK_RETRY_MAX", d.retry_max),
            retry_delay_ms: env_parse("LOCK_RETRY_DELAY_MS", d.retry_delay_ms),
            command_timeout_ms: env_parse("LOCK_CMD_TIMEOUT_MS", d.command_timeout_ms),
        })
    }
}

struct Held {
    conn: ConnectionManager,
    key: String,
    token: String,
    cmd_timeout: Duration,
}

/// Bukti kepemilikan lock. Panggil [`LockGuard::release`] setelah selesai.
/// Bila lupa (atau terjadi panic), `Drop` mencoba melepas secara best-effort dan
/// TTL tetap menjadi jaring pengaman terakhir.
pub struct LockGuard {
    held: Option<Held>,
}

impl LockGuard {
    fn noop() -> Self {
        Self { held: None }
    }

    /// `true` bila guard ini tidak memegang lock Redis (mode `none`).
    pub fn is_noop(&self) -> bool {
        self.held.is_none()
    }

    /// Lepas lock. `true` bila lock memang masih milik kita dan berhasil dihapus;
    /// `false` bila sudah kedaluwarsa / diambil pihak lain / Redis bermasalah.
    pub async fn release(mut self) -> bool {
        match self.held.take() {
            None => true,
            Some(held) => release_held(held).await,
        }
    }
}

impl Drop for LockGuard {
    fn drop(&mut self) {
        if let Some(held) = self.held.take() {
            if let Ok(handle) = tokio::runtime::Handle::try_current() {
                handle.spawn(async move {
                    release_held(held).await;
                });
            }
        }
    }
}

async fn release_held(held: Held) -> bool {
    let mut conn = held.conn.clone();
    let fut = async {
        let res: redis::RedisResult<i32> = release_script()
            .key(&held.key)
            .arg(&held.token)
            .invoke_async(&mut conn)
            .await;
        res
    };
    match tokio::time::timeout(held.cmd_timeout, fut).await {
        Ok(Ok(1)) => true,
        Ok(Ok(_)) => {
            tracing::warn!(key = %held.key, "lock sudah kedaluwarsa atau dimiliki pihak lain saat dilepas");
            false
        }
        Ok(Err(e)) => {
            tracing::warn!(key = %held.key, error = %e, "gagal melepas lock (TTL akan melepasnya)");
            false
        }
        Err(_) => {
            tracing::warn!(key = %held.key, "timeout melepas lock (TTL akan melepasnya)");
            false
        }
    }
}

#[derive(Clone)]
pub struct QuotaLock {
    conn: Option<ConnectionManager>,
    cfg: LockConfig,
}

impl QuotaLock {
    /// Mode `none` tidak membuka koneksi Redis sama sekali.
    pub async fn connect(redis_url: &str, cfg: LockConfig) -> anyhow::Result<Self> {
        let conn = if cfg.mode == LockMode::Redis {
            let client = redis::Client::open(redis_url)?;
            let manager = tokio::time::timeout(Duration::from_secs(5), ConnectionManager::new(client))
                .await
                .map_err(|_| anyhow::anyhow!("timeout menghubungkan ke Redis"))??;
            Some(manager)
        } else {
            None
        };
        Ok(Self { conn, cfg })
    }

    pub fn mode(&self) -> LockMode {
        self.cfg.mode
    }

    pub fn config(&self) -> &LockConfig {
        &self.cfg
    }

    /// Nama kunci Redis untuk satu kategori tiket.
    pub fn key_for(resource: &str) -> String {
        format!("lock:quota:{resource}")
    }

    /// Ambil lock untuk `resource` (mis. `ticket_category_id`), mencoba ulang dengan jitter.
    pub async fn acquire(&self, resource: &str) -> AppResult<LockGuard> {
        let Some(conn) = &self.conn else {
            return Ok(LockGuard::noop());
        };

        let key = Self::key_for(resource);
        let token = Uuid::new_v4().to_string();
        let cmd_timeout = Duration::from_millis(self.cfg.command_timeout_ms);
        let attempts = self.cfg.retry_max.max(1);
        let base = self.cfg.retry_delay_ms.max(1);

        for attempt in 0..attempts {
            let mut c = conn.clone();
            let fut = async {
                let res: redis::RedisResult<Option<String>> = redis::cmd("SET")
                    .arg(&key)
                    .arg(&token)
                    .arg("NX")
                    .arg("PX")
                    .arg(self.cfg.ttl_ms)
                    .query_async(&mut c)
                    .await;
                res
            };

            match tokio::time::timeout(cmd_timeout, fut).await {
                Ok(Ok(Some(_))) => {
                    return Ok(LockGuard {
                        held: Some(Held { conn: conn.clone(), key, token, cmd_timeout }),
                    });
                }
                Ok(Ok(None)) => {} // lock dipegang pihak lain → coba lagi
                Ok(Err(e)) => {
                    return Err(AppError::service_unavailable(format!("Redis lock tidak tersedia: {e}")));
                }
                Err(_) => {
                    return Err(AppError::service_unavailable("Redis lock timeout"));
                }
            }

            if attempt + 1 < attempts {
                let jitter = (Uuid::new_v4().as_u128() % (base as u128 + 1)) as u64;
                tokio::time::sleep(Duration::from_millis(base + jitter)).await;
            }
        }

        Err(AppError::too_many_requests(
            "Kuota sedang diproses permintaan lain, coba lagi sebentar",
        ))
    }

    /// Jalankan `f` di dalam critical section; lock selalu dilepas setelahnya.
    pub async fn run<F, Fut, T>(&self, resource: &str, f: F) -> AppResult<T>
    where
        F: FnOnce() -> Fut,
        Fut: Future<Output = AppResult<T>>,
    {
        let guard = self.acquire(resource).await?;
        let out = f().await;
        guard.release().await;
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{
        atomic::{AtomicU64, Ordering},
        Arc,
    };

    fn cfg(mode: LockMode, ttl_ms: u64, retry_max: u32, retry_delay_ms: u64) -> LockConfig {
        LockConfig { mode, ttl_ms, retry_max, retry_delay_ms, command_timeout_ms: 1_500 }
    }

    /// Critical section yang SENGAJA tidak atomik: baca → tunggu → tulis.
    /// Tanpa mutual exclusion akan terjadi lost update (miniatur overselling).
    async fn racy_increment(counter: &AtomicU64) {
        let v = counter.load(Ordering::SeqCst);
        tokio::time::sleep(Duration::from_millis(2)).await;
        counter.store(v + 1, Ordering::SeqCst);
    }

    async fn hammer(lock: QuotaLock, workers: u64) -> u64 {
        let counter = Arc::new(AtomicU64::new(0));
        let resource = Uuid::new_v4().to_string();
        let mut handles = Vec::new();
        for _ in 0..workers {
            let lock = lock.clone();
            let counter = counter.clone();
            let resource = resource.clone();
            handles.push(tokio::spawn(async move {
                lock.run(&resource, || async {
                    racy_increment(&counter).await;
                    Ok::<(), AppError>(())
                })
                .await
            }));
        }
        for h in handles {
            h.await.unwrap().expect("seluruh worker harus berhasil mendapat lock");
        }
        counter.load(Ordering::SeqCst)
    }

    fn redis_url() -> Option<String> {
        std::env::var("REDIS_URL").ok()
    }

    #[test]
    fn lock_mode_parsing() {
        assert_eq!(LockMode::parse("redis").unwrap(), LockMode::Redis);
        assert_eq!(LockMode::parse(" NONE ").unwrap(), LockMode::None);
        assert!(LockMode::parse("mutex").is_err());
    }

    #[test]
    fn key_format() {
        assert_eq!(QuotaLock::key_for("abc-123"), "lock:quota:abc-123");
    }

    #[tokio::test]
    async fn none_mode_is_noop_and_shows_the_race_condition() {
        let lock = QuotaLock::connect("redis://unused", cfg(LockMode::None, 5_000, 1, 1)).await.unwrap();
        assert!(lock.acquire("x").await.unwrap().is_noop());
        let final_count = hammer(lock, 30).await;
        assert!(
            final_count < 30,
            "tanpa lock seharusnya terjadi lost update, tetapi hasil = {final_count}"
        );
    }

    #[tokio::test]
    async fn redis_mode_gives_mutual_exclusion() {
        let Some(url) = redis_url() else {
            eprintln!("SKIP: set REDIS_URL untuk menjalankan tes integrasi Redis");
            return;
        };
        let lock = QuotaLock::connect(&url, cfg(LockMode::Redis, 5_000, 600, 5)).await.unwrap();
        let final_count = hammer(lock, 30).await;
        assert_eq!(final_count, 30, "dengan Redis lock tidak boleh ada lost update");
    }

    #[tokio::test]
    async fn second_acquire_is_rejected_while_held_then_succeeds_after_release() {
        let Some(url) = redis_url() else {
            eprintln!("SKIP: set REDIS_URL untuk menjalankan tes integrasi Redis");
            return;
        };
        let lock = QuotaLock::connect(&url, cfg(LockMode::Redis, 5_000, 3, 5)).await.unwrap();
        let res = Uuid::new_v4().to_string();

        let g1 = lock.acquire(&res).await.unwrap();
        assert!(!g1.is_noop());
        let busy = lock.acquire(&res).await;
        assert!(matches!(busy, Err(AppError::TooManyRequests(_))));

        assert!(g1.release().await);
        let g2 = lock.acquire(&res).await.expect("setelah dilepas harus bisa diambil lagi");
        assert!(g2.release().await);
    }

    #[tokio::test]
    async fn ttl_auto_releases_lock_of_crashed_holder() {
        let Some(url) = redis_url() else {
            eprintln!("SKIP: set REDIS_URL untuk menjalankan tes integrasi Redis");
            return;
        };
        let lock = QuotaLock::connect(&url, cfg(LockMode::Redis, 300, 2, 5)).await.unwrap();
        let res = Uuid::new_v4().to_string();

        let crashed = lock.acquire(&res).await.unwrap();
        std::mem::forget(crashed); // simulasi proses crash: lock tidak pernah dilepas

        assert!(lock.acquire(&res).await.is_err(), "masih terkunci sebelum TTL habis");
        tokio::time::sleep(Duration::from_millis(450)).await;
        let g = lock.acquire(&res).await.expect("TTL harus melepas lock otomatis (anti-deadlock)");
        assert!(g.release().await);
    }

    #[tokio::test]
    async fn stale_holder_cannot_release_someone_elses_lock() {
        let Some(url) = redis_url() else {
            eprintln!("SKIP: set REDIS_URL untuk menjalankan tes integrasi Redis");
            return;
        };
        let lock = QuotaLock::connect(&url, cfg(LockMode::Redis, 150, 2, 5)).await.unwrap();
        let res = Uuid::new_v4().to_string();

        let stale = lock.acquire(&res).await.unwrap();
        tokio::time::sleep(Duration::from_millis(300)).await; // TTL habis
        let current = lock.acquire(&res).await.unwrap(); // pihak lain mengambil

        assert!(!stale.release().await, "pemegang lama tidak boleh menghapus lock milik orang lain");
        assert!(
            lock.acquire(&res).await.is_err(),
            "lock pemegang baru harus tetap utuh setelah release basi"
        );
        assert!(current.release().await);
    }

    #[tokio::test]
    async fn unreachable_redis_fails_fast_with_503() {
        // Port 1 hampir pasti tertutup → ConnectionManager gagal terhubung pada connect().
        let res = QuotaLock::connect("redis://127.0.0.1:1", cfg(LockMode::Redis, 1_000, 1, 1)).await;
        assert!(res.is_err(), "connect ke Redis mati harus gagal, bukan menggantung");
    }
}
