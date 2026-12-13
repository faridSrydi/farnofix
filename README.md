# FARNOVIX — Rust Microservices Event Ticketing Platform

Platform pemesanan tiket *event* berbasis arsitektur **Microservices (SOA Modern)** menggunakan **Rust (Axum + Tokio + SQLx)**, **Redis Distributed Locking (TTL + Atomic Lua Release)**, **RabbitMQ (Transactional Outbox & Idempotent Inbox)**, **Midtrans Dual-Mode Payment Gateway**, dan **React + TypeScript + Tailwind CSS**.

Dirancang untuk kesiapan produksi sekaligus evaluasi ilmiah berbasis standar kualitas perangkat lunak **ISO/IEC 25010:2023**:  
> *"Evaluasi Ketahanan dan Efisiensi Sumber Daya Microservices Berbasis Rust dengan Redis Distributed Locking pada Ticketing Event"* ([docs/revisi_abstrak_farnovix.md](docs/revisi_abstrak_farnovix.md))

---

## 1. Struktur Monorepo

```text
farnovix-web-v2/
├── frontend/                  # Aplikasi React 18 + Vite + Tailwind CSS (5 Aktor, 40 Use Case)
│   ├── src/lib/api.ts         # HTTP client ke API Gateway (JWT, Idempotency-Key, 503 handler)
│   ├── Dockerfile             # Multi-stage Node 22 -> Nginx Alpine (:3000)
│   └── nginx.conf             # SPA fallback + reverse proxy /api -> api-gateway:8080
├── backend/                   # Rust Cargo Workspace (8 crates)
│   ├── crates/common/         # JWT stateless, RBAC, Argon2id, HMAC/SHA-512, Redis Lock Lua, Outbox/Inbox
│   ├── services/
│   │   ├── api-gateway/       # :8080 — Reverse proxy, strict 3s timeout, JWT edge check, health aggregator
│   │   ├── user-service/      # :8081 — Auth, Organizers, Staff, Admin moderation & Audit Logs (6 tabel)
│   │   ├── event-service/     # :8082 — Katalog, Redis cache, Storefront CMS, Image Upload, Outbox (6 tabel)
│   │   ├── booking-service/   # :8083 — Redis Quota Lock (LOCK_MODE=redis|none), 2-step Hold, Vouchers (5 tabel)
│   │   ├── payment-service/   # :8084 — Midtrans Snap/Mock, SHA-512 Webhook, Wallet Ledger, Refund/WD (9 tabel)
│   │   ├── ticket-service/    # :8085 — Async HMAC-SHA256 QR E-Ticket, Invitations, Atomic Staff Scan (3 tabel)
│   │   └── notification-service/ # :8086 — Async RabbitMQ consumer, Contact messages (3 tabel)
│   ├── migrations/            # SQL migrations terisolasi per database (Database-per-Service)
│   ├── scripts/               # init-local-dbs.ps1 & start-local.ps1 (native Windows dev)
│   └── Dockerfile             # Multi-stage stripped --release binary (non-root user)
├── benchmarks/                # Suite pengujian otomatis ISO/IEC 25010:2023
│   ├── k6/                    # 01_progressive_load.js & 02_ticket_war.js
│   └── scripts/               # 03_fault_injection.ps1 & 04_ttl_and_resources.ps1
├── deploy/                    # Konfigurasi produksi VPS (Caddyfile HTTPS, generate-secrets.sh, backup-postgres.sh)
├── docs/                      # Draf proposal & revisi abstrak jurnal
├── docker-compose.yml         # Orkestrasi penuh 16 kontainer (6 Postgres Alpine + Redis + RabbitMQ + 7 Rust + Frontend)
├── docker-compose.prod.yml    # Hardening port override (DB/Redis/RMQ terisolasi 127.0.0.1 di VPS)
└── vercel.json                # Konfigurasi deployment Frontend ke Vercel
```

---

## 2. Akun Demo Bawaan (*Auto-Seeded*)

Saat `user-service` pertama kali berjalan, akun demo 4 *role* berikut otomatis dibuat (`password` untuk semua akun demo: **`farnovix123`**):

