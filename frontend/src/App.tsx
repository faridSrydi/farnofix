import { Suspense, lazy, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import PublicLayout from './layouts/PublicLayout';
import DashboardLayout from './layouts/DashboardLayout';
import { ADMIN_NAV, ORGANIZER_NAV, STAFF_NAV } from './layouts/navConfig';
import RequireRole from './routes/RequireRole';
import { ToastViewport } from './components/ui/Toast';
import { useAppStore } from './store/useAppStore';

import Home from './pages/public/Home';
import { Explore, Categories } from './pages/public/Explore';
import EventDetail from './pages/public/EventDetail';
import OrganizerProfile from './pages/public/OrganizerProfile';
import CreatorPage from './pages/public/CreatorPage';
import Checkout from './pages/public/Checkout';
import MyTicket from './pages/public/MyTicket';
import { InfoPage, NotFound } from './pages/public/InfoPages';
import { BlogListPage, BlogDetailPage } from './pages/public/BlogPage';
import { Login, Register, ForgotPassword } from './pages/auth/AuthPages';

import OrganizerOverview from './pages/organizer/OrganizerOverview';
import { MyEvents, CreateEvent, TicketManagement } from './pages/organizer/EventPages';
import { Attendees, Orders, CheckinReport, Vouchers, Invitations, StaffManagement } from './pages/organizer/OperationsPages';
import { SalesReport, Balance, Withdraw, OrganizerSettings } from './pages/organizer/FinancePages';

import { StaffOverview, EventAssigned, CheckinHistory, StaffProfile } from './pages/staff/StaffPages';
import StaffScanner from './pages/staff/StaffScanner';

import AdminOverview from './pages/admin/AdminOverview';
import { AdminTablePage } from './pages/admin/AdminDataPages';
import { AdminRevenue, AdminReports, AdminSettings } from './pages/admin/AdminFinancePages';
import AdminMediaPage from './pages/admin/AdminMediaPage';
import AdminBlogPage from './pages/admin/AdminBlogPage';
import AdminAuditLogPage from './pages/admin/AdminAuditLogPage';

const AdminArchitecturePage = lazy(() => import('./pages/admin/AdminArchitecturePage'));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);
  return null;
}

export default function App() {
  const hydrateFromApi = useAppStore((s) => s.hydrateFromApi);
  const lang = useAppStore((s) => s.lang);
  useEffect(() => {
    void hydrateFromApi();
  }, [hydrateFromApi]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title =
      lang === 'en'
        ? 'Farnovix - Discover and Book Event Tickets'
        : 'Farnovix - Temukan dan Pesan Tiket Event';
  }, [lang]);

  return (
    <MotionConfig reducedMotion="user">
      <ScrollToTop />
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<Home />} />
          <Route path="explore" element={<Explore />} />
          <Route path="categories" element={<Categories />} />
          <Route path="event/:slug" element={<EventDetail />} />
          <Route path="organizers/:slug" element={<OrganizerProfile />} />
          <Route path="creator" element={<CreatorPage />} />
          <Route path="blog" element={<BlogListPage />} />
          <Route path="blog/:slug" element={<BlogDetailPage />} />
          <Route path="checkout" element={<Checkout />} />
          <Route path="my-ticket" element={<MyTicket />} />
          <Route path="about" element={<InfoPage page="about" />} />
          <Route path="faq" element={<InfoPage page="faq" />} />
          <Route path="contact" element={<InfoPage page="contact" />} />
          <Route path="terms" element={<InfoPage page="terms" />} />
          <Route path="privacy" element={<InfoPage page="privacy" />} />
          <Route path="help" element={<InfoPage page="help" />} />
        </Route>

        {/* Standalone Auth pages (logo di tengah atas, maskot kiri, tanpa navbar & footer) */}
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />

        <Route
          path="/organizer"
          element={<RequireRole role="organizer"><DashboardLayout config={ORGANIZER_NAV} /></RequireRole>}
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<OrganizerOverview />} />
          <Route path="my-events" element={<MyEvents />} />
          <Route path="create-event" element={<CreateEvent />} />
          <Route path="tickets" element={<TicketManagement />} />
          <Route path="orders" element={<Orders />} />
          <Route path="attendees" element={<Attendees />} />
          <Route path="checkin-report" element={<CheckinReport />} />
          <Route path="vouchers" element={<Vouchers />} />
          <Route path="invitations" element={<Invitations />} />
          <Route path="staff" element={<StaffManagement />} />
          <Route path="sales-report" element={<SalesReport />} />
          <Route path="balance" element={<Balance />} />
          <Route path="withdraw" element={<Withdraw />} />
          <Route path="settings" element={<OrganizerSettings />} />
        </Route>

        <Route
          path="/staff"
          element={<RequireRole role="staff"><DashboardLayout config={STAFF_NAV} /></RequireRole>}
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<StaffOverview />} />
          <Route path="events" element={<EventAssigned />} />
          <Route path="scanner" element={<StaffScanner />} />
          <Route path="history" element={<CheckinHistory />} />
          <Route path="profile" element={<StaffProfile />} />
        </Route>

        <Route
          path="/admin"
          element={<RequireRole role="admin"><DashboardLayout config={ADMIN_NAV} /></RequireRole>}
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<AdminOverview />} />
          <Route path="users" element={<AdminTablePage kind="users" />} />
          <Route path="customers" element={<AdminTablePage kind="customers" />} />
          <Route path="organizers" element={<AdminTablePage kind="organizers" />} />
          <Route path="events" element={<AdminTablePage kind="events" />} />
          <Route path="categories" element={<AdminTablePage kind="categories" />} />
          <Route path="media" element={<AdminMediaPage />} />
          <Route path="blog" element={<AdminBlogPage />} />
          <Route path="transactions" element={<AdminTablePage kind="transactions" />} />
          <Route path="refunds" element={<AdminTablePage kind="refunds" />} />
          <Route path="withdrawals" element={<AdminTablePage kind="withdrawals" />} />
          <Route path="revenue" element={<AdminRevenue />} />
          <Route path="reports" element={<AdminReports />} />
          <Route path="audit-logs" element={<AdminAuditLogPage />} />
          <Route path="settings" element={<AdminSettings />} />
          <Route path="arct" element={<Navigate to="/arct" replace />} />
        </Route>

        {/* Standalone 3D Live System Architecture Presentation Room (Admin only, no sidebar/header) */}
        <Route
          path="/arct"
          element={
            <RequireRole role="admin">
              <Suspense
                fallback={
                  <div className="flex h-screen w-screen items-center justify-center bg-[#040814] text-sm font-medium text-sky-300">
                    Loading 3D Architecture Studio...
                  </div>
                }
              >
                <AdminArchitecturePage />
              </Suspense>
            </RequireRole>
          }
        />

        {/* Standalone 404 page without main Navbar or Footer */}
        <Route path="/404" element={<NotFound />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      <ToastViewport />
    </MotionConfig>
  );
}
