use std::time::Duration;

use axum::{
    body::Bytes,
    extract::{Path, Query, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::IntoResponse,
    Json,
};
use chrono::NaiveDate;
use farnovix_common::{
    auth::{AuthUser, OptionalAuthUser, Role},
    error::{AppError, AppResult},
    messaging::routing,
    outbox,
    response::{created, ok},
};
use redis::{aio::ConnectionManager, AsyncCommands};
use sqlx::{PgPool, Postgres, Transaction};
use uuid::Uuid;

use crate::models::{
    slugify, BlogPostDto, CategoryDto, EventDto, EventGalleryImageDto, ListBlogQuery,
    ListEventsQuery, ListStorefrontQuery, SaveBlogPostRequest, SaveEventRequest,
    SaveStorefrontAssetRequest, SetEventStatusRequest, StorefrontAssetDto, StorefrontBundleDto,
    TicketCategoryDto, TicketCategoryInput, TicketQuotaSyncPayload, TrackSearchRequest,
    TrendingSearchDto,
};

pub const CACHE_KEY_PUBLISHED: &str = "cache:events:published";
pub const CACHE_KEY_STOREFRONT: &str = "cache:storefront:active";
const CACHE_TTL_SECS: u64 = 60;

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub redis: Option<ConnectionManager>,
}

impl AppState {
    pub async fn invalidate_catalog_cache(&self) {
        if let Some(conn) = &self.redis {
            let mut c = conn.clone();
            let _ = tokio::time::timeout(Duration::from_millis(500), c.del::<_, ()>(CACHE_KEY_PUBLISHED)).await;
        }
    }

    pub async fn invalidate_storefront_cache(&self) {
        if let Some(conn) = &self.redis {
            let mut c = conn.clone();
            let _ = tokio::time::timeout(Duration::from_millis(500), c.del::<_, ()>(CACHE_KEY_STOREFRONT)).await;
        }
    }
}

#[derive(sqlx::FromRow)]
struct EventRow {
    id: Uuid,
    organizer_id: Uuid,
    category_id: String,
    slug: String,
    title: String,
    description: String,
    start_date: NaiveDate,
    end_date: NaiveDate,
    time_label: String,
    venue: String,
    address: String,
    city: String,
    poster_from: String,
    poster_to: String,
    poster_image: Option<String>,
    banner_image: Option<String>,
    status: String,
    featured: bool,
    trending: bool,
    terms: serde_json::Value,
    sponsors: serde_json::Value,
    gallery_images: serde_json::Value,
}

#[derive(sqlx::FromRow)]
struct TicketRow {
    id: Uuid,
    event_id: Uuid,
    name: String,
    price: i64,
    quota: i32,
    sold: i32,
    sale_start: NaiveDate,
    sale_end: NaiveDate,
    active: bool,
    perks: serde_json::Value,
}

fn json_to_strings(v: serde_json::Value) -> Vec<String> {
    serde_json::from_value(v).unwrap_or_default()
}

fn json_to_gallery(v: serde_json::Value) -> Vec<EventGalleryImageDto> {
    serde_json::from_value(v).unwrap_or_default()
}

async fn hydrate_events(pool: &PgPool, rows: Vec<EventRow>) -> AppResult<Vec<EventDto>> {
    if rows.is_empty() {
        return Ok(Vec::new());
    }
    let event_ids: Vec<Uuid> = rows.iter().map(|r| r.id).collect();
    let ticket_rows: Vec<TicketRow> = sqlx::query_as(
        "SELECT id, event_id, name, price, quota, sold, sale_start, sale_end, active, perks
           FROM ticket_categories
          WHERE event_id = ANY($1) AND deleted_at IS NULL
          ORDER BY price ASC, created_at ASC",
    )
    .bind(&event_ids)
    .fetch_all(pool)
    .await?;

    let mut by_event: std::collections::HashMap<Uuid, Vec<TicketCategoryDto>> =
        std::collections::HashMap::new();
    for t in ticket_rows {
        by_event.entry(t.event_id).or_default().push(TicketCategoryDto {
            id: t.id,
            event_id: t.event_id,
            name: t.name,
            price: t.price,
            quota: t.quota,
            sold: t.sold,
            sale_start: t.sale_start,
            sale_end: t.sale_end,
            active: t.active,
            perks: json_to_strings(t.perks),
        });
    }

    Ok(rows
        .into_iter()
        .map(|e| {
            let tickets = by_event.remove(&e.id).unwrap_or_default();
            EventDto {
                id: e.id,
                slug: e.slug,
                title: e.title,
                category: e.category_id,
                organizer_id: e.organizer_id,
                start_date: e.start_date,
                end_date: e.end_date,
                time: e.time_label,
                venue: e.venue,
                address: e.address,
                city: e.city,
                description: e.description,
                poster_from: e.poster_from,
                poster_to: e.poster_to,
                poster_image: e.poster_image,
                banner_image: e.banner_image,
                status: e.status,
                featured: e.featured,
                trending: e.trending,
                tickets,
                terms: json_to_strings(e.terms),
                sponsors: json_to_strings(e.sponsors),
                gallery_images: json_to_gallery(e.gallery_images),
            }
        })
        .collect())
}

async fn load_event_by_id(pool: &PgPool, id: Uuid) -> AppResult<EventDto> {
    let row: EventRow = sqlx::query_as(
        "SELECT id, organizer_id, category_id, slug, title, description, start_date, end_date,
                time_label, venue, address, city, poster_from, poster_to, poster_image, banner_image,
                status, featured, trending, terms, sponsors, gallery_images
           FROM events
          WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::not_found("Event tidak ditemukan"))?;
    let mut list = hydrate_events(pool, vec![row]).await?;
    list.pop()
        .ok_or_else(|| AppError::not_found("Event tidak ditemukan"))
}

async fn enqueue_quota_sync(
    tx: &mut Transaction<'_, Postgres>,
    payload: &TicketQuotaSyncPayload,
) -> AppResult<()> {
    let json = serde_json::to_value(payload).map_err(|e| AppError::internal(e))?;
    outbox::enqueue(&mut **tx, routing::TICKET_QUOTA_SYNCED, &json).await?;
    Ok(())
}

