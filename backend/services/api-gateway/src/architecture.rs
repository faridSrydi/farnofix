//! Live System Architecture Telemetry, Real-Time Traffic Tracer & Service Controller.
//! Powers the Admin `/arct` 3D n8n-style interactive presentation console across both
//! Linux VPS (`systemd` `farnovix@<svc>`) and Windows local development.

use std::{
    collections::{HashMap, VecDeque},
    convert::Infallible,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc,
    },
    time::{Duration, Instant},
};

use axum::{
    extract::{Path, Query, State},
    http::{HeaderMap, HeaderValue, StatusCode},
    response::{
        sse::{Event, KeepAlive, Sse},
        IntoResponse, Response,
    },
};
use chrono::Utc;
use farnovix_common::{
    auth::{bearer_token, Role},
    response::ok,
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use tokio::sync::{broadcast, RwLock};
use uuid::Uuid;

use crate::GatewayState;

const MAX_TRACE_HISTORY: usize = 60;
const CONTROLLABLE_SERVICES: [&str; 6] = [
    "user-service",
    "event-service",
    "booking-service",
    "payment-service",
    "ticket-service",
    "notification-service",
];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveTraceEvent {
    pub id: String,
    pub timestamp: String,
    pub method: String,
    pub path: String,
    pub service: String,
    pub status: u16,
    pub latency_ms: u64,
    pub flow_key: String,
    pub label: String,
    pub nodes: Vec<String>,
    pub is_action: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServiceProcessInfo {
    pub pid: Option<u32>,
    pub memory_mb: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemMetrics {
    pub hostname: String,
    pub os: String,
    pub cpu_cores: usize,
    pub cpu_usage_percent: f64,
    pub memory_used_mb: u64,
    pub memory_total_mb: u64,
    pub memory_usage_percent: f64,
    pub disk_used_gb: f64,
    pub disk_total_gb: f64,
    pub disk_usage_percent: f64,
    pub uptime_seconds: u64,
    pub load_avg: Option<String>,
}

#[derive(Debug, Clone)]
struct CachedHostSnapshot {
    collected_at: Instant,
    system: SystemMetrics,
    processes: HashMap<String, ServiceProcessInfo>,
}

#[derive(Default)]
pub struct ServiceCounters {
    pub requests: AtomicU64,
    pub errors: AtomicU64,
}

pub struct ArchitectureMonitor {
    traces: RwLock<VecDeque<LiveTraceEvent>>,
    recent_timestamps: RwLock<VecDeque<Instant>>,
    trace_tx: broadcast::Sender<LiveTraceEvent>,
    total_requests: AtomicU64,
    total_errors: AtomicU64,
    started_at: Instant,
    service_counters: HashMap<&'static str, ServiceCounters>,
    host_cache: RwLock<Option<CachedHostSnapshot>>,
    #[cfg(target_os = "linux")]
    prev_cpu_sample: std::sync::Mutex<Option<(u64, u64)>>,
}

impl ArchitectureMonitor {
    pub fn new() -> Arc<Self> {
        let mut service_counters = HashMap::new();
        for name in [
            "api-gateway",
            "user-service",
            "event-service",
            "booking-service",
            "payment-service",
            "ticket-service",
            "notification-service",
        ] {
            service_counters.insert(name, ServiceCounters::default());
        }
        let (trace_tx, _) = broadcast::channel(256);
        Arc::new(Self {
            traces: RwLock::new(VecDeque::with_capacity(MAX_TRACE_HISTORY)),
            recent_timestamps: RwLock::new(VecDeque::with_capacity(256)),
            trace_tx,
            total_requests: AtomicU64::new(0),
            total_errors: AtomicU64::new(0),
            started_at: Instant::now(),
            service_counters,
            host_cache: RwLock::new(None),
            #[cfg(target_os = "linux")]
            prev_cpu_sample: std::sync::Mutex::new(None),
        })
    }

    pub fn subscribe(&self) -> broadcast::Receiver<LiveTraceEvent> {
        self.trace_tx.subscribe()
    }

    pub async fn record_request(
        &self,
        method: &str,
        path: &str,
        service: &'static str,
        status: u16,
        latency_ms: u64,
    ) {
        // Never pollute the live traffic monitor with architecture polling or health checks.
        if path.starts_with("/api/v1/admin/architecture") || path.starts_with("/api/v1/health") {
            return;
        }

        self.total_requests.fetch_add(1, Ordering::Relaxed);
        if status >= 500 {
            self.total_errors.fetch_add(1, Ordering::Relaxed);
        }
        if let Some(c) = self.service_counters.get(service) {
            c.requests.fetch_add(1, Ordering::Relaxed);
            if status >= 500 {
                c.errors.fetch_add(1, Ordering::Relaxed);
            }
        }
        if let Some(gw) = self.service_counters.get("api-gateway") {
            gw.requests.fetch_add(1, Ordering::Relaxed);
            if status >= 500 {
                gw.errors.fetch_add(1, Ordering::Relaxed);
            }
        }

        let now = Instant::now();
        {
            let mut ts = self.recent_timestamps.write().await;
            ts.push_back(now);
            let cutoff = now.checked_sub(Duration::from_secs(60)).unwrap_or(now);
            while let Some(&front) = ts.front() {
                if front < cutoff {
                    ts.pop_front();
                } else {
                    break;
                }
            }
        }

        let (flow_key, label, nodes) = classify_flow(method, path, service, status);
        let is_action = method != "GET"
            || status >= 500
            || path.starts_with("/api/v1/events/slug/")
            || path.starts_with("/api/v1/bookings/lookup/")
            || path.starts_with("/api/v1/tickets/mine");
        let event = LiveTraceEvent {
            id: Uuid::new_v4().to_string(),
            timestamp: Utc::now().to_rfc3339(),
            method: method.to_string(),
            path: path.to_string(),
            service: service.to_string(),
            status,
            latency_ms,
            flow_key,
            label,
            nodes,
            is_action,
        };

        let _ = self.trace_tx.send(event.clone());

        let mut traces = self.traces.write().await;
        if traces.len() >= MAX_TRACE_HISTORY {
            traces.pop_back();
        }
        traces.push_front(event);
    }

    async fn get_host_snapshot(&self, force_refresh: bool) -> (SystemMetrics, HashMap<String, ServiceProcessInfo>) {
        if !force_refresh {
            let guard = self.host_cache.read().await;
            if let Some(snap) = guard.as_ref() {
                if snap.collected_at.elapsed() < Duration::from_millis(2200) {
                    return (snap.system.clone(), snap.processes.clone());
                }
            }
        }

        #[cfg(target_os = "linux")]
        let (system, processes) = self.collect_linux_metrics().await;

        #[cfg(target_os = "windows")]
        let (system, processes) = collect_windows_metrics().await;

        #[cfg(not(any(target_os = "linux", target_os = "windows")))]
        let (system, processes) = (fallback_system_metrics(self.started_at), HashMap::new());

        let mut guard = self.host_cache.write().await;
        *guard = Some(CachedHostSnapshot {
            collected_at: Instant::now(),
            system: system.clone(),
            processes: processes.clone(),
        });
        (system, processes)
    }

    #[cfg(target_os = "linux")]
    async fn collect_linux_metrics(&self) -> (SystemMetrics, HashMap<String, ServiceProcessInfo>) {
        let prev = *self.prev_cpu_sample.lock().unwrap();
        let started = self.started_at;
        let res = tokio::task::spawn_blocking(move || linux_metrics_blocking(prev, started))
            .await
            .unwrap_or_else(|_| (fallback_system_metrics(started), HashMap::new(), prev));
        if let Some(next_sample) = res.2 {
            *self.prev_cpu_sample.lock().unwrap() = Some(next_sample);
        }
        (res.0, res.1)
    }
}

fn classify_flow(method: &str, path: &str, service: &str, status: u16) -> (String, String, Vec<String>) {
    if status >= 500 {
        return (
            "fault_isolation".into(),
            format!("Fault Isolated ({status}) -> {service}"),
            vec![
                "client".into(),
                "edge".into(),
                "api-gateway".into(),
                service.into(),
            ],
        );
    }

    if path.starts_with("/api/v1/auth/register") {
        return (
            "register_otp".into(),
            "User Register + Email OTP".into(),
            vec![
                "client".into(),
                "edge".into(),
                "api-gateway".into(),
                "user-service".into(),
                "google-cf".into(),
                "postgres".into(),
                "resend".into(),
            ],
        );
    }
    if path.starts_with("/api/v1/auth/otp/verify") {
        return (
            "verify_otp".into(),
            "Verify 6-Digit Email OTP".into(),
            vec![
                "client".into(),
                "edge".into(),
                "api-gateway".into(),
                "user-service".into(),
                "postgres".into(),
            ],
        );
    }
    if path.starts_with("/api/v1/auth/google") {
        return (
            "google_oauth".into(),
            "Google OAuth 2.0 Sign-In".into(),
            vec![
                "client".into(),
                "edge".into(),
                "api-gateway".into(),
                "user-service".into(),
                "google-cf".into(),
                "postgres".into(),
            ],
        );
    }
    if path.starts_with("/api/v1/auth/login") {
        return (
            "login".into(),
            "User Login + JWT Issue".into(),
            vec![
                "client".into(),
                "edge".into(),
                "api-gateway".into(),
                "user-service".into(),
                "google-cf".into(),
                "postgres".into(),
            ],
        );
    }
    if path.starts_with("/api/v1/bookings") && method == "POST" && path.ends_with("/cancel") {
        return (
            "booking_cancel".into(),
            "Cancel Order & Release Quota".into(),
            vec![
                "client".into(),
                "edge".into(),
                "api-gateway".into(),
                "booking-service".into(),
                "postgres".into(),
            ],
        );
    }
    if path.starts_with("/api/v1/bookings") && method == "POST" {
        return (
            "booking_checkout".into(),
            "Book Ticket + Redis Lock".into(),
            vec![
                "client".into(),
                "edge".into(),
                "api-gateway".into(),
                "booking-service".into(),
                "redis".into(),
                "postgres".into(),
            ],
        );
    }
    if path.starts_with("/api/v1/payments/charge") {
        return (
            "payment_charge".into(),
            "Midtrans Snap Charge".into(),
            vec![
                "client".into(),
                "edge".into(),
                "api-gateway".into(),
                "payment-service".into(),
                "midtrans".into(),
                "postgres".into(),
            ],
        );
    }
    if path.starts_with("/api/v1/payments/webhook/midtrans") {
        return (
            "midtrans_webhook".into(),
            "Midtrans Webhook -> Outbox -> QR".into(),
            vec![
                "midtrans".into(),
                "edge".into(),
                "api-gateway".into(),
                "payment-service".into(),
                "postgres".into(),
                "rabbitmq".into(),
                "booking-service".into(),
                "ticket-service".into(),
                "notification-service".into(),
            ],
        );
    }
    if path.starts_with("/api/v1/tickets/scan") {
        return (
            "ticket_scan".into(),
            "Staff QR Check-In Scan".into(),
            vec![
                "client".into(),
                "edge".into(),
                "api-gateway".into(),
                "ticket-service".into(),
                "postgres".into(),
            ],
        );
    }
    if path.starts_with("/api/v1/notifications/contact") {
        return (
            "contact_form".into(),
            "Contact Form + Turnstile".into(),
            vec![
                "client".into(),
                "edge".into(),
                "api-gateway".into(),
                "notification-service".into(),
                "google-cf".into(),
                "postgres".into(),
                "resend".into(),
            ],
        );
    }

    (
        format!("svc_{}", service.replace('-', "_")),
        format!("{method} {path}"),
        vec![
            "client".into(),
            "edge".into(),
            "api-gateway".into(),
            service.into(),
            "postgres".into(),
        ],
    )
}

fn require_admin_token(state: &GatewayState, token: &str) -> Result<(), Response> {
    let claims = state.jwt.verify(token).map_err(|err| err.into_response())?;
    if claims.role != Role::Admin {
        return Err((
            StatusCode::FORBIDDEN,
            axum::Json(json!({
                "success": false,
                "error": { "code": "FORBIDDEN", "message": "Hanya administrator yang dapat mengakses konsol arsitektur" }
            })),
        )
            .into_response());
    }
    Ok(())
}

fn require_admin(state: &GatewayState, headers: &HeaderMap) -> Result<(), Response> {
    let token = match bearer_token(headers) {
        Ok(Some(t)) => t,
        Ok(None) => {
            return Err((
                StatusCode::UNAUTHORIZED,
                axum::Json(json!({
                    "success": false,
                    "error": { "code": "UNAUTHORIZED", "message": "Token autentikasi admin diperlukan" }
                })),
            )
                .into_response());
        }
        Err(err) => return Err(err.into_response()),
    };
    require_admin_token(state, token)
}

#[derive(Deserialize)]
pub struct StreamQuery {
    pub token: Option<String>,
}

/// `GET /api/v1/admin/architecture/stream?token=<admin_jwt>`
/// Real-time Server-Sent Events (SSE) push stream of every live request passing through API Gateway.
pub async fn stream_traces(
    State(state): State<GatewayState>,
    headers: HeaderMap,
    Query(query): Query<StreamQuery>,
) -> Response {
    let auth_res = if let Some(qtok) = query.token.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        require_admin_token(&state, qtok)
    } else {
        require_admin(&state, &headers)
    };
    if let Err(resp) = auth_res {
        return resp;
    }

    let rx = state.monitor.subscribe();
    let stream = futures_lite::stream::unfold(rx, |mut rx| async move {
        loop {
            match rx.recv().await {
                Ok(ev) => {
                    let payload = serde_json::to_string(&ev).unwrap_or_else(|_| "{}".to_string());
                    let sse_event = Event::default().event("trace").data(payload);
                    return Some((Ok::<Event, Infallible>(sse_event), rx));
                }
                Err(broadcast::error::RecvError::Lagged(_)) => continue,
                Err(broadcast::error::RecvError::Closed) => return None,
            }
        }
    });

    let mut resp = Sse::new(stream)
        .keep_alive(KeepAlive::new().interval(Duration::from_secs(12)).text("ping"))
        .into_response();
    resp.headers_mut().insert("x-accel-buffering", HeaderValue::from_static("no"));
    resp.headers_mut().insert("cache-control", HeaderValue::from_static("no-cache"));
    resp
}

async fn probe_http_with_latency(client: &reqwest::Client, base_url: &str) -> (&'static str, Option<u64>) {
    let url = format!("{}/health/ready", base_url.trim_end_matches('/'));
    let start = Instant::now();
    match client.get(&url).send().await {
        Ok(r) if r.status().is_success() => ("ok", Some(start.elapsed().as_millis() as u64)),
        Ok(_) => ("degraded", Some(start.elapsed().as_millis() as u64)),
        Err(_) => ("down", None),
    }
}

async fn probe_tcp_port(host: &str, port: u16) -> (&'static str, Option<u64>) {
    let start = Instant::now();
    match tokio::time::timeout(Duration::from_millis(600), tokio::net::TcpStream::connect((host, port))).await {
        Ok(Ok(_)) => ("ok", Some(start.elapsed().as_millis() as u64)),
        _ => ("down", None),
    }
}

/// `GET /api/v1/admin/architecture/telemetry`
pub async fn get_telemetry(State(state): State<GatewayState>, headers: HeaderMap) -> Response {
    if let Err(resp) = require_admin(&state, &headers) {
        return resp;
    }

    let c = &state.health_client;
    let u = &state.upstreams;

    let (
        user_p,
        event_p,
        booking_p,
        payment_p,
        ticket_p,
        notif_p,
        pg_p,
        redis_p,
        rmq_p,
        (system, processes),
    ) = tokio::join!(
        probe_http_with_latency(c, &u.user),
        probe_http_with_latency(c, &u.event),
        probe_http_with_latency(c, &u.booking),
        probe_http_with_latency(c, &u.payment),
        probe_http_with_latency(c, &u.ticket),
        probe_http_with_latency(c, &u.notification),
        probe_tcp_port("127.0.0.1", 5432),
        probe_tcp_port("127.0.0.1", 6379),
        probe_tcp_port("127.0.0.1", 5672),
        state.monitor.get_host_snapshot(false),
    );

    let build_svc = |name: &'static str, port: u16, status: &str, latency_ms: Option<u64>, controllable: bool| {
        let proc_info = processes.get(name);
        let counters = state.monitor.service_counters.get(name);
        json!({
            "name": name,
            "port": port,
            "status": status,
            "latencyMs": latency_ms,
            "pid": proc_info.and_then(|p| p.pid),
            "memoryMb": proc_info.and_then(|p| p.memory_mb),
            "controllable": controllable,
            "requestsTotal": counters.map(|x| x.requests.load(Ordering::Relaxed)).unwrap_or(0),
            "errorsTotal": counters.map(|x| x.errors.load(Ordering::Relaxed)).unwrap_or(0),
        })
    };

    let services = vec![
        build_svc("api-gateway", 8080, "ok", Some(1), false),
        build_svc("user-service", 8081, user_p.0, user_p.1, true),
        build_svc("event-service", 8082, event_p.0, event_p.1, true),
        build_svc("booking-service", 8083, booking_p.0, booking_p.1, true),
        build_svc("payment-service", 8084, payment_p.0, payment_p.1, true),
        build_svc("ticket-service", 8085, ticket_p.0, ticket_p.1, true),
        build_svc("notification-service", 8086, notif_p.0, notif_p.1, true),
    ];

    let infrastructure = vec![
        json!({
            "name": "postgres",
            "label": "PostgreSQL 18 (6 DB)",
            "port": 5432,
            "status": pg_p.0,
            "latencyMs": pg_p.1,
            "detail": "user_db, event_db, booking_db, payment_db, ticket_db, notification_db"
        }),
        json!({
            "name": "redis",
            "label": "Redis Distributed Lock",
            "port": 6379,
            "status": redis_p.0,
            "latencyMs": redis_p.1,
            "detail": "SET NX PX ticket hold locks & cache"
        }),
        json!({
            "name": "rabbitmq",
            "label": "RabbitMQ Outbox Broker",
            "port": 5672,
            "status": rmq_p.0,
            "latencyMs": rmq_p.1,
            "detail": "Async events: payment.completed, ticket.issued, refund.approved"
        }),
    ];

    let recent_traces: Vec<LiveTraceEvent> = {
        let guard = state.monitor.traces.read().await;
        guard.iter().cloned().collect()
    };

    let requests_per_minute = {
        let now = Instant::now();
        let cutoff = now.checked_sub(Duration::from_secs(60)).unwrap_or(now);
        let guard = state.monitor.recent_timestamps.read().await;
        guard.iter().filter(|&&t| t >= cutoff).count()
    };

    let total_requests = state.monitor.total_requests.load(Ordering::Relaxed);
    let total_errors = state.monitor.total_errors.load(Ordering::Relaxed);
    let gateway_uptime_seconds = state.monitor.started_at.elapsed().as_secs();

    ok(json!({
        "timestamp": Utc::now().to_rfc3339(),
        "system": system,
        "gatewayUptimeSeconds": gateway_uptime_seconds,
        "traffic": {
            "totalRequests": total_requests,
            "totalErrors": total_errors,
            "requestsPerMinute": requests_per_minute,
        },
        "services": services,
        "infrastructure": infrastructure,
        "recentTraces": recent_traces,
    }))
    .into_response()
}

/// `POST /api/v1/admin/architecture/services/:service/:action`
/// Starts, stops, or restarts a real microservice cleanly on Linux systemd or Windows local dev.
pub async fn control_service(
    State(state): State<GatewayState>,
    headers: HeaderMap,
    Path((service, action)): Path<(String, String)>,
) -> Response {
    if let Err(resp) = require_admin(&state, &headers) {
        return resp;
    }

    if !CONTROLLABLE_SERVICES.contains(&service.as_str()) {
        return (
            StatusCode::BAD_REQUEST,
            axum::Json(json!({
                "success": false,
                "error": {
                    "code": "INVALID_SERVICE",
                    "message": format!("Service '{service}' tidak dapat dikontrol (hanya 6 microservice downstream)")
                }
            })),
        )
            .into_response();
    }

    if !matches!(action.as_str(), "start" | "stop" | "restart") {
        return (
            StatusCode::BAD_REQUEST,
            axum::Json(json!({
                "success": false,
                "error": { "code": "INVALID_ACTION", "message": "Aksi harus 'start', 'stop', atau 'restart'" }
            })),
        )
            .into_response();
    }

    tracing::warn!(service = %service, action = %action, "Admin Architecture Controller executing service action");

    let exec_result = execute_service_action(&service, &action).await;
    if let Err(err_msg) = exec_result {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            axum::Json(json!({
                "success": false,
                "error": { "code": "CONTROL_FAILED", "message": err_msg }
            })),
        )
            .into_response();
    }

    let base_url = match service.as_str() {
        "user-service" => state.upstreams.user.as_str(),
        "event-service" => state.upstreams.event.as_str(),
        "booking-service" => state.upstreams.booking.as_str(),
        "payment-service" => state.upstreams.payment.as_str(),
        "ticket-service" => state.upstreams.ticket.as_str(),
        "notification-service" => state.upstreams.notification.as_str(),
        _ => "",
    };

    // Wait briefly until the new state settles so UI reflects it immediately.
    let mut final_status = "down";
    let mut final_latency = None;
    let attempts = if action == "stop" { 4 } else { 12 };
    for _ in 0..attempts {
        tokio::time::sleep(Duration::from_millis(250)).await;
        let (st, lat) = probe_http_with_latency(&state.health_client, base_url).await;
        final_status = st;
        final_latency = lat;
        if (action == "stop" && st == "down") || (action != "stop" && st == "ok") {
            break;
        }
    }

    // Refresh host process cache immediately
    let _ = state.monitor.get_host_snapshot(true).await;

    ok(json!({
        "service": service,
        "action": action,
        "status": final_status,
        "latencyMs": final_latency,
    }))
    .into_response()
}

