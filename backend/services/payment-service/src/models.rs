use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParticipantSnapshot {
    pub seq_no: i32,
    pub participant_name: String,
    pub participant_email: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateChargeRequest {
    pub booking_id: Uuid,
    pub order_code: String,
    pub organizer_id: Uuid,
    pub event_id: Uuid,
    pub ticket_category_id: Uuid,
    pub ticket_name: String,
    pub qty: i32,
    pub buyer_name: String,
    pub buyer_email: String,
    #[serde(default)]
    pub participants: Vec<ParticipantSnapshot>,
    /// `qris | va | ewallet | card`
    pub payment_method: String,
    /// `qris | bca_va | bni_va | bri_va | mandiri_va | gopay | shopeepay | credit_card`
    pub payment_channel: Option<String>,
    pub gross_amount: i64,
    pub service_fee: i64,
    pub expires_at: DateTime<Utc>,
    pub idempotency_key: Option<String>,
    /// HMAC-SHA256 signature issued by booking-service preventing client-side price tampering.
    pub payment_signature: String,
}

#[derive(Debug, Clone, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct PaymentDto {
    pub id: Uuid,
    pub booking_id: Uuid,
    pub order_code: String,
    pub owner_user_id: Option<Uuid>,
    pub organizer_id: Uuid,
    pub event_id: Uuid,
    pub ticket_category_id: Uuid,
    pub ticket_name: String,
    pub qty: i32,
    pub buyer_name: String,
    pub buyer_email: String,
    pub provider: String,
    pub provider_tx_id: Option<String>,
    pub payment_method: String,
    pub payment_channel: String,
    pub payment_code: Option<String>,
    pub payment_url: Option<String>,
    pub snap_token: Option<String>,
    pub gross_amount: i64,
    pub service_fee: i64,
    pub platform_commission: i64,
    pub net_organizer_amount: i64,
    pub status: String,
    pub expires_at: DateTime<Utc>,
    pub paid_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

/// Official Midtrans HTTP Notification Webhook payload.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MidtransWebhookPayload {
    pub order_id: String,
    pub status_code: String,
    pub gross_amount: String,
    pub signature_key: String,
    pub transaction_status: String,
    #[serde(default)]
    pub transaction_id: Option<String>,
    #[serde(default)]
    pub payment_type: Option<String>,
    #[serde(default)]
    pub fraud_status: Option<String>,
}

#[derive(Debug, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct WalletDto {
    pub organizer_id: Uuid,
    pub available_balance: i64,
    pub pending_balance: i64,
    pub total_withdrawn: i64,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct WalletLedgerDto {
    pub id: Uuid,
    pub organizer_id: Uuid,
    pub entry_type: String,
    pub amount: i64,
    pub balance_after: i64,
    pub reference_id: Uuid,
    pub description: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RequestRefundRequest {
    pub order_code: String,
    #[serde(default)]
    pub reason: String,
    pub idempotency_key: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DecideRefundRequest {
    /// `approved | rejected`
    pub decision: String,
}

#[derive(Debug, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct RefundDto {
    pub id: Uuid,
    pub payment_id: Uuid,
    pub order_code: String,
    pub requested_by: Option<Uuid>,
    pub amount: i64,
    pub reason: String,
    pub status: String,
    pub decided_by: Option<Uuid>,
    pub decided_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RequestWithdrawalRequest {
    pub organizer_name: Option<String>,
    pub amount: i64,
    pub bank_code: String,
    pub account_number: String,
    pub account_holder_name: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DecideWithdrawalRequest {
    /// `processed | rejected`
    pub decision: String,
    pub payout_reference: Option<String>,
}

#[derive(Debug, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct WithdrawalDto {
    pub id: Uuid,
    pub organizer_id: Uuid,
    pub organizer_name: String,
    pub amount: i64,
    pub bank_code: String,
    pub account_number: String,
    pub account_holder_name: String,
    pub payout_reference: Option<String>,
    pub status: String,
    pub created_at: DateTime<Utc>,
    pub processed_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct PlatformSettingsDto {
    pub commission_pct: f64,
    pub service_fee_per_ticket: i64,
    pub min_withdraw: i64,
    pub support_email: String,
    pub require_otp: bool,
    pub auto_approve_event: bool,
    pub maintenance_mode: bool,
}
