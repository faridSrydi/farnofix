import { useRef, useState } from 'react';
import { Image as ImageIcon, Loader2, Upload, X } from 'lucide-react';
import { api } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { useAppStore } from '../../store/useAppStore';
import { Input } from './primitives';

interface ImageUploadFieldProps {
  value: string;
  onChange: (url: string) => void;
  placeholder?: string;
  hint?: string;
  accept?: string;
}

const MAX_BYTES = 3 * 1024 * 1024;

export function ImageUploadField({
  value,
  onChange,
  placeholder,
  hint,
  accept = 'image/png,image/jpeg,image/webp,image/gif',
}: ImageUploadFieldProps) {
  const { tr } = useI18n();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const notify = useAppStore((s) => s.notify);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);

  const effectivePlaceholder = placeholder ?? tr('https://... or upload an image file', 'https://... atau unggah file gambar');
  const effectiveHint = hint ?? tr('PNG, JPG, WEBP, GIF — max 3 MB', 'PNG, JPG, WEBP, GIF — maks 3 MB');

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      notify('error', tr('File must be an image (PNG, JPG, WEBP, or GIF).', 'File harus berupa gambar (PNG, JPG, WEBP, atau GIF).'));
      return;
    }
    if (file.size > MAX_BYTES) {
      notify('error', tr('File size exceeds the 3 MB maximum limit.', 'Ukuran file melebihi batas maksimal 3 MB.'));
      return;
    }
    setUploading(true);
    try {
      const res = await api.uploads.image(file);
      onChange(res.url);
      notify('success', tr(`Image "${file.name}" uploaded to server.`, `Gambar "${file.name}" berhasil diunggah ke server.`));
    } catch (err) {
      notify('error', err instanceof Error ? err.message : tr('Failed to upload image.', 'Gagal mengunggah gambar.'));
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-2.5">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void handleFile(e.dataTransfer.files?.[0]);
        }}
        onClick={() => !uploading && inputRef.current?.click()}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-5 text-center transition ${
          dragging
            ? 'border-brand-500 bg-brand-50/70'
            : 'border-slate-200 bg-slate-50/70 hover:border-brand-400 hover:bg-brand-50/30'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="hidden"
          onChange={(e) => void handleFile(e.target.files?.[0])}
        />
        {uploading ? (
          <div className="flex items-center gap-2 text-sm font-medium text-brand-700">
            <Loader2 className="h-5 w-5 animate-spin" />
            {tr('Uploading image to server...', 'Mengunggah gambar ke server...')}
          </div>
        ) : (
          <>
            <Upload className="h-6 w-6 text-brand-600" />
            <p className="mt-1.5 text-sm font-semibold text-slate-700">
              {tr('Click or drag an image file here', 'Klik atau seret file gambar ke sini')}
            </p>
            <p className="mt-0.5 text-xs text-slate-400">{effectiveHint}</p>
          </>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={effectivePlaceholder}
        />
        {value && (
          <button
            type="button"
            onClick={() => onChange('')}
            title={tr('Remove image URL', 'Hapus URL gambar')}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {value && (
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-2.5">
          <img
            src={value}
            alt="Preview"
            className="h-14 w-20 rounded-lg bg-slate-100 object-cover"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <ImageIcon className="h-3.5 w-3.5 text-brand-600" /> {tr('Active preview', 'Preview aktif')}
            </p>
            <p className="truncate font-mono text-[11px] text-slate-400">{value}</p>
          </div>
        </div>
      )}
    </div>
  );
}
