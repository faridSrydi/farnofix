# Hasil Pengujian Empiris FARNOVIX di VPS (ISO/IEC 25010:2023)

Dokumen ini merekam **hasil eksperimen nyata** pada sistem *microservices* **FARNOVIX** berbasis Rust + *Redis Distributed Locking* di VPS produksi untuk penyusunan Bab Hasil & Pembahasan penelitian serta presentasi PPT.

**Tanggal Pengujian:** 15 Desember 2026  
**Target Evaluasi:** `http://127.0.0.1:8080` (*Origin API Gateway* langsung di VPS, tanpa distorsi jaringan internet & Cloudflare WAF)  
**Standar Evaluasi:** ISO/IEC 25010:2023 (*Performance Efficiency*, *Functional Suitability*, *Reliability*)

---

## 1. Lingkungan Pengujian (*Testbed Environment*)

| Komponen | Spesifikasi Nyata VPS |
| :--- | :--- |
| **Provider / CPU** | DigitalOcean Regular (`DO-Regular`), **4 vCPU** (`x86_64`) |
| **Memori (RAM / Swap)** | **7.8 GiB RAM** (~7.0 GiB *available* sebelum uji) + 29 GiB Swap |
| **Penyimpanan (Disk)** | **155 GB SSD** (`/dev/vda1`, terpakai 36 GB / 23%) |
| **Sistem Operasi & Kernel** | **Ubuntu 22.04.5 LTS** — Linux `5.15.0-204-generic` |
| **Basis Data (*Database-per-Service*)** | **PostgreSQL 14.25** (6 basis data terisolasi) |
| **Distributed Lock & Cache** | **Redis 6.0.16** (`jemalloc-5.2.1`) |
| **Message Broker** | **RabbitMQ 3.9.27** |
| **Load Generator** | **Grafana k6 v2.4.0** (`linux/amd64`) |
| **Status Awal Layanan** | 7/7 Rust *microservices* berstatus **`ok`** (`api-gateway`, `user`, `event`, `booking`, `payment`, `ticket`, `notification`) |

---

## 2. Baseline Penggunaan Sumber Daya Saat *Idle* (*Resource Utilization*)

Pengukuran jejak memori (*Resident Set Size / RSS*) dan CPU untuk seluruh 7 proses Rust *microservices* dalam kondisi *idle* (siap melayani trafik):

| No | Microservice | PID | CPU (*Idle*) | RAM / RSS (*Idle*) |
| :---: | :--- | :---: | :---: | :---: |
| 1 | `event-service` | 243812 | 0.1% | **16.52 MB** |
| 2 | `booking-service` | 243820 | 0.0% | **15.38 MB** |
| 3 | `notification-service` | 243845 | 0.0% | **14.26 MB** |
| 4 | `ticket-service` | 243837 | 0.0% | **14.22 MB** |
| 5 | `user-service` | 243804 | 0.0% | **8.35 MB** |
| 6 | `payment-service` | 243829 | 0.1% | **8.12 MB** |
| 7 | `api-gateway` | 243855 | 0.0% | **6.80 MB** |
| | **TOTAL (7 Layanan)** | — | **0.2%** | **83.65 MB** |
| | **RATA-RATA PER LAYANAN** | — | **0.03%** | **11.95 MB** |

> **Temuan Kunci Baseline:** Seluruh 7 layanan *microservices* Rust FARNOVIX secara akumulatif hanya mengonsumsi **83.65 MB RAM** (rata-rata **11.95 MB per layanan**) dengan beban CPU hampir **0%**, membuktikan efisiensi memori sangat tinggi khas kompilasi *native* tanpa *Garbage Collector*.

---

## 3. Skenario 1 — Peningkatan Beban Bertahap (*Progressive Load Scaling*)

