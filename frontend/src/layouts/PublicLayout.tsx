import { Outlet, useLocation } from 'react-router-dom';
import { Navbar } from '../components/navbar/Navbar';
import { ServiceDegradedBanner } from '../components/common/ServiceDegradedBanner';
import { MobileTabBar } from '../components/navbar/MobileTabBar';
import { Footer } from '../components/layout/Footer';
import { PageTransition } from '../components/ui/PageTransition';

export default function PublicLayout() {
  const { pathname } = useLocation();
  // Halaman transaksi memakai bar aksi sendiri di bawah, jadi tab bar disembunyikan.
  const hideTabs = pathname.startsWith('/event') || pathname.startsWith('/checkout');

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <ServiceDegradedBanner />
      <main className={`flex-1 ${hideTabs ? '' : 'pb-24'} md:pb-0`}>
        <PageTransition>
          <Outlet />
        </PageTransition>
      </main>
      <div className={hideTabs ? '' : 'pb-20 md:pb-0'}>
        <Footer />
      </div>
      {!hideTabs && <MobileTabBar />}
    </div>
  );
}
