import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, MailCheck, RefreshCw, ShieldCheck } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { api, ApiError, setAuthToken, type AuthOtpChallengeResponse } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import type { Role, SessionUser } from '../../types';
import { dashboardPath } from '../../utils';
import { Field, Input } from '../../components/ui/primitives';
import { Logo } from '../../components/common/Logo';
import { TurnstileWidget, getTurnstileSiteKey } from '../../components/common/TurnstileWidget';
import { GoogleAuthButton } from '../../components/common/GoogleAuthButton';

function hasGoogleJwtInHash(): boolean {
  if (typeof window === 'undefined') return false;
  const rawHash = window.location.hash.replace(/^#/, '');
  if (!rawHash) return false;
  return Boolean(new URLSearchParams(rawHash).get('google_jwt'));
}

function decodeSessionFromJwt(jwt: string): SessionUser | null {
  try {
    const part = jwt.split('.')[1];
    if (!part) return null;
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const bytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder().decode(bytes)) as {
      sub?: string;
      name?: string;
      email?: string;
      role?: Role;
      organizer_id?: string;
      staff_id?: string;
    };
    if (!payload.sub || !payload.email || !payload.role) return null;
    return {
      id: payload.sub,
      name: payload.name || payload.email.split('@')[0],
      email: payload.email,
      role: payload.role,
      organizerId: payload.organizer_id,
      staffId: payload.staff_id,
    };
  } catch {
    return null;
  }
}

/**
 * Menangani callback redirect dari Google OAuth (`/login#google_jwt=...` atau `/register#google_error=...`)
 * secara instan tanpa menampilkan tampilan loading/skeleton di halaman auth.
 */
