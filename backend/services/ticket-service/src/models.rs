use chrono::{DateTime, Utc};
use farnovix_common::crypto::{hmac_sha256_hex, verify_hmac_sha256_hex};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// Sign `"{ticket_code}:{event_id}"` using HMAC-SHA256 to prevent forged QR codes.
pub fn sign_qr(secret: &str, ticket_code: &str, event_id: Uuid) -> String {
    let msg = format!("{}:{event_id}", ticket_code.to_ascii_uppercase());
    hmac_sha256_hex(secret.as_bytes(), msg.as_bytes())
}

/// Build scannable QR payload string: `FNX|<ticket_code>|<event_id>|<hmac_hex>`.
pub fn format_qr_payload(ticket_code: &str, event_id: Uuid, sig: &str) -> String {
    format!("FNX|{ticket_code}|{event_id}|{sig}")
}

/// Parsed QR input: either full HMAC-signed `FNX|code|event_id|sig` or manual ticket code.
#[derive(Debug, PartialEq, Eq)]
pub enum ParsedScanInput {
    Signed { ticket_code: String, event_id: Uuid, valid_sig: bool },
    Manual { ticket_code: String },
}

pub fn parse_scan_input(secret: &str, raw: &str) -> ParsedScanInput {
    let trimmed = raw.trim();
    if let Some(rest) = trimmed.strip_prefix("FNX|") {
        let parts: Vec<&str> = rest.split('|').collect();
        if parts.len() == 3 {
            if let Ok(ev_id) = Uuid::parse_str(parts[1]) {
                let code = parts[0].trim().to_ascii_uppercase();
                let msg = format!("{code}:{ev_id}");
                let valid_sig = verify_hmac_sha256_hex(secret.as_bytes(), msg.as_bytes(), parts[2].trim());
                return ParsedScanInput::Signed {
                    ticket_code: code,
                    event_id: ev_id,
                    valid_sig,
                };
            }
        }
        return ParsedScanInput::Signed {
            ticket_code: trimmed.to_string(),
            event_id: Uuid::nil(),
            valid_sig: false,
        };
    }
    ParsedScanInput::Manual {
        ticket_code: trimmed.to_ascii_uppercase(),
    }
}

#[derive(Debug, Clone, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct TicketDto {
    pub id: Uuid,
    pub ticket_code: String,
    pub order_code: String,
    pub booking_id: Option<Uuid>,
    pub owner_user_id: Option<Uuid>,
    pub organizer_id: Uuid,
    pub event_id: Uuid,
    pub ticket_category_id: Uuid,
    pub ticket_name: String,
    pub is_invitation: bool,
    pub buyer_email: String,
    #[serde(rename = "name")]
    pub attendee_name: String,
    #[serde(rename = "email")]
    pub attendee_email: String,
    pub qr_signature: String,
    pub payment_status: String,
    pub checked_in: bool,
    pub checked_in_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TicketWithQrDto {
    #[serde(flatten)]
    pub ticket: TicketDto,
    pub qr_payload: String,
}

impl TicketWithQrDto {
    pub fn from_ticket(ticket: TicketDto) -> Self {
        let qr_payload = format_qr_payload(&ticket.ticket_code, ticket.event_id, &ticket.qr_signature);
        Self { ticket, qr_payload }
    }
}

#[derive(Debug, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct ScanLogDto {
    pub id: Uuid,
    pub ticket_code: String,
    pub attendee_name: String,
    pub event_id: Uuid,
    pub staff_id: Uuid,
    pub result: String,
    #[serde(rename = "time")]
    pub scanned_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanTicketRequest {
    /// Accepts either full signed QR payload `FNX|code|event_id|sig` or manual ticket code.
    pub code: String,
    pub event_id: Uuid,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IssueInvitationRequest {
    pub recipient_name: String,
    pub recipient_email: String,
    pub event_id: Uuid,
    pub ticket_category_id: Uuid,
    pub ticket_name: String,
    pub qty: i32,
}

#[derive(Debug, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct CheckinReportRow {
    pub event_id: Uuid,
    pub total_paid: i64,
    pub checked_in: i64,
}
