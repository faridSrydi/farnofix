use sqlx::PgPool;
use uuid::Uuid;

const ORG_1: Uuid = Uuid::from_u128(0x00000000_0000_4000_a000_000000000001);
const ORG_2: Uuid = Uuid::from_u128(0x00000000_0000_4000_a000_000000000002);
const ORG_3: Uuid = Uuid::from_u128(0x00000000_0000_4000_a000_000000000003);

const fn ev_uuid(n: u128) -> Uuid {
    Uuid::from_u128(0x00000000_0000_4000_e000_000000000000 | n)
}

const fn tc_uuid(ev: u128, idx: u128) -> Uuid {
    Uuid::from_u128(0x00000000_0000_4000_f000_000000000000 | (ev * 100 + idx))
}

const VCH_1: Uuid = Uuid::from_u128(0x00000000_0000_4000_d000_000000000001);
const VCH_2: Uuid = Uuid::from_u128(0x00000000_0000_4000_d000_000000000002);
const VCH_3: Uuid = Uuid::from_u128(0x00000000_0000_4000_d000_000000000003);

/// Seed initial ticket quota replicas & demo vouchers so booking-service works
/// immediately even before RabbitMQ finishes syncing from event-service.
pub async fn seed_if_empty(pool: &PgPool) -> anyhow::Result<()> {
    let mut tx = pool.begin().await?;

    let quotas: &[(Uuid, Uuid, Uuid, &str, i64, i32, i32, bool)] = &[
        (tc_uuid(1, 1), ev_uuid(1), ORG_1, "Regular", 350_000, 1500, 1120, true),
        (tc_uuid(1, 2), ev_uuid(1), ORG_1, "VIP", 750_000, 300, 288, true),
        (tc_uuid(2, 1), ev_uuid(2), ORG_2, "Harian", 45_000, 2000, 830, true),
        (tc_uuid(2, 2), ev_uuid(2), ORG_2, "Pass 3 Hari", 120_000, 500, 410, true),
        (tc_uuid(3, 1), ev_uuid(3), ORG_3, "Kelas Reguler", 150_000, 400, 388, true),
        (tc_uuid(3, 2), ev_uuid(3), ORG_3, "Kelas Premium", 275_000, 80, 52, true),
        (tc_uuid(4, 1), ev_uuid(4), ORG_1, "5K", 175_000, 1000, 940, true),
        (tc_uuid(4, 2), ev_uuid(4), ORG_1, "10K", 250_000, 1200, 1050, true),
        (tc_uuid(5, 1), ev_uuid(5), ORG_2, "Paket Standar", 690_000, 60, 41, true),
        (tc_uuid(5, 2), ev_uuid(5), ORG_2, "Paket Fotografer", 950_000, 20, 18, true),
        (tc_uuid(6, 1), ev_uuid(6), ORG_3, "Umum", 0, 200, 143, true),
        (tc_uuid(6, 2), ev_uuid(6), ORG_3, "Mahasiswa", 0, 100, 100, true),
        (tc_uuid(7, 1), ev_uuid(7), ORG_2, "Early Bird", 225_000, 25, 25, true),
        (tc_uuid(7, 2), ev_uuid(7), ORG_2, "Reguler", 275_000, 25, 9, true),
        (tc_uuid(8, 1), ev_uuid(8), ORG_3, "Penonton Harian", 25_000, 3000, 1200, true),
        (tc_uuid(8, 2), ev_uuid(8), ORG_3, "Tim Peserta", 500_000, 64, 40, true),
        (tc_uuid(9, 1), ev_uuid(9), ORG_1, "Umum", 35_000, 5000, 1870, true),
        (tc_uuid(9, 2), ev_uuid(9), ORG_1, "Keluarga", 90_000, 800, 220, true),
        (tc_uuid(10, 1), ev_uuid(10), ORG_1, "Festival Pass", 180_000, 400, 376, true),
        (tc_uuid(10, 2), ev_uuid(10), ORG_1, "Meet & Greet", 450_000, 30, 30, true),
        (tc_uuid(11, 1), ev_uuid(11), ORG_2, "Presale", 99_000, 800, 600, true),
        (tc_uuid(11, 2), ev_uuid(11), ORG_2, "Gerbang", 135_000, 1000, 180, true),
        (tc_uuid(12, 1), ev_uuid(12), ORG_1, "Tiket Masuk", 15_000, 4000, 1200, true),
        (tc_uuid(12, 2), ev_uuid(12), ORG_1, "Paket Cicip", 75_000, 500, 80, true),
        (tc_uuid(13, 1), ev_uuid(13), ORG_3, "Reguler", 95_000, 300, 212, true),
        (tc_uuid(14, 1), ev_uuid(14), ORG_3, "Reguler", 50_000, 300, 296, false),
        (tc_uuid(15, 1), ev_uuid(15), ORG_3, "Peserta Reguler", 120_000, 150, 61, true),
        (tc_uuid(15, 2), ev_uuid(15), ORG_3, "Sertifikat Premium", 185_000, 50, 12, true),
    ];

    for (tc_id, ev_id, org_id, name, price, quota, sold, active) in quotas {
        sqlx::query(
            "INSERT INTO ticket_quotas
                (ticket_category_id, event_id, organizer_id, ticket_name, unit_price, quota, reserved, sold, active)
             VALUES ($1,$2,$3,$4,$5,$6,0,$7,$8)
             ON CONFLICT (ticket_category_id) DO NOTHING",
        )
        .bind(tc_id)
        .bind(ev_id)
        .bind(org_id)
        .bind(name)
        .bind(price)
        .bind(quota)
        .bind(sold)
        .bind(active)
        .execute(&mut *tx)
        .await?;
    }

    let vouchers: &[(Uuid, Uuid, Option<Uuid>, &str, &str, i64, i32, i32, bool)] = &[
        (VCH_1, ORG_1, None, "FARNO10", "percent", 10, 500, 132, true),
        (VCH_2, ORG_1, Some(ev_uuid(1)), "HEMAT50K", "flat", 50_000, 100, 24, true),
        (VCH_3, ORG_1, Some(ev_uuid(10)), "KOTAJAZZ", "percent", 15, 50, 50, false),
    ];

    for (id, org_id, ev_id, code, dtype, val, quota, used, active) in vouchers {
        sqlx::query(
            "INSERT INTO vouchers (id, organizer_id, event_id, code, discount_type, discount_value, quota, used, active)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
             ON CONFLICT (code) DO NOTHING",
        )
        .bind(id)
        .bind(org_id)
        .bind(ev_id)
        .bind(code)
        .bind(dtype)
        .bind(val)
        .bind(quota)
        .bind(used)
        .bind(active)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    Ok(())
}
