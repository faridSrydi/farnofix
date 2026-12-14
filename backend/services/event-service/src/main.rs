mod consumer;
mod handlers;
mod models;
mod seed;

use std::{net::SocketAddr, time::Duration};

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
    outbox::{run_outbox_relay, RelayConfig},
};
use redis::aio::ConnectionManager;
use tower_http::{cors::CorsLayer, trace::TraceLayer};

use crate::handlers::AppState;

pub fn build_router(state: AppState, jwt: JwtConfig) -> Router {
    Router::new()
        // Health
        .route("/health", get(|| async { health_response("event-service") }))
        .route("/health/live", get(|| async { health_response("event-service") }))
        .route("/health/ready", get(handlers::health_ready))
        // Categories
        .route("/categories", get(handlers::list_categories))
        .route("/admin/categories/:id/toggle", patch(handlers::admin_toggle_category))
        // Events
        .route("/events", get(handlers::list_events).post(handlers::create_event))
        .route("/events/slug/:slug", get(handlers::get_event_by_slug))
        .route(
            "/events/:id",
            get(handlers::get_event_by_id)
                .put(handlers::update_event)
                .delete(handlers::delete_event),
        )
        .route("/events/:id/status", patch(handlers::set_event_status))
        // Ticket Categories
        .route("/events/:event_id/tickets", post(handlers::upsert_ticket_category))
        .route(
            "/events/:event_id/tickets/:ticket_id/toggle",
            patch(handlers::toggle_ticket_category),
        )
        // Storefront Dynamic Media Assets (Banners, Screen, Cities, Payment Icons)
        .route("/storefront", get(handlers::list_storefront))
        .route("/admin/storefront", post(handlers::admin_create_storefront_asset))
        .route(
            "/admin/storefront/:id",
            put(handlers::admin_update_storefront_asset)
                .delete(handlers::admin_delete_storefront_asset),
        )
        .route(
            "/admin/storefront/:id/toggle",
            patch(handlers::admin_toggle_storefront_asset),
        )
        // Image Upload & Serving
        .route("/uploads/image", post(handlers::upload_image))
        .route("/uploads/:filename", get(handlers::serve_upload))
        // Trending / Most Searched Queries
        .route("/search/trending", get(handlers::list_trending_searches))
        .route("/search/track", post(handlers::track_search_query))
        // Dynamic Blog Posts
        .route("/blog", get(handlers::list_blog_posts))
        .route("/blog/:slug", get(handlers::get_blog_post_by_slug))
        .route("/admin/blog", post(handlers::admin_create_blog_post))
        .route(
            "/admin/blog/:id",
            put(handlers::admin_update_blog_post).delete(handlers::admin_delete_blog_post),
        )
        .route("/admin/blog/:id/toggle", patch(handlers::admin_toggle_blog_post))
        .with_state(state)
        .layer(Extension(jwt))
        .layer(TraceLayer::new_for_http())
        .layer(CorsLayer::permissive())
}

async fn connect_redis_optional(url: &str) -> Option<ConnectionManager> {
    let client = match redis::Client::open(url) {
        Ok(c) => c,
        Err(e) => {
            tracing::warn!(error = %e, "Redis URL tidak valid, read cache dinonaktifkan");
            return None;
        }
    };
    match tokio::time::timeout(Duration::from_secs(3), ConnectionManager::new(client)).await {
        Ok(Ok(mgr)) => {
            tracing::info!("event-service terhubung ke Redis read cache");
            Some(mgr)
        }
        _ => {
            tracing::warn!("Redis tidak tersedia saat startup, event-service berjalan tanpa cache");
            None
        }
    }
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let _ = dotenvy::dotenv();
    init_telemetry("event_service=info,tower_http=info");

    let port = port_from_env("EVENT_SERVICE_PORT", 8082);
    let db_url = env_required("EVENT_DATABASE_URL")?;
    let redis_url = env_or("REDIS_URL", "redis://127.0.0.1:6379");
    let rmq_url = env_or("RABBITMQ_URL", "amqp://guest:guest@127.0.0.1:5672/%2f");
    let app_env = env_or("APP_ENV", "development");
    let enable_seed = env_or("ENABLE_SEED", if app_env.eq_ignore_ascii_case("production") { "false" } else { "true" }) == "true";
    let jwt = JwtConfig::from_env()?;

    let pool = connect_pool(&db_url, 15, 10).await?;
    sqlx::migrate!("../../migrations/event_db").run(&pool).await?;
    if enable_seed {
        seed::seed_if_empty(&pool).await?;
    }

    let redis = connect_redis_optional(&redis_url).await;
    let state = AppState {
        pool: pool.clone(),
        redis,
    };
    state.invalidate_storefront_cache().await;

    // Background workers: Transactional Outbox relay & RabbitMQ sold-sync consumer
    let publisher = Publisher::new(rmq_url.clone());
    tokio::spawn(run_outbox_relay(pool, publisher, RelayConfig::default()));
    consumer::spawn_sold_sync_consumer(rmq_url, state.clone());

    let app = build_router(state, jwt);
    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    tracing::info!("event-service listening on http://{}", addr);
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
    use farnovix_common::auth::{Identity, Role};
    use tower::ServiceExt;
    use uuid::Uuid;

    fn test_jwt() -> JwtConfig {
        JwtConfig::new("test_secret_key_for_event_service_unit_tests_456", 3600).unwrap()
    }

    fn test_state() -> AppState {
        let pool = sqlx::postgres::PgPoolOptions::new()
            .connect_lazy("postgres://postgres:postgres@127.0.0.1:5432/farnovix_event_db")
            .unwrap();
        AppState { pool, redis: None }
    }

    #[test]
    fn slugify_generates_clean_url_slugs() {
        assert_eq!(models::slugify("Jakarta Jazz Night 2027!"), "jakarta-jazz-night-2027");
        assert_eq!(models::slugify("  Kopi Pagi: Teater Tiga Babak  "), "kopi-pagi-teater-tiga-babak");
        assert_eq!(models::slugify("!!!"), "event");
    }

    #[tokio::test]
    async fn health_endpoint_returns_ok() {
        let app = build_router(test_state(), test_jwt());
        let resp = app
            .oneshot(Request::builder().uri("/health").body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);
    }

    #[tokio::test]
    async fn create_event_rejects_customer_role() {
        let jwt = test_jwt();
        let token = jwt
            .issue(&Identity {
                id: Uuid::new_v4(),
                email: "cust@mail.com".into(),
                name: "Cust".into(),
                role: Role::Customer,
                organizer_id: None,
                staff_id: None,
            })
            .unwrap();
        let app = build_router(test_state(), jwt);
        let body = serde_json::json!({
            "title": "Event Ilegal",
            "category": "musik",
            "startDate": "2027-01-01"
        });
        let resp = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/events")
                    .header("content-type", "application/json")
                    .header("authorization", format!("Bearer {token}"))
                    .body(Body::from(body.to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::FORBIDDEN);
    }

    #[tokio::test]
    async fn admin_toggle_category_rejects_unauthenticated() {
        let app = build_router(test_state(), test_jwt());
        let resp = app
            .oneshot(
                Request::builder()
                    .method("PATCH")
                    .uri("/admin/categories/musik/toggle")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::UNAUTHORIZED);
    }
}
