# Panduan Pengujian Empiris di VPS — Platform FARNOVIX (ISO/IEC 25010:2023)

Dokumen ini adalah panduan langkah demi langkah untuk menjalankan seluruh **4 skenario pengujian empiris di VPS Linux (`farnovix.web.id`)** sesuai rancangan eksperimen pada **[revisi_abstrak_farnovix.md](./revisi_abstrak_farnovix.md)** berdasarkan standar kualitas perangkat lunak **ISO/IEC 25010:2023**.

---

## 1. Ringkasan Apa Saja yang Diuji (Selaras Abstrak)

Pengujian difokuskan pada **3 karakteristik & 6 sub-karakteristik ISO/IEC 25010:2023** melalui **4 skenario utama**:

| No | Skenario Eksperimen | Karakteristik ISO/IEC 25010:2023 | Tool / Cara Uji di VPS | Metrik yang Dicatat |
| :---: | :--- | :--- | :--- | :--- |
| **1** | **Peningkatan Beban Bertahap** (*Progressive Load Scaling*: 50 → 150 → 300 → 500 VU) | **Performance Efficiency** (*Time Behaviour* & *Capacity*) | `k6` (`benchmarks/k6/01_progressive_load.js`) ke `127.0.0.1:8080` | *Throughput* (req/s), *Avg*, *p95*, *p99 latency* (ms), *Error rate* (%), batas VU maksimum (*error rate* < 1%) |
| **2** | **Simulasi *Ticket War* Konkuren** (`LOCK_MODE=none` vs `LOCK_MODE=redis` + Uji *Idempotency*) | **Functional Suitability** (*Functional Correctness*) | `k6` (`benchmarks/k6/02_ticket_war.js`, 200 VU berebut 50 tiket) | Jumlah sukses vs ditolak (`409`), insiden **overselling** (`sold - quota`), *overhead latency* lock (ms), duplikasi transaksi |
| **3** | ***Fault Injection* & Pemulihan** (Matikan `notification-service` & `ticket-service` saat transaksi berjalan) | **Reliability** (*Fault Tolerance* & *Recoverability*) | `farnovix stop/start` (atau tombol OFF/ON di `/arct`) + skrip Bash `curl` | % transaksi booking & payment tetap sukses (`200 OK`), isolasi `503`, **MTTR** (detik), **Message Loss** di RabbitMQ (`0`) |
| **4** | **Pelepasan Otomatis TTL Redis & Efisiensi Sumber Daya** (CPU & RAM per layanan saat *Idle* & *Peak*) | **Reliability** (*Recoverability / Anti-Deadlock*) & **Performance Efficiency** (*Resource Utilization*) | `redis-cli SET NX PX` + `ps`/`/proc` + telemetri konsol `/arct` | Waktu *auto-release* TTL (ms), RAM per layanan (MB) & CPU (%) saat *idle* vs *peak* |

*(Ditambah **Checklist Verifikasi Fungsional Keamanan Inti** — Email OTP Resend, Google OAuth 2.0, Cloudflare Turnstile, Webhook SHA-512 Midtrans, & QR HMAC-SHA256 — untuk melengkapi validasi fungsional pada Bab Hasil).*

---

## 2. Persiapan Lingkungan di VPS (Wajib Sebelum Mulai)

> **ATURAN EMAS BENCHMARK:**  
> Jalankan `k6` dan skrip uji **langsung di dalam VPS** menembak **`http://127.0.0.1:8080`** (*origin API Gateway*), **JANGAN** menembak `https://farnovix.web.id`.  
> Tujuannya: (1) menghindari blokir/rate-limit Cloudflare WAF, dan (2) mengukur performa murni *microservices* Rust tanpa gangguan latensi jaringan internet publik.

