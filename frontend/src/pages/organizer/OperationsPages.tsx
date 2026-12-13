import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Download, Gift, Plus, Tag, Users, RotateCcw } from 'lucide-react';
import { useAppStore, useOrganizerId } from '../../store/useAppStore';
import { api, ApiError } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import type { Attendee, Transaction, Voucher } from '../../types';
import { downloadCsv, formatNumber, formatRupiah } from '../../utils';
import { Badge, Button, Field, Input, PageHeader, Select, StatusBadge, Switch } from '../../components/ui/primitives';
import { DataTable } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

function useMyEvents() {
  const orgId = useOrganizerId();
  const events = useAppStore((s) => s.events);
  return useMemo(() => events.filter((e) => e.organizerId === orgId), [events, orgId]);
}

/* ---------------- Attendees ---------------- */

export function Attendees() {
  const myEvents = useMyEvents();
  const allAttendees = useAppStore((s) => s.attendees);
  const notify = useAppStore((s) => s.notify);
  const { tr, formatDateTime } = useI18n();
  const ids = new Set(myEvents.map((e) => e.id));
  const rows = allAttendees.filter((a) => ids.has(a.eventId));
  const titleOf = (id: string) => myEvents.find((e) => e.id === id)?.title ?? '-';
  const [selected, setSelected] = useState<Attendee | null>(null);

  const exportAttendeesCsv = () => {
    downloadCsv('farnovix-attendees.csv', [
      [tr('Name', 'Nama'), 'Email', 'Event', tr('Ticket Tier', 'Kategori Tiket'), tr('Ticket Code', 'Kode Tiket'), tr('Order Code', 'Kode Pesanan'), tr('Payment Status', 'Status Bayar'), 'Check-in', tr('Check-in Time', 'Waktu Check-in')],
      ...rows.map((r) => [
        r.name,
        r.email,
        titleOf(r.eventId),
        r.ticketName,
        r.ticketCode,
        r.orderCode,
        r.paymentStatus,
        r.checkedIn ? tr('Checked in', 'Sudah') : tr('Not yet', 'Belum'),
        r.checkedInAt ?? '',
      ]),
    ]);
    notify('success', tr(`Exported ${rows.length} attendees to CSV.`, `Daftar ${rows.length} peserta berhasil diekspor ke CSV.`));
  };

  return (
    <div>
      <PageHeader
        title={tr('Attendees', 'Daftar Peserta')}
        description={tr('List of attendees who purchased or received invitation tickets.', 'Daftar peserta yang sudah membeli atau menerima tiket undangan.')}
        actions={
          <Button variant="outline" icon={Download} onClick={exportAttendeesCsv} disabled={rows.length === 0}>
            {tr('Export CSV', 'Ekspor CSV')}
          </Button>
        }
      />
      <DataTable
        rows={rows}
        rowKey={(r) => r.id}
        searchPlaceholder={tr('Search name, email, or ticket code', 'Cari nama, email, atau kode tiket')}
        searchable={(r) => `${r.name} ${r.email} ${r.ticketCode}`}
        onRowClick={setSelected}
        filters={[
          {
            id: 'pay',
            label: tr('Payment', 'Pembayaran'),
            options: [
              { value: 'paid', label: tr('Paid', 'Lunas') },
              { value: 'pending', label: tr('Pending', 'Menunggu') },
              { value: 'refund_requested', label: tr('Refund Requested', 'Minta Refund') },
            ],
            predicate: (r, v) => r.paymentStatus === v,
          },
          {
            id: 'ci',
            label: 'Check-in',
            options: [
              { value: 'yes', label: tr('Checked in', 'Sudah check-in') },
              { value: 'no', label: tr('Not checked in', 'Belum check-in') },
            ],
            predicate: (r, v) => (v === 'yes') === r.checkedIn,
          },
        ]}
        columns={[
          { key: 'name', header: tr('Name', 'Nama'), sortValue: (r) => r.name, render: (r) => <span className="font-semibold text-slate-900">{r.name}</span> },
          { key: 'email', header: 'Email', render: (r) => r.email },
          { key: 'event', header: 'Event', render: (r) => <span className="line-clamp-1 max-w-[200px]">{titleOf(r.eventId)}</span> },
          { key: 'ticket', header: tr('Tier', 'Kategori'), render: (r) => r.ticketName },
          { key: 'pay', header: tr('Payment', 'Pembayaran'), render: (r) => <StatusBadge value={r.paymentStatus} /> },
          { key: 'ci', header: 'Check-in', render: (r) => (r.checkedIn ? <Badge tone="green">{tr('Checked in', 'Sudah')}</Badge> : <Badge tone="slate">{tr('Not yet', 'Belum')}</Badge>) },
        ]}
      />
      <Modal open={!!selected} onClose={() => setSelected(null)} title={tr('Attendee Details', 'Detail peserta')}>
        {selected && (
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <Item label={tr('Name', 'Nama')} value={selected.name} />
            <Item label="Email" value={selected.email} />
            <Item label="Event" value={titleOf(selected.eventId)} />
            <Item label={tr('Tier', 'Kategori')} value={selected.ticketName} />
            <Item label={tr('Ticket code', 'Kode tiket')} value={selected.ticketCode} mono />
            <Item label={tr('Order code', 'Kode pesanan')} value={selected.orderCode} mono />
            <Item label="Check-in" value={selected.checkedInAt ? formatDateTime(selected.checkedInAt) : tr('Not checked in', 'Belum check-in')} />
          </dl>
        )}
      </Modal>
    </div>
  );
}

