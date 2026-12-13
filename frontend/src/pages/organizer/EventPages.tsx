import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { motion, AnimatePresence } from 'framer-motion';
import { CalendarDays, Eye, MapPin, Pencil, Plus, Trash2, Ticket, Save, Send, Trash } from 'lucide-react';
import { useAppStore, useOrganizerId } from '../../store/useAppStore';
import { useI18n } from '../../lib/i18n';
import type { CategoryId, EventItem, EventStatus, TicketCategory } from '../../types';
import { formatNumber, slugify, totalSold, totalQuota } from '../../utils';
import { Badge, Button, EmptyState, Field, Input, PageHeader, Select, StatusBadge, Stepper, Switch, Tabs, Textarea } from '../../components/ui/primitives';
import { BottomSheet, Modal } from '../../components/ui/Modal';
import { ImageUploadField } from '../../components/ui/ImageUploadField';
import { EventPoster } from '../../components/common/EventPoster';
import { listContainer, listItem } from '../../components/ui/PageTransition';

/* ---------------- My Events ---------------- */

export function MyEvents() {
  const orgId = useOrganizerId();
  const allEvents = useAppStore((s) => s.events);
  const deleteEvent = useAppStore((s) => s.deleteEvent);
  const notify = useAppStore((s) => s.notify);
  const { tr, formatDate } = useI18n();
  const [tab, setTab] = useState<'all' | EventStatus>('all');
  const [toDelete, setToDelete] = useState<EventItem | null>(null);

  const mine = allEvents.filter((e) => e.organizerId === orgId);
  const count = (s: EventStatus) => mine.filter((e) => e.status === s).length;
  const list = tab === 'all' ? mine : mine.filter((e) => e.status === tab);

  return (
    <div>
      <PageHeader
        title={tr('My Events', 'Event Saya')}
        description={tr('Manage all events hosted by your organization.', 'Kelola semua event yang kamu selenggarakan.')}
        actions={
          <Link to="/organizer/create-event">
            <Button size="sm" icon={Plus} className="!h-8 !px-3 !text-xs sm:!h-9 sm:!px-3.5 sm:!text-[13px]">
              {tr('New Event', 'Event Baru')}
            </Button>
          </Link>
        }
      />
      <Tabs<'all' | EventStatus>
        value={tab}
        onChange={setTab}
        items={[
          { value: 'all', label: tr('All', 'Semua'), count: mine.length },
          { value: 'draft', label: 'Draft', count: count('draft') },
          { value: 'published', label: tr('Published', 'Dipublikasi'), count: count('published') },
          { value: 'ongoing', label: tr('Ongoing', 'Berlangsung'), count: count('ongoing') },
          { value: 'completed', label: tr('Completed', 'Selesai'), count: count('completed') },
        ]}
      />

      {list.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            icon={CalendarDays}
            illustration="/icons/empty-events-farnovix.svg"
            title={tr('No events yet', 'Belum ada event')}
            text={tr('Get started by creating your first event.', 'Mulai dengan membuat event pertamamu.')}
            action={
              <Link to="/organizer/create-event">
                <Button size="sm" icon={Plus} className="!h-8 !px-3 !text-xs sm:!h-9 sm:!px-3.5 sm:!text-[13px]">{tr('Create Event', 'Buat Event')}</Button>
              </Link>
            }
          />
        </div>
      ) : (
        <motion.div
          key={tab}
          variants={listContainer}
          initial="hidden"
          animate="show"
          className="mt-5 grid grid-cols-2 gap-3 sm:mt-6 sm:grid-cols-1 sm:gap-4"
        >
          {list.map((e) => {
            const sold = totalSold(e);
            const quota = totalQuota(e);
            return (
              <motion.div
                key={e.id}
                variants={listItem}
                className="card flex min-w-0 flex-col justify-between gap-2.5 p-2.5 sm:flex-row sm:items-center sm:gap-4 sm:p-5"
              >
                <div className="w-full shrink-0 sm:w-24">
                  <EventPoster event={e} className="aspect-[16/10] sm:aspect-[4/5]" />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1 sm:gap-2">
                    <StatusBadge value={e.status} />
                    <Badge tone="slate" className="!px-1.5 !py-0.5 !text-[10px] sm:!px-2.5 sm:!text-xs">
                      {e.tickets.length} {tr('tiers', 'tiket')}
                    </Badge>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-[13px] font-bold leading-snug text-slate-900 sm:mt-2 sm:line-clamp-none sm:text-lg">
                    {e.title}
                  </p>
                  <p className="mt-1 flex flex-col gap-0.5 text-[11px] text-slate-500 sm:flex-row sm:flex-wrap sm:gap-x-4 sm:gap-y-1 sm:text-sm">
                    <span className="flex items-center gap-1 truncate sm:gap-1.5">
                      <CalendarDays className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" />
                      <span className="truncate">{formatDate(e.startDate)}</span>
                    </span>
                    <span className="flex items-center gap-1 truncate sm:gap-1.5">
                      <MapPin className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" />
                      <span className="truncate">{e.city}</span>
                    </span>
                    <span className="font-medium text-slate-600 sm:font-normal sm:text-slate-500">
                      {formatNumber(sold)} / {formatNumber(quota)} {tr('sold', 'terjual')}
                    </span>
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-1.5 pt-0.5 sm:flex sm:flex-wrap sm:gap-2 sm:pt-0">
                  <Link
                    to={`/organizer/create-event?edit=${e.id}`}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 sm:gap-1.5 sm:px-3 sm:py-2 sm:text-sm"
                  >
                    <Pencil className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    <span>{tr('Edit', 'Edit')}</span>
                  </Link>
                  <Link
                    to={`/organizer/tickets?event=${e.id}`}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 sm:gap-1.5 sm:px-3 sm:py-2 sm:text-sm"
                  >
                    <Ticket className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    <span>{tr('Tickets', 'Tiket')}</span>
                  </Link>
                  <Link
                    to={`/event/${e.slug}`}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 sm:gap-1.5 sm:px-3 sm:py-2 sm:text-sm"
                  >
                    <Eye className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    <span>{tr('Preview', 'Preview')}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => setToDelete(e)}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-100 bg-rose-50/50 px-2 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 sm:gap-1.5 sm:border-transparent sm:bg-transparent sm:px-3 sm:py-2 sm:text-sm"
                  >
                    <Trash2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    <span>{tr('Delete', 'Hapus')}</span>
                  </button>
                </div>
              </motion.div>
            );
          })}
        </motion.div>
      )}

      <Modal
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        title={tr('Delete event?', 'Hapus event?')}
        footer={
          <>
            <Button variant="outline" onClick={() => setToDelete(null)}>{tr('Cancel', 'Batal')}</Button>
            <Button variant="danger" onClick={() => { if (toDelete) { deleteEvent(toDelete.id); notify('success', tr('Event deleted.', 'Event dihapus.')); } setToDelete(null); }}>
              {tr('Yes, delete', 'Ya, hapus')}
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          {tr('Event', 'Event')} <span className="font-semibold">{toDelete?.title}</span>{' '}
          {tr('will be permanently removed from your list. This action cannot be undone.', 'akan dihapus dari daftar. Tindakan ini tidak dapat dibatalkan.')}
        </p>
      </Modal>
    </div>
  );
}

