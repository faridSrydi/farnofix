# Panduan Deploy Pertama Kali & Pindah VPS — FARNOVIX

Panduan lengkap untuk:
- **Bagian A**: Deploy **Farnovix** pertama kali di VPS baru (Ubuntu 22.04 / 24.04) dengan 1 script interaktif (`deploy/setup.sh`).
- **Bagian B**: **Pindah VPS (Migrasi)** tanpa kehilangan data 6 database PostgreSQL, file upload gambar, maupun validitas QR Code E-Ticket yang sudah terbit.
- **Bagian C**: Operasional harian (`farnovix-update`, `farnovix-menu`, cek log, dan troubleshooting).

---

## Prasyarat VPS & Domain

| Komponen | Rekomendasi Minimum |
|---|---|
| **OS** | Ubuntu 22.04 LTS atau 24.04 LTS (64-bit, `x86_64`) |
| **CPU & RAM** | 2 vCPU, 2 GB RAM (script otomatis menambah Swap 2 GB jika RAM <= 4 GB) |
| **Storage** | 20 GB SSD |
| **Port Terbuka** | `22` (SSH), `80` (HTTP), `443` (HTTPS) — otomatis diatur UFW oleh `setup.sh` |
| **DNS Domain** | A-Record `@` (`farnovix.web.id`) dan `www` diarahkan ke **IP Public VPS** |

> **Catatan Arsitektur Deploy:**
> - **Backend (7 Microservice Rust)** dikompilasi otomatis oleh **GitHub Actions** (`.github/workflows/deploy.yml`) menjadi arsip `backend-release.tar.gz` di GitHub Releases tag `latest`, sehingga VPS tidak perlu compile Rust yang berat.
> - **Frontend (React + Vite)** dibuild langsung di VPS memakai `frontend/.env` (~10 detik).

---

## Bagian A — Deploy Pertama Kali (Fresh VPS)

### Langkah 1: Pastikan DNS Domain Sudah Mengarah ke IP VPS
Di panel DNS domain (misal Cloudflare):
1. Tambahkan record `A` untuk `@` (`farnovix.web.id`) → `<IP_VPS_BARU>`.
2. Tambahkan record `A` (atau `CNAME`) untuk `www` → `<IP_VPS_BARU>`.
3. Jika memilih opsi SSL **Let's Encrypt otomatis (Certbot)** saat setup, matikan dulu ikon awan orange (*Proxy: DNS Only*) sementara sampai SSL selesai terbit, lalu nyalakan lagi setelah berhasil.

---

### Langkah 2: Login SSH & Clone Repository
Masuk ke VPS sebagai `root` (atau user dengan `sudo`):

```bash
ssh root@<IP_VPS>
```

Install `git` (jika belum ada) dan clone repository ke `/var/www/farnovix`:

```bash
apt-get update -y && apt-get install -y git
mkdir -p /var/www
git clone https://github.com/faridSrydi/farnofix.git /var/www/farnovix
cd /var/www/farnovix
```

> Jika repository berstatus **Private**, siapkan GitHub Personal Access Token (Fine-grained PAT dengan izin *Contents: Read-only*) untuk dimasukkan saat `git clone` dan prompt nomor `1b` pada `setup.sh`.

---

### Langkah 3: Jalankan One-Command Setup
```bash
cd /var/www/farnovix && sudo bash deploy/setup.sh
```

Script ini otomatis menginstal **PostgreSQL, Redis, RabbitMQ, Nginx, Certbot, Node.js 20**, membuat **6 database terisolasi**, menghasilkan secret acak kriptografi (`JWT_SECRET`, `QR_HMAC_SECRET`, `BOOKING_HMAC_SECRET`), mengunduh 7 binary Rust dari GitHub Release, membuild frontend Vite, memasang 7 unit systemd `farnovix@<service>`, dan menyalakan Nginx.

Berikut panduan mengisi 11 pertanyaan interaktifnya:

