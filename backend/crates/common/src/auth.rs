//! Autentikasi stateless: JWT HS256, RBAC 4 role, dan extractor Axum.
//!
//! Setiap service memverifikasi token SECARA LOKAL (tanpa memanggil `user-service`),
//! sehingga sesi yang sudah login tetap valid walau `user-service` mati (fault isolation).
//!
//! Pemakaian: pasang `Extension(JwtConfig)` pada router, lalu pakai extractor
//! `AuthUser` (wajib login) atau `OptionalAuthUser` (login opsional, mis. guest checkout).

use std::{str::FromStr, sync::Arc};

use axum::{
    async_trait,
    extract::FromRequestParts,
    http::{header::AUTHORIZATION, request::Parts, HeaderMap},
};
use chrono::Utc;
use jsonwebtoken::{
    decode, encode, errors::ErrorKind, Algorithm, DecodingKey, EncodingKey, Header, Validation,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{
    config::{env_parse, env_required},
    error::{AppError, AppResult},
};

/// Panjang minimum secret JWT (byte). Mencegah secret lemah.
pub const MIN_SECRET_LEN: usize = 32;
const ISSUER: &str = "farnovix";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    Customer,
    Organizer,
    Staff,
    Admin,
}

impl Role {
    pub fn as_str(&self) -> &'static str {
        match self {
            Role::Customer => "customer",
            Role::Organizer => "organizer",
            Role::Staff => "staff",
            Role::Admin => "admin",
        }
    }
}

impl FromStr for Role {
    type Err = String;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s.to_ascii_lowercase().as_str() {
            "customer" => Ok(Role::Customer),
            "organizer" => Ok(Role::Organizer),
            "staff" => Ok(Role::Staff),
            "admin" => Ok(Role::Admin),
            other => Err(format!("role tidak dikenal: {other}")),
        }
    }
}

/// Identitas yang dimasukkan ke dalam token saat login.
#[derive(Debug, Clone)]
pub struct Identity {
    pub id: Uuid,
    pub email: String,
    pub name: String,
    pub role: Role,
    pub organizer_id: Option<Uuid>,
    pub staff_id: Option<Uuid>,
}

/// Isi (claims) JWT. `sub` = ID user pemilik token — dasar kepemilikan tiket lintas service.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Claims {
    pub sub: Uuid,
    pub email: String,
    pub name: String,
    pub role: Role,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub organizer_id: Option<Uuid>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub staff_id: Option<Uuid>,
    pub iss: String,
    pub iat: i64,
    pub exp: i64,
}

impl Claims {
    pub fn user_id(&self) -> Uuid {
        self.sub
    }

    pub fn has_role(&self, allowed: &[Role]) -> bool {
        allowed.contains(&self.role)
    }

    /// Tolak dengan `403 Forbidden` bila role tidak termasuk `allowed`.
    pub fn require_role(&self, allowed: &[Role]) -> AppResult<()> {
        if self.has_role(allowed) {
            Ok(())
        } else {
            Err(AppError::forbidden("Kamu tidak memiliki akses ke sumber daya ini"))
        }
    }

    /// `organizer_id` wajib ada untuk role organizer.
    pub fn organizer_id_required(&self) -> AppResult<Uuid> {
        self.organizer_id
            .ok_or_else(|| AppError::forbidden("Akun ini bukan akun organizer"))
    }

    /// `staff_id` wajib ada untuk role staff.
    pub fn staff_id_required(&self) -> AppResult<Uuid> {
        self.staff_id
            .ok_or_else(|| AppError::forbidden("Akun ini bukan akun staff"))
    }
}

struct JwtInner {
    enc: EncodingKey,
    dec: DecodingKey,
    ttl_secs: i64,
}

/// Konfigurasi JWT (murah di-clone, aman dibagikan antar request).
#[derive(Clone)]
pub struct JwtConfig {
    inner: Arc<JwtInner>,
}

impl JwtConfig {
    pub fn new(secret: &str, ttl_secs: i64) -> anyhow::Result<Self> {
        if secret.len() < MIN_SECRET_LEN {
            anyhow::bail!("JWT_SECRET minimal {MIN_SECRET_LEN} karakter");
        }
        Ok(Self {
            inner: Arc::new(JwtInner {
                enc: EncodingKey::from_secret(secret.as_bytes()),
                dec: DecodingKey::from_secret(secret.as_bytes()),
                ttl_secs,
            }),
        })
    }

