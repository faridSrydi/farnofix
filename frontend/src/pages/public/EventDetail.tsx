import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BadgeCheck, CalendarDays, Check, ChevronLeft, ChevronRight, ChevronUp, Clock, Copy, ExternalLink,
  LayoutGrid, MapPin, Minus, Plus, ShieldCheck, Ticket, Users, X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../lib/i18n';
import type { EventItem } from '../../types';
import { activeTickets, formatNumber, minPrice, ticketStatus, totalSold } from '../../utils';
import { Badge, Button, EmptyState } from '../../components/ui/primitives';
import { EventCard } from '../../components/common/EventCard';
import { AnimatedDetailIcon, AnimatedSectionIcon } from '../../components/home/AnimatedSectionIcon';
import { EventDetailSkeleton } from '../../components/ui/Skeleton';

type DetailTab = 'description' | 'tickets' | 'gallery' | 'terms';

export default function EventDetail() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const events = useAppStore((s) => s.events);
  const categories = useAppStore((s) => s.categories);
  const organizers = useAppStore((s) => s.organizers);
  const notify = useAppStore((s) => s.notify);
  const { tr, categoryLabel, formatDate, formatPrice } = useI18n();

  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<DetailTab>('description');
  const [selectedTicketId, setSelectedTicketId] = useState<string>('');
  const [qty, setQty] = useState<number>(1);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [ticketsOpen, setTicketsOpen] = useState(true);
  const [heroScrolled, setHeroScrolled] = useState(false);
  const desktopHeroRef = useRef<HTMLElement | null>(null);

  const event = events.find((e) => e.slug === slug);

  useEffect(() => {
    setLoading(true);
    setActiveTab('description');
    setQty(1);
    setLightboxIdx(null);
    setTicketsOpen(true);
    setHeroScrolled(false);
    const t = window.setTimeout(() => setLoading(false), 360);
    return () => window.clearTimeout(t);
  }, [slug]);

  useEffect(() => {
    if (loading || !event) return;
    const heroEl = desktopHeroRef.current;
    if (!heroEl) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setHeroScrolled(!entry.isIntersecting);
      },
      { rootMargin: '-68px 0px 0px 0px', threshold: 0 },
    );
    observer.observe(heroEl);
    return () => observer.disconnect();
  }, [loading, event]);

  useEffect(() => {
    if (loading || !event) return;
    const sectionIds: DetailTab[] = ['description', 'tickets', 'gallery', 'terms'];
    const onScroll = () => {
      const offset = 165;
      let current: DetailTab = 'description';
      for (const id of sectionIds) {
        const el = document.getElementById(`section-${id}`);
        if (el && el.getBoundingClientRect().top <= offset) {
          current = id;
        }
      }
      setActiveTab(current);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [loading, event]);

  useEffect(() => {
    if (!event) return;
    const sellable = activeTickets(event).filter((t) => t.quota > t.sold);
    setSelectedTicketId(sellable[0]?.id ?? event.tickets[0]?.id ?? '');
    setQty(1);
  }, [event]);

  const galleryImages = useMemo(() => {
    if (!event) return [];
    const seen = new Set<string>();
    const out: { url: string; caption: string }[] = [];
    const push = (url: string | undefined, caption: string) => {
      if (!url || seen.has(url)) return;
      seen.add(url);
      out.push({ url, caption });
    };
    // 100% per-event gallery from PostgreSQL event_db.events.gallery_images
    if (event.galleryImages && event.galleryImages.length > 0) {
      event.galleryImages.forEach((img, idx) => {
        push(img.url, img.caption || `${event.title} — ${tr(`Photo ${idx + 1}`, `Foto ${idx + 1}`)}`);
      });
    } else {
      // Fallback only to this event's own official banner & poster (never other unrelated events)
      push(event.bannerImage, `${event.title} — ${tr('Main Banner', 'Banner Utama')}`);
      push(event.posterImage, `${event.title} — ${tr('Official Poster', 'Poster Resmi')}`);
    }
    return out;
  }, [event, tr]);

  const recommendedEvents = useMemo(() => {
    if (!event) return [];
    const pool = events.filter((e) => e.id !== event.id && e.status !== 'draft');
    const scored = [...pool].sort((a, b) => {
      const score = (e: EventItem) =>
        (e.category === event.category ? 3 : 0) +
        (e.city === event.city ? 2 : 0) +
        (e.featured ? 1 : 0);
      const diff = score(b) - score(a);
      return diff !== 0 ? diff : totalSold(b) - totalSold(a);
    });
    return scored.slice(0, 4);
  }, [event, events]);

  if (loading) return <EventDetailSkeleton />;

  if (!event || event.status === 'draft') {
    return (
      <div className="container-x py-20">
        <EmptyState
          icon={Ticket}
          title={tr('Event not found', 'Event tidak ditemukan')}
          text={tr('This event may have been removed or the link is invalid.', 'Event mungkin sudah dihapus atau tautannya tidak valid.')}
          action={<Link to="/explore"><Button variant="outline">{tr('Back to Explore', 'Kembali ke Explore')}</Button></Link>}
        />
      </div>
    );
  }

  const organizer = organizers.find((o) => o.id === event.organizerId);
  const rawLabel = categories.find((c) => c.id === event.category)?.label ?? event.category;
  const label = categoryLabel(event.category, rawLabel);
  const status = ticketStatus(event);
  const lowestPrice = minPrice(event);
  const finished = event.status === 'completed';

  const selectedTicket = event.tickets.find((t) => t.id === selectedTicketId);
  const selectedRemaining = selectedTicket ? Math.max(selectedTicket.quota - selectedTicket.sold, 0) : 0;
  const maxQty = Math.max(1, Math.min(10, selectedRemaining));
  const canBuySelected = !!selectedTicket && selectedTicket.active && selectedRemaining > 0 && !finished;
  const totalAmount = (selectedTicket?.price ?? 0) * qty;

  const tabs: { id: DetailTab; label: string }[] = [
    { id: 'description', label: tr('Description', 'Deskripsi') },
    { id: 'tickets', label: tr('Tickets', 'Tiket') },
    { id: 'gallery', label: tr('Gallery', 'Galeri') },
    { id: 'terms', label: tr('Terms & Conditions', 'Syarat & Ketentuan') },
  ];

  const scrollToSection = (tab: DetailTab) => {
    setActiveTab(tab);
    if (tab === 'tickets') setTicketsOpen(true);
    document.getElementById(`section-${tab}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCheckout = () => {
    if (!canBuySelected || !selectedTicket) {
      scrollToSection('tickets');
      return;
    }
    navigate(`/checkout?event=${event.slug}&ticket=${selectedTicket.id}&qty=${qty}`);
  };

  const handleShareCopy = () => {
    const url = window.location.href;
    void navigator.clipboard?.writeText(url);
    setCopied(true);
    notify('info', tr('Event link copied to clipboard.', 'Tautan event berhasil disalin.'));
    window.setTimeout(() => setCopied(false), 2000);
  };

  const mapsQuery = encodeURIComponent(`${event.venue}, ${event.address}, ${event.city}`);
  const shareUrl = typeof window !== 'undefined' ? window.location.href : '';
  const shareText = encodeURIComponent(`${event.title} — ${event.venue}, ${event.city}`);
  const encodedShareUrl = encodeURIComponent(shareUrl);
  const dateLine =
    event.endDate !== event.startDate
      ? `${formatDate(event.startDate, { day: 'numeric', month: 'short' })} – ${formatDate(event.endDate)}, ${event.time}`
      : `${formatDate(event.startDate)}, ${event.time}`;
  const heroImage = event.bannerImage || event.posterImage;

  return (
    <div className="bg-white pb-28 lg:pb-16">
      {/* ================= MOBILE TOP HERO (Full-bleed tanpa card & tanpa blur) ================= */}
      <section className="bg-white lg:hidden">
        {/* Full-bleed edge-to-edge sharp banner */}
        <button
          type="button"
          onClick={() => galleryImages.length > 0 && setLightboxIdx(0)}
          className="relative block aspect-[16/9] w-full overflow-hidden"
          style={{ background: `linear-gradient(135deg, ${event.posterFrom}, ${event.posterTo})` }}
          aria-label={tr('View full banner', 'Lihat banner penuh')}
        >
          {heroImage && (
            <img
              src={heroImage}
              alt={event.title}
              className="h-full w-full object-cover"
            />
          )}
        </button>

        {/* Price + Buy Tickets Row */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5">
          <div className="min-w-0">
            <p className="text-xs text-slate-400">
              {canBuySelected && selectedTicket && qty > 1
                ? `${selectedTicket.name} × ${qty}`
                : tr('Starting from', 'Harga mulai dari')}
            </p>
            <p className="mt-0.5 truncate text-lg font-extrabold text-slate-900">
              {canBuySelected && selectedTicket && qty > 1
                ? formatPrice(totalAmount)
                : formatPrice(lowestPrice)}
            </p>
          </div>
          <button
            type="button"
            disabled={status === 'Habis' || status === 'Selesai'}
            onClick={handleCheckout}
            className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl bg-[#0049CC] px-6 text-sm font-bold text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {status === 'Habis'
              ? tr('Sold Out', 'Habis')
              : status === 'Selesai'
                ? tr('Ended', 'Selesai')
                : tr('Buy Tickets', 'Beli Tiket')}
          </button>
        </div>

        {/* Event Title, 3 Icon Rows & Hosted By */}
        <div className="border-b border-slate-100 px-4 py-5">
          <h1 className="text-[20px] font-extrabold leading-snug tracking-tight text-[#11224E]">
            {event.title}
          </h1>

          <div className="mt-3.5 space-y-2.5 text-sm text-slate-600">
            <p className="flex items-start gap-2.5">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#11224E]" />
              <span>{event.venue}, {event.city}</span>
            </p>
            <p className="flex items-start gap-2.5">
              <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-[#11224E]" />
              <span>{dateLine}</span>
            </p>
            <p className="flex items-start gap-2.5">
              <LayoutGrid className="mt-0.5 h-4 w-4 shrink-0 text-[#11224E]" />
              <span>
                {label}
                {event.featured ? ` • ${tr('Featured', 'Pilihan')}` : ''}
                {' • '}
                {event.city}
              </span>
            </p>
          </div>

          {organizer && (
            <Link
              to={`/organizers/${organizer.slug || organizer.id}`}
              className="mt-5 flex items-center gap-3 pt-1 transition hover:opacity-85"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-brand-700 text-xs font-bold text-white">
                {organizer.logoUrl ? (
                  <img src={organizer.logoUrl} alt={organizer.name} className="h-full w-full bg-white object-contain p-0.5" />
                ) : (
                  organizer.name.slice(0, 2).toUpperCase()
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-slate-400">{tr('Hosted by', 'Diselenggarakan oleh')}</p>
                <p className="mt-0.5 flex items-center gap-1 truncate text-sm font-bold text-slate-900">
                  <span className="truncate">{organizer.name}</span>
                  {organizer.verified && <BadgeCheck className="h-4 w-4 shrink-0 text-brand-600" />}
                </p>
              </div>
            </Link>
          )}
        </div>

        {/* Share Event Circular Buttons */}
        <div className="px-4 py-4">
          <p className="text-sm font-bold text-slate-900">{tr('Share Event', 'Bagikan Event')}</p>
          <div className="mt-2.5 flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleShareCopy}
              aria-label={tr('Copy link', 'Salin tautan')}
              className="grid h-9 w-9 place-items-center rounded-full border border-slate-200 bg-white text-brand-600 transition active:scale-95"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            </button>
            <a
              href={`https://wa.me/?text=${shareText}%20${encodedShareUrl}`}
              target="_blank"
              rel="noreferrer"
              aria-label="Share on WhatsApp"
              className="grid h-9 w-9 place-items-center rounded-full bg-[#25D366] text-white transition active:scale-95"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                <path d="M20.52 3.48A11.82 11.82 0 0012.06 0C5.5 0 .16 5.34.16 11.9c0 2.1.55 4.14 1.6 5.95L0 24l6.33-1.66a11.86 11.86 0 005.73 1.46h.01c6.56 0 11.9-5.34 11.9-11.9 0-3.18-1.24-6.17-3.45-8.42zm-8.46 18.3h-.01a9.87 9.87 0 01-5.04-1.38l-.36-.21-3.76.98 1-3.66-.24-.38a9.84 9.84 0 01-1.52-5.23c0-5.45 4.44-9.89 9.9-9.89 2.64 0 5.12 1.03 6.99 2.9a9.82 9.82 0 012.9 6.99c0 5.45-4.44 9.88-9.86 9.88zm5.42-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35z" />
              </svg>
            </a>
            <a
              href={`https://www.facebook.com/sharer/sharer.php?u=${encodedShareUrl}`}
              target="_blank"
              rel="noreferrer"
              aria-label="Share on Facebook"
              className="grid h-9 w-9 place-items-center rounded-full bg-[#1877F2] text-white transition active:scale-95"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                <path d="M22.675 0h-21.35C.597 0 0 .597 0 1.326v21.348C0 23.403.597 24 1.326 24H12.82v-9.294H9.692v-3.622h3.128V8.413c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.099 2.795.143v3.24l-1.918.001c-1.504 0-1.795.715-1.795 1.763v2.313h3.587l-.467 3.622h-3.12V24h6.116C23.403 24 24 23.403 24 22.674V1.326C24 .597 23.403 0 22.675 0z" />
              </svg>
            </a>
            <a
              href={`https://twitter.com/intent/tweet?text=${shareText}&url=${encodedShareUrl}`}
              target="_blank"
              rel="noreferrer"
              aria-label="Share on X"
              className="grid h-9 w-9 place-items-center rounded-full bg-slate-950 text-white transition active:scale-95"
            >
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden="true">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
            </a>
          </div>
        </div>
      </section>

      {/* ================= DESKTOP HERO: Full-Width Blurred Hero (exact same banner image) + Right Banner ================= */}
      <section
        ref={desktopHeroRef}
        className="relative hidden overflow-hidden bg-neutral-950 text-white lg:block"
        style={
          heroImage
            ? undefined
            : { background: `linear-gradient(135deg, ${event.posterFrom}, ${event.posterTo})` }
        }
      >
        {heroImage && (
          <img
            src={heroImage}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-100 blur-2xl"
          />
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/55 via-black/35 to-black/20" />

        <div className="relative mx-auto w-full max-w-[1220px] px-4 pt-12 md:px-8">
          <div className="grid items-end gap-10 lg:grid-cols-[1fr_400px]">
            {/* Left: Event Title & 3 Metadata Rows */}
            <div className="min-w-0 pb-12 pt-2">
              <div className="mb-3 flex items-center gap-1.5 overflow-x-auto text-xs font-medium text-white/75 no-scrollbar">
                <Link to="/" className="shrink-0 transition hover:text-white">{tr('Home', 'Beranda')}</Link>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-white/45" />
                <Link to={`/explore?category=${encodeURIComponent(event.category)}`} className="shrink-0 transition hover:text-white">
                  {label}
                </Link>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-white/45" />
                <span className="truncate text-white">{event.title}</span>
              </div>

              <h1 className="text-3xl font-extrabold leading-tight tracking-tight xl:text-[32px]">
                {event.title}
              </h1>

              <div className="mt-4 flex flex-col gap-2.5 text-sm text-white/95">
                <span className="flex items-center gap-2.5">
                  <MapPin className="h-4 w-4 shrink-0 text-white/85" />
                  <span>{event.venue}, {event.city}</span>
                </span>
                <span className="flex items-center gap-2.5">
                  <CalendarDays className="h-4 w-4 shrink-0 text-white/85" />
                  <span>{dateLine}</span>
                </span>
                <span className="flex items-center gap-2.5">
                  <LayoutGrid className="h-4 w-4 shrink-0 text-white/85" />
                  <span>
                    {label}
                    {event.featured ? ` • ${tr('Featured', 'Pilihan')}` : ''}
                    {' • '}
                    {event.city}
                  </span>
                </span>
              </div>
            </div>

            {/* Right: Crisp Unblurred Banner (400px wide, rounded-t-2xl flush with bottom of hero, seamlessly joining white card below) */}
            <div className="self-end">
              <button
                type="button"
                onClick={() => galleryImages.length > 0 && setLightboxIdx(0)}
                className="group relative block h-[250px] w-full overflow-hidden rounded-t-2xl shadow-[0_-4px_30px_-8px_rgba(0,0,0,0.45)] ring-1 ring-white/20"
                style={{ background: `linear-gradient(135deg, ${event.posterFrom}, ${event.posterTo})` }}
                aria-label={tr('View full banner', 'Lihat banner penuh')}
              >
                {heroImage && (
                  <img
                    src={heroImage}
                    alt={event.title}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                )}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Main 2-Column Content (Tabs: Description, Tickets, Gallery, Terms + Connected 400px Right Sidebar) */}
      <div className="mx-auto w-full max-w-[1220px] px-4 pt-3 md:px-8 lg:pt-0">
        <div className="grid gap-8 lg:grid-cols-[1fr_400px] lg:gap-10">
          {/* ================= LEFT COLUMN ================= */}
          <div className="min-w-0">
            {/* Sticky Section Tabs Bar (aligned flush with header + right Buy Tickets bar at top-[68px]) */}
            <div className="sticky top-16 z-20 -mx-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur md:top-[68px] md:mx-0 md:px-0 lg:flex lg:h-[72px] lg:items-stretch">
              <div className="no-scrollbar flex gap-6 overflow-x-auto" role="tablist">
                {tabs.map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => scrollToSection(tab.id)}
                      className={`relative shrink-0 py-3.5 text-sm font-bold transition lg:flex lg:items-center lg:py-0 ${
                        active ? 'text-brand-600' : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                      {active && (
                        <span className="absolute inset-x-0 bottom-0 h-[3px] rounded-t-full bg-brand-600" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* -------- SECTION 1: DESCRIPTION -------- */}
            <section id="section-description" className="scroll-mt-[148px] border-b border-slate-100 py-7">
              <h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-900 sm:gap-2.5 sm:text-xl">
                <AnimatedDetailIcon name="description" />
                <span>{tr('Event Description', 'Deskripsi Event')}</span>
              </h2>
              <div className="mt-4 space-y-3.5 text-sm leading-relaxed text-slate-600 sm:text-[15px]">
                <p>{event.description}</p>
                <p>
                  {tr(
                    `Hosted by ${organizer?.name ?? 'an official Farnovix partner'} at ${event.venue}, ${event.city}. Doors open on schedule—please prepare your Farnovix QR E-Ticket before arriving at the entrance gate.`,
                    `Diselenggarakan oleh ${organizer?.name ?? 'partner resmi Farnovix'} di ${event.venue}, ${event.city}. Pastikan kamu datang tepat waktu dan menyiapkan QR E-Ticket Farnovix sebelum memasuki area gate check-in.`,
                  )}
                </p>
              </div>

              <div className="mt-6 grid gap-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 sm:grid-cols-2 sm:p-5">
                <div className="space-y-1.5 text-sm">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    {tr('Venue & Location', 'Lokasi Venue')}
                  </p>
                  <p className="font-bold text-slate-900">{event.venue}</p>
                  <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">{event.address}</p>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${mapsQuery}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-flex items-center gap-1.5 text-xs font-bold text-brand-600 hover:underline"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    <span>{tr('Open in Google Maps', 'Buka di Google Maps')}</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <div className="space-y-2 border-t border-slate-200/80 pt-3 text-sm sm:border-l sm:border-t-0 sm:pl-5 sm:pt-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    {tr('Event Highlights', 'Info Singkat')}
                  </p>
                  <p className="flex items-center gap-2 text-xs text-slate-700 sm:text-sm">
                    <Users className="h-4 w-4 shrink-0 text-brand-600" />
                    <span>
                      {tr('Total capacity:', 'Kapasitas total:')}{' '}
                      <strong>{formatNumber(event.tickets.reduce((s, t) => s + t.quota, 0))}</strong>{' '}
                      {tr('tickets', 'tiket')}
                    </span>
                  </p>
                  <p className="flex items-center gap-2 text-xs text-slate-700 sm:text-sm">
                    <Ticket className="h-4 w-4 shrink-0 text-brand-600" />
                    <span>
                      <strong>{formatNumber(totalSold(event))}</strong> {tr('tickets sold so far', 'tiket sudah terjual')}
                    </span>
                  </p>
                  <p className="flex items-center gap-2 text-xs text-slate-700 sm:text-sm">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>{tr('Instant QR E-Ticket verification', 'E-Ticket QR instan & terverifikasi')}</span>
                  </p>
                </div>
              </div>

              {event.sponsors.length > 0 && (
                <div className="mt-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    {tr('Supported by', 'Didukung oleh')}
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {event.sponsors.map((s) => (
                      <span key={s} className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700">
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* -------- SECTION 2: TICKETS (Collapsible Accordion, default open, compact desktop rows) -------- */}
            <section id="section-tickets" className="scroll-mt-[148px] border-b border-slate-100 py-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-900 sm:gap-2.5 sm:text-xl">
                  <AnimatedDetailIcon name="tickets" />
                  <span>{tr('Select Tickets', 'Pilihan Tiket')}</span>
                </h2>
              </div>

              <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_-4px_rgba(15,23,42,0.06)]">
                {/* Accordion Header */}
                <button
                  type="button"
                  onClick={() => setTicketsOpen((v) => !v)}
                  aria-expanded={ticketsOpen}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition hover:bg-slate-50/70"
                >
                  <div className="min-w-0">
                    <p className="text-[15px] font-extrabold text-slate-900 sm:text-base">
                      Farnovix Platform
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 sm:text-[13px]">
                      {event.tickets.length} {tr('ticket categories', 'kategori tiket')} -{' '}
                      {tr('Starting from', 'Harga mulai dari')} {formatPrice(lowestPrice)}
                    </p>
                  </div>
                  <ChevronUp
                    className={`h-5 w-5 shrink-0 text-brand-600 transition-transform duration-200 ${
                      ticketsOpen ? 'rotate-0' : 'rotate-180'
                    }`}
                  />
                </button>

                {/* Accordion Body */}
                <div
                  className={`grid transition-[grid-template-rows,opacity] duration-250 ease-out ${
                    ticketsOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="divide-y divide-slate-100 border-t border-slate-100">
                      {event.tickets.map((t) => {
                        const left = Math.max(t.quota - t.sold, 0);
                        const disabled = !t.active || left === 0 || finished;
                        const isSel = selectedTicketId === t.id;
                        const almostOut = !disabled && left <= Math.max(10, Math.round(t.quota * 0.15));

                        return (
                          <div
                            key={t.id}
                            onClick={() => {
                              if (!disabled && !isSel) {
                                setSelectedTicketId(t.id);
                                setQty(1);
                              }
                            }}
                            className={`relative px-4 py-3.5 transition lg:px-5 lg:py-3 ${
                              disabled
                                ? 'cursor-not-allowed bg-slate-50/70 opacity-65'
                                : isSel
                                  ? 'cursor-pointer bg-[#F4F8FF]/80'
                                  : 'cursor-pointer bg-white hover:bg-slate-50/70'
                            }`}
                          >
                            {isSel && !disabled && (
                              <span
                                aria-hidden="true"
                                className="absolute inset-y-0 left-0 w-[3px] bg-brand-600"
                              />
                            )}

                            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:gap-4">
                              {/* Price (Left column on desktop like Loket) */}
                              <div className="flex items-center justify-between gap-2 lg:w-[126px] lg:shrink-0 lg:block">
                                <p className="text-[15px] font-extrabold text-slate-900">
                                  {formatPrice(t.price)}
                                </p>
                                {/* Mobile status badge */}
                                <div className="lg:hidden">
                                  {disabled ? (
                                    <Badge tone="slate">{finished ? tr('Ended', 'Selesai') : tr('Sold Out', 'Habis')}</Badge>
                                  ) : almostOut ? (
                                    <Badge tone="amber">{tr(`Only ${formatNumber(left)} left`, `Sisa ${formatNumber(left)}`)}</Badge>
                                  ) : (
                                    <Badge tone="green">{tr('Available', 'Tersedia')}</Badge>
                                  )}
                                </div>
                              </div>

                              {/* Ticket Name, Sale End & Compact Perks */}
                              <div className="min-w-0 flex-1">
                                <h3 className="text-sm font-bold text-slate-900 lg:text-[15px]">{t.name}</h3>
                                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-400">
                                  <Clock className="h-3 w-3 shrink-0 text-slate-400" />
                                  <span>
                                    {tr('Sales end', 'Penjualan berakhir')} {formatDate(t.saleEnd)}
                                  </span>
                                  {!disabled && (
                                    <span className="hidden text-slate-300 sm:inline">•</span>
                                  )}
                                  {!disabled && (
                                    <span className="hidden text-slate-500 sm:inline">
                                      {formatNumber(left)} {tr('left', 'tersisa')}
                                    </span>
                                  )}
                                </p>
                                {t.perks.length > 0 && (
                                  <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                                    {t.perks.map((perk) => (
                                      <li key={perk} className="flex items-center gap-1">
                                        <Check className="h-3 w-3 shrink-0 text-brand-600" />
                                        <span>{perk}</span>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>

                              {/* Right: Status Badge (desktop) + Compact Select / Qty Control */}
                              <div className="flex items-center justify-end gap-2.5 lg:shrink-0">
                                <div className="hidden lg:block">
                                  {disabled ? (
                                    <Badge tone="slate">{finished ? tr('Ended', 'Selesai') : tr('Sold Out', 'Habis')}</Badge>
                                  ) : almostOut ? (
                                    <Badge tone="amber">{tr(`Only ${formatNumber(left)} left`, `Sisa ${formatNumber(left)}`)}</Badge>
                                  ) : (
                                    <Badge tone="green">{tr('Available', 'Tersedia')}</Badge>
                                  )}
                                </div>

                                {disabled ? null : isSel ? (
                                  <div
                                    className="flex items-center gap-1.5"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => setQty((q) => Math.max(1, q - 1))}
                                      disabled={qty <= 1}
                                      aria-label={tr('Decrease quantity', 'Kurangi jumlah')}
                                      className="grid h-8 w-8 place-items-center rounded-lg border border-brand-200 bg-white text-brand-700 transition hover:bg-brand-50 disabled:opacity-40"
                                    >
                                      <Minus className="h-3.5 w-3.5" />
                                    </button>
                                    <span className="w-6 text-center text-sm font-extrabold text-slate-900" aria-live="polite">
                                      {qty}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => setQty((q) => Math.min(maxQty, q + 1))}
                                      disabled={qty >= maxQty}
                                      aria-label={tr('Increase quantity', 'Tambah jumlah')}
                                      className="grid h-8 w-8 place-items-center rounded-lg border border-brand-600 bg-brand-600 text-white transition hover:bg-brand-700 disabled:opacity-40"
                                    >
                                      <Plus className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedTicketId(t.id);
                                      setQty(1);
                                    }}
                                    className="rounded-lg border border-brand-600 bg-white px-3.5 py-1.5 text-xs font-bold text-brand-600 transition hover:bg-brand-600 hover:text-white"
                                  >
                                    {tr('Select', 'Pilih')}
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* -------- SECTION 3: GALLERY -------- */}
            <section id="section-gallery" className="scroll-mt-[148px] border-b border-slate-100 py-7">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-900 sm:gap-2.5 sm:text-xl">
                  <AnimatedDetailIcon name="gallery" />
                  <span>{tr('Event Gallery', 'Galeri Event')}</span>
                </h2>
                <span className="text-xs text-slate-500">
                  {galleryImages.length} {tr('photos', 'foto')}
                </span>
              </div>

              {galleryImages.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">
                  {tr('No gallery photos available for this event yet.', 'Belum ada foto galeri untuk event ini.')}
                </p>
              ) : (
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {galleryImages.map((img, i) => (
                    <button
                      key={img.url}
                      type="button"
                      onClick={() => setLightboxIdx(i)}
                      className={`group relative overflow-hidden rounded-xl bg-slate-100 text-left ring-1 ring-black/[0.06] ${
                        i === 0 ? 'col-span-2 aspect-[16/9] sm:col-span-2 sm:aspect-[2/1]' : 'aspect-[4/3]'
                      }`}
                    >
                      <img
                        src={img.url}
                        alt={img.caption}
                        loading="lazy"
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent p-2.5 opacity-0 transition group-hover:opacity-100">
                        <p className="truncate text-[11px] font-medium text-white">{img.caption}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* -------- SECTION 4: TERMS & CONDITIONS -------- */}
            <section id="section-terms" className="scroll-mt-[148px] py-7">
              <h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-900 sm:gap-2.5 sm:text-xl">
                <AnimatedDetailIcon name="terms" />
                <span>{tr('Terms & Conditions', 'Syarat & Ketentuan')}</span>
              </h2>
              <div className="mt-4 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-5">
                <ol className="list-decimal space-y-2.5 pl-5 text-sm leading-relaxed text-slate-600">
                  {event.terms.map((t, idx) => (
                    <li key={idx}>{t}</li>
                  ))}
                </ol>
              </div>
            </section>
          </div>

          {/* ================= RIGHT STICKY SIDEBAR (Desktop: sticks flush to header at top-[68px] alongside tabs) ================= */}
          <aside className="hidden lg:block lg:self-stretch">
            <div className="sticky top-[68px] z-20">
              {/* White card seamlessly continuing from the rounded-t-2xl banner above */}
              <div className="overflow-hidden rounded-b-2xl border-x border-b border-slate-200/80 bg-white shadow-[0_12px_30px_-10px_rgba(15,23,42,0.1)]">
                {/* Price + Buy Tickets Row (exact 72px height matching left tabs bar) */}
                <div className="flex h-[72px] items-center justify-between gap-3 border-b border-slate-100 bg-white px-5">
                  <div className="min-w-0">
                    <p className="truncate text-xs text-slate-400">
                      {canBuySelected && selectedTicket && qty > 1
                        ? `${selectedTicket.name} × ${qty}`
                        : tr('Starting from', 'Harga mulai dari')}
                    </p>
                    <p className="mt-0.5 truncate text-lg font-extrabold text-slate-900">
                      {canBuySelected && selectedTicket && qty > 1
                        ? formatPrice(totalAmount)
                        : formatPrice(lowestPrice)}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={status === 'Habis' || status === 'Selesai'}
                    onClick={handleCheckout}
                    className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl bg-[#0049CC] px-6 text-sm font-bold text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-300"
                  >
                    {status === 'Habis'
                      ? tr('Sold Out', 'Habis')
                      : status === 'Selesai'
                        ? tr('Ended', 'Selesai')
                        : tr('Buy Tickets', 'Beli Tiket')}
                  </button>
                </div>

                {/* Scrolled Event Summary (smoothly revealed once desktop hero scrolls past header) */}
                <div
                  className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
                    heroScrolled ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="border-b border-slate-100 px-5 pb-4 pt-4">
                      <h2 className="text-[17px] font-extrabold leading-snug tracking-tight text-[#11224E]">
                        {event.title}
                      </h2>
                      <div className="mt-3 space-y-2 text-[13px] text-slate-600">
                        <p className="flex items-start gap-2.5">
                          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#11224E]" />
                          <span>{event.venue}, {event.city}</span>
                        </p>
                        <p className="flex items-start gap-2.5">
                          <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-[#11224E]" />
                          <span>{dateLine}</span>
                        </p>
                        <p className="flex items-start gap-2.5">
                          <LayoutGrid className="mt-0.5 h-4 w-4 shrink-0 text-[#11224E]" />
                          <span>
                            {label}
                            {event.featured ? ` • ${tr('Featured', 'Pilihan')}` : ''}
                            {' • '}
                            {event.city}
                          </span>
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Organizer Row */}
                {organizer && (
                  <div className="px-5 py-4">
                    <Link
                      to={`/organizers/${organizer.slug || organizer.id}`}
                      className="group -m-1.5 flex items-center gap-3 rounded-xl p-1.5 transition hover:bg-slate-50"
                    >
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-brand-700 text-xs font-bold text-white">
                        {organizer.logoUrl ? (
                          <img src={organizer.logoUrl} alt={organizer.name} className="h-full w-full bg-white object-contain p-0.5" />
                        ) : (
                          organizer.name.slice(0, 2).toUpperCase()
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-slate-400">
                          {tr('Hosted by', 'Diselenggarakan oleh')}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 truncate text-sm font-bold text-slate-900 transition group-hover:text-brand-700">
                          <span className="truncate">{organizer.name}</span>
                          {organizer.verified && <BadgeCheck className="h-4 w-4 shrink-0 text-brand-600" />}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-brand-600" />
                    </Link>
                  </div>
                )}
              </div>

              {/* Share Event Circular Buttons below card */}
              <div className="mt-5 px-1">
                <p className="text-sm font-bold text-slate-900">{tr('Share Event', 'Bagikan Event')}</p>
                <div className="mt-2.5 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleShareCopy}
                    aria-label={tr('Copy link', 'Salin tautan')}
                    className="grid h-9 w-9 place-items-center rounded-full border border-slate-200 bg-white text-brand-600 transition hover:border-brand-300 hover:bg-brand-50 active:scale-95"
                  >
                    {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                  </button>
                  <a
                    href={`https://wa.me/?text=${shareText}%20${encodedShareUrl}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Share on WhatsApp"
                    className="grid h-9 w-9 place-items-center rounded-full bg-[#25D366] text-white transition hover:brightness-95 active:scale-95"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                      <path d="M20.52 3.48A11.82 11.82 0 0012.06 0C5.5 0 .16 5.34.16 11.9c0 2.1.55 4.14 1.6 5.95L0 24l6.33-1.66a11.86 11.86 0 005.73 1.46h.01c6.56 0 11.9-5.34 11.9-11.9 0-3.18-1.24-6.17-3.45-8.42zm-8.46 18.3h-.01a9.87 9.87 0 01-5.04-1.38l-.36-.21-3.76.98 1-3.66-.24-.38a9.84 9.84 0 01-1.52-5.23c0-5.45 4.44-9.89 9.9-9.89 2.64 0 5.12 1.03 6.99 2.9a9.82 9.82 0 012.9 6.99c0 5.45-4.44 9.88-9.86 9.88zm5.42-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35z" />
                    </svg>
                  </a>
                  <a
                    href={`https://www.facebook.com/sharer/sharer.php?u=${encodedShareUrl}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Share on Facebook"
                    className="grid h-9 w-9 place-items-center rounded-full bg-[#1877F2] text-white transition hover:brightness-95 active:scale-95"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                      <path d="M22.675 0h-21.35C.597 0 0 .597 0 1.326v21.348C0 23.403.597 24 1.326 24H12.82v-9.294H9.692v-3.622h3.128V8.413c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.099 2.795.143v3.24l-1.918.001c-1.504 0-1.795.715-1.795 1.763v2.313h3.587l-.467 3.622h-3.12V24h6.116C23.403 24 24 23.403 24 22.674V1.326C24 .597 23.403 0 22.675 0z" />
                    </svg>
                  </a>
                  <a
                    href={`https://twitter.com/intent/tweet?text=${shareText}&url=${encodedShareUrl}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Share on X"
                    className="grid h-9 w-9 place-items-center rounded-full bg-slate-950 text-white transition hover:brightness-95 active:scale-95"
                  >
                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden="true">
                      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                    </svg>
                  </a>
                </div>
              </div>
            </div>
          </aside>
        </div>

        {/* ================= RECOMMENDED EVENTS (Bottom Section) ================= */}
        {recommendedEvents.length > 0 && (
          <section className="mt-12 border-t border-slate-200/80 pt-10">
            <div className="mb-6 flex items-center justify-between gap-4">
              <div>
                <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-slate-900 sm:gap-2.5 sm:text-2xl">
                  <AnimatedSectionIcon name="featured" />
                  <span>{tr('Recommended Events', 'Rekomendasi Event')}</span>
                </h2>
                <p className="mt-1 text-xs text-slate-500 sm:text-sm">
                  {tr('More exciting events picked for you.', 'Event seru lainnya yang mungkin kamu suka.')}
                </p>
              </div>
              <Link
                to="/explore"
                className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-brand-600 transition hover:text-brand-700 sm:text-sm"
              >
                <span>{tr('View all', 'Lihat semua')}</span>
                <ChevronRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-x-3.5 gap-y-7 md:grid-cols-4 md:gap-x-6">
              {recommendedEvents.map((ev) => (
                <EventCard key={ev.id} event={ev} />
              ))}
            </div>
          </section>
        )}
      </div>

      {/* ================= STICKY MOBILE BOTTOM BUY BAR ================= */}
      <div
        className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-4 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-[0_-8px_24px_-12px_rgba(15,23,42,0.16)] backdrop-blur lg:hidden"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        <div className="min-w-0">
          <p className="truncate text-[11px] text-slate-500">
            {canBuySelected && selectedTicket
              ? `${selectedTicket.name} × ${qty}`
              : tr('Starting from', 'Mulai dari')}
          </p>
          <p className="text-base font-extrabold text-slate-900">
            {canBuySelected && selectedTicket ? formatPrice(totalAmount) : formatPrice(lowestPrice)}
          </p>
        </div>
        <button
          type="button"
          disabled={status === 'Habis' || status === 'Selesai'}
          onClick={handleCheckout}
          className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-brand-600 px-6 text-sm font-bold text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          <span>
            {status === 'Habis'
              ? tr('Sold Out', 'Tiket Habis')
              : status === 'Selesai'
                ? tr('Event Ended', 'Event Selesai')
                : tr('Buy Tickets', 'Beli Tiket')}
          </span>
        </button>
      </div>

      {/* ================= GALLERY LIGHTBOX MODAL ================= */}
      <AnimatePresence>
        {lightboxIdx !== null && galleryImages[lightboxIdx] && (
          <motion.div
            key="gallery-lightbox"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-sm"
            onClick={() => setLightboxIdx(null)}
          >
            <button
              type="button"
              onClick={() => setLightboxIdx(null)}
              aria-label={tr('Close gallery', 'Tutup galeri')}
              className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
            >
              <X className="h-5 w-5" />
            </button>

            {galleryImages.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLightboxIdx((i) => ((i ?? 0) - 1 + galleryImages.length) % galleryImages.length);
                  }}
                  aria-label={tr('Previous photo', 'Foto sebelumnya')}
                  className="absolute left-3 grid h-11 w-11 place-items-center rounded-full bg-white/15 text-white transition hover:bg-white/25 sm:left-6"
                >
                  <ChevronLeft className="h-6 w-6" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLightboxIdx((i) => ((i ?? 0) + 1) % galleryImages.length);
                  }}
                  aria-label={tr('Next photo', 'Foto berikutnya')}
                  className="absolute right-3 grid h-11 w-11 place-items-center rounded-full bg-white/15 text-white transition hover:bg-white/25 sm:right-6"
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
              </>
            )}

            <div className="max-w-4xl text-center" onClick={(e) => e.stopPropagation()}>
              <img
                src={galleryImages[lightboxIdx].url}
                alt={galleryImages[lightboxIdx].caption}
                className="max-h-[80vh] w-auto rounded-2xl object-contain shadow-2xl"
              />
              <p className="mt-3 text-xs font-medium text-white/85 sm:text-sm">
                {galleryImages[lightboxIdx].caption} ({lightboxIdx + 1}/{galleryImages.length})
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
