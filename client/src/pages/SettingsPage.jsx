import { useCallback, useEffect, useState } from 'react';
import {
  Store,
  Printer,
  ShieldCheck,
  Database,
  Upload,
  Download,
  Save,
  UserPlus,
  Trash2,
  KeyRound,
  CheckCircle2,
} from 'lucide-react';
import { apiFetch, getStoredToken } from '../api/client.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { compressImageFile } from '../utils/imageCompress.js';
import ConfirmModal from '../components/ConfirmModal.jsx';

export default function SettingsPage() {
  const { t } = useLanguage();
  const { settings, storage, updateSettings, reloadSettings } = useSettings();
  const { user: currentUser } = useAuth();

  const [tab, setTab] = useState('shop');
  const [form, setForm] = useState(settings);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Password Change
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });

  // Users Management
  const [users, setUsers] = useState([]);
  const [newUser, setNewUser] = useState({
    username: '',
    full_name: '',
    role: 'cashier',
    password: '',
  });
  const [resetUserPw, setResetUserPw] = useState({});

  // Restore Backup
  const [pendingRestoreData, setPendingRestoreData] = useState(null);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const loadUsers = useCallback(async () => {
    try {
      const res = await apiFetch('/api/auth/users');
      setUsers(res.users || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (tab === 'users') {
      loadUsers();
    }
  }, [tab, loadUsers]);

  const showOk = (msg) => {
    setError('');
    setNotice(msg);
    setTimeout(() => setNotice(''), 4000);
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await updateSettings(form);
      showOk('Settings saved successfully!');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 400, 0.85);
      setForm((prev) => ({ ...prev, shop_logo: compressed }));
    } catch (err) {
      setError(err.message);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(pwForm),
      });
      setPwForm({ currentPassword: '', newPassword: '' });
      showOk('Password updated successfully!');
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/auth/users', {
        method: 'POST',
        body: JSON.stringify(newUser),
      });
      setNewUser({ username: '', full_name: '', role: 'cashier', password: '' });
      await loadUsers();
      showOk('Staff account created!');
    } catch (err) {
      setError(err.message);
    }
  };

  const toggleUserActive = async (u) => {
    try {
      await apiFetch(`/api/auth/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !u.is_active }),
      });
      await loadUsers();
    } catch (err) {
      setError(err.message);
    }
  };

  const applyPasswordReset = async (u) => {
    const pw = resetUserPw[u.id];
    if (!pw || pw.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    try {
      await apiFetch(`/api/auth/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ password: pw }),
      });
      setResetUserPw((prev) => ({ ...prev, [u.id]: '' }));
      await loadUsers();
      showOk(`Password updated for ${u.username}`);
    } catch (err) {
      setError(err.message);
    }
  };

  const deleteUser = async (u) => {
    try {
      await apiFetch(`/api/auth/users/${u.id}`, { method: 'DELETE' });
      await loadUsers();
      showOk(`Deleted user ${u.username}`);
    } catch (err) {
      setError(err.message);
    }
  };

  const downloadBackup = async (type) => {
    setError('');
    try {
      const token = getStoredToken();
      const res = await fetch(`/api/settings/backup/${type}`, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'Backup download failed');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download =
        type === 'sqlite'
          ? `mashhoor-jalebi-pos-${new Date().toISOString().slice(0, 10)}.db`
          : `mashhoor-jalebi-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRestoreFilePick = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      setPendingRestoreData(parsed);
    } catch {
      setError('Invalid JSON backup file.');
    } finally {
      e.target.value = '';
    }
  };

  const confirmRestore = async () => {
    if (!pendingRestoreData) return;
    setRestoring(true);
    try {
      await apiFetch('/api/settings/restore/json', {
        method: 'POST',
        body: JSON.stringify(pendingRestoreData),
      });
      setPendingRestoreData(null);
      await reloadSettings();
      showOk('Database restored successfully!');
    } catch (err) {
      setError(err.message);
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Header + Tabs */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#4A2511]/15 shadow-xs space-y-4">
        <div>
          <h2 className="font-display font-bold text-xl text-[#5B0E14]">{t.settings.title}</h2>
          <p className="text-xs sm:text-sm text-[#4A2511]/70">{t.settings.subtitle}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'shop', label: t.settings.shopTab, icon: Store },
            { id: 'printer', label: t.settings.printerTab, icon: Printer },
            { id: 'users', label: t.settings.usersTab, icon: ShieldCheck },
            { id: 'backup', label: t.settings.backupTab, icon: Database },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer min-h-[42px] ${
                  tab === item.id
                    ? 'bg-[#5B0E14] text-[#FDE68A]'
                    : 'bg-[#FDF6E7] text-[#4A2511] border border-[#4A2511]/20'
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
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {notice}
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-semibold">
          {error}
        </div>
      )}

      {/* TAB 1: Shop & Receipt */}
      {tab === 'shop' && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white rounded-2xl p-5 border border-[#4A2511]/15 shadow-xs space-y-4"
        >
          <div className="flex flex-wrap items-center gap-4 p-4 rounded-xl bg-[#FDF6E7] border border-[#D97706]/25">
            <img
              src={form.shop_logo || '/images/logo.jpg'}
              alt="Shop Logo"
              className="w-20 h-20 rounded-2xl object-cover border-2 border-[#5B0E14]"
            />
            <div className="space-y-1.5">
              <div className="text-xs font-bold uppercase tracking-wider text-[#4A2511]">
                {t.settings.shopLogo}
              </div>
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#5B0E14] text-[#FDE68A] text-xs font-bold cursor-pointer">
                <Upload className="w-4 h-4" />
                {t.settings.uploadLogo}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[#4A2511] mb-1">
                {t.settings.shopName}
              </label>
              <input
                type="text"
                required
                value={form.shop_name || ''}
                onChange={(e) => setForm({ ...form, shop_name: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#4A2511] mb-1">
                {t.settings.phone}
              </label>
              <input
                type="text"
                value={form.shop_phone || ''}
                onChange={(e) => setForm({ ...form, shop_phone: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-[#4A2511] mb-1">
                {t.settings.address}
              </label>
              <input
                type="text"
                value={form.shop_address || ''}
                onChange={(e) => setForm({ ...form, shop_address: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#4A2511] mb-1">
                {t.settings.tagline}
              </label>
              <input
                type="text"
                value={form.shop_tagline || ''}
                onChange={(e) => setForm({ ...form, shop_tagline: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#4A2511] mb-1">
                {t.settings.gstNumber}
              </label>
              <input
                type="text"
                value={form.shop_gst || ''}
                onChange={(e) => setForm({ ...form, shop_gst: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-[#4A2511] mb-1">
                {t.settings.receiptFooter}
              </label>
              <textarea
                rows={3}
                value={form.receipt_footer || ''}
                onChange={(e) => setForm({ ...form, receipt_footer: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-5 py-3 rounded-xl bg-[#5B0E14] hover:bg-[#43090E] text-[#FDE68A] font-extrabold text-sm flex items-center gap-2 cursor-pointer min-h-[44px]"
          >
            <Save className="w-4 h-4" />
            {saving ? t.common.loading : t.settings.saveSettings}
          </button>
        </form>
      )}

      {/* TAB 2: Printer & Tax */}
      {tab === 'printer' && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white rounded-2xl p-5 border border-[#4A2511]/15 shadow-xs space-y-5"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-[#FDF6E7] border border-[#D97706]/25 space-y-3">
              <label className="flex items-center gap-2.5 font-bold text-sm text-[#3B1E10] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.gst_enabled === 'true'}
                  onChange={(e) =>
                    setForm({ ...form, gst_enabled: e.target.checked ? 'true' : 'false' })
                  }
                  className="w-4 h-4 accent-[#5B0E14]"
                />
                {t.settings.enableGst}
              </label>

              <div>
                <label className="block text-xs font-bold text-[#4A2511] mb-1">
                  {t.settings.gstRate}
                </label>
                <input
                  type="number"
                  min="0"
                  max="50"
                  step="any"
                  value={form.gst_rate || '5'}
                  onChange={(e) => setForm({ ...form, gst_rate: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#4A2511]/20 text-sm"
                />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#FDF6E7] border border-[#D97706]/25 space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#4A2511] mb-1">
                  {t.settings.paperWidth}
                </label>
                <select
                  value={form.paper_width || '80mm'}
                  onChange={(e) => setForm({ ...form, paper_width: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#4A2511]/20 text-sm font-semibold"
                >
                  <option value="80mm">80mm Thermal Standard</option>
                  <option value="58mm">58mm Compact Thermal</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#4A2511] mb-1">
                  {t.settings.printMode}
                </label>
                <select
                  value={form.printer_mode || 'browser'}
                  onChange={(e) => setForm({ ...form, printer_mode: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#4A2511]/20 text-sm font-semibold"
                >
                  <option value="browser">{t.settings.browserPrint}</option>
                  <option value="bridge">{t.settings.bridgePrint}</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#4A2511] mb-1">
                {t.settings.bridgeUrl}
              </label>
              <input
                type="text"
                value={form.printer_bridge_url || ''}
                onChange={(e) => setForm({ ...form, printer_bridge_url: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
              />
            </div>

            <div className="flex items-center">
              <label className="flex items-center gap-2.5 font-bold text-sm text-[#3B1E10] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.auto_print_both !== 'false'}
                  onChange={(e) =>
                    setForm({ ...form, auto_print_both: e.target.checked ? 'true' : 'false' })
                  }
                  className="w-4 h-4 accent-[#5B0E14]"
                />
                {t.settings.autoPrintBoth}
              </label>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#4A2511] mb-1">
                {t.settings.customerPrinter}
              </label>
              <input
                type="text"
                placeholder="Thermal-80mm-Counter or 192.168.1.50:9100"
                value={form.customer_printer_name || ''}
                onChange={(e) => setForm({ ...form, customer_printer_name: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#4A2511] mb-1">
                {t.settings.kitchenPrinter}
              </label>
              <input
                type="text"
                placeholder="Thermal-80mm-Kitchen or 192.168.1.51:9100"
                value={form.kitchen_printer_name || ''}
                onChange={(e) => setForm({ ...form, kitchen_printer_name: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
              />
            </div>
          </div>

          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
            <div className="font-bold">Silent Direct Printing Setup (Optional):</div>
            <p>
              To print directly to LAN/USB 80mm thermal printers without browser dialogs, run{' '}
              <code className="px-1.5 py-0.5 rounded bg-amber-200/70 font-mono">
                npm run print-agent
              </code>{' '}
              on the shop counter PC and set Printer Mode to <strong>Local Silent Print Bridge</strong>.
            </p>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-5 py-3 rounded-xl bg-[#5B0E14] hover:bg-[#43090E] text-[#FDE68A] font-extrabold text-sm flex items-center gap-2 cursor-pointer min-h-[44px]"
          >
            <Save className="w-4 h-4" />
            {t.settings.saveSettings}
          </button>
        </form>
      )}

      {/* TAB 3: Users & Password */}
      {tab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Change Own Password */}
          <form
            onSubmit={handleChangePassword}
            className="lg:col-span-5 bg-white rounded-2xl p-5 border border-[#4A2511]/15 shadow-xs space-y-4"
          >
            <div className="flex items-center gap-2 font-bold text-base text-[#5B0E14]">
              <KeyRound className="w-5 h-5" />
              {t.settings.changePassword} ({currentUser?.username})
            </div>

            <div>
              <label className="block text-xs font-bold text-[#4A2511] mb-1">
                {t.settings.currentPassword}
              </label>
              <input
                type="password"
                required
                value={pwForm.currentPassword}
                onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#4A2511] mb-1">
                {t.settings.newPassword}
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={pwForm.newPassword}
                onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#5B0E14] hover:bg-[#43090E] text-[#FDE68A] font-bold text-sm cursor-pointer min-h-[44px]"
            >
              {t.settings.changePassword}
            </button>
          </form>

          {/* Staff Management */}
          <div className="lg:col-span-7 bg-white rounded-2xl p-5 border border-[#4A2511]/15 shadow-xs space-y-4">
            <h3 className="font-bold text-base text-[#5B0E14]">{t.settings.userManagement}</h3>

            <form
              onSubmit={handleCreateUser}
              className="p-3.5 rounded-xl bg-[#FDF6E7] border border-[#D97706]/25 grid grid-cols-1 sm:grid-cols-2 gap-2.5"
            >
              <input
                type="text"
                required
                placeholder="Username (e.g. counter2)"
                value={newUser.username}
                onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                className="px-3 py-2 rounded-xl bg-white border border-[#4A2511]/20 text-xs sm:text-sm"
              />
              <input
                type="text"
                required
                placeholder="Full Name"
                value={newUser.full_name}
                onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })}
                className="px-3 py-2 rounded-xl bg-white border border-[#4A2511]/20 text-xs sm:text-sm"
              />
              <select
                value={newUser.role}
                onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                className="px-3 py-2 rounded-xl bg-white border border-[#4A2511]/20 text-xs sm:text-sm"
              >
                <option value="cashier">Cashier</option>
                <option value="kitchen">Kitchen Staff</option>
                <option value="admin">Admin</option>
              </select>
              <input
                type="password"
                required
                minLength={6}
                placeholder="Password (min 6 chars)"
                value={newUser.password}
                onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                className="px-3 py-2 rounded-xl bg-white border border-[#4A2511]/20 text-xs sm:text-sm"
              />
              <button
                type="submit"
                className="sm:col-span-2 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#3B1E10] font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                {t.settings.addUser}
              </button>
            </form>

            <div className="space-y-2.5">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="p-3 rounded-xl border border-[#4A2511]/15 flex flex-wrap items-center justify-between gap-2.5"
                >
                  <div>
                    <div className="font-bold text-sm text-[#3B1E10]">
                      {u.full_name}{' '}
                      <span className="text-xs font-normal text-[#4A2511]/70">
                        (@{u.username})
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-[#5B0E14] uppercase">
                      {u.role} • {u.is_active ? 'Active' : 'Disabled'}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      type="password"
                      placeholder="New password"
                      value={resetUserPw[u.id] || ''}
                      onChange={(e) =>
                        setResetUserPw((prev) => ({ ...prev, [u.id]: e.target.value }))
                      }
                      className="w-28 px-2.5 py-1.5 rounded-lg bg-[#FDF6E7] border border-[#4A2511]/20 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => applyPasswordReset(u)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#5B0E14] text-[#FDE68A] text-xs font-bold cursor-pointer"
                    >
                      Set PW
                    </button>
                    {u.id !== currentUser?.id && (
                      <>
                        <button
                          type="button"
                          onClick={() => toggleUserActive(u)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#F6E9CE] text-[#3B1E10] text-xs font-bold cursor-pointer"
                        >
                          {u.is_active ? 'Disable' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteUser(u)}
                          className="p-1.5 rounded-lg bg-red-50 text-red-700 border border-red-200 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Backup & Database */}
      {tab === 'backup' && (
        <div className="bg-white rounded-2xl p-5 border border-[#4A2511]/15 shadow-xs space-y-4">
          <h3 className="font-bold text-base text-[#5B0E14]">{t.settings.backupTitle}</h3>

          <div className="p-4 rounded-xl bg-[#FDF6E7] border border-[#D97706]/30 text-sm space-y-1">
            <div>
              <strong>Storage Mode:</strong>{' '}
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-white border border-[#4A2511]/15">
                {storage.mode}
              </span>
            </div>
            <p className="text-xs text-[#4A2511]/75">
              {storage.persistent
                ? 'Persistent database storage is active. Orders, menu items, and counters survive restarts.'
                : 'Running in Vercel serverless ephemeral mode (/tmp). Set TURSO_DATABASE_URL & TURSO_AUTH_TOKEN in Vercel environment variables for persistent multi-device cloud SQLite, or run locally for persistent SQLite on disk.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => downloadBackup('json')}
              className="px-4 py-2.5 rounded-xl bg-[#5B0E14] hover:bg-[#43090E] text-[#FDE68A] text-sm font-bold flex items-center gap-2 cursor-pointer min-h-[44px]"
            >
              <Download className="w-4 h-4" />
              {t.settings.downloadJson}
            </button>

            {storage.mode !== 'turso-libsql' && (
              <button
                type="button"
                onClick={() => downloadBackup('sqlite')}
                className="px-4 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#3B1E10] text-sm font-bold flex items-center gap-2 cursor-pointer min-h-[44px]"
              >
                <Database className="w-4 h-4" />
                {t.settings.downloadSqlite}
              </button>
            )}

            <label className="px-4 py-2.5 rounded-xl bg-[#F6E9CE] hover:bg-[#F59E0B]/40 text-[#3B1E10] border border-[#D97706]/30 text-sm font-bold flex items-center gap-2 cursor-pointer min-h-[44px]">
              <Upload className="w-4 h-4" />
              {t.settings.restoreJson}
              <input
                type="file"
                accept="application/json"
                onChange={handleRestoreFilePick}
                className="hidden"
              />
            </label>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(pendingRestoreData)}
        title={t.settings.restoreJson}
        message="Restoring a JSON backup will replace current menu items, orders, and settings with the backup contents. Continue?"
        confirmLabel="Restore Backup"
        cancelLabel={t.common.cancel}
        loading={restoring}
        onCancel={() => setPendingRestoreData(null)}
        onConfirm={confirmRestore}
      />
    </div>
  );
}
