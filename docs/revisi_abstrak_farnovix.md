# Evaluasi Ketahanan dan Efisiensi Sumber Daya *Microservices* Berbasis Rust dengan *Redis Distributed Locking* pada *Ticketing Event*

*(English Title: Evaluation of Resilience and Resource Efficiency of Rust-Based Microservices with Redis Distributed Locking in Event Ticketing)*

**Muhamad Faridzqi Suryadi¹**, **Novianti Ramadhani²**  
Program Studi Teknik Informatika, Fakultas Teknik dan Ilmu Komputer  
Universitas Nahdlatul Ulama Indonesia

---

## ABSTRAK (Versi Proposal / Draft Awal — Berbasis ISO/IEC 25010:2023)

Sistem pemesanan tiket *event* menghadapi tantangan lonjakan permintaan pengguna secara bersamaan yang berisiko memicu *race condition* dan *overselling* kuota tiket, serta menuntut ketersediaan layanan ketika terjadi kegagalan komponen. Ketergantungan antarkomponen pada arsitektur monolitik menyebabkan kegagalan satu fungsi berdampak pada keseluruhan sistem, sementara *runtime* berbasis *garbage collector* berpotensi menimbulkan lonjakan *tail latency* dan konsumsi memori tinggi saat beban puncak. Penelitian ini bertujuan mengevaluasi ketahanan (*resilience*), konsistensi kuota tiket, dan efisiensi sumber daya arsitektur *microservices* berbasis bahasa pemrograman Rust dengan mekanisme *Redis Distributed Locking* pada platform *ticketing event* FARNOVIX mengacu pada standar kualitas perangkat lunak **ISO/IEC 25010:2023**. Sistem dirancang memisahkan *API Gateway* dan enam layanan independen—*User*, *Event*, *Booking*, *Payment*, *Ticket*, dan *Notification Service*—dengan pola *database-per-service* PostgreSQL terisolasi, komunikasi sinkron REST API, serta pertukaran pesan asinkron melalui RabbitMQ. *Redis Distributed Locking* berbasis *Time-To-Live* (TTL) diterapkan pada reservasi kuota kategori tiket untuk mencegah *overselling* dan menghindari *deadlock*. Evaluasi difokuskan pada tiga karakteristik kualitas ISO/IEC 25010:2023, yaitu *Performance Efficiency* (*time behaviour*, *capacity*, dan *resource utilization*), *Reliability* (*fault tolerance* dan *recoverability*), serta *Functional Suitability* (*functional correctness*), melalui empat skenario eksperimen: peningkatan beban bertahap, simulasi pemesanan konkuren (*ticket war*) tanpa *lock* dibandingkan *Redis Distributed Locking*, *fault injection* melalui penghentian layanan tertentu, serta pengujian pelepasan otomatis TTL. Parameter pengukuran meliputi *throughput*, *response time* (rata-rata, *p95*, dan *p99*), *error rate*, penggunaan CPU dan RAM per kontainer, kejadian *overselling*, keutuhan pesan antrean, serta waktu pemulihan layanan (*recovery time*). Penelitian ini diharapkan memberikan bukti empiris mengenai efektivitas kombinasi *microservices* berbasis Rust, komunikasi *event-driven*, dan *distributed locking* dalam menjaga akurasi transaksi, *fault isolation*, serta efisiensi sumber daya pada sistem *ticketing event*.

**Kata kunci:** *Microservices*, *Rust*, *Redis Distributed Locking*, *ISO/IEC 25010:2023*, *Resilience*, *Resource Efficiency*, *Event Ticketing*.

---

## ABSTRACT (English Version — Based on ISO/IEC 25010:2023)

