import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Search } from 'lucide-react';
import type { Category, EventItem } from '../../types';
import { CATEGORY_LABELS, useI18n } from '../../lib/i18n';
import { CategoryArtwork } from '../common/CategoryIcons';
import { EventTile } from '../common/EventTile';
import { BannerCarousel, type Slide } from './BannerCarousel';
import { SpotlightTitle } from './SpotlightTitle';

interface Props {
  slides: Slide[];
  categories: Category[];
  spotlight: EventItem[];
  nearby: EventItem[];
}

const list = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07, delayChildren: 0.1 } },
};
const item = {
  hidden: { opacity: 0, y: 18, scale: 0.98 },
  show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] as const } },
};

/** Tampilan beranda untuk layar kecil: search, banner swipe, kategori, spotlight, dan grid 2 kolom. */
export function MobileHome({ slides, categories, spotlight, nearby }: Props) {
  const { lang, tr } = useI18n();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    navigate(`/explore?q=${encodeURIComponent(query.trim())}`);
  };

  return (
    <div className="px-4 pb-6 pt-3">
      <motion.form
        onSubmit={onSearch}
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="flex items-center gap-2.5 rounded-full bg-white px-4 py-3 shadow-soft ring-1 ring-black/[0.05] transition focus-within:ring-2 focus-within:ring-brand-600/30"
      >
        <Search className="h-[18px] w-[18px] shrink-0 text-ink-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tr('Search events, artists, or venues', 'Cari event, artis, atau lokasi')}
          aria-label={tr('Search events', 'Cari event')}
          className="min-w-0 flex-1 bg-transparent text-[15px] text-ink-900 placeholder:text-ink-400 focus:outline-none"
        />
      </motion.form>

      <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.7, delay: 0.1, ease: [0.16, 1, 0.3, 1] }} className="mt-5">
        <BannerCarousel slides={slides} variant="full" />
      </motion.div>

      <motion.div variants={list} initial="hidden" animate="show" className="no-scrollbar -mx-4 mt-6 flex gap-4 overflow-x-auto px-4 pb-1">
        {categories.map((c) => (
          <motion.div key={c.id} variants={item} className="shrink-0">
            <Link to={`/explore?category=${c.id}`} className="flex w-[64px] flex-col items-center gap-2 active:scale-95 transition-transform">
              <CategoryArtwork id={c.id} className="h-14 w-14 drop-shadow-sm" />
              <span className="text-[11px] font-medium text-ink-700">{CATEGORY_LABELS[c.id]?.[lang] ?? c.label}</span>
            </Link>
          </motion.div>
        ))}
      </motion.div>

      <div className="mt-8">
        <SpotlightTitle text="SPOTLIGHT" />
      </div>

      <motion.div variants={list} initial="hidden" whileInView="show" viewport={{ once: true, margin: '-40px' }} className="mt-6 grid grid-cols-2 gap-3">
        {spotlight.map((e) => (
          <motion.div key={e.id} variants={item}>
            <EventTile event={e} variant="mobile" />
          </motion.div>
        ))}
      </motion.div>

      <section className="mt-10">
        <div className="mb-4 flex items-end justify-between">
          <h2 className="text-lg font-semibold tracking-tightest text-ink-900">{tr('Upcoming', 'Terdekat')}</h2>
          <Link to="/explore?date=week" className="text-sm font-medium text-brand-700">{tr('View all', 'Semua')}</Link>
        </div>
        <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2">
          {nearby.map((e) => (
            <div key={e.id} className="w-[200px] shrink-0 snap-start">
              <EventTile event={e} variant="mobile" />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
