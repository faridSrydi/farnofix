import { useEffect, useRef } from 'react';
import lottie, { type AnimationItem } from 'lottie-web';
import { motion } from 'framer-motion';

export type SectionIconName =
  | 'featured'
  | 'trending'
  | 'event2go'
  | 'screen'
  | 'concert'
  | 'thingstodo'
  | 'hype'
  | 'cities';

const cache = new Map<SectionIconName, Promise<object>>();

function loadIconData(name: SectionIconName) {
  let promise = cache.get(name);
  if (!promise) {
    promise = fetch(`/icons/${name}.json`).then((res) => {
      if (!res.ok) throw new Error(`Gagal memuat ikon ${name}`);
      return res.json() as Promise<object>;
    });
    cache.set(name, promise);
  }
  return promise;
}

/** Ikon SVG bergerak (Lottie SVG renderer) untuk judul setiap section beranda. */
export function AnimatedSectionIcon({
  name,
  className = 'h-6 w-6 md:h-7 md:w-7',
}: {
  name: SectionIconName;
  className?: string;
}) {
  const hostRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let cancelled = false;
    let anim: AnimationItem | null = null;
    const container = hostRef.current;
    if (!container) return;

    const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    loadIconData(name)
      .then((animationData) => {
        if (cancelled || !hostRef.current) return;
        hostRef.current.innerHTML = '';
        anim = lottie.loadAnimation({
          container: hostRef.current,
          renderer: 'svg',
          loop: !reduceMotion,
          autoplay: !reduceMotion,
          animationData: structuredClone ? structuredClone(animationData) : JSON.parse(JSON.stringify(animationData)),
          rendererSettings: {
            preserveAspectRatio: 'xMidYMid meet',
          },
        });
      })
      .catch(() => {
        // Biarkan kosong secara aman jika aset gagal dimuat.
      });

    return () => {
      cancelled = true;
      if (anim) anim.destroy();
      if (container) container.innerHTML = '';
    };
  }, [name]);

  return <span ref={hostRef} aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${className}`} />;
}

export type DetailIconName = 'description' | 'tickets' | 'gallery' | 'terms';

/**
 * Ikon SVG bergerak konsisten dengan style Lottie di halaman Home:
 * warna garis navy #152955, stroke bulat 2.1, animasi looping halus (trim path, tilt, & pulse).
 */
export function AnimatedDetailIcon({
  name,
  className = 'h-6 w-6 md:h-7 md:w-7',
}: {
  name: DetailIconName;
  className?: string;
}) {
  const stroke = '#152955';

  if (name === 'description') {
    return (
      <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${className}`}>
        <motion.svg
          viewBox="0 0 28 28"
          fill="none"
          className="h-full w-full"
          animate={{ y: [0, -1.2, 0] }}
          transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
        >
          {/* Document outline */}
          <path
            d="M7 4.25h9.2L21.5 9.55V22a1.75 1.75 0 0 1-1.75 1.75H7A1.75 1.75 0 0 1 5.25 22V6A1.75 1.75 0 0 1 7 4.25Z"
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M16 4.5v5h5.25"
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Animated writing lines (trim-path like Home Lottie icons) */}
          <motion.path
            d="M9.25 13.5h9.25"
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            animate={{ strokeDashoffset: [0.8, 0, 0, 0.8] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut', times: [0, 0.4, 0.8, 1] }}
          />
          <motion.path
            d="M9.25 17.25h9.25"
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            animate={{ strokeDashoffset: [0.85, 0.85, 0, 0, 0.85] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut', times: [0, 0.18, 0.58, 0.85, 1] }}
          />
          <motion.path
            d="M9.25 20.75h5.75"
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            animate={{ strokeDashoffset: [0.9, 0.9, 0, 0, 0.9] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut', times: [0, 0.34, 0.72, 0.9, 1] }}
          />
        </motion.svg>
      </span>
    );
  }

  if (name === 'tickets') {
    return (
      <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${className}`}>
        <motion.svg
          viewBox="0 0 28 28"
          fill="none"
          className="h-full w-full"
          animate={{ rotate: [0, -8, 6, -3, 0], y: [0, -1.2, 0, -0.6, 0] }}
          transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
        >
          {/* Perforated ticket stub outline */}
          <path
            d="M4.25 9.25A1.75 1.75 0 0 1 6 7.5h16a1.75 1.75 0 0 1 1.75 1.75v2.35a2.4 2.4 0 0 0 0 4.8v2.35A1.75 1.75 0 0 1 22 20.5H6a1.75 1.75 0 0 1-1.75-1.75V16.4a2.4 2.4 0 0 0 0-4.8V9.25Z"
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Animated dashed perforation line */}
          <motion.path
            d="M11 8v12"
            stroke={stroke}
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray="2.2 3"
            animate={{ opacity: [0.45, 1, 0.45] }}
            transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
          />
          {/* Animated ticket code / sparkle stroke on right stub */}
          <motion.path
            d="M14.75 12.25h4.75"
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            animate={{ strokeDashoffset: [0.65, 0, 0.65] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.path
            d="M14.75 15.75h3.25"
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            animate={{ strokeDashoffset: [0.65, 0, 0.65] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut', delay: 0.35 }}
          />
        </motion.svg>
      </span>
    );
  }

  if (name === 'gallery') {
    return (
      <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${className}`}>
        <svg viewBox="0 0 28 28" fill="none" className="h-full w-full">
          {/* Peeking stacked back frame */}
          <motion.path
            d="M8.5 6.25h12.25A2.25 2.25 0 0 1 23 8.5v9.75"
            stroke={stroke}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            animate={{ x: [0, 1.1, 0], y: [0, -1.1, 0] }}
            transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
          />
          {/* Front photo frame */}
          <rect
            x="4.25"
            y="8.75"
            width="15.75"
            height="14"
            rx="2.5"
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          {/* Sun pulsing / drifting subtly */}
          <motion.circle
            cx="9.5"
            cy="13.5"
            r="1.5"
            fill={stroke}
            animate={{ scale: [0.85, 1.25, 0.85], y: [0, -0.8, 0] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
          />
          {/* Mountain ridge trim-path */}
          <motion.path
            d="M5.25 20.5 10 15.75l3.1 3.1 2.4-2.35 3.75 4"
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1}
            strokeDasharray="1"
            animate={{ strokeDashoffset: [0.55, 0, 0, 0.55] }}
            transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut', times: [0, 0.45, 0.82, 1] }}
          />
        </svg>
      </span>
    );
  }

  // 'terms'
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${className}`}>
      <motion.svg
        viewBox="0 0 28 28"
        fill="none"
        className="h-full w-full"
        animate={{ y: [0, -1, 0] }}
        transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
      >
        {/* Clipboard body */}
        <path
          d="M10.25 6H7a1.75 1.75 0 0 0-1.75 1.75v14.5A1.75 1.75 0 0 0 7 24h14a1.75 1.75 0 0 0 1.75-1.75V7.75A1.75 1.75 0 0 0 21 6h-3.25"
          stroke={stroke}
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Top clip */}
        <rect
          x="10.25"
          y="3.75"
          width="7.5"
          height="4"
          rx="1.25"
          stroke={stroke}
          strokeWidth="2.1"
        />
        {/* Animated checkmark */}
        <motion.path
          d="m10 14.75 2.5 2.5 5.5-5.5"
          stroke={stroke}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
          strokeDasharray="1"
          animate={{ strokeDashoffset: [1, 0, 0, 1] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut', times: [0, 0.4, 0.82, 1] }}
        />
        <motion.path
          d="M10 20h8"
          stroke={stroke}
          strokeWidth="2.1"
          strokeLinecap="round"
          pathLength={1}
          strokeDasharray="1"
          animate={{ strokeDashoffset: [0.7, 0, 0.7] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
        />
      </motion.svg>
    </span>
  );
}

export type HelpIconName =
  | 'tickets'
  | 'payments'
  | 'account'
  | 'refunds'
  | 'security'
  | 'organizers'
  | 'support'
  | 'faq';

/**
 * Ikon SVG bergerak khusus Help Center — konsisten dengan gaya garis #152955 / currentColor
 * halaman Home & Event Detail, animasi looping halus dan responsif terhadap prefers-reduced-motion.
 */
export function AnimatedHelpIcon({
  name,
  color = '#152955',
  className = 'h-7 w-7',
}: {
  name: HelpIconName;
  color?: string;
  className?: string;
}) {
  if (name === 'tickets') {
    return (
      <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${className}`}>
        <motion.svg
          viewBox="0 0 28 28"
          fill="none"
          className="h-full w-full"
          animate={{ rotate: [0, -7, 5, -2, 0], y: [0, -1.2, 0] }}
          transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
        >
          <path
            d="M4.25 9.25A1.75 1.75 0 0 1 6 7.5h16a1.75 1.75 0 0 1 1.75 1.75v2.35a2.4 2.4 0 0 0 0 4.8v2.35A1.75 1.75 0 0 1 22 20.5H6a1.75 1.75 0 0 1-1.75-1.75V16.4a2.4 2.4 0 0 0 0-4.8V9.25Z"
            stroke={color}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <motion.path
            d="M11 8v12"
            stroke={color}
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray="2.2 3"
            animate={{ opacity: [0.4, 1, 0.4] }}
            transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.path
            d="M14.75 12.25h4.75"
            stroke={color}
            strokeWidth="2.1"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            animate={{ strokeDashoffset: [0.7, 0, 0.7] }}
            transition={{ duration: 2.3, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.path
            d="M14.75 15.75h3.25"
            stroke={color}
            strokeWidth="2.1"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            animate={{ strokeDashoffset: [0.7, 0, 0.7] }}
            transition={{ duration: 2.3, repeat: Infinity, ease: 'easeInOut', delay: 0.3 }}
          />
        </motion.svg>
      </span>
    );
  }

  if (name === 'payments') {
    return (
      <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${className}`}>
        <motion.svg
          viewBox="0 0 28 28"
          fill="none"
          className="h-full w-full"
          animate={{ y: [0, -1.4, 0], rotate: [0, -2, 2, 0] }}
          transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
        >
          <rect
            x="3.75"
            y="6.75"
            width="20.5"
            height="14.5"
            rx="2.75"
            stroke={color}
            strokeWidth="2.1"
          />
          <motion.path
            d="M4 11.75h20"
            stroke={color}
            strokeWidth="2.1"
            pathLength={1}
            strokeDasharray="1"
            animate={{ strokeDashoffset: [0.6, 0, 0, 0.6] }}
            transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut', times: [0, 0.45, 0.85, 1] }}
          />
          <motion.path
            d="M7.75 16.5h4.5"
            stroke={color}
            strokeWidth="2.1"
            strokeLinecap="round"
            animate={{ opacity: [0.5, 1, 0.5] }}
            transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.circle
            cx="19.25"
            cy="16.5"
            r="1.4"
            fill={color}
            animate={{ scale: [0.85, 1.3, 0.85] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
          />
        </motion.svg>
      </span>
    );
  }

  if (name === 'account') {
    return (
      <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${className}`}>
        <svg viewBox="0 0 28 28" fill="none" className="h-full w-full">
          <motion.circle
            cx="12"
            cy="9.5"
            r="3.75"
            stroke={color}
            strokeWidth="2.1"
            animate={{ y: [0, -1, 0] }}
            transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
          />
          <path
            d="M4.75 21.75c.6-3.5 3.45-5.75 7.25-5.75s6.65 2.25 7.25 5.75"
            stroke={color}
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <motion.path
            d="m19 13.75 1.8 1.8 3.45-3.8"
            stroke={color}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1}
            strokeDasharray="1"
            animate={{ strokeDashoffset: [1, 0, 0, 1] }}
            transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut', times: [0, 0.4, 0.82, 1] }}
          />
        </svg>
      </span>
    );
  }

  if (name === 'refunds') {
    return (
      <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${className}`}>
        <motion.svg
          viewBox="0 0 28 28"
          fill="none"
          className="h-full w-full"
          animate={{ scale: [1, 1.04, 1] }}
          transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
        >
          <path
            d="M14 4.25 6 7.5v5.85c0 4.95 3.35 9.15 8 10.65 4.65-1.5 8-5.7 8-10.65V7.5L14 4.25Z"
            stroke={color}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <motion.path
            d="m10.5 14 2.35 2.35 4.65-4.85"
            stroke={color}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1}
            strokeDasharray="1"
            animate={{ strokeDashoffset: [1, 0, 0, 1] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut', times: [0, 0.42, 0.82, 1] }}
          />
        </motion.svg>
      </span>
    );
  }

  if (name === 'security') {
    return (
      <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${className}`}>
        <svg viewBox="0 0 28 28" fill="none" className="h-full w-full">
          {/* Animated lock shackle */}
          <motion.path
            d="M9.5 12V9.25a4.5 4.5 0 0 1 9 0V12"
            stroke={color}
            strokeWidth="2.1"
            strokeLinecap="round"
            animate={{ y: [0, -1.3, 0, 0] }}
            transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut', times: [0, 0.25, 0.5, 1] }}
          />
          <rect
            x="6.25"
            y="12"
            width="15.5"
            height="11.25"
            rx="2.75"
            stroke={color}
            strokeWidth="2.1"
          />
          <motion.circle
            cx="14"
            cy="17"
            r="1.35"
            fill={color}
            animate={{ scale: [0.85, 1.3, 0.85] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
          />
          <path
            d="M14 18.25v1.75"
            stroke={color}
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </span>
    );
  }

  if (name === 'organizers') {
    return (
      <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${className}`}>
        <motion.svg
          viewBox="0 0 28 28"
          fill="none"
          className="h-full w-full"
          animate={{ y: [0, -1.1, 0] }}
          transition={{ duration: 3.1, repeat: Infinity, ease: 'easeInOut' }}
        >
          <rect
            x="4.5"
            y="5.25"
            width="19"
            height="17.5"
            rx="2.5"
            stroke={color}
            strokeWidth="2.1"
          />
          <path d="M4.75 10.25h18.5" stroke={color} strokeWidth="2" />
          {/* Rising mini analytics bars */}
          <motion.path
            d="M9.25 18.75v-3"
            stroke={color}
            strokeWidth="2.2"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            animate={{ strokeDashoffset: [0.7, 0, 0.7] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.path
            d="M14 18.75v-5"
            stroke={color}
            strokeWidth="2.2"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            animate={{ strokeDashoffset: [0.7, 0, 0.7] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut', delay: 0.25 }}
          />
          <motion.path
            d="M18.75 18.75v-4"
            stroke={color}
            strokeWidth="2.2"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            animate={{ strokeDashoffset: [0.7, 0, 0.7] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut', delay: 0.5 }}
          />
        </motion.svg>
      </span>
    );
  }

  if (name === 'support') {
    return (
      <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${className}`}>
        <motion.svg
          viewBox="0 0 28 28"
          fill="none"
          className="h-full w-full"
          animate={{ rotate: [0, -5, 5, 0] }}
          transition={{ duration: 3.5, repeat: Infinity, ease: 'easeInOut' }}
        >
          <path
            d="M5.5 15.5v-1.75a8.5 8.5 0 0 1 17 0v1.75"
            stroke={color}
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <rect x="4.25" y="14.25" width="3.75" height="6.5" rx="1.75" stroke={color} strokeWidth="2.1" />
          <rect x="20" y="14.25" width="3.75" height="6.5" rx="1.75" stroke={color} strokeWidth="2.1" />
          <motion.path
            d="M21.75 20.75a3.25 3.25 0 0 1-3.25 3.25H15"
            stroke={color}
            strokeWidth="2.1"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            animate={{ strokeDashoffset: [0.65, 0, 0.65] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
          />
        </motion.svg>
      </span>
    );
  }

  // 'faq'
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${className}`}>
      <motion.svg
        viewBox="0 0 28 28"
        fill="none"
        className="h-full w-full"
        animate={{ y: [0, -1.2, 0] }}
        transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
      >
        <path
          d="M5.25 7A2.25 2.25 0 0 1 7.5 4.75h13A2.25 2.25 0 0 1 22.75 7v10.5A2.25 2.25 0 0 1 20.5 19.75h-7.25L8 23.25v-3.5h-.5A2.25 2.25 0 0 1 5.25 17.5V7Z"
          stroke={color}
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
        <motion.path
          d="M11.6 10.3a2.45 2.45 0 0 1 4.65 1.05c0 1.4-2.25 1.7-2.25 3"
          stroke={color}
          strokeWidth="2.1"
          strokeLinecap="round"
          pathLength={1}
          strokeDasharray="1"
          animate={{ strokeDashoffset: [0.7, 0, 0, 0.7] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut', times: [0, 0.45, 0.85, 1] }}
        />
        <motion.circle
          cx="14"
          cy="16.75"
          r="1.15"
          fill={color}
          animate={{ scale: [0.8, 1.25, 0.8] }}
          transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
        />
      </motion.svg>
    </span>
  );
}

export type CheckoutIconName = 'checkout' | 'ticket' | 'buyer' | 'attendees' | 'payment' | 'confirm';

/**
 * Ikon SVG bergerak untuk halaman Checkout — 100% konsisten dengan style Lottie di halaman Home
 * (monokrom navy #152955, stroke bulat 2.1, animasi trim-path, tilt & pulse halus).
 */
export function AnimatedCheckoutIcon({
  name,
  className = 'h-6 w-6 sm:h-7 sm:w-7',
}: {
  name: CheckoutIconName;
  className?: string;
}) {
  const stroke = '#152955';

  if (name === 'checkout') {
    return (
      <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${className}`}>
        <motion.svg
          viewBox="0 0 28 28"
          fill="none"
          className="h-full w-full"
          animate={{ rotate: [0, -6, 5, -2, 0], y: [0, -1.2, 0] }}
          transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
        >
          <path
            d="M4.25 9.25A1.75 1.75 0 0 1 6 7.5h16a1.75 1.75 0 0 1 1.75 1.75v2.35a2.4 2.4 0 0 0 0 4.8v2.35A1.75 1.75 0 0 1 22 20.5H6a1.75 1.75 0 0 1-1.75-1.75V16.4a2.4 2.4 0 0 0 0-4.8V9.25Z"
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <motion.path
            d="M11 8v12"
            stroke={stroke}
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray="2.2 3"
            animate={{ opacity: [0.4, 1, 0.4] }}
            transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.path
            d="M14.2 14.2l1.8 1.8 3.6-3.8"
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1}
            strokeDasharray="1"
            animate={{ strokeDashoffset: [1, 0, 0, 1] }}
            transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut', times: [0, 0.35, 0.8, 1] }}
          />
        </motion.svg>
      </span>
    );
  }

  if (name === 'ticket') {
    return <AnimatedDetailIcon name="tickets" className={className} />;
  }

  if (name === 'buyer') {
    return (
      <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${className}`}>
        <motion.svg
          viewBox="0 0 28 28"
          fill="none"
          className="h-full w-full"
          animate={{ y: [0, -1.2, 0] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
        >
          <rect x="3.5" y="5.5" width="21" height="17" rx="3" stroke={stroke} strokeWidth="2.1" />
          <circle cx="10.25" cy="12" r="2.4" stroke={stroke} strokeWidth="2.1" />
          <path d="M6.8 18.5c.7-2 2.1-2.8 3.45-2.8s2.75.8 3.45 2.8" stroke={stroke} strokeWidth="2.1" strokeLinecap="round" />
          <motion.path
            d="M16.25 11.25h5"
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            animate={{ strokeDashoffset: [0.8, 0, 0, 0.8] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.path
            d="M16.25 15.25h3.5"
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            animate={{ strokeDashoffset: [0.85, 0, 0, 0.85] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut', delay: 0.25 }}
          />
        </motion.svg>
      </span>
    );
  }

  if (name === 'attendees') {
    return (
      <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${className}`}>
        <motion.svg viewBox="0 0 28 28" fill="none" className="h-full w-full">
          <motion.g
            animate={{ y: [0, -1.4, 0] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
          >
            <circle cx="10.5" cy="9.75" r="3.25" stroke={stroke} strokeWidth="2.1" />
            <path d="M4.5 21.5c.8-3.4 3.2-5 6-5s5.2 1.6 6 5" stroke={stroke} strokeWidth="2.1" strokeLinecap="round" />
          </motion.g>
          <motion.g
            animate={{ y: [0, -1.4, 0] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut', delay: 0.4 }}
          >
            <circle cx="19.25" cy="11" r="2.4" stroke={stroke} strokeWidth="2.1" />
            <path d="M18.2 16.75c2.2.3 4.2 1.65 4.9 4.5" stroke={stroke} strokeWidth="2.1" strokeLinecap="round" />
          </motion.g>
        </motion.svg>
      </span>
    );
  }

  if (name === 'payment') {
    return (
      <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${className}`}>
        <motion.svg
          viewBox="0 0 28 28"
          fill="none"
          className="h-full w-full"
          animate={{ rotate: [0, -3, 3, 0] }}
          transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
        >
          <rect x="3.5" y="6.25" width="21" height="15.5" rx="3" stroke={stroke} strokeWidth="2.1" />
          <path d="M3.5 11.25h21" stroke={stroke} strokeWidth="2.1" />
          <motion.rect
            x="7"
            y="14.75"
            width="5"
            height="3"
            rx="0.9"
            stroke={stroke}
            strokeWidth="1.9"
            animate={{ opacity: [0.45, 1, 0.45] }}
            transition={{ duration: 1.9, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.path
            d="M15.75 16.25h5"
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            animate={{ strokeDashoffset: [0.75, 0, 0.75] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
          />
        </motion.svg>
      </span>
    );
  }

  // 'confirm' — monochrome navy shield with drawing checkmark
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${className}`}>
      <motion.svg
        viewBox="0 0 28 28"
        fill="none"
        className="h-full w-full"
        animate={{ y: [0, -1.2, 0] }}
        transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
      >
        <path
          d="M14 3.5 22 6.8v6.1c0 5.3-3.45 9.75-8 11.6-4.55-1.85-8-6.3-8-11.6V6.8L14 3.5Z"
          stroke={stroke}
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
        <motion.path
          d="M10.2 14.3 12.8 16.9 18 11.5"
          stroke={stroke}
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
          strokeDasharray="1"
          animate={{ strokeDashoffset: [1, 0, 0, 1] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut', times: [0, 0.35, 0.8, 1] }}
        />
      </motion.svg>
    </span>
  );
}

export type PageIconName = 'discover' | 'mytickets' | 'categories';

/**
 * Ikon SVG bergerak konsisten dengan style Lottie di halaman Home (#152955, stroke bulat 2.1)
 * untuk judul halaman Discover/Explore, My Tickets, dan Event Categories.
 */
export function AnimatedPageIcon({
  name,
  className = 'h-7 w-7 sm:h-8 sm:w-8',
}: {
  name: PageIconName;
  className?: string;
}) {
  const stroke = '#152955';

  if (name === 'discover') {
    return (
      <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${className}`}>
        <motion.svg
          viewBox="0 0 28 28"
          fill="none"
          className="h-full w-full"
          animate={{ y: [0, -1.2, 0] }}
          transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
        >
          <circle cx="14" cy="14" r="9.75" stroke={stroke} strokeWidth="2.1" />
          {/* Jarum kompas berputar halus mencari event */}
          <motion.polygon
            points="17.8,10.2 15.6,15.6 10.2,17.8 12.4,12.4"
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
            style={{ originX: '14px', originY: '14px' }}
            animate={{ rotate: [0, 32, -22, 12, 0] }}
            transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.circle
            cx="14"
            cy="14"
            r="1.15"
            fill={stroke}
            animate={{ scale: [0.85, 1.25, 0.85] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
          />
        </motion.svg>
      </span>
    );
  }

  if (name === 'mytickets') {
    return <AnimatedDetailIcon name="tickets" className={className} />;
  }

  // 'categories' — grid 2x2 kategori dengan satu tile berayun halus
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${className}`}>
      <motion.svg
        viewBox="0 0 28 28"
        fill="none"
        className="h-full w-full"
        animate={{ y: [0, -1.1, 0] }}
        transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
      >
        <motion.rect
          x="4.25"
          y="4.25"
          width="8"
          height="8"
          rx="2.1"
          stroke={stroke}
          strokeWidth="2.1"
          animate={{ scale: [1, 0.92, 1] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
          style={{ originX: '8.25px', originY: '8.25px' }}
        />
        <motion.rect
          x="15.75"
          y="4.25"
          width="8"
          height="8"
          rx="2.1"
          stroke={stroke}
          strokeWidth="2.1"
          animate={{ rotate: [0, 14, -8, 0], scale: [1, 1.06, 1] }}
          transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut', delay: 0.25 }}
          style={{ originX: '19.75px', originY: '8.25px' }}
        />
        <motion.rect
          x="4.25"
          y="15.75"
          width="8"
          height="8"
          rx="2.1"
          stroke={stroke}
          strokeWidth="2.1"
          animate={{ scale: [1, 0.92, 1] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut', delay: 0.5 }}
          style={{ originX: '8.25px', originY: '19.75px' }}
        />
        <motion.rect
          x="15.75"
          y="15.75"
          width="8"
          height="8"
          rx="2.1"
          stroke={stroke}
          strokeWidth="2.1"
          animate={{ scale: [1, 0.92, 1] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut', delay: 0.75 }}
          style={{ originX: '19.75px', originY: '19.75px' }}
        />
      </motion.svg>
    </span>
  );
}
