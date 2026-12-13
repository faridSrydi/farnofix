import { AlertTriangle, X } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../lib/i18n';

/**
 * Displays a non-blocking banner whenever an individual microservice returns 503
 * (e.g. during ISO/IEC 25010:2023 Fault Injection demonstrations), while allowing
 * all other healthy features to continue working normally.
 */
export function ServiceDegradedBanner() {
  const degraded = useAppStore((s) => s.degradedServices);
  const clearDegraded = useAppStore((s) => s.clearDegraded);
  const { isEn } = useI18n();

  if (degraded.length === 0) return null;

  return (
    <div
      role="status"
      className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 sm:text-sm"
    >
      <div className="container-x flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
          <span>
            {isEn ? (
              <>
                Service <span className="font-mono font-semibold">{degraded.join(', ')}</span> is currently unavailable (503). All other services continue running normally.
              </>
            ) : (
              <>
                Layanan <span className="font-mono font-semibold">{degraded.join(', ')}</span> sedang tidak tersedia (503). Fitur pada layanan lain tetap berjalan normal.
              </>
            )}
          </span>
        </div>
        <button
          type="button"
          onClick={clearDegraded}
          aria-label={isEn ? 'Dismiss service warning' : 'Tutup peringatan layanan'}
          className="rounded-lg p-1 text-amber-700 hover:bg-amber-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
