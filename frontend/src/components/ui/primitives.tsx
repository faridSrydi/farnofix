import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Loader2, type LucideIcon } from 'lucide-react';
import { STATUS_LABELS_I18N } from '../../lib/i18n';
import { useAppStore } from '../../store/useAppStore';

type Variant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-ink-900 text-white hover:bg-ink-700',
  secondary: 'bg-brand-700 text-white hover:bg-brand-800',
  outline: 'border border-black/10 bg-white text-ink-900 hover:border-black/20 hover:bg-ink-50',
  ghost: 'text-ink-500 hover:bg-black/[0.04] hover:text-ink-900',
  danger: 'bg-rose-600 text-white hover:bg-rose-700',
};
const SIZES = {
  sm: 'h-9 px-3 text-sm gap-1.5',
  md: 'h-11 px-6 text-sm gap-2',
  lg: 'h-12 px-6 text-base gap-2',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: keyof typeof SIZES;
  loading?: boolean;
  full?: boolean;
  icon?: LucideIcon;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, full, icon: Icon, className = '', children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center rounded-full font-medium transition-[transform,background-color,color,border-color] duration-300 ease-out hover:-translate-y-px active:translate-y-0 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${SIZES[size]} ${full ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : Icon ? <Icon className="h-4 w-4" /> : null}
      {children}
    </button>
  );
});

type Tone = 'green' | 'amber' | 'red' | 'blue' | 'slate' | 'brand' | 'violet';
const TONES: Record<Tone, string> = {
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15',
  amber: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  red: 'bg-rose-50 text-rose-700 ring-rose-600/15',
  blue: 'bg-sky-50 text-sky-700 ring-sky-600/15',
  slate: 'bg-slate-100 text-slate-600 ring-slate-500/15',
  brand: 'bg-brand-50 text-brand-700 ring-brand-600/15',
  violet: 'bg-violet-50 text-violet-700 ring-violet-600/15',
};

export function Badge({ tone = 'slate', className = '', children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${TONES[tone]} ${className}`}>
      {children}
    </span>
  );
}

const STATUS_MAP: Record<string, { label: string; tone: Tone }> = {
  Tersedia: { label: 'Tersedia', tone: 'green' },
  'Hampir Habis': { label: 'Hampir Habis', tone: 'amber' },
  Habis: { label: 'Habis', tone: 'red' },
  Selesai: { label: 'Selesai', tone: 'slate' },
  Segera: { label: 'Segera', tone: 'blue' },
  published: { label: 'Dipublikasi', tone: 'green' },
  draft: { label: 'Draft', tone: 'slate' },
  ongoing: { label: 'Berlangsung', tone: 'violet' },
  completed: { label: 'Selesai', tone: 'slate' },
  paid: { label: 'Lunas', tone: 'green' },
  pending: { label: 'Menunggu', tone: 'amber' },
  refunded: { label: 'Direfund', tone: 'slate' },
  failed: { label: 'Gagal', tone: 'red' },
  refund_requested: { label: 'Minta Refund', tone: 'red' },
  processed: { label: 'Diproses', tone: 'green' },
  rejected: { label: 'Ditolak', tone: 'red' },
  valid: { label: 'Valid', tone: 'green' },
  used: { label: 'Sudah Digunakan', tone: 'amber' },
  invalid: { label: 'Tidak Valid', tone: 'red' },
  active: { label: 'Aktif', tone: 'green' },
  inactive: { label: 'Nonaktif', tone: 'slate' },
};

export function StatusBadge({ value }: { value: string }) {
  const lang = useAppStore((s) => s.lang);
  const s = STATUS_MAP[value] ?? { label: value, tone: 'slate' as Tone };
  const label = STATUS_LABELS_I18N[value]?.[lang] ?? s.label;
  return <Badge tone={s.tone}>{label}</Badge>;
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { hasError?: boolean }>(
  function Input({ hasError, className = '', ...rest }, ref) {
    return <input ref={ref} className={`input ${hasError ? 'input-error' : ''} ${className}`} {...rest} />;
  },
);

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { hasError?: boolean }>(
  function Select({ hasError, className = '', children, ...rest }, ref) {
    return (
      <select ref={ref} className={`input pr-8 ${hasError ? 'input-error' : ''} ${className}`} {...rest}>
        {children}
      </select>
    );
  },
);

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { hasError?: boolean }>(
  function Textarea({ hasError, className = '', ...rest }, ref) {
    return <textarea ref={ref} className={`input min-h-[110px] ${hasError ? 'input-error' : ''} ${className}`} {...rest} />;
  },
);

export function Field({
  label,
  error,
  errorKey,
  hint,
  children,
  htmlFor,
  fieldName,
}: {
  label: string;
  error?: string;
  errorKey?: number;
  hint?: string;
  children: ReactNode;
  htmlFor?: string;
  fieldName?: string;
}) {
  return (
    <div data-field={fieldName}>
      <label htmlFor={htmlFor} className="label">{label}</label>
      {children}
      {error ? (
        <p key={errorKey} className="animate-error-shake mt-1.5 text-xs font-medium text-rose-600">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}

export function Tabs<T extends string>({
  items, value, onChange,
}: { items: { value: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1" role="tablist">
      {items.map((it) => (
        <button
          key={it.value}
          type="button"
          role="tab"
          aria-selected={value === it.value}
          onClick={() => onChange(it.value)}
          className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition sm:px-3.5 sm:text-sm ${value === it.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
        >
          {it.label}
          {typeof it.count === 'number' && (
            <span className="rounded-full bg-slate-200/80 px-1.5 text-[11px] text-slate-600">{it.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="flex w-full items-center justify-between gap-1.5 py-1">
      {steps.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li
            key={label}
            className={`flex min-w-0 items-center gap-1.5 ${i < steps.length - 1 ? 'flex-1' : 'shrink-0'}`}
          >
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-all ${
                done
                  ? 'bg-brand-600 text-white shadow-sm'
                  : active
                    ? 'border-2 border-brand-600 bg-brand-50 text-brand-700 ring-4 ring-brand-100/70'
                    : 'bg-slate-100 text-slate-500'
              }`}
            >
              {done ? (
                <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
                  <path d="M3.5 8.5 6.5 11.5 12.5 5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ) : (
                i + 1
              )}
            </span>
            <span
              className={`truncate text-xs font-semibold transition-colors xl:text-[13px] ${
                active ? 'text-slate-900' : done ? 'text-slate-700' : 'text-slate-400'
              }`}
            >
              {label}
            </span>
            {i < steps.length - 1 && (
              <span className="mx-1 h-[2px] min-w-[12px] flex-1 overflow-hidden rounded-full bg-slate-200">
                <span
                  className={`block h-full rounded-full bg-brand-600 transition-all duration-300 ${
                    done ? 'w-full' : 'w-0'
                  }`}
                />
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${checked ? 'bg-brand-600' : 'bg-slate-300'}`}
    >
      <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${checked ? 'translate-x-5' : 'translate-x-0.5'}`} />
    </button>
  );
}