// -----------------------------------------------------------------------------
// Health & Categories
// -----------------------------------------------------------------------------

pub async fn health_ready(State(state): State<AppState>) -> AppResult<impl IntoResponse> {
    sqlx::query_scalar::<_, i32>("SELECT 1")
        .fetch_one(&state.pool)
        .await
        .map_err(|_| AppError::service_unavailable("event_db tidak tersedia"))?;
    Ok(ok(serde_json::json!({ "service": "event-service", "db": "ok" })))
}

#[derive(Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryQuery {
    pub include_inactive: Option<bool>,
}

pub async fn list_categories(
    State(state): State<AppState>,
    Query(q): Query<CategoryQuery>,
) -> AppResult<impl IntoResponse> {
    let rows: Vec<CategoryDto> = if q.include_inactive.unwrap_or(false) {
        sqlx::query_as("SELECT id, label, active, sort_order FROM categories ORDER BY sort_order ASC")
            .fetch_all(&state.pool)
            .await?
    } else {
        sqlx::query_as(
            "SELECT id, label, active, sort_order FROM categories WHERE active = TRUE ORDER BY sort_order ASC",
        )
        .fetch_all(&state.pool)
        .await?
    };
    Ok(ok(rows))
}

pub async fn admin_toggle_category(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(cat_id): Path<String>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Admin])?;
    let next: Option<bool> = sqlx::query_scalar(
        "UPDATE categories SET active = NOT active WHERE id = $1 RETURNING active",
    )
    .bind(&cat_id)
    .fetch_optional(&state.pool)
    .await?;
    let active = next.ok_or_else(|| AppError::not_found("Kategori tidak ditemukan"))?;
    state.invalidate_catalog_cache().await;
    Ok(ok(serde_json::json!({ "id": cat_id, "active": active })))
}

// -----------------------------------------------------------------------------
// Events Read (with Redis Read Cache for default public catalog)
// -----------------------------------------------------------------------------

