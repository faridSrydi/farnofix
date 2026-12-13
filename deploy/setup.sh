#!/usr/bin/env bash
# ==============================================================================
# FARNOVIX — One-Command Interactive VPS Setup (Ubuntu 22.04 / 24.04)
# Usage:
#   cd /var/www/farnovix && sudo bash deploy/setup.sh
# ==============================================================================
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "[ERROR] Jalankan script ini dengan sudo: sudo bash deploy/setup.sh"
  exit 1
fi

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND_DIR="$APP_DIR/backend"
FRONTEND_DIR="$APP_DIR/frontend"

echo ""
echo "======================================================================"
echo "  FARNOVIX — One-Command Production VPS Setup"
echo "  Project dir: $APP_DIR"
echo "======================================================================"
echo ""

# ------------------------------------------------------------------------------
# 1. Interactive Prompts (Domain + ENV Configuration)
# ------------------------------------------------------------------------------
read -rp "1. Domain utama [farnovix.web.id]: " DOMAIN
DOMAIN="${DOMAIN:-farnovix.web.id}"
DOMAIN="${DOMAIN#https://}"
DOMAIN="${DOMAIN#http://}"
DOMAIN="${DOMAIN%/}"

read -rp "1b. GitHub Token read-only untuk farnovix-update (kosongkan jika repo Public): " GH_TOKEN
if [[ -n "${GH_TOKEN}" ]]; then
  mkdir -p /etc/farnovix
  printf '%s' "$GH_TOKEN" > /etc/farnovix/github_token
  chmod 600 /etc/farnovix/github_token
fi

DEFAULT_DB_PASS="$(openssl rand -hex 12)"
read -rp "2. Password user PostgreSQL 'farnovix' [Enter = auto-generate kuat]: " DB_PASS
DB_PASS="${DB_PASS:-$DEFAULT_DB_PASS}"

read -rp "3. Jalankan seed data awal (Admin + event demo)? [y/N]: " SEED_CHOICE
if [[ "${SEED_CHOICE,,}" == "y" ]]; then
  ENABLE_SEED="true"
else
  ENABLE_SEED="false"
fi

echo ""
echo "--- Integrasi Email OTP (Resend) ---"
read -rp "4. RESEND_API_KEY (kosongkan jika belum): " RESEND_API_KEY
read -rp "5. Aktifkan Email OTP saat Login & Register? [Y/n]: " OTP_CHOICE
if [[ "${OTP_CHOICE,,}" == "n" ]]; then
  EMAIL_OTP_ENABLED="false"
else
  EMAIL_OTP_ENABLED="true"
fi

echo ""
echo "--- Integrasi Cloudflare Turnstile (Auto-Check Box) ---"
read -rp "6. VITE_TURNSTILE_SITE_KEY (kosongkan jika belum): " TURNSTILE_SITE_KEY
read -rp "7. TURNSTILE_SECRET_KEY (kosongkan jika belum): " TURNSTILE_SECRET_KEY

echo ""
echo "--- Integrasi Login with Google (OAuth 2.0) ---"
read -rp "8. GOOGLE_CLIENT_ID (kosongkan jika belum): " GOOGLE_CLIENT_ID
read -rp "9. GOOGLE_CLIENT_SECRET (opsional): " GOOGLE_CLIENT_SECRET

echo ""
echo "--- Integrasi Payment Gateway (Midtrans) ---"
read -rp "10. Mode pembayaran [midtrans/mock] (default: midtrans): " PAYMENT_PROVIDER
PAYMENT_PROVIDER="${PAYMENT_PROVIDER:-midtrans}"
MIDTRANS_SERVER_KEY=""
MIDTRANS_CLIENT_KEY=""
MIDTRANS_IS_PRODUCTION="false"
if [[ "${PAYMENT_PROVIDER,,}" == "midtrans" ]]; then
  read -rp "    Midtrans Production? [y/N] (N = Sandbox): " MID_PROD
  if [[ "${MID_PROD,,}" == "y" ]]; then
    MIDTRANS_IS_PRODUCTION="true"
  fi
  read -rp "    MIDTRANS_SERVER_KEY: " MIDTRANS_SERVER_KEY
  read -rp "    MIDTRANS_CLIENT_KEY: " MIDTRANS_CLIENT_KEY
