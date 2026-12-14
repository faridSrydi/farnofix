-- =============================================================================
-- event_db: Backfill Default Storefront Assets (Promo Banners, Farnovix Screen,
-- Featured Cities, Footer Payment Methods) when each section is currently empty.
--
-- Migration 0004 inserted creator_insight & creator_testimonial rows before
-- seed_storefront_if_empty ran, which previously caused COUNT(*) > 0 to skip
-- seeding these 4 sections on fresh deployments. Each INSERT is guarded by
-- NOT EXISTS per section so admin-managed data is never overwritten.
-- =============================================================================

-- 1. Promo Banners (section = 'promo_banner')
INSERT INTO storefront_assets (id, section, title, subtitle, image_url, mobile_url, link_url, meta, sort_order, active)
SELECT v.id, 'promo_banner', v.title, v.subtitle, v.image_url, v.mobile_url, v.link_url, '{}'::jsonb, v.sort_order, TRUE
FROM (VALUES
    ('00000000-0000-4000-9000-000000000065'::uuid, 'Pesta Diskon Akhir Tahun',       'Promo',   'https://assets.loket.com/images/ss/ss/section/1796106767_sIyuaR.jpg', 'https://assets.loket.com/images/ss/ss/section/1796106766_lCRepR.jpg', '/explore',                1),
    ('00000000-0000-4000-9000-000000000066'::uuid, 'Spotlight Promosi Event',        'Creator', 'https://assets.loket.com/images/ss/ss/section/1782980458_qS9qcd.jpg', 'https://assets.loket.com/images/ss/ss/section/1782980457_68P1nc.jpg', '/organizer/create-event', 2),
    ('00000000-0000-4000-9000-000000000067'::uuid, 'Promo Akhir Tahun Pasti Bisa',   'Promo',   'https://assets.loket.com/images/ss/ss/section/1796619984_QS597X.jpg', 'https://assets.loket.com/images/ss/ss/section/1796619984_ittLD7.jpg', '/explore',                3),
    ('00000000-0000-4000-9000-000000000068'::uuid, 'Buat Event Bersama Creator',     'Creator', 'https://assets.loket.com/images/ss/ss/section/1779252844_7QpLRz.jpg', 'https://assets.loket.com/images/ss/ss/section/1779252844_XKgkJb.jpg', '/organizer/create-event', 4),
    ('00000000-0000-4000-9000-000000000069'::uuid, 'Program Spesial Pengguna',       'Promo',   'https://assets.loket.com/images/ss/ss/section/1795414188_UEKWzx.jpg', 'https://assets.loket.com/images/ss/ss/section/1795414187_IwEntU.jpg', '/explore',                5)
) AS v(id, title, subtitle, image_url, mobile_url, link_url, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM storefront_assets WHERE section = 'promo_banner')
ON CONFLICT (id) DO NOTHING;

-- 2. Farnovix Screen Movies (section = 'screen_movie')
INSERT INTO storefront_assets (id, section, title, subtitle, image_url, mobile_url, link_url, meta, sort_order, active)
SELECT v.id, 'screen_movie', v.title, 'Bioskop', v.image_url, NULL, '/explore', v.meta, v.sort_order, TRUE
FROM (VALUES
    ('00000000-0000-4000-9000-0000000000c9'::uuid, 'The Hunger Games: Sunrise on the Reaping', 'https://assets.loket.com/images/ss/ss/section/1795147982_9EDn2m.jpg', '{"from":"#312e81","to":"#0f172a"}'::jsonb, 1),
    ('00000000-0000-4000-9000-0000000000ca'::uuid, 'People Pleaser: Si Paling Gak Enakan',     'https://assets.loket.com/images/ss/ss/section/1795148397_h3F9R5.jpg', '{"from":"#be185d","to":"#4c0519"}'::jsonb, 2),
    ('00000000-0000-4000-9000-0000000000cb'::uuid, 'Hamka Awal Mula Vol. 3',                   'https://assets.loket.com/images/ss/ss/section/1795148434_jrFep2.jpg', '{"from":"#1e3a8a","to":"#0f172a"}'::jsonb, 3),
    ('00000000-0000-4000-9000-0000000000cc'::uuid, 'Gak Ada Matinya',                          'https://assets.loket.com/images/ss/ss/section/1794209264_JdTyKT.jpg', '{"from":"#1e293b","to":"#0f172a"}'::jsonb, 4)
) AS v(id, title, image_url, meta, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM storefront_assets WHERE section = 'screen_movie')
ON CONFLICT (id) DO NOTHING;

