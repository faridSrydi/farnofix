use farnovix_common::password::hash_password_async;
use sqlx::PgPool;
use uuid::Uuid;

/// Deterministic UUIDs shared across seeded services (logical references without cross-DB FKs).
pub const ORG_1_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_a000_000000000001);
pub const ORG_2_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_a000_000000000002);
pub const ORG_3_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_a000_000000000003);

pub const USER_CUST_1_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_b000_000000000001);
pub const USER_CUST_2_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_b000_000000000002);
pub const USER_CUST_3_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_b000_000000000003);
pub const USER_ORG_1_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_b000_000000000011);
pub const USER_ORG_2_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_b000_000000000012);
pub const USER_ORG_3_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_b000_000000000013);
pub const USER_STAFF_1_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_b000_000000000021);
pub const USER_STAFF_2_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_b000_000000000022);
pub const USER_ADMIN_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_b000_000000000099);

pub const STAFF_1_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_c000_000000000001);
pub const STAFF_2_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_c000_000000000002);

const EV_01_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_e000_000000000001);
const EV_02_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_e000_000000000002);
const EV_06_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_e000_000000000006);
const EV_07_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_e000_000000000007);
const EV_08_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_e000_000000000008);
const EV_10_ID: Uuid = Uuid::from_u128(0x00000000_0000_4000_e000_000000000010);

/// Default demo password for seeded accounts (matches frontend demo login).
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

    tracing::info!("seeding user_db with initial 4-role accounts, organizers, and staff");
    let pw_hash = hash_password_async(DEMO_PASSWORD.to_string()).await?;
    let mut tx = pool.begin().await?;

    let users = [
        (USER_CUST_1_ID, "Rina Pratama", "rina@mail.com", "081234567801", "customer"),
        (USER_CUST_2_ID, "Andi Saputra", "andi.s@mail.com", "081234567802", "customer"),
        (USER_CUST_3_ID, "Maya Lestari", "maya.lestari@mail.com", "081234567803", "customer"),
        (USER_ORG_1_ID, "Dimas Ardian", "dimas@nusantaralive.id", "081298765432", "organizer"),
        (USER_ORG_2_ID, "Budi Kreasi", "organizer@kreasikota.id", "081298765433", "organizer"),
        (USER_ORG_3_ID, "Tania Lentera", "organizer@lentera.id", "081298765434", "organizer"),
        (USER_STAFF_1_ID, "Sari Wulandari", "sari@farnovix.id", "081277700001", "staff"),
        (USER_STAFF_2_ID, "Bagas Setiawan", "bagas@farnovix.id", "081277700002", "staff"),
        (USER_ADMIN_ID, "Admin Farnovix", "admin@farnovix.id", "081200000001", "admin"),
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

    let organizers = [
        (
            ORG_1_ID,
            USER_ORG_1_ID,
            "nusantara-live",
            "Nusantara Live",
            "Jakarta",
            true,
            "Produser konser dan festival musik dengan rekam jejak lebih dari 120 acara di seluruh Indonesia.",
        ),
        (
            ORG_2_ID,
            USER_ORG_2_ID,
            "kreasi-kota-studio",
            "Kreasi Kota Studio",
            "Bandung",
            true,
            "Kolektif kreatif yang menghadirkan pameran desain, seni rupa, dan pasar kreatif.",
        ),
        (
            ORG_3_ID,
            USER_ORG_3_ID,
            "lentera-edukasi",
            "Lentera Edukasi",
            "Yogyakarta",
            false,
            "Penyelenggara workshop, talkshow, dan kompetisi pelajar maupun profesional.",
        ),
    ];

    for (id, user_id, slug, name, city, verified, desc) in organizers {
        sqlx::query(
            "INSERT INTO organizers (id, user_id, slug, name, city, verified, description)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             ON CONFLICT (id) DO NOTHING",
        )
        .bind(id)
        .bind(user_id)
        .bind(slug)
        .bind(name)
        .bind(city)
        .bind(verified)
        .bind(desc)
        .execute(&mut *tx)
        .await?;
    }

    for (staff_id, user_id, org_id) in [
        (STAFF_1_ID, USER_STAFF_1_ID, ORG_1_ID),
        (STAFF_2_ID, USER_STAFF_2_ID, ORG_2_ID),
    ] {
        sqlx::query(
            "INSERT INTO staff_members (id, user_id, organizer_id, active)
             VALUES ($1, $2, $3, TRUE)
             ON CONFLICT (id) DO NOTHING",
        )
        .bind(staff_id)
        .bind(user_id)
        .bind(org_id)
        .execute(&mut *tx)
        .await?;
    }

    for (staff_id, event_id) in [
        (STAFF_1_ID, EV_01_ID),
        (STAFF_1_ID, EV_06_ID),
        (STAFF_1_ID, EV_08_ID),
        (STAFF_1_ID, EV_10_ID),
        (STAFF_2_ID, EV_02_ID),
        (STAFF_2_ID, EV_07_ID),
    ] {
        sqlx::query(
            "INSERT INTO staff_event_assignments (staff_id, event_id)
             VALUES ($1, $2)
             ON CONFLICT (staff_id, event_id) DO NOTHING",
        )
        .bind(staff_id)
        .bind(event_id)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    tracing::info!("user_db seeding completed");
    Ok(())
}