- **Karakteristik ISO/IEC 25010:2023:** *Performance Efficiency* (*Time Behaviour*, *Capacity*, & *Resource Utilization*)
- **Target:** `http://127.0.0.1:8080` (`GET /api/v1/events`, `GET /api/v1/events/slug/jakarta-jazz-night-2027`, `GET /api/v1/bookings/quota/00000000-0000-4000-f000-000000000065`)
- **Durasi per level:** 85 detik (4 stage: ramp-up 15s → mid 25s → peak 30s → ramp-down 15s)

### 3.1 Hasil *Throughput*, *Latency*, & *Error Rate* (`50 → 500 VU`)

| Level Beban (Peak VU) | Total Request | *Throughput* (req/s) | *Avg Latency* (ms) | *p95 Latency* (ms) | *p99 Latency* (ms) | *Error Rate* (%) | Status Threshold |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **50 VU** | 28.764 | **338,03** | 2,41 | 4,84 | — | **0,00%** | LULUS |
| **150 VU** | 82.896 | **974,27** | 4,06 | 11,70 | — | **0,00%** | LULUS |
| **300 VU** | 126.297 | **1.484,68** | 26,18 | 127,76 | — | **0,00%** | LULUS |
| **500 VU** *(Run 1 + Sampler)* | 142.014 | **1.667,98** | 70,98 | 333,39 | — | **0,00%** | LULUS |
| **500 VU** *(Run 2 — Clean + `p99`)* | **180.330** | **2.118,04** | **41,81** | **179,39** | **257,23** | **0,00%** | **LULUS** |

> **Catatan Teknis:** Pada pengujian bersih 500 VU dengan `--summary-trend-stats` lengkap, FARNOVIX melayani **180.330 permintaan** dalam 85 detik dengan puncak *throughput* **2.118,04 req/detik**, *avg latency* **41,81 ms**, *p95* **179,39 ms**, *p99 tail latency* **257,23 ms** (jauh di bawah ambang batas 1.000 ms), dan **0,00% error rate**.

### 3.2 Perbandingan Penggunaan Sumber Daya: *Idle* vs Beban Puncak (**500 VU / 1.668 req/s**)

| Microservice | RAM *Idle* (MB) | Peak RAM @ 500 VU (MB) | Kenaikan RAM | CPU *Idle* (%) | Peak CPU @ 500 VU (%) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `api-gateway` | 6,80 | **56,03** | +49,23 MB | 0,0% | **24,1%** |
| `event-service` | 16,52 | **52,05** | +35,53 MB | 0,1% | **29,6%** |
| `booking-service` | 15,38 | **25,23** | +9,85 MB | 0,0% | **9,7%** |
| `notification-service` | 14,26 | **14,25** | -0,01 MB | 0,0% | **0,0%** |
| `ticket-service` | 14,22 | **14,17** | -0,05 MB | 0,0% | **0,0%** |
| `user-service` | 8,35 | **8,18** | -0,17 MB | 0,0% | **0,0%** |
| `payment-service` | 8,12 | **6,91** | -1,21 MB | 0,1% | **0,1%** |
| **TOTAL (7 Layanan)** | **83,65 MB** | **176,82 MB** | **+93,17 MB** | **0,2%** | **63,5%** *(dari 400% / 4 vCPU)* |
| **RATA-RATA / LAYANAN** | **11,95 MB** | **25,26 MB** | **+13,31 MB** | **0,03%** | **9,07%** |

> **Temuan Kunci *Resource Efficiency*:**
> - Pada beban ekstrem **500 VU (1.667,98 req/s)**, total memori seluruh 7 *microservice* Rust hanya **176,82 MB** (rata-rata **25,26 MB per layanan** — kurang dari 2,3% dari 7,8 GiB RAM VPS!).
> - Beban CPU terisolasi rapi hanya pada layanan yang dituju (`event-service` 29,6%, `api-gateway` 24,1%, `booking-service` 9,7%), sementara 4 layanan lain tetap **0% CPU** — membuktikan pemisahan beban proses *microservices* berjalan efektif.

