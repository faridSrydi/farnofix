mod architecture;

use std::{net::SocketAddr, sync::Arc, time::{Duration, Instant}};

use axum::{
    body::{to_bytes, Body},
    extract::{Request, State},
    http::{header, HeaderName, HeaderValue, Method, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use farnovix_common::{
    auth::{bearer_token, JwtConfig},
    config::{env_or, env_parse, port_from_env},
    health_response, init_telemetry,
    response::ok,
};
use serde_json::json;
use tower::limit::ConcurrencyLimitLayer;
use tower_http::{
    cors::{AllowOrigin, Any, CorsLayer},
    trace::TraceLayer,
};
use uuid::Uuid;

const MAX_BODY_BYTES: usize = 4 * 1024 * 1024; // 4 MiB

#[derive(Clone)]
pub struct Upstreams {
    pub user: String,
    pub event: String,
    pub booking: String,
    pub payment: String,
    pub ticket: String,
    pub notification: String,
}

#[derive(Clone)]
pub struct GatewayState {
    pub client: reqwest::Client,
    pub health_client: reqwest::Client,
    pub upstreams: Arc<Upstreams>,
    pub jwt: JwtConfig,
    pub monitor: Arc<architecture::ArchitectureMonitor>,
}

/// Pure routing table: maps `/api/v1/<rest>` → `(service_name, base_url, downstream_path)`.
pub fn resolve_upstream<'a>(upstreams: &'a Upstreams, path: &str) -> Option<(&'static str, &'a str, String)> {
    let rest = path.strip_prefix("/api/v1")?;
    if rest.is_empty() || rest == "/" {
        return None;
    }

    let (service, base) = if rest.starts_with("/auth")
        || rest.starts_with("/organizers")
        || rest.starts_with("/staff")
        || rest.starts_with("/admin/users")
        || rest.starts_with("/admin/customers")
        || rest.starts_with("/admin/organizers")
        || rest.starts_with("/admin/audit-logs")
    {
        ("user-service", upstreams.user.as_str())
    } else if rest.starts_with("/events")
        || rest.starts_with("/categories")
        || rest.starts_with("/admin/categories")
        || rest.starts_with("/storefront")
        || rest.starts_with("/admin/storefront")
        || rest.starts_with("/uploads")
        || rest.starts_with("/search")
        || rest.starts_with("/blog")
        || rest.starts_with("/admin/blog")
    {
        ("event-service", upstreams.event.as_str())
    } else if rest.starts_with("/bookings") || rest.starts_with("/vouchers") {
        ("booking-service", upstreams.booking.as_str())
    } else if rest.starts_with("/payments")
        || rest.starts_with("/refunds")
        || rest.starts_with("/wallets")
        || rest.starts_with("/withdrawals")
        || rest.starts_with("/settings")
        || rest.starts_with("/admin/revenue")
        || rest.starts_with("/admin/settings")
    {
        ("payment-service", upstreams.payment.as_str())
    } else if rest.starts_with("/tickets") {
        ("ticket-service", upstreams.ticket.as_str())
    } else if rest.starts_with("/notifications") {
        ("notification-service", upstreams.notification.as_str())
    } else {
        return None;
    };

    Some((service, base, rest.to_string()))
}

fn json_error(status: StatusCode, code: &str, service: Option<&str>, message: &str) -> Response {
    let err_obj = match service {
        Some(svc) => json!({ "code": code, "service": svc, "message": message }),
        None => json!({ "code": code, "message": message }),
    };
    (status, Json(json!({ "success": false, "error": err_obj }))).into_response()
}

async fn probe_service(client: &reqwest::Client, base_url: &str) -> &'static str {
    let url = format!("{}/health/ready", base_url.trim_end_matches('/'));
    match client.get(&url).send().await {
        Ok(r) if r.status().is_success() => "ok",
        Ok(_) => "degraded",
        Err(_) => "down",
    }
}

/// Concurrent health aggregator across all 6 microservices (used by frontend & MTTR scripts).
async fn health_services(State(state): State<GatewayState>) -> impl IntoResponse {
    let c = &state.health_client;
    let u = &state.upstreams;
    let (user, event, booking, payment, ticket, notification) = tokio::join!(
        probe_service(c, &u.user),
        probe_service(c, &u.event),
        probe_service(c, &u.booking),
        probe_service(c, &u.payment),
        probe_service(c, &u.ticket),
        probe_service(c, &u.notification),
    );
    ok(json!({
        "gateway": "ok",
        "services": {
            "user-service": user,
            "event-service": event,
            "booking-service": booking,
            "payment-service": payment,
            "ticket-service": ticket,
            "notification-service": notification
        }
    }))
}