| Role | Email | Password | Akses Utama |
| :--- | :--- | :--- | :--- |
| **Customer** | `rina@mail.com` | `farnovix123` | Beli tiket, My Ticket, Ajukan Refund, E-Ticket QR |
| **Organizer** | `dimas@nusantaralive.id` | `farnovix123` | Organizer Studio (`/organizer/*` — 14 menu) |
| **Staff** | `sari@farnovix.id` | `farnovix123` | Staff Check-in Scanner (`/staff/*` — 5 menu) |
| **Admin** | `admin@farnovix.id` | `farnovix123` | Admin Console (`/admin/*` — 14 menu incl. Media CMS & Audit Log) |

*(Pengunjung tanpa login tetap dapat melakukan **Guest Checkout** dan **Cari Tiket Tamu** menggunakan kode pesanan).*

---

## 3. Cara Menjalankan

### Opsi A — Full Production Stack via Docker (16 Kontainer, Direkomendasikan)
```powershell
Copy-Item .env.example .env
docker compose up -d --build
```
* **Frontend:** `http://localhost:3000`
* **API Gateway:** `http://localhost:8080/api/v1/health/services`
* **RabbitMQ Management UI:** `http://localhost:15672` (`farnovix` / `farnovix_secret`)

### Opsi B — Native Windows Development (PostgreSQL Lokal + Redis Lokal)
1. Buat 6 database terisolasi:
   ```powershell
   .\backend\scripts\init-local-dbs.ps1 -PgUser postgres -PgPassword <PASSWORD_PG>
   ```
2. Salin `backend\.env.example` menjadi `backend\.env`, lalu sesuaikan kredensial PostgreSQL & RabbitMQ.
3. Jalankan 7 layanan Rust:
   ```powershell
   .\backend\scripts\start-local.ps1
   ```
   *(Hentikan semuanya dengan `.\backend\scripts\start-local.ps1 -Stop`)*
4. Jalankan Frontend React:
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
   Buka `http://localhost:5173` (proxy otomatis `/api` ke `http://127.0.0.1:8080`).

---

## 4. Konfigurasi Midtrans (Dual-Mode)

Atur variabel berikut di `.env` / `backend\.env`:
* **Mode Benchmark & Demo Lokal (Default):**
  ```env
  PAYMENT_PROVIDER=mock
  ```
  Menjalankan simulator *webhook* internal ber-signature **SHA-512** yang identik dengan alur Midtrans tanpa terkena *rate-limit* server eksternal saat uji k6.
* **Mode Live Midtrans Sandbox / Production:**
  ```env
  PAYMENT_PROVIDER=midtrans
  MIDTRANS_SERVER_KEY=SB-Mid-server-xxxx
  MIDTRANS_CLIENT_KEY=SB-Mid-client-xxxx
  MIDTRANS_IS_PRODUCTION=false
  ```
  Arahkan *Payment Notification URL* pada dashboard Midtrans ke:
  `POST https://<domain-kamu>/api/v1/payments/webhook/midtrans`

---

## 5. Menjalankan 4 Eksperimen Jurnal (ISO/IEC 25010:2023)

Seluruh keluaran metrik otomatis tersimpan sebagai JSON & CSV pada folder `benchmarks/results/`:

1. **Performance Efficiency — Progressive Load Scaling (*Time Behaviour & Capacity*):**
   ```powershell
   k6 run -e BASE_URL=http://127.0.0.1:8080 -e PEAK_VUS=300 benchmarks/k6/01_progressive_load.js
   ```
2. **Functional Suitability — Ticket War (*LOCK_MODE=none* vs *LOCK_MODE=redis*):**
   ```powershell
   # Jalankan dengan LOCK_MODE=redis (0 overselling)
   k6 run -e QUOTA=50 -e VUS=200 -e LOCK_TAG=redis benchmarks/k6/02_ticket_war.js

   # Ubah LOCK_MODE=none pada booking-service, lalu ulangi untuk data pembanding:
   k6 run -e QUOTA=50 -e VUS=200 -e LOCK_TAG=none benchmarks/k6/02_ticket_war.js
   ```
