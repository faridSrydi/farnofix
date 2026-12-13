# Evaluasi Ketahanan dan Efisiensi Sumber Daya *Microservices* Berbasis Rust dengan *Redis Distributed Locking* pada *Ticketing Event*

*(English Title: Evaluation of Resilience and Resource Efficiency of Rust-Based Microservices with Redis Distributed Locking in Event Ticketing)*

**Muhamad Faridzqi Suryadi¹**, **Novianti Ramadhani²**  
Program Studi Teknik Informatika, Fakultas Teknik dan Ilmu Komputer  
Universitas Nahdlatul Ulama Indonesia

---

## ABSTRAK (Revisi Selaras Sistem FARNOVIX — Berbasis ISO/IEC 25010:2023)

Sistem pemesanan tiket *event* menghadapi tantangan lonjakan permintaan pengguna secara bersamaan yang berisiko memicu *race condition* dan *overselling* kuota tiket, sekaligus menuntut ketersediaan layanan ketika terjadi kegagalan parsial komponen. Ketergantungan antarkomponen pada arsitektur monolitik menyebabkan kegagalan satu fungsi berdampak pada keseluruhan sistem, sementara *runtime* berbasis *garbage collector* berpotensi menimbulkan lonjakan *tail latency* dan konsumsi memori tinggi saat beban puncak. Penelitian ini bertujuan mengevaluasi ketahanan (*resilience*), konsistensi kuota tiket, dan efisiensi sumber daya arsitektur *microservices* berbasis bahasa pemrograman Rust dengan mekanisme *Redis Distributed Locking* pada platform *ticketing event* FARNOVIX mengacu pada standar kualitas perangkat lunak **ISO/IEC 25010:2023**. Sistem dirancang berlapis melalui *edge proxy* Cloudflare dan Nginx menuju *API Gateway* (verifikasi JWT *stateless*) serta enam layanan Rust independen—*User*, *Event*, *Booking*, *Payment*, *Ticket*, dan *Notification Service*—yang beroperasi sebagai proses layanan terisolasi dengan pola *database-per-service* pada enam basis data PostgreSQL terpisah, komunikasi sinkron REST API, dan pertukaran pesan asinkron melalui RabbitMQ dengan pola *Transactional Outbox*. Keamanan dan integrasi transaksi inti didukung verifikasi Email OTP (*Resend*), autentikasi *Google OAuth 2.0*, proteksi anti-bot *Cloudflare Turnstile*, pembayaran *Midtrans Snap* ber-signature SHA-512, serta *e-ticket* QR bertanda tangan HMAC-SHA256. *Redis Distributed Locking* berbasis *Time-To-Live* (TTL) diterapkan pada reservasi kuota kategori tiket untuk mencegah *overselling* dan menghindari *deadlock*. Evaluasi difokuskan pada tiga karakteristik kualitas ISO/IEC 25010:2023—*Performance Efficiency* (*time behaviour*, *capacity*, *resource utilization*), *Reliability* (*fault tolerance*, *recoverability*), dan *Functional Suitability* (*functional correctness*)—melalui empat skenario eksperimen: peningkatan beban bertahap, simulasi pemesanan konkuren (*ticket war*) tanpa *lock* dibandingkan *Redis Distributed Locking*, *fault injection* melalui penghentian layanan tertentu, serta pengujian pelepasan otomatis TTL. Parameter pengukuran meliputi *throughput*, *response time* (rata-rata, *p95*, dan *p99*), *error rate*, penggunaan CPU dan RAM per layanan, kejadian *overselling*, keutuhan pesan antrean, serta waktu pemulihan layanan (*recovery time*). Penelitian ini diharapkan memberikan bukti empiris mengenai efektivitas kombinasi *microservices* berbasis Rust, komunikasi *event-driven*, dan *distributed locking* dalam menjaga akurasi transaksi, *fault isolation*, serta efisiensi sumber daya pada sistem *ticketing event*.

**Kata kunci:** *Microservices*, *Rust*, *Redis Distributed Locking*, *ISO/IEC 25010:2023*, *Resilience*, *Resource Efficiency*, *Event Ticketing*.

---

## ABSTRACT (English Version — Aligned with FARNOVIX Architecture & ISO/IEC 25010:2023)

