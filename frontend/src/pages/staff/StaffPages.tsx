import { Link } from 'react-router-dom';
import { CalendarDays, Check, KeyRound, LogOut, ScanLine, Ticket, UserRound, Users } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { useAppStore } from '../../store/useAppStore';
import { api, ApiError } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { formatNumber, initials } from '../../utils';
import { Badge, Button, EmptyState, Field, Input, PageHeader, StatCard, StatusBadge } from '../../components/ui/primitives';
import { DataTable } from '../../components/ui/DataTable';
import { listContainer, listItem } from '../../components/ui/PageTransition';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';

function useStaffContext() {
  const user = useAppStore((s) => s.user);
  const staffId = user?.staffId ?? user?.id ?? '';
  const staff = useAppStore((s) => s.staff.find((m) => m.id === staffId));
  const events = useAppStore((s) => s.events);
  const attendees = useAppStore((s) => s.attendees);
  const assigned = events.filter((e) => staff?.eventIds.includes(e.id) && e.status !== 'draft');
  const ids = new Set(assigned.map((e) => e.id));
  const pax = attendees.filter((a) => ids.has(a.eventId) && a.paymentStatus === 'paid');
  const checked = pax.filter((a) => a.checkedIn).length;
  return { user, staff, assigned, pax, checked, notUsed: pax.length - checked };
}

export function StaffOverview() {
  const { user, staff, assigned, pax, checked, notUsed } = useStaffContext();
  const { tr } = useI18n();
  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6">
        <p className="text-sm text-slate-500">{tr('On duty,', 'Selamat bertugas,')}</p>
        <h1 className="text-2xl font-semibold text-slate-900">{user?.name}</h1>
        <p className="text-sm text-slate-500">{staff ? tr(`${assigned.length} events assigned`, `${assigned.length} event ditugaskan`) : tr('Staff account', 'Akun staff')}</p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={tr('Total tickets', 'Total tiket')} value={formatNumber(pax.length)} icon={Ticket} />
        <StatCard label={tr('Checked in', 'Sudah check-in')} value={formatNumber(checked)} icon={Check} tone="brand" />
        <StatCard label={tr('Remaining', 'Belum digunakan')} value={formatNumber(notUsed)} icon={Users} tone="amber" />
        <StatCard label={tr('Active events', 'Event aktif')} value={formatNumber(assigned.length)} icon={CalendarDays} tone="blue" />
      </div>

      <Link to="/staff/scanner" className="mt-6 flex items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-brand-700 to-brand-900 p-4 text-white shadow-soft sm:p-5">
        <div className="min-w-0">
          <p className="text-base font-bold sm:text-lg">{tr('Start scanning tickets', 'Mulai scan tiket')}</p>
          <p className="text-xs text-brand-100 sm:text-sm">{tr('Point your camera at the attendee QR Code', 'Arahkan kamera ke QR Code peserta')}</p>
        </div>
        <span className="shrink-0 rounded-2xl bg-white/15 p-3"><ScanLine className="h-6 w-6 sm:h-7 sm:w-7" /></span>
      </Link>

      <h2 className="mb-3 mt-8 font-bold text-slate-900">{tr('Assigned events', 'Event ditugaskan')}</h2>
      <EventList />
    </div>
  );
}

function EventList() {
  const { assigned } = useStaffContext();
  const attendees = useAppStore((s) => s.attendees);
  const { tr, formatDate } = useI18n();
  const navigate = useNavigate();
  if (assigned.length === 0) return <EmptyState icon={CalendarDays} title={tr('No events assigned', 'Belum ada event')} text={tr('Contact your organizer for event assignment.', 'Hubungi organizer untuk penugasan event.')} />;
  return (
    <motion.div variants={listContainer} initial="hidden" animate="show" className="space-y-3">
      {assigned.map((e) => {
        const list = attendees.filter((a) => a.eventId === e.id && a.paymentStatus === 'paid');
        const done = list.filter((a) => a.checkedIn).length;
        const pct = list.length ? Math.round((done / list.length) * 100) : 0;
        return (
          <motion.button key={e.id} variants={listItem} onClick={() => navigate(`/staff/scanner?event=${e.id}`)} className="card w-full p-4 text-left transition hover:border-brand-300">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-bold text-slate-900">{e.title}</p>
                <p className="text-xs text-slate-500">{formatDate(e.startDate)} - {e.venue}</p>
              </div>
              <StatusBadge value={e.status} />
            </div>
            <div className="mt-3 flex items-center gap-3">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-600" style={{ width: `${pct}%` }} /></div>
              <span className="text-xs font-semibold text-slate-600">{done}/{list.length}</span>
            </div>
          </motion.button>
        );
      })}
    </motion.div>
  );
}

export function EventAssigned() {
  const { tr } = useI18n();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={tr('Assigned Events', 'Event Assigned')} description={tr('Events assigned to your check-in duty.', 'Event yang menjadi tanggung jawab check-in kamu.')} />
      <EventList />
    </div>
  );
}

