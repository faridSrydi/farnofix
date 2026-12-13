import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check, CheckCircle2, ChevronDown, ChevronRight, Compass, Film, HelpCircle, Languages, LayoutDashboard, LayoutGrid, LogOut, Menu, Search, Sparkles, Star, Ticket, TrendingUp, UserRound, X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { categoryLabelByLang } from '../../lib/i18n';
import { dashboardPath, initials, ROLE_LABEL, totalQuota, remainingQuota } from '../../utils';
import { Logo } from '../common/Logo';
import { CategoryArtwork } from '../common/CategoryIcons';

/** Header putih ala loket.com: logo, Kategori, search dengan dropdown Banyak Dicari & Event Populer (100% dinamis dari PostgreSQL), kerja sama, bahasa, dan akun. */
export function Navbar() {
  const user = useAppStore((s) => s.user);
  const events = useAppStore((s) => s.events);
  const categories = useAppStore((s) => s.categories);
  const trendingSearches = useAppStore((s) => s.trendingSearches);
  const refreshTrendingSearches = useAppStore((s) => s.refreshTrendingSearches);
  const trackSearch = useAppStore((s) => s.trackSearch);
  const lang = useAppStore((s) => s.lang);
  const setLang = useAppStore((s) => s.setLang);
  const logout = useAppStore((s) => s.logout);
  const notify = useAppStore((s) => s.notify);
  const navigate = useNavigate();
  const location = useLocation();

  const [menuOpen, setMenuOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileSearch, setMobileSearch] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [mobileLangOpen, setMobileLangOpen] = useState(false);
  const [popularLoading, setPopularLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [hintIdx, setHintIdx] = useState(0);

  const menuRef = useRef<HTMLDivElement>(null);
  const langRef = useRef<HTMLDivElement>(null);
  const catBtnRef = useRef<HTMLButtonElement>(null);
  const catPanelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);

  const activeCategories = useMemo(
    () => categories.filter((c) => c.active !== false),
    [categories],
  );

  const isEn = lang === 'en';

  // Dynamic placeholder hints derived from live PostgreSQL event cities & active categories
  const hints = useMemo(() => {
    const uniqueCities = Array.from(
      new Set(events.filter((e) => e.status !== 'draft' && e.city).map((e) => e.city)),
    ).slice(0, 3);
    const cityHints = uniqueCities.map((city) => (isEn ? `in ${city}` : `di ${city}`));
    const catHints = activeCategories
      .slice(0, 3)
      .map((c) => categoryLabelByLang(c.id, c.label, lang).toLowerCase());
    const combined = [...cityHints, ...catHints];
    return combined.length > 0 ? combined : [isEn ? 'near you' : 'terdekat'];
  }, [events, activeCategories, isEn, lang]);

  // Dynamic "Most Searched" chips directly from PostgreSQL `event_db.search_queries`
  const trendingTerms = useMemo(() => {
    if (trendingSearches.length > 0) {
      return trendingSearches.map((t) => t.query);
    }
    return events
      .filter((e) => e.status !== 'draft')
      .slice(0, 7)
      .map((e) => e.title);
  }, [trendingSearches, events]);

  const popularEvents = useMemo(() => {
    return [...events]
      .filter((e) => e.status === 'published' || e.status === 'ongoing')
      .sort((a, b) => {
        const qa = totalQuota(a);
        const qb = totalQuota(b);
        const ra = qa ? 1 - remainingQuota(a) / qa : 0;
        const rb = qb ? 1 - remainingQuota(b) / qb : 0;
        return rb - ra;
      })
      .slice(0, 4);
  }, [events]);

  const matchingEvents = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return events
      .filter((e) => e.status !== 'draft')
      .filter((e) =>
        `${e.title} ${e.city} ${e.venue} ${e.category}`.toLowerCase().includes(q),
      )
      .slice(0, 5);
  }, [events, query]);

  useEffect(() => {
    const t = window.setInterval(() => setHintIdx((i) => (i + 1) % hints.length), 3200);
    return () => window.clearInterval(t);
  }, [hints.length]);

  useEffect(() => {
    setMenuOpen(false);
    setLangOpen(false);
    setCatOpen(false);
    setSearchOpen(false);
    setMobileSearch(false);
    setMobileMenu(false);
    setMobileLangOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuRef.current && !menuRef.current.contains(target)) setMenuOpen(false);
      if (langRef.current && !langRef.current.contains(target)) setLangOpen(false);
      if (searchRef.current && !searchRef.current.contains(target)) setSearchOpen(false);
      if (
        catBtnRef.current &&
        !catBtnRef.current.contains(target) &&
        catPanelRef.current &&
        !catPanelRef.current.contains(target)
      ) {
        setCatOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setLangOpen(false);
        setCatOpen(false);
        setSearchOpen(false);
        setMobileSearch(false);
        setMobileMenu(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    if (!mobileSearch) return;
    const raf = window.requestAnimationFrame(() => {
      mobileSearchInputRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [mobileSearch]);

  useEffect(() => {
    const locked = mobileSearch || mobileMenu;
    document.body.style.overflow = locked ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileSearch, mobileMenu]);

  useEffect(() => {
    if (!searchOpen && !mobileSearch) {
      setPopularLoading(false);
      return;
    }
    setPopularLoading(true);
    void refreshTrendingSearches();
    const timer = window.setTimeout(() => setPopularLoading(false), 460);
    return () => window.clearTimeout(timer);
  }, [searchOpen, mobileSearch, refreshTrendingSearches]);

  const chooseLang = (next: 'id' | 'en') => {
    setLang(next);
    setLangOpen(false);
    notify('info', next === 'id' ? 'Bahasa diubah ke Bahasa Indonesia.' : 'Language switched to English.');
  };

  const runSearch = (term: string) => {
    const cleaned = term.trim();
    if (cleaned.length >= 2) {
      trackSearch(cleaned);
    }
    navigate(`/explore?q=${encodeURIComponent(cleaned)}`);
    setSearchOpen(false);
    setMobileSearch(false);
    setQuery('');
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    runSearch(query);
  };

  const handleLogout = () => {
    logout();
    setMenuOpen(false);
    navigate('/');
    notify('info', isEn ? 'You have been signed out.' : 'Anda telah keluar dari akun.');
  };

  const searchDropdownContent = (
    <div>
      {query.trim() ? (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            {isEn ? 'Search Results' : 'Hasil Pencarian'}
          </p>
          {matchingEvents.length > 0 ? (
            <div className="mt-3 space-y-2.5">
              {matchingEvents.map((e) => (
                <Link
                  key={e.id}
                  to={`/event/${e.slug}`}
                  onClick={() => {
                    setSearchOpen(false);
                    setMobileSearch(false);
                  }}
                  className="group flex items-center gap-3.5 rounded-xl p-1.5 transition hover:bg-slate-50"
                >
                  <div
                    className="h-[52px] w-[108px] shrink-0 overflow-hidden rounded-lg"
                    style={{ background: `linear-gradient(135deg, ${e.posterFrom}, ${e.posterTo})` }}
                  >
                    {e.posterImage && (
                      <img src={e.posterImage} alt={e.title} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-1 text-sm font-bold text-slate-900 transition-colors group-hover:text-brand-600">{e.title}</p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">{e.venue}, {e.city}</p>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <p className="py-4 text-sm text-slate-500">
              {isEn ? `No events matching "${query.trim()}".` : `Tidak ada event untuk "${query.trim()}".`}
            </p>
          )}
          <button
            type="button"
            onClick={() => runSearch(query)}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-brand-50 py-2.5 text-xs font-semibold text-brand-700 transition hover:bg-brand-100"
          >
            <Search className="h-3.5 w-3.5" />
            {isEn ? `See all results for "${query.trim()}"` : `Lihat semua hasil untuk "${query.trim()}"`}
          </button>
        </div>
      ) : (
        <>
          <div>
            <p className="text-[15px] font-bold text-slate-900">
              {isEn ? 'Most Searched' : 'Banyak Dicari'}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {trendingTerms.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => runSearch(term)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#F0F5FF] px-3.5 py-1.5 text-[13px] font-medium text-slate-700 transition hover:bg-brand-100/80 hover:text-brand-700"
                >
                  <TrendingUp className="h-3.5 w-3.5 shrink-0 text-brand-600" />
                  <span>{term}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 rounded-xl border border-slate-200/85 p-4">
            <p className="text-[15px] font-bold text-slate-900">
              {isEn ? 'Popular Events' : 'Event Populer'}
            </p>
            <div className="mt-3 space-y-2.5">
              {popularLoading || popularEvents.length === 0 ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="flex items-center gap-3.5 rounded-xl p-1" aria-hidden="true">
                    <div className="skeleton h-[52px] w-[112px] shrink-0 rounded-lg" />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="skeleton h-4 w-3/4 rounded-md" />
                      <div className="skeleton h-3 w-1/3 rounded-md" />
                    </div>
                  </div>
                ))
              ) : (
                <motion.div
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, ease: 'easeOut' }}
                  className="space-y-2.5"
                >
                  {popularEvents.map((e) => (
                    <Link
                      key={e.id}
                      to={`/event/${e.slug}`}
                      onClick={() => {
                        setSearchOpen(false);
                        setMobileSearch(false);
                      }}
                      className="group flex items-center gap-3.5 rounded-xl p-1 transition hover:bg-slate-50"
                    >
                      <div
                        className="h-[52px] w-[112px] shrink-0 overflow-hidden rounded-lg"
                        style={{ background: `linear-gradient(135deg, ${e.posterFrom}, ${e.posterTo})` }}
                      >
                        {e.posterImage && (
                          <img src={e.posterImage} alt={e.title} loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-1 text-sm font-bold text-slate-900 transition-colors group-hover:text-brand-600">
                          {e.title}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-slate-500">{e.city}</p>
                      </div>
                    </Link>
                  ))}
                </motion.div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );

  return (
    <>
      <AnimatePresence>
        {(searchOpen || catOpen) && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => {
              setSearchOpen(false);
              setCatOpen(false);
            }}
            className="fixed inset-x-0 bottom-0 top-[68px] z-30 hidden bg-slate-950/35 backdrop-blur-[1px] md:block"
          />
        )}
      </AnimatePresence>

      <header className="sticky top-0 z-[45] border-b border-black/[0.08] bg-white">
        <div className="mx-auto flex h-16 w-full max-w-[1320px] items-center gap-4 px-4 md:h-[68px] md:gap-6 md:px-8">
          <Logo />

          <button
            ref={catBtnRef}
            type="button"
            aria-expanded={catOpen}
            aria-haspopup="true"
            onClick={() => {
              setSearchOpen(false);
              setLangOpen(false);
              setMenuOpen(false);
              setCatOpen((v) => !v);
            }}
            className={`hidden shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-[15px] font-medium transition md:flex ${
              catOpen
                ? 'bg-[#EEF4FF] text-brand-700'
                : 'text-ink-900 hover:bg-ink-50'
            }`}
          >
            <LayoutGrid className="h-[18px] w-[18px]" />
            {isEn ? 'Categories' : 'Kategori'}
          </button>

          {/* Search bar desktop: abu lembut + ikon gelap saat diam, putih + tombol biru saat fokus */}
          <div ref={searchRef} className="relative hidden min-w-0 flex-1 md:block">
            <form onSubmit={submit} role="search">
              <div
                className={`relative flex h-11 items-center overflow-hidden rounded-xl border transition-colors ${
                  searchOpen
                    ? 'border-slate-300 bg-white'
                    : 'border-transparent bg-[#F4F6FA] hover:bg-[#EDF1F7]'
                }`}
              >
                <div className="relative flex min-w-0 flex-1 items-center pl-4 pr-2">
                  {!query && (
                    <span className="pointer-events-none absolute inset-y-0 left-4 right-2 flex items-center gap-1 overflow-hidden text-[14px] text-slate-400">
                      <span className="shrink-0">{isEn ? 'Search events' : 'Cari event'}</span>
                      <span className="relative inline-block h-5 min-w-0 flex-1 overflow-hidden">
                        <AnimatePresence initial={false} mode="sync">
                          <motion.span
                            key={`${lang}-${hintIdx}`}
                            initial={{ y: '100%', opacity: 0 }}
                            animate={{ y: '0%', opacity: 1 }}
                            exit={{ y: '-100%', opacity: 0 }}
                            transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                            className="absolute inset-x-0 top-0 truncate font-semibold leading-5 text-[#1E2952]"
                          >
                            {hints[hintIdx]}
                          </motion.span>
                        </AnimatePresence>
                      </span>
                    </span>
                  )}
                  <input
                    value={query}
                    onFocus={() => {
                      setCatOpen(false);
                      setSearchOpen(true);
                    }}
                    onChange={(e) => setQuery(e.target.value)}
                    aria-label={isEn ? 'Search events' : 'Cari event'}
                    className="relative z-10 w-full bg-transparent text-[14px] text-ink-900 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="Hapus pencarian"
                      className="relative z-10 ml-1 rounded-full p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  aria-label="Cari"
                  className={`flex h-full w-11 shrink-0 items-center justify-center transition-colors ${
                    searchOpen
                      ? 'bg-brand-600 text-white hover:bg-brand-700'
                      : 'bg-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Search className="h-[18px] w-[18px]" />
                </button>
              </div>
            </form>

            <AnimatePresence>
              {searchOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.99 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.99 }}
                  transition={{ duration: 0.16 }}
                  className="absolute left-0 right-0 top-[calc(100%+10px)] z-50 max-h-[calc(100vh-110px)] overflow-y-auto rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xl"
                >
                  {searchDropdownContent}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="ml-auto flex items-center gap-1 md:ml-0 md:gap-3">
            {/* Tombol mobile: hanya ikon search & hamburger agar header bersih */}
            <button
              type="button"
              onClick={() => {
                setMobileMenu(false);
                setMobileSearch((v) => !v);
              }}
              aria-label="Cari"
              className="grid h-10 w-10 place-items-center rounded-full text-slate-700 transition hover:bg-slate-100 md:hidden"
            >
              {mobileSearch ? <X className="h-5 w-5" /> : <Search className="h-5 w-5" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileSearch(false);
                setMobileMenu((v) => !v);
              }}
              aria-label={mobileMenu ? 'Tutup menu' : 'Buka menu'}
              aria-expanded={mobileMenu}
              className="grid h-10 w-10 place-items-center rounded-full text-slate-700 transition hover:bg-slate-100 md:hidden"
            >
              {mobileMenu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>

            <Link
              to="/creator"
              className="hidden items-center gap-2 px-2 py-2 text-[15px] font-medium text-ink-900 transition hover:text-brand-700 lg:flex"
            >
              <UserRound className="h-[18px] w-[18px]" />
              {isEn ? 'Partner with us' : 'Kerja sama dengan kami'}
            </Link>

            <div ref={langRef} className="relative hidden md:block">
              <button
                type="button"
                onClick={() => setLangOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={langOpen}
                aria-label={isEn ? 'Select language' : 'Pilih bahasa'}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-[15px] font-medium text-ink-900 transition hover:bg-ink-50"
              >
                <FlagIcon lang={lang} />
                <span>{lang.toUpperCase()}</span>
                <ChevronDown className={`h-4 w-4 text-ink-500 transition-transform duration-200 ${langOpen ? 'rotate-180' : ''}`} />
              </button>
              <AnimatePresence>
                {langOpen && (
                  <motion.div
                    role="menu"
                    initial={{ opacity: 0, y: -6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.98 }}
                    transition={{ duration: 0.16 }}
                    className="absolute right-0 mt-2 w-52 rounded-xl border border-black/[0.08] bg-white p-1.5 shadow-lift"
                  >
                    {([
                      { code: 'en', label: 'English' },
                      { code: 'id', label: 'Bahasa Indonesia' },
                    ] as const).map((item) => {
                      const active = lang === item.code;
                      return (
                        <button
                          key={item.code}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          onClick={() => chooseLang(item.code)}
                          className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm transition ${
                            active ? 'bg-brand-50 font-semibold text-brand-700' : 'font-medium text-ink-900 hover:bg-ink-50'
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <FlagIcon lang={item.code} />
                            <span>{item.label}</span>
                          </span>
                          {active && <Check className="h-4 w-4 text-brand-600" />}
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {!user ? (
              <Link
                to="/login"
                className="hidden h-9 items-center gap-1.5 rounded-full bg-brand-600 px-4 text-[13.5px] font-medium text-white transition hover:bg-brand-700 active:scale-[0.98] md:inline-flex"
              >
                <UserRound className="h-3.5 w-3.5" />
                {isEn ? 'Sign in' : 'Masuk'}
              </Link>
            ) : (
              <div ref={menuRef} className="relative hidden md:block">
                <button
                  onClick={() => setMenuOpen((v) => !v)}
                  aria-expanded={menuOpen}
                  className="inline-flex h-9 items-center gap-2 rounded-full bg-ink-900 pl-1.5 pr-3 text-[13.5px] font-medium text-white transition hover:bg-ink-700"
                >
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-white text-[11px] font-semibold text-ink-900">
                    {initials(user.name)}
                  </span>
                  <span className="hidden sm:inline">{isEn ? 'Account' : 'Akun'}</span>
                  <ChevronDown className={`h-3.5 w-3.5 transition ${menuOpen ? 'rotate-180' : ''}`} />
                </button>
                <AnimatePresence>
                  {menuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.16 }}
                      className="absolute right-0 mt-2 w-60 rounded-xl border border-black/[0.08] bg-white p-2 shadow-lift"
                    >
                      <div className="px-3 pb-3 pt-2">
                        <p className="text-sm font-semibold text-ink-900">{user.name}</p>
                        <p className="text-xs text-ink-500">{ROLE_LABEL[user.role]}</p>
                      </div>
                      <Link to={dashboardPath(user.role)} className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-ink-700 hover:bg-ink-50">
                        <LayoutDashboard className="h-4 w-4" /> Dashboard
                      </Link>
                      <Link to="/my-ticket" className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-ink-700 hover:bg-ink-50">
                        <Ticket className="h-4 w-4" /> My Ticket
                      </Link>
                      <button onClick={handleLogout} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-rose-600 hover:bg-rose-50">
                        <LogOut className="h-4 w-4" /> {isEn ? 'Sign out' : 'Keluar'}
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
          </div>
        </div>

      </header>

      {/* Mega-dropdown Kategori Event ala loket.com (dinamis dari event_db.categories) */}
      <AnimatePresence>
        {catOpen && (
          <div className="pointer-events-none fixed inset-x-0 top-[68px] z-40 hidden px-4 md:block md:px-8">
            <motion.div
              ref={catPanelRef}
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              role="dialog"
              aria-label={isEn ? 'Event Categories' : 'Kategori Event'}
              className="pointer-events-auto mx-auto max-h-[calc(100vh-88px)] w-full max-w-[1240px] overflow-y-auto rounded-b-2xl border-x border-b border-slate-200/90 bg-white px-7 py-7 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-4">
                <h2 className="text-[18px] font-bold tracking-tight text-slate-900">
                  {isEn ? 'Event Categories' : 'Kategori Event'}
                </h2>
                <Link
                  to="/categories"
                  onClick={() => setCatOpen(false)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 transition hover:text-brand-700"
                >
                  {isEn ? 'View all categories' : 'Lihat semua kategori'}
                  <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-3 lg:grid-cols-4">
                {activeCategories.map((c) => (
                  <Link
                    key={c.id}
                    to={`/explore?category=${encodeURIComponent(c.id)}`}
                    onClick={() => setCatOpen(false)}
                    className="group flex items-center gap-3.5 rounded-xl p-2 transition hover:bg-[#F4F7FF]"
                  >
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F0F5FF] transition-transform duration-200 group-hover:scale-105 group-hover:bg-brand-100/80">
                      <CategoryArtwork id={c.id} className="h-8 w-8" />
                    </span>
                    <span className="truncate text-[14px] font-medium text-slate-800 transition-colors group-hover:text-brand-700">
                      {categoryLabelByLang(c.id, c.label, lang)}
                    </span>
                  </Link>
                ))}
              </div>

              <div className="mt-7 border-t border-slate-100 pt-6">
                <h3 className="text-[17px] font-bold tracking-tight text-slate-900">
                  {isEn ? 'Apps & Services' : 'Aplikasi & Layanan'}
                </h3>
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <Link
                    to="/explore"
                    onClick={() => setCatOpen(false)}
                    className="group flex items-center gap-3.5 rounded-2xl bg-[#EFF6FF] p-4 transition hover:bg-[#DBEAFE]/70"
                  >
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white text-brand-600 shadow-sm transition group-hover:scale-105">
                      <Compass className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900">Farnovix Explore</p>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {isEn ? 'Discover concerts & festivals' : 'Jelajahi konser, festival & event seru'}
                      </p>
                    </div>
                  </Link>

                  <Link
                    to="/explore?category=teater"
                    onClick={() => setCatOpen(false)}
                    className="group flex items-center gap-3.5 rounded-2xl bg-[#FEFCE8] p-4 transition hover:bg-[#FEF08A]/50"
                  >
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white text-amber-600 shadow-sm transition group-hover:scale-105">
                      <Film className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900">Farnovix Screen</p>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {isEn ? 'Latest cinema & stage shows' : 'Tontonan layar lebar & pertunjukan'}
                      </p>
                    </div>
                  </Link>

                  <Link
                    to="/creator"
                    onClick={() => setCatOpen(false)}
                    className="group flex items-center gap-3.5 rounded-2xl bg-[#FFF7ED] p-4 transition hover:bg-[#FFEDD5]/80"
                  >
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white text-orange-600 shadow-sm transition group-hover:scale-105">
                      <Sparkles className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900">Farnovix Creator</p>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {isEn ? 'Create events & sell tickets' : 'Buat event & jual tiketmu sekarang'}
                      </p>
                    </div>
                  </Link>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Overlay search mobile: latar belakang blur + kunci scroll halaman (terkunci rapi di bawah header) */}
      <AnimatePresence>
        {mobileSearch && (
          <motion.div
            key="mobile-search-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="fixed inset-x-0 bottom-0 top-16 z-40 overflow-hidden md:hidden"
          >
            <div
              onClick={() => setMobileSearch(false)}
              className="absolute inset-0 touch-none bg-slate-950/45 backdrop-blur-sm"
            />
            <div
              role="dialog"
              aria-label={isEn ? 'Search events' : 'Cari event'}
              className="relative z-10 max-h-[calc(100dvh-64px)] overflow-y-auto overscroll-contain rounded-b-2xl border-t border-black/[0.06] bg-white p-4 shadow-2xl"
            >
              <form onSubmit={submit} role="search" className="mb-4">
                <div className="relative flex h-11 items-center overflow-hidden rounded-xl bg-[#F4F6FA]">
                  <div className="relative flex min-w-0 flex-1 items-center">
                    {!query && (
                      <span className="pointer-events-none absolute inset-y-0 left-3.5 right-2 flex items-center gap-1 overflow-hidden text-[15px] text-slate-400">
                        <span className="shrink-0">{isEn ? 'Search events' : 'Cari event'}</span>
                        <span className="relative inline-block h-5 min-w-0 flex-1 overflow-hidden">
                          <AnimatePresence initial={false} mode="sync">
                            <motion.span
                              key={`m-${lang}-${hintIdx}`}
                              initial={{ y: '100%', opacity: 0 }}
                              animate={{ y: '0%', opacity: 1 }}
                              exit={{ y: '-100%', opacity: 0 }}
                              transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                              className="absolute inset-x-0 top-0 truncate font-semibold leading-5 text-[#1E2952]"
                            >
                              {hints[hintIdx]}
                            </motion.span>
                          </AnimatePresence>
                        </span>
                      </span>
                    )}
                    <input
                      ref={mobileSearchInputRef}
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      aria-label={isEn ? 'Search events' : 'Cari event'}
                      className="relative z-10 min-w-0 flex-1 bg-transparent px-3.5 text-[16px] text-ink-900 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                    />
                  </div>
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="Hapus pencarian"
                      className="rounded-full p-1 text-slate-400 hover:text-slate-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="submit"
                    aria-label="Cari"
                    className="flex h-full w-11 shrink-0 items-center justify-center text-slate-700 hover:text-slate-900"
                  >
                    <Search className="h-4 w-4" />
                  </button>
                </div>
              </form>
              {searchDropdownContent}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Menu hamburger mobile ala loket.com */}
      <AnimatePresence>
        {mobileMenu && (
          <div className="fixed inset-x-0 bottom-0 top-16 z-40 md:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setMobileMenu(false)}
              className="absolute inset-0 touch-none bg-slate-950/45 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, y: -8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.18 }}
              role="dialog"
              aria-label="Menu navigasi"
              className="absolute right-3 top-2 w-[74%] max-w-[295px] rounded-2xl bg-white p-4 shadow-2xl"
            >
              {!user ? (
                <div className="space-y-2.5">
                  <Link
                    to="/register"
                    onClick={() => setMobileMenu(false)}
                    className="flex h-11 w-full items-center justify-center rounded-xl bg-[#EFF6FF] text-sm font-semibold text-brand-600 transition hover:bg-brand-100"
                  >
                    {isEn ? 'Sign up' : 'Daftar'}
                  </Link>
                  <Link
                    to="/login"
                    onClick={() => setMobileMenu(false)}
                    className="flex h-11 w-full items-center justify-center rounded-xl bg-brand-600 text-sm font-semibold text-white transition hover:bg-brand-700"
                  >
                    {isEn ? 'Sign in' : 'Masuk'}
                  </Link>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-600 text-xs font-bold text-white">
                      {initials(user.name)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">{user.name}</p>
                      <p className="text-xs text-slate-500">{ROLE_LABEL[user.role]}</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      to={dashboardPath(user.role)}
                      onClick={() => setMobileMenu(false)}
                      className="flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#EFF6FF] text-xs font-semibold text-brand-700"
                    >
                      <LayoutDashboard className="h-3.5 w-3.5" /> Dashboard
                    </Link>
                    <Link
                      to="/my-ticket"
                      onClick={() => setMobileMenu(false)}
                      className="flex h-9 items-center justify-center gap-1.5 rounded-lg bg-slate-100 text-xs font-semibold text-slate-700"
                    >
                      <Ticket className="h-3.5 w-3.5" /> My Ticket
                    </Link>
                  </div>
                </div>
              )}

              <div className="my-3.5 border-t border-slate-100" />

              <nav className="space-y-1 text-sm text-[#1E2952]">
                <Link
                  to="/creator"
                  onClick={() => setMobileMenu(false)}
                  className="flex items-center justify-between rounded-xl px-2 py-2.5 font-medium transition hover:bg-slate-50"
                >
                  <span className="flex items-center gap-3">
                    <Star className="h-[18px] w-[18px] text-[#1E2952]" />
                    <span>{isEn ? 'Partner with us' : 'Kerjasama dengan Kami'}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-slate-300" />
                </Link>

                <div>
                  <button
                    type="button"
                    onClick={() => setMobileLangOpen((v) => !v)}
                    className="flex w-full items-center justify-between rounded-xl px-2 py-2.5 font-medium transition hover:bg-slate-50"
                  >
                    <span className="flex items-center gap-3">
                      <Languages className="h-[18px] w-[18px] text-[#1E2952]" />
                      <span>{isEn ? 'Language' : 'Bahasa'}</span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      <FlagIcon lang={lang} />
                      <ChevronRight className={`h-4 w-4 text-slate-300 transition-transform ${mobileLangOpen ? 'rotate-90' : ''}`} />
                    </span>
                  </button>
                  {mobileLangOpen && (
                    <div className="mb-1 ml-8 mr-1 space-y-1 rounded-xl bg-slate-50 p-1.5">
                      {([
                        { code: 'en', label: 'English' },
                        { code: 'id', label: 'Bahasa Indonesia' },
                      ] as const).map((item) => {
                        const active = lang === item.code;
                        return (
                          <button
                            key={item.code}
                            type="button"
                            onClick={() => {
                              chooseLang(item.code);
                              setMobileLangOpen(false);
                            }}
                            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs transition ${
                              active ? 'bg-white font-semibold text-brand-700 shadow-sm' : 'font-medium text-slate-600'
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              <FlagIcon lang={item.code} />
                              <span>{item.label}</span>
                            </span>
                            {active && <Check className="h-3.5 w-3.5 text-brand-600" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <Link
                  to="/help"
                  onClick={() => setMobileMenu(false)}
                  className="flex items-center justify-between rounded-xl px-2 py-2.5 font-medium transition hover:bg-slate-50"
                >
                  <span className="flex items-center gap-3">
                    <HelpCircle className="h-[18px] w-[18px] text-[#1E2952]" />
                    <span>{isEn ? 'Help Center' : 'Pusat Bantuan'}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-slate-300" />
                </Link>

                <Link
                  to="/categories"
                  onClick={() => setMobileMenu(false)}
                  className="flex items-center justify-between rounded-xl px-2 py-2.5 font-medium transition hover:bg-slate-50"
                >
                  <span className="flex items-center gap-3">
                    <CheckCircle2 className="h-[18px] w-[18px] text-[#1E2952]" />
                    <span>{isEn ? 'Explore Categories' : 'Kategori Event'}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-slate-300" />
                </Link>

                {user && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenu(false);
                      handleLogout();
                    }}
                    className="mt-1 flex w-full items-center gap-3 rounded-xl px-2 py-2.5 font-medium text-rose-600 transition hover:bg-rose-50"
                  >
                    <LogOut className="h-[18px] w-[18px]" />
                    <span>{isEn ? 'Sign out' : 'Keluar'}</span>
                  </button>
                )}
              </nav>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

/** Ikon bendera bulat berwarna untuk pilihan bahasa ID (Indonesia) dan EN (Inggris). */
function FlagIcon({ lang }: { lang: 'id' | 'en' }) {
  if (lang === 'id') {
    return (
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0 rounded-full ring-1 ring-black/15" aria-hidden="true">
        <rect width="24" height="12" fill="#DC2626" />
        <rect y="12" width="24" height="12" fill="#FFFFFF" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0 rounded-full ring-1 ring-black/15" aria-hidden="true">
      <rect width="24" height="24" fill="#1D4ED8" />
      <path d="M0 0L24 24M24 0L0 24" stroke="#FFFFFF" strokeWidth="4.2" />
      <path d="M0 0L24 24M24 0L0 24" stroke="#DC2626" strokeWidth="2" />
      <path d="M12 0V24M0 12H24" stroke="#FFFFFF" strokeWidth="6.5" />
      <path d="M12 0V24M0 12H24" stroke="#DC2626" strokeWidth="3.6" />
    </svg>
  );
}
