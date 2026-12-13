import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import type { EventItem } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../lib/i18n';
import { minPrice } from '../../utils';
import { EventPoster } from './EventPoster';

/** Kartu event horizontal: poster landscape, lokasi, judul, penyelenggara, dan harga mulai. */
export function EventCard({ event }: { event: EventItem }) {
  const organizer = useAppStore((s) => s.organizers.find((o) => o.id === event.organizerId));
  const { tr, formatPrice } = useI18n();
  return (
    <motion.article className="group flex h-full flex-col transition-transform duration-300 ease-out hover:-translate-y-1">
      <Link to={`/event/${event.slug}`} className="block">
        <EventPoster
          event={event}
          ratio="aspect-[9/4]"
          className="rounded-xl shadow-[0_4px_14px_rgba(16,32,65,0.08)] transition-[transform,box-shadow] duration-300 ease-out group-hover:shadow-[0_18px_30px_-18px_rgba(0,73,204,0.65)]"
        />
      </Link>
      <div className="flex flex-1 flex-col pt-2.5 md:pt-3">
        <Link to={`/event/${event.slug}`} className="block">
          <p className="text-[11px] font-medium text-brand-700 md:text-[13px]">{event.city}</p>
          <h3 className="mt-1 line-clamp-1 transform-gpu text-[13px] font-semibold text-ink-900 transition-[color,transform,text-shadow] duration-300 ease-out group-hover:text-brand-600 group-hover:[text-shadow:0_8px_18px_rgba(0,73,204,0.18)] md:text-[15px]">
            {event.title}
          </h3>
        </Link>
        {organizer && (
          <Link
            to={`/organizers/${organizer.slug || organizer.id}`}
            className="mt-1 flex w-fit max-w-full items-center gap-1.5 text-[11px] text-ink-500 transition-colors hover:text-brand-600 hover:underline md:text-[13px]"
          >
            {organizer.logoUrl && (
              <img
                src={organizer.logoUrl}
                alt={organizer.name}
                className="h-4 w-4 shrink-0 rounded-full border border-slate-200 bg-white object-contain"
              />
            )}
            <span className="truncate">{tr('By', 'Oleh')} {organizer.name}</span>
          </Link>
        )}
        <Link to={`/event/${event.slug}`} className="mt-auto block border-t border-black/[0.08] pt-2.5 md:pt-3">
          <p className="text-[11px] text-ink-500 md:text-xs">{tr('Starting from', 'Mulai dari')}</p>
          <p className="text-[13px] font-bold text-ink-900 md:text-[15px]">{formatPrice(minPrice(event))}</p>
        </Link>
      </div>
    </motion.article>
  );
}