pub async fn list_events(
    State(state): State<AppState>,
    OptionalAuthUser(claims): OptionalAuthUser,
    Query(q): Query<ListEventsQuery>,
) -> AppResult<impl IntoResponse> {
    // Serve cached default public catalog when Redis is healthy.
    if q.is_default_public() {
        if let Some(conn) = &state.redis {
            let mut c = conn.clone();
            if let Ok(Ok(Some(cached))) =
                tokio::time::timeout(Duration::from_millis(300), c.get::<_, Option<String>>(CACHE_KEY_PUBLISHED)).await
            {
                if let Ok(parsed) = serde_json::from_str::<Vec<EventDto>>(&cached) {
                    return Ok(ok(parsed));
                }
            }
        }
    }

    let allow_drafts = q.include_drafts.unwrap_or(false)
        && claims
            .as_ref()
            .is_some_and(|c| matches!(c.role, Role::Admin | Role::Organizer));

    let rows: Vec<EventRow> = sqlx::query_as(
        "SELECT id, organizer_id, category_id, slug, title, description, start_date, end_date,
                time_label, venue, address, city, poster_from, poster_to, poster_image, banner_image,
                status, featured, trending, terms, sponsors, gallery_images
           FROM events
          WHERE deleted_at IS NULL
            AND ($1::bool OR status <> 'draft')
            AND ($2::text IS NULL OR category_id = $2)
            AND ($3::text IS NULL OR LOWER(city) = LOWER($3))
            AND ($4::text IS NULL OR status = $4)
            AND ($5::uuid IS NULL OR organizer_id = $5)
            AND ($6::bool IS NULL OR featured = $6)
            AND ($7::bool IS NULL OR trending = $7)
          ORDER BY start_date ASC, created_at DESC",
    )
    .bind(allow_drafts)
    .bind(q.category.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(q.city.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(q.status.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(q.organizer_id)
    .bind(q.featured)
    .bind(q.trending)
    .fetch_all(&state.pool)
    .await?;

    let mut events = hydrate_events(&state.pool, rows).await?;

    // Apply in-memory search, price filter, and sorting cleanly.
    if let Some(raw_q) = q.q.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let needle = raw_q.to_ascii_lowercase();
        events.retain(|e| {
            e.title.to_ascii_lowercase().contains(&needle)
                || e.city.to_ascii_lowercase().contains(&needle)
                || e.venue.to_ascii_lowercase().contains(&needle)
                || e.description.to_ascii_lowercase().contains(&needle)
        });
    }

    if let Some(price_filter) = q.price.as_deref().map(|s| s.to_ascii_lowercase()) {
        events.retain(|e| {
            let min_p = e.tickets.iter().filter(|t| t.active).map(|t| t.price).min().unwrap_or(0);
            match price_filter.as_str() {
                "free" => min_p == 0,
                "paid" => min_p > 0,
                _ => true,
            }
        });
    }

    match q.sort.as_deref() {
        Some("cheapest") => events.sort_by_key(|e| e.tickets.iter().map(|t| t.price).min().unwrap_or(i64::MAX)),
        Some("popular") => events.sort_by(|a, b| {
            let sa: i32 = a.tickets.iter().map(|t| t.sold).sum();
            let sb: i32 = b.tickets.iter().map(|t| t.sold).sum();
            sb.cmp(&sa)
        }),
        _ => {}
    }

    if q.is_default_public() {
        if let Some(conn) = &state.redis {
            if let Ok(json) = serde_json::to_string(&events) {
                let mut c = conn.clone();
                let _ = tokio::time::timeout(
                    Duration::from_millis(300),
                    c.set_ex::<_, _, ()>(CACHE_KEY_PUBLISHED, json, CACHE_TTL_SECS),
                )
                .await;
            }
        }
    }

    Ok(ok(events))
}

pub async fn get_event_by_slug(
    State(state): State<AppState>,
    Path(slug): Path<String>,
) -> AppResult<impl IntoResponse> {
    let row: EventRow = sqlx::query_as(
        "SELECT id, organizer_id, category_id, slug, title, description, start_date, end_date,
                time_label, venue, address, city, poster_from, poster_to, poster_image, banner_image,
                status, featured, trending, terms, sponsors, gallery_images
           FROM events
          WHERE slug = $1 AND deleted_at IS NULL",
    )
    .bind(slug.trim())
    .fetch_optional(&state.pool)
    .await?
    .ok_or_else(|| AppError::not_found("Event tidak ditemukan"))?;
    let mut list = hydrate_events(&state.pool, vec![row]).await?;
    let event = list
        .pop()
        .ok_or_else(|| AppError::not_found("Event tidak ditemukan"))?;
    Ok(ok(event))
}

pub async fn get_event_by_id(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<impl IntoResponse> {
    Ok(ok(load_event_by_id(&state.pool, id).await?))
}

// -----------------------------------------------------------------------------
// Events Write (Organizer & Admin) + Outbox Quota Sync
// -----------------------------------------------------------------------------

fn validate_status(raw: &str) -> AppResult<&'static str> {
    match raw {
        "draft" => Ok("draft"),
        "published" => Ok("published"),
        "ongoing" => Ok("ongoing"),
        "completed" => Ok("completed"),
        _ => Err(AppError::bad_request("Status event tidak valid")),
    }
}

pub async fn create_event(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(req): Json<SaveEventRequest>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer, Role::Admin])?;
    let organizer_id = claims.organizer_id_required()?;
    let title = req.title.trim();
    if title.len() < 3 {
        return Err(AppError::bad_request("Judul event minimal 3 karakter"));
    }
    let status = validate_status(req.status.as_deref().unwrap_or("draft"))?;
    let id = Uuid::new_v4();
    let short = &id.to_string()[..6];
    let slug = req
        .slug
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| format!("{}-{short}", slugify(title)));
    let end_date = req.end_date.unwrap_or(req.start_date);

    let clean_gallery: Vec<EventGalleryImageDto> = req
        .gallery_images
        .iter()
        .filter(|g| !g.url.trim().is_empty())
        .map(|g| EventGalleryImageDto {
            url: g.url.trim().to_string(),
            caption: g.caption.trim().to_string(),
        })
        .collect();

    let mut tx = state.pool.begin().await?;
    sqlx::query(
        "INSERT INTO events
            (id, organizer_id, category_id, slug, title, description, start_date, end_date,
             time_label, venue, address, city, poster_from, poster_to, poster_image, banner_image,
             status, featured, trending, terms, sponsors, gallery_images)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)",
    )
    .bind(id)
    .bind(organizer_id)
    .bind(req.category.trim())
    .bind(&slug)
    .bind(title)
    .bind(req.description.trim())
    .bind(req.start_date)
    .bind(end_date)
    .bind(req.time.trim())
    .bind(req.venue.trim())
    .bind(req.address.trim())
    .bind(req.city.trim())
    .bind(req.poster_from.as_deref().unwrap_or("#2563eb"))
    .bind(req.poster_to.as_deref().unwrap_or("#1e3a8a"))
    .bind(req.poster_image.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(req.banner_image.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(status)
    .bind(req.featured)
    .bind(req.trending)
    .bind(serde_json::json!(req.terms))
    .bind(serde_json::json!(req.sponsors))
    .bind(serde_json::json!(clean_gallery))
    .execute(&mut *tx)
    .await?;

    for tc in &req.tickets {
        if tc.price < 0 || tc.quota < 1 {
            return Err(AppError::bad_request("Harga tiket tidak boleh negatif dan kuota minimal 1"));
        }
        let tc_id = tc.id.unwrap_or_else(Uuid::new_v4);
        sqlx::query(
            "INSERT INTO ticket_categories
                (id, event_id, name, price, quota, sold, sale_start, sale_end, active, perks)
             VALUES ($1,$2,$3,$4,$5,0,$6,$7,$8,$9)",
        )
        .bind(tc_id)
        .bind(id)
        .bind(tc.name.trim())
        .bind(tc.price)
        .bind(tc.quota)
        .bind(tc.sale_start)
        .bind(tc.sale_end)
        .bind(tc.active)
        .bind(serde_json::json!(tc.perks))
        .execute(&mut *tx)
        .await?;

        enqueue_quota_sync(
            &mut tx,
            &TicketQuotaSyncPayload {
                ticket_category_id: tc_id,
                event_id: id,
                organizer_id,
                ticket_name: tc.name.trim().to_string(),
                unit_price: tc.price,
                quota: tc.quota,
                sold: 0,
                active: tc.active && status != "draft" && status != "completed",
            },
        )
        .await?;
    }

    tx.commit().await?;
    state.invalidate_catalog_cache().await;
    Ok(created(load_event_by_id(&state.pool, id).await?))
}

pub async fn update_event(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(event_id): Path<Uuid>,
    Json(req): Json<SaveEventRequest>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer, Role::Admin])?;
    let existing_org: Option<Uuid> =
        sqlx::query_scalar("SELECT organizer_id FROM events WHERE id = $1 AND deleted_at IS NULL")
            .bind(event_id)
            .fetch_optional(&state.pool)
            .await?;
    let organizer_id = existing_org.ok_or_else(|| AppError::not_found("Event tidak ditemukan"))?;
    if claims.role == Role::Organizer && claims.organizer_id != Some(organizer_id) {
        return Err(AppError::forbidden("Event bukan milik organizer kamu"));
    }

    let status = validate_status(req.status.as_deref().unwrap_or("published"))?;
    let end_date = req.end_date.unwrap_or(req.start_date);

    let clean_gallery: Vec<EventGalleryImageDto> = req
        .gallery_images
        .iter()
        .filter(|g| !g.url.trim().is_empty())
        .map(|g| EventGalleryImageDto {
            url: g.url.trim().to_string(),
            caption: g.caption.trim().to_string(),
        })
        .collect();

    let mut tx = state.pool.begin().await?;
    sqlx::query(
        "UPDATE events
            SET title = $2,
                category_id = $3,
                start_date = $4,
                end_date = $5,
                time_label = $6,
                venue = $7,
                address = $8,
                city = $9,
                description = $10,
                poster_from = COALESCE($11, poster_from),
                poster_to = COALESCE($12, poster_to),
                poster_image = COALESCE($13, poster_image),
                banner_image = COALESCE($14, banner_image),
                status = $15,
                featured = $16,
                terms = $17,
                sponsors = $18,
                gallery_images = $19,
                version = version + 1,
                updated_at = now()
          WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(event_id)
    .bind(req.title.trim())
    .bind(req.category.trim())
    .bind(req.start_date)
    .bind(end_date)
    .bind(req.time.trim())
    .bind(req.venue.trim())
    .bind(req.address.trim())
    .bind(req.city.trim())
    .bind(req.description.trim())
    .bind(req.poster_from.as_deref())
    .bind(req.poster_to.as_deref())
    .bind(req.poster_image.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(req.banner_image.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(status)
    .bind(req.featured)
    .bind(serde_json::json!(req.terms))
    .bind(serde_json::json!(req.sponsors))
    .bind(serde_json::json!(clean_gallery))
    .execute(&mut *tx)
    .await?;

    for tc in &req.tickets {
        let tc_id = tc.id.unwrap_or_else(Uuid::new_v4);
        let sold: i32 = sqlx::query_scalar(
            "INSERT INTO ticket_categories
                (id, event_id, name, price, quota, sold, sale_start, sale_end, active, perks)
             VALUES ($1,$2,$3,$4,$5,0,$6,$7,$8,$9)
             ON CONFLICT (id) DO UPDATE
                SET name = EXCLUDED.name,
                    price = EXCLUDED.price,
                    quota = EXCLUDED.quota,
                    sale_start = EXCLUDED.sale_start,
                    sale_end = EXCLUDED.sale_end,
                    active = EXCLUDED.active,
                    perks = EXCLUDED.perks,
                    updated_at = now()
             RETURNING sold",
        )
        .bind(tc_id)
        .bind(event_id)
        .bind(tc.name.trim())
        .bind(tc.price)
        .bind(tc.quota)
        .bind(tc.sale_start)
        .bind(tc.sale_end)
        .bind(tc.active)
        .bind(serde_json::json!(tc.perks))
        .fetch_one(&mut *tx)
        .await?;

        enqueue_quota_sync(
            &mut tx,
            &TicketQuotaSyncPayload {
                ticket_category_id: tc_id,
                event_id,
                organizer_id,
                ticket_name: tc.name.trim().to_string(),
                unit_price: tc.price,
                quota: tc.quota,
                sold,
                active: tc.active && status != "draft" && status != "completed",
            },
        )
        .await?;
    }

    tx.commit().await?;
    state.invalidate_catalog_cache().await;
    Ok(ok(load_event_by_id(&state.pool, event_id).await?))
}

pub async fn set_event_status(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(event_id): Path<Uuid>,
    Json(req): Json<SetEventStatusRequest>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer, Role::Admin])?;
    let status = validate_status(&req.status)?;

    let existing_org: Option<Uuid> =
        sqlx::query_scalar("SELECT organizer_id FROM events WHERE id = $1 AND deleted_at IS NULL")
            .bind(event_id)
            .fetch_optional(&state.pool)
            .await?;
    let organizer_id = existing_org.ok_or_else(|| AppError::not_found("Event tidak ditemukan"))?;
    if claims.role == Role::Organizer && claims.organizer_id != Some(organizer_id) {
        return Err(AppError::forbidden("Event bukan milik organizer kamu"));
    }

    let mut tx = state.pool.begin().await?;
    sqlx::query("UPDATE events SET status = $2, updated_at = now() WHERE id = $1")
        .bind(event_id)
        .bind(status)
        .execute(&mut *tx)
        .await?;

    let tcs: Vec<(Uuid, String, i64, i32, i32, bool)> = sqlx::query_as(
        "SELECT id, name, price, quota, sold, active
           FROM ticket_categories
          WHERE event_id = $1 AND deleted_at IS NULL",
    )
    .bind(event_id)
    .fetch_all(&mut *tx)
    .await?;

    for (tc_id, name, price, quota, sold, active) in tcs {
        enqueue_quota_sync(
            &mut tx,
            &TicketQuotaSyncPayload {
                ticket_category_id: tc_id,
                event_id,
                organizer_id,
                ticket_name: name,
                unit_price: price,
                quota,
                sold,
                active: active && status != "draft" && status != "completed",
            },
        )
        .await?;
    }

    tx.commit().await?;
    state.invalidate_catalog_cache().await;
    Ok(ok(serde_json::json!({ "id": event_id, "status": status })))
}

