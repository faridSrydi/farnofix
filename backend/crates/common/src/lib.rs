//! Shared core untuk seluruh microservice FARNOVIX.
//!
//! | Modul        | Isi                                                                   |
//! |--------------|-----------------------------------------------------------------------|
//! | `config`     | pembacaan environment variable                                        |
//! | `error`      | `AppError` → HTTP status + JSON seragam                               |
//! | `response`   | envelope sukses `{ success, data }`                                   |
//! | `auth`       | JWT stateless, RBAC 4 role, extractor `AuthUser`/`OptionalAuthUser`   |
//! | `password`   | Argon2id                                                              |
//! | `crypto`     | HMAC-SHA256 (QR), SHA-256/512 (webhook), token acak                   |
//! | `redis_lock` | Redis Distributed Lock kuota + TTL + Lua release (`LOCK_MODE`)        |
//! | `messaging`  | RabbitMQ publisher (confirm) & consumer (manual ack + DLQ)            |
//! | `outbox`     | Transactional Outbox + relay worker                                   |
//! | `inbox`      | Idempotent Inbox (`processed_events`)                                 |
//! | `db`         | koneksi pool PostgreSQL                                               |

pub mod auth;
pub mod config;
pub mod crypto;
pub mod db;
pub mod error;
pub mod inbox;
pub mod messaging;
pub mod outbox;
pub mod password;
pub mod redis_lock;
pub mod response;

use axum::{http::StatusCode, response::IntoResponse, Json};
use chrono::{DateTime, Utc};
use serde::Serialize;

pub use error::{AppError, AppResult};

#[derive(Debug, Serialize)]
pub struct HealthStatus {
    pub service: &'static str,
    pub status: &'static str,
    pub version: &'static str,
    pub timestamp: DateTime<Utc>,
}

pub fn init_telemetry(default_directive: &str) {
    let filter = tracing_subscriber::EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new(default_directive));

    let _ = tracing_subscriber::fmt()
        .with_env_filter(filter)
        .with_target(true)
        .try_init();
}

pub fn health_response(service: &'static str) -> impl IntoResponse {
    (
        StatusCode::OK,
        Json(HealthStatus {
            service,
            status: "ok",
            version: env!("CARGO_PKG_VERSION"),
            timestamp: Utc::now(),
        }),
    )
}
