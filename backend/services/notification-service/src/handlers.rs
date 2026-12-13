use axum::{extract::State, response::IntoResponse, Json};
use farnovix_common::{
    auth::{AuthUser, Role},
    error::{AppError, AppResult},
    response::{created, ok},
};
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use crate::models::{ContactMessageDto, CreateContactRequest, NotificationLogDto, NotificationStatRow};

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub http_client: reqwest::Client,
    pub turnstile_secret: Option<String>,
}

#[derive(serde::Deserialize)]
struct TurnstileVerifyResponse {
    success: bool,
}

async fn verify_turnstile(state: &AppState, token: Option<&str>) -> AppResult<()> {
    let Some(secret) = state.turnstile_secret.as_deref() else {
        return Ok(());
    };
    let token = token.map(str::trim).filter(|s| !s.is_empty()).ok_or_else(|| {
        AppError::bad_request("Verifikasi keamanan Cloudflare belum selesai. Silakan coba lagi.")
    })?;
    let resp = state
        .http_client
        .post("https://challenges.cloudflare.com/turnstile/v0/siteverify")
        .json(&json!({ "secret": secret, "response": token }))
        .send()
        .await
        .map_err(|_| AppError::service_unavailable("Gagal memverifikasi keamanan Cloudflare"))?;
    let body: TurnstileVerifyResponse = resp
        .json()
        .await
        .map_err(|_| AppError::service_unavailable("Respons verifikasi keamanan tidak valid"))?;
    if !body.success {
        return Err(AppError::bad_request("Verifikasi keamanan gagal. Silakan ulangi."));
    }
    Ok(())
}

pub async fn health_ready(State(state): State<AppState>) -> AppResult<impl IntoResponse> {
    sqlx::query_scalar::<_, i32>("SELECT 1")
        .fetch_one(&state.pool)
        .await
        .map_err(|_| AppError::service_unavailable("notification_db tidak tersedia"))?;
    Ok(ok(json!({ "service": "notification-service", "db": "ok" })))
}

pub async fn submit_contact(
    State(state): State<AppState>,
    Json(req): Json<CreateContactRequest>,
) -> AppResult<impl IntoResponse> {
    verify_turnstile(&state, req.turnstile_token.as_deref()).await?;
    let name = req.name.trim();
    let email = req.email.trim().to_ascii_lowercase();
    let msg = req.message.trim();
    if name.len() < 2 || !email.contains('@') || msg.len() < 10 {
        return Err(AppError::bad_request(
            "Nama, email valid, dan pesan (minimal 10 karakter) wajib diisi",
        ));
    }

    let row: ContactMessageDto = sqlx::query_as(
        "INSERT INTO contact_messages (id, name, email, topic, message, status)
         VALUES ($1, $2, $3, $4, $5, 'open')
         RETURNING id, name, email, topic, message, status, created_at",
    )
    .bind(Uuid::new_v4())
    .bind(name)
    .bind(&email)
    .bind(req.topic.trim())
    .bind(msg)
    .fetch_one(&state.pool)
    .await?;

    Ok(created(row))
}

pub async fn list_contacts(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Admin])?;
    let rows: Vec<ContactMessageDto> = sqlx::query_as(
        "SELECT id, name, email, topic, message, status, created_at
           FROM contact_messages
          ORDER BY created_at DESC
          LIMIT 200",
    )
    .fetch_all(&state.pool)
    .await?;
    Ok(ok(rows))
}

pub async fn list_logs(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Admin])?;
    let rows: Vec<NotificationLogDto> = sqlx::query_as(
        "SELECT id, event_id, event_type, recipient_email, subject, status, retry_count, sent_at, created_at
           FROM notification_logs
          ORDER BY created_at DESC
          LIMIT 300",
    )
    .fetch_all(&state.pool)
    .await?;
    Ok(ok(rows))
}

/// Returns notification delivery counters (for ISO/IEC 25010:2023 0-message-loss verification).
pub async fn stats(State(state): State<AppState>) -> AppResult<impl IntoResponse> {
    let rows: Vec<NotificationStatRow> = sqlx::query_as(
        "SELECT event_type, status, COUNT(*)::BIGINT AS count
           FROM notification_logs
          GROUP BY event_type, status
          ORDER BY event_type ASC",
    )
    .fetch_all(&state.pool)
    .await?;
    let total: i64 = rows.iter().map(|r| r.count).sum();
    Ok(ok(json!({ "total": total, "breakdown": rows })))
}
