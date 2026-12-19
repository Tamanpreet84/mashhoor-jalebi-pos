import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  ShoppingBag,
  Printer,
  Save,
  Tag,
  X,
  PlusCircle,
  User,
  Phone,
  FileText,
  WifiOff,
} from 'lucide-react';
import { staffFetch } from '../../api/client.js';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { useSettings } from '../../context/SettingsContext.jsx';
import { usePrint } from '../../context/PrintContext.jsx';
import { useSync } from '../../offline/SyncContext.jsx';
import {
  enqueueOfflineOrder,
  getNextOfflineRefs,
  idbGet,
  idbSet,
} from '../../offline/idb.js';
import {
  getLocalizedCategoryName,
  getLocalizedItemName,
  getLocalizedPayment,
} from '../../i18n/translations.js';
import { formatCurrency } from '../../utils/imageCompress.js';
import PrintModal from '../../components/receipts/PrintModal.jsx';

function makeRequestId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `pos-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function getLocalDateParts() {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  const hours24 = now.getHours();
  const ampm = hours24 >= 12 ? 'PM' : 'AM';
  const hh = String(hours24 % 12 || 12).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  return {
    isoDate: `${yyyy}-${mm}-${dd}`,
    displayDate: `${dd}-${mm}-${yyyy}`,
    displayTime: `${hh}:${min} ${ampm}`,
    isoTimestamp: now.toISOString(),
  };
}

export default function StaffPosPage() {
  const { t, lang } = useLanguage();
  const { settings, loadPosSettings } = useSettings();
  const { triggerPrint, showNotice } = usePrint();
  const { online, refreshPendingCount } = useSync();
  const currency = settings.currency_symbol || '₹';

  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [selectedCat, setSelectedCat] = useState('all');
  const [search, setSearch] = useState('');
  const [loadingMenu, setLoadingMenu] = useState(true);

  const [cart, setCart] = useState([]);
  const [discountType, setDiscountType] = useState('flat');
  const [discountValue, setDiscountValue] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [orderType, setOrderType] = useState('Takeaway');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [paymentStatus, setPaymentStatus] = useState('Paid');
  const [notes, setNotes] = useState('');
  const [clientRequestId, setClientRequestId] = useState(() => makeRequestId());

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedOrder, setSavedOrder] = useState(null);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [customQty, setCustomQty] = useState('1');

  const loadMenu = useCallback(async () => {
    try {
      setLoadingMenu(true);
      await loadPosSettings();
      const [catRes, itemRes] = await Promise.all([
        staffFetch('/api/staff/menu/categories?activeOnly=true'),
        staffFetch('/api/staff/menu/items?activeOnly=true'),
      ]);
      const cats = catRes.categories || [];
      const menuList = itemRes.items || [];
      setCategories(cats);
      setItems(menuList);
      await idbSet('menu_cache', { categories: cats, items: menuList });
    } catch {
      const cached = await idbGet('menu_cache');
      if (cached) {
        setCategories(cached.categories || []);
        setItems(cached.items || []);
      }
    } finally {
      setLoadingMenu(false);
    }
  }, [loadPosSettings]);

  useEffect(() => {
    loadMenu();
  }, [loadMenu]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedCat !== 'all' && Number(item.category_id) !== Number(selectedCat)) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.name_pa || '').toLowerCase().includes(q) ||
        (item.name_te || '').toLowerCase().includes(q) ||
        (item.name_hi || '').toLowerCase().includes(q)
      );
    });
  }, [items, selectedCat, search]);

  const cartQtyByItemId = useMemo(() => {
    const map = new Map();
    for (const c of cart) {
      if (!c.is_custom && c.menu_item_id) {
        map.set(c.menu_item_id, (map.get(c.menu_item_id) || 0) + c.quantity);
      }
    }
    return map;
  }, [cart]);

  const addMenuItemToCart = (item) => {
    if (!item.is_available) return;
    setError('');
    setCart((prev) => {
      const idx = prev.findIndex((c) => !c.is_custom && c.menu_item_id === item.id);
      if (idx >= 0) {
        return prev.map((c, i) => (i === idx ? { ...c, quantity: c.quantity + 1 } : c));
      }
      return [
        ...prev,
        {
          key: `menu-${item.id}`,
          menu_item_id: item.id,
          item_name: item.name,
          item,
          unit_price: Number(item.price),
          quantity: 1,
          is_custom: false,
        },
      ];
    });
  };

  const addCustomItemToCart = (e) => {
    e.preventDefault();
    const cleanName = customName.trim();
    const price = Number(customPrice);
    const qty = Math.max(1, Math.floor(Number(customQty) || 1));
    if (!cleanName || !Number.isFinite(price) || price < 0) return;

    setCart((prev) => [
      ...prev,
      {
        key: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        menu_item_id: null,
        item_name: cleanName,
        unit_price: Math.round(price * 100) / 100,
        quantity: qty,
        is_custom: true,
      },
    ]);
    setCustomName('');
    setCustomPrice('');
    setCustomQty('1');
    setCustomModalOpen(false);
  };

  const updateCartQty = (key, delta) => {
    setCart((prev) =>
      prev
        .map((c) => (c.key === key ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    );
  };

  const removeCartItem = (key) => setCart((prev) => prev.filter((c) => c.key !== key));

  const clearOrderForm = () => {
    setCart([]);
    setDiscountValue('');
    setCustomerName('');
    setCustomerPhone('');
    setOrderType('Takeaway');
    setPaymentMethod('Cash');
    setPaymentStatus('Paid');
    setNotes('');
    setClientRequestId(makeRequestId());
    setError('');
  };

  const totals = useMemo(() => {
    const subtotal = cart.reduce((acc, c) => acc + c.unit_price * c.quantity, 0);
    const rawDisc = Math.max(0, Number(discountValue) || 0);
    const discountAmount =
      discountType === 'percent'
        ? Math.round(((subtotal * Math.min(100, rawDisc)) / 100) * 100) / 100
        : Math.round(Math.min(subtotal, rawDisc) * 100) / 100;
    const taxable = Math.max(0, subtotal - discountAmount);
    const gstEnabled = settings.gst_enabled === 'true';
    const gstRate = gstEnabled ? Math.max(0, Number(settings.gst_rate || 0)) : 0;
    const taxAmount = gstRate > 0 ? Math.round(((taxable * gstRate) / 100) * 100) / 100 : 0;
    const grandTotal = Math.round((taxable + taxAmount) * 100) / 100;
    const itemCount = cart.reduce((acc, c) => acc + c.quantity, 0);
    return { subtotal, discountAmount, gstRate, taxAmount, grandTotal, itemCount };
  }, [cart, discountType, discountValue, settings.gst_enabled, settings.gst_rate]);

  const saveOfflineOrderLocally = async (payload, printBothAfter) => {
    const refs = await getNextOfflineRefs();
    const dt = getLocalDateParts();
    const offlineRecord = {
      ...payload,
      offline_ref: refs.offlineRef,
      order_number: refs.orderNumber,
      bill_number: refs.billNumber,
      order_date_override: dt.isoDate,
      display_date_override: dt.displayDate,
      display_time_override: dt.displayTime,
      created_at_override: dt.isoTimestamp,
      // Receipt display fields
      display_date: dt.displayDate,
      display_time: dt.displayTime,
      order_source: 'counter',
      order_status: 'Order Received',
      subtotal: totals.subtotal,
      discount_amount: totals.discountAmount,
      tax_rate: totals.gstRate,
      tax_amount: totals.taxAmount,
      grand_total: totals.grandTotal,
      is_offline_pending: true,
      items: payload.items.map((i, idx) => ({
        ...i,
        id: idx + 1,
        line_total: Math.round(i.unit_price * i.quantity * 100) / 100,
      })),
    };

    await enqueueOfflineOrder(offlineRecord);
    await refreshPendingCount();
    setSavedOrder(offlineRecord);
    setMobileCartOpen(false);
    clearOrderForm();
    showNotice(`Saved offline as ${refs.orderNumber}. Will auto-sync when internet returns.`);
    if (printBothAfter) {
      await triggerPrint(offlineRecord, 'both');
    }
  };

  const handlePlaceOrder = async (printBothAfter = false) => {
    if (cart.length === 0 || saving) return;
    setError('');
    setSaving(true);

    const payload = {
      items: cart.map((c) => ({
        menu_item_id: c.menu_item_id,
        item_name: c.item_name,
        unit_price: c.unit_price,
        quantity: c.quantity,
        is_custom: c.is_custom,
      })),
      customer_name: customerName,
      customer_phone: customerPhone,
      order_type: orderType,
      payment_method: paymentMethod,
      payment_status: paymentStatus,
      discount_type: discountType,
      discount_value: Math.max(0, Number(discountValue) || 0),
      notes,
      client_request_id: clientRequestId,
    };

    try {
      if (!online || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        await saveOfflineOrderLocally(payload, printBothAfter);
        return;
      }

      try {
        const res = await staffFetch('/api/staff/orders', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        const created = res.order;
        setSavedOrder(created);
        setMobileCartOpen(false);
        clearOrderForm();
        loadMenu();
        if (printBothAfter) {
          await triggerPrint(created, 'both');
        }
      } catch (netErr) {
        // Network failure fallback -> save offline cleanly without losing sale!
        if (!netErr.status) {
          await saveOfflineOrderLocally(payload, printBothAfter);
        } else {
          setError(netErr.message);
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const cartPanel = (
    <div className="flex flex-col h-full bg-white rounded-2xl border border-[#4A2511]/15 shadow-md overflow-hidden">
      <div className="px-4 py-3.5 bg-[#5B0E14] text-[#FDF6E7] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShoppingBag className="w-5 h-5 text-[#F59E0B]" />
          <h3 className="font-bold text-sm sm:text-base">{t.pos.cartTitle}</h3>
          <span className="px-2 py-0.5 rounded-full bg-[#F59E0B] text-[#3B1E10] text-xs font-extrabold">
            {totals.itemCount}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCustomModalOpen(true)}
            className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold text-[#FDE68A] cursor-pointer"
          >
            {t.pos.customItem}
          </button>
          {cart.length > 0 && (
            <button
              type="button"
              onClick={() => setCart([])}
              className="px-2.5 py-1.5 rounded-lg bg-red-800/70 text-xs font-bold text-white cursor-pointer"
            >
              {t.pos.clearCart}
            </button>
          )}
          {mobileCartOpen && (
            <button type="button" onClick={() => setMobileCartOpen(false)} className="lg:hidden p-1.5 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {!online && (
          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-bold flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0" />
            Offline Mode Active — Bills save locally to IndexedDB & sync automatically when online.
          </div>
        )}
        {error && (
          <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold">
            {error}
          </div>
        )}

        {cart.length === 0 ? (
          <div className="py-10 text-center text-[#4A2511]/55 space-y-2">
            <ShoppingBag className="w-10 h-10 mx-auto text-[#D97706]/45" />
            <p className="text-sm font-medium">{t.pos.emptyCart}</p>
          </div>
        ) : (
          <div className="space-y-2">
            {cart.map((c) => {
              const displayName = c.item ? getLocalizedItemName(c.item, lang) : c.item_name;
              return (
                <div
                  key={c.key}
                  className="p-2.5 rounded-xl bg-[#FDF6E7] border border-[#D97706]/25 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm text-[#3B1E10] truncate">{displayName}</div>
                    <div className="text-xs text-[#4A2511]/70">
                      {formatCurrency(c.unit_price, currency)} × {c.quantity} ={' '}
                      <span className="font-bold text-[#5B0E14]">
                        {formatCurrency(c.unit_price * c.quantity, currency)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateCartQty(c.key, -1)}
                      className="w-8 h-8 rounded-lg bg-white border border-[#4A2511]/20 flex items-center justify-center cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-7 text-center font-extrabold text-sm">{c.quantity}</span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(c.key, 1)}
                      className="w-8 h-8 rounded-lg bg-[#5B0E14] text-white flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeCartItem(c.key)}
                      className="w-8 h-8 rounded-lg text-red-600 hover:bg-red-50 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="pt-2 border-t border-[#4A2511]/10 space-y-2.5">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 text-xs font-bold text-[#4A2511] shrink-0">
              <Tag className="w-3.5 h-3.5 text-[#D97706]" />
              {t.pos.discountLabel}:
            </div>
            <div className="flex rounded-lg overflow-hidden border border-[#4A2511]/20 text-xs font-bold shrink-0">
              <button
                type="button"
                onClick={() => setDiscountType('flat')}
                className={`px-2 py-1.5 cursor-pointer ${
                  discountType === 'flat' ? 'bg-[#5B0E14] text-white' : 'bg-white text-[#4A2511]'
                }`}
              >
                {currency}
              </button>
              <button
                type="button"
                onClick={() => setDiscountType('percent')}
                className={`px-2 py-1.5 cursor-pointer ${
                  discountType === 'percent' ? 'bg-[#5B0E14] text-white' : 'bg-white text-[#4A2511]'
                }`}
              >
                %
              </button>
            </div>
            <input
              type="number"
              min="0"
              step="any"
              placeholder="0"
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#FDF6E7] border border-[#4A2511]/20 text-sm font-bold text-right"
            />
          </div>

          <div className="relative">
            <FileText className="w-3.5 h-3.5 text-[#4A2511]/50 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t.pos.notesPlaceholder}
              className="w-full pl-8 pr-3 py-2 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-xs sm:text-sm"
            />
          </div>
        </div>

        <div className="pt-2 border-t border-[#4A2511]/10 space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <div className="relative">
              <User className="w-3.5 h-3.5 text-[#4A2511]/50 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder={t.pos.customerName}
                className="w-full pl-8 pr-2.5 py-2 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-xs"
              />
            </div>
            <div className="relative">
              <Phone className="w-3.5 h-3.5 text-[#4A2511]/50 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder={t.pos.customerPhone}
                className="w-full pl-8 pr-2.5 py-2 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {['Takeaway', 'Dine-in'].map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setOrderType(type)}
                className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                  orderType === type
                    ? 'bg-[#5B0E14] text-[#FDE68A] border-[#5B0E14]'
                    : 'bg-[#FDF6E7] text-[#4A2511] border-[#4A2511]/20'
                }`}
              >
                {getLocalizedPayment(type, lang)}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {['Cash', 'UPI', 'Card'].map((method) => (
              <button
                key={method}
                type="button"
                onClick={() => setPaymentMethod(method)}
                className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                  paymentMethod === method
                    ? 'bg-[#F59E0B] text-[#3B1E10] border-[#D97706]'
                    : 'bg-[#FDF6E7] text-[#4A2511] border-[#4A2511]/20'
                }`}
              >
                {getLocalizedPayment(method, lang)}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {['Paid', 'Unpaid'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setPaymentStatus(st)}
                className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                  paymentStatus === st
                    ? st === 'Paid'
                      ? 'bg-emerald-700 text-white border-emerald-800'
                      : 'bg-amber-700 text-white border-amber-800'
                    : 'bg-[#FDF6E7] text-[#4A2511] border-[#4A2511]/20'
                }`}
              >
                {getLocalizedPayment(st, lang)}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="p-3.5 bg-[#FFFDF8] border-t border-[#D97706]/30 space-y-2.5">
        <div className="space-y-1 text-xs sm:text-sm">
          <div className="flex justify-between">
            <span>{t.common.subtotal}</span>
            <span className="font-bold">{formatCurrency(totals.subtotal, currency)}</span>
          </div>
          <div className="flex justify-between">
            <span>{t.common.discount}</span>
            <span className="font-bold text-emerald-700">
              -{formatCurrency(totals.discountAmount, currency)}
            </span>
          </div>
          {totals.taxAmount > 0 && (
            <div className="flex justify-between">
              <span>
                {t.common.tax} ({totals.gstRate}%)
              </span>
              <span className="font-bold">{formatCurrency(totals.taxAmount, currency)}</span>
            </div>
          )}
          <div className="flex justify-between items-center pt-1.5 border-t border-[#4A2511]/15">
            <span className="font-extrabold text-base">{t.common.grandTotal}</span>
            <span className="font-extrabold text-2xl text-[#5B0E14]">
              {formatCurrency(totals.grandTotal, currency)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            disabled={cart.length === 0 || saving}
            onClick={() => handlePlaceOrder(false)}
            className="flex items-center justify-center gap-1.5 py-3 px-3 rounded-xl bg-[#F6E9CE] hover:bg-[#F59E0B] text-[#3B1E10] border border-[#D97706]/40 font-extrabold text-xs sm:text-sm cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? t.pos.saving : t.pos.saveOrder}
          </button>
          <button
            type="button"
            disabled={cart.length === 0 || saving}
            onClick={() => handlePlaceOrder(true)}
            className="flex items-center justify-center gap-1.5 py-3 px-3 rounded-xl bg-gradient-to-r from-[#5B0E14] to-[#7A141C] text-[#FDE68A] font-extrabold text-xs sm:text-sm shadow-md cursor-pointer disabled:opacity-50"
          >
            <Printer className="w-4 h-4 text-[#F59E0B]" />
            {saving ? t.pos.saving : t.pos.saveAndPrintBoth}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="animate-fade-up">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          <div className="bg-white rounded-2xl p-3.5 sm:p-4 border border-[#4A2511]/15 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display font-bold text-lg text-[#5B0E14]">{t.pos.title}</h2>
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-4 h-4 text-[#4A2511]/50 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t.pos.searchPlaceholder}
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setSelectedCat('all')}
                className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold cursor-pointer ${
                  selectedCat === 'all' ? 'bg-[#5B0E14] text-[#FDE68A]' : 'bg-[#FDF6E7] text-[#4A2511]'
                }`}
              >
                {t.common.all}
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCat(cat.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer ${
                    Number(selectedCat) === Number(cat.id)
                      ? 'bg-[#5B0E14] text-[#FDE68A]'
                      : 'bg-[#FDF6E7] text-[#4A2511]'
                  }`}
                >
                  {getLocalizedCategoryName(cat.name, lang)}
                </button>
              ))}
            </div>
          </div>

          {loadingMenu ? (
            <div className="p-12 text-center text-sm">{t.common.loading}</div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
              {filteredItems.map((item) => {
                const inCart = cartQtyByItemId.get(item.id) || 0;
                const name = getLocalizedItemName(item, lang);
                const disabled = !item.is_available;
                return (
                  <div
                    key={item.id}
                    onClick={() => !disabled && addMenuItemToCart(item)}
                    className={`group relative rounded-2xl bg-white border overflow-hidden flex flex-col select-none ${
                      disabled
                        ? 'opacity-55 cursor-not-allowed border-stone-200'
                        : inCart > 0
                          ? 'border-[#D97706] ring-2 ring-[#F59E0B]/40 shadow-md cursor-pointer'
                          : 'border-[#4A2511]/15 hover:border-[#D97706] hover:shadow-md cursor-pointer'
                    }`}
                  >
                    <div className="relative aspect-[4/3] bg-[#F6E9CE]">
                      <img
                        src={item.image_url || '/images/jalebi-platter.jpg'}
                        alt={name}
                        className="w-full h-full object-cover"
                      />
                      {inCart > 0 && (
                        <div className="absolute top-2 right-2 px-2.5 py-1 rounded-full bg-[#5B0E14] text-[#F59E0B] font-extrabold text-xs border border-[#F59E0B]">
                          × {inCart}
                        </div>
                      )}
                    </div>
                    <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                      <h3 className="font-bold text-sm text-[#3B1E10]">{name}</h3>
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold text-base text-[#5B0E14]">
                          {formatCurrency(item.price, currency)}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-[#F59E0B] text-[#3B1E10] text-xs font-extrabold">
                          {disabled ? t.pos.unavailable : `+ ${t.pos.addBtn}`}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="hidden lg:block lg:col-span-5 xl:col-span-4 lg:sticky lg:top-[76px] lg:max-h-[calc(100dvh-96px)]">
          {cartPanel}
        </div>
      </div>

      <div className="lg:hidden fixed bottom-[58px] inset-x-3 z-20 pb-[env(safe-area-inset-bottom)]">
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#5B0E14] to-[#7A141C] text-[#FDF6E7] shadow-2xl border border-[#F59E0B]/50 flex items-center justify-between cursor-pointer"
        >
          <span className="font-extrabold text-sm">
            {t.pos.viewCart} ({totals.itemCount})
          </span>
          <span className="font-extrabold text-base text-[#FDE68A]">
            {formatCurrency(totals.grandTotal, currency)}
          </span>
        </button>
      </div>

      {mobileCartOpen && (
        <div className="fixed inset-0 z-50 lg:hidden bg-black/60 backdrop-blur-xs flex flex-col justify-end">
          <div className="h-[90dvh] w-full rounded-t-3xl overflow-hidden shadow-2xl">
            {cartPanel}
          </div>
        </div>
      )}

      {customModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
          <div className="w-full max-w-sm rounded-2xl bg-[#FFFDF8] border border-[#D97706]/30 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-[#5B0E14] text-[#FDF6E7] flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold">
                <PlusCircle className="w-5 h-5 text-[#F59E0B]" />
                {t.pos.customItemTitle}
              </div>
              <button type="button" onClick={() => setCustomModalOpen(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={addCustomItemToCart} className="p-5 space-y-3">
              <input
                type="text"
                required
                placeholder={t.pos.customName}
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#4A2511]/20 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  required
                  min="0"
                  step="any"
                  placeholder={t.pos.customPrice}
                  value={customPrice}
                  onChange={(e) => setCustomPrice(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#4A2511]/20 text-sm"
                />
                <input
                  type="number"
                  required
                  min="1"
                  placeholder={t.pos.customQty}
                  value={customQty}
                  onChange={(e) => setCustomQty(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#4A2511]/20 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-[#5B0E14] text-[#FDE68A] font-bold text-sm cursor-pointer"
              >
                {t.pos.addCustomToCart}
              </button>
            </form>
          </div>
        </div>
      )}

      {savedOrder && (
        <PrintModal
          order={savedOrder}
          onClose={() => setSavedOrder(null)}
          onNewOrder={() => setSavedOrder(null)}
        />
      )}
    </div>
  );
}
