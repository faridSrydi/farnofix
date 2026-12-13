import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CalendarDays, Download, MapPin, RotateCcw, Search, Ticket as TicketIcon, Printer } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { api } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import type { Attendee, EventItem, Transaction } from '../../types';
import { todayIso } from '../../utils';
import { Badge, Button, EmptyState, Input, PageHeader, StatusBadge, Tabs } from '../../components/ui/primitives';
import { Modal } from '../../components/ui/Modal';
import { QrCode } from '../../components/ui/QrCode';
import { MyTicketSkeleton } from '../../components/ui/Skeleton';

type TabKey = 'aktif' | 'mendatang' | 'digunakan' | 'riwayat';

export default function MyTicket() {
  const user = useAppStore((s) => s.user);
  const apiOnline = useAppStore((s) => s.apiOnline);
  const transactions = useAppStore((s) => s.transactions);
  const attendees = useAppStore((s) => s.attendees);
  const events = useAppStore((s) => s.events);
  const requestRefund = useAppStore((s) => s.requestRefund);
  const notify = useAppStore((s) => s.notify);
  const navigate = useNavigate();
  const { tr, formatDate, formatDateTime, formatPrice } = useI18n();

  const [tab, setTab] = useState<TabKey>('aktif');
  const [loading, setLoading] = useState(true);
  const [guestCode, setGuestCode] = useState('');
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundReason, setRefundReason] = useState('');
  const [submittingRefund, setSubmittingRefund] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setLoading(false), 380);
    return () => window.clearTimeout(t);
  }, []);
  const [guestResult, setGuestResult] = useState<Transaction | null | 'notfound'>(null);
  const [detail, setDetail] = useState<{ tx: Transaction; event: EventItem; tickets: Attendee[] } | null>(null);

  const myOrders = useMemo(
    () => (user ? transactions.filter((t) => t.buyerEmail.toLowerCase() === user.email.toLowerCase()) : []),
    [transactions, user],
  );

  const classify = (tx: Transaction) => {
    const ev = events.find((e) => e.id === tx.eventId);
    const tickets = attendees.filter((a) => a.orderCode === tx.code);
    const allUsed = tickets.length > 0 && tickets.every((a) => a.checkedIn);
    if (!ev) return { key: 'riwayat' as TabKey, ev };
    if (allUsed || ev.status === 'completed') return { key: 'digunakan' as TabKey, ev };
    if (ev.status === 'ongoing' || ev.startDate === todayIso()) return { key: 'aktif' as TabKey, ev };
    return { key: 'mendatang' as TabKey, ev };
  };

  const grouped = useMemo(() => {
    const base = { aktif: [] as Transaction[], mendatang: [] as Transaction[], digunakan: [] as Transaction[], riwayat: myOrders };
    myOrders.forEach((tx) => base[classify(tx).key].push(tx));
    return base;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myOrders, attendees, events]);

  const visible = tab === 'riwayat' ? myOrders : grouped[tab];

  const lookupGuest = async (e: FormEvent) => {
    e.preventDefault();
    const code = guestCode.trim().toUpperCase();
    if (!code) return;
    if (apiOnline) {
      try {
        const b = await api.bookings.lookup(code);
        setGuestResult({
          id: b.id,
          code: b.orderCode,
          buyerName: b.buyerName,
          buyerEmail: b.buyerEmail,
          eventId: b.eventId,
          ticketId: b.ticketCategoryId,
          ticketName: b.ticketName,
          qty: b.qty,
          subtotal: b.subtotal,
          discount: b.discount,
          fee: b.fee,
          total: b.total,
          status: b.status === 'cancelled' ? 'failed' : b.status,
          method: 'Midtrans',
          createdAt: b.createdAt,
        });
        return;
      } catch {
        // fall back to local store lookup below
      }
    }
    const found = transactions.find((t) => t.code.toUpperCase() === code);
    setGuestResult(found ?? 'notfound');
  };

  const openDetail = async (tx: Transaction) => {
    const event = events.find((e) => e.id === tx.eventId);
    if (!event) return;
    setRefundOpen(false);
    setRefundReason('');
    let tickets = attendees.filter((a) => a.orderCode === tx.code);
    if (apiOnline && tickets.length === 0) {
      tickets = await api.tickets.byOrder(tx.code).catch(() => []);
    }
    setDetail({ tx, event, tickets });
  };

  const submitRefund = async () => {
    if (!detail) return;
    setSubmittingRefund(true);
    const ok = await requestRefund(detail.tx.code, refundReason.trim() || 'Pengajuan pembatalan oleh pembeli');
    setSubmittingRefund(false);
    if (ok) {
      setDetail({ ...detail, tx: { ...detail.tx, status: 'refund_requested' } });
      setRefundOpen(false);
      setRefundReason('');
    }
  };

  const downloadTicket = () => notify('success', tr('E-ticket downloaded.', 'E-ticket berhasil diunduh.'));

  const renderOrders = (list: Transaction[]) => (
    <div className="space-y-4">
      {list.map((tx) => {
        const ev = events.find((e) => e.id === tx.eventId);
        if (!ev) return null;
        const tickets = attendees.filter((a) => a.orderCode === tx.code);
        const used = tickets.filter((a) => a.checkedIn).length;
        return (
          <motion.div key={tx.code} layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="card flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
            <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl" style={{ background: `linear-gradient(135deg, ${ev.posterFrom}, ${ev.posterTo})` }}>
              {ev.posterImage && <img src={ev.posterImage} alt={ev.title} loading="lazy" className="h-full w-full object-cover" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge value={tx.status} />
                <span className="font-mono text-xs text-slate-500">{tx.code}</span>
              </div>
              <p className="mt-1.5 truncate font-bold text-slate-900">{ev.title}</p>
              <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500">
                <span className="flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" />{formatDate(ev.startDate)}</span>
                <span className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" />{ev.city}</span>
                <span>{tx.qty} x {tx.ticketName}</span>
                {tickets.length > 0 && <span>{used}/{tickets.length} {tr('checked in', 'sudah check-in')}</span>}
              </p>
            </div>
            <div className="flex w-full gap-2 sm:w-auto">
              <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={() => openDetail(tx)}>{tr('Details', 'Detail')}</Button>
              <Button size="sm" className="flex-1 sm:flex-none" icon={TicketIcon} onClick={() => openDetail(tx)}>E-Ticket</Button>
            </div>
          </motion.div>
        );
      })}
    </div>
  );

  return (
    <div className="container-x py-10">
      <PageHeader
        title={tr('My Tickets', 'My Ticket')}
        description={
          user
            ? tr('All your tickets and order history are stored here.', 'Semua tiket dan riwayat pesananmu tersimpan di sini.')
            : tr('Sign in to view your tickets, or look up a guest order using your order code.', 'Masuk untuk melihat tiket, atau cari pesanan tamu dengan kode pesanan.')
        }
      />

      {loading ? (
        <MyTicketSkeleton />
      ) : !user ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="card p-6">
            <h2 className="font-bold text-slate-900">{tr('Sign in to your account', 'Masuk ke akun')}</h2>
            <p className="mt-1 text-sm text-slate-500">{tr('Your tickets and order history will appear immediately after signing in.', 'Tiket dan riwayat pembelian akan langsung tampil setelah login.')}</p>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="mt-5 flex h-11 w-full items-center justify-center rounded-xl bg-brand-600 text-sm font-semibold text-white transition hover:bg-brand-700 active:scale-[0.99]"
            >
              {tr('Sign in', 'Masuk')}
            </button>
          </div>
          <div className="card p-6">
            <h2 className="font-bold text-slate-900">{tr('Find guest ticket', 'Cari tiket tamu')}</h2>
            <p className="mt-1 text-sm text-slate-500">{tr('Enter the order code (e.g. FNX-260002) you received at checkout.', 'Masukkan kode pesanan (contoh: FNX-260002) yang kamu terima saat checkout.')}</p>
            <form onSubmit={lookupGuest} className="mt-5 flex gap-2">
              <Input value={guestCode} onChange={(e) => setGuestCode(e.target.value)} placeholder={tr('Order code', 'Kode pesanan')} aria-label={tr('Order code', 'Kode pesanan')} />
              <Button type="submit" icon={Search}>{tr('Search', 'Cari')}</Button>
            </form>
            {guestResult === 'notfound' && <p className="mt-3 text-sm text-rose-600">{tr('Order not found. Please check the code again.', 'Pesanan tidak ditemukan. Periksa kembali kodenya.')}</p>}
            {guestResult && guestResult !== 'notfound' && (
              <div className="mt-4 rounded-xl bg-slate-50 p-4">
                <p className="text-sm font-semibold">{guestResult.code} - {guestResult.qty} x {guestResult.ticketName}</p>
                <Button size="sm" variant="outline" className="mt-3" onClick={() => openDetail(guestResult)}>{tr('View E-Ticket', 'Lihat E-Ticket')}</Button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          <Tabs<TabKey>
            value={tab}
            onChange={setTab}
            items={[
              { value: 'aktif', label: tr('Active', 'Aktif'), count: grouped.aktif.length },
              { value: 'mendatang', label: tr('Upcoming', 'Mendatang'), count: grouped.mendatang.length },
              { value: 'digunakan', label: tr('Used', 'Sudah Digunakan'), count: grouped.digunakan.length },
              { value: 'riwayat', label: tr('Order History', 'Riwayat Pesanan'), count: myOrders.length },
            ]}
          />
          <div className="mt-6">
            {visible.length === 0 ? (
              <EmptyState
                icon={TicketIcon}
                title={tr('No tickets in this tab yet', 'Belum ada tiket di kategori ini')}
                text={tr('Discover exciting events and book your first ticket now.', 'Temukan event seru dan pesan tiket pertamamu sekarang.')}
                action={<Link to="/explore"><Button variant="outline">{tr('Explore Events', 'Jelajahi Event')}</Button></Link>}
              />
            ) : renderOrders(visible)}
          </div>
        </>
      )}

      <Modal open={!!detail} onClose={() => setDetail(null)} title="E-Ticket" size="lg"
        footer={
          <>
            {detail && user && detail.tx.status === 'paid' && !detail.tickets.some((t) => t.checkedIn) && (
              <Button variant="outline" icon={RotateCcw} onClick={() => setRefundOpen((v) => !v)}>
                {tr('Request Refund', 'Ajukan Refund')}
              </Button>
            )}
            <Button variant="outline" icon={Printer} onClick={() => window.print()}>{tr('Print', 'Cetak')}</Button>
            <Button icon={Download} onClick={downloadTicket}>{tr('Download Ticket', 'Unduh Tiket')}</Button>
          </>
        }
      >
        {detail && (
          <div className="space-y-6">
            <div className="overflow-hidden rounded-2xl border border-slate-200">
              <div className="relative overflow-hidden p-5 text-white" style={{ background: `linear-gradient(135deg, ${detail.event.posterFrom}, ${detail.event.posterTo})` }}>
                {detail.event.posterImage && (
                  <>
                    <img src={detail.event.posterImage} alt={detail.event.title} className="absolute inset-0 h-full w-full object-cover opacity-35" />
                    <div className="absolute inset-0 bg-slate-950/50" />
                  </>
                )}
                <div className="relative">
                  <p className="text-xs font-semibold uppercase tracking-wider text-white/80">{detail.event.city}</p>
                  <p className="mt-1 text-xl font-semibold">{detail.event.title}</p>
                  <p className="mt-1 text-sm text-white/90">{formatDate(detail.event.startDate)} - {detail.event.time}</p>
                  <p className="text-sm text-white/90">{detail.event.venue}</p>
                </div>
              </div>
              <div className="grid gap-6 p-5 sm:grid-cols-[1fr_auto]">
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div><dt className="text-slate-500">Kode pesanan</dt><dd className="font-mono font-semibold">{detail.tx.code}</dd></div>
                  <div><dt className="text-slate-500">Kategori</dt><dd className="font-semibold">{detail.tx.ticketName}</dd></div>
                  <div><dt className="text-slate-500">Jumlah</dt><dd className="font-semibold">{detail.tx.qty} tiket</dd></div>
                  <div><dt className="text-slate-500">Total bayar</dt><dd className="font-semibold">{formatPrice(detail.tx.total)}</dd></div>
                  <div><dt className="text-slate-500">Metode</dt><dd className="font-semibold">{detail.tx.method}</dd></div>
                  <div><dt className="text-slate-500">Dibeli</dt><dd className="font-semibold">{formatDateTime(detail.tx.createdAt)}</dd></div>
                </dl>
                <div className="flex flex-col items-center gap-2">
                  <QrCode value={detail.tickets[0]?.qrPayload ?? detail.tickets[0]?.ticketCode ?? detail.tx.code} size={130} />
                  <p className="font-mono text-[11px] text-slate-500">{detail.tickets[0]?.ticketCode ?? detail.tx.code}</p>
                </div>
              </div>
            </div>
            {refundOpen && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-3">
                <p className="text-sm font-bold text-amber-950">Ajukan Pengembalian Dana (Refund)</p>
                <Input
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="Alasan refund (opsional, mis. berhalangan hadir)"
                />
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="outline" onClick={() => setRefundOpen(false)}>Batal</Button>
                  <Button size="sm" loading={submittingRefund} onClick={submitRefund}>Kirim Pengajuan</Button>
                </div>
              </div>
            )}
            <div className="space-y-2">
              <p className="text-sm font-bold text-slate-900">Daftar tiket</p>
              {detail.tickets.map((a) => (
                <div key={a.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3">
                  <div>
                    <p className="text-sm font-semibold">{a.name}</p>
                    <p className="font-mono text-xs text-slate-500">{a.ticketCode}</p>
                  </div>
                  {a.checkedIn ? <Badge tone="amber">Sudah digunakan</Badge> : <Badge tone="green">Belum digunakan</Badge>}
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
