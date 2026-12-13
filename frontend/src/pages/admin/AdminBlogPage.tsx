import { useEffect, useState } from 'react';
import { BookOpen, Eye, Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { useAppStore } from '../../store/useAppStore';
import type { BlogPost } from '../../types';
import { formatNumber } from '../../utils';
import { Badge, Button, Field, Input, PageHeader, Select, Switch, Textarea } from '../../components/ui/primitives';
import { Modal } from '../../components/ui/Modal';
import { ImageUploadField } from '../../components/ui/ImageUploadField';

interface BlogFormState {
  id?: string;
  title: string;
  titleId: string;
  excerpt: string;
  excerptId: string;
  content: string;
  contentId: string;
  category: string;
  coverImage: string;
  authorName: string;
  authorRole: string;
  readMinutes: number;
  featured: boolean;
  published: boolean;
}

const EMPTY_FORM: BlogFormState = {
  title: '',
  titleId: '',
  excerpt: '',
  excerptId: '',
  content: '',
  contentId: '',
  category: 'Tips',
  coverImage: '',
  authorName: 'Farnovix Editorial',
  authorRole: 'Editorial Team',
  readMinutes: 1,
  featured: false,
  published: true,
};

function computeReadMinutes(title: string, excerpt: string, content: string): number {
  const words = `${title} ${excerpt} ${content}`.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 180));
}

