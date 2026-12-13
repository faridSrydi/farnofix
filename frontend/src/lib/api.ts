/**
 * Typed HTTP client for FARNOVIX Rust API Gateway (`/api/v1/*`).
 * - Attaches stateless JWT `Authorization: Bearer <token>` automatically.
 * - Generates UUIDv4 `Idempotency-Key` headers for booking/payment/refund safety.
 * - Surfaces isolated `503 Service Unavailable` microservice failures without crashing other routes.
 */

import type {
  Attendee, AuditLogEntry, BlogPost, Category, Customer, EventItem, MicroservicesHealth, Organizer,
  OrganizerWalletState, PaginatedAuditLogs, PlatformSettings, ScanLog, SessionUser,
  StaffMember, StorefrontAsset, StorefrontBundle, StorefrontSection, TicketCategory,
  Voucher, Withdrawal,
} from '../types';

export const API_BASE: string =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') || '/api/v1';

const TOKEN_KEY = 'farnovix_jwt';

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors in private mode
  }
}

export function newIdempotencyKey(prefix = 'fnx'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export class ApiError extends Error {
  status: number;
  code: string;
  service?: string;

  constructor(status: number, code: string, message: string, service?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.service = service;
  }
}

type ServiceUnavailableListener = (service: string, message: string) => void;
const degradedListeners = new Set<ServiceUnavailableListener>();

export function onServiceUnavailable(listener: ServiceUnavailableListener): () => void {
  degradedListeners.add(listener);
  return () => degradedListeners.delete(listener);
}

interface Envelope<T> {
  success: boolean;
  data?: T;
  error?: { code?: string; message?: string; service?: string };
}

async function request<T>(
  path: string,
  opts: {
    method?: string;
    body?: unknown;
    idempotencyKey?: string;
    timeoutMs?: number;
  } = {},
): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), opts.timeoutMs ?? 6000);

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const token = getAuthToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (opts.idempotencyKey) {
    headers['Idempotency-Key'] = opts.idempotencyKey;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    window.clearTimeout(timeout);
    throw new ApiError(0, 'NETWORK_ERROR', err instanceof Error ? err.message : 'Backend tidak terjangkau');
  }
  window.clearTimeout(timeout);

  let parsed: Envelope<T> | null = null;
  try {
    parsed = (await res.json()) as Envelope<T>;
  } catch {
    parsed = null;
  }

  if (!res.ok || !parsed?.success) {
    const code = parsed?.error?.code ?? `HTTP_${res.status}`;
    const service = parsed?.error?.service;
    const message = parsed?.error?.message ?? `Permintaan gagal (${res.status})`;
    if (res.status === 503 && service) {
      degradedListeners.forEach((fn) => fn(service, message));
    }
    throw new ApiError(res.status, code, message, service);
  }

  return parsed.data as T;
}

export interface ApiBooking {
  id: string;
  orderCode: string;
  userId?: string;
  organizerId: string;
  eventId: string;
  ticketCategoryId: string;
  ticketName: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  qty: number;
  unitPrice: number;
  subtotal: number;
  voucherCode?: string;
  discount: number;
  fee: number;
  total: number;
  status: 'pending' | 'paid' | 'expired' | 'cancelled' | 'failed' | 'refund_requested' | 'refunded';
  expiresAt: string;
  createdAt: string;
  participants: { seqNo: number; participantName: string; participantEmail: string }[];
  paymentSignature: string;
}

export interface ApiPayment {
  id: string;
  bookingId: string;
  orderCode: string;
  organizerId: string;
  eventId: string;
  ticketCategoryId: string;
  ticketName: string;
  qty: number;
  buyerName: string;
  buyerEmail: string;
  provider: 'midtrans' | 'mock';
  providerTxId?: string;
  paymentMethod: string;
  paymentChannel: string;
  paymentCode?: string;
  paymentUrl?: string;
  snapToken?: string;
  grossAmount: number;
  serviceFee: number;
  platformCommission: number;
  netOrganizerAmount: number;
  status: 'pending' | 'paid' | 'expired' | 'failed' | 'cancelled' | 'refund_requested' | 'refunded';
  expiresAt: string;
  paidAt?: string;
  createdAt: string;
}

export interface ApiTicket extends Attendee {
  qrPayload: string;
}

