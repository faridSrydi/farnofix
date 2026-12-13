//! Hashing password Argon2id (parameter default OWASP-compatible dari crate `argon2`).

use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};

use crate::error::{AppError, AppResult};

/// Hash password dengan salt acak. Hasil berformat PHC string (`$argon2id$...`).
pub fn hash_password(password: &str) -> AppResult<String> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| AppError::internal(anyhow::anyhow!("gagal hash password: {e}")))
}

/// Verifikasi password terhadap hash PHC. Hash rusak dianggap tidak cocok (bukan panic).
pub fn verify_password(password: &str, hash: &str) -> bool {
    match PasswordHash::new(hash) {
        Ok(parsed) => Argon2::default()
            .verify_password(password.as_bytes(), &parsed)
            .is_ok(),
        Err(_) => false,
    }
}

/// Versi async: hashing itu CPU-bound, jadi dipindah ke thread blocking agar
/// tidak menahan worker async (menjaga latensi p95/p99 request lain).
pub async fn hash_password_async(password: String) -> AppResult<String> {
    tokio::task::spawn_blocking(move || hash_password(&password))
        .await
        .map_err(|e| AppError::internal(e))?
}

pub async fn verify_password_async(password: String, hash: String) -> AppResult<bool> {
    tokio::task::spawn_blocking(move || verify_password(&password, &hash))
        .await
        .map_err(|e| AppError::internal(e))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hash_then_verify() {
        let hash = hash_password("Rahasia#123").unwrap();
        assert!(hash.starts_with("$argon2id$"));
        assert!(verify_password("Rahasia#123", &hash));
        assert!(!verify_password("salah", &hash));
    }

    #[test]
    fn same_password_gets_different_hash_due_to_salt() {
        let a = hash_password("sama").unwrap();
        let b = hash_password("sama").unwrap();
        assert_ne!(a, b);
    }

    #[test]
    fn corrupted_hash_is_not_a_match() {
        assert!(!verify_password("apa saja", "bukan-hash-valid"));
    }

    #[tokio::test]
    async fn async_variants_work() {
        let hash = hash_password_async("abc12345".to_string()).await.unwrap();
        assert!(verify_password_async("abc12345".to_string(), hash.clone()).await.unwrap());
        assert!(!verify_password_async("zzz".to_string(), hash).await.unwrap());
    }
}