pub async fn delete_event(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(event_id): Path<Uuid>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer, Role::Admin])?;
    let existing_org: Option<Uuid> =
        sqlx::query_scalar("SELECT organizer_id FROM events WHERE id = $1 AND deleted_at IS NULL")
            .bind(event_id)
            .fetch_optional(&state.pool)
            .await?;
    let organizer_id = existing_org.ok_or_else(|| AppError::not_found("Event tidak ditemukan"))?;
    if claims.role == Role::Organizer && claims.organizer_id != Some(organizer_id) {
        return Err(AppError::forbidden("Event bukan milik organizer kamu"));
    }

    let mut tx = state.pool.begin().await?;
    // Soft delete preserves historical ticket & transaction references.
    sqlx::query("UPDATE events SET deleted_at = now(), updated_at = now() WHERE id = $1")
        .bind(event_id)
        .execute(&mut *tx)
        .await?;
    let tcs: Vec<(Uuid, String, i64, i32, i32)> = sqlx::query_as(
        "UPDATE ticket_categories
            SET deleted_at = now(), active = FALSE, updated_at = now()
          WHERE event_id = $1 AND deleted_at IS NULL
          RETURNING id, name, price, quota, sold",
    )
    .bind(event_id)
    .fetch_all(&mut *tx)
    .await?;

    for (tc_id, name, price, quota, sold) in tcs {
        enqueue_quota_sync(
            &mut tx,
            &TicketQuotaSyncPayload {
                ticket_category_id: tc_id,
                event_id,
                organizer_id,
                ticket_name: name,
                unit_price: price,
                quota,
                sold,
                active: false,
            },
        )
        .await?;
    }

    tx.commit().await?;
    state.invalidate_catalog_cache().await;
    Ok(ok(serde_json::json!({ "id": event_id, "deleted": true })))
}

