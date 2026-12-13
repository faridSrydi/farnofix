import { useEffect, useRef, useState } from 'react';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback?: (response: { credential?: string }) => void;
            ux_mode?: 'popup' | 'redirect';
            login_uri?: string;
            auto_select?: boolean;
            cancel_on_tap_outside?: boolean;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              type?: 'standard' | 'icon';
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
              shape?: 'rectangular' | 'pill' | 'circle' | 'square';
              width?: number | string;
              locale?: string;
            },
          ) => void;
        };
      };
    };
  }
}

let googleScriptPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.google?.accounts?.id) return Promise.resolve();
  if (googleScriptPromise) return googleScriptPromise;

  googleScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src^="https://accounts.google.com/gsi/client"]',
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Google GIS')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      googleScriptPromise = null;
      reject(new Error('Failed to load Google Identity script'));
    };
    document.head.appendChild(script);
  });

  return googleScriptPromise;
}

function isMobileBrowser(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod|Mobile|IEMobile|Opera Mini/i.test(ua)) return true;
  return window.matchMedia?.('(pointer: coarse)').matches && window.innerWidth < 1024;
}

export function getGoogleClientId(): string {
  return ((import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '').trim();
}

interface GoogleAuthButtonProps {
  mode: 'signin' | 'signup';
  role?: 'customer' | 'organizer';
  locale?: 'en' | 'id';
  onCredential: (idToken: string) => void;
  onFallbackClick?: () => void;
  fallbackLabel: string;
}

/**
 * Tombol resmi Google Identity Services (GIS) untuk login/daftar dengan akun Google nyata.
 * - Desktop: memakai `ux_mode: 'popup'` tanpa re-render saat role berubah.
 * - Mobile (HP): memakai `ux_mode: 'redirect'` ke `/api/v1/auth/google/redirect`.
 * - Sudut tegas (tanpa rounded), tinggi terkunci `40px` (persis tinggi `size: 'large'` Google),
 *   dan baru cross-fade setelah iframe Google selesai paint penuh (nol hentakan).
 */
export function GoogleAuthButton({
  mode,
  role = 'customer',
  locale = 'en',
  onCredential,
  onFallbackClick,
  fallbackLabel,
}: GoogleAuthButtonProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const callbackRef = useRef(onCredential);
  callbackRef.current = onCredential;
  const [ready, setReady] = useState(false);

  const clientId = getGoogleClientId();
  const useRedirect =
    typeof window !== 'undefined' && isMobileBrowser() && window.location.protocol === 'https:';
  // Di desktop (popup mode), role diambil langsung oleh onCredential callback tanpa perlu re-render iframe Google
  const redirectRoleKey = useRedirect ? role : 'popup';

  useEffect(() => {
    if (!clientId || !containerRef.current) return;
    let cancelled = false;
    let settleTimer: number | null = null;
    let fallbackTimer: number | null = null;
    setReady(false);

    void loadGoogleIdentityScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.google?.accounts?.id) return;
        const container = containerRef.current;
        const measuredWidth = wrapperRef.current?.clientWidth || container.clientWidth || 356;
        const width = Math.min(400, Math.max(240, Math.floor(measuredWidth)));
        container.innerHTML = '';

        const targetMode = mode === 'signup' ? 'register' : 'login';
        const loginUri = `${window.location.origin}/api/v1/auth/google/redirect?mode=${targetMode}&role=${role}`;

        if (useRedirect) {
          window.google.accounts.id.initialize({
            client_id: clientId,
            ux_mode: 'redirect',
            login_uri: loginUri,
            auto_select: false,
            cancel_on_tap_outside: true,
          });
        } else {
          window.google.accounts.id.initialize({
            client_id: clientId,
            ux_mode: 'popup',
            callback: (resp) => {
              if (resp.credential) {
                callbackRef.current(resp.credential);
              }
            },
            auto_select: false,
            cancel_on_tap_outside: true,
          });
        }

        window.google.accounts.id.renderButton(container, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          shape: 'rectangular',
          text: mode === 'signup' ? 'signup_with' : 'continue_with',
          width,
          locale,
        });

        // Tunggu iframe tombol Google selesai load + jeda singkat agar font/personalisasi stabil dulu sebelum fade-in
        const reveal = () => {
          if (!cancelled) setReady(true);
        };
        const iframe = container.querySelector('iframe');
        if (iframe) {
          iframe.addEventListener(
            'load',
            () => {
              settleTimer = window.setTimeout(reveal, 220);
            },
            { once: true },
          );
          fallbackTimer = window.setTimeout(reveal, 1500);
        } else {
          fallbackTimer = window.setTimeout(reveal, 400);
        }
      })
      .catch(() => {
        if (!cancelled) setReady(true);
      });

    return () => {
      cancelled = true;
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
    };
  }, [clientId, mode, redirectRoleKey, locale, useRedirect]);

  if (!clientId) {
    return (
      <button
        type="button"
        onClick={onFallbackClick}
        className="flex h-10 w-full items-center justify-center gap-2.5 border border-slate-300 bg-white text-sm font-medium text-slate-700 transition hover:bg-slate-50 active:scale-[0.99]"
      >
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" aria-hidden="true">
          <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
          <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
          <path fill="#FBBC05" d="M5.27 14.29A7.12 7.12 0 0 1 4.9 12c0-.79.14-1.56.37-2.29V6.62H1.29A11.97 11.97 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.98-3.09z" />
          <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
        </svg>
        <span>{fallbackLabel}</span>
      </button>
    );
  }

  return (
    <div ref={wrapperRef} className="relative flex min-h-[46px] w-full items-center justify-center overflow-visible py-0.5">
      <div
        aria-hidden="true"
        className={`skeleton pointer-events-none absolute inset-x-0 top-1/2 h-[40px] -translate-y-1/2 border border-slate-200/80 transition-opacity duration-300 ease-out ${
          ready ? 'opacity-0' : 'opacity-100'
        }`}
      />
      <div
        ref={containerRef}
        className={`flex w-full items-center justify-center overflow-visible transition-opacity duration-300 ease-out ${
          ready ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
}