### 2.1 Login SSH & Catat Spesifikasi VPS (Untuk Bab Metodologi)
```bash
ssh root@IP_VPS_KAMU

# Catat spesifikasi hardware & software VPS untuk tabel Lingkungan Pengujian:
echo "=== OS & KERNEL ===" && uname -a && lsb_release -ds 2>/dev/null || cat /etc/os-release | grep PRETTY_NAME
echo "=== CPU ===" && lscpu | grep -E "Model name|CPU\(s\):"
echo "=== RAM ===" && free -h
echo "=== DISK ===" && df -h /
echo "=== VERSI DB & BROKER ==="
psql --version
redis-server --version
rabbitmqctl version 2>/dev/null || true
```

### 2.2 Install Tool Pengujian (`k6`, `jq`, `bc`) di VPS
```bash
# Install jq & bc (untuk parsing JSON & hitung desimal di Bash)
sudo apt-get update && sudo apt-get install -y jq bc curl gnupg ca-certificates

# Install Grafana k6 resmi di Ubuntu/Debian
sudo gpg -k
sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg \
  --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys C5AD17C747E3415A3642D57D77C6C491D6AC1D69
echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" \
  | sudo tee /etc/apt/sources.list.d/k6.list
sudo apt-get update && sudo apt-get install -y k6

# Verifikasi instalasi
k6 version
```

### 2.3 Cek Status Semua Layanan & Siapkan Folder Hasil
```bash
cd /var/www/farnovix
mkdir -p benchmarks/results

# Pastikan ke-7 Rust microservices + PostgreSQL + Redis + RabbitMQ semua active
sudo farnovix status
```

### 2.4 Backup `.env` & Aktifkan Mode Benchmark Sementara
Di VPS produksi, `TURNSTILE_SECRET_KEY` dan `PAYMENT_PROVIDER=midtrans` aktif. Agar skrip otomatis `k6` & *Fault Injection* tidak ditolak Cloudflare Turnstile atau terkena *rate limit* Midtrans Sandbox:

```bash
# 1. Backup .env produksi agar aman 100%
sudo cp /var/www/farnovix/backend/.env /var/www/farnovix/backend/.env.prod.bak

# 2. Edit sementara untuk sesi pengujian:
#    - Ubah PAYMENT_PROVIDER=mock
#    - Kosongkan TURNSTILE_SECRET_KEY= (tambahkan tanda # di depannya)
#    - Pastikan LOCK_MODE=redis dan LOGIN_OTP=false
sudo nano /var/www/farnovix/backend/.env

# 3. Restart semua microservice agar config benchmark aktif
sudo farnovix restart all
sleep 3
curl -s http://127.0.0.1:8080/api/v1/health/services | jq .
```

### 2.5 Ambil `TICKET_ID` dan Kredensial Admin Asli di VPS
Pastikan kamu menggunakan ID kategori tiket dan slug event yang benar-benar ada di database VPS:

```bash
# Cek daftar event & ambil slug + salah satu ticketCategoryId yang aktif
curl -s http://127.0.0.1:8080/api/v1/events | jq '.data[0] | {title, slug, first_ticket_id: .tickets[0].id, second_ticket_id: .tickets[1].id}'

# Simpan sebagai variabel shell selama sesi SSH ini (ganti sesuai output di atas!)
export TICKET_ID="ISI_UUID_TIKET_DARI_OUTPUT_DI_ATAS"
export ADMIN_EMAIL="admin@farnovix.id"
export ADMIN_PASSWORD="ISI_PASSWORD_ADMIN_VPS_KAMU"
```

---

## 3. Skenario 1 — Peningkatan Beban Bertahap (*Progressive Load Scaling*)

- **Target ISO/IEC 25010:2023:** *Performance Efficiency* → *Time Behaviour* & *Capacity*
- **Tujuan:** Mengukur *throughput* (req/s), *avg latency*, *p95*, *p99 tail latency*, dan *error rate* saat beban pengguna konkuren naik bertahap hingga titik puncak, sekaligus merekam konsumsi CPU & RAM saat beban puncak.

