-- =============================================================================
-- event_db: Dynamic Blog Posts (`blog_posts`)
-- 100% PostgreSQL-backed bilingual blog articles with live view tracking & Admin CMS.
-- =============================================================================

CREATE TABLE IF NOT EXISTS blog_posts (
    id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    slug         TEXT        NOT NULL UNIQUE,
    title        TEXT        NOT NULL,
    title_id     TEXT        NOT NULL DEFAULT '',
    excerpt      TEXT        NOT NULL DEFAULT '',
    excerpt_id   TEXT        NOT NULL DEFAULT '',
    content      TEXT        NOT NULL DEFAULT '',
    content_id   TEXT        NOT NULL DEFAULT '',
    category     TEXT        NOT NULL DEFAULT 'Tips',
    cover_image  TEXT        NOT NULL DEFAULT '',
    author_name  TEXT        NOT NULL DEFAULT 'Farnovix Editorial',
    author_role  TEXT        NOT NULL DEFAULT 'Editorial Team',
    read_minutes INT         NOT NULL DEFAULT 4 CHECK (read_minutes >= 1),
    featured     BOOLEAN     NOT NULL DEFAULT FALSE,
    published    BOOLEAN     NOT NULL DEFAULT TRUE,
    views        INT         NOT NULL DEFAULT 0,
    published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_blog_posts_published
    ON blog_posts (published, featured DESC, published_at DESC);

CREATE INDEX IF NOT EXISTS idx_blog_posts_category
    ON blog_posts (category) WHERE published = TRUE;

INSERT INTO blog_posts (
    id, slug, title, title_id, excerpt, excerpt_id, content, content_id,
    category, cover_image, author_name, author_role, read_minutes, featured, published, views, published_at
)
VALUES
    (
        '40000000-0000-4000-a000-000000000001',
        '5-proven-ways-sell-out-early-bird-tickets',
        '5 Proven Ways to Sell Out Early-Bird Tickets in 24 Hours',
        '5 Cara Ampuh Jual Habis Tiket Early-Bird dalam 24 Jam',
        'Use tiered pricing, clear quota scarcity, and exclusive community promo codes to spark high-velocity ticket sales on launch day.',
        'Manfaatkan harga bertingkat, kuota terbatas yang transparan, dan kode promo komunitas untuk memicu penjualan kencang sejak hari pertama.',
        'Launching ticket sales is the single most decisive moment in your event marketing timeline. When your early-bird tier sells out quickly, it builds organic social proof that accelerates every presale and regular tier afterward.

1. Announce the exact drop time 7 days in advance. Pair your teaser posts with a countdown and a preview of the ticket tier breakdown so fans already know which pass they want before doors open online.

2. Keep early-bird quotas intentionally tight (10% to 15% of total venue capacity). A clear remaining counter motivates interested visitors to complete checkout right away instead of bookmarking for later.

3. Reward your loyal community first with a 24-hour exclusive voucher code. Using Farnovix voucher limits, you can cap redemptions cleanly and track exactly which community channel drove the most orders.

4. Offer frictionless checkout across QRIS, Virtual Accounts, and E-Wallets so mobile buyers finish paying in under 60 seconds without switching devices.

5. Celebrate the early-bird sellout publicly on Instagram Stories and immediately transition momentum into Presale 1.',
        'Peluncuran penjualan tiket adalah momen paling menentukan dalam kampanye promosi event. Ketika kategori early-bird terjual habis dengan cepat, efek social proof yang muncul akan mendongkrak penjualan presale dan reguler berikutnya.

1. Umumkan jam buka penjualan minimal 7 hari sebelumnya. Lengkapi teaser dengan daftar harga tiap kategori agar calon penonton sudah menentukan pilihan sebelum penjualan dibuka.

2. Atur kuota early-bird secara proporsional (10%–15% dari total kapasitas venue). Sisa kuota yang jelas mendorong pembeli langsung checkout tanpa menunda.

3. Berikan akses lebih awal bagi komunitas setia menggunakan kode voucher eksklusif 24 jam. Kamu bisa membatasi kuota voucher langsung dari Organizer Studio untuk mengukur efektivitas tiap kanal promosi.

4. Pastikan metode pembayaran lengkap tersedia mulai dari QRIS, Virtual Account, hingga E-Wallet agar pembeli dari ponsel dapat menyelesaikan transaksi dalam hitungan detik.

5. Bagikan pengumuman sold-out early-bird di media sosial untuk langsung mengarahkan antusiasme penonton ke fase Presale 1.',
        'Tips',
        'https://assets.loket.com/images/ss/1795683772_3fyiOT.png',
        'Alya Putri',
        'Creator Growth Lead',
        5,
        TRUE,
        TRUE,
        342,
        now() - interval '2 days'
    ),
    (
        '40000000-0000-4000-a000-000000000002',
        'zero-queue-gate-check-in-playbook',
        'Zero-Queue Gate Check-in Playbook for 10,000+ Attendees',
        'Panduan Check-in Tanpa Antre untuk 10.000+ Penonton',
        'How event teams organize entrance lanes, multi-staff mobile QR scanners, and pre-event attendee reminders to process 30+ guests per minute.',
        'Cara tim event mengatur jalur masuk, scanner QR multi-staf di ponsel, dan pengingat sebelum hari-H untuk memproses 30+ peserta per menit.',
        'First impressions at a live event start at the entrance gate—not on the main stage. Long queues frustrate fans and delay opening acts, even when the production inside is world-class.

Start by separating entrance lanes by ticket tier (VIP, Early Entry, and General Admission) and placing clear signage 30 meters ahead of the scan point so attendees have their QR e-ticket brightness turned up before reaching staff.

Assign one dedicated gate staff account per 500 expected guests per hour. With Farnovix Staff Scanner running directly in mobile browsers, every staff member scans tickets independently while duplicate-entry checks stay synchronized in real time.

Finally, send a quick pre-event reminder 24 hours before doors open with venue parking details, gate opening hours, and a direct shortcut to My Tickets.',
        'Kesan pertama penonton terhadap sebuah acara dimulai dari pintu masuk, bukan dari panggung utama. Antrean panjang di gate dapat mengurangi kenyamanan penonton bahkan sebelum pertunjukan dimulai.

Pisahkan jalur masuk berdasarkan kategori tiket (VIP, Early Entry, dan Reguler) serta pasang penanda jalur 30 meter sebelum meja scan agar penonton sudah menyiapkan layar QR e-ticket sejak mengantre.

Siapkan satu akun staf scanner untuk setiap 500 penonton per jam. Dengan Farnovix Staff Scanner yang langsung berjalan di browser ponsel, seluruh staf dapat memindai tiket secara paralel sambil tetap mencegah tiket ganda secara real-time.

Jangan lupa kirim pengingat H-1 berisi informasi parkir venue, jam open gate, dan tautan cepat ke halaman My Ticket.',
        'Guide',
        'https://assets.loket.com/images/ss/1787898948_drUqgv.jpg',
        'Bima Nugraha',
        'Event Operations Specialist',
        6,
        FALSE,
        TRUE,
        289,
        now() - interval '5 days'
    ),
    (
        '40000000-0000-4000-a000-000000000003',
        'transparent-payment-methods-boost-conversion',
        'How Transparent Payment Methods Boost Checkout Conversion by 32%',
        'Kenapa Pilihan Pembayaran Lengkap Menaikkan Konversi Checkout 32%',
        'Offering instant QRIS, Virtual Accounts, E-Wallets, and upfront pricing removes drop-off right at the final checkout step.',
        'Menyediakan QRIS instan, Virtual Account, E-Wallet, dan rincian harga transparan memangkas drop-off pembeli tepat di tahap pembayaran.',
        'Cart abandonment in event ticketing rarely happens because fans changed their minds about the lineup—it happens when checkout introduces unexpected friction or hidden charges at the final step.

Our analysis across live concerts, campus festivals, and workshops reveals three key conversion drivers:

1. Show the complete price breakdown—subtotal, voucher discount, and service fee—clearly before the buyer clicks Pay.

2. Support Guest Checkout alongside member login so first-time buyers can grab limited tickets immediately without stopping to create a password.

3. Provide familiar local payment rails (QRIS, BCA/Mandiri/BNI/BRI Virtual Accounts, E-Wallets, and Credit Cards) with instant confirmation so e-tickets appear in My Tickets the moment payment settles.',
        'Pembatalan di halaman checkout event jarang terjadi karena penonton berubah pikiran, melainkan karena hambatan pembayaran atau biaya tersembunyi di langkah terakhir.

Tiga faktor utama yang paling berdampak pada naiknya konversi pembelian tiket:

1. Tampilkan rincian biaya secara transparan—subtotal, potongan voucher, dan biaya layanan—sebelum pembeli menekan tombol bayar.

2. Dukung Guest Checkout di samping login akun agar pembeli baru bisa langsung mengamankan tiket terbatas tanpa terhambat proses pendaftaran.

3. Sediakan metode pembayaran lokal favorit (QRIS, Virtual Account bank utama, E-Wallet, dan Kartu Kredit) dengan konfirmasi instan agar e-ticket langsung aktif begitu pembayaran selesai.',
        'Insight',
        'https://assets.loket.com/images/ss/1796619746_NlrxtR.jpg',
        'Clara Wijaya',
        'Product Analytics',
        4,
        FALSE,
        TRUE,
        214,
        now() - interval '9 days'
    ),
    (
        '40000000-0000-4000-a000-000000000004',
        'building-repeat-fans-organizer-brand-page',
        'Building Repeat Fans with Your Custom Organizer Brand Page',
        'Membangun Penonton Setia Lewat Halaman Profil Penyelenggara',
        'Turn one-time ticket buyers into a loyal community using a dedicated organizer slug, verified branding, and curated event archives.',
        'Ubah pembeli tiket sekali datang menjadi komunitas setia lewat slug khusus, logo brand terverifikasi, dan arsip event yang rapi.',
        'Great event creators do not start from zero every time they announce a new show. Every attendee who buys a ticket to your workshop or concert is a warm fan for your next edition.

A dedicated Organizer Profile page acts as your brand home—featuring your official logo, cover banner, verified badge, upcoming shows, and completed event archive in one memorable link (such as /organizers/your-brand).

Share your organizer link in your Instagram bio, sponsor decks, and post-event thank-you emails so fans can always discover what you are hosting next.',
        'Kreator event yang sukses tidak pernah memulai promosi dari nol di setiap acara baru. Setiap penonton yang pernah hadir adalah calon penonton setia untuk edisi berikutnya.

Halaman Profil Penyelenggara berfungsi sebagai rumah resmi brand kamu—menampilkan logo, cover banner, lencana terverifikasi, daftar event aktif, hingga arsip acara yang telah selesai dalam satu tautan yang mudah diingat.

Cantumkan tautan halaman penyelenggara di bio Instagram, proposal sponsor, dan email terima kasih pasca-acara agar penonton selalu mudah mengikuti jadwal acaramu selanjutnya.',
        'Creator Story',
        'https://assets.loket.com/images/ss/1788442140_luFz1P.jpg',
        'Raka Pratama',
        'Community Partner',
        4,
        FALSE,
        TRUE,
        198,
        now() - interval '13 days'
    ),
    (
        '40000000-0000-4000-a000-000000000005',
        'guide-to-music-festivals-indonesia-2026',
        'Weekend Guide: Top Music, Art & Running Events Across Indonesia',
        'Panduan Akhir Pekan: Rekomendasi Konser, Pameran Seni & Lari di Indonesia',
        'From intimate acoustic nights in Jakarta Kota Tua to scenic morning runs and design weeks in Bandung, plan your next weekend escape.',
        'Dari konser akustik di Kota Tua Jakarta hingga lari pagi di tepi teluk dan pekan desain di Bandung, rencanakan akhir pekanmu.',
        'Live culture across Indonesia is thriving more than ever—spanning multi-genre music festivals, indie theater showcases, creative workshops, and community running events.

In Jakarta, historic venues like Kota Tua and Senayan continue to host standout sunset concerts and national competitions. Meanwhile, Bandung and Yogyakarta shine as hubs for contemporary art exhibitions, theater performances, and hands-on photography workshops.

Tip for festival-goers: use the Explore filter by City and Date on Farnovix to spot early-bird drops before weekend prices climb.',
        'Agenda hiburan dan komunitas di berbagai kota Indonesia kini semakin beragam—mulai dari festival musik lintas genre, pementasan teater, workshop kreatif, hingga event lari bersama.

Di Jakarta, area ikonik seperti Kota Tua dan Senayan rutin menghadirkan konser sore dan kompetisi berskala nasional. Sementara Bandung dan Yogyakarta tetap menjadi pusat pameran seni kontemporer, teater, dan kelas fotografi akhir pekan.

Tips untuk penonton: gunakan filter Kota dan Tanggal di halaman Explore Farnovix agar tidak ketinggalan harga tiket early-bird.',
        'Event News',
        'https://assets.loket.com/images/ss/1796106635_zkdVwf.jpg',
        'Farnovix Editorial',
        'Editorial Team',
        3,
        FALSE,
        TRUE,
        267,
        now() - interval '17 days'
    ),
    (
        '40000000-0000-4000-a000-000000000006',
        'smart-tips-buying-concert-tickets-safely',
        'Smart Checklist for Buying Concert Tickets Safely Online',
        'Checklist Aman Membeli Tiket Konser Secara Online',
        'Protect yourself from unofficial resellers and fake screenshots with these five essential habits before every concert drop.',
        'Lindungi dirimu dari calo tidak resmi dan tangkapan layar palsu lewat lima kebiasaan penting sebelum membeli tiket konser.',
        'Exciting concert announcements often attract unofficial resellers offering suspiciously cheap passes or reused screenshots. Follow these five quick checks to stay 100% safe:

1. Always purchase directly through the official ticketing platform link shared by the verified organizer.
2. Double-check the event date, venue address, and ticket tier perks on the official event detail page before checking out.
3. Never share a clear photo of your QR e-ticket barcode on social media—anyone with the QR code can attempt to scan it first at the gate.
4. Keep your order code handy if you used Guest Checkout so you can retrieve your official e-ticket anytime in My Tickets.
5. Verify that your payment completes within the active countdown window and confirm your order status updates to Paid.',
        'Pengumuman konser besar sering dimanfaatkan oknum calo yang menawarkan tiket dengan harga mencurigakan atau tangkapan layar palsu. Terapkan lima langkah ini agar pembelianmu selalu aman:

1. Selalu beli tiket melalui tautan platform resmi yang dibagikan penyelenggara terverifikasi.
2. Periksa kembali tanggal acara, lokasi venue, dan fasilitas kategori tiket di halaman detail event sebelum membayar.
3. Jangan pernah mengunggah foto kode QR e-ticket secara terbuka di media sosial agar tidak disalahgunakan pihak lain di gate.
4. Simpan kode pesanan jika menggunakan Guest Checkout agar e-ticket resmi selalu bisa diakses kembali di halaman My Ticket.
5. Pastikan pembayaran diselesaikan sebelum batas waktu reservasi habis hingga status pesanan berubah menjadi Lunas.',
        'Guide',
        'https://assets.loket.com/images/ss/1795683772_3fyiOT.png',
        'Farnovix Safety Team',
        'Trust & Safety',
        4,
        FALSE,
        TRUE,
        312,
        now() - interval '21 days'
    )
ON CONFLICT (slug) DO NOTHING;

-- Point creator_insight storefront items directly to their real /blog/:slug articles
UPDATE storefront_assets SET link_url = '/blog/5-proven-ways-sell-out-early-bird-tickets' WHERE id = '30000000-0000-4000-a000-000000000101';
UPDATE storefront_assets SET link_url = '/blog/zero-queue-gate-check-in-playbook' WHERE id = '30000000-0000-4000-a000-000000000102';
UPDATE storefront_assets SET link_url = '/blog/transparent-payment-methods-boost-conversion' WHERE id = '30000000-0000-4000-a000-000000000103';
UPDATE storefront_assets SET link_url = '/blog/building-repeat-fans-organizer-brand-page' WHERE id = '30000000-0000-4000-a000-000000000104';
