import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowRight, Check, ChevronDown, ChevronLeft, Clock, Copy, Mail, Search, Send, X } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { api } from '../../lib/api';
import { useI18n, type Lang } from '../../lib/i18n';
import { formatNumber, totalSold } from '../../utils';
import { useForm } from 'react-hook-form';
import { Button, Field, Input, Textarea } from '../../components/ui/primitives';
import { Logo } from '../../components/common/Logo';
import { TurnstileWidget, getTurnstileSiteKey } from '../../components/common/TurnstileWidget';
import { AnimatedDetailIcon, AnimatedHelpIcon, type HelpIconName } from '../../components/home/AnimatedSectionIcon';

type PageKey = 'about' | 'faq' | 'contact' | 'terms' | 'privacy' | 'help';

type FaqCategory = 'tickets' | 'payments' | 'refunds' | 'organizers';

const FAQ_ITEMS: Record<Lang, { q: string; a: string; category: FaqCategory }[]> = {
  en: [
    {
      category: 'tickets',
      q: 'How do I purchase tickets?',
      a: 'Choose an event, select your ticket tier and quantity on the event detail page, then click Buy Tickets to complete checkout. You can book as a guest or sign in to your account.',
    },
    {
      category: 'tickets',
      q: 'Do I need an account to buy tickets?',
      a: 'No. Farnovix supports Guest Checkout so first-time buyers can grab tickets quickly. However, signing in makes it effortless to view and manage all your e-tickets in My Tickets.',
    },
    {
      category: 'tickets',
      q: 'Where can I find my QR e-ticket?',
      a: 'Open My Tickets after signing in, or look up your guest order anytime using your order code (e.g. ORD-XXXX). Present the QR code directly from your phone screen at the venue entrance.',
    },
    {
      category: 'payments',
      q: 'Which payment methods are supported?',
      a: 'We support QRIS, Virtual Account (BCA, Mandiri, BNI, BRI), E-Wallets, and Credit Cards via Midtrans payment integration with instant order confirmation.',
    },
    {
      category: 'payments',
      q: 'How do I apply a voucher code?',
      a: 'Enter your promo or voucher code in the Payment step during checkout and click Apply. Discounts calculate automatically based on event eligibility and remaining voucher quota.',
    },
    {
      category: 'payments',
      q: 'How long do I have to finish payment?',
      a: 'Once you submit an order, your ticket quota is reserved during the active payment countdown (typically 10 minutes). If unpaid after expiration, the hold is released automatically.',
    },
    {
      category: 'refunds',
      q: 'Can I request a ticket refund?',
      a: 'Refunds follow each event organizer’s policy. If an event is canceled or eligible for a refund, you can submit a refund request directly from your order details inside My Tickets.',
    },
    {
      category: 'refunds',
      q: 'What if I lost access to my account password?',
      a: 'Click Forgot Password on the Sign In page and enter your registered email address to reset your credentials securely.',
    },
    {
      category: 'organizers',
      q: 'How do I host and sell tickets for my own event?',
      a: 'Sign up as an Event Organizer or visit our Partner With Us (/creator) page. From Organizer Studio you can publish events, configure multi-tier tickets, create vouchers, and assign gate check-in staff.',
    },
    {
      category: 'organizers',
      q: 'How do organizers withdraw ticket sales revenue?',
      a: 'Paid ticket revenue flows into your organizer wallet balance in real time. Open Organizer Studio → Withdraw Funds to request a bank transfer once your balance meets the platform minimum withdrawal.',
    },
  ],
  id: [
    {
      category: 'tickets',
      q: 'Bagaimana cara membeli tiket?',
      a: 'Pilih event, tentukan kategori dan jumlah tiket di halaman detail event, lalu klik Beli Tiket untuk menyelesaikan checkout. Kamu bisa membeli sebagai tamu atau masuk ke akun.',
    },
    {
      category: 'tickets',
      q: 'Apakah saya harus login untuk membeli tiket?',
      a: 'Tidak. Farnovix mendukung Guest Checkout agar pembeli baru bisa langsung memesan tiket dengan cepat. Namun, login memudahkan kamu melihat semua e-ticket di My Ticket.',
    },
    {
      category: 'tickets',
      q: 'Di mana saya bisa melihat e-ticket QR?',
      a: 'Buka menu My Ticket setelah login, atau cari pesanan tamu menggunakan kode pesanan (misal ORD-XXXX). Tunjukkan kode QR langsung dari layar ponsel di gate masuk venue.',
    },
    {
      category: 'payments',
      q: 'Metode pembayaran apa saja yang tersedia?',
      a: 'Kami mendukung QRIS, Virtual Account (BCA, Mandiri, BNI, BRI), E-Wallet, dan Kartu Kredit melalui integrasi pembayaran Midtrans dengan konfirmasi otomatis.',
    },
    {
      category: 'payments',
      q: 'Bagaimana cara menggunakan kode voucher?',
      a: 'Masukkan kode voucher atau promo pada langkah Pembayaran di halaman checkout lalu klik Terapkan. Potongan harga akan terhitung otomatis sesuai ketentuan event dan kuota voucher.',
    },
    {
      category: 'payments',
      q: 'Berapa lama batas waktu pembayaran pesanan?',
      a: 'Saat pesanan dibuat, kuota tiket dikunci sementara selama hitung mundur pembayaran aktif (umumnya 10 menit). Jika belum dibayar setelah waktu habis, kuota dilepas otomatis.',
    },
    {
      category: 'refunds',
      q: 'Bisakah saya mengajukan refund tiket?',
      a: 'Pengembalian dana mengikuti kebijakan masing-masing penyelenggara event. Jika event dibatalkan atau memenuhi syarat refund, ajukan langsung dari detail pesanan di My Ticket.',
    },
    {
      category: 'refunds',
      q: 'Bagaimana jika saya lupa kata sandi akun?',
      a: 'Klik Lupa Kata Sandi di halaman Masuk lalu masukkan alamat email terdaftar untuk mengatur ulang kata sandi dengan aman.',
    },
    {
      category: 'organizers',
      q: 'Bagaimana cara membuat dan menjual tiket event sendiri?',
      a: 'Daftar sebagai Penyelenggara Event atau buka halaman Kerja Sama (/creator). Melalui Organizer Studio kamu bisa mempublikasikan event, mengatur kategori tiket, membuat voucher, dan menugaskan staf scanner.',
    },
    {
      category: 'organizers',
      q: 'Bagaimana cara penyelenggara mencairkan dana penjualan tiket?',
      a: 'Pendapatan dari tiket lunas masuk secara real-time ke saldo dompet penyelenggara. Buka Organizer Studio → Pencairan Dana untuk mengajukan transfer bank sesuai batas minimum pencairan platform.',
    },
  ],
};

export function InfoPage({ page }: { page: PageKey }) {
  if (page === 'about') return <AboutPage />;
  if (page === 'privacy') return <LegalDocPage mode="privacy" />;
  if (page === 'terms') return <LegalDocPage mode="terms" />;
  if (page === 'faq') return <FaqPage />;
  if (page === 'contact') return <ContactPage />;
  return <HelpPage />;
}

