use std::sync::Arc;

use axum::{
    extract::{Form, Path, Query, State},
    http::{header, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use chrono::{Duration, Utc};
use farnovix_common::{
    auth::{AuthUser, Identity, JwtConfig, Role},
    crypto::{random_token_hex, sha256_hex},
    error::{AppError, AppResult},
    messaging::{routing, EventEnvelope, Publisher},
    password::{hash_password_async, verify_password_async},
    response::{created, ok},
};
use serde::Deserialize;
use sqlx::PgPool;
use uuid::Uuid;

use crate::models::{
    AdminUserDto, AuditLogDto, AuditLogQuery, AuthResponse, ChangePasswordRequest,
    CreateAuditLogRequest, CustomerDto, ForgotPasswordRequest, GoogleAuthRequest, LoginRequest,
    OrganizerDto, OtpChallengeResponse, PaginatedAuditLogsDto, RegisterRequest, ResendOtpRequest,
    ResetPasswordRequest, SessionUserDto, StaffMemberDto, UpdateProfileRequest, UpsertStaffRequest,
    VerifyOtpRequest,
};

const OTP_TTL_SECONDS: i64 = 300; // 5 minutes
const OTP_RESEND_COOLDOWN_SECONDS: i64 = 60;
const OTP_MAX_ATTEMPTS: i32 = 5;

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub jwt: JwtConfig,
    pub publisher: Arc<Publisher>,
    pub http_client: reqwest::Client,
    pub allow_mock_google: bool,
    pub email_otp_enabled: bool,
    pub login_otp_enabled: bool,
    pub turnstile_secret: Option<String>,
    pub resend_api_key: Option<String>,
    pub google_client_id: Option<String>,
    pub google_client_secret: Option<String>,
    pub public_app_url: String,
    pub email_from: String,
    pub is_prod: bool,
}

#[derive(Deserialize)]
struct GoogleTokenInfo {
    aud: String,
    sub: String,
    email: String,
    #[serde(default)]
    email_verified: serde_json::Value,
    #[serde(default)]
    name: Option<String>,
}

#[derive(Deserialize)]
struct TurnstileVerifyResponse {
    success: bool,
    #[serde(rename = "error-codes", default)]
    error_codes: Vec<String>,
}

/// Memverifikasi token Cloudflare Turnstile ke API resmi Cloudflare.
/// Aktif otomatis jika `TURNSTILE_SECRET_KEY` terisi di `.env`.
async fn verify_turnstile(state: &AppState, token: Option<&str>) -> AppResult<()> {
    let Some(secret) = state.turnstile_secret.as_deref() else {
        return Ok(());
    };
    let token = token.map(str::trim).filter(|s| !s.is_empty()).ok_or_else(|| {
        AppError::bad_request("Verifikasi keamanan Cloudflare belum selesai. Silakan coba lagi.")
    })?;

    let resp = state
        .http_client
        .post("https://challenges.cloudflare.com/turnstile/v0/siteverify")
        .json(&serde_json::json!({
            "secret": secret,
            "response": token,
        }))
        .send()
        .await
        .map_err(|e| {
            tracing::warn!(error = %e, "gagal menghubungi Cloudflare Turnstile siteverify");
            AppError::service_unavailable("Gagal memverifikasi keamanan Cloudflare, silakan coba lagi")
        })?;

    let body: TurnstileVerifyResponse = resp.json().await.map_err(|e| {
        tracing::warn!(error = %e, "response Cloudflare Turnstile tidak valid");
        AppError::service_unavailable("Respons verifikasi keamanan tidak valid")
    })?;

    if !body.success {
        tracing::warn!(codes = ?body.error_codes, "verifikasi Cloudflare Turnstile ditolak");
        return Err(AppError::bad_request(
            "Verifikasi keamanan gagal atau kadaluarsa. Silakan ulangi verifikasi.",
        ));
    }
    Ok(())
}

fn generate_otp_6() -> String {
    let hex_str = random_token_hex(8);
    let num = u64::from_str_radix(&hex_str[..16], 16).unwrap_or(123456);
    format!("{:06}", num % 1_000_000)
}

fn hash_otp(purpose: &str, email: &str, code: &str) -> String {
    sha256_hex(format!("farnovix-otp:{purpose}:{email}:{code}").as_bytes())
}

fn normalize_otp_purpose(raw: &str) -> AppResult<&'static str> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "register" => Ok("register"),
        "login" => Ok("login"),
        _ => Err(AppError::bad_request("Tujuan OTP harus 'register' atau 'login'")),
    }
}

async fn send_otp_email(
    state: &AppState,
    email: &str,
    name: &str,
    code: &str,
    purpose: &str,
) -> AppResult<()> {
    let Some(api_key) = state.resend_api_key.as_deref() else {
        tracing::info!(
            recipient = %email,
            purpose = %purpose,
            otp = %code,
            "[DEV OTP] RESEND_API_KEY belum diisi — kode OTP dicetak di log server"
        );
        return Ok(());
    };

    let subject = if purpose == "register" {
        format!("Kode Verifikasi Pendaftaran Farnovix: {code}")
    } else {
        format!("Kode Verifikasi Masuk Farnovix: {code}")
    };
    let action_text = if purpose == "register" {
        "menyelesaikan pendaftaran akun Farnovix kamu"
    } else {
        "masuk ke akun Farnovix kamu"
    };

    let html = format!(
        r#"<div style="font-family:Inter,Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;padding:28px 20px;color:#0f172a;background:#f8fafc;">
  <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:28px;">
    <p style="margin:0;font-size:20px;font-weight:800;color:#1d4ed8;letter-spacing:-0.02em;">Farnovix</p>
    <h1 style="margin:16px 0 8px;font-size:20px;font-weight:700;color:#0f172a;">Kode Verifikasi OTP</h1>
    <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#475569;">Halo <b>{name}</b>, gunakan kode 6 digit berikut untuk {action_text}:</p>
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;padding:18px;text-align:center;margin:0 0 20px;">
      <span style="font-size:32px;font-weight:800;letter-spacing:8px;color:#1e3a8a;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">{code}</span>
    </div>
    <p style="margin:0 0 8px;font-size:13px;color:#64748b;">Kode ini berlaku selama <b>5 menit</b> dan hanya dapat digunakan satu kali.</p>
    <p style="margin:0;font-size:12px;color:#94a3b8;">Jika kamu tidak meminta kode ini, abaikan email ini dan jangan bagikan kode kepada siapa pun.</p>
  </div>
</div>"#
    );

    let resp = state
        .http_client
        .post("https://api.resend.com/emails")
        .bearer_auth(api_key)
        .json(&serde_json::json!({
            "from": state.email_from,
            "to": [email],
            "subject": subject,
            "html": html,
        }))
        .send()
        .await
        .map_err(|e| {
            tracing::error!(error = %e, recipient = %email, "gagal mengirim email OTP via Resend");
            AppError::service_unavailable("Gagal mengirim kode OTP ke email. Coba lagi sebentar.")
        })?;

    if !resp.status().is_success() {
        let status = resp.status();
        let err_body = resp.text().await.unwrap_or_default();
        tracing::error!(status = %status, body = %err_body, recipient = %email, "Resend menolak email OTP");
        return Err(AppError::service_unavailable(
            "Gagal mengirim email OTP. Pastikan konfigurasi domain email sudah aktif.",
        ));
    }

    tracing::info!(recipient = %email, purpose = %purpose, "email OTP terkirim via Resend");
    Ok(())
}