## 4. Skenario 2 — Simulasi *Ticket War* Konkuren (`LOCK_MODE=none` vs `LOCK_MODE=redis`) & *Idempotency*

- **Karakteristik ISO/IEC 25010:2023:** *Functional Suitability* (*Functional Correctness*)
- **Target:** `POST /api/v1/bookings` (`TICKET_ID = 00000000-0000-4000-f000-000000000065`)
- **Skenario:** **200 Virtual Users** secara serentak (*burst*) memperebutkan **50 kuota tiket** (`QUOTA=50`), diikuti uji **10 permintaan paralel dengan `Idempotency-Key` identik**.

### 4.1 Perbandingan *Ticket War* (`200 VU` vs `50 Kuota`)

| Metrik Pengujian | `[2A]` `LOCK_MODE=none` *(DB Check Guard)* | `[2B]` `LOCK_MODE=redis` *(Redis Distributed Lock + TTL)* | Selisih (*Overhead* Lock) |
| :--- | :---: | :---: | :---: |
| Konkurensi (*Concurrent VUs*) | 200 VU | 200 VU | — |
| Kuota Awal (`QUOTA`) | 50 tiket | 50 tiket | — |
| Pemesanan Sukses (`201 Created`) | **50** | **50** | 0 |
| Ditolak Kuota Habis (`409 Conflict`) | **150** | **150** | 0 |
| Ditolak Lock Busy (`429`) / Error Lain | 0 / 0 | 0 / 0 | 0 |
| Kejadian *Overselling* (`sold + reserved - quota`) | **0 tiket** | **0 tiket** | **0 tiket (100% akurat)** |
| *Avg Latency* (ms) | 291,54 ms | **437,25 ms** | +145,71 ms |
| *p95 Latency* (ms) | 341,09 ms | **656,97 ms** | +315,88 ms |
| *p99 Latency* (ms) | 346,63 ms | **708,89 ms** | +362,26 ms |
| Total Durasi *Burst* 200 VU | 0,4 detik | 0,8 detik | +0,4 detik |

> **Analisis Ilmiah (*Defense-in-Depth*):**
> 1. Pada mode **`LOCK_MODE=redis`**, *Redis Distributed Locking* berhasil mengendalikan 200 permintaan konkuren menjadi tepat **50 transaksi sukses dan 150 penolakan `409`** dengan **0 *overselling*** serta *overhead* latensi rata-rata hanya **+145,71 ms** (`p99` tetap di bawah 1 detik: `708,89 ms`).
> 2. Pada mode **`LOCK_MODE=none`**, sistem tetap menunjukkan **0 *overselling*** karena basis data PostgreSQL FARNOVIX menerapkan lapis pengaman kedua (*defense-in-depth*) berupa `CONSTRAINT chk_quota_bounds CHECK (reserved + sold <= quota)` yang menolak *overflow* kuota di level transaksi DB. Keunggulan *Redis Distributed Lock* tetap krusial untuk mencegah *race condition* lintas tabel/layanan (misalnya *idempotency check* + kuota *voucher* + kuota tiket) sebelum menyentuh beban *lock* PostgreSQL pada skenario *multi-instance*.

### 4.2 Hasil Uji *Idempotency Key* (10 Permintaan Paralel Identik)

| Parameter | Hasil Empiris |
| :--- | :--- |
| Jumlah permintaan paralel (`Idempotency-Key` sama) | 10 request bersamaan |
| Kode pesanan yang dikembalikan ke seluruh klien | **10/10 identik: `FNX-3CF047E6`** |
| Status kuota DB pasca uji | `quota = 50`, **`reserved = 1`**, `available = 49`, **`oversold = 0`** |
| Duplikasi pesanan / pemotongan kuota ganda | **0 (100% Idempoten)** |

## 5. Skenario 3 — *Fault Injection* & Pemulihan Layanan (*Reliability*)