/* ---------------- Create Event (multi-step) ---------------- */

const POSTER_PRESETS: [string, string][] = [
  ['#2563eb', '#1e3a8a'], ['#c2410c', '#f59e0b'], ['#4338ca', '#a78bfa'],
  ['#be185d', '#fb923c'], ['#15803d', '#eab308'], ['#0369a1', '#22c55e'],
];

type TicketForm = { id: string; sold: number; name: string; perks: string; price: number; quota: number; saleStart: string; saleEnd: string; active: boolean };
type GalleryFormItem = { url: string; caption: string };
type EventForm = {
  title: string; category: CategoryId | ''; posterPreset: number; posterName: string;
  posterImage: string; bannerImage: string; galleryImages: GalleryFormItem[];
  startDate: string; endDate: string; time: string; venue: string; address: string; city: string;
  description: string; terms: string; sponsors: string; featured: boolean; tickets: TicketForm[];
};

const STEP_FIELDS: string[][] = [
  ['title', 'category'], ['posterName'], ['startDate', 'endDate', 'time', 'venue', 'address', 'city'],
  ['description', 'terms'], ['tickets'], ['tickets'], [], [],
];

export function CreateEvent() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const orgId = useOrganizerId();
  const user = useAppStore((s) => s.user);
  const organizers = useAppStore((s) => s.organizers);
  const categories = useAppStore((s) => s.categories);
  const events = useAppStore((s) => s.events);
  const saveEvent = useAppStore((s) => s.saveEvent);
  const notify = useAppStore((s) => s.notify);
  const { tr, categoryLabel, formatDate, formatPrice } = useI18n();
  const activeOrgName = organizers.find((o) => o.id === orgId)?.name ?? user?.name ?? 'Organizer';
  const activeCategories = categories.filter((c) => c.active !== false);

  const STEPS = [
    tr('Basic Info', 'Info Dasar'),
    tr('Media', 'Media'),
    tr('Date & Venue', 'Tanggal & Lokasi'),
    tr('Description', 'Deskripsi'),
    tr('Ticket Tiers', 'Kategori Tiket'),
    tr('Pricing & Quota', 'Harga & Kuota'),
    tr('Settings', 'Pengaturan'),
    tr('Preview', 'Preview'),
  ];

  const editId = params.get('edit');
  const existing = editId ? events.find((e) => e.id === editId) : undefined;
  const [step, setStep] = useState(0);

  const { register, control, watch, setValue, getValues, trigger, formState: { errors } } = useForm<EventForm>({
    defaultValues: existing
        ? {
            title: existing.title, category: existing.category, posterPreset: Math.max(0, POSTER_PRESETS.findIndex(([a]) => a === existing.posterFrom)), posterName: '',
            posterImage: existing.posterImage ?? '', bannerImage: existing.bannerImage ?? '',
            galleryImages: existing.galleryImages ?? [],
            startDate: existing.startDate, endDate: existing.endDate, time: existing.time, venue: existing.venue, address: existing.address, city: existing.city,
            description: existing.description, terms: existing.terms.join('\n'), sponsors: existing.sponsors.join(', '), featured: existing.featured,
            tickets: existing.tickets.map((t) => ({ ...t, perks: t.perks.join('\n') })),
          }
        : {
            title: '', category: '', posterPreset: 0, posterName: '', posterImage: '', bannerImage: '',
            galleryImages: [],
            startDate: '', endDate: '', time: '', venue: '', address: '', city: '',
            description: '',
            terms: tr(
              'Purchased tickets are non-refundable unless the event is canceled.',
              'Tiket yang sudah dibeli tidak dapat dikembalikan kecuali event dibatalkan.',
            ),
            sponsors: '', featured: false,
            tickets: [{ id: '', sold: 0, name: tr('Regular', 'Reguler'), perks: '', price: 100000, quota: 100, saleStart: '2026-12-09', saleEnd: '2027-01-31', active: true }],
          },
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'tickets' });
  const { fields: galleryFields, append: appendGallery, remove: removeGallery } = useFieldArray({ control, name: 'galleryImages' });
  const v = watch();
  const preset = POSTER_PRESETS[Number(v.posterPreset) || 0];

  const previewEvent: EventItem = useMemo(() => ({
    id: 'preview', slug: 'preview', title: v.title || tr('Your event title', 'Judul event kamu'), category: (v.category || 'lainnya') as CategoryId,
    organizerId: orgId, startDate: v.startDate || '2027-01-01', endDate: v.endDate || v.startDate || '2027-01-01',
    time: v.time || '-', venue: v.venue || '-', address: v.address || '-', city: v.city || '-',
    description: v.description, posterFrom: preset[0], posterTo: preset[1], posterImage: v.posterImage.trim() || existing?.posterImage, bannerImage: v.bannerImage.trim() || existing?.bannerImage, status: 'draft', featured: v.featured, trending: false,
    tickets: (v.tickets ?? []).map((t, i) => ({ id: `p-${i}`, name: t.name, price: Number(t.price) || 0, quota: Number(t.quota) || 0, sold: 0, saleStart: t.saleStart, saleEnd: t.saleEnd, active: t.active, perks: [] })),
    terms: [], sponsors: [],
  }), [v, preset, orgId, existing?.posterImage, existing?.bannerImage, tr]);

  const next = async () => {
    const ok = await trigger(STEP_FIELDS[step] as never);
    if (ok) setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };

  const save = (status: EventStatus) => {
    const f = getValues();
    const id = existing?.id ?? `ev-${Date.now().toString(36)}`;
    const slug = existing?.slug ?? `${slugify(f.title)}-${id.slice(-5)}`;
    const p = POSTER_PRESETS[Number(f.posterPreset) || 0];
    const event: EventItem = {
      id, slug, title: f.title.trim(), category: f.category as CategoryId, organizerId: orgId,
      startDate: f.startDate, endDate: f.endDate || f.startDate, time: f.time, venue: f.venue, address: f.address, city: f.city,
      description: f.description, posterFrom: p[0], posterTo: p[1], posterImage: f.posterImage.trim() || existing?.posterImage, bannerImage: f.bannerImage.trim() || existing?.bannerImage, status, featured: f.featured, trending: existing?.trending ?? false,
      tickets: f.tickets.map((t, i): TicketCategory => ({
        id: t.id || `${id}-${i + 1}`, name: t.name, price: Number(t.price) || 0, quota: Number(t.quota) || 0,
        sold: Number(t.sold) || 0, saleStart: t.saleStart, saleEnd: t.saleEnd, active: t.active,
        perks: t.perks.split('\n').map((x) => x.trim()).filter(Boolean),
      })),
      terms: f.terms.split('\n').map((x) => x.trim()).filter(Boolean),
      sponsors: f.sponsors.split(',').map((x) => x.trim()).filter(Boolean),
      galleryImages: (f.galleryImages ?? [])
        .map((g) => ({ url: g.url.trim(), caption: g.caption.trim() }))
        .filter((g) => g.url.length > 0),
    };
    saveEvent(event);
    notify('success', status === 'published' ? tr('Event published successfully.', 'Event berhasil dipublikasikan.') : tr('Event draft saved.', 'Draft event tersimpan.'));
    navigate('/organizer/my-events');
  };

  let body: ReactNode = null;
  if (step === 0) body = (
    <div className="grid gap-5">
      <Field label={tr('Event name', 'Nama event')} error={errors.title?.message}>
        <Input hasError={!!errors.title} placeholder={tr('e.g. Jakarta Jazz Night 2027', 'Contoh: Jakarta Jazz Night 2027')} {...register('title', { required: tr('Event name is required', 'Nama event wajib diisi'), minLength: { value: 5, message: tr('Minimum 5 characters', 'Minimal 5 karakter') } })} />
      </Field>
      <Field label={tr('Category', 'Kategori')} error={errors.category?.message}>
        <Select hasError={!!errors.category} {...register('category', { required: tr('Please select a category', 'Pilih kategori') })}>
          <option value="">{tr('Select category...', 'Pilih kategori...')}</option>
          {activeCategories.map((c) => <option key={c.id} value={c.id}>{categoryLabel(c.id, c.label)}</option>)}
        </Select>
      </Field>
      <Field label={tr('Organizer', 'Penyelenggara')} hint={tr('Automatically filled from active account', 'Otomatis terisi dari akun aktif')}>
        <Input value={activeOrgName} disabled readOnly />
      </Field>
    </div>
  );
  if (step === 1) body = (
    <div className="grid gap-6">
      <div>
        <p className="label">{tr('Fallback poster gradient (when no image uploaded)', 'Warna fallback poster (jika tanpa gambar)')}</p>
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
          {POSTER_PRESETS.map(([a, b], i) => (
            <button key={i} type="button" onClick={() => setValue('posterPreset', i)} aria-label={tr(`Poster style ${i + 1}`, `Poster gaya ${i + 1}`)} className={`aspect-[4/5] rounded-xl transition ${Number(v.posterPreset) === i ? 'ring-2 ring-brand-600 ring-offset-2' : 'hover:scale-[1.03]'}`} style={{ background: `linear-gradient(145deg, ${a}, ${b})` }} />
          ))}
        </div>
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        <Field label={tr('Event Poster Image (4:5)', 'Gambar Poster Event (4:5)')} hint={tr('Upload a real file (PNG/JPG/WEBP) or paste a URL', 'Unggah file nyata (PNG/JPG/WEBP) atau tempel URL')}>
          <ImageUploadField
            value={v.posterImage ?? ''}
            onChange={(url) => setValue('posterImage', url)}
            placeholder="https://.../poster.jpg"
          />
        </Field>
        <Field label={tr('Event Banner Image (16:9)', 'Gambar Banner Event (16:9)')} hint={tr('Upload a real file (PNG/JPG/WEBP) or paste a URL', 'Unggah file nyata (PNG/JPG/WEBP) atau tempel URL')}>
          <ImageUploadField
            value={v.bannerImage ?? ''}
            onChange={(url) => setValue('bannerImage', url)}
            placeholder="https://.../banner.jpg"
          />
        </Field>
      </div>

      {/* Dynamic Event Gallery Photos (stored in PostgreSQL event_db.events.gallery_images) */}
      <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-bold text-slate-900">{tr('Event Gallery Photos', 'Foto Galeri Event')}</p>
            <p className="text-xs text-slate-500">
              {tr(
                'Upload extra stage, venue, or highlight photos displayed in the Gallery tab of this event.',
                'Unggah foto tambahan panggung, venue, atau highlight yang tampil di tab Galeri event ini.',
              )}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            icon={Plus}
            className="!h-8 !px-3 !text-xs sm:!h-9 sm:!px-3.5 sm:!text-[13px]"
            onClick={() => appendGallery({ url: '', caption: '' })}
          >
            {tr('Add Photo', 'Tambah Foto')}
          </Button>
        </div>

        {galleryFields.length > 0 && (
          <div className="mt-4 space-y-4">
            {galleryFields.map((gf, idx) => (
              <div key={gf.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-500">
                    {tr(`Gallery Photo #${idx + 1}`, `Foto Galeri #${idx + 1}`)}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeGallery(idx)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {tr('Remove', 'Hapus')}
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={tr('Photo Image', 'Gambar Foto')}>
                    <ImageUploadField
                      value={v.galleryImages?.[idx]?.url ?? ''}
                      onChange={(url) => setValue(`galleryImages.${idx}.url`, url)}
                      placeholder="https://.../gallery.jpg"
                    />
                  </Field>
                  <Field label={tr('Caption (optional)', 'Keterangan (opsional)')}>
                    <Input
                      placeholder={tr('e.g. Main Stage Setup', 'Contoh: Suasana Panggung Utama')}
                      {...register(`galleryImages.${idx}.caption`)}
                    />
                  </Field>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
  if (step === 2) body = (
    <div className="grid gap-5 sm:grid-cols-2">
      <Field label={tr('Start date', 'Tanggal mulai')} error={errors.startDate?.message}><Input type="date" hasError={!!errors.startDate} {...register('startDate', { required: tr('Start date is required', 'Tanggal mulai wajib diisi') })} /></Field>
      <Field label={tr('End date', 'Tanggal selesai')} error={errors.endDate?.message}><Input type="date" hasError={!!errors.endDate} {...register('endDate', { validate: (val) => !val || !v.startDate || val >= v.startDate || tr('Cannot be earlier than start date', 'Tidak boleh sebelum tanggal mulai') })} /></Field>
      <Field label={tr('Time', 'Waktu')} error={errors.time?.message} hint={tr('e.g. 19:00 - 23:00 WIB', 'Contoh: 19:00 - 23:00 WIB')}><Input hasError={!!errors.time} {...register('time', { required: tr('Time is required', 'Waktu wajib diisi') })} /></Field>
      <Field label={tr('Venue name', 'Nama venue')} error={errors.venue?.message}><Input hasError={!!errors.venue} {...register('venue', { required: tr('Venue is required', 'Venue wajib diisi') })} /></Field>
      <div className="sm:col-span-2"><Field label={tr('Full address', 'Alamat lengkap')} error={errors.address?.message}><Input hasError={!!errors.address} {...register('address', { required: tr('Address is required', 'Alamat wajib diisi') })} /></Field></div>
      <Field label={tr('City', 'Kota')} error={errors.city?.message}><Input hasError={!!errors.city} {...register('city', { required: tr('City is required', 'Kota wajib diisi') })} /></Field>
      <div className="flex items-end"><p className="flex items-center gap-2 text-xs text-slate-500"><MapPin className="h-4 w-4 shrink-0" /> {tr('Location pin is displayed on the public event page.', 'Lokasi venue ditampilkan di halaman publik event.')}</p></div>
    </div>
  );
  if (step === 3) body = (
    <div className="grid gap-5">
      <Field label={tr('Event description', 'Deskripsi event')} error={errors.description?.message} hint={tr('Minimum 30 characters. Describe what attendees will experience.', 'Minimal 30 karakter. Jelaskan apa yang akan dinikmati pengunjung.')}>
        <Textarea className="min-h-[160px]" hasError={!!errors.description} {...register('description', { required: tr('Description is required', 'Deskripsi wajib diisi'), minLength: { value: 30, message: tr('Minimum 30 characters', 'Minimal 30 karakter') } })} />
      </Field>
      <Field label={tr('Terms & conditions', 'Syarat dan ketentuan')} hint={tr('One item per line', 'Satu poin per baris')}><Textarea {...register('terms')} /></Field>
      <Field label={tr('Sponsors', 'Sponsor')} hint={tr('Separate with commas', 'Pisahkan dengan koma')}><Input {...register('sponsors')} /></Field>
    </div>
  );
  if (step === 4) body = (
    <div className="space-y-4">
      {fields.map((f, i) => (
        <div key={f.id} className="rounded-xl border border-slate-200 p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="font-semibold text-slate-800">{tr(`Ticket tier ${i + 1}`, `Kategori tiket ${i + 1}`)}</p>
            {fields.length > 1 && <button type="button" onClick={() => remove(i)} className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50" aria-label={tr('Remove tier', 'Hapus kategori')}><Trash className="h-4 w-4" /></button>}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={tr('Tier name', 'Nama kategori')} error={errors.tickets?.[i]?.name?.message}><Input hasError={!!errors.tickets?.[i]?.name} {...register(`tickets.${i}.name` as const, { required: tr('Tier name is required', 'Nama kategori wajib diisi') })} /></Field>
            <Field label={tr('Perks (one per line)', 'Benefit (satu per baris)')}><Textarea className="min-h-[44px]" {...register(`tickets.${i}.perks` as const)} /></Field>
          </div>
        </div>
      ))}
      <Button type="button" size="sm" variant="outline" icon={Plus} className="!h-8 !px-3 !text-xs sm:!h-9 sm:!px-3.5 sm:!text-[13px]" onClick={() => append({ id: '', sold: 0, name: '', perks: '', price: 0, quota: 50, saleStart: '2026-12-09', saleEnd: '2027-01-31', active: true })}>
        {tr('Add ticket tier', 'Tambah kategori')}
      </Button>
    </div>
  );
  if (step === 5) body = (
    <div className="space-y-4">
      {fields.map((f, i) => (
        <div key={f.id} className="grid gap-4 rounded-xl border border-slate-200 p-4 sm:grid-cols-4">
          <p className="col-span-full text-sm font-semibold text-slate-800">{getValues(`tickets.${i}.name`) || tr(`Tier ${i + 1}`, `Kategori ${i + 1}`)}</p>
          <Field label={tr('Price (Rp)', 'Harga (Rp)')} error={errors.tickets?.[i]?.price?.message}><Input type="number" min={0} hasError={!!errors.tickets?.[i]?.price} {...register(`tickets.${i}.price` as const, { valueAsNumber: true, min: { value: 0, message: tr('Cannot be negative', 'Tidak boleh negatif') } })} /></Field>
          <Field label={tr('Quota', 'Kuota')} error={errors.tickets?.[i]?.quota?.message}><Input type="number" min={1} hasError={!!errors.tickets?.[i]?.quota} {...register(`tickets.${i}.quota` as const, { valueAsNumber: true, min: { value: 1, message: tr('Minimum 1', 'Minimal 1') } })} /></Field>
          <Field label={tr('Sale starts', 'Penjualan mulai')}><Input type="date" {...register(`tickets.${i}.saleStart` as const)} /></Field>
          <Field label={tr('Sale ends', 'Penjualan berakhir')}><Input type="date" {...register(`tickets.${i}.saleEnd` as const)} /></Field>
        </div>
      ))}
    </div>
  );
  if (step === 6) body = (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-4">
        <div className="min-w-0">
          <p className="font-semibold text-slate-900">{tr('Feature on homepage', 'Tampilkan di beranda')}</p>
          <p className="text-sm text-slate-500">{tr('Your event will appear in the Featured Events curation.', 'Event akan masuk kurasi Event Pilihan.')}</p>
        </div>
        <Controller control={control} name="featured" render={({ field }) => <Switch checked={field.value} onChange={field.onChange} label={tr('Feature on homepage', 'Tampilkan di beranda')} />} />
      </div>
      <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
        {tr('Vouchers and check-in staff can be configured after publishing via Vouchers & Promo and Staff Management.', 'Voucher dan staff check-in dapat diatur setelah event dibuat dari menu Voucher & Promo serta Kelola Staff.')}
      </p>
    </div>
  );
  if (step === 7) body = (
    <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
      <div className="mx-auto w-full max-w-[260px]"><EventPoster event={previewEvent} /></div>
      <div className="min-w-0 space-y-4">
        <h3 className="text-xl font-semibold text-slate-900">{previewEvent.title}</h3>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-xl bg-slate-50 p-3"><dt className="text-slate-500">{tr('Date', 'Tanggal')}</dt><dd className="font-semibold">{v.startDate ? formatDate(v.startDate) : '-'}</dd></div>
          <div className="rounded-xl bg-slate-50 p-3"><dt className="text-slate-500">{tr('Venue', 'Lokasi')}</dt><dd className="font-semibold">{v.venue || '-'}, {v.city || '-'}</dd></div>
          <div className="rounded-xl bg-slate-50 p-3"><dt className="text-slate-500">{tr('Total quota', 'Total kuota')}</dt><dd className="font-semibold">{formatNumber(previewEvent.tickets.reduce((s, t) => s + t.quota, 0))} {tr('tickets', 'tiket')}</dd></div>
          <div className="rounded-xl bg-slate-50 p-3"><dt className="text-slate-500">{tr('Starts from', 'Mulai dari')}</dt><dd className="font-semibold">{formatPrice(Math.min(...previewEvent.tickets.map((t) => t.price), 0))}</dd></div>
        </dl>
        <p className="text-sm text-slate-600">{tr('Review all details before publishing. Drafts can be edited anytime from My Events.', 'Periksa kembali data sebelum mempublikasikan. Draft dapat diedit kapan saja dari Event Saya.')}</p>
      </div>
    </div>
  );

  return (
    <div className="min-w-0">
      <PageHeader
        title={existing ? tr('Edit Event', 'Edit Event') : tr('Create New Event', 'Buat Event Baru')}
        description={tr('Complete the form step by step. Your progress is preserved as you navigate.', 'Isi data secara bertahap. Progres tersimpan saat kamu berpindah langkah.')}
      />
      <div className="card mb-5 p-4 sm:mb-6 sm:p-5">
        <div className="sm:hidden">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-brand-700">{tr(`Step ${step + 1} of ${STEPS.length}`, `Langkah ${step + 1} dari ${STEPS.length}`)}</span>
            <span className="truncate font-semibold text-slate-900">{STEPS[step]}</span>
          </div>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-brand-600 transition-all duration-300"
              style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
            />
          </div>
        </div>
        <div className="hidden sm:block">
          <Stepper steps={STEPS} current={step} />
        </div>
      </div>
      <div className="card overflow-hidden p-4 sm:p-8">
        <AnimatePresence mode="wait">
          <motion.div key={step} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -14 }} transition={{ duration: 0.2 }}>
            <h2 className="mb-6 text-lg font-bold text-slate-900">{tr(`Step ${step + 1}: ${STEPS[step]}`, `Langkah ${step + 1}: ${STEPS[step]}`)}</h2>
            {body}
          </motion.div>
        </AnimatePresence>
        <div className="mt-8 flex flex-col-reverse gap-3 border-t border-slate-100 pt-6 sm:flex-row sm:justify-between">
          <Button variant="ghost" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>{tr('Back', 'Kembali')}</Button>
          {step < STEPS.length - 1 ? (
            <Button onClick={next}>{tr('Continue', 'Lanjut')}</Button>
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="outline" icon={Save} onClick={() => save('draft')}>{tr('Save Draft', 'Simpan Draft')}</Button>
              <Button icon={Send} onClick={() => save('published')}>{tr('Publish Event', 'Publish Event')}</Button>
            </div>
          )}
        </div>
      </div>
      {errors.tickets && <p className="mt-4 text-sm text-rose-600">{tr('Please complete ticket tier details before continuing.', 'Lengkapi data kategori tiket sebelum melanjutkan.')}</p>}
    </div>
  );
}

/* ---------------- Ticket Management ---------------- */

export function TicketManagement() {
  const orgId = useOrganizerId();
  const allEvents = useAppStore((s) => s.events);
  const upsertTicket = useAppStore((s) => s.upsertTicket);
  const notify = useAppStore((s) => s.notify);
  const { tr, formatDate, formatPrice } = useI18n();
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState<TicketCategory | 'new' | null>(null);

  const events = allEvents.filter((e) => e.organizerId === orgId);
  const event = events.find((e) => e.id === params.get('event')) ?? events[0];

  if (!event) {
    return (
      <EmptyState
        icon={Ticket}
        title={tr('No events yet', 'Belum ada event')}
        text={tr('Create an event first to manage its ticket tiers.', 'Buat event terlebih dahulu untuk mengelola tiket.')}
        action={
          <Link to="/organizer/create-event">
            <Button size="sm" icon={Plus} className="!h-8 !px-3 !text-xs sm:!h-9 sm:!px-3.5 sm:!text-[13px]">
              {tr('Create Event', 'Buat Event')}
            </Button>
          </Link>
        }
      />
    );
  }

  return (
    <div>
      <PageHeader
        title={tr('Ticket Management', 'Kelola Tiket')}
        description={tr('Configure pricing, quotas, sale windows, and active status for each event.', 'Atur harga, kuota, periode penjualan, dan status tiket setiap event.')}
        actions={
          <Button size="sm" icon={Plus} className="!h-8 !px-3 !text-xs sm:!h-9 sm:!px-3.5 sm:!text-[13px]" onClick={() => setEditing('new')}>
            {tr('Add Ticket Tier', 'Tambah kategori')}
          </Button>
        }
      />
      <div className="card mb-6 p-4">
        <label className="label" htmlFor="event-select">{tr('Select event', 'Pilih event')}</label>
        <Select id="event-select" value={event.id} onChange={(e) => setParams({ event: e.target.value })}>
          {events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
        </Select>
      </div>

      <div className="space-y-4">
        {event.tickets.map((t) => {
          const pct = t.quota ? Math.round((t.sold / t.quota) * 100) : 0;
          return (
            <div key={t.id} className="card flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-lg font-bold text-slate-900">{t.name}</p>
                  <Badge tone={t.active ? 'green' : 'slate'}>{t.active ? tr('Active', 'Aktif') : tr('Inactive', 'Nonaktif')}</Badge>
                </div>
                <p className="mt-1 text-sm text-slate-500">
                  {formatPrice(t.price)} · {tr('Quota', 'Kuota')} {formatNumber(t.quota)} · {tr('Sale', 'Periode')} {formatDate(t.saleStart, { day: 'numeric', month: 'short' })} – {formatDate(t.saleEnd)}
                </p>
                <div className="mt-3 flex items-center gap-3">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.min(pct, 100)}%` }} /></div>
                  <span className="whitespace-nowrap text-xs font-semibold text-slate-600">{formatNumber(t.sold)} {tr('sold', 'terjual')} ({pct}%)</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                <div className="flex items-center gap-2 text-sm">
                  <span className="text-slate-500">{tr('Active', 'Aktif')}</span>
                  <Switch
                    checked={t.active}
                    label={tr(`Toggle ${t.name}`, `Aktifkan ${t.name}`)}
                    onChange={(v) => {
                      upsertTicket(event.id, { ...t, active: v });
                      notify('info', v ? tr(`Tier ${t.name} activated.`, `Kategori ${t.name} diaktifkan.`) : tr(`Tier ${t.name} deactivated.`, `Kategori ${t.name} dinonaktifkan.`));
                    }}
                  />
                </div>
                <Button variant="outline" size="sm" icon={Pencil} onClick={() => setEditing(t)}>{tr('Edit', 'Edit')}</Button>
              </div>
            </div>
          );
        })}
        {event.tickets.length === 0 && (
          <EmptyState icon={Ticket} title={tr('No ticket tiers yet', 'Belum ada kategori tiket')} text={tr('Add your first ticket tier for this event.', 'Tambahkan kategori tiket pertama untuk event ini.')} />
        )}
      </div>

      <TicketModal
        key={editing === 'new' ? 'new' : editing?.id ?? 'closed'}
        open={editing !== null}
        initial={editing && editing !== 'new' ? editing : null}
        onClose={() => setEditing(null)}
        onSave={(t) => {
          upsertTicket(event.id, t);
          notify('success', tr(`Ticket tier ${t.name} saved.`, `Kategori ${t.name} disimpan.`));
          setEditing(null);
        }}
        eventId={event.id}
      />
    </div>
  );
}

function TicketModal({ open, initial, onClose, onSave, eventId }: { open: boolean; initial: TicketCategory | null; onClose: () => void; onSave: (t: TicketCategory) => void; eventId: string }) {
  const { tr } = useI18n();
  const { register, handleSubmit, formState: { errors } } = useForm<{ name: string; price: number; quota: number; saleStart: string; saleEnd: string; perks: string }>({
    defaultValues: {
      name: initial?.name ?? '',
      price: initial?.price ?? 0,
      quota: initial?.quota ?? 100,
      saleStart: initial?.saleStart ?? '2026-12-09',
      saleEnd: initial?.saleEnd ?? '2027-01-31',
      perks: initial?.perks.join('\n') ?? '',
    },
  });
  const submit = (v: { name: string; price: number; quota: number; saleStart: string; saleEnd: string; perks: string }) =>
    onSave({
      id: initial?.id ?? `${eventId}-${Date.now().toString(36)}`,
      name: v.name.trim(),
      price: Number(v.price),
      quota: Number(v.quota),
      sold: initial?.sold ?? 0,
      saleStart: v.saleStart,
      saleEnd: v.saleEnd,
      active: initial?.active ?? true,
      perks: v.perks.split('\n').map((x) => x.trim()).filter(Boolean),
    });
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={initial ? tr('Edit ticket tier', 'Edit kategori tiket') : tr('Add ticket tier', 'Tambah kategori tiket')}
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose}>{tr('Cancel', 'Batal')}</Button>
          <Button size="sm" onClick={handleSubmit(submit)}>{tr('Save', 'Simpan')}</Button>
        </>
      }
    >
      <form className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-3.5" noValidate onSubmit={handleSubmit(submit)}>
        <div className="min-w-0 sm:col-span-2">
          <Field label={tr('Tier name', 'Nama kategori')} error={errors.name?.message}>
            <Input className="w-full min-w-0 max-w-full text-sm" hasError={!!errors.name} {...register('name', { required: tr('Required', 'Wajib diisi') })} />
          </Field>
        </div>
        <div className="grid min-w-0 grid-cols-2 gap-2.5 sm:col-span-2 sm:gap-3.5">
          <div className="min-w-0">
            <Field label={tr('Price (Rp)', 'Harga (Rp)')} error={errors.price?.message}>
              <Input type="number" min={0} className="w-full min-w-0 max-w-full text-sm" hasError={!!errors.price} {...register('price', { valueAsNumber: true, min: { value: 0, message: tr('Cannot be negative', 'Tidak boleh negatif') } })} />
            </Field>
          </div>
          <div className="min-w-0">
            <Field label={tr('Quota', 'Kuota')} error={errors.quota?.message}>
              <Input type="number" min={1} className="w-full min-w-0 max-w-full text-sm" hasError={!!errors.quota} {...register('quota', { valueAsNumber: true, min: { value: 1, message: tr('Minimum 1', 'Minimal 1') } })} />
            </Field>
          </div>
        </div>
        <div className="min-w-0">
          <Field label={tr('Sale starts', 'Mulai dijual')}>
            <Input type="date" className="w-full min-w-0 max-w-full text-sm" {...register('saleStart')} />
          </Field>
        </div>
        <div className="min-w-0">
          <Field label={tr('Sale ends', 'Berakhir dijual')}>
            <Input type="date" className="w-full min-w-0 max-w-full text-sm" {...register('saleEnd')} />
          </Field>
        </div>
        <div className="min-w-0 sm:col-span-2">
          <Field label={tr('Perks (one per line)', 'Benefit (satu per baris)')}>
            <Textarea className="min-h-[68px] w-full min-w-0 max-w-full text-sm sm:min-h-[80px]" {...register('perks')} />
          </Field>
        </div>
      </form>
    </BottomSheet>
  );
}
