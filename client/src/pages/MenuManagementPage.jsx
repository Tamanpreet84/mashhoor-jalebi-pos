import { useCallback, useEffect, useState } from 'react';
import {
  Plus,
  Edit3,
  Trash2,
  FolderPlus,
  Upload,
  Check,
  X,
  Eye,
  EyeOff,
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { compressImageFile, formatCurrency } from '../utils/imageCompress.js';
import { getLocalizedCategoryName } from '../i18n/translations.js';
import ConfirmModal from '../components/ConfirmModal.jsx';

const EMPTY_FORM = {
  id: null,
  category_id: '',
  name: '',
  name_pa: '',
  name_te: '',
  name_hi: '',
  description: '',
  price: '',
  unit_label: '',
  image_url: '/images/jalebi-platter.jpg',
  is_available: true,
  is_active: true,
  stock_qty: '',
};

const PRESET_IMAGES = [
  { label: 'Jalebi Platter', url: '/images/jalebi-platter.jpg' },
  { label: 'Single Jalebi', url: '/images/jalebi-piece.jpg' },
  { label: 'Crispy Samosa', url: '/images/samosa-plate.jpg' },
  { label: 'Shop Emblem', url: '/images/logo.jpg' },
];

export default function MenuManagementPage() {
  const { t, lang } = useLanguage();
  const { settings } = useSettings();
  const currency = settings.currency_symbol || '₹';

  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [filterCat, setFilterCat] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Product Form Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  // Category Form
  const [newCatName, setNewCatName] = useState('');
  const [editingCat, setEditingCat] = useState(null);

  // Delete Confirm
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setError('');
      const [catRes, itemRes] = await Promise.all([
        apiFetch('/api/menu/categories'),
        apiFetch('/api/menu/items'),
      ]);
      setCategories(catRes.categories || []);
      setItems(itemRes.items || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openAddItem = () => {
    setForm({
      ...EMPTY_FORM,
      category_id: categories[0]?.id ? String(categories[0].id) : '',
    });
    setModalOpen(true);
  };

  const openEditItem = (item) => {
    setForm({
      id: item.id,
      category_id: String(item.category_id),
      name: item.name,
      name_pa: item.name_pa || '',
      name_te: item.name_te || '',
      name_hi: item.name_hi || '',
      description: item.description || '',
      price: String(item.price),
      unit_label: item.unit_label || '',
      image_url: item.image_url || '/images/jalebi-platter.jpg',
      is_available: Boolean(item.is_available),
      is_active: Boolean(item.is_active),
      stock_qty: item.stock_qty === null || item.stock_qty === undefined ? '' : String(item.stock_qty),
    });
    setModalOpen(true);
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 600, 0.82);
      setForm((prev) => ({ ...prev, image_url: compressed }));
    } catch (err) {
      setError(err.message);
    }
  };

  const saveItem = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = {
        ...form,
        category_id: Number(form.category_id),
        price: Number(form.price),
        stock_qty: form.stock_qty === '' ? null : Number(form.stock_qty),
      };
      if (form.id) {
        await apiFetch(`/api/menu/items/${form.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/menu/items', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const quickToggle = async (item, field) => {
    try {
      await apiFetch(`/api/menu/items/${item.id}/toggle`, {
        method: 'PATCH',
        body: JSON.stringify({ [field]: !item[field] }),
      });
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.type === 'item') {
        await apiFetch(`/api/menu/items/${deleteTarget.id}`, { method: 'DELETE' });
      } else {
        await apiFetch(`/api/menu/categories/${deleteTarget.id}`, { method: 'DELETE' });
      }
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setError(err.message);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const addCategory = async (e) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setError('');
    try {
      await apiFetch('/api/menu/categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCatName.trim() }),
      });
      setNewCatName('');
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const saveCategoryEdit = async () => {
    if (!editingCat || !editingCat.name.trim()) return;
    try {
      await apiFetch(`/api/menu/categories/${editingCat.id}`, {
        method: 'PUT',
        body: JSON.stringify({ name: editingCat.name.trim() }),
      });
      setEditingCat(null);
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const filteredItems = items.filter((item) =>
    filterCat === 'all' ? true : Number(item.category_id) === Number(filterCat)
  );

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Header */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#4A2511]/15 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-xl text-[#5B0E14]">{t.menu.title}</h2>
          <p className="text-xs sm:text-sm text-[#4A2511]/70">{t.menu.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={openAddItem}
          className="px-4 py-2.5 rounded-xl bg-[#5B0E14] hover:bg-[#43090E] text-[#FDE68A] font-extrabold text-sm flex items-center gap-2 shadow-sm cursor-pointer min-h-[44px]"
        >
          <Plus className="w-4 h-4" />
          {t.menu.addItem}
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-semibold">
          {error}
        </div>
      )}

      {/* Categories Panel */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#4A2511]/15 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-bold text-base text-[#3B1E10]">{t.menu.manageCategories}</h3>
          <form onSubmit={addCategory} className="flex items-center gap-2">
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder={t.menu.categoryName}
              className="px-3 py-2 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm focus:outline-none focus:ring-2 focus:ring-[#D97706]"
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#3B1E10] font-extrabold text-xs sm:text-sm flex items-center gap-1.5 cursor-pointer min-h-[40px]"
            >
              <FolderPlus className="w-4 h-4" />
              {t.menu.addCategory}
            </button>
          </form>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setFilterCat('all')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              filterCat === 'all'
                ? 'bg-[#5B0E14] text-[#FDE68A]'
                : 'bg-[#FDF6E7] text-[#4A2511] border border-[#4A2511]/15'
            }`}
          >
            {t.common.all} ({items.length})
          </button>

          {categories.map((cat) => (
            <div
              key={cat.id}
              className={`flex items-center gap-1.5 pl-3 pr-2 py-1.5 rounded-xl border text-xs font-bold ${
                Number(filterCat) === Number(cat.id)
                  ? 'bg-[#5B0E14] text-[#FDE68A] border-[#5B0E14]'
                  : 'bg-[#FDF6E7] text-[#4A2511] border-[#4A2511]/20'
              }`}
            >
              {editingCat?.id === cat.id ? (
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={editingCat.name}
                    onChange={(e) => setEditingCat({ ...editingCat, name: e.target.value })}
                    className="w-28 px-2 py-1 rounded bg-white text-[#3B1E10] text-xs"
                  />
                  <button
                    type="button"
                    onClick={saveCategoryEdit}
                    className="p-1 text-emerald-500 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingCat(null)}
                    className="p-1 text-red-400 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setFilterCat(cat.id)}
                    className="cursor-pointer"
                  >
                    {getLocalizedCategoryName(cat.name, lang)} ({cat.item_count})
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingCat({ id: cat.id, name: cat.name })}
                    className="p-1 opacity-75 hover:opacity-100 cursor-pointer"
                    title={t.common.edit}
                  >
                    <Edit3 className="w-3 h-3" />
                  </button>
                  {cat.item_count === 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteTarget({ type: 'category', id: cat.id, name: cat.name })
                      }
                      className="p-1 text-red-500 hover:text-red-700 cursor-pointer"
                      title={t.common.delete}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Menu Products Grid */}
      {loading ? (
        <div className="p-10 text-center text-sm text-[#4A2511]/60">{t.common.loading}</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredItems.map((item) => (
            <div
              key={item.id}
              className={`rounded-2xl bg-white border overflow-hidden shadow-xs flex flex-col justify-between ${
                !item.is_active ? 'opacity-60 border-stone-300' : 'border-[#4A2511]/15'
              }`}
            >
              <div>
                <div className="relative aspect-[4/3] bg-[#F6E9CE]">
                  <img
                    src={item.image_url || '/images/jalebi-platter.jpg'}
                    alt={item.name}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-2 left-2 px-2.5 py-1 rounded-full bg-black/65 text-[#FDE68A] text-[11px] font-bold">
                    {item.category_name}
                  </div>
                  <div className="absolute top-2 right-2 px-2.5 py-1 rounded-full bg-[#5B0E14] text-white text-xs font-extrabold">
                    {formatCurrency(item.price, currency)}
                  </div>
                </div>

                <div className="p-4 space-y-1.5">
                  <h4 className="font-bold text-base text-[#3B1E10]">{item.name}</h4>
                  <div className="text-[11px] text-[#4A2511]/65 flex flex-wrap gap-x-2">
                    {item.name_pa && <span>PA: {item.name_pa}</span>}
                    {item.name_te && <span>TE: {item.name_te}</span>}
                    {item.name_hi && <span>HI: {item.name_hi}</span>}
                  </div>
                  {item.stock_qty !== null && (
                    <div className="text-xs font-bold text-amber-800">
                      Stock: {item.stock_qty}
                    </div>
                  )}
                </div>
              </div>

              <div className="p-3 bg-[#FFFDF8] border-t border-[#4A2511]/10 space-y-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => quickToggle(item, 'is_available')}
                    className={`flex-1 py-2 px-2 rounded-xl text-xs font-bold cursor-pointer ${
                      item.is_available
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        : 'bg-rose-100 text-rose-800 border border-rose-200'
                    }`}
                  >
                    {item.is_available ? t.menu.available : t.pos.unavailable}
                  </button>
                  <button
                    type="button"
                    onClick={() => quickToggle(item, 'is_active')}
                    className={`py-2 px-2.5 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer ${
                      item.is_active
                        ? 'bg-[#F6E9CE] text-[#4A2511]'
                        : 'bg-stone-200 text-stone-600'
                    }`}
                    title={item.is_active ? t.menu.active : t.menu.hidden}
                  >
                    {item.is_active ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEditItem(item)}
                    className="flex-1 py-2 rounded-xl bg-[#5B0E14] hover:bg-[#43090E] text-[#FDE68A] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    {t.common.edit}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget({ type: 'item', id: item.id, name: item.name })}
                    className="p-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 cursor-pointer"
                    title={t.common.delete}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Item Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-2xl bg-[#FFFDF8] border border-[#D97706]/30 shadow-2xl overflow-hidden animate-fade-up">
            <div className="px-5 py-4 bg-[#5B0E14] text-[#FDF6E7] flex items-center justify-between">
              <h3 className="font-bold text-base sm:text-lg">
                {form.id ? t.menu.editItem : t.menu.addItem}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={saveItem} className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#4A2511] mb-1">
                    {t.menu.itemName} *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#4A2511]/20 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#4A2511] mb-1">
                    {t.menu.category} *
                  </label>
                  <select
                    required
                    value={form.category_id}
                    onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#4A2511]/20 text-sm"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#4A2511] mb-1">
                    {t.common.price} ({currency}) *
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="any"
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#4A2511]/20 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#4A2511] mb-1">
                    {t.menu.unitLabel}
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 500 gm, per piece"
                    value={form.unit_label}
                    onChange={(e) => setForm({ ...form, unit_label: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#4A2511]/20 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#4A2511] mb-1">
                    {t.menu.stockQty}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.stock_qty}
                    onChange={(e) => setForm({ ...form, stock_qty: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#4A2511]/20 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#4A2511] mb-1">
                    {t.menu.namePa}
                  </label>
                  <input
                    type="text"
                    value={form.name_pa}
                    onChange={(e) => setForm({ ...form, name_pa: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#4A2511]/20 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#4A2511] mb-1">
                    {t.menu.nameTe}
                  </label>
                  <input
                    type="text"
                    value={form.name_te}
                    onChange={(e) => setForm({ ...form, name_te: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#4A2511]/20 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#4A2511] mb-1">
                    {t.menu.nameHi}
                  </label>
                  <input
                    type="text"
                    value={form.name_hi}
                    onChange={(e) => setForm({ ...form, name_hi: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#4A2511]/20 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#4A2511] mb-1">
                  {t.menu.description}
                </label>
                <input
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#4A2511]/20 text-sm"
                />
              </div>

              {/* Photo Upload + Presets */}
              <div className="p-3.5 rounded-xl bg-[#FDF6E7] border border-[#D97706]/25 space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <img
                    src={form.image_url || '/images/jalebi-platter.jpg'}
                    alt="Preview"
                    className="w-16 h-16 rounded-xl object-cover border border-[#D97706]/40"
                  />
                  <label className="px-3.5 py-2 rounded-xl bg-[#5B0E14] text-[#FDE68A] text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-4 h-4" />
                    {t.menu.uploadImage}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {PRESET_IMAGES.map((p) => (
                      <button
                        key={p.url}
                        type="button"
                        onClick={() => setForm({ ...form, image_url: p.url })}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-[#4A2511]/20 text-[11px] font-semibold hover:bg-[#F6E9CE] cursor-pointer"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-6">
                <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_available}
                    onChange={(e) => setForm({ ...form, is_available: e.target.checked })}
                    className="w-4 h-4 accent-[#5B0E14]"
                  />
                  {t.menu.available}
                </label>
                <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                    className="w-4 h-4 accent-[#5B0E14]"
                  />
                  {t.menu.active}
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-[#4A2511]/20 text-sm font-semibold cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-[#5B0E14] hover:bg-[#43090E] text-[#FDE68A] text-sm font-extrabold cursor-pointer min-h-[44px]"
                >
                  {saving ? t.common.loading : t.common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={t.common.delete}
        message={`${t.menu.confirmDeleteItem} (${deleteTarget?.name})`}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
