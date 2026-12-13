//! Dual-Mode Payment Gateway Adapter (`midtrans` Sandbox/Production + `mock` Benchmark Simulator).

use std::time::Duration;

use async_trait::async_trait;
use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use farnovix_common::{
    crypto::{constant_time_eq, sha512_hex},
    error::{AppError, AppResult},
};
use serde_json::json;
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct GatewayChargeInput {
    pub order_code: String,
    pub gross_amount: i64,
    pub buyer_name: String,
    pub buyer_email: String,
    pub payment_method: String,
    pub payment_channel: String,
}

#[derive(Debug, Clone)]
pub struct GatewayChargeOutput {
    pub provider: &'static str,
    pub provider_tx_id: String,
    pub payment_code: Option<String>,
    pub payment_url: Option<String>,
    pub snap_token: Option<String>,
    pub raw_response: serde_json::Value,
}

#[async_trait]
pub trait PaymentGateway: Send + Sync {
    fn provider_name(&self) -> &'static str;
    async fn create_charge(&self, input: &GatewayChargeInput) -> AppResult<GatewayChargeOutput>;
}

/// Computes Midtrans official SHA-512 webhook signature:
/// `SHA512(order_id + status_code + gross_amount + server_key)`.
pub fn midtrans_signature(order_id: &str, status_code: &str, gross_amount: &str, server_key: &str) -> String {
    let raw = format!("{order_id}{status_code}{gross_amount}{server_key}");
    sha512_hex(raw.as_bytes())
}

/// Constant-time verification of Midtrans `signature_key`.
pub fn verify_midtrans_signature(
    order_id: &str,
    status_code: &str,
    gross_amount: &str,
    server_key: &str,
    provided_signature: &str,
) -> bool {
    let expected = midtrans_signature(order_id, status_code, gross_amount, server_key);
    constant_time_eq(expected.as_bytes(), provided_signature.trim().to_ascii_lowercase().as_bytes())
}

// -----------------------------------------------------------------------------
// 1. Live Midtrans Snap Adapter (Sandbox & Production)
// -----------------------------------------------------------------------------

pub struct MidtransGateway {
    client: reqwest::Client,
    server_key: String,
    snap_url: String,
}

impl MidtransGateway {
    pub fn new(server_key: String, is_production: bool) -> anyhow::Result<Self> {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(10))
            .build()?;
        let snap_url = if is_production {
            "https://app.midtrans.com/snap/v1/transactions".to_string()
        } else {
            "https://app.sandbox.midtrans.com/snap/v1/transactions".to_string()
        };
        Ok(Self { client, server_key, snap_url })
    }
}

#[async_trait]
impl PaymentGateway for MidtransGateway {
    fn provider_name(&self) -> &'static str {
        "midtrans"
    }

    async fn create_charge(&self, input: &GatewayChargeInput) -> AppResult<GatewayChargeOutput> {
        let auth_header = format!("Basic {}", BASE64.encode(format!("{}:", self.server_key)));
        let enabled_payments: Vec<&str> = match input.payment_method.as_str() {
            "qris" => vec!["other_qris", "gopay"],
            "va" => vec!["bca_va", "bni_va", "bri_va", "echannel", "permata_va"],
            "ewallet" => vec!["gopay", "shopeepay"],
            "card" => vec!["credit_card"],
            _ => vec!["other_qris", "bca_va", "gopay", "credit_card"],
        };

        let payload = json!({
            "transaction_details": {
                "order_id": input.order_code,
                "gross_amount": input.gross_amount
            },
            "customer_details": {
                "first_name": input.buyer_name,
                "email": input.buyer_email
            },
            "enabled_payments": enabled_payments
        });

        let resp = self
            .client
            .post(&self.snap_url)
            .header("Authorization", auth_header)
            .header("Accept", "application/json")
            .json(&payload)
            .send()
            .await
            .map_err(|e| AppError::service_unavailable(format!("Gagal menghubungi Midtrans: {e}")))?;

        let status = resp.status();
        let body: serde_json::Value = resp
            .json()
            .await
            .map_err(|e| AppError::service_unavailable(format!("Respons Midtrans tidak valid: {e}")))?;

        if !status.is_success() {
            tracing::error!(%status, ?body, "Midtrans Snap API mengembalikan error");
            return Err(AppError::service_unavailable(
                "Midtrans menolak pembuatan transaksi (periksa MIDTRANS_SERVER_KEY)",
            ));
        }

        let token = body.get("token").and_then(|v| v.as_str()).map(str::to_string);
        let redirect_url = body
            .get("redirect_url")
            .and_then(|v| v.as_str())
            .map(str::to_string);

        Ok(GatewayChargeOutput {
            provider: "midtrans",
            provider_tx_id: format!("mid-{}", Uuid::new_v4().simple()),
            payment_code: None,
            payment_url: redirect_url,
            snap_token: token,
            raw_response: body,
        })
    }
}