### 3.1 Catat Konsumsi Sumber Daya Saat *Idle* (Baseline Sebelum Uji)
```bash
echo "=== RESOURCE IDLE (BASELINE) ==="
ps -eo comm,pid,%cpu,rss --sort=-rss | grep -E "api-gateway|user-service|event-service|booking-service|payment-service|ticket-service|notification-se" \
  | awk '{printf "%-22s PID=%-7s CPU=%5s%%  RAM=%6.2f MB\n", $1, $2, $3, $4/1024}'
```
*(Catat hasilnya dan ambil screenshot panel kiri **System Telemetry** di `https://farnovix.web.id/arct` saat kondisi Idle).*

### 3.2 Jalankan Uji Beban Bertahap (`50 → 150 → 300 → 500 VU`)
Disarankan ulangi tiap level **minimal 3 kali** lalu ambil rata-ratanya agar data valid secara ilmiah.

```bash
cd /var/www/farnovix

# Level 1: 50 Virtual Users
k6 run -e BASE_URL=http://127.0.0.1:8080 -e PEAK_VUS=50 -e TICKET_ID="$TICKET_ID" benchmarks/k6/01_progressive_load.js
cp benchmarks/results/01_progressive_load.json benchmarks/results/01_load_50vu.json

# Level 2: 150 Virtual Users
k6 run -e BASE_URL=http://127.0.0.1:8080 -e PEAK_VUS=150 -e TICKET_ID="$TICKET_ID" benchmarks/k6/01_progressive_load.js
cp benchmarks/results/01_progressive_load.json benchmarks/results/01_load_150vu.json

# Level 3: 300 Virtual Users
k6 run -e BASE_URL=http://127.0.0.1:8080 -e PEAK_VUS=300 -e TICKET_ID="$TICKET_ID" benchmarks/k6/01_progressive_load.js
cp benchmarks/results/01_progressive_load.json benchmarks/results/01_load_300vu.json

# Level 4: 500 Virtual Users (uji batas kapasitas; buka terminal SSH ke-2 untuk catat CPU & RAM saat puncak!)
k6 run -e BASE_URL=http://127.0.0.1:8080 -e PEAK_VUS=500 -e TICKET_ID="$TICKET_ID" benchmarks/k6/01_progressive_load.js
cp benchmarks/results/01_progressive_load.json benchmarks/results/01_load_500vu.json
```

> **Tips Merekam CPU & RAM Saat Beban Puncak (Terminal SSH ke-2):**  
> Saat `PEAK_VUS=300` atau `500` sedang berjalan di fase puncak (detik ke-45 s/d ke-70), jalankan perintah pemantau di Terminal 2:
> ```bash
> for i in $(seq 1 15); do
>   echo "--- Sample $i ($(date +%H:%M:%S)) ---"
>   ps -eo comm,pid,%cpu,rss | grep -E "api-gateway|user-service|event-service|booking-service|payment-service|ticket-service|notification-se" \
>     | awk '{printf "%-22s CPU=%5s%%  RAM=%6.2f MB\n", $1, $3, $4/1024}'
>   sleep 2
> done | tee /var/www/farnovix/benchmarks/results/04_peak_resources.log
> ```
> *(Sekaligus buka halaman `https://farnovix.web.id/arct` di browser laptopmu dan screenshot saat paket trafik mengalir & grafik CPU/RAM naik!)*

---

## 4. Skenario 2 — Simulasi *Ticket War* Konkuren (`LOCK_MODE=none` vs `LOCK_MODE=redis`)

- **Target ISO/IEC 25010:2023:** *Functional Suitability* → *Functional Correctness*
- **Tujuan:** Membuktikan secara empiris bahwa tanpa distributed lock (`LOCK_MODE=none`) lonjakan 200 pembeli bersamaan berebut 50 tiket dapat memicu *race condition* / *overselling*, sedangkan dengan *Redis Distributed Locking* (`LOCK_MODE=redis`) insiden *overselling* ditekan menjadi **0 tiket (100% akurat)**, sekaligus mengukur *overhead latency* lock.