fi

echo ""
echo "--- Pengaturan HTTPS / SSL ---"
echo "  1) Let's Encrypt otomatis (Certbot) — matikan dulu Proxy Cloudflare sementara"
echo "  2) Cloudflare Origin Certificate (paste cert & key manual)"
echo "  3) HTTP dulu (bisa pasang SSL kapan saja)"
read -rp "11. Pilih opsi SSL [1/2/3] (default: 3): " SSL_MODE
SSL_MODE="${SSL_MODE:-3}"

SSL_EMAIL=""
if [[ "$SSL_MODE" == "1" ]]; then
  read -rp "    Email untuk notifikasi Certbot Let's Encrypt: " SSL_EMAIL
fi

# ------------------------------------------------------------------------------
# 2. System Packages, Swap & Firewall (UFW)
# ------------------------------------------------------------------------------
echo ""
echo "[1/7] Menginstal paket sistem, PostgreSQL, Redis, RabbitMQ, & Nginx..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y curl git ca-certificates gnupg build-essential pkg-config \
  ufw nginx certbot python3-certbot-nginx postgresql postgresql-contrib \
  redis-server rabbitmq-server openssl

# Tambah Swap 2 GB jika RAM <= 4 GB & belum ada swap
TOTAL_RAM_MB="$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)"
if [[ "$TOTAL_RAM_MB" -le 4500 && ! -f /swapfile ]]; then
  echo "[INFO] Menambahkan 2 GB swapfile agar aman saat build..."
  fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# Firewall: hanya buka 22, 80, 443
ufw allow OpenSSH >/dev/null 2>&1 || true
ufw allow 'Nginx Full' >/dev/null 2>&1 || true
ufw --force enable >/dev/null 2>&1 || true

systemctl enable --now postgresql redis-server rabbitmq-server nginx

# ------------------------------------------------------------------------------
# 3. Provision PostgreSQL User & 6 Isolated Databases
# ------------------------------------------------------------------------------
echo "[2/7] Menyiapkan 6 database PostgreSQL terisolasi..."
sudo -u postgres psql -v ON_ERROR_STOP=1 <<EOF
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'farnovix') THEN
    CREATE ROLE farnovix LOGIN PASSWORD '${DB_PASS}';
  ELSE
    ALTER ROLE farnovix WITH PASSWORD '${DB_PASS}';
  END IF;
END
\$\$;
EOF

for db in farnovix_user_db farnovix_event_db farnovix_booking_db farnovix_payment_db farnovix_ticket_db farnovix_notification_db; do
  if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='${db}'" | grep -q 1; then
    sudo -u postgres createdb -O farnovix "${db}"
  fi
done

# ------------------------------------------------------------------------------
# 4. Generate backend/.env & frontend/.env
# ------------------------------------------------------------------------------
echo "[3/7] Menulis backend/.env dan frontend/.env..."
JWT_SECRET="$(openssl rand -hex 32)"
QR_HMAC_SECRET="$(openssl rand -hex 32)"
BOOKING_HMAC_SECRET="$(openssl rand -hex 32)"

cat > "$BACKEND_DIR/.env" <<EOF
GATEWAY_PORT=8080
USER_SERVICE_PORT=8081
EVENT_SERVICE_PORT=8082
BOOKING_SERVICE_PORT=8083
PAYMENT_SERVICE_PORT=8084
TICKET_SERVICE_PORT=8085
NOTIFICATION_SERVICE_PORT=8086

UPSTREAM_TIMEOUT_MS=8000