// -----------------------------------------------------------------------------
// Ticket Categories Management (Organizer)
// -----------------------------------------------------------------------------

pub async fn upsert_ticket_category(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(event_id): Path<Uuid>,
    Json(req): Json<TicketCategoryInput>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer, Role::Admin])?;
    if req.name.trim().is_empty() || req.price < 0 || req.quota < 1 {
        return Err(AppError::bad_request("Data kategori tiket tidak valid"));
    }

    let ev_row: Option<(Uuid, String)> =
        sqlx::query_as("SELECT organizer_id, status FROM events WHERE id = $1 AND deleted_at IS NULL")
            .bind(event_id)
            .fetch_optional(&state.pool)
            .await?;
    let Some((organizer_id, ev_status)) = ev_row else {
        return Err(AppError::not_found("Event tidak ditemukan"));
    };
    if claims.role == Role::Organizer && claims.organizer_id != Some(organizer_id) {
        return Err(AppError::forbidden("Event bukan milik organizer kamu"));
    }

    let tc_id = req.id.unwrap_or_else(Uuid::new_v4);
    let mut tx = state.pool.begin().await?;
    let row: TicketRow = sqlx::query_as(
        "INSERT INTO ticket_categories
            (id, event_id, name, price, quota, sold, sale_start, sale_end, active, perks)
         VALUES ($1,$2,$3,$4,$5,0,$6,$7,$8,$9)
         ON CONFLICT (id) DO UPDATE
            SET name = EXCLUDED.name,
                price = EXCLUDED.price,
                quota = EXCLUDED.quota,
                sale_start = EXCLUDED.sale_start,
                sale_end = EXCLUDED.sale_end,
                active = EXCLUDED.active,
                perks = EXCLUDED.perks,
                updated_at = now()
         RETURNING id, event_id, name, price, quota, sold, sale_start, sale_end, active, perks",
    )
    .bind(tc_id)
    .bind(event_id)
    .bind(req.name.trim())
    .bind(req.price)
    .bind(req.quota)
    .bind(req.sale_start)
    .bind(req.sale_end)
    .bind(req.active)
    .bind(serde_json::json!(req.perks))
    .fetch_one(&mut *tx)
    .await?;

    enqueue_quota_sync(
        &mut tx,
        &TicketQuotaSyncPayload {
            ticket_category_id: row.id,
            event_id,
            organizer_id,
            ticket_name: row.name.clone(),
            unit_price: row.price,
            quota: row.quota,
            sold: row.sold,
            active: row.active && ev_status != "draft" && ev_status != "completed",
        },
    )
    .await?;

    tx.commit().await?;
    state.invalidate_catalog_cache().await;

    Ok(ok(TicketCategoryDto {
        id: row.id,
        event_id: row.event_id,
        name: row.name,
        price: row.price,
        quota: row.quota,
        sold: row.sold,
        sale_start: row.sale_start,
        sale_end: row.sale_end,
        active: row.active,
        perks: json_to_strings(row.perks),
    }))
}

pub async fn toggle_ticket_category(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path((event_id, ticket_id)): Path<(Uuid, Uuid)>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer, Role::Admin])?;
    let ev_row: Option<(Uuid, String)> =
        sqlx::query_as("SELECT organizer_id, status FROM events WHERE id = $1 AND deleted_at IS NULL")
            .bind(event_id)
            .fetch_optional(&state.pool)
            .await?;
    let Some((organizer_id, ev_status)) = ev_row else {
        return Err(AppError::not_found("Event tidak ditemukan"));
    };
    if claims.role == Role::Organizer && claims.organizer_id != Some(organizer_id) {
        return Err(AppError::forbidden("Event bukan milik organizer kamu"));
    }

    let mut tx = state.pool.begin().await?;
    let row: Option<(String, i64, i32, i32, bool)> = sqlx::query_as(
        "UPDATE ticket_categories
            SET active = NOT active, updated_at = now()
          WHERE id = $1 AND event_id = $2 AND deleted_at IS NULL
          RETURNING name, price, quota, sold, active",
    )
    .bind(ticket_id)
    .bind(event_id)
    .fetch_optional(&mut *tx)
    .await?;

    let Some((name, price, quota, sold, active)) = row else {
        return Err(AppError::not_found("Kategori tiket tidak ditemukan"));
    };

    enqueue_quota_sync(
        &mut tx,
        &TicketQuotaSyncPayload {
            ticket_category_id: ticket_id,
            event_id,
            organizer_id,
            ticket_name: name,
            unit_price: price,
            quota,
            sold,
            active: active && ev_status != "draft" && ev_status != "completed",
        },
    )
    .await?;

    tx.commit().await?;
    state.invalidate_catalog_cache().await;
    Ok(ok(serde_json::json!({ "id": ticket_id, "active": active })))
}

// =============================================================================
// Dynamic Storefront Assets (Promo Banners, Farnovix Screen, Cities, Payments)
// =============================================================================

const VALID_SECTIONS: &[&str] = &[
    "promo_banner",
    "screen_movie",
    "featured_city",
    "payment_method",
    "creator_insight",
    "creator_testimonial",
];

fn build_storefront_bundle(items: Vec<StorefrontAssetDto>) -> StorefrontBundleDto {
    let promo_banners = items.iter().filter(|i| i.section == "promo_banner").cloned().collect();
    let screen_movies = items.iter().filter(|i| i.section == "screen_movie").cloned().collect();
    let featured_cities = items.iter().filter(|i| i.section == "featured_city").cloned().collect();
    let payment_methods = items.iter().filter(|i| i.section == "payment_method").cloned().collect();
    let creator_insights = items.iter().filter(|i| i.section == "creator_insight").cloned().collect();
    let creator_testimonials = items.iter().filter(|i| i.section == "creator_testimonial").cloned().collect();
    StorefrontBundleDto {
        promo_banners,
        screen_movies,
        featured_cities,
        payment_methods,
        creator_insights,
        creator_testimonials,
        items,
    }
}