async fn issue_email_otp(
    state: &AppState,
    user_id: Uuid,
    email: &str,
    name: &str,
    purpose: &'static str,
) -> AppResult<OtpChallengeResponse> {
    let code = generate_otp_6();
    let code_hash = hash_otp(purpose, email, &code);
    let expires_at = Utc::now() + Duration::seconds(OTP_TTL_SECONDS);

    let mut tx = state.pool.begin().await?;
    // Hanguskan OTP lama yang belum dipakai untuk email & tujuan yang sama
    sqlx::query(
        "UPDATE email_otps
            SET used_at = now()
          WHERE LOWER(email) = $1 AND purpose = $2 AND used_at IS NULL",
    )
    .bind(email)
    .bind(purpose)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "INSERT INTO email_otps (id, user_id, email, purpose, code_hash, attempts, max_attempts, expires_at)
         VALUES ($1, $2, $3, $4, $5, 0, $6, $7)",
    )
    .bind(Uuid::new_v4())
    .bind(user_id)
    .bind(email)
    .bind(purpose)
    .bind(&code_hash)
    .bind(OTP_MAX_ATTEMPTS)
    .bind(expires_at)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;

    send_otp_email(state, email, name, &code, purpose).await?;

    let dev_otp = if !state.is_prod && state.resend_api_key.is_none() {
        Some(code)
    } else {
        None
    };

    Ok(OtpChallengeResponse {
        requires_otp: true,
        email: email.to_string(),
        purpose: purpose.to_string(),
        expires_in_seconds: OTP_TTL_SECONDS,
        resend_after_seconds: OTP_RESEND_COOLDOWN_SECONDS,
        dev_otp,
    })
}

fn normalize_email(raw: &str) -> AppResult<String> {
    let email = raw.trim().to_ascii_lowercase();
    if email.len() < 5 || !email.contains('@') || !email.contains('.') {
        return Err(AppError::bad_request("Format email tidak valid"));
    }
    Ok(email)
}

