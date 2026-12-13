#!/usr/bin/env bash
# ==============================================================================
# farnovix / farnovix-menu — CLI & Menu Interaktif Manajemen VPS Farnovix
# Terpasang otomatis di /usr/local/bin/farnovix & /usr/local/bin/farnovix-menu
# ==============================================================================
set -euo pipefail

APP_DIR="${FARNOVIX_APP_DIR:-/var/www/farnovix}"
BACKEND_DIR="$APP_DIR/backend"
FRONTEND_DIR="$APP_DIR/frontend"
ALL_SERVICES=(
  user-service
  event-service
  booking-service
  payment-service
  ticket-service
  notification-service
  api-gateway
)

require_root() {
  if [[ "${EUID}" -ne 0 ]]; then
    exec sudo "$0" "$@"
  fi
}

resolve_svc() {
  case "${1:-}" in
    1|user|user-service) echo "user-service" ;;
    2|event|event-service) echo "event-service" ;;
    3|booking|booking-service) echo "booking-service" ;;
    4|payment|payment-service) echo "payment-service" ;;
    5|ticket|ticket-service) echo "ticket-service" ;;
    6|notification|notif|notification-service) echo "notification-service" ;;
    7|gateway|api-gateway) echo "api-gateway" ;;
    *)
      echo "[ERROR] Service tidak dikenal: '${1:-}'" >&2
      echo "Daftar service: ${ALL_SERVICES[*]}" >&2
      exit 1
      ;;
  esac
}

show_status() {
  echo "======================================================================"
  echo "  FARNOVIX SERVICES STATUS"
  echo "======================================================================"
  printf "  %-24s %-12s %s\n" "SERVICE" "SYSTEMD" "PID"
  echo "  ------------------------------------------------------------"
  for svc in "${ALL_SERVICES[@]}"; do
    st="$(systemctl is-active "farnovix@${svc}" 2>/dev/null || true)"
    pid="$(systemctl show -p MainPID --value "farnovix@${svc}" 2>/dev/null || echo 0)"
    [[ "$pid" == "0" ]] && pid="-"
    printf "  %-24s %-12s %s\n" "$svc" "$st" "$pid"
  done
  echo "  ------------------------------------------------------------"
  for infra in postgresql redis-server rabbitmq-server nginx; do
    st="$(systemctl is-active "$infra" 2>/dev/null || true)"
    printf "  %-24s %-12s\n" "$infra" "$st"
  done
  echo "======================================================================"
  echo -n "  API Health: "
  curl -sS --max-time 3 http://127.0.0.1:8080/api/v1/health/services || echo "(api-gateway tidak merespons)"
  echo ""
}

pick_service_interactive() {
  echo ""
  echo "Pilih service:"
  echo "  1) user-service"
  echo "  2) event-service"
  echo "  3) booking-service"
  echo "  4) payment-service"
  echo "  5) ticket-service"
  echo "  6) notification-service"
  echo "  7) api-gateway"
  echo "  0) Batal"
  read -rp "Nomor service [0-7]: " SNUM
  if [[ "$SNUM" == "0" || -z "$SNUM" ]]; then
    echo ""
    return
  fi
  resolve_svc "$SNUM"
}

run_service_action() {
  local action="$1"
  local target="$2"
  if [[ "$target" == "all" ]]; then
    for svc in "${ALL_SERVICES[@]}"; do
      systemctl "$action" "farnovix@${svc}"
      echo "[OK] ${action} farnovix@${svc}"
    done
  else
    local svc
    svc="$(resolve_svc "$target")"
    systemctl "$action" "farnovix@${svc}"
    echo "[OK] ${action} farnovix@${svc}"
  fi
}

edit_backend_env() {
  "${EDITOR:-nano}" "$BACKEND_DIR/.env"
  read -rp "Restart semua microservice backend agar perubahan .env aktif? [Y/n]: " ANS
  if [[ "${ANS,,}" != "n" ]]; then
    run_service_action restart all
    sleep 3
    echo -n "[OK] Health: "
    curl -sS --max-time 3 http://127.0.0.1:8080/api/v1/health/services || true
    echo ""
  fi
}

edit_frontend_env() {
  "${EDITOR:-nano}" "$FRONTEND_DIR/.env"
  read -rp "Build ulang frontend (Vite) agar perubahan frontend/.env aktif? [Y/n]: " ANS
  if [[ "${ANS,,}" != "n" ]]; then
    (cd "$FRONTEND_DIR" && npm run build)
    systemctl reload nginx 2>/dev/null || true
    echo "[OK] Frontend selesai di-build ulang & Nginx di-reload."
  fi
}

