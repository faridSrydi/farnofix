import type { EventItem, Role, Transaction } from '../types';

export const PLATFORM_COMMISSION = 0.05; // default komisi platform jika settings belum dimuat
export const SERVICE_FEE_PER_TICKET = 5000; // default biaya layanan per tiket

/** Tanggal hari ini (YYYY-MM-DD) zona waktu Asia/Jakarta secara dinamis. */
export const todayIso = (): string => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
};

const idr = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
export const formatRupiah = (n: number) => idr.format(n);
export const formatPrice = (n: number) => (n === 0 ? 'Gratis' : idr.format(n));
export const formatNumber = (n: number) => new Intl.NumberFormat('id-ID').format(n);

const DEFAULT_DATE_OPTS: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' };

export const formatDate = (iso: string, opts: Intl.DateTimeFormatOptions = DEFAULT_DATE_OPTS) =>
  new Date(`${iso}T00:00:00+07:00`).toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', ...opts });

export const formatDateRange = (start: string, end: string) =>
  start === end
    ? formatDate(start)
    : `${formatDate(start, { day: 'numeric', month: 'short' })} - ${formatDate(end)}`;

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });

export const slugify = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

export const initials = (name: string) =>
  name.split(' ').slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('');

export const ROLE_LABEL: Record<Role, string> = {
  customer: 'Customer',
  organizer: 'Event Organizer',
  staff: 'Event Staff',
  admin: 'Admin',
};

export const dashboardPath = (role: Role) =>
  ({ customer: '/my-ticket', organizer: '/organizer/dashboard', staff: '/staff/dashboard', admin: '/admin/dashboard' } as const)[role];

export const activeTickets = (e: EventItem) => e.tickets.filter((t) => t.active);
export const minPrice = (e: EventItem) => {
  const prices = activeTickets(e).map((t) => t.price);
  return prices.length ? Math.min(...prices) : 0;
};
export const totalQuota = (e: EventItem) => e.tickets.reduce((s, t) => s + t.quota, 0);
export const totalSold = (e: EventItem) => e.tickets.reduce((s, t) => s + t.sold, 0);
export const remainingQuota = (e: EventItem) =>
  activeTickets(e).reduce((s, t) => s + Math.max(t.quota - t.sold, 0), 0);

export type TicketStatus = 'Tersedia' | 'Hampir Habis' | 'Habis' | 'Selesai' | 'Segera';
export const ticketStatus = (e: EventItem): TicketStatus => {
  if (e.status === 'completed') return 'Selesai';
  if (e.status === 'draft') return 'Segera';
  const quota = totalQuota(e);
  const left = remainingQuota(e);
  if (left <= 0) return 'Habis';
  if (quota > 0 && left / quota < 0.15) return 'Hampir Habis';
  return 'Tersedia';
};

export const isUpcoming = (e: EventItem) => e.endDate >= todayIso();

/** Pendapatan kotor organizer dari transaksi berstatus lunas. */
export const grossFromPaid = (txs: { subtotal: number; discount: number; status: string }[]) =>
  txs.filter((t) => t.status === 'paid').reduce((s, t) => s + t.subtotal - t.discount, 0);

const MONTH_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** Agregasi dinamis grafik penjualan bulanan langsung dari data transaksi PostgreSQL. */
export function buildMonthlySales(transactions: Transaction[], months = 6) {
  const now = new Date();
  const buckets: { key: string; month: string; revenue: number; tickets: number; transaksi: number; fees: number }[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    buckets.push({
      key,
      month: MONTH_SHORT_ID[dt.getMonth()] ?? key,
      revenue: 0,
      tickets: 0,
      transaksi: 0,
      fees: 0,
    });
  }
  const byKey = new Map(buckets.map((b) => [b.key, b]));
  for (const tx of transactions) {
    if (tx.status !== 'paid') continue;
    const d = new Date(tx.createdAt);
    if (Number.isNaN(d.getTime())) continue;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const bucket = byKey.get(key);
    if (bucket) {
      bucket.revenue += Math.max(0, tx.subtotal - tx.discount);
      bucket.tickets += tx.qty;
      bucket.transaksi += 1;
      bucket.fees += tx.fee;
    }
  }
  return buckets;
}

/** Agregasi dinamis grafik penjualan harian (7 / 30 hari terakhir) langsung dari transaksi PostgreSQL. */
export function buildDailySales(transactions: Transaction[], days = 30) {
  const now = new Date();
  const buckets: { key: string; day: string; tickets: number; revenue: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const dt = new Date(now.getTime() - i * 86_400_000);
    const key = dt.toISOString().slice(0, 10);
    buckets.push({
      key,
      day: `${dt.getDate()}/${dt.getMonth() + 1}`,
      tickets: 0,
      revenue: 0,
    });
  }
  const byKey = new Map(buckets.map((b) => [b.key, b]));
  for (const tx of transactions) {
    if (tx.status !== 'paid') continue;
    const key = tx.createdAt.slice(0, 10);
    const bucket = byKey.get(key);
    if (bucket) {
      bucket.tickets += tx.qty;
      bucket.revenue += Math.max(0, tx.subtotal - tx.discount);
    }
  }
  return buckets;
}

export const downloadCsv = (filename: string, rows: (string | number)[][]) => {
  const csv = rows
    .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

export const resetDemoData = () => {
  localStorage.removeItem('farnovix-web-state');
  window.location.reload();
};
