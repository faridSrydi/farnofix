mod gateway;
mod handlers;
mod models;

use std::{net::SocketAddr, sync::Arc};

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
    outbox::{run_outbox_relay, RelayConfig},
};
use tower_http::{cors::CorsLayer, trace::TraceLayer};

use crate::{
    gateway::{MidtransGateway, MockGateway, PaymentGateway},
    handlers::AppState,
};

pub fn build_router(state: AppState, jwt: JwtConfig) -> Router {
    Router::new()
        // Health
        .route("/health", get(|| async { health_response("payment-service") }))
        .route("/health/live", get(|| async { health_response("payment-service") }))
        .route("/health/ready", get(handlers::health_ready))
        // Payments & Midtrans Webhook
        .route("/payments", get(handlers::list_payments))
        .route("/payments/charge", post(handlers::create_charge))
        .route("/payments/webhook/midtrans", post(handlers::midtrans_webhook))
        .route("/payments/:order_code", get(handlers::get_payment_by_order))
        .route("/payments/:order_code/cancel", post(handlers::cancel_payment))
        .route("/payments/:order_code/simulate-pay", post(handlers::simulate_mock_pay))
        // Refunds
        .route("/refunds", get(handlers::list_refunds))
        .route("/refunds/request", post(handlers::request_refund))
        .route("/refunds/:id/decide", post(handlers::decide_refund))
        // Organizer Wallet & Withdrawals
        .route("/wallets/me", get(handlers::get_my_wallet))
        .route("/withdrawals", get(handlers::list_withdrawals).post(handlers::request_withdrawal))
        .route("/withdrawals/:id/decide", post(handlers::decide_withdrawal))
        // Admin Revenue & Platform Settings
        .route("/admin/revenue", get(handlers::admin_revenue))
        .route("/settings", get(handlers::get_settings))
        .route("/admin/settings", get(handlers::get_settings).put(handlers::update_settings))
        .with_state(state)
        .layer(Extension(jwt))
        .layer(TraceLayer::new_for_http())
        .layer(CorsLayer::permissive())
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let _ = dotenvy::dotenv();
    init_telemetry("payment_service=info,tower_http=info");

    let port = port_from_env("PAYMENT_SERVICE_PORT", 8084);
    let db_url = env_required("PAYMENT_DATABASE_URL")?;
    let rmq_url = env_or("RABBITMQ_URL", "amqp://guest:guest@127.0.0.1:5672/%2f");
    let jwt = JwtConfig::from_env()?;

    let provider_mode = env_or("PAYMENT_PROVIDER", "mock").to_ascii_lowercase();
    let server_key = env_or("MIDTRANS_SERVER_KEY", "SB-Mid-server-mock-key");
    let booking_hmac_secret = env_or("BOOKING_HMAC_SECRET", "farnovix_booking_hmac_secret_2026");
    let is_prod = env_or("MIDTRANS_IS_PRODUCTION", "false") == "true";

    let (gateway, allow_mock_simulate): (Arc<dyn PaymentGateway>, bool) = match provider_mode.as_str() {
        "midtrans" => {
            tracing::info!(is_prod, "payment-service menggunakan LIVE Midtrans Snap adapter");
            (Arc::new(MidtransGateway::new(server_key.clone(), is_prod)?), false)
        }
        _ => {
            tracing::info!("payment-service menggunakan MOCK high-speed webhook simulator");
            (Arc::new(MockGateway), true)
        }
    };

    let pool = connect_pool(&db_url, 20, 10).await?;
    sqlx::migrate!("../../migrations/payment_db").run(&pool).await?;

    // Transactional Outbox relay publishes payment.completed & refund.approved to RabbitMQ
    let publisher = Publisher::new(rmq_url);
    tokio::spawn(run_outbox_relay(pool.clone(), publisher, RelayConfig::default()));

    let state = AppState {
        pool,
        gateway,
        midtrans_server_key: server_key,
        booking_hmac_secret,
        allow_mock_simulate,
    };

    let app = build_router(state, jwt);
    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    tracing::info!("payment-service listening on http://{}", addr);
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

    fn test_state() -> AppState {
        let pool = sqlx::postgres::PgPoolOptions::new()
            .connect_lazy("postgres://postgres:postgres@127.0.0.1:5432/farnovix_payment_db")
            .unwrap();
        AppState {
            pool,
            gateway: Arc::new(MockGateway),
            midtrans_server_key: "SB-Mid-server-TestKey".to_string(),
            booking_hmac_secret: "test_booking_hmac_secret".to_string(),
            allow_mock_simulate: true,
        }
    }

    fn test_jwt() -> JwtConfig {
        JwtConfig::new("test_secret_key_for_payment_service_tests_101", 3600).unwrap()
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
    async fn webhook_rejects_forged_signature() {
        let app = build_router(test_state(), test_jwt());
        let body = serde_json::json!({
            "order_id": "FNX-999999",
            "status_code": "200",
            "gross_amount": "355000.00",
            "signature_key": "deadbeef_forged_signature",
            "transaction_status": "settlement"
        });
        let resp = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/payments/webhook/midtrans")
                    .header("content-type", "application/json")
                    .body(Body::from(body.to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::FORBIDDEN);
    }

    #[tokio::test]
    async fn admin_revenue_requires_auth() {
        let app = build_router(test_state(), test_jwt());
        let resp = app
            .oneshot(Request::builder().uri("/admin/revenue").body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::UNAUTHORIZED);
    }

    #[tokio::test]
    async fn charge_rejects_tampered_price_signature() {
        let app = build_router(test_state(), test_jwt());
        let body = serde_json::json!({
            "bookingId": uuid::Uuid::new_v4(),
            "orderCode": "FNX-TAMPER01",
            "organizerId": uuid::Uuid::new_v4(),
            "eventId": uuid::Uuid::new_v4(),
            "ticketCategoryId": uuid::Uuid::new_v4(),
            "ticketName": "VIP",
            "qty": 2,
            "buyerName": "Attacker",
            "buyerEmail": "attacker@evil.test",
            "paymentMethod": "qris",
            "grossAmount": 0,
            "serviceFee": 0,
            "expiresAt": chrono::Utc::now(),
            "paymentSignature": "0000forgedsignature"
        });
        let resp = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/payments/charge")
                    .header("content-type", "application/json")
                    .body(Body::from(body.to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::FORBIDDEN);
    }
}
