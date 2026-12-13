# Panduan Lengkap Deploy Farnovix ke VPS & Domain `farnovix.web.id`

Panduan langkah demi langkah untuk menghubungkan domain **`farnovix.web.id`** ke **IP VPS**, mengaktifkan **Cloudflare (DNS + HTTPS + Turnstile Auto-Check)**, **Email OTP via Resend (`no-reply@farnovix.web.id`)**, dan **Login with Google (OAuth 2.0)**.

---

## Ringkasan Arsitektur Production

```text
Pengunjung (Browser / HP)
        │  HTTPS (443) + Cloudflare Turnstile
        ▼
  Cloudflare Edge (DNS + DDoS + SSL Full Strict)
        │
        ▼
  VPS Ubuntu (IP Public VPS)
   ├── Nginx / Reverse Proxy (:80 / :443)
   │    ├── /                ──► frontend/dist (React + Vite build statis)
   │    └── /api/v1/*        ──► api-gateway (:8080)
   │                               ├── user-service (:8081) ──► Turnstile Verify & Resend OTP
   │                               ├── event-service (:8082)
   │                               ├── booking-service (:8083)
   │                               ├── payment-service (:8084) ──► Midtrans
   │                               ├── ticket-service (:8085)
   │                               └── notification-service (:8086) ──► Resend Email
   ├── PostgreSQL 16/18 (127.0.0.1:5432, 6 DB terisolasi)
   ├── Redis (127.0.0.1:6379)
   └── RabbitMQ (127.0.0.1:5672)
```

---

## Prasyarat

