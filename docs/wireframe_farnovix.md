# Wireframe & Alur Antarmuka — Platform FARNOVIX

Dokumen ini memetakan **Sitemap**, **User Flow**, dan **Wireframe Hitam-Putih (Low-Fidelity)** seluruh halaman utama sistem **FARNOVIX** yang **100% selaras dengan implementasi frontend aktual** (`Navbar.tsx`, `Home.tsx`, `EventDetail.tsx`, `Checkout.tsx`, `MyTicket.tsx`, `AuthPages.tsx`, `DashboardLayout.tsx`, `OrganizerOverview.tsx`, `StaffScanner.tsx`, `AdminOverview.tsx`, dan `AdminArchitecturePage.tsx`).

> **File Vektor SVG Siap Import ke Figma (Drag & Drop):**  
> Seluruh 9 layar wireframe hitam-putih tersedia dalam format vektor `.svg` editable di folder `docs/wireframes-svg/` (bisa langsung **drag & drop ke kanvas Figma** atau dibuka sekaligus lewat `docs/wireframes-svg/index.html`):
> 1. `docs/wireframes-svg/01-home-page.svg`
> 2. `docs/wireframes-svg/02-event-detail.svg`
> 3. `docs/wireframes-svg/03-checkout-midtrans.svg`
> 4. `docs/wireframes-svg/04-my-ticket.svg`
> 5. `docs/wireframes-svg/05-auth-email-otp.svg`
> 6. `docs/wireframes-svg/06-organizer-studio.svg`
> 7. `docs/wireframes-svg/07-staff-qr-scanner.svg`
> 8. `docs/wireframes-svg/08-admin-console.svg`
> 9. `docs/wireframes-svg/09-live-architecture-arct.svg`

---

## 1. Sitemap & Alur Navigasi Sistem

```mermaid
flowchart TD
    HOME["/ Home"] --> EXP["/explore Jelajah Event"]
    HOME --> CAT["/categories Kategori"]
    HOME --> DET["/event/:slug Detail Event"]
    HOME --> CREATOR["/creator Partner with us"]
    HOME --> BLOG["/blog & /blog/:slug"]
    HOME --> INFO["/about · /faq · /contact · /terms · /privacy"]

    DET --> CHK["/checkout Checkout 5-Step + Midtrans Snap"]
    CHK --> MYT["/my-ticket My Ticket & Guest Lookup"]

    HOME --> LOGIN["/login Masuk"]
    HOME --> REG["/register Daftar + Email OTP"]
    LOGIN --> FORGOT["/forgot-password"]

    LOGIN -->|Role: Customer| MYT
    LOGIN -->|Role: Organizer| ORG["/organizer/* Studio Penyelenggara"]
    LOGIN -->|Role: Staff| STF["/staff/* Check-in Staff Scanner"]
    LOGIN -->|Role: Admin| ADM["/admin/* Konsol Admin"]
    ADM --> ARCT["/arct 3D/2D Live Architecture Room"]
```

---

## 2. Wireframe Halaman Publik (*Guest & Customer*)

