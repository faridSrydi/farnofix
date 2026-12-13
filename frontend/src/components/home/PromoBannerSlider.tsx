import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { useReducedMotion } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface PromoSlide {
  id: string;
  alt: string;
  desktop: string;
  mobile: string;
  to: string;
}

/** Slider banner promosi ala Loket.com dengan dukungan gambar desktop & mobile, autoplay, swipe, dan indikator titik. */
export function PromoBannerSlider({ slides, interval = 5000 }: { slides: PromoSlide[]; interval?: number }) {
  const n = slides.length;
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const reduce = useReducedMotion();
  const startX = useRef<number | null>(null);

  const go = (next: number) => setIndex(((next % n) + n) % n);

  useEffect(() => {
    if (paused || reduce || n < 2) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % n), interval);
    return () => window.clearInterval(timer);
  }, [paused, reduce, n, interval]);

  if (!n) return null;

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    startX.current = e.clientX;
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (startX.current === null) return;
    const dx = e.clientX - startX.current;
    startX.current = null;
    if (dx < -40) go(index + 1);
    if (dx > 40) go(index - 1);
  };

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Banner promosi"
      className="group relative mt-12 overflow-hidden rounded-2xl shadow-soft md:mt-16"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { startX.current = null; }}
    >
      <div
        className="flex transition-transform duration-700 ease-out"
        style={{ transform: `translate3d(-${index * 100}%, 0, 0)` }}
      >
        {slides.map((s, i) => (
          <Link
            key={s.id}
            to={s.to}
            draggable={false}
            aria-hidden={i !== index}
            tabIndex={i === index ? 0 : -1}
            className="block aspect-[1492/431] w-full shrink-0 select-none bg-brand-950/10 md:aspect-[3804/500]"
          >
            <picture className="block h-full w-full">
              <source media="(min-width: 768px)" srcSet={s.desktop} />
              <img
                src={s.mobile}
                alt={s.alt}
                loading={i === 0 ? 'eager' : 'lazy'}
                draggable={false}
                className="block h-full w-full object-cover"
              />
            </picture>
          </Link>
        ))}
      </div>

      {n > 1 && (
        <>
          <button
            type="button"
            onClick={() => go(index - 1)}
            aria-label="Promo sebelumnya"
            className="absolute left-3 top-1/2 z-10 hidden h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink-900 opacity-0 shadow-soft transition hover:bg-white active:scale-95 group-hover:opacity-100 md:grid"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => go(index + 1)}
            aria-label="Promo berikutnya"
            className="absolute right-3 top-1/2 z-10 hidden h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink-900 opacity-0 shadow-soft transition hover:bg-white active:scale-95 group-hover:opacity-100 md:grid"
          >
            <ChevronRight className="h-5 w-5" />
          </button>

          <div
            className="absolute inset-x-0 bottom-2.5 z-10 flex items-center justify-center gap-1.5 md:bottom-3.5"
            role="tablist"
            aria-label="Pilih banner promosi"
          >
            {slides.map((s, i) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={i === index}
                aria-label={`Banner ${i + 1}: ${s.alt}`}
                onClick={() => go(i)}
                className={`h-2 w-2 rounded-full transition-all duration-300 ${
                  i === index ? 'scale-110 bg-white shadow-sm' : 'bg-white/45 hover:bg-white/75'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
