import { useState, type MouseEvent } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { useI18n, CATEGORY_LABELS, type Lang } from '../../lib/i18n';
import type { Category, Customer, EventItem, Organizer, StaffMember, Transaction, Withdrawal } from '../../types';
import { formatNumber, formatRupiah, totalSold } from '../../utils';
import { Badge, Button, PageHeader, StatusBadge, Switch } from '../../components/ui/primitives';
import { Column, DataTable, FilterDef } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { Item } from '../organizer/OperationsPages';

type Kind = 'users' | 'customers' | 'organizers' | 'events' | 'categories' | 'transactions' | 'refunds' | 'withdrawals';

interface UserRow { id: string; name: string; email: string; role: string; }

function stopAnd(fn: () => void) {
  return (e: MouseEvent) => { e.stopPropagation(); fn(); };
}

export function AdminTablePage({ kind }: { kind: Kind }) {
  const store = useAppStore();
  const { events, transactions, organizers, customers, staff, categories, withdrawals, suspendedIds, notify } = store;
  const { lang, tr, formatDate, formatDateTime } = useI18n();
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const titleOf = (id: string) => events.find((e) => e.id === id)?.title ?? '-';

  const config = buildConfig(kind, {
    store, events, transactions, organizers, customers, staff, categories, withdrawals, suspendedIds, notify, titleOf,
    lang, tr, formatDate, formatDateTime,
  });

  const labelOf = (k: string) => {
    const map: Record<string, [string, string]> = {
      id: ['ID', 'ID'],
      name: ['Name', 'Nama'],
      email: ['Email', 'Email'],
      role: ['Role', 'Role'],
      phone: ['Phone', 'Telepon'],
      joinedAt: ['Joined', 'Bergabung'],
      city: ['City', 'Kota'],
      verified: ['Verified', 'Terverifikasi'],
      code: ['Code', 'Kode'],
      buyerName: ['Buyer', 'Pembeli'],
      buyerEmail: ['Buyer Email', 'Email pembeli'],
      ticketName: ['Ticket Tier', 'Kategori'],
      qty: ['Quantity', 'Jumlah'],
      total: ['Total', 'Total'],
      status: ['Status', 'Status'],
      method: ['Method', 'Metode'],
      createdAt: ['Created At', 'Dibuat'],
      bank: ['Bank Account', 'Bank'],
      amount: ['Amount', 'Nominal'],
      date: ['Date', 'Tanggal'],
      title: ['Title', 'Judul'],
      category: ['Category', 'Kategori'],
      startDate: ['Start Date', 'Mulai'],
      venue: ['Venue', 'Venue'],
      slug: ['Slug', 'Slug'],
    };
    return map[k] ? tr(map[k][0], map[k][1]) : k;
  };

  return (
    <div>
      <PageHeader title={config.title} description={config.description} />
      <DataTable
        rows={config.rows as never[]}
        rowKey={(r) => String((r as { id: string }).id)}
        searchable={config.searchable as never}
        searchPlaceholder={config.searchPlaceholder}
        filters={config.filters as FilterDef<never>[] | undefined}
        columns={config.columns as Column<never>[]}
        onRowClick={(r) => setDetail(toDetail(r as unknown as Record<string, unknown>))}
      />
      <Modal open={!!detail} onClose={() => setDetail(null)} title={tr('Record Details', 'Detail data')} size="lg">
        {detail && (
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            {Object.entries(detail).map(([k, v]) => (
              <Item key={k} label={labelOf(k)} value={String(v)} mono={k.toLowerCase().includes('code') || k === 'id'} />
            ))}
          </dl>
        )}
      </Modal>
    </div>
  );
}

function toDetail(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  Object.entries(row).forEach(([k, v]) => {
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') out[k] = v;
  });
  return out;
}

interface Ctx {
  store: ReturnType<typeof useAppStore.getState>;
  events: EventItem[];
  transactions: Transaction[];
  organizers: Organizer[];
  customers: Customer[];
  staff: StaffMember[];
  categories: Category[];
  withdrawals: Withdrawal[];
  suspendedIds: string[];
  notify: (t: 'success' | 'error' | 'info', m: string) => void;
  titleOf: (id: string) => string;
  lang: Lang;
  tr: (en: string, id: string) => string;
  formatDate: (iso: string) => string;
  formatDateTime: (iso: string) => string;
}

