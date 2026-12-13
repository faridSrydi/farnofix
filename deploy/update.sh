#!/usr/bin/env bash
# ==============================================================================
# farnovix-update — Update Farnovix di VPS dalam 1 perintah:
#   1. Tarik kode terbaru (git pull)
#   2. Unduh 7 binary Rust prebuilt dari GitHub Actions Release (`latest`)
#   3. Build frontend Vite langsung di VPS memakai `frontend/.env`
#   4. Restart `farnovix.service` & reload Nginx (`.env` & `uploads/` aman!)
#
# Usage di VPS:
#   farnovix-update
# ==============================================================================
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  exec sudo "$0" "$@"
fi

APP_DIR="${FARNOVIX_APP_DIR:-/var/www/farnovix}"
REPO="${FARNOVIX_GITHUB_REPO:-faridSrydi/farnofix}"
TAG="${FARNOVIX_RELEASE_TAG:-latest}"
TOKEN_FILE="/etc/farnovix/github_token"
SKIP_FRONTEND_BUILD="${FARNOVIX_SKIP_FRONTEND:-false}"

if [[ ! -d "$APP_DIR" ]]; then
  echo "[ERROR] Direktori $APP_DIR tidak ditemukan. Jalankan deploy/setup.sh terlebih dahulu."
  exit 1
fi

AUTH_ARGS=()
if [[ -f "$TOKEN_FILE" ]]; then
  GH_PAT="$(tr -d '[:space:]' < "$TOKEN_FILE")"
  if [[ -n "$GH_PAT" ]]; then
    AUTH_ARGS=(-H "Authorization: Bearer ${GH_PAT}")
  fi
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

echo "======================================================================"
echo "  FARNOVIX UPDATE — Repo: ${REPO} (tag: ${TAG})"
echo "======================================================================"

if [[ -d "$APP_DIR/.git" ]]; then
  echo "[1/5] Menarik kode terbaru dari Git (git pull)..."
  git -C "$APP_DIR" fetch origin main
  git -C "$APP_DIR" pull --ff-only origin main || echo "[WARN] git pull dilewati (ada perubahan lokal)."
else
  echo "[1/5] Bukan git repo, melewati git pull..."
fi

echo "[2/5] Mengunduh binary Rust terbaru dari GitHub Release ('${TAG}')..."
RELEASE_JSON="$(curl -fsSL "${AUTH_ARGS[@]}" \
  -H "Accept: application/vnd.github+json" \
  "https://api.github.com/repos/${REPO}/releases/tags/${TAG}")" || {
  echo "[ERROR] Gagal mengambil release '${TAG}' dari GitHub (${REPO})."
  echo "        Pastikan GitHub Actions sudah selesai build. Jika repo Private,"
  echo "        simpan GitHub PAT (read-only Contents) di: ${TOKEN_FILE}"
  exit 1
}

BE_URL="$(python3 -c '
import json, sys
data = json.load(sys.stdin)
for a in data.get("assets", []):
    if a.get("name") == "backend-release.tar.gz":
        print(a.get("url", ""))
        sys.exit(0)
sys.exit(1)
' <<< "$RELEASE_JSON")" || {
  echo "[ERROR] Asset backend-release.tar.gz tidak ditemukan pada release '${TAG}'."
  exit 1
}

curl -fL --progress-bar "${AUTH_ARGS[@]}" -H "Accept: application/octet-stream" "$BE_URL" -o "$TMP_DIR/backend-release.tar.gz"

ALL_SERVICES=(
  user-service
  event-service
  booking-service
  payment-service
  ticket-service
  notification-service
  api-gateway
)

echo "[3/5] Memperbarui 7 binary backend & migrasi (.env & uploads tetap aman)..."
if [[ -f /etc/systemd/system/farnovix@.service ]]; then
  for svc in "${ALL_SERVICES[@]}"; do
    systemctl stop "farnovix@${svc}" 2>/dev/null || true
  done
elif systemctl list-unit-files | grep -q '^farnovix.service'; then
  systemctl stop farnovix || true
fi

mkdir -p "$APP_DIR/backend/target/release" "$APP_DIR/backend/uploads"
tar -xzf "$TMP_DIR/backend-release.tar.gz" -C "$APP_DIR/backend"
chmod +x "$APP_DIR/backend/target/release/"*

if [[ -f "$APP_DIR/deploy/farnovix-ctl.sh" ]]; then
  chmod +x "$APP_DIR/deploy/farnovix-ctl.sh"
  ln -sf "$APP_DIR/deploy/farnovix-ctl.sh" /usr/local/bin/farnovix
  ln -sf "$APP_DIR/deploy/farnovix-ctl.sh" /usr/local/bin/farnovix-menu
  ln -sf "$APP_DIR/deploy/farnovix-ctl.sh" /usr/local/bin/farmovix-menu
fi

if [[ "$SKIP_FRONTEND_BUILD" != "true" && -f "$APP_DIR/frontend/package.json" ]]; then
  echo "[4/5] Build frontend (Vite) langsung di VPS memakai frontend/.env..."
  (cd "$APP_DIR/frontend" && npm ci --no-audit --no-fund && npm run build)
else
  echo "[4/5] Build frontend dilewati."
fi

echo "[5/5] Menyalakan kembali 7 microservice & reload Nginx..."
if [[ -f /etc/systemd/system/farnovix@.service ]]; then
  for svc in "${ALL_SERVICES[@]}"; do
    systemctl start "farnovix@${svc}"
  done
elif systemctl list-unit-files | grep -q '^farnovix.service'; then
  systemctl start farnovix
fi
systemctl reload nginx 2>/dev/null || true

sleep 4
HEALTH_OUT="$(curl -sS http://127.0.0.1:8080/api/v1/health/services || true)"
echo ""
echo "======================================================================"
echo "  FARNOVIX UPDATE SELESAI!"
echo "  Health: ${HEALTH_OUT}"
echo "======================================================================"
