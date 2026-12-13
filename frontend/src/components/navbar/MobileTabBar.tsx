import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Compass, House, HelpCircle, Info, LayoutGrid, LogOut, Plus, Ticket } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../lib/i18n';

/** Tab bar bawah khusus mobile, dengan indikator yang bergeser mengikuti tab aktif. */
export function MobileTabBar() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const user = useAppStore((s) => s.user);
  const logout = useAppStore((s) => s.logout);
  const notify = useAppStore((s) => s.notify);
  const { tr } = useI18n();

  const tabs = [
    { to: '/', label: tr('Home', 'Beranda'), icon: House, end: true },
    { to: '/explore', label: tr('Discover', 'Jelajah'), icon: Compass, end: false },
    { to: '/my-ticket', label: tr('Tickets', 'Tiket'), icon: Ticket, end: false },
  ] as const;

  useEffect(() => setOpen(false), [location.pathname]);

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [open]);

  const itemClass = (active: boolean) =>
    `relative flex w-full flex-col items-center gap-1 pb-2.5 pt-3 text-[11px] font-medium transition-colors duration-300 ${
      active ? 'text-brand-700' : 'text-ink-400'
    }`;

  const handleLogout = () => {
    logout();
    setOpen(false);
    navigate('/');
    notify('info', tr('You have been signed out.', 'Anda telah keluar.'));
  };

  return (
    <>
      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-black/[0.06] bg-white/90 backdrop-blur-xl md:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        aria-label="Bottom navigation"
      >
        <ul className="mx-auto grid max-w-md grid-cols-4">
          {tabs.map((t) => (
            <li key={t.to}>
              <NavLink to={t.to} end={t.end} className={({ isActive }) => itemClass(isActive)}>
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.span
                        layoutId="tab-indicator"
                        className="absolute top-0 h-[3px] w-8 rounded-full bg-brand-700"
                        transition={{ type: 'spring', stiffness: 520, damping: 36 }}
                      />
                    )}
                    <motion.span whileTap={{ scale: 0.8 }} className="flex">
                      <t.icon className="h-5 w-5" />
                    </motion.span>
                    {t.label}
                  </>
                )}
              </NavLink>
            </li>
          ))}
          <li>
            <button onClick={() => setOpen(true)} className={itemClass(open)} aria-haspopup="dialog" aria-expanded={open}>
              <motion.span whileTap={{ scale: 0.8 }} className="flex">
                <LayoutGrid className="h-5 w-5" />
              </motion.span>
              Menu
            </button>
          </li>
        </ul>
      </nav>

      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-50 md:hidden">
            <motion.div
              className="absolute inset-0 bg-ink-900/40 backdrop-blur-[2px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
            />
            <motion.div
              role="dialog"
              aria-label="Menu"
              className="absolute inset-x-0 bottom-0 rounded-t-[28px] bg-white px-6 pb-[calc(env(safe-area-inset-bottom)+24px)] pt-4 shadow-lift"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 40 }}
              drag="y"
              dragConstraints={{ top: 0, bottom: 480 }}
              dragElastic={0}
              onDragEnd={(_, info) => info.offset.y > 120 && setOpen(false)}
            >
              <div className="mx-auto mb-5 h-1 w-10 rounded-full bg-ink-200" />
              <div className="grid grid-cols-3 gap-3">
                {[
                  { to: '/categories', label: tr('Categories', 'Kategori'), icon: LayoutGrid },
                  { to: '/organizer/create-event', label: tr('Create Event', 'Buat Event'), icon: Plus },
                  { to: '/help', label: tr('Help', 'Bantuan'), icon: HelpCircle },
                ].map((q) => (
                  <Link key={q.to} to={q.to} className="flex flex-col items-center gap-2 rounded-2xl bg-ink-50 py-4 text-xs font-medium text-ink-700 transition active:scale-95">
                    <q.icon className="h-5 w-5 text-brand-700" />
                    {q.label}
                  </Link>
                ))}
              </div>
              <ul className="mt-6 divide-y divide-black/[0.06] text-[15px] text-ink-700">
                <li><Link to="/about" className="flex items-center gap-3 py-3.5"><Info className="h-4 w-4 text-ink-400" /> {tr('About Farnovix', 'Tentang Farnovix')}</Link></li>
                <li><Link to="/faq" className="flex items-center gap-3 py-3.5"><HelpCircle className="h-4 w-4 text-ink-400" /> FAQ</Link></li>
              </ul>
              {user ? (
                <button onClick={handleLogout} className="mt-4 flex w-full items-center justify-center gap-2 rounded-full border border-black/10 py-3 text-sm font-medium text-rose-600">
                  <LogOut className="h-4 w-4" /> {tr('Sign out', 'Keluar')}
                </button>
              ) : (
                <Link
                  to="/login"
                  className="mt-4 flex h-11 w-full items-center justify-center rounded-xl bg-brand-600 text-sm font-semibold text-white transition hover:bg-brand-700 active:scale-[0.99]"
                >
                  {tr('Sign in', 'Masuk')}
                </Link>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