USER_DATABASE_URL=postgres://farnovix:${DB_PASS}@127.0.0.1:5432/farnovix_user_db
EVENT_DATABASE_URL=postgres://farnovix:${DB_PASS}@127.0.0.1:5432/farnovix_event_db
BOOKING_DATABASE_URL=postgres://farnovix:${DB_PASS}@127.0.0.1:5432/farnovix_booking_db
PAYMENT_DATABASE_URL=postgres://farnovix:${DB_PASS}@127.0.0.1:5432/farnovix_payment_db
TICKET_DATABASE_URL=postgres://farnovix:${DB_PASS}@127.0.0.1:5432/farnovix_ticket_db
NOTIFICATION_DATABASE_URL=postgres://farnovix:${DB_PASS}@127.0.0.1:5432/farnovix_notification_db

REDIS_URL=redis://127.0.0.1:6379
RABBITMQ_URL=amqp://guest:guest@127.0.0.1:5672/%2f

USER_SERVICE_URL=http://127.0.0.1:8081
EVENT_SERVICE_URL=http://127.0.0.1:8082
BOOKING_SERVICE_URL=http://127.0.0.1:8083
PAYMENT_SERVICE_URL=http://127.0.0.1:8084
TICKET_SERVICE_URL=http://127.0.0.1:8085
NOTIFICATION_SERVICE_URL=http://127.0.0.1:8086

APP_ENV=production
ENABLE_SEED=${ENABLE_SEED}
ALLOW_MOCK_GOOGLE_AUTH=false
PUBLIC_APP_URL=https://${DOMAIN}
CORS_ALLOWED_ORIGINS=https://${DOMAIN},https://www.${DOMAIN}

JWT_SECRET=${JWT_SECRET}
QR_HMAC_SECRET=${QR_HMAC_SECRET}
BOOKING_HMAC_SECRET=${BOOKING_HMAC_SECRET}

RESEND_API_KEY=${RESEND_API_KEY}
EMAIL_FROM="Farnovix <no-reply@${DOMAIN}>"
EMAIL_OTP_ENABLED=${EMAIL_OTP_ENABLED}
LOGIN_OTP=false

TURNSTILE_SECRET_KEY=${TURNSTILE_SECRET_KEY}

GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID}
GOOGLE_CLIENT_SECRET=${GOOGLE_CLIENT_SECRET}

LOCK_MODE=redis
LOCK_TTL_MS=5000
LOCK_RETRY_MAX=40
BOOKING_HOLD_SECONDS=600

PAYMENT_PROVIDER=${PAYMENT_PROVIDER}
MIDTRANS_SERVER_KEY=${MIDTRANS_SERVER_KEY}
MIDTRANS_CLIENT_KEY=${MIDTRANS_CLIENT_KEY}
MIDTRANS_IS_PRODUCTION=${MIDTRANS_IS_PRODUCTION}

RUST_LOG=info
EOF
chmod 600 "$BACKEND_DIR/.env"

cat > "$FRONTEND_DIR/.env" <<EOF
VITE_API_BASE_URL=/api/v1
VITE_TURNSTILE_SITE_KEY=${TURNSTILE_SITE_KEY}
VITE_GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID}
VITE_MIDTRANS_CLIENT_KEY=${MIDTRANS_CLIENT_KEY}
VITE_MIDTRANS_IS_PRODUCTION=${MIDTRANS_IS_PRODUCTION}
EOF
chmod 600 "$FRONTEND_DIR/.env"

# ------------------------------------------------------------------------------
# 5. Pasang perintah global `farnovix-update`, tarik binary Rust & build Vite
# ------------------------------------------------------------------------------
echo "[4/7] Memasang perintah global 'farnovix', 'farnovix-menu', & 'farnovix-update' + Node.js 20..."
chmod +x "$APP_DIR/deploy/update.sh" "$APP_DIR/deploy/farnovix-ctl.sh"
ln -sf "$APP_DIR/deploy/update.sh" /usr/local/bin/farnovix-update
ln -sf "$APP_DIR/deploy/farnovix-ctl.sh" /usr/local/bin/farnovix
ln -sf "$APP_DIR/deploy/farnovix-ctl.sh" /usr/local/bin/farnovix-menu
ln -sf "$APP_DIR/deploy/farnovix-ctl.sh" /usr/local/bin/farmovix-menu

