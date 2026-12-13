mod consumer;
mod handlers;
mod models;

use std::net::SocketAddr;

use axum::{
    routing::{get, post},
    Extension, Router,
};
use farnovix_common::{
    auth::JwtConfig,
    config::{env_or, env_required, port_from_env},
    db::connect_pool,
    health_response, init_telemetry,
    messaging::Publisher,
};
use tower_http::{cors::CorsLayer, trace::TraceLayer};

use crate::handlers::AppState;

pub fn build_router(state: AppState, jwt: JwtConfig) -> Router {
    Router::new()
        // Health
        .route("/health", get(|| async { health_response("ticket-service") }))
        .route("/health/live", get(|| async { health_response("ticket-service") }))
        .route("/health/ready", get(handlers::health_ready))
        // Customer & Guest E-Tickets
        .route("/tickets/mine", get(handlers::list_my_tickets))
        .route("/tickets/order/:order_code", get(handlers::get_tickets_by_order))
        // Organizer Attendees, Report & VIP Invitations
        .route("/tickets/attendees", get(handlers::list_attendees))
        .route("/tickets/checkin-report", get(handlers::checkin_report))
        .route(
            "/tickets/invitations",
            get(handlers::list_invitations).post(handlers::issue_invitations),
        )
        // Staff Atomic Scanner & Logs
        .route("/tickets/scan", post(handlers::scan_ticket))
        .route("/tickets/scan-logs", get(handlers::list_scan_logs))
        .with_state(state)
        .layer(Extension(jwt))
        .layer(TraceLayer::new_for_http())
        .layer(CorsLayer::permissive())
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let _ = dotenvy::dotenv();
    init_telemetry("ticket_service=info,tower_http=info");

    let port = port_from_env("TICKET_SERVICE_PORT", 8085);
    let db_url = env_required("TICKET_DATABASE_URL")?;
    let rmq_url = env_or("RABBITMQ_URL", "amqp://guest:guest@127.0.0.1:5672/%2f");
    let qr_secret = env_or("QR_HMAC_SECRET", "farnovix_qr_hmac_sha256_secret_2026");
    let jwt = JwtConfig::from_env()?;

    let pool = connect_pool(&db_url, 15, 10).await?;
    sqlx::migrate!("../../migrations/ticket_db").run(&pool).await?;

    let publisher = Publisher::new(rmq_url.clone());

    // Background consumer: generates HMAC-signed E-Tickets on payment.completed, publishes ticket.issued, & voids on refund.approved
    consumer::spawn_ticket_consumer(rmq_url, pool.clone(), qr_secret.clone(), publisher.clone());

    let state = AppState {
        pool,
        qr_secret,
        publisher,
    };

    let app = build_router(state, jwt);
    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    tracing::info!("ticket-service listening on http://{}", addr);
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
    use tower::ServiceExt;
    use uuid::Uuid;

    fn test_state() -> AppState {
        let pool = sqlx::postgres::PgPoolOptions::new()
            .connect_lazy("postgres://postgres:postgres@127.0.0.1:5432/farnovix_ticket_db")
            .unwrap();
        AppState {
            pool,
            qr_secret: "unit_test_qr_hmac_secret".to_string(),
            publisher: Publisher::new("amqp://guest:guest@127.0.0.1:1/%2f"),
        }
    }

    fn test_jwt() -> JwtConfig {
        JwtConfig::new("test_secret_key_for_ticket_service_tests_202", 3600).unwrap()
    }

    #[test]
    fn qr_hmac_payload_verifies_and_detects_tampering() {
        let secret = "qr_secret_123";
        let ev = Uuid::new_v4();
        let sig = models::sign_qr(secret, "FNX-260001-01", ev);
        let payload = models::format_qr_payload("FNX-260001-01", ev, &sig);

        assert_eq!(
            models::parse_scan_input(secret, &payload),
            models::ParsedScanInput::Signed {
                ticket_code: "FNX-260001-01".into(),
                event_id: ev,
                valid_sig: true,
            }
        );

        let tampered = payload.replace("FNX-260001-01", "FNX-260001-02");
        assert_eq!(
            models::parse_scan_input(secret, &tampered),
            models::ParsedScanInput::Signed {
                ticket_code: "FNX-260001-02".into(),
                event_id: ev,
                valid_sig: false,
            }
        );

        assert_eq!(
            models::parse_scan_input(secret, "fnx-260001-01"),
            models::ParsedScanInput::Manual {
                ticket_code: "FNX-260001-01".into(),
            }
        );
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
    async fn scan_route_requires_staff_auth() {
        let app = build_router(test_state(), test_jwt());
        let body = serde_json::json!({ "code": "FNX-1-01", "eventId": Uuid::new_v4() });
        let resp = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/tickets/scan")
                    .header("content-type", "application/json")
                    .body(Body::from(body.to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::UNAUTHORIZED);
    }
}
