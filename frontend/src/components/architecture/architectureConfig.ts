export type ArchNodeCategory = 'client' | 'edge' | 'gateway' | 'microservice' | 'infra' | 'external';

export interface ArchNodeSpec {
  id: string;
  label: string;
  shortLabel: string;
  category: ArchNodeCategory;
  port?: number;
  tech: string;
  accentHex: string;
  position: [number, number, number]; // [x, y, z] in Three.js world space
  description: string;
  descriptionId: string;
  responsibilities: string[];
  database?: string;
  controllable?: boolean;
}

export interface ArchEdgeSpec {
  id: string;
  from: string;
  to: string;
  protocol: string;
  color: string;
  dashed?: boolean;
}

export interface ArchFlowStep {
  from: string;
  to: string;
  action: string;
  actionId: string;
  detail: string;
  color?: string;
}

export interface ArchWorkflowScenario {
  id: string;
  title: string;
  titleId: string;
  badge: string;
  color: string;
  summary: string;
  summaryId: string;
  steps: ArchFlowStep[];
}

export const ARCH_NODES: ArchNodeSpec[] = [
  // Layer 1: Client & Edge (Left)
  {
    id: 'client',
    label: 'Web Client (React 18)',
    shortLabel: 'Web Client',
    category: 'client',
    port: 443,
    tech: 'React + Vite + Tailwind',
    accentHex: '#38BDF8',
    position: [-15.5, 1.4, 0],
    description: 'Single-page web application for ticket buyers, event creators, venue check-in staff, and platform admins.',
    descriptionId: 'Aplikasi web utama untuk pembeli tiket, penyelenggara event, staff scanner check-in, dan admin platform.',
    responsibilities: [
      'Guest & Member Checkout UI + Midtrans Snap Popup',
      'Cloudflare Turnstile & Google Identity Services',
      'Live QR E-Ticket & Staff QR Camera Scanner',
    ],
  },
  {
    id: 'edge',
    label: 'Cloudflare + Nginx',
    shortLabel: 'CF + Nginx Edge',
    category: 'edge',
    port: 443,
    tech: 'Cloudflare WAF + Nginx',
    accentHex: '#F59E0B',
    position: [-9.8, 1.8, 0],
    description: 'SSL termination, DDoS protection, static SPA delivery, and reverse proxy forwarding /api/v1/* to API Gateway.',
    descriptionId: 'Proteksi DDoS & SSL Cloudflare, serving static bundle SPA, serta reverse proxy /api/v1/* ke API Gateway.',
    responsibilities: [
      'HTTPS TLS 1.3 + Cloudflare Full (Strict)',
      'Zero-downtime static assets & gzip/brotli',
      'Routes /api/v1/* directly to local API Gateway :8080',
    ],
  },

  // Layer 2: Central Hub (API Gateway)
  {
    id: 'api-gateway',
    label: 'API Gateway',
    shortLabel: 'API Gateway',
    category: 'gateway',
    port: 8080,
    tech: 'Rust · Axum + Tower',
    accentHex: '#3B82F6',
    position: [-3.8, 2.3, 0],
    description: 'Single entry point performing stateless JWT edge verification, request routing, concurrency limiting, and fault isolation.',
    descriptionId: 'Pintu masuk utama dengan verifikasi JWT stateless di edge, routing ke 6 microservice, limit konkurensi, dan isolasi gangguan.',
    responsibilities: [
      'Stateless JWT signature validation (0ms DB lookup)',
      'Fault isolation: 1 dead service returns clean 503',
      'Live telemetry, request tracing & service controller',
    ],
  },

  // Layer 3: 6 Independent Rust Microservices (Center-Right 3D Curved Arc)
  {
    id: 'user-service',
    label: 'user-service',
    shortLabel: 'user-service',
    category: 'microservice',
    port: 8081,
    tech: 'Rust · Argon2id + JWT',
    accentHex: '#6366F1',
    position: [3.2, 2.9, -7.8],
    description: 'Handles authentication, Email OTP verification, Google OAuth 2.0, Turnstile verification, RBAC, organizers, and audit logs.',
    descriptionId: 'Menangani registrasi, verifikasi Email OTP, Google OAuth 2.0, Turnstile, RBAC (Customer/Organizer/Staff/Admin), dan audit log.',
    responsibilities: [
      'Register + 6-Digit Email OTP via Resend',
      'Google OAuth id_token & Turnstile siteverify',
      'Argon2id password hashing + Organizer/Staff RBAC',
    ],
    database: 'farnovix_user_db',
    controllable: true,
  },
  {
    id: 'event-service',
    label: 'event-service',
    shortLabel: 'event-service',
    category: 'microservice',
    port: 8082,
    tech: 'Rust · Axum + SQLx',
    accentHex: '#0EA5E9',
    position: [3.8, 2.3, -4.7],
    description: 'Manages event catalog, ticket categories, dynamic storefront banners, blog articles, media uploads, and search.',
    descriptionId: 'Mengelola katalog event, kategori tiket, banner storefront dinamis, artikel blog, upload media, dan pencarian.',
    responsibilities: [
      'Public event discovery, filtering & slug detail',
      'Organizer event CRUD + ticket tier configuration',
      'Dynamic CMS storefront banners & blog engine',
    ],
    database: 'farnovix_event_db',
    controllable: true,
  },
  {
    id: 'booking-service',
    label: 'booking-service',
    shortLabel: 'booking-service',
    category: 'microservice',
    port: 8083,
    tech: 'Rust · Redis Lock',
    accentHex: '#10B981',
    position: [4.2, 1.9, -1.5],
    description: 'Handles atomic ticket quota reservation with Redis distributed locks, 10-minute holds, vouchers, and order cancellation.',
    descriptionId: 'Menangani reservasi kuota tiket atomik dengan Redis distributed lock, hold 10 menit, validasi voucher, dan pembatalan order.',
    responsibilities: [
      'Anti-overselling Redis SET NX PX distributed lock',
      'HMAC price integrity signing for payment-service',
      'Atomic cancel order & automatic hold quota release',
    ],
    database: 'farnovix_booking_db',
    controllable: true,
  },
  {
    id: 'payment-service',
    label: 'payment-service',
    shortLabel: 'payment-service',
    category: 'microservice',
    port: 8084,
    tech: 'Rust · Midtrans Snap',
    accentHex: '#14B8A6',
    position: [4.2, 1.9, 1.7],
    description: 'Creates Midtrans Snap transactions, verifies SHA-512 webhooks, runs transactional outbox, and manages organizer wallets & refunds.',
    descriptionId: 'Membuat transaksi Midtrans Snap, verifikasi webhook SHA-512, menjalankan transactional outbox, serta saldo & penarikan organizer.',
    responsibilities: [
      'Midtrans Snap token generation & webhook SHA-512',
      'Transactional Outbox relay to RabbitMQ',
      'Organizer wallet ledger, withdrawals & refunds',
    ],
    database: 'farnovix_payment_db',
    controllable: true,
  },
  {
    id: 'ticket-service',
    label: 'ticket-service',
    shortLabel: 'ticket-service',
    category: 'microservice',
    port: 8085,
    tech: 'Rust · HMAC-SHA256',
    accentHex: '#A855F7',
    position: [3.8, 2.3, 4.9],
    description: 'Issues tamper-proof HMAC-SHA256 QR e-tickets upon payment completion and validates real-time staff gate check-in scans.',
    descriptionId: 'Menerbitkan e-ticket QR bertanda tangan HMAC-SHA256 setelah lunas dan memvalidasi scan check-in staff di pintu masuk secara real-time.',
    responsibilities: [
      'Consumes payment.completed from RabbitMQ',
      'Cryptographic HMAC-SHA256 QR payload signing',
      'Atomic single-use QR scan check-in & scan logs',
    ],
    database: 'farnovix_ticket_db',
    controllable: true,
  },
  {
    id: 'notification-service',
    label: 'notification-service',
    shortLabel: 'notif-service',
    category: 'microservice',
    port: 8086,
    tech: 'Rust · Resend API',
    accentHex: '#EC4899',
    position: [3.2, 2.9, 8.0],
    description: 'Processes contact inquiries (with Turnstile verification) and delivers transactional email notifications via Resend.',
    descriptionId: 'Memproses pesan kontak (dengan verifikasi Turnstile) dan mengirim notifikasi email transaksional melalui Resend.',
    responsibilities: [
      'Contact form submission + Cloudflare Turnstile check',
      'Async email delivery on ticket issuance & refunds',
      'Persistent notification log in notification_db',
    ],
    database: 'farnovix_notification_db',
    controllable: true,
  },

  // Layer 4: Data Stores, Broker & External APIs (Far Right)
  {
    id: 'google-cf',
    label: 'Google OAuth & Turnstile',
    shortLabel: 'Google / Turnstile',
    category: 'external',
    port: 443,
    tech: 'OAuth 2.0 + Turnstile',
    accentHex: '#FB923C',
    position: [11.6, 3.2, -7.8],
    description: 'External identity & bot-mitigation APIs: Google token verification and Cloudflare Turnstile siteverify.',
    descriptionId: 'API eksternal untuk verifikasi login akun Google (id_token) serta validasi anti-bot Cloudflare Turnstile.',
    responsibilities: [
      'Google OAuth 2.0 ID Token validation',
      'Cloudflare Turnstile Managed Auto-Check verify',
    ],
  },
  {
    id: 'postgres',
    label: 'PostgreSQL 18 (6 DB)',
    shortLabel: 'PostgreSQL 18',
    category: 'infra',
    port: 5432,
    tech: 'Database-per-Service',
    accentHex: '#2563EB',
    position: [12.4, 1.6, -3.4],
    description: 'Database-per-Service architecture with 6 strictly isolated PostgreSQL 18 schemas for zero cross-service table coupling.',
    descriptionId: 'Arsitektur Database-per-Service dengan 6 database PostgreSQL 18 terisolasi penuh agar tiap service independen.',
    responsibilities: [
      'farnovix_user_db · farnovix_event_db · farnovix_booking_db',
      'farnovix_payment_db · farnovix_ticket_db · farnovix_notification_db',
      'Automatic SQLx migrations per service startup',
    ],
  },
  {
    id: 'redis',
    label: 'Redis Lock & Cache',
    shortLabel: 'Redis Lock',
    category: 'infra',
    port: 6379,
    tech: 'Redis 7 · SET NX PX',
    accentHex: '#EF4444',
    position: [12.4, 2.5, 0.2],
    description: 'In-memory distributed mutex lock preventing race-condition overselling during high-concurrency ticket drops.',
    descriptionId: 'Distributed lock berbasis memori untuk mencegah overselling saat ribuan pembeli berebut tiket secara bersamaan.',
    responsibilities: [
      'Distributed lock per ticket category (5s TTL)',
      'Zero-oversell concurrency protection under flash sales',
    ],
  },
  {
    id: 'midtrans',
    label: 'Midtrans Snap',
    shortLabel: 'Midtrans Snap',
    category: 'external',
    port: 443,
    tech: 'QRIS · VA · E-Wallet',
    accentHex: '#06B6D4',
    position: [12.4, 1.5, 3.6],
    description: 'Payment gateway processing QRIS, Virtual Accounts, E-Wallets, and Credit Cards with signed SHA-512 webhooks.',
    descriptionId: 'Payment gateway untuk QRIS, Virtual Account, E-Wallet, dan Kartu Kredit lengkap dengan webhook bertanda tangan SHA-512.',
    responsibilities: [
      'Snap popup token & payment checkout UI',
      'Real-time settlement webhook to /payments/webhook/midtrans',
    ],
  },
  {
    id: 'rabbitmq',
    label: 'RabbitMQ Broker',
    shortLabel: 'RabbitMQ',
    category: 'infra',
    port: 5672,
    tech: 'AMQP · Outbox Events',
    accentHex: '#F97316',
    position: [11.6, 2.8, 6.4],
    description: 'Asynchronous AMQP event bus decoupling payment settlement from booking confirmation, QR ticket minting, and notifications.',
    descriptionId: 'Message broker AMQP yang menghubungkan payment.completed secara asinkron ke konfirmasi booking, cetak QR tiket, dan notifikasi.',
    responsibilities: [
      'Topic exchange: farnovix.events',
      'Reliable delivery via Transactional Outbox pattern',
    ],
  },
  {
    id: 'resend',
    label: 'Resend Email API',
    shortLabel: 'Resend Email',
    category: 'external',
    port: 443,
    tech: 'DKIM / SPF · no-reply',
    accentHex: '#F43F5E',
    position: [11.2, 3.4, 9.2],
    description: 'Transactional email provider delivering 6-digit OTP verification codes and e-ticket receipts from no-reply@farnovix.web.id.',
    descriptionId: 'Layanan email transaksional untuk mengirim kode OTP 6 digit dan konfirmasi e-ticket dari no-reply@farnovix.web.id.',
    responsibilities: [
      'Sub-second 6-digit Email OTP delivery',
      'SPF + DKIM verified on farnovix.web.id',
    ],
  },
];