if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | sed 's/v//' | cut -d. -f1)" -lt 18 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi

echo "[4b/7] Menyiapkan 7 binary Backend (Rust)..."
SERVICES=(user-service event-service booking-service payment-service ticket-service notification-service api-gateway)
NEED_RUST_BUILD="false"
for svc in "${SERVICES[@]}"; do
  if [[ ! -x "$BACKEND_DIR/target/release/$svc" ]]; then
    NEED_RUST_BUILD="true"
    break
  fi
done

if [[ "$NEED_RUST_BUILD" == "true" ]]; then
  echo "[INFO] Mengunduh binary Rust prebuilt dari GitHub Actions Release ('latest')..."
  if FARNOVIX_SKIP_FRONTEND=true bash "$APP_DIR/deploy/update.sh"; then
    NEED_RUST_BUILD="false"
  else
    echo "[INFO] Release GitHub belum tersedia — compile backend lokal di VPS (cargo build --release -j 1)..."
  fi
fi

if [[ "$NEED_RUST_BUILD" == "true" ]]; then
  if ! command -v cargo >/dev/null 2>&1; then
    if [[ -f "$HOME/.cargo/env" ]]; then
      # shellcheck disable=SC1091
      source "$HOME/.cargo/env"
    else
      curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
      # shellcheck disable=SC1091
      source "$HOME/.cargo/env"
    fi
  fi
  (cd "$BACKEND_DIR" && cargo build --release -j 1)
else
  echo "[OK] Menggunakan binary Rust prebuilt dari GitHub Actions!"
fi

echo "[5/7] Build Frontend (Vite) langsung di VPS memakai frontend/.env..."
(cd "$FRONTEND_DIR" && npm ci --no-audit --no-fund && npm run build)

# ------------------------------------------------------------------------------
# 6. Systemd Template Service (7 Microservice Independen: farnovix@<service>)
# ------------------------------------------------------------------------------
echo "[6/7] Menyiapkan 7 systemd microservice independen (farnovix@.service)..."
mkdir -p "$BACKEND_DIR/logs" "$BACKEND_DIR/uploads"

# Hapus legacy single-unit farnovix.service jika pernah terpasang sebelumnya
if systemctl list-unit-files | grep -q '^farnovix.service'; then
  systemctl disable --now farnovix 2>/dev/null || true
  rm -f /etc/systemd/system/farnovix.service
fi

cat > /etc/systemd/system/farnovix@.service <<EOF
[Unit]
Description=Farnovix Microservice (%i)
After=network.target postgresql.service redis-server.service rabbitmq-server.service

[Service]
Type=simple
WorkingDirectory=${BACKEND_DIR}
ExecStart=${BACKEND_DIR}/target/release/%i
Restart=always
RestartSec=3
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
for svc in "${SERVICES[@]}"; do
  systemctl enable "farnovix@${svc}"
  systemctl restart "farnovix@${svc}"
done

# ------------------------------------------------------------------------------
# 7. Nginx Reverse Proxy + Optional SSL
# ------------------------------------------------------------------------------
echo "[7/7] Mengonfigurasi Nginx untuk ${DOMAIN}..."

write_nginx_http() {
  cat > "/etc/nginx/sites-available/${DOMAIN}" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name ${DOMAIN} www.${DOMAIN};

    root ${FRONTEND_DIR}/dist;
    index index.html;

    client_max_body_size 10M;
    add_header Cross-Origin-Opener-Policy "same-origin-allow-popups" always;
    add_header Referrer-Policy "no-referrer-when-downgrade" always;

    location /api/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$http_cf_connecting_ip;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 30s;
    }

    location /uploads/ {
        proxy_pass http://127.0.0.1:8080/api/v1/uploads/;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        expires 30d;
        add_header Cache-Control "public, immutable";
    }

    location /assets/ {
        expires 30d;
        add_header Cache-Control "public, immutable";
        try_files \$uri =404;
    }

    location / {
        try_files \$uri \$uri/ /index.html;
    }
}
EOF
}

