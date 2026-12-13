import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  Attendee,
  Category,
  Customer,
  EventItem,
  Organizer,
  OrganizerWalletState,
  PaymentStatus,
  PlatformSettings,
  ScanLog,
  SessionUser,
  StaffMember,
  StorefrontAsset,
  StorefrontBundle,
  StorefrontSection,
  TicketCategory,
  Transaction,
  Voucher,
  Withdrawal,
} from '../types';
import { formatDateTime, PLATFORM_COMMISSION, SERVICE_FEE_PER_TICKET } from '../utils';
import { api, ApiError, getAuthToken, onServiceUnavailable, setAuthToken } from '../lib/api';

export interface Toast {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

export interface ScanResult {
  status: 'valid' | 'used' | 'invalid';
  message: string;
  attendee?: Attendee;
}

const EMPTY_STOREFRONT: StorefrontBundle = {
  promoBanners: [],
  screenMovies: [],
  featuredCities: [],
  paymentMethods: [],
  creatorInsights: [],
  creatorTestimonials: [],
  items: [],
};

const DEFAULT_SETTINGS: PlatformSettings = {
  commissionPct: PLATFORM_COMMISSION * 100,
  serviceFeePerTicket: SERVICE_FEE_PER_TICKET,
  minWithdraw: 100000,
  supportEmail: 'support@farnovix.web.id',
  requireOtp: true,
  autoApproveEvent: false,
  maintenanceMode: false,
};

interface AppState {
  user: SessionUser | null;
  apiOnline: boolean;
  hydrated: boolean;
  syncing: boolean;
  lastSyncedAt: string | null;
  degradedServices: string[];
  events: EventItem[];
  storefront: StorefrontBundle;
  transactions: Transaction[];
  attendees: Attendee[];
  staff: StaffMember[];
  withdrawals: Withdrawal[];
  vouchers: Voucher[];
  scanLogs: ScanLog[];
  organizers: Organizer[];
  customers: Customer[];
  categories: Category[];
  trendingSearches: { query: string; searchCount: number }[];
  wallet: OrganizerWalletState | null;
  platformSettings: PlatformSettings;
  suspendedIds: string[];
  toasts: Toast[];
  lang: 'id' | 'en';

