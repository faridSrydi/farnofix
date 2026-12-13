declare global {
  interface Window {
    snap?: {
      pay: (
        snapToken: string,
        callbacks?: {
          onSuccess?: (result: unknown) => void;
          onPending?: (result: unknown) => void;
          onError?: (result: unknown) => void;
          onClose?: () => void;
        },
      ) => void;
      hide?: () => void;
    };
  }
}

export interface SnapCallbacks {
  onSuccess?: (result: unknown) => void;
  onPending?: (result: unknown) => void;
  onError?: (result: unknown) => void;
  onClose?: () => void;
}

let snapScriptPromise: Promise<void> | null = null;

function loadMidtransSnapScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.snap) return Promise.resolve();
  if (snapScriptPromise) return snapScriptPromise;

  const clientKey = ((import.meta.env.VITE_MIDTRANS_CLIENT_KEY as string | undefined) ?? '').trim();
  const isProd = String(import.meta.env.VITE_MIDTRANS_IS_PRODUCTION ?? 'false').toLowerCase() === 'true';
  const scriptUrl = isProd
    ? 'https://app.midtrans.com/snap/snap.js'
    : 'https://app.sandbox.midtrans.com/snap/snap.js';

  snapScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-farnovix-snap="1"]');
    if (existing) {
      if (window.snap) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Midtrans Snap')), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = scriptUrl;
    script.async = true;
    script.dataset.farnovixSnap = '1';
    if (clientKey) {
      script.setAttribute('data-client-key', clientKey);
    }
    script.onload = () => resolve();
    script.onerror = () => {
      snapScriptPromise = null;
      reject(new Error('Failed to load Midtrans Snap script'));
    };
    document.head.appendChild(script);
  });

  return snapScriptPromise;
}

/**
 * Membuka popup Midtrans Snap langsung di halaman (bisa ditutup oleh user dengan `onClose`).
 * Jika Snap.js gagal dimuat atau token kosong, otomatis membuka `fallbackUrl` di tab baru.
 */
export async function openMidtransSnap(
  snapToken?: string,
  callbacks?: SnapCallbacks,
  fallbackUrl?: string,
): Promise<boolean> {
  const token = snapToken?.trim();
  if (token) {
    try {
      await loadMidtransSnapScript();
      if (window.snap) {
        window.snap.pay(token, {
          onSuccess: (res) => callbacks?.onSuccess?.(res),
          onPending: (res) => callbacks?.onPending?.(res),
          onError: (res) => callbacks?.onError?.(res),
          onClose: () => callbacks?.onClose?.(),
        });
        return true;
      }
    } catch {
      // Fall through to fallbackUrl below
    }
  }

  if (fallbackUrl) {
    window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
    return true;
  }
  return false;
}
