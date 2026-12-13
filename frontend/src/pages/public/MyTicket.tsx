import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  CalendarDays, Clock, CreditCard, Download, Lock, MapPin, Printer, RotateCcw, Search, Ticket as TicketIcon, XCircle,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { api } from '../../lib/api';
import { openMidtransSnap } from '../../lib/midtrans';
import { useI18n } from '../../lib/i18n';
import type { Attendee, EventItem, Transaction } from '../../types';
import { todayIso } from '../../utils';
import {
  downloadAllTicketImages,
  downloadTicketImage,
  FARNOVIX_BLUE_PATTERN_CSS,
  printTickets,
  type TicketCardInput,
} from '../../utils/ticketExport';
import { Button, EmptyState, Input, PageHeader, StatusBadge, Tabs } from '../../components/ui/primitives';
import { Modal } from '../../components/ui/Modal';
import { QrCode } from '../../components/ui/QrCode';
import { MyTicketSkeleton } from '../../components/ui/Skeleton';
import { AnimatedPageIcon } from '../../components/home/AnimatedSectionIcon';

type TabKey = 'aktif' | 'mendatang' | 'digunakan' | 'riwayat';

export default function MyTicket() {
  const user = useAppStore((s) => s.user);
  const apiOnline = useAppStore((s) => s.apiOnline);
  const transactions = useAppStore((s) => s.transactions);
  const attendees = useAppStore((s) => s.attendees);
  const events = useAppStore((s) => s.events);
  const requestRefund = useAppStore((s) => s.requestRefund);
  const hydrateFromApi = useAppStore((s) => s.hydrateFromApi);
  const notify = useAppStore((s) => s.notify);
  const navigate = useNavigate();
  const { tr, formatDate, formatDateTime, formatPrice } = useI18n();

  const [tab, setTab] = useState<TabKey>('aktif');
  const [loading, setLoading] = useState(true);
  const [guestCode, setGuestCode] = useState('');
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundReason, setRefundReason] = useState('');
  const [submittingRefund, setSubmittingRefund] = useState(false);
  const [payingOrderCode, setPayingOrderCode] = useState<string | null>(null);
  const [cancellingOrderCode, setCancellingOrderCode] = useState<string | null>(null);
  const [downloadingTarget, setDownloadingTarget] = useState<number | 'all' | null>(null);
  const [printingTicket, setPrintingTicket] = useState(false);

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

  const pendingOrders = useMemo(
    () => myOrders.filter((t) => t.status === 'pending'),
    [myOrders],
  );

  const classify = (tx: Transaction) => {
    const ev = events.find((e) => e.id === tx.eventId);
    // Hanya pesanan LUNAS (`paid`) yang boleh masuk tab e-ticket Aktif / Mendatang / Digunakan.
    if (!ev || tx.status !== 'paid') return { key: 'riwayat' as TabKey, ev };
    const tickets = attendees.filter((a) => a.orderCode === tx.code);
    const allUsed = tickets.length > 0 && tickets.every((a) => a.checkedIn);
    if (allUsed || ev.status === 'completed') return { key: 'digunakan' as TabKey, ev };
    if (ev.status === 'ongoing' || ev.startDate === todayIso()) return { key: 'aktif' as TabKey, ev };
    return { key: 'mendatang' as TabKey, ev };
  };

  const grouped = useMemo(() => {
    const base = { aktif: [] as Transaction[], mendatang: [] as Transaction[], digunakan: [] as Transaction[], riwayat: myOrders };
    myOrders.forEach((tx) => {
      const k = classify(tx).key;
      if (k !== 'riwayat') base[k].push(tx);
    });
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

  const resumePayment = async (tx: Transaction) => {
    if (payingOrderCode) return;
    setPayingOrderCode(tx.code);
    try {
      let snapToken = tx.snapToken;
      let paymentUrl = tx.paymentUrl;
      if (apiOnline) {
        const pay = await api.payments.getByOrder(tx.code);
        if (pay.status === 'paid') {
          await hydrateFromApi();
          notify('success', tr('Payment already confirmed! Your e-ticket is ready.', 'Pembayaran sudah lunas! E-ticket kamu sudah siap.'));
          return;
        }
        if (pay.status === 'cancelled' || pay.status === 'expired' || pay.status === 'failed') {
          await hydrateFromApi();
          notify('info', tr('This order has already been cancelled or expired.', 'Pesanan ini sudah dibatalkan atau kadaluarsa.'));
          return;
        }
        snapToken = pay.snapToken ?? snapToken;
        paymentUrl = pay.paymentUrl ?? paymentUrl;
      }

      const opened = await openMidtransSnap(
        snapToken,
        {
          onSuccess: async () => {
            notify('success', tr('Payment received! Updating your e-ticket...', 'Pembayaran diterima! Memperbarui e-ticket kamu...'));
            await new Promise((r) => setTimeout(r, 900));
            await hydrateFromApi();
            setDetail(null);
          },
          onPending: () => {
            notify('info', tr('Payment is still pending. Complete it before the deadline expires.', 'Pembayaran masih menunggu penyelesaian. Selesaikan sebelum batas waktu habis.'));
          },
          onError: () => {
            notify('error', tr('Payment failed. Try opening the payment page again or cancel the order.', 'Pembayaran gagal. Coba buka halaman pembayaran lagi atau batalkan pesanan.'));
          },
          onClose: () => {
            notify('info', tr('Payment popup closed. You can reopen it anytime while the order is pending.', 'Popup pembayaran ditutup. Kamu bisa membukanya lagi selama status masih pending.'));
          },
        },
        paymentUrl,
      );

      if (!opened) {
        notify('error', tr('Payment link is unavailable for this order.', 'Tautan pembayaran tidak tersedia untuk pesanan ini.'));
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : tr('Failed to open payment page.', 'Gagal membuka halaman pembayaran.'));
    } finally {
      setPayingOrderCode(null);
    }
  };

  const cancelPendingOrder = async (tx: Transaction) => {
    if (cancellingOrderCode) return;
    setCancellingOrderCode(tx.code);
    try {
      await Promise.allSettled([
        api.bookings.cancel(tx.code),
        api.payments.cancel(tx.code),
      ]);
      window.snap?.hide?.();
      if (detail?.tx.code === tx.code) setDetail(null);
      if (guestResult && guestResult !== 'notfound' && guestResult.code === tx.code) {
        setGuestResult({ ...guestResult, status: 'failed' });
      }
      await hydrateFromApi();
      notify('info', tr(`Order ${tx.code} has been cancelled.`, `Pesanan ${tx.code} berhasil dibatalkan.`));
    } catch (err) {
      notify('error', err instanceof Error ? err.message : tr('Failed to cancel order.', 'Gagal membatalkan pesanan.'));
    } finally {
      setCancellingOrderCode(null);
    }
  };

  const openDetail = async (tx: Transaction) => {
    const event = events.find((e) => e.id === tx.eventId);
    if (!event) return;
    setRefundOpen(false);
    setRefundReason('');
    let tickets: Attendee[] = [];
    // Hanya muat QR e-ticket jika pesanan benar-benar LUNAS (`paid`)
    if (tx.status === 'paid') {
      tickets = attendees.filter((a) => a.orderCode === tx.code);
      if (apiOnline && tickets.length < tx.qty) {
        const fetched = await api.tickets.byOrder(tx.code).catch(() => []);
        if (fetched.length > 0) tickets = fetched;
      }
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

  const buildCardInputs = (): TicketCardInput[] => {
    if (!detail) return [];
    const base = {
      tx: detail.tx,
      event: detail.event,
      dateFormatted: formatDate(detail.event.startDate),
      orderedAtFormatted: formatDateTime(detail.tx.createdAt),
      labels: {
        paidBadge: tr('Paid', 'Lunas'),
        orderCode: tr('Order code', 'Kode pesanan'),
        ticketTier: tr('Ticket tier', 'Kategori'),
        attendee: tr('Attendee', 'Pemegang tiket'),
        ticketNo: tr('Ticket', 'Tiket ke'),
        orderedAt: tr('Ordered at', 'Dibeli'),
        status: tr('Status', 'Status'),
        valid: tr('Valid', 'Belum digunakan'),
        checkedIn: tr('Checked in', 'Sudah digunakan'),
        scanHint: tr('Show this QR code at the venue entrance', 'Tunjukkan QR Code ini saat masuk venue'),
      },
    };
    const list: (Attendee | null)[] = detail.tickets.length > 0 ? detail.tickets : [null];
    return list.map((ticket, index) => ({ ...base, ticket, index, total: list.length }));
  };

  const handlePrintTickets = async () => {
    const inputs = buildCardInputs();
    if (inputs.length === 0 || printingTicket) return;
    setPrintingTicket(true);
    try {
      await printTickets(inputs);
    } catch {
      notify('error', tr('Failed to prepare ticket for printing.', 'Gagal menyiapkan tiket untuk dicetak.'));
    } finally {
      setPrintingTicket(false);
    }
  };

  const handleDownloadOne = async (index: number) => {
    const input = buildCardInputs()[index];
    if (!input || downloadingTarget !== null) return;
    setDownloadingTarget(index);
    try {
      await downloadTicketImage(input);
      notify('success', tr('E-ticket image downloaded.', 'Gambar E-ticket berhasil diunduh.'));
    } catch {
      notify('error', tr('Failed to download e-ticket image.', 'Gagal mengunduh gambar E-ticket.'));
    } finally {
      setDownloadingTarget(null);
    }
  };

  const handleDownloadAll = async () => {
    const inputs = buildCardInputs();
    if (inputs.length === 0 || downloadingTarget !== null) return;
    setDownloadingTarget('all');
    try {
      await downloadAllTicketImages(inputs);
      notify(
        'success',
        inputs.length > 1
          ? tr(`${inputs.length} e-ticket images downloaded.`, `${inputs.length} gambar E-ticket berhasil diunduh.`)
          : tr('E-ticket image downloaded.', 'Gambar E-ticket berhasil diunduh.'),
      );
    } catch {
      notify('error', tr('Failed to download e-ticket images.', 'Gagal mengunduh gambar E-ticket.'));
    } finally {
      setDownloadingTarget(null);
    }
  };

  const renderOrders = (list: Transaction[]) => (
    <div className="space-y-4">
      {list.map((tx) => {
        const ev = events.find((e) => e.id === tx.eventId);
        if (!ev) return null;
        const isPaid = tx.status === 'paid';
        const isPending = tx.status === 'pending';
        const tickets = isPaid ? attendees.filter((a) => a.orderCode === tx.code) : [];
        const used = tickets.filter((a) => a.checkedIn).length;
        return (
          <motion.div
            key={tx.code}
            layout
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="card flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5"
          >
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
                {isPaid && tickets.length > 0 && <span>{used}/{tickets.length} {tr('checked in', 'sudah check-in')}</span>}
              </p>
              {isPending && (
                <p className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                  <Lock className="h-3.5 w-3.5" />
                  <span>{tr('E-ticket is locked until payment is completed.', 'E-ticket terkunci sampai pembayaran diselesaikan.')}</span>
                </p>
              )}
            </div>
            <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:flex-nowrap">
              {isPaid ? (
                <>
                  <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={() => void openDetail(tx)}>
                    {tr('Details', 'Detail')}
                  </Button>
                  <Button size="sm" className="flex-1 sm:flex-none" icon={TicketIcon} onClick={() => void openDetail(tx)}>
                    E-Ticket
                  </Button>
                </>
              ) : isPending ? (
                <>
                  <Button
                    size="sm"
                    icon={CreditCard}
                    loading={payingOrderCode === tx.code}
                    className="flex-1 !bg-brand-600 hover:!bg-brand-700 sm:flex-none"
                    onClick={() => void resumePayment(tx)}
                  >
                    {tr('Open Payment', 'Bayar Sekarang')}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    icon={XCircle}
                    loading={cancellingOrderCode === tx.code}
                    className="flex-1 !border-rose-200 !text-rose-600 hover:!bg-rose-50 sm:flex-none"
                    onClick={() => void cancelPendingOrder(tx)}
                  >
                    {tr('Cancel', 'Batalkan')}
                  </Button>
                </>
              ) : (
                <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={() => void openDetail(tx)}>
                  {tr('Order Details', 'Detail Pesanan')}
                </Button>
              )}
            </div>
          </motion.div>
        );
      })}
    </div>
  );

  const isDetailPaid = detail?.tx.status === 'paid';
  const isDetailPending = detail?.tx.status === 'pending';

  return (
    <div className="container-x py-10">
      <PageHeader
        icon={<AnimatedPageIcon name="mytickets" className="h-7 w-7 sm:h-8 sm:w-8" />}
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
              <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">{guestResult.code} - {guestResult.qty} x {guestResult.ticketName}</p>
                  <StatusBadge value={guestResult.status} />
                </div>
                {guestResult.status === 'paid' ? (
                  <Button size="sm" icon={TicketIcon} onClick={() => void openDetail(guestResult)}>
                    {tr('View E-Ticket', 'Lihat E-Ticket')}
                  </Button>
                ) : guestResult.status === 'pending' ? (
                  <div className="space-y-2">
                    <p className="flex items-center gap-1.5 text-xs text-amber-800">
                      <Lock className="h-3.5 w-3.5 shrink-0" />
                      {tr('Complete payment first to unlock your E-Ticket QR.', 'Selesaikan pembayaran terlebih dahulu untuk membuka E-Ticket QR.')}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        icon={CreditCard}
                        loading={payingOrderCode === guestResult.code}
                        className="!bg-brand-600 hover:!bg-brand-700"
                        onClick={() => void resumePayment(guestResult)}
                      >
                        {tr('Open Payment Page', 'Buka Halaman Pembayaran')}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        icon={XCircle}
                        loading={cancellingOrderCode === guestResult.code}
                        className="!border-rose-200 !text-rose-600 hover:!bg-rose-50"
                        onClick={() => void cancelPendingOrder(guestResult)}
                      >
                        {tr('Cancel Order', 'Batalkan Pesanan')}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => void openDetail(guestResult)}>
                    {tr('Order Details', 'Detail Pesanan')}
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Highlight pesanan yang menunggu pembayaran di bagian atas agar mudah dilanjutkan / dibatalkan */}
          {pendingOrders.length > 0 && tab !== 'riwayat' && (
            <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 sm:p-5">
              <div className="mb-3 flex items-center gap-2 text-sm font-bold text-amber-950">
                <Clock className="h-4 w-4 text-amber-600" />
                <span>
                  {tr(
                    `You have ${pendingOrders.length} order(s) awaiting payment`,
                    `Kamu memiliki ${pendingOrders.length} pesanan menunggu pembayaran`,
                  )}
                </span>
              </div>
              {renderOrders(pendingOrders)}
            </div>
          )}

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
                illustration="/icons/empty-events-farnovix.svg"
                title={tr('No tickets in this tab yet', 'Belum ada tiket di kategori ini')}
                text={tr('Discover exciting events and book your first ticket now.', 'Temukan event seru dan pesan tiket pertamamu sekarang.')}
                action={<Link to="/explore"><Button variant="outline">{tr('Explore Events', 'Jelajahi Event')}</Button></Link>}
              />
            ) : renderOrders(visible)}
          </div>
        </>
      )}

      <Modal
        open={!!detail}
        onClose={() => setDetail(null)}
        title={isDetailPaid ? 'E-Ticket' : tr('Order Details', 'Detail Pesanan')}
        size="lg"
        footer={
          isDetailPaid ? (
            <>
              {detail && user && !detail.tickets.some((t) => t.checkedIn) && (
                <Button variant="outline" icon={RotateCcw} onClick={() => setRefundOpen((v) => !v)}>
                  {tr('Request Refund', 'Ajukan Refund')}
                </Button>
              )}
              <Button variant="outline" icon={Printer} loading={printingTicket} onClick={() => void handlePrintTickets()}>
                {detail && detail.tickets.length > 1 ? tr('Print All', 'Cetak Semua') : tr('Print', 'Cetak')}
              </Button>
              <Button icon={Download} loading={downloadingTarget === 'all'} onClick={() => void handleDownloadAll()}>
                {detail && detail.tickets.length > 1
                  ? tr(`Download All (${detail.tickets.length})`, `Unduh Semua (${detail.tickets.length})`)
                  : tr('Download Ticket', 'Unduh Tiket')}
              </Button>
            </>
          ) : isDetailPending && detail ? (
            <>
              <Button
                variant="outline"
                icon={XCircle}
                loading={cancellingOrderCode === detail.tx.code}
                className="!border-rose-200 !text-rose-600 hover:!bg-rose-50"
                onClick={() => void cancelPendingOrder(detail.tx)}
              >
                {tr('Cancel Order', 'Batalkan Pesanan')}
              </Button>
              <Button
                icon={CreditCard}
                loading={payingOrderCode === detail.tx.code}
                className="!bg-brand-600 hover:!bg-brand-700"
                onClick={() => void resumePayment(detail.tx)}
              >
                {tr('Open Payment Page', 'Buka Halaman Pembayaran')}
              </Button>
            </>
          ) : undefined
        }
      >
        {detail && (
          <div className="space-y-5">
            {isDetailPaid && (
              <dl className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-sm sm:grid-cols-3">
                <div><dt className="text-slate-500">{tr('Quantity', 'Jumlah')}</dt><dd className="font-semibold">{detail.tx.qty} {tr('ticket(s)', 'tiket')}</dd></div>
                <div><dt className="text-slate-500">{tr('Total paid', 'Total bayar')}</dt><dd className="font-semibold">{formatPrice(detail.tx.total)}</dd></div>
                <div><dt className="text-slate-500">{tr('Method', 'Metode')}</dt><dd className="font-semibold">{detail.tx.method}</dd></div>
              </dl>
            )}

            <div className="space-y-6">
              {(isDetailPaid ? (detail.tickets.length > 0 ? detail.tickets : [null]) : [null]).map((a, i, arr) => (
                <div
                  key={a?.id ?? `order-${i}`}
                  className="mx-auto max-w-[440px] overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm"
                >
                  {/* Header Biru Berpola Farnovix (identik dengan banner CTA & PNG unduhan) */}
                  <div
                    className="relative overflow-hidden p-5 text-white sm:p-6"
                    style={{
                      backgroundImage: `${FARNOVIX_BLUE_PATTERN_CSS}, linear-gradient(135deg, #1D4ED8 0%, #1E3A8A 100%)`,
                      backgroundSize: '76px 76px, 100% 100%',
                    }}
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-sky-400/20 blur-2xl"
                    />
                    <div className="relative">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-blue-100/95">{detail.event.city}</p>
                        <StatusBadge value={detail.tx.status} />
                      </div>
                      <p className="mt-2.5 text-xl font-bold leading-snug">{detail.event.title}</p>
                      <p className="mt-2 text-sm text-blue-100/95">{formatDate(detail.event.startDate)} - {detail.event.time}</p>
                      <p className="mt-0.5 text-sm text-blue-100/85">{detail.event.venue}</p>
                    </div>
                  </div>

                  {/* Detail Metadata (2 kolom) */}
                  <div className="p-5 sm:p-6">
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-3.5 text-sm">
                      <div><dt className="text-xs text-slate-500">{tr('Order code', 'Kode pesanan')}</dt><dd className="mt-0.5 font-mono font-bold text-slate-900">{detail.tx.code}</dd></div>
                      <div><dt className="text-xs text-slate-500">{tr('Ticket tier', 'Kategori')}</dt><dd className="mt-0.5 font-semibold text-slate-900">{a?.ticketName || detail.tx.ticketName}</dd></div>
                      {isDetailPaid ? (
                        <>
                          <div><dt className="text-xs text-slate-500">{tr('Attendee', 'Pemegang tiket')}</dt><dd className="mt-0.5 font-semibold text-slate-900">{a?.name || detail.tx.buyerName}</dd></div>
                          <div><dt className="text-xs text-slate-500">{tr('Ticket', 'Tiket ke')}</dt><dd className="mt-0.5 font-semibold text-slate-900">{i + 1} / {arr.length}</dd></div>
                          <div><dt className="text-xs text-slate-500">{tr('Ordered at', 'Dibeli')}</dt><dd className="mt-0.5 font-semibold text-slate-900">{formatDateTime(detail.tx.createdAt)}</dd></div>
                          <div>
                            <dt className="text-xs text-slate-500">{tr('Status', 'Status')}</dt>
                            <dd className={`mt-0.5 font-semibold ${a?.checkedIn ? 'text-amber-700' : 'text-emerald-700'}`}>
                              {a?.checkedIn ? tr('Checked in', 'Sudah digunakan') : tr('Valid', 'Belum digunakan')}
                            </dd>
                          </div>
                        </>
                      ) : (
                        <>
                          <div><dt className="text-xs text-slate-500">{tr('Quantity', 'Jumlah')}</dt><dd className="mt-0.5 font-semibold text-slate-900">{detail.tx.qty} {tr('ticket(s)', 'tiket')}</dd></div>
                          <div><dt className="text-xs text-slate-500">{tr('Total paid', 'Total bayar')}</dt><dd className="mt-0.5 font-semibold text-slate-900">{formatPrice(detail.tx.total)}</dd></div>
                          <div><dt className="text-xs text-slate-500">{tr('Method', 'Metode')}</dt><dd className="mt-0.5 font-semibold text-slate-900">{detail.tx.method}</dd></div>
                          <div><dt className="text-xs text-slate-500">{tr('Ordered at', 'Dibeli')}</dt><dd className="mt-0.5 font-semibold text-slate-900">{formatDateTime(detail.tx.createdAt)}</dd></div>
                        </>
                      )}
                    </dl>
                  </div>

                  {/* Garis potong perforasi */}
                  <div className="relative flex items-center px-4" aria-hidden="true">
                    <span className="-ml-7 h-5 w-5 rounded-full border border-slate-200 bg-white" />
                    <div className="w-full border-t border-dashed border-slate-300" />
                    <span className="-mr-7 h-5 w-5 rounded-full border border-slate-200 bg-white" />
                  </div>

                  {/* Bagian bawah: QR Code besar di tengah */}
                  <div className="flex flex-col items-center px-5 pb-6 pt-5 text-center sm:px-6">
                    {isDetailPaid ? (
                      <>
                        <div className="rounded-2xl border border-slate-200 bg-white p-1.5">
                          <QrCode value={a?.qrPayload ?? a?.ticketCode ?? detail.tx.code} size={216} />
                        </div>
                        <p className="mt-3 font-mono text-xs font-bold tracking-wide text-slate-900">{a?.ticketCode ?? detail.tx.code}</p>
                        <p className="mt-1 text-[11px] text-slate-500">
                          {tr('Show this QR code at the venue entrance', 'Tunjukkan QR Code ini saat masuk venue')}
                        </p>
                        {arr.length > 1 && (
                          <Button
                            size="sm"
                            variant="outline"
                            icon={Download}
                            className="mt-3"
                            loading={downloadingTarget === i}
                            onClick={() => void handleDownloadOne(i)}
                          >
                            {tr(`Download Ticket #${i + 1}`, `Unduh Tiket #${i + 1}`)}
                          </Button>
                        )}
                      </>
                    ) : (
                      <div className="flex w-full flex-col items-center justify-center rounded-xl border border-dashed border-amber-300 bg-amber-50/70 p-5 text-center">
                        <Lock className="h-6 w-6 text-amber-600" />
                        <p className="mt-2 text-xs font-bold text-amber-950">
                          {isDetailPending
                            ? tr('E-Ticket Locked', 'E-Ticket Terkunci')
                            : tr('E-Ticket Unavailable', 'E-Ticket Tidak Tersedia')}
                        </p>
                        <p className="mt-1 text-[11px] leading-snug text-amber-800">
                          {isDetailPending
                            ? tr('Complete payment to unlock your QR code.', 'Selesaikan pembayaran untuk membuka kode QR.')
                            : tr('This order is not active.', 'Pesanan ini tidak aktif.')}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {isDetailPaid && refundOpen && (
              <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-sm font-bold text-amber-950">{tr('Request Refund', 'Ajukan Pengembalian Dana (Refund)')}</p>
                <Input
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder={tr('Reason for refund (optional)', 'Alasan refund (opsional, mis. berhalangan hadir)')}
                />
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="outline" onClick={() => setRefundOpen(false)}>{tr('Cancel', 'Batal')}</Button>
                  <Button size="sm" loading={submittingRefund} onClick={submitRefund}>{tr('Submit Request', 'Kirim Pengajuan')}</Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
