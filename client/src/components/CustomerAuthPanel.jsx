import { useState } from 'react';
import { Phone, Lock, User, Mail, ShieldCheck, KeyRound } from 'lucide-react';
import { customerFetch } from '../api/client.js';
import { useCustomerAuth } from '../context/CustomerAuthContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';

export default function CustomerAuthPanel({ onSuccess, titleOverride }) {
  const { loginCustomer, registerCustomer, verifyOtp } = useCustomerAuth();
  const { t } = useLanguage();

  const [mode, setMode] = useState('login'); // login | register | verify_otp | forgot | reset_otp
  const [form, setForm] = useState({
    full_name: '',
    mobile: '',
    whatsapp_number: '',
    email: '',
    password: '',
    confirm_password: '',
    otp: '',
    new_password: '',
  });
  const [otpBanner, setOtpBanner] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const cust = await loginCustomer(form.mobile, form.password);
      onSuccess?.(cust);
    } catch (err) {
      if (err.code === 'OTP_REQUIRED') {
        setOtpBanner(err.data);
        setMode('verify_otp');
      }
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirm_password) {
      setError('Password and confirm password do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await registerCustomer({
        full_name: form.full_name,
        mobile: form.mobile,
        whatsapp_number: form.whatsapp_number || form.mobile,
        email: form.email,
        password: form.password,
        confirm_password: form.confirm_password,
      });
      setOtpBanner(res);
      setMode('verify_otp');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await verifyOtp(form.mobile, form.otp, 'register');
      onSuccess?.(res.customer);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotStart = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await customerFetch('/api/customer/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ mobile: form.mobile }),
      });
      setOtpBanner(res);
      setMode('reset_otp');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await customerFetch('/api/customer/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          mobile: form.mobile,
          otp: form.otp,
          new_password: form.new_password,
          confirm_password: form.confirm_password,
        }),
      });
      setNotice('Password reset successfully! Please sign in.');
      setOtpBanner(null);
      setMode('login');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const resendOtp = async (purpose) => {
    setError('');
    try {
      const res = await customerFetch('/api/customer/auth/resend-otp', {
        method: 'POST',
        body: JSON.stringify({ mobile: form.mobile, purpose }),
      });
      setOtpBanner(res);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="bg-white rounded-3xl border border-[#D97706]/30 shadow-xl overflow-hidden max-w-md w-full mx-auto">
      <div className="bg-gradient-to-r from-[#5B0E14] to-[#7A141C] text-[#FDF6E7] p-5">
        <h2 className="font-display font-bold text-xl text-[#FDE68A]">
          {titleOverride ||
            (mode === 'login'
              ? t.customer.loginTitle
              : mode === 'register'
                ? t.customer.registerTitle
                : mode === 'verify_otp'
                  ? t.customer.otpTitle
                  : t.customer.forgotTitle)}
        </h2>
        <div className="flex gap-2 mt-3">
          <button
            type="button"
            onClick={() => {
              setError('');
              setMode('login');
            }}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
              mode === 'login' ? 'bg-[#F59E0B] text-[#3B1E10]' : 'bg-white/10 text-[#FDF6E7]'
            }`}
          >
            {t.customer.signInBtn}
          </button>
          <button
            type="button"
            onClick={() => {
              setError('');
              setMode('register');
            }}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
              mode === 'register' ? 'bg-[#F59E0B] text-[#3B1E10]' : 'bg-white/10 text-[#FDF6E7]'
            }`}
          >
            {t.customer.registerTitle}
          </button>
        </div>
      </div>

      <div className="p-5 sm:p-6 space-y-4">
        {notice && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
            {notice}
          </div>
        )}
        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold">
            {error}
          </div>
        )}

        {otpBanner && (mode === 'verify_otp' || mode === 'reset_otp') && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs space-y-1">
            {otpBanner.deliveryStatus === 'sent' ? (
              <div className="font-bold">
                OTP sent to {otpBanner.mobile} via {otpBanner.deliveryProvider}.
              </div>
            ) : (
              <>
                <div className="font-bold">
                  SMS/WhatsApp OTP gateway is not configured by shop admin yet.
                </div>
                {otpBanner.sandboxOtpPreview && (
                  <div className="font-mono text-sm font-extrabold text-[#5B0E14]">
                    Verification OTP (Testing Preview): {otpBanner.sandboxOtpPreview}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-3.5">
            <div>
              <label className="block text-xs font-bold text-[#4A2511] mb-1">
                {t.customer.mobile}
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-[#4A2511]/50 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  required
                  value={form.mobile}
                  onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                  placeholder="10-digit mobile number"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#4A2511] mb-1">
                {t.customer.password}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#4A2511]/50 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-[#5B0E14] hover:bg-[#43090E] text-[#FDE68A] font-extrabold text-sm cursor-pointer"
            >
              {loading ? t.common.loading : t.customer.signInBtn}
            </button>
            <div className="text-right">
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setMode('forgot');
                }}
                className="text-xs font-bold text-[#5B0E14] hover:underline cursor-pointer"
              >
                {t.customer.forgotLink}
              </button>
            </div>
          </form>
        )}

        {mode === 'register' && (
          <form onSubmit={handleRegister} className="space-y-3">
            <div className="relative">
              <User className="w-4 h-4 text-[#4A2511]/50 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                placeholder={t.customer.fullName}
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
              />
            </div>
            <div className="relative">
              <Phone className="w-4 h-4 text-[#4A2511]/50 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                required
                placeholder={t.customer.mobile}
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
              />
            </div>
            <div className="relative">
              <Phone className="w-4 h-4 text-emerald-700 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                placeholder={`${t.customer.whatsapp} (same if blank)`}
                value={form.whatsapp_number}
                onChange={(e) => setForm({ ...form, whatsapp_number: e.target.value })}
                className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
              />
            </div>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#4A2511]/50 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                placeholder={t.customer.email}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
              />
            </div>
            <input
              type="password"
              required
              minLength={6}
              placeholder={`${t.customer.password} (min 6 chars)`}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
            />
            <input
              type="password"
              required
              minLength={6}
              placeholder={t.customer.confirmPassword}
              value={form.confirm_password}
              onChange={(e) => setForm({ ...form, confirm_password: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-[#5B0E14] hover:bg-[#43090E] text-[#FDE68A] font-extrabold text-sm cursor-pointer"
            >
              {loading ? t.common.loading : t.customer.registerBtn}
            </button>
          </form>
        )}

        {mode === 'verify_otp' && (
          <form onSubmit={handleVerifyOtp} className="space-y-3.5">
            <div className="flex items-center gap-2 text-xs text-[#4A2511]">
              <ShieldCheck className="w-4 h-4 text-[#5B0E14]" />
              <span>Mobile: {form.mobile}</span>
            </div>
            <input
              type="text"
              required
              maxLength={6}
              placeholder={t.customer.otpCode}
              value={form.otp}
              onChange={(e) => setForm({ ...form, otp: e.target.value })}
              className="w-full px-3 py-3 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-center text-lg font-mono font-bold tracking-widest"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-[#5B0E14] text-[#FDE68A] font-extrabold text-sm cursor-pointer"
            >
              {loading ? t.common.loading : t.customer.verifyActivate}
            </button>
            <button
              type="button"
              onClick={() => resendOtp('register')}
              className="w-full text-xs font-bold text-[#5B0E14] hover:underline cursor-pointer"
            >
              Resend OTP
            </button>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={handleForgotStart} className="space-y-3.5">
            <input
              type="tel"
              required
              placeholder={t.customer.mobile}
              value={form.mobile}
              onChange={(e) => setForm({ ...form, mobile: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-[#5B0E14] text-[#FDE68A] font-extrabold text-sm cursor-pointer"
            >
              {loading ? t.common.loading : t.customer.sendOtp}
            </button>
          </form>
        )}

        {mode === 'reset_otp' && (
          <form onSubmit={handleResetPassword} className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#5B0E14]">
              <KeyRound className="w-4 h-4" />
              Reset Password for {form.mobile}
            </div>
            <input
              type="text"
              required
              maxLength={6}
              placeholder={t.customer.otpCode}
              value={form.otp}
              onChange={(e) => setForm({ ...form, otp: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-center font-mono font-bold tracking-widest"
            />
            <input
              type="password"
              required
              minLength={6}
              placeholder="New Password"
              value={form.new_password}
              onChange={(e) => setForm({ ...form, new_password: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
            />
            <input
              type="password"
              required
              minLength={6}
              placeholder={t.customer.confirmPassword}
              value={form.confirm_password}
              onChange={(e) => setForm({ ...form, confirm_password: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-[#5B0E14] text-[#FDE68A] font-extrabold text-sm cursor-pointer"
            >
              {loading ? t.common.loading : 'Update Password'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
