import type { EventItem } from '../../types';
import { CATEGORY_ICON } from '../../utils/icons';

interface Props {
  event: EventItem;
  className?: string;
  /** Rasio poster. Default 4:5 untuk grid, pakai aspect-[4/3] untuk tile horizontal. */
  ratio?: string;
}

export function EventPoster({ event, className = '', ratio = 'aspect-[4/5]' }: Props) {
  const Icon = CATEGORY_ICON[event.category];
  const hasImg = Boolean(event.posterImage);
  return (
    <div
      className={`relative ${ratio} overflow-hidden rounded-2xl ${className}`}
      style={{ background: `linear-gradient(145deg, ${event.posterFrom}, ${event.posterTo})` }}
    >
      {hasImg && (
        <img
          src={event.posterImage}
          alt={event.title}
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover transition-[transform,filter] duration-500 ease-out group-hover:scale-[1.06] group-hover:brightness-[1.04] group-hover:saturate-[1.08]"
        />
      )}
      {!hasImg && (
        <>
          <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/0 to-transparent" />
          <div className="absolute left-3.5 top-3.5 rounded-lg bg-white/20 p-1.5 backdrop-blur-sm">
            <Icon className="h-4 w-4 text-white" />
          </div>
          <div className="absolute inset-x-3.5 bottom-3.5">
            <p className="line-clamp-3 text-base font-semibold leading-snug tracking-tightest text-white">{event.title}</p>
          </div>
        </>
      )}
      {/* Kilau cahaya diagonal ala loket.com saat kartu di-hover */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 -translate-x-full bg-[linear-gradient(115deg,rgba(255,255,255,0)_30%,rgba(255,255,255,0.28)_50%,rgba(255,255,255,0)_72%)] opacity-0 transition-[transform,opacity] duration-500 ease-out group-hover:translate-x-full group-hover:opacity-100"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/15 via-transparent to-transparent opacity-0 transition-opacity duration-300 ease-out group-hover:opacity-100"
      />
    </div>
  );
}