export const ARCH_EDGES: ArchEdgeSpec[] = [
  // Edge flow
  { id: 'client-edge', from: 'client', to: 'edge', protocol: 'HTTPS', color: '#38BDF8' },
  { id: 'edge-gw', from: 'edge', to: 'api-gateway', protocol: 'HTTP/1.1', color: '#F59E0B' },

  // Gateway -> 6 microservices
  { id: 'gw-user', from: 'api-gateway', to: 'user-service', protocol: 'REST', color: '#6366F1' },
  { id: 'gw-event', from: 'api-gateway', to: 'event-service', protocol: 'REST', color: '#0EA5E9' },
  { id: 'gw-booking', from: 'api-gateway', to: 'booking-service', protocol: 'REST', color: '#10B981' },
  { id: 'gw-payment', from: 'api-gateway', to: 'payment-service', protocol: 'REST', color: '#14B8A6' },
  { id: 'gw-ticket', from: 'api-gateway', to: 'ticket-service', protocol: 'REST', color: '#A855F7' },
  { id: 'gw-notif', from: 'api-gateway', to: 'notification-service', protocol: 'REST', color: '#EC4899' },

  // Microservices -> Data / External
  { id: 'user-google', from: 'user-service', to: 'google-cf', protocol: 'HTTPS', color: '#FB923C' },
  { id: 'user-pg', from: 'user-service', to: 'postgres', protocol: 'SQLx', color: '#3B82F6' },
  { id: 'user-resend', from: 'user-service', to: 'resend', protocol: 'SMTP/API', color: '#F43F5E', dashed: true },

  { id: 'event-pg', from: 'event-service', to: 'postgres', protocol: 'SQLx', color: '#3B82F6' },

  { id: 'booking-redis', from: 'booking-service', to: 'redis', protocol: 'LOCK', color: '#EF4444' },
  { id: 'booking-pg', from: 'booking-service', to: 'postgres', protocol: 'SQLx', color: '#3B82F6' },

  { id: 'payment-midtrans', from: 'payment-service', to: 'midtrans', protocol: 'SNAP', color: '#06B6D4' },
  { id: 'payment-pg', from: 'payment-service', to: 'postgres', protocol: 'OUTBOX', color: '#3B82F6' },
  { id: 'payment-rmq', from: 'payment-service', to: 'rabbitmq', protocol: 'AMQP', color: '#F97316' },

  { id: 'rmq-booking', from: 'rabbitmq', to: 'booking-service', protocol: 'EVENT', color: '#F97316', dashed: true },
  { id: 'rmq-ticket', from: 'rabbitmq', to: 'ticket-service', protocol: 'EVENT', color: '#F97316', dashed: true },
  { id: 'rmq-notif', from: 'rabbitmq', to: 'notification-service', protocol: 'EVENT', color: '#F97316', dashed: true },

  { id: 'ticket-pg', from: 'ticket-service', to: 'postgres', protocol: 'SQLx', color: '#3B82F6' },

  { id: 'notif-pg', from: 'notification-service', to: 'postgres', protocol: 'SQLx', color: '#3B82F6' },
  { id: 'notif-resend', from: 'notification-service', to: 'resend', protocol: 'API', color: '#F43F5E' },
  { id: 'notif-cf', from: 'notification-service', to: 'google-cf', protocol: 'TURNSTILE', color: '#FB923C', dashed: true },
];