### 4.1 Bagian 2A — Baseline TANPA Lock (`LOCK_MODE=none`)
```bash
# 1. Ubah LOCK_MODE menjadi none di backend/.env
sudo sed -i 's/^LOCK_MODE=.*/LOCK_MODE=none/' /var/www/farnovix/backend/.env
sudo farnovix restart booking-service
sleep 2

# Pastikan lockMode terbaca "none"
curl -s "http://127.0.0.1:8080/api/v1/bookings/quota/$TICKET_ID" | jq '.data | {quota, sold, lockMode}'

# 2. Jalankan Ticket War: 200 VU serentak memperebutkan 50 tiket
cd /var/www/farnovix
k6 run \
  -e BASE_URL=http://127.0.0.1:8080 \
  -e QUOTA=50 \
  -e VUS=200 \
  -e TICKET_ID="$TICKET_ID" \
  -e ADMIN_EMAIL="$ADMIN_EMAIL" \
  -e ADMIN_PASSWORD="$ADMIN_PASSWORD" \
  -e LOCK_TAG=none \
  benchmarks/k6/02_ticket_war.js

# Lihat ringkasan JSON hasilnya
cat benchmarks/results/02_ticket_war_none.json
```

### 4.2 Bagian 2B — Dengan *Redis Distributed Locking* (`LOCK_MODE=redis`)
```bash
# 1. Kembalikan LOCK_MODE menjadi redis di backend/.env
sudo sed -i 's/^LOCK_MODE=.*/LOCK_MODE=redis/' /var/www/farnovix/backend/.env
sudo farnovix restart booking-service
sleep 2

# Pastikan lockMode terbaca "redis"
curl -s "http://127.0.0.1:8080/api/v1/bookings/quota/$TICKET_ID" | jq '.data | {quota, sold, lockMode}'

# 2. Jalankan Ticket War yang sama persis: 200 VU serentak memperebutkan 50 tiket
cd /var/www/farnovix
k6 run \
  -e BASE_URL=http://127.0.0.1:8080 \
  -e QUOTA=50 \
  -e VUS=200 \
  -e TICKET_ID="$TICKET_ID" \
  -e ADMIN_EMAIL="$ADMIN_EMAIL" \
  -e ADMIN_PASSWORD="$ADMIN_PASSWORD" \
  -e LOCK_TAG=redis \
  benchmarks/k6/02_ticket_war.js

# Bandingkan langsung hasil none vs redis!
cat benchmarks/results/02_ticket_war_redis.json
```

*(Opsional: ulangi Bagian 2B dengan `-e FULL_CHECKOUT=true -e LOCK_TAG=redis_full` untuk menguji alur penuh Booking → Payment Charge → Webhook Simulation → Penerbitan E-Ticket QR secara bersamaan).*

### 4.3 Bagian 2C — Verifikasi *Idempotency Key* (Bebas Duplikasi Order)
Kirim 2 request POST identik dengan header `Idempotency-Key` yang sama dan pastikan keduanya mengembalikan `orderCode` yang **sama persis** (tidak membuat 2 pesanan):

```bash
IDEM_KEY="idem-test-$(date +%s)"
PAYLOAD="{\"ticketCategoryId\":\"$TICKET_ID\",\"qty\":1,\"buyerName\":\"Idem Test\",\"buyerEmail\":\"idem@test.id\",\"buyerPhone\":\"081200000000\",\"participantNames\":[\"Idem Test\"]}"

R1=$(curl -s -X POST http://127.0.0.1:8080/api/v1/bookings -H "Content-Type: application/json" -H "Idempotency-Key: $IDEM_KEY" -d "$PAYLOAD")
R2=$(curl -s -X POST http://127.0.0.1:8080/api/v1/bookings -H "Content-Type: application/json" -H "Idempotency-Key: $IDEM_KEY" -d "$PAYLOAD")

echo "Request 1 orderCode: $(echo "$R1" | jq -r '.data.orderCode')"
echo "Request 2 orderCode: $(echo "$R2" | jq -r '.data.orderCode')"
```
> **Kriteria Lulus:** `Request 1 orderCode` == `Request 2 orderCode`, dan kuota berkurang hanya `1` tiket.

