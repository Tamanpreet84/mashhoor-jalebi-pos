import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, Plus, Minus, ShoppingCart } from 'lucide-react';
import { publicFetch } from '../../api/client.js';
import { useSettings } from '../../context/SettingsContext.jsx';
import { useCart } from '../../context/CartContext.jsx';
import { useRouter } from '../../context/RouterContext.jsx';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { useSync } from '../../offline/SyncContext.jsx';
import { getLocalizedCategoryName, getLocalizedItemName } from '../../i18n/translations.js';
import { formatCurrency } from '../../utils/imageCompress.js';

export default function MenuPage() {
  const { settings } = useSettings();
  const { addItem, totalCount, subtotal } = useCart();
  const { navigate } = useRouter();
  const { t, lang } = useLanguage();
  const { socket } = useSync();
  const currency = settings.currency_symbol || '₹';

  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [selectedCat, setSelectedCat] = useState('all');
  const [search, setSearch] = useState('');
  const [qtyMap, setQtyMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');

  const loadMenu = useCallback(async () => {
    try {
      const res = await publicFetch('/api/public/menu');
      setCategories(res.categories || []);
      setItems(res.items || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMenu();
  }, [loadMenu]);

  useEffect(() => {
    if (!socket) return;
    const onMenuChange = () => loadMenu();
    socket.on('menu:updated', onMenuChange);
    return () => socket.off('menu:updated', onMenuChange);
  }, [socket, loadMenu]);

  const filtered = useMemo(() => {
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

  const getQty = (id) => qtyMap[id] || 1;
  const setQty = (id, delta) => {
    setQtyMap((prev) => ({ ...prev, [id]: Math.max(1, (prev[id] || 1) + delta) }));
  };

  const handleAdd = (item) => {
    const q = getQty(item.id);
    addItem(item, q);
    setToast(`${getLocalizedItemName(item, lang)} × ${q} added`);
    setTimeout(() => setToast(''), 2200);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6 animate-fade-up">
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#4A2511]/15 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#5B0E14]">
              {t.storeNav.menu}
            </h1>
            <p className="text-xs sm:text-sm text-[#4A2511]/75">{settings.shop_name}</p>
          </div>
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-[#4A2511]/50 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.pos.searchPlaceholder}
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
            />
          </div>
        </div>

        <div className="flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap gap-2 pb-1">
          <button
            type="button"
            onClick={() => setSelectedCat('all')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap shrink-0 ${
              selectedCat === 'all'
                ? 'bg-[#5B0E14] text-[#FDE68A]'
                : 'bg-[#FDF6E7] text-[#4A2511] border border-[#4A2511]/15'
            }`}
          >
            {t.common.all}
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCat(cat.id)}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                Number(selectedCat) === Number(cat.id)
                  ? 'bg-[#5B0E14] text-[#FDE68A]'
                  : 'bg-[#FDF6E7] text-[#4A2511] border border-[#4A2511]/15'
              }`}
            >
              {getLocalizedCategoryName(cat.name, lang)}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="p-12 text-center text-sm text-[#4A2511]/60">{t.common.loading}</div>
      ) : filtered.length === 0 ? (
        <div className="p-12 text-center rounded-2xl bg-white border border-[#4A2511]/15 text-sm text-[#4A2511]/65">
          {t.pos.emptyCategory}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((item) => {
            const name = getLocalizedItemName(item, lang);
            const q = getQty(item.id);
            const available = item.is_available && (item.stock_qty === null || item.stock_qty > 0);
            return (
              <div
                key={item.id}
                className="rounded-2xl bg-white border border-[#4A2511]/15 shadow-sm overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="relative aspect-[4/3] bg-[#F6E9CE]">
                    <img
                      src={item.image_url || '/images/jalebi-platter.jpg'}
                      alt={name}
                      className="w-full h-full object-cover"
                    />
                    {item.unit_label && (
                      <span className="absolute bottom-2 left-2 px-2.5 py-0.5 rounded-lg bg-black/70 text-[#FDE68A] text-[11px] font-bold">
                        {item.unit_label}
                      </span>
                    )}
                  </div>
                  <div className="p-4 space-y-1">
                    <h3 className="font-bold text-base text-[#3B1E10]">{name}</h3>
                    {lang !== 'en' && name !== item.name && (
                      <div className="text-xs text-[#4A2511]/60">{item.name}</div>
                    )}
                    {item.description && (
                      <p className="text-xs text-[#4A2511]/75">{item.description}</p>
                    )}
                  </div>
                </div>

                <div className="px-4 pb-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-xl text-[#5B0E14]">
                      {formatCurrency(item.price, currency)}
                    </span>
                    <div className="flex items-center gap-1 rounded-xl border border-[#4A2511]/20 p-0.5 bg-[#FDF6E7]">
                      <button
                        type="button"
                        onClick={() => setQty(item.id, -1)}
                        className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-7 text-center text-sm font-extrabold">{q}</span>
                      <button
                        type="button"
                        onClick={() => setQty(item.id, 1)}
                        className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={!available}
                    onClick={() => handleAdd(item)}
                    className="w-full py-3 rounded-xl bg-[#5B0E14] hover:bg-[#43090E] text-[#FDE68A] font-extrabold text-sm cursor-pointer disabled:opacity-50"
                  >
                    {available ? t.pos.addBtn : t.pos.unavailable}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {totalCount > 0 && (
        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-5 z-20 flex justify-center px-2">
          <button
            type="button"
            onClick={() => navigate('/cart')}
            className="w-full sm:w-auto justify-center px-6 py-3.5 rounded-2xl bg-gradient-to-r from-[#5B0E14] to-[#7A141C] text-[#FDE68A] shadow-2xl border border-[#F59E0B] font-extrabold text-sm flex items-center gap-3 cursor-pointer"
          >
            <ShoppingCart className="w-5 h-5 text-[#F59E0B]" />
            <span>
              {t.storeNav.cart}: {totalCount} {t.common.items} • {formatCurrency(subtotal, currency)}
            </span>
          </button>
        </div>
      )}

      {toast && (
        <div className="fixed top-24 right-4 z-40 px-4 py-2.5 rounded-xl bg-[#5B0E14] text-[#FDE68A] border border-[#F59E0B] shadow-lg text-xs font-bold">
          {toast}
        </div>
      )}
    </div>
  );
}
