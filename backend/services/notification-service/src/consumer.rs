use std::time::Duration;

use farnovix_common::{
    inbox,
    messaging::{routing, ConsumerConfig, EventEnvelope, HandlerError, run_consumer},
};
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

const CONSUMER_NAME: &str = "notification-service.dispatch";

#[derive(Clone)]
pub struct EmailConfig {
    pub resend_api_key: Option<String>,
    pub from_address: String,
    pub client: reqwest::Client,
}

impl EmailConfig {
    pub fn from_env(resend_api_key: Option<String>, from_address: String) -> Self {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(8))
            .build()
            .expect("reqwest client");
        Self { resend_api_key, from_address, client }
    }
}

pub fn spawn_notification_consumer(rmq_url: String, pool: PgPool, email_cfg: EmailConfig) {
    let cfg = ConsumerConfig::new(
        "notification.dispatch",
        &[
            routing::PAYMENT_COMPLETED,
            routing::INVITATION_SENT,
            routing::AUTH_RESET_PASSWORD,
            routing::REFUND_APPROVED,
        ],
    );
    tokio::spawn(async move {
        run_consumer(rmq_url, cfg, move |envelope: EventEnvelope| {
            let pool = pool.clone();
            let email_cfg = email_cfg.clone();
            async move { handle_event(&pool, &email_cfg, envelope).await }
        })
        .await;
    });
}

pub fn render_email_meta(event_type: &str, payload: &serde_json::Value) -> (String, String, String) {
    match event_type {
        routing::PAYMENT_COMPLETED => {
            let email = payload
                .get("buyerEmail")
                .and_then(|v| v.as_str())
                .unwrap_or("unknown@farnovix.id")
                .to_string();
            let order = payload.get("orderCode").and_then(|v| v.as_str()).unwrap_or("-");
            let qty = payload.get("qty").and_then(|v| v.as_i64()).unwrap_or(1);
            let ticket = payload.get("ticketName").and_then(|v| v.as_str()).unwrap_or("Tiket");
            (
                email,
                format!("E-Ticket Farnovix Kamu Sudah Siap ({order})"),
                format!("<p>Pembayaran untuk pesanan <b>{order}</b> ({qty}x {ticket}) telah berhasil. Buka menu <b>My Ticket</b> di Farnovix untuk menampilkan QR Code saat check-in.</p>"),
            )
        }
        routing::INVITATION_SENT => {
            let email = payload
                .get("recipientEmail")
                .and_then(|v| v.as_str())
                .unwrap_or("unknown@farnovix.id")
                .to_string();
            let order = payload.get("orderCode").and_then(|v| v.as_str()).unwrap_or("-");
            let ticket = payload.get("ticketName").and_then(|v| v.as_str()).unwrap_or("VIP");
            (
                email,
                format!("Undangan Tiket VIP Farnovix ({order})"),
                format!("<p>Kamu mendapatkan tiket undangan <b>{ticket}</b> dengan kode <b>{order}</b>. Gunakan kode ini di halaman My Ticket.</p>"),
            )
        }
        routing::AUTH_RESET_PASSWORD => {
            let email = payload
                .get("email")
                .and_then(|v| v.as_str())
                .unwrap_or("unknown@farnovix.id")
                .to_string();
            let token = payload.get("resetToken").and_then(|v| v.as_str()).unwrap_or("");
            (
                email,
                "Permintaan Reset Password Akun Farnovix".to_string(),
                format!("<p>Gunakan token berikut dalam 30 menit untuk mengatur ulang password akun Farnovix kamu: <code>{token}</code></p>"),
            )
        }
        routing::REFUND_APPROVED => {
            let order = payload.get("orderCode").and_then(|v| v.as_str()).unwrap_or("-");
            (
                "support@farnovix.id".to_string(),
                format!("Konfirmasi Pengembalian Dana ({order})"),
                format!("<p>Pengajuan refund untuk pesanan <b>{order}</b> telah disetujui dan tiket terkait dibatalkan.</p>"),
            )
        }
        other => (
            "support@farnovix.id".to_string(),
            format!("Notifikasi Farnovix ({other})"),
            format!("<p>Event {other} telah diproses.</p>"),
        ),
    }
}

async fn send_via_resend(cfg: &EmailConfig, to: &str, subject: &str, html: &str) -> Result<(), String> {
    let Some(ref api_key) = cfg.resend_api_key else {
        return Ok(());
    };
    let resp = cfg
        .client
        .post("https://api.resend.com/emails")
        .header("Authorization", format!("Bearer {api_key}"))
        .json(&json!({
            "from": cfg.from_address,
            "to": [to],
            "subject": subject,
            "html": html
        }))
        .send()
        .await
        .map_err(|e| format!("resend network error: {e}"))?;

    if !resp.status().is_success() {
        let code = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("resend HTTP {code}: {body}"));
    }
    Ok(())
}

async fn handle_event(pool: &PgPool, email_cfg: &EmailConfig, envelope: EventEnvelope) -> Result<(), HandlerError> {
    let (recipient_email, subject, html) = render_email_meta(&envelope.event_type, &envelope.payload);

    // If real email delivery is enabled (RESEND_API_KEY configured), send before committing inbox.
    if let Err(err) = send_via_resend(email_cfg, &recipient_email, &subject, &html).await {
        let _ = sqlx::query(
            "INSERT INTO notification_logs
                (id, event_id, event_type, recipient_email, subject, payload, status, retry_count, last_error)
             VALUES ($1, $2, $3, $4, $5, $6, 'failed', 1, $7)",
        )
        .bind(Uuid::new_v4())
        .bind(envelope.event_id)
        .bind(&envelope.event_type)
        .bind(&recipient_email)
        .bind(&subject)
        .bind(&envelope.payload)
        .bind(&err)
        .execute(pool)
        .await;
        return Err(HandlerError::retry(anyhow::anyhow!(err)));
    }

    let mut tx = pool.begin().await?;
    if !inbox::mark_processed(&mut *tx, envelope.event_id, CONSUMER_NAME).await? {
        return Ok(());
    }

    sqlx::query(
        "INSERT INTO notification_logs
            (id, event_id, event_type, recipient_email, subject, payload, status, retry_count, sent_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'sent', 0, now())",
    )
    .bind(Uuid::new_v4())
    .bind(envelope.event_id)
    .bind(&envelope.event_type)
    .bind(&recipient_email)
    .bind(&subject)
    .bind(&envelope.payload)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;
    tracing::info!(
        event_id = %envelope.event_id,
        event_type = %envelope.event_type,
        recipient = %recipient_email,
        live_email = email_cfg.resend_api_key.is_some(),
        "notification dispatched"
    );
    Ok(())
}
