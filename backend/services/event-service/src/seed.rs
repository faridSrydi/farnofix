use chrono::NaiveDate;
use farnovix_common::{messaging::routing, outbox};
use sqlx::PgPool;
use uuid::Uuid;

use crate::models::TicketQuotaSyncPayload;

const ORG_1: Uuid = Uuid::from_u128(0x00000000_0000_4000_a000_000000000001);

const fn ev_uuid(n: u128) -> Uuid {
    Uuid::from_u128(0x00000000_0000_4000_e000_000000000000 | n)
}

const fn tc_uuid(ev: u128, idx: u128) -> Uuid {
    Uuid::from_u128(0x00000000_0000_4000_f000_000000000000 | (ev * 100 + idx))
}

struct SeedTicket {
    id: Uuid,
    name: &'static str,
    price: i64,
    quota: i32,
    sold: i32,
    perks: &'static [&'static str],
}

struct SeedEvent {
    id: Uuid,
    slug: &'static str,
    title: &'static str,
    category: &'static str,
    organizer_id: Uuid,
    start_date: &'static str,
    end_date: &'static str,
    time_label: &'static str,
    venue: &'static str,
    address: &'static str,
    city: &'static str,
    description: &'static str,
    poster_from: &'static str,
    poster_to: &'static str,
    poster_image: &'static str,
    banner_image: &'static str,
    status: &'static str,
    featured: bool,
    trending: bool,
    sponsors: &'static [&'static str],
    tickets: &'static [SeedTicket],
}

const DEFAULT_TERMS: &[&str] = &[
    "Tiket yang sudah dibeli tidak dapat dikembalikan kecuali event dibatalkan oleh penyelenggara.",
    "Setiap tiket berlaku untuk satu orang dan wajib menunjukkan QR Code saat check-in.",
    "Penyelenggara berhak mengubah susunan acara tanpa pemberitahuan sebelumnya.",
];

