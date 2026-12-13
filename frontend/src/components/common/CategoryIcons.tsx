import { useId } from 'react';
import type { CategoryId } from '../../types';

interface CategoryArtworkProps {
  id: CategoryId;
  className?: string;
}

/**
 * Ikon SVG kustom berlapis (duotone + glass highlight) untuk setiap kategori event Farnovix.
 * Menggunakan palet biru utama yang konsisten dengan aksen kilau yang ekspresif.
 */
export function CategoryArtwork({ id, className = 'h-14 w-14' }: CategoryArtworkProps) {
  const uid = useId().replace(/:/g, '');
  const bg = `${uid}-bg`;
  const glow = `${uid}-glow`;
  const glass = `${uid}-glass`;
  const accent = `${uid}-accent`;

  switch (id) {
    case 'musik':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={bg} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#3B82F6" />
              <stop offset="55%" stopColor="#2563EB" />
              <stop offset="100%" stopColor="#1E3A8A" />
            </linearGradient>
            <radialGradient id={glow} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(20 16) rotate(45) scale(36)">
              <stop stopColor="#93C5FD" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#93C5FD" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={glass} x1="12" y1="18" x2="36" y2="48" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FFFFFF" stopOpacity="0.96" />
              <stop offset="100%" stopColor="#DBEAFE" stopOpacity="0.88" />
            </linearGradient>
            <linearGradient id={accent} x1="34" y1="22" x2="52" y2="44" gradientUnits="userSpaceOnUse">
              <stop stopColor="#60A5FA" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#0F172A" stopOpacity="0.55" />
            </linearGradient>
          </defs>
          <rect x="2" y="2" width="60" height="60" rx="18" fill={`url(#${bg})`} />
          <rect x="2" y="2" width="60" height="60" rx="18" fill={`url(#${glow})`} />
          <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="17.25" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="1.5" />
          {/* Vinyl record peeking out on the right */}
          <circle cx="40" cy="34" r="12.5" fill={`url(#${accent})`} stroke="#FFFFFF" strokeOpacity="0.38" strokeWidth="1.2" />
          <circle cx="40" cy="34" r="8.5" stroke="#FFFFFF" strokeOpacity="0.26" strokeWidth="1" strokeDasharray="3 2.5" />
          <circle cx="40" cy="34" r="4.2" fill="#FDE047" />
          <circle cx="40" cy="34" r="1.5" fill="#1E3A8A" />
          {/* Frosted white album sleeve */}
          <rect x="13" y="19" width="25" height="28" rx="6" fill={`url(#${glass})`} />
          {/* Musical beamed notes inside sleeve */}
          <path d="M23.5 37.5V26.5L32.5 24.5V35.2" stroke="#1D4ED8" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="21" cy="37.8" r="2.8" fill="#1D4ED8" />
          <circle cx="30" cy="35.6" r="2.8" fill="#1D4ED8" />
          {/* Mini floating soundwave & spark */}
          <path d="M47 15.5L48.1 18.2L50.8 19.3L48.1 20.4L47 23.1L45.9 20.4L43.2 19.3L45.9 18.2L47 15.5Z" fill="#FDE047" />
          <rect x="16" y="50" width="4" height="2.4" rx="1.2" fill="#FFFFFF" fillOpacity="0.45" />
          <rect x="22" y="50" width="9" height="2.4" rx="1.2" fill="#FFFFFF" fillOpacity="0.7" />
        </svg>
      );

    case 'pameran':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={bg} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#4F46E5" />
              <stop offset="52%" stopColor="#2563EB" />
              <stop offset="100%" stopColor="#1E3A8A" />
            </linearGradient>
            <linearGradient id={glow} x1="32" y1="11" x2="32" y2="48" gradientUnits="userSpaceOnUse">
              <stop stopColor="#BAE6FD" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#BAE6FD" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={glass} x1="15" y1="20" x2="49" y2="45" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FFFFFF" stopOpacity="0.97" />
              <stop offset="100%" stopColor="#DBEAFE" stopOpacity="0.9" />
            </linearGradient>
          </defs>
          <rect x="2" y="2" width="60" height="60" rx="18" fill={`url(#${bg})`} />
          <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="17.25" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="1.5" />
          {/* Gallery overhead spotlight beam */}
          <path d="M27 12.5H37L51 45H13L27 12.5Z" fill={`url(#${glow})`} />
          <rect x="25.5" y="10" width="13" height="3.4" rx="1.7" fill="#FFFFFF" fillOpacity="0.9" />
          {/* Gallery framed artwork */}
          <rect x="14" y="19" width="36" height="26" rx="5.5" fill={`url(#${glass})`} />
          {/* Inner abstract art canvas */}
          <rect x="18" y="23" width="28" height="18" rx="3" fill="#1E40AF" fillOpacity="0.16" />
          <circle cx="39.5" cy="28.5" r="3.2" fill="#FBBF24" />
          <path d="M18 38.5L25.8 30.2C26.7 29.2 28.2 29.2 29.1 30.2L34.5 36.2L37.4 33.4C38.2 32.6 39.5 32.7 40.3 33.5L46 39.5V38C46 39.7 44.7 41 43 41H21C19.3 41 18 39.7 18 38.5Z" fill="#2563EB" />
          <path d="M18 39.2L25.5 32.6L32.8 41H20.5C19.1 41 18 40.2 18 39.2Z" fill="#1E3A8A" fillOpacity="0.7" />
          {/* Exhibition plaque / caption bar */}
          <rect x="23" y="49" width="18" height="2.8" rx="1.4" fill="#FFFFFF" fillOpacity="0.72" />
        </svg>
      );

    case 'teater':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={bg} x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#2563EB" />
              <stop offset="55%" stopColor="#1D4ED8" />
              <stop offset="100%" stopColor="#172554" />
            </linearGradient>
            <radialGradient id={glow} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(32 14) rotate(90) scale(34)">
              <stop stopColor="#93C5FD" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#93C5FD" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={glass} x1="12" y1="18" x2="36" y2="48" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#DBEAFE" />
            </linearGradient>
          </defs>
          <rect x="2" y="2" width="60" height="60" rx="18" fill={`url(#${bg})`} />
          <rect x="2" y="2" width="60" height="60" rx="18" fill={`url(#${glow})`} />
          <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="17.25" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="1.5" />
          {/* Stage curtain valance curves */}
          <path d="M2 14C11 14 15 9 18 2H2V14Z" fill="#FFFFFF" fillOpacity="0.14" />
          <path d="M62 14C53 14 49 9 46 2H62V14Z" fill="#FFFFFF" fillOpacity="0.14" />
          {/* Back mask (Tragedy - frosted glass) */}
          <g transform="translate(4 2) rotate(9 40 34)">
            <path d="M28 22.5C28 20.6 29.6 19 31.5 19H46.5C48.4 19 50 20.6 50 22.5V31.5C50 38.2 45.1 43.8 39 44.8C32.9 43.8 28 38.2 28 31.5V22.5Z" fill="#FFFFFF" fillOpacity="0.3" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="1.2" />
            <path d="M33.5 29.5C34.5 28.5 36 28.5 37 29.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M41 29.5C42 28.5 43.5 28.5 44.5 29.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M35 37.5C36.8 35.6 41.2 35.6 43 37.5" stroke="#FFFFFF" strokeWidth="1.9" strokeLinecap="round" />
          </g>
          {/* Front mask (Comedy - crisp white) */}
          <g transform="rotate(-8 25 32)">
            <path d="M13 21.5C13 19.6 14.6 18 16.5 18H33.5C35.4 18 37 19.6 37 21.5V31.5C37 38.9 31.7 45 25 46C18.3 45 13 38.9 13 31.5V21.5Z" fill={`url(#${glass})`} />
            <path d="M18.2 28.8C19.3 27.2 21.4 27.2 22.5 28.8" stroke="#1D4ED8" strokeWidth="2.1" strokeLinecap="round" />
            <path d="M27.5 28.8C28.6 27.2 30.7 27.2 31.8 28.8" stroke="#1D4ED8" strokeWidth="2.1" strokeLinecap="round" />
            <path d="M19.2 34.8C21 38.6 29 38.6 30.8 34.8H19.2Z" fill="#1D4ED8" />
          </g>
          {/* Spotlight sparkle */}
          <path d="M49.5 12L50.7 14.8L53.5 16L50.7 17.2L49.5 20L48.3 17.2L45.5 16L48.3 14.8L49.5 12Z" fill="#FDE047" />
        </svg>
      );

    case 'olahraga':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={bg} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0284C7" />
              <stop offset="50%" stopColor="#2563EB" />
              <stop offset="100%" stopColor="#1E3A8A" />
            </linearGradient>
            <radialGradient id={glow} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(42 20) rotate(130) scale(36)">
              <stop stopColor="#7DD3FC" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#7DD3FC" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={glass} x1="18" y1="18" x2="46" y2="46" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#BFDBFE" />
            </linearGradient>
          </defs>
          <rect x="2" y="2" width="60" height="60" rx="18" fill={`url(#${bg})`} />
          <rect x="2" y="2" width="60" height="60" rx="18" fill={`url(#${glow})`} />
          <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="17.25" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="1.5" />
          {/* Aerodynamic orbital motion ring */}
          <ellipse cx="32" cy="33" rx="22" ry="9.5" transform="rotate(-24 32 33)" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="2" strokeDasharray="18 5 6 5" strokeLinecap="round" />
          {/* Speed motion lines */}
          <path d="M11 42H18" stroke="#7DD3FC" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M14 47H23" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="2" strokeLinecap="round" />
          {/* Dynamic athletic sphere with curved seam */}
          <circle cx="33" cy="32" r="12.5" fill={`url(#${glass})`} />
          <path d="M23.5 24.5C29 27.2 31.8 34.5 29.8 43.6" stroke="#2563EB" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M43.8 26.2C38.2 29.4 36.2 35.8 39.2 42.2" stroke="#2563EB" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M21.2 33.8C28.5 31.2 37.5 31.4 45.2 35.2" stroke="#2563EB" strokeWidth="2.1" strokeLinecap="round" />
          {/* Energy lightning accent */}
          <path d="M47 13L41.8 21.2H46L44.2 27.5L51 18.8H46.8L47 13Z" fill="#FDE047" />
        </svg>
      );

    case 'wisata':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={bg} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0EA5E9" />
              <stop offset="55%" stopColor="#2563EB" />
              <stop offset="100%" stopColor="#1E3A8A" />
            </linearGradient>
            <linearGradient id={glass} x1="16" y1="24" x2="44" y2="48" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#DBEAFE" />
            </linearGradient>
          </defs>
          <rect x="2" y="2" width="60" height="60" rx="18" fill={`url(#${bg})`} />
          <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="17.25" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="1.5" />
          {/* Rising sun with soft halo */}
          <circle cx="43.5" cy="21.5" r="9.5" fill="#FDE047" fillOpacity="0.22" />
          <circle cx="43.5" cy="21.5" r="5.6" fill="#FCD34D" />
          {/* Compass star in the sky */}
          <path d="M18.5 14L19.6 17L22.6 18.1L19.6 19.2L18.5 22.2L17.4 19.2L14.4 18.1L17.4 17L18.5 14Z" fill="#FFFFFF" fillOpacity="0.9" />
          {/* Back scenic ridge (frosted glass) */}
          <path d="M26 47L38.2 27.6C39.2 26.1 41.4 26.1 42.4 27.6L53 44.5C53.9 45.9 52.9 47.8 51.2 47.8H26V47Z" fill="#FFFFFF" fillOpacity="0.34" />
          {/* Main front mountain peak */}
          <path d="M12.6 47.8C11 47.8 10 46 10.9 44.6L25 22.4C26 20.8 28.3 20.8 29.3 22.4L43.4 44.6C44.3 46 43.3 47.8 41.7 47.8H12.6Z" fill={`url(#${glass})`} />
          {/* Winding scenic trail / river ribbon */}
          <path d="M27.1 29.5C25.5 32.5 29.5 34.5 27.2 38.2C25.4 41.1 27.6 44.2 30.8 47.8H24.2C22.4 44.4 22.2 41 24.4 37.8C26.2 35.1 24.4 32.5 27.1 29.5Z" fill="#2563EB" fillOpacity="0.82" />
        </svg>
      );

    case 'talkshow':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={bg} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#3B82F6" />
              <stop offset="55%" stopColor="#1D4ED8" />
              <stop offset="100%" stopColor="#172554" />
            </linearGradient>
            <linearGradient id={glass} x1="16" y1="16" x2="36" y2="48" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#DBEAFE" />
            </linearGradient>
          </defs>
          <rect x="2" y="2" width="60" height="60" rx="18" fill={`url(#${bg})`} />
          <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="17.25" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="1.5" />
          {/* Floating speech bubble top right */}
          <path d="M35 16.5C35 14 37 12 39.5 12H48.5C51 12 53 14 53 16.5V22.5C53 25 51 27 48.5 27H41.8L37.5 30.2V27H39.5C37 27 35 25 35 22.5V16.5Z" fill="#FFFFFF" fillOpacity="0.28" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="1.2" />
          <circle cx="40.5" cy="19.5" r="1.4" fill="#FDE047" />
          <circle cx="44.2" cy="19.5" r="1.4" fill="#FFFFFF" />
          <circle cx="47.9" cy="19.5" r="1.4" fill="#FFFFFF" />
          {/* Studio condenser microphone */}
          <rect x="20.5" y="16" width="12" height="19.5" rx="6" fill={`url(#${glass})`} />
          <path d="M23.5 22H29.5M23.5 26H29.5" stroke="#2563EB" strokeWidth="1.9" strokeLinecap="round" />
          {/* Microphone cradle & stand */}
          <path d="M16 28.5C16 34.3 20.7 39 26.5 39C32.3 39 37 34.3 37 28.5" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M26.5 39V47.5M20.5 47.5H32.5" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
          {/* Radiating live soundwaves */}
          <path d="M41.5 33.5C43.5 35.8 43.5 39.2 41.5 41.5" stroke="#93C5FD" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M46 30.5C49.5 34.5 49.5 40.5 46 44.5" stroke="#93C5FD" strokeOpacity="0.65" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );

    case 'workshop':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={bg} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#2563EB" />
              <stop offset="55%" stopColor="#1E40AF" />
              <stop offset="100%" stopColor="#312E81" />
            </linearGradient>
            <radialGradient id={glow} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(32 26) rotate(90) scale(22)">
              <stop stopColor="#FDE047" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#FDE047" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={glass} x1="20" y1="14" x2="44" y2="44" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#DBEAFE" />
            </linearGradient>
          </defs>
          <rect x="2" y="2" width="60" height="60" rx="18" fill={`url(#${bg})`} />
          <rect x="2" y="2" width="60" height="60" rx="18" fill={`url(#${glow})`} />
          <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="17.25" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="1.5" />
          {/* Idea spark rays */}
          <path d="M32 9.5V13M16.5 16L19 18.5M47.5 16L45 18.5M12.5 28H16M48 28H51.5" stroke="#FDE047" strokeWidth="2.3" strokeLinecap="round" />
          {/* Creative lightbulb body */}
          <path d="M32 16C24.8 16 19.5 21.5 19.5 28.2C19.5 32.5 21.8 36 25 38.3C25.8 38.9 26.3 39.8 26.4 40.8L26.6 42.5H37.4L37.6 40.8C37.7 39.8 38.2 38.9 39 38.3C42.2 36 44.5 32.5 44.5 28.2C44.5 21.5 39.2 16 32 16Z" fill={`url(#${glass})`} />
          {/* Glowing inner filament / pen nib motif */}
          <path d="M32 23L36 30.5L32 34L28 30.5L32 23Z" fill="#2563EB" />
          <circle cx="32" cy="29.5" r="1.6" fill="#FDE047" />
          {/* Bulb base */}
          <rect x="26.5" y="44.8" width="11" height="2.8" rx="1.4" fill="#FFFFFF" fillOpacity="0.88" />
          <rect x="28.5" y="49.2" width="7" height="2.6" rx="1.3" fill="#93C5FD" />
        </svg>
      );

    case 'kompetisi':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={bg} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#3B82F6" />
              <stop offset="52%" stopColor="#1D4ED8" />
              <stop offset="100%" stopColor="#1E3A8A" />
            </linearGradient>
            <radialGradient id={glow} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(32 26) rotate(90) scale(24)">
              <stop stopColor="#93C5FD" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#93C5FD" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={glass} x1="20" y1="15" x2="44" y2="48" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#DBEAFE" />
            </linearGradient>
          </defs>
          <rect x="2" y="2" width="60" height="60" rx="18" fill={`url(#${bg})`} />
          <rect x="2" y="2" width="60" height="60" rx="18" fill={`url(#${glow})`} />
          <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="17.25" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="1.5" />
          {/* Trophy handles */}
          <path d="M21 20H15.5C14.7 20 14 20.7 14 21.5V24C14 28.2 17 31.6 21 32.3" stroke="#FFFFFF" strokeOpacity="0.72" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M43 20H48.5C49.3 20 50 20.7 50 21.5V24C50 28.2 47 31.6 43 32.3" stroke="#FFFFFF" strokeOpacity="0.72" strokeWidth="2.5" strokeLinecap="round" />
          {/* Sculpted chalice cup */}
          <path d="M20.5 16.5C20.5 15.7 21.2 15 22 15H42C42.8 15 43.5 15.7 43.5 16.5V26.5C43.5 33 38.4 38.2 32 38.2C25.6 38.2 20.5 33 20.5 26.5V16.5Z" fill={`url(#${glass})`} />
          {/* Trophy stem & pedestal */}
          <rect x="29.5" y="37.5" width="5" height="7" fill="#DBEAFE" />
          <path d="M22.5 47.5C22.5 45.6 24 44 26 44H38C40 44 41.5 45.6 41.5 47.5V49H22.5V47.5Z" fill="#FFFFFF" />
          {/* Golden champion star */}
          <path d="M32 20.2L33.7 23.7L37.6 24.3L34.8 27L35.5 30.8L32 29L28.5 30.8L29.2 27L26.4 24.3L30.3 23.7L32 20.2Z" fill="#FBBF24" />
          {/* Celebratory sparkles */}
          <circle cx="16.5" cy="14" r="1.6" fill="#FDE047" />
          <path d="M48.5 11L49.3 13L51.3 13.8L49.3 14.6L48.5 16.6L47.7 14.6L45.7 13.8L47.7 13L48.5 11Z" fill="#FDE047" />
        </svg>
      );

    case 'lainnya':
    default:
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={bg} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="50%" stopColor="#2563EB" />
              <stop offset="100%" stopColor="#3730A3" />
            </linearGradient>
            <linearGradient id={glass} x1="14" y1="22" x2="48" y2="46" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#DBEAFE" />
            </linearGradient>
          </defs>
          <rect x="2" y="2" width="60" height="60" rx="18" fill={`url(#${bg})`} />
          <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="17.25" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="1.5" />
          {/* Background tilted frosted ticket */}
          <rect x="16" y="19" width="32" height="20" rx="5" transform="rotate(-12 32 29)" fill="#FFFFFF" fillOpacity="0.28" stroke="#FFFFFF" strokeOpacity="0.5" strokeWidth="1.2" />
          {/* Foreground perforated event ticket stub */}
          <g transform="rotate(6 32 36)">
            <path d="M14 27C14 25.3 15.3 24 17 24H47C48.7 24 50 25.3 50 27V31.2C48.2 31.5 46.8 33 46.8 34.8C46.8 36.6 48.2 38.1 50 38.4V42.5C50 44.2 48.7 45.5 47 45.5H17C15.3 45.5 14 44.2 14 42.5V38.4C15.8 38.1 17.2 36.6 17.2 34.8C17.2 33 15.8 31.5 14 31.2V27Z" fill={`url(#${glass})`} />
            <path d="M36 26.5V43" stroke="#2563EB" strokeOpacity="0.35" strokeWidth="1.6" strokeDasharray="2.5 2.5" strokeLinecap="round" />
            <rect x="20.5" y="31.5" width="11.5" height="2.6" rx="1.3" fill="#2563EB" />
            <rect x="20.5" y="36.2" width="7.5" height="2.2" rx="1.1" fill="#60A5FA" />
          </g>
          {/* Floating creative starlight sparkles */}
          <path d="M46 11.5L47.5 15.5L51.5 17L47.5 18.5L46 22.5L44.5 18.5L40.5 17L44.5 15.5L46 11.5Z" fill="#FDE047" />
          <path d="M16.5 13L17.4 15.2L19.6 16.1L17.4 17L16.5 19.2L15.6 17L13.4 16.1L15.6 15.2L16.5 13Z" fill="#FFFFFF" fillOpacity="0.88" />
        </svg>
      );
  }
}