export interface AuthSuccessResponse {
  token: string;
  user: SessionUser;
  requiresOtp?: false;
}

export interface AuthOtpChallengeResponse {
  requiresOtp: true;
  email: string;
  purpose: 'register' | 'login';
  expiresInSeconds: number;
  resendAfterSeconds: number;
  devOtp?: string;
}

export type AuthStepResponse = AuthSuccessResponse | AuthOtpChallengeResponse;

export const api = {
  health: {
    services: () =>
      request<MicroservicesHealth>('/health/services', { timeoutMs: 2500 }),
  },
  auth: {
    login: (email: string, password: string, turnstileToken?: string) =>
      request<AuthStepResponse>('/auth/login', {
        method: 'POST',
        body: { email, password, turnstileToken },
        timeoutMs: 10000,
      }),
    register: (body: {
      name: string;
      email: string;
      password: string;
      role: 'customer' | 'organizer';
      organizerName?: string;
      turnstileToken?: string;
    }) =>
      request<AuthStepResponse>('/auth/register', { method: 'POST', body, timeoutMs: 10000 }),
    verifyOtp: (body: { email: string; code: string; purpose: 'register' | 'login' }) =>
      request<AuthSuccessResponse>('/auth/otp/verify', { method: 'POST', body, timeoutMs: 8000 }),
    resendOtp: (body: { email: string; purpose: 'register' | 'login'; turnstileToken?: string }) =>
      request<AuthOtpChallengeResponse>('/auth/otp/resend', { method: 'POST', body, timeoutMs: 10000 }),
    google: (body: { idToken?: string; email?: string; name?: string; role: 'customer' | 'organizer' | 'staff' | 'admin' }) =>
      request<AuthSuccessResponse>('/auth/google', { method: 'POST', body, timeoutMs: 10000 }),
    forgotPassword: (email: string, turnstileToken?: string) =>
      request<{ message: string }>('/auth/forgot-password', {
        method: 'POST',
        body: { email, turnstileToken },
        timeoutMs: 8000,
      }),
    me: () => request<SessionUser>('/auth/me'),
    updateProfile: (body: {
      name: string;
      phone?: string;
      organizerName?: string;
      slug?: string;
      logoUrl?: string;
      coverUrl?: string;
      city?: string;
      description?: string;
    }) => request<SessionUser>('/auth/profile', { method: 'PUT', body }),
    changePassword: (currentPassword: string, newPassword: string) =>
      request<{ message: string }>('/auth/password', { method: 'PUT', body: { currentPassword, newPassword } }),
  },
  users: {
    listOrganizers: () => request<Organizer[]>('/organizers'),
    getOrganizer: (id: string) => request<Organizer>(`/organizers/${encodeURIComponent(id)}`),
    listStaff: () => request<StaffMember[]>('/staff'),
    staffMe: () => request<StaffMember>('/staff/me'),
    createStaff: (body: { name: string; email: string; password: string; active: boolean; eventIds: string[] }) =>
      request<StaffMember>('/staff', { method: 'POST', body }),
    updateStaff: (id: string, body: { name: string; email: string; password?: string; active: boolean; eventIds: string[] }) =>
      request<StaffMember>(`/staff/${id}`, { method: 'PUT', body }),
    toggleStaff: (id: string) => request<{ id: string; active: boolean }>(`/staff/${id}/toggle`, { method: 'PATCH' }),
    toggleSuspend: (id: string) =>
      request<{ id: string; isSuspended: boolean }>(`/admin/users/${id}/suspend`, { method: 'PATCH' }),
    adminCustomers: () => request<Customer[]>('/admin/customers'),
    toggleVerifyOrganizer: (id: string) =>
      request<{ id: string; verified: boolean }>(`/admin/organizers/${id}/verify`, { method: 'PATCH' }),
    listAuditLogs: (params: { page?: number; limit?: number; q?: string; action?: string } = {}) => {
      const qs = new URLSearchParams();
      if (params.page) qs.set('page', String(params.page));
      if (params.limit) qs.set('limit', String(params.limit));
      if (params.q) qs.set('q', params.q);
      if (params.action) qs.set('action', params.action);
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      return request<PaginatedAuditLogs>(`/admin/audit-logs${suffix}`);
    },
    createAuditLog: (body: { action: string; targetType: string; targetId?: string; summary: string }) =>
      request<AuditLogEntry>('/admin/audit-logs', { method: 'POST', body }),
  },
  uploads: {
    image: async (file: File): Promise<{ url: string; filename: string; contentType: string; size: number }> => {
      const token = getAuthToken();
      const headers: Record<string, string> = {
        'Content-Type': file.type || 'application/octet-stream',
      };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`${API_BASE}/uploads/image`, {
        method: 'POST',
        headers,
        body: file,
      });
      const json = (await res.json().catch(() => null)) as Envelope<{
        url: string;
        filename: string;
        contentType: string;
        size: number;
      }> | null;
      if (!res.ok || !json?.success || !json.data) {
        throw new ApiError(res.status, json?.error?.code ?? 'UPLOAD_FAILED', json?.error?.message ?? 'Gagal mengunggah gambar');
      }
      return json.data;
    },
  },
  events: {
    listCategories: (includeInactive = false) =>
      request<Category[]>(`/categories${includeInactive ? '?includeInactive=true' : ''}`),
    toggleCategory: (id: string) =>
      request<{ id: string; active: boolean }>(`/admin/categories/${id}/toggle`, { method: 'PATCH' }),
    list: (includeDrafts = false) =>
      request<EventItem[]>(`/events${includeDrafts ? '?includeDrafts=true' : ''}`),
    create: (body: Record<string, unknown>) =>
      request<EventItem>('/events', { method: 'POST', body }),
    update: (id: string, body: Record<string, unknown>) =>
      request<EventItem>(`/events/${id}`, { method: 'PUT', body }),
    setStatus: (id: string, status: EventItem['status']) =>
      request<{ id: string; status: string }>(`/events/${id}/status`, { method: 'PATCH', body: { status } }),
    remove: (id: string) =>
      request<{ id: string; deleted: boolean }>(`/events/${id}`, { method: 'DELETE' }),
    upsertTicket: (eventId: string, ticket: Partial<TicketCategory>) =>
      request<TicketCategory>(`/events/${eventId}/tickets`, { method: 'POST', body: ticket }),
  },
  search: {
    trending: () => request<{ query: string; searchCount: number }[]>('/search/trending'),
    track: (query: string) =>
      request<{ query?: string; searchCount?: number; tracked?: boolean }>('/search/track', {
        method: 'POST',
        body: { query },
      }),
  },
  storefront: {
    list: (includeInactive = false) =>
      request<StorefrontBundle>(`/storefront${includeInactive ? '?includeInactive=true' : ''}`),
    create: (body: {
      section: StorefrontSection;
      title: string;
      subtitle?: string;
      imageUrl: string;
      mobileUrl?: string;
      linkUrl?: string;
      meta?: Record<string, string>;
      sortOrder?: number;
      active?: boolean;
    }) => request<StorefrontAsset>('/admin/storefront', { method: 'POST', body }),
    update: (
      id: string,
      body: {
        section: StorefrontSection;
        title: string;
        subtitle?: string;
        imageUrl: string;
        mobileUrl?: string;
        linkUrl?: string;
        meta?: Record<string, string>;
        sortOrder?: number;
        active?: boolean;
      },
    ) => request<StorefrontAsset>(`/admin/storefront/${id}`, { method: 'PUT', body }),
    toggle: (id: string) =>
      request<{ id: string; active: boolean }>(`/admin/storefront/${id}/toggle`, { method: 'PATCH' }),
    remove: (id: string) =>
      request<{ id: string; deleted: boolean }>(`/admin/storefront/${id}`, { method: 'DELETE' }),
  },
  bookings: {
    create: (
      body: {
        ticketCategoryId: string;
        qty: number;
        buyerName: string;
        buyerEmail: string;
        buyerPhone: string;
        participantNames: string[];
        voucherCode?: string;
      },
      idempotencyKey: string,
    ) => request<ApiBooking>('/bookings', { method: 'POST', body, idempotencyKey }),
    mine: () => request<ApiBooking[]>('/bookings/mine'),
    lookup: (orderCode: string) => request<ApiBooking>(`/bookings/lookup/${encodeURIComponent(orderCode)}`),
    cancel: (orderCode: string) =>
      request<{ orderCode: string; status: string }>(`/bookings/${encodeURIComponent(orderCode)}/cancel`, {
        method: 'POST',
      }),
    listVouchers: () => request<Voucher[]>('/vouchers'),
    createVoucher: (body: { code: string; type: 'percent' | 'flat'; value: number; quota: number; eventId?: string | null }) =>
      request<Voucher>('/vouchers', { method: 'POST', body }),
    toggleVoucher: (id: string) =>
      request<{ id: string; active: boolean }>(`/vouchers/${id}/toggle`, { method: 'PATCH' }),
    validateVoucher: (code: string, eventId: string, subtotal: number) =>
      request<{ voucher: Voucher; discount: number }>('/vouchers/validate', {
        method: 'POST',
        body: { code, eventId, subtotal },
      }),
  },
  payments: {
    charge: (
      body: {
        bookingId: string;
        orderCode: string;
        organizerId: string;
        eventId: string;
        ticketCategoryId: string;
        ticketName: string;
        qty: number;
        buyerName: string;
        buyerEmail: string;
        participants: { seqNo: number; participantName: string; participantEmail: string }[];
        paymentMethod: string;
        paymentChannel?: string;
        grossAmount: number;
        serviceFee: number;
        expiresAt: string;
        paymentSignature: string;
      },
      idempotencyKey: string,
    ) => request<ApiPayment>('/payments/charge', { method: 'POST', body, idempotencyKey, timeoutMs: 12000 }),
    getByOrder: (orderCode: string) => request<ApiPayment>(`/payments/${encodeURIComponent(orderCode)}`),
    cancel: (orderCode: string) =>
      request<{ orderCode: string; status: string }>(`/payments/${encodeURIComponent(orderCode)}/cancel`, {
        method: 'POST',
      }),
    simulatePay: (orderCode: string) =>
      request<{ orderCode: string; status: string }>(`/payments/${encodeURIComponent(orderCode)}/simulate-pay`, {
        method: 'POST',
      }),
    list: () => request<ApiPayment[]>('/payments'),
    listRefunds: () => request<{ id: string; orderCode: string; status: string }[]>('/refunds'),
    requestRefund: (orderCode: string, reason: string) =>
      request<{ id: string; status: string }>('/refunds/request', {
        method: 'POST',
        body: { orderCode, reason },
        idempotencyKey: newIdempotencyKey('ref'),
      }),
    decideRefund: (id: string, decision: 'approved' | 'rejected') =>
      request<{ id: string; status: string }>(`/refunds/${id}/decide`, { method: 'POST', body: { decision } }),
    listWithdrawals: () =>
      request<
        {
          id: string;
          organizerId: string;
          organizerName: string;
          amount: number;
          bankCode: string;
          accountNumber: string;
          status: Withdrawal['status'];
          createdAt: string;
        }[]
      >('/withdrawals'),
    requestWithdrawal: (body: {
      organizerName?: string;
      amount: number;
      bankCode: string;
      accountNumber: string;
      accountHolderName: string;
    }) => request<unknown>('/withdrawals', { method: 'POST', body }),
    decideWithdrawal: (id: string, decision: 'processed' | 'rejected') =>
      request<{ id: string; status: string }>(`/withdrawals/${id}/decide`, { method: 'POST', body: { decision } }),
    myWallet: () => request<OrganizerWalletState>('/wallets/me'),
    getSettings: () => request<PlatformSettings>('/settings'),
    updateSettings: (body: PlatformSettings) => request<PlatformSettings>('/admin/settings', { method: 'PUT', body }),
  },
  tickets: {
    mine: () => request<ApiTicket[]>('/tickets/mine'),
    byOrder: (orderCode: string) => request<ApiTicket[]>(`/tickets/order/${encodeURIComponent(orderCode)}`),
    attendees: () => request<Attendee[]>('/tickets/attendees'),
    issueInvitations: (body: {
      recipientName: string;
      recipientEmail: string;
      eventId: string;
      ticketCategoryId: string;
      ticketName: string;
      qty: number;
    }) => request<ApiTicket[]>('/tickets/invitations', { method: 'POST', body }),
    scan: (code: string, eventId: string) =>
      request<{ status: 'valid' | 'used' | 'invalid'; message: string; attendee?: Attendee | null }>('/tickets/scan', {
        method: 'POST',
        body: { code, eventId },
      }),
    scanLogs: () => request<ScanLog[]>('/tickets/scan-logs'),
  },
  notifications: {
    submitContact: (body: { name: string; email: string; topic: string; message: string; turnstileToken?: string }) =>
      request<unknown>('/notifications/contact', { method: 'POST', body, timeoutMs: 8000 }),
  },
  blog: {
    list: (params?: { category?: string; q?: string; includeDrafts?: boolean }) => {
      const qs = new URLSearchParams();
      if (params?.category) qs.set('category', params.category);
      if (params?.q) qs.set('q', params.q);
      if (params?.includeDrafts) qs.set('includeDrafts', 'true');
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      return request<BlogPost[]>(`/blog${suffix}`);
    },
    getBySlug: (slug: string) => request<BlogPost>(`/blog/${encodeURIComponent(slug)}`),
    create: (body: {
      slug?: string;
      title: string;
      titleId?: string;
      excerpt: string;
      excerptId?: string;
      content: string;
      contentId?: string;
      category: string;
      coverImage: string;
      authorName: string;
      authorRole: string;
      readMinutes: number;
      featured: boolean;
      published: boolean;
    }) => request<BlogPost>('/admin/blog', { method: 'POST', body }),
    update: (
      id: string,
      body: {
        title: string;
        titleId?: string;
        excerpt: string;
        excerptId?: string;
        content: string;
        contentId?: string;
        category: string;
        coverImage: string;
        authorName: string;
        authorRole: string;
        readMinutes: number;
        featured: boolean;
        published: boolean;
      },
    ) => request<BlogPost>(`/admin/blog/${id}`, { method: 'PUT', body }),
    toggle: (id: string) => request<{ id: string; published: boolean }>(`/admin/blog/${id}/toggle`, { method: 'PATCH' }),
    remove: (id: string) => request<{ deleted: string }>(`/admin/blog/${id}`, { method: 'DELETE' }),
  },
  architecture: {
    telemetry: () =>
      request<ArchitectureTelemetryResponse>('/admin/architecture/telemetry', { timeoutMs: 8000 }),
    streamUrl: () => {
      const token = getAuthToken();
      const base = API_BASE.replace(/\/$/, '');
      return `${base}/admin/architecture/stream${token ? `?token=${encodeURIComponent(token)}` : ''}`;
    },
    controlService: (service: string, action: 'start' | 'stop' | 'restart') =>
      request<{ service: string; action: string; status: string; latencyMs?: number | null }>(
        `/admin/architecture/services/${encodeURIComponent(service)}/${action}`,
        { method: 'POST', timeoutMs: 12000 },
      ),
  },
};