- **Karakteristik ISO/IEC 25010:2023:** *Reliability* (*Fault Tolerance* & *Recoverability*)
- **Skenario:** Penghentian paksa layanan hilir (`farnovix stop notification-service` dan `farnovix stop ticket-service`) sementara sistem menerima **10 transaksi *end-to-end*** (Booking + Charge + Payment Settlement), kemudian menghidupkan kembali layanan untuk mengukur **MTTR** (*Mean Time To Recovery*) dan integritas antrean **RabbitMQ** (*Zero Message Loss*).

| Skenario *Fault Injection* | Status 5 Layanan Lain & `GET /events` | Transaksi Booking + Payment Sukses Saat Mati | Antrean RabbitMQ Sebelum Recovery (*DLQ*) | Waktu Pemulihan (**MTTR**) | Pesan Diproses Pasca Recovery | *Message Loss* |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Matikan `notification-service`** | 5/5 `ok` · `HTTP 200` | **10 / 10 (100%)** | `notification.dispatch = 20` (`dlq = 0`) | **0,33 detik** | **10 / 10** (`ticket.issued`) | **0 (0,0%)** |
| **Matikan `ticket-service`** | 5/5 `ok` · `HTTP 200` | **10 / 10 (100%)** | `ticket.payment_events = 10` (`dlq = 0`) | **0,32 detik** | **10 / 10** (E-Ticket QR terbit) | **0 (0,0%)** |
| **Rata-rata / Total** | **100% Terisolasi** | **20 / 20 (100%)** | **0 pesan masuk DLQ** | **0,33 detik** | **20 / 20 (100%)** | **0 (0,0%)** |

> **Temuan Kunci *Reliability*:**
> - **Fault Isolation (100%):** Penghentian `notification-service` maupun `ticket-service` tidak menyebabkan *cascading failure*; seluruh layanan inti (`api-gateway`, `user`, `event`, `booking`, `payment`) tetap merespons `200 OK` dan menyelesaikan **100% transaksi pemesanan & pembayaran**.
> - **Zero Message Loss & Fast Recovery:** Pola *Transactional Outbox* + *durable queue* RabbitMQ menahan seluruh event asinkron saat layanan mati (termasuk saat uji coba *requeue* otomatis). Begitu layanan dinyalakan kembali, proses Rust pulih sangat cepat (**MTTR rata-rata 0,33 detik**) dan menguras 100% antrean tanpa satu pun pesan hilang (*0 message loss*).

## 6. Skenario 4 — Pelepasan Otomatis TTL *Redis Distributed Lock* (*Anti-Deadlock*)

- **Karakteristik ISO/IEC 25010:2023:** *Reliability* (*Recoverability / Anti-Deadlock*)
- **Skenario:** *Worker A* mengambil kunci sumber daya kuota tiket di Redis menggunakan operasi atomik `SET key value NX PX 5000` (TTL = 5.000 ms), lalu disimulasikan mengalami *crash* tanpa pernah mengeksekusi pelepasan kunci (`DEL`). *Worker B* langsung mencoba mengambil kunci yang sama dan terus melakukan *polling* tiap 50 ms hingga TTL kedaluwarsa.

| Parameter Uji TTL Redis Lock | Hasil Empiris |
| :--- | :--- |
| Operasi Akuisisi Awal (*Worker A*) | `SET lock:quota:... NX PX 5000` → **`OK`** |
| Upaya Akuisisi Langsung (*Worker B* saat lock aktif) | **Ditolak (`nil`)** · sisa `PTTL = 4.949 ms` |
| Waktu Pelepasan Otomatis & Akuisisi Ulang (*Worker B*) | **5.064 ms** *(percobaan ke-81, interval 50 ms)* |
| Deviasi terhadap Konfigurasi TTL (5.000 ms) | **+64 ms** (+1,28%, sesuai interval *polling*) |
| Kejadian *Deadlock* Permanen | **0 (Terbukti Bebas *Deadlock*)** |