export default function AdminBlogPage() {
  const { tr, formatDate } = useI18n();
  const notify = useAppStore((s) => s.notify);
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<BlogFormState>(EMPTY_FORM);

  const loadPosts = async () => {
    setLoading(true);
    try {
      const list = await api.blog.list({ includeDrafts: true });
      setPosts(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPosts();
  }, []);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (p: BlogPost) => {
    setForm({
      id: p.id,
      title: p.title,
      titleId: p.titleId,
      excerpt: p.excerpt,
      excerptId: p.excerptId,
      content: p.content,
      contentId: p.contentId,
      category: p.category,
      coverImage: p.coverImage,
      authorName: p.authorName,
      authorRole: p.authorRole,
      readMinutes: p.readMinutes,
      featured: p.featured,
      published: p.published,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        titleId: form.titleId.trim() || form.title.trim(),
        excerpt: form.excerpt.trim(),
        excerptId: form.excerptId.trim() || form.excerpt.trim(),
        content: form.content.trim(),
        contentId: form.contentId.trim() || form.content.trim(),
        category: form.category,
        coverImage: form.coverImage.trim(),
        authorName: form.authorName.trim() || 'Farnovix Editorial',
        authorRole: form.authorRole.trim() || 'Editorial Team',
        readMinutes: computeReadMinutes(form.title, form.excerpt, form.content || form.contentId),
        featured: form.featured,
        published: form.published,
      };
      if (form.id) {
        await api.blog.update(form.id, payload);
        notify('success', tr('Blog article updated.', 'Artikel blog diperbarui.'));
      } else {
        await api.blog.create(payload);
        notify('success', tr('Blog article published to PostgreSQL.', 'Artikel blog disimpan ke PostgreSQL.'));
      }
      setModalOpen(false);
      await loadPosts();
    } catch {
      notify('error', tr('Failed to save article.', 'Gagal menyimpan artikel.'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (id: string) => {
    try {
      const res = await api.blog.toggle(id);
      setPosts((prev) => prev.map((p) => (p.id === id ? { ...p, published: res.published } : p)));
    } catch {
      notify('error', tr('Failed to toggle article status.', 'Gagal mengubah status artikel.'));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.blog.remove(id);
      setPosts((prev) => prev.filter((p) => p.id !== id));
      notify('info', tr('Blog article deleted.', 'Artikel blog dihapus.'));
    } catch {
      notify('error', tr('Failed to delete article.', 'Gagal menghapus artikel.'));
    }
  };

  return (
    <div>
      <PageHeader
        title={tr('Blog Management', 'Kelola Blog')}
        description={tr(
          'Create, edit, and publish bilingual blog articles directly in PostgreSQL event_db.blog_posts.',
          'Buat, edit, dan publikasikan artikel blog bilingual langsung dari PostgreSQL event_db.blog_posts.',
        )}
        actions={
          <Button size="sm" icon={Plus} className="!h-8 !px-3 !text-xs sm:!h-9 sm:!px-3.5 sm:!text-[13px]" onClick={openCreate}>
            {tr('New Article', 'Artikel Baru')}
          </Button>
        }
      />

      {loading ? (
        <div className="card p-8 text-center text-sm text-slate-500">{tr('Loading articles...', 'Memuat artikel...')}</div>
      ) : posts.length === 0 ? (
        <div className="card p-10 text-center text-sm text-slate-500">
          {tr('No blog posts yet. Click New Article to publish one.', 'Belum ada artikel blog. Klik Artikel Baru untuk membuat.')}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5 sm:gap-4 xl:grid-cols-3">
          {posts.map((p) => (
            <div key={p.id} className="card flex flex-col justify-between overflow-hidden">
              <div>
                <div className="relative aspect-[16/10] bg-slate-100 sm:aspect-[16/9]">
                  {p.coverImage ? (
                    <img src={p.coverImage} alt={p.title} className="h-full w-full object-cover" />
                  ) : (
                    <div className="grid h-full w-full place-items-center text-slate-400">
                      <BookOpen className="h-6 w-6 sm:h-8 sm:w-8" />
                    </div>
                  )}
                  <div className="absolute left-2 top-2 flex flex-wrap gap-1 sm:left-3 sm:top-3 sm:gap-1.5">
                    <Badge tone="blue" className="!px-1.5 !py-0.5 !text-[10px] sm:!px-2 sm:!text-[11px]">{p.category}</Badge>
                    {p.featured && (
                      <Badge tone="amber" className="hidden sm:inline-flex">
                        Featured
                      </Badge>
                    )}
                  </div>
                </div>
                <div className="p-2.5 sm:p-4">
                  <div className="flex items-center justify-between gap-1 text-[10px] text-slate-400 sm:gap-2 sm:text-xs">
                    <span className="truncate">{formatDate(p.publishedAt.slice(0, 10))}</span>
                    <span className="inline-flex shrink-0 items-center gap-0.5 sm:gap-1">
                      <Eye className="h-3 w-3 sm:h-3.5 sm:w-3.5" /> {formatNumber(p.views)}
                    </span>
                  </div>
                  <h3 className="mt-1 line-clamp-2 text-xs font-bold leading-snug text-slate-900 sm:mt-1.5 sm:text-sm">
                    {p.title}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-[11px] text-slate-500 sm:text-xs">{p.excerpt}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-100 px-2.5 py-2 sm:flex-nowrap sm:gap-2 sm:px-4 sm:py-3">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <Switch checked={p.published} onChange={() => void handleToggle(p.id)} />
                  <span className="hidden text-xs font-medium text-slate-600 sm:inline">
                    {p.published ? tr('Published', 'Terbit') : 'Draft'}
                  </span>
                </div>
                <div className="flex items-center gap-1 sm:gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    icon={Pencil}
                    className="!h-7 !px-2 !text-[11px] sm:!h-8 sm:!px-3 sm:!text-xs"
                    onClick={() => openEdit(p)}
                  >
                    {tr('Edit', 'Edit')}
                  </Button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(p.id)}
                    aria-label={tr('Delete', 'Hapus')}
                    className="grid h-7 w-7 place-items-center rounded-lg border border-rose-200 text-rose-600 transition hover:bg-rose-50 sm:h-8 sm:w-8"
                  >
                    <Trash2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? tr('Edit Blog Article', 'Edit Artikel Blog') : tr('Create Blog Article', 'Buat Artikel Blog')}
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={tr('Title (English)', 'Judul (English)')}>
              <Input required value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
            </Field>
            <Field label={tr('Title (Indonesian)', 'Judul (Indonesia)')}>
              <Input value={form.titleId} onChange={(e) => setForm((f) => ({ ...f, titleId: e.target.value }))} />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={tr('Category', 'Kategori')}>
              <Select value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>
                <option value="Tips">Tips</option>
                <option value="Guide">Guide</option>
                <option value="Insight">Insight</option>
                <option value="Creator Story">Creator Story</option>
                <option value="Event News">Event News</option>
              </Select>
            </Field>
            <Field label={tr('Author', 'Penulis')}>
              <Input value={form.authorName} onChange={(e) => setForm((f) => ({ ...f, authorName: e.target.value }))} />
            </Field>
            <Field label={tr('Estimated Read Time (auto)', 'Estimasi Waktu Baca (otomatis)')}>
              <Input
                readOnly
                value={`${computeReadMinutes(form.title, form.excerpt, form.content || form.contentId)} ${tr('min read', 'menit baca')}`}
                className="bg-slate-50 text-slate-600"
              />
            </Field>
          </div>

          <Field label={tr('Cover Image', 'Gambar Sampul')}>
            <ImageUploadField
              value={form.coverImage}
              onChange={(url) => setForm((f) => ({ ...f, coverImage: url }))}
              placeholder="https://.../cover.jpg"
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={tr('Excerpt (English)', 'Ringkasan (English)')}>
              <Textarea value={form.excerpt} onChange={(e) => setForm((f) => ({ ...f, excerpt: e.target.value }))} />
            </Field>
            <Field label={tr('Excerpt (Indonesian)', 'Ringkasan (Indonesia)')}>
              <Textarea value={form.excerptId} onChange={(e) => setForm((f) => ({ ...f, excerptId: e.target.value }))} />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={tr('Article Content (English)', 'Isi Artikel (English)')}>
              <Textarea className="min-h-[140px]" value={form.content} onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))} />
            </Field>
            <Field label={tr('Article Content (Indonesian)', 'Isi Artikel (Indonesia)')}>
              <Textarea className="min-h-[140px]" value={form.contentId} onChange={(e) => setForm((f) => ({ ...f, contentId: e.target.value }))} />
            </Field>
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <Switch checked={form.featured} onChange={(v) => setForm((f) => ({ ...f, featured: v }))} />
              {tr('Featured Story', 'Artikel Pilihan')}
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <Switch checked={form.published} onChange={(v) => setForm((f) => ({ ...f, published: v }))} />
              {tr('Published', 'Publikasikan')}
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              {tr('Cancel', 'Batal')}
            </Button>
            <Button type="submit" loading={saving}>
              {tr('Save to Database', 'Simpan ke Database')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
