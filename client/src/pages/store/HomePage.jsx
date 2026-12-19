import { useEffect, useState } from 'react';
import {
  Sparkles,
  Phone,
  MapPin,
  ArrowRight,
  Plus,
  Minus,
  ShoppingBag,
  Clock,
  Award,
} from 'lucide-react';
import { publicFetch } from '../../api/client.js';
import { useSettings } from '../../context/SettingsContext.jsx';
import { useCart } from '../../context/CartContext.jsx';
import { useRouter } from '../../context/RouterContext.jsx';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { getLocalizedItemName } from '../../i18n/translations.js';
import { formatCurrency } from '../../utils/imageCompress.js';

export default function HomePage({ section = 'home' }) {
  const { settings } = useSettings();
  const { addItem } = useCart();
  const { navigate } = useRouter();
  const { t, lang } = useLanguage();
  const currency = settings.currency_symbol || '₹';

  const [items, setItems] = useState([]);
  const [qtyMap, setQtyMap] = useState({});
  const [addedToast, setAddedToast] = useState('');

  useEffect(() => {
    publicFetch('/api/public/menu')
      .then((res) => setItems(res.items || []))
      .catch(() => {});
  }, []);

  const getQty = (id) => qtyMap[id] || 1;
  const adjustQty = (id, delta) => {
    setQtyMap((prev) => ({ ...prev, [id]: Math.max(1, (prev[id] || 1) + delta) }));
  };

  const handleAdd = (item) => {
    const q = getQty(item.id);
    addItem(item, q);
    setAddedToast(`${getLocalizedItemName(item, lang)} × ${q} added to cart`);
    setTimeout(() => setAddedToast(''), 2500);
  };

  if (section === 'about') {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8 animate-fade-up">
        <div className="rounded-3xl bg-gradient-to-br from-[#5B0E14] to-[#3B070C] text-[#FDF6E7] p-6 sm:p-10 shadow-xl border border-[#F59E0B]/30 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F59E0B]/20 border border-[#F59E0B]/40 text-[#FDE68A] text-xs font-bold">
              <Award className="w-4 h-4" />
              Pure Taste • Traditional Haryana Recipe
            </div>
            <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-[#FDE68A]">
              {settings.shop_name}
            </h1>
            <p className="text-sm sm:text-base text-[#FDF6E7]/90 leading-relaxed">
              Prepared fresh every single day in Nandyal using time-tested Haryana heritage techniques—crispy golden spirals outside, rich saffron-infused sweetness inside, paired with hot crispy spiced Punjabi Samosas.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => navigate('/menu')}
                className="px-6 py-3 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#3B1E10] font-extrabold text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                {t.storeNav.orderNow}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="lg:col-span-5 grid grid-cols-2 gap-3">
            <img
              src="/images/poster-en.jpg"
              alt="Shop Poster English"
              className="rounded-2xl border-2 border-[#F59E0B]/40 shadow-lg w-full h-auto"
            />
            <img
              src="/images/poster-te.jpg"
              alt="Shop Poster Telugu"
              className="rounded-2xl border-2 border-[#F59E0B]/40 shadow-lg w-full h-auto"
            />
          </div>
        </div>
      </div>
    );
  }

  if (section === 'contact') {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6 animate-fade-up">
        <div className="rounded-3xl bg-white border border-[#D97706]/30 shadow-lg overflow-hidden grid grid-cols-1 md:grid-cols-2">
          <div className="bg-gradient-to-b from-[#5B0E14] to-[#3B070C] text-[#FDF6E7] p-6 sm:p-8 space-y-5">
            <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#FDE68A]">
              {t.storeNav.contact}
            </h1>
            <p className="text-sm text-[#FDF6E7]/85">{settings.shop_name}</p>

            <div className="space-y-4 text-sm">
              <div className="flex items-start gap-3">
                <MapPin className="w-5 h-5 text-[#F59E0B] shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-[#FDE68A]">Shop Address</div>
                  <div>{settings.shop_address}</div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Phone className="w-5 h-5 text-[#F59E0B] shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-[#FDE68A]">Phone / WhatsApp Orders</div>
                  <div>{settings.shop_phone}</div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Clock className="w-5 h-5 text-[#F59E0B] shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-[#FDE68A]">Delivery Service Areas</div>
                  <div>{settings.delivery_service_areas}</div>
                </div>
              </div>
            </div>
          </div>

          <div className="p-6 sm:p-8 flex flex-col justify-center space-y-4 bg-[#FFFDF8]">
            <img
              src="/images/jalebi-platter.jpg"
              alt="Mashhoor Jalebi"
              className="rounded-2xl h-48 w-full object-cover border border-[#D97706]/30"
            />
            <div className="flex flex-wrap gap-3">
              <a
                href="tel:+919215211025"
                className="flex-1 py-3 px-4 rounded-xl bg-[#5B0E14] text-[#FDE68A] font-bold text-sm text-center"
              >
                Call +91 9215211025
              </a>
              <a
                href="https://wa.me/919215211025"
                target="_blank"
                rel="noreferrer"
                className="flex-1 py-3 px-4 rounded-xl bg-emerald-700 text-white font-bold text-sm text-center"
              >
                WhatsApp Shop
              </a>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-10 animate-fade-up">
      {/* Hero Banner */}
      <section className="bg-gradient-to-br from-[#4A090F] via-[#5B0E14] to-[#2B0508] text-[#FDF6E7] border-b-4 border-[#F59E0B]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-14 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#F59E0B]/20 border border-[#F59E0B]/40 text-[#FDE68A] text-xs font-bold">
              <Sparkles className="w-4 h-4 text-[#F59E0B]" />
              Fresh Jalebi Made Daily • 1 Kg Box Available
            </div>

            <h1 className="font-display font-extrabold text-3xl sm:text-5xl text-[#FDE68A] leading-tight">
              {settings.shop_name}
            </h1>

            <p className="text-base sm:text-lg text-[#FDF6E7]/90 max-w-xl">
              {t.appTagline}
            </p>

            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={() => navigate('/menu')}
                className="px-6 py-3.5 rounded-2xl bg-gradient-to-r from-[#F59E0B] to-[#D97706] hover:from-[#FBBF24] hover:to-[#F59E0B] text-[#3B1E10] font-extrabold text-base shadow-xl flex items-center gap-2 cursor-pointer"
              >
                <ShoppingBag className="w-5 h-5" />
                {t.storeNav.orderNow}
              </button>

              <button
                type="button"
                onClick={() => navigate('/account')}
                className="px-6 py-3.5 rounded-2xl bg-white/10 hover:bg-white/20 border border-[#F59E0B]/40 text-[#FDF6E7] font-bold text-base cursor-pointer"
              >
                {t.storeNav.account}
              </button>
            </div>

            <div className="pt-2 flex flex-wrap gap-x-6 gap-y-2 text-xs sm:text-sm text-[#FDE68A]/90">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-[#F59E0B]" />
                {settings.shop_address}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Phone className="w-4 h-4 text-[#F59E0B]" />
                {settings.shop_phone}
              </span>
            </div>
          </div>

          <div className="lg:col-span-5 grid grid-cols-2 gap-3">
            <img
              src="/images/jalebi-platter.jpg"
              alt="Hot Crispy Jalebi"
              className="col-span-2 rounded-3xl border-2 border-[#F59E0B]/50 shadow-2xl h-56 sm:h-64 w-full object-cover"
            />
            <img
              src="/images/samosa-plate.jpg"
              alt="Punjabi Samosa"
              className="rounded-2xl border border-[#F59E0B]/40 shadow-lg h-32 w-full object-cover"
            />
            <img
              src="/images/jalebi-piece.jpg"
              alt="Single Jalebi"
              className="rounded-2xl border border-[#F59E0B]/40 shadow-lg h-32 w-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Featured Menu Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-[#5B0E14]">
              {t.storeNav.menu}
            </h2>
            <p className="text-xs sm:text-sm text-[#4A2511]/75">
              Order online for Takeaway, Home Delivery, or Dine-in
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/menu')}
            className="text-sm font-extrabold text-[#5B0E14] hover:underline flex items-center gap-1 cursor-pointer"
          >
            View All <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {items.map((item) => {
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
                    {item.description && (
                      <p className="text-xs text-[#4A2511]/70 line-clamp-2">{item.description}</p>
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
                        onClick={() => adjustQty(item.id, -1)}
                        className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-white cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-6 text-center text-xs font-extrabold">{q}</span>
                      <button
                        type="button"
                        onClick={() => adjustQty(item.id, 1)}
                        className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-white cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={!available}
                    onClick={() => handleAdd(item)}
                    className="w-full py-2.5 rounded-xl bg-[#5B0E14] hover:bg-[#43090E] text-[#FDE68A] font-extrabold text-xs sm:text-sm cursor-pointer disabled:opacity-50"
                  >
                    {available ? t.pos.addBtn : t.pos.unavailable}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {addedToast && (
        <div className="fixed bottom-20 lg:bottom-6 right-4 z-40 px-4 py-3 rounded-xl bg-[#5B0E14] text-[#FDE68A] border border-[#F59E0B] shadow-xl text-sm font-bold animate-fade-up">
          {addedToast}
        </div>
      )}
    </div>
  );
}