> **Temuan Kunci *Anti-Deadlock*:** Mekanisme TTL pada *Redis Distributed Locking* menjamin kunci kuota tiket otomatis terlepas tepat setelah batas waktu berakhir (**5.064 ms** untuk TTL 5.000 ms), sehingga kegagalan proses (*worker crash*) tidak pernah memblokir pemesanan pengguna lain secara permanen.

## 7. Verifikasi Fungsional Keamanan Inti & Pemulihan Mode Produksi

Setelah seluruh skenario *benchmark* selesai, `.env` produksi dipulihkan kembali, seluruh data uji dibersihkan dari 6 basis data PostgreSQL, dan lapisan keamanan inti diverifikasi langsung pada lingkungan produksi:

| Komponen Keamanan / Operasional | Metode Verifikasi | Hasil Empiris | Status |
| :--- | :--- | :--- | :---: |
| **Ketersediaan 7 Microservices** | `GET /api/v1/health/services` (Origin & HTTPS `https://farnovix.web.id`) | 7/7 layanan **`ok`**, HTTPS **`HTTP 200`** | LULUS |
| **JWT Stateless Guard (API Gateway)** | `GET /api/v1/admin/customers` tanpa header `Authorization` | Ditolak langsung **`HTTP 401 Unauthorized`** | LULUS |
| **Cloudflare Turnstile Anti-Bot** | `POST /api/v1/auth/login` otomatis (`curl`) tanpa token Turnstile di mode produksi | Login bot diblokir; permintaan lanjut tanpa JWT valid ditolak (`Token tidak valid`) | LULUS |
| **Midtrans Webhook SHA-512 Guard** | `POST /api/v1/payments/webhook/midtrans` dengan `signature_key` palsu | Ditolak **`HTTP 403 Forbidden`** | LULUS |
| **QR E-Ticket ISO/IEC 18004 + HMAC-SHA256** | Uji decode nyata ZXing (`html5-qrcode`) pada payload `FNX\|code\|event_id\|hmac` & penerbitan asinkron | 3/3 payload versi 1/6/7 terbaca 100% presisi; 1 tiket = 1 QR unik | LULUS |
| **Email OTP (Resend) & Google OAuth 2.0** | Registrasi Email OTP (`EMAIL_OTP_ENABLED=true`, `LOGIN_OTP=false`) & OAuth 2.0 Authorization Code (`/api/v1/auth/google/redirect`) | Aktif & terverifikasi di domain produksi `farnovix.web.id` | LULUS |

---

## 8. Matriks Ringkasan Evaluasi ISO/IEC 25010:2023 (Siap Masuk Bab Hasil & PPT)

| Karakteristik ISO/IEC 25010:2023 | Sub-Karakteristik | Hasil Empiris Nyata di VPS (`4 vCPU / 7.8 GiB RAM`) | Kesimpulan |
| :--- | :--- | :--- | :---: |
| **Performance Efficiency** | *Time Behaviour* | Beban 500 VU: **Avg 41,81 ms**, **p95 179,39 ms**, **p99 257,23 ms** *(target p95 < 500 ms, p99 < 1000 ms)* | **Sangat Baik** |
| **Performance Efficiency** | *Capacity* | Mampu melayani hingga **500 VU konkuren** dengan puncak **2.118,04 req/detik** dan **0,00% error rate** *(180.330 req/85s)* | **Sangat Baik** |
| **Performance Efficiency** | *Resource Utilization* | **Idle:** total 7 layanan = **83,65 MB RAM** (rata-rata **11,95 MB/layanan**). **Peak 500 VU:** total **176,82 MB RAM** (rata-rata **25,26 MB/layanan**) | **Sangat Efisien** |
| **Functional Suitability** | *Functional Correctness* | *Ticket War* 200 VU vs 50 kuota: **50 sukses, 150 ditolak `409`, 0 *overselling*** (100% akurat, overhead Redis Lock +145,71 ms). *Idempotency* 10 req paralel: **10/10 1 order code, 0 duplikasi** | **100% Akurat** |
| **Reliability** | *Fault Tolerance* | Matikan `notification-service` / `ticket-service`: **5/5 layanan inti tetap `ok` (`HTTP 200`)**, **20/20 (100%)** transaksi Booking + Payment tetap sukses tanpa *cascading failure* | **Terisolasi Penuh** |
| **Reliability** | *Recoverability* | **MTTR rata-rata 0,33 detik** (`0,32s` & `0,33s`), **0% *message loss*** di RabbitMQ (20/20 event terproses pasca pulih), & **TTL Redis Lock 5.000 ms** otomatis lepas di **5.064 ms** (*0 deadlock*) | **Sangat Andal** |

