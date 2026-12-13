import { useEffect, useRef, useState } from 'react';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: 'light' | 'dark' | 'auto';
          size?: 'normal' | 'compact' | 'flexible';
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        },
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

// Cloudflare official Always-Pass Managed test key — ONLY used automatically in local Vite dev
// when VITE_TURNSTILE_SITE_KEY is not configured yet.
const CLOUDFLARE_DEV_TEST_SITE_KEY = '1x00000000000000000000AA';

let turnstileScriptPromise: Promise<void> | null = null;

function loadTurnstileScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (turnstileScriptPromise) return turnstileScriptPromise;

  turnstileScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]',
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Turnstile')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      turnstileScriptPromise = null;
      reject(new Error('Failed to load Turnstile script'));
    };
    document.head.appendChild(script);
  });

  return turnstileScriptPromise;
}

export function getTurnstileSiteKey(): string {
  const configured = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim();
  if (configured) return configured;
  return import.meta.env.DEV ? CLOUDFLARE_DEV_TEST_SITE_KEY : '';
}

interface TurnstileWidgetProps {
  onVerify: (token: string) => void;
  onExpire?: () => void;
  onError?: () => void;
  resetSignal?: number;
  className?: string;
}

/**
 * Cloudflare Turnstile Managed (auto-check box) widget.
 * Tinggi terkunci `65px` + shimmer skeleton halus agar tidak menyebabkan card hentakan saat dimuat.
 */
export function TurnstileWidget({
  onVerify,
  onExpire,
  onError,
  resetSignal = 0,
  className = '',
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const callbacksRef = useRef({ onVerify, onExpire, onError });
  callbacksRef.current = { onVerify, onExpire, onError };
  const [ready, setReady] = useState(false);

  const siteKey = getTurnstileSiteKey();

  useEffect(() => {
    if (!siteKey || !containerRef.current) return;
    let cancelled = false;
    let revealTimer: number | null = null;
    setReady(false);

    void loadTurnstileScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;
        containerRef.current.innerHTML = '';
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme: 'light',
          size: 'flexible',
          callback: (token) => {
            setReady(true);
            callbacksRef.current.onVerify(token);
          },
          'expired-callback': () => callbacksRef.current.onExpire?.(),
          'error-callback': () => {
            setReady(true);
            callbacksRef.current.onError?.();
          },
        });
        revealTimer = window.setTimeout(() => {
          if (!cancelled) setReady(true);
        }, 450);
      })
      .catch(() => {
        if (!cancelled) setReady(true);
        callbacksRef.current.onError?.();
      });

    return () => {
      cancelled = true;
      if (revealTimer !== null) window.clearTimeout(revealTimer);
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore cleanup race
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey]);

  useEffect(() => {
    if (resetSignal > 0 && widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // ignore reset error
      }
    }
  }, [resetSignal]);

  if (!siteKey) return null;

  return (
    <div className={`relative min-h-[70px] w-full overflow-visible py-0.5 ${className}`}>
      <div
        aria-hidden="true"
        className={`skeleton pointer-events-none absolute inset-x-0 top-0.5 h-[65px] border border-slate-200/80 transition-opacity duration-300 ease-out ${
          ready ? 'opacity-0' : 'opacity-100'
        }`}
      />
      <div
        ref={containerRef}
        className={`w-full overflow-visible transition-opacity duration-300 ease-out ${
          ready ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
}