write_nginx_http
ln -sf "/etc/nginx/sites-available/${DOMAIN}" "/etc/nginx/sites-enabled/${DOMAIN}"
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

if [[ "$SSL_MODE" == "1" ]]; then
  echo "[SSL] Memasang sertifikat Let's Encrypt via Certbot..."
  certbot --nginx --non-interactive --agree-tos --redirect \
    -m "${SSL_EMAIL:-admin@${DOMAIN}}" \
    -d "${DOMAIN}" -d "www.${DOMAIN}" || echo "[WARN] Certbot gagal — pastikan Proxy Cloudflare dimatikan sementara lalu jalankan: sudo certbot --nginx -d ${DOMAIN} -d www.${DOMAIN}"
elif [[ "$SSL_MODE" == "2" ]]; then
  mkdir -p /etc/ssl/cloudflare
  echo ""
  echo "Paste Cloudflare Origin Certificate (akhiri dengan Ctrl+D pada baris kosong):"
  cat > "/etc/ssl/cloudflare/${DOMAIN}.pem"
  echo ""
  echo "Paste Cloudflare Origin Private Key (akhiri dengan Ctrl+D pada baris kosong):"
  cat > "/etc/ssl/cloudflare/${DOMAIN}.key"
  chmod 600 "/etc/ssl/cloudflare/${DOMAIN}.key"

  cat > "/etc/nginx/sites-available/${DOMAIN}" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name ${DOMAIN} www.${DOMAIN};
    return 301 https://\$host\$request_uri;
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name ${DOMAIN} www.${DOMAIN};

    ssl_certificate /etc/ssl/cloudflare/${DOMAIN}.pem;
    ssl_certificate_key /etc/ssl/cloudflare/${DOMAIN}.key;
    ssl_protocols TLSv1.2 TLSv1.3;

    root ${FRONTEND_DIR}/dist;
    index index.html;

    client_max_body_size 10M;
    add_header Cross-Origin-Opener-Policy "same-origin-allow-popups" always;
    add_header Referrer-Policy "no-referrer-when-downgrade" always;

    location /api/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$http_cf_connecting_ip;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 30s;
    }

    location /uploads/ {
        proxy_pass http://127.0.0.1:8080/api/v1/uploads/;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        expires 30d;
        add_header Cache-Control "public, immutable";
    }

    location /assets/ {
        expires 30d;
        add_header Cache-Control "public, immutable";
        try_files \$uri =404;
    }

    location / {
        try_files \$uri \$uri/ /index.html;
    }
}
EOF
  nginx -t && systemctl reload nginx
fi

# ------------------------------------------------------------------------------
# Health Check
# ------------------------------------------------------------------------------
echo ""
echo "Menunggu 7 microservice menyala..."
sleep 4
HEALTH_OUT="$(curl -sS http://127.0.0.1:8080/api/v1/health/services || true)"

echo ""
echo "======================================================================"
echo "  SETUP FARNOVIX SELESAI!"
echo "======================================================================"
echo "  Website  : https://${DOMAIN}"
echo "  Health   : ${HEALTH_OUT}"
echo "  DB User  : farnovix"
echo "  DB Pass  : ${DB_PASS}"
echo "  Webhook  : https://${DOMAIN}/api/v1/payments/webhook/midtrans"
echo ""
echo "  Tips Perintah Cepat (bisa dijalankan dari folder mana saja):"
echo "  - Buka menu interaktif      : farnovix-menu"
echo "  - Lihat semua service hidup : farnovix status"
echo "  - Matikan 1 service         : farnovix stop payment"
echo "  - Nyalakan 1 service        : farnovix start payment"
echo "  - Edit backend/.env         : farnovix env"
echo "  - Edit frontend/.env        : farnovix env-web"
echo "  - Lihat log live            : farnovix logs user"
echo "  - Update ke build terbaru   : farnovix-update"
if [[ "$ENABLE_SEED" == "true" ]]; then
  echo "  - PENTING: Setelah data awal masuk, jalankan 'farnovix env' lalu ubah ENABLE_SEED=false!"
fi
echo "======================================================================"