-- 3. Featured Cities (section = 'featured_city')
INSERT INTO storefront_assets (id, section, title, subtitle, image_url, mobile_url, link_url, meta, sort_order, active)
SELECT v.id, 'featured_city', v.title, v.subtitle, v.image_url, NULL, v.link_url, v.meta, v.sort_order, TRUE
FROM (VALUES
    ('00000000-0000-4000-9000-00000000012d'::uuid, 'DKI Jakarta',    'Jakarta',      'https://assets.loket.com/images/ss/ss/section/city/1776240999_Pz9rT1.png', '/explore?city=Jakarta',        '{"bar":"linear-gradient(270deg, #FC9875 0%, #FC9F84 25%, #FDA992 50%, #FDB49F 75%, #FEE0D7 100%)"}'::jsonb, 1),
    ('00000000-0000-4000-9000-00000000012e'::uuid, 'Kota Denpasar',  'Denpasar',     'https://assets.loket.com/images/ss/ss/section/city/1776304860_txrWfW.png', '/explore?city=Denpasar',       '{"bar":"linear-gradient(270deg, #7CD3DA 0%, #8AD3DB 25%, #97D4DC 50%, #A4D5DD 75%, #D2EBEE 100%)"}'::jsonb, 2),
    ('00000000-0000-4000-9000-00000000012f'::uuid, 'Bandung',        'Bandung',      'https://assets.loket.com/images/ss/ss/section/city/1776304861_YgMftl.png', '/explore?city=Bandung',        '{"bar":"linear-gradient(270deg, #7CA2FC 0%, #85A9FC 25%, #8EB0FD 50%, #9AB9FD 75%, #C3D6FE 100%)"}'::jsonb, 3),
    ('00000000-0000-4000-9000-000000000130'::uuid, 'Kota Surabaya',  'Surabaya',     'https://assets.loket.com/images/ss/ss/section/city/1776304861_X5V2qS.png', '/explore?city=Surabaya',       '{"bar":"linear-gradient(270deg, #76B795 0%, #85B99C 25%, #93BDA6 50%, #A1C4B2 75%, #CDE0D6 100%)"}'::jsonb, 4),
    ('00000000-0000-4000-9000-000000000131'::uuid, 'Kuala Lumpur',   'Kuala Lumpur', 'https://assets.loket.com/images/ss/ss/section/city/1777539618_wUG9mb.png', '/explore?city=Kuala%20Lumpur', '{"bar":"linear-gradient(270deg, #FC7878 0%, #FC8182 25%, #FC8B8B 50%, #FD9897 75%, #FEC4C3 100%)"}'::jsonb, 5)
) AS v(id, title, subtitle, image_url, link_url, meta, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM storefront_assets WHERE section = 'featured_city')
ON CONFLICT (id) DO NOTHING;

-- 4. Footer Payment Method Logos (section = 'payment_method')
INSERT INTO storefront_assets (id, section, title, subtitle, image_url, mobile_url, link_url, meta, sort_order, active)
SELECT v.id, 'payment_method', v.title, v.subtitle, v.image_url, NULL, '/explore', '{}'::jsonb, v.sort_order, TRUE
FROM (VALUES
    ('00000000-0000-4000-9000-000000000191'::uuid, 'QRIS',         'qris',       'https://assets.loket.com/images/ss/payment-info/1776244117_Vo5PZ2.png', 1),
    ('00000000-0000-4000-9000-000000000192'::uuid, 'BCA',          'bca',        'https://assets.loket.com/images/ss/payment-info/1776244240_BUnroR.png', 2),
    ('00000000-0000-4000-9000-000000000193'::uuid, 'Mandiri',      'mandiri',    'https://assets.loket.com/images/ss/payment-info/1776244259_he5N8W.png', 3),
    ('00000000-0000-4000-9000-000000000194'::uuid, 'BRI',          'bri',        'https://assets.loket.com/images/ss/payment-info/1776244275_bSFSc4.png', 4),
    ('00000000-0000-4000-9000-000000000195'::uuid, 'BNI',          'bni',        'https://assets.loket.com/images/ss/payment-info/1776244288_VcpUe7.png', 5),
    ('00000000-0000-4000-9000-000000000196'::uuid, 'BTN',          'btn',        'https://assets.loket.com/images/ss/payment-info/1776244339_cIpOOC.png', 6),
    ('00000000-0000-4000-9000-000000000197'::uuid, 'BSI',          'bsi',        'https://assets.loket.com/images/ss/payment-info/1776244360_3tQfmK.png', 7),
    ('00000000-0000-4000-9000-000000000198'::uuid, 'Permata Bank', 'permata',    'https://assets.loket.com/images/ss/payment-info/1776244374_B5b4MH.png', 8),
    ('00000000-0000-4000-9000-000000000199'::uuid, 'Visa',         'visa',       'https://assets.loket.com/images/ss/payment-info/1776244391_4rc3Yn.png', 9),
    ('00000000-0000-4000-9000-00000000019a'::uuid, 'Mastercard',   'mastercard', 'https://assets.loket.com/images/ss/payment-info/1776244401_Q19HEQ.png', 10),
    ('00000000-0000-4000-9000-00000000019b'::uuid, 'ShopeePay',    'shopeepay',  'https://assets.loket.com/images/ss/payment-info/1776244421_TxsWmC.png', 11),
    ('00000000-0000-4000-9000-00000000019c'::uuid, 'GoPay',        'gopay',      'https://assets.loket.com/images/ss/payment-info/1776244441_6MedgT.png', 12),
    ('00000000-0000-4000-9000-00000000019d'::uuid, 'Indodana',     'indodana',   'https://assets.loket.com/images/ss/payment-info/1776303171_U9CwKh.png', 13),
    ('00000000-0000-4000-9000-00000000019e'::uuid, 'senangPay',    'senangpay',  'https://assets.loket.com/images/ss/payment-info/1776244499_JohgNg.png', 14),
    ('00000000-0000-4000-9000-00000000019f'::uuid, 'Indomaret',    'indomaret',  'https://assets.loket.com/images/ss/payment-info/1776244514_0uO16W.png', 15),
    ('00000000-0000-4000-9000-0000000001a0'::uuid, 'Alfamart',     'alfamart',   'https://assets.loket.com/images/ss/payment-info/1776244525_mQXGGO.png', 16)
) AS v(id, title, subtitle, image_url, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM storefront_assets WHERE section = 'payment_method')
ON CONFLICT (id) DO NOTHING;