Event ticketing systems face severe concurrent traffic spikes that can trigger race conditions and ticket quota overselling, while requiring high service availability under partial component failures. Tightly coupled monolithic architectures risk system-wide outages when a single module fails, whereas garbage-collected runtimes often incur higher memory footprints and tail-latency spikes under peak concurrency. This study aims to evaluate the resilience, quota consistency, and resource efficiency of a Rust-based microservices architecture integrated with Redis Distributed Locking on the FARNOVIX event ticketing platform, guided by the **ISO/IEC 25010:2023** software product quality standard. The system decouples an API Gateway and six independent services—User, Event, Booking, Payment, Ticket, and Notification Services—each backed by an isolated PostgreSQL instance (*database-per-service*), combining synchronous REST APIs with asynchronous event-driven messaging via RabbitMQ. A Time-To-Live (TTL)-based Redis Distributed Locking mechanism is enforced during ticket category quota reservation to prevent overselling and avoid deadlocks. Evaluation covers three ISO/IEC 25010:2023 quality characteristics—*Performance Efficiency* (*time behaviour*, *capacity*, and *resource utilization*), *Reliability* (*fault tolerance* and *recoverability*), and *Functional Suitability* (*functional correctness*)—across four experimental scenarios: progressive load scaling, concurrent ticket-war booking comparing unlocked and Redis-locked execution, fault injection via targeted service termination, and TTL lock-expiration testing. Measured metrics encompass throughput, response time (average, p95, and p99 tail latency), error rate, per-container CPU and RAM utilization, overselling incidents, message delivery integrity, and service recovery time. This research is expected to provide empirical insights into combining Rust microservices, event-driven messaging, and distributed locking to achieve transaction accuracy, fault isolation, and resource efficiency in high-concurrency event ticketing systems.

**Keywords:** *Microservices*, *Rust*, *Redis Distributed Locking*, *ISO/IEC 25010:2023*, *Resilience*, *Resource Efficiency*, *Event Ticketing*.

---

## Template Kalimat Hasil Akhir (Dipakai Saat Submit Jurnal Setelah Uji Selesai)

> **Catatan:** Saat naskah siap dikirim ke jurnal setelah eksperimen selesai, ganti kalimat terakhir pada Abstrak (*"Penelitian ini diharapkan..."*) dengan angka hasil pengujian nyata berikut:
>
> *"Berdasarkan evaluasi ISO/IEC 25010:2023, hasil eksperimen menunjukkan bahwa pada aspek Performance Efficiency arsitektur microservices FARNOVIX berbasis Rust mampu melayani beban hingga `[X]` pengguna konkuren dengan throughput puncak `[X]` req/detik, p95 latency `[X]` ms, p99 latency `[X]` ms, serta rata-rata konsumsi RAM hanya `[X]` MB per kontainer layanan. Pada aspek Functional Correctness, penerapan Redis Distributed Locking menekan insiden overselling dari `[X]` tiket (tanpa lock) menjadi 0 tiket (100% akurat) dengan overhead latensi `[X]` ms. Pada aspek Reliability, pengujian fault injection membuktikan penghentian layanan hilir mempertahankan keberhasilan pemesanan dan pembayaran sebesar `[X]`% tanpa kehilangan pesan pada RabbitMQ serta rata-rata waktu pemulihan (MTTR) `[X]` detik."*

---

## Pemetaan Parameter Pengujian ke Standar **ISO/IEC 25010:2023** (Siap Masuk Bab Metodologi)

Standar yang digunakan adalah **ISO/IEC 25010:2023** (*SQuaRE — Product quality model*, edisi pembaruan terbaru dari ISO/IEC 25010:2011) dengan fokus pada **3 karakteristik utama dan 6 sub-karakteristik** yang relevan untuk sistem terdistribusi berkonkurensi tinggi:

