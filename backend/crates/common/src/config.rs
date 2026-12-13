//! Helper pembacaan konfigurasi dari environment variable.

use std::{env, str::FromStr};

/// Ambil env var; jika tidak ada / kosong gunakan `default`.
pub fn env_or(key: &str, default: &str) -> String {
    env::var(key)
        .ok()
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| default.to_string())
}

/// Ambil env var wajib. Gagal dengan pesan jelas jika tidak diisi.
pub fn env_required(key: &str) -> anyhow::Result<String> {
    match env::var(key) {
        Ok(v) if !v.trim().is_empty() => Ok(v),
        _ => anyhow::bail!("environment variable `{key}` wajib diisi"),
    }
}

/// Parse env var ke tipe `T`. Nilai yang tidak valid TIDAK diam-diam diabaikan:
/// dicatat sebagai warning lalu memakai `default`.
pub fn env_parse<T: FromStr>(key: &str, default: T) -> T {
    match env::var(key) {
        Ok(raw) if !raw.trim().is_empty() => match raw.trim().parse::<T>() {
            Ok(v) => v,
            Err(_) => {
                tracing::warn!(key, value = %raw, "nilai environment variable tidak valid, memakai default");
                default
            }
        },
        _ => default,
    }
}

/// Port layanan dari env var (mis. `USER_SERVICE_PORT`).
pub fn port_from_env(key: &str, default: u16) -> u16 {
    env_parse(key, default)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn env_or_uses_default_when_missing() {
        assert_eq!(env_or("FNX_TEST_MISSING_KEY_1", "fallback"), "fallback");
    }

    #[test]
    fn env_required_fails_when_missing() {
        let err = env_required("FNX_TEST_MISSING_KEY_2").unwrap_err();
        assert!(err.to_string().contains("FNX_TEST_MISSING_KEY_2"));
    }

    #[test]
    fn env_parse_falls_back_on_missing() {
        assert_eq!(env_parse::<u32>("FNX_TEST_MISSING_KEY_3", 42), 42);
    }
}
