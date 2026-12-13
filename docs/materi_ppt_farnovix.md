# Materi Presentasi PPT — FARNOVIX
**Tugas Mata Kuliah: Aplikasi Berbasis Service (Microservices Architecture)**

> **Catatan Penggunaan:** Dokumen ini disusun **slide-per-slide** (17 Slide) lengkap dengan poin isi layar, diagram visual (Mermaid), **bagian Wireframe UI (Slide 11–13) beserta referensi file vektor `.svg` siap tempel**, tabel siap salin ke Canva / PowerPoint / Google Slides, serta **Catatan Pembicara (*Speaker Notes*)**. Bagian **Hasil Pengujian sengaja belum diisi** karena eksperimen belum dijalankan; yang disajikan adalah rancangan skenario, parameter ukur, dan kerangka evaluasi **ISO/IEC 25010:2023**.

---

## SLIDE 1 — Cover / Judul Presentasi
- **Judul Utama:**
  **FARNOVIX: Arsitektur *Microservices* Berbasis Rust dengan *Redis Distributed Locking* pada Platform *Ticketing Event***
- **Subjudul:**
  Perancangan Sistem, Dekomposisi Layanan, Mekanisme Anti-*Overselling*, & Rancangan Evaluasi Berbasis **ISO/IEC 25010:2023**
- **Identitas Penyaji:**
  - **Muhamad Faridzqi Suryadi**
  - **Novianti Ramadhani**
  - Program Studi Teknik Informatika — Fakultas Teknik dan Ilmu Komputer
  - Universitas Nahdlatul Ulama Indonesia
- **Domain Live Demo:** `https://farnovix.web.id`

> **Speaker Notes:**
> *"Selamat pagi/siang Bapak/Ibu Dosen dan teman-teman. Hari ini kami mempresentasikan FARNOVIX, sebuah platform ticketing event berbasis arsitektur microservices modern menggunakan bahasa pemrograman Rust, Redis Distributed Locking, dan RabbitMQ yang telah kami bangun dan deploy secara live."*

---

## SLIDE 2 — Apa Itu FARNOVIX?
### Gambaran Singkat Aplikasi Web
**FARNOVIX** adalah platform pemesanan dan manajemen tiket *event* (*end-to-end event ticketing*) yang melayani seluruh siklus acara — mulai dari penemuan *event*, pemesanan tiket berkonkurensi tinggi, pembayaran *online*, penerbitan *e-ticket* QR kriptografis, hingga *check-in* di pintu masuk venue.

