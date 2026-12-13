import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Info, XCircle } from 'lucide-react';
import { useAppStore, type Toast } from '../../store/useAppStore';

const ICON = { success: CheckCircle2, error: XCircle, info: Info };
const STYLE = {
  success: 'text-emerald-600',
  error: 'text-rose-600',
  info: 'text-sky-600',
};

function ToastItem({ toast }: { toast: Toast }) {
  const dismiss = useAppStore((s) => s.dismissToast);
  useEffect(() => {
    const id = setTimeout(() => dismiss(toast.id), 3800);
    return () => clearTimeout(id);
  }, [toast.id, dismiss]);
  const Icon = ICON[toast.type];
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 16, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 8, scale: 0.96 }}
      transition={{ duration: 0.2 }}
      role="status"
      className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xl"
    >
      <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${STYLE[toast.type]}`} />
      <p className="flex-1 text-sm font-medium text-slate-800">{toast.message}</p>
    </motion.div>
  );
}

export function ToastViewport() {
  const toasts = useAppStore((s) => s.toasts);
  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-4 z-[60] flex flex-col gap-2 sm:left-auto sm:right-6 sm:w-96">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <ToastItem key={t.id} toast={t} />
        ))}
      </AnimatePresence>
    </div>
  );
}