pub async fn list_storefront(
    State(state): State<AppState>,
    OptionalAuthUser(claims): OptionalAuthUser,
    Query(q): Query<ListStorefrontQuery>,
) -> AppResult<impl IntoResponse> {
    let is_admin = claims.as_ref().map(|c| c.role == Role::Admin).unwrap_or(false);
    let include_inactive = is_admin && q.include_inactive.unwrap_or(false);
    let is_default_public = !include_inactive && q.section.is_none();

    if is_default_public {
        if let Some(conn) = &state.redis {
            let mut c = conn.clone();
            if let Ok(Ok(Some(raw))) = tokio::time::timeout(
                Duration::from_millis(300),
                c.get::<_, Option<String>>(CACHE_KEY_STOREFRONT),
            )
            .await
            {
                if let Ok(cached) = serde_json::from_str::<StorefrontBundleDto>(&raw) {
                    return Ok(ok(cached));
                }
            }
        }
    }

    let items: Vec<StorefrontAssetDto> = match (include_inactive, q.section.as_deref()) {
        (true, Some(sec)) => {
            sqlx::query_as(
                "SELECT id, section, title, subtitle, image_url, mobile_url, link_url, meta, sort_order, active
                   FROM storefront_assets
                  WHERE section = $1
                  ORDER BY section ASC, sort_order ASC, created_at ASC",
            )
            .bind(sec)
            .fetch_all(&state.pool)
            .await?
        }
        (true, None) => {
            sqlx::query_as(
                "SELECT id, section, title, subtitle, image_url, mobile_url, link_url, meta, sort_order, active
                   FROM storefront_assets
                  ORDER BY section ASC, sort_order ASC, created_at ASC",
            )
            .fetch_all(&state.pool)
            .await?
        }
        (false, Some(sec)) => {
            sqlx::query_as(
                "SELECT id, section, title, subtitle, image_url, mobile_url, link_url, meta, sort_order, active
                   FROM storefront_assets
                  WHERE active = TRUE AND section = $1
                  ORDER BY sort_order ASC, created_at ASC",
            )
            .bind(sec)
            .fetch_all(&state.pool)
            .await?
        }
        (false, None) => {
            sqlx::query_as(
                "SELECT id, section, title, subtitle, image_url, mobile_url, link_url, meta, sort_order, active
                   FROM storefront_assets
                  WHERE active = TRUE
                  ORDER BY section ASC, sort_order ASC, created_at ASC",
            )
            .fetch_all(&state.pool)
            .await?
        }
    };

    let bundle = build_storefront_bundle(items);

    if is_default_public {
        if let Some(conn) = &state.redis {
            if let Ok(serialized) = serde_json::to_string(&bundle) {
                let mut c = conn.clone();
                let _ = tokio::time::timeout(
                    Duration::from_millis(300),
                    c.set_ex::<_, _, ()>(CACHE_KEY_STOREFRONT, serialized, CACHE_TTL_SECS),
                )
                .await;
            }
        }
    }

    Ok(ok(bundle))
}

pub async fn admin_create_storefront_asset(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(req): Json<SaveStorefrontAssetRequest>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Admin])?;
    if !VALID_SECTIONS.contains(&req.section.as_str()) {
        return Err(AppError::bad_request(
            "Section harus promo_banner, screen_movie, featured_city, payment_method, creator_insight, atau creator_testimonial",
        ));
    }
    let image_required = req.section != "creator_testimonial";
    if req.title.trim().is_empty() || (image_required && req.image_url.trim().is_empty()) {
        return Err(AppError::bad_request("Judul (dan imageUrl untuk media visual) wajib diisi"));
    }

    let id = Uuid::new_v4();
    let dto: StorefrontAssetDto = sqlx::query_as(
        "INSERT INTO storefront_assets
            (id, section, title, subtitle, image_url, mobile_url, link_url, meta, sort_order, active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         RETURNING id, section, title, subtitle, image_url, mobile_url, link_url, meta, sort_order, active",
    )
    .bind(id)
    .bind(req.section.trim())
    .bind(req.title.trim())
    .bind(req.subtitle.trim())
    .bind(req.image_url.trim())
    .bind(req.mobile_url.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(req.link_url.trim())
    .bind(&req.meta)
    .bind(req.sort_order)
    .bind(req.active)
    .fetch_one(&state.pool)
    .await?;

    state.invalidate_storefront_cache().await;
    Ok(created(dto))
}

pub async fn admin_update_storefront_asset(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<Uuid>,
    Json(req): Json<SaveStorefrontAssetRequest>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Admin])?;
    if !VALID_SECTIONS.contains(&req.section.as_str()) {
        return Err(AppError::bad_request("Section tidak valid"));
    }
    let image_required = req.section != "creator_testimonial";
    if req.title.trim().is_empty() || (image_required && req.image_url.trim().is_empty()) {
        return Err(AppError::bad_request("Judul (dan imageUrl untuk media visual) wajib diisi"));
    }

    let dto: Option<StorefrontAssetDto> = sqlx::query_as(
        "UPDATE storefront_assets
            SET section = $2,
                title = $3,
                subtitle = $4,
                image_url = $5,
                mobile_url = $6,
                link_url = $7,
                meta = $8,
                sort_order = $9,
                active = $10,
                updated_at = now()
          WHERE id = $1
          RETURNING id, section, title, subtitle, image_url, mobile_url, link_url, meta, sort_order, active",
    )
    .bind(id)
    .bind(req.section.trim())
    .bind(req.title.trim())
    .bind(req.subtitle.trim())
    .bind(req.image_url.trim())
    .bind(req.mobile_url.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(req.link_url.trim())
    .bind(&req.meta)
    .bind(req.sort_order)
    .bind(req.active)
    .fetch_optional(&state.pool)
    .await?;

    let Some(dto) = dto else {
        return Err(AppError::not_found("Asset storefront tidak ditemukan"));
    };

    state.invalidate_storefront_cache().await;
    Ok(ok(dto))
}