### 5 Aktor / Peran dalam Sistem
| Aktor | Fungsi Utama |
| :--- | :--- |
| **1. Guest (Pengunjung)** | Jelajah *event*, detail acara, *Guest Checkout* tanpa login, cari pesanan dengan kode order. |
| **2. Customer (Pembeli)** | Daftar (Email OTP) / Login (Google OAuth), pesan tiket, bayar via Midtrans Snap, kelola *E-Ticket* QR, ajukan *refund*. |
| **3. Event Organizer** | Buat & publikasikan *event*, atur kategori tiket & kuota, buat *voucher*, pantau penjualan, kelola staff & tarik saldo (*withdraw*). |
| **4. Venue Staff** | Scan QR *E-Ticket* peserta di pintu masuk secara *real-time* (validasi atomik anti duplikasi masuk) & lihat riwayat *check-in*. |
| **5. Platform Admin** | Moderasi pengguna/organizer/*event*, kelola kategori, storefront, blog, *refund*, *withdrawal*, *audit log*, serta **Konsol Arsitektur Live (`/arct`)**. |

> **Speaker Notes:**
> *"FARNOVIX bukan sekadar demo backend kosong, tetapi platform ticketing utuh dengan 5 aktor berbeda — mulai dari pengunjung tamu, pembeli tiket, penyelenggara acara, staf scanner di venue, hingga admin yang memiliki konsol observabilitas 2D/3D real-time."*

---

## SLIDE 3 — Latar Belakang & Permasalahan Utama
### Mengapa Sistem *Ticketing Event* Menantang?
1. ***Race Condition* & *Overselling* Saat *Ticket War***
   - Saat konser/event populer dibuka, ratusan hingga ribuan pengguna menekan tombol pesan di detik yang sama.
   - Tanpa penguncian terdistribusi (*distributed lock*), dua transaksi bisa membaca sisa kuota yang sama (`remaining = 1`) dan sama-sama berhasil -> **kuota minus (*overselling*)**.
2. ***Single Point of Failure* pada Arsitektur Monolitik**
   - Pada sistem monolitik, semua fitur (auth, katalog, booking, payment, tiket, notifikasi) terikat dalam 1 aplikasi & 1 database.
   - Jika modul notifikasi atau laporan padat/crash, seluruh website ikut lumpuh (*cascading failure*).
3. ***Tail Latency* & Boros Memori pada Runtime *Garbage Collector***
   - Layanan backend berbasis *Garbage Collector* (seperti JVM/Node/Go) berisiko mengalami jeda *GC pause* (lonjakan latensi *p99*) dan jejak RAM tinggi saat beban lonjakan tiba-tiba.
4. **Ketidakkonsistenan Pasca Pembayaran**
   - Jika pembayaran sudah lunas di Midtrans tetapi layanan penerbit tiket/email sedang bermasalah, tiket berisiko gagal terbit bila komunikasi dilakukan secara sinkron kaku.

> **Speaker Notes:**
> *"Ada empat masalah utama yang menjadi dasar perancangan FARNOVIX: pertama race condition dan overselling saat ticket war, kedua cascading failure di monolit, ketiga konsumsi RAM dan tail latency pada runtime GC, serta keempat risiko kehilangan proses cetak tiket saat layanan hilir terganggu."*

---

## SLIDE 4 — Solusi & Standar Evaluasi Penelitian
### Pendekatan Solusi Arsitektur
| Masalah | Solusi di FARNOVIX |
| :--- | :--- |
| *Cascading failure* & ketergantungan modul | **Microservices (1 API Gateway + 6 Layanan Rust)** + **Database-per-Service** (6 DB PostgreSQL terisolasi) |
| *Race condition* & *overselling* | **Redis Distributed Locking (`SET NX PX` + TTL + Atomic Lua Release)** + *Idempotency-Key* |
| *Tail latency* & boros RAM | **Rust (Axum + Tokio + SQLx)** — kompilasi native tanpa *Garbage Collector* |
| Kehilangan proses pasca bayar | **RabbitMQ (AMQP Durable Queue) + Transactional Outbox Pattern** |

### Standar Kualitas Acuan: **ISO/IEC 25010:2023**
Penelitian berfokus mengevaluasi **3 Karakteristik Utama** (6 Sub-karakteristik):
1. ***Performance Efficiency*** (*Time Behaviour*, *Capacity*, *Resource Utilization*)
2. ***Functional Suitability*** (*Functional Correctness*)
3. ***Reliability*** (*Fault Tolerance*, *Recoverability*)

---

## SLIDE 5 — Technology Stack Lengkap
### Rincian Stack & Alasan Teknis
| Lapisan | Teknologi | Peran & Alasan Pemilihan |
| :--- | :--- | :--- |
| **Frontend SPA** | **React 18, TypeScript, Vite, Tailwind CSS, Zustand, Framer Motion, Three.js** | Antarmuka cepat responsif; Zustand cache state; Three.js & SVG untuk visualisasi arsitektur 2D/3D interaktif (`/arct`). |
| **Edge & Proxy** | **Cloudflare (DNS, WAF, TLS 1.3) + Nginx** | Proteksi DDoS/SSL Full (Strict), serving static SPA cepat, dan reverse proxy `/api/v1/*` ke API Gateway. |
| **Backend Services** | **Rust (`Axum`, `Tokio`, `SQLx`, `Tower`)** | Performa tinggi, *memory-safe* tanpa *Garbage Collector*, ukuran binary kecil, konsumsi RAM rendah per layanan. |
| **Database Layer** | **PostgreSQL 18 (6 Database Terisolasi)** | Pola *Database-per-Service* dengan migrasi SQLx otomatis dan *ACID transaction* per domain layanan. |
| **Lock & Cache** | **Redis 7** | *Distributed Mutex Lock* berbasis TTL (`SET NX PX`) untuk antrean kuota tiket anti-*overselling*. |
| **Message Broker** | **RabbitMQ (AMQP)** | Komunikasi asinkron *event-driven* (`farnovix.events`) dengan *Transactional Outbox* agar *0 message loss*. |
| **Integrasi Inti** | **Midtrans Snap, Resend Email, Google OAuth 2.0, Cloudflare Turnstile** | Pembayaran QRIS/VA/E-Wallet (webhook SHA-512), Email OTP 6 digit, Login Google, & proteksi anti-bot otomatis. |
| **DevOps & VPS** | **Ubuntu VPS, `systemd` (`farnovix@<svc>`), GitHub Actions** | 7 layanan independen yang bisa start/stop/restart satuan tanpa mematikan layanan lain; build binary otomatis di CI. |

---

## SLIDE 6 — Arsitektur Sistem 5 Lapisan (Topologi `/arct`)
### Diagram Arsitektur Keseluruhan
```mermaid
flowchart LR
    subgraph L1["01 · Client"]
        C["Web Client\n(React 18 + Vite)"]
    end

    subgraph L2["02 · Edge Proxy"]
        E["Cloudflare WAF + Nginx\n(HTTPS :443)"]
    end

    subgraph L3["03 · Gateway Hub"]
        GW["API Gateway\n(Rust Axum :8080)\nJWT Edge · Fault Isolation · /arct SSE"]
    end

    subgraph L4["04 · 6 Independent Rust Microservices"]
        S1["user-service :8081"]
        S2["event-service :8082"]
        S3["booking-service :8083"]
        S4["payment-service :8084"]
        S5["ticket-service :8085"]
        S6["notification-service :8086"]
    end

    subgraph L5["05 · Data, Broker & External APIs"]
        PG[("PostgreSQL 18\n(6 Isolated DBs)")]
        RD[("Redis 7\nDistributed Lock")]
        RMQ[["RabbitMQ\nOutbox Broker"]]
        MT["Midtrans Snap\n(SHA-512)"]
        RS["Resend API\n(Email OTP)"]
        GC["Google OAuth &\nCF Turnstile"]
    end

    C --> E --> GW
    GW --> S1 & S2 & S3 & S4 & S5 & S6

    S1 --> PG
    S1 --> GC
    S1 -.-> RS
    S2 --> PG
    S3 --> RD
    S3 --> PG
    S4 --> MT
    S4 --> PG
    S4 --> RMQ
    RMQ -.-> S3 & S5 & S6
    S5 --> PG
    S6 --> PG
    S6 --> RS
    S6 -.-> GC
```

> **Speaker Notes:**
> *"Arsitektur FARNOVIX dibagi menjadi 5 lapisan yang juga bisa dilihat langsung secara interaktif di konsol `/arct`. Semua request melewati Cloudflare dan Nginx, masuk ke satu pintu API Gateway yang melakukan verifikasi JWT secara stateless tanpa memanggil database, lalu diteruskan ke 6 layanan Rust yang masing-masing punya database sendiri."*

---

## SLIDE 7 — Dekomposisi Layanan (*Database-per-Service*)
| Layanan | Port | Database Terisolasi | Tanggung Jawab Inti | Komunikasi |
| :--- | :---: | :--- | :--- | :--- |
| **`api-gateway`** | `:8080` | *(Stateless)* | Reverse proxy, verifikasi JWT *edge*, batas konkurensi, isolasi error `503`, telemetri `/proc` & SSE `/arct`. | REST masuk / keluar |
| **`user-service`** | `:8081` | `farnovix_user_db` | Register + Email OTP, Login, Google OAuth 2.0, Turnstile verify, RBAC (4 role), Organizer, Staff, Audit Log. | REST (Sync) |
| **`event-service`** | `:8082` | `farnovix_event_db` | Katalog *event*, kategori tiket, pencarian, upload media, storefront CMS, & blog. | REST (Sync) |
| **`booking-service`** | `:8083` | `farnovix_booking_db` | Reservasi kuota atomik (**Redis Lock**), *hold* 10 menit, *voucher*, tanda tangan HMAC harga, cancel & lepas kuota. | REST + Consumer RMQ |
| **`payment-service`** | `:8084` | `farnovix_payment_db` | Transaksi **Midtrans Snap** (live & *mock*), verifikasi webhook **SHA-512**, **Transactional Outbox**, wallet & refund. | REST + Publisher RMQ |
| **`ticket-service`** | `:8085` | `farnovix_ticket_db` | Terbitkan *E-Ticket* QR **HMAC-SHA256**, tiket undangan, & validasi scan *check-in* atomik di gate. | REST + Consumer RMQ |
| **`notification-service`** | `:8086` | `farnovix_notification_db` | Pengiriman notifikasi email transaksional (Resend) & form kontak terproteksi Turnstile. | REST + Consumer RMQ |

### Keunggulan *Database-per-Service*
- **Zero Table Coupling:** Perubahan skema di `event_db` tidak merusak `booking_db`.
- **Fault Isolation:** Jika `notification-service` atau `ticket-service` dimatikan, proses login, jelajah event, dan checkout tetap berjalan normal (`200 OK`); hanya fitur layanan yang mati yang mengembalikan `503 Service Unavailable` secara terisolasi.

---

## SLIDE 8 — Mekanisme Anti-*Overselling*: Redis Distributed Locking
### Bagaimana FARNOVIX Mencegah *Race Condition* Saat *Ticket War*?
```mermaid
sequenceDiagram
    autonumber
    participant U as Pembeli (Banyak VU Konkuren)
    participant GW as API Gateway (:8080)
    participant BK as booking-service (:8083)
    participant RD as Redis 7 (:6379)
    participant DB as booking_db (PostgreSQL)

    U->>GW: POST /api/v1/bookings (Idempotency-Key)
    GW->>BK: Teruskan permintaan reservasi
    BK->>RD: SET lock:quota:<category_id> <token> NX PX 5000
    alt Lock Didapat
        RD-->>BK: OK (Mutex Terkunci)
        BK->>DB: Cek remaining >= qty & UPDATE reserved += qty (10m Hold)
        DB-->>BK: Order Pending + HMAC Price Signature
        BK->>RD: Atomic Lua Script Release (hapus lock hanya jika token cocok)
        BK-->>U: 201 Created (orderCode + expiresAt)
    else Lock Sedang Dipakai Request Lain
        RD-->>BK: NIL (Retry backoff terkontrol)
    end
```

### 4 Lapisan Proteksi Kuota
1. **Redis Distributed Lock (`SET NX PX` + TTL 5 detik):** Menjamin hanya 1 permintaan yang mengubah kuota kategori tiket pada satu waktu; TTL mencegah *deadlock* bila proses tiba-tiba crash.
2. **Atomic Lua Release:** Lock hanya bisa dilepas oleh pemilik token yang sah.
3. **Database `CHECK` Constraint + `Idempotency-Key`:** Jaring pengaman level SQL agar kuota tidak pernah negatif dan klik ganda tidak membuat order duplikat.
4. **Auto-Hold & Cancel Release:** Jika pembeli membatalkan pesanan (`POST /bookings/:code/cancel`) atau melewati batas 10 menit, kuota `reserved` otomatis dikembalikan ke stok tersedia.

---

## SLIDE 9 — Komunikasi *Event-Driven*: RabbitMQ & *Transactional Outbox*
### Alur Pasca Pembayaran Lunas (Asinkron & Tanpa Kehilangan Pesan)
```mermaid
sequenceDiagram
    autonumber
    participant MT as Midtrans Snap
    participant GW as API Gateway
    participant PM as payment-service
    participant PDB as payment_db
    participant RMQ as RabbitMQ (farnovix.events)
    participant BK as booking-service
    participant TK as ticket-service
    participant NF as notification-service

    MT->>GW: POST /payments/webhook/midtrans (SHA-512)
    GW->>PM: Teruskan Webhook
    PM->>PM: Verifikasi Signature SHA-512 (constant-time)
    PM->>PDB: 1 Transaksi ACID: Mark PAID + Insert outbox_events
    Note over PM,RMQ: Outbox Relay Worker berjalan di background
    PM->>RMQ: Publish event: payment.completed (Durable)
    par Fan-Out Asinkron (Loosely Coupled)
        RMQ-->>BK: Konfirmasi Booking -> PAID (hold -> sold)
    and
        RMQ-->>TK: Generate E-Ticket QR bertanda tangan HMAC-SHA256
    and
        RMQ-->>NF: Kirim email konfirmasi / e-ticket via Resend
    end
```

### Mengapa *Transactional Outbox* Penting?
- **Masalah Dual-Write:** Jika `payment-service` langsung mengirim ke RabbitMQ tanpa *outbox*, dan RabbitMQ/jaringan putus sesaat setelah DB commit, event pembayaran lunas akan hilang selamanya.
- **Solusi Outbox:** Status `PAID` dan baris `outbox_events` ditulis dalam **1 transaksi database yang sama**; *relay worker* akan terus mencoba ulang hingga pesan benar-benar diterima oleh RabbitMQ (**at-least-once delivery** + konsumen *idempotent*).

---

## SLIDE 10 — Keamanan Berlapis (*Defense-in-Depth*)
| Titik Serangan / Kebutuhan | Mekanisme Pengamanan di FARNOVIX |
| :--- | :--- |
| **Autentikasi & Otorisasi** | **Stateless JWT (HS256)** diverifikasi di *API Gateway* (0ms query DB) + RBAC 4 role (`customer`, `organizer`, `staff`, `admin`). |
| **Penyimpanan Password** | **Argon2id** (tahan serangan *brute-force* GPU). |
| **Verifikasi Akun Baru** | **6-Digit Email OTP** (hash SHA-256, masa berlaku 5 menit, maks 5 percobaan, cooldown resend 60 detik) dikirim via **Resend API** (SPF/DKIM `farnovix.web.id`). |
| **Login Cepat & Anti-Bot** | **Google OAuth 2.0** (verifikasi `id_token` resmi) + **Cloudflare Turnstile** (*Managed Auto-Check* pada register, login, & contact). |
| **Integritas Harga & Pembayaran** | **HMAC Price Signature** dari `booking-service` ke `payment-service` + verifikasi webhook **SHA-512** (*constant-time*) dari Midtrans. |
| **Keaslian E-Ticket QR** | Payload QR ditandatangani **HMAC-SHA256**, dikunci penuh selama status `pending`, dan divalidasi secara atomik (hanya bisa dipakai 1x check-in). |

---

## SLIDE 11 — Wireframe Alur Publik & Pemesanan (*Guest & Customer*)
> **Aset Gambar Siap Tempel di Slide (Hitam-Putih · Match Frontend Asli):**  
> Ambil dari folder `docs/wireframes-svg/` (atau ekspor PNG dari Figma / `docs/wireframes-svg/index.html`):  
> `01-home-page.svg` · `02-event-detail.svg` · `03-checkout-midtrans.svg` · `04-my-ticket.svg`

### Alur Navigasi Utama (*User Flow*)
```mermaid
flowchart LR
    H["01 · Home Page (/)"] --> D["02 · Event Detail (/event/:slug)"]
    D --> C["03 · Checkout 5-Step + Snap (/checkout)"]
    C --> M["04 · My Ticket & Guest Lookup (/my-ticket)"]
```

### Poin Utama yang Ditonjolkan di Slide (Layout 2x2 Grid Gambar Wireframe)
| Layar | File Wireframe | Elemen Kunci yang Sesuai Sistem |
| :--- | :--- | :--- |
| **1. Home Page (`/`)** | `01-home-page.svg` | Header asli (`Logo` · `Categories` · *wide search bar* `Search events in Surabaya` · `Partner with us` · `EN/ID` · pill `Account`), Hero Carousel, *Event Seru Untukmu*, *Lagi Trending*, *Event Minggu Ini* (video + timeline), 9 Kategori Cepat, *Jelajahi Kota*, CTA Banner bermaskot, & Footer 5 kolom. |
| **2. Event Detail (`/event/:slug`)** | `02-event-detail.svg` | Hero gelap kiri (breadcrumb + metadata) & kanan (banner tajam 400px menyambung ke kartu beli tiket + organizer), sticky tabs, accordion *Pilihan Tiket* default terbuka, & galeri. |
| **3. Checkout & Snap (`/checkout`)** | `03-checkout-midtrans.svg` | Banner *Guest Checkout*, **Stepper 5 langkah**, *Ringkasan Pesanan* + voucher, dan state **`PENDING` (Redis Lock Hold 10 Menit)** dengan Midtrans Snap *auto-open*, tombol `Buka Halaman Pembayaran`, & `Batalkan Pesanan` (lepas kuota). |
| **4. My Ticket (`/my-ticket`)** | `04-my-ticket.svg` | Highlight pesanan `PENDING` (**E-Ticket & QR terkunci** hingga lunas), 4 tab (`Aktif`, `Mendatang`, `Sudah Digunakan`, `Riwayat`), pencarian pesanan tamu (*Guest Lookup*), & modal **E-Ticket QR HMAC-SHA256** khusus status `PAID`. |

> **Speaker Notes:**
> *"Sebelum masuk ke rancangan pengujian, berikut adalah rancangan wireframe low-fidelity hitam-putih dari antarmuka FARNOVIX yang sudah diselaraskan 1-berbanding-1 dengan implementasi frontend aktual. Pada alur publik ini terlihat perjalanan pembeli mulai dari penemuan acara di Home, pemilihan kategori tiket pada Event Detail, alur checkout 5 langkah yang terhubung ke Redis Lock Hold 10 menit dan Midtrans Snap, hingga halaman My Ticket yang mengunci QR E-Ticket selama pembayaran masih pending."*

---

## SLIDE 12 — Wireframe Autentikasi (OTP) & Dashboard Operasional (*Multi-Role*)
> **Aset Gambar Siap Tempel di Slide (Hitam-Putih · Match Frontend Asli):**  
> `05-auth-email-otp.svg` · `06-organizer-studio.svg` · `07-staff-qr-scanner.svg` · `08-admin-console.svg`

### Rancangan Antarmuka 4 Peran Operasional (Layout 2x2 Grid Gambar Wireframe)
| Layar | File Wireframe | Sorotan UX & Integrasi Microservices |
| :--- | :--- | :--- |
| **5. Auth & Email OTP (`/register`, `/login`)** | `05-auth-email-otp.svg` | Header minimalis **hanya logo di tengah atas** (tanpa navbar & footer), maskot kiri, form register progresif (Email & Password muncul setelah isi nama), **Cloudflare Turnstile Auto-Check**, **Google OAuth 2.0**, panel **6-Digit Email OTP (Resend)**, & modal animasi **Akun Terverifikasi** (*auto-redirect* 1,85 detik). |
| **6. Organizer Studio (`/organizer/*`)** | `06-organizer-studio.svg` | Shell [DashboardLayout.tsx](file:///c:/Users/LENOVO/Downloads/farnovix-web-v2/frontend/src/layouts/DashboardLayout.tsx) (sidebar putih *collapsible* + topbar `[ID]` & `[Sinkron]`), tombol `+ Buat Event Baru`, 4 KPI, grafik penjualan 6 bulan, performa event, & form adaptif (**Modal di Desktop / Bottom Sheet di Mobile**). |
| **7. Staff QR Scanner (`/staff/scanner`)** | `07-staff-qr-scanner.svg` | Desain *mobile-first* (390px) untuk petugas lapangan: pemilih event tugas, kamera **WebRTC QR Scanner**, input kode manual, hasil validasi **HMAC-SHA256** atomik (`VALID` / `SUDAH DIGUNAKAN`), & 5-menu *bottom navigation*. |
| **8. Admin Console (`/admin/*`)** | `08-admin-console.svg` | Sidebar putih *collapsible* dengan pintasan **`★ Arsitektur 3D (/arct)`**, grid 6 KPI platform, blok **Live Microservices Health** (`6/6 Service Sehat` + tombol `Cek Ulang`), grafik transaksi, & daftar moderasi. |

> **Speaker Notes:**
> *"Untuk sisi operasional multi-role, halaman autentikasi dirancang fokus tanpa distraksi dengan verifikasi 6-digit Email OTP dan Cloudflare Turnstile. Sementara itu, Organizer Studio dan Admin Console berbagi tata letak dashboard responsif dengan sidebar collapsible, form Bottom Sheet di perangkat mobile, panel kesehatan 7 microservices secara langsung di Admin Overview, serta antarmuka mobile-first bagi Venue Staff untuk memindai QR E-Ticket."*

---

## SLIDE 13 — Wireframe Ruang Observabilitas Arsitektur Live (`/arct`)
> **Aset Gambar Siap Tempel di Slide (Full-Width 1 Layar Besar):**  
> `09-live-architecture-arct.svg` (lihat detail lengkap di `docs/wireframe_farnovix.md`)

### 4 Zona Utama pada Wireframe `/arct` (Khusus Admin · Fullscreen Standalone)
1. **Top Control Bar (Tanpa Sidebar/Header Dashboard):**
   - Kiri: tombol `← Kembali ke Dashboard` dan toggle **`[3D] | 2D`**.
   - Tengah: badge logo **`Farnovix`** + label `2D / 3D LIVE SYSTEM ARCHITECTURE`.
   - Kanan: toggle **`● LIVE`** (streaming SSE < 5 ms), indikator kesehatan **`7/7`**, `Orbit`, `Reset`, dan `Panel`.
2. **Panel Kiri *Collapsible* — System Telemetry & Data Layer:**
   - Metrik VPS Linux *real-time* (**CPU %, RAM GB, Storage Disk, Req/Min, Uptime**) dan status konektivitas **PostgreSQL 18 (6 DB)**, **Redis 7**, serta **RabbitMQ**.
3. **Kanvas Tengah Interaktif (2D n8n *Draggable* & 3D Three.js):**
   - Graf 15 node (`Web + Edge → API Gateway → 6 Rust Microservices → DB / Broker / External API`) dengan kabel Bezier dinamis yang mengikuti posisi *drag* node dan kontrol *auto-hide zoom* + *pinch-to-zoom* di mobile.
4. **Panel Kanan *Collapsible* (`Services | Inspector | Live`) & Simulation Dock Bawah:**
   - Tombol **`OFF / ON / Restart`** per microservice untuk demo *fault isolation* secara langsung, serta *dock* simulasi alur dengan pengatur kecepatan **`0.25x | 0.5x | 1x | 2x`**.

> **Speaker Notes:**
> *"Wireframe terakhir ini adalah rancangan halaman `/arct` yang khusus dibuat sebagai ruang kendali sekaligus alat bantu presentasi arsitektur. Tata letaknya dibuat fullscreen tanpa sidebar dashboard agar audiens bisa fokus melihat panel telemetri CPU/RAM di kiri, aliran data antar microservice di tengah, kontrol matikan/nyalakan service di kanan, serta tombol simulasi kecepatan lambat di bagian bawah."*

---

## SLIDE 14 — Rancangan Pengujian (ISO/IEC 25010:2023)
> **Status Eksperimen:** *Tahap implementasi sistem & instrumen pengujian sudah selesai; eksekusi 4 skenario pengujian kuantitatif akan dijalankan pada tahap berikutnya.*

### Matriks 4 Skenario Eksperimen & Parameter Ukur
| No | Skenario Eksperimen | Karakteristik ISO/IEC 25010:2023 | Metode / Alat Uji | Parameter yang Akan Diukur |
| :---: | :--- | :--- | :--- | :--- |
| **1** | **Progressive Load Scaling** | *Performance Efficiency* (*Time Behaviour, Capacity, Resource Utilization*) | `k6` (`01_progressive_load.js`) langsung ke origin `127.0.0.1:8080` (50 → 300 → 500 VU) | *Throughput* (req/s), Avg / *p95* / *p99* latency (ms), *Error rate* (%), CPU (%) & RAM (MB) per layanan |
| **2** | **Concurrent Ticket War** (`LOCK_MODE=none` vs `LOCK_MODE=redis`) | *Functional Suitability* (*Functional Correctness*) | `k6` (`02_ticket_war.js`) — ratusan VU berebut kuota tiket terbatas secara bersamaan | Jumlah insiden *overselling* (target: **0 tiket** dengan Redis Lock), overhead latensi lock (ms), duplikasi order |
| **3** | **Fault Injection & Recovery** | *Reliability* (*Fault Tolerance, Recoverability*) | Penghentian paksa layanan hilir (`systemctl stop farnovix@<svc>` / tombol OFF di `/arct`) saat trafik berjalan | % keberhasilan layanan lain (*fault isolation*), 0 *message loss* di RabbitMQ, & **MTTR** (*recovery time* dalam detik) |
| **4** | **TTL Lock Expiration** | *Reliability* (*Recoverability*) & *Functional Correctness* | Simulasi *lock* tidak dilepas / *timeout* & pemantauan proses layanan | Waktu pelepasan otomatis *lock* (TTL 5 detik), pembebasan *deadlock*, & pemulihan stok *hold* |

### Kerangka Tabel Hasil (Siap Diisi Setelah Pengujian)
| Metrik Evaluasi | Baseline / Tanpa Lock | FARNOVIX (Rust + Redis Lock) | Target Kualitas |
| :--- | :---: | :---: | :---: |
| *Throughput* Puncak (req/s) | *(Akan diuji)* | *(Akan diuji)* | Maksimal & stabil |
| *p95* / *p99* Latency (ms) | *(Akan diuji)* | *(Akan diuji)* | Rendah tanpa lonjakan GC |
| Rata-rata RAM per Layanan (MB) | *(Akan diuji)* | *(Akan diuji)* | Efisien (puluhan MB) |
| Insiden *Overselling* (*Ticket War*) | *(Akan diuji)* | *(Target: 0 tiket)* | 0 *overselling* |
| *Fault Isolation Success Rate* (%) | *(Akan diuji)* | *(Akan diuji)* | Layanan lain tetap `200 OK` |
| *Mean Time To Recovery* (MTTR) | *(Akan diuji)* | *(Akan diuji)* | < 5 detik |

---

## SLIDE 15 — Skenario Demo Live Interaktif (`/arct`)
### Fitur Unggulan Presentasi: Konsol Observabilitas 2D & 3D Real-Time
Kami membangun halaman khusus Admin **`/arct`** (tanpa sidebar/header agar fokus presentasi) yang terhubung langsung ke **API Gateway** melalui **Server-Sent Events (SSE)** dan telemetri Linux `/proc`:

### 4 Langkah Demo Live di Depan Penguji
1. **Tunjukkan Topologi Live (Mode 3D Three.js & Mode 2D n8n):**
   - Perlihatkan 15 node sistem, telemetri **CPU, RAM, Disk, Uptime**, serta status **PostgreSQL, Redis, RabbitMQ**, dan **7 service Rust** secara *real-time* di VPS `farnovix.web.id`.
2. **Demo Mode LIVE Antar Tab Browser (Split-Screen):**
   - Aktifkan tombol **`LIVE`** di `/arct` (kecepatan `0.5x` atau `0.25x`).
   - Buka tab baru -> lakukan **Daftar Akun + Email OTP** atau **Checkout Tiket Midtrans Snap**.
   - Tunjukkan paket cahaya mengalir **nyata** dari `Web Client → Cloudflare/Nginx → API Gateway → user-service / booking-service → Redis / PostgreSQL / Midtrans / Resend`.
3. **Demo Simulasi Alur Step-by-Step:**
   - Jalankan tombol simulasi **Webhook Bayar → RabbitMQ → E-Ticket** pada kecepatan `0.5x` untuk menjelaskan alur asinkron *Outbox* secara visual.
4. **Demo *Fault Isolation* Nyata (Matikan 1 Service Live!):**
   - Klik tombol **`OFF`** pada `notification-service` atau `payment-service` langsung dari panel kanan `/arct`.
   - Tunjukkan node berubah merah (`OFFLINE`), lalu jalankan alur atau buka halaman Event — **event & layanan lain tetap hidup 100%**, sementara hanya layanan yang mati mengembalikan `503` terisolasi! Lalu klik **`ON`** lagi untuk menunjukkan pemulihan cepat.

---

## SLIDE 16 — Deployment & DevOps Produksi (`farnovix.web.id`)
### Arsitektur Deployment VPS + CI/CD
- **Automated Build Pipeline (GitHub Actions):**
  - Setiap `git push` ke branch `main`, GitHub Actions otomatis melakukan type-check TypeScript dan mengompilasi 7 binary Rust mode `--release` (dioptimasi `opt-level = 3`, `lto = thin`, `strip = true`) lalu mengunggahnya ke GitHub Release `latest`.
- **Isolasi Layanan di VPS (`systemd` Template):**
  - Ketujuh layanan dijalankan secara independen melalui unit `farnovix@<service>.service` (`farnovix@api-gateway`, `farnovix@user-service`, dst.) dengan `Restart=always` dan kontrol manajemen lewat CLI `farnovix-menu` serta update 1 perintah `farnovix-update`.
- **Akses Publik Terproteksi:**
  - Domain `farnovix.web.id` menggunakan DNS & SSL Cloudflare -> Nginx -> Frontend static bundle & Reverse Proxy API Gateway (`127.0.0.1:8080`).

---

## SLIDE 17 — Penutup & Rencana Tahap Selanjutnya
### Ringkasan Pencapaian Saat Ini
- Sistem **FARNOVIX** (Frontend React + 1 API Gateway + 6 Microservices Rust + 6 DB PostgreSQL + Redis Lock + RabbitMQ Outbox + Integrasi Midtrans, Resend OTP, Google OAuth, Turnstile) telah selesai dibangun dan berjalan *live* di `https://farnovix.web.id`.
- Instrumen observabilitas 2D/3D *real-time* (`/arct`) dan skrip pengujian `k6` (`benchmarks/`) telah siap digunakan.

### Langkah Selanjutnya
1. Eksekusi 4 skenario eksperimen pengujian **ISO/IEC 25010:2023** pada lingkungan produksi VPS (langsung ke *origin* `127.0.0.1:8080` agar bebas *rate-limit* Cloudflare).
2. Pengolahan data kuantitatif (*throughput*, *p95/p99 latency*, CPU/RAM per layanan, perbandingan *overselling* `none` vs `redis`, *fault tolerance*, & MTTR).
3. Penyusunan laporan akhir / publikasi jurnal lengkap beserta analisis hasil eksperimen.

**Terima Kasih — Sesi Tanya Jawab & Demo Live**
