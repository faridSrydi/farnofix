import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Globe, LogOut, Menu, PanelLeftClose, PanelLeftOpen, RefreshCw, X } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { useI18n } from '../lib/i18n';
import { initials } from '../utils';
import { Logo } from '../components/common/Logo';
import { ServiceDegradedBanner } from '../components/common/ServiceDegradedBanner';
import { PageTransition } from '../components/ui/PageTransition';
import { DashboardSkeleton } from '../components/ui/Skeleton';
import type { DashboardConfig, NavItem } from './navConfig';

export default function DashboardLayout({ config }: { config: DashboardConfig }) {
  const user = useAppStore((s) => s.user);
  const hydrated = useAppStore((s) => s.hydrated);
  const syncing = useAppStore((s) => s.syncing);
  const lastSyncedAt = useAppStore((s) => s.lastSyncedAt);
  const hydrateFromApi = useAppStore((s) => s.hydrateFromApi);
  const setLang = useAppStore((s) => s.setLang);
  const logout = useAppStore((s) => s.logout);
  const notify = useAppStore((s) => s.notify);
  const { lang, tr, roleLabel } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('farnovix_sidebar_collapsed') === '1';
  });

  const toggleDesktopSidebar = () => {
    setDesktopCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('farnovix_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const syncedLabel = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString(lang === 'en' ? 'en-US' : 'id-ID', { hour: '2-digit', minute: '2-digit' })
    : null;

  const handleRefresh = async () => {
    await hydrateFromApi();
    notify('info', tr('Dashboard data synced with server.', 'Data dashboard berhasil disinkronkan dari server.'));
  };

  const toggleLanguage = () => {
    const next = lang === 'en' ? 'id' : 'en';
    setLang(next);
    notify('info', next === 'en' ? 'Language switched to English.' : 'Bahasa diubah ke Bahasa Indonesia.');
  };

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [drawerOpen]);

  const handleLogout = () => {
    setDrawerOpen(false);
    logout();
    notify('info', tr('You have been signed out.', 'Anda telah keluar.'));
    navigate('/');
  };

  const renderItem = (item: NavItem, isMobile: boolean, collapsed = false) => {
    const Icon = item.icon;
    const itemLabel = tr(item.label, item.labelId);
    if (item.logout) {
      return (
        <button
          key="logout"
          type="button"
          onClick={handleLogout}
          title={collapsed ? itemLabel : undefined}
          aria-label={itemLabel}
          className={`flex w-full items-center rounded-xl py-2.5 text-sm font-medium text-rose-600 transition hover:bg-rose-50 ${
            collapsed ? 'justify-center px-0' : 'gap-3 px-3'
          }`}
        >
          <Icon className="h-4 w-4 shrink-0" />
          {!collapsed && <span className="truncate">{itemLabel}</span>}
        </button>
      );
    }
    return (
      <NavLink
        key={item.to}
        to={item.to!}
        title={collapsed ? itemLabel : undefined}
        aria-label={itemLabel}
        onClick={isMobile ? () => setDrawerOpen(false) : undefined}
        className={({ isActive }) =>
          `relative flex items-center rounded-xl py-2.5 text-sm font-medium transition ${
            collapsed ? 'justify-center px-0' : 'gap-3 px-3'
          } ${
            isActive ? 'bg-brand-50 text-brand-800' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`
        }
      >
        {({ isActive }) => (
          <>
            {isActive && (
              <span
                className="absolute inset-y-1.5 left-0 w-1 rounded-r-full bg-brand-600"
                aria-hidden="true"
              />
            )}
            <Icon className="h-4 w-4 shrink-0" />
            {!collapsed && <span className="truncate">{itemLabel}</span>}
          </>
        )}
      </NavLink>
    );
  };

  const dashboardTitle = tr(config.title, config.titleId);

  const renderSidebar = (isMobile: boolean) => {
    const collapsed = !isMobile && desktopCollapsed;
    return (
      <div className="flex h-full flex-col">
        <div
          className={`flex h-16 shrink-0 items-center gap-2 ${
            collapsed ? 'justify-center px-2' : 'justify-between px-5'
          }`}
        >
          {collapsed ? (
            <button
              type="button"
              onClick={toggleDesktopSidebar}
              title={tr('Expand sidebar', 'Buka sidebar')}
              className="grid h-10 w-10 place-items-center rounded-xl transition hover:bg-slate-100"
            >
              <img src="/logo.png" alt="Farnovix" className="h-7 w-7 rounded-lg object-contain" />
            </button>
          ) : (
            <Logo />
          )}
          {isMobile && (
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-slate-600 transition hover:bg-slate-100 active:scale-95 touch-manipulation"
              aria-label={tr('Close menu', 'Tutup menu')}
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {collapsed ? (
          <div className="mx-auto mb-3 shrink-0" title={`${dashboardTitle} · ${user?.name ?? ''}`}>
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-slate-100 text-xs font-bold text-brand-700">
              {user ? initials(user.name) : 'FX'}
            </span>
          </div>
        ) : (
          <div className="mx-4 mb-3 shrink-0 rounded-xl bg-slate-50 px-3 py-2">
            <p className="text-[10px] font-semibold uppercase leading-tight tracking-wide text-slate-400">{dashboardTitle}</p>
            <p className="mt-0.5 truncate text-[13px] font-semibold leading-tight text-slate-900">{user?.name}</p>
            <p className="truncate text-[11px] leading-tight text-slate-500">{user && roleLabel(user.role)}</p>
          </div>
        )}

        <nav
          className={`flex-1 space-y-1 overflow-y-auto overscroll-contain pb-6 ${collapsed ? 'px-2.5' : 'px-3'}`}
          aria-label={tr('Dashboard navigation', 'Navigasi dashboard')}
        >
          {config.items.map((item) => renderItem(item, isMobile, collapsed))}
        </nav>
      </div>
    );
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-slate-50">
      <aside
        className={`fixed inset-y-0 left-0 z-30 hidden border-r border-slate-200 bg-white transition-[width] duration-200 ease-out lg:block ${
          desktopCollapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {renderSidebar(false)}
      </aside>

      <AnimatePresence>
        {drawerOpen && (
          <motion.div
            key="dashboard-mobile-drawer"
            className="fixed inset-0 z-50 lg:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <div
              className="absolute inset-0 bg-slate-950/45 backdrop-blur-[2px]"
              onClick={() => setDrawerOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label={dashboardTitle}
              className="relative z-10 h-full w-72 max-w-[85vw] bg-white shadow-2xl"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'tween', duration: 0.22, ease: 'easeOut' }}
            >
              {renderSidebar(true)}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      <div className={`min-w-0 transition-[padding] duration-200 ease-out ${desktopCollapsed ? 'lg:pl-[72px]' : 'lg:pl-64'}`}>
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 backdrop-blur sm:h-16 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              aria-expanded={drawerOpen}
              aria-label={tr('Open menu', 'Buka menu')}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-slate-700 transition hover:bg-slate-100 active:scale-95 touch-manipulation lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={toggleDesktopSidebar}
              aria-expanded={!desktopCollapsed}
              aria-label={desktopCollapsed ? tr('Expand sidebar', 'Buka sidebar') : tr('Collapse sidebar', 'Tutup sidebar')}
              title={desktopCollapsed ? tr('Expand sidebar', 'Buka sidebar') : tr('Collapse sidebar', 'Tutup sidebar')}
              className="hidden h-9 w-9 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-brand-300 hover:bg-slate-50 hover:text-brand-700 lg:grid"
            >
              {desktopCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
            <p className="truncate text-sm font-semibold text-slate-800 lg:hidden">{dashboardTitle}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            <button
              type="button"
              onClick={toggleLanguage}
              title={tr('Switch to Bahasa Indonesia', 'Ubah ke Bahasa Inggris')}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 transition hover:border-brand-300 hover:text-brand-700 touch-manipulation"
            >
              <Globe className="h-3.5 w-3.5 text-brand-600" />
              <span>{lang.toUpperCase()}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={syncing}
              title={syncedLabel ? tr(`Last synced ${syncedLabel}`, `Terakhir sinkron ${syncedLabel}`) : tr('Sync latest data', 'Sinkronkan data terbaru')}
              aria-label={tr('Sync latest data', 'Sinkronkan data terbaru')}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 transition hover:border-brand-300 hover:text-brand-700 disabled:opacity-60 touch-manipulation"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin text-brand-600' : ''}`} />
              <span className="hidden md:inline">
                {syncing ? tr('Syncing...', 'Sinkronisasi...') : syncedLabel ? tr(`Synced ${syncedLabel}`, `Sinkron ${syncedLabel}`) : 'Refresh'}
              </span>
            </button>
            <div className="hidden text-right sm:block">
              <p className="max-w-[160px] truncate text-sm font-semibold text-slate-900">{user?.name}</p>
              <p className="text-xs text-slate-500">{user && roleLabel(user.role)}</p>
            </div>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-700 text-xs font-bold text-white sm:h-9 sm:w-9">
              {user && initials(user.name)}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="hidden rounded-xl p-2 text-slate-500 hover:bg-slate-100 sm:block"
              aria-label={tr('Sign out', 'Keluar')}
            >
              <LogOut className="h-5 w-5" />
            </button>
          </div>
        </header>

        <ServiceDegradedBanner />

        <main className={`min-w-0 p-3.5 sm:p-6 lg:p-8 ${config.bottomNav ? 'pb-24 lg:pb-8' : 'pb-10 lg:pb-8'}`}>
          {!hydrated ? (
            <DashboardSkeleton />
          ) : (
            <PageTransition>
              <Outlet />
            </PageTransition>
          )}
        </main>
      </div>

      {config.bottomNav && (
        <nav
          className="fixed inset-x-0 bottom-0 z-30 grid border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden"
          style={{
            gridTemplateColumns: `repeat(${config.items.filter((i) => !i.logout).length}, minmax(0,1fr))`,
            paddingBottom: 'env(safe-area-inset-bottom)',
          }}
          aria-label={tr('Bottom navigation', 'Navigasi bawah')}
        >
          {config.items.filter((i) => !i.logout).map((item) => {
            const Icon = item.icon;
            const itemLabel = tr(item.label, item.labelId);
            return (
              <NavLink
                key={item.to}
                to={item.to!}
                className={({ isActive }) =>
                  `flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold touch-manipulation ${
                    isActive ? 'text-brand-700' : 'text-slate-500'
                  }`
                }
              >
                <Icon className="h-5 w-5" />
                <span className="max-w-full truncate px-1">{itemLabel.split(' ')[0]}</span>
              </NavLink>
            );
          })}
        </nav>
      )}
    </div>
  );
}
