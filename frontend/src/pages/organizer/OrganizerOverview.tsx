import { Link } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarDays, Plus, Ticket, Users, Wallet, ArrowRight } from 'lucide-react';
import { useAppStore, useOrganizerId } from '../../store/useAppStore';
import { useI18n } from '../../lib/i18n';
import { buildMonthlySales, formatNumber, formatRupiah, grossFromPaid, totalQuota, totalSold } from '../../utils';
import { Button, PageHeader, StatCard, StatusBadge } from '../../components/ui/primitives';

export default function OrganizerOverview() {
  const orgId = useOrganizerId();
  const allEvents = useAppStore((s) => s.events);
  const allTx = useAppStore((s) => s.transactions);
  const attendees = useAppStore((s) => s.attendees);
  const { tr, formatDate, formatDateTime } = useI18n();

  const events = allEvents.filter((e) => e.organizerId === orgId);
  const ids = new Set(events.map((e) => e.id));
  const myTx = allTx.filter((t) => ids.has(t.eventId));
  const sold = events.reduce((s, e) => s + totalSold(e), 0);
  const gross = grossFromPaid(myTx);
  const visitors = attendees.filter((a) => ids.has(a.eventId) && a.checkedIn).length;
  const monthlyChart = buildMonthlySales(myTx, 6);

  return (
    <div>
      <PageHeader
        title={tr('Welcome back', 'Selamat datang kembali')}
        description={tr('Overview of your event performance and ticket sales.', 'Ringkasan performa event dan penjualan tiket kamu.')}
        actions={
          <Link to="/organizer/create-event">
            <Button size="sm" icon={Plus} className="!h-8 !px-3 !text-xs sm:!h-9 sm:!px-3.5 sm:!text-[13px]">
              {tr('Create New Event', 'Buat Event Baru')}
            </Button>
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={tr('Total events', 'Total event')} value={formatNumber(events.length)} hint={tr(`${events.filter((e) => e.status === 'published' || e.status === 'ongoing').length} active`, `${events.filter((e) => e.status === 'published' || e.status === 'ongoing').length} aktif`)} icon={CalendarDays} />
        <StatCard label={tr('Tickets sold', 'Tiket terjual')} value={formatNumber(sold)} hint={tr('Including invitation tickets', 'Termasuk tiket undangan')} icon={Ticket} tone="amber" />
        <StatCard label={tr('Total revenue', 'Total pendapatan')} value={formatRupiah(gross)} hint={tr('From paid transactions', 'Dari transaksi lunas')} icon={Wallet} tone="blue" />
        <StatCard label={tr('Checked-in visitors', 'Total pengunjung')} value={formatNumber(visitors)} hint={tr('Verified at gate', 'Sudah check-in')} icon={Users} tone="violet" />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <div className="card min-w-0 p-4 sm:p-6 xl:col-span-2">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-bold text-slate-900">{tr('Sales Chart', 'Grafik penjualan')}</h2>
              <p className="text-xs text-slate-500">{tr('Last 6 months', '6 bulan terakhir')}</p>
            </div>
          </div>
          <div className="h-64 w-full min-w-0 sm:h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyChart} margin={{ top: 10, right: 8, left: -8, bottom: 0 }}>
                <defs>
                  <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => `${Math.round(v / 1e6)}M`} width={40} />
                <Tooltip formatter={(v: number) => formatRupiah(v)} contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0' }} />
                <Area type="monotone" dataKey="revenue" name={tr('Revenue', 'Pendapatan')} stroke="#2563eb" strokeWidth={2.5} fill="url(#salesGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card min-w-0 p-4 sm:p-6">
          <h2 className="font-bold text-slate-900">{tr('Event Performance', 'Performa event')}</h2>
          <div className="mt-4 space-y-4">
            {events.slice(0, 5).map((e) => {
              const q = totalQuota(e);
              const pct = q ? Math.round((totalSold(e) / q) * 100) : 0;
              return (
                <div key={e.id}>
                  <div className="mb-1.5 flex justify-between gap-3 text-sm">
                    <span className="truncate font-medium text-slate-800">{e.title}</span>
                    <span className="shrink-0 font-semibold text-slate-600">{pct}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-gradient-to-r from-brand-500 to-brand-700 transition-all duration-700" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="card min-w-0 p-4 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="font-bold text-slate-900">{tr('Latest Events', 'Event terbaru')}</h2>
            <Link to="/organizer/my-events" className="flex shrink-0 items-center gap-1 text-sm font-semibold text-brand-700">{tr('All', 'Semua')} <ArrowRight className="h-4 w-4" /></Link>
          </div>
          <ul className="divide-y divide-slate-100">
            {events.slice(0, 4).map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900">{e.title}</p>
                  <p className="truncate text-xs text-slate-500">{formatDate(e.startDate)} - {e.city}</p>
                </div>
                <span className="shrink-0"><StatusBadge value={e.status} /></span>
              </li>
            ))}
          </ul>
        </div>

        <div className="card min-w-0 p-4 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="font-bold text-slate-900">{tr('Latest Transactions', 'Transaksi terbaru')}</h2>
            <Link to="/organizer/orders" className="flex shrink-0 items-center gap-1 text-sm font-semibold text-brand-700">{tr('All', 'Semua')} <ArrowRight className="h-4 w-4" /></Link>
          </div>
          <ul className="divide-y divide-slate-100">
            {myTx.slice(0, 5).map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900">{t.buyerName}</p>
                  <p className="truncate text-xs text-slate-500">{t.code} - {formatDateTime(t.createdAt)}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-bold">{formatRupiah(t.total)}</p>
                  <StatusBadge value={t.status} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