  hydrateFromApi: () => Promise<void>;
  refreshTrendingSearches: () => Promise<void>;
  trackSearch: (query: string) => void;
  markServiceDegraded: (service: string) => void;
  clearDegraded: () => void;
  login: (user: SessionUser, token?: string) => void;
  logout: () => void;
  setLang: (lang: 'id' | 'en') => void;
  saveEvent: (event: EventItem) => void;
  deleteEvent: (id: string) => void;
  setEventStatus: (id: string, status: EventItem['status']) => void;
  upsertTicket: (eventId: string, ticket: TicketCategory) => void;
  createStorefrontAsset: (input: {
    section: StorefrontSection;
    title: string;
    subtitle?: string;
    imageUrl: string;
    mobileUrl?: string;
    linkUrl?: string;
    meta?: Record<string, string>;
    sortOrder?: number;
    active?: boolean;
  }) => Promise<StorefrontAsset | null>;
  updateStorefrontAsset: (
    id: string,
    input: {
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
  ) => Promise<StorefrontAsset | null>;
  toggleStorefrontAsset: (id: string) => Promise<void>;
  deleteStorefrontAsset: (id: string) => Promise<void>;
  placeOrder: (tx: Transaction, attendees: Attendee[]) => void;
  addAttendees: (attendees: Attendee[], eventId: string, soldDelta: number, ticketId: string) => void;
  setTransactionStatus: (id: string, status: PaymentStatus) => void;
  requestRefund: (orderCode: string, reason: string) => Promise<boolean>;
  upsertStaff: (s: StaffMember) => void;
  toggleStaff: (id: string) => void;
  upsertVoucher: (v: Voucher) => void;
  toggleVoucher: (id: string) => void;
  requestWithdraw: (w: Withdrawal) => void;
  updateWithdrawal: (id: string, status: Withdrawal['status']) => void;
  toggleVerified: (id: string) => void;
  toggleCategory: (id: string) => void;
  toggleSuspend: (id: string) => void;
  scanTicket: (code: string, staffId: string, eventId?: string) => ScanResult;
  scanTicketAsync: (code: string, staffId: string, eventId: string) => Promise<ScanResult>;
  notify: (type: Toast['type'], message: string) => void;
  dismissToast: (id: string) => void;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function rebuildStorefront(items: StorefrontAsset[]): StorefrontBundle {
  const sorted = [...items].sort((a, b) => a.sortOrder - b.sortOrder);
  return {
    promoBanners: sorted.filter((i) => i.section === 'promo_banner' && i.active),
    screenMovies: sorted.filter((i) => i.section === 'screen_movie' && i.active),
    featuredCities: sorted.filter((i) => i.section === 'featured_city' && i.active),
    paymentMethods: sorted.filter((i) => i.section === 'payment_method' && i.active),
    creatorInsights: sorted.filter((i) => i.section === 'creator_insight' && i.active),
    creatorTestimonials: sorted.filter((i) => i.section === 'creator_testimonial' && i.active),
    items: sorted,
  };
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      user: null,
      apiOnline: false,
      hydrated: false,
      syncing: false,
      lastSyncedAt: null,
      degradedServices: [],
      events: [],
      storefront: EMPTY_STOREFRONT,
      transactions: [],
      attendees: [],
      staff: [],
      withdrawals: [],
      vouchers: [],
      scanLogs: [],
      organizers: [],
      customers: [],
      categories: [],
      trendingSearches: [],
      wallet: null,
      platformSettings: DEFAULT_SETTINGS,
      suspendedIds: [],
      toasts: [],
      lang: 'en',

      markServiceDegraded: (service) =>
        set((s) => ({
          degradedServices: s.degradedServices.includes(service)
            ? s.degradedServices
            : [...s.degradedServices, service],
        })),
      clearDegraded: () => set({ degradedServices: [] }),

      refreshTrendingSearches: async () => {
        try {
          const list = await api.search.trending();
          set({ trendingSearches: list });
        } catch {
          // keep current trending list if transient failure
        }
      },

      trackSearch: (query) => {
        const cleaned = query.trim();
        if (cleaned.length < 2) return;
        void api.search
          .track(cleaned)
          .then(() => api.search.trending())
          .then((list) => set({ trendingSearches: list }))
          .catch(() => {});
      },

      hydrateFromApi: async () => {
        set({ syncing: true });
        try {
          const user = get().user;
          const isAdmin = user?.role === 'admin';
          const includeDrafts = isAdmin || user?.role === 'organizer';

          const [eventsRes, catsRes, orgsRes, storefrontRes, settingsRes, trendingRes] = await Promise.allSettled([
            api.events.list(includeDrafts),
            api.events.listCategories(isAdmin),
            api.users.listOrganizers(),
            api.storefront.list(isAdmin),
            api.payments.getSettings(),
            api.search.trending(),
          ]);

          let anySuccess = false;
          const patch: Partial<AppState> = { hydrated: true, lastSyncedAt: new Date().toISOString() };

          if (eventsRes.status === 'fulfilled') {
            patch.events = eventsRes.value;
            anySuccess = true;
          }
          if (catsRes.status === 'fulfilled') {
            patch.categories = catsRes.value;
            anySuccess = true;
          }
          if (orgsRes.status === 'fulfilled') {
            patch.organizers = orgsRes.value;
            anySuccess = true;
          }
          if (storefrontRes.status === 'fulfilled') {
            patch.storefront = rebuildStorefront(storefrontRes.value.items);
            anySuccess = true;
          }
          if (settingsRes.status === 'fulfilled') {
            patch.platformSettings = settingsRes.value;
            anySuccess = true;
          }
          if (trendingRes.status === 'fulfilled') {
            patch.trendingSearches = trendingRes.value;
            anySuccess = true;
          }

          if (anySuccess) {
            patch.apiOnline = true;
          }
          set(patch);

          // Hydrate authenticated user's bookings/tickets/wallet & role views strictly from DB
          if (anySuccess && getAuthToken() && user) {
            const [mineBookings, mineTickets, vouchersRes, staffRes, logsRes, customersRes, wdRes, walletRes] =
              await Promise.allSettled([
                user.role === 'admin' || user.role === 'organizer'
                  ? api.payments.list().then((pays) =>
                      pays.map((p) => ({
                        id: p.bookingId,
                        orderCode: p.orderCode,
                        organizerId: p.organizerId,
                        eventId: p.eventId,
                        ticketCategoryId: p.ticketCategoryId,
                        ticketName: p.ticketName,
                        buyerName: p.buyerName,
                        buyerEmail: p.buyerEmail,
                        buyerPhone: '',
                        qty: p.qty,
                        unitPrice: Math.round(p.grossAmount / Math.max(1, p.qty)),
                        subtotal: Math.max(0, p.grossAmount - p.serviceFee),
                        discount: 0,
                        fee: p.serviceFee,
                        total: p.grossAmount,
                        status: p.status,
                        expiresAt: p.expiresAt,
                        createdAt: p.createdAt,
                        participants: [],
                        paymentSignature: '',
                      })),
                    )
                  : api.bookings.mine(),
                user.role === 'customer' ? api.tickets.mine() : api.tickets.attendees(),
                user.role === 'organizer' || user.role === 'admin'
                  ? api.bookings.listVouchers()
                  : Promise.resolve([] as Voucher[]),
                user.role === 'organizer' || user.role === 'admin'
                  ? api.users.listStaff()
                  : user.role === 'staff'
                    ? api.users.staffMe().then((m) => [m])
                    : Promise.resolve([] as StaffMember[]),
                user.role === 'staff' || user.role === 'organizer' || user.role === 'admin'
                  ? api.tickets.scanLogs()
                  : Promise.resolve([] as ScanLog[]),
                user.role === 'admin' ? api.users.adminCustomers() : Promise.resolve([] as Customer[]),
                user.role === 'organizer' || user.role === 'admin'
                  ? api.payments.listWithdrawals()
                  : Promise.resolve([]),
                user.role === 'organizer' ? api.payments.myWallet() : Promise.resolve(null),
              ]);

            const authPatch: Partial<AppState> = {};
            if (mineBookings.status === 'fulfilled') {
              authPatch.transactions = mineBookings.value.map((b) => ({
                id: b.id,
                code: b.orderCode,
                buyerName: b.buyerName,
                buyerEmail: b.buyerEmail,
                eventId: b.eventId,
                ticketId: b.ticketCategoryId,
                ticketName: b.ticketName,
                qty: b.qty,
                subtotal: b.subtotal,
                discount: b.discount,
                fee: b.fee,
                total: b.total,
                status: b.status === 'cancelled' ? 'failed' : b.status,
                method: 'Midtrans',
                createdAt: b.createdAt,
                expiresAt: b.expiresAt,
              }));
            }
            if (mineTickets.status === 'fulfilled') {
              authPatch.attendees = mineTickets.value;
            }
            if (vouchersRes.status === 'fulfilled') {
              authPatch.vouchers = vouchersRes.value.map((v) => ({ ...v, eventId: v.eventId ?? 'all' }));
            }
            if (staffRes.status === 'fulfilled') {
              authPatch.staff = staffRes.value;
            }
            if (logsRes.status === 'fulfilled') {
              authPatch.scanLogs = logsRes.value;
            }
            if (customersRes.status === 'fulfilled') {
              authPatch.customers = customersRes.value;
            }
            if (wdRes.status === 'fulfilled') {
              authPatch.withdrawals = wdRes.value.map((w) => ({
                id: w.id,
                organizerId: w.organizerId,
                organizerName: w.organizerName,
                amount: w.amount,
                date: w.createdAt.slice(0, 10),
                status: w.status,
                bank: `${w.bankCode} - ${w.accountNumber}`,
              }));
            }
            if (walletRes.status === 'fulfilled') {
              authPatch.wallet = walletRes.value;
            }
            if (Object.keys(authPatch).length > 0) set(authPatch);
          }
        } catch {
          set({ hydrated: true });
        } finally {
          set({ syncing: false });
        }
      },

      login: (user, token) => {
        if (token) setAuthToken(token);
        set({
          user,
          transactions: [],
          attendees: [],
          staff: [],
          withdrawals: [],
          vouchers: [],
          scanLogs: [],
          customers: [],
          wallet: null,
        });
        void get().hydrateFromApi();
      },
      logout: () => {
        setAuthToken(null);
        set({
          user: null,
          transactions: [],
          attendees: [],
          staff: [],
          withdrawals: [],
          vouchers: [],
          scanLogs: [],
          customers: [],
          wallet: null,
        });
        void get().hydrateFromApi();
      },
      setLang: (lang) => {
        if (typeof document !== 'undefined') document.documentElement.lang = lang;
        set({ lang });
      },

      saveEvent: (event) => {
        const isExisting = get().events.some((e) => e.id === event.id);
        set((s) => ({
          events: isExisting
            ? s.events.map((e) => (e.id === event.id ? event : e))
            : [event, ...s.events],
        }));
        if (get().apiOnline && getAuthToken()) {
          const payload = {
            title: event.title,
            category: event.category,
            startDate: event.startDate,
            endDate: event.endDate,
            time: event.time,
            venue: event.venue,
            address: event.address,
            city: event.city,
            description: event.description,
            posterFrom: event.posterFrom,
            posterTo: event.posterTo,
            posterImage: event.posterImage,
            bannerImage: event.bannerImage,
            status: event.status,
            featured: event.featured,
            terms: event.terms,
            sponsors: event.sponsors,
            galleryImages: event.galleryImages ?? [],
            tickets: event.tickets.map((t) => ({
              id: UUID_RE.test(t.id) ? t.id : undefined,
              name: t.name,
              price: t.price,
              quota: t.quota,
              saleStart: t.saleStart,
              saleEnd: t.saleEnd,
              active: t.active,
              perks: t.perks,
            })),
          };
          const call = isExisting && UUID_RE.test(event.id)
            ? api.events.update(event.id, payload)
            : api.events.create(payload);
          void call
            .then((saved) => {
              set((s) => ({
                events: s.events.map((e) => (e.id === event.id ? saved : e)),
              }));
            })
            .catch((err) => {
              get().notify('error', err instanceof Error ? err.message : 'Gagal menyimpan event ke server.');
              void get().hydrateFromApi();
            });
        }
      },

      deleteEvent: (id) => {
        set((s) => ({ events: s.events.filter((e) => e.id !== id) }));
        if (get().apiOnline && UUID_RE.test(id)) {
          void api.events.remove(id).catch((err) => {
            get().notify('error', err instanceof Error ? err.message : 'Gagal menghapus event.');
            void get().hydrateFromApi();
          });
        }
      },

      setEventStatus: (id, status) => {
        const ev = get().events.find((e) => e.id === id);
        set((s) => ({ events: s.events.map((e) => (e.id === id ? { ...e, status } : e)) }));
        if (get().apiOnline && UUID_RE.test(id)) {
          void api.events.setStatus(id, status).catch(() => {});
          if (get().user?.role === 'admin') {
            void api.users
              .createAuditLog({
                action: 'event.status',
                targetType: 'event',
                targetId: id,
                summary: `Mengubah status event "${ev?.title ?? id}" menjadi ${status}`,
              })
              .catch(() => {});
          }
        }
      },

      upsertTicket: (eventId, ticket) => {
        set((s) => ({
          events: s.events.map((e) => {
            if (e.id !== eventId) return e;
            const exists = e.tickets.some((t) => t.id === ticket.id);
            return {
              ...e,
              tickets: exists ? e.tickets.map((t) => (t.id === ticket.id ? ticket : t)) : [...e.tickets, ticket],
            };
          }),
        }));
        if (get().apiOnline && UUID_RE.test(eventId)) {
          void api.events
            .upsertTicket(eventId, {
              ...ticket,
              id: UUID_RE.test(ticket.id) ? ticket.id : undefined,
            })
            .catch(() => {});
        }
      },

      createStorefrontAsset: async (input) => {
        try {
          const created = await api.storefront.create(input);
          set((s) => ({ storefront: rebuildStorefront([...s.storefront.items, created]) }));
          void api.users
            .createAuditLog({
              action: 'storefront.create',
              targetType: 'storefront_asset',
              targetId: created.id,
              summary: `Menambah media ${created.section}: "${created.title}"`,
            })
            .catch(() => {});
          get().notify('success', `Media "${created.title}" berhasil ditambahkan ke database.`);
          return created;
        } catch (err) {
          get().notify('error', err instanceof Error ? err.message : 'Gagal menambah media.');
          return null;
        }
      },

      updateStorefrontAsset: async (id, input) => {
        try {
          const updated = await api.storefront.update(id, input);
          set((s) => ({
            storefront: rebuildStorefront(s.storefront.items.map((x) => (x.id === id ? updated : x))),
          }));
          void api.users
            .createAuditLog({
              action: 'storefront.update',
              targetType: 'storefront_asset',
              targetId: id,
              summary: `Memperbarui media ${updated.section}: "${updated.title}"`,
            })
            .catch(() => {});
          get().notify('success', `Media "${updated.title}" diperbarui.`);
          return updated;
        } catch (err) {
          get().notify('error', err instanceof Error ? err.message : 'Gagal memperbarui media.');
          return null;
        }
      },

      toggleStorefrontAsset: async (id) => {
        try {
          const res = await api.storefront.toggle(id);
          set((s) => ({
            storefront: rebuildStorefront(
              s.storefront.items.map((x) => (x.id === id ? { ...x, active: res.active } : x)),
            ),
          }));
        } catch (err) {
          get().notify('error', err instanceof Error ? err.message : 'Gagal mengubah status media.');
        }
      },

      deleteStorefrontAsset: async (id) => {
        try {
          await api.storefront.remove(id);
          set((s) => ({
            storefront: rebuildStorefront(s.storefront.items.filter((x) => x.id !== id)),
          }));
          void api.users
            .createAuditLog({
              action: 'storefront.delete',
              targetType: 'storefront_asset',
              targetId: id,
              summary: `Menghapus media storefront ${id}`,
            })
            .catch(() => {});
          get().notify('success', 'Media dihapus dari database.');
        } catch (err) {
          get().notify('error', err instanceof Error ? err.message : 'Gagal menghapus media.');
        }
      },

      placeOrder: (tx, attendees) =>
        set((s) => ({
          transactions: [tx, ...s.transactions.filter((x) => x.code !== tx.code)],
          attendees: [...attendees, ...s.attendees.filter((a) => a.orderCode !== tx.code)],
          events: s.events.map((e) =>
            e.id !== tx.eventId
              ? e
              : { ...e, tickets: e.tickets.map((t) => (t.id === tx.ticketId ? { ...t, sold: t.sold + tx.qty } : t)) },
          ),
        })),

      addAttendees: (attendees, eventId, soldDelta, ticketId) => {
        set((s) => ({
          attendees: [...attendees, ...s.attendees],
          events: s.events.map((e) =>
            e.id !== eventId
              ? e
              : { ...e, tickets: e.tickets.map((t) => (t.id === ticketId ? { ...t, sold: t.sold + soldDelta } : t)) },
          ),
        }));
        const first = attendees[0];
        if (get().apiOnline && first && UUID_RE.test(eventId) && UUID_RE.test(ticketId)) {
          void api.tickets
            .issueInvitations({
              recipientName: first.name,
              recipientEmail: first.email,
              eventId,
              ticketCategoryId: ticketId,
              ticketName: first.ticketName,
              qty: attendees.length,
            })
            .then(() => get().hydrateFromApi())
            .catch((err) => {
              get().notify('error', err instanceof Error ? err.message : 'Gagal menerbitkan tiket undangan.');
              void get().hydrateFromApi();
            });
        }
      },

      setTransactionStatus: (id, status) => {
        const tx = get().transactions.find((t) => t.id === id || t.code === id);
        set((s) => ({
          transactions: s.transactions.map((t) => (t.id === id || t.code === id ? { ...t, status } : t)),
          attendees: s.attendees.map((a) => (tx && a.orderCode === tx.code ? { ...a, paymentStatus: status } : a)),
        }));
        if (get().apiOnline && getAuthToken() && tx && (status === 'refunded' || status === 'paid')) {
          const decision = status === 'refunded' ? 'approved' : 'rejected';
          void api.payments
            .listRefunds()
            .then((list) => {
              const match = list.find(
                (r) => r.orderCode.toUpperCase() === tx.code.toUpperCase() && r.status === 'requested',
              );
              if (match) {
                if (get().user?.role === 'admin') {
                  void api.users
                    .createAuditLog({
                      action: `refund.${decision}`,
                      targetType: 'refund',
                      targetId: match.id,
                      summary: `Admin ${decision === 'approved' ? 'menyetujui' : 'menolak'} refund pesanan ${tx.code}`,
                    })
                    .catch(() => {});
                }
                return api.payments.decideRefund(match.id, decision);
              }
            })
            .catch(() => {});
        }
      },

      requestRefund: async (orderCode, reason) => {
        if (get().apiOnline && getAuthToken()) {
          try {
            await api.payments.requestRefund(orderCode, reason);
          } catch (err) {
            if (err instanceof ApiError && err.status !== 0) {
              get().notify('error', err.message);
              return false;
            }
          }
        }
        get().setTransactionStatus(orderCode, 'refund_requested');
        get().notify('success', `Permintaan refund untuk ${orderCode} telah diajukan.`);
        return true;
      },

      upsertStaff: (member) => {
        const exists = get().staff.some((m) => m.id === member.id);
        set((s) => ({
          staff: exists ? s.staff.map((m) => (m.id === member.id ? member : m)) : [member, ...s.staff],
        }));
        if (get().apiOnline && getAuthToken() && exists && UUID_RE.test(member.id)) {
          void api.users
            .updateStaff(member.id, member)
            .then(() => get().hydrateFromApi())
            .catch((err) => {
              get().notify('error', err instanceof Error ? err.message : 'Gagal memperbarui staff.');
              void get().hydrateFromApi();
            });
        }
      },

      toggleStaff: (id) => {
        set((s) => ({ staff: s.staff.map((m) => (m.id === id ? { ...m, active: !m.active } : m)) }));
        if (get().apiOnline && UUID_RE.test(id)) void api.users.toggleStaff(id).catch(() => {});
      },

      upsertVoucher: (v) => {
        const exists = get().vouchers.some((x) => x.id === v.id);
        set((s) => ({
          vouchers: exists ? s.vouchers.map((x) => (x.id === v.id ? v : x)) : [v, ...s.vouchers],
        }));
        if (get().apiOnline && getAuthToken() && !exists) {
          void api.bookings
            .createVoucher({
              code: v.code,
              type: v.type,
              value: v.value,
              quota: v.quota,
              eventId: v.eventId === 'all' ? null : v.eventId,
            })
            .then(() => get().hydrateFromApi())
            .catch((err) => {
              get().notify('error', err instanceof Error ? err.message : 'Gagal menyimpan voucher.');
              void get().hydrateFromApi();
            });
        }
      },

      toggleVoucher: (id) => {
        set((s) => ({ vouchers: s.vouchers.map((v) => (v.id === id ? { ...v, active: !v.active } : v)) }));
        if (get().apiOnline && UUID_RE.test(id)) void api.bookings.toggleVoucher(id).catch(() => {});
      },

      requestWithdraw: (w) => {
        set((s) => ({ withdrawals: [w, ...s.withdrawals] }));
        if (get().apiOnline && getAuthToken()) {
          const [bankCode = 'BCA', accountNumber = '00000000'] = w.bank.split('-').map((x) => x.trim());
          void api.payments
            .requestWithdrawal({
              organizerName: w.organizerName,
              amount: w.amount,
              bankCode,
              accountNumber,
              accountHolderName: w.organizerName,
            })
            .then(() => get().hydrateFromApi())
            .catch((err) => {
              get().notify('error', err instanceof Error ? err.message : 'Gagal menyimpan voucher.');
              void get().hydrateFromApi();
            });
        }
      },

      updateWithdrawal: (id, status) => {
        set((s) => ({ withdrawals: s.withdrawals.map((w) => (w.id === id ? { ...w, status } : w)) }));
        if (get().apiOnline && getAuthToken() && UUID_RE.test(id) && (status === 'processed' || status === 'rejected')) {
          void api.payments.decideWithdrawal(id, status).then(() => get().hydrateFromApi()).catch(() => {});
          if (get().user?.role === 'admin') {
            void api.users
              .createAuditLog({
                action: `withdrawal.${status}`,
                targetType: 'withdrawal',
                targetId: id,
                summary: `Admin ${status === 'processed' ? 'memproses' : 'menolak'} pencairan dana ${id}`,
              })
              .catch(() => {});
          }
        }
      },

      toggleVerified: (id) => {
        set((s) => ({ organizers: s.organizers.map((o) => (o.id === id ? { ...o, verified: !o.verified } : o)) }));
        if (get().apiOnline && UUID_RE.test(id)) void api.users.toggleVerifyOrganizer(id).catch(() => {});
      },

      toggleCategory: (id) => {
        set((s) => ({ categories: s.categories.map((c) => (c.id === id ? { ...c, active: c.active === false } : c)) }));
        if (get().apiOnline) void api.events.toggleCategory(id).catch(() => {});
      },

      toggleSuspend: (id) => {
        set((s) => ({
          suspendedIds: s.suspendedIds.includes(id)
            ? s.suspendedIds.filter((x) => x !== id)
            : [...s.suspendedIds, id],
        }));
        if (get().apiOnline && UUID_RE.test(id)) void api.users.toggleSuspend(id).catch(() => {});
      },

      scanTicket: (rawCode, staffId, eventId) => {
        const trimmed = rawCode.trim();
        const code = trimmed.startsWith('FNX|') ? (trimmed.split('|')[1] ?? trimmed).toUpperCase() : trimmed.toUpperCase();
        const { attendees, staff, scanLogs } = get();
        const member = staff.find((m) => m.id === staffId);
        const attendee = attendees.find((a) => a.ticketCode.toUpperCase() === code);
        const now = new Date().toISOString();

        let result: ScanResult;
        if (!attendee) {
          result = { status: 'invalid', message: 'Kode tiket tidak ditemukan di sistem.' };
        } else if (attendee.paymentStatus !== 'paid') {
          result = { status: 'invalid', attendee, message: 'Pembayaran tiket belum lunas atau sedang diproses refund.' };
        } else if (!member || !member.eventIds.includes(attendee.eventId) || (eventId && eventId !== attendee.eventId)) {
          result = { status: 'invalid', attendee, message: 'Tiket tidak sesuai dengan event yang sedang di-scan.' };
        } else if (attendee.checkedIn) {
          result = {
            status: 'used',
            attendee,
            message: `Tiket sudah digunakan pada ${formatDateTime(attendee.checkedInAt ?? now)}.`,
          };
        } else {
          result = { status: 'valid', attendee, message: 'Check-in berhasil. Selamat datang!' };
        }

        const log: ScanLog = {
          id: `scan-${Date.now()}`,
          ticketCode: code,
          attendeeName: attendee?.name ?? '-',
          eventId: attendee?.eventId ?? eventId ?? '-',
          result: result.status,
          time: now,
          staffId,
        };
        set((s) => ({
          attendees:
            result.status === 'valid'
              ? s.attendees.map((a) => (a.ticketCode.toUpperCase() === code ? { ...a, checkedIn: true, checkedInAt: now } : a))
              : s.attendees,
          scanLogs: [log, ...scanLogs],
        }));
        return result;
      },

      scanTicketAsync: async (rawCode, staffId, eventId) => {
        if (!getAuthToken() || !UUID_RE.test(eventId)) {
          return { status: 'invalid', message: 'Pilih event yang valid dan pastikan kamu sudah login sebagai staf.' };
        }
        try {
          const res = await api.tickets.scan(rawCode, eventId);
          const now = new Date().toISOString();
          const att = res.attendee ?? undefined;
          const log: ScanLog = {
            id: `scan-${Date.now()}`,
            ticketCode: att?.ticketCode ?? rawCode.trim().toUpperCase(),
            attendeeName: att?.name ?? '-',
            eventId,
            result: res.status,
            time: now,
            staffId,
          };
          set((s) => ({
            attendees:
              res.status === 'valid' && att
                ? s.attendees.map((a) => (a.ticketCode === att.ticketCode ? { ...a, checkedIn: true, checkedInAt: now } : a))
                : s.attendees,
            scanLogs: [log, ...s.scanLogs],
          }));
          return { status: res.status, message: res.message, attendee: att };
        } catch (err) {
          return {
            status: 'invalid',
            message:
              err instanceof ApiError
                ? err.message
                : 'Gagal terhubung ke server check-in (ticket-service). Coba scan ulang.',
          };
        }
      },

      notify: (type, message) => {
        const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        set((s) => ({ toasts: [...s.toasts, { id, type, message }].slice(-4) }));
      },
      dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
    }),
    {
      name: 'farnovix-web-state',
      version: 5,
      migrate: (persistedState: unknown, version: number) => {
        const state = (persistedState as Partial<AppState> | undefined) ?? {};
        if (version < 5) {
          return { ...state, lang: 'en' as const };
        }
        return state;
      },
      partialize: (s) => ({
        user: s.user,
        lang: s.lang,
      }),
    },
  ),
);

onServiceUnavailable((service) => {
  useAppStore.getState().markServiceDegraded(service);
});

/** Organizer yang sedang login (dari JWT session DB). */
export const useOrganizerId = () => useAppStore((s) => s.user?.organizerId ?? '');