pub async fn admin_toggle_storefront_asset(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<Uuid>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Admin])?;
    let row: Option<(bool,)> = sqlx::query_as(
        "UPDATE storefront_assets SET active = NOT active, updated_at = now() WHERE id = $1 RETURNING active",
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await?;

    let Some((active,)) = row else {
        return Err(AppError::not_found("Asset storefront tidak ditemukan"));
    };

    state.invalidate_storefront_cache().await;
    Ok(ok(serde_json::json!({ "id": id, "active": active })))
}

pub async fn admin_delete_storefront_asset(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<Uuid>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Admin])?;
    let res = sqlx::query("DELETE FROM storefront_assets WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::not_found("Asset storefront tidak ditemukan"));
    }
    state.invalidate_storefront_cache().await;
    Ok(ok(serde_json::json!({ "id": id, "deleted": true })))
}

// =============================================================================
// Real File Image Upload & Static Serving (Validated Magic Bytes, Anti-Traversal)
// =============================================================================

const MAX_UPLOAD_BYTES: usize = 3 * 1024 * 1024; // 3 MiB

fn upload_dir() -> std::path::PathBuf {
    let raw = std::env::var("UPLOAD_DIR").unwrap_or_else(|_| "./uploads".to_string());
    std::path::PathBuf::from(raw)
}

fn detect_image_format(bytes: &[u8]) -> Option<(&'static str, &'static str)> {
    if bytes.len() >= 8 && &bytes[0..8] == b"\x89PNG\r\n\x1a\n" {
        return Some(("png", "image/png"));
    }
    if bytes.len() >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF {
        return Some(("jpg", "image/jpeg"));
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Some(("webp", "image/webp"));
    }
    if bytes.len() >= 6 && (&bytes[0..6] == b"GIF87a" || &bytes[0..6] == b"GIF89a") {
        return Some(("gif", "image/gif"));
    }
    None
}

pub async fn upload_image(
    AuthUser(claims): AuthUser,
    body: Bytes,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Organizer, Role::Admin])?;
    if body.is_empty() {
        return Err(AppError::bad_request("File gambar kosong"));
    }
    if body.len() > MAX_UPLOAD_BYTES {
        return Err(AppError::bad_request("Ukuran gambar maksimal 3 MB"));
    }
    let Some((ext, content_type)) = detect_image_format(&body) else {
        return Err(AppError::bad_request("Format file tidak valid. Gunakan PNG, JPG, WEBP, atau GIF."));
    };

    let dir = upload_dir();
    tokio::fs::create_dir_all(&dir)
        .await
        .map_err(AppError::internal)?;

    let filename = format!("{}.{}", Uuid::new_v4(), ext);
    let path = dir.join(&filename);
    tokio::fs::write(&path, &body)
        .await
        .map_err(AppError::internal)?;

    Ok(created(serde_json::json!({
        "url": format!("/api/v1/uploads/{filename}"),
        "filename": filename,
        "contentType": content_type,
        "size": body.len(),
    })))
}

pub async fn serve_upload(Path(filename): Path<String>) -> AppResult<impl IntoResponse> {
    // Strict anti-path-traversal allowlist: only UUID/alphanumeric + image extension
    if filename.contains('/')
        || filename.contains('\\')
        || filename.contains("..")
        || !filename
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
    {
        return Err(AppError::bad_request("Nama file tidak valid"));
    }

    let content_type = if filename.ends_with(".png") {
        "image/png"
    } else if filename.ends_with(".jpg") || filename.ends_with(".jpeg") {
        "image/jpeg"
    } else if filename.ends_with(".webp") {
        "image/webp"
    } else if filename.ends_with(".gif") {
        "image/gif"
    } else {
        return Err(AppError::not_found("File tidak ditemukan"));
    };

    let path = upload_dir().join(&filename);
    let data = tokio::fs::read(&path)
        .await
        .map_err(|_| AppError::not_found("Gambar tidak ditemukan"))?;

    let mut headers = HeaderMap::new();
    headers.insert(header::CONTENT_TYPE, HeaderValue::from_static(content_type));
    headers.insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("public, max-age=31536000, immutable"),
    );

    Ok((StatusCode::OK, headers, data))
}

// =============================================================================
// Dynamic Trending / Most Searched Queries (`event_db.search_queries`)
// =============================================================================

pub async fn list_trending_searches(State(state): State<AppState>) -> AppResult<impl IntoResponse> {
    let rows: Vec<TrendingSearchDto> = sqlx::query_as(
        "SELECT query, search_count
           FROM search_queries
          ORDER BY search_count DESC, last_searched_at DESC
          LIMIT 8",
    )
    .fetch_all(&state.pool)
    .await?;

    Ok(ok(rows))
}

pub async fn track_search_query(
    State(state): State<AppState>,
    Json(req): Json<TrackSearchRequest>,
) -> AppResult<impl IntoResponse> {
    let cleaned: String = req.query.split_whitespace().collect::<Vec<_>>().join(" ");
    if cleaned.len() < 2 || cleaned.len() > 80 {
        return Ok(ok(serde_json::json!({ "tracked": false })));
    }
    let normalized = cleaned.to_lowercase();

    let row: TrendingSearchDto = sqlx::query_as(
        "INSERT INTO search_queries (query, normalized_query, search_count, last_searched_at)
         VALUES ($1, $2, 1, now())
         ON CONFLICT (normalized_query) DO UPDATE
            SET search_count = search_queries.search_count + 1,
                last_searched_at = now()
         RETURNING query, search_count",
    )
    .bind(&cleaned)
    .bind(&normalized)
    .fetch_one(&state.pool)
    .await?;

    Ok(ok(serde_json::json!({
        "tracked": true,
        "query": row.query,
        "searchCount": row.search_count,
    })))
}

// =============================================================================
// Dynamic Blog Posts (`event_db.blog_posts`)
// =============================================================================

