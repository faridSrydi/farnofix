mod handlers;
mod models;
mod seed;
mod workers;

use std::net::SocketAddr;

use axum::{
    routing::{get, patch, post},
    Extension, Router,
};
use farnovix_common::{
    auth::JwtConfig,
    config::{env_or, env_parse, env_required, port_from_env},
    db::connect_pool,
    health_response, init_telemetry,
    redis_lock::{LockConfig, QuotaLock},
};
use tower_http::{cors::CorsLayer, trace::TraceLayer};

use crate::handlers::AppState;

pub fn build_router(state: AppState, jwt: JwtConfig) -> Router {
    Router::new()
        // Health
        .route("/health", get(|| async { health_response("booking-service") }))
        .route("/health/live", get(|| async { health_response("booking-service") }))
        .route("/health/ready", get(handlers::health_ready))
        // Bookings & Quotas
        .route("/bookings", post(handlers::create_booking))
        .route("/bookings/mine", get(handlers::list_my_bookings))
        .route("/bookings/lookup/:order_code", get(handlers::lookup_booking_by_code))
        .route("/bookings/:order_code/cancel", post(handlers::cancel_booking))
        .route("/bookings/organizer", get(handlers::list_organizer_bookings))
        .route("/bookings/admin", get(handlers::list_organizer_bookings))
        .route("/bookings/quota/:ticket_category_id", get(handlers::get_quota_status))
        .route(
            "/bookings/quota/:ticket_category_id/reset-benchmark",
            post(handlers::reset_benchmark_quota),
        )
        // Vouchers
        .route("/vouchers", get(handlers::list_vouchers).post(handlers::create_voucher))
        .route("/vouchers/:id/toggle", patch(handlers::toggle_voucher))
        .route("/vouchers/validate", post(handlers::validate_voucher))
        .with_state(state)
        .layer(Extension(jwt))
        .layer(TraceLayer::new_for_http())
        .layer(CorsLayer::permissive())
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let _ = dotenvy::dotenv();
    init_telemetry("booking_service=info,tower_http=info");

    let port = port_from_env("BOOKING_SERVICE_PORT", 8083);
    let db_url = env_required("BOOKING_DATABASE_URL")?;
    let redis_url = env_or("REDIS_URL", "redis://127.0.0.1:6379");
    let rmq_url = env_or("RABBITMQ_URL", "amqp://guest:guest@127.0.0.1:5672/%2f");
    let hold_seconds = env_parse("BOOKING_HOLD_SECONDS", 600i64);
    let app_env = env_or("APP_ENV", "development");
    let enable_seed = env_or("ENABLE_SEED", if app_env == "production" { "false" } else { "true" }) == "true";
    let booking_hmac_secret = env_or("BOOKING_HMAC_SECRET", "farnovix_booking_hmac_secret_2026");
    let jwt = JwtConfig::from_env()?;
    let lock_cfg = LockConfig::from_env()?;

    tracing::info!(lock_mode = ?lock_cfg.mode, ttl_ms = lock_cfg.ttl_ms, %app_env, "starting booking-service");

    let pool = connect_pool(&db_url, 25, 10).await?;
    sqlx::migrate!("../../migrations/booking_db").run(&pool).await?;
    if enable_seed {
        seed::seed_if_empty(&pool).await?;
    }

    let quota_lock = QuotaLock::connect(&redis_url, lock_cfg).await?;

    // Background workers: RabbitMQ quota/payment sync & automatic pending-hold expiration
    workers::spawn_booking_consumer(rmq_url, pool.clone());
    workers::spawn_expiry_worker(pool.clone());

    let state = AppState {
        pool,
        quota_lock,
        hold_seconds,
        booking_hmac_secret,
    };

    let app = build_router(state, jwt);
    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    tracing::info!("booking-service listening on http://{}", addr);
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
    use farnovix_common::redis_lock::LockMode;
    use tower::ServiceExt;
    use uuid::Uuid;

    async fn test_state() -> AppState {
        let pool = sqlx::postgres::PgPoolOptions::new()
            .connect_lazy("postgres://postgres:postgres@127.0.0.1:5432/farnovix_booking_db")
            .unwrap();
        let quota_lock = QuotaLock::connect(
            "redis://unused",
            LockConfig { mode: LockMode::None, ..Default::default() },
        )
        .await
        .unwrap();
        AppState {
            pool,
            quota_lock,
            hold_seconds: 600,
            booking_hmac_secret: "test_booking_hmac_secret".into(),
        }
    }

    fn test_jwt() -> JwtConfig {
        JwtConfig::new("test_secret_key_for_booking_service_tests_789", 3600).unwrap()
    }

    #[test]
    fn discount_math_is_bounded_and_exact() {
        assert_eq!(models::compute_discount("percent", 10, 350_000), 35_000);
        assert_eq!(models::compute_discount("percent", 150, 100_000), 100_000);
        assert_eq!(models::compute_discount("flat", 50_000, 350_000), 50_000);
        assert_eq!(models::compute_discount("flat", 500_000, 100_000), 100_000);
        assert_eq!(models::compute_discount("flat", 50_000, 0), 0);
    }

    #[tokio::test]
    async fn health_returns_ok() {
        let app = build_router(test_state().await, test_jwt());
        let resp = app
            .oneshot(Request::builder().uri("/health").body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);
    }

    #[tokio::test]
    async fn create_booking_rejects_excessive_qty() {
        let app = build_router(test_state().await, test_jwt());
        let body = serde_json::json!({
            "ticketCategoryId": Uuid::new_v4(),
            "qty": 25,
            "buyerName": "Budi",
            "buyerEmail": "budi@mail.com"
        });
        let resp = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/bookings")
                    .header("content-type", "application/json")
                    .body(Body::from(body.to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::BAD_REQUEST);
    }

    #[tokio::test]
    async fn my_bookings_requires_auth() {
        let app = build_router(test_state().await, test_jwt());
        let resp = app
            .oneshot(Request::builder().uri("/bookings/mine").body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::UNAUTHORIZED);
    }
}
