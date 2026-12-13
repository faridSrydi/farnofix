//! Messaging RabbitMQ: durable topic exchange, publisher dengan publisher-confirm,
//! dan consumer dengan manual ACK + dead-letter queue.
//!
//! Prinsip ketahanan:
//! * Pesan `persistent` + queue `durable` → selamat dari restart broker.
//! * Publisher menunggu *confirm* broker; gagal → error (outbox akan mencoba lagi).
//! * Consumer `ack` HANYA setelah handler sukses (at-least-once). Duplikat ditangani
//!   consumer lewat tabel inbox (`processed_events`, lihat modul `inbox`).
//! * Koneksi putus → publisher menyambung ulang saat publish berikutnya; consumer
//!   menyambung ulang otomatis.
//!
//! CATATAN: queue dimiliki consumer. Pesan yang dipublish sebelum queue consumer
//! pernah dideklarasikan akan dibuang broker. Karena itu consumer mendeklarasikan queue
//! saat start; setelah itu pesan tetap tertampung walau service consumer mati.

use std::{future::Future, sync::Arc, time::Duration};

use chrono::{DateTime, Utc};
use futures_lite::StreamExt;
use lapin::{
    options::{
        BasicAckOptions, BasicConsumeOptions, BasicNackOptions, BasicPublishOptions, BasicQosOptions,
        ConfirmSelectOptions, ExchangeDeclareOptions, QueueBindOptions, QueueDeclareOptions,
    },
    publisher_confirm::Confirmation,
    types::{AMQPValue, FieldTable, LongString, ShortString},
    BasicProperties, Channel, Connection, ConnectionProperties, ExchangeKind,
};
use serde::{Deserialize, Serialize};
use tokio::sync::Mutex;
use uuid::Uuid;

/// Exchange topic utama untuk seluruh event domain.
pub const EXCHANGE: &str = "farnovix.events";
/// Exchange direct untuk dead-letter (pesan beracun / tidak bisa diproses).
pub const DEAD_LETTER_EXCHANGE: &str = "farnovix.events.dlx";

const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
const PUBLISH_TIMEOUT: Duration = Duration::from_secs(5);

/// Routing key / jenis event yang dipakai antar service.
pub mod routing {
    pub const TICKET_QUOTA_SYNCED: &str = "ticket_quota.synced";
    pub const PAYMENT_COMPLETED: &str = "payment.completed";
    pub const TICKET_ISSUED: &str = "ticket.issued";
    pub const REFUND_APPROVED: &str = "refund.approved";
    pub const INVITATION_SENT: &str = "invitation.sent";
    pub const AUTH_RESET_PASSWORD: &str = "auth.reset_password";
}

/// Amplop event. `event_id` stabil & unik → kunci deduplikasi (idempotent inbox).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EventEnvelope {
    pub event_id: Uuid,
    /// Sekaligus dipakai sebagai routing key.
    pub event_type: String,
    pub occurred_at: DateTime<Utc>,
    pub payload: serde_json::Value,
}

impl EventEnvelope {
    pub fn new(event_type: impl Into<String>, payload: serde_json::Value) -> Self {
        Self {
            event_id: Uuid::new_v4(),
            event_type: event_type.into(),
            occurred_at: Utc::now(),
            payload,
        }
    }

    /// Decode `payload` ke tipe domain.
    pub fn decode<T: serde::de::DeserializeOwned>(&self) -> Result<T, serde_json::Error> {
        serde_json::from_value(self.payload.clone())
    }
}

struct PubState {
    // `conn` dipegang agar koneksi tidak ditutup selama channel dipakai.
    conn: Connection,
    channel: Channel,
}

impl PubState {
    fn healthy(&self) -> bool {
        self.conn.status().connected() && self.channel.status().connected()
    }
}

/// Publisher dengan koneksi malas + reconnect otomatis.
pub struct Publisher {
    url: String,
    state: Mutex<Option<PubState>>,
}

impl Publisher {
    pub fn new(url: impl Into<String>) -> Arc<Self> {
        Arc::new(Self { url: url.into(), state: Mutex::new(None) })
    }

    async fn connect(&self) -> anyhow::Result<PubState> {
        let conn = tokio::time::timeout(
            CONNECT_TIMEOUT,
            Connection::connect(&self.url, ConnectionProperties::default()),
        )
        .await
        .map_err(|_| anyhow::anyhow!("timeout menghubungkan ke RabbitMQ"))??;
        let channel = conn.create_channel().await?;
        channel.confirm_select(ConfirmSelectOptions::default()).await?;
        channel
            .exchange_declare(
                EXCHANGE,
                ExchangeKind::Topic,
                ExchangeDeclareOptions { durable: true, ..Default::default() },
                FieldTable::default(),
            )
            .await?;
        Ok(PubState { conn, channel })
    }

