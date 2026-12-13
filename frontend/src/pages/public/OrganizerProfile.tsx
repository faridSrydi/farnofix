import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BadgeCheck, CalendarDays, ChevronLeft, ChevronRight, MapPin } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { api } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import type { EventItem, Organizer } from '../../types';
import { initials, minPrice, todayIso, totalSold } from '../../utils';
import { EventPoster } from '../../components/common/EventPoster';
import { Button, EmptyState } from '../../components/ui/primitives';

type TabMode = 'aktif' | 'lalu';
type SortMode = 'terdekat' | 'terjauh' | 'termurah' | 'termahal' | 'terpopuler';

/** Pola garis geometris biru navy untuk cover header halaman profil organizer. */
const COVER_PATTERN_SVG = encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="84" height="96" viewBox="0 0 84 96">
    <g fill="none" stroke="#3b5b96" stroke-opacity="0.45" stroke-width="1.2">
      <path d="M42 0 L84 24 L84 72 L42 96 L0 72 L0 24 Z"/>
      <path d="M42 0 L42 48 L84 72 M42 48 L0 72"/>
      <path d="M42 16 L70 32 L70 64 L42 80 L14 64 L14 32 Z"/>
      <path d="M42 16 L42 48 M28 24 L28 56 M56 24 L56 56"/>
    </g>
  </svg>`,
);

export default function OrganizerProfile() {
  const { slug: routeKey } = useParams<{ slug: string }>();
  const storeOrganizers = useAppStore((s) => s.organizers);
  const storeEvents = useAppStore((s) => s.events);
  const hydrated = useAppStore((s) => s.hydrated);
  const { tr, formatDateRange, formatPrice } = useI18n();

  const sortOptions: { value: SortMode; label: string }[] = [
    { value: 'terdekat', label: tr('Start Date (Soonest)', 'Waktu Mulai (Terdekat)') },
    { value: 'terjauh', label: tr('Start Date (Latest)', 'Waktu Mulai (Terjauh)') },
    { value: 'termurah', label: tr('Lowest Price', 'Harga Terendah') },
    { value: 'termahal', label: tr('Highest Price', 'Harga Tertinggi') },
    { value: 'terpopuler', label: tr('Most Popular', 'Terpopuler') },
  ];

  const [fetchedOrg, setFetchedOrg] = useState<Organizer | null>(null);
  const [fetching, setFetching] = useState(false);

  const [tab, setTab] = useState<TabMode>('aktif');
  const [sort, setSort] = useState<SortMode>('terdekat');
  const [perPage, setPerPage] = useState<number>(8);
  const [page, setPage] = useState<number>(1);

  const organizer = useMemo(() => {
    if (!routeKey) return null;
    const keyLower = routeKey.toLowerCase();
    return (
      storeOrganizers.find(
        (o) => o.slug?.toLowerCase() === keyLower || o.id.toLowerCase() === keyLower,
      ) ?? fetchedOrg
    );
  }, [storeOrganizers, routeKey, fetchedOrg]);

  useEffect(() => {
    if (!routeKey) return;
    const keyLower = routeKey.toLowerCase();
    if (storeOrganizers.some((o) => o.slug?.toLowerCase() === keyLower || o.id.toLowerCase() === keyLower)) {
      return;
    }
    let active = true;
    setFetching(true);
    api.users
      .getOrganizer(routeKey)
      .then((org) => {
        if (active) setFetchedOrg(org);
      })
      .catch(() => {
        if (active) setFetchedOrg(null);
      })
      .finally(() => {
        if (active) setFetching(false);
      });
    return () => {
      active = false;
    };
  }, [routeKey, storeOrganizers]);

  const orgEvents = useMemo(
    () =>
      organizer
        ? storeEvents.filter((e) => e.organizerId === organizer.id && e.status !== 'draft')
        : [],
    [storeEvents, organizer],
  );

  const { activeEvents, pastEvents } = useMemo(() => {
    const today = todayIso();
    const active: EventItem[] = [];
    const past: EventItem[] = [];
    for (const ev of orgEvents) {
      if (ev.status === 'completed' || ev.endDate < today) {
        past.push(ev);
      } else {
        active.push(ev);
      }
    }
    return { activeEvents: active, pastEvents: past };
  }, [orgEvents]);

  const sorted = useMemo(() => {
    const base = tab === 'aktif' ? [...activeEvents] : [...pastEvents];
    switch (sort) {
      case 'terjauh':
        base.sort((a, b) => b.startDate.localeCompare(a.startDate));
        break;
      case 'termurah':
        base.sort((a, b) => minPrice(a) - minPrice(b));
        break;
      case 'termahal':
        base.sort((a, b) => minPrice(b) - minPrice(a));
        break;
      case 'terpopuler':
        base.sort((a, b) => totalSold(b) - totalSold(a));
        break;
      case 'terdekat':
      default:
        base.sort((a, b) => a.startDate.localeCompare(b.startDate));
        break;
    }
    return base;
  }, [tab, activeEvents, pastEvents, sort]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / perPage));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => sorted.slice((safePage - 1) * perPage, safePage * perPage),
    [sorted, safePage, perPage],
  );

  useEffect(() => {
    setPage(1);
  }, [tab, sort, perPage, routeKey]);

  if ((!hydrated || fetching) && !organizer) {
    return (
      <div className="mx-auto max-w-[1160px] px-4 py-8 md:px-6">
        <div className="h-56 w-full animate-pulse rounded-xl bg-slate-200 sm:h-72" />
        <div className="mt-6 grid gap-6 lg:grid-cols-[260px_1fr]">
          <div className="space-y-3">
            <div className="h-6 w-44 animate-pulse rounded bg-slate-200" />
            <div className="h-4 w-28 animate-pulse rounded bg-slate-100" />
            <div className="h-4 w-32 animate-pulse rounded bg-slate-100" />
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((k) => (
              <div key={k} className="h-64 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!organizer) {
    return (
      <div className="mx-auto max-w-[1160px] px-4 py-16 md:px-6">
        <EmptyState
          icon={CalendarDays}
          title={tr('Organizer not found', 'Organizer tidak ditemukan')}
          text={tr('The organizer page you are looking for is unavailable or has been removed.', 'Halaman penyelenggara yang kamu cari tidak tersedia atau telah dihapus.')}
          action={
            <Link to="/explore">
              <Button>{tr('Explore Events', 'Jelajahi Event')}</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const pageNumbers = Array.from({ length: totalPages }, (_, i) => i + 1);

  return (
    <div className="bg-white">
      <div className="mx-auto max-w-[1160px] px-4 pb-10 pt-5 sm:pt-7 md:px-6">
        {/* Cover Header Banner + Overlapping Square Avatar */}
        <div className="relative">
          <div
            className="h-44 w-full overflow-hidden rounded-t-md sm:h-60 md:h-[290px]"
            style={
              organizer.coverUrl
                ? { backgroundColor: '#13294B' }
                : {
                    backgroundColor: '#13294B',
                    backgroundImage: `url("data:image/svg+xml,${COVER_PATTERN_SVG}")`,
                    backgroundSize: '84px 96px',
                  }
            }
          >
            {organizer.coverUrl ? (
              <img src={organizer.coverUrl} alt={`Banner ${organizer.name}`} className="h-full w-full object-cover" />
            ) : (
              <div className="h-full w-full bg-gradient-to-t from-[#0d1f3c]/60 via-transparent to-transparent" />
            )}
          </div>

          {/* Square White Logo Avatar Overlapping Bottom-Left */}
          <div className="absolute -bottom-9 left-4 flex h-20 w-20 items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-white p-1.5 shadow-[0_4px_14px_rgba(15,23,42,0.12)] sm:left-6 sm:h-24 sm:w-24">
            {organizer.logoUrl ? (
              <img
                src={organizer.logoUrl}
                alt={`Logo ${organizer.name}`}
                className="h-full w-full rounded object-contain"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center rounded bg-brand-50/70 text-center">
                <span className="text-xl font-extrabold tracking-tight text-brand-700 sm:text-2xl">
                  {initials(organizer.name)}
                </span>
                <span className="mt-0.5 line-clamp-1 px-1 text-[8px] font-bold uppercase tracking-wider text-slate-500">
                  {organizer.name.split(' ')[0]}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* 2-Column Body Layout (Profile Sidebar Left + Events Tabs Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr]">
          {/* Left Column: Organizer Identity */}
          <aside className="border-b border-slate-100 pb-6 pt-12 lg:border-b-0 lg:border-r lg:border-slate-200/80 lg:pb-10 lg:pr-6">
            <div className="px-1 sm:px-2">
              <div className="flex items-start gap-1.5">
                <h1 className="text-[16px] font-extrabold uppercase leading-snug tracking-tight text-slate-900 sm:text-[17px]">
                  {organizer.name}
                </h1>
                {organizer.verified && (
                  <span title={tr('Verified Organizer', 'Penyelenggara Terverifikasi')} className="mt-0.5 shrink-0 text-brand-600">
                    <BadgeCheck className="h-4.5 w-4.5" />
                  </span>
                )}
              </div>

              <p className="mt-1.5 text-xs text-slate-400">{tr('Member Since 2026', 'Member Sejak 2026')}</p>

              <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span>{organizer.city || 'Indonesia'}</span>
              </p>

              {organizer.description && (
                <p className="mt-4 border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-500">
                  {organizer.description}
                </p>
              )}
            </div>
          </aside>

          {/* Right Column: Tabs, Sort Toolbar, Event Cards Grid & Pagination */}
          <section className="min-w-0 pt-4 lg:pl-7 lg:pt-3">
            {/* Tabs Bar */}
            <div className="flex items-center gap-7 border-b border-slate-200" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'aktif'}
                onClick={() => setTab('aktif')}
                className={`relative pb-3 text-sm transition ${
                  tab === 'aktif'
                    ? 'font-semibold text-slate-900'
                    : 'font-medium text-slate-400 hover:text-slate-600'
                }`}
              >
                {tr('Active Events', 'Event Aktif')}
                {tab === 'aktif' && (
                  <span className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-brand-600" />
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'lalu'}
                onClick={() => setTab('lalu')}
                className={`relative pb-3 text-sm transition ${
                  tab === 'lalu'
                    ? 'font-semibold text-slate-900'
                    : 'font-medium text-slate-400 hover:text-slate-600'
                }`}
              >
                {tr('Past Events', 'Event Lalu')}
                {tab === 'lalu' && (
                  <span className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-brand-600" />
                )}
              </button>
            </div>

            {/* Count & Sort Toolbar */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500 sm:text-[13px]">
                {tr('Showing', 'Tampil')} <strong className="font-semibold text-slate-800">{paginated.length}</strong> {tr('of', 'Dari Total')}{' '}
                <strong className="font-semibold text-slate-800">{sorted.length}</strong> {tr('events', 'event')}
              </p>

              <div className="flex items-center gap-2.5">
                <label htmlFor="org-sort" className="text-xs font-medium text-slate-600 sm:text-[13px]">
                  {tr('Sort by:', 'Urutkan:')}
                </label>
                <select
                  id="org-sort"
                  value={sort}
                  onChange={(e) => setSort(e.target.value as SortMode)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-3 pr-8 text-xs font-medium text-slate-700 outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 sm:text-[13px]"
                >
                  {sortOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Event Grid */}
            {paginated.length === 0 ? (
              <div className="mt-8 rounded-xl border border-dashed border-slate-200 px-6 py-12 text-center">
                <CalendarDays className="mx-auto h-8 w-8 text-slate-300" />
                <p className="mt-3 text-sm font-semibold text-slate-700">
                  {tab === 'aktif'
                    ? tr('No active events at the moment', 'Belum ada event aktif saat ini')
                    : tr('No past events yet', 'Belum ada riwayat event lalu')}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  {tab === 'aktif'
                    ? tr('Follow this organizer page for upcoming event schedules.', 'Pantau terus halaman penyelenggara ini untuk jadwal acara terbaru.')
                    : tr('Completed events from this organizer will appear here.', 'Event yang telah selesai dari penyelenggara ini akan tampil di sini.')}
                </p>
              </div>
            ) : (
              <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {paginated.map((ev) => (
                  <Link
                    key={ev.id}
                    to={`/event/${ev.slug}`}
                    className="group flex flex-col overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.05)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_14px_28px_-14px_rgba(13,84,198,0.28)]"
                  >
                    <EventPoster event={ev} ratio="aspect-[16/9]" className="rounded-none" />
                    <div className="flex flex-1 flex-col p-3.5">
                      <h2 className="line-clamp-2 text-[14px] font-semibold leading-snug text-slate-900 transition-colors group-hover:text-brand-600">
                        {ev.title}
                      </h2>
                      <p className="mt-1.5 text-xs text-slate-400">
                        {formatDateRange(ev.startDate, ev.endDate)}
                      </p>
                      <p className="mt-2.5 text-[14px] font-bold text-slate-900">
                        {formatPrice(minPrice(ev))}
                      </p>

                      <div className="mt-auto flex items-center gap-2 border-t border-slate-100 pt-3">
                        <span className="grid h-6 w-6 shrink-0 place-items-center overflow-hidden rounded-full border border-slate-200 bg-white text-[9px] font-bold text-brand-700">
                          {organizer.logoUrl ? (
                            <img src={organizer.logoUrl} alt={organizer.name} className="h-full w-full object-contain p-0.5" />
                          ) : (
                            initials(organizer.name)
                          )}
                        </span>
                        <span className="truncate text-xs font-medium text-slate-500">
                          {organizer.name}
                        </span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            )}

            {/* Bottom Pagination & Per-Page Selector */}
            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
              <div className="flex items-center gap-2">
                <label htmlFor="org-per-page" className="text-xs text-slate-500 sm:text-[13px]">
                  {tr('Show:', 'Tampil:')}
                </label>
                <select
                  id="org-per-page"
                  value={perPage}
                  onChange={(e) => setPerPage(Number(e.target.value))}
                  className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 outline-none focus:border-brand-500"
                >
                  <option value={8}>8</option>
                  <option value={12}>12</option>
                  <option value={16}>16</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                {totalPages > 1 && (
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    aria-label="Halaman sebelumnya"
                    className="grid h-8 w-8 place-items-center rounded border border-slate-200 text-slate-500 transition hover:border-brand-400 hover:text-brand-600 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                )}
                {pageNumbers.map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setPage(num)}
                    className={`grid h-8 min-w-8 place-items-center rounded border px-2 text-xs font-semibold transition ${
                      num === safePage
                        ? 'border-brand-600 bg-brand-50/50 text-brand-700'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    {num}
                  </button>
                ))}
                {totalPages > 1 && (
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    aria-label="Halaman berikutnya"
                    className="grid h-8 w-8 place-items-center rounded border border-slate-200 text-slate-500 transition hover:border-brand-400 hover:text-brand-600 disabled:opacity-40"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
