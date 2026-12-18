import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { motion, AnimatePresence } from 'framer-motion';
import { CalendarDays, CheckCircle2, Clock, Copy, CreditCard, ExternalLink, Landmark, MapPin, QrCode, UserRound, Users, Wallet, Ticket, Tag, ShieldCheck, Loader2, Info, Minus, Plus, XCircle } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { api, ApiError, newIdempotencyKey } from '../../lib/api';
import { openMidtransSnap } from '../../lib/midtrans';
import { useI18n } from '../../lib/i18n';
import type { Attendee, Transaction, Voucher } from '../../types';
import { activeTickets } from '../../utils';
import { Button, EmptyState, Field, Input, PageHeader, Stepper } from '../../components/ui/primitives';
import { QrCode as TicketQrCode } from '../../components/ui/QrCode';
import { CheckoutSkeleton } from '../../components/ui/Skeleton';
import { AnimatedCheckoutIcon } from '../../components/home/AnimatedSectionIcon';

type FormValues = {
  ticketId: string;
  qty: number;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  participantNames: string[];
  method: 'qris' | 'va' | 'ewallet' | 'card';
  agree: boolean;
};

const FIELDS_PER_STEP: (keyof FormValues)[][] = [['ticketId', 'qty'], ['buyerName', 'buyerEmail', 'buyerPhone'], [], ['method'], ['agree']];
const SAVED_PHONE_STORAGE_KEY = 'farnovix_saved_buyer_phone';