| Karakteristik ISO/IEC 25010:2023 | Sub-Karakteristik | Skenario Eksperimen FARNOVIX | Metrik / Indikator Kuantitatif |
| :--- | :--- | :--- | :--- |
| **1. Performance Efficiency** | *Time Behaviour* | Beban bertahap & *Ticket War* (k6) | *Throughput* (req/s), *Avg Latency*, *p95* & *p99 Tail Latency* (ms) |
| **1. Performance Efficiency** | *Capacity* | Peningkatan beban konkuren (mis. 50 → 500 → 1.000 VU) | Batas pengguna konkuren maksimum sebelum *error rate* > 1% |
| **1. Performance Efficiency** | *Resource Utilization* | Pemantauan kontainer saat *idle* & beban puncak (`docker stats`) | Penggunaan CPU (%) dan jejak memori RAM (MB) per kontainer |
| **2. Functional Suitability** | *Functional Correctness* | *Ticket War* (Tanpa Lock vs *Redis Distributed Lock* + TTL) & *Idempotency* | Jumlah tiket *oversold* (`sold - quota` = **0**), akurasi kuota & bebas duplikasi |
| **3. Reliability** | *Fault Tolerance* | *Fault Injection* (`docker stop` pada `notification` / `ticket` / `user` / `booking-service`) | Persentase fitur/layanan lain yang tetap sukses (`200 OK`) tanpa *cascading failure* |
| **3. Reliability** | *Recoverability* | Menghidupkan kembali kontainer mati & uji kedaluwarsa TTL *lock* Redis | Waktu pemulihan (*MTTR* dalam detik), keutuhan antrean RabbitMQ (*0 message loss*), & waktu *auto-release* TTL |

*(Opsional pendukung keamanan arsitektur: **ISO/IEC 27001** diterapkan pada tata kelola keamanan dasar berupa hashing password Argon2, autentikasi JWT stateless di API Gateway, serta tanda tangan kriptografi HMAC-SHA256 pada payload QR Code E-Ticket).*

---

## Gambaran Umum Sistem (Selaras SOA Modern, Rust & Standar Industri)

Sistem **FARNOVIX** merupakan implementasi modern dari *Service-Oriented Architecture* (SOA) berbasis **Microservices** yang dibangun menggunakan bahasa pemrograman **Rust**. Sistem memisahkan pintu masuk *API Gateway* serta enam layanan independen—*User Service*, *Event Service*, *Booking Service*, *Payment Service*, *Ticket Service*, dan *Notification Service*—masing-masing dilengkapi basis data PostgreSQL terisolasi (*database-per-service*) dalam kontainer terpisah sesuai prinsip dekomposisi Aksakalli *et al.* [1] dan dievaluasi menggunakan model kualitas produk **ISO/IEC 25010:2023** [2].

Untuk memenuhi keandalan standar industri:
1. **Redis Distributed Locking (Quota Lock + TTL)** dikombinasikan dengan *database `CHECK` constraint* dan *Idempotency Key* pada *Booking Service* untuk menjamin pemotongan kuota kategori tiket bebas *race condition*, *overselling*, maupun *deadlock*.
2. **RabbitMQ (*Durable Queue*) & *Transactional Outbox Pattern*** memastikan setiap *event* `payment.completed` dari *Payment Service* terkirim secara andal ke *Ticket Service* dan *Notification Service* tanpa risiko kehilangan pesan ketika layanan hilir mengalami gangguan.
3. **Stateless JWT & Replika Kuota Lokal** memungkinkan setiap layanan beroperasi secara longgar (*loosely coupled*), sehingga penghentian salah satu layanan tidak melumpuhkan operasional layanan lainnya (*fault isolation*).

---

## Daftar Pustaka Acuan Utama

[1] I. K. Aksakalli, T. Çelik, A. B. Can, and B. Tekinerdogan, "Deployment and communication patterns in microservice architectures: A systematic literature review," *Journal of Systems and Software*, vol. 180, p. 111014, Oct. 2021, doi: 10.1016/j.jss.2021.111014.

[2] *Systems and software engineering — Systems and software Quality Requirements and Evaluation (SQuaRE) — Product quality model*, ISO/IEC 25010:2023, International Organization for Standardization, Geneva, Switzerland, 2023.
