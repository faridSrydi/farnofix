import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { motion, useScroll, useSpring, useTransform } from 'framer-motion';
import {
  Activity, Building2, ChevronRight, ArrowUpRight, Flame, Mic, Presentation,
  PartyPopper, Tent, Trophy, Bike, Hammer,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../lib/i18n';
import type { CategoryId, EventItem } from '../../types';
import { minPrice, totalQuota, remainingQuota } from '../../utils';
import { EventCard } from '../../components/common/EventCard';
import { HeroBanner, type HeroSlide } from '../../components/home/HeroBanner';
import { PromoBannerSlider, type PromoSlide } from '../../components/home/PromoBannerSlider';
import { AnimatedSectionIcon, type SectionIconName } from '../../components/home/AnimatedSectionIcon';
import { ScreenCarousel, type ScreenMovie } from '../../components/home/ScreenCarousel';
import { HomeSkeleton } from '../../components/ui/Skeleton';

/** Geometric interlocking chevron/shield pattern matching the Enterprise card on /creator */
const CTA_GEOMETRIC_PATTERN = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='80' height='80' viewBox='0 0 80 80' fill='none'><g stroke='rgba(147, 197, 253, 0.28)' stroke-width='1.5' stroke-linecap='square'><path d='M40 80V34L20 16M40 34L60 16'/><path d='M30 80V40L10 22M50 80V40L70 22'/><path d='M0 40L20 58V80M80 40L60 58V80'/><path d='M0 24L28 48M80 24L52 48'/><path d='M20 0L40 18L60 0'/><path d='M0 6L14 18M80 6L66 18'/></g></svg>`,
)}")`;

/** Pemetaan ikon untuk kategori yang dimuat dinamis dari event_db.categories. */
const CATEGORY_ICON_MAP: Record<CategoryId, typeof Tent> = {
  wisata: Tent,
  olahraga: Bike,
  lainnya: PartyPopper,
  talkshow: Presentation,
  musik: Mic,
  teater: Activity,
  pameran: Building2,
  kompetisi: Trophy,
  workshop: Hammer,
};

export default function Home() {
  const events = useAppStore((s) => s.events);
  const categories = useAppStore((s) => s.categories);
  const storefront = useAppStore((s) => s.storefront);
  const hydrated = useAppStore((s) => s.hydrated);
  const { lang, isEn, tr, categoryLabel, formatDate } = useI18n();
  const [timelineMode, setTimelineMode] = useState<'populer' | 'minggu'>('populer');
  const loading = !hydrated;

  const promoBanners: PromoSlide[] = useMemo(
    () =>
      storefront.promoBanners.map((b) => ({
        id: b.id,
        alt: b.title,
        desktop: b.imageUrl,
        mobile: b.mobileUrl || b.imageUrl,
        to: b.linkUrl || '/explore',
      })),
    [storefront.promoBanners],
  );

  const screenMovies: ScreenMovie[] = useMemo(
    () =>
      storefront.screenMovies.map((m) => ({
        title: m.title,
        from: m.meta?.from || '#1e3a8a',
        to: m.meta?.to || '#0f172a',
        image: m.imageUrl,
      })),
    [storefront.screenMovies],
  );

  const featuredCities = useMemo(
    () =>
      storefront.featuredCities.map((c) => ({
        id: c.id,
        name: c.title,
        query: c.subtitle || c.title,
        image: c.imageUrl,
        bar: c.meta?.bar || 'linear-gradient(270deg, #7CA2FC 0%, #C3D6FE 100%)',
      })),
    [storefront.featuredCities],
  );

  const quickCategories = useMemo(
    () =>
      categories
        .filter((c) => c.active !== false)
        .map((c) => ({
          id: c.id,
          label: categoryLabel(c.id, c.label),
          icon: CATEGORY_ICON_MAP[c.id] ?? PartyPopper,
        })),
    [categories, categoryLabel],
  );

  const live = useMemo(() => events.filter((e) => e.status === 'published' || e.status === 'ongoing'), [events]);
  const byDate = useMemo(() => [...live].sort((a, b) => a.startDate.localeCompare(b.startDate)), [live]);
  const bySold = useMemo(() => [...live].sort((a, b) => soldRatio(b) - soldRatio(a)), [live]);

  const forYou = useMemo(() => byDate.slice(0, 4), [byDate]);
  const trending = useMemo(() => bySold.slice(0, 3), [bySold]);
  const timeline = useMemo(() => {
    const list = timelineMode === 'populer' ? bySold : byDate;
    return list.slice(0, 5);
  }, [timelineMode, bySold, byDate]);
  const concerts = useMemo(() => live.filter((e) => e.category === 'musik').slice(0, 4), [live]);
  const more = useMemo(() => live.filter((e) => e.category !== 'musik').slice(0, 4), [live]);
  const hype = useMemo(() => bySold.slice(3, 7).concat(bySold).slice(0, 4), [bySold]);

  const heroSlides: HeroSlide[] = useMemo(
    () =>
      bySold.slice(0, 4).map((e) => ({
        id: e.id,
        title: e.title,
        subtitle: `${formatDate(e.startDate)} • ${e.city}`,
        slug: e.slug,
        from: e.posterFrom,
        to: e.posterTo,
        image: e.bannerImage ?? e.posterImage,
      })),
    [bySold],
  );

  if (loading) return <HomeSkeleton />;

  return (
    <div className="pb-4">
      <HeroBanner slides={heroSlides} />

      <div className="mx-auto w-full max-w-[1320px] px-4 md:px-8">
        {/* Event seru untukmu */}
        <Section icon="featured" title={isEn ? 'Events For You' : 'Event Seru Untukmu'} className="mt-10">
          <div className="grid grid-cols-2 gap-x-3 gap-y-8 md:grid-cols-4 md:gap-x-7">
            {forYou.map((e) => <EventCard key={e.id} event={e} />)}
          </div>
        </Section>

        {/* Lagi trending */}
        <Section icon="trending" title={isEn ? 'Trending Now' : 'Lagi Trending'} className="mt-16">
          <div className="grid gap-4 md:grid-cols-3 md:gap-4">
            {trending.map((e) => (
              <TrendingCard key={e.id} event={e} />
            ))}
          </div>
        </Section>

        {/* Event minggu ini: panel video + timeline */}
        <div className="mt-16 grid gap-8 md:grid-cols-[360px_1fr]">
          <div className="relative hidden overflow-hidden rounded-2xl bg-brand-950 shadow-soft md:block md:h-[500px]">
            <video
              src="/event_go.mp4"
              autoPlay
              loop
              muted
              playsInline
              preload="metadata"
              aria-label="Event pilihan minggu ini"
              className="h-full w-full object-cover"
            />
          </div>

          <div>
            <div className="mb-5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setTimelineMode('populer')}
                  aria-pressed={timelineMode === 'populer'}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition md:px-4 md:py-2 md:text-sm ${timelineMode === 'populer' ? 'bg-brand-50 text-brand-800 ring-1 ring-brand-200' : 'text-ink-500 hover:bg-ink-50'}`}
                >
                  {tr('Popular', 'Populer')}
                </button>
                <button
                  onClick={() => setTimelineMode('minggu')}
                  aria-pressed={timelineMode === 'minggu'}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition md:px-4 md:py-2 md:text-sm ${timelineMode === 'minggu' ? 'bg-brand-50 text-brand-800 ring-1 ring-brand-200' : 'text-ink-500 hover:bg-ink-50'}`}
                >
                  {tr('Coming Soon', 'Segera hadir')}
                </button>
              </div>
              <Link to="/explore" className="flex items-center gap-1 text-xs font-medium text-brand-700 md:text-sm">
                {tr('More events', 'Lebih banyak event')} <ChevronRight className="h-4 w-4" />
              </Link>
            </div>

            <h2 className="mb-5 flex items-center gap-2 text-[17px] font-semibold tracking-tightest text-ink-900 md:mb-6 md:gap-2.5 md:text-[22px]">
              <AnimatedSectionIcon name="event2go" /> {isEn ? "This Week's Events" : 'Event Minggu Ini'}
            </h2>

            <motion.ol key={timelineMode} initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: 0.08 } } }} className="relative">
              <span aria-hidden className="absolute bottom-6 left-[27px] top-6 w-px bg-black/[0.1]" />
              {timeline.map((e) => (
                <motion.li key={e.id} variants={{ hidden: { opacity: 0, x: -12 }, show: { opacity: 1, x: 0, transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] } } }} className="relative">
                  <Link to={`/event/${e.slug}`} className="group flex items-center gap-3.5 border-b border-black/[0.06] py-4 last:border-0 md:gap-4 md:py-5">
                    <DateBlock iso={e.startDate} />
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-1 text-[13.5px] font-semibold text-ink-900 transition-[color,transform,text-shadow] duration-300 group-hover:translate-x-0.5 group-hover:text-brand-600 group-hover:[text-shadow:0_8px_18px_rgba(0,73,204,0.18)] md:text-[15px]">{e.title}</p>
                      <p className="mt-1 line-clamp-1 text-[11.5px] text-ink-500 md:text-[13px]">
                        {formatDate(e.startDate)} • {e.venue}, {e.city}
                      </p>
                    </div>
                    <div
                      className="relative hidden h-[60px] w-[100px] shrink-0 overflow-hidden rounded-lg shadow-sm transition-shadow duration-300 group-hover:shadow-md sm:block"
                      style={{ background: `linear-gradient(135deg, ${e.posterFrom}, ${e.posterTo})` }}
                    >
                      {e.posterImage && (
                        <img
                          src={e.posterImage}
                          alt={e.title}
                          loading="lazy"
                          className="h-full w-full object-cover transition-[transform,filter] duration-500 ease-out group-hover:scale-110 group-hover:brightness-110 group-hover:saturate-110"
                        />
                      )}
                      <span
                        aria-hidden
                        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.36),transparent_55%)] opacity-0 transition-opacity duration-300 group-hover:opacity-100"
                      />
                    </div>
                  </Link>
                </motion.li>
              ))}
            </motion.ol>
          </div>
        </div>

        {/* Banner promosi (slider poster dinamis dari event_db) */}
        {promoBanners.length > 0 && <PromoBannerSlider slides={promoBanners} />}

        {/* Kategori cepat (dinamis dari event_db.categories) */}
        {quickCategories.length > 0 && (
          <div className="mt-12 grid grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-5 md:grid-cols-9">
            {quickCategories.map((c) => (
              <Link key={c.id} to={`/explore?category=${c.id}`} className="group flex flex-col items-center gap-2.5 text-center">
                <span className="relative grid h-12 w-12 place-items-center overflow-hidden rounded-2xl bg-brand-50 text-brand-700 shadow-sm transition-all duration-300 group-hover:-rotate-3 group-hover:scale-105 group-hover:bg-brand-600 group-hover:text-white group-hover:shadow-[0_10px_24px_rgba(13,84,198,0.28)]">
                  <span aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.42),transparent_55%)] opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
                  <c.icon className="relative h-5 w-5 transition-transform duration-500 group-hover:scale-110" />
                </span>
                <span className="text-[11px] leading-tight text-ink-700 transition-colors duration-300 group-hover:text-brand-600">{c.label}</span>
              </Link>
            ))}
          </div>
        )}

        {/* Farnovix Screen (dinamis dari event_db.storefront_assets) */}
        {screenMovies.length > 0 && (
          <Section
            icon="screen"
            title="Farnovix Screen"
            action={<span className="md:hidden"><SeeAll to="/explore" label={isEn ? 'See All' : 'Lihat Semua'} /></span>}
            className="mt-16"
          >
            <ScreenCarousel movies={screenMovies} isEn={isEn} />
          </Section>
        )}

        {/* Konser spesial */}
        <Section icon="concert" title={isEn ? 'Special Concerts For You' : 'Konser Spesial Untukmu'} className="mt-16">
          <div className="grid grid-cols-2 gap-x-3 gap-y-8 md:grid-cols-4 md:gap-x-7">
            {(concerts.length ? concerts : more).map((e) => <EventCard key={e.id} event={e} />)}
          </div>
        </Section>

        {/* Siap seru-seruan */}
        <Section icon="thingstodo" title={isEn ? 'Ready For Fun?' : 'Siap Seru-seruan?'} action={<SeeAll to="/explore" label={isEn ? 'See all' : 'Lihat semua'} />} className="mt-16">
          <div className="grid grid-cols-2 gap-x-3 gap-y-8 md:grid-cols-4 md:gap-x-7">
            {more.map((e) => <EventCard key={e.id} event={e} />)}
          </div>
        </Section>

        {/* Lagi hype */}
        <Section icon="hype" title={isEn ? 'Hype Today' : 'Lagi Hype Hari Ini'} className="mt-16">
          <div className="grid grid-cols-2 gap-x-3 gap-y-8 md:grid-cols-4 md:gap-x-7">
            {hype.map((e) => <EventCard key={e.id} event={e} />)}
          </div>
        </Section>

        {/* Jelajahi kota (dinamis dari event_db.storefront_assets) */}
        {featuredCities.length > 0 && (
          <Section icon="cities" title={isEn ? 'Explore Events in Your City' : 'Jelajahi Event di Kotamu'} action={<SeeAll to="/explore" label={isEn ? 'See All' : 'Lihat Semua'} />} className="mt-16">
            <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-pl-4 gap-4 overflow-x-auto px-4 pb-3 pt-5 md:-mx-8 md:scroll-pl-8 md:px-8 lg:mx-0 lg:grid lg:grid-cols-5 lg:overflow-visible lg:px-0 lg:py-4">
              {featuredCities.map((c) => (
                <div key={c.id} className="relative isolate w-[76%] max-w-[260px] shrink-0 snap-start sm:w-[240px] lg:w-auto lg:max-w-none">
                <div
                  aria-hidden
                  className="absolute -bottom-1 left-1/2 -z-10 h-4 w-[90%] -translate-x-1/2 rounded-[12px]"
                  style={{ background: c.bar }}
                />
                <Link
                  to={`/explore?city=${encodeURIComponent(c.query)}`}
                  className="group relative flex h-28 items-center justify-between rounded-xl border border-slate-200/90 bg-white p-4 transition-all duration-300 hover:border-brand-500 hover:shadow-md"
                >
                  <div className="flex h-full flex-col justify-between pr-24">
                    <h3 className="line-clamp-2 text-[15px] font-bold leading-snug text-ink-900 transition-colors group-hover:text-brand-600 md:text-[17px]">
                      {c.name}
                    </h3>
                    <ArrowUpRight className="h-5 w-5 text-brand-600 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                  </div>
                  <div className="pointer-events-none absolute bottom-0 right-0 h-32 w-28">
                    <div className="relative flex h-full w-full items-end justify-end overflow-hidden rounded-br-xl transition-all duration-300 group-hover:scale-105 group-hover:-rotate-3 group-hover:drop-shadow-[0_10px_24px_rgba(37,99,235,0.22)]">
                      <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.42),transparent_55%)] opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
                      <img
                        src={c.image}
                        alt={c.name}
                        loading="lazy"
                        className="h-full w-full object-contain object-bottom transition-transform duration-500 group-hover:scale-110"
                      />
                    </div>
                  </div>
                </Link>
              </div>
              ))}
            </div>
          </Section>
        )}

        {/* Ajakan organizer + animasi scroll-linked maskot menarik banner ke atas */}
        <OrganizerCtaBanner />

      </div>
    </div>
  );
}