---

## 5. Skenario 3 — *Fault Injection* & Pemulihan Layanan (*MTTR* + *Zero Message Loss*)

- **Target ISO/IEC 25010:2023:** *Reliability* → *Fault Tolerance* & *Recoverability*
- **Tujuan:** Membuktikan bahwa mematikan layanan hilir (`notification-service` atau `ticket-service`) **tidak mengganggu** transaksi pemesanan & pembayaran (*fault isolation*), pesan `payment.completed` aman tertampung di antrean RabbitMQ (*Transactional Outbox*), serta mengukur **MTTR** (waktu pemulihan dalam detik) dan **0% *message loss*** saat layanan dinyalakan kembali.

### 5.1 Jalankan Eksperimen *Fault Injection* di VPS (Bash Siap Pakai)
Salin & jalankan blok perintah ini di VPS (uji pertama untuk `TARGET="notification-service"`, lalu ulangi dengan `TARGET="ticket-service"`):

```bash
TARGET="notification-service"   # Ulangi juga dengan TARGET="ticket-service"
TX_COUNT=10
BASE="http://127.0.0.1:8080"

echo "=== [1/5] Cek Baseline Sebelum Fault Injection ($TARGET) ==="
BEFORE_NOTIF=$(curl -s "$BASE/api/v1/notifications/stats" | jq -r '.data.total // 0')
echo "Baseline notification_logs: $BEFORE_NOTIF"

echo "=== [2/5] Matikan $TARGET (Fault Injection) ==="
sudo farnovix stop "$TARGET"
sleep 2
curl -s "$BASE/api/v1/health/services" | jq '.data.services'

echo "=== [3/5] Kirim $TX_COUNT Transaksi Booking + Payment Saat $TARGET MATI ==="
OK=0
ORDER_CODES=()
for i in $(seq 1 $TX_COUNT); do
  IDEM="fi-$(date +%s%N)-$i"
  B=$(curl -s -X POST "$BASE/api/v1/bookings" \
    -H "Content-Type: application/json" -H "Idempotency-Key: $IDEM" \
    -d "{\"ticketCategoryId\":\"$TICKET_ID\",\"qty\":1,\"buyerName\":\"Fault User $i\",\"buyerEmail\":\"fault$i@test.id\",\"buyerPhone\":\"081200001111\",\"participantNames\":[\"Fault User $i\"]}")
  ORDER_CODE=$(echo "$B" | jq -r '.data.orderCode // empty')
  if [ -n "$ORDER_CODE" ]; then
    CHARGE_BODY=$(echo "$B" | jq '{bookingId:.data.id, orderCode:.data.orderCode, organizerId:.data.organizerId, eventId:.data.eventId, ticketCategoryId:.data.ticketCategoryId, ticketName:.data.ticketName, qty:.data.qty, buyerName:.data.buyerName, buyerEmail:.data.buyerEmail, participants:.data.participants, paymentMethod:"qris", grossAmount:.data.total, serviceFee:.data.fee, expiresAt:.data.expiresAt, paymentSignature:.data.paymentSignature}')
    curl -s -o /dev/null -X POST "$BASE/api/v1/payments/charge" -H "Content-Type: application/json" -H "Idempotency-Key: $IDEM-pay" -d "$CHARGE_BODY"
    PAY_HTTP=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/v1/payments/$ORDER_CODE/simulate-pay")
    if [ "$PAY_HTTP" = "200" ] || [ "$PAY_HTTP" = "201" ]; then
      OK=$((OK + 1))
      ORDER_CODES+=("$ORDER_CODE")
    fi
  fi
done
echo "Transaksi Sukses Saat $TARGET MATI: $OK / $TX_COUNT"

echo "=== [4/5] Nyalakan Kembali $TARGET & Ukur MTTR ==="
T_START=$(date +%s%3N)
sudo farnovix start "$TARGET"
for attempt in $(seq 1 60); do
  ST=$(curl -s "$BASE/api/v1/health/services" | jq -r ".data.services.\"$TARGET\" // \"down\"")
  if [ "$ST" = "ok" ]; then
    T_END=$(date +%s%3N)
    MTTR=$(echo "scale=2; ($T_END - $T_START) / 1000" | bc)
    echo "Service $TARGET PULIH (ok) dalam MTTR = ${MTTR} detik"
    break
  fi
  sleep 0.25
done

echo "=== [5/5] Tunggu RabbitMQ Drain (5 detik) & Verifikasi Zero Message Loss ==="
sleep 5
if [ "$TARGET" = "notification-service" ]; then
  AFTER_NOTIF=$(curl -s "$BASE/api/v1/notifications/stats" | jq -r '.data.total // 0')
  DELIVERED=$((AFTER_NOTIF - BEFORE_NOTIF))
  echo "Notifikasi terproses pasca pemulihan: $DELIVERED / $OK (Message Loss = $((OK - DELIVERED)))"
else
  DELIVERED=0
  for code in "${ORDER_CODES[@]}"; do
    CNT=$(curl -s "$BASE/api/v1/tickets/order/$code" | jq '.data | length')
    [ "${CNT:-0}" -gt 0 ] && DELIVERED=$((DELIVERED + 1))
  done
  echo "E-Ticket terbit pasca pemulihan: $DELIVERED / $OK (Message Loss = $((OK - DELIVERED)))"
fi
```