async fn load_session_user(pool: &PgPool, user_id: Uuid) -> AppResult<(SessionUserDto, Identity)> {
    let row: (Uuid, String, String, String, String, bool) = sqlx::query_as(
        "SELECT id, name, email, phone, role, is_suspended
           FROM users
          WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(user_id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::not_found("Pengguna tidak ditemukan"))?;

    if row.5 {
        return Err(AppError::forbidden("Akun kamu sedang ditangguhkan oleh administrator"));
    }

    let role: Role = row
        .4
        .parse()
        .map_err(|_| AppError::internal(anyhow::anyhow!("role invalid di database")))?;

    let organizer_id: Option<Uuid> = if role == Role::Organizer {
        sqlx::query_scalar("SELECT id FROM organizers WHERE user_id = $1 AND deleted_at IS NULL")
            .bind(user_id)
            .fetch_optional(pool)
            .await?
    } else {
        None
    };

    let staff_id: Option<Uuid> = if role == Role::Staff {
        sqlx::query_scalar("SELECT id FROM staff_members WHERE user_id = $1 AND deleted_at IS NULL")
            .bind(user_id)
            .fetch_optional(pool)
            .await?
    } else {
        None
    };

    let dto = SessionUserDto {
        id: row.0,
        name: row.1.clone(),
        email: row.2.clone(),
        phone: row.3,
        role,
        organizer_id,
        staff_id,
    };
    let identity = Identity {
        id: row.0,
        email: row.2,
        name: row.1,
        role,
        organizer_id,
        staff_id,
    };
    Ok((dto, identity))
}

pub async fn health_ready(State(state): State<AppState>) -> AppResult<impl IntoResponse> {
    sqlx::query_scalar::<_, i32>("SELECT 1")
        .fetch_one(&state.pool)
        .await
        .map_err(|_| AppError::service_unavailable("user_db tidak tersedia"))?;
    Ok(ok(serde_json::json!({ "service": "user-service", "db": "ok" })))
}

pub async fn register(
    State(state): State<AppState>,
    Json(req): Json<RegisterRequest>,
) -> AppResult<axum::response::Response> {
    let name = req.name.trim().to_string();
    if name.len() < 3 {
        return Err(AppError::bad_request("Nama lengkap minimal 3 karakter"));
    }
    let email = normalize_email(&req.email)?;
    if req.password.len() < 6 {
        return Err(AppError::bad_request("Password minimal 6 karakter"));
    }
    // Public registration only allows Customer or Organizer.
    if !matches!(req.role, Role::Customer | Role::Organizer) {
        return Err(AppError::forbidden(
            "Registrasi publik hanya tersedia untuk Customer atau Organizer",
        ));
    }
    verify_turnstile(&state, req.turnstile_token.as_deref()).await?;

    let pw_hash = hash_password_async(req.password).await?;
    let user_id = Uuid::new_v4();
    let mut organizer_id = None;

    let mut tx = state.pool.begin().await?;
    sqlx::query(
        "INSERT INTO users (id, name, email, password_hash, phone, role)
         VALUES ($1, $2, $3, $4, $5, $6)",
    )
    .bind(user_id)
    .bind(&name)
    .bind(&email)
    .bind(&pw_hash)
    .bind(req.phone.trim())
    .bind(req.role.as_str())
    .execute(&mut *tx)
    .await?;

    if req.role == Role::Organizer {
        let org_id = Uuid::new_v4();
        let org_name = req
            .organizer_name
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(&name);
        let city = req
            .city
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("Jakarta");

        let slug = ensure_unique_slug(&mut tx, org_name, None).await?;

        sqlx::query(
            "INSERT INTO organizers (id, user_id, slug, name, city, verified, description)
             VALUES ($1, $2, $3, $4, $5, FALSE, '')",
        )
        .bind(org_id)
        .bind(user_id)
        .bind(&slug)
        .bind(org_name)
        .bind(city)
        .execute(&mut *tx)
        .await?;
        organizer_id = Some(org_id);
    }

    tx.commit().await?;

    if state.email_otp_enabled {
        let challenge = issue_email_otp(&state, user_id, &email, &name, "register").await?;
        return Ok(created(challenge).into_response());
    }

    let identity = Identity {
        id: user_id,
        email: email.clone(),
        name: name.clone(),
        role: req.role,
        organizer_id,
        staff_id: None,
    };
    let token = state.jwt.issue(&identity)?;
    let user = SessionUserDto {
        id: user_id,
        name,
        email,
        phone: req.phone.trim().to_string(),
        role: req.role,
        organizer_id,
        staff_id: None,
    };

    Ok(created(AuthResponse { token, user }).into_response())
}

pub async fn login(
    State(state): State<AppState>,
    Json(req): Json<LoginRequest>,
) -> AppResult<axum::response::Response> {
    let email = normalize_email(&req.email)?;
    verify_turnstile(&state, req.turnstile_token.as_deref()).await?;

    let row: Option<(Uuid, String, String, bool)> = sqlx::query_as(
        "SELECT id, name, password_hash, is_suspended
           FROM users
          WHERE LOWER(email) = $1 AND deleted_at IS NULL",
    )
    .bind(&email)
    .fetch_optional(&state.pool)
    .await?;

    let Some((user_id, name, password_hash, is_suspended)) = row else {
        return Err(AppError::unauthorized("Email atau password salah"));
    };

    if is_suspended {
        return Err(AppError::forbidden("Akun kamu sedang ditangguhkan oleh administrator"));
    }

    let valid = verify_password_async(req.password, password_hash).await?;
    if !valid {
        return Err(AppError::unauthorized("Email atau password salah"));
    }

    if state.email_otp_enabled && state.login_otp_enabled {
        let challenge = issue_email_otp(&state, user_id, &email, &name, "login").await?;
        return Ok(ok(challenge).into_response());
    }

    sqlx::query("UPDATE users SET last_login_at = now(), updated_at = now() WHERE id = $1")
        .bind(user_id)
        .execute(&state.pool)
        .await?;

    let (user, identity) = load_session_user(&state.pool, user_id).await?;
    let token = state.jwt.issue(&identity)?;
    Ok(ok(AuthResponse { token, user }).into_response())
}

pub async fn verify_otp(
    State(state): State<AppState>,
    Json(req): Json<VerifyOtpRequest>,
) -> AppResult<impl IntoResponse> {
    let email = normalize_email(&req.email)?;
    let purpose = normalize_otp_purpose(&req.purpose)?;
    let code: String = req.code.chars().filter(|c| c.is_ascii_digit()).collect();
    if code.len() != 6 {
        return Err(AppError::bad_request("Kode OTP harus terdiri dari 6 digit angka"));
    }

    let row: Option<(Uuid, Uuid, String, i32, i32, chrono::DateTime<Utc>)> = sqlx::query_as(
        "SELECT id, user_id, code_hash, attempts, max_attempts, expires_at
           FROM email_otps
          WHERE LOWER(email) = $1 AND purpose = $2 AND used_at IS NULL
          ORDER BY created_at DESC
          LIMIT 1",
    )
    .bind(&email)
    .bind(purpose)
    .fetch_optional(&state.pool)
    .await?;

    let Some((otp_id, user_id, stored_hash, attempts, max_attempts, expires_at)) = row else {
        return Err(AppError::bad_request(
            "Kode OTP tidak ditemukan atau sudah digunakan. Silakan minta kode baru.",
        ));
    };

    if expires_at < Utc::now() {
        sqlx::query("UPDATE email_otps SET used_at = now() WHERE id = $1")
            .bind(otp_id)
            .execute(&state.pool)
            .await?;
        return Err(AppError::bad_request(
            "Kode OTP sudah kadaluarsa. Silakan klik kirim ulang kode.",
        ));
    }

    if attempts >= max_attempts {
        sqlx::query("UPDATE email_otps SET used_at = now() WHERE id = $1")
            .bind(otp_id)
            .execute(&state.pool)
            .await?;
        return Err(AppError::bad_request(
            "Terlalu banyak percobaan salah. Silakan minta kode OTP baru.",
        ));
    }

    let candidate_hash = hash_otp(purpose, &email, &code);
    if candidate_hash != stored_hash {
        let next_attempts = attempts + 1;
        let remaining = (max_attempts - next_attempts).max(0);
        if next_attempts >= max_attempts {
            sqlx::query("UPDATE email_otps SET attempts = $2, used_at = now() WHERE id = $1")
                .bind(otp_id)
                .bind(next_attempts)
                .execute(&state.pool)
                .await?;
            return Err(AppError::bad_request(
                "Kode OTP salah dan batas percobaan habis. Silakan minta kode baru.",
            ));
        }
        sqlx::query("UPDATE email_otps SET attempts = $2 WHERE id = $1")
            .bind(otp_id)
            .bind(next_attempts)
            .execute(&state.pool)
            .await?;
        return Err(AppError::bad_request(format!(
            "Kode OTP salah. Sisa percobaan: {remaining} kali."
        )));
    }

    let mut tx = state.pool.begin().await?;
    sqlx::query("UPDATE email_otps SET used_at = now() WHERE id = $1")
        .bind(otp_id)
        .execute(&mut *tx)
        .await?;
    sqlx::query(
        "UPDATE users
            SET email_verified_at = COALESCE(email_verified_at, now()),
                last_login_at = now(),
                updated_at = now()
          WHERE id = $1",
    )
    .bind(user_id)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;

    let (user, identity) = load_session_user(&state.pool, user_id).await?;
    let token = state.jwt.issue(&identity)?;
    Ok(ok(AuthResponse { token, user }))
}

pub async fn resend_otp(
    State(state): State<AppState>,
    Json(req): Json<ResendOtpRequest>,
) -> AppResult<impl IntoResponse> {
    let email = normalize_email(&req.email)?;
    let purpose = normalize_otp_purpose(&req.purpose)?;
    if req.turnstile_token.is_some() {
        verify_turnstile(&state, req.turnstile_token.as_deref()).await?;
    }

    let user_row: Option<(Uuid, String, bool)> = sqlx::query_as(
        "SELECT id, name, is_suspended
           FROM users
          WHERE LOWER(email) = $1 AND deleted_at IS NULL",
    )
    .bind(&email)
    .fetch_optional(&state.pool)
    .await?;

    let Some((user_id, name, is_suspended)) = user_row else {
        return Err(AppError::not_found("Akun dengan email tersebut tidak ditemukan"));
    };
    if is_suspended {
        return Err(AppError::forbidden("Akun kamu sedang ditangguhkan oleh administrator"));
    }

    let last_created: Option<chrono::DateTime<Utc>> = sqlx::query_scalar(
        "SELECT created_at
           FROM email_otps
          WHERE LOWER(email) = $1 AND purpose = $2
          ORDER BY created_at DESC
          LIMIT 1",
    )
    .bind(&email)
    .bind(purpose)
    .fetch_optional(&state.pool)
    .await?;

    if let Some(created_at) = last_created {
        let elapsed = (Utc::now() - created_at).num_seconds();
        if elapsed < OTP_RESEND_COOLDOWN_SECONDS {
            let wait = OTP_RESEND_COOLDOWN_SECONDS - elapsed;
            return Err(AppError::bad_request(format!(
                "Tunggu {wait} detik sebelum meminta kode OTP baru."
            )));
        }
    }

    let challenge = issue_email_otp(&state, user_id, &email, &name, purpose).await?;
    Ok(ok(challenge))
}

async fn complete_google_auth(state: &AppState, req: GoogleAuthRequest) -> AppResult<AuthResponse> {
    let (email, google_sub, verified_name) = if let Some(raw_token) =
        req.id_token.as_deref().map(str::trim).filter(|s| !s.is_empty())
    {
        let expected_client_id = state.google_client_id.as_deref().ok_or_else(|| {
            AppError::service_unavailable("GOOGLE_CLIENT_ID belum dikonfigurasi di server")
        })?;

        let resp = state
            .http_client
            .get("https://oauth2.googleapis.com/tokeninfo")
            .query(&[("id_token", raw_token)])
            .send()
            .await
            .map_err(|e| {
                tracing::warn!(error = %e, "gagal verifikasi Google ID token");
                AppError::service_unavailable("Gagal menghubungi layanan autentikasi Google")
            })?;

        if !resp.status().is_success() {
            return Err(AppError::unauthorized("Token Google tidak valid atau sudah kadaluarsa"));
        }

        let info: GoogleTokenInfo = resp
            .json()
            .await
            .map_err(|_| AppError::unauthorized("Respons token Google tidak valid"))?;

        if info.aud != expected_client_id {
            tracing::warn!(aud = %info.aud, "Google token audience mismatch");
            return Err(AppError::unauthorized("Token Google bukan untuk aplikasi Farnovix"));
        }

        let is_verified = match &info.email_verified {
            serde_json::Value::Bool(b) => *b,
            serde_json::Value::String(s) => s.eq_ignore_ascii_case("true"),
            _ => false,
        };
        if !is_verified {
            return Err(AppError::forbidden("Email akun Google kamu belum terverifikasi"));
        }

        let email = normalize_email(&info.email)?;
        (email, format!("google:{}", info.sub), info.name)
    } else {
        if !state.allow_mock_google {
            return Err(AppError::forbidden(
                "Login Google simulasi dinonaktifkan pada mode production. Gunakan tombol Google resmi atau email & password.",
            ));
        }
        let raw_email = req
            .email
            .as_deref()
            .ok_or_else(|| AppError::bad_request("Email atau Google ID token wajib diisi"))?;
        let email = normalize_email(raw_email)?;
        (email.clone(), format!("google:{email}"), req.name.clone())
    };

    let existing: Option<(Uuid, String, bool)> = sqlx::query_as(
        "SELECT id, role, is_suspended FROM users WHERE LOWER(email) = $1 AND deleted_at IS NULL",
    )
    .bind(&email)
    .fetch_optional(&state.pool)
    .await?;

    let user_id = if let Some((id, existing_role, suspended)) = existing {
        if suspended {
            return Err(AppError::forbidden("Akun kamu sedang ditangguhkan"));
        }
        if matches!(existing_role.as_str(), "admin" | "staff") {
            return Err(AppError::forbidden("Akun Admin/Staff wajib masuk menggunakan email dan password"));
        }
        sqlx::query(
            "UPDATE users
                SET google_id = COALESCE(google_id, $2),
                    email_verified_at = COALESCE(email_verified_at, now()),
                    last_login_at = now(),
                    updated_at = now()
              WHERE id = $1",
        )
        .bind(id)
        .bind(&google_sub)
        .execute(&state.pool)
        .await?;
        id
    } else {
        if !matches!(req.role, Role::Customer | Role::Organizer) {
            return Err(AppError::forbidden("Registrasi Google hanya untuk Customer atau Organizer"));
        }
        let id = Uuid::new_v4();
        let display_name = verified_name
            .as_deref()
            .or(req.name.as_deref())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| email.split('@').next().unwrap_or("Pengguna"));
        let random_pw = hash_password_async(random_token_hex(24)).await?;

        let mut tx = state.pool.begin().await?;
        sqlx::query(
            "INSERT INTO users (id, name, email, password_hash, role, google_id, email_verified_at, last_login_at)
             VALUES ($1, $2, $3, $4, $5, $6, now(), now())",
        )
        .bind(id)
        .bind(display_name)
        .bind(&email)
        .bind(&random_pw)
        .bind(req.role.as_str())
        .bind(&google_sub)
        .execute(&mut *tx)
        .await?;

        if req.role == Role::Organizer {
            let slug = ensure_unique_slug(&mut tx, display_name, None).await?;
            sqlx::query(
                "INSERT INTO organizers (id, user_id, slug, name, city, verified, description)
                 VALUES ($1, $2, $3, $4, 'Jakarta', FALSE, '')",
            )
            .bind(Uuid::new_v4())
            .bind(id)
            .bind(&slug)
            .bind(display_name)
            .execute(&mut *tx)
            .await?;
        }
        tx.commit().await?;
        id
    };

    let (user, identity) = load_session_user(&state.pool, user_id).await?;
    let token = state.jwt.issue(&identity)?;
    Ok(AuthResponse { token, user })
}

