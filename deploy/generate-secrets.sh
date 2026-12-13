#!/usr/bin/env bash
# ==============================================================================
# Generate cryptographically strong production .env from .env.example
# Usage: bash deploy/generate-secrets.sh
# ==============================================================================
set -euo pipefail

if [ -f .env ]; then
  echo "[error] .env already exists. Remove or back it up first so secrets are not overwritten."
  exit 1
fi

rand_hex() { openssl rand -hex "$1"; }

cp .env.example .env
sed -i "s|REPLACE_WITH_STRONG_PG_PASSWORD|$(rand_hex 20)|g" .env
sed -i "s|REPLACE_WITH_STRONG_RMQ_PASSWORD|$(rand_hex 20)|g" .env
sed -i "s|REPLACE_WITH_64_CHAR_RANDOM_JWT_SECRET_KEY_FOR_PRODUCTION|$(rand_hex 32)|g" .env
sed -i "s|REPLACE_WITH_64_CHAR_RANDOM_QR_HMAC_SECRET_KEY|$(rand_hex 32)|g" .env
sed -i "s|REPLACE_WITH_64_CHAR_RANDOM_BOOKING_PRICE_HMAC_SECRET|$(rand_hex 32)|g" .env

chmod 600 .env
echo "[ok] Production .env generated with strong random secrets (chmod 600)."
echo "Next: edit CORS_ALLOWED_ORIGINS, MIDTRANS_*, and RESEND_API_KEY in .env."
