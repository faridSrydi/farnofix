import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useI18n } from '../../lib/i18n';

export interface HeroSlide {
  id: string;
  title: string;
  subtitle: string;
  slug: string;
  from: string;
  to: string;
  image?: string;
}

/** Banner utama full-width dengan crossfade, panah, dan kartu CTA di bagian bawah. */
export function HeroBanner({ slides }: { slides: HeroSlide[] }) {
  const n = slides.length;
  const [i, setI] = useState(0);
  const [hold, setHold] = useState(false);
  const reduce = useReducedMotion();
  const { tr } = useI18n();

  useEffect(() => {
    if (hold || reduce || n < 2) return;
    const t = window.setInterval(() => setI((x) => (x + 1) % n), 6000);
    return () => window.clearInterval(t);
  }, [hold, reduce, n]);

  if (!n) return null;
  const s = slides[i % n];
  const go = (d: number) => setI((x) => (x + d + n) % n);

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Event unggulan"
      className="group relative w-full overflow-hidden bg-brand-950"
      onMouseEnter={() => setHold(true)}
      onMouseLeave={() => setHold(false)}
    >
      <div className="relative aspect-[16/8] min-h-[240px] w-full md:aspect-[4/1] md:min-h-[300px]">
        <AnimatePresence initial={false}>
          <motion.div
            key={s.id}
            className="absolute inset-0"
            style={{ background: `linear-gradient(110deg, ${s.from} 0%, ${s.to} 100%)` }}
            initial={{ opacity: 0, scale: 1.04 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
          >
            {s.image ? (
              <>
                <img src={s.image} alt={s.title} className="h-full w-full object-cover" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent" />
              </>
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center px-6 pb-16 text-center text-white">
                <motion.p
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.25, duration: 0.7 }}
                  className="text-xs font-medium uppercase tracking-[0.3em] text-white/70"
                >
                  {s.subtitle}
                </motion.p>
                <motion.h2
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.35, duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                  className="mt-3 max-w-4xl text-4xl font-bold leading-[0.98] tracking-tightest sm:text-6xl lg:text-7xl"
                >
                  {s.title}
                </motion.h2>
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        <button
          onClick={() => go(-1)}
          aria-label="Banner sebelumnya"
          className="pointer-events-none absolute left-3 top-1/2 z-10 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink-900 opacity-0 shadow-soft transition-all duration-200 hover:bg-white focus-visible:pointer-events-auto focus-visible:opacity-100 active:scale-95 group-hover:pointer-events-auto group-hover:opacity-100 md:left-6"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button
          onClick={() => go(1)}
          aria-label="Banner berikutnya"
          className="pointer-events-none absolute right-3 top-1/2 z-10 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink-900 opacity-0 shadow-soft transition-all duration-200 hover:bg-white focus-visible:pointer-events-auto focus-visible:opacity-100 active:scale-95 group-hover:pointer-events-auto group-hover:opacity-100 md:right-6"
        >
          <ChevronRight className="h-5 w-5" />
        </button>

        <div className="absolute inset-x-0 bottom-4 z-10 flex justify-center px-4">
          <Link
            to={`/event/${s.slug}`}
            className="flex max-w-full items-center gap-2.5 rounded-xl bg-white px-3.5 py-2 text-xs text-ink-900 shadow-lift transition hover:-translate-y-0.5 md:gap-3 md:px-4 md:py-2.5 md:text-sm"
          >
            <span className="truncate">{tr("Be part of this year's best events!", 'Jadi bagian dari acara terbaik tahun ini!')}</span>
            <span className="shrink-0 font-semibold text-brand-700">{tr('Book tickets now', 'Beli tiketnya sekarang')}</span>
          </Link>
        </div>

        <div className="absolute bottom-5 left-5 z-10 hidden gap-1.5 md:flex">
          {slides.map((sl, k) => (
            <button
              key={sl.id}
              onClick={() => setI(k)}
              aria-label={`Slide ${k + 1}`}
              className={`h-1.5 rounded-full transition-all duration-500 ${k === i ? 'w-6 bg-white' : 'w-1.5 bg-white/50'}`}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