function buildConfig(kind: Kind, c: Ctx) {
  const { store, tr } = c;
  switch (kind) {
    case 'users': {
      const rows: UserRow[] = [
        ...c.customers.map((x) => ({ id: x.id, name: x.name, email: x.email, role: 'Customer' })),
        ...c.organizers.map((x) => ({
          id: x.id,
          name: x.name,
          email: `${tr('City', 'Kota')} ${x.city} · ${x.verified ? tr('Verified', 'Terverifikasi') : tr('Unverified', 'Belum verifikasi')}`,
          role: 'Organizer',
        })),
        ...c.staff.map((x) => ({ id: x.id, name: x.name, email: x.email, role: 'Staff' })),
      ];
      return {
        title: tr('User Management', 'Kelola Pengguna'),
        description: tr('View all accounts and manage user access status.', 'Lihat seluruh akun dan kelola status akses pengguna.'),
        rows,
        searchable: (r: UserRow) => `${r.name} ${r.email} ${r.role}`,
        searchPlaceholder: tr('Search name or email', 'Cari nama atau email'),
        filters: [{ id: 'role', label: 'Role', options: ['Customer', 'Organizer', 'Staff'].map((x) => ({ value: x, label: x })), predicate: (r: UserRow, v: string) => r.role === v }],
        columns: [
          { key: 'name', header: tr('Name', 'Nama'), sortValue: (r: UserRow) => r.name, render: (r: UserRow) => <span className="font-semibold">{r.name}</span> },
          { key: 'email', header: 'Email', render: (r: UserRow) => r.email },
          { key: 'role', header: 'Role', render: (r: UserRow) => <Badge tone="brand">{r.role}</Badge> },
          { key: 'status', header: 'Status', render: (r: UserRow) => <StatusBadge value={c.suspendedIds.includes(r.id) ? 'inactive' : 'active'} /> },
          {
            key: 'action',
            header: tr('Action', 'Aksi'),
            render: (r: UserRow) => {
              const suspended = c.suspendedIds.includes(r.id);
              return (
                <Button
                  size="sm"
                  variant={suspended ? 'outline' : 'danger'}
                  onClick={stopAnd(() => {
                    store.toggleSuspend(r.id);
                    c.notify(
                      'info',
                      suspended
                        ? tr(`Access for ${r.name} has been reactivated.`, `Akses ${r.name} diaktifkan.`)
                        : tr(`Access for ${r.name} has been suspended.`, `Akses ${r.name} ditangguhkan.`),
                    );
                  })}
                >
                  {suspended ? tr('Activate', 'Aktifkan') : tr('Suspend', 'Tangguhkan')}
                </Button>
              );
            },
          },
        ] as Column<UserRow>[],
      };
    }
    case 'customers': {
      const rows = c.customers.map((x) => {
        const txs = c.transactions.filter((t) => t.buyerEmail === x.email && t.status === 'paid');
        return { ...x, orders: txs.length, spent: txs.reduce((s, t) => s + t.total, 0) };
      });
      return {
        title: tr('Customer Management', 'Kelola Customer'),
        description: tr('Customer directory, order history, and total spend.', 'Daftar customer, riwayat pesanan, dan total belanja.'),
        rows,
        searchable: (r: (typeof rows)[number]) => `${r.name} ${r.email} ${r.phone}`,
        searchPlaceholder: tr('Search customer', 'Cari customer'),
        filters: undefined,
        columns: [
          { key: 'name', header: tr('Name', 'Nama'), sortValue: (r: (typeof rows)[number]) => r.name, render: (r: (typeof rows)[number]) => <span className="font-semibold">{r.name}</span> },
          { key: 'email', header: 'Email', render: (r: (typeof rows)[number]) => r.email },
          { key: 'phone', header: tr('Phone', 'Telepon'), render: (r: (typeof rows)[number]) => r.phone },
          { key: 'joinedAt', header: tr('Joined', 'Bergabung'), sortValue: (r: (typeof rows)[number]) => r.joinedAt, render: (r: (typeof rows)[number]) => c.formatDate(r.joinedAt) },
          { key: 'orders', header: tr('Orders', 'Pesanan'), sortValue: (r: (typeof rows)[number]) => r.orders, render: (r: (typeof rows)[number]) => r.orders },
          { key: 'spent', header: tr('Total Spent', 'Total belanja'), sortValue: (r: (typeof rows)[number]) => r.spent, render: (r: (typeof rows)[number]) => formatRupiah(r.spent) },
        ] as Column<(typeof rows)[number]>[],
      };
    }
    case 'organizers': {
      return {
        title: tr('Organizer Management', 'Kelola Organizer'),
        description: tr('Verify organizers and monitor the number of hosted events.', 'Verifikasi organizer dan pantau jumlah event yang diselenggarakan.'),
        rows: c.organizers,
        searchable: (r: Organizer) => `${r.name} ${r.city}`,
        searchPlaceholder: tr('Search organizer', 'Cari organizer'),
        filters: undefined,
        columns: [
          { key: 'name', header: 'Organizer', sortValue: (r: Organizer) => r.name, render: (r: Organizer) => <span className="font-semibold">{r.name}</span> },
          { key: 'city', header: tr('City', 'Kota'), render: (r: Organizer) => r.city },
          { key: 'events', header: tr('Events', 'Event'), sortValue: (r: Organizer) => c.events.filter((e) => e.organizerId === r.id).length, render: (r: Organizer) => c.events.filter((e) => e.organizerId === r.id).length },
          {
            key: 'verified',
            header: tr('Verification', 'Verifikasi'),
            render: (r: Organizer) => (
              <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
                <Switch checked={r.verified} label={tr(`Verify ${r.name}`, `Verifikasi ${r.name}`)} onChange={() => store.toggleVerified(r.id)} />
                <span className="text-xs text-slate-500">{r.verified ? tr('Verified', 'Terverifikasi') : tr('Unverified', 'Belum')}</span>
              </div>
            ),
          },
        ] as Column<Organizer>[],
      };
    }
    case 'events': {
      return {
        title: tr('Event Management', 'Kelola Event'),
        description: tr('Review, publish, or unpublish events across the platform.', 'Tinjau, publikasikan, atau tarik event dari seluruh platform.'),
        rows: c.events,
        searchable: (r: EventItem) => `${r.title} ${r.city}`,
        searchPlaceholder: tr('Search event', 'Cari event'),
        filters: [{
          id: 'status',
          label: 'Status',
          options: [
            { value: 'draft', label: 'Draft' },
            { value: 'published', label: tr('Published', 'Dipublikasi') },
            { value: 'ongoing', label: tr('Ongoing', 'Berlangsung') },
            { value: 'completed', label: tr('Completed', 'Selesai') },
          ],
          predicate: (r: EventItem, v: string) => r.status === v,
        }] as FilterDef<EventItem>[],
        columns: [
          { key: 'title', header: 'Event', sortValue: (r: EventItem) => r.title, render: (r: EventItem) => <span className="line-clamp-1 max-w-[260px] font-semibold">{r.title}</span> },
          { key: 'org', header: 'Organizer', render: (r: EventItem) => c.organizers.find((o) => o.id === r.organizerId)?.name ?? '-' },
          { key: 'date', header: tr('Date', 'Tanggal'), sortValue: (r: EventItem) => r.startDate, render: (r: EventItem) => c.formatDate(r.startDate) },
          { key: 'sold', header: tr('Sold', 'Terjual'), sortValue: (r: EventItem) => totalSold(r), render: (r: EventItem) => formatNumber(totalSold(r)) },
          { key: 'status', header: 'Status', render: (r: EventItem) => <StatusBadge value={r.status} /> },
          {
            key: 'act',
            header: tr('Action', 'Aksi'),
            render: (r: EventItem) => (
              <div className="flex gap-2" onClick={(e) => e.stopPropagation()}>
                {r.status === 'draft' ? (
                  <Button size="sm" onClick={() => { store.setEventStatus(r.id, 'published'); c.notify('success', tr('Event published.', 'Event dipublikasikan.')); }}>
                    {tr('Approve', 'Setujui')}
                  </Button>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => { store.setEventStatus(r.id, 'draft'); c.notify('info', tr('Event moved back to draft.', 'Event dikembalikan ke draft.')); }}>
                    {tr('Unpublish', 'Tarik')}
                  </Button>
                )}
              </div>
            ),
          },
        ] as Column<EventItem>[],
      };
    }
    case 'categories': {
      return {
        title: tr('Category Management', 'Kelola Kategori'),
        description: tr('Manage event categories displayed on the homepage and explore page.', 'Atur kategori yang tampil di beranda dan halaman explore.'),
        rows: c.categories,
        searchable: (r: Category) => `${r.label} ${CATEGORY_LABELS[r.id]?.en ?? ''}`,
        searchPlaceholder: tr('Search category', 'Cari kategori'),
        filters: undefined,
        columns: [
          { key: 'label', header: tr('Category', 'Kategori'), sortValue: (r: Category) => r.label, render: (r: Category) => <span className="font-semibold">{CATEGORY_LABELS[r.id]?.[c.lang] ?? r.label}</span> },
          { key: 'id', header: 'Slug', render: (r: Category) => <span className="font-mono text-xs">{r.id}</span> },
          { key: 'count', header: tr('Events', 'Jumlah event'), sortValue: (r: Category) => c.events.filter((e) => e.category === r.id).length, render: (r: Category) => c.events.filter((e) => e.category === r.id).length },
          {
            key: 'active',
            header: tr('Visible', 'Tampil'),
            render: (r: Category) => (
              <div onClick={(e) => e.stopPropagation()}>
                <Switch checked={r.active !== false} label={tr(`Show ${r.label}`, `Tampilkan ${r.label}`)} onChange={() => store.toggleCategory(r.id)} />
              </div>
            ),
          },
        ] as Column<Category>[],
      };
    }
    case 'transactions': {
      return {
        title: tr('Transaction Management', 'Kelola Transaksi'),
        description: tr('Monitor all ticket purchase transactions across the platform.', 'Pantau seluruh transaksi pembelian tiket di platform.'),
        rows: c.transactions,
        searchable: (r: Transaction) => `${r.code} ${r.buyerName} ${r.buyerEmail}`,
        searchPlaceholder: tr('Search order code or buyer', 'Cari kode atau pembeli'),
        filters: [{
          id: 'status',
          label: 'Status',
          options: [
            { value: 'paid', label: tr('Paid', 'Lunas') },
            { value: 'pending', label: tr('Pending', 'Menunggu') },
            { value: 'refund_requested', label: tr('Refund Requested', 'Minta Refund') },
            { value: 'refunded', label: tr('Refunded', 'Direfund') },
          ],
          predicate: (r: Transaction, v: string) => r.status === v,
        }] as FilterDef<Transaction>[],
        columns: [
          { key: 'code', header: tr('Code', 'Kode'), render: (r: Transaction) => <span className="font-mono text-xs font-semibold">{r.code}</span> },
          { key: 'buyer', header: tr('Buyer', 'Pembeli'), render: (r: Transaction) => r.buyerName },
          { key: 'event', header: 'Event', render: (r: Transaction) => <span className="line-clamp-1 max-w-[200px]">{c.titleOf(r.eventId)}</span> },
          { key: 'total', header: 'Total', sortValue: (r: Transaction) => r.total, render: (r: Transaction) => formatRupiah(r.total) },
          { key: 'method', header: tr('Method', 'Metode'), render: (r: Transaction) => r.method },
          { key: 'created', header: tr('Time', 'Waktu'), sortValue: (r: Transaction) => r.createdAt, render: (r: Transaction) => c.formatDateTime(r.createdAt) },
          { key: 'status', header: 'Status', render: (r: Transaction) => <StatusBadge value={r.status} /> },
        ] as Column<Transaction>[],
      };
    }
    case 'refunds': {
      const rows = c.transactions.filter((t) => t.status === 'refund_requested' || t.status === 'refunded');
      return {
        title: tr('Refund Management', 'Kelola Refund'),
        description: tr('Review refund requests and approve or reject them.', 'Tinjau permintaan refund dan setujui atau tolak.'),
        rows,
        searchable: (r: Transaction) => `${r.code} ${r.buyerName}`,
        searchPlaceholder: tr('Search refund', 'Cari refund'),
        filters: undefined,
        columns: [
          { key: 'code', header: tr('Code', 'Kode'), render: (r: Transaction) => <span className="font-mono text-xs font-semibold">{r.code}</span> },
          { key: 'buyer', header: tr('Buyer', 'Pembeli'), render: (r: Transaction) => r.buyerName },
          { key: 'event', header: 'Event', render: (r: Transaction) => <span className="line-clamp-1 max-w-[200px]">{c.titleOf(r.eventId)}</span> },
          { key: 'total', header: tr('Refund Amount', 'Nominal refund'), render: (r: Transaction) => formatRupiah(r.total) },
          { key: 'status', header: 'Status', render: (r: Transaction) => <StatusBadge value={r.status} /> },
          {
            key: 'act',
            header: tr('Action', 'Aksi'),
            render: (r: Transaction) => r.status !== 'refund_requested' ? null : (
              <div className="flex gap-2" onClick={(e) => e.stopPropagation()}>
                <Button size="sm" onClick={() => { store.setTransactionStatus(r.id, 'refunded'); c.notify('success', tr('Refund approved.', 'Refund disetujui.')); }}>
                  {tr('Approve', 'Setujui')}
                </Button>
                <Button size="sm" variant="outline" onClick={() => { store.setTransactionStatus(r.id, 'paid'); c.notify('info', tr('Refund rejected; ticket remains valid.', 'Refund ditolak, tiket tetap berlaku.')); }}>
                  {tr('Reject', 'Tolak')}
                </Button>
              </div>
            ),
          },
        ] as Column<Transaction>[],
      };
    }
    case 'withdrawals': {
      return {
        title: tr('Withdrawal Management', 'Kelola Pencairan Dana'),
        description: tr('Process organizer balance withdrawal requests.', 'Proses pengajuan pencairan saldo dari organizer.'),
        rows: c.withdrawals,
        searchable: (r: Withdrawal) => `${r.organizerName} ${r.bank}`,
        searchPlaceholder: tr('Search organizer', 'Cari organizer'),
        filters: [{
          id: 'status',
          label: 'Status',
          options: [
            { value: 'pending', label: tr('Pending', 'Menunggu') },
            { value: 'processed', label: tr('Processed', 'Diproses') },
            { value: 'rejected', label: tr('Rejected', 'Ditolak') },
          ],
          predicate: (r: Withdrawal, v: string) => r.status === v,
        }] as FilterDef<Withdrawal>[],
        columns: [
          { key: 'org', header: 'Organizer', render: (r: Withdrawal) => <span className="font-semibold">{r.organizerName}</span> },
          { key: 'amount', header: tr('Amount', 'Nominal'), sortValue: (r: Withdrawal) => r.amount, render: (r: Withdrawal) => formatRupiah(r.amount) },
          { key: 'bank', header: tr('Bank Account', 'Rekening'), render: (r: Withdrawal) => r.bank },
          { key: 'date', header: tr('Date', 'Tanggal'), sortValue: (r: Withdrawal) => r.date, render: (r: Withdrawal) => c.formatDate(r.date) },
          { key: 'status', header: 'Status', render: (r: Withdrawal) => <StatusBadge value={r.status} /> },
          {
            key: 'act',
            header: tr('Action', 'Aksi'),
            render: (r: Withdrawal) => r.status !== 'pending' ? null : (
              <div className="flex gap-2" onClick={(e) => e.stopPropagation()}>
                <Button size="sm" onClick={() => { store.updateWithdrawal(r.id, 'processed'); c.notify('success', tr('Withdrawal processed.', 'Pencairan diproses.')); }}>
                  {tr('Process', 'Proses')}
                </Button>
                <Button size="sm" variant="outline" onClick={() => { store.updateWithdrawal(r.id, 'rejected'); c.notify('info', tr('Withdrawal rejected.', 'Pencairan ditolak.')); }}>
                  {tr('Reject', 'Tolak')}
                </Button>
              </div>
            ),
          },
        ] as Column<Withdrawal>[],
      };
    }
  }
}
