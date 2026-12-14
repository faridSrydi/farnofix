import { useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { Link } from 'react-router-dom';

export interface ScreenMovie {
  title: string;
  from: string;
  to: string;
  image: string;
}

/**
 * Carousel poster vertikal Farnovix Screen ala LOKÉT Screen:
 * - Mobile: geser sentuh horizontal (snap).
 * - Desktop: bisa di-drag pakai mouse, digeser trackpad/wheel, atau klik panah kiri/kanan di belakang panel CTA miring navy.
 */
export function ScreenCarousel({ movies, isEn }: { movies: ScreenMovie[]; isEn: boolean }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragState = useRef({ active: false, startX: 0, startScroll: 0, moved: false });
  const [grabbing, setGrabbing] = useState(false);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !trackRef.current) return;
    dragState.current = {
      active: true,
      startX: e.clientX,
      startScroll: trackRef.current.scrollLeft,
      moved: false,
    };
    setGrabbing(true);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragState.current.active || !trackRef.current) return;
    const dx = e.clientX - dragState.current.startX;
    if (!dragState.current.moved && Math.abs(dx) > 6) {
      dragState.current.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (dragState.current.moved) {
      trackRef.current.scrollLeft = dragState.current.startScroll - dx;
    }
  };

  const stopDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragState.current.active = false;
    setGrabbing(false);
  };

  const onLinkClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (dragState.current.moved) {
      e.preventDefault();
      dragState.current.moved = false;
    }
  };

  // Duplikasi urutan poster untuk efek geser berkesinambungan ala LOKÉT Screen.
  const desktopMovies = movies.length > 1 && movies.length < 5 ? [...movies, ...movies] : movies;

  return (
    <>
      {/* Mode mobile: scroll horizontal poster film */}
      <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-pl-4 gap-3.5 overflow-x-auto px-4 py-1 md:hidden">
        {movies.map((m) => (
          <Link
            key={m.title}
            to="/explore"
            className="group relative aspect-[101/149] w-[68%] max-w-[230px] shrink-0 snap-start overflow-hidden rounded-xl shadow-[0_4px_14px_rgba(16,32,65,0.12)]"
            style={{ background: `linear-gradient(160deg, ${m.from}, ${m.to})` }}
          >
            <img
              src={m.image}
              alt={m.title}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover object-center"
            />
          </Link>
        ))}
      </div>

      {/* Mode desktop: track poster yang bisa di-drag/geser + tombol panah + panel CTA miring navy */}
      <div className="group/screen relative hidden md:block">
        <div
          ref={trackRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={stopDrag}
          onPointerCancel={stopDrag}
          onPointerLeave={stopDrag}
          className={`no-scrollbar flex gap-4 overflow-x-auto py-2 select-none ${
            grabbing ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          {desktopMovies.map((m, idx) => (
            <Link
              key={`${m.title}-${idx}`}
              to="/explore"
              draggable={false}
              onClick={onLinkClick}
              aria-label={m.title}
              className="group relative block aspect-[101/149] w-[calc(25%_-_12px)] shrink-0 overflow-hidden rounded-xl shadow-[0_4px_14px_rgba(16,32,65,0.12)] transition-[transform,box-shadow,filter] duration-300 ease-out hover:-translate-y-1 hover:brightness-[1.02] hover:shadow-[0_14px_30px_rgba(16,32,65,0.22)]"
              style={{ background: `linear-gradient(160deg, ${m.from}, ${m.to})` }}
            >
              <img
                src={m.image}
                alt={m.title}
                loading="lazy"
                draggable={false}
                referrerPolicy="no-referrer"
                className="block h-full w-full object-cover object-center transition-[transform,filter] duration-500 ease-out group-hover:-translate-y-0.5 group-hover:scale-[1.03] group-hover:brightness-105 group-hover:contrast-[1.03]"
              />
              <span
                aria-hidden
                className="pointer-events-none absolute inset-0 -translate-x-full bg-[linear-gradient(115deg,rgba(255,255,255,0)_30%,rgba(255,255,255,0.26)_50%,rgba(255,255,255,0)_72%)] opacity-0 transition-[transform,opacity] duration-500 ease-out group-hover:translate-x-full group-hover:opacity-100"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/10 via-transparent to-transparent opacity-0 transition-opacity duration-300 ease-out group-hover:opacity-100" />
            </Link>
          ))}
          <div aria-hidden className="w-[36%] shrink-0" />
        </div>

        {/* Panel miring navy dengan maskot & tombol kuning ala LOKÉT Screen */}
        <div className="pointer-events-none absolute inset-y-0 right-0 z-20 w-[38%] lg:w-[36%]">
          <div className="relative h-full w-full overflow-hidden rounded-2xl">
            <svg
              className="absolute inset-0 z-0 h-full w-full"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="farnovixScreenGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#1D4ED8" />
                  <stop offset="100%" stopColor="#1E3A8A" />
                </linearGradient>
              </defs>
              <path
                d="M40 0 H92 Q100 0 100 8 V92 Q100 100 92 100 H2 L40 0 Z"
                fill="url(#farnovixScreenGrad)"
                stroke="url(#farnovixScreenGrad)"
                strokeWidth="6"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </svg>

            <div className="relative z-10 flex h-full w-full flex-col items-end justify-start pl-[24%] pr-4 py-6 text-right lg:pl-[22%] lg:px-6 lg:py-10">
              <h3 className="mb-2 max-w-[280px] text-lg font-bold leading-tight text-[#FFD233] lg:mb-3 lg:max-w-[320px] lg:text-2xl">
                {isEn ? 'Discover your next big-screen watch.' : 'Temukan tontonan berikutnya di layar lebar.'}
              </h3>
              <p className="mb-5 max-w-[220px] text-balance text-xs leading-relaxed text-[#FFD233]/90 lg:mb-8 lg:max-w-[280px] lg:text-sm">
                {isEn
                  ? 'Enjoy the latest movies hassle-free with Farnovix Screen.'
                  : 'Nikmati film terbaru tanpa ribet dengan Farnovix Screen.'}
              </p>
              <Link
                to="/explore"
                className="btn-shine pointer-events-auto relative z-20 inline-flex w-fit items-center justify-center rounded-xl bg-[#FFD233] px-3.5 py-2.5 text-xs font-bold text-brand-900 shadow-[0_10px_24px_rgba(16,32,65,0.28)] transition-all hover:bg-[#FFC700] active:scale-95 lg:px-5 lg:py-3 lg:text-sm"
              >
                <span className="btn-shine__text">{isEn ? 'Watch Now' : 'Nonton Sekarang'}</span>
              </Link>
            </div>

            <img
              src="/icons/screen-mascot-farnovix.svg?v=2"
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-3 -right-5 z-0 w-[195px] select-none drop-shadow-2xl lg:-bottom-5 lg:-right-6 lg:w-[320px]"
            />
          </div>
        </div>
      </div>
    </>
  );
}