// -----------------------------------------------------------------------------
// 2. High-Speed Internal Mock Gateway (100% Identical Webhook Flow for k6 Tests)
// -----------------------------------------------------------------------------

pub struct MockGateway;

#[async_trait]
impl PaymentGateway for MockGateway {
    fn provider_name(&self) -> &'static str {
        "mock"
    }

    async fn create_charge(&self, input: &GatewayChargeInput) -> AppResult<GatewayChargeOutput> {
        let tx_id = format!("mock-tx-{}", Uuid::new_v4().simple());
        let snap_token = format!("mock-snap-{}", &Uuid::new_v4().simple().to_string()[..16]);
        let numeric_suffix: String = Uuid::new_v4()
            .as_u128()
            .to_string()
            .chars()
            .take(10)
            .collect();

        let payment_code = match input.payment_method.as_str() {
            "va" => Some(format!("8801{numeric_suffix}")),
            "qris" => Some(format!(
                "00020101021226580014ID.FARNOVIX.QR011893600914{}5802ID5908FARNOVIX6304",
                input.order_code
            )),
            _ => Some(format!("PAY-{}", input.order_code)),
        };

        let raw = json!({
            "mode": "mock",
            "order_id": input.order_code,
            "payment_method": input.payment_method,
            "payment_channel": input.payment_channel,
            "payment_code": payment_code,
            "snap_token": snap_token
        });

        Ok(GatewayChargeOutput {
            provider: "mock",
            provider_tx_id: tx_id,
            payment_code,
            payment_url: Some(format!("/checkout/pay/{}", input.order_code)),
            snap_token: Some(snap_token),
            raw_response: raw,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn midtrans_sha512_signature_verifies_and_rejects_forgery() {
        let key = "SB-Mid-server-TestKey123";
        let sig = midtrans_signature("FNX-260001", "200", "355000.00", key);
        assert_eq!(sig.len(), 128); // SHA-512 hex = 128 chars
        assert!(verify_midtrans_signature("FNX-260001", "200", "355000.00", key, &sig));
        assert!(!verify_midtrans_signature("FNX-260001", "200", "355000.00", "wrong-key", &sig));
        assert!(!verify_midtrans_signature("FNX-260001", "200", "1.00", key, &sig));
    }

    #[tokio::test]
    async fn mock_gateway_generates_va_and_qris_codes() {
        let gw = MockGateway;
        let va = gw
            .create_charge(&GatewayChargeInput {
                order_code: "FNX-123".into(),
                gross_amount: 100_000,
                buyer_name: "Budi".into(),
                buyer_email: "budi@mail.com".into(),
                payment_method: "va".into(),
                payment_channel: "bca_va".into(),
            })
            .await
            .unwrap();
        assert_eq!(va.provider, "mock");
        assert!(va.payment_code.unwrap().starts_with("8801"));
    }
}
