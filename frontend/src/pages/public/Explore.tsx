import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, RotateCcw, Search, SearchX, SlidersHorizontal } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../lib/i18n';
import { minPrice, todayIso, totalSold } from '../../utils';
import { CategoryArtwork } from '../../components/common/CategoryIcons';
import { EventCard } from '../../components/common/EventCard';
import { AnimatedPageIcon } from '../../components/home/AnimatedSectionIcon';
import { Button, EmptyState, PageHeader, Select } from '../../components/ui/primitives';
import { listContainer, listItem } from '../../components/ui/PageTransition';
import { CategoriesSkeleton, GridSkeleton } from '../../components/ui/Skeleton';

const PAGE = 9;

export function Explore() {
  const [params, setParams] = useSearchParams();
  const events = useAppStore((s) => s.events);
  const categories = useAppStore((s) => s.categories).filter((c) => c.active !== false);
  const trackSearch = useAppStore((s) => s.trackSearch);
  const { tr, categoryLabel } = useI18n();
  const [visible, setVisible] = useState(PAGE);
  const [loading, setLoading] = useState(true);
  const [filterOpen, setFilterOpen] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 768 : false));

  useEffect(() => {
    const t = setTimeout(() => setLoading(false), 450);
    return () => clearTimeout(t);
  }, []);

  const q = params.get('q') ?? '';
  const category = params.get('category') ?? 'all';
  const city = params.get('city') ?? 'all';
  const date = params.get('date') ?? 'all';
  const price = params.get('price') ?? 'all';
  const sort = params.get('sort') ?? 'soonest';

  useEffect(() => {
    const cleaned = q.trim();
    if (cleaned.length < 3) return;
    const t = window.setTimeout(() => trackSearch(cleaned), 900);
    return () => window.clearTimeout(t);
  }, [q, trackSearch]);

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (!value || value === 'all') next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
    setVisible(PAGE);
  };

  const cities = useMemo(() => Array.from(new Set(events.map((e) => e.city))).sort(), [events]);

  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    const today = new Date(todayIso()).getTime();
    const day = 86400000;
    let out = events.filter((e) => e.status !== 'draft');
    if (term) out = out.filter((e) => [e.title, e.city, e.venue, e.description].join(' ').toLowerCase().includes(term));
    if (category !== 'all') out = out.filter((e) => e.category === category);
    if (city !== 'all') out = out.filter((e) => e.city === city);
    if (date !== 'all') {
      const max = date === 'week' ? 7 : date === 'month' ? 30 : 90;
      out = out.filter((e) => {
        const diff = (new Date(e.startDate).getTime() - today) / day;
        return diff >= 0 && diff <= max;
      });
    }
    if (price !== 'all') {
      out = out.filter((e) => {
        const p = minPrice(e);
        if (price === 'free') return p === 0;
        if (price === 'under100') return p > 0 && p < 100000;
        if (price === '100-500') return p >= 100000 && p <= 500000;
        return p > 500000;
      });
    }
    const sorted = [...out];
    if (sort === 'cheapest') sorted.sort((a, b) => minPrice(a) - minPrice(b));
    else if (sort === 'popular') sorted.sort((a, b) => totalSold(b) - totalSold(a));
    else sorted.sort((a, b) => a.startDate.localeCompare(b.startDate));
    return sorted;
  }, [events, q, category, city, date, price, sort]);

  const reset = () => { setParams({}, { replace: true }); setVisible(PAGE); };

  const activeFilterCount = [
    city !== 'all',
    date !== 'all',
    price !== 'all',
    sort !== 'soonest',
  ].filter(Boolean).length;
  const hasAnyFilter = Boolean(q || category !== 'all' || activeFilterCount > 0);

  return (
    <div className="container-x py-6 sm:py-10">
      <PageHeader
        icon={<AnimatedPageIcon name="discover" className="h-7 w-7 sm:h-8 sm:w-8" />}
        title={tr('Explore Events', 'Explore Event')}
        description={tr(`${list.length} events found across Indonesia`, `${list.length} event ditemukan di seluruh Indonesia`)}
      />

      <div className="card mb-6 p-3.5 sm:p-5">
        <div className="flex items-center gap-2.5">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              className="input pl-9 text-[16px] md:text-sm"
              placeholder={tr('Search events, venues, or cities...', 'Cari event, venue, atau kota...')}
              value={q}
              onChange={(e) => setFilter('q', e.target.value)}
              aria-label={tr('Search events', 'Cari event')}
            />
          </div>
          <button
            type="button"
            onClick={() => setFilterOpen((v) => !v)}
            aria-expanded={filterOpen}
            aria-controls="discover-filter-panel"
            className={`inline-flex h-[42px] shrink-0 items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold transition ${
              filterOpen || activeFilterCount > 0
                ? 'border-brand-600 bg-brand-50 text-brand-700'
                : 'border-black/[0.1] bg-white text-ink-700 hover:bg-ink-50'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>Filter</span>
            {activeFilterCount > 0 && (
              <span className="grid h-5 min-w-[20px] place-items-center rounded-full bg-brand-600 px-1 text-[11px] font-bold text-white">
                {activeFilterCount}
              </span>
            )}
            <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${filterOpen ? 'rotate-180' : ''}`} />
          </button>
        </div>

        <AnimatePresence initial={false}>
          {filterOpen && (
            <motion.div
              id="discover-filter-panel"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="overflow-hidden"
            >
              <div className="mt-3.5 grid gap-2.5 border-t border-slate-100 pt-3.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4">
                <Select className="!py-2 !text-[13px] sm:!py-2.5 sm:!text-sm" value={city} onChange={(e) => setFilter('city', e.target.value)} aria-label={tr('Location filter', 'Filter lokasi')}>
                  <option value="all">{tr('All Locations', 'Semua Lokasi')}</option>
                  {cities.map((c) => <option key={c} value={c}>{c}</option>)}
                </Select>
                <Select className="!py-2 !text-[13px] sm:!py-2.5 sm:!text-sm" value={date} onChange={(e) => setFilter('date', e.target.value)} aria-label={tr('Date filter', 'Filter tanggal')}>
                  <option value="all">{tr('Any Date', 'Semua Tanggal')}</option>
                  <option value="week">{tr('Next 7 days', '7 hari ke depan')}</option>
                  <option value="month">{tr('Next 30 days', '30 hari ke depan')}</option>
                  <option value="3months">{tr('Next 3 months', '3 bulan ke depan')}</option>
                </Select>
                <Select className="!py-2 !text-[13px] sm:!py-2.5 sm:!text-sm" value={price} onChange={(e) => setFilter('price', e.target.value)} aria-label={tr('Price filter', 'Filter harga')}>
                  <option value="all">{tr('Any Price', 'Semua Harga')}</option>
                  <option value="free">{tr('Free', 'Gratis')}</option>
                  <option value="under100">{tr('Under Rp100,000', 'Di bawah Rp100.000')}</option>
                  <option value="100-500">Rp100.000 - Rp500.000</option>
                  <option value="above500">{tr('Above Rp500,000', 'Di atas Rp500.000')}</option>
                </Select>
                <Select className="!py-2 !text-[13px] sm:!py-2.5 sm:!text-sm" value={sort} onChange={(e) => setFilter('sort', e.target.value)} aria-label={tr('Sort by', 'Urutkan')}>
                  <option value="soonest">{tr('Sort: Soonest', 'Urutkan: Terdekat')}</option>
                  <option value="cheapest">{tr('Sort: Lowest Price', 'Urutkan: Termurah')}</option>
                  <option value="popular">{tr('Sort: Most Popular', 'Urutkan: Terpopuler')}</option>
                </Select>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="mt-3.5 flex items-center gap-2">
          <div className="no-scrollbar -mx-1 flex flex-1 gap-2 overflow-x-auto px-1">
            {[{ id: 'all', label: tr('All', 'Semua') }, ...categories.map((c) => ({ id: c.id, label: categoryLabel(c.id, c.label) }))].map((c) => {
              const active = category === c.id;
              return (
                <button
                  key={c.id}
                  onClick={() => setFilter('category', c.id)}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition sm:px-4 sm:text-sm ${active ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
          {hasAnyFilter && (
            <button
              type="button"
              onClick={reset}
              className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold text-brand-700 transition hover:bg-brand-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <GridSkeleton count={6} />
      ) : list.length === 0 ? (
        <EmptyState
          icon={SearchX}
          illustration="/icons/empty-events-farnovix.svg"
          illustrationAlt={tr('No events found illustration', 'Ilustrasi event tidak ditemukan')}
          title={tr('No events found', 'Event tidak ditemukan')}
          text={tr('Try another keyword or clear your filters.', 'Coba kata kunci lain atau longgarkan filter yang kamu gunakan.')}
          action={<Button variant="outline" onClick={reset}>{tr('Show all events', 'Tampilkan semua event')}</Button>}
        />
      ) : (
        <>
          <motion.div key={`${q}${category}${city}${date}${price}${sort}`} variants={listContainer} initial="hidden" animate="show" className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {list.slice(0, visible).map((e) => (
              <motion.div key={e.id} variants={listItem}><EventCard event={e} /></motion.div>
            ))}
          </motion.div>
          {visible < list.length && (
            <div className="mt-10 flex justify-center">
              <Button variant="outline" size="lg" onClick={() => setVisible((v) => v + PAGE)}>
                {tr(`Load more (${list.length - visible} remaining)`, `Muat lebih banyak (${list.length - visible} lainnya)`)}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function Categories() {
  const events = useAppStore((s) => s.events);
  const categories = useAppStore((s) => s.categories).filter((c) => c.active !== false);
  const trackSearch = useAppStore((s) => s.trackSearch);
  const { tr, categoryLabel } = useI18n();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = window.setTimeout(() => setLoading(false), 400);
    return () => window.clearTimeout(t);
  }, []);

  return (
    <div className="container-x py-10">
      <PageHeader
        icon={<AnimatedPageIcon name="categories" className="h-7 w-7 sm:h-8 sm:w-8" />}
        title={tr('Event Categories', 'Kategori Event')}
        description={tr('Choose a category to discover events matching your interests.', 'Pilih kategori untuk menemukan event yang sesuai minatmu.')}
      />
      {loading ? (
        <CategoriesSkeleton />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((c) => {
            const count = events.filter((e) => e.category === c.id && e.status !== 'draft').length;
            return (
              <Link key={c.id} to={`/explore?category=${c.id}`} className="card group flex items-center gap-5 p-6 transition-all duration-300 ease-out hover:-translate-y-1 hover:border-brand-300 hover:shadow-[0_14px_30px_rgba(16,32,65,0.12)]">
                <CategoryArtwork id={c.id} className="h-14 w-14 shrink-0 drop-shadow-sm transition-all duration-300 ease-out group-hover:scale-105 group-hover:-rotate-3 group-hover:drop-shadow-[0_10px_24px_rgba(37,99,235,0.22)]" />
                <div>
                  <p className="text-lg font-bold text-slate-900 transition-colors duration-300 group-hover:text-brand-600">{categoryLabel(c.id, c.label)}</p>
                  <p className="text-sm text-slate-500">{tr(`${count} events available`, `${count} event tersedia`)}</p>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