    /// Publish persistent + tunggu confirm broker. Error → koneksi di-reset (reconnect berikutnya).
    pub async fn publish(&self, envelope: &EventEnvelope) -> anyhow::Result<()> {
        let body = serde_json::to_vec(envelope)?;
        let mut guard = self.state.lock().await;

        if !guard.as_ref().is_some_and(|s| s.healthy()) {
            *guard = None;
            *guard = Some(self.connect().await?);
        }
        let state = guard.as_ref().expect("koneksi baru saja dibuat");

        let result = tokio::time::timeout(PUBLISH_TIMEOUT, async {
            let props = BasicProperties::default()
                .with_content_type("application/json".into())
                .with_delivery_mode(2) // persistent
                .with_message_id(envelope.event_id.to_string().into());
            let confirm = state
                .channel
                .basic_publish(EXCHANGE, &envelope.event_type, BasicPublishOptions::default(), &body, props)
                .await?
                .await?;
            match confirm {
                Confirmation::Nack(_) => anyhow::bail!("broker menolak (nack) pesan {}", envelope.event_id),
                _ => Ok(()),
            }
        })
        .await
        .unwrap_or_else(|_| Err(anyhow::anyhow!("timeout publish ke RabbitMQ")));

        if result.is_err() {
            *guard = None;
        }
        result
    }
}

/// Hasil gagal dari handler consumer.
#[derive(Debug)]
pub enum HandlerError {
    /// Kegagalan sementara (DB/Redis down, dll.): pesan dikembalikan ke queue & dicoba lagi.
    Retry(anyhow::Error),
    /// Kegagalan permanen (data rusak, aturan bisnis): pesan dibuang ke dead-letter queue.
    Fatal(anyhow::Error),
}

impl HandlerError {
    pub fn retry(e: impl Into<anyhow::Error>) -> Self {
        Self::Retry(e.into())
    }
    pub fn fatal(e: impl Into<anyhow::Error>) -> Self {
        Self::Fatal(e.into())
    }
}

impl From<sqlx::Error> for HandlerError {
    fn from(e: sqlx::Error) -> Self {
        // Error DB umumnya sementara (koneksi/lock) → retry.
        Self::Retry(e.into())
    }
}

#[derive(Debug, Clone)]
pub struct ConsumerConfig {
    pub queue: String,
    pub routing_keys: Vec<String>,
    pub prefetch: u16,
    /// Jeda sebelum pesan `Retry` dikembalikan ke queue (backpressure).
    pub retry_delay: Duration,
}

impl ConsumerConfig {
    pub fn new(queue: &str, routing_keys: &[&str]) -> Self {
        Self {
            queue: queue.to_string(),
            routing_keys: routing_keys.iter().map(|k| k.to_string()).collect(),
            prefetch: 10,
            retry_delay: Duration::from_secs(1),
        }
    }

    pub fn dead_letter_queue(&self) -> String {
        format!("{}.dlq", self.queue)
    }
}

/// Jalankan consumer selamanya: deklarasi topologi → konsumsi → reconnect bila putus.
/// Pesan diproses berurutan (satu per satu) agar sederhana dan benar; skala = jumlah instance.
pub async fn run_consumer<H, Fut>(url: String, cfg: ConsumerConfig, handler: H)
where
    H: Fn(EventEnvelope) -> Fut + Send + Sync + 'static,
    Fut: Future<Output = Result<(), HandlerError>> + Send,
{
    loop {
        match consume_session(&url, &cfg, &handler).await {
            Ok(()) => tracing::warn!(queue = %cfg.queue, "sesi consumer berakhir; menyambung ulang"),
            Err(e) => tracing::warn!(queue = %cfg.queue, error = %e, "sesi consumer gagal; menyambung ulang"),
        }
        tokio::time::sleep(Duration::from_secs(3)).await;
    }
}