const SEED_EVENTS: &[SeedEvent] = &[
    SeedEvent {
        id: ev_uuid(1),
        slug: "jakarta-jazz-night-2027",
        title: "Jakarta Jazz Night 2027",
        category: "musik",
        organizer_id: ORG_1,
        start_date: "2027-01-18",
        end_date: "2027-01-18",
        time_label: "19:00 - 23:00 WIB",
        venue: "Istora Senayan Hall B",
        address: "Jl. Pintu Satu Senayan, Jakarta Pusat",
        city: "Jakarta",
        description: "Malam jazz dengan line-up musisi nasional dan internasional, dilengkapi area kuliner dan lounge eksklusif.",
        poster_from: "#2563eb",
        poster_to: "#1e3a8a",
        poster_image: "https://assets.loket.com/neo/production/images/banner/20261202121402_6b0fa91a2b9e8.jpeg",
        banner_image: "https://assets.loket.com/images/ss/1796273580_DFDOdI.jpg",
        status: "published",
        featured: true,
        trending: true,
        sponsors: &["Kopi Lantai Dua", "Bank Mitra Nusantara"],
        tickets: &[
            SeedTicket { id: tc_uuid(1, 1), name: "Regular", price: 350_000, quota: 1500, sold: 1120, perks: &["Akses area tengah", "Welcome drink"] },
            SeedTicket { id: tc_uuid(1, 2), name: "VIP", price: 750_000, quota: 300, sold: 288, perks: &["Area depan panggung", "Lounge eksklusif", "Merchandise edisi terbatas"] },
        ],
    },
    SeedEvent {
        id: ev_uuid(2),
        slug: "bandung-design-week-2027",
        title: "Bandung Design Week 2027",
        category: "pameran",
        organizer_id: ORG_1,
        start_date: "2026-12-19",
        end_date: "2026-12-21",
        time_label: "10:00 - 21:00 WIB",
        venue: "Gedung Merdeka",
        address: "Jl. Asia Afrika No. 65, Bandung",
        city: "Bandung",
        description: "Pekan desain tahunan dengan pameran produk kreatif, instalasi seni, dan diskusi lintas disiplin.",
        poster_from: "#c2410c",
        poster_to: "#f59e0b",
        poster_image: "https://assets.loket.com/neo/production/images/banner/20261022225816_6ada32984febc.jpeg",
        banner_image: "https://assets.loket.com/images/ss/1796714659_kqpMIb.jpg",
        status: "published",
        featured: true,
        trending: false,
        sponsors: &["Farnovix Partner"],
        tickets: &[
            SeedTicket { id: tc_uuid(2, 1), name: "Harian", price: 45_000, quota: 2000, sold: 830, perks: &[] },
            SeedTicket { id: tc_uuid(2, 2), name: "Pass 3 Hari", price: 120_000, quota: 500, sold: 410, perks: &["Akses seluruh area", "Katalog digital"] },
        ],
    },
    SeedEvent {
        id: ev_uuid(3),
        slug: "kopi-pagi-teater-yogyakarta",
        title: "Kopi Pagi: Teater Tiga Babak",
        category: "teater",
        organizer_id: ORG_1,
        start_date: "2027-01-09",
        end_date: "2027-01-09",
        time_label: "20:00 WIB",
        venue: "Taman Budaya Yogyakarta",
        address: "Jl. Sri Wedari No. 1, Yogyakarta",
        city: "Yogyakarta",
        description: "Pertunjukan teater kontemporer tentang kehidupan kota yang disajikan dalam tiga babak tanpa jeda.",
        poster_from: "#7c2d12",
        poster_to: "#1c1917",
        poster_image: "https://assets.loket.com/neo/production/images/banner/20261123211238_6b0449d69a477.jpg",
        banner_image: "https://assets.loket.com/images/ss/1795685807_J24Omy.jpg",
        status: "published",
        featured: false,
        trending: false,
        sponsors: &["Farnovix Partner"],
        tickets: &[
            SeedTicket { id: tc_uuid(3, 1), name: "Kelas Reguler", price: 150_000, quota: 400, sold: 388, perks: &[] },
            SeedTicket { id: tc_uuid(3, 2), name: "Kelas Premium", price: 275_000, quota: 80, sold: 52, perks: &["Kursi barisan depan", "Buku program"] },
        ],
    },
    SeedEvent {
        id: ev_uuid(4),
        slug: "jakarta-bay-run-10k",
        title: "Jakarta Bay Run 10K",
        category: "olahraga",
        organizer_id: ORG_1,
        start_date: "2027-02-14",
        end_date: "2027-02-14",
        time_label: "05:30 WIB",
        venue: "Ancol Marina",
        address: "Jl. Lodan Timur, Ancol, Jakarta Utara",
        city: "Jakarta",
        description: "Lari santai di tepi pantai dengan rute 5K dan 10K, lengkap dengan medali finisher dan pit stop hidrasi.",
        poster_from: "#0369a1",
        poster_to: "#22c55e",
        poster_image: "https://assets.loket.com/neo/production/images/banner/20261013150810_6acde6ea376d7.png",
        banner_image: "https://assets.loket.com/images/ss/1795762663_W0v8K8.jpg",
        status: "published",
        featured: false,
        trending: true,
        sponsors: &["Farnovix Partner"],
        tickets: &[
            SeedTicket { id: tc_uuid(4, 1), name: "5K", price: 175_000, quota: 1000, sold: 940, perks: &["Jersey", "Medali finisher"] },
            SeedTicket { id: tc_uuid(4, 2), name: "10K", price: 250_000, quota: 1200, sold: 1050, perks: &["Jersey", "Medali finisher", "Timing chip"] },
        ],
    },
    SeedEvent {
        id: ev_uuid(5),
        slug: "sunrise-trip-kawah-ijen",
        title: "Sunrise Trip Kawah Ijen",
        category: "wisata",
        organizer_id: ORG_1,
        start_date: "2027-03-06",
        end_date: "2027-03-06",
        time_label: "01:00 - 12:00 WIB",
        venue: "Basecamp Paltuding",
        address: "Licin, Banyuwangi, Jawa Timur",
        city: "Banyuwangi",
        description: "Perjalanan malam menuju kawah dengan pemandu lokal, sarapan, dan sesi dokumentasi sunrise.",
        poster_from: "#065f46",
        poster_to: "#fbbf24",
        poster_image: "https://assets.loket.com/images/ss/1791789352_XqUqsE.jpg",
        banner_image: "https://assets.loket.com/images/ss/1791789351_f0wcxi.jpg",
        status: "published",
        featured: false,
        trending: false,
        sponsors: &["Farnovix Partner"],
        tickets: &[
            SeedTicket { id: tc_uuid(5, 1), name: "Paket Standar", price: 690_000, quota: 60, sold: 41, perks: &["Pemandu", "Sarapan"] },
            SeedTicket { id: tc_uuid(5, 2), name: "Paket Fotografer", price: 950_000, quota: 20, sold: 18, perks: &["Pemandu", "Sarapan", "Sesi foto profesional"] },
        ],
    },
    SeedEvent {
        id: ev_uuid(6),
        slug: "talkshow-startup-surabaya",
        title: "Talkshow: Membangun Startup dari Kota Kecil",
        category: "talkshow",
        organizer_id: ORG_1,
        start_date: "2026-12-09",
        end_date: "2026-12-09",
        time_label: "13:00 - 16:00 WIB",
        venue: "Hub Co-Working Surabaya",
        address: "Jl. Basuki Rahmat No. 8, Surabaya",
        city: "Surabaya",
        description: "Diskusi bersama founder dan investor tentang membangun bisnis teknologi dari luar kota besar.",
        poster_from: "#4338ca",
        poster_to: "#a78bfa",
        poster_image: "https://assets.loket.com/images/ss/1796619747_cw9oiq.jpg",
        banner_image: "https://assets.loket.com/images/ss/1796619746_NlrxtR.jpg",
        status: "ongoing",
        featured: false,
        trending: false,
        sponsors: &["Farnovix Partner"],
        tickets: &[
            SeedTicket { id: tc_uuid(6, 1), name: "Umum", price: 0, quota: 200, sold: 143, perks: &[] },
            SeedTicket { id: tc_uuid(6, 2), name: "Mahasiswa", price: 0, quota: 100, sold: 100, perks: &[] },
        ],
    },
    SeedEvent {
        id: ev_uuid(7),
        slug: "workshop-fotografi-malam-bandung",
        title: "Workshop Fotografi Malam",
        category: "workshop",
        organizer_id: ORG_1,
        start_date: "2027-01-04",
        end_date: "2027-01-04",
        time_label: "16:00 - 19:00 WIB",
        venue: "Studio Kreasi Dago",
        address: "Jl. Ciumbuleuit No. 21, Bandung",
        city: "Bandung",
        description: "Praktik langsung teknik long exposure, light painting, dan pengolahan foto malam di studio.",
        poster_from: "#312e81",
        poster_to: "#f472b6",
        poster_image: "https://assets.loket.com/images/ss/1788442141_614MaA.jpg",
        banner_image: "https://assets.loket.com/images/ss/1788442140_luFz1P.jpg",
        status: "published",
        featured: false,
        trending: false,
        sponsors: &["Farnovix Partner"],
        tickets: &[
            SeedTicket { id: tc_uuid(7, 1), name: "Early Bird", price: 225_000, quota: 25, sold: 25, perks: &[] },
            SeedTicket { id: tc_uuid(7, 2), name: "Reguler", price: 275_000, quota: 25, sold: 9, perks: &["Modul digital", "Sertifikat"] },
        ],
    },
    SeedEvent {
        id: ev_uuid(8),
        slug: "kompetisi-robotik-pelajar-nasional",
        title: "Kompetisi Robotik Pelajar Nasional",
        category: "kompetisi",
        organizer_id: ORG_1,
        start_date: "2027-03-20",
        end_date: "2027-03-22",
        time_label: "08:00 - 17:00 WIB",
        venue: "JCC Senayan",
        address: "Jl. Gatot Subroto, Jakarta",
        city: "Jakarta",
        description: "Ajang adu robot pelajar tingkat nasional dengan lebih dari 60 tim dari seluruh Indonesia.",
        poster_from: "#1e40af",
        poster_to: "#14b8a6",
        poster_image: "https://assets.loket.com/images/ss/1787898948_Ju3VhP.jpg",
        banner_image: "https://assets.loket.com/images/ss/1787898948_drUqgv.jpg",
        status: "published",
        featured: true,
        trending: false,
        sponsors: &["Farnovix Partner"],
        tickets: &[
            SeedTicket { id: tc_uuid(8, 1), name: "Penonton Harian", price: 25_000, quota: 3000, sold: 1200, perks: &[] },
            SeedTicket { id: tc_uuid(8, 2), name: "Tim Peserta", price: 500_000, quota: 64, sold: 40, perks: &["Slot 1 tim", "Meja kerja"] },
        ],
    },
    SeedEvent {
        id: ev_uuid(9),
        slug: "pameran-otomotif-klasik-semarang",
        title: "Pameran Otomotif Klasik",
        category: "pameran",
        organizer_id: ORG_1,
        start_date: "2027-02-01",
        end_date: "2027-02-03",
        time_label: "09:00 - 21:00 WIB",
        venue: "Gedung Serbaguna Semarang",
        address: "Jl. Pemuda, Semarang",
        city: "Semarang",
        description: "Pameran kendaraan klasik koleksi komunitas dengan kontes modifikasi dan bazar suku cadang.",
        poster_from: "#7f1d1d",
        poster_to: "#334155",
        poster_image: "https://assets.loket.com/images/ss/1796106636_1iAUaF.jpg",
        banner_image: "https://assets.loket.com/images/ss/1796106635_zkdVwf.jpg",
        status: "published",
        featured: false,
        trending: false,
        sponsors: &["Farnovix Partner"],
        tickets: &[
            SeedTicket { id: tc_uuid(9, 1), name: "Umum", price: 35_000, quota: 5000, sold: 1870, perks: &[] },
            SeedTicket { id: tc_uuid(9, 2), name: "Keluarga", price: 90_000, quota: 800, sold: 220, perks: &["Akses 4 orang"] },
        ],
    },
    SeedEvent {
        id: ev_uuid(10),
        slug: "konser-akustik-kota-tua",
        title: "Konser Akustik Kota Tua",
        category: "musik",
        organizer_id: ORG_1,
        start_date: "2026-12-12",
        end_date: "2026-12-12",
        time_label: "17:00 - 22:00 WIB",
        venue: "Kali Besar Plaza",
        address: "Jl. Tongkol, Pinangsia, Jakarta Barat",
        city: "Jakarta",
        description: "Konser akustik sore di area Kota Tua dengan kolaborasi musisi indie dan pasar kuliner malam.",
        poster_from: "#be185d",
        poster_to: "#fb923c",
        poster_image: "https://assets.loket.com/neo/production/images/banner/20261023142705_6adb0c49d00c6.png",
        banner_image: "https://assets.loket.com/images/ss/1795683772_3fyiOT.png",
        status: "published",
        featured: false,
        trending: true,
        sponsors: &["Farnovix Partner"],
        tickets: &[
            SeedTicket { id: tc_uuid(10, 1), name: "Festival Pass", price: 180_000, quota: 400, sold: 376, perks: &["Akses seluruh panggung"] },
            SeedTicket { id: tc_uuid(10, 2), name: "Meet & Greet", price: 450_000, quota: 30, sold: 30, perks: &["Sesi foto bersama musisi"] },
        ],
    },
    SeedEvent {
        id: ev_uuid(11),
        slug: "festival-musik-kampung-surabaya",
        title: "Festival Musik Kampung",
        category: "musik",
        organizer_id: ORG_1,
        start_date: "2027-01-30",
        end_date: "2027-01-30",
        time_label: "15:00 - 23:00 WIB",
        venue: "Lapangan Karah Agung",
        address: "Karah Agung, Surabaya",
        city: "Surabaya",
        description: "Festival musik rakyat dengan penampilan band lokal, gamelan kontemporer, dan lapak UMKM.",
        poster_from: "#15803d",
        poster_to: "#eab308",
        poster_image: "https://assets.loket.com/neo/production/images/banner/20260905133216_6a9bb770a1705.jpeg",
        banner_image: "https://assets.loket.com/images/ss/1784087634_7CJxnF.jpg",
        status: "published",
        featured: false,
        trending: false,
        sponsors: &["Farnovix Partner"],
        tickets: &[
            SeedTicket { id: tc_uuid(11, 1), name: "Presale", price: 99_000, quota: 800, sold: 600, perks: &[] },
            SeedTicket { id: tc_uuid(11, 2), name: "Gerbang", price: 135_000, quota: 1000, sold: 180, perks: &[] },
        ],
    },
    SeedEvent {
        id: ev_uuid(12),
        slug: "expo-kuliner-nusantara-medan",
        title: "Expo Kuliner Nusantara",
        category: "lainnya",
        organizer_id: ORG_1,
        start_date: "2027-01-25",
        end_date: "2027-01-27",
        time_label: "10:00 - 22:00 WIB",
        venue: "Lapangan Merdeka Medan",
        address: "Kesawan, Medan Barat",
        city: "Medan",
        description: "Ekspo kuliner dari berbagai daerah dengan sesi memasak bersama chef dan kompetisi sambal.",
        poster_from: "#b45309",
        poster_to: "#78350f",
        poster_image: "https://assets.loket.com/images/ss/1795418557_MIFgh7.jpg",
        banner_image: "https://assets.loket.com/images/ss/1795418552_hjMyq8.jpg",
        status: "published",
        featured: false,
        trending: false,
        sponsors: &["Farnovix Partner"],
        tickets: &[
            SeedTicket { id: tc_uuid(12, 1), name: "Tiket Masuk", price: 15_000, quota: 4000, sold: 1200, perks: &[] },
            SeedTicket { id: tc_uuid(12, 2), name: "Paket Cicip", price: 75_000, quota: 500, sold: 80, perks: &["10 sampel menu"] },
        ],
    },
    SeedEvent {
        id: ev_uuid(13),
        slug: "talkshow-investasi-pemula-jakarta",
        title: "Keuangan Muda: Talkshow Investasi Pemula",
        category: "talkshow",
        organizer_id: ORG_1,
        start_date: "2026-12-15",
        end_date: "2026-12-15",
        time_label: "10:00 - 12:00 WIB",
        venue: "Ballroom Lantai 3, Sudirman Hub",
        address: "Jl. Jend. Sudirman, Jakarta Selatan",
        city: "Jakarta",
        description: "Talkshow praktis tentang dasar investasi, pengelolaan keuangan pribadi, dan literasi pasar modal.",
        poster_from: "#0f172a",
        poster_to: "#38bdf8",
        poster_image: "https://assets.loket.com/images/ss/1792938968_UQ4FkL.jpg",
        banner_image: "https://assets.loket.com/images/ss/1792938967_DChxri.jpg",
        status: "published",
        featured: false,
        trending: false,
        sponsors: &["Farnovix Partner"],
        tickets: &[SeedTicket { id: tc_uuid(13, 1), name: "Reguler", price: 95_000, quota: 300, sold: 212, perks: &[] }],
    },
    SeedEvent {
        id: ev_uuid(14),
        slug: "teater-anak-hutan-bercerita",
        title: "Pentas Teater Anak: Hutan Bercerita",
        category: "teater",
        organizer_id: ORG_1,
        start_date: "2026-11-22",
        end_date: "2026-11-22",
        time_label: "10:00 WIB",
        venue: "Gedung Kesenian Bekasi",
        address: "Jl. Ahmad Yani, Bekasi",
        city: "Bekasi",
        description: "Pertunjukan teater interaktif untuk anak usia 5 hingga 12 tahun tentang menjaga alam.",
        poster_from: "#65a30d",
        poster_to: "#166534",
        poster_image: "https://assets.loket.com/neo/production/images/banner/20261204161149_6b1283d52c134.jpeg",
        banner_image: "https://assets.loket.com/images/ss/1796714216_BDseaR.jpg",
        status: "completed",
        featured: false,
        trending: false,
        sponsors: &["Farnovix Partner"],
        tickets: &[SeedTicket { id: tc_uuid(14, 1), name: "Reguler", price: 50_000, quota: 300, sold: 296, perks: &[] }],
    },
    SeedEvent {
        id: ev_uuid(15),
        slug: "workshop-ux-writing-online",
        title: "Workshop UX Writing untuk Pemula",
        category: "workshop",
        organizer_id: ORG_1,
        start_date: "2027-02-06",
        end_date: "2027-02-06",
        time_label: "09:00 - 12:00 WIB",
        venue: "Online via Zoom",
        address: "Tautan dikirim setelah pembayaran",
        city: "Online",
        description: "Belajar menulis teks antarmuka yang jelas dan ramah pengguna, dengan studi kasus aplikasi nyata.",
        poster_from: "#6d28d9",
        poster_to: "#0ea5e9",
        poster_image: "https://assets.loket.com/images/ss/1793172548_tVRBP3.png",
        banner_image: "https://assets.loket.com/images/ss/1793172547_WZh70P.jpg",
        status: "published",
        featured: false,
        trending: false,
        sponsors: &["Farnovix Partner"],
        tickets: &[
            SeedTicket { id: tc_uuid(15, 1), name: "Peserta Reguler", price: 120_000, quota: 150, sold: 61, perks: &["Modul digital"] },
            SeedTicket { id: tc_uuid(15, 2), name: "Sertifikat Premium", price: 185_000, quota: 50, sold: 12, perks: &["Modul digital", "Sertifikat", "Review portofolio"] },
        ],
    },
];

