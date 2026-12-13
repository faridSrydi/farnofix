import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft, ArrowRight, BookOpen, CalendarDays, Check, Clock, Copy, Eye, Search, Sparkles, X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { useAppStore } from '../../store/useAppStore';
import type { BlogPost } from '../../types';
import { formatNumber } from '../../utils';
import { AnimatedDetailIcon } from '../../components/home/AnimatedSectionIcon';
import { Button, EmptyState } from '../../components/ui/primitives';
import { SkeletonBox } from '../../components/ui/Skeleton';

function pickLang(en: string, id: string, isEn: boolean) {
  return isEn ? en : id || en;
}

/** Hitung waktu baca secara dinamis dari jumlah kata aktual (180 kata/menit, minimal 1 menit). */
function estimateReadMinutes(title: string, excerpt: string, content: string): number {
  const words = `${title} ${excerpt} ${content}`
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 180));
}

/** Format waktu publikasi secara dinamis dari timestamp PostgreSQL `publishedAt`. */
function formatPublishedRelative(iso: string, isEn: boolean, formatDate: (d: string) => string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return formatDate(iso.slice(0, 10));
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 60) return isEn ? 'Just now' : 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return isEn ? `${diffMin}m ago` : `${diffMin} mnt lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return isEn ? `${diffHour}h ago` : `${diffHour} jam lalu`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return isEn ? `${diffDay}d ago` : `${diffDay} hari lalu`;
  return formatDate(iso.slice(0, 10));
}

/** Format tanggal & jam lengkap dari PostgreSQL `publishedAt` untuk halaman baca artikel. */
function formatPublishedDateTime(iso: string, isEn: boolean, formatDate: (d: string) => string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return formatDate(iso.slice(0, 10));
  const datePart = formatDate(iso.slice(0, 10));
  const timePart = d.toLocaleTimeString(isEn ? 'en-US' : 'id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  });
  return `${datePart} • ${timePart} WIB`;
}

// Cegah React StrictMode double-fetch menambah counter `views` dua kali untuk 1 kunjungan.
const inflightBlogDetail = new Map<string, Promise<BlogPost>>();
function fetchBlogDetailOnce(slug: string): Promise<BlogPost> {
  const existing = inflightBlogDetail.get(slug);
  if (existing) return existing;
  const req = api.blog.getBySlug(slug).finally(() => {
    window.setTimeout(() => inflightBlogDetail.delete(slug), 1500);
  });
  inflightBlogDetail.set(slug, req);
  return req;
}

/* ============================================================================
   BLOG LIST PAGE (/blog) — 100% Dynamic from PostgreSQL event_db.blog_posts
============================================================================ */
export function BlogListPage() {
  const { isEn, tr, formatDate } = useI18n();
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('all');

  useEffect(() => {
    let active = true;
    setLoading(true);
    api.blog
      .list()
      .then((list) => {
        if (active) setPosts(list);
      })
      .catch(() => {
        if (active) setPosts([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const categories = useMemo(() => {
    const uniq = Array.from(new Set(posts.map((p) => p.category).filter(Boolean)));
    return ['all', ...uniq];
  }, [posts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return posts.filter((p) => {
      if (category !== 'all' && p.category.toLowerCase() !== category.toLowerCase()) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.titleId.toLowerCase().includes(q) ||
        p.excerpt.toLowerCase().includes(q) ||
        p.excerptId.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.authorName.toLowerCase().includes(q)
      );
    });
  }, [posts, category, search]);

  const featured = useMemo(() => {
    if (search.trim() || category !== 'all') return null;
    return filtered.find((p) => p.featured) ?? filtered[0] ?? null;
  }, [filtered, search, category]);

  const gridPosts = useMemo(() => {
    if (!featured) return filtered;
    return filtered.filter((p) => p.id !== featured.id);
  }, [filtered, featured]);

  return (
    <div className="overflow-x-clip bg-white pb-16">
      {/* ================= BLOG HERO HEADER ================= */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#0D1E4C] via-[#163685] to-[#1E4ED8] py-10 text-white sm:py-16 lg:py-20">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.45) 1px, transparent 1px)',
            backgroundSize: '26px 26px',
          }}
        />
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-sky-400/20 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-indigo-400/20 blur-3xl" />

        <div className="container-x relative text-center">
          <div className="mx-auto inline-flex items-center gap-2 rounded-full bg-white/12 px-3.5 py-1.5 text-xs font-semibold text-blue-100 ring-1 ring-white/20 backdrop-blur-sm sm:px-4">
            <Sparkles className="h-3.5 w-3.5 text-sky-300" />
            <span>{tr('Farnovix Blog & Editorial', 'Blog & Editorial Farnovix')}</span>
          </div>

          <h1 className="mx-auto mt-3.5 max-w-2xl text-2xl font-extrabold tracking-tight text-white sm:mt-4 sm:text-4xl lg:text-[42px]">
            {tr('Stories, Playbooks & Event Guides', 'Cerita, Panduan & Insight Dunia Event')}
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-blue-100/90 sm:mt-2.5 sm:text-base">
            {tr(
              'Practical tips for event creators, festival guides for fans, and platform updates straight from our team.',
              'Tips praktis untuk penyelenggara event, panduan festival untuk penonton, dan kabar terbaru dari tim Farnovix.',
            )}
          </p>

          {/* Live Search Bar */}
          <div className="mx-auto mt-5 max-w-xl sm:mt-7">
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-400 sm:left-4 sm:h-5 sm:w-5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr('Search articles, playbooks, or event tips...', 'Cari artikel, panduan creator, atau tips event...')}
                className="h-12 w-full rounded-2xl bg-white pl-10 pr-10 text-[16px] font-medium text-slate-900 shadow-xl ring-1 ring-white/20 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-300 sm:h-[52px] sm:pl-12 sm:pr-11 sm:text-sm"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label={tr('Clear search', 'Hapus pencarian')}
                  className="absolute right-3 grid h-7 w-7 place-items-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 sm:right-3.5"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Dynamic Category Pills from PostgreSQL */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5 sm:mt-5 sm:gap-2">
            {categories.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition sm:px-4 ${
                    active
                      ? 'bg-white text-[#11224E] shadow-sm'
                      : 'bg-white/12 text-white/95 ring-1 ring-white/15 hover:bg-white/22'
                  }`}
                >
                  {cat === 'all' ? tr('All Articles', 'Semua Artikel') : cat}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <div className="container-x mt-8 sm:mt-10">
        {loading ? (
          <div className="space-y-8">
            <SkeletonBox className="h-64 w-full rounded-3xl sm:h-72" />
            <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="space-y-2.5 overflow-hidden rounded-2xl border border-slate-200/80 p-3 sm:space-y-3 sm:p-4">
                  <SkeletonBox className="aspect-[16/10] w-full rounded-xl sm:aspect-[16/9]" />
                  <SkeletonBox className="h-3.5 w-20 rounded-full sm:h-4 sm:w-24" />
                  <SkeletonBox className="h-4 w-11/12 rounded-md sm:h-5" />
                  <SkeletonBox className="h-3.5 w-4/5 rounded-md sm:h-4" />
                </div>
              ))}
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            illustration="/icons/empty-events-farnovix.svg"
            illustrationAlt={tr('No articles found illustration', 'Ilustrasi artikel tidak ditemukan')}
            title={tr('No articles found', 'Artikel tidak ditemukan')}
            text={tr('Try another keyword or reset your category filter.', 'Coba kata kunci lain atau tampilkan semua kategori.')}
            action={
              <Button variant="outline" onClick={() => { setSearch(''); setCategory('all'); }}>
                {tr('Reset Filter', 'Reset Filter')}
              </Button>
            }
          />
        ) : (
          <>
            {/* Featured Story Card */}
            {featured && (() => {
              const featTitle = pickLang(featured.title, featured.titleId, isEn);
              const featExcerpt = pickLang(featured.excerpt, featured.excerptId, isEn);
              const featContent = pickLang(featured.content, featured.contentId, isEn);
              const featReadMins = estimateReadMinutes(featTitle, featExcerpt, featContent);
              return (
                <motion.div
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35 }}
                  className="mb-8 sm:mb-10"
                >
                  <Link
                    to={`/blog/${featured.slug}`}
                    className="group grid overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_14px_38px_-16px_rgba(15,23,42,0.14)] transition hover:border-brand-300 hover:shadow-xl sm:rounded-3xl lg:grid-cols-[1.15fr_1fr]"
                  >
                    <div className="relative aspect-[16/10] overflow-hidden bg-slate-900 lg:aspect-auto lg:min-h-[340px]">
                      {featured.coverImage && (
                        <img
                          src={featured.coverImage}
                          alt={featTitle}
                          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                        />
                      )}
                      <span className="absolute left-3 top-3 rounded-full bg-brand-600 px-3 py-1 text-[11px] font-bold text-white shadow-sm sm:left-4 sm:top-4 sm:text-xs">
                        {tr('Featured Story', 'Artikel Pilihan')} · {featured.category}
                      </span>
                    </div>

                    <div className="flex flex-col justify-between p-5 sm:p-8 lg:p-10">
                      <div>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-slate-400 sm:gap-x-3">
                          <span className="inline-flex items-center gap-1">
                            <CalendarDays className="h-3.5 w-3.5" />
                            {formatPublishedRelative(featured.publishedAt, isEn, formatDate)}
                          </span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" />
                            {featReadMins} {tr('min read', 'menit baca')}
                          </span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            <Eye className="h-3.5 w-3.5" />
                            {formatNumber(featured.views)} {tr('views', 'dibaca')}
                          </span>
                        </div>

                        <h2 className="mt-2.5 text-xl font-extrabold leading-snug tracking-tight text-slate-900 transition group-hover:text-brand-700 sm:mt-3 sm:text-3xl">
                          {featTitle}
                        </h2>
                        <p className="mt-2.5 text-xs leading-relaxed text-slate-600 sm:mt-3 sm:text-[15px]">
                          {featExcerpt}
                        </p>
                      </div>

                      <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 sm:mt-6 sm:pt-5">
                        <div>
                          <p className="text-xs font-bold text-slate-900 sm:text-sm">{featured.authorName}</p>
                          <p className="text-[11px] text-slate-500 sm:text-xs">{featured.authorRole}</p>
                        </div>
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-700 sm:text-sm">
                          {tr('Read article', 'Baca artikel')}
                          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                        </span>
                      </div>
                    </div>
                  </Link>
                </motion.div>
              );
            })()}

            {/* Latest Articles Heading */}
            <div className="mb-4 flex items-center justify-between gap-3 sm:mb-6">
              <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-slate-900 sm:gap-2.5 sm:text-2xl">
                <AnimatedDetailIcon name="description" className="h-5 w-5 sm:h-7 sm:w-7" />
                <span>
                  {category === 'all'
                    ? tr('Latest Articles', 'Artikel Terbaru')
                    : `${category} (${filtered.length})`}
                </span>
              </h2>
              <span className="text-xs font-medium text-slate-500">
                {filtered.length} {tr('articles', 'artikel')}
              </span>
            </div>

            {/* Responsive Article Grid: 2 kolom sejajar di mobile, 3 kolom di desktop */}
            <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3">
              {gridPosts.map((post, idx) => {
                const postTitle = pickLang(post.title, post.titleId, isEn);
                const postExcerpt = pickLang(post.excerpt, post.excerptId, isEn);
                const postContent = pickLang(post.content, post.contentId, isEn);
                const readMins = estimateReadMinutes(postTitle, postExcerpt, postContent);
                return (
                  <motion.article
                    key={post.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.28, delay: idx * 0.04 }}
                    className="min-w-0"
                  >
                    <Link
                      to={`/blog/${post.slug}`}
                      className="group flex h-full flex-col overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_6px_22px_-12px_rgba(15,23,42,0.1)] transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-1 hover:border-brand-300 hover:shadow-lg sm:rounded-2xl"
                    >
                      <div className="relative aspect-[16/10] overflow-hidden bg-slate-100 sm:aspect-[16/9]">
                        {post.coverImage && (
                          <img
                            src={post.coverImage}
                            alt={postTitle}
                            loading="lazy"
                            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                          />
                        )}
                        <span className="absolute left-2 top-2 rounded-md bg-white/95 px-2 py-0.5 text-[10px] font-bold text-[#11224E] shadow-sm backdrop-blur-sm sm:left-3 sm:top-3 sm:rounded-lg sm:px-2.5 sm:py-1 sm:text-[11px]">
                          {post.category}
                        </span>
                      </div>

                      <div className="flex flex-1 flex-col justify-between p-3 sm:p-5">
                        <div>
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] font-medium text-slate-400 sm:gap-x-2 sm:text-[11px]">
                            <span>{formatPublishedRelative(post.publishedAt, isEn, formatDate)}</span>
                            <span>•</span>
                            <span>{readMins} {tr('min', 'mnt')}</span>
                            <span>•</span>
                            <span className="inline-flex items-center gap-0.5 sm:gap-1">
                              <Eye className="h-3 w-3" /> {formatNumber(post.views)}
                            </span>
                          </div>
                          <h3 className="mt-1.5 line-clamp-2 text-[13px] font-extrabold leading-snug text-slate-900 transition group-hover:text-brand-700 sm:mt-2.5 sm:text-base">
                            {postTitle}
                          </h3>
                          <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-slate-500 sm:mt-2 sm:line-clamp-3 sm:text-sm">
                            {postExcerpt}
                          </p>
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-1.5 border-t border-slate-100 pt-2.5 text-[11px] sm:mt-5 sm:pt-3.5 sm:text-xs">
                          <span className="truncate font-semibold text-slate-700">{post.authorName}</span>
                          <span className="inline-flex shrink-0 items-center gap-0.5 font-bold text-brand-700 sm:gap-1">
                            {tr('Read', 'Baca')}
                            <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5 sm:h-3.5 sm:w-3.5" />
                          </span>
                        </div>
                      </div>
                    </Link>
                  </motion.article>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   BLOG ARTICLE READER (/blog/:slug) — Live DB Read + View Counter + Share
============================================================================ */
export function BlogDetailPage() {
  const { slug } = useParams();
  const { isEn, tr, formatDate } = useI18n();
  const notify = useAppStore((s) => s.notify);

  const [post, setPost] = useState<BlogPost | null>(null);
  const [related, setRelated] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    setLoading(true);
    Promise.all([fetchBlogDetailOnce(slug), api.blog.list()])
      .then(([detail, all]) => {
        if (!active) return;
        setPost(detail);
        setRelated(all.filter((p) => p.slug !== detail.slug).slice(0, 3));
      })
      .catch(() => {
        if (active) setPost(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="container-x py-12">
        <div className="mx-auto max-w-3xl space-y-5">
          <SkeletonBox className="h-4 w-32 rounded-md" />
          <SkeletonBox className="h-10 w-5/6 rounded-xl" />
          <SkeletonBox className="aspect-[16/9] w-full rounded-2xl" />
          <SkeletonBox className="h-4 w-full rounded-md" />
          <SkeletonBox className="h-4 w-11/12 rounded-md" />
          <SkeletonBox className="h-4 w-4/5 rounded-md" />
        </div>
      </div>
    );
  }

  if (!post) {
    return (
      <div className="container-x py-20">
        <EmptyState
          icon={BookOpen}
          title={tr('Article not found', 'Artikel tidak ditemukan')}
          text={tr('This article may have been unpublished or moved.', 'Artikel ini mungkin sudah dihapus atau belum dipublikasikan.')}
          action={<Link to="/blog"><Button variant="outline">{tr('Back to Blog', 'Kembali ke Blog')}</Button></Link>}
        />
      </div>
    );
  }

  const title = pickLang(post.title, post.titleId, isEn);
  const excerpt = pickLang(post.excerpt, post.excerptId, isEn);
  const body = pickLang(post.content, post.contentId, isEn);
  const readMins = estimateReadMinutes(title, excerpt, body);
  const paragraphs = body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

  const shareUrl = typeof window !== 'undefined' ? window.location.href : '';
  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedTitle = encodeURIComponent(title);

  const copyLink = () => {
    void navigator.clipboard?.writeText(shareUrl);
    setCopied(true);
    notify('info', tr('Article link copied.', 'Tautan artikel disalin.'));
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="bg-white pb-16">
      <article className="container-x pt-8 sm:pt-12">
        <div className="mx-auto max-w-3xl">
          <Link
            to="/blog"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-700 transition hover:underline sm:text-sm"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{tr('Back to all articles', 'Kembali ke semua artikel')}</span>
          </Link>

          <div className="mt-5 flex flex-wrap items-center gap-2.5 text-xs font-medium text-slate-500">
            <span className="rounded-full bg-brand-50 px-3 py-1 font-bold text-brand-700 ring-1 ring-brand-100">
              {post.category}
            </span>
            <span className="inline-flex items-center gap-1">
              <CalendarDays className="h-3.5 w-3.5" />
              {formatPublishedDateTime(post.publishedAt, isEn, formatDate)}
            </span>
            <span>•</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {readMins} {tr('min read', 'menit baca')}
            </span>
            <span>•</span>
            <span className="inline-flex items-center gap-1">
              <Eye className="h-3.5 w-3.5" />
              {formatNumber(post.views)} {tr('views', 'dibaca')}
            </span>
          </div>

          <h1 className="mt-4 text-2xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-4xl">
            {title}
          </h1>
          <p className="mt-3 text-base leading-relaxed text-slate-500 sm:text-lg">{excerpt}</p>

          {/* Author & Share Row */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-y border-slate-100 py-4">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-brand-600 text-xs font-bold text-white">
                {post.authorName.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()}
              </span>
              <div>
                <p className="text-sm font-bold text-slate-900">{post.authorName}</p>
                <p className="text-xs text-slate-500">{post.authorRole}</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={copyLink}
                aria-label={tr('Copy link', 'Salin tautan')}
                className="grid h-9 w-9 place-items-center rounded-full border border-slate-200 bg-white text-brand-600 transition hover:bg-brand-50"
              >
                {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
              </button>
              <a
                href={`https://wa.me/?text=${encodedTitle}%20${encodedUrl}`}
                target="_blank"
                rel="noreferrer"
                aria-label="Share on WhatsApp"
                className="grid h-9 w-9 place-items-center rounded-full bg-[#25D366] text-white transition hover:brightness-95"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                  <path d="M20.52 3.48A11.82 11.82 0 0012.06 0C5.5 0 .16 5.34.16 11.9c0 2.1.55 4.14 1.6 5.95L0 24l6.33-1.66a11.86 11.86 0 005.73 1.46h.01c6.56 0 11.9-5.34 11.9-11.9 0-3.18-1.24-6.17-3.45-8.42z" />
                </svg>
              </a>
              <a
                href={`https://twitter.com/intent/tweet?text=${encodedTitle}&url=${encodedUrl}`}
                target="_blank"
                rel="noreferrer"
                aria-label="Share on X"
                className="grid h-9 w-9 place-items-center rounded-full bg-slate-950 text-white transition hover:brightness-95"
              >
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden="true">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
              </a>
            </div>
          </div>

          {/* Cover Image */}
          {post.coverImage && (
            <div className="mt-7 overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-black/[0.06]">
              <img
                src={post.coverImage}
                alt={title}
                className="aspect-[16/9] w-full object-cover"
              />
            </div>
          )}

          {/* Body Content */}
          <div className="mt-8 space-y-5 text-[15px] leading-[1.85] text-slate-700 sm:text-base">
            {paragraphs.map((para, idx) => (
              <p key={idx} className="whitespace-pre-line">{para}</p>
            ))}
          </div>
        </div>
      </article>

      {/* Related Articles */}
      {related.length > 0 && (
        <section className="container-x mt-16 border-t border-slate-100 pt-10">
          <div className="mx-auto max-w-5xl">
            <div className="mb-6 flex items-center justify-between">
              <h2 className="text-xl font-extrabold text-slate-900">
                {tr('More from Farnovix Blog', 'Artikel Lainnya dari Farnovix')}
              </h2>
              <Link to="/blog" className="text-xs font-bold text-brand-700 hover:underline sm:text-sm">
                {tr('View all', 'Lihat semua')}
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5">
              {related.map((item) => {
                const relTitle = pickLang(item.title, item.titleId, isEn);
                const relExcerpt = pickLang(item.excerpt, item.excerptId, isEn);
                const relBody = pickLang(item.content, item.contentId, isEn);
                const relReadMins = estimateReadMinutes(relTitle, relExcerpt, relBody);
                return (
                  <Link
                    key={item.id}
                    to={`/blog/${item.slug}`}
                    className="group overflow-hidden rounded-xl border border-slate-200/80 bg-white transition hover:-translate-y-1 hover:border-brand-300 hover:shadow-md sm:rounded-2xl"
                  >
                    <div className="aspect-[16/10] overflow-hidden bg-slate-100 sm:aspect-[16/9]">
                      {item.coverImage && (
                        <img src={item.coverImage} alt={relTitle} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
                      )}
                    </div>
                    <div className="p-3 sm:p-4">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] font-medium text-slate-400 sm:text-[11px]">
                        <span className="font-bold text-brand-600">{item.category}</span>
                        <span>•</span>
                        <span>{relReadMins} {tr('min', 'mnt')}</span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-0.5">
                          <Eye className="h-3 w-3" /> {formatNumber(item.views)}
                        </span>
                      </div>
                      <h3 className="mt-1 line-clamp-2 text-[13px] font-extrabold leading-snug text-slate-900 group-hover:text-brand-700 sm:text-sm">
                        {relTitle}
                      </h3>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