/// Login & registrasi dengan Google:
/// - Jika `idToken` dikirim → verifikasi resmi ke Google OAuth2 `tokeninfo` + cek `aud == GOOGLE_CLIENT_ID` & `email_verified`.
/// - Jika tanpa `idToken` → hanya diizinkan saat `ALLOW_MOCK_GOOGLE_AUTH=true` (development lokal).
/// Akun Admin/Staff selalu diblokir dari Google OAuth dan wajib pakai email + password + OTP.
pub async fn google_auth(
    State(state): State<AppState>,
    Json(req): Json<GoogleAuthRequest>,
) -> AppResult<impl IntoResponse> {
    let auth = complete_google_auth(&state, req).await?;
    Ok(ok(auth))
}

#[derive(Debug, Deserialize)]
pub struct GoogleRedirectQuery {
    pub role: Option<String>,
    pub mode: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct GoogleRedirectForm {
    pub credential: String,
}

fn url_encode_fragment(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for b in input.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(b as char),
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

fn see_other_redirect(location: &str) -> Response {
    Response::builder()
        .status(StatusCode::SEE_OTHER)
        .header(header::LOCATION, location)
        .header(header::CACHE_CONTROL, "no-store")
        .body(axum::body::Body::empty())
        .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}

fn parse_google_ctx_cookie(headers: &axum::http::HeaderMap) -> (Option<String>, Option<String>) {
    let raw = match headers.get(header::COOKIE).and_then(|v| v.to_str().ok()) {
        Some(v) => v,
        None => return (None, None),
    };
    for part in raw.split(';') {
        if let Some(val) = part.trim().strip_prefix("fnx_google_ctx=") {
            let mut segs = val.splitn(2, ':');
            let mode = segs.next().map(str::to_string);
            let role = segs.next().map(str::to_string);
            return (mode, role);
        }
    }
    (None, None)
}

#[derive(Debug, Deserialize)]
pub struct GoogleOAuthCallbackQuery {
    pub code: Option<String>,
    pub state: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GoogleOAuthTokenResponse {
    id_token: Option<String>,
}

/// Endpoint callback resmi Google OAuth 2.0 Authorization Code (`GET /api/v1/auth/google/redirect`).
/// Dipakai oleh tombol custom Google (nol iframe, nol loncat, 100% stabil di Desktop & Mobile).
pub async fn google_auth_oauth_callback(
    State(state): State<AppState>,
    Query(q): Query<GoogleOAuthCallbackQuery>,
) -> Response {
    let (mode_val, role_val) = match q.state.as_deref() {
        Some(raw) => {
            let mut segs = raw.splitn(2, ':');
            (segs.next(), segs.next())
        }
        None => (None, None),
    };
    let target_page = if mode_val == Some("register") {
        "/register"
    } else {
        "/login"
    };
    let role = match role_val {
        Some("organizer") => Role::Organizer,
        _ => Role::Customer,
    };

    if let Some(err_code) = q.error.as_deref().filter(|s| !s.is_empty()) {
        let msg = if err_code == "access_denied" {
            "Login Google dibatalkan."
        } else {
            "Autentikasi Google gagal. Silakan coba lagi."
        };
        return see_other_redirect(&format!("{target_page}#google_error={}", url_encode_fragment(msg)));
    }

    let Some(code) = q.code.as_deref().map(str::trim).filter(|s| !s.is_empty()) else {
        return see_other_redirect(&format!(
            "{target_page}#google_error={}",
            url_encode_fragment("Kode otorisasi Google tidak ditemukan.")
        ));
    };

    let (Some(client_id), Some(client_secret)) = (
        state.google_client_id.as_deref(),
        state.google_client_secret.as_deref(),
    ) else {
        return see_other_redirect(&format!(
            "{target_page}#google_error={}",
            url_encode_fragment("GOOGLE_CLIENT_ID atau GOOGLE_CLIENT_SECRET belum dikonfigurasi di server.")
        ));
    };

    let redirect_uri = format!("{}/api/v1/auth/google/redirect", state.public_app_url);
    let token_resp = match state
        .http_client
        .post("https://oauth2.googleapis.com/token")
        .form(&[
            ("code", code),
            ("client_id", client_id),
            ("client_secret", client_secret),
            ("redirect_uri", redirect_uri.as_str()),
            ("grant_type", "authorization_code"),
        ])
        .send()
        .await
    {
        Ok(r) => r,
        Err(e) => {
            tracing::warn!(error = %e, "gagal menukar authorization code Google");
            return see_other_redirect(&format!(
                "{target_page}#google_error={}",
                url_encode_fragment("Gagal menghubungi server Google OAuth.")
            ));
        }
    };

    if !token_resp.status().is_success() {
        let status = token_resp.status();
        let body = token_resp.text().await.unwrap_or_default();
        tracing::warn!(%status, %body, "Google OAuth token exchange ditolak");
        return see_other_redirect(&format!(
            "{target_page}#google_error={}",
            url_encode_fragment("Verifikasi akun Google gagal atau sesi kadaluarsa. Silakan ulangi.")
        ));
    }

    let token_data: GoogleOAuthTokenResponse = match token_resp.json().await {
        Ok(d) => d,
        Err(_) => {
            return see_other_redirect(&format!(
                "{target_page}#google_error={}",
                url_encode_fragment("Respons token Google tidak valid.")
            ));
        }
    };

    let Some(id_token) = token_data.id_token.filter(|s| !s.trim().is_empty()) else {
        return see_other_redirect(&format!(
            "{target_page}#google_error={}",
            url_encode_fragment("Google tidak mengembalikan ID token.")
        ));
    };

    let req = GoogleAuthRequest {
        email: None,
        name: None,
        role,
        id_token: Some(id_token),
    };

    match complete_google_auth(&state, req).await {
        Ok(auth) => see_other_redirect(&format!("{target_page}#google_jwt={}", url_encode_fragment(&auth.token))),
        Err(err) => {
            let msg = match err {
                AppError::BadRequest(m)
                | AppError::Unauthorized(m)
                | AppError::Forbidden(m)
                | AppError::Conflict(m)
                | AppError::ServiceUnavailable(m) => m,
                _ => "Gagal masuk dengan akun Google. Silakan coba lagi.".to_string(),
            };
            see_other_redirect(&format!("{target_page}#google_error={}", url_encode_fragment(&msg)))
        }
    }
}

/// Endpoint callback `ux_mode: 'redirect'` Google Identity Services untuk browser HP
/// (mencegah layar blank putih di `accounts.google.com/gsi/transform` & bebas `redirect_uri_mismatch`).
pub async fn google_auth_redirect(
    State(state): State<AppState>,
    headers: axum::http::HeaderMap,
    Query(q): Query<GoogleRedirectQuery>,
    Form(form): Form<GoogleRedirectForm>,
) -> Response {
    let (cookie_mode, cookie_role) = parse_google_ctx_cookie(&headers);
    let mode_val = q.mode.as_deref().or(cookie_mode.as_deref());
    let role_val = q.role.as_deref().or(cookie_role.as_deref());

    let target_page = if mode_val == Some("register") {
        "/register"
    } else {
        "/login"
    };
    let role = match role_val {
        Some("organizer") => Role::Organizer,
        _ => Role::Customer,
    };

    let req = GoogleAuthRequest {
        email: None,
        name: None,
        role,
        id_token: Some(form.credential),
    };

    match complete_google_auth(&state, req).await {
        Ok(auth) => see_other_redirect(&format!("{target_page}#google_jwt={}", url_encode_fragment(&auth.token))),
        Err(err) => {
            let msg = match err {
                AppError::BadRequest(m)
                | AppError::Unauthorized(m)
                | AppError::Forbidden(m)
                | AppError::Conflict(m)
                | AppError::ServiceUnavailable(m) => m,
                _ => "Gagal masuk dengan akun Google. Silakan coba lagi.".to_string(),
            };
            see_other_redirect(&format!("{target_page}#google_error={}", url_encode_fragment(&msg)))
        }
    }
}

pub async fn forgot_password(
    State(state): State<AppState>,
    Json(req): Json<ForgotPasswordRequest>,
) -> AppResult<impl IntoResponse> {
    let email = normalize_email(&req.email)?;
    verify_turnstile(&state, req.turnstile_token.as_deref()).await?;
    let user_row: Option<(Uuid, String)> = sqlx::query_as(
        "SELECT id, name FROM users WHERE LOWER(email) = $1 AND deleted_at IS NULL AND is_suspended = FALSE",
    )
    .bind(&email)
    .fetch_optional(&state.pool)
    .await?;

    if let Some((user_id, name)) = user_row {
        let raw_token = random_token_hex(32);
        let token_hash = sha256_hex(raw_token.as_bytes());
        let expires_at = Utc::now() + Duration::minutes(30);

        sqlx::query(
            "INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at)
             VALUES ($1, $2, $3, $4)",
        )
        .bind(Uuid::new_v4())
        .bind(user_id)
        .bind(&token_hash)
        .bind(expires_at)
        .execute(&state.pool)
        .await?;

        // Best-effort async publish to RabbitMQ so fault on RabbitMQ/notification doesn't break auth
        let envelope = EventEnvelope::new(
            routing::AUTH_RESET_PASSWORD,
            serde_json::json!({
                "userId": user_id,
                "email": email,
                "name": name,
                "resetToken": raw_token,
                "expiresAt": expires_at,
            }),
        );
        let pub_clone = state.publisher.clone();
        tokio::spawn(async move {
            if let Err(e) = pub_clone.publish(&envelope).await {
                tracing::warn!(error = %e, "gagal publish auth.reset_password ke RabbitMQ");
            }
        });
    }

    Ok(ok(serde_json::json!({
        "message": "Jika email terdaftar, tautan reset password telah dikirim."
    })))
}

pub async fn reset_password(
    State(state): State<AppState>,
    Json(req): Json<ResetPasswordRequest>,
) -> AppResult<impl IntoResponse> {
    if req.new_password.len() < 8 {
        return Err(AppError::bad_request("Password baru minimal 8 karakter"));
    }
    let token_hash = sha256_hex(req.token.trim().as_bytes());

    let row: Option<(Uuid, Uuid)> = sqlx::query_as(
        "SELECT id, user_id
           FROM password_reset_tokens
          WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()",
    )
    .bind(&token_hash)
    .fetch_optional(&state.pool)
    .await?;

    let Some((token_id, user_id)) = row else {
        return Err(AppError::bad_request("Tautan reset tidak valid atau sudah kedaluwarsa"));
    };

    let pw_hash = hash_password_async(req.new_password).await?;
    let mut tx = state.pool.begin().await?;
    sqlx::query("UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1")
        .bind(user_id)
        .bind(&pw_hash)
        .execute(&mut *tx)
        .await?;
    sqlx::query("UPDATE password_reset_tokens SET used_at = now() WHERE id = $1")
        .bind(token_id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;

    Ok(ok(serde_json::json!({ "message": "Password berhasil diperbarui." })))
}

pub async fn me(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> AppResult<impl IntoResponse> {
    let (user, _) = load_session_user(&state.pool, claims.user_id()).await?;
    Ok(ok(user))
}

pub async fn update_profile(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(req): Json<UpdateProfileRequest>,
) -> AppResult<impl IntoResponse> {
    let name = req.name.trim();
    if name.len() < 2 {
        return Err(AppError::bad_request("Nama minimal 2 karakter"));
    }

    let mut tx = state.pool.begin().await?;
    sqlx::query(
        "UPDATE users
            SET name = $2,
                phone = COALESCE($3, phone),
                updated_at = now()
          WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(claims.user_id())
    .bind(name)
    .bind(req.phone.as_deref().map(str::trim))
    .execute(&mut *tx)
    .await?;

    if claims.role == Role::Organizer {
        let next_slug = if let Some(raw_slug) = req.slug.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            let clean = slugify_text(raw_slug);
            let taken: Option<(Uuid,)> = sqlx::query_as(
                "SELECT id FROM organizers WHERE LOWER(slug) = $1 AND user_id <> $2 AND deleted_at IS NULL",
            )
            .bind(&clean)
            .bind(claims.user_id())
            .fetch_optional(&mut *tx)
            .await?;
            if taken.is_some() {
                return Err(AppError::conflict("Slug URL penyelenggara sudah dipakai organizer lain"));
            }
            Some(clean)
        } else {
            None
        };

        let logo_provided = req.logo_url.is_some();
        let logo_val = req
            .logo_url
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty());
        let cover_provided = req.cover_url.is_some();
        let cover_val = req
            .cover_url
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty());

        sqlx::query(
            "UPDATE organizers
                SET name = COALESCE($2, name),
                    slug = COALESCE($3, slug),
                    city = COALESCE($4, city),
                    description = COALESCE($5, description),
                    logo_url = CASE WHEN $6 THEN $7 ELSE logo_url END,
                    cover_url = CASE WHEN $8 THEN $9 ELSE cover_url END,
                    notify_sale = COALESCE($10, notify_sale),
                    notify_checkin = COALESCE($11, notify_checkin),
                    notify_weekly = COALESCE($12, notify_weekly),
                    updated_at = now()
              WHERE user_id = $1 AND deleted_at IS NULL",
        )
        .bind(claims.user_id())
        .bind(req.organizer_name.as_deref().map(str::trim).filter(|s| !s.is_empty()))
        .bind(next_slug.as_deref())
        .bind(req.city.as_deref().map(str::trim))
        .bind(req.description.as_deref().map(str::trim))
        .bind(logo_provided)
        .bind(logo_val)
        .bind(cover_provided)
        .bind(cover_val)
        .bind(req.notify_sale)
        .bind(req.notify_checkin)
        .bind(req.notify_weekly)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    let (user, _) = load_session_user(&state.pool, claims.user_id()).await?;
    Ok(ok(user))
}

pub async fn change_password(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(req): Json<ChangePasswordRequest>,
) -> AppResult<impl IntoResponse> {
    if req.new_password.len() < 8 {
        return Err(AppError::bad_request("Password baru minimal 8 karakter"));
    }
    let current_hash: String = sqlx::query_scalar(
        "SELECT password_hash FROM users WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(claims.user_id())
    .fetch_one(&state.pool)
    .await?;

    if !verify_password_async(req.current_password, current_hash).await? {
        return Err(AppError::bad_request("Password saat ini tidak cocok"));
    }

    let new_hash = hash_password_async(req.new_password).await?;
    sqlx::query("UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1")
        .bind(claims.user_id())
        .bind(&new_hash)
        .execute(&state.pool)
        .await?;

    Ok(ok(serde_json::json!({ "message": "Password berhasil diperbarui." })))
}

// -----------------------------------------------------------------------------
// Public Organizers (Slug + UUID lookup + Custom Branding)
// -----------------------------------------------------------------------------

fn slugify_text(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut prev_dash = true;
    for ch in raw.chars() {
        let lower = ch.to_ascii_lowercase();
        if lower.is_ascii_alphanumeric() {
            out.push(lower);
            prev_dash = false;
        } else if !prev_dash {
            out.push('-');
            prev_dash = true;
        }
    }
    let trimmed = out.trim_matches('-').to_string();
    if trimmed.is_empty() {
        "organizer".to_string()
    } else {
        trimmed
    }
}

async fn ensure_unique_slug(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    raw_name: &str,
    exclude_id: Option<Uuid>,
) -> AppResult<String> {
    let base = slugify_text(raw_name);
    for suffix in 0..1000u32 {
        let candidate = if suffix == 0 {
            base.clone()
        } else {
            format!("{base}-{suffix}")
        };
        let exists: Option<(Uuid,)> = match exclude_id {
            Some(eid) => {
                sqlx::query_as(
                    "SELECT id FROM organizers WHERE LOWER(slug) = $1 AND id <> $2 AND deleted_at IS NULL",
                )
                .bind(&candidate)
                .bind(eid)
                .fetch_optional(&mut **tx)
                .await?
            }
            None => {
                sqlx::query_as(
                    "SELECT id FROM organizers WHERE LOWER(slug) = $1 AND deleted_at IS NULL",
                )
                .bind(&candidate)
                .fetch_optional(&mut **tx)
                .await?
            }
        };
        if exists.is_none() {
            return Ok(candidate);
        }
    }
    Ok(format!("{base}-{}", &Uuid::new_v4().to_string()[..6]))
}

pub async fn list_organizers(State(state): State<AppState>) -> AppResult<impl IntoResponse> {
    let rows: Vec<OrganizerDto> = sqlx::query_as(
        "SELECT id, user_id, slug, name, city, verified, description, logo_url, cover_url,
                notify_sale, notify_checkin, notify_weekly
           FROM organizers
          WHERE deleted_at IS NULL
          ORDER BY name ASC",
    )
    .fetch_all(&state.pool)
    .await?;
    Ok(ok(rows))
}

pub async fn get_organizer(
    State(state): State<AppState>,
    Path(key): Path<String>,
) -> AppResult<impl IntoResponse> {
    let trimmed = key.trim();
    let row: Option<OrganizerDto> = if let Ok(uuid) = Uuid::parse_str(trimmed) {
        sqlx::query_as(
            "SELECT id, user_id, slug, name, city, verified, description, logo_url, cover_url,
                    notify_sale, notify_checkin, notify_weekly
               FROM organizers
              WHERE id = $1 AND deleted_at IS NULL",
        )
        .bind(uuid)
        .fetch_optional(&state.pool)
        .await?
    } else {
        sqlx::query_as(
            "SELECT id, user_id, slug, name, city, verified, description, logo_url, cover_url,
                    notify_sale, notify_checkin, notify_weekly
               FROM organizers
              WHERE LOWER(slug) = $1 AND deleted_at IS NULL",
        )
        .bind(trimmed.to_ascii_lowercase())
        .fetch_optional(&state.pool)
        .await?
    };

    let row = row.ok_or_else(|| AppError::not_found("Organizer tidak ditemukan"))?;
    Ok(ok(row))
}

// -----------------------------------------------------------------------------
// Staff Management (Organizer / Admin) & Staff Self Profile
// -----------------------------------------------------------------------------

async fn fetch_staff_dtos(pool: &PgPool, organizer_filter: Option<Uuid>) -> AppResult<Vec<StaffMemberDto>> {
    let rows: Vec<(Uuid, Uuid, Uuid, String, String, bool)> = match organizer_filter {
        Some(org_id) => {
            sqlx::query_as(
                "SELECT s.id, s.user_id, s.organizer_id, u.name, u.email, s.active
                   FROM staff_members s
                   JOIN users u ON u.id = s.user_id
                  WHERE s.organizer_id = $1 AND s.deleted_at IS NULL AND u.deleted_at IS NULL
                  ORDER BY u.name ASC",
            )
            .bind(org_id)
            .fetch_all(pool)
            .await?
        }
        None => {
            sqlx::query_as(
                "SELECT s.id, s.user_id, s.organizer_id, u.name, u.email, s.active
                   FROM staff_members s
                   JOIN users u ON u.id = s.user_id
                  WHERE s.deleted_at IS NULL AND u.deleted_at IS NULL
                  ORDER BY u.name ASC",
            )
            .fetch_all(pool)
            .await?
        }
    };

    let mut result = Vec::with_capacity(rows.len());
    for (id, user_id, organizer_id, name, email, active) in rows {
        let event_ids: Vec<Uuid> = sqlx::query_scalar(
            "SELECT event_id FROM staff_event_assignments WHERE staff_id = $1 ORDER BY assigned_at ASC",
        )
        .bind(id)
        .fetch_all(pool)
        .await?;
        result.push(StaffMemberDto { id, user_id, organizer_id, name, email, active, event_ids });
    }
    Ok(result)
}

pub async fn list_staff(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer, Role::Admin])?;
    let org_filter = if claims.role == Role::Admin {
        None
    } else {
        Some(claims.organizer_id_required()?)
    };
    let rows = fetch_staff_dtos(&state.pool, org_filter).await?;
    Ok(ok(rows))
}

pub async fn staff_me(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Staff])?;
    let staff_id = claims.staff_id_required()?;
    let row: (Uuid, Uuid, Uuid, String, String, bool) = sqlx::query_as(
        "SELECT s.id, s.user_id, s.organizer_id, u.name, u.email, s.active
           FROM staff_members s
           JOIN users u ON u.id = s.user_id
          WHERE s.id = $1 AND s.deleted_at IS NULL",
    )
    .bind(staff_id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or_else(|| AppError::not_found("Data staff tidak ditemukan"))?;

    let event_ids: Vec<Uuid> = sqlx::query_scalar(
        "SELECT event_id FROM staff_event_assignments WHERE staff_id = $1 ORDER BY assigned_at ASC",
    )
    .bind(staff_id)
    .fetch_all(&state.pool)
    .await?;

    Ok(ok(StaffMemberDto {
        id: row.0,
        user_id: row.1,
        organizer_id: row.2,
        name: row.3,
        email: row.4,
        active: row.5,
        event_ids,
    }))
}

pub async fn create_staff(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(req): Json<UpsertStaffRequest>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer])?;
    let organizer_id = claims.organizer_id_required()?;
    let name = req.name.trim().to_string();
    if name.len() < 2 {
        return Err(AppError::bad_request("Nama staff wajib diisi"));
    }
    let email = normalize_email(&req.email)?;
    let raw_pw = req
        .password
        .as_deref()
        .map(str::trim)
        .filter(|s| s.len() >= 8)
        .ok_or_else(|| AppError::bad_request("Password staff wajib diisi minimal 8 karakter"))?
        .to_string();
    let pw_hash = hash_password_async(raw_pw).await?;