export function CheckinHistory() {
  const user = useAppStore((s) => s.user);
  const logs = useAppStore((s) => s.scanLogs).filter((l) => l.staffId === (user?.staffId ?? user?.id));
  const events = useAppStore((s) => s.events);
  const { tr, formatDateTime } = useI18n();
  const titleOf = (id: string) => events.find((e) => e.id === id)?.title ?? '-';
  return (
    <div>
      <PageHeader title={tr('Check-in History', 'Check-in History')} description={tr('History of ticket scans you have performed.', 'Riwayat scan tiket yang kamu lakukan.')} />
      <DataTable
        rows={logs}
        rowKey={(l) => l.id}
        searchable={(l) => `${l.ticketCode} ${l.attendeeName}`}
        searchPlaceholder={tr('Search ticket code or name', 'Cari kode tiket atau nama')}
        filters={[{ id: 'result', label: tr('Result', 'Hasil'), options: [{ value: 'valid', label: 'Valid' }, { value: 'used', label: tr('Already Used', 'Sudah digunakan') }, { value: 'invalid', label: tr('Invalid', 'Tidak valid') }], predicate: (r, v) => r.result === v }]}
        columns={[
          { key: 'time', header: tr('Time', 'Waktu'), sortValue: (r) => r.time, render: (r) => formatDateTime(r.time) },
          { key: 'ticket', header: tr('Ticket Code', 'Kode tiket'), render: (r) => <span className="font-mono text-xs">{r.ticketCode}</span> },
          { key: 'name', header: tr('Name', 'Nama'), render: (r) => r.attendeeName },
          { key: 'event', header: 'Event', render: (r) => <span className="line-clamp-1 max-w-[180px]">{titleOf(r.eventId)}</span> },
          { key: 'result', header: tr('Result', 'Hasil'), render: (r) => <StatusBadge value={r.result} /> },
        ]}
      />
    </div>
  );
}

export function StaffProfile() {
  const user = useAppStore((s) => s.user);
  const staff = useAppStore((s) => s.staff.find((m) => m.id === (user?.staffId ?? user?.id)));
  const events = useAppStore((s) => s.events);
  const logout = useAppStore((s) => s.logout);
  const notify = useAppStore((s) => s.notify);
  const { tr, roleLabel } = useI18n();
  const navigate = useNavigate();
  const pass = useForm<{ current: string; next: string }>({ defaultValues: { current: '', next: '' } });
  const assigned = events.filter((e) => staff?.eventIds.includes(e.id));

  const savePassword = async (f: { current: string; next: string }) => {
    try {
      await api.auth.changePassword(f.current, f.next);
      notify('success', tr('Password updated successfully.', 'Password berhasil diperbarui.'));
      pass.reset();
    } catch (err) {
      notify('error', err instanceof ApiError ? err.message : tr('Failed to update password.', 'Gagal memperbarui password.'));
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader title={tr('Profile', 'Profil')} />
      <div className="card flex items-center gap-4 p-4 sm:p-6">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand-700 text-lg font-semibold text-white sm:h-16 sm:w-16 sm:text-xl">{user && initials(user.name)}</span>
        <div className="min-w-0">
          <p className="truncate text-base font-bold sm:text-lg">{user?.name}</p>
          <p className="break-all text-xs text-slate-500 sm:text-sm">{user?.email}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Badge tone="brand">{user && roleLabel(user.role)}</Badge>
            <Badge tone={staff?.active ? 'green' : 'slate'}>{staff?.active ? tr('Active', 'Aktif') : tr('Inactive', 'Nonaktif')}</Badge>
          </div>
        </div>
      </div>
      <div className="card space-y-3 p-4 sm:p-6">
        <h2 className="font-bold">{tr('Assigned events', 'Event ditugaskan')} ({assigned.length})</h2>
        {assigned.length === 0 ? (
          <p className="text-sm text-slate-500">{tr('No events assigned yet.', 'Belum ada event yang ditugaskan.')}</p>
        ) : (
          assigned.map((e) => <p key={e.id} className="flex items-center gap-2 text-sm text-slate-700"><UserRound className="h-4 w-4 shrink-0 text-slate-400" />{e.title}</p>)
        )}
      </div>
      <form className="card space-y-4 p-4 sm:p-6" noValidate onSubmit={pass.handleSubmit(savePassword)}>
        <h2 className="flex items-center gap-2 font-bold"><KeyRound className="h-4 w-4 text-brand-700" /> {tr('Change Password', 'Ubah Password')}</h2>
        <Field label={tr('Current password', 'Password saat ini')} error={pass.formState.errors.current?.message}>
          <Input type="password" hasError={!!pass.formState.errors.current} {...pass.register('current', { required: tr('Required', 'Wajib diisi') })} />
        </Field>
        <Field label={tr('New password', 'Password baru')} error={pass.formState.errors.next?.message}>
          <Input type="password" hasError={!!pass.formState.errors.next} {...pass.register('next', { required: tr('Required', 'Wajib diisi'), minLength: { value: 8, message: tr('Minimum 8 characters', 'Minimal 8 karakter') } })} />
        </Field>
        <Button type="submit" variant="outline" loading={pass.formState.isSubmitting}>{tr('Update Password', 'Perbarui Password')}</Button>
      </form>
      <Button variant="danger" full icon={LogOut} onClick={() => { logout(); navigate('/'); }}>{tr('Sign Out', 'Keluar dari akun')}</Button>
    </div>
  );
}
