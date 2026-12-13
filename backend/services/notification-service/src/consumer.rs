use std::time::Duration;

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use farnovix_common::{
    inbox,
    messaging::{routing, ConsumerConfig, EventEnvelope, HandlerError, run_consumer},
};
use qrcode::{Color as QrColor, EcLevel, QrCode};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

const CONSUMER_NAME: &str = "notification-service.dispatch";

#[derive(Clone)]
pub struct EmailConfig {
    pub resend_api_key: Option<String>,
    pub from_address: String,
    pub event_service_url: String,
    pub public_app_url: String,
    pub client: reqwest::Client,
}

impl EmailConfig {
    pub fn from_env(
        resend_api_key: Option<String>,
        from_address: String,
        event_service_url: String,
        public_app_url: String,
    ) -> Self {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(8))
            .build()
            .expect("reqwest client");
        Self {
            resend_api_key,
            from_address,
            event_service_url: event_service_url.trim_end_matches('/').to_string(),
            public_app_url: public_app_url.trim_end_matches('/').to_string(),
            client,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct EmailAttachment {
    pub filename: String,
    pub content: String,
    pub content_id: String,
}

#[derive(Debug, Clone)]
pub struct RenderedEmail {
    pub to: String,
    pub subject: String,
    pub html: String,
    pub attachments: Vec<EmailAttachment>,
}

#[derive(Debug, Clone, Default)]
pub struct EventDisplayMeta {
    pub title: Option<String>,
    pub venue: Option<String>,
    pub city: Option<String>,
    pub start_date: Option<String>,
    pub time: Option<String>,
    pub poster_from: Option<String>,
    pub poster_to: Option<String>,
    pub poster_image: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct IssuedTicketPayloadItem {
    ticket_code: String,
    attendee_name: String,
    qr_payload: String,
}

pub fn spawn_notification_consumer(rmq_url: String, pool: PgPool, email_cfg: EmailConfig) {
    let cfg = ConsumerConfig::new(
        "notification.dispatch",
        &[
            routing::TICKET_ISSUED,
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

fn html_escape(input: &str) -> String {
    input
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

fn sanitize_cid(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_lowercase() } else { '-' })
        .collect();
    format!("qr-{cleaned}")
}

/// Generate crisp scannable PNG bytes (grayscale 8-bit with 4-module quiet zone) for QR payload.
pub fn generate_qr_png_bytes(payload: &str) -> Result<Vec<u8>, String> {
    let code = QrCode::with_error_correction_level(payload.as_bytes(), EcLevel::M)
        .map_err(|e| format!("qr encode error: {e}"))?;
    let modules = code.width();
    let quiet = 4usize;
    let total_modules = modules + quiet * 2;
    let scale = (260 / total_modules).max(4);
    let img_size = total_modules * scale;

    let mut pixels = vec![255u8; img_size * img_size];
    for my in 0..modules {
        for mx in 0..modules {
            if code[(mx, my)] == QrColor::Dark {
                let start_y = (my + quiet) * scale;
                let start_x = (mx + quiet) * scale;
                for dy in 0..scale {
                    let row = (start_y + dy) * img_size + start_x;
                    for dx in 0..scale {
                        pixels[row + dx] = 0u8;
                    }
                }
            }
        }
    }

    let mut out = Vec::with_capacity(4096);
    {
        let mut encoder = png::Encoder::new(&mut out, img_size as u32, img_size as u32);
        encoder.set_color(png::ColorType::Grayscale);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder
            .write_header()
            .map_err(|e| format!("png header error: {e}"))?;
        writer
            .write_image_data(&pixels)
            .map_err(|e| format!("png data error: {e}"))?;
    }
    Ok(out)
}

fn sanitize_hex_color<'a>(raw: Option<&'a str>, fallback: &'a str) -> &'a str {
    let Some(s) = raw.map(str::trim) else {
        return fallback;
    };
    let valid = (s.len() == 4 || s.len() == 7)
        && s.starts_with('#')
        && s.as_bytes()[1..].iter().all(|b| b.is_ascii_hexdigit());
    if valid { s } else { fallback }
}

async fn fetch_event_meta(cfg: &EmailConfig, event_id: &str) -> EventDisplayMeta {
    if event_id.is_empty() {
        return EventDisplayMeta::default();
    }
    let url = format!("{}/events/{event_id}", cfg.event_service_url);
    let resp = match cfg
        .client
        .get(&url)
        .timeout(Duration::from_millis(1500))
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => r,
        _ => return EventDisplayMeta::default(),
    };

    let Ok(body) = resp.json::<serde_json::Value>().await else {
        return EventDisplayMeta::default();
    };
    let data = body.get("data").unwrap_or(&body);
    EventDisplayMeta {
        title: data.get("title").and_then(|v| v.as_str()).map(ToString::to_string),
        venue: data.get("venue").and_then(|v| v.as_str()).map(ToString::to_string),
        city: data.get("city").and_then(|v| v.as_str()).map(ToString::to_string),
        start_date: data.get("startDate").and_then(|v| v.as_str()).map(ToString::to_string),
        time: data.get("time").and_then(|v| v.as_str()).map(ToString::to_string),
        poster_from: data.get("posterFrom").and_then(|v| v.as_str()).map(ToString::to_string),
        poster_to: data.get("posterTo").and_then(|v| v.as_str()).map(ToString::to_string),
        poster_image: data.get("posterImage").and_then(|v| v.as_str()).map(ToString::to_string),
    }
}

pub fn render_ticket_issued_email(
    payload: &serde_json::Value,
    event_meta: &EventDisplayMeta,
    public_app_url: &str,
) -> RenderedEmail {
    let email = payload
        .get("buyerEmail")
        .and_then(|v| v.as_str())
        .unwrap_or("unknown@farnovix.id")
        .to_string();
    let buyer_name = payload
        .get("buyerName")
        .and_then(|v| v.as_str())
        .unwrap_or("Pelanggan Farnovix");
    let order = payload
        .get("orderCode")
        .and_then(|v| v.as_str())
        .unwrap_or("-");
    let qty = payload.get("qty").and_then(|v| v.as_i64()).unwrap_or(1);
    let ticket_name = payload
        .get("ticketName")
        .and_then(|v| v.as_str())
        .unwrap_or("Tiket Event");

    let event_title = event_meta
        .title
        .as_deref()
        .unwrap_or("Event Farnovix");
    let city_upper = event_meta
        .city
        .as_deref()
        .unwrap_or("FARNOVIX")
        .to_ascii_uppercase();
    let venue_line = event_meta
        .venue
        .as_deref()
        .filter(|s| !s.is_empty())
        .or_else(|| event_meta.city.as_deref().filter(|s| !s.is_empty()))
        .unwrap_or("Lihat detail lokasi di halaman My Ticket");
    let schedule_line = match (&event_meta.start_date, &event_meta.time) {
        (Some(d), Some(t)) if !d.is_empty() && !t.is_empty() => format!("{d} - {t}"),
        (Some(d), _) if !d.is_empty() => d.clone(),
        _ => "Sesuai jadwal acara".to_string(),
    };

    let poster_from = sanitize_hex_color(event_meta.poster_from.as_deref(), "#1d4ed8");
    let poster_to = sanitize_hex_color(event_meta.poster_to.as_deref(), "#0f172a");
    let header_bg_style = match event_meta.poster_image.as_deref().filter(|u| u.starts_with("https://") || u.starts_with("http://")) {
        Some(url) => format!(
            "background-color:{poster_from};background-image:linear-gradient(rgba(2,6,23,0.58),rgba(2,6,23,0.68)),url('{url}');background-size:cover;background-position:center;",
            url = html_escape(url)
        ),
        None => format!(
            "background-color:{poster_from};background-image:linear-gradient(135deg,{poster_from},{poster_to});"
        ),
    };

    let tickets: Vec<IssuedTicketPayloadItem> = payload
        .get("tickets")
        .and_then(|v| serde_json::from_value(v.clone()).ok())
        .unwrap_or_default();
    let total_cards = tickets.len().min(20).max(1);

    let mut attachments: Vec<EmailAttachment> = Vec::new();
    let mut ticket_cards_html = String::new();

    for (idx, item) in tickets.iter().take(20).enumerate() {
        let cid = sanitize_cid(&item.ticket_code);
        let qr_img_html = match generate_qr_png_bytes(&item.qr_payload) {
            Ok(png_bytes) => {
                attachments.push(EmailAttachment {
                    filename: format!("eticket-{}.png", item.ticket_code),
                    content: B64.encode(&png_bytes),
                    content_id: cid.clone(),
                });
                format!(
                    r#"<img src="cid:{cid}" width="136" height="136" alt="QR Code {code}" style="display:block;margin:0 auto;border-radius:8px;background:#ffffff;" />"#,
                    cid = html_escape(&cid),
                    code = html_escape(&item.ticket_code),
                )
            }
            Err(err) => {
                tracing::warn!(ticket_code = %item.ticket_code, error = %err, "failed generating QR PNG for email");
                format!(
                    r#"<div style="padding:12px;border:1px dashed #94a3b8;border-radius:8px;font-family:monospace;font-size:12px;color:#0f172a;">{}</div>"#,
                    html_escape(&item.ticket_code)
                )
            }
        };

        // Desain kartu E-Ticket disamakan 1:1 dengan kartu E-Ticket di web & PNG unduhan
        ticket_cards_html.push_str(&format!(
            r#"
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:16px;border:1px solid #e2e8f0;border-radius:16px;background:#ffffff;overflow:hidden;">
              <tr>
                <td style="{header_bg_style}padding:20px;color:#ffffff;">
                  <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                    <tr>
                      <td style="font-size:11px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:rgba(255,255,255,0.85);">{city_upper}</td>
                      <td align="right">
                        <span style="display:inline-block;background:#ecfdf5;color:#047857;font-size:11px;font-weight:700;padding:3px 10px;border-radius:999px;">Lunas</span>
                      </td>
                    </tr>
                  </table>
                  <div style="margin-top:6px;font-size:19px;line-height:1.3;font-weight:700;color:#ffffff;">{event_title}</div>
                  <div style="margin-top:4px;font-size:13px;color:rgba(255,255,255,0.92);">{schedule_line}</div>
                  <div style="margin-top:2px;font-size:13px;color:rgba(255,255,255,0.88);">{venue_line}</div>
                </td>
              </tr>
              <tr>
                <td style="padding:20px;background:#ffffff;">
                  <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                    <tr>
                      <td valign="top" style="padding-right:16px;">
                        <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                          <tr>
                            <td width="50%" valign="top" style="padding:0 10px 12px 0;">
                              <div style="font-size:12px;color:#64748b;">Kode pesanan</div>
                              <div style="margin-top:2px;font-family:monospace;font-size:13px;font-weight:700;color:#0f172a;">{order}</div>
                            </td>
                            <td width="50%" valign="top" style="padding:0 0 12px 0;">
                              <div style="font-size:12px;color:#64748b;">Kategori</div>
                              <div style="margin-top:2px;font-size:13px;font-weight:600;color:#0f172a;">{tier}</div>
                            </td>
                          </tr>
                          <tr>
                            <td width="50%" valign="top" style="padding:0 10px 12px 0;">
                              <div style="font-size:12px;color:#64748b;">Pemegang tiket</div>
                              <div style="margin-top:2px;font-size:13px;font-weight:600;color:#0f172a;">{attendee}</div>
                            </td>
                            <td width="50%" valign="top" style="padding:0 0 12px 0;">
                              <div style="font-size:12px;color:#64748b;">Tiket ke</div>
                              <div style="margin-top:2px;font-size:13px;font-weight:600;color:#0f172a;">{num} / {total_cards}</div>
                            </td>
                          </tr>
                          <tr>
                            <td colspan="2" valign="top" style="padding:0;">
                              <div style="font-size:12px;color:#64748b;">Status</div>
                              <div style="margin-top:2px;font-size:13px;font-weight:600;color:#047857;">Belum digunakan</div>
                            </td>
                          </tr>
                        </table>
                      </td>
                      <td width="144" valign="top" align="center">
                        {qr_img_html}
                        <div style="margin-top:6px;font-family:monospace;font-size:11px;color:#64748b;">{code}</div>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
            "#,
            header_bg_style = header_bg_style,
            city_upper = html_escape(&city_upper),
            event_title = html_escape(event_title),
            schedule_line = html_escape(&schedule_line),
            venue_line = html_escape(venue_line),
            order = html_escape(order),
            tier = html_escape(ticket_name),
            attendee = html_escape(&item.attendee_name),
            num = idx + 1,
            total_cards = total_cards,
            qr_img_html = qr_img_html,
            code = html_escape(&item.ticket_code),
        ));
    }

    let my_ticket_url = format!("{}/my-ticket", public_app_url.trim_end_matches('/'));
    let subject = format!("E-Ticket Farnovix Kamu Sudah Siap ({order})");

    let html = format!(
        r#"<!doctype html>
<html lang="id">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border-radius:20px;overflow:hidden;border:1px solid #e2e8f0;">
          <tr>
            <td style="padding:22px 24px 14px;border-bottom:1px solid #f1f5f9;">
              <div style="font-size:12px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:#1d4ed8;">FARNOVIX · E-TICKET RESMI</div>
              <p style="margin:8px 0 0;font-size:14px;line-height:1.6;color:#334155;">
                Halo <b>{buyer_name}</b>, pembayaran pesanan <b>{order}</b> ({qty}x {ticket_name}) telah terkonfirmasi lunas. Berikut E-Ticket QR resmi yang siap dipindai di lokasi acara:
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:4px 24px 24px;">
              {ticket_cards_html}

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:22px;">
                <tr>
                  <td align="center">
                    <a href="{my_ticket_url}" target="_blank" rel="noreferrer" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;padding:12px 24px;border-radius:12px;">
                      Buka &amp; Unduh E-Ticket di My Ticket
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:18px 0 0;font-size:11.5px;line-height:1.6;color:#64748b;text-align:center;">
                Setiap QR Code dilindungi tanda tangan kriptografi <b>HMAC-SHA256</b> dan berlaku 1x check-in. Jangan bagikan kode QR kamu ke pihak lain.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;text-align:center;font-size:11px;color:#94a3b8;">
              © 2026 Farnovix · Email otomatis, mohon tidak membalas langsung ke alamat ini.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"#,
        buyer_name = html_escape(buyer_name),
        order = html_escape(order),
        qty = qty,
        ticket_name = html_escape(ticket_name),
        ticket_cards_html = ticket_cards_html,
        my_ticket_url = html_escape(&my_ticket_url),
    );

    RenderedEmail {
        to: email,
        subject,
        html,
        attachments,
    }
}

pub fn render_email_meta(event_type: &str, payload: &serde_json::Value) -> (String, String, String) {
    match event_type {
        routing::TICKET_ISSUED => {
            let rendered = render_ticket_issued_email(
                payload,
                &EventDisplayMeta::default(),
                "https://farnovix.web.id",
            );
            (rendered.to, rendered.subject, rendered.html)
        }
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
                format!("<p>Pembayaran untuk pesanan <b>{}</b> ({qty}x {}) telah berhasil. Buka menu <b>My Ticket</b> di Farnovix untuk menampilkan QR Code saat check-in.</p>", html_escape(order), html_escape(ticket)),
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
                format!("<p>Kamu mendapatkan tiket undangan <b>{}</b> dengan kode <b>{}</b>. Gunakan kode ini di halaman My Ticket.</p>", html_escape(ticket), html_escape(order)),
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
                format!("<p>Gunakan token berikut dalam 30 menit untuk mengatur ulang password akun Farnovix kamu: <code>{}</code></p>", html_escape(token)),
            )
        }
        routing::REFUND_APPROVED => {
            let order = payload.get("orderCode").and_then(|v| v.as_str()).unwrap_or("-");
            (
                "support@farnovix.id".to_string(),
                format!("Konfirmasi Pengembalian Dana ({order})"),
                format!("<p>Pengajuan refund untuk pesanan <b>{}</b> telah disetujui dan tiket terkait dibatalkan.</p>", html_escape(order)),
            )
        }
        other => (
            "support@farnovix.id".to_string(),
            format!("Notifikasi Farnovix ({other})"),
            format!("<p>Event {} telah diproses.</p>", html_escape(other)),
        ),
    }
}

async fn send_via_resend(cfg: &EmailConfig, rendered: &RenderedEmail) -> Result<(), String> {
    let Some(ref api_key) = cfg.resend_api_key else {
        return Ok(());
    };

    let mut body = json!({
        "from": cfg.from_address,
        "to": [rendered.to],
        "subject": rendered.subject,
        "html": rendered.html
    });
    if !rendered.attachments.is_empty() {
        body["attachments"] = serde_json::to_value(&rendered.attachments)
            .map_err(|e| format!("serialize attachments error: {e}"))?;
    }

    let resp = cfg
        .client
        .post("https://api.resend.com/emails")
        .header("Authorization", format!("Bearer {api_key}"))
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("resend network error: {e}"))?;

    if !resp.status().is_success() {
        let code = resp.status();
        let text = resp.text().await.unwrap_or_default();
        return Err(format!("resend HTTP {code}: {text}"));
    }
    Ok(())
}

async fn handle_event(pool: &PgPool, email_cfg: &EmailConfig, envelope: EventEnvelope) -> Result<(), HandlerError> {
    let rendered = if envelope.event_type == routing::TICKET_ISSUED {
        let event_id = envelope
            .payload
            .get("eventId")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let meta = fetch_event_meta(email_cfg, event_id).await;
        render_ticket_issued_email(&envelope.payload, &meta, &email_cfg.public_app_url)
    } else {
        let (to, subject, html) = render_email_meta(&envelope.event_type, &envelope.payload);
        RenderedEmail {
            to,
            subject,
            html,
            attachments: Vec::new(),
        }
    };

    // If real email delivery is enabled (RESEND_API_KEY configured), send before committing inbox.
    if let Err(err) = send_via_resend(email_cfg, &rendered).await {
        let _ = sqlx::query(
            "INSERT INTO notification_logs
                (id, event_id, event_type, recipient_email, subject, payload, status, retry_count, last_error)
             VALUES ($1, $2, $3, $4, $5, $6, 'failed', 1, $7)",
        )
        .bind(Uuid::new_v4())
        .bind(envelope.event_id)
        .bind(&envelope.event_type)
        .bind(&rendered.to)
        .bind(&rendered.subject)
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

    let status = if email_cfg.resend_api_key.is_some() { "sent" } else { "logged" };
    sqlx::query(
        "INSERT INTO notification_logs
            (id, event_id, event_type, recipient_email, subject, payload, status, retry_count)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 0)",
    )
    .bind(Uuid::new_v4())
    .bind(envelope.event_id)
    .bind(&envelope.event_type)
    .bind(&rendered.to)
    .bind(&rendered.subject)
    .bind(&envelope.payload)
    .bind(status)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;
    tracing::info!(
        event_type = %envelope.event_type,
        recipient = %rendered.to,
        qr_attachments = rendered.attachments.len(),
        status,
        "notification processed via RabbitMQ"
    );
    Ok(())
}