#[cfg(target_os = "linux")]
async fn execute_service_action(service: &str, action: &str) -> Result<(), String> {
    let unit = format!("farnovix@{service}");
    let out = tokio::process::Command::new("systemctl")
        .arg(action)
        .arg(&unit)
        .output()
        .await
        .map_err(|e| format!("Gagal menjalankan systemctl {action} {unit}: {e}"))?;

    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(format!("systemctl {action} {unit} gagal: {stderr}"));
    }
    Ok(())
}

#[cfg(target_os = "windows")]
async fn execute_service_action(service: &str, action: &str) -> Result<(), String> {
    let svc = service.to_string();
    let act = action.to_string();
    tokio::task::spawn_blocking(move || windows_service_action_blocking(&svc, &act))
        .await
        .map_err(|e| format!("Task kontrol service gagal: {e}"))?
}

#[cfg(target_os = "windows")]
fn windows_service_action_blocking(service: &str, action: &str) -> Result<(), String> {
    use std::fs::OpenOptions;
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const DETACHED_PROCESS: u32 = 0x0000_0008;

    let exe_name = format!("{service}.exe");

    if action == "stop" || action == "restart" {
        let _ = Command::new("taskkill")
            .args(["/F", "/IM", &exe_name])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
        if action == "restart" {
            std::thread::sleep(Duration::from_millis(450));
        }
    }

    if action == "start" || action == "restart" {
        let current_exe = std::env::current_exe()
            .map_err(|e| format!("Tidak dapat membaca lokasi binary api-gateway: {e}"))?;
        let bin_dir = current_exe
            .parent()
            .ok_or_else(|| "Folder binary tidak ditemukan".to_string())?;
        let target_exe = bin_dir.join(&exe_name);
        if !target_exe.exists() {
            return Err(format!("Binary {} tidak ditemukan", target_exe.display()));
        }

        // Workdir = backend/ (two levels up from target/debug or target/release)
        let work_dir = bin_dir
            .parent()
            .and_then(|p| p.parent())
            .filter(|p| p.join(".env").exists())
            .map(|p| p.to_path_buf())
            .unwrap_or_else(|| std::env::current_dir().unwrap_or_else(|_| bin_dir.to_path_buf()));

        let logs_dir = work_dir.join("logs");
        let _ = std::fs::create_dir_all(&logs_dir);

        let out_file = OpenOptions::new()
            .create(true)
            .append(true)
            .open(logs_dir.join(format!("{service}.out.log")))
            .map_err(|e| format!("Gagal membuka log stdout: {e}"))?;
        let err_file = OpenOptions::new()
            .create(true)
            .append(true)
            .open(logs_dir.join(format!("{service}.err.log")))
            .map_err(|e| format!("Gagal membuka log stderr: {e}"))?;

        Command::new(&target_exe)
            .current_dir(&work_dir)
            .stdout(Stdio::from(out_file))
            .stderr(Stdio::from(err_file))
            .creation_flags(CREATE_NO_WINDOW | DETACHED_PROCESS)
            .spawn()
            .map_err(|e| format!("Gagal menyalakan {service}: {e}"))?;
    }

    Ok(())
}