function useGoogleRedirectCallback(onFinish: (user: SessionUser, token: string) => void) {
  const notify = useAppStore((s) => s.notify);
  const { tr } = useI18n();
  const [processing, setProcessing] = useState<boolean>(hasGoogleJwtInHash);
  const onFinishRef = useRef(onFinish);
  const notifyRef = useRef(notify);
  const trRef = useRef(tr);
  const handledRef = useRef(false);
  onFinishRef.current = onFinish;
  notifyRef.current = notify;
  trRef.current = tr;

  useEffect(() => {
    if (typeof window === 'undefined' || handledRef.current) return;
    const rawHash = window.location.hash.replace(/^#/, '');
    if (!rawHash) return;
    const hashParams = new URLSearchParams(rawHash);
    const jwt = hashParams.get('google_jwt');
    const errMsg = hashParams.get('google_error');
    if (!jwt && !errMsg) return;

    handledRef.current = true;
    // Bersihkan hash segera agar token tidak tertinggal di URL bar / history
    window.history.replaceState(null, '', window.location.pathname + window.location.search);

    if (errMsg) {
      setProcessing(false);
      notifyRef.current('error', errMsg);
      return;
    }
    if (!jwt) return;

    setAuthToken(jwt);
    const decoded = decodeSessionFromJwt(jwt);
    if (decoded) {
      onFinishRef.current(decoded, jwt);
      return;
    }

    setProcessing(true);
    void api.auth
      .me()
      .then((sessionUser) => {
        onFinishRef.current(sessionUser, jwt);
      })
      .catch(() => {
        setAuthToken(null);
        setProcessing(false);
        notifyRef.current(
          'error',
          trRef.current('Failed to complete Google sign-in. Please try again.', 'Gagal menyelesaikan login Google. Silakan coba lagi.'),
        );
      });
  }, []);

  return processing;
}

const DEMO_ROLES: { id: Role; label: string; email: string; name: string }[] = [
  { id: 'customer', label: 'Customer', email: 'rina@mail.com', name: 'Rina Pratama' },
  { id: 'organizer', label: 'Organizer', email: 'dimas@nusantaralive.id', name: 'Dimas Pratama' },
  { id: 'staff', label: 'Staff', email: 'sari@farnovix.id', name: 'Sari Wulandari' },
  { id: 'admin', label: 'Admin', email: 'admin@farnovix.id', name: 'Admin Farnovix' },
];

/** Modal Verified beranimasi smooth saat OTP pendaftaran akun berhasil cocok. */
function OtpVerifiedModal({
  open,
  userName,
  email,
  onContinue,
}: {
  open: boolean;
  userName: string;
  email: string;
  onContinue: () => void;
}) {
  const { tr } = useI18n();

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      onContinue();
    }, 1850);
    return () => window.clearTimeout(timer);
  }, [open, onContinue]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="otp-verified-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="otp-verified-title"
        >
          <motion.div
            key="otp-verified-card"
            initial={{ opacity: 0, scale: 0.88, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 8 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-slate-200/80 bg-white px-7 pb-7 pt-8 text-center shadow-[0_28px_70px_-18px_rgba(15,23,42,0.35)]"
          >
            {/* Ambient radial glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-20 left-1/2 h-44 w-64 -translate-x-1/2 rounded-full bg-emerald-400/20 blur-3xl"
            />

            {/* Animated Verified Checkmark Badge */}
            <div className="relative mx-auto flex h-24 w-24 items-center justify-center">
              {/* Soft expanding pulse ring */}
              <motion.span
                aria-hidden="true"
                initial={{ scale: 0.72, opacity: 0.65 }}
                animate={{ scale: 1.42, opacity: 0 }}
                transition={{ duration: 0.95, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-2 rounded-full border-2 border-emerald-400"
              />
              {/* Second gentle pulse ring */}
              <motion.span
                aria-hidden="true"
                initial={{ scale: 0.8, opacity: 0.45 }}
                animate={{ scale: 1.24, opacity: 0 }}
                transition={{ duration: 0.95, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-2 rounded-full bg-emerald-400/25"
              />

              {/* Floating sparkle dots */}
              {[
                { x: -38, y: -26, delay: 0.22, size: 'h-2 w-2 bg-emerald-400' },
                { x: 40, y: -22, delay: 0.28, size: 'h-2.5 w-2.5 bg-brand-500' },
                { x: -34, y: 28, delay: 0.34, size: 'h-1.5 w-1.5 bg-sky-400' },
                { x: 38, y: 24, delay: 0.3, size: 'h-2 w-2 bg-amber-400' },
              ].map((dot, idx) => (
                <motion.span
                  key={idx}
                  aria-hidden="true"
                  initial={{ opacity: 0, scale: 0, x: 0, y: 0 }}
                  animate={{ opacity: [0, 1, 0.85], scale: [0, 1.15, 1], x: dot.x, y: dot.y }}
                  transition={{ duration: 0.55, delay: dot.delay, ease: 'easeOut' }}
                  className={`absolute rounded-full ${dot.size}`}
                />
              ))}

              {/* Main verified emblem */}
              <motion.div
                initial={{ scale: 0.5, rotate: -10 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 420, damping: 22, delay: 0.04 }}
                className="relative flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-emerald-600 shadow-[0_14px_30px_-8px_rgba(16,185,129,0.55)]"
              >
                <svg viewBox="0 0 52 52" className="h-11 w-11" fill="none" aria-hidden="true">
                  <motion.circle
                    cx="26"
                    cy="26"
                    r="21"
                    stroke="rgba(255,255,255,0.35)"
                    strokeWidth="2.5"
                    strokeDasharray="132"
                    initial={{ strokeDashoffset: 132, opacity: 0 }}
                    animate={{ strokeDashoffset: 0, opacity: 1 }}
                    transition={{ duration: 0.45, ease: 'easeOut' }}
                  />
                  <motion.path
                    d="M15.5 26.8L22.6 33.8L37 19.2"
                    stroke="#FFFFFF"
                    strokeWidth="4.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray="36"
                    initial={{ strokeDashoffset: 36 }}
                    animate={{ strokeDashoffset: 0 }}
                    transition={{ duration: 0.38, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  />
                </svg>
              </motion.div>
            </div>

            {/* Text Content */}
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: 0.22, ease: 'easeOut' }}
              className="mt-4"
            >
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-700 ring-1 ring-emerald-200/80">
                <ShieldCheck className="h-3.5 w-3.5" />
                {tr('OTP Verified', 'OTP Terverifikasi')}
              </span>

              <h3 id="otp-verified-title" className="mt-3 text-xl font-extrabold tracking-tight text-slate-900">
                {tr('Account Verified!', 'Akun Terverifikasi!')}
              </h3>

              <p className="mt-1.5 text-sm leading-relaxed text-slate-500">
                {tr(
                  `Welcome, ${userName}! Your Farnovix account is active and ready to use.`,
                  `Selamat datang, ${userName}! Akun Farnovix kamu sudah aktif dan siap digunakan.`,
                )}
              </p>

              <div className="mt-3 inline-flex max-w-full items-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600">
                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                <span className="truncate">{email}</span>
              </div>
            </motion.div>

            {/* Smooth auto-redirect progress bar */}
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: 0.3, ease: 'easeOut' }}
              className="mt-6 space-y-2"
            >
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 1.8, ease: 'linear' }}
                  style={{ transformOrigin: '0% 50%' }}
                  className="h-full w-full rounded-full bg-gradient-to-r from-emerald-500 to-brand-600"
                />
              </div>
              <p className="text-xs font-medium text-slate-400">
                {tr('Redirecting to your dashboard...', 'Mengalihkan ke dashboard kamu...')}
              </p>
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** Panel Verifikasi 6-Digit Email OTP (auto-advance, paste 6 angka, countdown kirim ulang 60 detik). */
function OtpVerifyPanel({
  challenge,
  onVerified,
  onBack,
  onUpdateChallenge,
}: {
  challenge: AuthOtpChallengeResponse;
  onVerified: (user: SessionUser, token: string) => void;
  onBack: () => void;
  onUpdateChallenge: (next: AuthOtpChallengeResponse) => void;
}) {
  const { tr } = useI18n();
  const notify = useAppStore((s) => s.notify);
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(challenge.resendAfterSeconds || 60);
  const [verifiedSession, setVerifiedSession] = useState<{ user: SessionUser; token: string } | null>(null);
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const completedRef = useRef(false);

  const handleVerifiedContinue = useCallback(() => {
    if (!verifiedSession || completedRef.current) return;
    completedRef.current = true;
    onVerified(verifiedSession.user, verifiedSession.token);
  }, [verifiedSession, onVerified]);

  useEffect(() => {
    inputsRef.current[0]?.focus();
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => {
      setCooldown((c) => (c <= 1 ? 0 : c - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  const submitCode = async (code: string) => {
    if (code.length !== 6 || verifying || verifiedSession) return;
    setVerifying(true);
    try {
      const res = await api.auth.verifyOtp({
        email: challenge.email,
        code,
        purpose: challenge.purpose,
      });
      if (challenge.purpose === 'register') {
        completedRef.current = false;
        setVerifiedSession({ user: res.user, token: res.token });
        return;
      }
      onVerified(res.user, res.token);
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : tr('OTP verification failed. Please try again.', 'Verifikasi OTP gagal. Silakan coba lagi.');
      notify('error', msg);
      setDigits(['', '', '', '', '', '']);
      inputsRef.current[0]?.focus();
    } finally {
      setVerifying(false);
    }
  };

  const handleDigitChange = (idx: number, raw: string) => {
    const clean = raw.replace(/\D/g, '');
    if (!clean) {
      const next = [...digits];
      next[idx] = '';
      setDigits(next);
      return;
    }
    const next = [...digits];
    if (clean.length > 1) {
      for (let i = 0; i < 6 && i < clean.length; i += 1) {
        next[i] = clean[i];
      }
      setDigits(next);
      const focusIdx = Math.min(5, clean.length);
      inputsRef.current[focusIdx]?.focus();
      if (next.every(Boolean)) {
        void submitCode(next.join(''));
      }
      return;
    }
    next[idx] = clean;
    setDigits(next);
    if (idx < 5) {
      inputsRef.current[idx + 1]?.focus();
    }
    if (next.every(Boolean)) {
      void submitCode(next.join(''));
    }
  };

  const handleKeyDown = (idx: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[idx] && idx > 0) {
      inputsRef.current[idx - 1]?.focus();
    }
    if (e.key === 'ArrowLeft' && idx > 0) {
      inputsRef.current[idx - 1]?.focus();
    }
    if (e.key === 'ArrowRight' && idx < 5) {
      inputsRef.current[idx + 1]?.focus();
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i += 1) {
      next[i] = pasted[i];
    }
    setDigits(next);
    inputsRef.current[Math.min(5, pasted.length)]?.focus();
    if (pasted.length === 6) {
      void submitCode(pasted);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || resending) return;
    setResending(true);
    try {
      const next = await api.auth.resendOtp({
        email: challenge.email,
        purpose: challenge.purpose,
      });
      onUpdateChallenge(next);
      setCooldown(next.resendAfterSeconds || 60);
      setDigits(['', '', '', '', '', '']);
      inputsRef.current[0]?.focus();
      notify('success', tr('A new OTP code has been sent to your email.', 'Kode OTP baru telah dikirim ke email kamu.'));
    } catch (err) {
      notify('error', err instanceof ApiError ? err.message : tr('Failed to resend OTP.', 'Gagal mengirim ulang OTP.'));
    } finally {
      setResending(false);
    }
  };

  const fullCode = digits.join('');

  return (
    <motion.div
      key="otp-verify-step"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      className="space-y-5"
    >
      <div className="rounded-xl border border-brand-100 bg-brand-50/70 p-4 text-center">
        <span className="mx-auto grid h-11 w-11 place-items-center rounded-2xl bg-brand-600 text-white shadow-sm">
          <MailCheck className="h-5 w-5" />
        </span>
        <p className="mt-2.5 text-xs font-medium text-slate-600">
          {tr('Enter the 6-digit verification code sent to', 'Masukkan kode verifikasi 6 digit yang dikirim ke')}
        </p>
        <p className="mt-0.5 truncate text-sm font-bold text-slate-900">{challenge.email}</p>
        <p className="mt-1 text-[11px] text-slate-500">
          {tr('Valid for 5 minutes · Check spam folder if not found', 'Berlaku 5 menit · Cek folder spam jika belum masuk')}
        </p>
      </div>

      {/* Mode dev lokal (hanya tampil jika RESEND_API_KEY belum diset di server dev) */}
      {challenge.devOtp && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          <span className="flex items-center gap-1.5 font-medium">
            <ShieldCheck className="h-4 w-4 shrink-0 text-amber-600" />
            <span>{tr('Local Dev OTP:', 'OTP Dev Lokal:')}</span>
            <strong className="font-mono text-sm tracking-widest">{challenge.devOtp}</strong>
          </span>
          <button
            type="button"
            onClick={() => {
              const arr = challenge.devOtp!.slice(0, 6).split('');
              setDigits(arr);
              void submitCode(challenge.devOtp!);
            }}
            className="shrink-0 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-700"
          >
            {tr('Auto-fill', 'Isi otomatis')}
          </button>
        </div>
      )}

      {/* 6 Kotak Input Digit OTP */}
      <div className="grid grid-cols-6 gap-2 sm:gap-2.5">
        {digits.map((digit, idx) => (
          <input
            key={idx}
            ref={(el) => {
              inputsRef.current[idx] = el;
            }}
            type="text"
            inputMode="numeric"
            autoComplete={idx === 0 ? 'one-time-code' : 'off'}
            maxLength={6}
            value={digit}
            disabled={verifying || Boolean(verifiedSession)}
            onChange={(e) => handleDigitChange(idx, e.target.value)}
            onKeyDown={(e) => handleKeyDown(idx, e)}
            onPaste={handlePaste}
            aria-label={`OTP digit ${idx + 1}`}
            className={`h-12 w-full rounded-xl border text-center font-mono text-lg font-extrabold transition focus:outline-none focus:ring-2 sm:h-[52px] sm:text-xl ${
              verifiedSession
                ? 'border-emerald-500 bg-emerald-50/70 text-emerald-700 ring-2 ring-emerald-200/70'
                : 'border-slate-300 bg-white text-slate-900 focus:border-brand-600 focus:ring-brand-200'
            }`}
          />
        ))}
      </div>

      <button
        type="button"
        disabled={fullCode.length !== 6 || verifying || Boolean(verifiedSession)}
        onClick={() => void submitCode(fullCode)}
        className={`flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white transition active:scale-[0.99] disabled:opacity-60 ${
          verifiedSession ? 'bg-emerald-600' : 'bg-brand-600 hover:bg-brand-700'
        }`}
      >
        {verifiedSession ? (
          <>
            <CheckCircle2 className="h-4 w-4" />
            <span>{tr('Verified!', 'Terverifikasi!')}</span>
          </>
        ) : verifying ? (
          tr('Verifying...', 'Memverifikasi...')
        ) : (
          tr('Verify & Continue', 'Verifikasi & Lanjutkan')
        )}
      </button>

      <div className="flex items-center justify-between gap-2 pt-1 text-xs">
        <button
          type="button"
          onClick={onBack}
          disabled={Boolean(verifiedSession)}
          className="inline-flex items-center gap-1 font-medium text-slate-500 transition hover:text-slate-900 disabled:opacity-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{tr('Change email', 'Ganti email')}</span>
        </button>

        <button
          type="button"
          disabled={cooldown > 0 || resending || Boolean(verifiedSession)}
          onClick={() => void handleResend()}
          className="inline-flex items-center gap-1 font-semibold text-brand-600 transition hover:underline disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${resending ? 'animate-spin' : ''}`} />
          <span>
            {cooldown > 0
              ? tr(`Resend in ${cooldown}s`, `Kirim ulang (${cooldown}d)`)
              : tr('Resend OTP', 'Kirim ulang OTP')}
          </span>
        </button>
      </div>

      <OtpVerifiedModal
        open={Boolean(verifiedSession)}
        userName={verifiedSession?.user.name ?? ''}
        email={challenge.email}
        onContinue={handleVerifiedContinue}
      />
    </motion.div>
  );
}

/** Layout auth minimalis tanpa navbar & footer: logo di tengah atas, maskot kiri, card login/register kanan. */
function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { lang, tr } = useI18n();
  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
      {/* Header minimal: hanya logo di tengah atas */}
      <header className="flex h-20 w-full shrink-0 items-center justify-center px-4">
        <Logo />
      </header>

      {/* Main Content: Maskot di kiri, Card Login/Register kanan dengan 1 animasi muncul yang halus */}
      <main className="mx-auto flex w-full max-w-[1120px] flex-1 items-start justify-center px-4 pb-12 pt-4 sm:pt-8 md:px-8 lg:items-center lg:pt-2">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
          className="grid w-full items-center gap-10 lg:grid-cols-[1fr_420px] lg:gap-20 xl:gap-28"
        >
          {/* Left: Matching Farnovix F Mascot */}
          <div className="hidden flex-col items-center text-center lg:flex">
            <img
              src="/icons/auth-mascot-farnovix.svg?v=2"
              alt="Farnovix Mascot"
              width={520}
              height={440}
              className="aspect-[520/440] w-full max-w-[420px] select-none object-contain"
            />
            <h2 className="mt-2 text-xl font-extrabold tracking-tight text-[#11224E]">
              {tr('Never miss your favorite live moments', 'Jangan lewatkan momen seru favoritmu')}
            </h2>
            <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-slate-500">
              {tr(
                'Sign in or create an account to book tickets faster, keep your QR e-tickets in one place, or host your own events.',
                'Masuk atau daftar akun untuk pesan tiket lebih cepat, simpan e-ticket QR di satu tempat, atau selenggarakan event sendiri.',
              )}
            </p>
          </div>

          {/* Right: Login / Register Card */}
          <div className="mx-auto w-full max-w-[420px]">
            <div className="w-full rounded-2xl border border-slate-200/90 bg-white p-6 shadow-soft sm:p-8">
              <div className="text-center">
                <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{title}</h1>
                {subtitle && <p className="mt-1.5 text-sm text-slate-500">{subtitle}</p>}
              </div>

              <div className="mt-6">{children}</div>
            </div>

            {footer && <div className="mt-5 w-full">{footer}</div>}
          </div>
        </motion.div>
      </main>
    </div>
  );
}

export function Login() {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const user = useAppStore((s) => s.user);
  const login = useAppStore((s) => s.login);
  const notify = useAppStore((s) => s.notify);
  const { lang, tr } = useI18n();

  const initialRole = (params.get('role') as Role) || 'customer';
  const [role, setRole] = useState<Role>(initialRole);
  const [showPw, setShowPw] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [otpChallenge, setOtpChallenge] = useState<AuthOtpChallengeResponse | null>(null);

  const hasTurnstile = Boolean(getTurnstileSiteKey());

  const defaultAccount = DEMO_ROLES.find((r) => r.id === initialRole) ?? DEMO_ROLES[0];
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<{ email: string; password: string }>({
    defaultValues: { email: defaultAccount.email, password: '' },
  });

  const from = (location.state as { from?: string } | null)?.from;

  const finish = useCallback(
    (session: SessionUser, token: string) => {
      login(session, token);
      notify('success', tr(`Welcome back, ${session.name}!`, `Selamat datang, ${session.name}!`));
      navigate(from ?? dashboardPath(session.role), { replace: true });
    },
    [from, login, navigate, notify, tr],
  );

  const googleRedirecting = useGoogleRedirectCallback(finish);

  if (user) return <Navigate to={from ?? dashboardPath(user.role)} replace />;
  if (googleRedirecting) return null;

  const onSubmit = async (v: { email: string; password: string }) => {
    if (hasTurnstile && !turnstileToken) {
      notify('error', tr('Please wait for Cloudflare security verification to finish.', 'Tunggu verifikasi keamanan Cloudflare selesai terlebih dahulu.'));
      return;
    }
    try {
      const res = await api.auth.login(v.email, v.password, turnstileToken || undefined);
      if ('requiresOtp' in res && res.requiresOtp) {
        setOtpChallenge(res);
        notify('info', tr('OTP code sent to your email.', 'Kode OTP telah dikirim ke email kamu.'));
        return;
      }
      finish(res.user, res.token);
    } catch (err) {
      setTurnstileToken('');
      setTurnstileReset((n) => n + 1);
      const msg =
        err instanceof ApiError
          ? err.message
          : tr('Unable to reach authentication server (user-service).', 'Gagal terhubung ke server autentikasi (user-service).');
      notify('error', msg);
    }
  };

  return (
    <AuthShell
      title={
        otpChallenge
          ? tr('Email verification', 'Verifikasi email')
          : tr('Sign in to your account', 'Masuk ke akunmu')
      }
      subtitle={
        otpChallenge ? (
          tr('Protect your Farnovix account with 6-digit OTP', 'Lindungi akun Farnovix kamu dengan kode OTP 6 digit')
        ) : (
          <>
            {tr("Don't have a Farnovix account?", 'Belum punya akun Farnovix?')}{' '}
            <Link to="/register" className="font-semibold text-brand-600 hover:underline">
              {tr('Sign up', 'Daftar')}
            </Link>
          </>
        )
      }
      footer={
        !otpChallenge ? (
          <div className="rounded-xl border border-slate-200/80 bg-white/80 px-4 py-3 text-center">
            <p className="text-[11px] font-medium text-slate-400">{tr('Quick demo account fill', 'Akses cepat akun demo')}</p>
            <div className="mt-2 flex flex-wrap justify-center gap-1.5">
              {DEMO_ROLES.map((r) => {
                const active = role === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setRole(r.id);
                      setValue('email', r.email);
                      setValue('password', 'farnovix123');
                    }}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      active
                        ? 'bg-brand-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {r.label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : undefined
      }
    >
      {otpChallenge ? (
        <OtpVerifyPanel
          challenge={otpChallenge}
          onVerified={finish}
          onUpdateChallenge={setOtpChallenge}
          onBack={() => {
            setOtpChallenge(null);
            setTurnstileToken('');
            setTurnstileReset((n) => n + 1);
          }}
        />
      ) : (
        <>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <Field label="Email" error={errors.email?.message} htmlFor="login-email">
              <Input
                id="login-email"
                type="email"
                placeholder="nama@email.com"
                hasError={!!errors.email}
                {...register('email', {
                  required: tr('Email is required', 'Email wajib diisi'),
                  pattern: { value: /^\S+@\S+\.\S+$/, message: tr('Invalid email format', 'Format email tidak valid') },
                })}
              />
            </Field>

            <Field label="Password" error={errors.password?.message} htmlFor="login-password">
              <div className="relative">
                <Input
                  id="login-password"
                  type={showPw ? 'text' : 'password'}
                  placeholder={tr('Enter your password', 'Masukkan password')}
                  hasError={!!errors.password}
                  className="pr-10"
                  {...register('password', {
                    required: tr('Password is required', 'Password wajib diisi'),
                    minLength: { value: 6, message: tr('Minimum 6 characters', 'Minimal 6 karakter') },
                  })}
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? tr('Hide password', 'Sembunyikan password') : tr('Show password', 'Lihat password')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </Field>

            <div className="!mt-2 flex justify-end">
              <Link to="/forgot-password" className="text-xs font-medium text-brand-600 hover:underline">
                {tr('Forgot password?', 'Lupa password?')}
              </Link>
            </div>

            <TurnstileWidget
              className="!mt-3"
              onVerify={setTurnstileToken}
              onExpire={() => setTurnstileToken('')}
              onError={() => setTurnstileToken('')}
              resetSignal={turnstileReset}
            />

            <button
              type="submit"
              disabled={isSubmitting || (hasTurnstile && !turnstileToken)}
              className="flex h-11 w-full items-center justify-center rounded-xl bg-brand-600 text-sm font-semibold text-white transition hover:bg-brand-700 active:scale-[0.99] disabled:opacity-60"
            >
              {isSubmitting ? tr('Signing in...', 'Masuk...') : tr('Sign in', 'Masuk')}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <span className="h-px flex-1 bg-slate-200" />
            <span className="text-xs text-slate-400">{tr('or', 'atau')}</span>
            <span className="h-px flex-1 bg-slate-200" />
          </div>

          <GoogleAuthButton
            mode="signin"
            role={role === 'organizer' ? 'organizer' : 'customer'}
            locale={lang}
            fallbackLabel={tr('Continue with Google', 'Lanjutkan dengan Google')}
            onCredential={async (idToken) => {
              try {
                const res = await api.auth.google({
                  idToken,
                  role: role === 'organizer' ? 'organizer' : 'customer',
                });
                finish(res.user, res.token);
              } catch (err) {
                notify('error', err instanceof ApiError ? err.message : tr('Google sign-in failed.', 'Login Google gagal.'));
              }
            }}
            onFallbackClick={async () => {
              const base = DEMO_ROLES.find((r) => r.id === role) ?? DEMO_ROLES[0];
              try {
                const res = await api.auth.google({ email: base.email, name: base.name, role });
                finish(res.user, res.token);
              } catch (err) {
                notify('error', err instanceof ApiError ? err.message : tr('Google sign-in is unavailable in this mode.', 'Login Google tidak tersedia di mode ini.'));
              }
            }}
          />
        </>
      )}
    </AuthShell>
  );
}

export function Register() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const user = useAppStore((s) => s.user);
  const notify = useAppStore((s) => s.notify);
  const login = useAppStore((s) => s.login);
  const { lang, tr } = useI18n();

  const [role, setRole] = useState<'customer' | 'organizer'>(
    params.get('role') === 'organizer' ? 'organizer' : 'customer',
  );
  const [showPw, setShowPw] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [otpChallenge, setOtpChallenge] = useState<AuthOtpChallengeResponse | null>(null);

  const hasTurnstile = Boolean(getTurnstileSiteKey());

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<{
    name: string;
    email: string;
    password: string;
    organizerName: string;
  }>({
    defaultValues: { name: '', email: '', password: '', organizerName: '' },
  });

  const typedName = watch('name') ?? '';
  const showCredentials = typedName.trim().length > 0;

  const finishRegister = useCallback(
    (session: SessionUser, token: string) => {
      login(session, token);
      notify('success', tr(`Account verified! Welcome, ${session.name}!`, `Akun terverifikasi! Selamat datang, ${session.name}!`));
      navigate(dashboardPath(session.role), { replace: true });
    },
    [login, navigate, notify, tr],
  );

  const googleRedirecting = useGoogleRedirectCallback(finishRegister);

  if (user) return <Navigate to={dashboardPath(user.role)} replace />;
  if (googleRedirecting) return null;

  const onSubmit = async (v: { name: string; email: string; password: string; organizerName: string }) => {
    if (hasTurnstile && !turnstileToken) {
      notify('error', tr('Please wait for Cloudflare security verification to finish.', 'Tunggu verifikasi keamanan Cloudflare selesai terlebih dahulu.'));
      return;
    }
    try {
      const res = await api.auth.register({
        name: v.name,
        email: v.email,
        password: v.password,
        role,
        organizerName: role === 'organizer' ? v.organizerName || v.name : undefined,
        turnstileToken: turnstileToken || undefined,
      });
      if ('requiresOtp' in res && res.requiresOtp) {
        setOtpChallenge(res);
        notify('info', tr('OTP code sent to your email to verify your account.', 'Kode OTP dikirim ke email kamu untuk verifikasi akun.'));
        return;
      }
      finishRegister(res.user, res.token);
    } catch (err) {
      setTurnstileToken('');
      setTurnstileReset((n) => n + 1);
      const msg =
        err instanceof ApiError
          ? err.message
          : tr('Unable to reach authentication server (user-service).', 'Gagal terhubung ke server autentikasi (user-service).');
      notify('error', msg);
    }
  };

  return (
    <AuthShell
      title={
        otpChallenge
          ? tr('Verify your email', 'Verifikasi email kamu')
          : tr('Create a Farnovix account', 'Buat akun Farnovix')
      }
      subtitle={
        otpChallenge ? (
          tr('One last step to activate your new account', 'Satu langkah lagi untuk mengaktifkan akun barumu')
        ) : (
          <>
            {tr('Already have a Farnovix account?', 'Sudah punya akun Farnovix?')}{' '}
            <Link to="/login" className="font-semibold text-brand-600 hover:underline">
              {tr('Sign in', 'Masuk')}
            </Link>
          </>
        )
      }
    >
      {otpChallenge ? (
        <OtpVerifyPanel
          challenge={otpChallenge}
          onVerified={finishRegister}
          onUpdateChallenge={setOtpChallenge}
          onBack={() => {
            setOtpChallenge(null);
            setTurnstileToken('');
            setTurnstileReset((n) => n + 1);
          }}
        />
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            {([
              { id: 'customer', label: tr('Ticket Buyer', 'Pembeli Tiket') },
              { id: 'organizer', label: 'Event Creator' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRole(tab.id)}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  role === tab.id ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <Field label={tr('Full name', 'Nama lengkap')} error={errors.name?.message} htmlFor="reg-name">
              <Input
                id="reg-name"
                placeholder={tr('Enter your full name', 'Masukkan nama lengkap')}
                hasError={!!errors.name}
                {...register('name', {
                  required: tr('Full name is required', 'Nama lengkap wajib diisi'),
                  minLength: { value: 3, message: tr('Minimum 3 characters', 'Minimal 3 karakter') },
                })}
              />
            </Field>

            {role === 'organizer' && (
              <Field label={tr('Organization / Brand name', 'Nama organisasi / brand')} error={errors.organizerName?.message} htmlFor="reg-org">
                <Input
                  id="reg-org"
                  placeholder={tr('e.g. Nusantara Live', 'Contoh: Kreasi Nusantara')}
                  hasError={!!errors.organizerName}
                  {...register('organizerName', { required: tr('Organization name is required', 'Nama organisasi wajib diisi') })}
                />
              </Field>
            )}

            <AnimatePresence initial={false}>
              {showCredentials && (
                <motion.div
                  key="register-credentials"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.22, ease: 'easeOut' }}
                  className="space-y-4 overflow-hidden"
                >
                  <Field label="Email" error={errors.email?.message} htmlFor="reg-email">
                    <Input
                      id="reg-email"
                      type="email"
                      placeholder="name@email.com"
                      hasError={!!errors.email}
                      {...register('email', {
                        required: tr('Email is required', 'Email wajib diisi'),
                        pattern: { value: /^\S+@\S+\.\S+$/, message: tr('Invalid email format', 'Format email tidak valid') },
                      })}
                    />
                  </Field>

                  <Field label="Password" error={errors.password?.message} htmlFor="reg-password">
                    <div className="relative">
                      <Input
                        id="reg-password"
                        type={showPw ? 'text' : 'password'}
                        placeholder={tr('Minimum 6 characters', 'Minimal 6 karakter')}
                        hasError={!!errors.password}
                        className="pr-10"
                        {...register('password', {
                          required: tr('Password is required', 'Password wajib diisi'),
                          minLength: { value: 6, message: tr('Minimum 6 characters', 'Minimal 6 karakter') },
                        })}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPw((v) => !v)}
                        aria-label={showPw ? tr('Hide password', 'Sembunyikan password') : tr('Show password', 'Lihat password')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </Field>

                  <TurnstileWidget
                    onVerify={setTurnstileToken}
                    onExpire={() => setTurnstileToken('')}
                    onError={() => setTurnstileToken('')}
                    resetSignal={turnstileReset}
                  />
                </motion.div>
              )}
            </AnimatePresence>

            <button
              type="submit"
              disabled={isSubmitting || (showCredentials && hasTurnstile && !turnstileToken)}
              className="flex h-11 w-full items-center justify-center rounded-xl bg-brand-600 text-sm font-semibold text-white transition hover:bg-brand-700 active:scale-[0.99] disabled:opacity-60"
            >
              {isSubmitting ? tr('Sending OTP...', 'Mengirim OTP...') : tr('Sign Up', 'Daftar')}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <span className="h-px flex-1 bg-slate-200" />
            <span className="text-xs text-slate-400">{tr('or', 'atau')}</span>
            <span className="h-px flex-1 bg-slate-200" />
          </div>

          <GoogleAuthButton
            mode="signup"
            role={role}
            locale={lang}
            fallbackLabel={tr('Sign up with Google', 'Daftar dengan Google')}
            onCredential={async (idToken) => {
              try {
                const res = await api.auth.google({ idToken, role });
                finishRegister(res.user, res.token);
              } catch (err) {
                notify('error', err instanceof ApiError ? err.message : tr('Google sign-up failed.', 'Daftar dengan Google gagal.'));
              }
            }}
            onFallbackClick={async () => {
              const base = DEMO_ROLES.find((r) => r.id === role) ?? DEMO_ROLES[0];
              try {
                const res = await api.auth.google({ email: base.email, name: base.name, role });
                finishRegister(res.user, res.token);
              } catch (err) {
                notify('error', err instanceof ApiError ? err.message : tr('Google sign-up is currently unavailable.', 'Daftar dengan Google tidak tersedia.'));
              }
            }}
          />

          <p className="mt-5 text-center text-[11px] leading-relaxed text-slate-400">
            {tr('By signing up, you agree to Farnovix’s ', 'Dengan mendaftar, kamu menyetujui ')}
            <Link to="/terms" className="font-medium text-brand-600 hover:underline">
              {tr('Terms & Conditions', 'Syarat & Ketentuan')}
            </Link>
            {tr(' and ', ' serta ')}
            <Link to="/privacy" className="font-medium text-brand-600 hover:underline">
              {tr('Privacy Policy', 'Kebijakan Privasi')}
            </Link>
            {tr('.', ' Farnovix.')}
          </p>
        </>
      )}
    </AuthShell>
  );
}

export function ForgotPassword() {
  const [sent, setSent] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);
  const notify = useAppStore((s) => s.notify);
  const { lang, tr } = useI18n();
  const hasTurnstile = Boolean(getTurnstileSiteKey());

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<{ email: string }>();

  const onSubmit = async (v: { email: string }) => {
    if (hasTurnstile && !turnstileToken) {
      notify('error', tr('Please wait for Cloudflare security verification to finish.', 'Tunggu verifikasi keamanan Cloudflare selesai terlebih dahulu.'));
      return;
    }
    try {
      await api.auth.forgotPassword(v.email, turnstileToken || undefined);
      setSent(true);
    } catch (err) {
      setTurnstileToken('');
      setTurnstileReset((n) => n + 1);
      notify('error', err instanceof ApiError ? err.message : tr('Failed to send reset link.', 'Gagal mengirim tautan reset.'));
    }
  };

  return (
    <AuthShell
      title={tr('Forgot password?', 'Lupa password?')}
      subtitle={tr('Enter your registered email to receive a password reset link.', 'Masukkan email terdaftar untuk menerima tautan reset password.')}
    >
      {sent ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center">
          <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-600" />
          <p className="mt-3 text-sm font-bold text-emerald-900">{tr('Reset link sent', 'Tautan reset dikirim')}</p>
          <p className="mt-1 text-xs text-emerald-800">
            {tr('Check your email inbox in a few minutes.', 'Periksa kotak masuk email kamu dalam beberapa menit.')}
          </p>
          <Link
            to="/login"
            className="mt-4 inline-flex h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            {tr('Back to Sign in', 'Kembali ke Masuk')}
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <Field label={tr('Registered email', 'Email terdaftar')} error={errors.email?.message} htmlFor="forgot-email">
            <Input
              id="forgot-email"
              type="email"
              placeholder="name@email.com"
              hasError={!!errors.email}
              {...register('email', {
                required: tr('Email is required', 'Email wajib diisi'),
                pattern: { value: /^\S+@\S+\.\S+$/, message: tr('Invalid email format', 'Format email tidak valid') },
              })}
            />
          </Field>

          <TurnstileWidget
            onVerify={setTurnstileToken}
            onExpire={() => setTurnstileToken('')}
            onError={() => setTurnstileToken('')}
            resetSignal={turnstileReset}
          />

          <button
            type="submit"
            disabled={isSubmitting || (hasTurnstile && !turnstileToken)}
            className="flex h-11 w-full items-center justify-center rounded-xl bg-brand-600 text-sm font-semibold text-white transition hover:bg-brand-700 active:scale-[0.99] disabled:opacity-60"
          >
            {isSubmitting ? tr('Sending...', 'Mengirim...') : tr('Send reset link', 'Kirim tautan reset')}
          </button>

          <Link
            to="/login"
            className="flex items-center justify-center gap-1.5 pt-1 text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> {tr('Back to Sign in', 'Kembali ke Masuk')}
          </Link>
        </form>
      )}
    </AuthShell>
  );
}