    let user_id = Uuid::new_v4();
    let staff_id = Uuid::new_v4();

    let mut tx = state.pool.begin().await?;
    sqlx::query(
        "INSERT INTO users (id, name, email, password_hash, role, email_verified_at)
         VALUES ($1, $2, $3, $4, 'staff', now())",
    )
    .bind(user_id)
    .bind(&name)
    .bind(&email)
    .bind(&pw_hash)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "INSERT INTO staff_members (id, user_id, organizer_id, active)
         VALUES ($1, $2, $3, $4)",
    )
    .bind(staff_id)
    .bind(user_id)
    .bind(organizer_id)
    .bind(req.active)
    .execute(&mut *tx)
    .await?;

    for ev_id in &req.event_ids {
        sqlx::query(
            "INSERT INTO staff_event_assignments (staff_id, event_id)
             VALUES ($1, $2) ON CONFLICT DO NOTHING",
        )
        .bind(staff_id)
        .bind(ev_id)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;

    Ok(created(StaffMemberDto {
        id: staff_id,
        user_id,
        organizer_id,
        name,
        email,
        active: req.active,
        event_ids: req.event_ids,
    }))
}

pub async fn update_staff(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(staff_id): Path<Uuid>,
    Json(req): Json<UpsertStaffRequest>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer, Role::Admin])?;
    let email = normalize_email(&req.email)?;
    let name = req.name.trim().to_string();

    let row: Option<(Uuid, Uuid)> = sqlx::query_as(
        "SELECT user_id, organizer_id FROM staff_members WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(staff_id)
    .fetch_optional(&state.pool)
    .await?;

    let Some((user_id, organizer_id)) = row else {
        return Err(AppError::not_found("Staff tidak ditemukan"));
    };
    if claims.role == Role::Organizer && claims.organizer_id != Some(organizer_id) {
        return Err(AppError::forbidden("Staff bukan milik organizer kamu"));
    }

    let mut tx = state.pool.begin().await?;
    if let Some(raw_pw) = req.password.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        if raw_pw.len() < 8 {
            return Err(AppError::bad_request("Password baru minimal 8 karakter"));
        }
        let pw_hash = hash_password_async(raw_pw.to_string()).await?;
        sqlx::query("UPDATE users SET name = $2, email = $3, password_hash = $4, updated_at = now() WHERE id = $1")
            .bind(user_id)
            .bind(&name)
            .bind(&email)
            .bind(&pw_hash)
            .execute(&mut *tx)
            .await?;
    } else {
        sqlx::query("UPDATE users SET name = $2, email = $3, updated_at = now() WHERE id = $1")
            .bind(user_id)
            .bind(&name)
            .bind(&email)
            .execute(&mut *tx)
            .await?;
    }
    sqlx::query("UPDATE staff_members SET active = $2, updated_at = now() WHERE id = $1")
        .bind(staff_id)
        .bind(req.active)
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM staff_event_assignments WHERE staff_id = $1")
        .bind(staff_id)
        .execute(&mut *tx)
        .await?;
    for ev_id in &req.event_ids {
        sqlx::query(
            "INSERT INTO staff_event_assignments (staff_id, event_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
        )
        .bind(staff_id)
        .bind(ev_id)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;

    Ok(ok(StaffMemberDto {
        id: staff_id,
        user_id,
        organizer_id,
        name,
        email,
        active: req.active,
        event_ids: req.event_ids,
    }))
}

