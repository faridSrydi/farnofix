import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CalendarDays, MapPin } from 'lucide-react';
import type { EventItem } from '../../types';
import { formatDate, formatPrice, minPrice, ticketStatus } from '../../utils';
import { StatusBadge } from '../ui/primitives';
import { EventPoster } from './EventPoster';

interface Props {
  event: EventItem;
  variant?: 'mobile' | 'desktop';
}

/** Tile event horizontal. Mobile: kartu putih kecil. Desktop: poster landscape dengan hover lift. */
export function EventTile({ event, variant = 'mobile' }: Props) {
  const desk = variant === 'desktop';
  return (
    <motion.div
      whileTap={desk ? undefined : { scale: 0.97 }}
      className="h-full"
    >
      <Link
        to={`/event/${event.slug}`}
        className={`group flex h-full flex-col transition-transform duration-300 ease-out ${
          desk ? 'hover:-translate-y-1' : 'rounded-2xl bg-white p-2 shadow-soft ring-1 ring-black/[0.04]'
        }`}
      >
        <div className="relative overflow-hidden rounded-xl shadow-[0_4px_14px_rgba(16,32,65,0.08)] transition-shadow duration-300 ease-out group-hover:shadow-[0_14px_30px_rgba(16,32,65,0.18)]">
          <EventPoster
            event={event}
            ratio="aspect-[4/3]"
            className="rounded-xl"
          />
          {desk && (
            <div className="absolute left-3 top-3">
              <StatusBadge value={ticketStatus(event)} />
            </div>
          )}
        </div>
        <div className={`flex flex-1 flex-col ${desk ? 'px-1 pt-4' : 'px-1.5 pb-1.5 pt-3'}`}>
          <h3 className={`line-clamp-2 font-semibold leading-snug text-ink-900 transition-colors duration-300 group-hover:text-brand-600 ${desk ? 'text-base' : 'text-[15px]'}`}>
            {event.title}
          </h3>
          <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-500">
            <CalendarDays className="h-3.5 w-3.5 shrink-0" />
            {formatDate(event.startDate, { weekday: 'short', day: 'numeric', month: 'short' })}
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-500">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            {event.city}
          </p>
          <p className={`mt-auto pt-3 font-semibold text-brand-700 ${desk ? '' : 'text-[15px]'}`}>
            {formatPrice(minPrice(event))}
          </p>
        </div>
      </Link>
    </motion.div>
  );
}
