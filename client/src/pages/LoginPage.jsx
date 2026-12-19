import { useEffect, useState } from 'react';
import { Lock, User, Eye, EyeOff, Sparkles, Image as ImageIcon, X } from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import LanguageSwitcher from '../components/LanguageSwitcher.jsx';

const DEFAULT_PASSWORDS = {
  admin: 'admin123',
  cashier: 'cashier123',
  kitchen: 'kitchen123',
};

export default function LoginPage() {
  const { login } = useAuth();
  const { settings } = useSettings();
  const { t } = useLanguage();

  const [username, setUsername] = useState('cashier');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [defaultAccounts, setDefaultAccounts] = useState([]);
  const [showPoster, setShowPoster] = useState(false);

  useEffect(() => {
    apiFetch('/api/auth/defaults-status')
      .then((res) => setDefaultAccounts(res.defaultAccounts || []))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(username, password);
    } catch (err) {
      setError(err.message || 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  const quickLogin = async (acct) => {
    const pw = DEFAULT_PASSWORDS[acct.username];
    if (!pw) return;
    setUsername(acct.username);
    setPassword(pw);
    setError('');
    setLoading(true);
    try {
      await login(acct.username, pw);
    } catch (err) {
      setError(err.message || 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] flex flex-col bg-gradient-to-br from-[#4A090F] via-[#5B0E14] to-[#2B0508] text-[#FDF6E7]">
      {/* Top Bar with 4-Language Switcher */}
      <header className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-3 border-b border-[#F59E0B]/20 bg-black/15">
        <div className="flex items-center gap-2.5">
          <img
            src={settings.shop_logo || '/images/logo.jpg'}
            alt={settings.shop_name}
            className="w-9 h-9 rounded-lg object-cover border border-[#F59E0B]"
          />
          <span className="font-display font-bold text-sm sm:text-base text-[#FDE68A]">
            {settings.shop_name}
          </span>
        </div>
        <LanguageSwitcher variant="header" />
      </header>

      <div className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden shadow-2xl border border-[#F59E0B]/30 bg-[#FDF6E7] text-[#3B1E10]">
          {/* Left Heritage Brand Panel */}
          <div className="lg:col-span-5 bg-gradient-to-b from-[#5B0E14] to-[#3B070C] text-[#FDF6E7] p-6 sm:p-8 flex flex-col justify-between relative overflow-hidden">
            <div className="space-y-4 relative z-10">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F59E0B]/20 border border-[#F59E0B]/40 text-[#FDE68A] text-xs font-semibold">
                <Sparkles className="w-3.5 h-3.5" />
                Pure Taste • Fresh Made Daily
              </div>

              <div className="flex items-center gap-3.5">
                <img
                  src={settings.shop_logo || '/images/logo.jpg'}
                  alt={settings.shop_name}
                  className="w-16 h-16 rounded-2xl object-cover border-2 border-[#F59E0B] shadow-lg"
                />
                <div>
                  <h1 className="font-display font-extrabold text-xl sm:text-2xl text-[#FDE68A] leading-tight">
                    {settings.shop_name}
                  </h1>
                  <p className="text-xs text-[#FDF6E7]/80 mt-1">{settings.shop_address}</p>
                </div>
              </div>

              <div className="rounded-2xl overflow-hidden border border-[#F59E0B]/30 shadow-lg bg-black/20">
                <img
                  src="/images/jalebi-platter.jpg"
                  alt="Fresh Jalebi"
                  className="w-full h-40 object-cover"
                />
              </div>

              <p className="text-xs sm:text-sm italic text-[#FDE68A]/90">
                "{t.appTagline}"
              </p>
            </div>

            <div className="pt-4 mt-4 border-t border-[#F59E0B]/20 flex items-center justify-between gap-2 text-xs text-[#FDF6E7]/80 relative z-10">
              <span>Ph: {settings.shop_phone}</span>
              <button
                type="button"
                onClick={() => setShowPoster(true)}
                className="inline-flex items-center gap-1 text-[#F59E0B] hover:underline font-semibold cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                {t.login.viewPoster}
              </button>
            </div>
          </div>

          {/* Right Login Form */}
          <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-center">
            <div className="mb-6">
              <h2 className="font-display font-bold text-2xl text-[#5B0E14]">{t.login.title}</h2>
              <p className="text-sm text-[#4A2511]/75 mt-1">{t.login.subtitle}</p>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-semibold">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#4A2511] mb-1.5">
                  {t.login.username}
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#5B0E14]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                    autoComplete="username"
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-white border border-[#4A2511]/20 focus:outline-none focus:ring-2 focus:ring-[#D97706] text-sm font-medium min-h-[46px]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#4A2511] mb-1.5">
                  {t.login.password}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#5B0E14]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPw ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                    className="w-full pl-10 pr-11 py-3 rounded-xl bg-white border border-[#4A2511]/20 focus:outline-none focus:ring-2 focus:ring-[#D97706] text-sm font-medium min-h-[46px]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#4A2511]/60 hover:text-[#5B0E14] cursor-pointer"
                  >
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#5B0E14] to-[#7A141C] hover:from-[#43090E] hover:to-[#5B0E14] text-[#FDF6E7] font-bold text-sm shadow-lg cursor-pointer min-h-[48px] disabled:opacity-60"
              >
                {loading ? t.login.signingIn : t.login.signIn}
              </button>
            </form>

            {defaultAccounts.length > 0 && (
              <div className="mt-6 pt-5 border-t border-[#4A2511]/15">
                <div className="text-xs font-bold uppercase tracking-wider text-[#4A2511]/75 mb-2.5">
                  {t.login.quickFill}
                </div>
                <div className="flex flex-wrap gap-2">
                  {defaultAccounts.map((acct) => (
                    <button
                      key={acct.username}
                      type="button"
                      disabled={loading}
                      onClick={() => quickLogin(acct)}
                      className="px-3.5 py-2 rounded-xl bg-[#F6E9CE] hover:bg-[#F59E0B] text-[#3B1E10] border border-[#D97706]/30 text-xs font-bold transition-colors cursor-pointer min-h-[40px]"
                    >
                      {t.roles[acct.role] || acct.role} ({acct.username})
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-[#4A2511]/65 mt-2">{t.login.defaultNote}</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Poster Reference Modal */}
      {showPoster && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
          onClick={() => setShowPoster(false)}
        >
          <div
            className="relative max-w-xl w-full bg-[#FDF6E7] rounded-2xl overflow-hidden shadow-2xl border border-[#F59E0B]/40"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowPoster(false)}
              className="absolute top-3 right-3 p-2 rounded-full bg-black/60 text-white hover:bg-black cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src="/images/poster-en.jpg"
              alt="Shop Poster"
              className="w-full h-auto max-h-[82dvh] object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
