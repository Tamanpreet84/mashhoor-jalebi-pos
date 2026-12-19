import { useEffect } from 'react';
import { LanguageProvider } from './i18n/LanguageContext.jsx';
import { RouterProvider, useRouter } from './context/RouterContext.jsx';
import { SettingsProvider } from './context/SettingsContext.jsx';
import { CustomerAuthProvider, useCustomerAuth } from './context/CustomerAuthContext.jsx';
import { StaffAuthProvider, useStaffAuth } from './context/StaffAuthContext.jsx';
import { CartProvider } from './context/CartContext.jsx';
import { SyncProvider } from './offline/SyncContext.jsx';
import { PrintProvider } from './context/PrintContext.jsx';

import StoreLayout from './components/StoreLayout.jsx';
import HomePage from './pages/store/HomePage.jsx';
import MenuPage from './pages/store/MenuPage.jsx';
import CartPage from './pages/store/CartPage.jsx';
import CheckoutPage from './pages/store/CheckoutPage.jsx';
import OrderConfirmationPage from './pages/store/OrderConfirmationPage.jsx';
import OrderTrackingPage from './pages/store/OrderTrackingPage.jsx';
import CustomerAccountPage from './pages/store/CustomerAccountPage.jsx';

import StaffLayout, { STAFF_NAV_ITEMS } from './components/StaffLayout.jsx';
import StaffLoginPage from './pages/staff/StaffLoginPage.jsx';
import StaffDashboardPage from './pages/staff/StaffDashboardPage.jsx';
import StaffPosPage from './pages/staff/StaffPosPage.jsx';
import StaffOrdersPage from './pages/staff/StaffOrdersPage.jsx';
import StaffKitchenPage from './pages/staff/StaffKitchenPage.jsx';
import StaffMenuPage from './pages/staff/StaffMenuPage.jsx';
import StaffReportsPage from './pages/staff/StaffReportsPage.jsx';
import StaffSettingsPage from './pages/staff/StaffSettingsPage.jsx';

function StaffPortalRouter() {
  const { staff, loading } = useStaffAuth();
  const { pathname, navigate } = useRouter();

  const subPath = pathname.replace(/^\/staff\/?/, '') || '';
  const requestedPage = subPath.split('/')[0] || (staff?.role === 'owner' ? 'dashboard' : 'pos');

  useEffect(() => {
    if (loading) return;
    if (!staff || staff.must_change_password) {
      navigate('/staff-login', { replace: true });
      return;
    }
    const allowed = STAFF_NAV_ITEMS.filter((i) => i.roles.includes(staff.role)).map((i) => i.id);
    if (!allowed.includes(requestedPage)) {
      navigate(staff.role === 'owner' ? '/staff/dashboard' : '/staff/pos', { replace: true });
    }
  }, [loading, staff, requestedPage, navigate]);

  if (loading) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-[#5B0E14] text-[#FDE68A] font-bold">
        Loading Staff Workspace...
      </div>
    );
  }

  if (!staff || staff.must_change_password) {
    return <StaffLoginPage />;
  }

  const renderStaffPage = () => {
    switch (requestedPage) {
      case 'dashboard':
        return staff.role === 'owner' ? <StaffDashboardPage /> : <StaffPosPage />;
      case 'pos':
        return <StaffPosPage />;
      case 'orders':
        return <StaffOrdersPage />;
      case 'kitchen':
        return <StaffKitchenPage />;
      case 'menu':
        return staff.role === 'owner' ? <StaffMenuPage /> : <StaffPosPage />;
      case 'reports':
        return staff.role === 'owner' ? <StaffReportsPage /> : <StaffPosPage />;
      case 'settings':
        return staff.role === 'owner' ? <StaffSettingsPage /> : <StaffPosPage />;
      default:
        return staff.role === 'owner' ? <StaffDashboardPage /> : <StaffPosPage />;
    }
  };

  return <StaffLayout activePage={requestedPage}>{renderStaffPage()}</StaffLayout>;
}

function AppRouter() {
  const { pathname } = useRouter();
  const { customer } = useCustomerAuth();
  const { staff } = useStaffAuth();

  return (
    <SyncProvider staff={staff} customer={customer}>
      <PrintProvider>
        {pathname === '/staff-login' ? (
          <StaffLoginPage />
        ) : pathname.startsWith('/staff') ? (
          <StaffPortalRouter />
        ) : (
          <StoreLayout>
            {pathname === '/' && <HomePage section="home" />}
            {pathname === '/about' && <HomePage section="about" />}
            {pathname === '/contact' && <HomePage section="contact" />}
            {pathname === '/menu' && <MenuPage />}
            {pathname === '/cart' && <CartPage />}
            {pathname === '/checkout' && <CheckoutPage />}
            {pathname === '/account' && <CustomerAccountPage />}
            {pathname.startsWith('/order-confirmation/') && (
              <OrderConfirmationPage orderId={pathname.split('/')[2]} />
            )}
            {(pathname === '/track' || pathname.startsWith('/track/')) && (
              <OrderTrackingPage orderId={pathname.split('/')[2] || null} />
            )}
            {![
              '/',
              '/about',
              '/contact',
              '/menu',
              '/cart',
              '/checkout',
              '/account',
              '/track',
            ].includes(pathname) &&
              !pathname.startsWith('/order-confirmation/') &&
              !pathname.startsWith('/track/') && <HomePage section="home" />}
          </StoreLayout>
        )}
      </PrintProvider>
    </SyncProvider>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <RouterProvider>
        <SettingsProvider>
          <CustomerAuthProvider>
            <StaffAuthProvider>
              <CartProvider>
                <AppRouter />
              </CartProvider>
            </StaffAuthProvider>
          </CustomerAuthProvider>
        </SettingsProvider>
      </RouterProvider>
    </LanguageProvider>
  );
}
