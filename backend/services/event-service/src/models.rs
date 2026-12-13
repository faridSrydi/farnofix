use chrono::NaiveDate;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct CategoryDto {
    pub id: String,
    pub label: String,
    pub active: bool,
    pub sort_order: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TicketCategoryDto {
    pub id: Uuid,
    pub event_id: Uuid,
    pub name: String,
    pub price: i64,
    pub quota: i32,
    pub sold: i32,
    pub sale_start: NaiveDate,
    pub sale_end: NaiveDate,
    pub active: bool,
    pub perks: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EventGalleryImageDto {
    pub url: String,
    #[serde(default)]
    pub caption: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EventDto {
    pub id: Uuid,
    pub slug: String,
    pub title: String,
    pub category: String,
    pub organizer_id: Uuid,
    pub start_date: NaiveDate,
    pub end_date: NaiveDate,
    pub time: String,
    pub venue: String,
    pub address: String,
    pub city: String,
    pub description: String,
    pub poster_from: String,
    pub poster_to: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub poster_image: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub banner_image: Option<String>,
    pub status: String,
    pub featured: bool,
    pub trending: bool,
    pub tickets: Vec<TicketCategoryDto>,
    pub terms: Vec<String>,
    pub sponsors: Vec<String>,
    pub gallery_images: Vec<EventGalleryImageDto>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TicketCategoryInput {
    pub id: Option<Uuid>,
    pub name: String,
    pub price: i64,
    pub quota: i32,
    pub sale_start: NaiveDate,
    pub sale_end: NaiveDate,
    #[serde(default = "default_true")]
    pub active: bool,
    #[serde(default)]
    pub perks: Vec<String>,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveEventRequest {
    pub title: String,
    pub slug: Option<String>,
    pub category: String,
    pub start_date: NaiveDate,
    pub end_date: Option<NaiveDate>,
    #[serde(default)]
    pub time: String,
    #[serde(default)]
    pub venue: String,
    #[serde(default)]
    pub address: String,
    #[serde(default)]
    pub city: String,
    #[serde(default)]
    pub description: String,
    pub poster_from: Option<String>,
    pub poster_to: Option<String>,
    pub poster_image: Option<String>,
    pub banner_image: Option<String>,
    pub status: Option<String>,
    #[serde(default)]
    pub featured: bool,
    #[serde(default)]
    pub trending: bool,
    #[serde(default)]
    pub terms: Vec<String>,
    #[serde(default)]
    pub sponsors: Vec<String>,
    #[serde(default)]
    pub gallery_images: Vec<EventGalleryImageDto>,
    #[serde(default)]
    pub tickets: Vec<TicketCategoryInput>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetEventStatusRequest {
    pub status: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListEventsQuery {
    pub q: Option<String>,
    pub category: Option<String>,
    pub city: Option<String>,
    pub price: Option<String>,
    pub status: Option<String>,
    pub organizer_id: Option<Uuid>,
    pub featured: Option<bool>,
    pub trending: Option<bool>,
    pub include_drafts: Option<bool>,
    pub sort: Option<String>,
}

impl ListEventsQuery {
    pub fn is_default_public(&self) -> bool {
        self.q.as_deref().map(str::trim).unwrap_or("").is_empty()
            && self.category.is_none()
            && self.city.is_none()
            && self.price.is_none()
            && self.status.is_none()
            && self.organizer_id.is_none()
            && self.featured.is_none()
            && self.trending.is_none()
            && !self.include_drafts.unwrap_or(false)
            && self.sort.is_none()
    }
}

pub fn slugify(title: &str) -> String {
    let mut out = String::with_capacity(title.len());
    let mut last_dash = true;
    for ch in title.chars() {
        let lower = ch.to_ascii_lowercase();
        if lower.is_ascii_alphanumeric() {
            out.push(lower);
            last_dash = false;
        } else if !last_dash {
            out.push('-');
            last_dash = true;
        }
    }
    while out.ends_with('-') {
        out.pop();
    }
    if out.is_empty() {
        "event".to_string()
    } else {
        out
    }
}

/// Payload for `ticket_quota.synced` event published via Transactional Outbox to `booking-service`.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TicketQuotaSyncPayload {
    pub ticket_category_id: Uuid,
    pub event_id: Uuid,
    pub organizer_id: Uuid,
    pub ticket_name: String,
    pub unit_price: i64,
    pub quota: i32,
    pub sold: i32,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct StorefrontAssetDto {
    pub id: Uuid,
    pub section: String,
    pub title: String,
    pub subtitle: String,
    pub image_url: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mobile_url: Option<String>,
    pub link_url: String,
    pub meta: serde_json::Value,
    pub sort_order: i32,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorefrontBundleDto {
    pub promo_banners: Vec<StorefrontAssetDto>,
    pub screen_movies: Vec<StorefrontAssetDto>,
    pub featured_cities: Vec<StorefrontAssetDto>,
    pub payment_methods: Vec<StorefrontAssetDto>,
    pub creator_insights: Vec<StorefrontAssetDto>,
    pub creator_testimonials: Vec<StorefrontAssetDto>,
    pub items: Vec<StorefrontAssetDto>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListStorefrontQuery {
    pub section: Option<String>,
    pub include_inactive: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveStorefrontAssetRequest {
    pub section: String,
    pub title: String,
    #[serde(default)]
    pub subtitle: String,
    pub image_url: String,
    pub mobile_url: Option<String>,
    #[serde(default = "default_link_url")]
    pub link_url: String,
    #[serde(default = "default_meta")]
    pub meta: serde_json::Value,
    #[serde(default)]
    pub sort_order: i32,
    #[serde(default = "default_true")]
    pub active: bool,
}

fn default_link_url() -> String {
    "/explore".to_string()
}

fn default_meta() -> serde_json::Value {
    serde_json::json!({})
}

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct TrendingSearchDto {
    pub query: String,
    pub search_count: i32,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackSearchRequest {
    pub query: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct BlogPostDto {
    pub id: Uuid,
    pub slug: String,
    pub title: String,
    pub title_id: String,
    pub excerpt: String,
    pub excerpt_id: String,
    pub content: String,
    pub content_id: String,
    pub category: String,
    pub cover_image: String,
    pub author_name: String,
    pub author_role: String,
    pub read_minutes: i32,
    pub featured: bool,
    pub published: bool,
    pub views: i32,
    pub published_at: chrono::DateTime<chrono::Utc>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListBlogQuery {
    pub category: Option<String>,
    pub q: Option<String>,
    pub include_drafts: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveBlogPostRequest {
    pub slug: Option<String>,
    pub title: String,
    #[serde(default)]
    pub title_id: String,
    #[serde(default)]
    pub excerpt: String,
    #[serde(default)]
    pub excerpt_id: String,
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub content_id: String,
    #[serde(default = "default_blog_category")]
    pub category: String,
    #[serde(default)]
    pub cover_image: String,
    #[serde(default = "default_blog_author")]
    pub author_name: String,
    #[serde(default = "default_blog_role")]
    pub author_role: String,
    #[serde(default = "default_read_minutes")]
    pub read_minutes: i32,
    #[serde(default)]
    pub featured: bool,
    #[serde(default = "default_true")]
    pub published: bool,
}

fn default_blog_category() -> String {
    "Tips".to_string()
}

fn default_blog_author() -> String {
    "Farnovix Editorial".to_string()
}

fn default_blog_role() -> String {
    "Editorial Team".to_string()
}

fn default_read_minutes() -> i32 {
    4
}
