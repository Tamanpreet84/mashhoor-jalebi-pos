import { useCallback, useEffect, useState } from 'react';
import {
  Store,
  Truck,
  KeyRound,
  Printer,
  ShieldCheck,
  Database,
  Users,
  Save,
  Upload,
  Download,
  UserPlus,
  Trash2,
} from 'lucide-react';
import { getStaffToken, staffFetch } from '../../api/client.js';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { useSettings } from '../../context/SettingsContext.jsx';
import { useStaffAuth } from '../../context/StaffAuthContext.jsx';
import { compressImageFile } from '../../utils/imageCompress.js';
import ConfirmModal from '../../components/ConfirmModal.jsx';

export default function StaffSettingsPage() {
  const { t } = useLanguage();
  const { settings, storage, updateSettings, reloadSettings } = useSettings();
  const { staff } = useStaffAuth();

  const [tab, setTab] = useState('shop');
  const [form, setForm] = useState(settings);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [users, setUsers] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [newUser, setNewUser] = useState({ username: '', full_name: '', role: 'cashier', password: '' });
  const [pwForm, setPwForm] = useState({ current_password: '', new_password: '', confirm_password: '' });
  const [pendingRestore, setPendingRestore] = useState(null);

  const loadOwnerSettings = useCallback(async () => {
    try {
      const res = await staffFetch('/api/staff/settings');
      if (res.settings) setForm(res.settings);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    loadOwnerSettings();
  }, [loadOwnerSettings]);

  useEffect(() => {
    if (tab === 'users') {
      staffFetch('/api/staff/auth/users').then((r) => setUsers(r.users || [])).catch(() => {});
    } else if (tab === 'customers') {
      staffFetch('/api/staff/settings/customers').then((r) => setCustomers(r.customers || [])).catch(() => {});
    }
  }, [tab]);

  const showOk = (msg) => {
    setError('');
    setNotice(msg);
    setTimeout(() => setNotice(''), 4000);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await updateSettings(form);
      await loadOwnerSettings();
      showOk('Settings updated!');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const compressed = await compressImageFile(file, 400, 0.85);
    setForm((prev) => ({ ...prev, shop_logo: compressed }));
  };

  const changeOwnPw = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await staffFetch('/api/staff/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(pwForm),
      });
      setPwForm({ current_password: '', new_password: '', confirm_password: '' });
      showOk('Password updated successfully!');
    } catch (err) {
      setError(err.message);
    }
  };

  const createStaff = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await staffFetch('/api/staff/auth/users', {
        method: 'POST',
        body: JSON.stringify(newUser),
      });
      setNewUser({ username: '', full_name: '', role: 'cashier', password: '' });
      const res = await staffFetch('/api/staff/auth/users');
      setUsers(res.users || []);
      showOk('Staff account created!');
    } catch (err) {
      setError(err.message);
    }
  };

  const deleteStaff = async (id) => {
    try {
      await staffFetch(`/api/staff/auth/users/${id}`, { method: 'DELETE' });
      setUsers((prev) => prev.filter((u) => u.id !== id));
    } catch (err) {
      setError(err.message);
    }
  };

  const downloadBackup = async (type) => {
    const res = await fetch(`/api/staff/settings/backup/${type}`, {
      credentials: 'include',
      headers: { Authorization: `Bearer ${getStaffToken()}` },
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || 'Backup failed');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = type === 'sqlite' ? 'mashhoor-jalebi.db' : 'mashhoor-jalebi-backup.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const confirmRestore = async () => {
    try {
      await staffFetch('/api/staff/settings/restore/json', {
        method: 'POST',
        body: JSON.stringify(pendingRestore),
      });
      setPendingRestore(null);
      await reloadSettings();
      showOk('Backup restored!');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#4A2511]/15 space-y-4">
        <div>
          <h2 className="font-display font-bold text-xl text-[#5B0E14]">{t.settings.title}</h2>
          <p className="text-xs sm:text-sm text-[#4A2511]/70">{t.settings.subtitle}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'shop', label: 'Shop & Receipt', icon: Store },
            { id: 'delivery', label: 'Delivery & Prep Times', icon: Truck },
            { id: 'integrations', label: 'WhatsApp, SMS & Razorpay', icon: KeyRound },
            { id: 'printer', label: 'Printer & GST', icon: Printer },
            { id: 'users', label: 'Staff & Passwords', icon: ShieldCheck },
            { id: 'customers', label: 'Customers', icon: Users },
            { id: 'backup', label: 'Database & Backup', icon: Database },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer ${
                  tab === item.id ? 'bg-[#5B0E14] text-[#FDE68A]' : 'bg-[#FDF6E7] text-[#4A2511]'
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-bold">
          {notice}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-bold">
          {error}
        </div>
      )}

      {tab === 'shop' && (
        <form onSubmit={handleSave} className="bg-white rounded-2xl p-5 border border-[#4A2511]/15 space-y-4">
          <div className="flex items-center gap-4">
            <img src={form.shop_logo || '/images/logo.jpg'} alt="Logo" className="w-16 h-16 rounded-2xl object-cover border" />
            <label className="px-4 py-2 rounded-xl bg-[#5B0E14] text-[#FDE68A] text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-4 h-4" />
              Upload Logo
              <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
            </label>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <input type="text" value={form.shop_name || ''} onChange={(e) => setForm({ ...form, shop_name: e.target.value })} placeholder="Shop Name" className="px-3 py-2.5 rounded-xl bg-[#FDF6E7] border text-sm" />
            <input type="text" value={form.shop_phone || ''} onChange={(e) => setForm({ ...form, shop_phone: e.target.value })} placeholder="Shop Contact Numbers" className="px-3 py-2.5 rounded-xl bg-[#FDF6E7] border text-sm" />
            <input type="text" value={form.shop_address || ''} onChange={(e) => setForm({ ...form, shop_address: e.target.value })} placeholder="Shop Address" className="md:col-span-2 px-3 py-2.5 rounded-xl bg-[#FDF6E7] border text-sm" />
            <input type="text" value={form.owner_whatsapp || ''} onChange={(e) => setForm({ ...form, owner_whatsapp: e.target.value })} placeholder="Owner WhatsApp (+919215211025)" className="px-3 py-2.5 rounded-xl bg-[#FDF6E7] border text-sm" />
            <input type="text" value={form.shop_gst || ''} onChange={(e) => setForm({ ...form, shop_gst: e.target.value })} placeholder="GSTIN (Optional)" className="px-3 py-2.5 rounded-xl bg-[#FDF6E7] border text-sm" />
            <textarea rows={2} value={form.receipt_footer || ''} onChange={(e) => setForm({ ...form, receipt_footer: e.target.value })} placeholder="Receipt Footer" className="md:col-span-2 px-3 py-2.5 rounded-xl bg-[#FDF6E7] border text-sm" />
          </div>
          <button type="submit" disabled={saving} className="px-5 py-2.5 rounded-xl bg-[#5B0E14] text-[#FDE68A] font-bold text-sm flex items-center gap-2 cursor-pointer">
            <Save className="w-4 h-4" />
            {t.settings.saveSettings}
          </button>
        </form>
      )}

      {tab === 'delivery' && (
        <form onSubmit={handleSave} className="bg-white rounded-2xl p-5 border border-[#4A2511]/15 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <label className="flex items-center gap-2 font-bold">
              <input type="checkbox" checked={form.online_ordering_enabled === 'true'} onChange={(e) => setForm({ ...form, online_ordering_enabled: e.target.checked ? 'true' : 'false' })} />
              Enable Online Website Ordering
            </label>
            <label className="flex items-center gap-2 font-bold">
              <input type="checkbox" checked={form.delivery_enabled === 'true'} onChange={(e) => setForm({ ...form, delivery_enabled: e.target.checked ? 'true' : 'false' })} />
              Enable Home Delivery
            </label>
            <label className="flex items-center gap-2 font-bold">
              <input type="checkbox" checked={form.cod_enabled === 'true'} onChange={(e) => setForm({ ...form, cod_enabled: e.target.checked ? 'true' : 'false' })} />
              Enable Cash on Delivery (COD)
            </label>
            <label className="flex items-center gap-2 font-bold">
              <input type="checkbox" checked={form.cash_on_pickup_enabled !== 'false'} onChange={(e) => setForm({ ...form, cash_on_pickup_enabled: e.target.checked ? 'true' : 'false' })} />
              Enable Cash on Pickup
            </label>
            <div>
              <label className="block text-xs font-bold mb-1">Delivery Charge (₹)</label>
              <input type="number" value={form.delivery_charge || '30'} onChange={(e) => setForm({ ...form, delivery_charge: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-[#FDF6E7] border text-sm" />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Free Delivery Above (₹, 0 = always charge)</label>
              <input type="number" value={form.free_delivery_above || '500'} onChange={(e) => setForm({ ...form, free_delivery_above: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-[#FDF6E7] border text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold mb-1">Service Areas / Pincodes</label>
              <input type="text" value={form.delivery_service_areas || ''} onChange={(e) => setForm({ ...form, delivery_service_areas: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-[#FDF6E7] border text-sm" />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Small Order Prep Time (mins)</label>
              <input type="number" value={form.prep_time_small_mins || '10'} onChange={(e) => setForm({ ...form, prep_time_small_mins: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-[#FDF6E7] border text-sm" />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Medium Order Prep Time (mins)</label>
              <input type="number" value={form.prep_time_medium_mins || '15'} onChange={(e) => setForm({ ...form, prep_time_medium_mins: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-[#FDF6E7] border text-sm" />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Large Order Prep Time (mins)</label>
              <input type="number" value={form.prep_time_large_mins || '25'} onChange={(e) => setForm({ ...form, prep_time_large_mins: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-[#FDF6E7] border text-sm" />
            </div>
          </div>
          <button type="submit" disabled={saving} className="px-5 py-2.5 rounded-xl bg-[#5B0E14] text-[#FDE68A] font-bold text-sm flex items-center gap-2 cursor-pointer">
            <Save className="w-4 h-4" />
            {t.settings.saveSettings}
          </button>
        </form>
      )}

      {tab === 'integrations' && (
        <form onSubmit={handleSave} className="bg-white rounded-2xl p-5 border border-[#4A2511]/15 space-y-5">
          <div className="space-y-3">
            <h3 className="font-bold text-base text-[#5B0E14]">Razorpay Payment Gateway (Live / Test Keys)</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input type="text" value={form.razorpay_key_id || ''} onChange={(e) => setForm({ ...form, razorpay_key_id: e.target.value })} placeholder="Razorpay Key ID (rzp_...)" className="px-3 py-2 rounded-xl bg-[#FDF6E7] border text-sm" />
              <input type="password" value={form.razorpay_key_secret || ''} onChange={(e) => setForm({ ...form, razorpay_key_secret: e.target.value })} placeholder={form.razorpay_key_secret_configured ? `Secret saved (${form.razorpay_key_secret_masked})` : 'Razorpay Key Secret'} className="px-3 py-2 rounded-xl bg-[#FDF6E7] border text-sm" />
              <input type="password" value={form.razorpay_webhook_secret || ''} onChange={(e) => setForm({ ...form, razorpay_webhook_secret: e.target.value })} placeholder={form.razorpay_webhook_secret_configured ? `Webhook saved (${form.razorpay_webhook_secret_masked})` : 'Razorpay Webhook Secret'} className="px-3 py-2 rounded-xl bg-[#FDF6E7] border text-sm" />
            </div>
          </div>

          <div className="space-y-3 border-t pt-4">
            <h3 className="font-bold text-base text-[#5B0E14]">Official Meta WhatsApp Business Cloud API</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input type="text" value={form.meta_whatsapp_phone_id || ''} onChange={(e) => setForm({ ...form, meta_whatsapp_phone_id: e.target.value })} placeholder="WhatsApp Phone Number ID" className="px-3 py-2 rounded-xl bg-[#FDF6E7] border text-sm" />
              <input type="password" value={form.meta_whatsapp_token || ''} onChange={(e) => setForm({ ...form, meta_whatsapp_token: e.target.value })} placeholder={form.meta_whatsapp_token_configured ? `Token saved (${form.meta_whatsapp_token_masked})` : 'Permanent Access Token'} className="px-3 py-2 rounded-xl bg-[#FDF6E7] border text-sm" />
              <input type="password" value={form.meta_whatsapp_verify_token || ''} onChange={(e) => setForm({ ...form, meta_whatsapp_verify_token: e.target.value })} placeholder={form.meta_whatsapp_verify_token_configured ? 'Verify Token Saved' : 'Webhook Verify Token'} className="px-3 py-2 rounded-xl bg-[#FDF6E7] border text-sm" />
            </div>
          </div>

          <div className="space-y-3 border-t pt-4">
            <h3 className="font-bold text-base text-[#5B0E14]">Indian SMS Provider & Optional Call Alert</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <select value={form.sms_provider || 'none'} onChange={(e) => setForm({ ...form, sms_provider: e.target.value })} className="px-3 py-2 rounded-xl bg-[#FDF6E7] border text-sm">
                <option value="none">None / Not Configured</option>
                <option value="fast2sms">Fast2SMS</option>
                <option value="msg91">MSG91</option>
              </select>
              <input type="password" value={form.sms_api_key || ''} onChange={(e) => setForm({ ...form, sms_api_key: e.target.value })} placeholder={form.sms_api_key_configured ? `API Key Saved (${form.sms_api_key_masked})` : 'SMS API Key'} className="px-3 py-2 rounded-xl bg-[#FDF6E7] border text-sm" />
              <input type="text" value={form.sms_sender_id || ''} onChange={(e) => setForm({ ...form, sms_sender_id: e.target.value })} placeholder="Sender ID (e.g. MHJLEB)" className="px-3 py-2 rounded-xl bg-[#FDF6E7] border text-sm" />
              <input type="url" value={form.call_webhook_url || ''} onChange={(e) => setForm({ ...form, call_webhook_url: e.target.value })} placeholder="Optional Owner Call Webhook URL" className="md:col-span-2 px-3 py-2 rounded-xl bg-[#FDF6E7] border text-sm" />
              <label className="flex items-center gap-2 text-xs font-bold">
                <input type="checkbox" checked={form.allow_otp_sandbox_preview === 'true'} onChange={(e) => setForm({ ...form, allow_otp_sandbox_preview: e.target.checked ? 'true' : 'false' })} />
                Show Testing OTP Preview when SMS gateway unconfigured
              </label>
            </div>
          </div>

          <button type="submit" disabled={saving} className="px-5 py-2.5 rounded-xl bg-[#5B0E14] text-[#FDE68A] font-bold text-sm flex items-center gap-2 cursor-pointer">
            <Save className="w-4 h-4" />
            {t.settings.saveSettings}
          </button>
        </form>
      )}

      {tab === 'printer' && (
        <form onSubmit={handleSave} className="bg-white rounded-2xl p-5 border border-[#4A2511]/15 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="flex items-center gap-2 font-bold text-sm">
              <input type="checkbox" checked={form.gst_enabled === 'true'} onChange={(e) => setForm({ ...form, gst_enabled: e.target.checked ? 'true' : 'false' })} />
              Enable GST on Customer Receipts
            </label>
            <input type="number" step="any" value={form.gst_rate || '5'} onChange={(e) => setForm({ ...form, gst_rate: e.target.value })} placeholder="GST %" className="px-3 py-2 rounded-xl bg-[#FDF6E7] border text-sm" />
            <select value={form.printer_mode || 'browser'} onChange={(e) => setForm({ ...form, printer_mode: e.target.value })} className="px-3 py-2 rounded-xl bg-[#FDF6E7] border text-sm">
              <option value="browser">Browser Print / Demo / PDF</option>
              <option value="bridge">80mm Silent Print Bridge (Node/QZ)</option>
            </select>
            <select value={form.paper_width || '80mm'} onChange={(e) => setForm({ ...form, paper_width: e.target.value })} className="px-3 py-2 rounded-xl bg-[#FDF6E7] border text-sm">
              <option value="80mm">80mm Thermal Roll</option>
              <option value="58mm">58mm Compact Roll</option>
            </select>
            <input type="text" value={form.printer_bridge_url || ''} onChange={(e) => setForm({ ...form, printer_bridge_url: e.target.value })} placeholder="Print Bridge URL (http://localhost:9100)" className="px-3 py-2 rounded-xl bg-[#FDF6E7] border text-sm" />
            <input type="text" value={form.customer_printer_name || ''} onChange={(e) => setForm({ ...form, customer_printer_name: e.target.value })} placeholder="Shared 80mm Printer Target" className="px-3 py-2 rounded-xl bg-[#FDF6E7] border text-sm" />
          </div>
          <button type="submit" disabled={saving} className="px-5 py-2.5 rounded-xl bg-[#5B0E14] text-[#FDE68A] font-bold text-sm flex items-center gap-2 cursor-pointer">
            <Save className="w-4 h-4" />
            {t.settings.saveSettings}
          </button>
        </form>
      )}

      {tab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form onSubmit={changeOwnPw} className="bg-white rounded-2xl p-5 border border-[#4A2511]/15 space-y-3">
            <h3 className="font-bold text-base text-[#5B0E14]">Change My Password ({staff?.username})</h3>
            <input type="password" required placeholder="Current Password" value={pwForm.current_password} onChange={(e) => setPwForm({ ...pwForm, current_password: e.target.value })} className="w-full px-3 py-2.5 rounded-xl bg-[#FDF6E7] border text-sm" />
            <input type="password" required minLength={8} placeholder="New Password (min 8 chars)" value={pwForm.new_password} onChange={(e) => setPwForm({ ...pwForm, new_password: e.target.value })} className="w-full px-3 py-2.5 rounded-xl bg-[#FDF6E7] border text-sm" />
            <input type="password" required minLength={8} placeholder="Confirm New Password" value={pwForm.confirm_password} onChange={(e) => setPwForm({ ...pwForm, confirm_password: e.target.value })} className="w-full px-3 py-2.5 rounded-xl bg-[#FDF6E7] border text-sm" />
            <button type="submit" className="px-4 py-2.5 rounded-xl bg-[#5B0E14] text-[#FDE68A] font-bold text-sm cursor-pointer">Update Password</button>
          </form>

          <div className="bg-white rounded-2xl p-5 border border-[#4A2511]/15 space-y-4">
            <h3 className="font-bold text-base text-[#5B0E14]">Owner & Cashier Staff Accounts</h3>
            <form onSubmit={createStaff} className="grid grid-cols-2 gap-2">
              <input type="text" required placeholder="Username" value={newUser.username} onChange={(e) => setNewUser({ ...newUser, username: e.target.value })} className="px-3 py-2 rounded-xl bg-[#FDF6E7] border text-xs" />
              <input type="text" required placeholder="Full Name" value={newUser.full_name} onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })} className="px-3 py-2 rounded-xl bg-[#FDF6E7] border text-xs" />
              <select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })} className="px-3 py-2 rounded-xl bg-[#FDF6E7] border text-xs">
                <option value="cashier">Cashier</option>
                <option value="owner">Owner</option>
              </select>
              <input type="password" required minLength={8} placeholder="Initial Password (min 8)" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} className="px-3 py-2 rounded-xl bg-[#FDF6E7] border text-xs" />
              <button type="submit" className="col-span-2 py-2.5 rounded-xl bg-[#F59E0B] text-[#3B1E10] font-bold text-xs flex items-center justify-center gap-1 cursor-pointer">
                <UserPlus className="w-4 h-4" /> Add Cashier / Owner
              </button>
            </form>
            <div className="space-y-2">
              {users.map((u) => (
                <div key={u.id} className="p-2.5 rounded-xl border flex justify-between items-center text-xs">
                  <div>
                    <div className="font-bold">{u.full_name} (@{u.username})</div>
                    <div className="uppercase text-[#5B0E14] font-semibold">{u.role}</div>
                  </div>
                  {u.id !== staff?.id && (
                    <button type="button" onClick={() => deleteStaff(u.id)} className="p-1.5 text-red-600 cursor-pointer">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'customers' && (
        <div className="bg-white rounded-2xl border border-[#4A2511]/15 overflow-hidden">
          <div className="p-4 border-b font-bold text-[#5B0E14]">Registered Online Customers ({customers.length})</div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-[#FDF6E7]">
                <tr>
                  <th className="p-3">Name</th>
                  <th className="p-3">Mobile</th>
                  <th className="p-3">WhatsApp</th>
                  <th className="p-3">Verified</th>
                  <th className="p-3">Orders</th>
                  <th className="p-3">Total Spent</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {customers.map((c) => (
                  <tr key={c.id}>
                    <td className="p-3 font-bold">{c.full_name}</td>
                    <td className="p-3">{c.mobile}</td>
                    <td className="p-3">{c.whatsapp_number}</td>
                    <td className="p-3">{c.is_verified ? 'Yes' : 'Pending'}</td>
                    <td className="p-3">{c.orders_count}</td>
                    <td className="p-3 font-bold">₹{c.total_spent}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'backup' && (
        <div className="bg-white rounded-2xl p-5 border border-[#4A2511]/15 space-y-4">
          <div className="p-4 rounded-xl bg-[#FDF6E7] border border-[#D97706]/30 text-sm space-y-1">
            <div>
              <strong>Storage Engine:</strong> <code className="px-2 py-0.5 bg-white rounded">{storage.mode}</code>
            </div>
            <p className="text-xs text-[#4A2511]/75">
              {storage.persistent
                ? 'Persistent database storage is active.'
                : 'Vercel ephemeral mode active. Set DATABASE_URL (PostgreSQL/Neon/Supabase) in Vercel Environment Variables for persistent cloud storage.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => downloadBackup('json')} className="px-4 py-2.5 rounded-xl bg-[#5B0E14] text-[#FDE68A] text-sm font-bold flex items-center gap-2 cursor-pointer">
              <Download className="w-4 h-4" /> Download JSON Backup
            </button>
            {storage.mode.includes('sqlite') && (
              <button type="button" onClick={() => downloadBackup('sqlite')} className="px-4 py-2.5 rounded-xl bg-[#F59E0B] text-[#3B1E10] text-sm font-bold flex items-center gap-2 cursor-pointer">
                <Database className="w-4 h-4" /> Download SQLite (.db)
              </button>
            )}
            <label className="px-4 py-2.5 rounded-xl bg-[#F6E9CE] text-[#3B1E10] text-sm font-bold flex items-center gap-2 cursor-pointer">
              <Upload className="w-4 h-4" /> Restore JSON Backup
              <input
                type="file"
                accept="application/json"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    setPendingRestore(JSON.parse(await f.text()));
                  } catch {
                    setError('Invalid JSON backup');
                  }
                }}
                className="hidden"
              />
            </label>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(pendingRestore)}
        title="Restore Database Backup?"
        message="This will overwrite current menu items, categories, orders, and non-secret settings."
        onCancel={() => setPendingRestore(null)}
        onConfirm={confirmRestore}
      />
    </div>
  );
}