### 2.1 Home Page (`/`) — *Sesuai `Navbar.tsx`, `Home.tsx`, & `Footer.tsx`*
```text
+================================================================================+
| [F] Farnovix  [⊞] Categories  [ Search events in Surabaya             🔍 ]     |
|                                  [👤] Partner with us   [🌐] EN v  ([AF] Account v) |
+================================================================================+
|                                                                                |
|  +--------------------------------------------------------------------------+  |
|  |  <  [ HERO BANNER CAROUSEL (Dynamic Event Slides) ]                   >  |  |
|  |                                                             ( • • • • )  |  |
|  +--------------------------------------------------------------------------+  |
|                                                                                |
|  [*] Event Seru Untukmu                                                        |
|  +-------------------+ +-------------------+ +-------------------+ +---------+ |
|  | [ Poster 16:9 ]   | | [ Poster 16:9 ]   | | [ Poster 16:9 ]   | | [Poster]| |
|  | 18 Agu · Jakarta  | | 24 Agu · Bandung  | | 02 Sep · Yogya    | | 14 Sep  | |
|  | Judul Event A     | | Judul Event B     | | Judul Event C     | | Event D | |
|  | Rp 150.000        | | Rp 95.000         | | Gratis            | | Rp 200k | |
|  +-------------------+ +-------------------+ +-------------------+ +---------+ |
|                                                                                |
|  [*] Lagi Trending                                                             |
|  +-------------------------+ +-------------------------+ +-------------------+ |
|  | [ Banner 9:4 ]          | | [ Banner 9:4 ]          | | [ Banner 9:4 ]    | |
|  | Jazz Gunung Bromo       | | Surabaya Indie Fest     | | E-Sport Arena     | |
|  | Laku keras!   Rp 350k   | | Laku keras!   Rp 125k   | | Jakarta  Rp 175k  | |
|  +-------------------------+ +-------------------------+ +-------------------+ |
|                                                                                |
|  +----------------------+   [Populer] [Segera hadir]      Lebih banyak event > |
|  |                      |   [*] Event Minggu Ini                               |
|  |     VIDEO PANEL      |   +---+ Konser Senja Nusantara 2026      [Thumb]     |
|  |   (/event_go.mp4)    |   |18 | 18 Agu · Istora Senayan, Jakarta             |
|  |     (360 x 500)      |   +---+-------------------------------------------   |
|  |                      |   +---+ Workshop Rust Microservices      [Thumb]     |
|  +----------------------+   |21 | 21 Agu · Gedung Sate, Bandung                |
|                                                                                |
|  +--------------------------------------------------------------------------+  |
|  |             [ PROMO BANNER SLIDER — Dynamic Storefront CMS ]             |  |
|  +--------------------------------------------------------------------------+  |
|                                                                                |
|  [Wisata] [Olahraga] [Lainnya] [Talkshow] [Musik] [Teater] [Pameran] [Komp] [WS]|
|                                                                                |
|  [*] Farnovix Screen  /  Konser Spesial  /  Siap Seru-seruan?  /  Lagi Hype    |
|                                                                                |
|  [*] Jelajahi Event di Kotamu                                  Lihat Semua >   |
|  +--------------+ +--------------+ +--------------+ +------------+ +---------+ |
|  | Jakarta   [X]| | Bandung   [X]| | Surabaya  [X]| | Yogya   [X]| | Bali [X]| |
|  | ↗            | | ↗            | | ↗            | | ↗          | | ↗       | |
|  +--------------+ +--------------+ +--------------+ +------------+ +---------+ |
|                                                                                |
|                                                    [ MASKOT F ] <- Peek Top    |
|  +--------------------------------------------------------------------------+  |
|  |  Punya event? Jual tiketmu di Farnovix.          [ Buat event sekarang ↗]|  |
|  |  Buat event, atur kategori tiket, pantau penjualan, & kelola staf.       |  |
|  +--------------------------------------------------------------------------+  |
|                                                                                |
+--------------------------------------------------------------------------------+
| FOOTER (5 Kolom):                                                              |
| [Farnovix + Transaksi terenkripsi] | [Tentang & Produk] | [Event Creator]      |
| [Dukungan] | [Pilihan pembayaran (Grid 6x2: QRIS/VA/EW/Card) + Ikuti kami]     |
+================================================================================+
```
> **Responsif Mobile:** Navbar hanya menampilkan Logo, ikon Search (overlay full-screen), dan Hamburger; grid event menjadi 2 kolom; panel video disembunyikan; maskot CTA memegang tepi atas banner dengan animasi *scroll-linked*.

---

