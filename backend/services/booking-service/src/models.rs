use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

pub const SERVICE_FEE_PER_TICKET: i64 = 5_000;

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct ParticipantDto {
    pub seq_no: i32,
    pub participant_name: String,
    pub participant_email: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookingDto {
    pub id: Uuid,
    pub order_code: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub user_id: Option<Uuid>,
    pub organizer_id: Uuid,
    pub event_id: Uuid,
    pub ticket_category_id: Uuid,
    pub ticket_name: String,
    pub buyer_name: String,
    pub buyer_email: String,
    pub buyer_phone: String,
    pub qty: i32,
    pub unit_price: i64,
    pub subtotal: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub voucher_code: Option<String>,
    pub discount: i64,
    pub fee: i64,
    pub total: i64,
    pub status: String,
    pub expires_at: DateTime<Utc>,
    pub created_at: DateTime<Utc>,
    pub participants: Vec<ParticipantDto>,
    /// HMAC-SHA256 signature over booking financial fields so clients cannot tamper with prices.
    pub payment_signature: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateBookingRequest {
    pub ticket_category_id: Uuid,
    pub qty: i32,
    pub buyer_name: String,
    pub buyer_email: String,
    #[serde(default)]
    pub buyer_phone: String,
    #[serde(default)]
    pub participant_names: Vec<String>,
    pub voucher_code: Option<String>,
    pub idempotency_key: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuotaStatusDto {
    pub ticket_category_id: Uuid,
    pub event_id: Uuid,
    pub ticket_name: String,
    pub unit_price: i64,
    pub quota: i32,
    pub reserved: i32,
    pub sold: i32,
    pub available: i32,
    pub oversold: i32,
    pub active: bool,
    pub lock_mode: &'static str,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResetBenchmarkQuotaRequest {
    pub quota: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct VoucherDto {
    pub id: Uuid,
    pub organizer_id: Uuid,
    pub event_id: Option<Uuid>,
    pub code: String,
    #[serde(rename = "type")]
    pub discount_type: String,
    #[serde(rename = "value")]
    pub discount_value: i64,
    pub quota: i32,
    pub used: i32,
    pub active: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateVoucherRequest {
    pub code: String,
    #[serde(rename = "type")]
    pub discount_type: String,
    #[serde(rename = "value")]
    pub discount_value: i64,
    pub quota: i32,
    pub event_id: Option<Uuid>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidateVoucherRequest {
    pub code: String,
    pub event_id: Uuid,
    pub subtotal: i64,
}

pub fn compute_discount(discount_type: &str, value: i64, subtotal: i64) -> i64 {
    if subtotal <= 0 || value <= 0 {
        return 0;
    }
    match discount_type {
        "percent" => ((subtotal * value.min(100)) / 100).min(subtotal),
        "flat" => value.min(subtotal),
        _ => 0,
    }
}

/// Canonical HMAC-SHA256 signature binding booking ID, order code, quantities, and amounts.
pub fn sign_booking_payment(
    secret: &str,
    booking_id: Uuid,
    order_code: &str,
    organizer_id: Uuid,
    event_id: Uuid,
    ticket_category_id: Uuid,
    qty: i32,
    total: i64,
    service_fee: i64,
) -> String {
    let msg = format!(
        "{booking_id}|{order_code}|{organizer_id}|{event_id}|{ticket_category_id}|{qty}|{total}|{service_fee}"
    );
    farnovix_common::crypto::hmac_sha256_hex(secret.as_bytes(), msg.as_bytes())
}