pub async fn seed_if_empty(pool: &PgPool) -> anyhow::Result<()> {
    let mut tx = pool.begin().await?;

    let categories = [
        ("musik", "Musik", 1),
        ("pameran", "Pameran", 2),
        ("teater", "Teater", 3),
        ("olahraga", "Olahraga", 4),
        ("wisata", "Wisata", 5),
        ("talkshow", "Talkshow", 6),
        ("workshop", "Workshop", 7),
        ("kompetisi", "Kompetisi", 8),
        ("lainnya", "Lainnya", 9),
    ];
    for (id, label, order) in categories {
        sqlx::query(
            "INSERT INTO categories (id, label, active, sort_order)
             VALUES ($1, $2, TRUE, $3)
             ON CONFLICT (id) DO NOTHING",
        )
        .bind(id)
        .bind(label)
        .bind(order)
        .execute(&mut *tx)
        .await?;
    }

    let existing: (i64,) = sqlx::query_as("SELECT COUNT(*) FROM events")
        .fetch_one(&mut *tx)
        .await?;
    if existing.0 > 0 {
        tx.commit().await?;
        seed_storefront_if_empty(pool).await?;
        tracing::info!(events = existing.0, "event_db already seeded, skipping events");
        return Ok(());
    }

    tracing::info!("seeding event_db with 15 initial catalog events and ticket categories");
    let sale_start = NaiveDate::from_ymd_opt(2026, 9, 1).unwrap();
    let sale_end = NaiveDate::from_ymd_opt(2027, 3, 31).unwrap();
    let terms_json = serde_json::json!(DEFAULT_TERMS);

    for ev in SEED_EVENTS {
        let start = NaiveDate::parse_from_str(ev.start_date, "%Y-%m-%d")?;
        let end = NaiveDate::parse_from_str(ev.end_date, "%Y-%m-%d")?;
        let sponsors_json = serde_json::json!(ev.sponsors);

        sqlx::query(
            "INSERT INTO events
                (id, organizer_id, category_id, slug, title, description, start_date, end_date,
                 time_label, venue, address, city, poster_from, poster_to, poster_image, banner_image,
                 status, featured, trending, terms, sponsors)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
             ON CONFLICT (id) DO NOTHING",
        )
        .bind(ev.id)
        .bind(ev.organizer_id)
        .bind(ev.category)
        .bind(ev.slug)
        .bind(ev.title)
        .bind(ev.description)
        .bind(start)
        .bind(end)
        .bind(ev.time_label)
        .bind(ev.venue)
        .bind(ev.address)
        .bind(ev.city)
        .bind(ev.poster_from)
        .bind(ev.poster_to)
        .bind(ev.poster_image)
        .bind(ev.banner_image)
        .bind(ev.status)
        .bind(ev.featured)
        .bind(ev.trending)
        .bind(&terms_json)
        .bind(&sponsors_json)
        .execute(&mut *tx)
        .await?;

        for tc in ev.tickets {
            let perks_json = serde_json::json!(tc.perks);
            sqlx::query(
                "INSERT INTO ticket_categories
                    (id, event_id, name, price, quota, sold, sale_start, sale_end, active, perks)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,$9)
                 ON CONFLICT (id) DO NOTHING",
            )
            .bind(tc.id)
            .bind(ev.id)
            .bind(tc.name)
            .bind(tc.price)
            .bind(tc.quota)
            .bind(tc.sold)
            .bind(sale_start)
            .bind(sale_end)
            .bind(&perks_json)
            .execute(&mut *tx)
            .await?;

            // Enqueue outbox event so booking-service local quota replica syncs automatically.
            let sync = TicketQuotaSyncPayload {
                ticket_category_id: tc.id,
                event_id: ev.id,
                organizer_id: ev.organizer_id,
                ticket_name: tc.name.to_string(),
                unit_price: tc.price,
                quota: tc.quota,
                sold: tc.sold,
                active: ev.status != "completed",
            };
            outbox::enqueue(&mut *tx, routing::TICKET_QUOTA_SYNCED, &serde_json::to_value(sync)?).await?;
        }
    }

    tx.commit().await?;
    seed_storefront_if_empty(pool).await?;
    tracing::info!("event_db seeding completed");
    Ok(())
}