*(Bonus bukti visual untuk presentasi & jurnal: kamu juga bisa mempraktikkan matikan/nyalakan service lewat tombol **OFF / ON** di konsol `https://farnovix.web.id/arct` dan screenshot node berwarna merah terisolasi sementara `booking-service` & `payment-service` tetap hijau ON!)*

---

## 6. Skenario 4 — Pelepasan Otomatis TTL *Lock* Redis & Efisiensi Sumber Daya

- **Target ISO/IEC 25010:2023:** *Reliability* (*Recoverability / Anti-Deadlock*) & *Performance Efficiency* (*Resource Utilization*)
- **Tujuan:** Membuktikan *lock* Redis dengan TTL (`SET NX PX`) otomatis lepas ketika sebuah *worker* mengalami *crash* tanpa sempat memanggil `DEL` (mencegah *deadlock* permanen), serta merangkum efisiensi CPU & RAM ke-7 layanan Rust.

### 6.1 Bagian 4A — Uji *Auto-Release* TTL *Lock* Redis (`3000 ms`)
```bash
TTL_MS=3000
KEY="lock:quota:ttl-exp-$(date +%s)"

echo "=== Uji Pelepasan Otomatis TTL Lock Redis (Target TTL = ${TTL_MS} ms) ==="
T0=$(date +%s%3N)

# 1. Worker A mengunci resource lalu disimulasikan CRASH (tidak pernah memanggil DEL)
R1=$(redis-cli SET "$KEY" "crashed-worker-A" NX PX "$TTL_MS")
# 2. Worker B mencoba mengunci key yang sama segera -> harus ditolak (kosong/nil)
R2=$(redis-cli SET "$KEY" "competing-worker-B" NX PX "$TTL_MS")
echo "1. Worker A acquire lock      : $R1 (harus OK)"
echo "2. Worker B saat masih terkunci: '${R2}' (harus kosong/nil)"

# 3. Polling tiap 50ms sampai TTL habis dan Worker C berhasil mengambil lock kembali
while true; do
  R3=$(redis-cli SET "$KEY" "recovered-worker-C" NX PX 2000)
  if [ "$R3" = "OK" ]; then
    T1=$(date +%s%3N)
    ELAPSED=$((T1 - T0))
    echo "3. Auto-released & re-acquired: OK dalam ${ELAPSED} ms (Target TTL: ${TTL_MS} ms)"
    break
  fi
  sleep 0.05
done

# Bersihkan key uji
redis-cli DEL "$KEY" >/dev/null
```
> **Kriteria Lulus:** `R1 = OK`, `R2 = ''` (tertolak), dan `R3 = OK` tepat sekitar `3000–3150 ms` (*0 deadlock*).

