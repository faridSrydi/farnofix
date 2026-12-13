mod consumer;
mod handlers;
mod models;

use std::net::SocketAddr;

use axum::{routing::get, Extension, Router};
use farnovix_common::{
    auth::JwtConfig,
    config::{env_or, env_required, port_from_env},
    db::connect_pool,
    health_response, init_telemetry,
};
use tower_http::{cors::CorsLayer, trace::TraceLayer};

use crate::handlers::AppState;

pub fn build_router(state: AppState, jwt: JwtConfig) -> Router {
    Router::new()
        .route("/health", get(|| async { health_response("notification-service") }))
        .route("/health/live", get(|| async { health_response("notification-service") }))
        .route("/health/ready", get(handlers::health_ready))
        .route(
            "/notifications/contact",
            get(handlers::list_contacts).post(handlers::submit_contact),
        )
        .route("/notifications/logs", get(handlers::list_logs))
        .route("/notifications/stats", get(handlers::stats))
        .with_state(state)
        .layer(Extension(jwt))
        .layer(TraceLayer::new_for_http())
        .layer(CorsLayer::permissive())
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let _ = dotenvy::dotenv();
    init_telemetry("notification_service=info,tower_http=info");

    let port = port_from_env("NOTIFICATION_SERVICE_PORT", 8086);
    let db_url = env_required("NOTIFICATION_DATABASE_URL")?;
    let rmq_url = env_or("RABBITMQ_URL", "amqp://guest:guest@127.0.0.1:5672/%2f");
    let resend_key = std::env::var("RESEND_API_KEY")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let email_from = env_or("EMAIL_FROM", "Farnovix <no-reply@farnovix.web.id>");
    let event_service_url = env_or("EVENT_SERVICE_URL", "http://127.0.0.1:8082");
    let public_app_url = env_or("PUBLIC_APP_URL", "https://farnovix.web.id");
    let turnstile_secret = std::env::var("TURNSTILE_SECRET_KEY")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let jwt = JwtConfig::from_env()?;

    let http_client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(6))
        .build()?;

    let pool = connect_pool(&db_url, 10, 10).await?;
    sqlx::migrate!("../../migrations/notification_db").run(&pool).await?;

    let email_cfg = consumer::EmailConfig::from_env(
        resend_key,
        email_from,
        event_service_url,
        public_app_url,
    );
    consumer::spawn_notification_consumer(rmq_url, pool.clone(), email_cfg);

    let app = build_router(
        AppState {
            pool,
            http_client,
            turnstile_secret,
        },
        jwt,
    );
    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    tracing::info!("notification-service listening on http://{}", addr);
    let listener = tokio::net::TcpListener::bind(addr).await?;
    axum::serve(listener, app).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        body::Body,
        http::{Request, StatusCode},
    };
    use farnovix_common::messaging::routing;
    use tower::ServiceExt;

    fn test_state() -> AppState {
        let pool = sqlx::postgres::PgPoolOptions::new()
            .connect_lazy("postgres://postgres:postgres@127.0.0.1:5432/farnovix_notification_db")
            .unwrap();
        AppState {
            pool,
            http_client: reqwest::Client::new(),
            turnstile_secret: None,
        }
    }

    fn test_jwt() -> JwtConfig {
        JwtConfig::new("test_secret_key_for_notification_tests_303", 3600).unwrap()
    }

    #[test]
    fn renders_payment_completed_email_subject() {
        let (to, subject, html) = consumer::render_email_meta(
            routing::PAYMENT_COMPLETED,
            &serde_json::json!({ "buyerEmail": "rina@mail.com", "orderCode": "FNX-260001" }),
        );
        assert_eq!(to, "rina@mail.com");
        assert!(subject.contains("FNX-260001"));
        assert!(html.contains("FNX-260001"));
    }

    #[test]
    fn renders_ticket_issued_email_with_valid_qr_png_attachment() {
        let qr_payload = "FNX|FNX-260001-01|00000000-0000-4000-a000-000000000001|abcdef1234567890";
        let png = consumer::generate_qr_png_bytes(qr_payload).expect("qr png");
        assert!(png.starts_with(b"\x89PNG\r\n\x1a\n"), "must be valid PNG header");

        let rendered = consumer::render_ticket_issued_email(
            &serde_json::json!({
                "orderCode": "FNX-260001",
                "buyerName": "Rina Pratama",
                "buyerEmail": "rina@mail.com",
                "ticketName": "VIP Early Bird",
                "qty": 1,
                "tickets": [{
                    "ticketCode": "FNX-260001-01",
                    "attendeeName": "Rina Pratama",
                    "attendeeEmail": "rina@mail.com",
                    "qrPayload": qr_payload
                }]
            }),
            &consumer::EventDisplayMeta {
                title: Some("Konser Senja Nusantara".into()),
                venue: Some("Istora Senayan".into()),
                city: Some("Jakarta".into()),
                start_date: Some("2026-08-18".into()),
                time: Some("19:00 WIB".into()),
                poster_from: Some("#c2410c".into()),
                poster_to: Some("#0f172a".into()),
                poster_image: None,
            },
            "https://farnovix.web.id",
        );

        assert_eq!(rendered.to, "rina@mail.com");
        assert!(rendered.subject.contains("FNX-260001"));
        assert!(rendered.html.contains("Konser Senja Nusantara"));
        assert!(rendered.html.contains("cid:qr-fnx-260001-01"));
        assert_eq!(rendered.attachments.len(), 1);
        assert_eq!(rendered.attachments[0].content_id, "qr-fnx-260001-01");
        assert_eq!(rendered.attachments[0].filename, "eticket-FNX-260001-01.png");
        assert!(!rendered.attachments[0].content.is_empty());
    }

    #[tokio::test]
    async fn health_returns_ok() {
        let app = build_router(test_state(), test_jwt());
        let resp = app
            .oneshot(Request::builder().uri("/health").body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);
    }

    #[tokio::test]
    async fn contact_rejects_short_message_before_db() {
        let app = build_router(test_state(), test_jwt());
        let body = serde_json::json!({
            "name": "Rina",
            "email": "rina@mail.com",
            "topic": "Refund",
            "message": "halo"
        });
        let resp = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/notifications/contact")
                    .header("content-type", "application/json")
                    .body(Body::from(body.to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::BAD_REQUEST);
    }
}