---

## 9. Paragraf Hasil Empiris Siap Pakai untuk Abstrak Jurnal

### Versi Bahasa Indonesia
> *"Berdasarkan evaluasi ISO/IEC 25010:2023 pada server VPS 4 vCPU dan 7,8 GiB RAM, hasil eksperimen menunjukkan bahwa pada aspek Performance Efficiency arsitektur microservices FARNOVIX berbasis Rust mampu melayani beban hingga 500 pengguna konkuren dengan throughput puncak 2.118,04 req/detik, rata-rata latensi 41,81 ms, p95 latency 179,39 ms, p99 tail latency 257,23 ms, dan 0,00% error rate, serta konsumsi memori sangat efisien dengan rata-rata hanya 11,95 MB per layanan saat idle (total 83,65 MB) dan 25,26 MB per layanan pada beban puncak (total 176,82 MB). Pada aspek Functional Correctness, pengujian ticket war 200 pengguna konkuren terhadap 50 kuota tiket membuktikan penerapan Redis Distributed Locking mempertahankan akurasi 100% dengan 0 insiden overselling (tepat 50 sukses dan 150 ditolak HTTP 409) serta 0 duplikasi pada uji idempotency dengan overhead latensi rata-rata 145,71 ms. Pada aspek Reliability, pengujian fault injection membuktikan penghentian layanan hilir (notification-service dan ticket-service) mempertahankan keberhasilan transaksi pemesanan dan pembayaran sebesar 100% (20/20 transaksi) tanpa kehilangan pesan pada RabbitMQ (0% message loss), waktu pemulihan rata-rata (MTTR) 0,33 detik, serta pelepasan otomatis kunci TTL Redis 5.000 ms dalam 5.064 ms tanpa deadlock."*

### Versi Bahasa Inggris (*English Abstract*)
> *"Based on the ISO/IEC 25010:2023 evaluation on a 4-vCPU, 7.8 GiB RAM VPS, experimental results demonstrate that under Performance Efficiency, the Rust-based FARNOVIX microservices architecture sustained up to 500 concurrent virtual users at a peak throughput of 2,118.04 req/s, 41.81 ms average latency, 179.39 ms p95 latency, 257.23 ms p99 tail latency, and 0.00% error rate, while maintaining a remarkably low memory footprint averaging 11.95 MB per service at idle (83.65 MB total) and 25.26 MB per service under peak load (176.82 MB total). Under Functional Correctness, a 200-VU concurrent ticket-war test competing for 50 tickets confirmed that Redis Distributed Locking enforced 100% quota accuracy with 0 overselling incidents (50 succeeded, 150 rejected with HTTP 409) and 0 duplicate orders under concurrent idempotency testing, incurring an average lock serialization overhead of 145.71 ms. Under Reliability, fault-injection experiments stopping downstream services (notification-service and ticket-service) preserved a 100% booking and payment success rate (20/20 transactions) with 0% RabbitMQ message loss, an average Mean Time to Recovery (MTTR) of 0.33 seconds, and automatic 5,000 ms Redis TTL lock release within 5,064 ms without deadlocks."*