### 2.2 Event Detail (`/event/:slug`) — *Sesuai `EventDetail.tsx`*
```text
+================================================================================+
| NAVBAR ASLI (Logo · Categories · Search events... · Partner · EN · Account)    |
+================================================================================+
| [===================== FULL-WIDTH BLURRED DARK HERO =========================] |
| | Beranda > Musik > Konser Senja Nusantara 2026    +-----------------------+ | |
| | Konser Senja Nusantara 2026                      |                       | | |
| | [Pin] Istora Senayan, Jakarta Pusat              |  CRISP EVENT BANNER   | | |
| | [Cal] Sabtu, 18 Agustus 2026, 18:00 - 22:30 WIB  |  (400px · Flush Bot)  | | |
| | [Cat] Musik • Pilihan • Jakarta                  |                       | | |
| [==================================================+-----------------------+=] |
+----------------------------------------------------+-----------------------+---+
| STICKY TABS: [Deskripsi] [Tiket] [Galeri] [Syarat] | VIP Early Bird x 2    |   |
| -------------------------------------------------- | Rp 500.000            |   |
| [*] Deskripsi Event                                | [   Beli Tiket  ->  ] |   |
| Paragraf deskripsi acara...                        | --------------------- |   |
| +-----------------------+------------------------+ | DISELENGGARAKAN OLEH  |   |
| | LOKASI VENUE          | INFO SINGKAT           | | (NL) Nusantara Live ✓ |   |
| | Istora Senayan        | • Kapasitas: 2.000     | | --------------------- |   |
| | Buka di Google Maps ↗ | • Terjual: 1.240       | | Bagikan: [Copy][WA][X]|   |
| +-----------------------+------------------------+ +-----------------------+   |
|                                                                                |
| [*] Pilihan Tiket (Accordion — Default Terbuka)                                |
| +------------------------------------------------+                             |
| | Farnovix Platform · 2 kategori · Mulai Rp 150k |  ^                          |
| | +--------------------------------------------+ |                             |
| | | VIP Early Bird        Rp 250.000  [-] 2 [+]| |                             |
| | +--------------------------------------------+ |                             |
| | | Regular Festival      Rp 150.000  [-] 0 [+]| |                             |
| | +--------------------------------------------+ |                             |
| +------------------------------------------------+                             |
| [*] Galeri Event (3 Foto + Lightbox) & Syarat Ketentuan                        |
+================================================================================+
```
> **Responsif Mobile:** Banner tampil *full-width* tajam tanpa blur di paling atas, diikuti baris harga + tombol `Beli Tiket`, lalu judul & metadata event.

---

### 2.3 Checkout & Midtrans Snap (`/checkout`) — *Sesuai `Checkout.tsx`*
```text
+================================================================================+
| NAVBAR ASLI                                                                    |
+================================================================================+
|  Checkout                                                                      |
|  [i] Kamu checkout sebagai tamu. Masuk untuk menyimpan tiket. [Masuk sekarang] |
+--------------------------------------------------------------------------------+
|  KIRI (2/3 Kolom)                               | KANAN (1/3 Ringkasan Sticky) |
|  +--------------------------------------------+ | +--------------------------+ |
|  | 5-STEP STEPPER:                            | | | Ringkasan Pesanan        | |
|  | [1.Pilih][2.Pembeli][3.Peserta][4.Bayar][5]| | | [Img] Konser Senja 2026  | |
|  +--------------------------------------------+ | |       2 x VIP Early Bird | |
|  +--------------------------------------------+ | | [Kode Voucher ] [Pakai]  | |
|  | 2. Data pembeli                            | | | Subtotal      Rp 500.000 | |
|  | Nama lengkap  [__________________________] | | | Biaya Layanan  Rp 15.000 | |
|  | Email         [__________________________] | | | Diskon        -Rp 25.000 | |
|  | No. WhatsApp  [__________________________] | | | ------------------------ | |
|  | [<- Kembali]                 [Lanjutkan ->]| | | Total Bayar   Rp 490.000 | |
|  +--------------------------------------------+ | | [Bayar Sekarang (Snap)->]| |
|                                                 | +--------------------------+ |
|  +--- STATE PENDING (Redis Lock Hold 10 Menit + Auto-Open Snap) -------------+ |
|  | Menunggu Pembayaran · FNX-260084 · Sisa Waktu: 09:42                      | |
|  | [   MIDTRANS SNAP POPUP (Auto-Open · QRIS / VA / E-Wallet · Close [X])  ] | |
|  | [Buka Halaman Pembayaran] [Buka di tab baru] [Batalkan Pesanan]           | |
|  +---------------------------------------------------------------------------+ |
+================================================================================+
```

---

### 2.4 My Ticket & Guest Lookup (`/my-ticket`) — *Sesuai `MyTicket.tsx`*
```text
+================================================================================+
| NAVBAR ASLI                                                                    |
+================================================================================+
|  My Ticket — Semua tiket dan riwayat pesananmu tersimpan di sini.              |
|  +-- [Clock] Kamu memiliki 1 pesanan menunggu pembayaran --------------------+ |
|  | [Img] [PENDING] FNX-260099 · Konser Senja · [LOCK] E-ticket terkunci      | |
|  |                                    [Buka Halaman Bayar]   [Batalkan]      | |
|  +---------------------------------------------------------------------------+ |
|  Tab: [Aktif (1)]  [Mendatang (2)]  [Sudah Digunakan (1)]  [Riwayat Pesanan]   |
|  +----------------------------------------+  +-------------------------------+ |
|  | [Img] [PAID] FNX-260010                |  | MODAL E-TICKET (HANYA PAID)   | |
|  | Konser Senja Nusantara · 2 x VIP       |  |   +-----------------------+   | |
|  |                     [Lihat E-Ticket]   |  |   |   QR · HMAC-SHA256    |   | |
|  +----------------------------------------+  |   +-----------------------+   | |
|  +-- Mode Tamu: Cari Tiket ---------------+  |   TKT-8F2A-91C4 · 1x Check-in | |
|  | [Kode pesanan FNX-260002     ] [Cari]  |  |   [Refund] [Unduh] [Cetak]    | |
|  +----------------------------------------+  +-------------------------------+ |
+================================================================================+
```

