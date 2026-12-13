import { useMemo, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, ChevronsUpDown, ChevronUp, ChevronDown, Search, Inbox } from 'lucide-react';
import { useI18n } from '../../lib/i18n';

export interface Column<T> {
  key: string;
  header: string;
  render?: (row: T) => ReactNode;
  sortValue?: (row: T) => string | number;
  className?: string;
}

export interface FilterDef<T> {
  id: string;
  label: string;
  options: { value: string; label: string }[];
  predicate: (row: T, value: string) => boolean;
}

interface DataTableProps<T> {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  searchable?: (row: T) => string;
  searchPlaceholder?: string;
  filters?: FilterDef<T>[];
  pageSize?: number;
  onRowClick?: (row: T) => void;
  toolbarRight?: ReactNode;
}

export function DataTable<T>({
  rows, columns, rowKey, searchable, searchPlaceholder, filters = [], pageSize = 8, onRowClick, toolbarRight,
}: DataTableProps<T>) {
  const { tr } = useI18n();
  const [query, setQuery] = useState('');
  const [filterValues, setFilterValues] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null);
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let out = rows.filter(
      (r) =>
        (!q || (searchable ? searchable(r).toLowerCase().includes(q) : true)) &&
        filters.every((f) => {
          const v = filterValues[f.id];
          return !v || v === 'all' || f.predicate(r, v);
        }),
    );
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      if (col?.sortValue) {
        const sv = col.sortValue;
        out = [...out].sort((a, b) => {
          const x = sv(a);
          const y = sv(b);
          const cmp = x < y ? -1 : x > y ? 1 : 0;
          return sort.dir === 'asc' ? cmp : -cmp;
        });
      }
    }
    return out;
  }, [rows, query, filterValues, sort, columns, filters, searchable]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages);
  const slice = filtered.slice((current - 1) * pageSize, current * pageSize);

  const toggleSort = (col: Column<T>) => {
    if (!col.sortValue) return;
    setSort((s) => (s?.key === col.key ? { key: col.key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key: col.key, dir: 'asc' }));
  };

  return (
    <div className="card min-w-0 max-w-full overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-slate-100 p-3.5 sm:p-4 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          {searchable && (
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                className="input pl-9 text-base sm:text-sm"
                placeholder={searchPlaceholder ?? tr('Search...', 'Cari...')}
                value={query}
                onChange={(e) => { setQuery(e.target.value); setPage(1); }}
                aria-label={tr('Search data', 'Cari data')}
              />
            </div>
          )}
          {filters.map((f) => (
            <select
              key={f.id}
              aria-label={f.label}
              className="input w-full text-base sm:w-auto sm:min-w-[160px] sm:text-sm"
              value={filterValues[f.id] ?? 'all'}
              onChange={(e) => { setFilterValues((v) => ({ ...v, [f.id]: e.target.value })); setPage(1); }}
            >
              <option value="all">{f.label}: {tr('All', 'Semua')}</option>
              {f.options.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end sm:gap-3">
          <p className="whitespace-nowrap text-xs text-slate-500 sm:text-sm">{filtered.length} {tr('items', 'data')}</p>
          {toolbarRight}
        </div>
      </div>

      <div className="w-full overflow-x-auto overscroll-x-contain">
        <table className="w-full min-w-[600px] text-left text-xs sm:text-sm">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 sm:text-xs">
            <tr>
              {columns.map((c) => {
                const active = sort?.key === c.key;
                const Icon = !c.sortValue ? null : active ? (sort?.dir === 'asc' ? ChevronUp : ChevronDown) : ChevronsUpDown;
                return (
                  <th key={c.key} className={`whitespace-nowrap px-3 py-2.5 font-semibold sm:px-4 sm:py-3 ${c.className ?? ''}`}>
                    {c.sortValue ? (
                      <button type="button" onClick={() => toggleSort(c)} className="inline-flex items-center gap-1 hover:text-slate-800">
                        {c.header}
                        {Icon && <Icon className="h-3.5 w-3.5" />}
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {slice.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={`transition-colors ${onRowClick ? 'cursor-pointer hover:bg-slate-50' : 'hover:bg-slate-50/60'}`}
              >
                {columns.map((c) => (
                  <td key={c.key} className={`px-3 py-3 align-middle text-slate-700 sm:px-4 sm:py-3.5 ${c.className ?? ''}`}>
                    {c.render ? c.render(row) : String((row as Record<string, unknown>)[c.key] ?? '')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {slice.length === 0 && (
          <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
            <Inbox className="h-8 w-8 text-slate-300" />
            <p className="font-semibold text-slate-700">{tr('No matching data', 'Data tidak ditemukan')}</p>
            <p className="text-xs text-slate-500 sm:text-sm">{tr('Try adjusting your search keywords or filters.', 'Coba ubah kata kunci atau filter yang digunakan.')}</p>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-3.5 py-2.5 text-xs text-slate-500 sm:px-4 sm:py-3 sm:text-sm">
        <span>{tr(`Page ${current} of ${pages}`, `Halaman ${current} dari ${pages}`)}</span>
        <div className="flex gap-1">
          <button
            type="button"
            className="rounded-lg p-2 hover:bg-slate-100 disabled:opacity-40 touch-manipulation"
            disabled={current <= 1}
            onClick={() => setPage(current - 1)}
            aria-label={tr('Previous page', 'Halaman sebelumnya')}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="rounded-lg p-2 hover:bg-slate-100 disabled:opacity-40 touch-manipulation"
            disabled={current >= pages}
            onClick={() => setPage(current + 1)}
            aria-label={tr('Next page', 'Halaman berikutnya')}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
