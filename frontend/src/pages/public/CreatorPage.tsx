import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight, BadgeCheck, BarChart3, BookOpen, CalendarPlus, Check, ChevronLeft, ChevronRight,
  CreditCard, Gift, Globe2, Mail, QrCode, Quote, ScanLine, ShieldCheck, Sparkles,
  Tag, Ticket, TrendingUp, Users, Wallet, Zap,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { api } from '../../lib/api';
import { categoryLabelByLang, useI18n } from '../../lib/i18n';
import type { EventItem, Organizer } from '../../types';
import { formatNumber, formatRupiah, totalSold } from '../../utils';
import { CreatorSkeleton } from '../../components/ui/Skeleton';

const HERO_WORDS_EN = [
  'workshop class?',
  'music concert?',
  'sport marathon?',
  'art exhibition?',
  'campus seminar?',
  'comedy show?',
];

const HERO_WORDS_ID = [
  'kelas workshop?',
  'konser musik?',
  'event olahraga?',
  'pameran seni?',
  'seminar kampus?',
  'pertunjukan komedi?',
];

/** Stable references so Framer Motion never re-attaches IntersectionObserver or double-plays animations */
const REVEAL_INITIAL = { opacity: 0, y: 18 };
const REVEAL_VISIBLE = { opacity: 1, y: 0 };
const REVEAL_TRANSITION = { duration: 0.48, ease: [0.16, 1, 0.3, 1] as const };
const REVEAL_VIEWPORT = { once: true, amount: 0.12 } as const;

function Reveal({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <motion.div
      initial={REVEAL_INITIAL}
      whileInView={REVEAL_VISIBLE}
      viewport={REVEAL_VIEWPORT}
      transition={REVEAL_TRANSITION}
      className={className}
    >
      {children}
    </motion.div>
  );
}

function Starburst({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" fill="none" className={className} aria-hidden="true">
      <path
        d="M60 4L73 39L110 24L86 55L118 76L79 79L87 116L58 89L31 115L39 78L2 73L34 54L12 22L48 38L60 4Z"
        fill="#F97316"
      />
    </svg>
  );
}

/** Geometric interlocking arrow-maze pattern matching the Pro & Enterprise card headers */
function geometricHeaderPattern(strokeColor: string): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='80' height='80' viewBox='0 0 80 80' fill='none'><g stroke='${strokeColor}' stroke-width='1.5' stroke-linecap='square'><path d='M40 80V34L20 16M40 34L60 16'/><path d='M30 80V40L10 22M50 80V40L70 22'/><path d='M0 40L20 58V80M80 40L60 58V80'/><path d='M0 24L28 48M80 24L52 48'/><path d='M20 0L40 18L60 0'/><path d='M0 6L14 18M80 6L66 18'/></g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

function ShieldUserBadgeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" aria-hidden="true">
      <path
        d="M12 2.5L4.5 5.6V11.3C4.5 16.1 7.7 20.4 12 21.8C16.3 20.4 19.5 16.1 19.5 11.3V5.6L12 2.5Z"
        fill="#FFFFFF"
      />
      <circle cx="12" cy="9.6" r="2.1" fill="#F26716" />
      <path d="M8.7 15.1C9.1 13.5 10.4 12.6 12 12.6C13.6 12.6 14.9 13.5 15.3 15.1" stroke="#F26716" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function ShieldStarBadgeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" aria-hidden="true">
      <path
        d="M12 2.5L4.5 5.6V11.3C4.5 16.1 7.7 20.4 12 21.8C16.3 20.4 19.5 16.1 19.5 11.3V5.6L12 2.5Z"
        fill="#FFFFFF"
      />
      <path
        d="M12 7.5L13.15 9.85L15.75 10.22L13.88 12.05L14.32 14.62L12 13.4L9.68 14.62L10.12 12.05L8.25 10.22L10.85 9.85L12 7.5Z"
        fill="#1D4ED8"
      />
    </svg>
  );
}

