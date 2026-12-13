import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react';
import type { EventItem } from '../../types';
import { formatDate } from '../../utils';
import { EventPoster } from '../common/EventPoster';

export interface Slide {
  id: string;
  event: EventItem;
  categoryLabel: string;
}

interface Props {
  slides: Slide[];
  /** peek: slide tengah besar dengan tetangga yang mengintip (desktop). full: satu slide penuh dengan swipe (mobile). */
  variant: 'peek' | 'full';
  interval?: number;
}

const EASE = [0.16, 1, 0.3, 1] as const;

export function BannerCarousel({ slides, variant, interval = 5200 }: Props) {
  const n = slides.length;
  const [raw, setRaw] = useState(0);
  const [hold, setHold] = useState(false);
  const reduce = useReducedMotion();
  const startX = useRef<number | null>(null);
  const idx = n ? raw % n : 0;

  const go = (i: number) => setRaw(((i % n) + n) % n);
  const next = () => go(idx + 1);
  const prev = () => go(idx - 1);

  // Autoplay berhenti saat kursor/fokus berada di carousel.
  useEffect(() => {
    if (hold || reduce || n < 2) return;
    const t = window.setInterval(() => setRaw((r) => (r + 1) % n), interval);
    return () => window.clearInterval(t);
  }, [hold, reduce, n, interval]);

  if (!n) return null;

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') next();
    if (e.key === 'ArrowLeft') prev();
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    startX.current = e.clientX;
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (startX.current === null) return;
    const dx = e.clientX - startX.current;
    startX.current = null;
    if (dx < -40) next();
    if (dx > 40) prev();
  };

  const dots = (
    <div className="mt-5 flex justify-center gap-2" role="tablist" aria-label="Pilih slide">
      {slides.map((s, i) => (
        <button
          key={s.id}
          role="tab"
          aria-selected={i === idx}
          aria-label={`Slide ${i + 1}`}
          onClick={() => go(i)}
          className={`h-1.5 rounded-full transition-all duration-500 ease-out ${
            i === idx ? 'w-8 bg-ink-900' : 'w-1.5 bg-ink-300 hover:bg-ink-400'
          }`}
        />
      ))}
    </div>
  );

  const arrowClass =
    'absolute top-1/2 z-20 hidden h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-white/95 text-ink-900 shadow-soft transition-transform duration-300 hover:scale-105 active:scale-95 md:grid';

  if (variant === 'peek') {
    return (
      <div
        role="region"
        aria-roledescription="carousel"
        aria-label="Event pilihan"
        tabIndex={0}
        onKeyDown={onKey}
        onMouseEnter={() => setHold(true)}
        onMouseLeave={() => setHold(false)}
        onFocus={() => setHold(true)}
        onBlur={() => setHold(false)}
        className="outline-none"
      >
        <div className="relative h-[430px] overflow-hidden">
          {slides.map((s, i) => {
            let d = i - idx;
            if (d > n / 2) d -= n;
            if (d < -n / 2) d += n;
            const active = d === 0;
            const near = Math.abs(d) <= 1;
            return (
              <div key={s.id} className="absolute inset-0 flex items-center justify-center" aria-hidden={!active}>
                <motion.div
                  className={`relative h-full w-[64%] ${active ? '' : 'cursor-pointer'}`}
                  style={{ zIndex: active ? 2 : 1 }}
                  initial={false}
                  animate={{
                    x: `${d * 188}%`,
                    scale: active ? 1 : 0.9,
                    opacity: near ? (active ? 1 : 0.55) : 0,
                  }}
                  transition={{ duration: reduce ? 0 : 0.9, ease: EASE }}
                  onClick={() => !active && go(i)}
                >
                  <SlideCard slide={s} />
                </motion.div>
              </div>
            );
          })}
          <button onClick={prev} aria-label="Slide sebelumnya" className={`${arrowClass} left-[calc(18%-24px)] xl:left-[calc(16%-24px)]`}>
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button onClick={next} aria-label="Slide berikutnya" className={`${arrowClass} right-[calc(18%-24px)] xl:right-[calc(16%-24px)]`}>
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
        {dots}
      </div>
    );
  }

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="Event pilihan"
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => (startX.current = null)}
    >
      <div className="touch-pan-y overflow-hidden rounded-[28px]">
        <motion.div
          className="flex"
          style={{ width: `${n * 100}%` }}
          animate={{ x: `-${(idx * 100) / n}%` }}
          transition={{ duration: reduce ? 0 : 0.7, ease: EASE }}
        >
          {slides.map((s) => (
            <div key={s.id} className="aspect-[2.05/1] min-h-[200px] shrink-0" style={{ width: `${100 / n}%` }}>
              <SlideCard slide={s} compact />
            </div>
          ))}
        </motion.div>
      </div>
      {dots}
    </div>
  );
}

function SlideCard({ slide, compact = false }: { slide: Slide; compact?: boolean }) {
  const { event, categoryLabel } = slide;
  return (
    <Link
      to={`/event/${event.slug}`}
      draggable={false}
      className="group relative block h-full overflow-hidden rounded-[28px] text-white"
      style={{ background: `linear-gradient(135deg, ${event.posterFrom} 0%, ${event.posterTo} 100%)` }}
    >
      {event.posterImage && (
        <>
          <img src={event.posterImage} alt={event.title} className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-slate-950/20" />
        </>
      )}
      {/* Cincin dekoratif yang berputar pelan. Tidak berjalan jika reduce motion aktif. */}
      <motion.span
        aria-hidden
        className="pointer-events-none absolute -right-28 -top-28 h-96 w-96 rounded-full border border-white/20"
        animate={{ rotate: 360 }}
        transition={{ duration: 70, repeat: Infinity, ease: 'linear' }}
      />
      <motion.span
        aria-hidden
        className="pointer-events-none absolute -bottom-32 -left-16 h-72 w-72 rounded-full border border-white/15"
        animate={{ rotate: -360 }}
        transition={{ duration: 90, repeat: Infinity, ease: 'linear' }}
      />

      <div className={`relative z-10 flex h-full flex-col justify-between ${compact ? 'p-6 sm:p-8' : 'p-10'}`}>
        <div>
          <span className="inline-flex rounded-full bg-white/15 px-3 py-1 text-xs font-medium backdrop-blur-sm">
            {categoryLabel}
          </span>
          <h2
            className={`mt-4 max-w-[18ch] font-medium leading-[1.02] tracking-tightest ${
              compact ? 'text-3xl sm:text-4xl' : 'text-5xl lg:text-6xl'
            }`}
          >
            {event.title}
          </h2>
        </div>
        <div className="flex items-end justify-between gap-4">
          <p className="text-sm text-white/80">
            {formatDate(event.startDate, { day: 'numeric', month: 'short' })} · {event.city}
          </p>
          <span className="inline-flex shrink-0 items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-medium text-ink-900 transition-all duration-500 group-hover:gap-3">
            Lihat event <ArrowUpRight className="h-4 w-4" />
          </span>
        </div>
      </div>

      {!compact && (
        <div className="absolute bottom-10 right-14 z-10 hidden w-52 rotate-[6deg] transition-transform duration-700 ease-out group-hover:-translate-y-2 group-hover:rotate-[3deg] lg:block">
          <EventPoster event={event} ratio="aspect-[4/5]" className="shadow-lift" />
        </div>
      )}
    </Link>
  );
}
