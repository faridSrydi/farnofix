use farnovix_common::password::hash_password_async;
use sqlx::PgPool;
use uuid::Uuid;

/// Deterministic UUIDs shared across seeded services (logical references without cross-DB FKs).
pub const ORG_1_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_a000_000000000001);

pub const USER_CUST_1_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_b000_000000000001);
pub const USER_ORG_1_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_b000_000000000011);
pub const USER_STAFF_1_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_b000_000000000021);
pub const USER_ADMIN_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_b000_000000000099);

pub const STAFF_1_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_c000_000000000001);

const fn ev_uuid(n: u128) -> Uuid {
    Uuid::from_u128(0x00000000_0000_4000_e000_000000000000 | n)
}

/// Default initial password for seeded accounts.
pub const DEMO_PASSWORD: &str = "farnovix123";

/// Idempotent seeder: safe to run on every service startup.
pub async fn seed_if_empty(pool: &PgPool) -> anyhow::Result<()> {
    let existing: (i64,) = sqlx::query_as("SELECT COUNT(*) FROM users")
        .fetch_one(pool)
        .await?;
    if existing.0 > 0 {
        tracing::info!(users = existing.0, "user_db already seeded, skipping");
        return Ok(());
    }

    tracing::info!("seeding user_db with 4 initial accounts (admin, organizer, staff, customer)");
    let pw_hash = hash_password_async(DEMO_PASSWORD.to_string()).await?;
    let mut tx = pool.begin().await?;

    let users = [
        (USER_ADMIN_ID, "Admin Farnovix", "admin@farnovix.web.id", "081200000001", "admin"),
        (USER_ORG_1_ID, "PT Farnovix Ticketing", "organizer@farnovix.web.id", "081200000002", "organizer"),
        (USER_STAFF_1_ID, "Staff Farnovix", "staff@farnovix.web.id", "081200000003", "staff"),
        (USER_CUST_1_ID, "Customer Farnovix", "cust@farnovix.web.id", "081200000004", "customer"),
    ];

    for (id, name, email, phone, role) in users {
        sqlx::query(
            "INSERT INTO users (id, name, email, password_hash, phone, role, email_verified_at)
             VALUES ($1, $2, $3, $4, $5, $6, now())
             ON CONFLICT (email) DO NOTHING",
        )
        .bind(id)
        .bind(name)
        .bind(email)
        .bind(&pw_hash)
        .bind(phone)
        .bind(role)
        .execute(&mut *tx)
        .await?;
    }

    sqlx::query(
        "INSERT INTO organizers (id, user_id, slug, name, city, verified, description)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(ORG_1_ID)
    .bind(USER_ORG_1_ID)
    .bind("pt-farnovix-ticketing")
    .bind("PT Farnovix Ticketing")
    .bind("Jakarta")
    .bind(true)
    .bind("Penyelenggara resmi PT Farnovix Ticketing untuk konser, festival, pameran, seminar, dan event live di Indonesia.")
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "INSERT INTO staff_members (id, user_id, organizer_id, active)
         VALUES ($1, $2, $3, TRUE)
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(STAFF_1_ID)
    .bind(USER_STAFF_1_ID)
    .bind(ORG_1_ID)
    .execute(&mut *tx)
    .await?;

    for ev_num in 1u128..=15 {
        sqlx::query(
            "INSERT INTO staff_event_assignments (staff_id, event_id)
             VALUES ($1, $2)
             ON CONFLICT (staff_id, event_id) DO NOTHING",
        )
        .bind(STAFF_1_ID)
        .bind(ev_uuid(ev_num))
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    tracing::info!("user_db seeding completed");
    Ok(())
}
