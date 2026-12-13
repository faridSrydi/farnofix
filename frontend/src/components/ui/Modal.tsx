import { useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useDragControls, type PanInfo } from 'framer-motion';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'md' | 'lg';
}

function useIsMobile(breakpoint = 768) {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < breakpoint : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia(`(max-width: ${breakpoint - 1}px)`);
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [breakpoint]);

  return isMobile;
}

/**
 * Dialog responsif:
 * - Mode mobile (< 768px): Bottom Sheet mulus dari bawah dengan drag handle & swipe-to-close.
 * - Mode desktop (>= 768px): Modal terpusat di tengah layar dengan animasi pop-in halus.
 */
export function Modal({ open, onClose, title, children, footer, size = 'md' }: ModalProps) {
  const isMobile = useIsMobile(768);
  const dragControls = useDragControls();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 90 || info.velocity.y > 420) {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="farnovix-dialog"
          className={`fixed inset-0 z-50 flex justify-center overflow-hidden ${
            isMobile ? 'items-end' : 'items-center p-4'
          }`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
        >
          <div
            className="absolute inset-0 bg-slate-950/45 backdrop-blur-[2px]"
            onClick={onClose}
            aria-hidden="true"
          />

          {isMobile ? (
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={title}
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 32, mass: 0.85 }}
              drag="y"
              dragControls={dragControls}
              dragListener={false}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0.04, bottom: 0.35 }}
              onDragEnd={handleDragEnd}
              className="relative z-10 flex max-h-[86dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-[0_-16px_48px_-12px_rgba(15,23,42,0.28)]"
            >
              {/* Drag handle pill + header bar (area geser ke bawah di mobile) */}
              <div
                onPointerDown={(e) => dragControls.start(e)}
                className="shrink-0 touch-none select-none"
              >
                <div className="flex cursor-grab justify-center pb-1 pt-2.5 active:cursor-grabbing">
                  <span className="h-1.5 w-11 rounded-full bg-slate-300/90" aria-hidden="true" />
                </div>

                <div className="flex items-center justify-between gap-2.5 border-b border-slate-100 px-4 pb-3 pt-1.5">
                  <h3 className="min-w-0 truncate text-[15px] font-bold text-slate-900">{title}</h3>
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={onClose}
                    aria-label="Tutup"
                    className="shrink-0 rounded-full p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 touch-manipulation"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-3.5">
                {children}
              </div>

              {footer && (
                <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-slate-100 bg-white px-4 pb-[max(0.85rem,env(safe-area-inset-bottom))] pt-3">
                  {footer}
                </div>
              )}
            </motion.div>
          ) : (
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={title}
              initial={{ opacity: 0, y: 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className={`relative z-10 flex max-h-[88vh] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ${
                size === 'lg' ? 'max-w-2xl' : 'max-w-md'
              }`}
            >
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                <h3 className="min-w-0 truncate text-base font-bold text-slate-900">{title}</h3>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup"
                  className="shrink-0 rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-5 py-4">
                {children}
              </div>

              {footer && (
                <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-slate-100 px-5 py-4">
                  {footer}
                </div>
              )}
            </motion.div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Alias responsif: Bottom Sheet di mobile (< 768px) dan Modal di desktop (>= 768px). */
export function BottomSheet(props: ModalProps) {
  return <Modal {...props} />;
}
