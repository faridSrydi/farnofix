import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CircleDollarSign, Download, Percent, Receipt, Save, Ticket } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { api } from '../../lib/api';
import { CATEGORY_LABELS, useI18n } from '../../lib/i18n';
import { buildMonthlySales, downloadCsv, formatNumber, formatRupiah, grossFromPaid, totalSold } from '../../utils';
import { Badge, Button, Field, Input, PageHeader, StatCard, Switch } from '../../components/ui/primitives';

const COLORS = ['#2563eb', '#f59e0b', '#6366f1', '#ec4899', '#0ea5e9', '#84cc16', '#f97316', '#3b82f6', '#a855f7'];
const tooltipStyle = { borderRadius: 12, border: '1px solid #e2e8f0' };

export function AdminRevenue() {
  const transactions = useAppStore((s) => s.transactions);
  const organizers = useAppStore((s) => s.organizers);
  const events = useAppStore((s) => s.events);
  const settings = useAppStore((s) => s.platformSettings);
  const { tr } = useI18n();
  const commissionRate = settings.commissionPct / 100;

  const paid = transactions.filter((t) => t.status === 'paid');
  const serviceFee = paid.reduce((s, t) => s + t.fee, 0);
  const gross = grossFromPaid(transactions);
  const commission = Math.round(gross * commissionRate);
  const total = serviceFee + commission;

  const perOrg = organizers.map((o) => {
    const ids = new Set(events.filter((e) => e.organizerId === o.id).map((e) => e.id));
    const g = grossFromPaid(transactions.filter((t) => ids.has(t.eventId)));
    return { name: o.name, gross: g, commission: Math.round(g * commissionRate) };
  });

  const revenueSeries = buildMonthlySales(transactions, 6).map((m) => ({
    month: m.month,
    revenue: Math.round(m.revenue * commissionRate + m.fees),
  }));

  return (
    <div>
      <PageHeader
        title={tr('Platform Revenue', 'Pendapatan Platform')}
        description={tr('Farnovix revenue sources from ticket service fees and organizer commissions.', 'Sumber pendapatan Farnovix dari biaya layanan dan komisi organizer.')}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label={tr('Total platform revenue', 'Total pendapatan platform')} value={formatRupiah(total)} icon={CircleDollarSign} tone="brand" />
        <StatCard label={tr('Service fees', 'Biaya layanan')} value={formatRupiah(serviceFee)} hint={tr(`Rp${formatNumber(settings.serviceFeePerTicket)} per paid ticket`, `Rp${formatNumber(settings.serviceFeePerTicket)} per tiket berbayar`)} icon={Receipt} tone="blue" />
        <StatCard label={tr('Organizer commission', 'Komisi organizer')} value={formatRupiah(commission)} hint={tr(`${settings.commissionPct}% of gross sales`, `${settings.commissionPct}% dari pendapatan kotor`)} icon={Percent} tone="amber" />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <div className="card min-w-0 p-4 sm:p-6 xl:col-span-2">
          <h2 className="font-bold">{tr('Platform revenue trend', 'Tren pendapatan platform')}</h2>
          <p className="text-xs text-slate-500">{tr('Estimated last 6 months', 'Estimasi 6 bulan terakhir')}</p>
          <div className="mt-4 h-64 w-full min-w-0 sm:h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={revenueSeries} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                <defs><linearGradient id="platGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#2563eb" stopOpacity={0.35} /><stop offset="95%" stopColor="#2563eb" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => `${Math.round(v / 1e6)}M`} width={42} />
                <Tooltip formatter={(v: number) => formatRupiah(v)} contentStyle={tooltipStyle} />
                <Area type="monotone" dataKey="revenue" name={tr('Revenue', 'Pendapatan')} stroke="#2563eb" strokeWidth={2.5} fill="url(#platGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card min-w-0 p-4 sm:p-6">
          <h2 className="font-bold">{tr('Revenue share by organizer', 'Porsi pendapatan per organizer')}</h2>
          <div className="mt-4 h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={perOrg} dataKey="gross" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={3}>
                  {perOrg.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={(v: number) => formatRupiah(v)} contentStyle={tooltipStyle} />
                <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
      <div className="card mt-6 min-w-0 overflow-hidden">
        <div className="border-b border-slate-100 p-4 sm:p-5"><h2 className="font-bold">{tr('Breakdown by organizer', 'Rincian per organizer')}</h2></div>
        <div className="w-full overflow-x-auto overscroll-x-contain">
          <table className="w-full min-w-[460px] text-xs sm:text-sm">
            <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wide text-slate-500 sm:text-xs">
              <tr>
                <th className="px-4 py-3 sm:px-5">Organizer</th>
                <th className="px-4 py-3 sm:px-5">{tr('Gross Revenue', 'Pendapatan kotor')}</th>
                <th className="px-4 py-3 sm:px-5">{tr('Platform Commission', 'Komisi platform')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {perOrg.map((r) => (
                <tr key={r.name}>
                  <td className="px-4 py-3 font-semibold sm:px-5">{r.name}</td>
                  <td className="whitespace-nowrap px-4 py-3 sm:px-5">{formatRupiah(r.gross)}</td>
                  <td className="whitespace-nowrap px-4 py-3 sm:px-5">{formatRupiah(r.commission)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function AdminReports() {
  const events = useAppStore((s) => s.events);
  const transactions = useAppStore((s) => s.transactions);
  const categories = useAppStore((s) => s.categories);
  const notify = useAppStore((s) => s.notify);
  const { lang, tr } = useI18n();

  const byCategory = categories.map((c) => ({
    name: CATEGORY_LABELS[c.id]?.[lang] ?? c.label,
    event: events.filter((e) => e.category === c.id && e.status !== 'draft').length,
    tickets: events.filter((e) => e.category === c.id).reduce((s, e) => s + totalSold(e), 0),
  }));
  const topEvents = [...events]
    .sort((a, b) => totalSold(b) - totalSold(a))
    .slice(0, 6)
    .map((e) => ({ name: e.title.length > 22 ? `${e.title.slice(0, 22)}...` : e.title, tickets: totalSold(e) }));

  const exportAll = () => {
    downloadCsv('farnovix-transactions-report.csv', [
      [tr('Code', 'Kode'), tr('Buyer', 'Pembeli'), 'Email', 'Event', tr('Tier', 'Kategori'), 'Qty', 'Total', 'Status', tr('Method', 'Metode'), tr('Time', 'Waktu')],
      ...transactions.map((t) => [t.code, t.buyerName, t.buyerEmail, events.find((e) => e.id === t.eventId)?.title ?? '', t.ticketName, t.qty, t.total, t.status, t.method, t.createdAt]),
    ]);
    notify('success', tr('Transaction report downloaded.', 'Laporan transaksi diunduh.'));
  };

  return (
    <div>
      <PageHeader
        title={tr('Reports & Analytics', 'Laporan & Analitik')}
        description={tr('Category analytics, top-performing events, and transaction CSV export.', 'Analisis kategori, performa event, dan ekspor data transaksi.')}
        actions={<Button variant="outline" icon={Download} onClick={exportAll}>{tr('Export CSV', 'Ekspor CSV')}</Button>}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card min-w-0 p-4 sm:p-6">
          <h2 className="font-bold">{tr('Events by category', 'Event per kategori')}</h2>
          <div className="mt-4 h-64 w-full min-w-0 sm:h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byCategory} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#64748b' }} interval={0} angle={-30} textAnchor="end" height={64} />
                <YAxis width={34} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#64748b' }} allowDecimals={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="event" name={tr('Total events', 'Jumlah event')} fill="#2563eb" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card min-w-0 p-4 sm:p-6">
          <h2 className="font-bold">{tr('Top-selling events', 'Event dengan penjualan tertinggi')}</h2>
          <div className="mt-4 h-64 w-full min-w-0 sm:h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topEvents} layout="vertical" margin={{ left: 0, right: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis type="category" dataKey="name" width={108} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#334155' }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="tickets" name={tr('Tickets sold', 'Tiket terjual')} fill="#f59e0b" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        <Badge tone="brand">{tr('Total events', 'Total event')}: {events.length}</Badge>
        <Badge tone="amber">{tr('Total tickets', 'Total tiket')}: {formatNumber(events.reduce((s, e) => s + totalSold(e), 0))}</Badge>
        <Badge tone="blue">{tr('Total transactions', 'Total transaksi')}: {transactions.length}</Badge>
      </div>
    </div>
  );
}

export function AdminSettings() {
  const notify = useAppStore((s) => s.notify);
  const settings = useAppStore((s) => s.platformSettings);
  const hydrateFromApi = useAppStore((s) => s.hydrateFromApi);
  const { tr } = useI18n();
  const [toggles, setToggles] = useState({
    maintenance: settings.maintenanceMode,
    requireOtp: settings.requireOtp,
    autoApprove: settings.autoApproveEvent,
  });
  const { register, handleSubmit, reset, formState: { errors } } = useForm<{ commission: number; serviceFee: number; supportEmail: string; minWithdraw: number }>({
    defaultValues: {
      commission: settings.commissionPct,
      serviceFee: settings.serviceFeePerTicket,
      supportEmail: settings.supportEmail,
      minWithdraw: settings.minWithdraw,
    },
  });

  useEffect(() => {
    reset({
      commission: settings.commissionPct,
      serviceFee: settings.serviceFeePerTicket,
      supportEmail: settings.supportEmail,
      minWithdraw: settings.minWithdraw,
    });
    setToggles({
      maintenance: settings.maintenanceMode,
      requireOtp: settings.requireOtp,
      autoApprove: settings.autoApproveEvent,
    });
  }, [settings, reset]);

  const save = async (v: { commission: number; serviceFee: number; supportEmail: string; minWithdraw: number }) => {
    try {
      await api.payments.updateSettings({
        commissionPct: Number(v.commission),
        serviceFeePerTicket: Number(v.serviceFee),
        minWithdraw: Number(v.minWithdraw),
        supportEmail: v.supportEmail,
        requireOtp: toggles.requireOtp,
        autoApproveEvent: toggles.autoApprove,
        maintenanceMode: toggles.maintenance,
      });
      void api.users
        .createAuditLog({
          action: 'settings.update',
          targetType: 'platform_settings',
          targetId: 'global',
          summary: `Updated platform settings (commission ${v.commission}%, service fee Rp${v.serviceFee})`,
        })
        .catch(() => {});
      await hydrateFromApi();
      notify('success', tr('Platform settings saved to database.', 'Pengaturan platform disimpan ke database server.'));
    } catch {
      notify('error', tr('Failed to save settings to server.', 'Gagal menyimpan pengaturan ke server.'));
    }
  };

  return (
    <div>
      <PageHeader
        title={tr('Platform Settings', 'Pengaturan Platform')}
        description={tr('Configure platform fees, policies, and operational mode.', 'Konfigurasi biaya, kebijakan, dan mode operasional platform.')}
      />
      <form onSubmit={handleSubmit(save)} noValidate className="grid gap-6 lg:grid-cols-2">
        <div className="card min-w-0 space-y-4 p-4 sm:p-6">
          <h2 className="flex items-center gap-2 font-bold"><Save className="h-4 w-4 text-brand-700" /> {tr('Fees & Finance', 'Biaya & keuangan')}</h2>
          <Field label={tr('Organizer commission (%)', 'Komisi organizer (%)')} error={errors.commission?.message}>
            <Input type="number" step="0.1" hasError={!!errors.commission} {...register('commission', { valueAsNumber: true, min: { value: 0, message: tr('Cannot be negative', 'Tidak boleh negatif') }, max: { value: 30, message: tr('Maximum 30%', 'Maksimal 30%') } })} />
          </Field>
          <Field label={tr('Service fee per ticket (Rp)', 'Biaya layanan per tiket (Rp)')} error={errors.serviceFee?.message}>
            <Input type="number" hasError={!!errors.serviceFee} {...register('serviceFee', { valueAsNumber: true, min: { value: 0, message: tr('Cannot be negative', 'Tidak boleh negatif') } })} />
          </Field>
          <Field label={tr('Minimum withdrawal (Rp)', 'Minimal pencairan (Rp)')} error={errors.minWithdraw?.message}>
            <Input type="number" hasError={!!errors.minWithdraw} {...register('minWithdraw', { valueAsNumber: true, min: { value: 10000, message: tr('Minimum Rp10,000', 'Minimal Rp10.000') } })} />
          </Field>
        </div>
        <div className="card min-w-0 space-y-4 p-4 sm:p-6">
          <h2 className="font-bold">{tr('Policies & Operations', 'Kebijakan & operasional')}</h2>
          <Field label={tr('Support email', 'Email dukungan')} error={errors.supportEmail?.message}>
            <Input type="email" hasError={!!errors.supportEmail} {...register('supportEmail', { required: tr('Required', 'Wajib diisi') })} />
          </Field>
          {([
            ['requireOtp', tr('Require email OTP for customers', 'Wajibkan OTP email untuk customer')],
            ['autoApprove', tr('Auto-approve new events (skip review)', 'Setujui event otomatis (tanpa review)')],
            ['maintenance', tr('Maintenance mode', 'Mode maintenance')],
          ] as const).map(([k, label]) => (
            <div key={k} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5 sm:p-4">
              <span className="min-w-0 text-sm font-medium text-slate-700">{label}</span>
              <Switch checked={toggles[k]} label={label} onChange={(v) => setToggles((t) => ({ ...t, [k]: v }))} />
            </div>
          ))}
        </div>
        <div className="flex justify-end lg:col-span-2">
          <Button type="submit" icon={Save}>{tr('Save Settings', 'Simpan pengaturan')}</Button>
        </div>
      </form>
      <p className="mt-4 flex items-center gap-2 text-xs text-slate-500">
        <Ticket className="h-3.5 w-3.5 shrink-0" />
        {tr('Changes are persisted directly to payment_db and recorded in the Admin Audit Log.', 'Perubahan disimpan langsung ke payment_db dan dicatat di Admin Audit Log.')}
      </p>
    </div>
  );
}
