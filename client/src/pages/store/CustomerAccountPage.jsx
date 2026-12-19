import { useCallback, useEffect, useState } from 'react';
import {
  User,
  ShoppingBag,
  MapPin,
  Receipt,
  KeyRound,
  LogOut,
  Plus,
  Trash2,
  Download,
} from 'lucide-react';
import { customerFetch, getCustomerToken } from '../../api/client.js';
import { useCustomerAuth } from '../../context/CustomerAuthContext.jsx';
import { useSettings } from '../../context/SettingsContext.jsx';
import { useRouter } from '../../context/RouterContext.jsx';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { getLocalizedPayment, getLocalizedStatus } from '../../i18n/translations.js';
import { formatCurrency } from '../../utils/imageCompress.js';
import { downloadCustomerSlipPdf } from '../../utils/pdfClient.js';
import CustomerAuthPanel from '../../components/CustomerAuthPanel.jsx';

export default function CustomerAccountPage() {
  const { customer, loading, logoutCustomer, refreshCustomer } = useCustomerAuth();
  const { settings } = useSettings();
  const { navigate } = useRouter();
  const { t, lang } = useLanguage();
  const currency = settings.currency_symbol || '₹';

  const [tab, setTab] = useState('orders');
  const [orders, setOrders] = useState([]);
  const [addresses, setAddresses] = useState([]);
  const [profileForm, setProfileForm] = useState({ full_name: '', whatsapp_number: '', email: '' });
  const [addrForm, setAddrForm] = useState({
    label: 'Home',
    address_line: '',
    landmark: '',
    area: '',
    pincode: '',
    is_default: true,
  });
  const [pwForm, setPwForm] = useState({ current_password: '', new_password: '' });
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadAccountData = useCallback(async () => {
    if (!customer) return;
    try {
      const [ordRes, addrRes] = await Promise.all([
        customerFetch('/api/customer/orders'),
        customerFetch('/api/customer/auth/addresses'),
      ]);
      setOrders(ordRes.orders || []);
      setAddresses(addrRes.addresses || []);
    } catch {
      // ignore
    }
  }, [customer]);

  useEffect(() => {
    if (customer) {
      setProfileForm({
        full_name: customer.full_name || '',
        whatsapp_number: customer.whatsapp_number || '',
        email: customer.email || '',
      });
      loadAccountData();
    }
  }, [customer, loadAccountData]);

  if (loading) return <div className="p-12 text-center text-sm">{t.common.loading}</div>;

  if (!customer) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8 animate-fade-up">
        <CustomerAuthPanel />
      </div>
    );
  }

  const saveProfile = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await customerFetch('/api/customer/auth/profile', {
        method: 'PUT',
        body: JSON.stringify(profileForm),
      });
      await refreshCustomer();
      setNotice('Profile updated!');
      setTimeout(() => setNotice(''), 3000);
    } catch (err) {
      setError(err.message);
    }
  };

  const addAddress = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await customerFetch('/api/customer/auth/addresses', {
        method: 'POST',
        body: JSON.stringify(addrForm),
      });
      setAddrForm({ label: 'Home', address_line: '', landmark: '', area: '', pincode: '', is_default: false });
      await loadAccountData();
    } catch (err) {
      setError(err.message);
    }
  };

  const deleteAddress = async (id) => {
    await customerFetch(`/api/customer/auth/addresses/${id}`, { method: 'DELETE' });
    await loadAccountData();
  };

  const changePassword = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await customerFetch('/api/customer/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(pwForm),
      });
      setPwForm({ current_password: '', new_password: '' });
      setNotice('Password changed successfully!');
      setTimeout(() => setNotice(''), 3000);
    } catch (err) {
      setError(err.message);
    }
  };

  const downloadPdf = async (order) => {
    try {
      const res = await fetch(`/api/customer/orders/${order.id}/receipt.pdf`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${getCustomerToken()}` },
      });
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${order.bill_number}-${order.order_number}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      downloadCustomerSlipPdf(order, settings);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-5 animate-fade-up">
      <div className="bg-white rounded-2xl p-5 border border-[#4A2511]/15 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-2xl text-[#5B0E14]">
            Welcome, {customer.full_name}
          </h1>
          <p className="text-xs sm:text-sm text-[#4A2511]/70">
            Mobile: {customer.mobile} • WhatsApp: {customer.whatsapp_number || customer.mobile}
          </p>
        </div>
        <button
          type="button"
          onClick={logoutCustomer}
          className="px-4 py-2 rounded-xl bg-red-50 text-red-700 border border-red-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          {t.customer.logoutBtn}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'orders', label: t.customer.ordersTab, icon: ShoppingBag },
          { id: 'bills', label: t.customer.billsTab, icon: Receipt },
          { id: 'addresses', label: t.customer.addressesTab, icon: MapPin },
          { id: 'profile', label: t.customer.profileTab, icon: User },
          { id: 'password', label: t.customer.passwordTab, icon: KeyRound },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer ${
                tab === item.id
                  ? 'bg-[#5B0E14] text-[#FDE68A]'
                  : 'bg-white text-[#4A2511] border border-[#4A2511]/15'
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.label}
            </button>
          );
        })}
      </div>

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

      {(tab === 'orders' || tab === 'bills') && (
        <div className="space-y-3">
          {orders.length === 0 ? (
            <div className="bg-white rounded-2xl p-10 text-center text-sm text-[#4A2511]/65 border border-[#4A2511]/15">
              No orders yet.
            </div>
          ) : (
            orders.map((o) => (
              <div
                key={o.id}
                className="bg-white rounded-2xl p-4 border border-[#4A2511]/15 shadow-xs flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <div className="font-extrabold text-sm text-[#5B0E14]">
                    {o.order_number} • {o.bill_number}
                  </div>
                  <div className="text-xs text-[#4A2511]/75 mt-0.5">
                    {o.items.map((i) => `${i.item_name} × ${i.quantity}`).join(', ')}
                  </div>
                  <div className="text-[11px] text-[#4A2511]/60 mt-0.5">
                    {o.display_date} • {o.display_time} • {getLocalizedStatus(o.order_status, lang)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-extrabold text-base text-[#5B0E14] mr-2">
                    {formatCurrency(o.grand_total, currency)}
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate(`/track/${o.id}`)}
                    className="px-3 py-2 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-xs font-bold cursor-pointer"
                  >
                    {t.storeNav.trackOrder}
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadPdf(o)}
                    className="px-3 py-2 rounded-xl bg-[#5B0E14] text-[#FDE68A] text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDF
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'addresses' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <form onSubmit={addAddress} className="bg-white rounded-2xl p-5 border border-[#4A2511]/15 space-y-3">
            <h3 className="font-bold text-base text-[#5B0E14]">Add Saved Address</h3>
            <input
              type="text"
              placeholder="Label (Home / Shop / Office)"
              value={addrForm.label}
              onChange={(e) => setAddrForm({ ...addrForm, label: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
            />
            <textarea
              required
              rows={2}
              placeholder="Full Address"
              value={addrForm.address_line}
              onChange={(e) => setAddrForm({ ...addrForm, address_line: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
            />
            <input
              type="text"
              placeholder="Landmark"
              value={addrForm.landmark}
              onChange={(e) => setAddrForm({ ...addrForm, landmark: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#5B0E14] text-[#FDE68A] font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Save Address
            </button>
          </form>

          <div className="space-y-3">
            {addresses.map((a) => (
              <div
                key={a.id}
                className="bg-white rounded-2xl p-4 border border-[#4A2511]/15 flex justify-between items-start gap-2"
              >
                <div>
                  <div className="font-bold text-sm text-[#5B0E14]">{a.label}</div>
                  <div className="text-xs text-[#4A2511]">{a.address_line}</div>
                  {a.landmark && <div className="text-[11px] text-[#4A2511]/65">{a.landmark}</div>}
                </div>
                <button
                  type="button"
                  onClick={() => deleteAddress(a.id)}
                  className="p-2 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'profile' && (
        <form onSubmit={saveProfile} className="bg-white rounded-2xl p-5 border border-[#4A2511]/15 max-w-lg space-y-3">
          <input
            type="text"
            required
            value={profileForm.full_name}
            onChange={(e) => setProfileForm({ ...profileForm, full_name: e.target.value })}
            placeholder={t.customer.fullName}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
          />
          <input
            type="tel"
            value={profileForm.whatsapp_number}
            onChange={(e) => setProfileForm({ ...profileForm, whatsapp_number: e.target.value })}
            placeholder={t.customer.whatsapp}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
          />
          <input
            type="email"
            value={profileForm.email}
            onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
            placeholder={t.customer.email}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
          />
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-[#5B0E14] text-[#FDE68A] font-bold text-sm cursor-pointer"
          >
            {t.common.save}
          </button>
        </form>
      )}

      {tab === 'password' && (
        <form onSubmit={changePassword} className="bg-white rounded-2xl p-5 border border-[#4A2511]/15 max-w-md space-y-3">
          <input
            type="password"
            required
            placeholder="Current Password"
            value={pwForm.current_password}
            onChange={(e) => setPwForm({ ...pwForm, current_password: e.target.value })}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
          />
          <input
            type="password"
            required
            minLength={6}
            placeholder="New Password"
            value={pwForm.new_password}
            onChange={(e) => setPwForm({ ...pwForm, new_password: e.target.value })}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
          />
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-[#5B0E14] text-[#FDE68A] font-bold text-sm cursor-pointer"
          >
            {t.customer.passwordTab}
          </button>
        </form>
      )}
    </div>
  );
}