---

### 2.5 Auth — Register, Login & Verifikasi Email OTP (`/register`, `/login`) — *Sesuai `AuthPages.tsx`*
```text
+================================================================================+
|                               [F] Farnovix                                     |
|              (Header minimal: Logo tengah atas · Tanpa Navbar & Footer)        |
+--------------------------------------------------------------------------------+
|                                    |  +-------------------------------------+  |
|        +-------------------+       |  |         Buat Akun Farnovix          |  |
|        |                   |       |  |   [ Pembeli Tiket | Event Creator ] |  |
|        |   MASKOT "F" HD   |       |  |  Nama Lengkap   [_________________] |  |
|        |                   |       |  |  Email*         [_________________] |  |
|        +-------------------+       |  |  Password*      [_________________] |  |
|  Jangan lewatkan momen seru        |  |  [✓ Cloudflare Turnstile Auto]      |  |
|          favoritmu                 |  |  [       Daftar & Kirim OTP       ] |  |
|  (Maskot kiri · Card kanan 420px)  |  |  [ G   Daftar dengan Google OAuth ] |  |
|                                    |  +-------------------------------------+  |
+--------------------------------------------------------------------------------+
  *Email & Password muncul progresif setelah user mengetik nama.
  Step 2: 6 kotak input OTP (Resend · 5 menit) -> Modal "Akun Terverifikasi!"
  dengan animasi centang SVG & progress bar auto-redirect 1,85 detik ke dashboard.
```

---

## 3. Wireframe Dashboard Operasional (*Organizer, Staff, Admin*)

### 3.1 Studio Penyelenggara (`/organizer/dashboard`) — *Sesuai `DashboardLayout.tsx` & `OrganizerOverview.tsx`*
```text
+================================================================================+
| [F] Farnovix            | [◧]                   [ID] [↻ Sinkron] [DP] [Logout] |
+-------------------------+------------------------------------------------------+
| +---------------------+ | Selamat datang kembali           [+ Buat Event Baru] |
| | STUDIO PENYELENGGARA| | +----------+ +----------+ +----------+ +-----------+ |
| | Dimas Pratama       | | | Total    | | Tiket    | | Total    | | Total     | |
| | Organizer           | | | Event: 4 | | 1.240    | | Rp 185jt | | 842       | |
| +---------------------+ | +----------+ +----------+ +----------+ +-----------+ |
| |■ Ringkasan          | | +---------------------------+ +--------------------+ |
|   Event Saya            | | Grafik penjualan          | | Performa event     | |
|   Buat Event            | | (Recharts AreaChart 6 bln)| | Senja   [=====] 82%| |
|   Kelola Tiket          | |                           | | Rust    [==== ] 68%| |
|   Pesanan & Transaksi   | +---------------------------+ +--------------------+ |
|   Daftar Peserta        | +-------------------------+ +----------------------+ |
|   Laporan Check-in      | | Event terbaru    Semua->| | Transaksi terbaru -> | |
|   Voucher · Undangan    | | • Konser Senja [PUB]    | | • Rina   Rp500k PAID | |
|   Staff · Penjualan     | | • Rust Conf    [PUB]    | | • Budi   Rp150k PEND | |
|   Saldo · Pencairan     | +-------------------------+ +----------------------+ |
|   Pengaturan · Keluar   | (Form Tambah/Edit: Modal Desktop / Bottom Sheet HP)  |
+=========================+======================================================+
```

---

