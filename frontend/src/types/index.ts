export type Role = 'customer' | 'organizer' | 'staff' | 'admin';
export type EventStatus = 'draft' | 'published' | 'ongoing' | 'completed';
export type CategoryId =
  | 'musik' | 'pameran' | 'teater' | 'olahraga' | 'wisata'
  | 'talkshow' | 'workshop' | 'kompetisi' | 'lainnya';

export interface Category {
  id: CategoryId;
  label: string;
  active?: boolean;
}

export interface TicketCategory {
  id: string;
  name: string;
  price: number;
  quota: number;
  sold: number;
  saleStart: string;
  saleEnd: string;
  active: boolean;
  perks: string[];
}

export interface EventGalleryImage {
  url: string;
  caption: string;
}

export interface EventItem {
  id: string;
  slug: string;
  title: string;
  category: CategoryId;
  organizerId: string;
  startDate: string;
  endDate: string;
  time: string;
  venue: string;
  address: string;
  city: string;
  description: string;
  posterFrom: string;
  posterTo: string;
  posterImage?: string;
  bannerImage?: string;
  status: EventStatus;
  featured: boolean;
  trending: boolean;
  tickets: TicketCategory[];
  terms: string[];
  sponsors: string[];
  galleryImages?: EventGalleryImage[];
}

export interface Organizer {
  id: string;
  slug: string;
  name: string;
  city: string;
  verified: boolean;
  description: string;
  logoUrl?: string;
  coverUrl?: string;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  joinedAt: string;
}

export type PaymentStatus = 'paid' | 'pending' | 'refunded' | 'failed' | 'refund_requested' | 'expired';

export interface Transaction {
  id: string;
  code: string;
  buyerName: string;
  buyerEmail: string;
  eventId: string;
  ticketId: string;
  ticketName: string;
  qty: number;
  subtotal: number;
  discount: number;
  fee: number;
  total: number;
  status: PaymentStatus;
  method: string;
  createdAt: string;
  provider?: 'midtrans' | 'mock';
  paymentCode?: string;
  paymentUrl?: string;
  snapToken?: string;
  expiresAt?: string;
}

export interface Attendee {
  id: string;
  name: string;
  email: string;
  eventId: string;
  ticketName: string;
  orderCode: string;
  ticketCode: string;
  qrPayload?: string;
  paymentStatus: PaymentStatus;
  checkedIn: boolean;
  checkedInAt?: string;
}

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  active: boolean;
  eventIds: string[];
}

export interface Withdrawal {
  id: string;
  organizerId: string;
  organizerName: string;
  amount: number;
  date: string;
  status: 'processed' | 'pending' | 'rejected';
  bank: string;
}

export interface Voucher {
  id: string;
  code: string;
  type: 'percent' | 'flat';
  value: number;
  eventId: string;
  active: boolean;
  quota: number;
  used: number;
}

export interface ScanLog {
  id: string;
  ticketCode: string;
  attendeeName: string;
  eventId: string;
  result: 'valid' | 'used' | 'invalid';
  time: string;
  staffId: string;
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  organizerId?: string;
  staffId?: string;
}

export type StorefrontSection =
  | 'promo_banner'
  | 'screen_movie'
  | 'featured_city'
  | 'payment_method'
  | 'creator_insight'
  | 'creator_testimonial';

export interface StorefrontAsset {
  id: string;
  section: StorefrontSection;
  title: string;
  subtitle: string;
  imageUrl: string;
  mobileUrl?: string;
  linkUrl: string;
  meta: Record<string, string>;
  sortOrder: number;
  active: boolean;
}

export interface StorefrontBundle {
  promoBanners: StorefrontAsset[];
  screenMovies: StorefrontAsset[];
  featuredCities: StorefrontAsset[];
  paymentMethods: StorefrontAsset[];
  creatorInsights: StorefrontAsset[];
  creatorTestimonials: StorefrontAsset[];
  items: StorefrontAsset[];
}

export interface BlogPost {
  id: string;
  slug: string;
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
  views: number;
  publishedAt: string;
}

export interface WalletLedgerEntry {
  id: string;
  organizerId: string;
  entryType: string;
  amount: number;
  balanceAfter: number;
  referenceId?: string;
  description: string;
  createdAt: string;
}

export interface OrganizerWalletState {
  wallet: {
    organizerId: string;
    availableBalance: number;
    pendingBalance: number;
    totalWithdrawn: number;
    updatedAt: string;
  };
  ledgers: WalletLedgerEntry[];
}

export interface PlatformSettings {
  commissionPct: number;
  serviceFeePerTicket: number;
  minWithdraw: number;
  supportEmail: string;
  requireOtp: boolean;
  autoApproveEvent: boolean;
  maintenanceMode: boolean;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface PaginatedAuditLogs {
  items: AuditLogEntry[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface MicroservicesHealth {
  gateway: string;
  services: Record<string, 'ok' | 'degraded' | 'down'>;
}