async fn consume_session<H, Fut>(url: &str, cfg: &ConsumerConfig, handler: &H) -> anyhow::Result<()>
where
    H: Fn(EventEnvelope) -> Fut + Send + Sync,
    Fut: Future<Output = Result<(), HandlerError>> + Send,
{
    let conn = tokio::time::timeout(CONNECT_TIMEOUT, Connection::connect(url, ConnectionProperties::default()))
        .await
        .map_err(|_| anyhow::anyhow!("timeout menghubungkan ke RabbitMQ"))??;
    let channel = conn.create_channel().await?;

    let durable_exchange = ExchangeDeclareOptions { durable: true, ..Default::default() };
    let durable_queue = QueueDeclareOptions { durable: true, ..Default::default() };

    channel
        .exchange_declare(EXCHANGE, ExchangeKind::Topic, durable_exchange, FieldTable::default())
        .await?;
    channel
        .exchange_declare(DEAD_LETTER_EXCHANGE, ExchangeKind::Direct, durable_exchange, FieldTable::default())
        .await?;

    // Dead-letter queue: pesan yang di-nack tanpa requeue mendarat di sini untuk inspeksi manual.
    let dlq = cfg.dead_letter_queue();
    channel.queue_declare(&dlq, durable_queue, FieldTable::default()).await?;
    channel
        .queue_bind(&dlq, DEAD_LETTER_EXCHANGE, &cfg.queue, QueueBindOptions::default(), FieldTable::default())
        .await?;

    let mut args = FieldTable::default();
    args.insert(
        ShortString::from("x-dead-letter-exchange"),
        AMQPValue::LongString(LongString::from(DEAD_LETTER_EXCHANGE)),
    );
    args.insert(
        ShortString::from("x-dead-letter-routing-key"),
        AMQPValue::LongString(LongString::from(cfg.queue.as_str())),
    );
    channel.queue_declare(&cfg.queue, durable_queue, args).await?;
    for key in &cfg.routing_keys {
        channel
            .queue_bind(&cfg.queue, EXCHANGE, key, QueueBindOptions::default(), FieldTable::default())
            .await?;
    }

    channel.basic_qos(cfg.prefetch, BasicQosOptions::default()).await?;
    let tag = format!("{}-{}", cfg.queue, &Uuid::new_v4().to_string()[..8]);
    let mut consumer = channel
        .basic_consume(&cfg.queue, &tag, BasicConsumeOptions::default(), FieldTable::default())
        .await?;
    tracing::info!(queue = %cfg.queue, keys = ?cfg.routing_keys, "consumer aktif");

    while let Some(delivery) = consumer.next().await {
        let delivery = delivery?;
        match serde_json::from_slice::<EventEnvelope>(&delivery.data) {
            Err(e) => {
                tracing::error!(queue = %cfg.queue, error = %e, "pesan tidak bisa di-decode → dead-letter");
                delivery.nack(BasicNackOptions { requeue: false, ..Default::default() }).await?;
            }
            Ok(envelope) => {
                let event_id = envelope.event_id;
                let event_type = envelope.event_type.clone();
                match handler(envelope).await {
                    Ok(()) => delivery.ack(BasicAckOptions::default()).await?,
                    Err(HandlerError::Retry(e)) => {
                        tracing::warn!(queue = %cfg.queue, %event_id, %event_type, error = %e, "handler gagal sementara → requeue");
                        tokio::time::sleep(cfg.retry_delay).await;
                        delivery.nack(BasicNackOptions { requeue: true, ..Default::default() }).await?;
                    }
                    Err(HandlerError::Fatal(e)) => {
                        tracing::error!(queue = %cfg.queue, %event_id, %event_type, error = %e, "handler gagal permanen → dead-letter");
                        delivery.nack(BasicNackOptions { requeue: false, ..Default::default() }).await?;
                    }
                }
            }
        }
    }

    // `conn` dipegang sampai sini agar koneksi hidup selama stream berjalan.
    drop(conn);
    anyhow::bail!("stream consumer ditutup broker")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn envelope_roundtrip_json() {
        let env = EventEnvelope::new(routing::PAYMENT_COMPLETED, serde_json::json!({ "order_code": "FNX-1" }));
        let bytes = serde_json::to_vec(&env).unwrap();
        let back: EventEnvelope = serde_json::from_slice(&bytes).unwrap();
        assert_eq!(back.event_id, env.event_id);
        assert_eq!(back.event_type, "payment.completed");
        assert_eq!(back.payload["order_code"], "FNX-1");
    }

    #[test]
    fn envelope_ids_are_unique() {
        let a = EventEnvelope::new("x", serde_json::Value::Null);
        let b = EventEnvelope::new("x", serde_json::Value::Null);
        assert_ne!(a.event_id, b.event_id);
    }

    #[test]
    fn envelope_decode_typed_payload() {
        #[derive(Deserialize)]
        struct P {
            qty: u32,
        }
        let env = EventEnvelope::new("x", serde_json::json!({ "qty": 3 }));
        assert_eq!(env.decode::<P>().unwrap().qty, 3);
        assert!(EventEnvelope::new("x", serde_json::json!({ "qty": "bukan angka" })).decode::<P>().is_err());
    }

    #[test]
    fn consumer_config_dlq_name() {
        let cfg = ConsumerConfig::new("ticket.payment_completed", &[routing::PAYMENT_COMPLETED]);
        assert_eq!(cfg.dead_letter_queue(), "ticket.payment_completed.dlq");
        assert_eq!(cfg.routing_keys, vec!["payment.completed".to_string()]);
    }

    #[tokio::test]
    async fn publish_to_unreachable_broker_returns_error_quickly() {
        let publisher = Publisher::new("amqp://guest:guest@127.0.0.1:1/%2f");
        let env = EventEnvelope::new("x", serde_json::Value::Null);
        let started = std::time::Instant::now();
        assert!(publisher.publish(&env).await.is_err());
        assert!(started.elapsed() < Duration::from_secs(8), "publish ke broker mati tidak boleh menggantung");
    }
}
