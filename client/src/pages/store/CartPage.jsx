import { Minus, Plus, ShoppingCart, Trash2, ArrowRight } from 'lucide-react';
import { useCart } from '../../context/CartContext.jsx';
import { useSettings } from '../../context/SettingsContext.jsx';
import { useRouter } from '../../context/RouterContext.jsx';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { getLocalizedItemName } from '../../i18n/translations.js';
import { formatCurrency } from '../../utils/imageCompress.js';

export default function CartPage() {
  const { items, subtotal, updateQty, removeItem, clearCart } = useCart();
  const { settings } = useSettings();
  const { navigate } = useRouter();
  const { t, lang } = useLanguage();
  const currency = settings.currency_symbol || '₹';

  const deliveryCharge =
    settings.delivery_enabled === 'true' &&
    (Number(settings.free_delivery_above || 0) <= 0 ||
      subtotal < Number(settings.free_delivery_above || 0))
      ? Number(settings.delivery_charge || 0)
      : 0;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-6 animate-fade-up">
      <div className="flex items-center justify-between">
        <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#5B0E14]">
          {t.storeNav.cart}
        </h1>
        {items.length > 0 && (
          <button
            type="button"
            onClick={clearCart}
            className="text-xs font-bold text-red-700 hover:underline cursor-pointer"
          >
            {t.pos.clearCart}
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center border border-[#4A2511]/15 space-y-4">
          <ShoppingCart className="w-12 h-12 mx-auto text-[#D97706]/50" />
          <p className="text-sm text-[#4A2511]/70">Your shopping cart is empty.</p>
          <button
            type="button"
            onClick={() => navigate('/menu')}
            className="px-6 py-3 rounded-xl bg-[#5B0E14] text-[#FDE68A] font-bold text-sm cursor-pointer"
          >
            {t.storeNav.orderNow}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-3">
            {items.map((item) => {
              const name = getLocalizedItemName(item, lang);
              return (
                <div
                  key={item.menu_item_id}
                  className="bg-white rounded-2xl p-4 border border-[#4A2511]/15 shadow-xs flex items-center gap-3.5"
                >
                  <img
                    src={item.image_url || '/images/jalebi-platter.jpg'}
                    alt={name}
                    className="w-16 h-16 rounded-xl object-cover shrink-0 border border-[#D97706]/30"
                  />
                  <div className="min-w-0 flex-1">
                    <h3 className="font-bold text-sm sm:text-base text-[#3B1E10] truncate">
                      {name}
                    </h3>
                    <p className="text-xs text-[#4A2511]/70">
                      {formatCurrency(item.price, currency)} × {item.quantity} ={' '}
                      <span className="font-bold text-[#5B0E14]">
                        {formatCurrency(item.price * item.quantity, currency)}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateQty(item.menu_item_id, -1)}
                      className="w-8 h-8 rounded-lg bg-[#FDF6E7] border border-[#4A2511]/20 flex items-center justify-center cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-7 text-center font-extrabold text-sm">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => updateQty(item.menu_item_id, 1)}
                      className="w-8 h-8 rounded-lg bg-[#5B0E14] text-white flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(item.menu_item_id)}
                      className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-5 bg-white rounded-2xl p-5 border border-[#D97706]/30 shadow-sm space-y-4">
            <h2 className="font-bold text-lg text-[#5B0E14]">Order Summary</h2>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span>{t.common.subtotal}</span>
                <span className="font-bold">{formatCurrency(subtotal, currency)}</span>
              </div>
              {settings.delivery_enabled === 'true' && (
                <div className="flex justify-between text-xs text-[#4A2511]/75">
                  <span>Home Delivery Fee (if selected)</span>
                  <span>
                    {deliveryCharge === 0 ? 'FREE' : formatCurrency(deliveryCharge, currency)}
                  </span>
                </div>
              )}
              <div className="pt-2 border-t border-[#4A2511]/15 flex justify-between text-base font-extrabold text-[#5B0E14]">
                <span>{t.common.total} (Pickup / Dine-in)</span>
                <span>{formatCurrency(subtotal, currency)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => navigate('/checkout')}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#5B0E14] to-[#7A141C] text-[#FDE68A] font-extrabold text-sm flex items-center justify-center gap-2 shadow-md cursor-pointer"
            >
              {t.customer.proceedCheckout}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