/* ============================================================================
   ABOUT PAGE (/about) — Live PostgreSQL Metrics + Animated SVGs
============================================================================ */
function AboutPage() {
  const { tr } = useI18n();
  const events = useAppStore((s) => s.events);
  const organizers = useAppStore((s) => s.organizers);
  const categories = useAppStore((s) => s.categories);

  const liveEvents = useMemo(() => events.filter((e) => e.status !== 'draft'), [events]);
  const ticketsSold = useMemo(() => liveEvents.reduce((sum, e) => sum + totalSold(e), 0), [liveEvents]);
  const activeCategories = useMemo(() => categories.filter((c) => c.active !== false).length, [categories]);
  const uniqueCities = useMemo(() => new Set(liveEvents.map((e) => e.city).filter(Boolean)).size, [liveEvents]);

  const stats = [
    { id: 'events', label: tr('Live Events', 'Event Aktif'), value: formatNumber(liveEvents.length) },
    { id: 'tickets', label: tr('Tickets Sold', 'Tiket Terjual'), value: `${formatNumber(ticketsSold)}+` },
    { id: 'creators', label: tr('Event Creators', 'Penyelenggara'), value: formatNumber(organizers.length) },
    { id: 'cities', label: tr('Cities & Categories', 'Kota & Kategori'), value: `${uniqueCities} / ${activeCategories}` },
  ];

  const pillars: {
    icon: HelpIconName;
    title: string;
    desc: string;
    bg: string;
    ring: string;
    color: string;
  }[] = [
    {
      icon: 'tickets',
      title: tr('Effortless Discovery & Booking', 'Temukan & Pesan dengan Mudah'),
      desc: tr(
        'Browse concerts, festivals, workshops, and sports by city, category, or date with a fast, transparent checkout flow.',
        'Jelajahi konser, festival, workshop, dan olahraga berdasarkan kota, kategori, atau tanggal lewat checkout yang cepat dan transparan.',
      ),
      bg: 'bg-blue-50',
      ring: 'ring-blue-100',
      color: '#1D4ED8',
    },
    {
      icon: 'security',
      title: tr('Verified QR E-Tickets & Safe Payments', 'E-Ticket QR Terverifikasi & Aman'),
      desc: tr(
        'Every ticket is protected with unique digital verification and encrypted payment options including QRIS, Virtual Accounts, and E-Wallets.',
        'Setiap tiket dilindungi verifikasi digital unik serta metode pembayaran terenkripsi mulai dari QRIS, Virtual Account, hingga E-Wallet.',
      ),
      bg: 'bg-emerald-50',
      ring: 'ring-emerald-100',
      color: '#047857',
    },
    {
      icon: 'organizers',
      title: tr('Built for Modern Event Creators', 'Dirancang untuk Event Creator Modern'),
      desc: tr(
        'Organizers get real-time sales dashboards, multi-tier ticketing, voucher management, mobile QR gate scanners, and transparent payouts.',
        'Penyelenggara mendapatkan dashboard penjualan real-time, tiket bertingkat, manajemen voucher, scanner QR di gate, dan pencairan dana transparan.',
      ),
      bg: 'bg-violet-50',
      ring: 'ring-violet-100',
      color: '#6D28D9',
    },
  ];

  return (
    <div className="bg-white pb-16">
      {/* Hero Banner */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#0D1E4C] via-[#163685] to-[#1E4ED8] pb-20 pt-14 text-white sm:pb-24 sm:pt-20">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.45) 1px, transparent 1px)',
            backgroundSize: '26px 26px',
          }}
        />
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-sky-400/20 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-indigo-400/20 blur-3xl" />

        <div className="container-x relative text-center">
          <div className="mx-auto inline-flex items-center gap-2 rounded-full bg-white/12 px-4 py-1.5 text-xs font-semibold text-blue-100 ring-1 ring-white/20 backdrop-blur-sm">
            <AnimatedHelpIcon name="organizers" color="#ffffff" className="h-4 w-4" />
            <span>{tr('About Farnovix', 'Tentang Farnovix')}</span>
          </div>

          <h1 className="mx-auto mt-4 max-w-3xl text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-[42px] lg:leading-tight">
            {tr(
              'Connecting unforgettable live experiences with audiences everywhere',
              'Menghubungkan pengalaman acara terbaik dengan penonton di mana saja',
            )}
          </h1>
          <p className="mx-auto mt-3.5 max-w-2xl text-sm leading-relaxed text-blue-100/90 sm:text-base">
            {tr(
              'Farnovix is an end-to-end event ticketing platform built to make discovering events effortless for attendees and managing ticket sales seamless for creators.',
              'Farnovix adalah platform ticketing menyeluruh yang memudahkan penonton menemukan acara seru sekaligus membantu penyelenggara mengelola penjualan tiket secara profesional.',
            )}
          </p>
        </div>
      </section>

      {/* Overlapping Live Stats Bar from PostgreSQL */}
      <section className="container-x relative -mt-10">
        <div className="mx-auto grid max-w-4xl grid-cols-2 gap-3.5 sm:gap-5 md:grid-cols-4">
          {stats.map((st) => (
            <div
              key={st.id}
              className="rounded-2xl border border-slate-200/80 bg-white px-4 py-5 text-center shadow-[0_12px_30px_-14px_rgba(15,23,42,0.14)]"
            >
              <p className="text-2xl font-extrabold tracking-tight text-[#11224E] sm:text-3xl">{st.value}</p>
              <p className="mt-1 text-xs font-medium text-slate-500">{st.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Mission & Vision Split */}
      <section className="container-x mt-14">
        <div className="mx-auto grid max-w-5xl gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-soft sm:p-8">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 ring-1 ring-brand-100">
                <AnimatedDetailIcon name="description" className="h-6 w-6" />
              </span>
              <h2 className="text-xl font-extrabold text-slate-900">{tr('Our Mission', 'Misi Kami')}</h2>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-slate-600 sm:text-[15px]">
              {tr(
                'We believe buying a ticket should feel as exciting and frictionless as attending the event itself. Farnovix removes long queues, confusing checkout flows, and opaque fees so audiences can focus on the experience.',
                'Kami percaya membeli tiket seharusnya terasa semudah dan semenyenangkan menghadiri acaranya. Farnovix memangkas antrean panjang, alur checkout rumit, dan biaya tak transparan agar penonton fokus menikmati acara.',
              )}
            </p>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-[15px]">
              {tr(
                'For organizers, we deliver studio-grade tools that scale from intimate community workshops to large multi-day concerts and festivals.',
                'Bagi penyelenggara, kami menghadirkan alat profesional yang siap berkembang dari workshop komunitas hingga konser dan festival berskala besar.',
              )}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-6 sm:p-8">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/80">
                <AnimatedDetailIcon name="tickets" className="h-6 w-6" />
              </span>
              <h2 className="text-xl font-extrabold text-slate-900">{tr('What We Offer', 'Apa yang Kami Tawarkan')}</h2>
            </div>
            <ul className="mt-4 space-y-3 text-sm text-slate-700">
              {[
                tr('Smart event discovery by category, city, price, and date', 'Eksplorasi event cerdas berdasarkan kategori, kota, harga, dan tanggal'),
                tr('Fast checkout with Guest Checkout & instant QR e-tickets', 'Checkout ringkas dengan Guest Checkout & e-ticket QR instan'),
                tr('Complete payment channels via Midtrans (QRIS, VA, E-Wallet, Card)', 'Metode pembayaran lengkap via Midtrans (QRIS, VA, E-Wallet, Kartu)'),
                tr('Integrated Organizer Studio, Staff QR Scanner, and Admin Console', 'Organizer Studio, Staff QR Scanner, dan Dashboard Admin terintegrasi'),
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-100 text-brand-700">
                    <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Core Pillars with Animated SVGs */}
      <section className="container-x mt-14">
        <div className="mx-auto max-w-5xl">
          <div className="text-center">
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              {tr('Why audiences & creators trust Farnovix', 'Kenapa penonton & kreator memilih Farnovix')}
            </h2>
            <p className="mt-2 text-sm text-slate-500 sm:text-base">
              {tr('Designed from day one for speed, clarity, and reliability.', 'Dirancang sejak awal untuk kecepatan, kejelasan, dan keandalan.')}
            </p>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {pillars.map((p, idx) => (
              <motion.div
                key={p.icon}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.35, delay: idx * 0.06, ease: 'easeOut' }}
                className="h-full"
              >
                <div className="h-full rounded-2xl border border-slate-200/80 bg-white p-6 shadow-soft transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-1 hover:border-brand-200 hover:shadow-md">
                  <span className={`inline-flex h-[52px] w-[52px] items-center justify-center rounded-2xl ring-1 ${p.bg} ${p.ring}`}>
                    <AnimatedHelpIcon name={p.icon} color={p.color} className="h-7 w-7" />
                  </span>
                  <h3 className="mt-5 text-base font-extrabold text-slate-900">{p.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-500">{p.desc}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="container-x mt-14">
        <div className="mx-auto max-w-5xl overflow-hidden rounded-3xl bg-gradient-to-r from-[#0F2357] via-[#173B8F] to-[#1D4ED8] p-7 text-white shadow-xl sm:p-10">
          <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div>
              <h2 className="text-xl font-extrabold sm:text-2xl">
                {tr('Ready to explore or host your next event?', 'Siap menjelajah atau menggelar event berikutnya?')}
              </h2>
              <p className="mt-1.5 text-sm text-blue-100/90">
                {tr(
                  'Discover curated events happening near you or launch your event page in minutes.',
                  'Temukan event seru di sekitarmu atau publikasikan halaman event kamu dalam hitungan menit.',
                )}
              </p>
            </div>
            <div className="flex w-full shrink-0 flex-col gap-2.5 sm:w-auto sm:flex-row">
              <Link
                to="/explore"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-white px-6 text-sm font-bold text-[#11224E] shadow-sm transition hover:bg-blue-50"
              >
                <span>{tr('Explore Events', 'Jelajahi Event')}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/creator"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-white/12 px-5 text-sm font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20"
              >
                <span>{tr('Partner With Us', 'Kerja Sama')}</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

/* ============================================================================
   PRIVACY POLICY (/privacy) & TERMS AND CONDITIONS (/terms)
   Modern 2-Column Legal Layout with Sticky TOC + Animated SVGs
============================================================================ */
interface LegalClause {
  id: string;
  icon: HelpIconName;
  iconBg: string;
  iconRing: string;
  iconColor: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

function LegalDocPage({ mode }: { mode: 'privacy' | 'terms' }) {
  const { tr } = useI18n();
  const supportEmail = useAppStore((s) => s.platformSettings.supportEmail);
  const isPrivacy = mode === 'privacy';

  const heroBadge = isPrivacy
    ? tr('Privacy & Data Protection', 'Privasi & Perlindungan Data')
    : tr('Legal Agreement', 'Perjanjian Layanan');

  const title = isPrivacy
    ? tr('Privacy Policy', 'Kebijakan Privasi')
    : tr('Terms & Conditions', 'Syarat & Ketentuan');

  const subtitle = isPrivacy
    ? tr(
        'We respect your privacy and process your personal data transparently only to deliver safe, reliable ticketing services.',
        'Kami menghargai privasimu dan memproses data pribadi secara transparan semata-mata untuk memberikan layanan ticketing yang aman dan andal.',
      )
    : tr(
        'Please read these terms carefully. They outline the rights, rules, and responsibilities when booking tickets or hosting events on Farnovix.',
        'Harap baca ketentuan ini dengan saksama. Dokumen ini menjelaskan hak, aturan, dan tanggung jawab saat membeli tiket maupun menyelenggarakan event di Farnovix.',
      );

  const highlights = isPrivacy
    ? [
        tr('Encrypted Transactions', 'Transaksi Terenkripsi'),
        tr('Zero Data Resale', 'Tidak Menjual Data'),
        tr('Full User Control', 'Kontrol Penuh Pengguna'),
      ]
    : [
        tr('Effective Dec 9, 2026', 'Berlaku 9 Des 2026'),
        tr('Transparent Ticketing', 'Ticketing Transparan'),
        tr('Verified E-Tickets', 'E-Ticket Terverifikasi'),
      ];

  const clauses: LegalClause[] = isPrivacy
    ? [
        {
          id: 'data-collected',
          icon: 'account',
          iconBg: 'bg-sky-50',
          iconRing: 'ring-sky-100',
          iconColor: '#0369A1',
          heading: tr('1. Information We Collect', '1. Data yang Kami Kumpulkan'),
          paragraphs: [
            tr(
              'We collect only the information necessary to process ticket bookings, issue verified QR e-tickets, and support your account.',
              'Kami hanya mengumpulkan informasi yang dibutuhkan untuk memproses pemesanan tiket, menerbitkan e-ticket QR terverifikasi, dan mendukung akun kamu.',
            ),
          ],
          bullets: [
            tr('Identity & contact details: full name, email address, and phone number provided during checkout or registration.', 'Identitas & kontak: nama lengkap, alamat email, dan nomor telepon saat checkout atau pendaftaran.'),
            tr('Transaction & booking details: selected event, ticket tier, quantity, voucher usage, and payment status.', 'Detail transaksi & pesanan: event pilihan, kategori tiket, jumlah, penggunaan voucher, dan status pembayaran.'),
            tr('Organizer details: brand name, city, bank payout info, and event media uploaded by organizers.', 'Data penyelenggara: nama brand, kota, informasi rekening pencairan, serta media event yang diunggah.'),
          ],
        },
        {
          id: 'how-we-use',
          icon: 'tickets',
          iconBg: 'bg-blue-50',
          iconRing: 'ring-blue-100',
          iconColor: '#1D4ED8',
          heading: tr('2. How We Use Your Data', '2. Cara Kami Menggunakan Data'),
          paragraphs: [
            tr(
              'Your personal data is strictly used to fulfill orders, verify entrance check-in, prevent fraudulent bookings, and deliver customer support.',
              'Data pribadimu digunakan khusus untuk menyelesaikan pesanan, verifikasi check-in di lokasi, pencegahan penipuan, dan layanan dukungan pelanggan.',
            ),
          ],
          bullets: [
            tr('Issuing digital e-tickets and sending order confirmations or event schedule updates.', 'Menerbitkan e-ticket digital serta mengirim konfirmasi pesanan dan pembaruan jadwal event.'),
            tr('Sharing attendee lists exclusively with the corresponding event organizer for gate check-in.', 'Membagikan daftar peserta secara terbatas hanya kepada penyelenggara event terkait untuk keperluan check-in.'),
            tr('We never sell, rent, or trade your personal data to unauthorized third parties.', 'Kami tidak pernah menjual, menyewakan, atau memperdagangkan data pribadimu kepada pihak ketiga.'),
          ],
        },
        {
          id: 'security-protection',
          icon: 'security',
          iconBg: 'bg-emerald-50',
          iconRing: 'ring-emerald-100',
          iconColor: '#047857',
          heading: tr('3. Data Security & Payment Protection', '3. Keamanan Data & Pembayaran'),
          paragraphs: [
            tr(
              'All payment processing is handled through certified payment gateways (Midtrans) with end-to-end encryption. Farnovix never stores raw credit card numbers or banking PINs on our servers.',
              'Seluruh pemrosesan pembayaran ditangani melalui payment gateway tersertifikasi (Midtrans) dengan enkripsi menyeluruh. Farnovix tidak pernah menyimpan nomor kartu kredit mentah maupun PIN perbankan.',
            ),
          ],
        },
        {
          id: 'your-rights',
          icon: 'refunds',
          iconBg: 'bg-amber-50',
          iconRing: 'ring-amber-100',
          iconColor: '#B45309',
          heading: tr('4. Your Privacy Rights', '4. Hak Privasi Kamu'),
          paragraphs: [
            tr(
              'You retain full control over your personal data. You may request access, correction, export, or deletion of your account information at any time via our Contact Us page or by emailing our support team.',
              'Kamu memiliki kendali penuh atas data pribadimu. Kamu dapat meminta akses, koreksi, ekspor, atau penghapusan data akun kapan saja melalui halaman Hubungi Kami atau email tim support kami.',
            ),
          ],
        },
      ]
    : [
        {
          id: 'platform-usage',
          icon: 'account',
          iconBg: 'bg-sky-50',
          iconRing: 'ring-sky-100',
          iconColor: '#0369A1',
          heading: tr('1. Platform Usage & Eligibility', '1. Penggunaan Layanan & Kelayakan'),
          paragraphs: [
            tr(
              'By accessing or booking tickets through Farnovix, you agree to comply with these Terms & Conditions and all applicable local laws.',
              'Dengan mengakses atau membeli tiket melalui Farnovix, kamu menyetujui untuk mematuhi Syarat & Ketentuan ini serta peraturan perundang-undangan yang berlaku.',
            ),
          ],
          bullets: [
            tr('Services are intended for users aged 17 years or older, or under the supervision of a parent or legal guardian.', 'Layanan ditujukan bagi pengguna berusia minimal 17 tahun, atau di bawah pengawasan orang tua/wali.'),
            tr('You are responsible for keeping your account credentials and e-ticket QR codes confidential.', 'Kamu bertanggung jawab menjaga kerahasiaan kredensial akun dan kode QR e-ticket milikmu.'),
          ],
        },
        {
          id: 'ticket-purchases',
          icon: 'tickets',
          iconBg: 'bg-blue-50',
          iconRing: 'ring-blue-100',
          iconColor: '#1D4ED8',
          heading: tr('2. Ticket Purchases & E-Ticket Validity', '2. Pembelian Tiket & Masa Berlaku E-Ticket'),
          paragraphs: [
            tr(
              'Each verified QR e-ticket is valid for one (1) attendee matching the selected event, date, and ticket tier. Orders must be paid within the active reservation window before the hold automatically expires.',
              'Setiap e-ticket QR terverifikasi berlaku untuk satu (1) orang peserta sesuai event, tanggal, dan kategori tiket yang dipilih. Pesanan harus dibayar dalam batas waktu reservasi sebelum hangus otomatis.',
            ),
          ],
          bullets: [
            tr('Duplicate scans or unauthorized resale of tickets may result in denied entry at the venue gate.', 'Pemindaian ganda atau penjualan ulang tiket tidak sah dapat mengakibatkan penolakan masuk di gate.'),
            tr('Promotional voucher codes apply strictly according to quota, validity window, and eligible event rules.', 'Kode voucher promo hanya berlaku sesuai kuota, periode aktif, dan ketentuan event terkait.'),
          ],
        },
        {
          id: 'refund-cancellation',
          icon: 'refunds',
          iconBg: 'bg-amber-50',
          iconRing: 'ring-amber-100',
          iconColor: '#B45309',
          heading: tr('3. Refunds & Event Cancellations', '3. Refund & Pembatalan Event'),
          paragraphs: [
            tr(
              'Purchased tickets are generally non-refundable unless the event is officially canceled or rescheduled by the organizer. Eligible refund requests can be submitted directly from My Tickets for organizer review.',
              'Tiket yang sudah dibeli umumnya tidak dapat dikembalikan kecuali event dibatalkan atau dijadwalkan ulang secara resmi oleh penyelenggara. Pengajuan refund yang memenuhi syarat dapat dilakukan langsung dari My Ticket.',
            ),
          ],
        },
        {
          id: 'organizer-responsibility',
          icon: 'organizers',
          iconBg: 'bg-violet-50',
          iconRing: 'ring-violet-100',
          iconColor: '#6D28D9',
          heading: tr('4. Organizer Responsibilities', '4. Tanggung Jawab Penyelenggara'),
          paragraphs: [
            tr(
              'Event organizers are solely responsible for the accuracy of event listings, venue safety, lineups, schedules, and on-site execution. Farnovix operates as the official ticketing & payment facilitation platform.',
              'Penyelenggara event bertanggung jawab penuh atas keakuratan informasi acara, keamanan venue, susunan penampil, jadwal, dan pelaksanaan di lokasi. Farnovix bertindak sebagai platform penyedia layanan tiket dan pembayaran.',
            ),
          ],
        },
        {
          id: 'security-conduct',
          icon: 'security',
          iconBg: 'bg-emerald-50',
          iconRing: 'ring-emerald-100',
          iconColor: '#047857',
          heading: tr('5. Prohibited Conduct & Platform Integrity', '5. Larangan & Integritas Platform'),
          paragraphs: [
            tr(
              'Automated scalping bots, forged QR codes, fraudulent chargebacks, or attempts to disrupt platform availability are strictly prohibited and may result in immediate account suspension.',
              'Penggunaan bot calo otomatis, pemalsuan kode QR, transaksi penipuan, atau upaya mengganggu kestabilan layanan dilarang keras dan dapat berakibat penangguhan akun secara langsung.',
            ),
          ],
        },
      ];

  return (
    <div className="bg-white pb-16">
      {/* Hero Banner */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#0D1E4C] via-[#163685] to-[#1E4ED8] py-14 text-white sm:py-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.45) 1px, transparent 1px)',
            backgroundSize: '26px 26px',
          }}
        />
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-sky-400/20 blur-3xl" />

        <div className="container-x relative">
          <div className="mx-auto max-w-4xl text-center">
            <div className="mx-auto inline-flex items-center gap-2 rounded-full bg-white/12 px-4 py-1.5 text-xs font-semibold text-blue-100 ring-1 ring-white/20 backdrop-blur-sm">
              <AnimatedHelpIcon name={isPrivacy ? 'security' : 'refunds'} color="#ffffff" className="h-4 w-4" />
              <span>{heroBadge}</span>
            </div>

            <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              {title}
            </h1>
            <p className="mx-auto mt-2.5 max-w-2xl text-sm leading-relaxed text-blue-100/90 sm:text-base">
              {subtitle}
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              {highlights.map((h) => (
                <span
                  key={h}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3.5 py-1 text-xs font-semibold text-white ring-1 ring-white/15"
                >
                  <Check className="h-3.5 w-3.5 text-sky-300" />
                  {h}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 2-Column Body: Sticky Table of Contents + Animated Clause Cards */}
      <div className="container-x mt-8 sm:mt-10">
        <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 sm:gap-8 lg:grid-cols-[260px_minmax(0,1fr)]">
          {/* Left Sticky TOC */}
          <aside className="min-w-0 lg:self-stretch">
            <div className="space-y-4 lg:sticky lg:top-[88px]">
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-soft">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  {tr('On this page', 'Daftar Isi')}
                </p>
                <nav className="mt-3 space-y-1.5">
                  {clauses.map((c) => (
                    <a
                      key={c.id}
                      href={`#${c.id}`}
                      className="block rounded-xl px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-brand-50 hover:text-brand-700"
                    >
                      {c.heading}
                    </a>
                  ))}
                </nav>
              </div>

              <div className="rounded-2xl border border-brand-100 bg-brand-50/70 p-5">
                <div className="flex items-center gap-2.5">
                  <AnimatedHelpIcon name="support" color="#1D4ED8" className="h-6 w-6" />
                  <p className="text-sm font-bold text-slate-900">{tr('Have questions?', 'Ada pertanyaan?')}</p>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">
                  {tr('Reach our legal & support team anytime at', 'Hubungi tim support kami kapan saja di')}{' '}
                  <strong className="text-brand-800">{supportEmail}</strong>.
                </p>
                <Link
                  to="/contact"
                  className="mt-3.5 inline-flex items-center gap-1.5 text-xs font-bold text-brand-700 hover:underline"
                >
                  <span>{tr('Contact Support', 'Hubungi Support')}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </aside>

          {/* Right Clause Cards */}
          <div className="min-w-0 space-y-5">
            {clauses.map((c, idx) => (
              <motion.section
                key={c.id}
                id={c.id}
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-40px' }}
                transition={{ duration: 0.3, delay: idx * 0.04 }}
                className="scroll-mt-24 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_6px_24px_-14px_rgba(15,23,42,0.1)] sm:p-7"
              >
                <div className="flex items-start gap-3.5">
                  <span className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1 ${c.iconBg} ${c.iconRing}`}>
                    <AnimatedHelpIcon name={c.icon} color={c.iconColor} className="h-6 w-6" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-base font-extrabold text-slate-900 sm:text-lg">{c.heading}</h2>
                    <div className="mt-2.5 space-y-2.5 text-sm leading-relaxed text-slate-600">
                      {c.paragraphs.map((p) => (
                        <p key={p}>{p}</p>
                      ))}
                    </div>
                    {c.bullets && c.bullets.length > 0 && (
                      <ul className="mt-4 space-y-2 rounded-xl bg-slate-50/80 p-4 text-sm text-slate-700">
                        {c.bullets.map((b) => (
                          <li key={b} className="flex items-start gap-2.5">
                            <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </motion.section>
            ))}

            {/* Switch link between Privacy / Terms / Help */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-6 py-4 text-xs font-semibold text-slate-600">
              <span>
                {isPrivacy
                  ? tr('Also review our Terms & Conditions.', 'Lihat juga Syarat & Ketentuan kami.')
                  : tr('Also review our Privacy Policy.', 'Lihat juga Kebijakan Privasi kami.')}
              </span>
              <div className="flex items-center gap-4">
                <Link
                  to={isPrivacy ? '/terms' : '/privacy'}
                  className="inline-flex items-center gap-1 font-bold text-brand-700 hover:underline"
                >
                  <span>{isPrivacy ? tr('Terms & Conditions', 'Syarat & Ketentuan') : tr('Privacy Policy', 'Kebijakan Privasi')}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link to="/help" className="font-bold text-slate-700 hover:text-brand-700 hover:underline">
                  {tr('Help Center', 'Pusat Bantuan')}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function FaqPage() {
  const { lang, tr } = useI18n();
  const supportEmail = useAppStore((s) => s.platformSettings.supportEmail);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | FaqCategory>('all');
  const [openKeys, setOpenKeys] = useState<Record<string, boolean>>({});

  const allItems = FAQ_ITEMS[lang];

  const categories: { id: 'all' | FaqCategory; label: string; icon: HelpIconName; color: string }[] = [
    { id: 'all', label: tr('All Questions', 'Semua Pertanyaan'), icon: 'faq', color: '#152955' },
    { id: 'tickets', label: tr('Tickets & Booking', 'Tiket & Pembelian'), icon: 'tickets', color: '#1D4ED8' },
    { id: 'payments', label: tr('Payments & Vouchers', 'Pembayaran & Voucher'), icon: 'payments', color: '#4338CA' },
    { id: 'refunds', label: tr('Refunds & Account', 'Refund & Akun'), icon: 'refunds', color: '#B45309' },
    { id: 'organizers', label: tr('For Organizers', 'Untuk Penyelenggara'), icon: 'organizers', color: '#6D28D9' },
  ];

  const categoryBadgeLabel = (cat: FaqCategory) => {
    switch (cat) {
      case 'tickets':
        return tr('Tickets', 'Tiket');
      case 'payments':
        return tr('Payments', 'Pembayaran');
      case 'refunds':
        return tr('Refunds & Account', 'Refund & Akun');
      case 'organizers':
        return tr('Organizers', 'Penyelenggara');
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return item.q.toLowerCase().includes(q) || item.a.toLowerCase().includes(q);
    });
  }, [allItems, category, search]);

  const isExpanded = (qText: string, idx: number) => {
    if (qText in openKeys) return openKeys[qText];
    return idx === 0;
  };

  const toggleItem = (qText: string, idx: number) => {
    setOpenKeys((prev) => ({ ...prev, [qText]: !isExpanded(qText, idx) }));
  };

  const expandAll = () => {
    const next: Record<string, boolean> = {};
    filtered.forEach((it) => {
      next[it.q] = true;
    });
    setOpenKeys(next);
  };

  const collapseAll = () => {
    const next: Record<string, boolean> = {};
    filtered.forEach((it) => {
      next[it.q] = false;
    });
    setOpenKeys(next);
  };

  return (
    <div className="overflow-x-clip bg-white pb-16">
      {/* ================= FAQ HERO BANNER ================= */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#0D1E4C] via-[#163685] to-[#1E4ED8] py-10 text-white sm:py-16 lg:py-20">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.45) 1px, transparent 1px)',
            backgroundSize: '26px 26px',
          }}
        />
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-sky-400/20 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-indigo-400/20 blur-3xl" />

        <div className="container-x relative text-center">
          <div className="mx-auto inline-flex items-center gap-2 rounded-full bg-white/12 px-3.5 py-1.5 text-xs font-semibold text-blue-100 ring-1 ring-white/20 backdrop-blur-sm sm:px-4">
            <AnimatedHelpIcon name="faq" color="#ffffff" className="h-4 w-4" />
            <span>{tr('Frequently Asked Questions', 'Pertanyaan Umum')}</span>
          </div>

          <h1 className="mx-auto mt-3.5 max-w-2xl text-2xl font-extrabold tracking-tight text-white sm:mt-4 sm:text-3xl lg:text-4xl">
            {tr('Quick Answers to Your Questions', 'Jawaban Cepat untuk Pertanyaanmu')}
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-blue-100/90 sm:mt-2.5 sm:text-base">
            {tr(
              'Everything you need to know about buying tickets, QR e-tickets, Midtrans payments, refunds, and hosting events.',
              'Semua yang perlu kamu tahu seputar pembelian tiket, e-ticket QR, pembayaran Midtrans, refund, dan penyelenggaraan event.',
            )}
          </p>

          {/* Instant Search Bar */}
          <div className="mx-auto mt-5 max-w-xl sm:mt-7">
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-400 sm:left-4 sm:h-5 sm:w-5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr('Search QRIS, refund, guest checkout...', 'Cari QRIS, refund, guest checkout...')}
                className="h-12 w-full rounded-2xl bg-white pl-10 pr-10 text-[16px] font-medium text-slate-900 shadow-xl ring-1 ring-white/20 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-300 sm:h-[52px] sm:pl-12 sm:pr-11 sm:text-sm"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label={tr('Clear search', 'Hapus pencarian')}
                  className="absolute right-3 grid h-7 w-7 place-items-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 sm:right-3.5"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ================= 2-COLUMN FAQ CONTENT ================= */}
      <div className="container-x mt-6 sm:mt-10">
        <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 sm:gap-8 lg:grid-cols-[260px_minmax(0,1fr)]">
          {/* Left Sticky Categories + Support Card */}
          <aside className="min-w-0 lg:self-stretch">
            <div className="space-y-4 lg:sticky lg:top-[88px]">
              <div className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-soft sm:p-4">
                <p className="px-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 sm:px-2 sm:text-xs">
                  {tr('Categories', 'Kategori')}
                </p>
                <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pb-1 lg:mt-2.5 lg:flex-col lg:gap-1 lg:overflow-visible lg:pb-0">
                  {categories.map((cat) => {
                    const active = category === cat.id;
                    const count =
                      cat.id === 'all'
                        ? allItems.length
                        : allItems.filter((it) => it.category === cat.id).length;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategory(cat.id)}
                        className={`flex shrink-0 items-center justify-between gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-left text-xs font-bold transition sm:py-2.5 lg:w-full lg:gap-2.5 ${
                          active
                            ? 'bg-brand-50 text-brand-700 ring-1 ring-brand-200/80'
                            : 'bg-slate-50/70 text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 lg:bg-transparent lg:hover:bg-slate-50'
                        }`}
                      >
                        <span className="flex items-center gap-2 lg:gap-2.5">
                          <AnimatedHelpIcon name={cat.icon} color={active ? '#1D4ED8' : cat.color} className="h-4 w-4 shrink-0 sm:h-5 sm:w-5" />
                          <span>{cat.label}</span>
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            active ? 'bg-brand-600 text-white' : 'bg-white text-slate-500 lg:bg-slate-100'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="hidden rounded-2xl border border-brand-100 bg-brand-50/70 p-5 lg:block">
                <div className="flex items-center gap-2.5">
                  <AnimatedHelpIcon name="support" color="#1D4ED8" className="h-6 w-6" />
                  <p className="text-sm font-bold text-slate-900">{tr('Need more help?', 'Butuh bantuan lain?')}</p>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">
                  {tr('Email us directly at', 'Email kami langsung di')}{' '}
                  <strong className="break-all text-brand-800">{supportEmail}</strong>{' '}
                  {tr('or send a message.', 'atau kirim pesan.')}
                </p>
                <Link
                  to="/contact"
                  className="mt-3.5 inline-flex items-center gap-1.5 text-xs font-bold text-brand-700 hover:underline"
                >
                  <span>{tr('Contact Support', 'Hubungi Support')}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </aside>

          {/* Right Accordion List */}
          <div className="min-w-0">
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 sm:mb-4">
              <p className="text-xs font-semibold text-slate-500">
                {tr(`Showing ${filtered.length} of ${allItems.length} questions`, `Menampilkan ${filtered.length} dari ${allItems.length} pertanyaan`)}
              </p>
              {filtered.length > 0 && (
                <div className="flex items-center gap-2.5 text-xs font-bold text-brand-700 sm:gap-3">
                  <button type="button" onClick={expandAll} className="hover:underline">
                    {tr('Expand all', 'Buka semua')}
                  </button>
                  <span className="text-slate-300">•</span>
                  <button type="button" onClick={collapseAll} className="hover:underline">
                    {tr('Collapse all', 'Tutup semua')}
                  </button>
                </div>
              )}
            </div>

            {filtered.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center sm:p-10">
                <p className="break-words text-sm font-semibold text-slate-700">
                  {tr(`No questions matched "${search}".`, `Tidak ada pertanyaan yang cocok dengan "${search}".`)}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setCategory('all');
                  }}
                  className="mt-3 text-xs font-bold text-brand-700 hover:underline"
                >
                  {tr('Reset filter', 'Reset filter')}
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {filtered.map((item, i) => {
                  const isOpen = isExpanded(item.q, i);
                  return (
                    <div
                      key={item.q}
                      className={`overflow-hidden rounded-2xl border bg-white transition ${
                        isOpen
                          ? 'border-brand-200 shadow-[0_10px_26px_-16px_rgba(29,78,216,0.25)]'
                          : 'border-slate-200/80 hover:border-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleItem(item.q, i)}
                        aria-expanded={isOpen}
                        className="flex w-full items-start justify-between gap-3 p-4 text-left sm:gap-4 sm:p-5"
                      >
                        <div className="min-w-0 flex-1">
                          <span className="inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-600">
                            {categoryBadgeLabel(item.category)}
                          </span>
                          <p className="mt-2 break-words text-[13.5px] font-extrabold leading-snug text-slate-900 sm:text-[15px]">
                            {item.q}
                          </p>
                        </div>
                        <ChevronDown
                          className={`mt-1 h-5 w-5 shrink-0 text-brand-600 transition-transform duration-200 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      <AnimatePresence initial={false}>
                        {isOpen && (
                          <motion.div
                            key={`faq-ans-${item.q}`}
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.22, ease: 'easeOut' }}
                            className="overflow-hidden"
                          >
                            <p className="break-words border-t border-slate-100 px-4 pb-4 pt-3 text-[13px] leading-relaxed text-slate-600 sm:px-5 sm:pb-5 sm:pt-3.5 sm:text-sm">
                              {item.a}
                            </p>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Bottom Support Banner */}
            <div className="mt-8 overflow-hidden rounded-2xl bg-gradient-to-r from-[#0F2357] via-[#173B8F] to-[#1D4ED8] p-5 text-white shadow-lg sm:mt-10 sm:rounded-3xl sm:p-8">
              <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center sm:gap-5">
                <div className="flex items-start gap-3 sm:gap-3.5">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/15 ring-1 ring-white/25 sm:h-12 sm:w-12 sm:rounded-2xl">
                    <AnimatedHelpIcon name="support" color="#ffffff" className="h-6 w-6 sm:h-7 sm:w-7" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-base font-extrabold text-white sm:text-lg">
                      {tr('Still have questions?', 'Masih ada pertanyaan lain?')}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-blue-100/90 sm:text-sm">
                      {tr(
                        'Send us a message or explore the Help Center for step-by-step guides.',
                        'Kirim pesan ke tim kami atau buka Pusat Bantuan untuk panduan lengkap.',
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex w-full shrink-0 flex-col gap-2 min-[380px]:flex-row sm:w-auto sm:gap-2.5">
                  <Link
                    to="/contact"
                    className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-white px-4 text-xs font-bold text-[#11224E] shadow-sm transition hover:bg-blue-50 sm:flex-initial sm:px-5 sm:text-sm"
                  >
                    <span>{tr('Contact Us', 'Hubungi Kami')}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    to="/help"
                    className="inline-flex h-10 flex-1 items-center justify-center rounded-xl bg-white/12 px-4 text-xs font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20 sm:flex-initial sm:text-sm"
                  >
                    {tr('Help Center', 'Pusat Bantuan')}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ContactPage() {
  const notify = useAppStore((s) => s.notify);
  const supportEmail = useAppStore((s) => s.platformSettings.supportEmail);
  const { tr } = useI18n();
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [sentName, setSentName] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);
  const hasTurnstile = Boolean(getTurnstileSiteKey());

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<{ name: string; email: string; topic: string; message: string }>({
    defaultValues: { name: '', email: '', topic: 'Ticket Purchase', message: '' },
  });

  const selectedTopic = watch('topic');
  const messageValue = watch('message');

  const topics: { value: string; label: string; icon: HelpIconName; color: string }[] = [
    { value: 'Ticket Purchase', label: tr('Ticket Purchase', 'Pembelian Tiket'), icon: 'tickets', color: '#1D4ED8' },
    { value: 'Refund', label: tr('Refund & Cancellation', 'Refund & Batal'), icon: 'refunds', color: '#B45309' },
    { value: 'Account & Login', label: tr('Account & Login', 'Akun & Login'), icon: 'account', color: '#0369A1' },
    { value: 'Organizer Partnership', label: tr('Organizer Partnership', 'Kerja Sama Creator'), icon: 'organizers', color: '#6D28D9' },
  ];

  const copySupportEmail = () => {
    void navigator.clipboard?.writeText(supportEmail);
    setCopiedEmail(true);
    notify('info', tr('Support email copied.', 'Email support disalin.'));
    window.setTimeout(() => setCopiedEmail(false), 2000);
  };

  const onSubmit = async (v: { name: string; email: string; topic: string; message: string }) => {
    if (hasTurnstile && !turnstileToken) {
      notify('error', tr('Please wait for Cloudflare security verification to finish.', 'Tunggu verifikasi keamanan Cloudflare selesai terlebih dahulu.'));
      return;
    }
    try {
      await api.notifications.submitContact({ ...v, turnstileToken: turnstileToken || undefined });
      notify('success', tr(`Thank you ${v.name}, we have received your message.`, `Terima kasih ${v.name}, pesanmu sudah kami terima.`));
      setSentName(v.name.trim());
      setTurnstileToken('');
      setTurnstileReset((n) => n + 1);
      reset();
    } catch (err) {
      setTurnstileToken('');
      setTurnstileReset((n) => n + 1);
      notify(
        'error',
        err instanceof Error
          ? err.message
          : tr('Failed to send your message. Please try again.', 'Gagal mengirim pesan. Silakan coba lagi.'),
      );
    }
  };

  return (
    <div className="overflow-x-clip bg-white pb-16">
      {/* ================= CONTACT HERO BANNER ================= */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#0D1E4C] via-[#163685] to-[#1E4ED8] pb-20 pt-12 text-white sm:pb-24 sm:pt-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.45) 1px, transparent 1px)',
            backgroundSize: '26px 26px',
          }}
        />
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-sky-400/20 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-indigo-400/20 blur-3xl" />

        <div className="container-x relative text-center">
          <div className="mx-auto inline-flex items-center gap-2 rounded-full bg-white/12 px-3.5 py-1.5 text-xs font-semibold text-blue-100 ring-1 ring-white/20 backdrop-blur-sm sm:px-4">
            <AnimatedHelpIcon name="support" color="#ffffff" className="h-4 w-4" />
            <span>{tr('Farnovix Customer Care', 'Layanan Bantuan Farnovix')}</span>
          </div>

          <h1 className="mx-auto mt-3.5 max-w-2xl text-2xl font-extrabold tracking-tight text-white sm:mt-4 sm:text-4xl">
            {tr("We'd Love to Hear From You", 'Kami Siap Membantu Kamu')}
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-blue-100/90 sm:mt-2.5 sm:text-base">
            {tr(
              'Questions about tickets, QR e-tickets, payments, or hosting your event? Reach out anytime—our support team replies within 24 hours on business days.',
              'Ada pertanyaan soal tiket, e-ticket QR, pembayaran, atau ingin menyelenggarakan event? Tim support kami membalas dalam 1×24 jam di hari kerja.',
            )}
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {[
              tr('24h Reply Guarantee', 'Balasan Maks. 24 Jam'),
              tr('Mon–Sat 08:00–20:00 WIB', 'Sen–Sab 08.00–20.00 WIB'),
              tr('Attendees & Creators', 'Pembeli & Penyelenggara'),
            ].map((pill) => (
              <span
                key={pill}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-[11px] font-semibold text-white ring-1 ring-white/15 sm:px-3.5 sm:text-xs"
              >
                <Check className="h-3.5 w-3.5 text-sky-300" />
                {pill}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* ================= MAIN 2-COLUMN CONTACT SECTION ================= */}
      <div className="container-x relative -mt-12">
        <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 lg:grid-cols-[380px_minmax(0,1fr)] lg:gap-8">
          {/* LEFT COLUMN: Smartphone Mascot Showcase + Support Channels */}
          <div className="min-w-0 space-y-4">
            <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-gradient-to-b from-[#F4F8FF] via-white to-white p-5 text-center shadow-[0_14px_36px_-18px_rgba(15,23,42,0.16)] sm:p-6">
              <motion.img
                src="/icons/contact-mascot-farnovix.svg"
                alt={tr('Farnovix mascot holding a smartphone', 'Maskot Farnovix memegang handphone')}
                animate={{ y: [0, -5, 0] }}
                transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
                className="mx-auto w-52 max-w-full select-none object-contain sm:w-60"
              />
              <h2 className="mt-2 text-base font-extrabold text-slate-900 sm:text-lg">
                {tr("We're just a message away!", 'Cukup kirim pesan, kami langsung bantu!')}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                {tr(
                  'Include your order code (e.g. ORD-XXXX) if you need help with an existing ticket.',
                  'Sertakan kode pesanan (mis. ORD-XXXX) jika pertanyaanmu terkait tiket yang sudah dibeli.',
                )}
              </p>
            </div>

            {/* Direct Channels Cards */}
            <div className="space-y-3">
              {/* Email Card with 1-Click Copy */}
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-soft">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-blue-50 ring-1 ring-blue-100">
                    <Mail className="h-5 w-5 text-brand-700" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                      {tr('Email Support', 'Email Support')}
                    </p>
                    <a
                      href={`mailto:${supportEmail}`}
                      className="block truncate text-sm font-bold text-slate-900 transition hover:text-brand-700"
                    >
                      {supportEmail}
                    </a>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={copySupportEmail}
                  aria-label={tr('Copy email', 'Salin email')}
                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-600 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
                >
                  {copiedEmail ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedEmail ? tr('Copied', 'Disalin') : tr('Copy', 'Salin')}</span>
                </button>
              </div>

              {/* Support Hours */}
              <div className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-soft">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-indigo-50 ring-1 ring-indigo-100">
                  <Clock className="h-5 w-5 text-indigo-700" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                    {tr('Support Hours', 'Jam Layanan')}
                  </p>
                  <p className="text-sm font-bold text-slate-900">
                    {tr('Mon – Sat, 08:00 – 20:00 WIB', 'Senin – Sabtu, 08.00 – 20.00 WIB')}
                  </p>
                </div>
              </div>

              {/* Quick Self-Service Links */}
              <div className="rounded-2xl border border-brand-100 bg-brand-50/70 p-4">
                <div className="flex items-center gap-2.5">
                  <AnimatedHelpIcon name="faq" color="#1D4ED8" className="h-5 w-5 shrink-0" />
                  <p className="text-xs font-bold text-slate-900 sm:text-sm">
                    {tr('Need an instant answer?', 'Butuh jawaban cepat?')}
                  </p>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {tr(
                    'Browse common guides for QR e-tickets, payments, vouchers, and organizer payouts.',
                    'Lihat panduan cepat seputar e-ticket QR, pembayaran, voucher, dan pencairan dana.',
                  )}
                </p>
                <div className="mt-3 flex items-center gap-4 text-xs font-bold text-brand-700">
                  <Link to="/faq" className="inline-flex items-center gap-1 hover:underline">
                    <span>{tr('Browse FAQ', 'Buka FAQ')}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link to="/help" className="inline-flex items-center gap-1 hover:underline">
                    <span>{tr('Help Center', 'Pusat Bantuan')}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: Modern Interactive Message Form */}
          <div className="min-w-0">
            <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_14px_36px_-18px_rgba(15,23,42,0.16)] sm:p-8">
              <div className="flex items-center gap-3 border-b border-slate-100 pb-5">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-50 ring-1 ring-brand-100">
                  <AnimatedDetailIcon name="description" className="h-6 w-6" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-lg font-extrabold text-slate-900 sm:text-xl">
                    {tr('Send us a message', 'Kirim pesan kepada kami')}
                  </h2>
                  <p className="text-xs text-slate-500 sm:text-sm">
                    {tr(
                      'Fill in the form below and our team will reply straight to your email.',
                      'Isi formulir di bawah ini, balasan akan dikirim langsung ke email kamu.',
                    )}
                  </p>
                </div>
              </div>

              {sentName && (
                <div className="mt-5 flex items-start justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 text-xs text-emerald-900 sm:text-sm">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-600 text-white">
                      <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                    </span>
                    <div>
                      <p className="font-bold">
                        {tr(`Message received, ${sentName}!`, `Pesan diterima, ${sentName}!`)}
                      </p>
                      <p className="mt-0.5 text-emerald-800/90">
                        {tr(
                          'Our support team has logged your inquiry and will reply via email shortly.',
                          'Tim support kami sudah mencatat pesanmu dan akan segera membalas via email.',
                        )}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSentName(null)}
                    aria-label={tr('Dismiss', 'Tutup')}
                    className="shrink-0 rounded-lg p-1 text-emerald-700 hover:bg-emerald-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-5" noValidate>
                {/* Interactive Topic Pill Selector */}
                <div>
                  <label className="label">{tr('What can we help you with?', 'Topik pertanyaan')}</label>
                  <input type="hidden" {...register('topic')} />
                  <div className="mt-1.5 grid grid-cols-2 gap-2 sm:gap-2.5">
                    {topics.map((tp) => {
                      const active = selectedTopic === tp.value;
                      return (
                        <button
                          key={tp.value}
                          type="button"
                          onClick={() => setValue('topic', tp.value, { shouldDirty: true })}
                          className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-bold transition sm:gap-2.5 sm:px-3.5 sm:text-[13px] ${
                            active
                              ? 'border-brand-500 bg-brand-50/90 text-brand-800 shadow-sm ring-1 ring-brand-200'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <AnimatedHelpIcon name={tp.icon} color={active ? '#1D4ED8' : tp.color} className="h-4 w-4 shrink-0 sm:h-5 sm:w-5" />
                          <span className="truncate">{tp.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 sm:gap-5">
                  <Field label={tr('Full Name', 'Nama Lengkap')} error={errors.name?.message}>
                    <Input
                      className="text-[16px] sm:text-sm"
                      placeholder={tr('e.g. Nadia Kusuma', 'Contoh: Nadia Kusuma')}
                      hasError={!!errors.name}
                      {...register('name', { required: tr('Name is required', 'Nama wajib diisi') })}
                    />
                  </Field>
                  <Field label={tr('Email Address', 'Alamat Email')} error={errors.email?.message}>
                    <Input
                      type="email"
                      className="text-[16px] sm:text-sm"
                      placeholder="name@email.com"
                      hasError={!!errors.email}
                      {...register('email', {
                        required: tr('Email is required', 'Email wajib diisi'),
                        pattern: { value: /^\S+@\S+\.\S+$/, message: tr('Invalid email address', 'Email tidak valid') },
                      })}
                    />
                  </Field>
                </div>

                <Field
                  label={tr('Your Message', 'Pesanmu')}
                  error={errors.message?.message}
                  hint={tr(`${messageValue.trim().length} characters (min. 10)`, `${messageValue.trim().length} karakter (min. 10)`)}
                >
                  <Textarea
                    className="min-h-[140px] text-[16px] sm:text-sm"
                    placeholder={tr(
                      'Tell us how we can help, including your event name or order code if relevant...',
                      'Ceritakan kendala atau pertanyaanmu, sertakan nama event atau kode pesanan bila ada...',
                    )}
                    hasError={!!errors.message}
                    {...register('message', {
                      required: tr('Message is required', 'Pesan wajib diisi'),
                      minLength: { value: 10, message: tr('Minimum 10 characters', 'Minimal 10 karakter') },
                    })}
                  />
                </Field>

                <TurnstileWidget
                  onVerify={setTurnstileToken}
                  onExpire={() => setTurnstileToken('')}
                  onError={() => setTurnstileToken('')}
                  resetSignal={turnstileReset}
                />

                <div className="flex flex-col-reverse items-stretch justify-between gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
                  <p className="text-[11px] text-slate-400">
                    {tr('Protected by Farnovix Privacy Policy.', 'Dilindungi oleh Kebijakan Privasi Farnovix.')}
                  </p>
                  <Button type="submit" icon={Send} loading={isSubmitting} disabled={hasTurnstile && !turnstileToken} className="!bg-brand-600 hover:!bg-brand-700">
                    {tr('Send Message', 'Kirim Pesan')}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function HelpPage() {
  const { lang, tr } = useI18n();
  const supportEmail = useAppStore((s) => s.platformSettings.supportEmail);
  const [search, setSearch] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const topics: {
    icon: HelpIconName;
    t: string;
    d: string;
    badge: string;
    accentBg: string;
    accentRing: string;
    iconColor: string;
    keywords: string;
    to: string;
  }[] = [
    {
      icon: 'tickets',
      t: tr('Tickets & Booking', 'Tiket & Pembelian'),
      d: tr('How to buy, access QR e-tickets, and manage guest or member orders.', 'Cara membeli, membuka e-ticket QR, dan mengelola pesanan tamu atau akun.'),
      badge: tr('Booking & QR', 'Booking & QR'),
      accentBg: 'bg-blue-50',
      accentRing: 'ring-blue-100',
      iconColor: '#1D4ED8',
      keywords: 'ticket booking qr e-ticket order guest beli tiket pesanan',
      to: '/faq',
    },
    {
      icon: 'payments',
      t: tr('Payments & Vouchers', 'Pembayaran & Voucher'),
      d: tr('QRIS, Virtual Account, E-Wallet, Credit Card, promo codes, and payment status.', 'QRIS, Virtual Account, E-Wallet, Kartu Kredit, kode promo, dan status pembayaran.'),
      badge: 'Midtrans',
      accentBg: 'bg-indigo-50',
      accentRing: 'ring-indigo-100',
      iconColor: '#4338CA',
      keywords: 'payment qris va virtual account ewallet card midtrans voucher promo bayar',
      to: '/faq',
    },
    {
      icon: 'account',
      t: tr('My Account', 'Akun Saya'),
      d: tr('Sign in, registration, password reset, and managing your profile securely.', 'Masuk akun, pendaftaran, reset kata sandi, dan pengelolaan profil.'),
      badge: tr('Account', 'Akun'),
      accentBg: 'bg-sky-50',
      accentRing: 'ring-sky-100',
      iconColor: '#0369A1',
      keywords: 'account login register password profile sign in akun masuk daftar',
      to: '/login',
    },
    {
      icon: 'refunds',
      t: tr('Refunds & Cancellation', 'Refund & Pembatalan'),
      d: tr('Eligibility rules, organizer cancellation policies, and refund status tracking.', 'Syarat refund, kebijakan pembatalan penyelenggara, dan pelacakan pengembalian dana.'),
      badge: tr('Policy', 'Kebijakan'),
      accentBg: 'bg-amber-50',
      accentRing: 'ring-amber-100',
      iconColor: '#B45309',
      keywords: 'refund cancel cancellation pengembalian dana batal kebijakan',
      to: '/terms',
    },
    {
      icon: 'security',
      t: tr('Security & Privacy', 'Keamanan & Privasi'),
      d: tr('How your personal information, payments, and e-tickets are encrypted and protected.', 'Bagaimana data pribadi, transaksi, dan e-ticket kamu dienkripsi dan dilindungi.'),
      badge: tr('Protected', 'Terlindungi'),
      accentBg: 'bg-emerald-50',
      accentRing: 'ring-emerald-100',
      iconColor: '#047857',
      keywords: 'security privacy data encryption safe privasi keamanan lindungi',
      to: '/privacy',
    },
    {
      icon: 'organizers',
      t: tr('For Organizers', 'Untuk Penyelenggara'),
      d: tr('Publish events, configure ticket tiers, scan attendees at gates, and withdraw funds.', 'Publikasikan event, atur kategori tiket, scan peserta di gate, dan cairkan dana.'),
      badge: 'Creator Studio',
      accentBg: 'bg-violet-50',
      accentRing: 'ring-violet-100',
      iconColor: '#6D28D9',
      keywords: 'organizer creator publish event scanner withdraw payout penyelenggara buat event',
      to: '/creator',
    },
  ];

  const quickChips = [
    tr('E-Ticket QR', 'E-Ticket QR'),
    tr('Refund', 'Refund'),
    tr('Voucher', 'Voucher'),
    'Midtrans',
    tr('Organizer', 'Penyelenggara'),
  ];

  const q = search.trim().toLowerCase();

  const filteredTopics = useMemo(() => {
    if (!q) return topics;
    return topics.filter(
      (item) =>
        item.t.toLowerCase().includes(q) ||
        item.d.toLowerCase().includes(q) ||
        item.keywords.includes(q),
    );
  }, [q, topics]);

  const faqList = FAQ_ITEMS[lang];
  const filteredFaqs = useMemo(() => {
    if (!q) return faqList.slice(0, 4);
    return faqList.filter((f) => f.q.toLowerCase().includes(q) || f.a.toLowerCase().includes(q));
  }, [q, faqList]);

  return (
    <div className="bg-white pb-16">
      {/* ================= HERO BANNER WITH LIVE SEARCH ================= */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#0D1E4C] via-[#163685] to-[#1E4ED8] py-14 text-white sm:py-20">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.45) 1px, transparent 1px)',
            backgroundSize: '26px 26px',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-sky-400/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-indigo-400/20 blur-3xl"
        />

        <div className="container-x relative text-center">
          <div className="mx-auto inline-flex items-center gap-2 rounded-full bg-white/12 px-4 py-1.5 text-xs font-semibold text-blue-100 ring-1 ring-white/20 backdrop-blur-sm">
            <AnimatedHelpIcon name="support" color="#ffffff" className="h-4 w-4" />
            <span>{tr('Farnovix Help Center', 'Pusat Bantuan Farnovix')}</span>
          </div>

          <h1 className="mx-auto mt-4 max-w-2xl text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            {tr('How can we help you today?', 'Ada yang bisa kami bantu hari ini?')}
          </h1>
          <p className="mx-auto mt-2.5 max-w-xl text-sm text-blue-100/90 sm:text-base">
            {tr(
              'Browse quick guides by topic or search for instant answers about tickets, payments, and events.',
              'Jelajahi panduan singkat berdasarkan topik atau cari jawaban cepat seputar tiket, pembayaran, dan event.',
            )}
          </p>

          {/* Instant Search Bar */}
          <div className="mx-auto mt-7 max-w-xl">
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-4 h-5 w-5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr('Search e-ticket, refund, payment, organizer...', 'Cari e-ticket, refund, pembayaran, penyelenggara...')}
                className="h-[52px] w-full rounded-2xl bg-white pl-12 pr-11 text-sm font-medium text-slate-900 shadow-xl ring-1 ring-white/20 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-300"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label={tr('Clear search', 'Hapus pencarian')}
                  className="absolute right-3.5 grid h-7 w-7 place-items-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2 text-xs">
              <span className="text-blue-200/80">{tr('Popular:', 'Populer:')}</span>
              {quickChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setSearch(chip)}
                  className="rounded-full bg-white/12 px-3 py-1 font-medium text-white/95 ring-1 ring-white/15 transition hover:bg-white/22"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ================= TOPIC CARDS WITH ANIMATED SVGS ================= */}
      <section className="container-x relative -mt-7">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredTopics.map((t, i) => (
            <motion.div
              key={t.icon}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: i * 0.04, ease: 'easeOut' }}
            >
              <Link
                to={t.to}
                className="group flex h-full flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_24px_-12px_rgba(15,23,42,0.1)] transition duration-200 hover:-translate-y-1 hover:border-brand-300 hover:shadow-[0_18px_36px_-14px_rgba(29,78,216,0.18)]"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <span
                      className={`inline-flex h-[52px] w-[52px] items-center justify-center rounded-2xl ring-1 transition-transform duration-200 group-hover:scale-105 ${t.accentBg} ${t.accentRing}`}
                    >
                      <AnimatedHelpIcon name={t.icon} color={t.iconColor} className="h-7 w-7" />
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                      {t.badge}
                    </span>
                  </div>
                  <h2 className="mt-5 text-base font-extrabold text-slate-900 transition group-hover:text-brand-700 sm:text-[17px]">
                    {t.t}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-500">{t.d}</p>
                </div>

                <div className="mt-5 flex items-center gap-1.5 text-xs font-bold text-brand-700">
                  <span>{tr('Explore topic', 'Lihat panduan')}</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1" />
                </div>
              </Link>
            </motion.div>
          ))}
        </div>

        {filteredTopics.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-10 text-center">
            <p className="text-sm font-semibold text-slate-700">
              {tr(`No help topics matched "${search}".`, `Tidak ada topik bantuan yang cocok dengan "${search}".`)}
            </p>
            <button
              type="button"
              onClick={() => setSearch('')}
              className="mt-3 text-xs font-bold text-brand-700 hover:underline"
            >
              {tr('Show all topics', 'Tampilkan semua topik')}
            </button>
          </div>
        )}
      </section>

      {/* ================= POPULAR QUESTIONS PREVIEW ================= */}
      <section className="container-x mt-14">
        <div className="mx-auto max-w-4xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2.5 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
              <AnimatedHelpIcon name="faq" color="#152955" className="h-7 w-7" />
              <span>{tr('Popular Questions', 'Pertanyaan Populer')}</span>
            </h2>
            <Link
              to="/faq"
              className="inline-flex items-center gap-1 text-xs font-bold text-brand-700 hover:underline sm:text-sm"
            >
              <span>{tr('View all FAQs', 'Lihat semua FAQ')}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-5 space-y-3">
            {filteredFaqs.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={item.q}
                  className={`overflow-hidden rounded-2xl border bg-white transition ${
                    isOpen ? 'border-brand-200 shadow-sm' : 'border-slate-200/80 hover:border-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                  >
                    <span className="text-sm font-bold text-slate-900 sm:text-[15px]">{item.q}</span>
                    <ChevronDown
                      className={`h-5 w-5 shrink-0 text-brand-600 transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        key={`faq-body-${idx}`}
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.22, ease: 'easeOut' }}
                        className="overflow-hidden"
                      >
                        <p className="border-t border-slate-100 px-5 pb-4 pt-3 text-sm leading-relaxed text-slate-600">
                          {item.a}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
            {filteredFaqs.length === 0 && (
              <p className="rounded-2xl border border-slate-100 bg-slate-50 px-5 py-6 text-center text-sm text-slate-500">
                {tr('No matching FAQ found. Reach out directly to our support team below.', 'Tidak ada FAQ yang cocok. Hubungi langsung tim support kami di bawah.')}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* ================= SUPPORT CTA BANNER ================= */}
      <section className="container-x mt-14">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#0F2357] via-[#173B8F] to-[#1D4ED8] p-7 text-white shadow-xl sm:p-10">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl"
          />
          <div className="relative flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div className="flex items-start gap-4">
              <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/25 backdrop-blur-sm">
                <AnimatedHelpIcon name="support" color="#ffffff" className="h-8 w-8" />
              </span>
              <div>
                <h2 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                  {tr("Still can't find what you're looking for?", 'Masih belum menemukan jawaban yang dicari?')}
                </h2>
                <p className="mt-1.5 max-w-xl text-sm text-blue-100/90">
                  {tr(
                    'Our support specialists respond within 24 hours on business days for both attendees and organizers.',
                    'Tim support kami siap membalas dalam 1x24 jam pada hari kerja untuk pembeli tiket maupun penyelenggara.',
                  )}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs font-medium text-blue-100">
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5" />
                    {supportEmail}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" />
                    {tr('Mon – Sat, 08:00 – 20:00 WIB', 'Senin – Sabtu, 08.00 – 20.00 WIB')}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex w-full shrink-0 flex-col gap-2.5 sm:w-auto sm:flex-row">
              <Link
                to="/contact"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-white px-6 text-sm font-bold text-[#11224E] shadow-sm transition hover:bg-blue-50 active:scale-[0.99]"
              >
                <span>{tr('Contact Support', 'Hubungi Support')}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/creator"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-white/12 px-5 text-sm font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20 active:scale-[0.99]"
              >
                <span>{tr('For Creators', 'Untuk Creator')}</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export function NotFound() {
  const { tr } = useI18n();
  return (
    <div className="flex min-h-screen flex-col bg-white">
      {/* Minimal Header: Logo kiri + link CARI EVENT / EXPLORE EVENTS kanan (tanpa footer & navbar utama) */}
      <header className="w-full">
        <div className="mx-auto flex h-16 w-full max-w-[1220px] items-center justify-between px-6 md:h-[76px] md:px-10">
          <Logo />
          <Link
            to="/explore"
            className="text-xs font-semibold uppercase tracking-wider text-slate-400 transition hover:text-brand-700 sm:text-[13px]"
          >
            {tr('FIND EVENTS', 'CARI EVENT')}
          </Link>
        </div>
      </header>

      {/* Centered Body with /404.png */}
      <main className="flex flex-1 flex-col items-center justify-center px-4 pb-16 pt-4 text-center">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          className="flex flex-col items-center"
        >
          <img
            src="/icons/not-found-farnovix.svg?v=2"
            alt="404 Page Not Found"
            className="w-full max-w-[380px] object-contain sm:max-w-[500px] lg:max-w-[560px]"
          />

          <h1 className="mt-6 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[32px]">
            {tr('Page Not Found!', 'Halaman Tidak Ditemukan!')}
          </h1>

          <p className="mt-2.5 max-w-md text-xs leading-relaxed text-slate-500 sm:text-sm">
            {tr(
              'Oops, the page could not be found. Please double-check the URL you entered or click the button below.',
              'Yah, Halaman tidak ditemukan. Coba cek lagi URL yang kamu masukan atau klik menu di bawah ini ya.',
            )}
          </p>

          <Link
            to="/"
            className="mt-6 inline-flex h-11 items-center justify-center gap-1.5 rounded-lg bg-[#0049CC] px-6 text-sm font-bold text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.98]"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={2.5} />
            <span>{tr('Back to Home', 'Kembali Ke Beranda')}</span>
          </Link>
        </motion.div>
      </main>
    </div>
  );
}