### 6.2 Bagian 4B — Audit Telemetri Sumber Daya Per Layanan (Idle vs Peak)
Ambil snapshot JSON lengkap langsung dari endpoint telemetri `/arct` (atau `ps`) untuk tabel efisiensi sumber daya:
```bash
# Cara cepat tanpa token langsung dari OS Linux (/proc RSS & CPU):
ps -eo comm,pid,%cpu,rss --sort=comm | grep -E "api-gateway|user-service|event-service|booking-service|payment-service|ticket-service|notification-se" \
  | awk 'BEGIN{printf "%-22s %-8s %-8s %-10s\n","SERVICE","PID","CPU(%)","RAM(MB)"; sum=0} {ram=$4/1024; sum+=ram; printf "%-22s %-8s %-8s %-10.2f\n",$1,$2,$3,ram} END{printf "TOTAL 7 RUST SERVICES RAM: %.2f MB (Rata-rata: %.2f MB/service)\n", sum, sum/7}'
```

---

## 7. Checklist Verifikasi Fitur Keamanan & Integrasi Inti (Setelah Kembali ke Mode Produksi)

Sebelum mengakhiri sesi pengujian, **kembalikan `.env` produksi dulu** (Langkah 8 di bawah), lalu verifikasi 5 fungsi inti dari browser (`https://farnovix.web.id`):

- [ ] **Cloudflare Turnstile & Email OTP (Resend):** Daftar akun baru di `/register` → Turnstile auto-check lolos → 6-digit OTP masuk ke inbox email → masukkan OTP → modal *Akun Terverifikasi!* muncul & redirect otomatis ke dashboard.
- [ ] **Google OAuth 2.0:** Login dengan tombol **Masuk dengan Google** → token JWT terbit & masuk akun dengan benar.
- [ ] **Midtrans Snap (SHA-512 Webhook) & Kunci E-Ticket Pending:** Checkout event → popup Snap terbuka otomatis → tutup popup → buka `/my-ticket` → pastikan pesanan `PENDING` **terkunci** (QR belum bisa dibuka) dan tersedia tombol `Buka Halaman Bayar` & `Batalkan Pesanan` (membatalkan melepaskan kuota kembali).
- [ ] **E-Ticket QR HMAC-SHA256 & Check-In Atomik:** Selesaikan pembayaran Sandbox Midtrans → status berubah `PAID` otomatis via webhook → QR E-Ticket terbuka → scan pertama di `/staff/scanner` berstatus **VALID**, scan kedua kalinya langsung ditolak dengan status **SUDAH DIGUNAKAN**.
- [ ] **Konsol Observabilitas `/arct`:** Buka `https://farnovix.web.id/arct` (mode 3D & 2D, aktifkan tombol **LIVE**) → buka tab kedua dan klik halaman event/daftar → paket aliran data muncul secara *real-time* (<5 ms via SSE).

---

## 8. Wajib: Kembalikan VPS ke Mode Produksi Setelah Uji Selesai

```bash
# 1. Restore .env produksi (mengaktifkan kembali Midtrans & Cloudflare Turnstile)
sudo cp /var/www/farnovix/backend/.env.prod.bak /var/www/farnovix/backend/.env

# 2. Restart seluruh microservice backend
sudo farnovix restart all
sleep 3
sudo farnovix status

# 3. Kembalikan kuota tiket uji ke angka normal jika perlu (atau lewat Dashboard Organizer)
```

