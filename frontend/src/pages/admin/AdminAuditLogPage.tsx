import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import { api } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import type { PaginatedAuditLogs } from '../../types';
import { formatDateTime } from '../../utils';
import { Badge, Button, Input, PageHeader, Select } from '../../components/ui/primitives';

export default function AdminAuditLogPage() {
  const { tr } = useI18n();
  const actionOptions = [
    { value: '', label: tr('All actions', 'Semua aksi') },
    { value: 'user.suspend', label: tr('Suspend user', 'Suspend pengguna') },
    { value: 'user.activate', label: tr('Activate user', 'Aktivasi pengguna') },
    { value: 'organizer.verify', label: tr('Verify organizer', 'Verifikasi organizer') },
    { value: 'organizer.unverify', label: tr('Revoke verification', 'Cabut verifikasi') },
    { value: 'event.status', label: tr('Event status', 'Status event') },
    { value: 'refund.approved', label: tr('Approve refund', 'Setujui refund') },
    { value: 'refund.rejected', label: tr('Reject refund', 'Tolak refund') },
    { value: 'withdrawal.processed', label: tr('Process withdrawal', 'Proses pencairan') },
    { value: 'withdrawal.rejected', label: tr('Reject withdrawal', 'Tolak pencairan') },
    { value: 'settings.update', label: tr('Platform settings', 'Pengaturan platform') },
    { value: 'storefront.create', label: tr('Create media', 'Tambah media') },
    { value: 'storefront.update', label: tr('Update media', 'Ubah media') },
    { value: 'storefront.delete', label: tr('Delete media', 'Hapus media') },
  ];
  const [data, setData] = useState<PaginatedAuditLogs>({
    items: [],
    total: 0,
    page: 1,
    limit: 15,
    totalPages: 1,
  });
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [action, setAction] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedQ(q.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(t);
  }, [q]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.users.listAuditLogs({
        page,
        limit: 15,
        q: debouncedQ || undefined,
        action: action || undefined,
      });
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [page, debouncedQ, action]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div>
      <PageHeader
        title={tr('Audit Log', 'Audit Log')}
        description={tr(
          'Immutable audit trail of every sensitive admin action (server-side PostgreSQL pagination & search).',
          'Jejak audit immutable setiap tindakan sensitif admin (server-side pagination & pencarian PostgreSQL).',
        )}
        actions={
          <Button variant="outline" icon={RefreshCw} loading={loading} onClick={() => void load()}>
            {tr('Reload', 'Muat Ulang')}
          </Button>
        }
      />

      <div className="card mb-5 flex flex-col gap-3 p-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:p-4">
        <div className="relative w-full min-w-0 flex-1 sm:min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={tr('Search summary, admin email, action, or target ID...', 'Cari ringkasan, email admin, aksi, atau target ID...')}
            className="pl-9 text-base sm:text-sm"
          />
        </div>
        <div className="w-full sm:w-56">
          <Select
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setPage(1);
            }}
          >
            {actionOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="card min-w-0 max-w-full overflow-hidden">
        <div className="w-full overflow-x-auto overscroll-x-contain">
          <table className="w-full min-w-[640px] text-xs sm:text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3">{tr('Time', 'Waktu')}</th>
                <th className="px-5 py-3">Admin</th>
                <th className="px-5 py-3">{tr('Action', 'Aksi')}</th>
                <th className="px-5 py-3">Target</th>
                <th className="px-5 py-3">{tr('Summary', 'Ringkasan')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-slate-500">
                    <ShieldAlert className="mx-auto mb-2 h-6 w-6 text-slate-300" />
                    {loading
                      ? tr('Loading audit trail...', 'Memuat jejak audit...')
                      : tr('No matching audit entries found.', 'Belum ada catatan audit yang cocok.')}
                  </td>
                </tr>
              ) : (
                data.items.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-500">
                      {formatDateTime(row.createdAt)}
                    </td>
                    <td className="px-5 py-3 font-medium text-slate-900">{row.actorEmail}</td>
                    <td className="px-5 py-3">
                      <Badge tone="brand">{row.action}</Badge>
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-500">
                      {row.targetType}{row.targetId ? `:${row.targetId.slice(0, 8)}` : ''}
                    </td>
                    <td className="px-5 py-3 text-slate-700">{row.summary}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
          <span>
            {tr('Total', 'Total')} <strong>{data.total}</strong> {tr('entries', 'catatan')} · {tr('Page', 'Halaman')} <strong>{data.page}</strong> {tr('of', 'dari')}{' '}
            <strong>{data.totalPages}</strong>
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              icon={ChevronLeft}
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              {tr('Previous', 'Sebelumnya')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              icon={ChevronRight}
              disabled={page >= data.totalPages || loading}
              onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
            >
              {tr('Next', 'Berikutnya')}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