const fn sf_uuid(section_code: u128, idx: u128) -> Uuid {
    Uuid::from_u128(0x00000000_0000_4000_9000_000000000000 | (section_code * 100 + idx))
}

struct SeedStorefront {
    id: Uuid,
    section: &'static str,
    title: &'static str,
    subtitle: &'static str,
    image_url: &'static str,
    mobile_url: Option<&'static str>,
    link_url: &'static str,
    meta_json: &'static str,
    sort_order: i32,
}

const SEED_STOREFRONT: &[SeedStorefront] = &[
    // 1. Promo Banners (section_code = 1)
    SeedStorefront {
        id: sf_uuid(1, 1),
        section: "promo_banner",
        title: "Pesta Diskon Akhir Tahun",
        subtitle: "Promo",
        image_url: "https://assets.loket.com/images/ss/ss/section/1796106767_sIyuaR.jpg",
        mobile_url: Some("https://assets.loket.com/images/ss/ss/section/1796106766_lCRepR.jpg"),
        link_url: "/explore",
        meta_json: "{}",
        sort_order: 1,
    },
    SeedStorefront {
        id: sf_uuid(1, 2),
        section: "promo_banner",
        title: "Spotlight Promosi Event",
        subtitle: "Creator",
        image_url: "https://assets.loket.com/images/ss/ss/section/1782980458_qS9qcd.jpg",
        mobile_url: Some("https://assets.loket.com/images/ss/ss/section/1782980457_68P1nc.jpg"),
        link_url: "/organizer/create-event",
        meta_json: "{}",
        sort_order: 2,
    },
    SeedStorefront {
        id: sf_uuid(1, 3),
        section: "promo_banner",
        title: "Promo Akhir Tahun Pasti Bisa",
        subtitle: "Promo",
        image_url: "https://assets.loket.com/images/ss/ss/section/1796619984_QS597X.jpg",
        mobile_url: Some("https://assets.loket.com/images/ss/ss/section/1796619984_ittLD7.jpg"),
        link_url: "/explore",
        meta_json: "{}",
        sort_order: 3,
    },
    SeedStorefront {
        id: sf_uuid(1, 4),
        section: "promo_banner",
        title: "Buat Event Bersama Creator",
        subtitle: "Creator",
        image_url: "https://assets.loket.com/images/ss/ss/section/1779252844_7QpLRz.jpg",
        mobile_url: Some("https://assets.loket.com/images/ss/ss/section/1779252844_XKgkJb.jpg"),
        link_url: "/organizer/create-event",
        meta_json: "{}",
        sort_order: 4,
    },
    SeedStorefront {
        id: sf_uuid(1, 5),
        section: "promo_banner",
        title: "Program Spesial Pengguna",
        subtitle: "Promo",
        image_url: "https://assets.loket.com/images/ss/ss/section/1795414188_UEKWzx.jpg",
        mobile_url: Some("https://assets.loket.com/images/ss/ss/section/1795414187_IwEntU.jpg"),
        link_url: "/explore",
        meta_json: "{}",
        sort_order: 5,
    },
    // 2. Farnovix Screen Movies (section_code = 2)
    SeedStorefront {
        id: sf_uuid(2, 1),
        section: "screen_movie",
        title: "The Hunger Games: Sunrise on the Reaping",
        subtitle: "Bioskop",
        image_url: "https://assets.loket.com/images/ss/ss/section/1795147982_9EDn2m.jpg",
        mobile_url: None,
        link_url: "/explore",
        meta_json: r##"{"from":"#312e81","to":"#0f172a"}"##,
        sort_order: 1,
    },
    SeedStorefront {
        id: sf_uuid(2, 2),
        section: "screen_movie",
        title: "People Pleaser: Si Paling Gak Enakan",
        subtitle: "Bioskop",
        image_url: "https://assets.loket.com/images/ss/ss/section/1795148397_h3F9R5.jpg",
        mobile_url: None,
        link_url: "/explore",
        meta_json: r##"{"from":"#be185d","to":"#4c0519"}"##,
        sort_order: 2,
    },
    SeedStorefront {
        id: sf_uuid(2, 3),
        section: "screen_movie",
        title: "Hamka Awal Mula Vol. 3",
        subtitle: "Bioskop",
        image_url: "https://assets.loket.com/images/ss/ss/section/1795148434_jrFep2.jpg",
        mobile_url: None,
        link_url: "/explore",
        meta_json: r##"{"from":"#1e3a8a","to":"#0f172a"}"##,
        sort_order: 3,
    },
    SeedStorefront {
        id: sf_uuid(2, 4),
        section: "screen_movie",
        title: "Gak Ada Matinya",
        subtitle: "Bioskop",
        image_url: "https://assets.loket.com/images/ss/ss/section/1794209264_JdTyKT.jpg",
        mobile_url: None,
        link_url: "/explore",
        meta_json: r##"{"from":"#1e293b","to":"#0f172a"}"##,
        sort_order: 4,
    },
    // 3. Featured Cities (section_code = 3)
    SeedStorefront {
        id: sf_uuid(3, 1),
        section: "featured_city",
        title: "DKI Jakarta",
        subtitle: "Jakarta",
        image_url: "https://assets.loket.com/images/ss/ss/section/city/1776240999_Pz9rT1.png",
        mobile_url: None,
        link_url: "/explore?city=Jakarta",
        meta_json: r##"{"bar":"linear-gradient(270deg, #FC9875 0%, #FC9F84 25%, #FDA992 50%, #FDB49F 75%, #FEE0D7 100%)"}"##,
        sort_order: 1,
    },
    SeedStorefront {
        id: sf_uuid(3, 2),
        section: "featured_city",
        title: "Kota Denpasar",
        subtitle: "Denpasar",
        image_url: "https://assets.loket.com/images/ss/ss/section/city/1776304860_txrWfW.png",
        mobile_url: None,
        link_url: "/explore?city=Denpasar",
        meta_json: r##"{"bar":"linear-gradient(270deg, #7CD3DA 0%, #8AD3DB 25%, #97D4DC 50%, #A4D5DD 75%, #D2EBEE 100%)"}"##,
        sort_order: 2,
    },
    SeedStorefront {
        id: sf_uuid(3, 3),
        section: "featured_city",
        title: "Bandung",
        subtitle: "Bandung",
        image_url: "https://assets.loket.com/images/ss/ss/section/city/1776304861_YgMftl.png",
        mobile_url: None,
        link_url: "/explore?city=Bandung",
        meta_json: r##"{"bar":"linear-gradient(270deg, #7CA2FC 0%, #85A9FC 25%, #8EB0FD 50%, #9AB9FD 75%, #C3D6FE 100%)"}"##,
        sort_order: 3,
    },
    SeedStorefront {
        id: sf_uuid(3, 4),
        section: "featured_city",
        title: "Kota Surabaya",
        subtitle: "Surabaya",
        image_url: "https://assets.loket.com/images/ss/ss/section/city/1776304861_X5V2qS.png",
        mobile_url: None,
        link_url: "/explore?city=Surabaya",
        meta_json: r##"{"bar":"linear-gradient(270deg, #76B795 0%, #85B99C 25%, #93BDA6 50%, #A1C4B2 75%, #CDE0D6 100%)"}"##,
        sort_order: 4,
    },
    SeedStorefront {
        id: sf_uuid(3, 5),
        section: "featured_city",
        title: "Kuala Lumpur",
        subtitle: "Kuala Lumpur",
        image_url: "https://assets.loket.com/images/ss/ss/section/city/1777539618_wUG9mb.png",
        mobile_url: None,
        link_url: "/explore?city=Kuala%20Lumpur",
        meta_json: r##"{"bar":"linear-gradient(270deg, #FC7878 0%, #FC8182 25%, #FC8B8B 50%, #FD9897 75%, #FEC4C3 100%)"}"##,
        sort_order: 5,
    },
    // 4. Footer Payment Method Logos (section_code = 4)
    SeedStorefront { id: sf_uuid(4, 1),  section: "payment_method", title: "QRIS",         subtitle: "qris",      image_url: "https://assets.loket.com/images/ss/payment-info/1776244117_Vo5PZ2.png", mobile_url: None, link_url: "/explore", meta_json: "{}", sort_order: 1 },
    SeedStorefront { id: sf_uuid(4, 2),  section: "payment_method", title: "BCA",          subtitle: "bca",       image_url: "https://assets.loket.com/images/ss/payment-info/1776244240_BUnroR.png", mobile_url: None, link_url: "/explore", meta_json: "{}", sort_order: 2 },
    SeedStorefront { id: sf_uuid(4, 3),  section: "payment_method", title: "Mandiri",      subtitle: "mandiri",   image_url: "https://assets.loket.com/images/ss/payment-info/1776244259_he5N8W.png", mobile_url: None, link_url: "/explore", meta_json: "{}", sort_order: 3 },
    SeedStorefront { id: sf_uuid(4, 4),  section: "payment_method", title: "BRI",          subtitle: "bri",       image_url: "https://assets.loket.com/images/ss/payment-info/1776244275_bSFSc4.png", mobile_url: None, link_url: "/explore", meta_json: "{}", sort_order: 4 },
    SeedStorefront { id: sf_uuid(4, 5),  section: "payment_method", title: "BNI",          subtitle: "bni",       image_url: "https://assets.loket.com/images/ss/payment-info/1776244288_VcpUe7.png", mobile_url: None, link_url: "/explore", meta_json: "{}", sort_order: 5 },
    SeedStorefront { id: sf_uuid(4, 6),  section: "payment_method", title: "BTN",          subtitle: "btn",       image_url: "https://assets.loket.com/images/ss/payment-info/1776244339_cIpOOC.png", mobile_url: None, link_url: "/explore", meta_json: "{}", sort_order: 6 },
    SeedStorefront { id: sf_uuid(4, 7),  section: "payment_method", title: "BSI",          subtitle: "bsi",       image_url: "https://assets.loket.com/images/ss/payment-info/1776244360_3tQfmK.png", mobile_url: None, link_url: "/explore", meta_json: "{}", sort_order: 7 },
    SeedStorefront { id: sf_uuid(4, 8),  section: "payment_method", title: "Permata Bank", subtitle: "permata",   image_url: "https://assets.loket.com/images/ss/payment-info/1776244374_B5b4MH.png", mobile_url: None, link_url: "/explore", meta_json: "{}", sort_order: 8 },
    SeedStorefront { id: sf_uuid(4, 9),  section: "payment_method", title: "Visa",         subtitle: "visa",      image_url: "https://assets.loket.com/images/ss/payment-info/1776244391_4rc3Yn.png", mobile_url: None, link_url: "/explore", meta_json: "{}", sort_order: 9 },
    SeedStorefront { id: sf_uuid(4, 10), section: "payment_method", title: "Mastercard",   subtitle: "mastercard",image_url: "https://assets.loket.com/images/ss/payment-info/1776244401_Q19HEQ.png", mobile_url: None, link_url: "/explore", meta_json: "{}", sort_order: 10 },
    SeedStorefront { id: sf_uuid(4, 11), section: "payment_method", title: "ShopeePay",    subtitle: "shopeepay", image_url: "https://assets.loket.com/images/ss/payment-info/1776244421_TxsWmC.png", mobile_url: None, link_url: "/explore", meta_json: "{}", sort_order: 11 },
    SeedStorefront { id: sf_uuid(4, 12), section: "payment_method", title: "GoPay",        subtitle: "gopay",     image_url: "https://assets.loket.com/images/ss/payment-info/1776244441_6MedgT.png", mobile_url: None, link_url: "/explore", meta_json: "{}", sort_order: 12 },
    SeedStorefront { id: sf_uuid(4, 13), section: "payment_method", title: "Indodana",     subtitle: "indodana",  image_url: "https://assets.loket.com/images/ss/payment-info/1776303171_U9CwKh.png", mobile_url: None, link_url: "/explore", meta_json: "{}", sort_order: 13 },
    SeedStorefront { id: sf_uuid(4, 14), section: "payment_method", title: "senangPay",    subtitle: "senangpay", image_url: "https://assets.loket.com/images/ss/payment-info/1776244499_JohgNg.png", mobile_url: None, link_url: "/explore", meta_json: "{}", sort_order: 14 },
    SeedStorefront { id: sf_uuid(4, 15), section: "payment_method", title: "Indomaret",    subtitle: "indomaret", image_url: "https://assets.loket.com/images/ss/payment-info/1776244514_0uO16W.png", mobile_url: None, link_url: "/explore", meta_json: "{}", sort_order: 15 },
    SeedStorefront { id: sf_uuid(4, 16), section: "payment_method", title: "Alfamart",     subtitle: "alfamart",  image_url: "https://assets.loket.com/images/ss/payment-info/1776244525_mQXGGO.png", mobile_url: None, link_url: "/explore", meta_json: "{}", sort_order: 16 },
];