---

## 9. Template Tabel Pencatatan Hasil (Siap Masuk Bab 4 & Abstrak Jurnal)

### Tabel 1 — Hasil Skenario 1 (*Performance Efficiency: Time Behaviour & Capacity*)
| Beban Konkuren (VU) | Total Request | Throughput (req/s) | Avg Latency (ms) | p95 Latency (ms) | p99 Latency (ms) | Error Rate (%) |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 50 VU | | | | | | |
| 150 VU | | | | | | |
| 300 VU | | | | | | |
| 500 VU | | | | | | |

### Tabel 2 — Hasil Skenario 2 (*Functional Correctness: Ticket War 200 VU vs 50 Kuota*)
| Mode Penguncian | Kuota Awal | Sukses Booking | Ditolak (`409`/`429`) | Insiden *Overselling* | Avg Latency (ms) | p95 Latency (ms) | Overhead Lock (ms) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Tanpa Lock (`LOCK_MODE=none`) | 50 | | | | | | — (Baseline) |
| Redis Distributed Lock (`LOCK_MODE=redis`) | 50 | | | **0** | | | |

### Tabel 3 — Hasil Skenario 3 (*Reliability: Fault Injection, MTTR, & Zero Message Loss*)
| Layanan Dihentikan | Transaksi Uji Saat Mati | Sukses Checkout + Payment (%) | Status Gateway (Isolasi) | Waktu Pemulihan / MTTR (detik) | Pesan Terkirim Pasca Pulih | *Message Loss* |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `notification-service` | 10 | | `down` / `503` (lainnya `ok`) | | | **0** |
| `ticket-service` | 10 | | `down` / `503` (lainnya `ok`) | | | **0** |

### Tabel 4 — Hasil Skenario 4A (*TTL Auto-Release*) & 4B (*Resource Utilization Per Layanan*)
- **TTL Auto-Release Redis:** Target TTL `3000 ms` → Terlepas otomatis & *re-acquired* dalam `[____] ms` (*Deadlock*: **0**).

| Microservice Rust | Port | RAM Idle (MB) | RAM Peak (MB) | CPU Idle (%) | CPU Peak (%) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `api-gateway` | 8080 | | | | |
| `user-service` | 8081 | | | | |
| `event-service` | 8082 | | | | |
| `booking-service` | 8083 | | | | |
| `payment-service` | 8084 | | | | |
| `ticket-service` | 8085 | | | | |
| `notification-service` | 8086 | | | | |
| **Total / Rata-rata** | — | | | | |

---

### Pengisian Akhir ke Abstrak (`docs/revisi_abstrak_farnovix.md`)
Begitu keempat tabel di atas sudah terisi angka asli dari VPS, pindahkan angkanya ke template kalimat akhir abstrak:

> *"Berdasarkan evaluasi ISO/IEC 25010:2023, hasil eksperimen menunjukkan bahwa pada aspek Performance Efficiency arsitektur microservices FARNOVIX berbasis Rust mampu melayani beban hingga `[___]` pengguna konkuren dengan throughput puncak `[___]` req/detik, p95 latency `[___]` ms, p99 latency `[___]` ms, serta rata-rata konsumsi RAM hanya `[___]` MB per layanan. Pada aspek Functional Correctness, penerapan Redis Distributed Locking menekan insiden overselling dari `[___]` tiket (tanpa lock) menjadi 0 tiket (100% akurat) dengan overhead latensi `[___]` ms. Pada aspek Reliability, pengujian fault injection membuktikan penghentian layanan hilir mempertahankan keberhasilan pemesanan dan pembayaran sebesar `[___]`% tanpa kehilangan pesan pada RabbitMQ serta rata-rata waktu pemulihan (MTTR) `[___]` detik."*