pub async fn toggle_staff(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(staff_id): Path<Uuid>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer, Role::Admin])?;
    let row: Option<(Uuid, bool)> = sqlx::query_as(
        "SELECT organizer_id, active FROM staff_members WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(staff_id)
    .fetch_optional(&state.pool)
    .await?;

    let Some((organizer_id, current_active)) = row else {
        return Err(AppError::not_found("Staff tidak ditemukan"));
    };
    if claims.role == Role::Organizer && claims.organizer_id != Some(organizer_id) {
        return Err(AppError::forbidden("Staff bukan milik organizer kamu"));
    }

    let next_active = !current_active;
    sqlx::query("UPDATE staff_members SET active = $2, updated_at = now() WHERE id = $1")
        .bind(staff_id)
        .bind(next_active)
        .execute(&state.pool)
        .await?;

    Ok(ok(serde_json::json!({ "id": staff_id, "active": next_active })))
}

// -----------------------------------------------------------------------------
// Admin Management
// -----------------------------------------------------------------------------

#[derive(Debug, Deserialize)]
pub struct UserListQuery {
    pub role: Option<String>,
}

pub async fn admin_list_users(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Query(q): Query<UserListQuery>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Admin])?;
    let rows: Vec<AdminUserDto> = match q.role.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(role) => {
            sqlx::query_as(
                "SELECT id, name, email, phone, role, is_suspended, created_at, last_login_at
                   FROM users
                  WHERE deleted_at IS NULL AND role = $1
                  ORDER BY created_at DESC",
            )
            .bind(role.to_ascii_lowercase())
            .fetch_all(&state.pool)
            .await?
        }
        None => {
            sqlx::query_as(
                "SELECT id, name, email, phone, role, is_suspended, created_at, last_login_at
                   FROM users
                  WHERE deleted_at IS NULL
                  ORDER BY created_at DESC",
            )
            .fetch_all(&state.pool)
            .await?
        }
    };
    Ok(ok(rows))
}

