import { useAppStore } from '../store/useAppStore';
import type { CategoryId, Role } from '../types';

export type Lang = 'en' | 'id';

const idr = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

export const CATEGORY_LABELS: Record<CategoryId, { en: string; id: string }> = {
  musik: { en: 'Music', id: 'Musik' },
  pameran: { en: 'Exhibition', id: 'Pameran' },
  teater: { en: 'Theater', id: 'Teater' },
  olahraga: { en: 'Sports', id: 'Olahraga' },
  wisata: { en: 'Attractions', id: 'Wisata' },
  talkshow: { en: 'Talkshow', id: 'Talkshow' },
  workshop: { en: 'Workshop', id: 'Workshop' },
  kompetisi: { en: 'Competition', id: 'Kompetisi' },
  lainnya: { en: 'Others', id: 'Lainnya' },
};

export const ROLE_LABELS_I18N: Record<Role, { en: string; id: string }> = {
  customer: { en: 'Customer', id: 'Customer' },
  organizer: { en: 'Event Organizer', id: 'Event Organizer' },
  staff: { en: 'Event Staff', id: 'Staf Event' },
  admin: { en: 'Administrator', id: 'Admin' },
};

export const STATUS_LABELS_I18N: Record<string, { en: string; id: string }> = {
  Tersedia: { en: 'Available', id: 'Tersedia' },
  'Hampir Habis': { en: 'Almost Sold Out', id: 'Hampir Habis' },
  Habis: { en: 'Sold Out', id: 'Habis' },
  Selesai: { en: 'Ended', id: 'Selesai' },
  Segera: { en: 'Coming Soon', id: 'Segera' },
  published: { en: 'Published', id: 'Dipublikasi' },
  draft: { en: 'Draft', id: 'Draft' },
  ongoing: { en: 'Ongoing', id: 'Berlangsung' },
  completed: { en: 'Completed', id: 'Selesai' },
  paid: { en: 'Paid', id: 'Lunas' },
  pending: { en: 'Pending', id: 'Menunggu' },
  expired: { en: 'Expired', id: 'Kedaluwarsa' },
  refunded: { en: 'Refunded', id: 'Direfund' },
  failed: { en: 'Failed', id: 'Gagal' },
  refund_requested: { en: 'Refund Requested', id: 'Minta Refund' },
  processed: { en: 'Processed', id: 'Diproses' },
  rejected: { en: 'Rejected', id: 'Ditolak' },
  valid: { en: 'Valid', id: 'Valid' },
  used: { en: 'Already Used', id: 'Sudah Digunakan' },
  invalid: { en: 'Invalid', id: 'Tidak Valid' },
  active: { en: 'Active', id: 'Aktif' },
  inactive: { en: 'Inactive', id: 'Nonaktif' },
};

export function categoryLabelByLang(id: CategoryId | string, fallback: string, lang: Lang): string {
  const hit = CATEGORY_LABELS[id as CategoryId];
  return hit ? hit[lang] : fallback;
}

export function formatPriceByLang(n: number, lang: Lang): string {
  if (n === 0) return lang === 'en' ? 'Free' : 'Gratis';
  return idr.format(n);
}

export function formatDateByLang(
  iso: string,
  lang: Lang,
  opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' },
): string {
  return new Date(`${iso}T00:00:00+07:00`).toLocaleDateString(lang === 'en' ? 'en-US' : 'id-ID', {
    timeZone: 'Asia/Jakarta',
    ...opts,
  });
}

export function formatDateRangeByLang(start: string, end: string, lang: Lang): string {
  return start === end
    ? formatDateByLang(start, lang)
    : `${formatDateByLang(start, lang, { day: 'numeric', month: 'short' })} - ${formatDateByLang(end, lang)}`;
}

export function formatDateTimeByLang(iso: string, lang: Lang): string {
  return new Date(iso).toLocaleString(lang === 'en' ? 'en-US' : 'id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Global bilingual hook (default English `en`, switchable to Indonesian `id`).
 * Automatically re-renders any subscribed component when the user toggles language.
 */
export function useI18n() {
  const lang = useAppStore((s) => s.lang);
  const isEn = lang === 'en';
  return {
    lang,
    isEn,
    tr: (en: string, id: string) => (isEn ? en : id),
    categoryLabel: (id: CategoryId | string, fallback = '') => categoryLabelByLang(id, fallback || id, lang),
    roleLabel: (role: Role) => ROLE_LABELS_I18N[role][lang],
    formatPrice: (n: number) => formatPriceByLang(n, lang),
    formatDate: (iso: string, opts?: Intl.DateTimeFormatOptions) => formatDateByLang(iso, lang, opts),
    formatDateRange: (start: string, end: string) => formatDateRangeByLang(start, end, lang),
    formatDateTime: (iso: string) => formatDateTimeByLang(iso, lang),
  };
}
