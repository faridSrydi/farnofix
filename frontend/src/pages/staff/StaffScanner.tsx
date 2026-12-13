import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Html5Qrcode } from 'html5-qrcode';
import {
  AlertTriangle, CalendarDays, Camera, CameraOff, CheckCircle2, Keyboard,
  RotateCcw, ScanLine, XCircle,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import type { ScanResult } from '../../store/useAppStore';
import { formatDateTime } from '../../utils';
import { useI18n } from '../../lib/i18n';
import { Button, EmptyState, Input, Select, StatusBadge } from '../../components/ui/primitives';

const STYLES = {
  valid: { ring: 'ring-emerald-400 bg-emerald-50', icon: CheckCircle2, color: 'text-emerald-600', titleEn: 'Valid Ticket', titleId: 'Tiket Valid' },
  used: { ring: 'ring-amber-400 bg-amber-50', icon: AlertTriangle, color: 'text-amber-600', titleEn: 'Already Used', titleId: 'Sudah Digunakan' },
  invalid: { ring: 'ring-rose-400 bg-rose-50', icon: XCircle, color: 'text-rose-600', titleEn: 'Invalid Ticket', titleId: 'Tidak Valid' },
} as const;

const READER_ID = 'farnovix-qr-camera-reader';

function playScanFeedback(status: ScanResult['status']) {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(status === 'valid' ? 120 : [100, 60, 100]);
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = status === 'valid' ? 880 : 280;
    osc.type = status === 'valid' ? 'sine' : 'square';
    gain.gain.value = 0.08;
    osc.start();
    osc.stop(ctx.currentTime + (status === 'valid' ? 0.14 : 0.22));
  } catch {
    // Abaikan jika browser memblokir autoplay audio
  }
}

