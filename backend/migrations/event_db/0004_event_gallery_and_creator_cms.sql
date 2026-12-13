-- =============================================================================
-- event_db: Per-Event Gallery Images + Dynamic Creator Insights & Testimonials
-- Removes remaining frontend hardcoded lists so Event Gallery and /creator
-- Insights & Testimonials are 100% PostgreSQL-backed and Admin/Organizer editable.
-- =============================================================================

-- 1. Add per-event gallery_images JSONB column (array of { "url": "...", "caption": "..." })
ALTER TABLE events
    ADD COLUMN IF NOT EXISTS gallery_images JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Seed initial per-event gallery photos from each event's own official banner & poster
UPDATE events
SET gallery_images = (
    SELECT COALESCE(jsonb_agg(item), '[]'::jsonb)
    FROM (
        SELECT jsonb_build_object('url', banner_image, 'caption', title || ' — Official Banner') AS item
        WHERE banner_image IS NOT NULL AND banner_image <> ''
        UNION ALL
        SELECT jsonb_build_object('url', poster_image, 'caption', title || ' — Official Poster') AS item
        WHERE poster_image IS NOT NULL AND poster_image <> '' AND poster_image IS DISTINCT FROM banner_image
    ) sub
)
WHERE gallery_images = '[]'::jsonb
  AND (banner_image IS NOT NULL OR poster_image IS NOT NULL);

-- 2. Extend storefront_assets.section CHECK constraint for Creator Insights & Testimonials
ALTER TABLE storefront_assets
    DROP CONSTRAINT IF EXISTS storefront_assets_section_check;

ALTER TABLE storefront_assets
    ADD CONSTRAINT storefront_assets_section_check
    CHECK (section IN (
        'promo_banner',
        'screen_movie',
        'featured_city',
        'payment_method',
        'creator_insight',
        'creator_testimonial'
    ));

-- 3. Seed Creator Insights (bilingual EN + meta.title_id / meta.subtitle_id)
INSERT INTO storefront_assets (id, section, title, subtitle, image_url, link_url, meta, sort_order, active)
VALUES
    (
        '30000000-0000-4000-a000-000000000101',
        'creator_insight',
        '5 Proven Ways to Sell Out Early-Bird Tickets in 24 Hours',
        'Use tiered pricing, scarcity timers, and exclusive promo codes to ignite first-day momentum.',
        'https://assets.loket.com/images/ss/1795683772_3fyiOT.png',
        '/help',
        '{"tag":"Farnovix Tips","title_id":"5 Cara Ampuh Jual Habis Tiket Early-Bird dalam 24 Jam","subtitle_id":"Manfaatkan harga bertingkat, kuota terbatas, dan kode promo eksklusif untuk memicu antusiasme hari pertama.","from":"#2563EB","to":"#1E3A8A"}'::jsonb,
        1,
        TRUE
    ),
    (
        '30000000-0000-4000-a000-000000000102',
        'creator_insight',
        'Zero-Queue Gate Check-in Playbook for 10,000+ Attendees',
        'How secure QR e-tickets and multi-staff mobile scanners verify 30+ attendees per minute.',
        'https://assets.loket.com/images/ss/1787898948_drUqgv.jpg',
        '/help',
        '{"tag":"Farnovix Guide","title_id":"Panduan Check-in Tanpa Antre untuk 10.000+ Penonton","subtitle_id":"Bagaimana e-ticket QR terverifikasi dan multi-staff scanner memproses 30+ peserta per menit.","from":"#F97316","to":"#EA580C"}'::jsonb,
        2,
        TRUE
    ),
    (
        '30000000-0000-4000-a000-000000000103',
        'creator_insight',
        'How Transparent Payment Methods Boost Checkout Conversion by 32%',
        'Offering QRIS, Virtual Accounts, and E-Wallets removes friction right at the final checkout step.',
        'https://assets.loket.com/images/ss/1796619746_NlrxtR.jpg',
        '/help',
        '{"tag":"Farnovix Insight","title_id":"Kenapa Pilihan Pembayaran Lengkap Menaikkan Konversi Checkout 32%","subtitle_id":"Menyediakan QRIS, Virtual Account, dan E-Wallet memangkas drop-off pembeli tepat di tahap pembayaran.","from":"#4F46E5","to":"#1E1B4B"}'::jsonb,
        3,
        TRUE
    ),
    (
        '30000000-0000-4000-a000-000000000104',
        'creator_insight',
        'Building Repeat Fans with Your Custom Organizer Brand Page',
        'Turn one-time ticket buyers into a loyal community using a dedicated slug, branding, and event archive.',
        'https://assets.loket.com/images/ss/1788442140_luFz1P.jpg',
        '/help',
        '{"tag":"Farnovix Growth","title_id":"Membangun Penonton Setia Lewat Halaman Profil Penyelenggara","subtitle_id":"Ubah pembeli tiket sekali datang menjadi komunitas setia lewat slug khusus, logo brand, dan arsip event.","from":"#0EA5E9","to":"#1D4ED8"}'::jsonb,
        4,
        TRUE
    )
ON CONFLICT (id) DO NOTHING;

-- 4. Seed Creator Testimonials (editable by Admin in PostgreSQL event_db.storefront_assets)
INSERT INTO storefront_assets (id, section, title, subtitle, image_url, link_url, meta, sort_order, active)
VALUES
    (
        '30000000-0000-4000-a000-000000000201',
        'creator_testimonial',
        'Raka Pratama',
        'Switching our annual music festival to Farnovix cut our gate check-in time in half. Even during flash sales with thousands of concurrent buyers, ticket inventory stayed 100% accurate.',
        '',
        '/creator',
        '{"role":"Festival Director","orgIndex":"0","initials":"RP","bg":"bg-brand-600","subtitle_id":"Pindah ke Farnovix memangkas waktu antre check-in festival musik tahunan kami hingga setengahnya. Saat flash sale ribuan pembeli bersamaan, stok tiket tetap 100% akurat tanpa kendala."}'::jsonb,
        1,
        TRUE
    ),
    (
        '30000000-0000-4000-a000-000000000202',
        'creator_testimonial',
        'Nadia Kusuma',
        'The real-time organizer dashboard and transparent payout reports make financial reconciliation effortless for our sponsors and finance team right after the event wraps.',
        '',
        '/creator',
        '{"role":"Head of Operations","orgIndex":"1","initials":"NK","bg":"bg-orange-500","subtitle_id":"Dashboard real-time dan laporan mutasi saldo yang transparan membuat rekonsiliasi keuangan untuk sponsor dan tim finance jadi sangat cepat begitu acara selesai."}'::jsonb,
        2,
        TRUE
    ),
    (
        '30000000-0000-4000-a000-000000000203',
        'creator_testimonial',
        'Dimas Aditya',
        'We launched our city event in under 15 minutes — multi-tier tickets, voucher promos, and dedicated gate staff accounts all worked seamlessly on mobile.',
        '',
        '/creator',
        '{"role":"Event Producer","orgIndex":"2","initials":"DA","bg":"bg-indigo-600","subtitle_id":"Kami meluncurkan acara kurang dari 15 menit — kategori tiket bertingkat, kode voucher, hingga akun staff scanner berjalan mulus langsung dari HP."}'::jsonb,
        3,
        TRUE
    )
ON CONFLICT (id) DO NOTHING;