### 3.2 Check-in Staff QR Scanner (`/staff/scanner` — *Mobile 390px*) — *Sesuai `StaffScanner.tsx`*
```text
          +----------------------------------------+
          | [=] Check-in Staff     [ID] [↻]  (SW)  |
          +----------------------------------------+
          | Event yang di-scan:                    |
          | [ Konser Senja Nusantara 2026      v ] |
          | +------------------------------------+ |
          | | Kamera QR Scanner  [Matikan Kamera]| |
          | | +--------------------------------+ | |
          | | |   WEBRTC LIVE QR CAMERA        | | |
          | | |   (html5-qrcode 220x220 box)   | | |
          | | +--------------------------------+ | |
          | +------------------------------------+ |
          | [ Input kode manual: TKT-XXXX ] [Cek ] |
          | +------------------------------------+ |
          | | [✓ TIKET VALID · HMAC-SHA256]      | |
          | | Rina Pratama · VIP Early Bird      | |
          | | Check-in atomik · 19:12 WIB        | |
          | +------------------------------------+ |
          | [Ringkasan][Event][Scan][Riwayat][Akun]|
          +----------------------------------------+
```

---

### 3.3 Konsol Admin (`/admin/dashboard`) — *Sesuai `DashboardLayout.tsx` & `AdminOverview.tsx`*
```text
+================================================================================+
| [F] Farnovix            | [◧]                   [ID] [↻ Sinkron] [AF] [Logout] |
+-------------------------+------------------------------------------------------+
| +---------------------+ | Admin Overview                                       |
| | KONSOL ADMIN        | | +--------------+ +--------------+ +----------------+ |
| | Admin Farnovix      | | | Pengguna 2480| | Organizer 38 | | Total Event 64 | |
| | Administrator       | | +--------------+ +--------------+ +----------------+ |
| +---------------------+ | +--------------+ +--------------+ +----------------+ |
| |■ Ringkasan          | | | Terjual 12,4k| | Transaksi 6k | | Revenue 142 jt | |
|   Kelola Pengguna     | | +--------------+ +--------------+ +----------------+ |
|   Kelola Customer     | | +--- Live Microservices Health (6/6 Sehat) [Cek] --+ |
|   Kelola Organizer    | | | [api-gateway OK] [user OK] [event OK] [booking OK]| |
|   Kelola Event/Kat.   | | | [payment OK] [ticket OK] [notification OK]       | |
|   Media & Blog CMS    | | +--------------------------------------------------+ |
|   Transaksi · Refund  | | +--- Grafik transaksi (ComposedChart Bar+Line) ----+ |
|   Pendapatan · Audit  | | | [ Bar: Tiket Terjual + Line: Jumlah Transaksi ]  | |
| ★ Arsitektur 3D (/arct) | +--------------------------------------------------+ |
|   Pengaturan · Keluar | | [Event terbaru (Kelola)] | [Transaksi terbaru]       |
+=========================+======================================================+
```

---

### 3.4 Live System Architecture Control Room (`/arct` — Khusus Admin, Fullscreen)
```text
+================================================================================+
| [<- Dashboard] [3D|2D]       [ Farnovix ]       [● LIVE 26] [● 7/7] [Orbit][R] |
|                        (2D/3D LIVE SYSTEM ARCHITECTURE)                        |
+--------------------------------------------------------------------------------+
| +-------------------+                                  +---------------------+ |
| | System Telemetry« |  [Web Client + Edge]             | Services|Node|Live» | |
| | CPU   [===  ] 6.5%|          |                       |---------------------| |
| | RAM   [==== ] 2.4G|          v                       | ● api-gateway  HUB  | |
| | Disk  [==   ] 35G |  [API Gateway :8080]             | ● user-svc  [OFF][↻]| |
| | Req/m · Total · Up|      |  |  |  |  |  |            | ● event-svc [OFF][↻]| |
| +-------------------+      v  v  v  v  v  v            | ● booking   [OFF][↻]| |
| | Data & Broker     |  [6 Rust Microservices] =======> [PG18/Redis/RMQ/Snap] | |
| | ● Postgres 18 1ms |  (Drag node, Bezier mengikuti, SSE live stream <5ms)   | |
| | ● Redis       1ms |                                  | ● payment   [OFF][↻]| |
| | ● RabbitMQ    1ms |                                  | ● ticket    [OFF][↻]| |
| +-------------------+                                  | ● notif     [OFF][↻]| |
| [- 75% + | Fit | Pinch] (Auto-hide saat idle)          +---------------------+ |
+--------------------------------------------------------------------------------+
| [0.25x [0.5x] 1x 2x] [Daftar+OTP][Checkout][Webhook->QR][Scan QR][OAuth][Hide] |
+================================================================================+
```
