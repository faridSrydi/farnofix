import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Sparkles, X } from 'lucide-react';
import { useI18n } from '../../lib/i18n';

/** Popup sambutan saat pengguna pertama kali membuka web Farnovix. */
export function WelcomeModal() {
  const [open, setOpen] = useState(true);
  const { tr } = useI18n();

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="welcome-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-black/[0.06]"
          >
            {/* Header gradien biru */}
            <div className="relative overflow-hidden bg-gradient-to-br from-brand-600 via-brand-700 to-brand-950 px-6 pb-7 pt-6 text-white">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-white/15 blur-2xl"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-16 -left-10 h-36 w-36 rounded-full bg-sky-400/20 blur-2xl"
              />

              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Tutup pesan selamat datang"
                className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="relative flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white p-1.5 shadow-soft">
                  <img src="/logo.png" alt="Farnovix" className="h-full w-full object-contain" />
                </span>
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200 backdrop-blur-sm">
                    <Sparkles className="h-3 w-3" /> Welcome
                  </span>
                  <p className="mt-0.5 text-lg font-bold tracking-tight text-white">Farnovix</p>
                </div>
              </div>
            </div>

            {/* Isi pesan welcome */}
            <div className="p-6 text-center sm:p-7">
              <h2 id="welcome-title" className="text-lg font-bold leading-snug text-slate-900 sm:text-xl">
                Hay Novi Pretty selamat pagi, ini web farnovix web platform ticket event
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-500">
                {tr(
                  'Discover concerts, festivals, exhibitions, and exciting events effortlessly.',
                  'Temukan konser, festival, pameran, hingga berbagai acara seru pilihanmu dengan mudah.',
                )}
              </p>

              <button
                type="button"
                onClick={() => setOpen(false)}
                className="mt-6 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-5 text-sm font-semibold text-white transition hover:bg-brand-700 active:scale-[0.99]"
              >
                <span>{tr('Start Exploring', 'Mulai Jelajahi')}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
