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
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { usePrint } from '../context/PrintContext.jsx';
import {
  getLocalizedCategoryName,
  getLocalizedItemName,
  getLocalizedPayment,
} from '../i18n/translations.js';
import { formatCurrency } from '../utils/imageCompress.js';
import PrintModal from '../components/receipts/PrintModal.jsx';

function makeRequestId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export default function PosPage() {
  const { t, lang } = useLanguage();
  const { settings } = useSettings();
  const { triggerPrint } = usePrint();
  const currency = settings.currency_symbol || '₹';

  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [selectedCat, setSelectedCat] = useState('all');
  const [search, setSearch] = useState('');
  const [loadingMenu, setLoadingMenu] = useState(true);

  // Cart & Order State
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

  // Custom item modal
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [customQty, setCustomQty] = useState('1');

  const loadMenu = useCallback(async () => {
    try {
      setLoadingMenu(true);
      const [catRes, itemRes] = await Promise.all([
        apiFetch('/api/menu/categories?activeOnly=true'),
        apiFetch('/api/menu/items?activeOnly=true'),
      ]);
      setCategories(catRes.categories || []);
      setItems(itemRes.items || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingMenu(false);
    }
  }, []);

  useEffect(() => {
    loadMenu();
  }, [loadMenu]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedCat !== 'all' && Number(item.category_id) !== Number(selectedCat)) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.name_pa || '').toLowerCase().includes(q) ||
        (item.name_te || '').toLowerCase().includes(q) ||
        (item.name_hi || '').toLowerCase().includes(q) ||
        (item.category_name || '').toLowerCase().includes(q)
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
        const nextQty = prev[idx].quantity + 1;
        if (item.stock_qty !== null && nextQty > item.stock_qty) {
          setError(`Only ${item.stock_qty} available in stock for ${item.name}`);
          return prev;
        }
        return prev.map((c, i) => (i === idx ? { ...c, quantity: nextQty } : c));
      }
      if (item.stock_qty !== null && item.stock_qty < 1) {
        setError(`${item.name} is out of stock.`);
        return prev;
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
          stock_qty: item.stock_qty,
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
        stock_qty: null,
      },
    ]);
    setCustomName('');
    setCustomPrice('');
    setCustomQty('1');
    setCustomModalOpen(false);
  };

  const updateCartQty = (key, delta) => {
    setError('');
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.key !== key) return c;
          const next = c.quantity + delta;
          if (next <= 0) return null;
          if (c.stock_qty !== null && next > c.stock_qty) {
            setError(`Only ${c.stock_qty} available for ${c.item_name}`);
            return c;
          }
          return { ...c, quantity: next };
        })
        .filter(Boolean)
    );
  };

  const removeCartItem = (key) => {
    setCart((prev) => prev.filter((c) => c.key !== key));
  };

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
        ? Math.round((subtotal * Math.min(100, rawDisc)) / 100 * 100) / 100
        : Math.round(Math.min(subtotal, rawDisc) * 100) / 100;
    const taxable = Math.max(0, subtotal - discountAmount);
    const gstEnabled = settings.gst_enabled === 'true';
    const gstRate = gstEnabled ? Math.max(0, Number(settings.gst_rate || 0)) : 0;
    const taxAmount = gstRate > 0 ? Math.round((taxable * gstRate) / 100 * 100) / 100 : 0;
    const grandTotal = Math.round((taxable + taxAmount) * 100) / 100;
    const itemCount = cart.reduce((acc, c) => acc + c.quantity, 0);

    return { subtotal, discountAmount, gstRate, taxAmount, grandTotal, itemCount };
  }, [cart, discountType, discountValue, settings.gst_enabled, settings.gst_rate]);

  const handlePlaceOrder = async (printBothAfter = false) => {
    if (cart.length === 0 || saving) return;
    setError('');
    setSaving(true);
    try {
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

      const res = await apiFetch('/api/orders', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      const created = res.order;
      setSavedOrder(created);
      setMobileCartOpen(false);
      clearOrderForm();
      loadMenu(); // refresh stock if tracked

      if (printBothAfter) {
        await triggerPrint(created, 'both');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const cartPanelContent = (
    <div className="flex flex-col h-full bg-white rounded-2xl border border-[#4A2511]/15 shadow-md overflow-hidden">
      {/* Cart Header */}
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
              className="px-2.5 py-1.5 rounded-lg bg-red-800/70 hover:bg-red-700 text-xs font-bold text-white cursor-pointer"
            >
              {t.pos.clearCart}
            </button>
          )}
          {mobileCartOpen && (
            <button
              type="button"
              onClick={() => setMobileCartOpen(false)}
              className="lg:hidden p-1.5 rounded-lg bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Cart Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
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
              const lineTotal = c.unit_price * c.quantity;
              return (
                <div
                  key={c.key}
                  className="p-2.5 rounded-xl bg-[#FDF6E7] border border-[#D97706]/25 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm text-[#3B1E10] truncate">
                      {displayName}
                      {c.is_custom && (
                        <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-200 text-amber-900 uppercase">
                          Custom
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[#4A2511]/70">
                      {formatCurrency(c.unit_price, currency)} × {c.quantity} ={' '}
                      <span className="font-bold text-[#5B0E14]">
                        {formatCurrency(lineTotal, currency)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateCartQty(c.key, -1)}
                      className="w-8 h-8 rounded-lg bg-white border border-[#4A2511]/20 flex items-center justify-center hover:bg-red-50 text-[#5B0E14] cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-7 text-center font-extrabold text-sm">{c.quantity}</span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(c.key, 1)}
                      className="w-8 h-8 rounded-lg bg-[#5B0E14] text-white flex items-center justify-center hover:bg-[#43090E] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeCartItem(c.key)}
                      className="w-8 h-8 rounded-lg text-red-600 hover:bg-red-50 flex items-center justify-center cursor-pointer ml-0.5"
                      title={t.common.delete}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Discount & Notes */}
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
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#FDF6E7] border border-[#4A2511]/20 text-sm font-bold text-right focus:outline-none focus:ring-2 focus:ring-[#D97706]"
            />
          </div>

          <div>
            <label className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#4A2511]/75 mb-1">
              <FileText className="w-3 h-3" />
              {t.pos.orderNotes}
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t.pos.notesPlaceholder}
              className="w-full px-3 py-2 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#D97706]"
            />
          </div>
        </div>

        {/* Customer & Payment Details */}
        <div className="pt-2 border-t border-[#4A2511]/10 space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <div className="relative">
              <User className="w-3.5 h-3.5 text-[#4A2511]/50 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder={t.pos.customerName}
                className="w-full pl-8 pr-2.5 py-2 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-xs focus:outline-none focus:ring-2 focus:ring-[#D97706]"
              />
            </div>
            <div className="relative">
              <Phone className="w-3.5 h-3.5 text-[#4A2511]/50 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder={t.pos.customerPhone}
                className="w-full pl-8 pr-2.5 py-2 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-xs focus:outline-none focus:ring-2 focus:ring-[#D97706]"
              />
            </div>
          </div>

          {/* Order Type */}
          <div className="grid grid-cols-2 gap-1.5">
            {['Takeaway', 'Dine-in'].map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setOrderType(type)}
                className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all cursor-pointer min-h-[38px] ${
                  orderType === type
                    ? 'bg-[#5B0E14] text-[#FDE68A] border-[#5B0E14]'
                    : 'bg-[#FDF6E7] text-[#4A2511] border-[#4A2511]/20'
                }`}
              >
                {getLocalizedPayment(type, lang)}
              </button>
            ))}
          </div>

          {/* Payment Method */}
          <div className="grid grid-cols-3 gap-1.5">
            {['Cash', 'UPI', 'Card'].map((method) => (
              <button
                key={method}
                type="button"
                onClick={() => setPaymentMethod(method)}
                className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all cursor-pointer min-h-[38px] ${
                  paymentMethod === method
                    ? 'bg-[#F59E0B] text-[#3B1E10] border-[#D97706]'
                    : 'bg-[#FDF6E7] text-[#4A2511] border-[#4A2511]/20'
                }`}
              >
                {getLocalizedPayment(method, lang)}
              </button>
            ))}
          </div>

          {/* Payment Status */}
          <div className="grid grid-cols-2 gap-1.5">
            {['Paid', 'Unpaid'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setPaymentStatus(st)}
                className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all cursor-pointer min-h-[38px] ${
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

      {/* Cart Footer Totals & Save Actions */}
      <div className="p-3.5 bg-[#FFFDF8] border-t border-[#D97706]/30 space-y-2.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] lg:pb-3.5">
        <div className="space-y-1 text-xs sm:text-sm">
          <div className="flex justify-between text-[#4A2511]/80">
            <span>{t.common.subtotal}</span>
            <span className="font-bold">{formatCurrency(totals.subtotal, currency)}</span>
          </div>
          <div className="flex justify-between text-[#4A2511]/80">
            <span>{t.common.discount}</span>
            <span className="font-bold text-emerald-700">
              -{formatCurrency(totals.discountAmount, currency)}
            </span>
          </div>
          {totals.taxAmount > 0 && (
            <div className="flex justify-between text-[#4A2511]/80">
              <span>
                {t.common.tax} ({totals.gstRate}%)
              </span>
              <span className="font-bold">{formatCurrency(totals.taxAmount, currency)}</span>
            </div>
          )}
          <div className="flex justify-between items-center pt-1.5 border-t border-[#4A2511]/15">
            <span className="font-extrabold text-base text-[#3B1E10]">{t.common.grandTotal}</span>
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
            className="flex items-center justify-center gap-2 py-3 px-3 rounded-xl bg-[#F6E9CE] hover:bg-[#F59E0B] text-[#3B1E10] border border-[#D97706]/40 font-extrabold text-xs sm:text-sm cursor-pointer min-h-[46px] disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? t.pos.saving : t.pos.saveOrder}
          </button>

          <button
            type="button"
            disabled={cart.length === 0 || saving}
            onClick={() => handlePlaceOrder(true)}
            className="flex items-center justify-center gap-2 py-3 px-3 rounded-xl bg-gradient-to-r from-[#5B0E14] to-[#7A141C] hover:from-[#43090E] hover:to-[#5B0E14] text-[#FDF6E7] font-extrabold text-xs sm:text-sm shadow-md cursor-pointer min-h-[46px] disabled:opacity-50"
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
        {/* Left Catalog */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          {/* Search & Category Pills */}
          <div className="bg-white rounded-2xl p-3.5 sm:p-4 border border-[#4A2511]/15 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-[#D97706]" />
                <h2 className="font-display font-bold text-lg text-[#5B0E14]">{t.pos.title}</h2>
              </div>
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-4 h-4 text-[#4A2511]/50 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t.pos.searchPlaceholder}
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm focus:outline-none focus:ring-2 focus:ring-[#D97706]"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => setSelectedCat('all')}
                className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all cursor-pointer min-h-[38px] ${
                  selectedCat === 'all'
                    ? 'bg-[#5B0E14] text-[#FDE68A] shadow-xs'
                    : 'bg-[#FDF6E7] text-[#4A2511] hover:bg-[#F6E9CE]'
                }`}
              >
                {t.common.all}
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCat(cat.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all cursor-pointer min-h-[38px] ${
                    Number(selectedCat) === Number(cat.id)
                      ? 'bg-[#5B0E14] text-[#FDE68A] shadow-xs'
                      : 'bg-[#FDF6E7] text-[#4A2511] hover:bg-[#F6E9CE]'
                  }`}
                >
                  {getLocalizedCategoryName(cat.name, lang)}
                </button>
              ))}
            </div>
          </div>

          {/* Product Grid */}
          {loadingMenu ? (
            <div className="p-12 text-center text-sm text-[#4A2511]/60">{t.common.loading}</div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-2xl bg-white p-10 text-center border border-[#4A2511]/15 text-sm text-[#4A2511]/65">
              {t.pos.emptyCategory}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
              {filteredItems.map((item) => {
                const inCart = cartQtyByItemId.get(item.id) || 0;
                const displayName = getLocalizedItemName(item, lang);
                const disabled = !item.is_available || (item.stock_qty !== null && item.stock_qty <= 0);
                return (
                  <div
                    key={item.id}
                    onClick={() => !disabled && addMenuItemToCart(item)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (!disabled) addMenuItemToCart(item);
                      }
                    }}
                    className={`group relative rounded-2xl bg-white border transition-all overflow-hidden flex flex-col select-none ${
                      disabled
                        ? 'opacity-55 cursor-not-allowed border-stone-200'
                        : inCart > 0
                          ? 'border-[#D97706] ring-2 ring-[#F59E0B]/40 shadow-md cursor-pointer'
                          : 'border-[#4A2511]/15 hover:border-[#D97706] hover:shadow-md cursor-pointer active:scale-[0.98]'
                    }`}
                  >
                    <div className="relative aspect-[4/3] bg-[#F6E9CE] overflow-hidden">
                      <img
                        src={item.image_url || '/images/jalebi-platter.jpg'}
                        alt={displayName}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      {inCart > 0 && (
                        <div className="absolute top-2 right-2 px-2.5 py-1 rounded-full bg-[#5B0E14] text-[#F59E0B] font-extrabold text-xs shadow-md border border-[#F59E0B]">
                          × {inCart}
                        </div>
                      )}
                      {item.unit_label && (
                        <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-black/65 text-white text-[10px] font-bold">
                          {item.unit_label}
                        </div>
                      )}
                    </div>

                    <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-sm sm:text-[15px] text-[#3B1E10] leading-snug">
                          {displayName}
                        </h3>
                        {lang !== 'en' && displayName !== item.name && (
                          <p className="text-[11px] text-[#4A2511]/60 truncate">{item.name}</p>
                        )}
                        {item.stock_qty !== null && (
                          <p className="text-[11px] font-semibold text-amber-800 mt-0.5">
                            {t.pos.inStock}: {item.stock_qty}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="font-extrabold text-base sm:text-lg text-[#5B0E14]">
                          {formatCurrency(item.price, currency)}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-extrabold ${
                            disabled
                              ? 'bg-stone-200 text-stone-500'
                              : 'bg-[#F59E0B] text-[#3B1E10] group-hover:bg-[#5B0E14] group-hover:text-[#FDE68A] transition-colors'
                          }`}
                        >
                          {disabled ? (
                            t.pos.unavailable
                          ) : (
                            <>
                              <Plus className="w-3.5 h-3.5" />
                              {t.pos.addBtn}
                            </>
                          )}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Desktop Sticky Cart */}
        <div className="hidden lg:block lg:col-span-5 xl:col-span-4 lg:sticky lg:top-[76px] lg:max-h-[calc(100dvh-96px)]">
          {cartPanelContent}
        </div>
      </div>

      {/* Mobile / Tablet Sticky Cart Bar */}
      <div className="lg:hidden fixed bottom-[60px] inset-x-3 z-20 pb-[env(safe-area-inset-bottom)]">
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#5B0E14] to-[#7A141C] text-[#FDF6E7] shadow-2xl border border-[#F59E0B]/50 flex items-center justify-between cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-[#F59E0B]" />
            <span className="font-extrabold text-sm">
              {t.pos.viewCart} ({totals.itemCount})
            </span>
          </div>
          <span className="font-extrabold text-base text-[#FDE68A]">
            {formatCurrency(totals.grandTotal, currency)}
          </span>
        </button>
      </div>

      {/* Mobile / Tablet Cart Drawer */}
      {mobileCartOpen && (
        <div className="fixed inset-0 z-50 lg:hidden bg-black/60 backdrop-blur-xs flex flex-col justify-end">
          <div className="h-[90dvh] w-full rounded-t-3xl overflow-hidden shadow-2xl">
            {cartPanelContent}
          </div>
        </div>
      )}

      {/* Custom Item Modal */}
      {customModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-[#FFFDF8] border border-[#D97706]/30 shadow-2xl overflow-hidden animate-fade-up">
            <div className="px-5 py-3.5 bg-[#5B0E14] text-[#FDF6E7] flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold">
                <PlusCircle className="w-5 h-5 text-[#F59E0B]" />
                {t.pos.customItemTitle}
              </div>
              <button
                type="button"
                onClick={() => setCustomModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={addCustomItemToCart} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-[#4A2511] mb-1">
                  {t.pos.customName}
                </label>
                <input
                  type="text"
                  required
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#4A2511]/20 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#4A2511] mb-1">
                    {t.pos.customPrice}
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="any"
                    value={customPrice}
                    onChange={(e) => setCustomPrice(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#4A2511]/20 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4A2511] mb-1">
                    {t.pos.customQty}
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={customQty}
                    onChange={(e) => setCustomQty(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#4A2511]/20 text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-[#5B0E14] hover:bg-[#43090E] text-[#FDF6E7] font-bold text-sm cursor-pointer min-h-[44px]"
              >
                {t.pos.addCustomToCart}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Dual Receipt Preview & Print Modal */}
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
