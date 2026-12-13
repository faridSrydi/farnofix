import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowDownToLine, Download, ExternalLink, Landmark, Wallet, CircleDollarSign, Receipt, Save, Bell, KeyRound } from 'lucide-react';
import { useAppStore, useOrganizerId } from '../../store/useAppStore';
import { api, ApiError } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { buildDailySales, downloadCsv, formatRupiah, grossFromPaid, slugify } from '../../utils';
import { Button, Field, Input, PageHeader, Select, StatCard, StatusBadge, Switch, Tabs, Textarea } from '../../components/ui/primitives';
import { ImageUploadField } from '../../components/ui/ImageUploadField';
import { Item } from './OperationsPages';

const DAY = 86400000;

/* ---------------- Sales Report ---------------- */

export function SalesReport() {
  const orgId = useOrganizerId();
  const events = useAppStore((s) => s.events).filter((e) => e.organizerId === orgId);
  const allTx = useAppStore((s) => s.transactions);
  const settings = useAppStore((s) => s.platformSettings);
  const notify = useAppStore((s) => s.notify);
  const { tr } = useI18n();
  const [range, setRange] = useState<'7' | '30'>('30');

  const commissionRate = settings.commissionPct / 100;
  const ids = new Set(events.map((e) => e.id));
  const myTx = allTx.filter((t) => ids.has(t.eventId));
  const cutoff = Date.now() - Number(range) * DAY;
  const inRange = myTx.filter((t) => new Date(t.createdAt).getTime() >= cutoff);
  const gross = grossFromPaid(inRange);
  const commission = Math.round(gross * commissionRate);
  const net = gross - commission;
  const chart = buildDailySales(inRange, Number(range));

  const exportCsv = () => {
    downloadCsv(`sales-report-${range}-days.csv`, [
      [tr('Code', 'Kode'), tr('Buyer', 'Pembeli'), 'Event', 'Qty', 'Subtotal', tr('Discount', 'Diskon'), 'Total', 'Status', tr('Date', 'Tanggal')],
      ...inRange.map((t) => [t.code, t.buyerName, events.find((e) => e.id === t.eventId)?.title ?? '', t.qty, t.subtotal, t.discount, t.total, t.status, t.createdAt]),
    ]);
    notify('success', tr('CSV report downloaded.', 'Laporan CSV berhasil diunduh.'));
  };

  return (
    <div>
      <PageHeader
        title={tr('Sales Report', 'Laporan Penjualan')}
        description={tr('Gross sales, platform service fees, and net organizer revenue.', 'Pendapatan kotor, biaya layanan, dan pendapatan bersih.')}
        actions={
          <>
            <Tabs<'7' | '30'>
              value={range}
              onChange={setRange}
              items={[
                { value: '7', label: tr('7 days', '7 hari') },
                { value: '30', label: tr('30 days', '30 hari') },
              ]}
            />
            <Button variant="outline" icon={Download} onClick={exportCsv}>{tr('Export CSV', 'Ekspor CSV')}</Button>
          </>
        }
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label={tr('Gross revenue', 'Pendapatan kotor')} value={formatRupiah(gross)} icon={Receipt} tone="brand" />
        <StatCard label={tr('Platform commission', 'Biaya layanan')} value={formatRupiah(commission)} hint={tr(`${settings.commissionPct}% of gross revenue`, `${settings.commissionPct}% dari pendapatan kotor`)} icon={CircleDollarSign} tone="amber" />
        <StatCard label={tr('Net revenue', 'Pendapatan bersih')} value={formatRupiah(net)} icon={Wallet} tone="blue" />
      </div>
      <div className="card mt-6 min-w-0 p-4 sm:p-6">
        <h2 className="font-bold">{tr('Ticket sales chart', 'Grafik penjualan tiket')}</h2>
        <p className="text-xs text-slate-500">{tr(`Tickets sold per day, last ${range} days`, `Jumlah tiket per hari, ${range} hari terakhir`)}</p>
        <div className="mt-4 h-64 w-full min-w-0 sm:h-72">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chart} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
              <defs><linearGradient id="repGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#f59e0b" stopOpacity={0.4} /><stop offset="95%" stopColor="#f59e0b" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#64748b' }} />
              <YAxis width={36} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0' }} formatter={(v: number) => [tr(`${Math.round(v)} tickets`, `${Math.round(v)} tiket`), tr('Sales', 'Penjualan')]} />
              <Area type="monotone" dataKey="tickets" stroke="#f59e0b" strokeWidth={2.5} fill="url(#repGrad)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Balance ---------------- */

export function useBalance() {
  const orgId = useOrganizerId();
  const events = useAppStore((s) => s.events).filter((e) => e.organizerId === orgId);
  const allTx = useAppStore((s) => s.transactions);
  const withdrawals = useAppStore((s) => s.withdrawals).filter((w) => w.organizerId === orgId);
  const wallet = useAppStore((s) => s.wallet);
  const settings = useAppStore((s) => s.platformSettings);

  const ids = new Set(events.map((e) => e.id));
  const gross = grossFromPaid(allTx.filter((t) => ids.has(t.eventId)));
  const net = Math.round(gross * (1 - settings.commissionPct / 100));
  const withdrawn = wallet
    ? wallet.wallet.totalWithdrawn
    : withdrawals.filter((w) => w.status !== 'rejected').reduce((s, w) => s + w.amount, 0);
  const available = wallet ? wallet.wallet.availableBalance : Math.max(net - withdrawn, 0);
  return { gross, net, withdrawn, available, withdrawals, ledgers: wallet?.ledgers ?? [], minWithdraw: settings.minWithdraw };
}

export function Balance() {
  const { gross, net, available, withdrawals, ledgers } = useBalance();
  const { tr, formatDate, formatDateTime } = useI18n();
  return (
    <div>
      <PageHeader
        title={tr('Balance & Wallet', 'Saldo & Dompet')}
        description={tr('Real-time balance from the immutable payment_db ledger ready for bank withdrawal.', 'Saldo real-time dari ledger payment_db yang bisa dicairkan ke rekening bank.')}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label={tr('Available balance', 'Saldo tersedia')} value={formatRupiah(available)} hint={tr('Ready to withdraw', 'Siap dicairkan')} icon={Wallet} tone="brand" />
        <StatCard label={tr('Total gross sales', 'Total pendapatan')} value={formatRupiah(gross)} hint={tr('Before platform fees', 'Sebelum biaya layanan')} icon={CircleDollarSign} tone="blue" />
        <StatCard label={tr('Net revenue', 'Pendapatan bersih')} value={formatRupiah(net)} hint={tr('After platform commission', 'Setelah komisi platform')} icon={Receipt} tone="amber" />
      </div>
      {ledgers.length > 0 && (
        <div className="card mt-6 min-w-0">
          <div className="border-b border-slate-100 p-4 sm:p-5"><h2 className="font-bold">{tr('Wallet Ledger (Immutable)', 'Mutasi Wallet (Immutable Ledger)')}</h2></div>
          <ul className="divide-y divide-slate-100">
            {ledgers.slice(0, 10).map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-semibold text-slate-900">{l.description}</p>
                  <p className="text-xs text-slate-500">{formatDateTime(l.createdAt)} · {tr('Balance after', 'Saldo setelah')}: {formatRupiah(l.balanceAfter)}</p>
                </div>
                <span className={`shrink-0 text-sm font-bold ${l.amount >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {l.amount >= 0 ? '+' : ''}{formatRupiah(l.amount)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="card mt-6 min-w-0">
        <div className="border-b border-slate-100 p-4 sm:p-5"><h2 className="font-bold">{tr('Withdrawal History', 'Riwayat pencairan')}</h2></div>
        <ul className="divide-y divide-slate-100">
          {withdrawals.length === 0 && <li className="p-6 text-sm text-slate-500">{tr('No withdrawal history yet.', 'Belum ada riwayat pencairan.')}</li>}
          {withdrawals.map((w) => (
            <li key={w.id} className="flex items-center justify-between gap-3 p-4 sm:p-5">
              <div className="min-w-0"><p className="font-semibold">{formatRupiah(w.amount)}</p><p className="truncate text-xs text-slate-500">{formatDate(w.date)} - {w.bank}</p></div>
              <span className="shrink-0"><StatusBadge value={w.status} /></span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/* ---------------- Withdraw ---------------- */

export function Withdraw() {
  const { available, withdrawals, minWithdraw } = useBalance();
  const hydrateFromApi = useAppStore((s) => s.hydrateFromApi);
  const orgId = useOrganizerId();
  const orgName = useAppStore((s) => s.organizers.find((o) => o.id === orgId)?.name ?? 'Organizer');
  const notify = useAppStore((s) => s.notify);
  const { tr, formatDate } = useI18n();
  const minLabel = formatRupiah(minWithdraw);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<{ amount: number; bank: string; account: string; holder: string }>({
    defaultValues: { amount: 0, bank: 'BCA', account: '', holder: '' },
  });

  const submit = async (f: { amount: number; bank: string; account: string; holder: string }) => {
    try {
      await api.payments.requestWithdrawal({
        organizerName: orgName,
        amount: Number(f.amount),
        bankCode: f.bank,
        accountNumber: f.account.trim(),
        accountHolderName: f.holder.trim(),
      });
      await hydrateFromApi();
      notify('success', tr('Withdrawal request submitted. Estimated 1 business day.', 'Pengajuan pencairan dikirim. Estimasi 1x24 jam hari kerja.'));
      reset();
    } catch (err) {
      notify('error', err instanceof ApiError ? err.message : tr('Failed to submit withdrawal request.', 'Gagal mengajukan pencairan dana.'));
    }
  };

  return (
    <div>
      <PageHeader
        title={tr('Withdraw Funds', 'Pencairan Dana')}
        description={tr('Request a balance payout to your bank account.', 'Ajukan pencairan saldo ke rekening bank kamu.')}
      />
      <div className="grid gap-6 lg:grid-cols-5">
        <form onSubmit={handleSubmit(submit)} noValidate className="card min-w-0 space-y-4 p-4 sm:p-6 lg:col-span-3">
          <div className="rounded-xl bg-brand-50 p-4">
            <p className="text-sm text-brand-800">{tr('Available balance', 'Saldo tersedia')}</p>
            <p className="break-words text-xl font-semibold text-brand-900 sm:text-2xl">{formatRupiah(available)}</p>
          </div>
          <Field label={tr('Withdrawal amount (Rp)', 'Nominal pencairan (Rp)')} error={errors.amount?.message} hint={tr(`Minimum ${minLabel}`, `Minimal ${minLabel}`)}>
            <Input
              type="number"
              hasError={!!errors.amount}
              {...register('amount', {
                valueAsNumber: true,
                required: tr('Amount is required', 'Nominal wajib diisi'),
                min: { value: minWithdraw, message: tr(`Minimum ${minLabel}`, `Minimal ${minLabel}`) },
                max: { value: available, message: tr('Exceeds available balance', 'Melebihi saldo tersedia') },
              })}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={tr('Destination bank', 'Bank tujuan')}><Select {...register('bank')}><option>BCA</option><option>Mandiri</option><option>BNI</option><option>BRI</option></Select></Field>
            <Field label={tr('Account number', 'Nomor rekening')} error={errors.account?.message}>
              <Input inputMode="numeric" hasError={!!errors.account} {...register('account', { required: tr('Account number is required', 'Nomor rekening wajib diisi'), pattern: { value: /^\d{6,16}$/, message: tr('Digits only, 6–16 characters', 'Hanya angka, 6-16 digit') } })} />
            </Field>
          </div>
          <Field label={tr('Account holder name', 'Nama pemilik rekening')} error={errors.holder?.message}>
            <Input hasError={!!errors.holder} {...register('holder', { required: tr('Account holder name is required', 'Nama pemilik wajib diisi') })} />
          </Field>
          <Button type="submit" full size="lg" icon={ArrowDownToLine} loading={isSubmitting} disabled={available < minWithdraw}>
            {tr('Request Withdrawal', 'Ajukan pencairan')}
          </Button>
          {available < minWithdraw && <p className="text-center text-xs text-slate-500">{tr(`Minimum balance of ${minLabel} is required to request a payout.`, `Saldo minimal ${minLabel} untuk mengajukan pencairan.`)}</p>}
        </form>
        <div className="min-w-0 lg:col-span-2">
          <h2 className="mb-3 font-bold">{tr('Payout Status', 'Status pencairan')}</h2>
          <div className="card divide-y divide-slate-100">
            {withdrawals.slice(0, 6).map((w) => (
              <div key={w.id} className="flex items-center justify-between gap-3 p-4">
                <div className="min-w-0"><p className="font-semibold">{formatRupiah(w.amount)}</p><p className="truncate text-xs text-slate-500">{w.bank} - {formatDate(w.date)}</p></div>
                <span className="shrink-0"><StatusBadge value={w.status} /></span>
              </div>
            ))}
            {withdrawals.length === 0 && <p className="p-6 text-sm text-slate-500">{tr('No payout requests yet.', 'Belum ada pengajuan.')}</p>}
          </div>
          <p className="mt-3 flex items-center gap-2 text-xs text-slate-500"><Landmark className="h-3.5 w-3.5 shrink-0" /> {tr('Payouts are processed by the Farnovix finance team.', 'Pencairan diproses oleh tim finansial Farnovix.')}</p>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Settings ---------------- */

export function OrganizerSettings() {
  const orgId = useOrganizerId();
  const org = useAppStore((s) => s.organizers.find((o) => o.id === orgId));
  const user = useAppStore((s) => s.user);
  const hydrateFromApi = useAppStore((s) => s.hydrateFromApi);
  const notify = useAppStore((s) => s.notify);
  const { tr } = useI18n();
  const notifStorageKey = `farnovix_org_notif_${orgId || 'default'}`;
  const [notif, setNotif] = useState<{ sale: boolean; checkin: boolean; weekly: boolean }>(() => {
    try {
      const saved = localStorage.getItem(notifStorageKey);
      if (saved) return JSON.parse(saved) as { sale: boolean; checkin: boolean; weekly: boolean };
    } catch {
      // ignore storage errors
    }
    return { sale: true, checkin: true, weekly: false };
  });
  const updateNotif = (key: 'sale' | 'checkin' | 'weekly', value: boolean) => {
    setNotif((prev) => {
      const next = { ...prev, [key]: value };
      try {
        localStorage.setItem(notifStorageKey, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };
  const [logoUrl, setLogoUrl] = useState(org?.logoUrl ?? '');
  const [coverUrl, setCoverUrl] = useState(org?.coverUrl ?? '');

  const profile = useForm<{
    name: string;
    organizerName: string;
    slug: string;
    email: string;
    phone: string;
    city: string;
    description: string;
  }>({
    defaultValues: {
      name: user?.name ?? '',
      organizerName: org?.name ?? user?.name ?? '',
      slug: org?.slug ?? slugify(org?.name ?? ''),
      email: user?.email ?? '',
      phone: '',
      city: org?.city ?? 'Jakarta',
      description: org?.description ?? '',
    },
  });
  const pass = useForm<{ current: string; next: string }>({ defaultValues: { current: '', next: '' } });

  useEffect(() => {
    if (!org) return;
    profile.reset({
      name: user?.name ?? '',
      organizerName: org.name,
      slug: org.slug || slugify(org.name),
      email: user?.email ?? '',
      phone: profile.getValues('phone') || '',
      city: org.city,
      description: org.description,
    });
    setLogoUrl(org.logoUrl ?? '');
    setCoverUrl(org.coverUrl ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [org?.id, org?.name, org?.slug, org?.logoUrl, org?.coverUrl, org?.city, org?.description]);

  const watchedSlug = slugify(profile.watch('slug') || org?.slug || org?.name || '');

  const saveProfile = async (f: {
    name: string;
    organizerName: string;
    slug: string;
    email: string;
    phone: string;
    city: string;
    description: string;
  }) => {
    try {
      await api.auth.updateProfile({
        name: f.name,
        phone: f.phone || undefined,
        organizerName: f.organizerName,
        slug: slugify(f.slug || f.organizerName),
        logoUrl,
        coverUrl,
        city: f.city || undefined,
        description: f.description,
      });
      await hydrateFromApi();
      notify('success', tr('Organizer profile & branding saved to database.', 'Profil & branding penyelenggara berhasil disimpan ke database.'));
    } catch (err) {
      notify('error', err instanceof ApiError ? err.message : tr('Failed to update profile.', 'Gagal memperbarui profil.'));
    }
  };

  const savePassword = async (f: { current: string; next: string }) => {
    try {
      await api.auth.changePassword(f.current, f.next);
      notify('success', tr('Password updated successfully.', 'Password berhasil diperbarui.'));
      pass.reset();
    } catch (err) {
      notify('error', err instanceof ApiError ? err.message : tr('Failed to update password.', 'Gagal memperbarui password.'));
    }
  };

  return (
    <div>
      <PageHeader
        title={tr('Settings', 'Pengaturan')}
        description={tr('Manage organizer profile, public page logo & cover, URL slug, notifications, and account security.', 'Kelola profil penyelenggara, logo & banner halaman publik, slug URL, notifikasi, dan keamanan akun.')}
        actions={
          watchedSlug ? (
            <Link to={`/organizers/${watchedSlug}`} target="_blank">
              <Button variant="outline" icon={ExternalLink}>
                {tr('View Public Page', 'Lihat Halaman Publik')}
              </Button>
            </Link>
          ) : undefined
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <form className="card min-w-0 space-y-4 p-4 sm:p-6" noValidate onSubmit={profile.handleSubmit(saveProfile)}>
          <h2 className="flex items-center gap-2 font-bold"><Save className="h-4 w-4 text-brand-700" /> {tr('Organizer Profile & Branding', 'Profil & Branding Penyelenggara')}</h2>

          <Field
            label={tr('Organizer Logo', 'Logo Penyelenggara')}
            hint={tr('Displayed on organizer profile page, event cards, and event details (1:1 aspect ratio recommended)', 'Tampil di halaman profil organizer, kartu event, dan detail event (rasio 1:1 direkomendasikan)')}
          >
            <ImageUploadField
              value={logoUrl}
              onChange={setLogoUrl}
              placeholder={tr('https://... or upload PNG/JPG/WEBP logo', 'https://... atau unggah logo PNG/JPG/WEBP')}
            />
          </Field>

          <Field
            label={tr('Profile Cover Banner (Optional)', 'Banner Cover Profil (Opsional)')}
            hint={tr('Leave empty to use the default Farnovix geometric navy pattern', 'Kosongkan untuk memakai pola biru navy default Farnovix')}
          >
            <ImageUploadField
              value={coverUrl}
              onChange={setCoverUrl}
              placeholder={tr('https://... or upload 16:5 cover', 'https://... atau unggah cover 16:5')}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={tr('Organizer Name', 'Nama Penyelenggara')} error={profile.formState.errors.organizerName?.message}>
              <Input hasError={!!profile.formState.errors.organizerName} {...profile.register('organizerName', { required: tr('Organizer name is required', 'Nama penyelenggara wajib diisi') })} />
            </Field>
            <Field label={tr('Profile URL Slug', 'Slug URL Profil')} hint={watchedSlug ? `/organizers/${watchedSlug}` : undefined}>
              <Input placeholder={tr('e.g. nusantara-live', 'contoh: nusantara-live')} {...profile.register('slug')} />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={tr('PIC Name', 'Nama PIC')} error={profile.formState.errors.name?.message}>
              <Input hasError={!!profile.formState.errors.name} {...profile.register('name', { required: tr('Required', 'Wajib diisi') })} />
            </Field>
            <Field label="Email" error={profile.formState.errors.email?.message}>
              <Input type="email" disabled readOnly {...profile.register('email')} />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={tr('Phone number', 'Nomor telepon')}><Input placeholder="0812xxxxxxxx" {...profile.register('phone')} /></Field>
            <Field label={tr('City', 'Kota')}><Input {...profile.register('city')} /></Field>
          </div>

          <Field label={tr('Organizer Bio', 'Deskripsi Penyelenggara')}>
            <Textarea rows={3} placeholder={tr('Share a brief bio and your event hosting track record...', 'Ceritakan profil singkat dan pengalaman penyelenggaraan acara...')} {...profile.register('description')} />
          </Field>

          <Button type="submit" loading={profile.formState.isSubmitting}>{tr('Save Profile & Logo', 'Simpan profil & logo')}</Button>
        </form>

        <div className="min-w-0 space-y-6">
          <div className="card space-y-4 p-4 sm:p-6">
            <h2 className="flex items-center gap-2 font-bold"><Bell className="h-4 w-4 text-brand-700" /> {tr('Notifications', 'Notifikasi')}</h2>
            {([
              ['sale', tr('New ticket sales', 'Penjualan tiket baru')],
              ['checkin', tr('Attendee check-ins', 'Check-in peserta')],
              ['weekly', tr('Weekly summary digest', 'Ringkasan mingguan')],
            ] as const).map(([k, label]) => (
              <div key={k} className="flex items-center justify-between gap-3">
                <span className="min-w-0 text-sm font-medium text-slate-700">{label}</span>
                <Switch checked={notif[k]} label={label} onChange={(v) => updateNotif(k, v)} />
              </div>
            ))}
          </div>
          <form className="card space-y-4 p-4 sm:p-6" noValidate onSubmit={pass.handleSubmit(savePassword)}>
            <h2 className="flex items-center gap-2 font-bold"><KeyRound className="h-4 w-4 text-brand-700" /> {tr('Change Password', 'Ubah password')}</h2>
            <Field label={tr('Current password', 'Password saat ini')} error={pass.formState.errors.current?.message}>
              <Input type="password" hasError={!!pass.formState.errors.current} {...pass.register('current', { required: tr('Required', 'Wajib diisi') })} />
            </Field>
            <Field label={tr('New password', 'Password baru')} error={pass.formState.errors.next?.message}>
              <Input type="password" hasError={!!pass.formState.errors.next} {...pass.register('next', { required: tr('Required', 'Wajib diisi'), minLength: { value: 8, message: tr('Minimum 8 characters', 'Minimal 8 karakter') } })} />
            </Field>
            <Button type="submit" variant="outline" loading={pass.formState.isSubmitting}>{tr('Update Password', 'Perbarui password')}</Button>
          </form>
        </div>
      </div>
      <div className="card mt-6 p-4 sm:p-6">
        <h2 className="mb-3 font-bold">{tr('Account Info', 'Info akun')}</h2>
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <Item label="Organizer ID" value={orgId} mono />
          <Item label={tr('Verification status', 'Status verifikasi')} value={org?.verified ? tr('Verified', 'Terverifikasi') : tr('Unverified', 'Belum terverifikasi')} />
          <Item label={tr('Account email', 'Email akun')} value={user?.email ?? '-'} />
        </dl>
      </div>
    </div>
  );
}