export function StatCard({ label, value, hint, icon: Icon, tone = 'brand' }: { label: string; value: string; hint?: string; icon: LucideIcon; tone?: 'brand' | 'amber' | 'blue' | 'violet' | 'rose' }) {
  const bg: Record<string, string> = {
    brand: 'bg-brand-50 text-brand-700', amber: 'bg-amber-50 text-amber-700', blue: 'bg-sky-50 text-sky-700',
    violet: 'bg-violet-50 text-violet-700', rose: 'bg-rose-50 text-rose-700',
  };
  return (
    <div className="card min-w-0 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-xs font-medium text-slate-500 sm:text-sm">{label}</p>
        <span className={`shrink-0 rounded-xl p-1.5 sm:p-2 ${bg[tone]}`}><Icon className="h-4 w-4 sm:h-5 sm:w-5" /></span>
      </div>
      <p className="mt-2.5 break-words text-lg font-semibold tracking-tight text-slate-900 sm:mt-3 sm:text-2xl">{value}</p>
      {hint && <p className="mt-1 break-words text-[11px] leading-snug text-slate-500 sm:text-xs">{hint}</p>}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  illustration,
  illustrationAlt = '',
  title,
  text,
  action,
}: {
  icon: LucideIcon;
  illustration?: string;
  illustrationAlt?: string;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center sm:py-14">
      {illustration ? (
        <img
          src={illustration}
          alt={illustrationAlt}
          className="mb-3 w-48 max-w-full select-none object-contain sm:w-56"
        />
      ) : (
        <span className="mb-4 rounded-2xl bg-slate-100 p-3 text-slate-500"><Icon className="h-6 w-6" /></span>
      )}
      <p className="text-base font-bold text-slate-900 sm:text-lg">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-slate-500">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function PageHeader({ icon, title, description, actions }: { icon?: ReactNode; title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <h1 className="flex items-center gap-2.5 break-words text-xl font-semibold text-slate-900 sm:gap-3 sm:text-3xl">
          {icon}
          <span>{title}</span>
        </h1>
        {description && <p className="mt-1 break-words text-xs text-slate-500 sm:text-base">{description}</p>}
      </div>
      {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
