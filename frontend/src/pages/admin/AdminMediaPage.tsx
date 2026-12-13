import { useState } from 'react';
import { Image as ImageIcon, Pencil, Plus, Trash2 } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../lib/i18n';
import type { StorefrontAsset, StorefrontSection } from '../../types';
import { Badge, Button, Field, Input, PageHeader, Select, Switch, Tabs } from '../../components/ui/primitives';
import { Modal } from '../../components/ui/Modal';
import { ImageUploadField } from '../../components/ui/ImageUploadField';

interface FormState {
  id?: string;
  section: StorefrontSection;
  title: string;
  subtitle: string;
  imageUrl: string;
  mobileUrl: string;
  linkUrl: string;
  sortOrder: number;
  active: boolean;
}

const EMPTY_FORM = (section: StorefrontSection): FormState => ({
  section,
  title: '',
  subtitle: '',
  imageUrl: '',
  mobileUrl: '',
  linkUrl: '/explore',
  sortOrder: 10,
  active: true,
});

export default function AdminMediaPage() {
  const { tr } = useI18n();
  const items = useAppStore((s) => s.storefront.items);
  const createAsset = useAppStore((s) => s.createStorefrontAsset);
  const updateAsset = useAppStore((s) => s.updateStorefrontAsset);
  const toggleAsset = useAppStore((s) => s.toggleStorefrontAsset);
  const deleteAsset = useAppStore((s) => s.deleteStorefrontAsset);

  const sections: { value: StorefrontSection; label: string }[] = [
    { value: 'promo_banner', label: tr('Promo Banners', 'Banner Promo') },
    { value: 'screen_movie', label: 'Farnovix Screen' },
    { value: 'featured_city', label: tr('Explore Cities', 'Jelajahi Kota') },
    { value: 'payment_method', label: tr('Payment Logos', 'Logo Pembayaran') },
    { value: 'creator_insight', label: tr('Creator Insights', 'Artikel Creator') },
    { value: 'creator_testimonial', label: tr('Creator Testimonials', 'Testimoni Creator') },
  ];

  const [tab, setTab] = useState<StorefrontSection>('promo_banner');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM('promo_banner'));

  const filtered = items.filter((i) => i.section === tab).sort((a, b) => a.sortOrder - b.sortOrder);

  const openCreate = () => {
    setForm(EMPTY_FORM(tab));
    setModalOpen(true);
  };

  const openEdit = (asset: StorefrontAsset) => {
    setForm({
      id: asset.id,
      section: asset.section,
      title: asset.title,
      subtitle: asset.subtitle,
      imageUrl: asset.imageUrl,
      mobileUrl: asset.mobileUrl ?? '',
      linkUrl: asset.linkUrl,
      sortOrder: asset.sortOrder,
      active: asset.active,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const imageRequired = form.section !== 'creator_testimonial';
    if (!form.title.trim() || (imageRequired && !form.imageUrl.trim())) return;
    setSaving(true);
    try {
      const payload = {
        section: form.section,
        title: form.title.trim(),
        subtitle: form.subtitle.trim(),
        imageUrl: form.imageUrl.trim(),
        mobileUrl: form.mobileUrl.trim() || undefined,
        linkUrl: form.linkUrl.trim() || '/explore',
        sortOrder: Number(form.sortOrder) || 0,
        active: form.active,
      };
      const res = form.id ? await updateAsset(form.id, payload) : await createAsset(payload);
      if (res) setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={tr('Media & Storefront', 'Media & Storefront')}
        description={tr(
          'Manage all dynamic storefront assets (Promo Banners, Farnovix Screen, Explore Cities, & Payment Logos) directly from PostgreSQL event_db.',
          'Kelola seluruh gambar dinamis (Banner Promo, Farnovix Screen, Jelajahi Kota, & Logo Pembayaran) langsung dari PostgreSQL event_db.',
        )}
        actions={
          <Button size="sm" icon={Plus} className="!h-8 !px-3 !text-xs sm:!h-9 sm:!px-3.5 sm:!text-[13px]" onClick={openCreate}>
            {tr('Add Media', 'Tambah Media')}
          </Button>
        }
      />

      <div className="mb-5">
        <Tabs<StorefrontSection> value={tab} onChange={setTab} items={sections} />
      </div>

      {filtered.length === 0 ? (
        <div className="card p-10 text-center text-sm text-slate-500">
          {tr('No media assets in this section yet. Click', 'Belum ada gambar pada kategori ini. Klik')}{' '}
          <strong>{tr('Add Media', 'Tambah Media')}</strong> {tr('to create one.', 'untuk menambahkan.')}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((item) => (
            <div key={item.id} className="card flex flex-col overflow-hidden">
              <div className="relative flex h-40 items-center justify-center bg-slate-100 p-2">
                {item.imageUrl ? (
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    className={`max-h-full max-w-full rounded-lg ${
                      item.section === 'payment_method' || item.section === 'featured_city'
                        ? 'object-contain'
                        : 'h-full w-full object-cover'
                    }`}
                  />
                ) : (
                  <ImageIcon className="h-8 w-8 text-slate-400" />
                )}
                <span className="absolute left-3 top-3">
                  <Badge tone={item.active ? 'brand' : 'slate'}>#{item.sortOrder}</Badge>
                </span>
              </div>

              <div className="flex flex-1 flex-col justify-between p-4">
                <div>
                  <h3 className="font-bold text-slate-900">{item.title}</h3>
                  {item.subtitle && <p className="text-xs text-slate-500">Sub / Query: {item.subtitle}</p>}
                  <p className="mt-1 truncate font-mono text-[11px] text-slate-400" title={item.imageUrl}>
                    {item.imageUrl}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <div className="flex items-center gap-2">
                    <Switch checked={item.active} onChange={() => void toggleAsset(item.id)} />
                    <span className="text-xs text-slate-500">{item.active ? tr('Active', 'Aktif') : tr('Inactive', 'Nonaktif')}</span>
                  </div>
                  <div className="flex gap-1.5">
                    <Button variant="outline" size="sm" icon={Pencil} onClick={() => openEdit(item)}>
                      {tr('Edit', 'Edit')}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={Trash2}
                      onClick={() => void deleteAsset(item.id)}
                      aria-label={tr('Delete media', 'Hapus media')}
                    />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={form.id ? tr('Edit Storefront Media', 'Edit Media Storefront') : tr('Add Storefront Media', 'Tambah Media Storefront')} size="lg">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={tr('Storefront Section', 'Bagian Storefront')}>
              <Select
                value={form.section}
                onChange={(e) => setForm((f) => ({ ...f, section: e.target.value as StorefrontSection }))}
              >
                {sections.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={tr('Sort Order', 'Urutan Tampil (Sort Order)')}>
              <Input
                type="number"
                value={form.sortOrder}
                onChange={(e) => setForm((f) => ({ ...f, sortOrder: Number(e.target.value) }))}
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={tr('Title / Name', 'Judul / Nama')}>
              <Input
                required
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder={tr('e.g. Year-End Flash Sale', 'Contoh: Pesta Diskon Akhir Tahun')}
              />
            </Field>
            <Field label={tr('Subtitle / City Query (optional)', 'Subtitle / Query Kota (opsional)')}>
              <Input
                value={form.subtitle}
                onChange={(e) => setForm((f) => ({ ...f, subtitle: e.target.value }))}
                placeholder={tr('e.g. Jakarta', 'Contoh: Jakarta')}
              />
            </Field>
          </div>

          <Field label={tr('Primary Image (Desktop / Poster / Logo)', 'Gambar Utama (Desktop / Poster / Logo)')}>
            <ImageUploadField
              value={form.imageUrl}
              onChange={(url) => setForm((f) => ({ ...f, imageUrl: url }))}
              placeholder={tr('https://... or upload an image file', 'https://... atau unggah file gambar')}
            />
          </Field>

          {form.section === 'promo_banner' && (
            <Field label={tr('Mobile Image (optional)', 'Gambar Mobile (opsional)')}>
              <ImageUploadField
                value={form.mobileUrl}
                onChange={(url) => setForm((f) => ({ ...f, mobileUrl: url }))}
                placeholder={tr('https://... or upload a mobile banner', 'https://... atau unggah file banner mobile')}
              />
            </Field>
          )}

          <Field label={tr('Target Link', 'Link Tujuan')}>
            <Input
              value={form.linkUrl}
              onChange={(e) => setForm((f) => ({ ...f, linkUrl: e.target.value }))}
              placeholder="/explore"
            />
          </Field>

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