export default function StaffScanner() {
  const { tr } = useI18n();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const user = useAppStore((s) => s.user);
  const staffId = user?.staffId ?? user?.id ?? '';
  const staff = useAppStore((s) => s.staff.find((m) => m.id === staffId));
  const events = useAppStore((s) => s.events);
  const scanLogs = useAppStore((s) => s.scanLogs);
  const scanTicketAsync = useAppStore((s) => s.scanTicketAsync);

  const assigned = useMemo(
    () => events.filter((e) => staff?.eventIds.includes(e.id) && e.status !== 'draft'),
    [events, staff],
  );
  const eventId = params.get('event') ?? assigned[0]?.id ?? '';
  const event = assigned.find((e) => e.id === eventId) ?? assigned[0];

  const [manual, setManual] = useState('');
  const [result, setResult] = useState<ScanResult | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastDecodedRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const activeEventIdRef = useRef<string>(event?.id ?? '');
  activeEventIdRef.current = event?.id ?? '';

  const stopCamera = useCallback(async () => {
    const inst = scannerRef.current;
    if (inst) {
      try {
        if (inst.isScanning) await inst.stop();
        inst.clear();
      } catch {
        // ignore cleanup error
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, [stopCamera]);

  const runScan = useCallback(
    async (code: string) => {
      const targetEventId = activeEventIdRef.current;
      if (!code.trim() || !targetEventId) return;
      setProcessing(true);
      try {
        const res = await scanTicketAsync(code, staffId, targetEventId);
        setResult(res);
        playScanFeedback(res.status);
        setManual('');
      } finally {
        setProcessing(false);
      }
    },
    [scanTicketAsync, staffId],
  );

  const startCamera = async () => {
    setCameraError(null);
    await stopCamera();
    try {
      const qr = new Html5Qrcode(READER_ID);
      scannerRef.current = qr;
      await qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          const now = Date.now();
          if (
            decodedText === lastDecodedRef.current.code &&
            now - lastDecodedRef.current.at < 2500
          ) {
            return;
          }
          lastDecodedRef.current = { code: decodedText, at: now };
          void runScan(decodedText);
        },
        () => {
          // frame decode miss — normal saat mencari QR
        },
      );
      setCameraActive(true);
    } catch (err) {
      setCameraActive(false);
      const msg = err instanceof Error ? err.message : String(err);
      setCameraError(
        msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('notallowed')
          ? tr(
              'Camera permission was denied by the browser. Enable camera access or use manual ticket code input below.',
              'Izin kamera ditolak oleh browser. Aktifkan izin kamera atau gunakan input kode manual di bawah.',
            )
          : tr(
              'No camera detected on this device. You can still check in attendees via manual ticket code input below.',
              'Kamera tidak ditemukan pada perangkat ini. Kamu tetap bisa check-in via input kode tiket manual di bawah.',
            ),
      );
    }
  };

  if (!event) {
    return (
      <EmptyState
        icon={CalendarDays}
        title={tr('No events assigned yet', 'Belum ada event ditugaskan')}
        text={tr(
          'The scanner activates once an organizer assigns your staff account to an active event.',
          'Scanner aktif setelah organizer menugaskan akun staff kamu ke event aktif.',
        )}
      />
    );
  }

  const recent = scanLogs.filter((l) => l.eventId === event.id).slice(0, 6);

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div className="space-y-2">
        <label htmlFor="scan-event" className="label">{tr('Event to scan', 'Event yang di-scan')}</label>
        <Select
          id="scan-event"
          value={event.id}
          onChange={(e) => {
            setParams({ event: e.target.value });
            setResult(null);
            navigate(`/staff/scanner?event=${e.target.value}`, { replace: true });
          }}
        >
          {assigned.map((e) => (
            <option key={e.id} value={e.id}>{e.title}</option>
          ))}
        </Select>
      </div>

      {/* Live WebRTC Camera QR Scanner */}
      <div className="card overflow-hidden p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ScanLine className="h-4 w-4 text-brand-700" />
            <span className="text-sm font-semibold text-slate-900">{tr('QR Camera Scanner', 'Kamera QR Scanner')}</span>
          </div>
          {cameraActive ? (
            <Button size="sm" variant="danger" icon={CameraOff} onClick={() => void stopCamera()}>
              {tr('Stop Camera', 'Matikan Kamera')}
            </Button>
          ) : (
            <Button size="sm" icon={Camera} onClick={() => void startCamera()}>
              {tr('Enable Camera', 'Aktifkan Kamera')}
            </Button>
          )}
        </div>

        <div className="relative mx-auto aspect-square w-full max-w-sm overflow-hidden rounded-2xl bg-slate-950">
          <div id={READER_ID} className="h-full w-full" />
          {!cameraActive && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-white/80">
              <Camera className="mb-3 h-10 w-10 text-brand-300" />
              <p className="text-sm font-semibold">{tr('Camera is inactive', 'Kamera belum aktif')}</p>
              <p className="mt-1 text-xs text-white/55">
                {tr(
                  'Click "Enable Camera" to scan attendee E-Ticket QR Codes live.',
                  'Klik "Aktifkan Kamera" untuk memindai QR Code E-Ticket peserta secara langsung.',
                )}
              </p>
            </div>
          )}
        </div>

        {cameraError && (
          <p className="mt-3 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800">
            {cameraError}
          </p>
        )}
      </div>

      {/* Input Manual / Barcode Reader USB */}
      <div className="card space-y-3 p-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Keyboard className="h-4 w-4 text-brand-700" /> {tr('Manual Ticket Code / QR Payload Input', 'Input Kode Tiket / Payload QR Manual')}
        </p>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void runScan(manual);
          }}
        >
          <Input
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder={tr('Paste FNX|... payload or ticket code', 'Tempel payload FNX|... atau kode tiket')}
            aria-label={tr('Manual ticket code', 'Kode tiket manual')}
          />
          <Button type="submit" loading={processing} icon={Keyboard}>
            {tr('Check', 'Cek')}
          </Button>
        </form>
      </div>

      {/* Hasil Validasi Atomik */}
      <AnimatePresence mode="wait">
        {result && (
          <motion.div
            key={`${result.status}-${result.attendee?.ticketCode ?? 'x'}-${scanLogs.length}`}
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            className={`rounded-2xl p-5 ring-2 ${STYLES[result.status].ring}`}
            role="status"
          >
            <div className="flex items-start gap-4">
              {(() => {
                const I = STYLES[result.status].icon;
                return <I className={`h-10 w-10 shrink-0 ${STYLES[result.status].color}`} />;
              })()}
              <div className="min-w-0 flex-1">
                <p className={`text-lg font-bold ${STYLES[result.status].color}`}>
                  {tr(STYLES[result.status].titleEn, STYLES[result.status].titleId)}
                </p>
                <p className="mt-0.5 text-sm text-slate-700">{result.message}</p>
                {result.attendee && (
                  <div className="mt-3 rounded-xl bg-white/80 p-3 text-xs text-slate-700">
                    <p className="font-semibold text-slate-900">{result.attendee.name}</p>
                    <p>{result.attendee.ticketName} · <span className="font-mono">{result.attendee.ticketCode}</span></p>
                  </div>
                )}
              </div>
              <Button size="sm" variant="outline" icon={RotateCcw} onClick={() => setResult(null)}>
                {tr('Close', 'Tutup')}
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Riwayat Scan Terbaru */}
      <div className="card p-4">
        <h2 className="mb-3 text-sm font-bold text-slate-900">{tr('Recent scan history', 'Riwayat scan terbaru')}</h2>
        {recent.length === 0 ? (
          <p className="text-xs text-slate-500">{tr('No tickets have been scanned for this event yet.', 'Belum ada tiket yang di-scan untuk event ini.')}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {recent.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900">{l.attendeeName}</p>
                  <p className="font-mono text-[11px] text-slate-500">{l.ticketCode} · {formatDateTime(l.time)}</p>
                </div>
                <StatusBadge value={l.result} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
