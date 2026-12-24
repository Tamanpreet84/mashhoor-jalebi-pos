import { useEffect, useState } from 'react';
import {
  ShoppingCart,
  UserCircle2,
  Phone,
  MapPin,
  Menu,
  X,
  Home,
  UtensilsCrossed,
  Info,
  Mail,
  Truck,
} from 'lucide-react';
import LanguageSwitcher from './LanguageSwitcher.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { useCustomerAuth } from '../context/CustomerAuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { useRouter } from '../context/RouterContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';

export default function StoreLayout({ children }) {
  const { settings } = useSettings();
  const { customer } = useCustomerAuth();
  const { totalCount } = useCart();
  const { pathname, navigate } = useRouter();
  const { t } = useLanguage();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileMenuOpen]);

  const links = [
    { path: '/', label: t.storeNav.home, icon: Home },
    { path: '/menu', label: t.storeNav.menu, icon: UtensilsCrossed },
    { path: '/about', label: t.storeNav.about, icon: Info },
    { path: '/contact', label: t.storeNav.contact, icon: Mail },
    {
      path: '/account',
      label: customer ? customer.full_name.split(' ')[0] : t.storeNav.account,
      icon: UserCircle2,
    },
  ];

  const go = (path) => {
    setMobileMenuOpen(false);
    navigate(path);
  };

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#FDF6E7] text-[#3B1E10]">
      {/* Top Info Strip */}
      <div className="bg-[#3E070B] text-[#FDE68A] text-[11px] sm:text-xs border-b border-[#F59E0B]/20">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1">
              <Phone className="w-3 h-3 text-[#F59E0B]" />
              {settings.shop_phone}
            </span>
            <span className="hidden md:inline-flex items-center gap-1">
              <MapPin className="w-3 h-3 text-[#F59E0B]" />
              {settings.shop_address}
            </span>
          </div>
          <div className="ml-auto">
            <LanguageSwitcher variant="header" />
          </div>
        </div>
      </div>

      {/* Main Header */}
      <header className="sticky top-0 z-30 bg-[#5B0E14] text-[#FDF6E7] shadow-lg border-b border-[#F59E0B]/30">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => go('/')}
            className="flex items-center gap-3 text-left cursor-pointer min-w-0"
          >
            <img
              src={settings.shop_logo || '/images/logo.jpg'}
              alt={settings.shop_name}
              className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl object-cover border-2 border-[#F59E0B] shrink-0"
            />
            <div className="min-w-0">
              <div className="font-display font-extrabold text-base sm:text-lg text-[#FDE68A] truncate">
                {settings.shop_name}
              </div>
              <div className="text-[11px] text-[#FDF6E7]/75 truncate hidden sm:block">
                {t.appTagline}
              </div>
            </div>
          </button>

          {/* Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-1.5">
            {links.map((l) => {
              const active = pathname === l.path;
              return (
                <button
                  key={l.path}
                  type="button"
                  onClick={() => go(l.path)}
                  className={`px-3.5 py-2 rounded-xl text-sm font-bold transition-all cursor-pointer ${
                    active
                      ? 'bg-[#F59E0B] text-[#3B1E10]'
                      : 'text-[#FDF6E7]/90 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {l.label}
                </button>
              );
            })}

            {customer && (
              <button
                type="button"
                onClick={() => go('/track')}
                className={`px-3.5 py-2 rounded-xl text-sm font-bold transition-all cursor-pointer ${
                  pathname.startsWith('/track')
                    ? 'bg-[#F59E0B] text-[#3B1E10]'
                    : 'text-[#FDF6E7]/90 hover:bg-white/10'
                }`}
              >
                {t.storeNav.trackOrder}
              </button>
            )}

            <button
              type="button"
              onClick={() => go('/cart')}
              className="ml-2 relative px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-[#FDE68A] font-bold text-sm flex items-center gap-2 cursor-pointer"
            >
              <ShoppingCart className="w-4 h-4" />
              <span>{t.storeNav.cart}</span>
              {totalCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[#F59E0B] text-[#3B1E10] text-xs font-extrabold">
                  {totalCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => go('/menu')}
              className="ml-1 px-4 py-2 rounded-xl bg-gradient-to-r from-[#F59E0B] to-[#D97706] text-[#3B1E10] font-extrabold text-sm shadow-md cursor-pointer"
            >
              {t.storeNav.orderNow}
            </button>
          </nav>

          {/* Mobile Right Buttons */}
          <div className="flex lg:hidden items-center gap-2">
            <button
              type="button"
              onClick={() => go('/cart')}
              className="relative p-2.5 rounded-xl bg-white/10 text-[#FDE68A] cursor-pointer"
              aria-label={t.storeNav.cart}
            >
              <ShoppingCart className="w-5 h-5" />
              {totalCount > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 py-0.2 rounded-full bg-[#F59E0B] text-[#3B1E10] text-[10px] font-extrabold">
                  {totalCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="p-2.5 rounded-xl bg-white/10 text-[#FDE68A] cursor-pointer"
              aria-label="Toggle Menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Menu */}
        {mobileMenuOpen && (
          <div className="lg:hidden px-4 pb-4 space-y-1.5 border-t border-[#F59E0B]/20 bg-[#4A090F]">
            {links.map((l) => (
              <button
                key={l.path}
                type="button"
                onClick={() => go(l.path)}
                className={`w-full text-left px-3.5 py-2.5 rounded-xl text-sm font-bold cursor-pointer ${
                  pathname === l.path ? 'bg-[#F59E0B] text-[#3B1E10]' : 'text-[#FDF6E7]'
                }`}
              >
                {l.label}
              </button>
            ))}
            {customer && (
              <button
                type="button"
                onClick={() => go('/track')}
                className="w-full text-left px-3.5 py-2.5 rounded-xl text-sm font-bold text-[#FDF6E7] cursor-pointer"
              >
                {t.storeNav.trackOrder}
              </button>
            )}
          </div>
        )}
      </header>

      {/* Page Body */}
      <main className="flex-1 pb-20 lg:pb-10">{children}</main>

      {/* Public Footer — ZERO staff links exposed anywhere! */}
      <footer className="bg-[#3B070C] text-[#FDF6E7]/85 border-t border-[#F59E0B]/25 pb-20 lg:pb-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
          <div className="space-y-2">
            <div className="font-display font-bold text-lg text-[#FDE68A]">
              {settings.shop_name}
            </div>
            <p className="text-xs text-[#FDF6E7]/75">{t.appTagline}</p>
          </div>
          <div className="space-y-1.5 text-xs">
            <div className="font-bold text-[#F59E0B] uppercase tracking-wider">
              {t.storeNav.contact}
            </div>
            <div>{settings.shop_address}</div>
            <div>Phone: {settings.shop_phone}</div>
          </div>
          <div className="space-y-1.5 text-xs">
            <div className="font-bold text-[#F59E0B] uppercase tracking-wider">Quick Links</div>
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={() => go('/')} className="hover:text-[#F59E0B] cursor-pointer">
                {t.storeNav.home}
              </button>
              <button type="button" onClick={() => go('/menu')} className="hover:text-[#F59E0B] cursor-pointer">
                {t.storeNav.menu}
              </button>
              <button type="button" onClick={() => go('/about')} className="hover:text-[#F59E0B] cursor-pointer">
                {t.storeNav.about}
              </button>
              <button type="button" onClick={() => go('/account')} className="hover:text-[#F59E0B] cursor-pointer">
                {t.storeNav.account}
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Store Bar */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#5B0E14]/98 backdrop-blur-md text-[#FDF6E7] border-t border-[#F59E0B]/30 pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_24px_rgba(0,0,0,0.25)]">
        <div className={`grid ${customer ? 'grid-cols-5' : 'grid-cols-4'}`}>
          <button
            type="button"
            aria-current={pathname === '/' ? 'page' : undefined}
            onClick={() => go('/')}
            className={`py-2.5 flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold cursor-pointer min-h-[56px] ${
              pathname === '/' ? 'text-[#F59E0B] bg-black/15' : 'text-[#FDF6E7]/80'
            }`}
          >
            <Home className="w-5 h-5" />
            <span className="truncate max-w-[64px]">{t.storeNav.home}</span>
          </button>
          <button
            type="button"
            aria-current={pathname === '/menu' ? 'page' : undefined}
            onClick={() => go('/menu')}
            className={`py-2.5 flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold cursor-pointer min-h-[56px] ${
              pathname === '/menu' ? 'text-[#F59E0B] bg-black/15' : 'text-[#FDF6E7]/80'
            }`}
          >
            <UtensilsCrossed className="w-5 h-5" />
            <span className="truncate max-w-[64px]">{t.storeNav.menu}</span>
          </button>
          <button
            type="button"
            aria-current={pathname === '/cart' ? 'page' : undefined}
            onClick={() => go('/cart')}
            className={`py-2.5 flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold relative cursor-pointer min-h-[56px] ${
              pathname === '/cart' ? 'text-[#F59E0B] bg-black/15' : 'text-[#FDF6E7]/80'
            }`}
          >
            <span className="relative">
              <ShoppingCart className="w-5 h-5" />
              {totalCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#F59E0B] text-[#3B1E10] text-[9px] font-extrabold flex items-center justify-center">
                  {totalCount}
                </span>
              )}
            </span>
            <span className="truncate max-w-[64px]">{t.storeNav.cart}</span>
          </button>
          {customer && (
            <button
              type="button"
              aria-current={pathname.startsWith('/track') ? 'page' : undefined}
              onClick={() => go('/track')}
              className={`py-2.5 flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold cursor-pointer min-h-[56px] ${
                pathname.startsWith('/track') ? 'text-[#F59E0B] bg-black/15' : 'text-[#FDF6E7]/80'
              }`}
            >
              <Truck className="w-5 h-5" />
              <span className="truncate max-w-[64px]">{t.storeNav.trackOrder}</span>
            </button>
          )}
          <button
            type="button"
            aria-current={pathname === '/account' ? 'page' : undefined}
            onClick={() => go('/account')}
            className={`py-2.5 flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold cursor-pointer min-h-[56px] ${
              pathname === '/account' ? 'text-[#F59E0B] bg-black/15' : 'text-[#FDF6E7]/80'
            }`}
          >
            <UserCircle2 className="w-5 h-5" />
            <span className="truncate max-w-[64px]">{t.storeNav.account}</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