pub async fn admin_toggle_suspend(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(target_id): Path<Uuid>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Admin])?;
    if target_id == claims.user_id() {
        return Err(AppError::bad_request("Tidak dapat menangguhkan akun sendiri"));
    }
    let next: Option<bool> = sqlx::query_scalar(
        "UPDATE users
            SET is_suspended = NOT is_suspended, updated_at = now()
          WHERE id = $1 AND deleted_at IS NULL
          RETURNING is_suspended",
    )
    .bind(target_id)
    .fetch_optional(&state.pool)
    .await?;

    let is_suspended = next.ok_or_else(|| AppError::not_found("Pengguna tidak ditemukan"))?;
    let _ = record_audit_log(
        &state.pool,
        claims.user_id(),
        &claims.email,
        claims.role.as_str(),
        if is_suspended { "user.suspend" } else { "user.activate" },
        "user",
        &target_id.to_string(),
        &format!(
            "Admin {} akses pengguna {}",
            if is_suspended { "menangguhkan" } else { "mengaktifkan kembali" },
            target_id
        ),
    )
    .await;
    Ok(ok(serde_json::json!({ "id": target_id, "isSuspended": is_suspended })))
}

pub async fn admin_list_customers(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Admin])?;
    let rows: Vec<CustomerDto> = sqlx::query_as(
        "SELECT id, name, email, phone, created_at AS joined_at
           FROM users
          WHERE role = 'customer' AND deleted_at IS NULL
          ORDER BY created_at DESC",
    )
    .fetch_all(&state.pool)
    .await?;
    Ok(ok(rows))
}