Event ticketing systems face severe concurrent traffic spikes that can trigger race conditions and ticket quota overselling, while requiring high service availability under partial component failures. Tightly coupled monolithic architectures risk system-wide outages when a single module fails, whereas garbage-collected runtimes often incur higher memory footprints and tail-latency spikes under peak concurrency. This study aims to evaluate the resilience, quota consistency, and resource efficiency of a Rust-based microservices architecture integrated with Redis Distributed Locking on the FARNOVIX event ticketing platform, guided by the **ISO/IEC 25010:2023** software product quality standard. The system is structured across a Cloudflare and Nginx edge layer, a stateless JWT-verifying API Gateway, and six independent Rust services—User, Event, Booking, Payment, Ticket, and Notification Services—running as isolated service processes backed by six separate PostgreSQL databases (*database-per-service*), combining synchronous REST APIs with asynchronous event-driven messaging via RabbitMQ and the Transactional Outbox pattern. Core security and transactional integrations include Email OTP verification (Resend), Google OAuth 2.0 authentication, Cloudflare Turnstile bot protection, SHA-512 signed Midtrans Snap payment webhooks, and HMAC-SHA256 signed QR e-tickets. A Time-To-Live (TTL)-based Redis Distributed Locking mechanism is enforced during ticket category quota reservation to prevent overselling and avoid deadlocks. Evaluation covers three ISO/IEC 25010:2023 quality characteristics—*Performance Efficiency* (*time behaviour*, *capacity*, and *resource utilization*), *Reliability* (*fault tolerance* and *recoverability*), and *Functional Suitability* (*functional correctness*)—across four experimental scenarios: progressive load scaling, concurrent ticket-war booking comparing unlocked and Redis-locked execution, fault injection via targeted service termination, and TTL lock-expiration testing. Measured metrics encompass throughput, response time (average, p95, and p99 tail latency), error rate, per-service CPU and RAM utilization, overselling incidents, message delivery integrity, and service recovery time. This research is expected to provide empirical insights into combining Rust microservices, event-driven messaging, and distributed locking to achieve transaction accuracy, fault isolation, and resource efficiency in high-concurrency event ticketing systems.

**Keywords:** *Microservices*, *Rust*, *Redis Distributed Locking*, *ISO/IEC 25010:2023*, *Resilience*, *Resource Efficiency*, *Event Ticketing*.

---

## Template Kalimat Hasil Akhir (Dipakai Saat Submit Jurnal Setelah Uji Selesai)

> **Catatan:** Saat naskah siap dikirim ke jurnal setelah eksperimen selesai, ganti kalimat terakhir pada Abstrak (*"Penelitian ini diharapkan..."*) dengan angka hasil pengujian nyata berikut:
>
> *"Berdasarkan evaluasi ISO/IEC 25010:2023, hasil eksperimen menunjukkan bahwa pada aspek Performance Efficiency arsitektur microservices FARNOVIX berbasis Rust mampu melayani beban hingga `[X]` pengguna konkuren dengan throughput puncak `[X]` req/detik, p95 latency `[X]` ms, p99 latency `[X]` ms, serta rata-rata konsumsi RAM hanya `[X]` MB per layanan. Pada aspek Functional Correctness, penerapan Redis Distributed Locking menekan insiden overselling dari `[X]` tiket (tanpa lock) menjadi 0 tiket (100% akurat) dengan overhead latensi `[X]` ms. Pada aspek Reliability, pengujian fault injection membuktikan penghentian layanan hilir mempertahankan keberhasilan pemesanan dan pembayaran sebesar `[X]`% tanpa kehilangan pesan pada RabbitMQ serta rata-rata waktu pemulihan (MTTR) `[X]` detik."*

---

## Pemetaan Parameter Pengujian ke Standar **ISO/IEC 25010:2023** (Siap Masuk Bab Metodologi)

Standar yang digunakan adalah **ISO/IEC 25010:2023** (*SQuaRE — Product quality model*, edisi pembaruan terbaru dari ISO/IEC 25010:2011) dengan fokus pada **3 karakteristik utama dan 6 sub-karakteristik** yang relevan untuk sistem terdistribusi berkonkurensi tinggi:

| Karakteristik ISO/IEC 25010:2023 | Sub-Karakteristik | Skenario Eksperimen FARNOVIX | Metrik / Indikator Kuantitatif |
| :--- | :--- | :--- | :--- |
| **1. Performance Efficiency** | *Time Behaviour* | Beban bertahap & *Ticket War* (k6 langsung ke *origin* `127.0.0.1:8080`) | *Throughput* (req/s), *Avg Latency*, *p95* & *p99 Tail Latency* (ms) |
| **1. Performance Efficiency** | *Capacity* | Peningkatan beban konkuren bertahap (mis. 50 → 300 → 500 VU) | Batas pengguna konkuren maksimum sebelum *error rate* > 1% |
| **1. Performance Efficiency** | *Resource Utilization* | Pemantauan proses layanan saat *idle* & beban puncak (`/proc` Linux & telemetri konsol `/arct`) | Penggunaan CPU (%) dan jejak memori RAM (MB) per layanan |
| **2. Functional Suitability** | *Functional Correctness* | *Ticket War* (`LOCK_MODE=none` vs `LOCK_MODE=redis` + TTL) & *Idempotency Key* | Jumlah tiket *oversold* (`sold - quota` = **0**), akurasi kuota & bebas duplikasi |
| **3. Reliability** | *Fault Tolerance* | *Fault Injection* (`systemctl stop farnovix@<service>` / tombol OFF di konsol `/arct`) | Persentase layanan/endpoint lain yang tetap sukses (`200 OK`) tanpa *cascading failure* |
| **3. Reliability** | *Recoverability* | Menghidupkan kembali layanan mati (`systemctl start`) & uji kedaluwarsa TTL *lock* Redis | Waktu pemulihan (*MTTR* dalam detik), keutuhan antrean RabbitMQ (*0 message loss*), & waktu *auto-release* TTL |

