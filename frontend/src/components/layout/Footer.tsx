import { Link } from 'react-router-dom';
import { Facebook, Instagram, Linkedin, ShieldCheck, Youtube } from 'lucide-react';
import { Logo } from '../common/Logo';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../lib/i18n';

export function Footer() {
  const paymentMethods = useAppStore((s) => s.storefront.paymentMethods);
  const { isEn, tr } = useI18n();

  const columns = [
    {
      title: tr('About Farnovix', 'Tentang Farnovix'),
      links: [
        [tr('About us', 'Tentang kami'), '/about'],
        ['Blog', '/blog'],
        [tr('Help', 'Bantuan'), '/help'],
      ],
      more: [
        [tr('Products', 'Produk'), null],
        [tr('Explore Events', 'Explore Event'), '/explore'],
        [tr('Event Categories', 'Kategori Event'), '/categories'],
      ],
    },
    {
      title: 'Event Creator',
      links: [
        [tr('Create an event', 'Buat event'), '/organizer/create-event'],
        [tr('Partner with us', 'Kerja sama dengan kami'), '/creator'],
        [tr('Creator handbook', 'Buku panduan creator'), '/help'],
      ],
      more: [],
    },
    {
      title: tr('Support', 'Dukungan'),
      links: [
        [tr('Help center', 'Pusat bantuan'), '/help'],
        [tr('Terms & conditions', 'Syarat dan ketentuan'), '/terms'],
        [tr('Privacy policy', 'Kebijakan privasi'), '/privacy'],
        ['FAQ', '/faq'],
        [tr('Contact us', 'Hubungi kami'), '/contact'],
      ],
      more: [],
    },
  ];

  return (
    <footer className="mt-24 border-t border-black/[0.08] bg-white">
      <div className="mx-auto grid w-full max-w-[1320px] gap-10 px-4 py-12 md:grid-cols-[1.15fr_0.95fr_0.95fr_0.95fr_1.6fr] md:px-8">
        <div>
          <Logo />
          <p className="mt-5 max-w-[260px] text-sm leading-relaxed text-ink-500">
            {isEn
              ? 'Book tickets for concerts, festivals, sports events, and unforgettable experiences easily on Farnovix.'
              : 'Beli tiket konser, festival, sport event, dan event seru lainnya dengan mudah di Farnovix.'}
          </p>
          <p className="mt-7 text-sm font-semibold text-ink-900">
            {tr('Security & privacy', 'Keamanan dan privasi')}
          </p>
          <div className="mt-3 inline-flex items-center gap-2 rounded-lg border border-black/[0.1] px-3 py-2 text-xs text-ink-700">
            <ShieldCheck className="h-4 w-4 text-brand-700" />
            {tr('Encrypted transactions', 'Transaksi terenkripsi')}
          </div>
        </div>

        {columns.map((col) => (
          <div key={col.title}>
            <p className="text-sm font-semibold text-ink-900">{col.title}</p>
            <ul className="mt-4 space-y-3 text-sm text-ink-500">
              {col.links.map(([label, to]) => (
                <li key={label}>
                  <Link to={to as string} className="transition hover:text-brand-700">{label}</Link>
                </li>
              ))}
            </ul>
            {col.more.length > 0 && (
              <>
                <p className="mt-7 text-sm font-semibold text-ink-900">{tr('Products', 'Produk')}</p>
                <ul className="mt-4 space-y-3 text-sm text-ink-500">
                  {col.more.slice(1).map(([label, to]) => (
                    <li key={label as string}>
                      <Link to={to as string} className="transition hover:text-brand-700">{label}</Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        ))}

        <div>
          <p className="text-sm font-semibold text-ink-900">
            {tr('Payment methods', 'Pilihan pembayaran')}
          </p>
          <div className="mt-4 grid grid-cols-6 gap-2">
            {paymentMethods.map((p) => (
              <span
                key={p.id}
                title={p.title}
                className="flex aspect-square items-center justify-center"
              >
                <img src={p.imageUrl} alt={p.title} loading="lazy" className="h-full w-full object-contain" />
              </span>
            ))}
          </div>
          <p className="mt-7 text-sm font-semibold text-ink-900">
            {tr('Follow us for updates', 'Ikuti kami untuk update')}
          </p>
          <div className="mt-4 flex gap-2">
            {[Instagram, Youtube, Facebook, Linkedin].map((Icon, i) => (
              <a key={i} href="#" aria-label="Social media" className="grid h-9 w-9 place-items-center rounded-full border border-black/[0.1] text-ink-700 transition hover:border-brand-600 hover:text-brand-700">
                <Icon className="h-4 w-4" />
              </a>
            ))}
          </div>
        </div>
      </div>

      <div className="border-t border-black/[0.06] py-5 text-center text-xs text-ink-500">
        {tr(
          '© 2026 Farnovix. All rights reserved.',
          '© 2026 Farnovix. Seluruh hak cipta dilindungi.',
        )}
      </div>
    </footer>
  );
}
