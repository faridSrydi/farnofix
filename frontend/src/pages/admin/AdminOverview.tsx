import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Activity, CalendarDays, Briefcase, CircleDollarSign, Receipt, RefreshCw, Server, Ticket, Users } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { api } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import type { MicroservicesHealth } from '../../types';
import { buildMonthlySales, formatNumber, formatRupiah, grossFromPaid, totalSold } from '../../utils';
import { Badge, Button, PageHeader, StatCard, StatusBadge } from '../../components/ui/primitives';

export default function AdminOverview() {
  const events = useAppStore((s) => s.events);
  const organizers = useAppStore((s) => s.organizers);
  const customers = useAppStore((s) => s.customers);
  const staff = useAppStore((s) => s.staff);
  const transactions = useAppStore((s) => s.transactions);
  const settings = useAppStore((s) => s.platformSettings);
  const { tr, formatDate } = useI18n();

  const [health, setHealth] = useState<MicroservicesHealth | null>(null);
  const [healthLatency, setHealthLatency] = useState<number | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  const checkHealth = useCallback(async () => {
    setCheckingHealth(true);
    const t0 = performance.now();
    try {
      const res = await api.health.services();
      setHealth(res);
      setHealthLatency(Math.round(performance.now() - t0));
    } catch {
      setHealth(null);
      setHealthLatency(null);
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    void checkHealth();
    const timer = window.setInterval(() => void checkHealth(), 30000);
    return () => window.clearInterval(timer);
  }, [checkHealth]);

  const serviceEntries = health ? Object.entries(health.services) : [];
  const healthyCount = serviceEntries.filter(([, s]) => s === 'ok').length;

  const commissionRate = settings.commissionPct / 100;
  const users = customers.length + organizers.length + staff.length;
  const sold = events.reduce((s, e) => s + totalSold(e), 0);
  const gross = grossFromPaid(transactions);
  const fees = transactions.filter((t) => t.status === 'paid').reduce((s, t) => s + t.fee, 0);
  const platformRevenue = fees + Math.round(gross * commissionRate);

  const chart = buildMonthlySales(transactions, 6);

  return (
    <div>
      <PageHeader title="Admin Overview" description={tr('Real-time health and business metrics across Farnovix.', 'Gambaran kesehatan platform Farnovix hari ini.')} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard label={tr('Total users', 'Total pengguna')} value={formatNumber(users)} hint={`${customers.length} customer, ${organizers.length} organizer, ${staff.length} staff`} icon={Users} />
        <StatCard label={tr('Total organizers', 'Total organizer')} value={formatNumber(organizers.length)} hint={tr(`${organizers.filter((o) => o.verified).length} verified`, `${organizers.filter((o) => o.verified).length} terverifikasi`)} icon={Briefcase} tone="violet" />
        <StatCard label={tr('Total events', 'Total event')} value={formatNumber(events.length)} icon={CalendarDays} tone="blue" />
        <StatCard label={tr('Tickets sold', 'Total tiket terjual')} value={formatNumber(sold)} icon={Ticket} tone="amber" />
        <StatCard label={tr('Total transactions', 'Total transaksi')} value={formatNumber(transactions.length)} icon={Receipt} />
        <StatCard label={tr('Platform revenue', 'Pendapatan platform')} value={formatRupiah(platformRevenue)} hint={tr(`Service fee Rp${formatNumber(settings.serviceFeePerTicket)}/ticket + ${settings.commissionPct}% commission`, `Biaya layanan Rp${formatNumber(settings.serviceFeePerTicket)}/tiket + komisi ${settings.commissionPct}%`)} icon={CircleDollarSign} tone="rose" />
      </div>

      <div className="card mt-6 min-w-0 p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 font-bold text-slate-900">
              <Activity className="h-4 w-4 shrink-0 text-brand-700" /> Live Microservices Health
            </h2>
            <p className="break-words text-xs text-slate-500">
              {tr('Real-time fault isolation monitoring via API Gateway (/api/v1/health/services)', 'Monitoring fault isolation real-time melalui API Gateway (/api/v1/health/services)')}
              {healthLatency !== null ? ` · ${tr('Latency', 'Latensi')} ${healthLatency} ms` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {health && (
              <Badge tone={healthyCount === serviceEntries.length ? 'green' : 'amber'}>
                {healthyCount}/{serviceEntries.length} {tr('Services Healthy', 'Service Sehat')}
              </Badge>
            )}
            <Button size="sm" variant="outline" icon={RefreshCw} loading={checkingHealth} onClick={() => void checkHealth()}>
              {tr('Recheck', 'Cek Ulang')}
            </Button>
          </div>
        </div>
        {!health ? (
          <p className="text-sm text-rose-600">{tr('API Gateway is not responding to health probes.', 'API Gateway tidak merespons health probe.')}</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
              <span className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <Server className="h-3.5 w-3.5 text-brand-600" /> api-gateway
              </span>
              <Badge tone={health.gateway === 'ok' ? 'green' : 'red'}>{health.gateway.toUpperCase()}</Badge>
            </div>
            {serviceEntries.map(([name, status]) => (
              <div key={name} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
                <span className="truncate font-mono text-xs font-medium text-slate-700">{name}</span>
                <Badge tone={status === 'ok' ? 'green' : status === 'degraded' ? 'amber' : 'red'}>
                  {status.toUpperCase()}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card mt-6 min-w-0 p-4 sm:p-6">
        <div className="mb-4"><h2 className="font-bold">{tr('Transactions Chart', 'Grafik transaksi')}</h2><p className="text-xs text-slate-500">{tr('Tickets sold and transactions, last 6 months', 'Tiket terjual dan transaksi, 6 bulan terakhir')}</p></div>
        <div className="h-64 w-full min-w-0 sm:h-72">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chart} margin={{ top: 8, right: 0, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis yAxisId="l" width={36} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis yAxisId="r" width={36} orientation="right" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0' }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar yAxisId="l" dataKey="tickets" name={tr('Tickets sold', 'Tiket terjual')} fill="#2563eb" radius={[6, 6, 0, 0]} />
              <Line yAxisId="r" type="monotone" dataKey="transaksi" name={tr('Transactions', 'Transaksi')} stroke="#f59e0b" strokeWidth={2.5} dot={{ r: 3 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="card min-w-0 p-4 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-2"><h2 className="font-bold">{tr('Latest Events', 'Event terbaru')}</h2><Link to="/admin/events" className="shrink-0 text-sm font-semibold text-brand-700">{tr('Manage', 'Kelola')}</Link></div>
          <ul className="divide-y divide-slate-100">
            {events.slice(0, 5).map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0"><p className="truncate font-semibold">{e.title}</p><p className="truncate text-xs text-slate-500">{formatDate(e.startDate)} - {e.city}</p></div>
                <span className="shrink-0"><StatusBadge value={e.status} /></span>
              </li>
            ))}
          </ul>
        </div>
        <div className="card min-w-0 p-4 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-2"><h2 className="font-bold">{tr('Latest Transactions', 'Transaksi terbaru')}</h2><Link to="/admin/transactions" className="shrink-0 text-sm font-semibold text-brand-700">{tr('Manage', 'Kelola')}</Link></div>
          <ul className="divide-y divide-slate-100">
            {transactions.slice(0, 5).map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0"><p className="truncate font-semibold">{t.buyerName}</p><p className="truncate font-mono text-xs text-slate-500">{t.code}</p></div>
                <div className="shrink-0 text-right"><p className="text-sm font-bold">{formatRupiah(t.total)}</p><StatusBadge value={t.status} /></div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
