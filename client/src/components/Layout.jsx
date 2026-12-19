import { useState } from 'react';
import {
  LayoutDashboard,
  ShoppingBag,
  ClipboardList,
  ChefHat,
  UtensilsCrossed,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  X,
  UserCircle2,
} from 'lucide-react';
import LanguageSwitcher from './LanguageSwitcher.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';

export const NAV_ITEMS = [
  { id: 'dashboard', icon: LayoutDashboard, roles: ['admin', 'cashier'] },
  { id: 'pos', icon: ShoppingBag, roles: ['admin', 'cashier'] },
  { id: 'orders', icon: ClipboardList, roles: ['admin', 'cashier'] },
  { id: 'kitchen', icon: ChefHat, roles: ['admin', 'cashier', 'kitchen'] },
  { id: 'menu', icon: UtensilsCrossed, roles: ['admin'] },
  { id: 'reports', icon: BarChart3, roles: ['admin', 'cashier'] },
  { id: 'settings', icon: Settings, roles: ['admin'] },
];

export default function Layout({ activePage, onNavigate, children }) {
  const { user, logout } = useAuth();
  const { settings } = useSettings();
  const { t } = useLanguage();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const allowedNav = NAV_ITEMS.filter((item) => item.roles.includes(user?.role));

  const getNavLabel = (id) => t.nav[id] || id;

  const mobileBottomItems =
    user?.role === 'kitchen'
      ? allowedNav
      : allowedNav.filter((i) => ['dashboard', 'pos', 'orders', 'kitchen'].includes(i.id));

  const handleNav = (id) => {
    onNavigate(id);
    setDrawerOpen(false);
  };

  return (
    <div id="app-shell" className="min-h-[100dvh] flex bg-[#FDF6E7] text-[#3B1E10]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-gradient-to-b from-[#5B0E14] via-[#4A0A10] to-[#36060A] text-[#FDF6E7] border-r border-[#F59E0B]/25 sticky top-0 h-[100dvh]">
        {/* Shop Brand */}
        <div className="p-4 border-b border-[#F59E0B]/20 flex items-center gap-3">
          <img
            src={settings.shop_logo || '/images/logo.jpg'}
            alt={settings.shop_name}
            className="w-12 h-12 rounded-xl object-cover border-2 border-[#F59E0B] shadow-md shrink-0 bg-[#3E070B]"
          />
          <div className="min-w-0">
            <div className="font-display font-bold text-sm leading-snug text-[#FDE68A] truncate">
              {settings.shop_name}
            </div>
            <div className="text-[11px] text-[#FDF6E7]/70 truncate">
              {settings.shop_phone}
            </div>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {allowedNav.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#F59E0B] to-[#D97706] text-[#3B1E10] shadow-md font-bold'
                    : 'text-[#FDF6E7]/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className={`w-5 h-5 shrink-0 ${active ? 'text-[#3B1E10]' : 'text-[#F59E0B]'}`} />
                <span className="truncate">{getNavLabel(item.id)}</span>
              </button>
            );
          })}
        </nav>

        {/* User Footer */}
        <div className="p-3 border-t border-[#F59E0B]/20 bg-black/15">
          <div className="flex items-center gap-2.5 px-2 py-2">
            <UserCircle2 className="w-8 h-8 text-[#F59E0B] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold truncate">{user?.full_name || user?.username}</div>
              <div className="text-[11px] uppercase tracking-wider text-[#FDE68A]/80">
                {t.roles[user?.role] || user?.role}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="mt-1.5 w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white/10 hover:bg-red-700/80 text-xs font-bold text-[#FDF6E7] transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            {t.nav.logout}
          </button>
        </div>
      </aside>

      {/* Mobile / Tablet Slide-out Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-gradient-to-b from-[#5B0E14] to-[#36060A] text-[#FDF6E7] h-full flex flex-col shadow-2xl z-10">
            <div className="p-4 border-b border-[#F59E0B]/25 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={settings.shop_logo || '/images/logo.jpg'}
                  alt={settings.shop_name}
                  className="w-10 h-10 rounded-xl object-cover border border-[#F59E0B]"
                />
                <div className="min-w-0">
                  <div className="font-display font-bold text-sm text-[#FDE68A] truncate">
                    {settings.shop_name}
                  </div>
                  <div className="text-[11px] text-[#FDF6E7]/75 truncate">
                    {t.roles[user?.role] || user?.role}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {allowedNav.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNav(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-semibold cursor-pointer min-h-[46px] ${
                      active
                        ? 'bg-[#F59E0B] text-[#3B1E10] font-bold'
                        : 'text-[#FDF6E7]/90 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    <span>{getNavLabel(item.id)}</span>
                  </button>
                );
              })}
            </nav>

            <div className="p-3 border-t border-[#F59E0B]/20 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={logout}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-red-700/80 hover:bg-red-700 text-sm font-bold text-white cursor-pointer min-h-[46px]"
              >
                <LogOut className="w-4 h-4" />
                {t.nav.logout}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar with Prominent 4-Language Buttons */}
        <header className="sticky top-0 z-30 bg-[#5B0E14] text-[#FDF6E7] border-b border-[#F59E0B]/30 shadow-md">
          <div className="px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="lg:hidden p-2 rounded-xl bg-white/10 hover:bg-white/15 text-[#FDE68A] cursor-pointer min-w-[40px] min-h-[40px] flex items-center justify-center"
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <img
                src={settings.shop_logo || '/images/logo.jpg'}
                alt={settings.shop_name}
                className="lg:hidden w-9 h-9 rounded-lg object-cover border border-[#F59E0B] shrink-0"
              />
              <div className="min-w-0">
                <h1 className="font-display font-bold text-sm sm:text-base lg:text-lg text-[#FDE68A] truncate">
                  {settings.shop_name}
                </h1>
                <p className="hidden sm:block text-[11px] text-[#FDF6E7]/75 truncate">
                  {getNavLabel(activePage)} • {t.appTagline}
                </p>
              </div>
            </div>

            {/* 4-Language Selector Buttons Right at Top */}
            <div className="w-full sm:w-auto flex justify-end overflow-x-auto no-scrollbar">
              <LanguageSwitcher variant="header" />
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-3 sm:p-5 lg:p-6 pb-24 lg:pb-6 max-w-[1600px] w-full mx-auto">
          {children}
        </main>

        {/* Mobile / Tablet Bottom Navigation Bar */}
        <nav
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#5B0E14] text-[#FDF6E7] border-t border-[#F59E0B]/30 shadow-2xl pb-[env(safe-area-inset-bottom)]"
          aria-label="Mobile Navigation"
        >
          <div className="flex items-stretch justify-around">
            {mobileBottomItems.map((item) => {
              const Icon = item.icon;
              const active = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-2 px-1 min-h-[56px] text-[10px] font-semibold cursor-pointer ${
                    active ? 'text-[#F59E0B] bg-black/20' : 'text-[#FDF6E7]/80'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="truncate max-w-[74px]">{getNavLabel(item.id)}</span>
                </button>
              );
            })}
            {user?.role !== 'kitchen' && (
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="flex-1 flex flex-col items-center justify-center gap-0.5 py-2 px-1 min-h-[56px] text-[10px] font-semibold text-[#FDF6E7]/80 cursor-pointer"
              >
                <Menu className="w-5 h-5" />
                <span>{t.nav.more}</span>
              </button>
            )}
          </div>
        </nav>
      </div>
    </div>
  );
}
