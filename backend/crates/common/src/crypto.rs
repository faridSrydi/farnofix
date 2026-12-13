//! Primitif kriptografi: HMAC-SHA256 (tanda tangan QR tiket), SHA-256/512
//! (signature webhook Midtrans, hash token reset), perbandingan waktu-konstan,
//! dan token acak aman.

use argon2::password_hash::rand_core::{OsRng, RngCore};
use hmac::{Hmac, Mac};
use sha2::{Digest, Sha256, Sha512};

type HmacSha256 = Hmac<Sha256>;

/// HMAC-SHA256 → hex lowercase.
pub fn hmac_sha256_hex(secret: &[u8], message: &[u8]) -> String {
    let mut mac = HmacSha256::new_from_slice(secret).expect("HMAC menerima kunci dengan panjang berapa pun");
    mac.update(message);
    hex::encode(mac.finalize().into_bytes())
}

/// Verifikasi HMAC-SHA256 dengan perbandingan waktu-konstan (anti timing attack).
pub fn verify_hmac_sha256_hex(secret: &[u8], message: &[u8], signature_hex: &str) -> bool {
    let Ok(signature) = hex::decode(signature_hex) else {
        return false;
    };
    let mut mac = HmacSha256::new_from_slice(secret).expect("HMAC menerima kunci dengan panjang berapa pun");
    mac.update(message);
    mac.verify_slice(&signature).is_ok()
}

pub fn sha256_hex(input: &[u8]) -> String {
    hex::encode(Sha256::digest(input))
}

/// Dipakai untuk memverifikasi `signature_key` webhook Midtrans:
/// `SHA512(order_id + status_code + gross_amount + server_key)`.
pub fn sha512_hex(input: &[u8]) -> String {
    hex::encode(Sha512::digest(input))
}

/// Perbandingan string/byte dalam waktu konstan.
pub fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

/// Token acak kriptografis (CSPRNG OS), mis. token reset password. Panjang hex = `bytes * 2`.
pub fn random_token_hex(bytes: usize) -> String {
    let mut buf = vec![0u8; bytes];
    OsRng.fill_bytes(&mut buf);
    hex::encode(buf)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hmac_matches_rfc4231_test_case_2() {
        let sig = hmac_sha256_hex(b"Jefe", b"what do ya want for nothing?");
        assert_eq!(sig, "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
    }

    #[test]
    fn hmac_verify_accepts_valid_and_rejects_tampered() {
        let secret = b"qr-secret";
        let sig = hmac_sha256_hex(secret, b"FNX-260001-01");
        assert!(verify_hmac_sha256_hex(secret, b"FNX-260001-01", &sig));
        assert!(!verify_hmac_sha256_hex(secret, b"FNX-260001-02", &sig));
        assert!(!verify_hmac_sha256_hex(b"other-secret", b"FNX-260001-01", &sig));
        assert!(!verify_hmac_sha256_hex(secret, b"FNX-260001-01", "zz-bukan-hex"));
    }

    #[test]
    fn sha_known_vectors() {
        assert_eq!(
            sha256_hex(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert_eq!(
            sha512_hex(b"abc"),
            "ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f"
        );
    }

    #[test]
    fn constant_time_eq_behaves() {
        assert!(constant_time_eq(b"abc", b"abc"));
        assert!(!constant_time_eq(b"abc", b"abd"));
        assert!(!constant_time_eq(b"abc", b"abcd"));
    }

    #[test]
    fn random_tokens_are_unique_and_sized() {
        let a = random_token_hex(32);
        let b = random_token_hex(32);
        assert_eq!(a.len(), 64);
        assert_ne!(a, b);
    }
}
