import { useState } from 'react';
import { Lock, User, Eye, EyeOff, ShieldCheck, KeyRound } from 'lucide-react';
import { useStaffAuth } from '../../context/StaffAuthContext.jsx';
import { useSettings } from '../../context/SettingsContext.jsx';
import { useRouter } from '../../context/RouterContext.jsx';
import LanguageSwitcher from '../../components/LanguageSwitcher.jsx';

export default function StaffLoginPage() {
  const { staff, loginStaff, changeInitialPassword, logoutStaff } = useStaffAuth();
  const { settings } = useSettings();
  const { navigate } = useRouter();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Mandatory first-login password change state
  const [pwForm, setPwForm] = useState({
    current_password: '',
    new_password: '',
    confirm_password: '',
  });

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const loggedIn = await loginStaff(username, password);
      if (!loggedIn.must_change_password) {
        navigate(loggedIn.role === 'owner' ? '/staff/dashboard' : '/staff/pos', {
          replace: true,
        });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleMandatoryPwChange = async (e) => {
    e.preventDefault();
    setError('');
    if (pwForm.new_password !== pwForm.confirm_password) {
      setError('New password and confirm password do not match.');
      return;
    }
    setLoading(true);
    try {
      const updated = await changeInitialPassword(
        pwForm.current_password || password,
        pwForm.new_password,
        pwForm.confirm_password
      );
      navigate(updated.role === 'owner' ? '/staff/dashboard' : '/staff/pos', {
        replace: true,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] flex flex-col bg-gradient-to-br from-[#3E070B] via-[#5B0E14] to-[#220406] text-[#FDF6E7]">
      <header className="px-4 py-3 flex items-center justify-between border-b border-[#F59E0B]/20 bg-black/20">
        <div className="flex items-center gap-2.5">
          <img
            src={settings.shop_logo || '/images/logo.jpg'}
            alt={settings.shop_name}
            className="w-9 h-9 rounded-lg object-cover border border-[#F59E0B]"
          />
          <span className="font-display font-bold text-sm sm:text-base text-[#FDE68A]">
            {settings.shop_name} — Private Staff Portal
          </span>
        </div>
        <LanguageSwitcher variant="header" />
      </header>

      <div className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl bg-[#FDF6E7] text-[#3B1E10] shadow-2xl border border-[#F59E0B]/35 overflow-hidden">
          <div className="bg-[#5B0E14] text-[#FDF6E7] p-6 space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#F59E0B] uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4" />
              Authorized Staff Access Only
            </div>
            <h1 className="font-display font-extrabold text-2xl text-[#FDE68A]">
              {staff?.must_change_password
                ? 'Change Initial Password'
                : 'Owner & Cashier Login'}
            </h1>
            <p className="text-xs text-[#FDF6E7]/75">
              {staff?.must_change_password
                ? `Welcome ${staff.username}. Set a private password before opening the dashboard.`
                : 'Enter your assigned staff username and private password.'}
            </p>
          </div>

          <div className="p-6 space-y-4">
            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold">
                {error}
              </div>
            )}

            {staff?.must_change_password ? (
              <form onSubmit={handleMandatoryPwChange} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#4A2511] mb-1">
                    Current / Initial Password
                  </label>
                  <input
                    type="password"
                    required
                    value={pwForm.current_password}
                    onChange={(e) =>
                      setPwForm({ ...pwForm, current_password: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#4A2511]/20 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4A2511] mb-1">
                    New Private Password (min 8 chars)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={pwForm.new_password}
                    onChange={(e) => setPwForm({ ...pwForm, new_password: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#4A2511]/20 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4A2511] mb-1">
                    Confirm New Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={pwForm.confirm_password}
                    onChange={(e) =>
                      setPwForm({ ...pwForm, confirm_password: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#4A2511]/20 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-xl bg-[#5B0E14] hover:bg-[#43090E] text-[#FDE68A] font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <KeyRound className="w-4 h-4" />
                  {loading ? 'Updating...' : 'Update Password & Continue'}
                </button>
                <button
                  type="button"
                  onClick={logoutStaff}
                  className="w-full text-xs font-bold text-[#5B0E14] hover:underline cursor-pointer"
                >
                  Sign out and switch account
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#4A2511] mb-1">
                    Staff Username
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#5B0E14]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="w-full pl-10 pr-4 py-3 rounded-xl bg-white border border-[#4A2511]/20 text-sm font-medium"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#4A2511] mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#5B0E14]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPw ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-10 pr-11 py-3 rounded-xl bg-white border border-[#4A2511]/20 text-sm font-medium"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#4A2511]/60 cursor-pointer"
                    >
                      {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#5B0E14] to-[#7A141C] text-[#FDE68A] font-extrabold text-sm shadow-lg cursor-pointer disabled:opacity-60"
                >
                  {loading ? 'Signing In...' : 'Sign In'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