/** CTA Banner Organizer dengan animasi scroll-linked: maskot muncul & menarik banner ke atas secara halus. */
function OrganizerCtaBanner() {
  const { tr } = useI18n();
  const sectionRef = useRef<HTMLDivElement>(null);

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start 95%', 'center 60%'],
  });

  // Spring lembut tanpa patah-patah (pure GPU transform, zero React re-renders)
  const smooth = useSpring(scrollYProgress, {
    stiffness: 110,
    damping: 22,
    mass: 0.7,
  });

  // Banner biru ikut tertarik naik ke posisi istirahat (tanpa scale agar SVG selalu tajam 100%)
  const bannerY = useTransform(smooth, [0, 1], [54, 0]);

  // Mobile: maskot mengintip duluan, lalu sedikit menghentak naik saat menarik banner
  const mobileMascotY = useTransform(smooth, [0, 0.55, 1], [78, -6, 0]);
  const mobileMascotRotate = useTransform(smooth, [0, 0.65, 1], [4, -3, 0]);

  // Desktop: maskot menarik tepi atas banner dengan sedikit ayunan keren
  const desktopMascotY = useTransform(smooth, [0, 0.6, 1], [32, -8, 0]);
  const desktopMascotRotate = useTransform(smooth, [0, 0.6, 1], [-6, 2, 0]);

  return (
    <div ref={sectionRef} className="relative mt-40 md:mt-32 lg:mt-36">
      {/* Mobile Mascot Layer 1 (z-0): kepala & tubuh muncul di BELAKANG lalu menarik banner ke atas */}
      <motion.img
        src="/icons/cta-mascot-mobile-back.svg?v=2"
        alt=""
        aria-hidden="true"
        style={{ y: mobileMascotY, rotate: mobileMascotRotate }}
        className="pointer-events-none absolute -top-[96px] right-4 z-0 w-[184px] select-none md:hidden"
      />

      {/* Blue Patterned Banner Card — tertarik naik bersamaan oleh maskot */}
      <motion.div
        style={{
          y: bannerY,
          backgroundImage: `${CTA_GEOMETRIC_PATTERN}, linear-gradient(90deg, #1D4ED8 0%, #1E3A8A 100%)`,
          backgroundSize: '76px 76px, 100% 100%',
        }}
        className="relative z-10 rounded-3xl p-8 text-white shadow-soft md:p-12"
      >
        {/* Decorative soft radial glow clipped cleanly inside banner */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl" aria-hidden="true">
          <div className="absolute -right-12 -top-16 h-60 w-60 rounded-full bg-sky-400/15 blur-3xl" />
          <div className="absolute bottom-0 left-1/2 h-40 w-72 -translate-x-1/2 rounded-full bg-brand-400/15 blur-2xl" />
        </div>

        <div className="relative z-10 flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="max-w-lg lg:max-w-xl">
            <h2 className="text-2xl font-bold tracking-tightest md:text-3xl">
              {tr('Hosting an event? Sell your tickets on Farnovix.', 'Punya event? Jual tiketmu di Farnovix.')}
            </h2>
            <p className="mt-2.5 text-sm text-brand-100 md:mt-3 md:text-base">
              {tr(
                'Create your event in minutes, set up ticket tiers, track real-time sales, and manage check-in staff.',
                'Buat event dalam beberapa langkah, atur kategori tiket, pantau penjualan, dan kelola staf check-in.',
              )}
            </p>
          </div>

          <Link
            to="/organizer/create-event"
            className="relative z-20 inline-flex shrink-0 items-center gap-2 self-start rounded-full bg-white px-6 py-3 text-sm font-semibold text-brand-800 shadow-md transition hover:bg-brand-50 md:self-center"
          >
            {tr('Create event now', 'Buat event sekarang')} <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>

        {/* Desktop Mascot: menarik & memegang tepi atas banner */}
        <motion.img
          src="/icons/cta-mascot-farnovix.svg?v=2"
          alt=""
          aria-hidden="true"
          style={{ y: desktopMascotY, rotate: desktopMascotRotate }}
          className="pointer-events-none absolute -top-10 right-4 z-10 hidden w-[210px] select-none md:block md:right-[215px] lg:-top-11 lg:right-[255px] lg:w-[250px]"
        />
      </motion.div>

      {/* Mobile Mascot Layer 2 (z-20): KEDUA tangan putih menempel persis mengikuti pergerakan bannerY */}
      <motion.img
        src="/icons/cta-mascot-mobile-hands.svg?v=2"
        alt=""
        aria-hidden="true"
        style={{ y: bannerY }}
        className="pointer-events-none absolute -top-[88px] right-4 z-20 w-[184px] select-none md:hidden"
      />
    </div>
  );
}