#[cfg(not(any(target_os = "linux", target_os = "windows")))]
async fn execute_service_action(_service: &str, _action: &str) -> Result<(), String> {
    Err("Kontrol service hanya didukung pada Linux systemd dan Windows".into())
}

fn fallback_system_metrics(started_at: Instant) -> SystemMetrics {
    let cores = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(2);
    SystemMetrics {
        hostname: "farnovix-host".into(),
        os: std::env::consts::OS.into(),
        cpu_cores: cores,
        cpu_usage_percent: 0.0,
        memory_used_mb: 0,
        memory_total_mb: 0,
        memory_usage_percent: 0.0,
        disk_used_gb: 0.0,
        disk_total_gb: 0.0,
        disk_usage_percent: 0.0,
        uptime_seconds: started_at.elapsed().as_secs(),
        load_avg: None,
    }
}

#[cfg(target_os = "linux")]
fn linux_metrics_blocking(
    prev_cpu: Option<(u64, u64)>,
    started_at: Instant,
) -> (SystemMetrics, HashMap<String, ServiceProcessInfo>, Option<(u64, u64)>) {
    use std::fs;
    use std::process::Command;

    let hostname = fs::read_to_string("/etc/hostname")
        .map(|s| s.trim().to_string())
        .unwrap_or_else(|_| "farnovix-vps".into());
    let cpu_cores = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(2);

    // CPU from /proc/stat
    let mut next_cpu = prev_cpu;
    let mut cpu_usage_percent = 0.0;
    if let Ok(stat) = fs::read_to_string("/proc/stat") {
        if let Some(first) = stat.lines().next() {
            let nums: Vec<u64> = first
                .split_whitespace()
                .skip(1)
                .filter_map(|s| s.parse::<u64>().ok())
                .collect();
            if nums.len() >= 4 {
                let idle = nums[3] + nums.get(4).copied().unwrap_or(0);
                let total: u64 = nums.iter().sum();
                if let Some((prev_idle, prev_total)) = prev_cpu {
                    let delta_total = total.saturating_sub(prev_total);
                    let delta_idle = idle.saturating_sub(prev_idle);
                    if delta_total > 0 {
                        cpu_usage_percent =
                            (((delta_total.saturating_sub(delta_idle)) as f64 / delta_total as f64) * 1000.0)
                                .round()
                                / 10.0;
                    }
                }
                next_cpu = Some((idle, total));
            }
        }
    }

    // Memory from /proc/meminfo
    let mut mem_total_kb = 0u64;
    let mut mem_avail_kb = 0u64;
    if let Ok(meminfo) = fs::read_to_string("/proc/meminfo") {
        for line in meminfo.lines() {
            if let Some(rest) = line.strip_prefix("MemTotal:") {
                mem_total_kb = rest.split_whitespace().next().and_then(|s| s.parse().ok()).unwrap_or(0);
            } else if let Some(rest) = line.strip_prefix("MemAvailable:") {
                mem_avail_kb = rest.split_whitespace().next().and_then(|s| s.parse().ok()).unwrap_or(0);
            }
        }
    }
    let memory_total_mb = mem_total_kb / 1024;
    let memory_used_mb = mem_total_kb.saturating_sub(mem_avail_kb) / 1024;
    let memory_usage_percent = if memory_total_mb > 0 {
        ((memory_used_mb as f64 / memory_total_mb as f64) * 1000.0).round() / 10.0
    } else {
        0.0
    };

    // Uptime from /proc/uptime
    let uptime_seconds = fs::read_to_string("/proc/uptime")
        .ok()
        .and_then(|s| s.split_whitespace().next()?.parse::<f64>().ok())
        .map(|v| v as u64)
        .unwrap_or_else(|| started_at.elapsed().as_secs());

    // Load average
    let load_avg = fs::read_to_string("/proc/loadavg")
        .ok()
        .map(|s| s.split_whitespace().take(3).collect::<Vec<_>>().join(" "));

    // Disk from `df -k /`
    let mut disk_total_gb = 0.0;
    let mut disk_used_gb = 0.0;
    let mut disk_usage_percent = 0.0;
    if let Ok(out) = Command::new("df").args(["-k", "/"]).output() {
        let text = String::from_utf8_lossy(&out.stdout);
        if let Some(line) = text.lines().nth(1) {
            let cols: Vec<&str> = line.split_whitespace().collect();
            if cols.len() >= 4 {
                let total_kb = cols[1].parse::<f64>().unwrap_or(0.0);
                let used_kb = cols[2].parse::<f64>().unwrap_or(0.0);
                if total_kb > 0.0 {
                    disk_total_gb = ((total_kb / 1_048_576.0) * 10.0).round() / 10.0;
                    disk_used_gb = ((used_kb / 1_048_576.0) * 10.0).round() / 10.0;
                    disk_usage_percent = ((used_kb / total_kb) * 1000.0).round() / 10.0;
                }
            }
        }
    }

    // Per-service process PID & RSS memory via /proc
    let mut processes = HashMap::new();
    let targets = [
        "api-gateway",
        "user-service",
        "event-service",
        "booking-service",
        "payment-service",
        "ticket-service",
        "notification-service",
    ];
    if let Ok(entries) = fs::read_dir("/proc") {
        for entry in entries.flatten() {
            let file_name = entry.file_name();
            let Some(pid_str) = file_name.to_str() else { continue };
            let Ok(pid) = pid_str.parse::<u32>() else { continue };
            let proc_path = entry.path();
            let Ok(cmdline) = fs::read_to_string(proc_path.join("cmdline")) else { continue };
            let first_arg = cmdline.split('\0').next().unwrap_or("");
            let bin_name = first_arg.rsplit('/').next().unwrap_or("");
            if !targets.contains(&bin_name) {
                continue;
            }
            let mut rss_mb = None;
            if let Ok(status_text) = fs::read_to_string(proc_path.join("status")) {
                for line in status_text.lines() {
                    if let Some(rest) = line.strip_prefix("VmRSS:") {
                        if let Some(kb) = rest.split_whitespace().next().and_then(|v| v.parse::<f64>().ok()) {
                            rss_mb = Some(((kb / 1024.0) * 10.0).round() / 10.0);
                        }
                        break;
                    }
                }
            }
            processes.insert(
                bin_name.to_string(),
                ServiceProcessInfo {
                    pid: Some(pid),
                    memory_mb: rss_mb,
                },
            );
        }
    }

    (
        SystemMetrics {
            hostname,
            os: "Linux (VPS)".into(),
            cpu_cores,
            cpu_usage_percent,
            memory_used_mb,
            memory_total_mb,
            memory_usage_percent,
            disk_used_gb,
            disk_total_gb,
            disk_usage_percent,
            uptime_seconds,
            load_avg,
        },
        processes,
        next_cpu,
    )
}

