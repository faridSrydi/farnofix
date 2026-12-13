#!/usr/bin/env bash
# ==============================================================================
# FARNOVIX Production Backup — Daily Compressed Dump for All 6 Isolated DBs
# Usage:
#   chmod +x deploy/backup-postgres.sh
#   ./deploy/backup-postgres.sh
# Crontab example (daily at 02:00 WIB):
#   0 2 * * * /opt/farnovix/deploy/backup-postgres.sh >> /var/log/farnovix-backup.log 2>&1
# ==============================================================================
set -euo pipefail

BACKUP_ROOT="${BACKUP_ROOT:-/var/backups/farnovix}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
PG_USER="${PG_USER:-farnovix}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DEST="${BACKUP_ROOT}/${STAMP}"

mkdir -p "${DEST}"

declare -A DBS=(
  ["farnovix-user-db"]="farnovix_user_db"
  ["farnovix-event-db"]="farnovix_event_db"
  ["farnovix-booking-db"]="farnovix_booking_db"
  ["farnovix-payment-db"]="farnovix_payment_db"
  ["farnovix-ticket-db"]="farnovix_ticket_db"
  ["farnovix-notification-db"]="farnovix_notification_db"
)

for container in "${!DBS[@]}"; do
  db="${DBS[$container]}"
  out="${DEST}/${db}.sql.gz"
  echo "[backup] ${container} (${db}) -> ${out}"
  docker exec "${container}" pg_dump -U "${PG_USER}" -d "${db}" --no-owner --no-acl | gzip -9 > "${out}"
done

# Backup uploaded images volume if present
if docker volume inspect farnovix-web-v2_event_uploads >/dev/null 2>&1; then
  docker run --rm -v farnovix-web-v2_event_uploads:/src:ro -v "${DEST}":/dest alpine \
    tar czf /dest/event_uploads.tar.gz -C /src .
fi

# Prune old backups
find "${BACKUP_ROOT}" -mindepth 1 -maxdepth 1 -type d -mtime +"${RETENTION_DAYS}" -exec rm -rf {} +
echo "[backup] Completed cleanly at $(date -u +%Y-%m-%dT%H:%M:%SZ)"
