import {
  ArrowDownToLine, BadgePercent, BarChart3, BookOpen, Briefcase, CalendarDays, CircleDollarSign, ClipboardCheck,
  FileBarChart, Gift, History, Image as ImageIcon, LayoutDashboard, ListChecks, LogOut, Network, Receipt, ScrollText, Settings,
  ShieldCheck, Tags, Ticket, UserCog, Users, Wallet, ScanLine, UserCircle2, Undo2, UsersRound,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to?: string;
  label: string;
  labelId: string;
  icon: LucideIcon;
  logout?: boolean;
}

export interface DashboardConfig {
  title: string;
  titleId: string;
  items: NavItem[];
  bottomNav?: boolean;
}

export const ORGANIZER_NAV: DashboardConfig = {
  title: 'Organizer Studio',
  titleId: 'Studio Penyelenggara',
  items: [
    { to: '/organizer/dashboard', label: 'Overview', labelId: 'Ringkasan', icon: LayoutDashboard },
    { to: '/organizer/my-events', label: 'My Events', labelId: 'Event Saya', icon: CalendarDays },
    { to: '/organizer/create-event', label: 'Create Event', labelId: 'Buat Event', icon: Ticket },
    { to: '/organizer/tickets', label: 'Ticket Management', labelId: 'Kelola Tiket', icon: ListChecks },
    { to: '/organizer/orders', label: 'Orders & Transactions', labelId: 'Pesanan & Transaksi', icon: Receipt },
    { to: '/organizer/attendees', label: 'Attendees', labelId: 'Daftar Peserta', icon: Users },
    { to: '/organizer/checkin-report', label: 'Check-in Report', labelId: 'Laporan Check-in', icon: ClipboardCheck },
    { to: '/organizer/vouchers', label: 'Vouchers & Promo', labelId: 'Voucher & Promo', icon: BadgePercent },
    { to: '/organizer/invitations', label: 'Invitation Tickets', labelId: 'Tiket Undangan', icon: Gift },
    { to: '/organizer/staff', label: 'Staff Management', labelId: 'Kelola Staff', icon: UsersRound },
    { to: '/organizer/sales-report', label: 'Sales Report', labelId: 'Laporan Penjualan', icon: BarChart3 },
    { to: '/organizer/balance', label: 'Balance & Wallet', labelId: 'Saldo & Dompet', icon: Wallet },
    { to: '/organizer/withdraw', label: 'Withdraw', labelId: 'Pencairan Dana', icon: ArrowDownToLine },
    { to: '/organizer/settings', label: 'Settings', labelId: 'Pengaturan', icon: Settings },
    { label: 'Sign Out', labelId: 'Keluar', icon: LogOut, logout: true },
  ],
};

export const STAFF_NAV: DashboardConfig = {
  title: 'Staff Check-in',
  titleId: 'Check-in Staff',
  bottomNav: true,
  items: [
    { to: '/staff/dashboard', label: 'Overview', labelId: 'Ringkasan', icon: LayoutDashboard },
    { to: '/staff/events', label: 'Assigned Events', labelId: 'Event Tugas', icon: CalendarDays },
    { to: '/staff/scanner', label: 'QR Scanner', labelId: 'Scan QR', icon: ScanLine },
    { to: '/staff/history', label: 'Check-in History', labelId: 'Riwayat', icon: History },
    { to: '/staff/profile', label: 'Profile', labelId: 'Profil', icon: UserCircle2 },
    { label: 'Sign Out', labelId: 'Keluar', icon: LogOut, logout: true },
  ],
};

export const ADMIN_NAV: DashboardConfig = {
  title: 'Admin Console',
  titleId: 'Konsol Admin',
  items: [
    { to: '/admin/dashboard', label: 'Overview', labelId: 'Ringkasan', icon: LayoutDashboard },
    { to: '/admin/users', label: 'User Management', labelId: 'Kelola Pengguna', icon: UserCog },
    { to: '/admin/customers', label: 'Customer Management', labelId: 'Kelola Customer', icon: Users },
    { to: '/admin/organizers', label: 'Organizer Management', labelId: 'Kelola Organizer', icon: Briefcase },
    { to: '/admin/events', label: 'Event Management', labelId: 'Kelola Event', icon: CalendarDays },
    { to: '/admin/categories', label: 'Category Management', labelId: 'Kelola Kategori', icon: Tags },
    { to: '/admin/media', label: 'Media & Storefront', labelId: 'Media & Storefront', icon: ImageIcon },
    { to: '/admin/blog', label: 'Blog Management', labelId: 'Kelola Blog', icon: BookOpen },
    { to: '/admin/transactions', label: 'Transactions', labelId: 'Transaksi', icon: Receipt },
    { to: '/admin/refunds', label: 'Refund Requests', labelId: 'Kelola Refund', icon: Undo2 },
    { to: '/admin/revenue', label: 'Platform Revenue', labelId: 'Pendapatan Platform', icon: CircleDollarSign },
    { to: '/admin/withdrawals', label: 'Withdrawals', labelId: 'Pencairan Dana', icon: Wallet },
    { to: '/admin/reports', label: 'Reports & Analytics', labelId: 'Laporan & Analitik', icon: FileBarChart },
    { to: '/admin/audit-logs', label: 'Audit Log', labelId: 'Audit Log', icon: ScrollText },
    { to: '/arct', label: 'Architecture 3D', labelId: 'Arsitektur 3D', icon: Network },
    { to: '/admin/settings', label: 'Platform Settings', labelId: 'Pengaturan Platform', icon: ShieldCheck },
    { label: 'Sign Out', labelId: 'Keluar', icon: LogOut, logout: true },
  ],
};