/// Single reverse proxy handler with:
/// - Stateless JWT pre-verification (zero network call to user-service!)
/// - Strict upstream timeout so 1 dead service never blocks others (fault isolation)
/// - Request-ID propagation & clean 503 JSON error envelope
async fn proxy_handler(State(state): State<GatewayState>, req: Request) -> Response {
    let method = req.method().clone();
    let uri = req.uri().clone();
    let path = uri.path().to_string();

    let Some((service_name, base_url, downstream_path)) = resolve_upstream(&state.upstreams, &path) else {
        return json_error(StatusCode::NOT_FOUND, "NOT_FOUND", None, "Endpoint API tidak ditemukan");
    };

    let req_headers = req.headers().clone();

    // Stateless JWT edge verification:
    // - No Authorization header -> Guest/Public request passes through cleanly.
    // - Present Authorization header -> verified locally without calling user-service!
    let mut verified_user: Option<(String, String)> = None;
    match bearer_token(&req_headers) {
        Ok(Some(token)) => match state.jwt.verify(token) {
            Ok(claims) => {
                verified_user = Some((claims.user_id().to_string(), claims.role.as_str().to_string()));
            }
            Err(err) => return err.into_response(),
        },
        Ok(None) => {}
        Err(err) => return err.into_response(),
    }

    let request_id = req_headers
        .get("x-request-id")
        .and_then(|v| v.to_str().ok())
        .map(str::to_string)
        .unwrap_or_else(|| Uuid::new_v4().to_string());

    let mut target_url = format!("{}{}", base_url.trim_end_matches('/'), downstream_path);
    if let Some(q) = uri.query() {
        target_url.push('?');
        target_url.push_str(q);
    }

    let body_bytes = match to_bytes(req.into_body(), MAX_BODY_BYTES).await {
        Ok(b) => b,
        Err(_) => {
            return json_error(
                StatusCode::PAYLOAD_TOO_LARGE,
                "PAYLOAD_TOO_LARGE",
                None,
                "Ukuran body request terlalu besar (maks 4 MB)",
            );
        }
    };

    let reqwest_method = match reqwest::Method::from_bytes(method.as_str().as_bytes()) {
        Ok(m) => m,
        Err(_) => {
            return json_error(
                StatusCode::METHOD_NOT_ALLOWED,
                "METHOD_NOT_ALLOWED",
                None,
                "Metode HTTP tidak didukung",
            );
        }
    };

    let mut builder = state.client.request(reqwest_method, &target_url);
    builder = builder.header("x-request-id", &request_id);

    for header_name in [
        header::AUTHORIZATION,
        header::CONTENT_TYPE,
        header::ACCEPT,
        header::COOKIE,
        HeaderName::from_static("idempotency-key"),
    ] {
        if let Some(val) = req_headers.get(&header_name) {
            if let Ok(s) = val.to_str() {
                builder = builder.header(header_name.as_str(), s);
            }
        }
    }

    if let Some((uid, role)) = verified_user {
        builder = builder
            .header("x-authenticated-user-id", uid)
            .header("x-authenticated-role", role);
    }

    if !body_bytes.is_empty() {
        builder = builder.body(body_bytes);
    }

    let started = Instant::now();
    let upstream_resp = match builder.send().await {
        Ok(r) => r,
        Err(err) => {
            tracing::warn!(service = service_name, path = %path, error = %err, "upstream unavailable");
            state
                .monitor
                .record_request(
                    method.as_str(),
                    &path,
                    service_name,
                    StatusCode::SERVICE_UNAVAILABLE.as_u16(),
                    started.elapsed().as_millis() as u64,
                )
                .await;
            return json_error(
                StatusCode::SERVICE_UNAVAILABLE,
                "SERVICE_UNAVAILABLE",
                Some(service_name),
                &format!("Layanan {service_name} sedang tidak tersedia, silakan coba lagi sebentar"),
            );
        }
    };

    let status = StatusCode::from_u16(upstream_resp.status().as_u16())
        .unwrap_or(StatusCode::BAD_GATEWAY);
    let content_type = upstream_resp
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);
    let location = upstream_resp
        .headers()
        .get(header::LOCATION)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);

    let resp_bytes = match upstream_resp.bytes().await {
        Ok(b) => b,
        Err(err) => {
            tracing::warn!(service = service_name, error = %err, "gagal membaca body upstream");
            state
                .monitor
                .record_request(
                    method.as_str(),
                    &path,
                    service_name,
                    StatusCode::BAD_GATEWAY.as_u16(),
                    started.elapsed().as_millis() as u64,
                )
                .await;
            return json_error(
                StatusCode::BAD_GATEWAY,
                "BAD_GATEWAY",
                Some(service_name),
                "Respons layanan upstream terputus",
            );
        }
    };

    state
        .monitor
        .record_request(
            method.as_str(),
            &path,
            service_name,
            status.as_u16(),
            started.elapsed().as_millis() as u64,
        )
        .await;

    let mut builder = Response::builder().status(status);
    if let Some(ct) = content_type {
        if let Ok(hv) = HeaderValue::from_str(&ct) {
            builder = builder.header(header::CONTENT_TYPE, hv);
        }
    }
    if let Some(loc) = location {
        if let Ok(hv) = HeaderValue::from_str(&loc) {
            builder = builder.header(header::LOCATION, hv);
        }
    }
    if let Ok(hv) = HeaderValue::from_str(&request_id) {
        builder = builder.header("x-request-id", hv);
    }

    builder
        .body(Body::from(resp_bytes))
        .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}