pub async fn list_blog_posts(
    State(state): State<AppState>,
    OptionalAuthUser(claims): OptionalAuthUser,
    Query(q): Query<ListBlogQuery>,
) -> AppResult<impl IntoResponse> {
    let is_admin = claims.as_ref().map(|c| c.role == Role::Admin).unwrap_or(false);
    let include_drafts = is_admin && q.include_drafts.unwrap_or(false);

    let mut rows: Vec<BlogPostDto> = sqlx::query_as(
        "SELECT id, slug, title, title_id, excerpt, excerpt_id, content, content_id,
                category, cover_image, author_name, author_role, read_minutes,
                featured, published, views, published_at
           FROM blog_posts
          WHERE ($1::bool OR published = TRUE)
            AND ($2::text IS NULL OR LOWER(category) = LOWER($2))
          ORDER BY featured DESC, published_at DESC, created_at DESC",
    )
    .bind(include_drafts)
    .bind(q.category.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .fetch_all(&state.pool)
    .await?;

    if let Some(raw_q) = q.q.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let needle = raw_q.to_ascii_lowercase();
        rows.retain(|p| {
            p.title.to_ascii_lowercase().contains(&needle)
                || p.title_id.to_ascii_lowercase().contains(&needle)
                || p.excerpt.to_ascii_lowercase().contains(&needle)
                || p.excerpt_id.to_ascii_lowercase().contains(&needle)
                || p.category.to_ascii_lowercase().contains(&needle)
                || p.author_name.to_ascii_lowercase().contains(&needle)
        });
    }

    Ok(ok(rows))
}

pub async fn get_blog_post_by_slug(
    State(state): State<AppState>,
    Path(slug): Path<String>,
) -> AppResult<impl IntoResponse> {
    let post: Option<BlogPostDto> = sqlx::query_as(
        "UPDATE blog_posts
            SET views = views + 1
          WHERE slug = $1 AND published = TRUE
          RETURNING id, slug, title, title_id, excerpt, excerpt_id, content, content_id,
                    category, cover_image, author_name, author_role, read_minutes,
                    featured, published, views, published_at",
    )
    .bind(slug.trim())
    .fetch_optional(&state.pool)
    .await?;

    let Some(post) = post else {
        return Err(AppError::not_found("Artikel blog tidak ditemukan"));
    };
    Ok(ok(post))
}

pub async fn admin_create_blog_post(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(req): Json<SaveBlogPostRequest>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Admin])?;
    let title = req.title.trim();
    if title.len() < 3 {
        return Err(AppError::bad_request("Judul artikel minimal 3 karakter"));
    }
    let id = Uuid::new_v4();
    let short = &id.to_string()[..6];
    let slug = req
        .slug
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(slugify)
        .unwrap_or_else(|| format!("{}-{short}", slugify(title)));

    let post: BlogPostDto = sqlx::query_as(
        "INSERT INTO blog_posts
            (id, slug, title, title_id, excerpt, excerpt_id, content, content_id,
             category, cover_image, author_name, author_role, read_minutes, featured, published)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         RETURNING id, slug, title, title_id, excerpt, excerpt_id, content, content_id,
                   category, cover_image, author_name, author_role, read_minutes,
                   featured, published, views, published_at",
    )
    .bind(id)
    .bind(&slug)
    .bind(title)
    .bind(if req.title_id.trim().is_empty() { title } else { req.title_id.trim() })
    .bind(req.excerpt.trim())
    .bind(if req.excerpt_id.trim().is_empty() { req.excerpt.trim() } else { req.excerpt_id.trim() })
    .bind(req.content.trim())
    .bind(if req.content_id.trim().is_empty() { req.content.trim() } else { req.content_id.trim() })
    .bind(req.category.trim())
    .bind(req.cover_image.trim())
    .bind(req.author_name.trim())
    .bind(req.author_role.trim())
    .bind(req.read_minutes.max(1))
    .bind(req.featured)
    .bind(req.published)
    .fetch_one(&state.pool)
    .await?;

    Ok(created(post))
}

pub async fn admin_update_blog_post(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<Uuid>,
    Json(req): Json<SaveBlogPostRequest>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Admin])?;
    let title = req.title.trim();
    if title.len() < 3 {
        return Err(AppError::bad_request("Judul artikel minimal 3 karakter"));
    }

    let post: Option<BlogPostDto> = sqlx::query_as(
        "UPDATE blog_posts
            SET title = $2,
                title_id = $3,
                excerpt = $4,
                excerpt_id = $5,
                content = $6,
                content_id = $7,
                category = $8,
                cover_image = $9,
                author_name = $10,
                author_role = $11,
                read_minutes = $12,
                featured = $13,
                published = $14,
                updated_at = now()
          WHERE id = $1
          RETURNING id, slug, title, title_id, excerpt, excerpt_id, content, content_id,
                    category, cover_image, author_name, author_role, read_minutes,
                    featured, published, views, published_at",
    )
    .bind(id)
    .bind(title)
    .bind(if req.title_id.trim().is_empty() { title } else { req.title_id.trim() })
    .bind(req.excerpt.trim())
    .bind(if req.excerpt_id.trim().is_empty() { req.excerpt.trim() } else { req.excerpt_id.trim() })
    .bind(req.content.trim())
    .bind(if req.content_id.trim().is_empty() { req.content.trim() } else { req.content_id.trim() })
    .bind(req.category.trim())
    .bind(req.cover_image.trim())
    .bind(req.author_name.trim())
    .bind(req.author_role.trim())
    .bind(req.read_minutes.max(1))
    .bind(req.featured)
    .bind(req.published)
    .fetch_optional(&state.pool)
    .await?;

    let Some(post) = post else {
        return Err(AppError::not_found("Artikel blog tidak ditemukan"));
    };
    Ok(ok(post))
}

pub async fn admin_toggle_blog_post(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<Uuid>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Admin])?;
    let row: Option<(bool,)> = sqlx::query_as(
        "UPDATE blog_posts SET published = NOT published, updated_at = now() WHERE id = $1 RETURNING published",
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await?;
    let Some((published,)) = row else {
        return Err(AppError::not_found("Artikel blog tidak ditemukan"));
    };
    Ok(ok(serde_json::json!({ "id": id, "published": published })))
}

pub async fn admin_delete_blog_post(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<Uuid>,
) -> AppResult<impl IntoResponse> {
    claims.require_role(&[Role::Admin])?;
    let res = sqlx::query("DELETE FROM blog_posts WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::not_found("Artikel blog tidak ditemukan"));
    }
    Ok(ok(serde_json::json!({ "deleted": id })))
}