function readSavedBuyerPhone(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(SAVED_PHONE_STORAGE_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

function saveBuyerPhone(phone: string) {
  if (typeof window === 'undefined') return;
  const cleaned = phone.trim();
  if (!cleaned) return;
  try {
    window.localStorage.setItem(SAVED_PHONE_STORAGE_KEY, cleaned);
  } catch {
    // ignore storage quota / private mode errors
  }
}

export default function Checkout() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const events = useAppStore((s) => s.events);
  const hydrated = useAppStore((s) => s.hydrated);
  const apiOnline = useAppStore((s) => s.apiOnline);
  const user = useAppStore((s) => s.user);
  const serviceFeePerTicket = useAppStore((s) => s.platformSettings.serviceFeePerTicket);
  const placeOrder = useAppStore((s) => s.placeOrder);
  const hydrateFromApi = useAppStore((s) => s.hydrateFromApi);
  const notify = useAppStore((s) => s.notify);
  const { tr, formatDate, formatPrice } = useI18n();

  const STEPS = [
    tr('Select Tickets', 'Pilih Tiket'),
    tr('Buyer Info', 'Data Pembeli'),
    tr('Attendees', 'Data Peserta'),
    tr('Payment', 'Pembayaran'),
    tr('Confirm', 'Konfirmasi'),
  ];
  const METHODS = [
    { id: 'qris', label: 'QRIS', desc: tr('Scan with any e-wallet or mobile banking app', 'Scan dengan aplikasi e-wallet atau mobile banking'), icon: QrCode, name: 'QRIS' },
    { id: 'va', label: 'Virtual Account', desc: tr('Bank transfer via Virtual Account number', 'Transfer ke nomor virtual account'), icon: Landmark, name: 'Virtual Account' },
    { id: 'ewallet', label: 'E-Wallet', desc: tr('Pay instantly with your e-wallet balance', 'Bayar menggunakan saldo e-wallet'), icon: Wallet, name: 'E-Wallet' },
    { id: 'card', label: tr('Credit Card', 'Kartu Kredit'), desc: 'Visa & Mastercard', icon: CreditCard, name: tr('Credit Card', 'Kartu Kredit') },
  ] as const;

  const event = events.find((e) => e.slug === params.get('event'));
  const sellable = event ? activeTickets(event).filter((t) => t.quota > t.sold) : [];

  const [step, setStep] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [settling, setSettling] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [openingSnap, setOpeningSnap] = useState(false);
  const [pendingTx, setPendingTx] = useState<Transaction | null>(null);
  const [order, setOrder] = useState<Transaction | null>(null);
  const [issuedTickets, setIssuedTickets] = useState<Attendee[]>([]);
  const [secondsLeft, setSecondsLeft] = useState<number>(600);
  const [applied, setApplied] = useState<Voucher | null>(null);
  const [voucherError, setVoucherError] = useState('');
  const [voucherInput, setVoucherInput] = useState('');
  const [checkingVoucher, setCheckingVoucher] = useState(false);
  const [errorShakeKey, setErrorShakeKey] = useState(0);
  const idempotencyKeyRef = useRef<string>(newIdempotencyKey('ord'));

  // Live countdown timer & webhook settlement polling during 2-step pending payment hold
  useEffect(() => {
    if (!pendingTx) return;
    const calcRemaining = () => {
      const target = pendingTx.expiresAt ? new Date(pendingTx.expiresAt).getTime() : Date.now() + 600_000;
      return Math.max(0, Math.floor((target - Date.now()) / 1000));
    };
    setSecondsLeft(calcRemaining());

    const tick = window.setInterval(() => {
      setSecondsLeft(calcRemaining());
    }, 1000);

    const poll = window.setInterval(async () => {
      if (!apiOnline) return;
      try {
        const pay = await api.payments.getByOrder(pendingTx.code);
        if (pay.status === 'paid') {
          const tickets = await api.tickets.byOrder(pendingTx.code).catch(() => []);
          const settled: Transaction = { ...pendingTx, status: 'paid' };
          placeOrder(settled, tickets);
          setIssuedTickets(tickets);
          setPendingTx(null);
          setOrder(settled);
          notify('success', tr('Payment confirmed via Midtrans webhook. Your e-ticket is ready!', 'Pembayaran terkonfirmasi via webhook Midtrans. E-ticket siap!'));
        } else if (pay.status === 'cancelled' || pay.status === 'expired' || pay.status === 'failed') {
          setPendingTx(null);
          void hydrateFromApi();
          notify('info', tr('This pending order has been cancelled or expired.', 'Pesanan pending ini telah dibatalkan atau kadaluarsa.'));
        }
      } catch {
        // ignore transient poll errors
      }
    }, 3000);

    return () => {
      window.clearInterval(tick);
      window.clearInterval(poll);
    };
  }, [pendingTx, apiOnline, placeOrder, notify, tr]);

  const initialQty = Math.min(Math.max(Number(params.get('qty')) || 1, 1), 10);
  const { register, handleSubmit, trigger, watch, getValues, setValue, getFieldState, formState: { errors } } = useForm<FormValues>({
    defaultValues: {
      ticketId: params.get('ticket') ?? sellable[0]?.id ?? '',
      qty: initialQty,
      buyerName: user?.name ?? '',
      buyerEmail: user?.email ?? '',
      buyerPhone: readSavedBuyerPhone(),
      participantNames: [],
      method: 'qris',
      agree: false,
    },
  });

  const hasMountedStepRef = useRef(false);
  const hasPendingTx = Boolean(pendingTx);
  const hasOrder = Boolean(order);

  // Auto-scroll ke atas saat berpindah langkah checkout / masuk ke tampilan pembayaran & konfirmasi
  useEffect(() => {
    if (!hasMountedStepRef.current) {
      hasMountedStepRef.current = true;
      return;
    }
    if (typeof window === 'undefined') return;
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const raf = window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [step, hasPendingTx, hasOrder]);

  if (!hydrated && !event) {
    return <CheckoutSkeleton />;
  }

  if (!event) {
    return (
      <div className="container-x py-20">
        <EmptyState
          icon={Ticket}
          title={tr('Please select an event first', 'Pilih event terlebih dahulu')}
          text={tr('Your checkout cart is empty. Pick an event and ticket tier to purchase.', 'Keranjang checkout masih kosong. Pilih event dan tiket yang ingin kamu beli.')}
          action={<Link to="/explore"><Button>{tr('Explore Events', 'Jelajahi Event')}</Button></Link>}
        />
      </div>
    );
  }

  const ticketId = watch('ticketId');
  const qty = Math.min(Math.max(Number(watch('qty')) || 1, 1), 10);
  const method = watch('method');
  const ticket = event.tickets.find((t) => t.id === ticketId);
  const remaining = ticket ? Math.max(ticket.quota - ticket.sold, 0) : 0;
  const maxQty = Math.max(1, Math.min(10, remaining));

  const subtotal = (ticket?.price ?? 0) * qty;
  const discount = applied
    ? applied.type === 'percent' ? Math.floor((subtotal * applied.value) / 100) : Math.min(applied.value, subtotal)
    : 0;
  const fee = subtotal > 0 ? qty * serviceFeePerTicket : 0;
  const total = Math.max(subtotal - discount, 0) + fee;

  const focusFirstInvalidField = (fields: (keyof FormValues)[]) => {
    setErrorShakeKey((k) => k + 1);
    if (typeof window === 'undefined') return;
    window.requestAnimationFrame(() => {
      const firstInvalid = fields.find((name) => getFieldState(name).invalid) ?? fields[0];
      if (!firstInvalid) return;
      const target =
        document.querySelector<HTMLElement>(`[data-field="${firstInvalid}"]`) ??
        document.querySelector<HTMLElement>(`[name="${firstInvalid}"]`);
      if (!target) return;
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const focusable = target.matches('input, select, textarea')
        ? target
        : target.querySelector<HTMLElement>('input:not([type="radio"]):not([type="checkbox"]), select, textarea');
      if (focusable) {
        window.setTimeout(() => {
          focusable.focus({ preventScroll: true });
        }, 320);
      }
    });
  };

  const next = async () => {
    const stepFields = FIELDS_PER_STEP[step];
    const ok = await trigger(stepFields);
    if (ok) {
      if (step === 1) {
        saveBuyerPhone(getValues('buyerPhone'));
      }
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setStep((s) => Math.min(s + 1, STEPS.length - 1));
    } else {
      focusFirstInvalidField(stepFields);
    }
  };

  const applyVoucher = async () => {
    const raw = voucherInput.trim().toUpperCase();
    if (!raw || checkingVoucher) return;
    setCheckingVoucher(true);
    setVoucherError('');
    try {
      const res = await api.bookings.validateVoucher(raw, event.id, subtotal);
      setApplied(res.voucher);
      notify('success', tr(`Voucher ${res.voucher.code} applied successfully.`, `Voucher ${res.voucher.code} berhasil diterapkan.`));
    } catch (err) {
      setApplied(null);
      setVoucherError(
        err instanceof ApiError
          ? err.message
          : tr('Voucher code is invalid, not applicable to this event, or exhausted.', 'Kode voucher tidak valid, tidak berlaku untuk event ini, atau sudah habis.'),
      );
    } finally {
      setCheckingVoucher(false);
    }
  };

  const onSubmit = async (v: FormValues) => {
    if (step < STEPS.length - 1) return next();
    if (!ticket) return;
    saveBuyerPhone(v.buyerPhone);
    setProcessing(true);

    const names = Array.from({ length: qty }, (_, i) =>
      v.participantNames?.[i]?.trim() || (i === 0 ? v.buyerName : tr(`Attendee ${i + 1}`, `Peserta ${i + 1}`)),
    );
    const methodLabel = METHODS.find((m) => m.id === v.method)?.name ?? 'QRIS';

    // Step 1 & 2 against live Rust API Gateway (Redis Lock Hold -> Midtrans Charge)
    try {
      const booking = await api.bookings.create(
        {
          ticketCategoryId: ticket.id,
          qty,
          buyerName: v.buyerName,
          buyerEmail: v.buyerEmail,
          buyerPhone: v.buyerPhone,
          participantNames: names,
          voucherCode: applied?.code,
        },
        idempotencyKeyRef.current,
      );

      const charge = await api.payments.charge(
        {
          bookingId: booking.id,
          orderCode: booking.orderCode,
          organizerId: booking.organizerId,
          eventId: booking.eventId,
          ticketCategoryId: booking.ticketCategoryId,
          ticketName: booking.ticketName,
          qty: booking.qty,
          buyerName: booking.buyerName,
          buyerEmail: booking.buyerEmail,
          participants: booking.participants,
          paymentMethod: v.method,
          grossAmount: booking.total,
          serviceFee: booking.fee,
          expiresAt: booking.expiresAt,
          paymentSignature: booking.paymentSignature,
        },
        `${idempotencyKeyRef.current}-pay`,
      );

      const tx: Transaction = {
        id: booking.id,
        code: booking.orderCode,
        buyerName: booking.buyerName,
        buyerEmail: booking.buyerEmail,
        eventId: booking.eventId,
        ticketId: booking.ticketCategoryId,
        ticketName: booking.ticketName,
        qty: booking.qty,
        subtotal: booking.subtotal,
        discount: booking.discount,
        fee: booking.fee,
        total: booking.total,
        status: charge.status === 'cancelled' ? 'failed' : charge.status,
        method: methodLabel,
        createdAt: booking.createdAt,
        provider: charge.provider,
        paymentCode: charge.paymentCode,
        paymentUrl: charge.paymentUrl,
        snapToken: charge.snapToken,
        expiresAt: charge.expiresAt,
      };

      if (charge.status === 'paid') {
        const tickets = await api.tickets.byOrder(booking.orderCode).catch(() => []);
        placeOrder(tx, tickets);
        setIssuedTickets(tickets);
        setOrder(tx);
        notify('success', tr('Free order confirmed instantly! Your e-ticket is ready.', 'Pesanan gratis langsung terkonfirmasi! E-ticket siap.'));
      } else {
        setPendingTx(tx);
        void hydrateFromApi();
        if (tx.provider === 'midtrans' && (tx.snapToken || tx.paymentUrl)) {
          void launchSnapPopup(tx);
        } else {
          notify('info', tr('Ticket quota held! Complete your payment before the timer expires.', 'Kuota tiket berhasil ditahan! Selesaikan pembayaran sebelum waktu habis.'));
        }
      }
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : tr('Unable to reach booking/payment server. Please try again in a moment.', 'Gagal terhubung ke server pemesanan/pembayaran. Silakan coba lagi sebentar.');
      notify('error', msg);
    } finally {
      setProcessing(false);
    }
  };

  const launchSnapPopup = async (target: Transaction) => {
    setOpeningSnap(true);
    try {
      await openMidtransSnap(
        target.snapToken,
        {
          onSuccess: async () => {
            notify('info', tr('Payment received! Verifying your e-ticket...', 'Pembayaran diterima! Memverifikasi e-ticket kamu...'));
            try {
              const pay = await api.payments.getByOrder(target.code);
              if (pay.status === 'paid') {
                const tickets = await api.tickets.byOrder(target.code).catch(() => []);
                const settled: Transaction = { ...target, status: 'paid' };
                placeOrder(settled, tickets);
                setIssuedTickets(tickets);
                setPendingTx(null);
                setOrder(settled);
                notify('success', tr('Payment confirmed! Your QR e-ticket is ready.', 'Pembayaran lunas! E-ticket QR kamu sudah siap.'));
                return;
              }
            } catch {
              // polling will pick it up automatically
            }
          },
          onPending: () => {
            notify('info', tr('Waiting for payment completion. You can reopen the payment page anytime before the timer expires.', 'Menunggu penyelesaian pembayaran. Kamu bisa buka ulang halaman pembayaran kapan saja sebelum waktu habis.'));
          },
          onError: () => {
            notify('error', tr('Payment failed or was declined. Try opening the payment page again or cancel the order.', 'Pembayaran gagal atau ditolak. Coba buka halaman pembayaran lagi atau batalkan pesanan.'));
          },
          onClose: () => {
            notify('info', tr('Payment popup closed. Click "Open Payment Page" to continue or cancel this order.', 'Popup pembayaran ditutup. Klik "Buka Halaman Pembayaran" untuk melanjutkan atau batalkan pesanan.'));
          },
        },
        target.paymentUrl,
      );
    } finally {
      setOpeningSnap(false);
    }
  };

  const handleCancelPendingOrder = async () => {
    if (!pendingTx || cancelling) return;
    setCancelling(true);
    try {
      await Promise.allSettled([
        api.bookings.cancel(pendingTx.code),
        api.payments.cancel(pendingTx.code),
      ]);
      window.snap?.hide?.();
      setPendingTx(null);
      idempotencyKeyRef.current = newIdempotencyKey('ord');
      void hydrateFromApi();
      notify('info', tr(`Order ${pendingTx.code} has been cancelled and ticket quota released.`, `Pesanan ${pendingTx.code} dibatalkan dan kuota tiket dilepas kembali.`));
    } catch (err) {
      notify('error', err instanceof Error ? err.message : tr('Failed to cancel order.', 'Gagal membatalkan pesanan.'));
    } finally {
      setCancelling(false);
    }
  };

  const triggerMockSettlement = async () => {
    if (!pendingTx) return;
    setSettling(true);
    try {
      await api.payments.simulatePay(pendingTx.code);
      // Wait briefly for RabbitMQ outbox -> ticket-service consumer to generate HMAC QR
      await new Promise((r) => setTimeout(r, 700));
      const tickets = await api.tickets.byOrder(pendingTx.code).catch(() => []);
      const settled: Transaction = { ...pendingTx, status: 'paid' };
      placeOrder(settled, tickets);
      setIssuedTickets(tickets);
      setPendingTx(null);
      setOrder(settled);
      notify('success', tr('Midtrans webhook (SHA-512) verified! Your QR e-ticket has been issued.', 'Webhook Midtrans (SHA-512) diterima! E-ticket QR sudah diterbitkan.'));
    } catch (err) {
      notify('error', err instanceof Error ? err.message : tr('Failed to complete payment', 'Gagal menyelesaikan pembayaran'));
    } finally {
      setSettling(false);
    }
  };

  if (pendingTx) {
    const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
    const secs = String(secondsLeft % 60).padStart(2, '0');
    return (
      <div className="container-x py-8 sm:py-12">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="card mx-auto max-w-xl overflow-hidden">
          <div className="bg-gradient-to-br from-brand-700 to-brand-900 px-5 py-6 text-white sm:px-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-brand-100">{tr('Awaiting Payment', 'Menunggu Pembayaran')}</p>
                <h1 className="mt-1 text-xl font-semibold">{formatPrice(pendingTx.total)}</h1>
              </div>
              <div className="flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 font-mono text-sm font-bold">
                <Clock className="h-4 w-4" />
                <span>{mins}:{secs}</span>
              </div>
            </div>
            <p className="mt-2 font-mono text-xs text-brand-100">{tr('Order Code', 'Kode Pesanan')}: {pendingTx.code} • {pendingTx.method}</p>
          </div>
          <div className="space-y-4 p-5 sm:p-6">
            {pendingTx.paymentCode && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-medium text-slate-500">{tr('Virtual Account / Payment Code', 'Nomor Virtual Account / Kode Pembayaran')}</p>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <p className="truncate font-mono text-base font-bold text-slate-900">{pendingTx.paymentCode}</p>
                  <Button
                    size="sm"
                    variant="outline"
                    icon={Copy}
                    onClick={() => {
                      void navigator.clipboard?.writeText(pendingTx.paymentCode ?? '');
                      notify('info', tr('Payment code copied.', 'Kode pembayaran disalin.'));
                    }}
                  >
                    {tr('Copy', 'Salin')}
                  </Button>
                </div>
              </div>
            )}

            {pendingTx.provider === 'midtrans' && (pendingTx.snapToken || pendingTx.paymentUrl) && (
              <div className="space-y-2.5">
                <Button
                  full
                  size="lg"
                  loading={openingSnap}
                  icon={CreditCard}
                  className="!bg-brand-600 hover:!bg-brand-700"
                  onClick={() => void launchSnapPopup(pendingTx)}
                >
                  {tr('Open Payment Page', 'Buka Halaman Pembayaran')}
                </Button>
                {pendingTx.paymentUrl && (
                  <a
                    href={pendingTx.paymentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>{tr('Open in new tab (fallback)', 'Buka di tab baru (cadangan)')}</span>
                  </a>
                )}
              </div>
            )}

            {pendingTx.provider === 'mock' && (
              <Button full size="lg" loading={settling} icon={ShieldCheck} onClick={triggerMockSettlement}>
                {settling
                  ? tr('Verifying Webhook...', 'Memverifikasi Webhook...')
                  : tr('Confirm Payment Now (Midtrans Webhook Simulation)', 'Konfirmasi Bayar Sekarang (Simulasi Webhook Midtrans)')}
              </Button>
            )}

            <Button
              full
              variant="outline"
              icon={XCircle}
              loading={cancelling}
              onClick={() => void handleCancelPendingOrder()}
              className="!border-rose-200 !text-rose-600 hover:!bg-rose-50"
            >
              {cancelling ? tr('Cancelling...', 'Membatalkan...') : tr('Cancel Order', 'Batalkan Pesanan')}
            </Button>

            <p className="rounded-xl bg-sky-50 p-3 text-xs text-sky-900">
              {tr(
                'Your ticket quota is securely locked during the countdown. This page automatically checks payment status every 3 seconds.',
                'Kuota tiketmu sedang dikunci aman selama batas waktu hitung mundur. Halaman ini otomatis memeriksa status pembayaran tiap 3 detik.',
              )}
            </p>
          </div>
        </motion.div>
      </div>
    );
  }

  if (order) {
    return (
      <div className="container-x py-8 sm:py-12">
        <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="card mx-auto max-w-xl overflow-hidden text-center">
          <div className="bg-gradient-to-br from-brand-600 to-brand-900 px-5 py-8 text-white sm:px-6 sm:py-10">
            <CheckCircle2 className="mx-auto h-12 w-12 text-accent-300 sm:h-14 sm:w-14" />
            <h1 className="mt-4 text-xl font-semibold sm:text-2xl">{tr('Order Confirmed!', 'Pesanan Berhasil!')}</h1>
            <p className="mt-1 text-xs text-brand-100 sm:text-sm">{tr('Your order code', 'Kode pesanan kamu')}</p>
            <p className="mt-1 break-all font-mono text-base font-bold tracking-wider sm:text-lg">{order.code}</p>
          </div>
          <div className="space-y-4 p-4 text-left sm:p-6">
            <div className="min-w-0 text-sm">
              <p className="font-bold text-slate-900">{event.title}</p>
              <p className="text-slate-500">{formatDate(event.startDate)} - {event.venue}</p>
              <p className="mt-1 text-slate-600">{order.qty} x {ticket?.name}</p>
            </div>
            <div className={`grid gap-3 ${issuedTickets.length > 1 ? 'sm:grid-cols-2' : 'grid-cols-1'}`}>
              {(issuedTickets.length > 0 ? issuedTickets : [null]).map((t, i) => (
                <div key={t?.id ?? `issued-${i}`} className="flex items-center gap-3.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <div className="shrink-0">
                    <TicketQrCode value={t?.qrPayload ?? t?.ticketCode ?? order.code} size={96} />
                  </div>
                  <div className="min-w-0 text-xs">
                    <p className="font-semibold text-slate-900 truncate">{t?.name ?? order.buyerName}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500 truncate">{t?.ticketCode ?? order.code}</p>
                    <p className="mt-1 text-[11px] font-semibold text-emerald-700">
                      {tr(`Ticket ${i + 1} / ${Math.max(1, issuedTickets.length)}`, `Tiket ${i + 1} / ${Math.max(1, issuedTickets.length)}`)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
            <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
              {tr('Your tickets are also saved in My Tickets. Show this QR Code at check-in.', 'Tiket juga tersimpan di My Ticket. Tunjukkan QR Code saat check-in.')}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button full onClick={() => navigate('/my-ticket')}>{tr('View My Tickets', 'Lihat My Ticket')}</Button>
              <Button full variant="outline" onClick={() => navigate('/')}>{tr('Back to Home', 'Kembali ke Beranda')}</Button>
            </div>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="container-x overflow-x-clip py-6 pb-28 sm:py-10 lg:pb-12">
      <PageHeader
        icon={<AnimatedCheckoutIcon name="checkout" className="h-7 w-7 sm:h-8 sm:w-8" />}
        title={tr('Checkout', 'Checkout')}
        description={tr('Complete your booking safely with instant QR E-Ticket delivery.', 'Selesaikan pemesanan dengan aman dan terima E-Ticket QR secara instan.')}
      />
      {!user && (
        <div className="mb-5 flex flex-col gap-2 rounded-2xl border border-sky-200 bg-sky-50 p-3.5 text-xs text-sky-900 sm:mb-6 sm:flex-row sm:items-center sm:justify-between sm:p-4 sm:text-sm">
          <span className="flex items-start gap-2 sm:items-center">
            <Info className="mt-0.5 h-4 w-4 shrink-0 sm:mt-0" />{' '}
            <span>{tr('You are checking out as a guest. Sign in to save tickets to My Tickets.', 'Kamu checkout sebagai tamu. Masuk untuk menyimpan tiket di My Ticket.')}</span>
          </span>
          <Link to="/login" className="shrink-0 font-bold text-sky-800 underline">{tr('Sign in now', 'Masuk sekarang')}</Link>
        </div>
      )}

      {/* Ringkasan event ringkas di bagian atas khusus mobile (gambar tiket diperbesar) */}
      <div className="card mb-5 overflow-hidden lg:hidden">
        <div className="flex items-center gap-3.5 p-3.5">
          <div className="h-16 w-24 shrink-0 overflow-hidden rounded-xl shadow-sm" style={{ background: `linear-gradient(135deg, ${event.posterFrom}, ${event.posterTo})` }}>
            {(event.bannerImage || event.posterImage) && (
              <img src={event.bannerImage || event.posterImage} alt={event.title} className="h-full w-full object-cover" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="line-clamp-1 text-sm font-bold text-slate-900">{event.title}</p>
            <p className="mt-0.5 truncate text-xs text-slate-500">{formatDate(event.startDate)} • {event.city}</p>
            <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700">
              <span>{ticket?.name ?? '-'} × {qty}</span>
              <span>•</span>
              <span>{formatPrice(total)}</span>
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12 lg:gap-8">
        <form
          id="checkout-form"
          onSubmit={handleSubmit(onSubmit, () => focusFirstInvalidField(FIELDS_PER_STEP[step]))}
          className="min-w-0 space-y-5 sm:space-y-6 lg:col-span-7 xl:col-span-8"
          noValidate
        >
          <div className="card p-4 sm:p-6">
            {/* Progress ringkas khusus mobile agar tidak melebar keluar layar */}
            <div className="sm:hidden">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-brand-700">{tr(`Step ${step + 1} of ${STEPS.length}`, `Langkah ${step + 1} dari ${STEPS.length}`)}</span>
                <span className="font-semibold text-slate-900">{STEPS[step]}</span>
              </div>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-brand-600 transition-all duration-300"
                  style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
                />
              </div>
            </div>
            <div className="hidden sm:block">
              <Stepper steps={STEPS} current={step} />
            </div>
          </div>

          <div className="card overflow-hidden p-4 sm:p-6">
            <AnimatePresence mode="wait">
              <motion.div key={step} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.2 }}>
                {step === 0 && (
                  <div className="space-y-5">
                    <h2 className="flex items-center gap-2.5 text-base font-bold text-slate-900 sm:text-lg">
                      <AnimatedCheckoutIcon name="ticket" className="h-6 w-6" />
                      <span>{tr('1. Select ticket category & quantity', '1. Pilih kategori dan jumlah tiket')}</span>
                    </h2>
                    <div data-field="ticketId" className="space-y-2.5">
                      {event.tickets.map((t) => {
                        const left = Math.max(t.quota - t.sold, 0);
                        const disabled = !t.active || left === 0 || event.status === 'completed';
                        return (
                          <label key={t.id} className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3.5 transition sm:p-4 ${ticketId === t.id ? 'border-brand-600 bg-brand-50 ring-2 ring-brand-500/20' : 'border-slate-200'} ${disabled ? 'cursor-not-allowed opacity-50' : ''}`}>
                            <span className="flex min-w-0 items-center gap-3">
                              <input type="radio" value={t.id} disabled={disabled} className="h-4 w-4 shrink-0 accent-brand-700" {...register('ticketId', { required: tr('Please select a ticket category', 'Pilih kategori tiket') })} />
                              <span className="min-w-0">
                                <span className="block truncate text-sm font-semibold sm:text-base">{t.name}</span>
                                <span className="text-xs text-slate-500">{left === 0 ? tr('Sold Out', 'Habis') : tr(`${left} tickets left`, `Sisa ${left} tiket`)}</span>
                              </span>
                            </span>
                            <span className="shrink-0 text-right text-sm font-bold sm:text-base">{formatPrice(t.price)}</span>
                          </label>
                        );
                      })}
                    </div>
                    {errors.ticketId && <p key={`ticket-${errorShakeKey}`} className="animate-error-shake text-xs font-medium text-rose-600">{errors.ticketId.message}</p>}
                    <Field fieldName="qty" label={tr('Ticket quantity', 'Jumlah tiket')} error={errors.qty?.message} errorKey={errorShakeKey} hint={tr(`Maximum ${maxQty} tickets for this tier`, `Maksimal ${maxQty} tiket untuk kategori ini`)}>
                      <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-1">
                        <button
                          type="button"
                          onClick={() => setValue('qty', Math.max(1, qty - 1), { shouldValidate: true })}
                          disabled={qty <= 1}
                          aria-label={tr('Decrease quantity', 'Kurangi jumlah tiket')}
                          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-2xs transition hover:bg-slate-50 active:scale-95 disabled:opacity-40"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <Input
                          type="number"
                          min={1}
                          max={maxQty}
                          hasError={!!errors.qty}
                          className="!h-9 !w-14 !border-transparent !bg-transparent !px-1 text-center text-sm font-bold text-slate-900 shadow-none focus:!ring-0 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                          {...register('qty', {
                            valueAsNumber: true,
                            required: tr('Quantity is required', 'Jumlah wajib diisi'),
                            min: { value: 1, message: tr('Minimum 1 ticket', 'Minimal 1 tiket') },
                            max: { value: maxQty, message: tr(`Maximum ${maxQty} tickets`, `Maksimal ${maxQty} tiket`) },
                          })}
                        />
                        <button
                          type="button"
                          onClick={() => setValue('qty', Math.min(maxQty, qty + 1), { shouldValidate: true })}
                          disabled={qty >= maxQty}
                          aria-label={tr('Increase quantity', 'Tambah jumlah tiket')}
                          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-2xs transition hover:bg-slate-50 active:scale-95 disabled:opacity-40"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    </Field>
                  </div>
                )}

                {step === 1 && (
                  <div className="space-y-4 sm:space-y-5">
                    <h2 className="flex items-center gap-2.5 text-base font-bold text-slate-900 sm:text-lg">
                      <AnimatedCheckoutIcon name="buyer" className="h-6 w-6" />
                      <span>{tr('2. Buyer details', '2. Data pembeli')}</span>
                    </h2>
                    <Field fieldName="buyerName" label={tr('Full name', 'Nama lengkap')} error={errors.buyerName?.message} errorKey={errorShakeKey}>
                      <Input hasError={!!errors.buyerName} placeholder={tr('As shown on ID', 'Sesuai identitas')} {...register('buyerName', { required: tr('Name is required', 'Nama wajib diisi'), minLength: { value: 3, message: tr('Minimum 3 characters', 'Minimal 3 karakter') } })} />
                    </Field>
                    <Field fieldName="buyerEmail" label="Email" error={errors.buyerEmail?.message} errorKey={errorShakeKey} hint={tr('Your e-ticket will be sent to this email', 'E-ticket akan dikirim ke email ini')}>
                      <Input type="email" hasError={!!errors.buyerEmail} placeholder="name@email.com" {...register('buyerEmail', { required: tr('Email is required', 'Email wajib diisi'), pattern: { value: /^\S+@\S+\.\S+$/, message: tr('Invalid email format', 'Format email tidak valid') } })} />
                    </Field>
                    <Field fieldName="buyerPhone" label={tr('WhatsApp number', 'Nomor WhatsApp')} error={errors.buyerPhone?.message} errorKey={errorShakeKey}>
                      <Input inputMode="tel" hasError={!!errors.buyerPhone} placeholder="08xxxxxxxxxx" {...register('buyerPhone', { required: tr('Phone number is required', 'Nomor telepon wajib diisi'), pattern: { value: /^(08|\+62)\d{8,12}$/, message: tr('Use format 08xxxxxxxxxx', 'Gunakan format 08xxxxxxxxxx') } })} />
                    </Field>
                  </div>
                )}

                {step === 2 && (
                  <div className="space-y-4 sm:space-y-5">
                    <h2 className="flex items-center gap-2.5 text-base font-bold text-slate-900 sm:text-lg">
                      <AnimatedCheckoutIcon name="attendees" className="h-6 w-6" />
                      <span>{tr('3. Attendee details', '3. Data peserta')}</span>
                    </h2>
                    <p className="text-xs text-slate-500 sm:text-sm">{tr('Enter each attendee name for accurate ticket issuance. Leave blank to use the buyer name.', 'Isi nama setiap peserta agar tiket tercatat atas nama yang benar. Opsional: jika dikosongkan, nama pembeli digunakan.')}</p>
                    {Array.from({ length: qty }, (_, i) => (
                      <Field key={i} label={tr(`Attendee ${i + 1} name`, `Nama peserta ${i + 1}`)}>
                        <Input placeholder={i === 0 ? tr('Same as buyer', 'Sama dengan pembeli') : tr(`Attendee ${i + 1}`, `Peserta ${i + 1}`)} {...register(`participantNames.${i}` as const)} />
                      </Field>
                    ))}
                  </div>
                )}

                {step === 3 && (
                  <div className="space-y-5 sm:space-y-6">
                    <h2 className="flex items-center gap-2.5 text-base font-bold text-slate-900 sm:text-lg">
                      <AnimatedCheckoutIcon name="payment" className="h-6 w-6" />
                      <span>{tr('4. Payment method', '4. Pembayaran')}</span>
                    </h2>
                    <div data-field="method" className="grid gap-3 sm:grid-cols-2">
                      {METHODS.map((m) => {
                        const Icon = m.icon;
                        const checked = method === m.id;
                        return (
                          <label key={m.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition sm:p-4 ${checked ? 'border-brand-600 bg-brand-50 ring-2 ring-brand-500/20' : 'border-slate-200 hover:border-slate-300'}`}>
                            <input type="radio" value={m.id} className="sr-only" {...register('method')} />
                            <span className={`shrink-0 rounded-lg p-2 ${checked ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-600'}`}><Icon className="h-5 w-5" /></span>
                            <span className="min-w-0">
                              <span className="block text-sm font-semibold text-slate-900 sm:text-base">{m.label}</span>
                              <span className="text-xs text-slate-500">{m.desc}</span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                    {subtotal > 0 && (
                      <div className="rounded-xl border border-dashed border-slate-300 p-3.5 sm:p-4">
                        <p className="flex items-center gap-2 text-sm font-semibold"><Tag className="h-4 w-4 shrink-0 text-brand-700" /> {tr('Voucher code', 'Kode voucher')}</p>
                        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                          <input id="voucher-input" className="input min-w-0 flex-1 uppercase" placeholder={tr('e.g. FARNO10', 'Contoh: FARNO10')} value={voucherInput} onChange={(e) => setVoucherInput(e.target.value)} />
                          <Button type="button" variant="outline" className="shrink-0" loading={checkingVoucher} onClick={() => void applyVoucher()}>{tr('Apply', 'Terapkan')}</Button>
                        </div>
                        {voucherError && <p className="mt-2 text-xs font-medium text-rose-600">{voucherError}</p>}
                        {applied && <p className="mt-2 text-xs font-medium text-emerald-700">{tr(`Voucher ${applied.code} applied. You save ${formatPrice(discount)}.`, `Voucher ${applied.code} aktif. Hemat ${formatPrice(discount)}.`)}</p>}
                        <p className="mt-2 text-xs text-slate-500">{tr('Try code: FARNO10 or HEMAT50K (Jakarta Jazz Night).', 'Coba kode: FARNO10 atau HEMAT50K (khusus Jakarta Jazz Night).')}</p>
                      </div>
                    )}
                  </div>
                )}

                {step === 4 && (
                  <div className="space-y-5">
                    <h2 className="flex items-center gap-2.5 text-base font-bold text-slate-900 sm:text-lg">
                      <AnimatedCheckoutIcon name="confirm" className="h-6 w-6" />
                      <span>{tr('5. Order confirmation', '5. Konfirmasi pesanan')}</span>
                    </h2>
                    <dl className="grid gap-3.5 text-sm sm:grid-cols-2">
                      <div className="min-w-0 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
                        <dt className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">
                          <UserRound className="h-3.5 w-3.5 text-brand-600" />
                          <span>{tr('Buyer', 'Pembeli')}</span>
                        </dt>
                        <dd className="mt-1.5 truncate text-[15px] font-bold text-slate-900">{getValues('buyerName')}</dd>
                        <dd className="mt-0.5 break-all text-xs text-slate-500 sm:text-[13px]">{getValues('buyerEmail')}</dd>
                        {getValues('buyerPhone') && (
                          <dd className="mt-0.5 text-xs text-slate-500">{getValues('buyerPhone')}</dd>
                        )}
                      </div>
                      <div className="min-w-0 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
                        <dt className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">
                          <CreditCard className="h-3.5 w-3.5 text-brand-600" />
                          <span>{tr('Payment method', 'Metode bayar')}</span>
                        </dt>
                        <dd className="mt-1.5 text-[15px] font-bold text-slate-900">{METHODS.find((m) => m.id === method)?.name}</dd>
                        <dd className="mt-0.5 text-xs text-slate-500">
                          {tr('Midtrans Snap · Instant E-Ticket QR via Email', 'Midtrans Snap · E-Ticket QR Instan ke Email')}
                        </dd>
                      </div>
                    </dl>

                    <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 sm:p-4">
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-500">
                        <span className="flex items-center gap-1.5">
                          <Users className="h-3.5 w-3.5 text-brand-600" />
                          {tr('Ticket & Attendees', 'Tiket & Peserta')}
                        </span>
                        <span className="rounded-full bg-brand-50 px-2.5 py-0.5 font-bold text-brand-700">
                          {qty} × {ticket?.name ?? '-'}
                        </span>
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {Array.from({ length: qty }, (_, i) => {
                          const pName = getValues(`participantNames.${i}`)?.trim() || (i === 0 ? getValues('buyerName') : tr(`Attendee ${i + 1}`, `Peserta ${i + 1}`));
                          return (
                            <span key={i} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700">
                              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-brand-600 text-[10px] font-bold text-white">{i + 1}</span>
                              <span className="max-w-[160px] truncate">{pName}</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    <div data-field="agree" className="space-y-1.5">
                      <label className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 text-xs leading-relaxed text-slate-600 transition sm:p-4 sm:text-sm ${errors.agree ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200/90 bg-slate-50/50 hover:border-brand-300 hover:bg-brand-50/30'}`}>
                        <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 rounded accent-brand-700" {...register('agree', { validate: (v) => v || tr('Please accept the terms & conditions', 'Setujui syarat dan ketentuan') })} />
                        <span>{tr('I agree to Farnovix ticket purchase terms & conditions and privacy policy.', 'Saya menyetujui syarat dan ketentuan pembelian tiket serta kebijakan privasi Farnovix.')}</span>
                      </label>
                      {errors.agree && <p key={`agree-${errorShakeKey}`} className="animate-error-shake text-xs font-medium text-rose-600">{errors.agree.message}</p>}
                    </div>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>

            <div className="mt-6 hidden items-center justify-between gap-3 border-t border-slate-100 pt-5 lg:flex">
              <Button type="button" variant="ghost" size="sm" className="!rounded-xl" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>{tr('Back', 'Kembali')}</Button>
              {step < STEPS.length - 1 ? (
                <Button type="button" size="sm" className="!h-9 !rounded-xl !px-5 !text-[13px]" onClick={next}>{tr('Continue', 'Lanjut')}</Button>
              ) : (
                <Button type="submit" size="sm" className="!h-9 !rounded-xl !px-5 !text-[13px]" loading={processing} icon={ShieldCheck}>
                  {processing ? tr('Processing...', 'Memproses...') : `${tr('Pay', 'Bayar')} ${formatPrice(total)}`}
                </Button>
              )}
            </div>
          </div>
        </form>

        <aside className="min-w-0 lg:col-span-5 xl:col-span-4">
          <div className="card overflow-hidden border border-slate-200/90 shadow-[0_14px_38px_-18px_rgba(15,23,42,0.16)] lg:sticky lg:top-24">
            {/* Enlarged Ticket Banner Visual */}
            <div
              className="relative aspect-[16/10] w-full overflow-hidden"
              style={{ background: `linear-gradient(135deg, ${event.posterFrom}, ${event.posterTo})` }}
            >
              {(event.bannerImage || event.posterImage) && (
                <img
                  src={event.bannerImage || event.posterImage}
                  alt={event.title}
                  className="h-full w-full object-cover transition-transform duration-500 hover:scale-[1.03]"
                />
              )}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />
              <div className="absolute left-3.5 top-3.5 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1 text-[11px] font-bold text-slate-900 shadow-sm backdrop-blur">
                <Ticket className="h-3.5 w-3.5 text-brand-600" />
                <span>{ticket?.name ?? '-'} × {qty}</span>
              </div>
              <div className="absolute inset-x-4 bottom-3.5 text-white">
                <p className="line-clamp-2 text-base font-extrabold leading-snug drop-shadow-sm sm:text-[17px]">
                  {event.title}
                </p>
              </div>
            </div>

            {/* Event Meta Strip */}
            <div className="space-y-1.5 bg-slate-50/70 px-5 py-3.5 text-xs text-slate-600">
              <p className="flex items-center gap-2">
                <CalendarDays className="h-3.5 w-3.5 shrink-0 text-brand-600" />
                <span className="truncate font-medium">{formatDate(event.startDate)} • {event.time}</span>
              </p>
              <p className="flex items-center gap-2">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-brand-600" />
                <span className="truncate">{event.venue}, {event.city}</span>
              </p>
            </div>

            {/* Ticket Stub Perforation Divider */}
            <div className="relative flex items-center bg-white">
              <span aria-hidden="true" className="-ml-2.5 h-5 w-5 shrink-0 rounded-full border border-slate-200 bg-[#F8FAFC]" />
              <div className="mx-1.5 flex-1 border-t-2 border-dashed border-slate-200" />
              <span aria-hidden="true" className="-mr-2.5 h-5 w-5 shrink-0 rounded-full border border-slate-200 bg-[#F8FAFC]" />
            </div>

            {/* Price Breakdown & Total */}
            <div className="space-y-4 p-5">
              <div className="space-y-2.5 text-sm">
                <Row label={`${ticket?.name ?? '-'} × ${qty}`} value={formatPrice(subtotal)} />
                {applied && <Row label={`Voucher ${applied.code}`} value={`- ${formatPrice(discount)}`} tone="emerald" />}
                <Row label={tr('Service fee', 'Biaya layanan')} value={formatPrice(fee)} />
              </div>

              <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-slate-50/90 px-4 py-3.5">
                <div>
                  <span className="block text-xs font-medium text-slate-500">{tr('Total payment', 'Total bayar')}</span>
                  <span className="text-sm font-bold text-slate-800">Total</span>
                </div>
                <span className="text-xl font-extrabold tracking-tight text-brand-700 sm:text-2xl">{formatPrice(total)}</span>
              </div>

              <div className="flex items-center gap-2.5 rounded-xl bg-brand-50/60 px-3.5 py-2.5 text-[11.5px] font-medium text-brand-900">
                <AnimatedCheckoutIcon name="confirm" className="h-5 w-5 shrink-0" />
                <span>{tr('E-Ticket QR sent instantly to your email & My Ticket.', 'E-Ticket QR otomatis dikirim ke email & My Ticket.')}</span>
              </div>

              {processing && (
                <p className="flex items-center gap-2 text-xs font-medium text-brand-700">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {tr('Connecting to payment gateway...', 'Menghubungi payment gateway...')}
                </p>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Bar aksi tetap di bawah khusus mobile */}
      <div
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-[0_-8px_24px_-12px_rgba(15,23,42,0.18)] backdrop-blur lg:hidden"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] text-slate-500">{tr('Total payment', 'Total bayar')}</p>
            <p className="truncate text-base font-bold text-slate-900">{formatPrice(total)}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {step > 0 && (
              <Button type="button" variant="outline" size="md" className="!h-11 !rounded-xl !px-4 text-sm font-semibold" onClick={() => setStep((s) => s - 1)}>
                {tr('Back', 'Kembali')}
              </Button>
            )}
            {step < STEPS.length - 1 ? (
              <Button type="button" size="md" className="!h-11 !rounded-xl !px-6 text-sm font-bold" onClick={next}>
                {tr('Continue', 'Lanjut')}
              </Button>
            ) : (
              <Button type="submit" form="checkout-form" size="md" className="!h-11 !rounded-xl !px-5 text-sm font-bold" loading={processing} icon={ShieldCheck}>
                {processing ? tr('Processing...', 'Proses...') : tr('Pay', 'Bayar')}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, tone }: { label: string; value: string; tone?: 'emerald' }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="min-w-0 text-slate-500">{label}</span>
      <span className={`shrink-0 font-semibold ${tone === 'emerald' ? 'text-emerald-700' : 'text-slate-900'}`}>{value}</span>
    </div>
  );
}
