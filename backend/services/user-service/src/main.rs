mod handlers;
mod models;
mod seed;

use std::net::SocketAddr;

use axum::{
    routing::{get, patch, post, put},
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

pub fn build_router(state: AppState) -> Router {
    let jwt = state.jwt.clone();
    Router::new()
        // Health
        .route("/health", get(|| async { health_response("user-service") }))
        .route("/health/live", get(|| async { health_response("user-service") }))
        .route("/health/ready", get(handlers::health_ready))
        // Auth
        .route("/auth/register", post(handlers::register))
        .route("/auth/login", post(handlers::login))
        .route("/auth/otp/verify", post(handlers::verify_otp))
        .route("/auth/otp/resend", post(handlers::resend_otp))
        .route("/auth/google", post(handlers::google_auth))
        .route(
            "/auth/google/redirect",
            get(handlers::google_auth_oauth_callback).post(handlers::google_auth_redirect),
        )
        .route("/auth/forgot-password", post(handlers::forgot_password))
        .route("/auth/reset-password", post(handlers::reset_password))
        .route("/auth/me", get(handlers::me))
        .route("/auth/profile", put(handlers::update_profile))
        .route("/auth/password", put(handlers::change_password))
        // Organizers (public catalog)
        .route("/organizers", get(handlers::list_organizers))
        .route("/organizers/:id", get(handlers::get_organizer))
        // Staff
        .route("/staff", get(handlers::list_staff).post(handlers::create_staff))
        .route("/staff/me", get(handlers::staff_me))
        .route("/staff/:id", put(handlers::update_staff))
        .route("/staff/:id/toggle", patch(handlers::toggle_staff))
        // Admin
        .route("/admin/users", get(handlers::admin_list_users))
        .route("/admin/users/:id/suspend", patch(handlers::admin_toggle_suspend))
        .route("/admin/customers", get(handlers::admin_list_customers))
        .route("/admin/organizers/:id/verify", patch(handlers::admin_toggle_verify_organizer))
        .route(
            "/admin/audit-logs",
            get(handlers::admin_list_audit_logs).post(handlers::admin_create_audit_log),
        )
        .with_state(state)
        .layer(Extension(jwt))
        .layer(TraceLayer::new_for_http())
        .layer(CorsLayer::permissive())
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let _ = dotenvy::dotenv();
    init_telemetry("user_service=info,tower_http=info");

    let port = port_from_env("USER_SERVICE_PORT", 8081);
    let db_url = env_required("USER_DATABASE_URL")?;
    let rmq_url = env_or("RABBITMQ_URL", "amqp://guest:guest@127.0.0.1:5672/%2f");
    let app_env = env_or("APP_ENV", "development");
    let is_prod = app_env.eq_ignore_ascii_case("production");
    let enable_seed = env_or("ENABLE_SEED", if is_prod { "false" } else { "true" }) == "true";
    let allow_mock_google =
        env_or("ALLOW_MOCK_GOOGLE_AUTH", if is_prod { "false" } else { "true" }) == "true";
    let email_otp_enabled = env_or("EMAIL_OTP_ENABLED", "true") != "false";
    let login_otp_enabled = std::env::var("LOGIN_OTP")
        .or_else(|_| std::env::var("login_otp"))
        .map(|v| v.trim().eq_ignore_ascii_case("true"))
        .unwrap_or(false);
    let turnstile_secret = std::env::var("TURNSTILE_SECRET_KEY")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let resend_api_key = std::env::var("RESEND_API_KEY")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let google_client_id = std::env::var("GOOGLE_CLIENT_ID")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let google_client_secret = std::env::var("GOOGLE_CLIENT_SECRET")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let public_app_url = env_or("PUBLIC_APP_URL", "https://farnovix.web.id")
        .trim_end_matches('/')
        .to_string();
    let email_from = env_or("EMAIL_FROM", "Farnovix <no-reply@farnovix.web.id>");
    let jwt = JwtConfig::from_env()?;

    let http_client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(6))
        .build()?;

    let pool = connect_pool(&db_url, 15, 10).await?;
    sqlx::migrate!("../../migrations/user_db").run(&pool).await?;
    if enable_seed {
        seed::seed_if_empty(&pool).await?;
    }

    let state = AppState {
        pool,
        jwt,
        publisher: Publisher::new(rmq_url),
        http_client,
        allow_mock_google,
        email_otp_enabled,
        login_otp_enabled,
        turnstile_secret,
        resend_api_key,
        google_client_id,
        google_client_secret,
        public_app_url,
        email_from,
        is_prod,
    };

    let app = build_router(state);
    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    tracing::info!(
        email_otp_enabled,
        login_otp_enabled,
        "user-service listening on http://{}",
        addr
    );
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
            .connect_lazy("postgres://postgres:postgres@127.0.0.1:5432/farnovix_user_db")
            .unwrap();
        AppState {
            pool,
            jwt: JwtConfig::new("test_secret_key_for_user_service_unit_tests_123", 3600).unwrap(),
            publisher: Publisher::new("amqp://guest:guest@127.0.0.1:1/%2f"),
            http_client: reqwest::Client::new(),
            allow_mock_google: false,
            email_otp_enabled: true,
            login_otp_enabled: false,
            turnstile_secret: None,
            resend_api_key: None,
            google_client_id: None,
            google_client_secret: None,
            public_app_url: "https://farnovix.web.id".to_string(),
            email_from: "Farnovix <no-reply@farnovix.web.id>".to_string(),
            is_prod: false,
        }
    }

    #[tokio::test]
    async fn health_endpoint_returns_ok() {
        let app = build_router(test_state());
        let resp = app
            .oneshot(Request::builder().uri("/health").body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);
    }

    #[tokio::test]
    async fn protected_admin_route_rejects_unauthenticated() {
        let app = build_router(test_state());
        let resp = app
            .oneshot(Request::builder().uri("/admin/users").body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::UNAUTHORIZED);
    }

    #[tokio::test]
    async fn register_rejects_short_password_before_db() {
        let app = build_router(test_state());
        let body = serde_json::json!({
            "name": "Budi",
            "email": "budi@example.com",
            "password": "123",
            "role": "customer"
        });
        let resp = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/auth/register")
                    .header("content-type", "application/json")
                    .body(Body::from(body.to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::BAD_REQUEST);
    }

    #[tokio::test]
    async fn register_forbids_admin_role() {
        let app = build_router(test_state());
        let body = serde_json::json!({
            "name": "Hacker",
            "email": "hacker@example.com",
            "password": "password123",
            "role": "admin"
        });
        let resp = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/auth/register")
                    .header("content-type", "application/json")
                    .body(Body::from(body.to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::FORBIDDEN);
    }

    #[tokio::test]
    async fn google_mock_auth_is_blocked_in_production_mode() {
        let app = build_router(test_state());
        let body = serde_json::json!({ "email": "admin@farnovix.id", "role": "admin" });
        let resp = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/auth/google")
                    .header("content-type", "application/json")
                    .body(Body::from(body.to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::FORBIDDEN);
    }
}