| No | Pertanyaan | Isi yang Disarankan |
|---|---|---|
| `1` | Domain utama | `farnovix.web.id` (atau domainmu) |
| `1b` | GitHub Token read-only | Kosongkan jika repo Public; isi PAT jika Private (disimpan di `/etc/farnovix/github_token`) |
| `2` | Password user PostgreSQL `farnovix` | Tekan **Enter** (auto-generate kuat) |
| `3` | Seed data awal | Ketik `y` untuk membuat 4 akun awal (`admin`, `organizer`, `staff`, `cust` `@farnovix.web.id`, password `farnovix123`) & event awal. Setelah selesai, sebaiknya ubah `ENABLE_SEED=false` di `backend/.env` |
| `4` | `RESEND_API_KEY` | API key dari [resend.com](https://resend.com) untuk kirim email OTP & E-Ticket QR |
| `5` | Aktifkan Email OTP saat Register | `Y` (OTP login sudah otomatis `LOGIN_OTP=false`, OTP hanya untuk daftar akun) |
| `6–7` | Cloudflare Turnstile Site Key & Secret Key | Ambil dari Cloudflare Dashboard → Turnstile |
| `8–9` | `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` | Ambil dari Google Cloud Console → OAuth 2.0 Client ID (**wajib isi keduanya** agar Login Google berjalan) |
| `10` | Mode Pembayaran | `midtrans` → pilih `N` (Sandbox) atau `y` (Production), lalu isi `MIDTRANS_SERVER_KEY` & `MIDTRANS_CLIENT_KEY` |
| `11` | Opsi HTTPS / SSL | Pilih `1` (Certbot Let's Encrypt otomatis) atau `2` (Cloudflare Origin Certificate) |

---

### Langkah 4: Konfigurasi Webhook & Callback Layanan Pihak Ketiga
Setelah website aktif di `https://farnovix.web.id`:

1. **Google Cloud Console** (*APIs & Services → Credentials → OAuth 2.0 Client*):
   - **Authorized JavaScript origins**:
     - `https://farnovix.web.id`
     - `https://www.farnovix.web.id`
   - **Authorized redirect URIs**:
     - `https://farnovix.web.id/api/v1/auth/google/redirect`
2. **Midtrans Dashboard** (*Settings → Configuration*):
   - **Payment Notification URL**: `https://farnovix.web.id/api/v1/payments/webhook/midtrans`
   - **Finish Redirect URL**: `https://farnovix.web.id/my-ticket`
   - **Unfinish / Error Redirect URL**: `https://farnovix.web.id/my-ticket`
3. **Cloudflare Turnstile**:
   - Tambahkan hostname `farnovix.web.id` dan `www.farnovix.web.id`.
4. **Resend**:
   - Pastikan domain `farnovix.web.id` sudah berstatus **Verified** (SPF & DKIM) agar email dari `no-reply@farnovix.web.id` masuk Inbox.

---

### Langkah 5: Verifikasi Sistem Live
```bash
sudo farnovix status
```
Pastikan ke-7 microservice (`user-service`, `event-service`, `booking-service`, `payment-service`, `ticket-service`, `notification-service`, `api-gateway`) dan 4 infrastruktur (`postgresql`, `redis-server`, `rabbitmq-server`, `nginx`) berstatus **`active`**, serta `API Health` mengembalikan JSON `ok`.

Cek 4 akun seed (jika opsi seed diaktifkan):
```bash
sudo -u postgres psql -d farnovix_user_db -c "SELECT name, email, role FROM users ORDER BY role;"
```

---

## Bagian B — Pindah VPS (Migrasi Data Tanpa Downtime Lama)

> **PERINGATAN KRITIS:**
> Saat pindah VPS, **`JWT_SECRET`**, **`QR_HMAC_SECRET`**, dan **`BOOKING_HMAC_SECRET`** di `backend/.env` **WAJIB disalin dari VPS lama** (jangan di-generate ulang!). Jika `QR_HMAC_SECRET` berubah, semua E-Ticket QR yang sudah dibeli user sebelum migrasi akan gagal validasi saat di-scan!

### Tahap 1: Backup Lengkap di VPS LAMA
Jalankan di **VPS LAMA**:

```bash
mkdir -p /root/farnovix-migration

# 1. Dump seluruh 6 database PostgreSQL terisolasi
for db in farnovix_user_db farnovix_event_db farnovix_booking_db farnovix_payment_db farnovix_ticket_db farnovix_notification_db; do
  sudo -u postgres pg_dump -d "$db" --no-owner --no-acl | gzip -9 > "/root/farnovix-migration/${db}.sql.gz"
done

# 2. Backup seluruh gambar yang pernah diupload (poster event, logo organizer, blog, dll.)
tar -czf /root/farnovix-migration/uploads.tar.gz -C /var/www/farnovix/backend uploads

# 3. Backup file konfigurasi & secret (.env dan github token jika ada)
cp /var/www/farnovix/backend/.env /root/farnovix-migration/backend.env
cp /var/www/farnovix/frontend/.env /root/farnovix-migration/frontend.env
if [ -f /etc/farnovix/github_token ]; then
  cp /etc/farnovix/github_token /root/farnovix-migration/github_token
fi

# 4. Gabungkan semuanya ke 1 arsip aman
tar -czf /root/farnovix-backup.tar.gz -C /root farnovix-migration
ls -lh /root/farnovix-backup.tar.gz
```

---

### Tahap 2: Kirim File Backup dari VPS LAMA ke VPS BARU
Jalankan di **VPS LAMA** (ganti `<IP_VPS_BARU>`):

```bash
scp /root/farnovix-backup.tar.gz root@<IP_VPS_BARU>:/root/
```

---

### Tahap 3: Setup Lingkungan di VPS BARU
Masuk ke **VPS BARU**, lalu jalankan instalasi awal seperti Bagian A:

```bash
apt-get update -y && apt-get install -y git
mkdir -p /var/www
git clone https://github.com/faridSrydi/farnofix.git /var/www/farnovix
cd /var/www/farnovix
sudo bash deploy/setup.sh
```
- Saat ditanya seed data awal (`No. 3`), pilih **`N`** (karena data akan di-restore dari VPS lama).
- Untuk password PostgreSQL (`No. 2`), kamu boleh masukkan password yang sama dengan VPS lama (cek di `backend.env` lama pada `USER_DATABASE_URL`), atau tekan Enter lalu sesuaikan di langkah berikut.

---

### Tahap 4: Restore 6 Database, Uploads, & `.env` di VPS BARU
Jalankan di **VPS BARU**:

```bash
# 1. Ekstrak arsip migrasi
tar -xzf /root/farnovix-backup.tar.gz -C /root

# 2. Matikan 7 microservice sementara sebelum restore database
for svc in user-service event-service booking-service payment-service ticket-service notification-service api-gateway; do
  sudo systemctl stop "farnovix@${svc}"
done

# 3. Ambil password PostgreSQL 'farnovix' yang dipakai VPS baru saat ini
NEW_DB_PASS="$(grep '^USER_DATABASE_URL=' /var/www/farnovix/backend/.env | sed -E 's#.*://farnovix:([^@]+)@.*#\1#')"

# 4. Restore backend/.env & frontend/.env dari VPS lama (menjaga JWT_SECRET & QR_HMAC_SECRET tetap sama!)
cp /root/farnovix-migration/backend.env /var/www/farnovix/backend/.env
cp /root/farnovix-migration/frontend.env /var/www/farnovix/frontend/.env
chmod 600 /var/www/farnovix/backend/.env /var/www/farnovix/frontend/.env

# Samakan password PostgreSQL di backend/.env dengan password DB VPS baru
sed -i -E "s#(postgres://farnovix:)[^@]+(@)#\1${NEW_DB_PASS}\2#g" /var/www/farnovix/backend/.env

# Restore GitHub token jika repo Private
if [ -f /root/farnovix-migration/github_token ]; then
  mkdir -p /etc/farnovix
  cp /root/farnovix-migration/github_token /etc/farnovix/github_token
  chmod 600 /etc/farnovix/github_token
fi

# 5. Drop & Recreate 6 database lalu restore dump dari VPS lama
for db in farnovix_user_db farnovix_event_db farnovix_booking_db farnovix_payment_db farnovix_ticket_db farnovix_notification_db; do
  sudo -u postgres dropdb --if-exists "$db"
  sudo -u postgres createdb -O farnovix "$db"
  gunzip -c "/root/farnovix-migration/${db}.sql.gz" | sudo -u postgres psql -v ON_ERROR_STOP=1 -d "$db"
  sudo -u postgres psql -d "$db" -c "REASSIGN OWNED BY postgres TO farnovix; GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO farnovix; GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO farnovix;"
done

# 6. Restore folder gambar uploads/
rm -rf /var/www/farnovix/backend/uploads
tar -xzf /root/farnovix-migration/uploads.tar.gz -C /var/www/farnovix/backend

# 7. Rebuild frontend dengan frontend/.env yang sudah di-restore
cd /var/www/farnovix/frontend && npm ci --no-audit --no-fund && npm run build

# 8. Nyalakan kembali seluruh 7 microservice & reload Nginx
for svc in user-service event-service booking-service payment-service ticket-service notification-service api-gateway; do
  sudo systemctl start "farnovix@${svc}"
done
sudo systemctl reload nginx
```

---

### Tahap 5: Verifikasi & Pindahkan DNS ke VPS BARU
1. Cek status seluruh service di VPS baru:
   ```bash
   sudo farnovix status
   ```
2. Uji langsung dari VPS baru bahwa data user & event sudah utuh:
   ```bash
   sudo -u postgres psql -d farnovix_user_db -c "SELECT COUNT(*) AS users FROM users;"
   sudo -u postgres psql -d farnovix_event_db -c "SELECT COUNT(*) AS events FROM events;"
   sudo -u postgres psql -d farnovix_ticket_db -c "SELECT COUNT(*) AS tickets FROM tickets;"
   ```
3. Ubah DNS A-Record `@` dan `www` ke **`<IP_VPS_BARU>`**.
4. Jika tadi belum memasang SSL saat `setup.sh`, pasang Certbot sekarang setelah DNS mengarah ke VPS baru:
   ```bash
   sudo certbot --nginx -d farnovix.web.id -d www.farnovix.web.id
   ```
5. Setelah dipastikan semua normal (login, checkout, scan QR tiket lama, dan email), hapus file backup sensitif sementara di `/root`:
   ```bash
   rm -rf /root/farnovix-migration /root/farnovix-backup.tar.gz
   ```

---

## Bagian C — Operasional Harian & Troubleshooting

### 1. Update Aplikasi Setelah Push Kode Baru
1. Push kode dari lokal: `git push origin main`.
2. Jika ada perubahan di `backend/`, tunggu workflow **GitHub Actions** selesai hijau (~2–3 menit). Jika hanya `frontend/`, bisa langsung lanjut.
3. Di VPS, jalankan 1 perintah:
   ```bash
   sudo farnovix-update
   ```

### 2. Menu Interaktif Manajemen Service & Env
```bash
sudo farnovix-menu
```
Atau perintah CLI cepat:
```bash
sudo farnovix status                     # Lihat status 7 microservice + DB/Redis/RabbitMQ/Nginx
sudo farnovix restart all                # Restart semua microservice
sudo farnovix stop event-service         # Matikan 1 service (uji fault isolation)
sudo farnovix start event-service        # Hidupkan kembali 1 service
sudo farnovix logs user-service          # Lihat log real-time 1 service
```

### 3. Mengubah `.env` Lalu Menerapkannya
- **Ubah Backend `.env`**:
  ```bash
  sudo nano /var/www/farnovix/backend/.env
  sudo farnovix restart all
  ```
- **Ubah Frontend `.env`** (wajib rebuild Vite):
  ```bash
  sudo nano /var/www/farnovix/frontend/.env
  cd /var/www/farnovix/frontend && sudo npm run build
  sudo systemctl reload nginx
  ```

### 4. Masalah Umum & Solusinya
- **`502 Bad Gateway` / `503 Service Unavailable`**: Jalankan `sudo farnovix status` lalu cek log service yang mati dengan `sudo journalctl -u farnovix@<nama-service> -n 60 --no-pager`.
- **Login Google error `redirect_uri_mismatch`**: Pastikan `PUBLIC_APP_URL=https://farnovix.web.id` ada di `backend/.env` dan URI `https://farnovix.web.id/api/v1/auth/google/redirect` persis terdaftar di Google Cloud Console.
- **Email E-Ticket / OTP tidak terkirim**: Cek `RESEND_API_KEY` dan `EMAIL_FROM` di `backend/.env`, lalu pantau log:
  ```bash
  sudo journalctl -u farnovix@notification-service -n 50 --no-pager
  ```
- **Midtrans tidak update status menjadi `Paid` setelah bayar**: Pastikan Payment Notification URL di dashboard Midtrans mengarah ke `https://farnovix.web.id/api/v1/payments/webhook/midtrans` dan `MIDTRANS_SERVER_KEY` sesuai environment (Sandbox vs Production).