Siapkan hal berikut sebelum memulai:
- **Domain aktif**: `farnovix.web.id` (akses panel registrar domain untuk ubah Nameserver).
- **VPS Linux**: Ubuntu 22.04 LTS / 24.04 LTS (rekomendasi minimal **2 vCPU, 4 GB RAM, 40 GB SSD**, atau minimal 2 GB RAM + 2 GB swap saat kompilasi Rust).
- **IP Publik VPS**: contoh `203.0.113.10` *(ganti dengan IP VPS kamu yang sebenarnya)*.
- **Akun gratis**:
  1. [Cloudflare](https://dash.cloudflare.com/) (DNS, SSL, & Turnstile)
  2. [Resend](https://resend.com/) (kirim Email OTP & E-Ticket, gratis 3.000 email/bulan)
  3. [Google Cloud Console](https://console.cloud.google.com/) (Login with Google)

---

## Bagian 1 — Hubungkan Domain `farnovix.web.id` ke Cloudflare & IP VPS

### 1.1 Tambahkan Domain ke Cloudflare
1. Masuk ke [Cloudflare Dashboard](https://dash.cloudflare.com/) → klik **Add a domain / Add a site**.
2. Masukkan **`farnovix.web.id`** → pilih paket **Free** → lanjutkan.
3. Cloudflare akan menampilkan **2 Nameserver**, misalnya:
   - `ada.ns.cloudflare.com`
   - `bob.ns.cloudflare.com`
4. Masuk ke panel registrar domain kamu (Niagahoster / DomaiNesia / Rumahweb / IDCloudHost / Namecheap / dll) → menu **Nameservers** → pilih **Custom Nameservers** → masukkan 2 nameserver dari Cloudflare → **Save**.
5. Tunggu propagasi (biasanya 5–30 menit, maks 24 jam) hingga status di Cloudflare menjadi **Active**.

### 1.2 Arahkan Domain ke IP VPS (DNS Records)
Di Cloudflare Dashboard → pilih **`farnovix.web.id`** → menu **DNS → Records** → tambahkan record berikut:

| Type | Name | Content / Target | Proxy Status | TTL |
| :--- | :--- | :--- | :--- | :--- |
| `A` | `@` | `IP_VPS_KAMU` | **Proxied** (awan oranye) | Auto |
| `A` | `www` | `IP_VPS_KAMU` | **Proxied** (awan oranye) | Auto |

> **Catatan penting:**
> - Record website (`@` dan `www`) gunakan **Proxied (awan oranye)** agar terlindungi DDoS & CDN Cloudflare.
> - Record email (dari Resend di Bagian 3) **WAJIB DNS Only (awan abu-abu)**.

### 1.3 Pengaturan SSL/TLS di Cloudflare
Di Cloudflare Dashboard → menu **SSL/TLS**:
1. **Overview**: pilih mode **Full (strict)** *(setelah SSL terpasang di Nginx VPS pada Bagian 7)*.
2. **Edge Certificates**:
   - Aktifkan **Always Use HTTPS** (`ON`).
   - Aktifkan **Automatic HTTPS Rewrites** (`ON`).
   - **Minimum TLS Version**: `TLS 1.2`.

---

## Bagian 2 — Setup Cloudflare Turnstile (Auto-Check Box)

Cloudflare Turnstile melindungi form **Login**, **Register**, **Forgot Password**, dan **Contact Us** dari spam bot sebelum backend mengirim email OTP.

1. Di [Cloudflare Dashboard](https://dash.cloudflare.com/), buka menu **Turnstile** (sidebar kiri akun) → klik **Add widget**.
2. Isi konfigurasi:
   - **Widget name**: `Farnovix Production`
   - **Hostname Management → Add Hostnames**:
     - `farnovix.web.id`
     - `www.farnovix.web.id`
     - *(Opsional untuk tes lokal)* `localhost`
   - **Widget Mode**: pilih **Managed** *(otomatis muncul kotak verifikasi lalu centang hijau sendiri tanpa tebak gambar)*.
   - **Pre-clearance**: Biarkan default (`No`).
3. Klik **Create**.
4. Salin 2 kunci yang muncul:
   - **Site Key** (`0x4AAAAAAA...`) → simpan untuk `frontend/.env` (`VITE_TURNSTILE_SITE_KEY`).
   - **Secret Key** (`0x4AAAAAAA...`) → simpan untuk `backend/.env` (`TURNSTILE_SECRET_KEY`). **Jangan pernah taruh Secret Key di frontend.**

---

## Bagian 3 — Setup Email OTP via Resend (`no-reply@farnovix.web.id`)

Farnovix sudah mendukung pengiriman Email OTP 6 digit langsung lewat Resend di `user-service` (berlaku 5 menit, maks 5× percobaan, cooldown kirim ulang 60 detik).

### 3.1 Verifikasi Domain `farnovix.web.id` di Resend
1. Masuk ke [Resend Dashboard](https://resend.com/) → menu **Domains** → klik **Add Domain**.
2. Masukkan **`farnovix.web.id`** (tidak wajib membuat subdomain `mail`; Resend otomatis menggunakan `send.farnovix.web.id` untuk return-path).
3. Pilih Region terdekat: **Tokyo (`ap-northeast-1`)** atau **Singapore** (jika tersedia).
4. Resend akan memberikan daftar DNS Record (DKIM, SPF, MX).

### 3.2 Tambahkan DNS Record Resend ke Cloudflare
Masuk ke Cloudflare → **`farnovix.web.id`** → **DNS → Records**, lalu tambahkan seluruh record dari Resend:

| Type | Name | Content | Priority | Proxy Status |
| :--- | :--- | :--- | :--- | :--- |
| `TXT` | `resend._domainkey` | `p=MIGfMA0GCSq...` *(dari Resend)* | - | **DNS Only** (abu-abu) |
| `MX` | `send` | `feedback-smtp.ap-northeast-1.amazonses.com` *(sesuai Resend)* | `10` | **DNS Only** (abu-abu) |
| `TXT` | `send` | `v=spf1 include:amazonses.com ~all` *(sesuai Resend)* | - | **DNS Only** (abu-abu) |
| `TXT` | `_dmarc` | `v=DMARC1; p=none; rua=mailto:admin@farnovix.web.id` | - | **DNS Only** (abu-abu) |

> **Penting:** Pastikan semua record email di atas berstatus **DNS Only (awan abu-abu)**. Jika awan oranye menyala, verifikasi Resend akan gagal.

### 3.3 Verifikasi & Buat API Key
1. Kembali ke Resend → klik **Verify DNS Records**. Tunggu 1–10 menit hingga status menjadi **Verified** (hijau).
2. Buka menu **API Keys** → **Create API Key**:
   - **Name**: `farnovix-vps-prod`
   - **Permission**: `Sending access`
   - **Domain**: `farnovix.web.id`
3. Salin API Key (`re_xxxxxxxxxxxxx`) → simpan untuk `backend/.env`:
   ```env
   RESEND_API_KEY=re_xxxxxxxxxxxxx
   EMAIL_FROM="Farnovix <no-reply@farnovix.web.id>"
   EMAIL_OTP_ENABLED=true
   ```

---

## Bagian 4 — Setup Login with Google (Google Cloud Console)

1. Buka [Google Cloud Console](https://console.cloud.google.com/).
2. Buat project baru bernama **`Farnovix`** (pojok kiri atas → **New Project**).
3. Buka menu **APIs & Services → OAuth consent screen** (atau **Google Auth Platform → Branding / Audience**):
   - **User Type**: pilih **External** → Create.
   - **App name**: `Farnovix`
   - **User support email**: pilih email Gmail kamu.
   - **Authorized domains**: tambahkan **`farnovix.web.id`**.
   - **Developer contact information**: masukkan email kamu.
   - **Scopes**: tambahkan `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`.
   - **Publishing status**: klik **Publish App** agar menjadi **In Production** *(wajib, kalau masih Testing hanya akun tester yang bisa login)*.
4. Buka menu **Credentials → Create Credentials → OAuth client ID** (atau **Clients → Create Client**):
   - **Application type**: `Web application`
   - **Name**: `Farnovix Web`
   - **Authorized JavaScript origins**:
     - `https://farnovix.web.id`
     - `https://www.farnovix.web.id`
     - `http://localhost:5173` *(opsional untuk testing lokal)*
   - **Authorized redirect URIs**:
     - `https://farnovix.web.id`
     - `https://www.farnovix.web.id`
     - `http://localhost:5173`
5. Klik **Create** lalu salin **Client ID** (`xxxxxxxxxxxx-xxxxxxxx.apps.googleusercontent.com`).
6. Simpan Client ID untuk:
   - `frontend/.env`: `VITE_GOOGLE_CLIENT_ID=...`
   - `backend/.env`: `GOOGLE_CLIENT_ID=...` dan `ALLOW_MOCK_GOOGLE_AUTH=false`

> **Catatan kode saat ini:** Di `user-service`, endpoint `/auth/google` saat ini masih mode simulasi lokal dan otomatis diblokir saat `APP_ENV=production`. Sebelum menyalakan tombol Google di production, kita perlu mengaktifkan verifikasi Google `id_token` asli di `user-service` & Google Identity Services di `AuthPages.tsx`.

---

## Bagian 5 — Persiapan VPS Ubuntu

Login ke VPS via SSH:
```bash
ssh root@IP_VPS_KAMU
```

### 5.1 Update OS, Swap (untuk build Rust aman), & Firewall (UFW)
```bash
apt update && apt upgrade -y
apt install -y curl git build-essential pkg-config ufw nginx certbot python3-certbot-nginx

# (Opsional tapi sangat disarankan jika RAM VPS <= 4 GB) Tambah Swap 2 GB
fallocate -l 2G /swapfile
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab

# Firewall: HANYA buka SSH (22), HTTP (80), dan HTTPS (443)
# Port PostgreSQL (5432), Redis (6379), RabbitMQ (5672), dan Rust (8080-8086) TETAP TERTUTUP dari internet!
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable
ufw status
```

### 5.2 Install PostgreSQL, Redis, dan RabbitMQ
```bash
apt install -y postgresql postgresql-contrib redis-server rabbitmq-server
systemctl enable --now postgresql redis-server rabbitmq-server
```

Buat user database kuat & **6 database terisolasi** (Database-per-Service):
```bash
# Ganti PASSWORD_DB_KUAT dengan password acak yang panjang
sudo -u postgres psql << 'EOF'
CREATE USER farnovix WITH PASSWORD 'PASSWORD_DB_KUAT';

CREATE DATABASE farnovix_user_db OWNER farnovix;
CREATE DATABASE farnovix_event_db OWNER farnovix;
CREATE DATABASE farnovix_booking_db OWNER farnovix;
CREATE DATABASE farnovix_payment_db OWNER farnovix;
CREATE DATABASE farnovix_ticket_db OWNER farnovix;
CREATE DATABASE farnovix_notification_db OWNER farnovix;
EOF
```

### 5.3 Install Rust & Node.js 20 LTS
```bash
# Rust (rustup)
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
source "$HOME/.cargo/env"

# Node.js 20 LTS
curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
apt install -y nodejs
node -v && npm -v && cargo -V
```

---

## Bagian 6 — Upload Project & Isi `.env` Production

### 6.1 Upload / Clone Repository ke `/var/www/farnovix`
```bash
mkdir -p /var/www/farnovix
cd /var/www/farnovix
# Clone dari GitHub/GitLab kamu atau upload via scp/rsync:
# git clone https://github.com/username/farnovix-web-v2.git .
```

### 6.2 Generate Secret Acak untuk Backend
Jalankan 3 kali untuk membuat `JWT_SECRET`, `QR_HMAC_SECRET`, dan `BOOKING_HMAC_SECRET`:
```bash
openssl rand -hex 32
openssl rand -hex 32
openssl rand -hex 32
```

### 6.3 Buat `backend/.env`
```bash
nano /var/www/farnovix/backend/.env
```

Isi dengan konfigurasi production berikut (ganti semua nilai placeholder):
```env
GATEWAY_PORT=8080
USER_SERVICE_PORT=8081
EVENT_SERVICE_PORT=8082
BOOKING_SERVICE_PORT=8083
PAYMENT_SERVICE_PORT=8084
TICKET_SERVICE_PORT=8085
NOTIFICATION_SERVICE_PORT=8086

UPSTREAM_TIMEOUT_MS=8000

# 6 Isolated PostgreSQL Databases
USER_DATABASE_URL=postgres://farnovix:PASSWORD_DB_KUAT@127.0.0.1:5432/farnovix_user_db
EVENT_DATABASE_URL=postgres://farnovix:PASSWORD_DB_KUAT@127.0.0.1:5432/farnovix_event_db
BOOKING_DATABASE_URL=postgres://farnovix:PASSWORD_DB_KUAT@127.0.0.1:5432/farnovix_booking_db
PAYMENT_DATABASE_URL=postgres://farnovix:PASSWORD_DB_KUAT@127.0.0.1:5432/farnovix_payment_db
TICKET_DATABASE_URL=postgres://farnovix:PASSWORD_DB_KUAT@127.0.0.1:5432/farnovix_ticket_db
NOTIFICATION_DATABASE_URL=postgres://farnovix:PASSWORD_DB_KUAT@127.0.0.1:5432/farnovix_notification_db

# Local Redis & RabbitMQ
REDIS_URL=redis://127.0.0.1:6379
RABBITMQ_URL=amqp://guest:guest@127.0.0.1:5672/%2f

# Upstream URLs
USER_SERVICE_URL=http://127.0.0.1:8081
EVENT_SERVICE_URL=http://127.0.0.1:8082
BOOKING_SERVICE_URL=http://127.0.0.1:8083
PAYMENT_SERVICE_URL=http://127.0.0.1:8084
TICKET_SERVICE_URL=http://127.0.0.1:8085
NOTIFICATION_SERVICE_URL=http://127.0.0.1:8086

# Production Security
APP_ENV=production
ENABLE_SEED=false
ALLOW_MOCK_GOOGLE_AUTH=false
CORS_ALLOWED_ORIGINS=https://farnovix.web.id,https://www.farnovix.web.id

# Ganti dengan hasil `openssl rand -hex 32`
JWT_SECRET=ISI_RANDOM_HEX_64_KARAKTER_1
QR_HMAC_SECRET=ISI_RANDOM_HEX_64_KARAKTER_2
BOOKING_HMAC_SECRET=ISI_RANDOM_HEX_64_KARAKTER_3

# Email OTP & Notifikasi via Resend (Bagian 3)
RESEND_API_KEY=re_ISI_API_KEY_RESEND
EMAIL_FROM="Farnovix <no-reply@farnovix.web.id>"
EMAIL_OTP_ENABLED=true

# Cloudflare Turnstile Secret Key (Bagian 2)
TURNSTILE_SECRET_KEY=0x4AAAAAAA_ISI_SECRET_KEY

# Google OAuth Client ID (Bagian 4)
GOOGLE_CLIENT_ID=ISI_CLIENT_ID.apps.googleusercontent.com

# Distributed Lock & Hold
LOCK_MODE=redis
LOCK_TTL_MS=5000
LOCK_RETRY_MAX=40
BOOKING_HOLD_SECONDS=600

# Payment Gateway (ubah ke midtrans saat siap terima pembayaran nyata)
PAYMENT_PROVIDER=midtrans
MIDTRANS_SERVER_KEY=Mid-server-ISI_SERVER_KEY
MIDTRANS_CLIENT_KEY=Mid-client-ISI_CLIENT_KEY
MIDTRANS_IS_PRODUCTION=true

RUST_LOG=info
```

### 6.4 Buat `frontend/.env`
```bash
nano /var/www/farnovix/frontend/.env
```
```env
VITE_API_BASE_URL=/api/v1
VITE_TURNSTILE_SITE_KEY=0x4AAAAAAA_ISI_SITE_KEY
VITE_GOOGLE_CLIENT_ID=ISI_CLIENT_ID.apps.googleusercontent.com
```

---

## Bagian 7 — Build, Systemd Service, Nginx & SSL

### 7.1 Build Backend (Rust Release) & Frontend (React)
```bash
# Build 7 microservice Rust (gunakan -j 1 atau -j 2 agar hemat RAM)
cd /var/www/farnovix/backend
cargo build --release -j 1

# Build Frontend Production
cd /var/www/farnovix/frontend
npm ci
npm run build
```
*(Seluruh migrasi SQL otomatis berjalan saat masing-masing service Rust pertama kali dijalankan.)*

### 7.2 Buat Systemd Service Agar Otomatis Jalan & Auto-Restart
Buat script launcher `/var/www/farnovix/backend/start-all.sh`:
```bash
cat << 'EOF' > /var/www/farnovix/backend/start-all.sh
#!/usr/bin/env bash
set -euo pipefail
cd /var/www/farnovix/backend
mkdir -p logs

SERVICES=(
  user-service
  event-service
  booking-service
  payment-service
  ticket-service
  notification-service
  api-gateway
)

PIDS=()
cleanup() {
  for pid in "${PIDS[@]}"; do
    kill "$pid" 2>/dev/null || true
  done
}
trap cleanup SIGTERM SIGINT

for svc in "${SERVICES[@]}"; do
  "./target/release/$svc" >> "logs/$svc.log" 2>&1 &
  PIDS+=($!)
done

wait -n
cleanup
exit 1
EOF
chmod +x /var/www/farnovix/backend/start-all.sh
```

Buat file systemd `/etc/systemd/system/farnovix.service`:
```bash
cat << 'EOF' > /etc/systemd/system/farnovix.service
[Unit]
Description=Farnovix Rust Microservices Suite
After=network.target postgresql.service redis-server.service rabbitmq-server.service

[Service]
Type=simple
WorkingDirectory=/var/www/farnovix/backend
ExecStart=/var/www/farnovix/backend/start-all.sh
Restart=always
RestartSec=3
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now farnovix
systemctl status farnovix --no-pager
```

### 7.3 Konfigurasi Nginx untuk `farnovix.web.id`
Buat file `/etc/nginx/sites-available/farnovix.web.id`:
```nginx
server {
    listen 80;
    listen [::]:80;
    server_name farnovix.web.id www.farnovix.web.id;

    root /var/www/farnovix/frontend/dist;
    index index.html;

    client_max_body_size 10M;

    # Proxy API ke Rust API Gateway (:8080)
    location /api/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $http_cf_connecting_ip;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 30s;
    }

    # Proxy gambar hasil upload (poster, logo organizer, galeri)
    location /uploads/ {
        proxy_pass http://127.0.0.1:8080/api/v1/uploads/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        expires 30d;
        add_header Cache-Control "public, immutable";
    }

    # Cache aset statis Vite
    location /assets/ {
        expires 30d;
        add_header Cache-Control "public, immutable";
        try_files $uri =404;
    }

    # React Router SPA fallback
    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

Aktifkan konfigurasi Nginx:
```bash
ln -s /etc/nginx/sites-available/farnovix.web.id /etc/nginx/sites-enabled/
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx
```

### 7.4 Pasang Sertifikat SSL (HTTPS)
**Opsi A (Paling Direkomendasikan dengan Cloudflare): Cloudflare Origin Certificate**
1. Di Cloudflare Dashboard → **SSL/TLS → Origin Server → Create Certificate** (validity 15 tahun, hostnames: `farnovix.web.id`, `*.farnovix.web.id`).
2. Simpan **Origin Certificate** ke `/etc/ssl/cloudflare/farnovix.pem` dan **Private Key** ke `/etc/ssl/cloudflare/farnovix.key` (`chmod 600 /etc/ssl/cloudflare/farnovix.key`).
3. Tambahkan blok `listen 443 ssl http2;` di Nginx mengarah ke 2 file tersebut, lalu set Cloudflare SSL/TLS ke **Full (strict)**.

**Opsi B: Let's Encrypt (Certbot)**
*(Matikan sementara proxy Cloudflare ke DNS Only saat generate, lalu nyalakan lagi ke Proxied + Full Strict):*
```bash
certbot --nginx -d farnovix.web.id -d www.farnovix.web.id
```

---

## Bagian 8 — Verifikasi & Troubleshooting

### 8.1 Checklist Uji Live Production
1. **Cek kesehatan 6 microservice**:
   ```bash
   curl -s https://farnovix.web.id/api/v1/health/services
   ```
   Pastikan semua 6 service berstatus `"ok"`.
2. **Uji Cloudflare Turnstile**: buka `https://farnovix.web.id/login` dan `/register` → kotak verifikasi Cloudflare muncul & otomatis centang hijau.
3. **Uji Email OTP Resend**: daftar dengan email Gmail pribadi → cek Inbox dalam 2–5 detik dari **`Farnovix <no-reply@farnovix.web.id>`** → masukkan 6 digit OTP → akun aktif & masuk ke dashboard.
4. **Cek log jika ada kendala**:
   ```bash
   tail -n 50 /var/www/farnovix/backend/logs/user-service.log
   tail -n 50 /var/www/farnovix/backend/logs/api-gateway.log
   ```

### 8.2 Troubleshooting Cepat

| Masalah | Penyebab Umum | Solusi |
| :--- | :--- | :--- |
| Email OTP tidak masuk / error Resend | Record DNS Resend di Cloudflare masih **Proxied** (awan oranye) atau `EMAIL_FROM` beda domain | Ubah semua record `resend._domainkey`, `send`, `_dmarc` ke **DNS Only (abu-abu)** & pastikan status **Verified** di Resend. |
| Turnstile gagal verifikasi di `/login` | Domain `farnovix.web.id` belum masuk Hostnames widget Turnstile, atau `TURNSTILE_SECRET_KEY` salah | Cek Hostnames di Cloudflare Turnstile & samakan `VITE_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY`. |
| `502 Bad Gateway` di `/api/v1/*` | `api-gateway` belum jalan atau crash karena `.env` kurang | Jalankan `systemctl status farnovix` dan cek `backend/logs/api-gateway.log`. |
| Error `Too Many Redirects` | Mode SSL Cloudflare masih **Flexible** padahal Nginx sudah redirect ke HTTPS | Ubah SSL/TLS Cloudflare menjadi **Full (strict)**. |
| Error CORS saat akses dari `www.farnovix.web.id` | `CORS_ALLOWED_ORIGINS` belum mencantumkan `www` | Pastikan `CORS_ALLOWED_ORIGINS=https://farnovix.web.id,https://www.farnovix.web.id` lalu `systemctl restart farnovix`. |