#[cfg(target_os = "windows")]
async fn collect_windows_metrics() -> (SystemMetrics, HashMap<String, ServiceProcessInfo>) {
    tokio::task::spawn_blocking(windows_metrics_blocking)
        .await
        .unwrap_or_else(|_| (fallback_system_metrics(Instant::now()), HashMap::new()))
}

#[cfg(target_os = "windows")]
fn windows_metrics_blocking() -> (SystemMetrics, HashMap<String, ServiceProcessInfo>) {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let cores = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4);

    let script = r#"
$os = Get-CimInstance Win32_OperatingSystem
$cpu = (Get-CimInstance Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average
if ($null -eq $cpu) { $cpu = 0 }
$disk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'"
$totalMem = [math]::Round($os.TotalVisibleMemorySize / 1024)
$freeMem = [math]::Round($os.FreePhysicalMemory / 1024)
$usedMem = [math]::Max(0, $totalMem - $freeMem)
$diskTotal = if ($disk) { [math]::Round($disk.Size / 1GB, 1) } else { 0 }
$diskUsed = if ($disk) { [math]::Round(($disk.Size - $disk.FreeSpace) / 1GB, 1) } else { 0 }
$uptime = [math]::Round(((Get-Date) - $os.LastBootUpTime).TotalSeconds)
$names = @('api-gateway','user-service','event-service','booking-service','payment-service','ticket-service','notification-service')
$procs = @{}
foreach ($n in $names) {
  $p = Get-Process -Name $n -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($p) {
    $procs[$n] = @{ pid = $p.Id; memoryMb = [math]::Round($p.WorkingSet64 / 1MB, 1) }
  }
}
@{
  hostname = $os.CSName
  cpu = [math]::Round($cpu, 1)
  memUsed = $usedMem
  memTotal = $totalMem
  diskUsed = $diskUsed
  diskTotal = $diskTotal
  uptime = $uptime
  procs = $procs
} | ConvertTo-Json -Depth 4 -Compress
"#;

    let out = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    let Ok(out) = out else {
        return (fallback_system_metrics(Instant::now()), HashMap::new());
    };

    let stdout = String::from_utf8_lossy(&out.stdout);
    let parsed: Result<serde_json::Value, _> = serde_json::from_str(stdout.trim());
    let Ok(v) = parsed else {
        return (fallback_system_metrics(Instant::now()), HashMap::new());
    };

    let mem_used = v["memUsed"].as_u64().unwrap_or(0);
    let mem_total = v["memTotal"].as_u64().unwrap_or(0);
    let mem_pct = if mem_total > 0 {
        ((mem_used as f64 / mem_total as f64) * 1000.0).round() / 10.0
    } else {
        0.0
    };
    let disk_used = v["diskUsed"].as_f64().unwrap_or(0.0);
    let disk_total = v["diskTotal"].as_f64().unwrap_or(0.0);
    let disk_pct = if disk_total > 0.0 {
        ((disk_used / disk_total) * 1000.0).round() / 10.0
    } else {
        0.0
    };

    let mut processes = HashMap::new();
    if let Some(map) = v["procs"].as_object() {
        for (name, val) in map {
            processes.insert(
                name.clone(),
                ServiceProcessInfo {
                    pid: val["pid"].as_u64().map(|n| n as u32),
                    memory_mb: val["memoryMb"].as_f64(),
                },
            );
        }
    }

    (
        SystemMetrics {
            hostname: v["hostname"].as_str().unwrap_or("localhost").into(),
            os: "Windows (Local)".into(),
            cpu_cores: cores,
            cpu_usage_percent: v["cpu"].as_f64().unwrap_or(0.0),
            memory_used_mb: mem_used,
            memory_total_mb: mem_total,
            memory_usage_percent: mem_pct,
            disk_used_gb: disk_used,
            disk_total_gb: disk_total,
            disk_usage_percent: disk_pct,
            uptime_seconds: v["uptime"].as_u64().unwrap_or(0),
            load_avg: None,
        },
        processes,
    )
}