/** Isolated rotating hero word so its interval timer never re-renders the rest of the page */
function RotatingHeroWord() {
  const { lang, isEn } = useI18n();
  const words = isEn ? HERO_WORDS_EN : HERO_WORDS_ID;
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setIdx((i) => (i + 1) % words.length), 2600);
    return () => window.clearInterval(id);
  }, [words.length]);

  return (
    <span className="relative inline-flex h-[1.3em] min-w-[210px] items-center justify-center overflow-hidden align-bottom text-orange-500 sm:min-w-[320px]">
      <AnimatePresence mode="wait">
        <motion.span
          key={`${lang}-${idx}`}
          initial={{ y: '85%', opacity: 0 }}
          animate={{ y: '0%', opacity: 1 }}
          exit={{ y: '-85%', opacity: 0 }}
          transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
          className="inline-block whitespace-nowrap"
        >
          {words[idx]}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/** Isolated 3D Coverflow Carousel so auto-play ticks never re-render sibling sections */
function EventCoverflow({
  events,
  organizers,
}: {
  events: EventItem[];
  organizers: Organizer[];
}) {
  const { lang, tr } = useI18n();
  const [activeSlide, setActiveSlide] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (events.length <= 1 || paused) return;
    const t = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % events.length);
    }, 4500);
    return () => window.clearInterval(t);
  }, [events.length, paused]);

  const stepSlide = (delta: number) => {
    if (events.length === 0) return;
    setActiveSlide((prev) => (prev + delta + events.length) % events.length);
  };

  const orgNameOf = (id: string) => organizers.find((o) => o.id === id)?.name ?? 'Farnovix Partner';

  if (events.length === 0) return null;

  return (
    <div
      className="relative mt-10 sm:mt-12"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="relative mx-auto flex h-[410px] max-w-6xl items-center justify-center sm:h-[470px]">
        {events.map((ev, idx) => {
          const total = events.length;
          let offset = idx - activeSlide;
          if (offset > Math.floor(total / 2)) offset -= total;
          if (offset < -Math.floor(total / 2)) offset += total;
          const abs = Math.abs(offset);
          if (abs > 2) return null;

          const isCenter = offset === 0;
          const xPercent = offset * 65;
          const scale = isCenter ? 1 : abs === 1 ? 0.87 : 0.75;
          const zIndex = 30 - abs * 10;
          const opacity = isCenter ? 1 : abs === 1 ? 0.9 : 0.58;

          return (
            <motion.div
              key={ev.id}
              animate={{ x: `${xPercent}%`, scale, opacity, zIndex }}
              transition={{ type: 'spring', stiffness: 260, damping: 28 }}
              onClick={() => {
                if (!isCenter) setActiveSlide(idx);
              }}
              className={`absolute w-[280px] sm:w-[340px] lg:w-[360px] ${
                isCenter ? 'cursor-default' : 'cursor-pointer'
              }`}
              style={{ zIndex }}
            >
              <div
                className={`overflow-hidden rounded-2xl bg-white ring-1 transition-shadow duration-300 ${
                  isCenter
                    ? 'shadow-[0_24px_55px_-18px_rgba(15,23,42,0.28)] ring-brand-200'
                    : 'shadow-lg ring-black/[0.08]'
                }`}
              >
                <div
                  className="relative h-44 overflow-hidden sm:h-52"
                  style={{ background: `linear-gradient(135deg, ${ev.posterFrom}, ${ev.posterTo})` }}
                >
                  {(ev.bannerImage || ev.posterImage) && (
                    <img
                      src={ev.bannerImage || ev.posterImage}
                      alt={ev.title}
                      className="h-full w-full object-cover"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />
                  <span className="absolute left-3.5 top-3.5 rounded-full bg-white/90 px-3 py-1 text-[11px] font-bold text-slate-900 backdrop-blur">
                    {categoryLabelByLang(ev.category, ev.category, lang)}
                  </span>
                  <div className="absolute inset-x-4 bottom-3.5 text-left text-white">
                    <p className="line-clamp-2 text-[15px] font-bold leading-snug sm:text-[17px]">{ev.title}</p>
                    <p className="mt-0.5 truncate text-xs text-white/80">{orgNameOf(ev.organizerId)}</p>
                  </div>
                </div>

                <div className="space-y-2.5 p-4 text-xs sm:p-5 sm:text-[13px]">
                  <div className="flex items-center justify-between text-slate-600">
                    <span>{tr('Tickets Sold', 'Tiket Terjual')}</span>
                    <span className="font-bold text-slate-900">{formatNumber(totalSold(ev))}</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span>{tr('Ticket Tiers', 'Kategori Tiket')}</span>
                    <span className="font-bold text-slate-900">{ev.tickets.length}</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span>{tr('Location', 'Lokasi')}</span>
                    <span className="truncate font-bold text-slate-900">{ev.city}</span>
                  </div>

                  {isCenter && (
                    <Link
                      to={`/event/${ev.slug}`}
                      className="mt-2.5 flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-brand-50 text-xs font-bold text-brand-700 transition hover:bg-brand-100 sm:text-sm"
                    >
                      <span>{tr('View Live Event', 'Lihat Event')}</span>
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  )}
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>

      <div className="mt-4 flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => stepSlide(-1)}
          aria-label={tr('Previous event', 'Event sebelumnya')}
          className="grid h-10 w-10 place-items-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:border-brand-300 hover:text-brand-700 active:scale-95"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <div className="flex items-center gap-1.5">
          {events.map((e, i) => (
            <button
              key={e.id}
              type="button"
              onClick={() => setActiveSlide(i)}
              aria-label={`Slide ${i + 1}`}
              className={`h-2 rounded-full transition-all duration-300 ${
                i === activeSlide ? 'w-6 bg-brand-600' : 'w-2 bg-slate-300 hover:bg-slate-400'
              }`}
            />
          ))}
        </div>
        <button
          type="button"
          onClick={() => stepSlide(1)}
          aria-label={tr('Next event', 'Event berikutnya')}
          className="grid h-10 w-10 place-items-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:border-brand-300 hover:text-brand-700 active:scale-95"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}

/** Isolated Revenue Calculator so slider dragging never re-renders sibling sections */
function RevenueCalculator({ commissionPct }: { commissionPct: number }) {
  const { tr } = useI18n();
  const [isPaidEvent, setIsPaidEvent] = useState(true);
  const [ticketPrice, setTicketPrice] = useState(150000);
  const [ticketQty, setTicketQty] = useState(500);

  const grossRevenue = isPaidEvent ? Math.max(0, ticketPrice) * Math.max(0, ticketQty) : 0;
  const platformFee = isPaidEvent ? Math.round(grossRevenue * (commissionPct / 100)) : 0;
  const netRevenue = Math.max(0, grossRevenue - platformFee);

  return (
    <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-soft sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-bold text-slate-900">
          {tr('Revenue Simulation', 'Simulasi Pendapatan')}
        </p>
        <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setIsPaidEvent(true)}
            className={`rounded-lg px-3 py-1.5 transition ${
              isPaidEvent ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {tr('Paid Event', 'Event Berbayar')}
          </button>
          <button
            type="button"
            onClick={() => setIsPaidEvent(false)}
            className={`rounded-lg px-3 py-1.5 transition ${
              !isPaidEvent ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {tr('Free Event', 'Event Gratis')}
          </button>
        </div>
      </div>

      <div className="mt-5 grid gap-4 rounded-2xl bg-slate-50 p-4 sm:grid-cols-2">
        <div>
          <label htmlFor="calc-price" className="block text-xs font-semibold text-slate-600">
            {tr('Ticket Price (Rp)', 'Harga Tiket (Rp)')}
          </label>
          <input
            id="calc-price"
            type="number"
            min={0}
            step={10000}
            disabled={!isPaidEvent}
            value={isPaidEvent ? ticketPrice : 0}
            onChange={(e) => setTicketPrice(Math.max(0, Number(e.target.value) || 0))}
            className="input mt-1.5 font-mono text-base font-bold sm:text-sm"
          />
          {isPaidEvent && (
            <input
              type="range"
              min={25000}
              max={2000000}
              step={25000}
              value={Math.min(ticketPrice, 2000000)}
              onChange={(e) => setTicketPrice(Number(e.target.value))}
              className="mt-2 w-full accent-brand-600"
            />
          )}
        </div>
        <div>
          <label htmlFor="calc-qty" className="block text-xs font-semibold text-slate-600">
            {tr('Tickets Sold', 'Jumlah Tiket Terjual')}
          </label>
          <input
            id="calc-qty"
            type="number"
            min={1}
            max={100000}
            value={ticketQty}
            onChange={(e) => setTicketQty(Math.max(0, Number(e.target.value) || 0))}
            className="input mt-1.5 font-mono text-base font-bold sm:text-sm"
          />
          <input
            type="range"
            min={10}
            max={5000}
            step={10}
            value={Math.min(ticketQty, 5000)}
            onChange={(e) => setTicketQty(Number(e.target.value))}
            className="mt-2 w-full accent-brand-600"
          />
        </div>
      </div>

      <div className="mt-5 space-y-2.5 text-sm">
        <div className="flex items-center justify-between text-slate-600">
          <span>{tr('Gross Ticket Sales', 'Total Penjualan Kotor')}</span>
          <span className="font-semibold text-slate-900">{formatRupiah(grossRevenue)}</span>
        </div>
        <div className="flex items-center justify-between text-slate-600">
          <span>
            {tr(`Platform Commission (${isPaidEvent ? commissionPct : 0}%)`, `Biaya Layanan (${isPaidEvent ? commissionPct : 0}%)`)}
          </span>
          <span className="font-semibold text-rose-600">- {formatRupiah(platformFee)}</span>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-emerald-50 px-4 py-3.5 ring-1 ring-emerald-200/80">
        <span className="text-xs font-bold text-emerald-800 sm:text-sm">
          {tr('Estimated Net Payout', 'Perkiraan Pendapatan Bersih')}
        </span>
        <span className="text-lg font-extrabold tabular-nums text-emerald-700 sm:text-xl">
          {formatRupiah(netRevenue)}
        </span>
      </div>
    </div>
  );
}

export default function CreatorPage() {
  const events = useAppStore((s) => s.events);
  const organizers = useAppStore((s) => s.organizers);
  const paymentMethods = useAppStore((s) => s.storefront.paymentMethods);
  const dbInsights = useAppStore((s) => s.storefront.creatorInsights);
  const dbTestimonials = useAppStore((s) => s.storefront.creatorTestimonials);
  const settings = useAppStore((s) => s.platformSettings);
  const hydrated = useAppStore((s) => s.hydrated);
  const notify = useAppStore((s) => s.notify);
  const { isEn, tr } = useI18n();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = window.setTimeout(() => setLoading(false), 450);
    return () => window.clearTimeout(t);
  }, []);

  const commissionPct = settings.commissionPct ?? 5;

  // Live metrics directly computed from PostgreSQL events & organizers
  const liveEvents = useMemo(() => events.filter((e) => e.status !== 'draft'), [events]);
  const liveTicketsSold = useMemo(() => liveEvents.reduce((sum, e) => sum + totalSold(e), 0), [liveEvents]);
  const verifiedOrgCount = useMemo(() => organizers.filter((o) => o.verified).length || organizers.length, [organizers]);

  const showcaseEvents = useMemo(() => {
    return [...liveEvents].sort((a, b) => totalSold(b) - totalSold(a)).slice(0, 7);
  }, [liveEvents]);

  // Dynamic Studio mini-chart bars computed directly from live event ticket sales in PostgreSQL
  const liveChartBars = useMemo(() => {
    const counts = showcaseEvents.slice(0, 7).map((e) => totalSold(e));
    if (counts.length === 0) return [];
    const peak = Math.max(...counts, 1);
    return counts.map((c) => Math.max(24, Math.round((c / peak) * 92)));
  }, [showcaseEvents]);

  const insightsRef = useRef<HTMLDivElement>(null);
  const scrollInsights = (dir: -1 | 1) => {
    const el = insightsRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.min(el.clientWidth * 0.85, 420), behavior: 'smooth' });
  };

  // 100% DB-backed insights from event_db.storefront_assets (section = 'creator_insight')
  const insightCards = useMemo(() => {
    return dbInsights.map((item) => ({
      id: item.id,
      tag: item.meta?.tag || 'Farnovix Tips',
      title: !isEn && item.meta?.title_id ? item.meta.title_id : item.title,
      desc: !isEn && item.meta?.subtitle_id ? item.meta.subtitle_id : item.subtitle,
      image: item.imageUrl || undefined,
      linkUrl: item.linkUrl || '/help',
      from: item.meta?.from || '#2563EB',
      to: item.meta?.to || '#1E3A8A',
    }));
  }, [dbInsights, isEn]);

  const [subEmail, setSubEmail] = useState('');
  const [submittingSub, setSubmittingSub] = useState(false);
  const [subscribed, setSubscribed] = useState(false);

  const handleSubscribe = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = subEmail.trim();
    if (!cleaned || !cleaned.includes('@')) {
      notify('error', tr('Please enter a valid email address.', 'Masukkan alamat email yang valid.'));
      return;
    }
    setSubmittingSub(true);
    try {
      await api.notifications.submitContact({
        name: 'Creator Newsletter Subscriber',
        email: cleaned,
        topic: 'Creator Newsletter',
        message: 'Subscribed to Farnovix Creator monthly playbooks & product updates.',
      });
      setSubscribed(true);
      setSubEmail('');
      notify('success', tr('Subscribed to Farnovix Creator updates!', 'Berhasil berlangganan update Farnovix Creator!'));
    } catch {
      notify('error', tr('Could not save subscription. Please try again.', 'Gagal menyimpan langganan. Coba lagi sebentar.'));
    } finally {
      setSubmittingSub(false);
    }
  };

  const marqueeOrgs = useMemo(() => {
    if (organizers.length === 0) return [];
    return organizers.length < 6 ? [...organizers, ...organizers, ...organizers] : [...organizers, ...organizers];
  }, [organizers]);

  // 100% DB-backed testimonials from event_db.storefront_assets (section = 'creator_testimonial')
  const testimonials = useMemo(() => {
    return dbTestimonials.map((item, idx) => {
      const orgIdx = Number(item.meta?.orgIndex ?? idx);
      const linkedOrg = organizers[orgIdx]?.name ?? organizers[0]?.name ?? 'Farnovix Partner';
      const rolePrefix = item.meta?.role || tr('Event Organizer', 'Penyelenggara Event');
      const initials =
        item.meta?.initials ||
        item.title
          .split(/\s+/)
          .map((w) => w[0])
          .join('')
          .slice(0, 2)
          .toUpperCase();
      return {
        id: item.id,
        quote: !isEn && item.meta?.subtitle_id ? item.meta.subtitle_id : item.subtitle,
        name: item.title,
        role: `${rolePrefix} · ${linkedOrg}`,
        initials,
        bg: item.meta?.bg || 'bg-brand-600',
      };
    });
  }, [dbTestimonials, organizers, isEn, tr]);

  if (loading || !hydrated) {
    return <CreatorSkeleton />;
  }

  return (
    <div className="overflow-x-clip bg-white">
      {/* ============================================================
          1. HERO SECTION (Floating Animated Mockups + Rotating Text)
      ============================================================ */}
      <section className="relative overflow-hidden bg-[radial-gradient(ellipse_at_top,#F8FAFF_0%,#EDF1F8_55%,#E2E8F4_100%)] pb-16 pt-10 sm:pb-24 sm:pt-14">
        <div
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            backgroundImage: 'radial-gradient(rgba(30,58,138,0.14) 1px, transparent 1px)',
            backgroundSize: '26px 26px',
          }}
        />

        {/* Floating Decorative Elements — Left side (Desktop) */}
        <motion.div
          animate={{ y: [0, -10, 0], rotate: [-4, -1, -4] }}
          transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute -left-8 top-14 hidden select-none lg:block xl:left-6"
        >
          <div className="relative h-36 w-36">
            <Starburst className="h-36 w-36 drop-shadow-lg" />
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="rotate-6 rounded-2xl bg-white/95 px-3 py-2 shadow-lg ring-1 ring-black/5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <Ticket className="h-4 w-4 text-brand-600" />
                  <span>LIVE PASS</span>
                </div>
                <p className="mt-0.5 text-[10px] font-semibold text-orange-600">VIP ACCESS</p>
              </div>
            </div>
          </div>
        </motion.div>

        <motion.div
          animate={{ y: [0, 12, 0], rotate: [1, -1.5, 1] }}
          transition={{ duration: 7.2, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute -left-14 bottom-6 hidden w-[260px] select-none lg:block xl:-left-4"
        >
          <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-3.5 shadow-2xl backdrop-blur">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-rose-400" />
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
              </div>
              <span className="text-[10px] font-semibold text-slate-400">Farnovix Studio</span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-brand-50 p-2">
                <p className="text-[9px] font-medium text-brand-700">{tr('Tickets Sold', 'Tiket Terjual')}</p>
                <p className="text-sm font-bold text-slate-900">{formatNumber(liveTicketsSold)}</p>
              </div>
              <div className="rounded-xl bg-emerald-50 p-2">
                <p className="text-[9px] font-medium text-emerald-700">{tr('Live Events', 'Event Aktif')}</p>
                <p className="text-sm font-bold text-slate-900">{formatNumber(liveEvents.length)}</p>
              </div>
            </div>
            <div className="mt-2.5 flex items-end gap-1.5 px-1 pt-2">
              {liveChartBars.map((h, i) => (
                <motion.div
                  key={i}
                  initial={{ scaleY: 0.7 }}
                  animate={{ scaleY: [0.75, 1, 0.82, 1] }}
                  transition={{ duration: 3.4, delay: i * 0.15, repeat: Infinity, ease: 'easeInOut' }}
                  style={{ height: `${h * 0.46}px`, transformOrigin: 'bottom' }}
                  className={`flex-1 rounded-t-md ${i === 0 ? 'bg-brand-600' : 'bg-brand-200'}`}
                />
              ))}
            </div>
          </div>
        </motion.div>

        {/* Floating Decorative Elements — Right side (Desktop) */}
        <motion.div
          animate={{ y: [0, -12, 0], rotate: [11, 8, 11] }}
          transition={{ duration: 6.4, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute -right-6 top-10 hidden w-[180px] select-none lg:block xl:right-8"
        >
          <div className="rounded-[28px] border-[5px] border-slate-900 bg-white p-3 shadow-2xl">
            <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-slate-200" />
            <div className="rounded-xl bg-gradient-to-br from-brand-600 to-brand-800 p-2.5 text-center text-white">
              <p className="text-[9px] font-semibold uppercase tracking-widest text-brand-200">E-Ticket</p>
              <p className="mt-0.5 text-[11px] font-bold">FARNOVIX PASS</p>
            </div>
            <div className="relative mt-2.5 flex items-center justify-center overflow-hidden rounded-xl bg-slate-50 p-3">
              <QrCode className="h-16 w-16 text-slate-800" />
              <div className="animate-qr-scanline absolute inset-x-2 top-2 h-0.5 rounded-full bg-brand-500 shadow-[0_0_8px_#2563EB]" />
            </div>
            <p className="mt-2 text-center font-mono text-[9px] font-semibold text-emerald-600">✓ VERIFIED PASS</p>
          </div>
        </motion.div>

        <motion.div
          animate={{ y: [0, 10, 0], rotate: [3, 7, 3] }}
          transition={{ duration: 5.8, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute -right-10 bottom-4 hidden select-none lg:block xl:right-6"
        >
          <div className="relative h-44 w-44">
            <Starburst className="h-44 w-44 drop-shadow-lg" />
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="-rotate-6 rounded-2xl bg-white/95 px-3.5 py-2.5 text-center shadow-lg ring-1 ring-black/5">
                <TrendingUp className="mx-auto h-5 w-5 text-brand-600" />
                <p className="mt-1 text-xs font-extrabold text-slate-900">+32% Sales</p>
                <p className="text-[10px] font-medium text-slate-500">Instant QRIS</p>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Center Hero Copy */}
        <div className="container-x relative z-10 text-center">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/90 px-4 py-1.5 text-xs font-bold tracking-wider text-brand-700 shadow-sm ring-1 ring-brand-600/15">
            <Sparkles className="h-3.5 w-3.5 text-orange-500" />
            <span>FARNOVIX CREATOR</span>
          </div>

          <p className="mt-5 font-serif text-2xl italic tracking-tight text-[#1E3A8A] sm:text-4xl">
            Hi, <span className="font-bold not-italic tracking-tight">Event Creator!</span>
          </p>

          <h1 className="mx-auto mt-2 max-w-3xl text-2xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-4xl lg:text-[44px]">
            <span>{tr('Want to host a', 'Mau bikin')} </span>
            <RotatingHeroWord />
          </h1>

          <p className="mx-auto mt-3 max-w-xl text-sm font-medium text-slate-600 sm:text-lg">
            {tr(
              'FARNOVIX is ready to be your end-to-end event ticketing partner!',
              'FARNOVIX siap jadi partner event terbaik kamu!',
            )}
          </p>

          <div className="mx-auto mt-7 grid max-w-lg grid-cols-2 gap-3.5 sm:gap-5">
            <div className="rounded-2xl bg-white/95 px-4 py-4 shadow-soft ring-1 ring-black/[0.06] transition-transform duration-200 hover:-translate-y-1 sm:px-6 sm:py-5">
              <p className="text-[11px] font-medium text-slate-500 sm:text-xs">
                {tr('Tickets issued live', 'Total tiket terjual')}
              </p>
              <p className="mt-1 flex items-center justify-center gap-1.5 text-xl font-extrabold text-orange-500 sm:text-3xl">
                <Ticket className="h-5 w-5 shrink-0 text-orange-500 sm:h-6 sm:w-6" />
                <span>{formatNumber(liveTicketsSold)}+</span>
              </p>
              <p className="mt-1 text-xs font-semibold text-slate-700 sm:text-sm">
                {tr('Active Tickets Sold', 'Tiket Terjual')}
              </p>
            </div>

            <div className="rounded-2xl bg-white/95 px-4 py-4 shadow-soft ring-1 ring-black/[0.06] transition-transform duration-200 hover:-translate-y-1 sm:px-6 sm:py-5">
              <p className="text-[11px] font-medium text-slate-500 sm:text-xs">
                {tr('Live on Farnovix', 'Aktif di Farnovix')}
              </p>
              <p className="mt-1 flex items-center justify-center gap-1.5 text-xl font-extrabold text-orange-500 sm:text-3xl">
                <Users className="h-5 w-5 shrink-0 text-orange-500 sm:h-6 sm:w-6" />
                <span>{formatNumber(liveEvents.length)}</span>
              </p>
              <p className="mt-1 text-xs font-semibold text-slate-700 sm:text-sm">
                {tr(`Live Events · ${verifiedOrgCount} Creators`, `Event Aktif · ${verifiedOrgCount} Creator`)}
              </p>
            </div>
          </div>

          <div className="mx-auto mt-6 max-w-lg">
            <Link
              to="/organizer/create-event"
              className="btn-shine inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-8 text-sm font-bold text-white shadow-lg shadow-brand-600/25 transition hover:bg-brand-700 active:scale-[0.99] sm:text-base"
            >
              <span>{tr('Create Your Event Now', 'Buat Event Sekarang')}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* ============================================================
          2. 3D COVERFLOW EVENT SHOWCASE CAROUSEL
      ============================================================ */}
      <section className="py-14 sm:py-20">
        <div className="container-x">
          <Reveal className="mx-auto max-w-2xl text-center">
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              {tr('Every kind of event, powered by FARNOVIX', 'Beragam jenis event, semua bisa pakai FARNOVIX')}
            </h2>
            <p className="mt-2 text-sm text-slate-500 sm:text-base">
              {tr(
                'From intimate workshops and indie gigs to stadium concerts and city marathons.',
                'Dari workshop intim dan konser indie hingga festival stadion dan marathon kota.',
              )}
            </p>
          </Reveal>

          <EventCoverflow events={showcaseEvents} organizers={organizers} />
        </div>
      </section>

      {/* ============================================================
          3. INTERACTIVE REVENUE CALCULATOR
      ============================================================ */}
      <section className="bg-slate-50/70 py-14 sm:py-20">
        <Reveal className="container-x">
          <div className="mx-auto grid max-w-5xl items-center gap-8 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-700">
                <Wallet className="h-3.5 w-3.5" />
                {tr('Transparent Pricing', 'Biaya Transparan')}
              </span>
              <h2 className="mt-3 text-2xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-3xl">
                {tr('Estimate Your Event Revenue', 'Hitung Perkiraan Pendapatan Event Kamu')}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                {tr(
                  `Simulate your ticket sales and net payout instantly. Paid events only incur a transparent ${commissionPct}% platform commission—free events are 100% free.`,
                  `Simulasikan penjualan tiket dan estimasi dana bersih yang kamu terima. Event berbayar hanya dikenakan komisi transparan ${commissionPct}%—event gratis 100% bebas biaya.`,
                )}
              </p>
              <Link
                to="/organizer/create-event"
                className="mt-6 inline-flex h-11 items-center gap-2 rounded-xl bg-brand-600 px-6 text-sm font-bold text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.99]"
              >
                <Ticket className="h-4 w-4" />
                <span>{tr('Create Event Now', 'Buat Event Sekarang')}</span>
              </Link>
            </div>

            <div className="lg:col-span-7">
              <RevenueCalculator commissionPct={commissionPct} />
            </div>
          </div>
        </Reveal>
      </section>

      {/* ============================================================
          4. TRUSTED ORGANIZERS MARQUEE (Live from PostgreSQL)
      ============================================================ */}
      {marqueeOrgs.length > 0 && (
        <section className="border-y border-slate-100 bg-white py-10 sm:py-12">
          <div className="container-x text-center">
            <p className="text-sm font-bold text-slate-800 sm:text-base">
              {tr('Trusted by amazing event creators on FARNOVIX', 'Mereka sudah sukses bikin event keren di FARNOVIX')}
            </p>
          </div>
          <div className="relative mt-6 overflow-hidden">
            <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-gradient-to-r from-white to-transparent sm:w-28" />
            <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-white to-transparent sm:w-28" />
            <div className="animate-creator-marquee flex w-max items-center gap-4 px-4">
              {marqueeOrgs.map((org, idx) => (
                <Link
                  key={`${org.id}-${idx}`}
                  to={`/organizers/${org.slug || org.id}`}
                  className="flex items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-4 py-2.5 transition hover:border-brand-300 hover:bg-brand-50/50"
                >
                  {org.logoUrl ? (
                    <img src={org.logoUrl} alt={org.name} className="h-7 w-7 rounded-lg object-cover" />
                  ) : (
                    <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand-600 text-[11px] font-bold text-white">
                      {org.name.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <span className="whitespace-nowrap text-sm font-bold text-slate-800">{org.name}</span>
                  {org.verified && <BadgeCheck className="h-4 w-4 shrink-0 text-brand-600" />}
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ============================================================
          5. PASTEL BENTO GRID — FLAGSHIP FEATURES (10 Cards)
      ============================================================ */}
      <section className="py-14 sm:py-20">
        <div className="container-x">
          <Reveal className="mx-auto max-w-2xl text-center">
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              {tr('Level up your event with flagship features', 'Tingkatkan event dengan fitur unggulan')}
            </h2>
            <p className="mt-2 text-sm text-slate-500 sm:text-base">
              {tr(
                'Everything you need from flash-sale checkout to instant QR gate check-in in one platform.',
                'Semua yang kamu butuhkan mulai dari penjualan tiket flash sale hingga check-in QR cepat dalam satu platform.',
              )}
            </p>
          </Reveal>

          <div className="mx-auto mt-10 max-w-6xl space-y-5">
            {/* Row 1: 7 cols + 5 cols */}
            <Reveal className="grid gap-5 lg:grid-cols-12">
              <div className="group relative flex flex-col justify-between overflow-hidden rounded-3xl bg-[#EEF4FF] p-6 transition duration-200 hover:-translate-y-1 hover:shadow-lg sm:flex-row sm:items-center sm:p-8 lg:col-span-7">
                <div className="relative z-10 max-w-xs">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold text-brand-700 shadow-xs">
                    <QrCode className="h-3.5 w-3.5" /> Farnovix E-Ticket
                  </span>
                  <h3 className="mt-3 text-xl font-extrabold text-slate-900">
                    {tr('Secure Anti-Duplicate E-Tickets', 'E-Ticket QR Aman & Anti-Duplikasi')}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {tr(
                      'Every ticket has a unique verified QR code delivered instantly to My Tickets and buyer email.',
                      'Setiap tiket dilengkapi kode QR unik terverifikasi yang langsung terkirim ke My Ticket dan email pembeli.',
                    )}
                  </p>
                  <Link to="/organizer/create-event" className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-brand-700 hover:underline">
                    {tr('Learn more', 'Selengkapnya')} <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
                <div className="relative mt-6 flex justify-center sm:mt-0">
                  <div className="w-40 rotate-3 rounded-[24px] border-4 border-slate-900 bg-white p-3 shadow-xl transition-transform duration-300 group-hover:rotate-0">
                    <div className="rounded-lg bg-brand-600 py-1.5 text-center text-[10px] font-bold text-white">
                      FARNOVIX PASS
                    </div>
                    <div className="relative mt-2 flex justify-center overflow-hidden rounded-lg bg-slate-50 p-2.5">
                      <QrCode className="h-16 w-16 text-slate-800" />
                      <div className="animate-qr-scanline absolute inset-x-1 top-1 h-0.5 bg-brand-500" />
                    </div>
                  </div>
                </div>
              </div>

              <div className="group relative flex flex-col justify-between overflow-hidden rounded-3xl bg-[#FFFBEB] p-6 transition duration-200 hover:-translate-y-1 hover:shadow-lg sm:p-8 lg:col-span-5">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold text-amber-700 shadow-xs">
                    <BarChart3 className="h-3.5 w-3.5" /> {tr('Live Analytics', 'Analitik Real-Time')}
                  </span>
                  <h3 className="mt-3 text-xl font-extrabold text-slate-900">
                    {tr('Real-Time Sales Dashboard', 'Dashboard Penjualan Real-Time')}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {tr(
                      'Track revenue velocity, conversion trends, and export attendee CSV reports in one click.',
                      'Pantau grafik penjualan, tren konversi, dan ekspor laporan peserta ke CSV dalam satu klik.',
                    )}
                  </p>
                </div>
                <div className="mt-5 rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-amber-200/70 transition-transform duration-300 group-hover:scale-[1.02]">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                    <span>{tr('6-Month Revenue', 'Tren Pendapatan')}</span>
                    <span className="text-emerald-600">+28.4%</span>
                  </div>
                  <div className="mt-3 flex h-14 items-end gap-2">
                    {[30, 48, 42, 65, 82, 100].map((v, i) => (
                      <div key={i} style={{ height: `${v}%` }} className={`flex-1 rounded-t-lg ${i === 5 ? 'bg-amber-500' : 'bg-amber-200'}`} />
                    ))}
                  </div>
                </div>
              </div>
            </Reveal>

            {/* Row 2: 3 Equal Cards */}
            <Reveal className="grid gap-5 md:grid-cols-3">
              <div className="flex flex-col justify-between rounded-3xl bg-[#ECFDF5] p-6 transition duration-200 hover:-translate-y-1 hover:shadow-lg">
                <div>
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-emerald-600 shadow-xs">
                    <Zap className="h-5 w-5" />
                  </span>
                  <h3 className="mt-4 text-lg font-extrabold text-slate-900">
                    {tr('Flash-Sale Safe Quotas', 'Anti-Overselling saat Flash Sale')}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {tr(
                      'Automatic real-time quota locking ensures high-demand ticket drops never oversell.',
                      'Sistem kunci kuota otomatis menjaga stok tiket tetap aman meski diserbu ribuan pembeli serentak.',
                    )}
                  </p>
                </div>
                <div className="mt-5 rounded-xl bg-white p-3 text-xs shadow-xs">
                  <div className="flex justify-between font-semibold text-slate-700">
                    <span>VIP Early Bird</span>
                    <span className="text-emerald-600">98 / 100</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-emerald-100">
                    <div className="h-full w-[98%] rounded-full bg-emerald-500" />
                  </div>
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-3xl bg-[#FEFCE8] p-6 transition duration-200 hover:-translate-y-1 hover:shadow-lg">
                <div>
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-amber-600 shadow-xs">
                    <Tag className="h-5 w-5" />
                  </span>
                  <h3 className="mt-4 text-lg font-extrabold text-slate-900">
                    {tr('Smart Vouchers & Promos', 'Voucher & Kode Promo Pintar')}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {tr(
                      'Launch percentage or flat discount codes with per-event quotas and instant tracking.',
                      'Buat diskon persentase atau nominal dengan batas kuota pemakaian dan pantau real-time.',
                    )}
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between rounded-xl border border-dashed border-amber-400 bg-white px-3.5 py-2.5 font-mono text-xs font-bold text-amber-800">
                  <span>FARNO20</span>
                  <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px]">20% OFF</span>
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-3xl bg-[#FFF1F2] p-6 transition duration-200 hover:-translate-y-1 hover:shadow-lg">
                <div>
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-rose-600 shadow-xs">
                    <CreditCard className="h-5 w-5" />
                  </span>
                  <h3 className="mt-4 text-lg font-extrabold text-slate-900">
                    {tr('Complete Payment Gateways', 'Metode Pembayaran Lengkap')}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {tr(
                      'Accept QRIS, Virtual Accounts, E-Wallets, and Credit Cards with automatic webhook settlement.',
                      'Terima QRIS, Virtual Account, E-Wallet, dan Kartu Kredit dengan verifikasi webhook otomatis.',
                    )}
                  </p>
                </div>
                <div className="mt-5 flex flex-wrap items-center gap-1.5">
                  {paymentMethods.slice(0, 6).map((pm) => (
                    <span key={pm.id} className="grid h-8 w-11 place-items-center rounded-lg bg-white p-1 shadow-xs">
                      <img src={pm.imageUrl} alt={pm.title} className="h-full w-full object-contain" />
                    </span>
                  ))}
                </div>
              </div>
            </Reveal>

            {/* Row 3: 7 cols + 5 cols */}
            <Reveal className="grid gap-5 lg:grid-cols-12">
              <div className="group flex flex-col justify-between overflow-hidden rounded-3xl bg-[#EFF6FF] p-6 transition duration-200 hover:-translate-y-1 hover:shadow-lg sm:flex-row sm:items-center sm:p-8 lg:col-span-7">
                <div className="max-w-xs">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold text-brand-700 shadow-xs">
                    <ScanLine className="h-3.5 w-3.5" /> Staff Check-in App
                  </span>
                  <h3 className="mt-3 text-xl font-extrabold text-slate-900">
                    {tr('Instant Mobile Gate Scanner', 'Scanner Kamera QR Langsung dari HP')}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {tr(
                      'Assign check-in staff per event and validate attendee QR codes live with zero app install required.',
                      'Tugaskan akun staff per event dan scan QR peserta langsung lewat kamera HP tanpa instal aplikasi.',
                    )}
                  </p>
                </div>
                <div className="mt-5 flex justify-center sm:mt-0">
                  <div className="w-44 -rotate-2 rounded-2xl bg-slate-950 p-3.5 text-white shadow-xl transition-transform duration-300 group-hover:rotate-0">
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>Gate A · Live</span>
                      <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                    </div>
                    <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-emerald-500/20 p-2.5 ring-1 ring-emerald-400/40">
                      <Check className="h-5 w-5 shrink-0 text-emerald-400" />
                      <div>
                        <p className="text-xs font-bold text-emerald-300">{tr('Valid Ticket', 'Tiket Valid')}</p>
                        <p className="text-[10px] text-slate-300">VIP · FNX-9A21</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-3xl bg-[#FFF7ED] p-6 transition duration-200 hover:-translate-y-1 hover:shadow-lg sm:p-8 lg:col-span-5">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold text-orange-600 shadow-xs">
                    <Globe2 className="h-3.5 w-3.5" /> {tr('Brand Hub', 'Profil Brand')}
                  </span>
                  <h3 className="mt-3 text-xl font-extrabold text-slate-900">
                    {tr('Custom Organizer Profile Page', 'Halaman Profil Penyelenggara')}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {tr(
                      'Showcase active & past events with your own logo, cover banner, and SEO-friendly /organizers/your-brand link.',
                      'Tampilkan event aktif & lalu lengkap dengan logo, cover banner, dan URL khusus /organizers/nama-brand.',
                    )}
                  </p>
                </div>
                <div className="mt-5 rounded-xl bg-white px-3.5 py-2.5 font-mono text-xs font-semibold text-brand-700 shadow-xs">
                  farnovix.com/organizers/your-brand
                </div>
              </div>
            </Reveal>

            {/* Row 4: 3 Equal Cards */}
            <Reveal className="grid gap-5 md:grid-cols-3">
              <div className="rounded-3xl bg-[#FFF1F2] p-6 transition duration-200 hover:-translate-y-1 hover:shadow-lg">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-rose-600 shadow-xs">
                  <Wallet className="h-5 w-5" />
                </span>
                <h3 className="mt-4 text-lg font-extrabold text-slate-900">
                  {tr('Transparent Wallet & Fast Payouts', 'Dompet Transparan & Cair Cepat')}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {tr(
                    'Every ticket sale is tracked transparently in real time with fast, direct bank withdrawals.',
                    'Setiap hasil penjualan tercatat transparan secara real-time dengan pencairan cepat ke rekening bank.',
                  )}
                </p>
              </div>

              <div className="rounded-3xl bg-[#F5F3FF] p-6 transition duration-200 hover:-translate-y-1 hover:shadow-lg">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-violet-600 shadow-xs">
                  <Gift className="h-5 w-5" />
                </span>
                <h3 className="mt-4 text-lg font-extrabold text-slate-900">
                  {tr('VIP & Media Invitations', 'Tiket Undangan VIP & Media')}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {tr(
                    'Issue complimentary e-tickets for sponsors, press, and special guests without affecting revenue.',
                    'Terbitkan e-ticket gratis untuk sponsor, media, dan tamu VIP tanpa mengganggu laporan pendapatan.',
                  )}
                </p>
              </div>

              <div className="rounded-3xl bg-[#ECFDF5] p-6 transition duration-200 hover:-translate-y-1 hover:shadow-lg">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-emerald-600 shadow-xs">
                  <ShieldCheck className="h-5 w-5" />
                </span>
                <h3 className="mt-4 text-lg font-extrabold text-slate-900">
                  {tr('High-Traffic Stability & Security', 'Stabilitas & Keamanan Transaksi')}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {tr(
                    'Built to stay fast, reliable, and encrypted even during peak ticket drops with thousands of buyers.',
                    'Dirancang tetap cepat, stabil, dan terenkripsi meski diakses ribuan pembeli bersamaan saat puncak penjualan.',
                  )}
                </p>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* ============================================================
          6. CREATOR GUIDEBOOK BANNER
      ============================================================ */}
      <section className="pb-14 sm:pb-20">
        <Reveal className="container-x">
          <div className="mx-auto grid max-w-5xl items-center gap-8 overflow-hidden rounded-3xl bg-gradient-to-r from-[#EEF4FF] via-[#F4F7FF] to-[#E8F0FE] p-7 sm:grid-cols-12 sm:p-10">
            <div className="relative flex items-center justify-center sm:col-span-5">
              <Starburst className="absolute -bottom-3 -left-2 h-14 w-14 opacity-90" />
              <Starburst className="absolute -right-1 -top-3 h-12 w-12 opacity-90" />
              <motion.div
                animate={{ y: [0, -6, 0] }}
                transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
                className="relative z-10 w-full max-w-[260px] rounded-2xl border-4 border-brand-600/20 bg-white p-4 shadow-xl"
              >
                <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
                  <BookOpen className="h-4 w-4 text-brand-600" />
                  <span className="text-xs font-bold text-slate-900">Farnovix Creator Playbook</span>
                </div>
                <div className="mt-3 space-y-2">
                  <div className="h-2.5 w-3/4 rounded-full bg-brand-100" />
                  <div className="h-2 w-full rounded-full bg-slate-100" />
                  <div className="h-2 w-5/6 rounded-full bg-slate-100" />
                  <div className="mt-3 grid grid-cols-2 gap-2 pt-1">
                    <div className="rounded-lg bg-brand-50 p-2 text-[10px] font-bold text-brand-700">Pricing Guide</div>
                    <div className="rounded-lg bg-orange-50 p-2 text-[10px] font-bold text-orange-600">Check-in SOP</div>
                  </div>
                </div>
              </motion.div>
            </div>

            <div className="text-center sm:col-span-7 sm:text-left">
              <h3 className="text-xl font-extrabold leading-snug text-slate-900 sm:text-2xl">
                {tr(
                  'Access our guidebook packed with insights & best practices for your event',
                  'Akses guidebook penuh insight & best practice untuk event kamu',
                )}
              </h3>
              <p className="mt-2 text-sm text-slate-600">
                {tr(
                  'Step-by-step checklists for event marketing, ticket tiering, sponsor decks, and smooth gate operations.',
                  'Checklist langkah demi langkah mulai dari strategi promosi, penentuan harga tiket, hingga operasional gate check-in.',
                )}
              </p>
              <Link
                to="/help"
                className="mt-5 inline-flex h-11 items-center gap-2 rounded-xl bg-brand-600 px-6 text-sm font-bold text-white shadow-sm transition hover:bg-brand-700"
              >
                <span>{tr('Explore Creator Guide', 'Baca Guidebook')}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </Reveal>
      </section>

      {/* ============================================================
          7. TESTIMONIALS (3-Column Editorial Layout)
      ============================================================ */}
      <section className="py-12 sm:py-16">
        <Reveal className="container-x">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              {tr('With FARNOVIX, creators bring dream events to life', 'Bareng FARNOVIX mereka mewujudkan event impian')}
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              {tr(
                'Hear directly from organizers who trust Farnovix for ticketing, analytics, and gate operations.',
                'Cerita langsung dari para penyelenggara yang mempercayakan tiket, analitik, dan check-in di Farnovix.',
              )}
            </p>
          </div>

          <div className="mx-auto mt-10 grid max-w-6xl gap-6 md:grid-cols-3">
            {testimonials.map((t) => (
              <div
                key={t.name}
                className="flex flex-col justify-between rounded-2xl border border-slate-100 bg-white p-6 shadow-soft transition duration-200 hover:-translate-y-1 hover:shadow-md"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className={`grid h-11 w-11 place-items-center rounded-full text-sm font-bold text-white ${t.bg}`}>
                      {t.initials}
                    </span>
                    <Quote className="h-7 w-7 text-brand-100" />
                  </div>
                  <p className="mt-4 text-sm leading-relaxed text-slate-600">&ldquo;{t.quote}&rdquo;</p>
                </div>
                <div className="mt-5 border-t border-slate-100 pt-4">
                  <p className="text-sm font-bold text-slate-900">{t.name}</p>
                  <p className="text-xs text-slate-500">{t.role}</p>
                </div>
              </div>
            ))}
          </div>
        </Reveal>
      </section>

      {/* ============================================================
          8. VIBRANT BLUE GRADIENT SECTION — INSIGHTS TO UPGRADE YOUR EVENT
      ============================================================ */}
      <section className="mt-8 bg-gradient-to-r from-brand-700 to-brand-900 py-14 text-white sm:py-20">
        <div className="container-x">
          <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
            <div className="text-center sm:text-left">
              <h2 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                {tr('Insights to upgrade your event', 'Informasi buat upgrade event kamu')}
              </h2>
              <p className="mt-1.5 text-sm text-brand-100">
                {tr(
                  'Curated playbooks and industry guides crafted for modern event creators.',
                  'Panduan praktis dan strategi pilihan khusus untuk para event creator modern.',
                )}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => scrollInsights(-1)}
                aria-label={tr('Scroll left', 'Geser kiri')}
                className="grid h-10 w-10 place-items-center rounded-full bg-white/15 text-white transition hover:bg-white/25 active:scale-95"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => scrollInsights(1)}
                aria-label={tr('Scroll right', 'Geser kanan')}
                className="grid h-10 w-10 place-items-center rounded-full bg-white/15 text-white transition hover:bg-white/25 active:scale-95"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div
            ref={insightsRef}
            className="no-scrollbar mt-8 flex snap-x snap-mandatory gap-5 overflow-x-auto pb-2"
          >
            {insightCards.map((card) => (
              <article
                key={card.id}
                className="w-[82vw] max-w-[340px] shrink-0 snap-start overflow-hidden rounded-2xl bg-white text-slate-900 shadow-xl transition-transform duration-200 hover:-translate-y-1 sm:w-[340px]"
              >
                <div
                  className="relative h-40 overflow-hidden"
                  style={{ background: `linear-gradient(135deg, ${card.from}, ${card.to})` }}
                >
                  {card.image && (
                    <img src={card.image} alt={card.title} className="h-full w-full object-cover opacity-85" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent" />
                  <span className="absolute left-3.5 top-3.5 rounded-lg bg-rose-500 px-2.5 py-1 text-[11px] font-bold text-white shadow-sm">
                    {card.tag}
                  </span>
                </div>
                <div className="p-5">
                  <h3 className="line-clamp-2 text-base font-extrabold leading-snug text-slate-900">
                    {card.title}
                  </h3>
                  <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-500">
                    {card.desc}
                  </p>
                  <Link
                    to={card.linkUrl}
                    className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-brand-700 hover:underline"
                  >
                    {tr('Read article', 'Baca selengkapnya')} <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ============================================================
          9. PRO (ORANGE) vs ENTERPRISE (BLUE GRADIENT) CARDS
      ============================================================ */}
      <section className="py-16 sm:py-20">
        <Reveal className="container-x">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              {tr('Ready to become an event creator on Farnovix?', 'Mau mulai jadi event creator di Farnovix?')}
            </h2>
            <p className="mt-2 text-sm text-slate-500 sm:text-base">
              {tr(
                'Choose the partnership mode that best fits the scale of your upcoming event.',
                'Pilih skema kerja sama yang paling sesuai dengan skala acaramu.',
              )}
            </p>
          </div>

          <div className="mx-auto mt-10 grid max-w-5xl gap-6 md:grid-cols-2">
            {/* Pro Card — Orange Geometric Pattern Header */}
            <div className="flex flex-col overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-soft transition duration-200 hover:-translate-y-1 hover:shadow-lg">
              <div
                className="relative flex min-h-[112px] items-center gap-4 px-7 py-6 text-white"
                style={{
                  backgroundColor: '#F26716',
                  backgroundImage: geometricHeaderPattern('rgba(255, 178, 120, 0.32)'),
                  backgroundSize: '76px 76px',
                }}
              >
                <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/15 backdrop-blur-[2px]">
                  <ShieldUserBadgeIcon />
                </span>
                <h3 className="text-2xl font-bold tracking-tight text-white">Pro</h3>
              </div>
              <div className="flex flex-1 flex-col justify-between p-6">
                <div>
                  <p className="text-sm leading-relaxed text-slate-600">
                    {tr(
                      'Ideal for workshops, seminars, community gatherings, indie concerts, and campus festivals.',
                      'Cocok untuk workshop, seminar, acara komunitas, konser indie, dan festival kampus.',
                    )}
                  </p>
                  <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
                    {[
                      tr('Publish events independently via Organizer Studio', 'Buat & publikasikan event mandiri via Organizer Studio'),
                      tr('Instant QRIS, VA, & E-Wallet checkout integration', 'Integrasi pembayaran QRIS, VA, & E-Wallet otomatis'),
                      tr('Built-in mobile camera QR check-in scanner', 'Dilengkapi scanner kamera QR check-in langsung dari HP'),
                    ].map((point) => (
                      <li key={point} className="flex items-start gap-2.5">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-orange-500" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link
                  to="/organizer/create-event"
                  className="mt-7 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-orange-200 bg-orange-50 text-sm font-bold text-orange-700 transition hover:bg-[#F26716] hover:text-white"
                >
                  <span>{tr('Create Event Now', 'Buat Event Sekarang')}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>

            {/* Enterprise Card — Vibrant Blue Gradient + Geometric Pattern Header */}
            <div className="flex flex-col overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-soft transition duration-200 hover:-translate-y-1 hover:shadow-lg">
              <div
                className="relative flex min-h-[112px] items-center gap-4 px-7 py-6 text-white"
                style={{
                  backgroundImage: `${geometricHeaderPattern('rgba(147, 197, 253, 0.28)')}, linear-gradient(90deg, #1D4ED8 0%, #1E3A8A 100%)`,
                  backgroundSize: '76px 76px, 100% 100%',
                }}
              >
                <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/15 backdrop-blur-[2px]">
                  <ShieldStarBadgeIcon />
                </span>
                <h3 className="text-2xl font-bold tracking-tight text-white">Enterprise</h3>
              </div>
              <div className="flex flex-1 flex-col justify-between p-6">
                <div>
                  <p className="text-sm leading-relaxed text-slate-600">
                    {tr(
                      'Tailored for international concerts, mega music festivals, expos, and high-concurrency ticket drops.',
                      'Dirancang untuk konser internasional, mega festival musik, pameran besar, dan flash sale bervolume tinggi.',
                    )}
                  </p>
                  <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
                    {[
                      tr('Dedicated account manager & on-site check-in support', 'Dedicated account manager & tim support check-in di lokasi'),
                      tr('High-concurrency flash sale architecture & custom SLA', 'Arsitektur flash sale berkapasitas tinggi & SLA khusus'),
                      tr('Custom organizer branding & white-label promotion', 'Branding penyelenggara khusus & promosi banner utama'),
                    ].map((point) => (
                      <li key={point} className="flex items-start gap-2.5">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link
                  to="/contact"
                  className="mt-7 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-brand-200 bg-brand-50 text-sm font-bold text-brand-700 transition hover:bg-brand-700 hover:text-white"
                >
                  <span>{tr('Contact Our Team', 'Hubungi Tim Kami')}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      {/* ============================================================
          10. UPDATE & INSIGHT NEWSLETTER CTA
      ============================================================ */}
      <section className="border-t border-slate-100 bg-slate-50/70 py-14 sm:py-16">
        <div className="container-x text-center">
          <h2 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
            {tr('Latest updates & insights from the event world', 'Update & Insight terbaru dunia event')}
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm text-slate-500">
            {tr(
              'Get monthly creator playbooks, feature launches, and audience growth benchmarks straight to your inbox.',
              'Dapatkan tips creator, rilis fitur baru, dan tren industri event langsung ke inbox kamu.',
            )}
          </p>

          {subscribed ? (
            <div className="mx-auto mt-6 inline-flex items-center gap-2 rounded-xl bg-emerald-50 px-5 py-3 text-sm font-semibold text-emerald-700 ring-1 ring-emerald-200">
              <Check className="h-4 w-4" />
              <span>{tr('Thanks for subscribing! Watch your inbox for our next edition.', 'Terima kasih sudah berlangganan! Nantikan edisi terbaru di inbox kamu.')}</span>
            </div>
          ) : (
            <form onSubmit={handleSubscribe} className="mx-auto mt-6 flex max-w-md flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  value={subEmail}
                  onChange={(e) => setSubEmail(e.target.value)}
                  placeholder={tr('Enter your email address', 'Masukkan alamat email kamu')}
                  className="input h-11 pl-10"
                />
              </div>
              <button
                type="submit"
                disabled={submittingSub}
                className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl bg-brand-600 px-6 text-sm font-bold text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.99] disabled:opacity-60"
              >
                {submittingSub ? tr('Saving...', 'Menyimpan...') : tr('Subscribe', 'Berlangganan')}
              </button>
            </form>
          )}
        </div>
      </section>

      {/* ============================================================
          FLOATING CTA BUTTON — "Create Event Now! / Buat Event Sekarang!"
      ============================================================ */}
      <div className="fixed bottom-24 right-4 z-40 md:bottom-7 md:right-7">
        <Link
          to="/organizer/create-event"
          className="group flex flex-col items-center gap-1.5 text-center focus:outline-none"
          aria-label={tr('Create Event Now!', 'Buat Event Sekarang!')}
        >
          <span className="relative grid h-14 w-14 place-items-center rounded-full bg-[#0049CC] text-white shadow-[0_12px_28px_-6px_rgba(0,73,204,0.55)] ring-4 ring-white/90 transition-transform duration-200 group-hover:-translate-y-1 group-hover:scale-105 group-hover:bg-brand-700 group-active:scale-95">
            <CalendarPlus className="h-6 w-6" strokeWidth={2.2} />
          </span>
          <span className="rounded-xl bg-white/90 px-2.5 py-1 text-[11px] font-extrabold leading-tight text-[#11224E] shadow-sm ring-1 ring-black/[0.06] backdrop-blur-sm">
            {isEn ? (
              <>
                Create Event
                <br />
                Now!
              </>
            ) : (
              <>
                Buat Event
                <br />
                Sekarang!
              </>
            )}
          </span>
        </Link>
      </div>
    </div>
  );
}