pub async fn admin_toggle_verify_organizer(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(org_id): Path<Uuid>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Admin])?;
    let next: Option<bool> = sqlx::query_scalar(
        "UPDATE organizers
            SET verified = NOT verified, updated_at = now()
          WHERE id = $1 AND deleted_at IS NULL
          RETURNING verified",
    )
    .bind(org_id)
    .fetch_optional(&state.pool)
    .await?;

    let verified = next.ok_or_else(|| AppError::not_found("Organizer tidak ditemukan"))?;
    let _ = record_audit_log(
        &state.pool,
        claims.user_id(),
        &claims.email,
        claims.role.as_str(),
        if verified { "organizer.verify" } else { "organizer.unverify" },
        "organizer",
        &org_id.to_string(),
        &format!(
            "Admin {} verifikasi organizer {}",
            if verified { "menyetujui" } else { "mencabut" },
            org_id
        ),
    )
    .await;
    Ok((StatusCode::OK, ok(serde_json::json!({ "id": org_id, "verified": verified }))))
}

// -----------------------------------------------------------------------------
// Admin Audit Log (Server-side Pagination + Search)
// -----------------------------------------------------------------------------

async fn record_audit_log(
    pool: &PgPool,
    actor_id: Uuid,
    actor_email: &str,
    actor_role: &str,
    action: &str,
    target_type: &str,
    target_id: &str,
    summary: &str,
) -> Result<AuditLogDto, sqlx::Error> {
    sqlx::query_as(
        "INSERT INTO audit_logs (id, actor_id, actor_email, actor_role, action, target_type, target_id, summary)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id, actor_id, actor_email, actor_role, action, target_type, target_id, summary, created_at",
    )
    .bind(Uuid::new_v4())
    .bind(actor_id)
    .bind(actor_email)
    .bind(actor_role)
    .bind(action)
    .bind(target_type)
    .bind(target_id)
    .bind(summary)
    .fetch_one(pool)
    .await
}

pub async fn admin_create_audit_log(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(req): Json<CreateAuditLogRequest>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Admin])?;
    if req.action.trim().is_empty() || req.summary.trim().is_empty() {
        return Err(AppError::bad_request("action dan summary wajib diisi"));
    }
    let row = record_audit_log(
        &state.pool,
        claims.user_id(),
        &claims.email,
        claims.role.as_str(),
        req.action.trim(),
        req.target_type.trim(),
        req.target_id.trim(),
        req.summary.trim(),
    )
    .await?;
    Ok(created(row))
}

pub async fn admin_list_audit_logs(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Query(q): Query<AuditLogQuery>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Admin])?;
    let page = q.page.unwrap_or(1).max(1);
    let limit = q.limit.unwrap_or(15).clamp(1, 100);
    let offset = (page - 1) * limit;
    let search = q.q.as_deref().map(str::trim).filter(|s| !s.is_empty()).map(|s| format!("%{}%", s.to_lowercase()));
    let action_filter = q.action.as_deref().map(str::trim).filter(|s| !s.is_empty());

    let total: i64 = sqlx::query_scalar(
        "SELECT COUNT(*)
           FROM audit_logs
          WHERE ($1::text IS NULL OR LOWER(summary) LIKE $1 OR LOWER(actor_email) LIKE $1 OR LOWER(action) LIKE $1 OR LOWER(target_id) LIKE $1)
            AND ($2::text IS NULL OR action = $2)",
    )
    .bind(&search)
    .bind(action_filter)
    .fetch_one(&state.pool)
    .await?;

    let items: Vec<AuditLogDto> = sqlx::query_as(
        "SELECT id, actor_id, actor_email, actor_role, action, target_type, target_id, summary, created_at
           FROM audit_logs
          WHERE ($1::text IS NULL OR LOWER(summary) LIKE $1 OR LOWER(actor_email) LIKE $1 OR LOWER(action) LIKE $1 OR LOWER(target_id) LIKE $1)
            AND ($2::text IS NULL OR action = $2)
          ORDER BY created_at DESC
          LIMIT $3 OFFSET $4",
    )
    .bind(&search)
    .bind(action_filter)
    .bind(limit)
    .bind(offset)
    .fetch_all(&state.pool)
    .await?;

    let total_pages = ((total as f64) / (limit as f64)).ceil().max(1.0) as i64;
    Ok(ok(PaginatedAuditLogsDto {
        items,
        total,
        page,
        limit,
        total_pages,
    }))
}