interactive_menu() {
  require_root menu
  while true; do
    echo ""
    echo "======================================================================"
    echo "  FARNOVIX VPS CONTROL PANEL (farnovix-menu)"
    echo "======================================================================"
    echo "  1) Lihat status semua service      (farnovix status)"
    echo "  2) Restart semua service           (farnovix restart all)"
    echo "  3) Matikan 1 service               (farnovix stop <service>)"
    echo "  4) Nyalakan 1 service              (farnovix start <service>)"
    echo "  5) Restart 1 service               (farnovix restart <service>)"
    echo "  6) Lihat log live 1 service        (farnovix logs <service>)"
    echo "  7) Edit backend/.env + restart     (farnovix env)"
    echo "  8) Edit frontend/.env + build Vite (farnovix env-web)"
    echo "  9) Update ke build terbaru         (farnovix-update)"
    echo "  0) Keluar"
    echo "======================================================================"
    read -rp "Pilih menu [0-9]: " CHOICE
    case "$CHOICE" in
      1) show_status ;;
      2) run_service_action restart all ;;
      3)
        SVC="$(pick_service_interactive)"
        [[ -n "$SVC" ]] && run_service_action stop "$SVC"
        ;;
      4)
        SVC="$(pick_service_interactive)"
        [[ -n "$SVC" ]] && run_service_action start "$SVC"
        ;;
      5)
        SVC="$(pick_service_interactive)"
        [[ -n "$SVC" ]] && run_service_action restart "$SVC"
        ;;
      6)
        SVC="$(pick_service_interactive)"
        if [[ -n "$SVC" ]]; then
          echo "[INFO] Tekan Ctrl+C untuk kembali ke menu..."
          journalctl -u "farnovix@${SVC}" -n 50 -f || true
        fi
        ;;
      7) edit_backend_env ;;
      8) edit_frontend_env ;;
      9) bash "$APP_DIR/deploy/update.sh" ;;
      0|q|Q)
        echo "Keluar dari farnovix-menu."
        exit 0
        ;;
      *)
        echo "[INFO] Pilihan tidak valid, masukkan angka 0-9."
        ;;
    esac
    read -rp "Tekan Enter untuk kembali ke menu..." _
  done
}

usage() {
  cat <<'EOF'
Farnovix VPS CLI — Pemakaian:
  farnovix-menu                      Buka menu interaktif lengkap
  farnovix status                    Lihat status semua 7 microservice + DB/Redis/RabbitMQ/Nginx
  farnovix start [service|all]       Nyalakan 1 service (mis: farnovix start payment) atau semua
  farnovix stop [service|all]        Matikan 1 service (mis: farnovix stop payment) atau semua
  farnovix restart [service|all]     Restart 1 service atau semua microservice
  farnovix logs <service>            Lihat log live (mis: farnovix logs user)
  farnovix env                       Edit backend/.env lalu otomatis tawarkan restart backend
  farnovix env-web                   Edit frontend/.env lalu otomatis tawarkan build ulang Vite
  farnovix update                    Jalankan farnovix-update (tarik build terbaru)

Nama singkat service: user | event | booking | payment | ticket | notification | gateway
EOF
}

INVOKED_AS="$(basename "$0")"
if [[ "$INVOKED_AS" == "farnovix-menu" || "$INVOKED_AS" == "farmovix-menu" ]]; then
  interactive_menu
  exit 0
fi

CMD="${1:-menu}"
TARGET="${2:-all}"

case "$CMD" in
  menu)
    interactive_menu
    ;;
  status)
    show_status
    ;;
  start|stop|restart)
    require_root "$@"
    run_service_action "$CMD" "$TARGET"
    ;;
  logs)
    if [[ "$TARGET" == "all" ]]; then
      echo "Pilih nama service, contoh: farnovix logs user"
      exit 1
    fi
    svc="$(resolve_svc "$TARGET")"
    journalctl -u "farnovix@${svc}" -n 60 -f
    ;;
  env)
    require_root "$@"
    edit_backend_env
    ;;
  env-web)
    require_root "$@"
    edit_frontend_env
    ;;
  update)
    require_root "$@"
    exec "$APP_DIR/deploy/update.sh"
    ;;
  help|-h|--help)
    usage
    ;;
  *)
    usage
    ;;
esac