*(Pendukung keamanan arsitektur: **Argon2id** untuk hashing password, **JWT stateless** di API Gateway, **Email OTP** via Resend, **Google OAuth 2.0**, **Cloudflare Turnstile**, verifikasi webhook **SHA-512** Midtrans, serta tanda tangan kriptografi **HMAC-SHA256** pada payload QR Code E-Ticket).*

---

## Gambaran Umum Arsitektur Sistem (Selaras Topologi `/arct`)

Sistem **FARNOVIX** merupakan implementasi modern dari *Service-Oriented Architecture* (SOA) berbasis **Microservices** menggunakan bahasa pemrograman **Rust** (*Axum + Tokio + SQLx*), tersusun dalam lima lapisan utama sesuai prinsip dekomposisi Aksakalli *et al.* [1] dan dievaluasi dengan model kualitas **ISO/IEC 25010:2023** [2]:

1. **Lapisan Klien & Edge (*Web Client* + *Cloudflare & Nginx*):** Aplikasi SPA React 18 dilayani melalui proteksi TLS/WAF Cloudflare dan reverse proxy Nginx menuju *API Gateway* (`:8080`).
2. **Lapisan Gerbang (*API Gateway* `:8080`):** Pintu masuk tunggal yang menjalankan verifikasi JWT *stateless* di tepi (*0ms DB lookup*), pembatasan konkurensi, isolasi gangguan (*503 Service Unavailable* saat layanan hilir berhenti), serta modul observabilitas & kontrol layanan *real-time* (`/arct` via SSE & `/proc`).
3. **Enam Layanan Rust Independen (`systemd` `farnovix@<service>`):**
   - *User Service* (`:8081`) — registrasi, Email OTP, Google OAuth 2.0, verifikasi Cloudflare Turnstile, RBAC, dan *audit log*.
   - *Event Service* (`:8082`) — katalog *event*, kategori tiket, pencarian, dan media.
   - *Booking Service* (`:8083`) — reservasi kuota atomik dengan *Redis Distributed Locking*, *hold* 10 menit, validasi *voucher*, dan pelepasan kuota pembatalan.
   - *Payment Service* (`:8084`) — integrasi *Midtrans Snap* (mode live & *mock benchmark*), verifikasi webhook SHA-512, *Transactional Outbox*, saldo *organizer*, dan *refund*.
   - *Ticket Service* (`:8085`) — penerbitan *e-ticket* QR bertanda tangan HMAC-SHA256 secara asinkron dan validasi *check-in* atomik.
   - *Notification Service* (`:8086`) — pengiriman notifikasi email transaksional dan formulir kontak terproteksi Turnstile.
4. **Lapisan Basis Data & Broker (*Database-per-Service*):** Enam basis data PostgreSQL 18 terpisah (`user_db`, `event_db`, `booking_db`, `payment_db`, `ticket_db`, `notification_db`), **Redis** (*distributed lock* `SET NX PX` + TTL), dan **RabbitMQ** (*durable topic exchange* + *Transactional Outbox* untuk event `payment.completed`).
5. **Integrasi Eksternal Inti:** **Google OAuth 2.0 & Cloudflare Turnstile** (autentikasi & anti-bot), **Midtrans Snap** (*payment gateway*), dan **Resend API** (pengiriman Email OTP & notifikasi).

---

## Daftar Pustaka Acuan Utama

[1] I. K. Aksakalli, T. Çelik, A. B. Can, and B. Tekinerdogan, "Deployment and communication patterns in microservice architectures: A systematic literature review," *Journal of Systems and Software*, vol. 180, p. 111014, Oct. 2021, doi: 10.1016/j.jss.2021.111014.

[2] *Systems and software engineering — Systems and software Quality Requirements and Evaluation (SQuaRE) — Product quality model*, ISO/IEC 25010:2023, International Organization for Standardization, Geneva, Switzerland, 2023.