export const ARCH_WORKFLOWS: ArchWorkflowScenario[] = [
  {
    id: 'register_otp',
    title: 'User Register + Email OTP',
    titleId: 'User Daftar + Email OTP',
    badge: 'Auth Flow',
    color: '#6366F1',
    summary: 'Shows end-to-end registration with Cloudflare Turnstile verification, Argon2id hashing, DB persistence, and Resend 6-digit OTP email.',
    summaryId: 'Alur pendaftaran akun baru mulai dari browser, validasi Turnstile, hash password Argon2id, simpan DB, hingga kirim Email OTP 6 digit via Resend.',
    steps: [
      { from: 'client', to: 'edge', action: 'POST /api/v1/auth/register', actionId: 'Kirim Form Daftar', detail: 'Browser sends name, email, password & Turnstile token', color: '#38BDF8' },
      { from: 'edge', to: 'api-gateway', action: 'Cloudflare WAF + Nginx Proxy', actionId: 'Proxy Aman HTTPS', detail: 'TLS termination & reverse proxy to :8080', color: '#F59E0B' },
      { from: 'api-gateway', to: 'user-service', action: 'Route -> user-service :8081', actionId: 'Routing ke user-service', detail: 'Gateway forwards auth request cleanly', color: '#6366F1' },
      { from: 'user-service', to: 'google-cf', action: 'Verify Turnstile Token', actionId: 'Cek Anti-Bot Turnstile', detail: 'Validates human traffic via Cloudflare siteverify', color: '#FB923C' },
      { from: 'user-service', to: 'postgres', action: 'INSERT users + email_otps', actionId: 'Simpan User & Hash OTP', detail: 'Argon2id password hash & SHA-256 OTP in user_db', color: '#2563EB' },
      { from: 'user-service', to: 'resend', action: 'Send 6-Digit OTP Email', actionId: 'Kirim Kode OTP ke Email', detail: 'Resend delivers OTP from no-reply@farnovix.web.id', color: '#F43F5E' },
    ],
  },
  {
    id: 'checkout_snap',
    title: 'Ticket Checkout + Redis Lock + Snap',
    titleId: 'Beli Tiket + Redis Lock + Snap',
    badge: 'Checkout',
    color: '#10B981',
    summary: 'Demonstrates anti-overselling Redis distributed lock, atomic quota hold, HMAC price signing, and Midtrans Snap popup token creation.',
    summaryId: 'Alur pemesanan tiket dengan Redis Lock anti-oversell, kunci kuota 10 menit, tanda tangan HMAC, dan pembuatan token Midtrans Snap.',
    steps: [
      { from: 'client', to: 'edge', action: 'POST /api/v1/bookings', actionId: 'Submit Pesanan Tiket', detail: 'Buyer submits ticket tier, qty & idempotency key', color: '#38BDF8' },
      { from: 'edge', to: 'api-gateway', action: 'Reverse Proxy -> :8080', actionId: 'Masuk API Gateway', detail: 'Stateless JWT check at gateway edge', color: '#F59E0B' },
      { from: 'api-gateway', to: 'booking-service', action: 'Route -> booking-service :8083', actionId: 'Teruskan ke booking-service', detail: 'Initiates atomic booking reservation', color: '#10B981' },
      { from: 'booking-service', to: 'redis', action: 'SET NX PX Distributed Lock', actionId: 'Kunci Kuota di Redis', detail: 'Prevents concurrent overselling during ticket war', color: '#EF4444' },
      { from: 'booking-service', to: 'postgres', action: 'Reserve Quota (10m Hold)', actionId: 'Simpan Order Pending', detail: 'Commits booking + HMAC price signature to booking_db', color: '#2563EB' },
      { from: 'api-gateway', to: 'payment-service', action: 'POST /api/v1/payments/charge', actionId: 'Buat Tagihan Pembayaran', detail: 'Verifies HMAC signature & starts payment', color: '#14B8A6' },
      { from: 'payment-service', to: 'midtrans', action: 'Create Snap Token', actionId: 'Buka Popup Midtrans Snap', detail: 'Returns snapToken for QRIS / VA / E-Wallet popup', color: '#06B6D4' },
    ],
  },
  {
    id: 'midtrans_webhook',
    title: 'Payment Webhook -> RabbitMQ -> QR Ticket',
    titleId: 'Webhook Bayar -> RabbitMQ -> E-Ticket',
    badge: 'Async Event',
    color: '#F97316',
    summary: 'Full event-driven pipeline after user pays: Midtrans SHA-512 webhook -> Outbox -> RabbitMQ fan-out to Booking, Ticket QR & Email.',
    summaryId: 'Alur event-driven saat pembayaran lunas: Webhook Midtrans SHA-512 -> Outbox -> RabbitMQ menyebar ke Booking, Cetak QR Tiket & Email.',
    steps: [
      { from: 'midtrans', to: 'edge', action: 'POST /payments/webhook/midtrans', actionId: 'Webhook Lunas Midtrans', detail: 'Midtrans notifies settlement with SHA-512 signature', color: '#06B6D4' },
      { from: 'edge', to: 'api-gateway', action: 'Forward Signed Webhook', actionId: 'Masuk API Gateway', detail: 'Passed to payment-service with raw signature', color: '#F59E0B' },
      { from: 'api-gateway', to: 'payment-service', action: 'Verify SHA-512 Signature', actionId: 'Verifikasi Signature SHA-512', detail: 'Constant-time signature check & mark payment PAID', color: '#14B8A6' },
      { from: 'payment-service', to: 'postgres', action: 'Commit Payment + Outbox Row', actionId: 'Simpan Lunas & Outbox', detail: 'Atomic ledger credit + outbox event in payment_db', color: '#2563EB' },
      { from: 'payment-service', to: 'rabbitmq', action: 'Publish payment.completed', actionId: 'Broadcast ke RabbitMQ', detail: 'Outbox relay publishes durable AMQP event', color: '#F97316' },
      { from: 'rabbitmq', to: 'booking-service', action: 'Confirm Booking PAID', actionId: 'Booking -> Paid', detail: 'Converts held quota to permanently sold', color: '#10B981' },
      { from: 'rabbitmq', to: 'ticket-service', action: 'Mint HMAC-SHA256 QR E-Ticket', actionId: 'Terbitkan E-Ticket QR', detail: 'Generates signed QR code ready in My Ticket', color: '#A855F7' },
      { from: 'rabbitmq', to: 'notification-service', action: 'Trigger Receipt Notification', actionId: 'Kirim Notifikasi Lunas', detail: 'Queues confirmation email for buyer', color: '#EC4899' },
      { from: 'notification-service', to: 'resend', action: 'Deliver E-Ticket Email', actionId: 'Email Terkirim ke Pembeli', detail: 'Resend delivers payment receipt & ticket notice', color: '#F43F5E' },
    ],
  },
  {
    id: 'qr_checkin',
    title: 'Staff Gate QR Check-In Scan',
    titleId: 'Scan QR Check-In Staff Venue',
    badge: 'Check-In',
    color: '#A855F7',
    summary: 'Real-time gate verification: Staff scans attendee QR -> Gateway validates Staff JWT -> ticket-service verifies HMAC & marks checked-in.',
    summaryId: 'Verifikasi pintu masuk venue: Staff scan QR peserta -> Gateway validasi JWT Staff -> ticket-service cek HMAC & catat check-in atomik.',
    steps: [
      { from: 'client', to: 'edge', action: 'POST /api/v1/tickets/scan', actionId: 'Scan Kamera QR Staff', detail: 'Staff scanner sends signed QR payload', color: '#38BDF8' },
      { from: 'edge', to: 'api-gateway', action: 'Verify Staff JWT at Edge', actionId: 'Cek JWT Role Staff', detail: 'Validates Staff role before hitting downstream', color: '#F59E0B' },
      { from: 'api-gateway', to: 'ticket-service', action: 'Verify HMAC-SHA256 QR', actionId: 'Verifikasi Keaslian QR', detail: 'Checks cryptographic signature & prevents double-entry', color: '#A855F7' },
      { from: 'ticket-service', to: 'postgres', action: 'UPDATE tickets SET checked_in', actionId: 'Catat Hadir di ticket_db', detail: 'Atomic single-use check-in + scan_logs audit entry', color: '#2563EB' },
    ],
  },
  {
    id: 'google_login',
    title: 'Google OAuth 2.0 Sign-In',
    titleId: 'Login Google OAuth 2.0',
    badge: 'OAuth 2.0',
    color: '#FB923C',
    summary: 'Passwordless sign-in with real Google Identity Services ID token verified against Google OAuth client ID.',
    summaryId: 'Login cepat tanpa password menggunakan Google Identity Services yang diverifikasi langsung ke server Google.',
    steps: [
      { from: 'client', to: 'edge', action: 'POST /api/v1/auth/google', actionId: 'Kirim Google ID Token', detail: 'Browser sends signed Google GIS credential', color: '#38BDF8' },
      { from: 'edge', to: 'api-gateway', action: 'Proxy -> :8080', actionId: 'Masuk API Gateway', detail: 'Forwards OAuth credential to user-service', color: '#F59E0B' },
      { from: 'api-gateway', to: 'user-service', action: 'Route -> user-service :8081', actionId: 'Proses di user-service', detail: 'Checks audience & email_verified claim', color: '#6366F1' },
      { from: 'user-service', to: 'google-cf', action: 'Verify Google id_token', actionId: 'Validasi ke Google OAuth', detail: 'Validates signature via Google tokeninfo API', color: '#FB923C' },
      { from: 'user-service', to: 'postgres', action: 'Upsert User & Issue JWT', actionId: 'Buat Sesi & Terbitkan JWT', detail: 'Updates last_login_at in user_db & returns JWT', color: '#2563EB' },
    ],
  },
];