export interface ArchitectureSystemMetrics {
  hostname: string;
  os: string;
  cpuCores: number;
  cpuUsagePercent: number;
  memoryUsedMb: number;
  memoryTotalMb: number;
  memoryUsagePercent: number;
  diskUsedGb: number;
  diskTotalGb: number;
  diskUsagePercent: number;
  uptimeSeconds: number;
  loadAvg?: string | null;
}

export interface ArchitectureServiceTelemetry {
  name: string;
  port: number;
  status: 'ok' | 'degraded' | 'down';
  latencyMs?: number | null;
  pid?: number | null;
  memoryMb?: number | null;
  controllable: boolean;
  requestsTotal: number;
  errorsTotal: number;
}

export interface ArchitectureInfraTelemetry {
  name: string;
  label: string;
  port: number;
  status: 'ok' | 'down';
  latencyMs?: number | null;
  detail: string;
}

export interface ArchitectureLiveTrace {
  id: string;
  timestamp: string;
  method: string;
  path: string;
  service: string;
  status: number;
  latencyMs: number;
  flowKey: string;
  label: string;
  nodes: string[];
  isAction?: boolean;
}

export interface ArchitectureTelemetryResponse {
  timestamp: string;
  system: ArchitectureSystemMetrics;
  gatewayUptimeSeconds: number;
  traffic: {
    totalRequests: number;
    totalErrors: number;
    requestsPerMinute: number;
  };
  services: ArchitectureServiceTelemetry[];
  infrastructure: ArchitectureInfraTelemetry[];
  recentTraces: ArchitectureLiveTrace[];
}