pub async fn seed_storefront_if_empty(pool: &PgPool) -> anyhow::Result<()> {
    // Check per-section so pre-seeded creator_insight / creator_testimonial rows
    // from migration 0004 never block promo_banner, screen_movie, featured_city,
    // or payment_method from being seeded.
    let sections = ["promo_banner", "screen_movie", "featured_city", "payment_method"];
    let mut inserted_sections = 0usize;

    for section in sections {
        let existing: (i64,) = sqlx::query_as(
            "SELECT COUNT(*) FROM storefront_assets WHERE section = $1",
        )
        .bind(section)
        .fetch_one(pool)
        .await?;
        if existing.0 > 0 {
            continue;
        }

        for item in SEED_STOREFRONT.iter().filter(|i| i.section == section) {
            let meta: serde_json::Value = serde_json::from_str(item.meta_json)?;
            sqlx::query(
                "INSERT INTO storefront_assets
                    (id, section, title, subtitle, image_url, mobile_url, link_url, meta, sort_order, active)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE)
                 ON CONFLICT (id) DO NOTHING",
            )
            .bind(item.id)
            .bind(item.section)
            .bind(item.title)
            .bind(item.subtitle)
            .bind(item.image_url)
            .bind(item.mobile_url)
            .bind(item.link_url)
            .bind(&meta)
            .bind(item.sort_order)
            .execute(pool)
            .await?;
        }
        inserted_sections += 1;
    }

    if inserted_sections > 0 {
        tracing::info!(inserted_sections, "seeded missing event_db.storefront_assets sections");
    }
    Ok(())
}