3. **Reliability — Fault Injection, Zero Message Loss & MTTR:**
   ```powershell
   .\benchmarks\scripts\03_fault_injection.ps1 -TargetService notification-service -Transactions 10 -Mode docker
   .\benchmarks\scripts\03_fault_injection.ps1 -TargetService ticket-service -Transactions 10 -Mode docker
   ```
4. **Recoverability (TTL Auto-Release) & Resource Utilization (CPU / RAM CSV):**
   ```powershell
   .\benchmarks\scripts\04_ttl_and_resources.ps1 -Mode docker -DurationSeconds 30
   ```

---

## 6. Panduan Deploy Production (VPS Backend + Vercel Frontend)

### A. Deploy Backend Microservices di VPS Ubuntu/Debian (Docker + Caddy HTTPS)
1. **Install Docker & Caddy di VPS:**
   ```bash
   curl -fsSL https://get.docker.com | sh
   sudo apt update && sudo apt install -y caddy
   ```
2. **Clone repo & buat `.env` produksi otomatis dengan secret acak kuat:**
   ```bash
   git clone <URL_REPO_KAMU> /opt/farnovix
   cd /opt/farnovix
   bash deploy/generate-secrets.sh
   ```
3. **Edit `.env` sesuai domain & kredensial live:**
   - `CORS_ALLOWED_ORIGINS=https://farnovix-v2.vercel.app`
   - `PAYMENT_PROVIDER=midtrans`, isi `MIDTRANS_SERVER_KEY` & `MIDTRANS_CLIENT_KEY`, set `MIDTRANS_IS_PRODUCTION=true` (atau `false` untuk Sandbox).
   - Isi `RESEND_API_KEY` & `EMAIL_FROM` untuk pengiriman email E-Ticket & reset password nyata.
   - *(Opsional seed pertama kali)*: set `ENABLE_SEED=true` pada run pertama jika ingin mengisi 15 event & 30 aset gambar storefront awal, lalu ubah kembali ke `ENABLE_SEED=false`.
4. **Jalankan 16 kontainer dalam mode Hardened Production** *(DB/Redis/RabbitMQ/service internal terkunci ke `127.0.0.1`, tidak terekspos ke internet)*:
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
   ```
5. **Aktifkan HTTPS otomatis (Wajib untuk WebRTC Camera QR Scanner & Midtrans Webhook):**
   - Arahkan DNS A-Record `api.domainkamu.com` ke IP publik VPS.
   - Salin & sesuaikan domain di `deploy/Caddyfile`:
     ```bash
     sudo cp deploy/Caddyfile /etc/caddy/Caddyfile
     sudo sed -i 's/api.farnovix.id/api.domainkamu.com/g' /etc/caddy/Caddyfile
     sudo systemctl reload caddy
     ```
   - Verifikasi live: `curl https://api.domainkamu.com/api/v1/health/services` → semua 6 service berstatus `"ok"`.
6. **Jadwalkan Backup Harian 6 Database + Gambar Upload:**
   ```bash
   chmod +x deploy/backup-postgres.sh
   (crontab -l 2>/dev/null; echo "0 2 * * * /opt/farnovix/deploy/backup-postgres.sh >> /var/log/farnovix-backup.log 2>&1") | crontab -
   ```
7. **Daftarkan Webhook Midtrans:**
   Di Dashboard Midtrans → *Settings → Configuration → Payment Notification URL*, isi:
   `https://api.domainkamu.com/api/v1/payments/webhook/midtrans`

### B. Deploy Frontend React di Vercel
1. Hubungkan repository ke **Vercel** (root directory tetap `/`, sudah dikonfigurasi oleh `vercel.json`).
2. Tambahkan Environment Variable di Vercel Project Settings:
   - `VITE_API_BASE_URL` = `https://api.domainkamu.com/api/v1`
3. Deploy — selesai! Semua halaman publik, 3 dashboard RBAC, upload gambar, kamera QR scanner, pembayaran Midtrans, dan live microservices health monitor langsung aktif di HTTPS.
