import { useEffect, useState } from 'react';
import { LanguageProvider } from './i18n/LanguageContext.jsx';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { SettingsProvider } from './context/SettingsContext.jsx';
import { PrintProvider } from './context/PrintContext.jsx';
import Layout, { NAV_ITEMS } from './components/Layout.jsx';
import LoginPage from './pages/LoginPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import PosPage from './pages/PosPage.jsx';
import OrdersPage from './pages/OrdersPage.jsx';
import KitchenDisplayPage from './pages/KitchenDisplayPage.jsx';
import MenuManagementPage from './pages/MenuManagementPage.jsx';
import ReportsPage from './pages/ReportsPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';

function PosShell() {
  const { user, loading } = useAuth();
  const [activePage, setActivePage] = useState('pos');

  useEffect(() => {
    if (!user) return;
    if (user.role === 'kitchen') {
      setActivePage('kitchen');
      return;
    }
    const allowed = NAV_ITEMS.filter((i) => i.roles.includes(user.role)).map((i) => i.id);
    if (!allowed.includes(activePage)) {
      setActivePage(user.role === 'admin' ? 'dashboard' : 'pos');
    }
  }, [user, activePage]);

  if (loading) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-[#5B0E14] text-[#FDE68A] font-bold">
        Loading Famous Haryana's Mashhoor Jalebi POS...
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':
        return <DashboardPage onNavigate={setActivePage} />;
      case 'pos':
        return <PosPage />;
      case 'orders':
        return <OrdersPage />;
      case 'kitchen':
        return <KitchenDisplayPage />;
      case 'menu':
        return <MenuManagementPage />;
      case 'reports':
        return <ReportsPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <PosPage />;
    }
  };

  return (
    <Layout activePage={activePage} onNavigate={setActivePage}>
      {renderPage()}
    </Layout>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <SettingsProvider>
        <AuthProvider>
          <PrintProvider>
            <PosShell />
          </PrintProvider>
        </AuthProvider>
      </SettingsProvider>
    </LanguageProvider>
  );
}