    /// Baca `JWT_SECRET` (wajib) dan `JWT_TTL_SECS` (default 86400 = 24 jam).
    pub fn from_env() -> anyhow::Result<Self> {
        let secret = env_required("JWT_SECRET")?;
        Self::new(&secret, env_parse("JWT_TTL_SECS", 86_400i64))
    }

    pub fn issue(&self, identity: &Identity) -> AppResult<String> {
        let now = Utc::now().timestamp();
        let claims = Claims {
            sub: identity.id,
            email: identity.email.clone(),
            name: identity.name.clone(),
            role: identity.role,
            organizer_id: identity.organizer_id,
            staff_id: identity.staff_id,
            iss: ISSUER.to_string(),
            iat: now,
            exp: now + self.inner.ttl_secs,
        };
        encode(&Header::new(Algorithm::HS256), &claims, &self.inner.enc)
            .map_err(|e| AppError::Internal(e.into()))
    }

    pub fn verify(&self, token: &str) -> AppResult<Claims> {
        let mut validation = Validation::new(Algorithm::HS256);
        validation.set_issuer(&[ISSUER]);
        validation.leeway = 5;
        decode::<Claims>(token, &self.inner.dec, &validation)
            .map(|data| data.claims)
            .map_err(|e| match e.kind() {
                ErrorKind::ExpiredSignature => AppError::unauthorized("Sesi telah berakhir, silakan masuk kembali"),
                _ => AppError::unauthorized("Token tidak valid"),
            })
    }
}

/// Ambil token dari header `Authorization: Bearer <token>`.
/// `Ok(None)` bila header tidak ada; `Err` bila header ada tetapi formatnya salah.
pub fn bearer_token(headers: &HeaderMap) -> AppResult<Option<&str>> {
    let Some(value) = headers.get(AUTHORIZATION) else {
        return Ok(None);
    };
    let raw = value
        .to_str()
        .map_err(|_| AppError::unauthorized("Header Authorization tidak valid"))?;
    let token = raw
        .strip_prefix("Bearer ")
        .or_else(|| raw.strip_prefix("bearer "))
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .ok_or_else(|| AppError::unauthorized("Header Authorization harus berformat 'Bearer <token>'"))?;
    Ok(Some(token))
}

fn jwt_from_parts(parts: &Parts) -> AppResult<JwtConfig> {
    parts
        .extensions
        .get::<JwtConfig>()
        .cloned()
        .ok_or_else(|| AppError::internal(anyhow::anyhow!("Extension<JwtConfig> belum dipasang pada router")))
}

/// Extractor: wajib login. Tanpa token / token salah → `401`.
#[derive(Debug, Clone)]
pub struct AuthUser(pub Claims);

#[async_trait]
impl<S: Send + Sync> FromRequestParts<S> for AuthUser {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, Self::Rejection> {
        let cfg = jwt_from_parts(parts)?;
        match bearer_token(&parts.headers)? {
            Some(token) => Ok(AuthUser(cfg.verify(token)?)),
            None => Err(AppError::unauthorized("Autentikasi diperlukan")),
        }
    }
}

/// Extractor: login opsional (mis. Guest Checkout).
/// Tanpa header → `None` (tamu). Token ada tapi salah/kedaluwarsa → `401` (tidak diam-diam jadi tamu).
#[derive(Debug, Clone)]
pub struct OptionalAuthUser(pub Option<Claims>);