function soldRatio(e: EventItem) {
  const q = totalQuota(e);
  return q ? 1 - remainingQuota(e) / q : 0;
}

function Section({ icon, title, action, className = '', children }: { icon: SectionIconName; title: string; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={className}>
      <div className="mb-4 flex items-center justify-between gap-3 md:mb-6 md:gap-4">
        <h2 className="flex items-center gap-2 text-[17px] font-semibold tracking-tightest text-ink-900 md:gap-2.5 md:text-[22px]">
          <AnimatedSectionIcon name={icon} />
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function SeeAll({ to, label = 'Lihat semua' }: { to: string; label?: string }) {
  return (
    <Link to={to} className="flex shrink-0 items-center gap-0.5 text-xs font-medium text-brand-600 transition hover:text-brand-700 md:gap-1 md:text-sm">
      {label} <ChevronRight className="h-3.5 w-3.5 md:h-4 md:w-4" />
    </Link>
  );
}

function DateBlock({ iso }: { iso: string }) {
  const { isEn } = useI18n();
  const locale = isEn ? 'en-US' : 'id-ID';
  const d = new Date(`${iso}T00:00:00+07:00`);
  const month = d.toLocaleDateString(locale, { month: 'short', timeZone: 'Asia/Jakarta' }).replace('.', '').toUpperCase();
  const day = d.toLocaleDateString(locale, { day: 'numeric', timeZone: 'Asia/Jakarta' });
  const weekday = d.toLocaleDateString(locale, { weekday: 'short', timeZone: 'Asia/Jakarta' }).replace('.', '').toUpperCase();
  return (
    <div className="relative z-10 flex w-14 shrink-0 flex-col items-center rounded-lg bg-white py-1.5 text-center ring-1 ring-black/[0.06] transition-all duration-300 group-hover:ring-brand-300 group-hover:shadow-sm">
      <span className="text-[10px] font-semibold text-ink-500">{month}</span>
      <span className="text-xl font-bold leading-tight text-ink-900">{day}</span>
      <span className="text-[10px] text-ink-500">{weekday}</span>
    </div>
  );
}

function TrendingCard({ event }: { event: EventItem }) {
  const hot = soldRatio(event) >= 0.5;
  const { tr, formatPrice } = useI18n();
  return (
    <motion.article className="h-full">
      <Link
        to={`/event/${event.slug}`}
        className="group block transition-transform duration-300 ease-out hover:-translate-y-1"
      >
        <div
          className="relative aspect-[9/4] overflow-hidden rounded-xl shadow-[0_4px_14px_rgba(16,32,65,0.1)] transition-[transform,box-shadow] duration-300 ease-out group-hover:shadow-[0_18px_30px_-18px_rgba(0,73,204,0.65)]"
          style={{ background: `linear-gradient(135deg, ${event.posterFrom}, ${event.posterTo})` }}
        >
          {event.posterImage ? (
            <img
              src={event.posterImage}
              alt={event.title}
              loading="lazy"
              className="h-full w-full object-cover transition-[transform,filter] duration-500 ease-out group-hover:scale-[1.06] group-hover:brightness-[1.04] group-hover:saturate-[1.08]"
            />
          ) : (
            <>
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_80%_10%,rgba(255,255,255,.2),transparent_50%)] transition-transform duration-700 group-hover:scale-105" />
              <div className="absolute inset-x-5 bottom-4 text-white">
                <p className="line-clamp-2 text-2xl font-bold leading-tight tracking-tightest">{event.title}</p>
              </div>
            </>
          )}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 -translate-x-full rounded-xl bg-[linear-gradient(115deg,rgba(255,255,255,0)_30%,rgba(255,255,255,0.28)_50%,rgba(255,255,255,0)_72%)] opacity-0 transition-[transform,opacity] duration-500 ease-out group-hover:translate-x-full group-hover:opacity-100"
          />
        </div>
        <p className="mt-2.5 text-sm font-semibold text-ink-900 transition-colors duration-300 group-hover:text-brand-600 md:mt-3 md:text-base">{event.title}</p>
        <div className="mt-1 flex items-center justify-between text-xs md:mt-1.5 md:text-[13px]">
          {hot ? (
            <span className="flex items-center gap-1.5 font-medium text-amber-600 transition-transform duration-300 group-hover:-translate-y-0.5"><Flame className="h-3.5 w-3.5" /> {tr('Selling fast!', 'Laku keras!')}</span>
          ) : (
            <span className="text-ink-500">{event.city}</span>
          )}
          <span className="font-semibold text-ink-900">{formatPrice(minPrice(event))}</span>
        </div>
      </Link>
    </motion.article>
  );
}
