import { useEffect, useState } from 'react';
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
  Wifi,
  WifiOff,
  RefreshCw,
  CheckCircle2,
  ExternalLink,
} from 'lucide-react';
import LanguageSwitcher from './LanguageSwitcher.jsx';
import { useStaffAuth } from '../context/StaffAuthContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { useSync } from '../offline/SyncContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useRouter } from '../context/RouterContext.jsx';

export const STAFF_NAV_ITEMS = [
  { id: 'dashboard', path: '/staff/dashboard', icon: LayoutDashboard, roles: ['owner'] },
  { id: 'pos', path: '/staff/pos', icon: ShoppingBag, roles: ['owner', 'cashier'] },
  { id: 'orders', path: '/staff/orders', icon: ClipboardList, roles: ['owner', 'cashier'] },
  { id: 'kitchen', path: '/staff/kitchen', icon: ChefHat, roles: ['owner', 'cashier'] },
  { id: 'menu', path: '/staff/menu', icon: UtensilsCrossed, roles: ['owner'] },
  { id: 'reports', path: '/staff/reports', icon: BarChart3, roles: ['owner'] },
  { id: 'settings', path: '/staff/settings', icon: Settings, roles: ['owner'] },
];

export default function StaffLayout({ activePage, children }) {
  const { staff, logoutStaff } = useStaffAuth();
  const { settings } = useSettings();
  const { syncState, pendingCount, syncPendingOrders } = useSync();
  const { t } = useLanguage();
  const { navigate } = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const allowedNav = STAFF_NAV_ITEMS.filter((item) => item.roles.includes(staff?.role));

  const go = (path) => {
    setDrawerOpen(false);
    navigate(path);
  };

  const syncBadge = {
    ONLINE: { cls: 'bg-emerald-600/20 text-emerald-200 border-emerald-400/40', icon: Wifi },
    OFFLINE: { cls: 'bg-rose-600/25 text-rose-200 border-rose-400/50', icon: WifiOff },
    SYNCING: { cls: 'bg-sky-600/25 text-sky-200 border-sky-400/50', icon: RefreshCw },
    'SYNC COMPLETED': { cls: 'bg-emerald-600/30 text-emerald-100 border-emerald-300/60', icon: CheckCircle2 },
  }[syncState] || { cls: 'bg-white/10 text-white border-white/20', icon: Wifi };

  const SyncIcon = syncBadge.icon;

  return (
    <div id="app-shell" className="min-h-[100dvh] flex bg-[#FDF6E7] text-[#3B1E10]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-gradient-to-b from-[#5B0E14] via-[#4A0A10] to-[#36060A] text-[#FDF6E7] border-r border-[#F59E0B]/25 sticky top-0 h-[100dvh]">
        <div className="p-4 border-b border-[#F59E0B]/20 flex items-center gap-3">
          <img
            src={settings.shop_logo || '/images/logo.jpg'}
            alt={settings.shop_name}
            className="w-12 h-12 rounded-xl object-cover border-2 border-[#F59E0B] shadow-md shrink-0"
          />
          <div className="min-w-0">
            <div className="font-display font-bold text-sm leading-snug text-[#FDE68A] truncate">
              {settings.shop_name}
            </div>
            <div className="text-[11px] text-[#FDF6E7]/70 truncate">Staff Console</div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {allowedNav.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => go(item.path)}
                className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#F59E0B] to-[#D97706] text-[#3B1E10] shadow-md font-bold'
                    : 'text-[#FDF6E7]/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className={`w-5 h-5 shrink-0 ${active ? 'text-[#3B1E10]' : 'text-[#F59E0B]'}`} />
                <span className="truncate">{t.nav[item.id] || item.id}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => go('/')}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-[#FDE68A]/80 hover:bg-white/10 cursor-pointer mt-3"
          >
            <ExternalLink className="w-4 h-4" />
            <span>Customer Storefront</span>
          </button>
        </nav>

        <div className="p-3 border-t border-[#F59E0B]/20 bg-black/15">
          <div className="flex items-center gap-2.5 px-2 py-2">
            <UserCircle2 className="w-8 h-8 text-[#F59E0B] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold truncate">{staff?.full_name || staff?.username}</div>
              <div className="text-[11px] uppercase tracking-wider text-[#FDE68A]/80">
                {t.roles[staff?.role] || staff?.role}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={logoutStaff}
            className="mt-1.5 w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white/10 hover:bg-red-700/80 text-xs font-bold text-[#FDF6E7] cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            {t.nav.logout}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-gradient-to-b from-[#5B0E14] to-[#36060A] text-[#FDF6E7] h-full flex flex-col shadow-2xl z-10">
            <div className="p-4 border-b border-[#F59E0B]/25 flex items-center justify-between">
              <div className="font-display font-bold text-sm text-[#FDE68A] truncate">
                {settings.shop_name}
              </div>
              <button type="button" onClick={() => setDrawerOpen(false)} className="p-2 cursor-pointer">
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
                    onClick={() => go(item.path)}
                    className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-semibold cursor-pointer ${
                      active ? 'bg-[#F59E0B] text-[#3B1E10] font-bold' : 'text-[#FDF6E7]/90 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span>{t.nav[item.id] || item.id}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-[#F59E0B]/20">
              <button
                type="button"
                onClick={logoutStaff}
                className="w-full py-3 rounded-xl bg-red-700/80 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                {t.nav.logout}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-[#5B0E14] text-[#FDF6E7] border-b border-[#F59E0B]/30 shadow-md safe-top">
          <div className="px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open staff navigation"
                className="lg:hidden p-2 rounded-xl bg-white/10 text-[#FDE68A] cursor-pointer shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="font-display font-bold text-sm sm:text-base text-[#FDE68A] truncate">
                  {settings.shop_name}
                </h1>
                <div className="lg:hidden text-[10px] uppercase tracking-wider text-[#FDE68A]/75 truncate">
                  {staff?.username} • {t.roles[staff?.role] || staff?.role}
                </div>
              </div>

              {/* Offline / Sync Indicator */}
              <button
                type="button"
                onClick={() => syncPendingOrders()}
                className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-full border text-[10px] sm:text-[11px] font-extrabold cursor-pointer shrink-0 ${syncBadge.cls}`}
                title="Connection & Sync Status (click to sync pending orders)"
              >
                <SyncIcon className={`w-3.5 h-3.5 ${syncState === 'SYNCING' ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{syncState}</span>
                {pendingCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-[#3B1E10] text-[10px]">
                    {pendingCount}
                  </span>
                )}
              </button>
            </div>

            <div className="flex items-center gap-2 max-w-full">
              <LanguageSwitcher variant="header" />
            </div>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-5 lg:p-6 pb-24 lg:pb-6 max-w-[1600px] w-full mx-auto">
          {children}
        </main>

        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#5B0E14] text-[#FDF6E7] border-t border-[#F59E0B]/30 pb-[env(safe-area-inset-bottom)]">
          <div className="flex items-stretch justify-around">
            {allowedNav.slice(0, 4).map((item) => {
              const Icon = item.icon;
              const active = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => go(item.path)}
                  className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-2 px-1 min-h-[54px] text-[10px] font-semibold cursor-pointer ${
                    active ? 'text-[#F59E0B] bg-black/20' : 'text-[#FDF6E7]/80'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="truncate max-w-[70px]">{t.nav[item.id] || item.id}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="flex-1 flex flex-col items-center justify-center gap-0.5 py-2 px-1 min-h-[54px] text-[10px] font-semibold text-[#FDF6E7]/80 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
              <span>{t.nav.more}</span>
            </button>
          </div>
        </nav>
      </div>
    </div>
  );
}