#[async_trait]
impl<S: Send + Sync> FromRequestParts<S> for OptionalAuthUser {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, Self::Rejection> {
        match bearer_token(&parts.headers)? {
            Some(token) => {
                let cfg = jwt_from_parts(parts)?;
                Ok(OptionalAuthUser(Some(cfg.verify(token)?)))
            }
            None => Ok(OptionalAuthUser(None)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        body::Body,
        http::{Request, StatusCode},
        routing::get,
        Extension, Router,
    };
    use tower::ServiceExt;

    const SECRET: &str = "unit_test_secret_key_that_is_long_enough_123";

    fn identity(role: Role) -> Identity {
        Identity {
            id: Uuid::new_v4(),
            email: "a@gmail.com".into(),
            name: "Si A".into(),
            role,
            organizer_id: None,
            staff_id: None,
        }
    }

    #[test]
    fn issue_and_verify_roundtrip_keeps_owner_id() {
        let cfg = JwtConfig::new(SECRET, 3600).unwrap();
        let who = identity(Role::Customer);
        let token = cfg.issue(&who).unwrap();
        let claims = cfg.verify(&token).unwrap();
        assert_eq!(claims.user_id(), who.id);
        assert_eq!(claims.email, "a@gmail.com");
        assert_eq!(claims.role, Role::Customer);
    }

    #[test]
    fn short_secret_is_rejected() {
        assert!(JwtConfig::new("short", 3600).is_err());
    }

    #[test]
    fn expired_token_is_rejected() {
        let cfg = JwtConfig::new(SECRET, -120).unwrap();
        let token = cfg.issue(&identity(Role::Customer)).unwrap();
        let err = cfg.verify(&token).unwrap_err();
        assert!(matches!(err, AppError::Unauthorized(_)));
    }

    #[test]
    fn token_signed_with_other_secret_is_rejected() {
        let a = JwtConfig::new(SECRET, 3600).unwrap();
        let b = JwtConfig::new("another_secret_key_that_is_long_enough_456", 3600).unwrap();
        let token = a.issue(&identity(Role::Admin)).unwrap();
        assert!(b.verify(&token).is_err());
    }

    #[test]
    fn tampered_payload_is_rejected() {
        let cfg = JwtConfig::new(SECRET, 3600).unwrap();
        let token = cfg.issue(&identity(Role::Customer)).unwrap();
        let mut parts: Vec<String> = token.split('.').map(String::from).collect();
        // Ganti payload dengan payload lain (mis. upaya naik role) tanpa tanda tangan valid.
        parts[1] = "eyJyb2xlIjoiYWRtaW4ifQ".to_string();
        assert!(cfg.verify(&parts.join(".")).is_err());
    }

    #[test]
    fn garbage_token_is_rejected() {
        let cfg = JwtConfig::new(SECRET, 3600).unwrap();
        assert!(cfg.verify("not-a-jwt").is_err());
    }

    #[test]
    fn rbac_guard() {
        let cfg = JwtConfig::new(SECRET, 3600).unwrap();
        let claims = cfg.verify(&cfg.issue(&identity(Role::Customer)).unwrap()).unwrap();
        assert!(claims.require_role(&[Role::Customer]).is_ok());
        let err = claims.require_role(&[Role::Admin, Role::Organizer]).unwrap_err();
        assert!(matches!(err, AppError::Forbidden(_)));
        assert!(claims.organizer_id_required().is_err());
    }

    #[test]
    fn role_parsing() {
        assert_eq!("ADMIN".parse::<Role>().unwrap(), Role::Admin);
        assert_eq!(Role::Staff.as_str(), "staff");
        assert!("hacker".parse::<Role>().is_err());
    }

    async fn me(AuthUser(c): AuthUser) -> String {
        c.email
    }

    async fn maybe(OptionalAuthUser(c): OptionalAuthUser) -> String {
        c.map(|c| c.email).unwrap_or_else(|| "guest".to_string())
    }

    fn app(cfg: JwtConfig) -> Router {
        Router::new()
            .route("/me", get(me))
            .route("/maybe", get(maybe))
            .layer(Extension(cfg))
    }

    async fn call(app: Router, path: &str, auth: Option<&str>) -> (StatusCode, String) {
        let mut req = Request::builder().uri(path);
        if let Some(h) = auth {
            req = req.header("authorization", h);
        }
        let resp = app.oneshot(req.body(Body::empty()).unwrap()).await.unwrap();
        let status = resp.status();
        let bytes = axum::body::to_bytes(resp.into_body(), usize::MAX).await.unwrap();
        (status, String::from_utf8(bytes.to_vec()).unwrap())
    }

    #[tokio::test]
    async fn extractor_requires_login() {
        let cfg = JwtConfig::new(SECRET, 3600).unwrap();
        let (status, _) = call(app(cfg), "/me", None).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
    }

    #[tokio::test]
    async fn extractor_accepts_valid_token() {
        let cfg = JwtConfig::new(SECRET, 3600).unwrap();
        let token = cfg.issue(&identity(Role::Customer)).unwrap();
        let (status, body) = call(app(cfg), "/me", Some(&format!("Bearer {token}"))).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body, "a@gmail.com");
    }

    #[tokio::test]
    async fn optional_extractor_allows_guest() {
        let cfg = JwtConfig::new(SECRET, 3600).unwrap();
        let (status, body) = call(app(cfg), "/maybe", None).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body, "guest");
    }

    #[tokio::test]
    async fn optional_extractor_rejects_bad_token_instead_of_treating_as_guest() {
        let cfg = JwtConfig::new(SECRET, 3600).unwrap();
        let (status, _) = call(app(cfg), "/maybe", Some("Bearer garbage")).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
    }

    #[tokio::test]
    async fn malformed_authorization_header_is_rejected() {
        let cfg = JwtConfig::new(SECRET, 3600).unwrap();
        let (status, _) = call(app(cfg), "/me", Some("Basic abc")).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
    }
}