export function Item({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0 rounded-xl bg-slate-50 p-3">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className={`mt-0.5 font-semibold text-slate-900 ${mono ? 'break-all font-mono text-xs' : 'break-words'}`}>{value}</dd>
    </div>
  );
}

/* ---------------- Orders ---------------- */

export function Orders() {
  const myEvents = useMyEvents();
  const allTx = useAppStore((s) => s.transactions);
  const setStatus = useAppStore((s) => s.setTransactionStatus);
  const notify = useAppStore((s) => s.notify);
  const { tr, formatPrice } = useI18n();
  const ids = new Set(myEvents.map((e) => e.id));
  const rows = allTx.filter((t) => ids.has(t.eventId));
  const titleOf = (id: string) => myEvents.find((e) => e.id === id)?.title ?? '-';
  const [selected, setSelected] = useState<Transaction | null>(null);

  const approveRefund = (tx: Transaction) => {
    setStatus(tx.id, 'refunded');
    notify('success', tr(`Refund ${tx.code} approved.`, `Refund ${tx.code} disetujui.`));
    setSelected(null);
  };

  return (
    <div>
      <PageHeader
        title={tr('Orders & Transactions', 'Pesanan & Transaksi')}
        description={tr('Ticket purchase transaction history across all your events.', 'Riwayat transaksi pembelian tiket untuk semua event kamu.')}
      />
      <DataTable
        rows={rows}
        rowKey={(r) => r.id}
        searchPlaceholder={tr('Search order code or buyer', 'Cari kode pesanan atau pembeli')}
        searchable={(r) => `${r.code} ${r.buyerName} ${r.buyerEmail}`}
        onRowClick={setSelected}
        filters={[{
          id: 'status',
          label: 'Status',
          options: [
            { value: 'paid', label: tr('Paid', 'Lunas') },
            { value: 'pending', label: tr('Pending', 'Menunggu') },
            { value: 'refund_requested', label: tr('Refund Requested', 'Minta Refund') },
            { value: 'refunded', label: tr('Refunded', 'Direfund') },
          ],
          predicate: (r, v) => r.status === v,
        }]}
        columns={[
          { key: 'code', header: tr('Code', 'Kode'), sortValue: (r) => r.code, render: (r) => <span className="font-mono text-xs font-semibold">{r.code}</span> },
          { key: 'buyer', header: tr('Buyer', 'Pembeli'), render: (r) => r.buyerName },
          { key: 'event', header: 'Event', render: (r) => <span className="line-clamp-1 max-w-[180px]">{titleOf(r.eventId)}</span> },
          { key: 'qty', header: 'Qty', sortValue: (r) => r.qty, render: (r) => r.qty },
          { key: 'total', header: 'Total', sortValue: (r) => r.total, render: (r) => <span className="font-semibold">{formatRupiah(r.total)}</span> },
          { key: 'status', header: 'Status', render: (r) => <StatusBadge value={r.status} /> },
        ]}
      />
      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={tr('Transaction Details', 'Detail transaksi')}
        size="lg"
        footer={selected?.status === 'refund_requested' ? <Button icon={RotateCcw} onClick={() => approveRefund(selected)}>{tr('Approve Refund', 'Setujui refund')}</Button> : undefined}
      >
        {selected && (
          <div className="space-y-4">
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <Item label={tr('Order code', 'Kode pesanan')} value={selected.code} mono />
              <Item label="Status" value={selected.status} />
              <Item label={tr('Buyer', 'Pembeli')} value={`${selected.buyerName} (${selected.buyerEmail})`} />
              <Item label="Event" value={titleOf(selected.eventId)} />
              <Item label={tr('Tier', 'Kategori')} value={`${selected.qty} x ${selected.ticketName}`} />
              <Item label={tr('Method', 'Metode')} value={selected.method} />
            </dl>
            <div className="rounded-xl border border-slate-200 p-4 text-sm">
              <div className="flex justify-between py-1"><span className="text-slate-500">Subtotal</span><span>{formatPrice(selected.subtotal)}</span></div>
              <div className="flex justify-between py-1"><span className="text-slate-500">{tr('Discount', 'Diskon')}</span><span>- {formatPrice(selected.discount)}</span></div>
              <div className="flex justify-between py-1"><span className="text-slate-500">{tr('Service fee', 'Biaya layanan')}</span><span>{formatPrice(selected.fee)}</span></div>
              <div className="mt-2 flex justify-between border-t border-slate-100 pt-2 font-bold"><span>Total</span><span>{formatPrice(selected.total)}</span></div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ---------------- Check-in Report ---------------- */

export function CheckinReport() {
  const myEvents = useMyEvents();
  const attendees = useAppStore((s) => s.attendees);
  const { tr } = useI18n();
  const data = myEvents.map((e) => {
    const list = attendees.filter((a) => a.eventId === e.id && a.paymentStatus === 'paid');
    const checked = list.filter((a) => a.checkedIn).length;
    return { name: e.title.length > 18 ? `${e.title.slice(0, 18)}...` : e.title, title: e.title, checkedIn: checked, pending: list.length - checked, total: list.length, pct: list.length ? Math.round((checked / list.length) * 100) : 0 };
  });
  const totalCheck = data.reduce((s, d) => s + d.checkedIn, 0);
  const totalPax = data.reduce((s, d) => s + d.total, 0);

  return (
    <div>
      <PageHeader
        title={tr('Check-in Report', 'Laporan Check-in')}
        description={tr('Track attendee arrival rates for each of your events.', 'Pantau kehadiran peserta untuk setiap event.')}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="card p-4 sm:p-5"><p className="text-sm text-slate-500">{tr('Total paid attendees', 'Total peserta lunas')}</p><p className="mt-2 text-2xl font-semibold">{formatNumber(totalPax)}</p></div>
        <div className="card p-4 sm:p-5"><p className="text-sm text-slate-500">{tr('Checked in', 'Sudah check-in')}</p><p className="mt-2 text-2xl font-semibold text-emerald-700">{formatNumber(totalCheck)}</p></div>
        <div className="card p-4 sm:p-5"><p className="text-sm text-slate-500">{tr('Attendance rate', 'Tingkat kehadiran')}</p><p className="mt-2 text-2xl font-semibold">{totalPax ? Math.round((totalCheck / totalPax) * 100) : 0}%</p></div>
      </div>
      <div className="card mb-6 min-w-0 p-4 sm:p-5">
        <h2 className="mb-4 font-bold">{tr('Check-ins by event', 'Check-in per event')}</h2>
        <div className="h-64 w-full min-w-0 sm:h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#64748b' }} />
              <YAxis width={36} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0' }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="checkedIn" name={tr('Checked in', 'Sudah check-in')} stackId="a" fill="#2563eb" radius={[0, 0, 0, 0]} />
              <Bar dataKey="pending" name={tr('Not yet', 'Belum')} stackId="a" fill="#cbd5e1" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
      <DataTable
        rows={data}
        rowKey={(r) => r.title}
        columns={[
          { key: 'title', header: 'Event', render: (r) => <span className="font-semibold">{r.title}</span> },
          { key: 'total', header: tr('Attendees', 'Peserta'), sortValue: (r) => r.total, render: (r) => r.total },
          { key: 'checkedIn', header: 'Check-in', sortValue: (r) => r.checkedIn, render: (r) => r.checkedIn },
          {
            key: 'pct',
            header: tr('Attendance', 'Kehadiran'),
            sortValue: (r) => r.pct,
            render: (r) => (
              <div className="flex items-center gap-3">
                <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-brand-600" style={{ width: `${r.pct}%` }} /></div>
                <span className="text-xs font-semibold">{r.pct}%</span>
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}

/* ---------------- Vouchers ---------------- */

export function Vouchers() {
  const myEvents = useMyEvents();
  const allVouchers = useAppStore((s) => s.vouchers);
  const upsertVoucher = useAppStore((s) => s.upsertVoucher);
  const toggleVoucher = useAppStore((s) => s.toggleVoucher);
  const notify = useAppStore((s) => s.notify);
  const { tr, formatPrice } = useI18n();
  const ids = new Set(myEvents.map((e) => e.id));
  const rows = allVouchers.filter((v) => v.eventId === 'all' || ids.has(v.eventId));
  const [open, setOpen] = useState(false);

  const { register, handleSubmit, reset, formState: { errors } } = useForm<{ code: string; type: 'percent' | 'flat'; value: number; quota: number; eventId: string }>({
    defaultValues: { code: '', type: 'percent', value: 10, quota: 100, eventId: myEvents[0]?.id ?? 'all' },
  });

  const submit = (f: { code: string; type: 'percent' | 'flat'; value: number; quota: number; eventId: string }) => {
    const code = f.code.trim().toUpperCase();
    if (allVouchers.some((v) => v.code === code)) {
      notify('error', tr(`Code ${code} is already in use.`, `Kode ${code} sudah digunakan.`));
      return;
    }
    const v: Voucher = { id: `vch-${Date.now().toString(36)}`, code, type: f.type, value: Number(f.value), quota: Number(f.quota), eventId: f.eventId, active: true, used: 0 };
    upsertVoucher(v);
    notify('success', tr(`Voucher ${code} created.`, `Voucher ${code} dibuat.`));
    reset();
    setOpen(false);
  };

  const titleOf = (id: string) => (id === 'all' ? tr('All events', 'Semua event') : myEvents.find((e) => e.id === id)?.title ?? '-');

  return (
    <div>
      <PageHeader
        title={tr('Vouchers & Promotions', 'Voucher & Promosi')}
        description={tr('Create promo codes to boost your ticket sales.', 'Buat kode diskon untuk meningkatkan penjualan tiket.')}
        actions={
          <Button size="sm" icon={Plus} className="!h-8 !px-3 !text-xs sm:!h-9 sm:!px-3.5 sm:!text-[13px]" onClick={() => setOpen(true)}>
            {tr('Create Voucher', 'Buat voucher')}
          </Button>
        }
      />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {rows.map((v) => (
          <div key={v.id} className="card p-4 sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-mono text-lg font-semibold tracking-wider text-slate-900">{v.code}</p>
                <p className="text-sm text-slate-500">
                  {v.type === 'percent' ? tr(`${v.value}% discount`, `Diskon ${v.value}%`) : tr(`${formatPrice(v.value)} off`, `Potongan ${formatPrice(v.value)}`)}
                </p>
              </div>
              <Switch checked={v.active} label={tr(`Toggle ${v.code}`, `Aktifkan ${v.code}`)} onChange={() => { toggleVoucher(v.id); }} />
            </div>
            <p className="mt-3 truncate text-xs text-slate-500">{titleOf(v.eventId)}</p>
            <div className="mt-4">
              <div className="mb-1 flex justify-between text-xs text-slate-500">
                <span>{tr(`Used ${v.used} of ${v.quota}`, `Terpakai ${v.used} dari ${v.quota}`)}</span>
                <span>{Math.round((v.used / v.quota) * 100)}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-accent-500" style={{ width: `${Math.min((v.used / v.quota) * 100, 100)}%` }} /></div>
            </div>
          </div>
        ))}
      </div>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={tr('Create new voucher', 'Buat voucher baru')}
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)}>{tr('Cancel', 'Batal')}</Button>
            <Button icon={Tag} onClick={handleSubmit(submit)}>{tr('Save', 'Simpan')}</Button>
          </>
        }
      >
        <form className="space-y-4" noValidate onSubmit={handleSubmit(submit)}>
          <Field label={tr('Voucher code', 'Kode voucher')} error={errors.code?.message}>
            <Input className="uppercase" hasError={!!errors.code} placeholder={tr('e.g. SUMMER20', 'Contoh: MERDEKA20')} {...register('code', { required: tr('Code is required', 'Kode wajib diisi'), minLength: { value: 4, message: tr('Minimum 4 characters', 'Minimal 4 karakter') } })} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={tr('Type', 'Jenis')}>
              <Select {...register('type')}>
                <option value="percent">{tr('Percentage (%)', 'Persentase (%)')}</option>
                <option value="flat">{tr('Flat amount (Rp)', 'Nominal (Rp)')}</option>
              </Select>
            </Field>
            <Field label={tr('Value', 'Nilai')} error={errors.value?.message}><Input type="number" min={1} hasError={!!errors.value} {...register('value', { valueAsNumber: true, min: { value: 1, message: tr('Minimum 1', 'Minimal 1') } })} /></Field>
            <Field label={tr('Usage quota', 'Kuota pemakaian')} error={errors.quota?.message}><Input type="number" min={1} hasError={!!errors.quota} {...register('quota', { valueAsNumber: true, min: { value: 1, message: tr('Minimum 1', 'Minimal 1') } })} /></Field>
            <Field label={tr('Applies to', 'Berlaku untuk')}>
              <Select {...register('eventId')}>
                {myEvents.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
                <option value="all">{tr('All events', 'Semua event')}</option>
              </Select>
            </Field>
          </div>
        </form>
      </Modal>
      <p className="mt-6 text-xs text-slate-500">
        {tr(`Total: ${rows.length} vouchers · ${formatNumber(rows.reduce((s, v) => s + v.used, 0))} redemptions.`, `Total data: ${rows.length} voucher - ${formatNumber(rows.reduce((s, v) => s + v.used, 0))} pemakaian.`)}
      </p>
    </div>
  );
}

/* ---------------- Invitation Ticket ---------------- */

export function Invitations() {
  const myEvents = useMyEvents();
  const attendees = useAppStore((s) => s.attendees);
  const addAttendees = useAppStore((s) => s.addAttendees);
  const notify = useAppStore((s) => s.notify);
  const { tr } = useI18n();
  const { register, handleSubmit, watch, reset, formState: { errors, isSubmitting } } = useForm<{ recipient: string; email: string; eventId: string; ticketId: string; qty: number; note: string }>({
    defaultValues: { recipient: '', email: '', eventId: myEvents[0]?.id ?? '', ticketId: myEvents[0]?.tickets[0]?.id ?? '', qty: 1, note: '' },
  });
  const eventId = watch('eventId');
  const ev = myEvents.find((e) => e.id === eventId);
  const invitations = attendees.filter((a) => a.orderCode.startsWith('INV-') && myEvents.some((e) => e.id === a.eventId));

  const submit = async (f: { recipient: string; email: string; eventId: string; ticketId: string; qty: number }) => {
    const target = myEvents.find((e) => e.id === f.eventId);
    const ticket = target?.tickets.find((t) => t.id === f.ticketId);
    if (!target || !ticket) return;
    const left = ticket.quota - ticket.sold;
    if (Number(f.qty) > left) {
      notify('error', tr(`Only ${left} tickets left for ${ticket.name}.`, `Sisa kuota ${ticket.name} hanya ${left}.`));
      return;
    }
    await new Promise((r) => setTimeout(r, 500));
    const code = `INV-${Date.now().toString(36).toUpperCase().slice(-5)}`;
    const list: Attendee[] = Array.from({ length: Number(f.qty) }, (_, i) => ({
      id: `${code}-${i + 1}`, name: f.recipient, email: f.email, eventId: target.id, ticketName: ticket.name,
      orderCode: code, ticketCode: `${code}-${String(i + 1).padStart(2, '0')}`, paymentStatus: 'paid', checkedIn: false,
    }));
    addAttendees(list, target.id, Number(f.qty), ticket.id);
    notify('success', tr(`${f.qty} invitation ticket(s) issued and sent to ${f.email}.`, `${f.qty} tiket undangan diterbitkan dan dikirim ke ${f.email}.`));
    reset({ recipient: '', email: '', eventId: f.eventId, ticketId: f.ticketId, qty: 1, note: '' });
  };

  return (
    <div>
      <PageHeader
        title={tr('Invitation Tickets', 'Tiket Undangan')}
        description={tr('Issue complimentary tickets for VIP guests, media, or sponsors.', 'Terbitkan tiket gratis untuk tamu VIP, media, atau sponsor.')}
      />
      <div className="grid gap-6 lg:grid-cols-5">
        <form onSubmit={handleSubmit(submit)} noValidate className="card min-w-0 space-y-4 p-4 sm:p-6 lg:col-span-2">
          <Field label={tr('Recipient name', 'Nama penerima')} error={errors.recipient?.message}><Input hasError={!!errors.recipient} {...register('recipient', { required: tr('Name is required', 'Nama wajib diisi') })} /></Field>
          <Field label={tr('Recipient email', 'Email penerima')} error={errors.email?.message}><Input type="email" hasError={!!errors.email} {...register('email', { required: tr('Email is required', 'Email wajib diisi'), pattern: { value: /^\S+@\S+\.\S+$/, message: tr('Invalid email format', 'Format tidak valid') } })} /></Field>
          <Field label="Event"><Select {...register('eventId')}>{myEvents.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</Select></Field>
          <Field label={tr('Ticket tier', 'Kategori tiket')}><Select {...register('ticketId')}>{ev?.tickets.map((t) => <option key={t.id} value={t.id}>{t.name} ({tr(`${t.quota - t.sold} left`, `sisa ${t.quota - t.sold}`)})</option>)}</Select></Field>
          <Field label={tr('Quantity', 'Jumlah')} error={errors.qty?.message}><Input type="number" min={1} max={20} hasError={!!errors.qty} {...register('qty', { valueAsNumber: true, min: { value: 1, message: tr('Minimum 1', 'Minimal 1') }, max: { value: 20, message: tr('Maximum 20', 'Maksimal 20') } })} /></Field>
          <Button type="submit" full icon={Gift} loading={isSubmitting}>{tr('Send Invitation Ticket', 'Kirim tiket undangan')}</Button>
        </form>
        <div className="min-w-0 lg:col-span-3">
          <h2 className="mb-3 font-bold">{tr('Sent Invitations', 'Undangan terkirim')}</h2>
          <div className="card divide-y divide-slate-100">
            {invitations.length === 0 && <p className="p-6 text-sm text-slate-500">{tr('No invitation tickets issued yet.', 'Belum ada tiket undangan.')}</p>}
            {invitations.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-3 p-4">
                <div className="min-w-0"><p className="truncate font-semibold">{a.name}</p><p className="truncate text-xs text-slate-500">{a.email} - {a.ticketName}</p></div>
                <span className="shrink-0 font-mono text-xs text-slate-500">{a.ticketCode}</span>
              </div>
            ))}
          </div>
          <p className="mt-4 flex items-center gap-2 text-xs text-slate-500"><Users className="h-3.5 w-3.5 shrink-0" /> {tr('Invitation tickets are excluded from revenue totals.', 'Tiket undangan tidak dihitung sebagai pendapatan.')}</p>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Staff Management ---------------- */

export function StaffManagement() {
  const myEvents = useMyEvents();
  const staff = useAppStore((s) => s.staff);
  const toggleStaff = useAppStore((s) => s.toggleStaff);
  const hydrateFromApi = useAppStore((s) => s.hydrateFromApi);
  const notify = useAppStore((s) => s.notify);
  const { tr, formatDate } = useI18n();
  const [editing, setEditing] = useState<'new' | string | null>(null);

  const current = staff.find((s) => s.id === editing);
  const { register, handleSubmit, reset, watch, setValue, formState: { errors, isSubmitting } } = useForm<{ name: string; email: string; password: string; eventIds: string[] }>({
    values: editing === 'new' || !current
      ? { name: '', email: '', password: '', eventIds: [] }
      : { name: current.name, email: current.email, password: '', eventIds: current.eventIds },
  });
  const selectedEvents = watch('eventIds') ?? [];

  const submit = async (f: { name: string; email: string; password: string; eventIds: string[] }) => {
    try {
      if (editing === 'new') {
        await api.users.createStaff({
          name: f.name.trim(),
          email: f.email.trim(),
          password: f.password.trim(),
          active: true,
          eventIds: f.eventIds ?? [],
        });
      } else if (editing) {
        await api.users.updateStaff(editing, {
          name: f.name.trim(),
          email: f.email.trim(),
          password: f.password.trim() || undefined,
          active: current?.active ?? true,
          eventIds: f.eventIds ?? [],
        });
      }
      await hydrateFromApi();
      notify('success', tr('Staff member saved.', 'Data staff disimpan.'));
      setEditing(null);
      reset();
    } catch (err) {
      notify('error', err instanceof ApiError ? err.message : tr('Failed to save staff member.', 'Gagal menyimpan data staff.'));
    }
  };

  const toggleEvent = (id: string) => {
    const next = selectedEvents.includes(id) ? selectedEvents.filter((x) => x !== id) : [...selectedEvents, id];
    setValue('eventIds', next, { shouldDirty: true });
  };

  return (
    <div>
      <PageHeader
        title={tr('Staff Management', 'Kelola Staff')}
        description={tr('Add gate check-in staff and assign per-event scanner access.', 'Tambahkan staff check-in dan tentukan akses per event.')}
        actions={
          <Button size="sm" icon={Plus} className="!h-8 !px-3 !text-xs sm:!h-9 sm:!px-3.5 sm:!text-[13px]" onClick={() => setEditing('new')}>
            {tr('Add Staff', 'Tambah staff')}
          </Button>
        }
      />
      <DataTable
        rows={staff}
        rowKey={(s) => s.id}
        searchable={(s) => `${s.name} ${s.email}`}
        searchPlaceholder={tr('Search staff', 'Cari staff')}
        columns={[
          { key: 'name', header: tr('Name', 'Nama'), render: (s) => <span className="font-semibold">{s.name}</span> },
          { key: 'email', header: 'Email', render: (s) => s.email },
          { key: 'events', header: tr('Assigned Events', 'Event ditugaskan'), render: (s) => <span>{s.eventIds.length} {tr('events', 'event')}</span> },
          {
            key: 'active',
            header: 'Status',
            render: (s) => (
              <div className="flex items-center gap-3">
                <Switch
                  checked={s.active}
                  label={tr(`Toggle ${s.name}`, `Status ${s.name}`)}
                  onChange={() => {
                    toggleStaff(s.id);
                    notify('info', s.active ? tr(`${s.name} deactivated.`, `${s.name} dinonaktifkan.`) : tr(`${s.name} activated.`, `${s.name} diaktifkan.`));
                  }}
                />
                <StatusBadge value={s.active ? 'active' : 'inactive'} />
              </div>
            ),
          },
          { key: 'edit', header: '', render: (s) => <Button variant="ghost" size="sm" onClick={() => setEditing(s.id)}>{tr('Manage Access', 'Atur akses')}</Button> },
        ]}
      />
      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? tr('Add staff member', 'Tambah staff') : tr('Manage staff access', 'Atur staff')}
        footer={
          <>
            <Button variant="outline" onClick={() => setEditing(null)}>{tr('Cancel', 'Batal')}</Button>
            <Button loading={isSubmitting} onClick={handleSubmit(submit)}>{tr('Save', 'Simpan')}</Button>
          </>
        }
      >
        <form className="space-y-4" noValidate onSubmit={handleSubmit(submit)}>
          <Field label={tr('Staff name', 'Nama staff')} error={errors.name?.message}><Input hasError={!!errors.name} {...register('name', { required: tr('Name is required', 'Nama wajib diisi') })} /></Field>
          <Field label="Email" error={errors.email?.message}><Input type="email" hasError={!!errors.email} {...register('email', { required: tr('Email is required', 'Email wajib diisi'), pattern: { value: /^\S+@\S+\.\S+$/, message: tr('Invalid email format', 'Format tidak valid') } })} /></Field>
          <Field
            label={editing === 'new' ? tr('Staff login password', 'Password login staff') : tr('New password (optional)', 'Password baru (opsional)')}
            error={errors.password?.message}
            hint={editing === 'new' ? tr('Minimum 8 characters for staff check-in login', 'Minimal 8 karakter untuk login staff check-in') : tr('Leave blank to keep current password', 'Kosongkan jika tidak ingin mengubah password')}
          >
            <Input
              type="password"
              autoComplete="new-password"
              hasError={!!errors.password}
              {...register('password', {
                validate: (val) => {
                  const trimmed = val.trim();
                  if (editing === 'new' && trimmed.length < 8) {
                    return tr('Password must be at least 8 characters', 'Password minimal 8 karakter');
                  }
                  if (editing !== 'new' && trimmed.length > 0 && trimmed.length < 8) {
                    return tr('Password must be at least 8 characters', 'Password minimal 8 karakter');
                  }
                  return true;
                },
              })}
            />
          </Field>
          <div>
            <p className="label">{tr('Event access', 'Akses event')}</p>
            <div className="space-y-2">
              {myEvents.map((e) => (
                <label key={e.id} className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 p-3 hover:bg-slate-50">
                  <input type="checkbox" className="h-4 w-4 shrink-0 accent-brand-700" checked={selectedEvents.includes(e.id)} onChange={() => toggleEvent(e.id)} />
                  <span className="min-w-0 truncate text-sm font-medium">{e.title}</span>
                  <span className="ml-auto shrink-0 text-xs text-slate-500">{formatDate(e.startDate)}</span>
                </label>
              ))}
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
