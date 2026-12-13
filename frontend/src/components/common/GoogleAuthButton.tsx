import { useState } from 'react';

export function getGoogleClientId(): string {
  return ((import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '').trim();
}

interface GoogleAuthButtonProps {
  mode: 'signin' | 'signup';
  role?: 'customer' | 'organizer';
  locale?: 'en' | 'id';
  onCredential?: (idToken: string) => void;
  onFallbackClick?: () => void;
  fallbackLabel: string;
}

/**
 * Tombol Google OAuth 2.0 native (tanpa iframe Google GIS):
 * - Langsung tampil instan sejak 0ms dengan bahasa yang 100% mengikuti state React (nol kedip/loncat).
 * - Mengarahkan langsung ke Google OAuth 2.0 resmi (`accounts.google.com/o/oauth2/v2/auth`)
 *   dengan callback ke `/api/v1/auth/google/redirect` — 100% stabil di Desktop, Android, & iPhone.
 */
export function GoogleAuthButton({
  mode,
  role = 'customer',
  onFallbackClick,
  fallbackLabel,
}: GoogleAuthButtonProps) {
  const [redirecting, setRedirecting] = useState(false);
  const clientId = getGoogleClientId();

  const handleClick = () => {
    if (!clientId) {
      onFallbackClick?.();
      return;
    }
    if (redirecting) return;
    setRedirecting(true);

    const targetMode = mode === 'signup' ? 'register' : 'login';
    const canonicalOrigin = window.location.origin.replace('://www.', '://');
    const redirectUri = `${canonicalOrigin}/api/v1/auth/google/redirect`;

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      prompt: 'select_account',
      state: `${targetMode}:${role}`,
    });

    window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
  };

  return (
    <button
      type="button"
      disabled={redirecting}
      onClick={handleClick}
      className="flex h-11 w-full items-center justify-center gap-2.5 border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50 active:scale-[0.99] disabled:opacity-60"
    >
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" aria-hidden="true">
        <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
        <path fill="#FBBC05" d="M5.27 14.29A7.12 7.12 0 0 1 4.9 12c0-.79.14-1.56.37-2.29V6.62H1.29A11.97 11.97 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.98-3.09z" />
        <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
      </svg>
      <span>{fallbackLabel}</span>
    </button>
  );
}