pub fn build_router(state: GatewayState, max_concurrency: usize, allowed_origins: &str) -> Router {
    let base_cors = CorsLayer::new()
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PUT,
            Method::PATCH,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers(Any);

    let trimmed = allowed_origins.trim();
    let cors = if trimmed.is_empty() || trimmed == "*" {
        base_cors.allow_origin(Any)
    } else {
        let origins: Vec<HeaderValue> = trimmed
            .split(',')
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .filter_map(|s| HeaderValue::from_str(s).ok())
            .collect();
        if origins.is_empty() {
            base_cors.allow_origin(Any)
        } else {
            base_cors.allow_origin(AllowOrigin::list(origins))
        }
    };

    Router::new()
        .route("/health", get(|| async { health_response("api-gateway") }))
        .route("/health/live", get(|| async { health_response("api-gateway") }))
        .route("/api/v1/health/services", get(health_services))
        .route("/api/v1/admin/architecture/telemetry", get(architecture::get_telemetry))
        .route("/api/v1/admin/architecture/stream", get(architecture::stream_traces))
        .route(
            "/api/v1/admin/architecture/services/:service/:action",
            post(architecture::control_service),
        )
        .fallback(proxy_handler)
        .with_state(state)
        .layer(ConcurrencyLimitLayer::new(max_concurrency))
        .layer(TraceLayer::new_for_http())
        .layer(cors)
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let _ = dotenvy::dotenv();
    init_telemetry("api_gateway=info,tower_http=info");

    let port = port_from_env("GATEWAY_PORT", 8080);
    let timeout_ms = env_parse("UPSTREAM_TIMEOUT_MS", 3_000u64);
    let max_concurrency = env_parse("GATEWAY_MAX_CONCURRENCY", 2048usize);
    let allowed_origins = env_or("CORS_ALLOWED_ORIGINS", "*");
    let jwt = JwtConfig::from_env()?;

    let upstreams = Upstreams {
        user: env_or("USER_SERVICE_URL", "http://127.0.0.1:8081"),
        event: env_or("EVENT_SERVICE_URL", "http://127.0.0.1:8082"),
        booking: env_or("BOOKING_SERVICE_URL", "http://127.0.0.1:8083"),
        payment: env_or("PAYMENT_SERVICE_URL", "http://127.0.0.1:8084"),
        ticket: env_or("TICKET_SERVICE_URL", "http://127.0.0.1:8085"),
        notification: env_or("NOTIFICATION_SERVICE_URL", "http://127.0.0.1:8086"),
    };

    let client = reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_millis(1_500))
        .timeout(Duration::from_millis(timeout_ms))
        .pool_max_idle_per_host(64)
        .build()?;

    let health_client = reqwest::Client::builder()
        .no_proxy()
        .connect_timeout(Duration::from_millis(800))
        .timeout(Duration::from_millis(1_500))
        .build()?;

    let state = GatewayState {
        client,
        health_client,
        upstreams: Arc::new(upstreams),
        jwt,
        monitor: architecture::ArchitectureMonitor::new(),
    };

    let app = build_router(state, max_concurrency, &allowed_origins);
    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    tracing::info!(timeout_ms, max_concurrency, cors = %allowed_origins, "api-gateway listening on http://{}", addr);
    let listener = tokio::net::TcpListener::bind(addr).await?;
    axum::serve(listener, app).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tower::ServiceExt;

    fn sample_upstreams() -> Upstreams {
        Upstreams {
            user: "http://127.0.0.1:1".into(),
            event: "http://127.0.0.1:1".into(),
            booking: "http://127.0.0.1:1".into(),
            payment: "http://127.0.0.1:1".into(),
            ticket: "http://127.0.0.1:1".into(),
            notification: "http://127.0.0.1:1".into(),
        }
    }

    fn test_gateway() -> Router {
        let state = GatewayState {
            client: reqwest::Client::builder()
                .no_proxy()
                .connect_timeout(Duration::from_millis(500))
                .timeout(Duration::from_millis(800))
                .build()
                .unwrap(),
            health_client: reqwest::Client::builder()
                .no_proxy()
                .timeout(Duration::from_millis(400))
                .build()
                .unwrap(),
            upstreams: Arc::new(sample_upstreams()),
            jwt: JwtConfig::new("test_secret_key_for_api_gateway_unit_tests_999", 3600).unwrap(),
            monitor: architecture::ArchitectureMonitor::new(),
        };
        build_router(state, 128, "https://farnovix-v2.vercel.app")
    }

    #[test]
    fn route_resolution_maps_all_six_services_accurately() {
        let u = sample_upstreams();
        assert_eq!(resolve_upstream(&u, "/api/v1/auth/login").unwrap().0, "user-service");
        assert_eq!(resolve_upstream(&u, "/api/v1/admin/users").unwrap().0, "user-service");
        assert_eq!(resolve_upstream(&u, "/api/v1/events/slug/jazz").unwrap().0, "event-service");
        assert_eq!(resolve_upstream(&u, "/api/v1/admin/categories/musik/toggle").unwrap().0, "event-service");
        assert_eq!(resolve_upstream(&u, "/api/v1/bookings").unwrap().0, "booking-service");
        assert_eq!(resolve_upstream(&u, "/api/v1/vouchers/validate").unwrap().0, "booking-service");
        assert_eq!(resolve_upstream(&u, "/api/v1/payments/webhook/midtrans").unwrap().0, "payment-service");
        assert_eq!(resolve_upstream(&u, "/api/v1/withdrawals").unwrap().0, "payment-service");
        assert_eq!(resolve_upstream(&u, "/api/v1/tickets/scan").unwrap().0, "ticket-service");
        assert_eq!(resolve_upstream(&u, "/api/v1/notifications/contact").unwrap().0, "notification-service");
        assert!(resolve_upstream(&u, "/api/v1/unknown").is_none());
    }

    #[tokio::test]
    async fn health_returns_ok() {
        let resp = test_gateway()
            .oneshot(Request::builder().uri("/health").body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);
    }

    #[tokio::test]
    async fn dead_upstream_returns_isolated_503_quickly() {
        let resp = test_gateway()
            .oneshot(Request::builder().uri("/api/v1/events").body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::SERVICE_UNAVAILABLE);
        let body = to_bytes(resp.into_body(), usize::MAX).await.unwrap();
        let v: serde_json::Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(v["error"]["service"], "event-service");
    }

    #[tokio::test]
    async fn invalid_jwt_rejected_at_gateway_edge_before_upstream() {
        let resp = test_gateway()
            .oneshot(
                Request::builder()
                    .uri("/api/v1/tickets/mine")
                    .header("authorization", "Bearer invalid.jwt.token")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::UNAUTHORIZED);
    }

    #[tokio::test]
    async fn health_aggregator_reports_down_services_cleanly() {
        let resp = test_gateway()
            .oneshot(
                Request::builder()
                    .uri("/api/v1/health/services")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);
        let body = to_bytes(resp.into_body(), usize::MAX).await.unwrap();
        let v: serde_json::Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(v["data"]["gateway"], "ok");
        assert_eq!(v["data"]["services"]["ticket-service"], "down");
    }
}
