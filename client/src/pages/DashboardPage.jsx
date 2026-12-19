import { useCallback, useEffect, useState } from 'react';
import {
  IndianRupee,
  ShoppingBag,
  ChefHat,
  CheckCircle2,
  XCircle,
  Banknote,
  Smartphone,
  CreditCard,
  TrendingUp,
  Clock,
  RefreshCw,
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { getLocalizedPayment, getLocalizedStatus } from '../i18n/translations.js';
import { formatCurrency } from '../utils/imageCompress.js';

const STATUS_BADGE = {
  'New Order': 'bg-red-100 text-red-800 border-red-200',
  Preparing: 'bg-amber-100 text-amber-900 border-amber-300',
  Ready: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  Completed: 'bg-stone-200 text-stone-800 border-stone-300',
  Cancelled: 'bg-rose-100 text-rose-900 border-rose-300 line-through',
};

export default function DashboardPage({ onNavigate }) {
  const { t, lang } = useLanguage();
  const { settings } = useSettings();
  const currency = settings.currency_symbol || '₹';

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    try {
      setError('');
      const res = await apiFetch('/api/dashboard');
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
    const timer = setInterval(loadDashboard, 15000);
    return () => clearInterval(timer);
  }, [loadDashboard]);

  const metrics = data?.metrics || {
    todaySales: 0,
    totalOrdersToday: 0,
    pendingKitchenOrders: 0,
    completedOrders: 0,
    cancelledOrders: 0,
    cashCollection: 0,
    upiCollection: 0,
    cardCollection: 0,
    unpaidAmount: 0,
  };

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Shop Hero Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#5B0E14] via-[#6F131A] to-[#4A2511] text-[#FDF6E7] p-5 sm:p-6 shadow-lg border border-[#F59E0B]/35 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <img
            src={settings.shop_logo || '/images/logo.jpg'}
            alt={settings.shop_name}
            className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border-2 border-[#F59E0B] shadow-md shrink-0"
          />
          <div>
            <div className="text-[11px] uppercase tracking-widest text-[#F59E0B] font-bold">
              {t.dashboard.title} • {data?.date || ''}
            </div>
            <h2 className="font-display font-extrabold text-xl sm:text-2xl text-[#FDE68A] leading-tight">
              {settings.shop_name}
            </h2>
            <p className="text-xs sm:text-sm text-[#FDF6E7]/85 mt-0.5">
              {settings.shop_address} • {settings.shop_phone}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('pos')}
            className="px-4 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#3B1E10] font-extrabold text-sm shadow-md flex items-center gap-2 cursor-pointer min-h-[44px]"
          >
            <ShoppingBag className="w-4 h-4" />
            {t.dashboard.quickBilling}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('kitchen')}
            className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/20 text-[#FDF6E7] border border-[#F59E0B]/40 font-bold text-sm flex items-center gap-2 cursor-pointer min-h-[44px]"
          >
            <ChefHat className="w-4 h-4 text-[#F59E0B]" />
            {t.dashboard.openKitchen}
          </button>
          <button
            type="button"
            onClick={loadDashboard}
            className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-[#FDE68A] cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
            title={t.common.refresh}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-semibold">
          {error}
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
        <KpiCard
          icon={IndianRupee}
          label={t.dashboard.todaySales}
          value={formatCurrency(metrics.todaySales, currency)}
          accent="bg-[#5B0E14] text-[#F59E0B]"
          highlight
        />
        <KpiCard
          icon={ShoppingBag}
          label={t.dashboard.totalOrdersToday}
          value={String(metrics.totalOrdersToday)}
          accent="bg-amber-100 text-amber-800"
        />
        <KpiCard
          icon={ChefHat}
          label={t.dashboard.pendingKitchen}
          value={String(metrics.pendingKitchenOrders)}
          accent="bg-orange-100 text-orange-800"
          onClick={() => onNavigate('kitchen')}
        />
        <KpiCard
          icon={CheckCircle2}
          label={t.dashboard.completedOrders}
          value={String(metrics.completedOrders)}
          accent="bg-emerald-100 text-emerald-800"
        />
        <KpiCard
          icon={XCircle}
          label={t.dashboard.cancelledOrders}
          value={String(metrics.cancelledOrders)}
          accent="bg-rose-100 text-rose-800"
        />
        <KpiCard
          icon={Banknote}
          label={t.dashboard.cashCollection}
          value={formatCurrency(metrics.cashCollection, currency)}
          accent="bg-lime-100 text-lime-800"
        />
        <KpiCard
          icon={Smartphone}
          label={t.dashboard.upiCollection}
          value={formatCurrency(metrics.upiCollection, currency)}
          accent="bg-sky-100 text-sky-800"
        />
        <KpiCard
          icon={CreditCard}
          label={t.dashboard.cardCollection}
          value={formatCurrency(metrics.cardCollection, currency)}
          subValue={
            metrics.unpaidAmount > 0
              ? `${t.dashboard.unpaidPending}: ${formatCurrency(metrics.unpaidAmount, currency)}`
              : undefined
          }
          accent="bg-purple-100 text-purple-800"
        />
      </div>

      {/* Recent Orders & Popular Items */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Recent Orders */}
        <div className="lg:col-span-7 rounded-2xl bg-white border border-[#4A2511]/15 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-[#4A2511]/10 flex items-center justify-between bg-[#FFFDF8]">
            <div className="flex items-center gap-2">
              <Clock className="w-5 h-5 text-[#5B0E14]" />
              <h3 className="font-bold text-base text-[#3B1E10]">{t.dashboard.recentOrders}</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-xs font-bold text-[#5B0E14] hover:underline cursor-pointer"
            >
              {t.nav.orders} →
            </button>
          </div>

          {!data?.recentOrders?.length ? (
            <div className="p-8 text-center text-sm text-[#4A2511]/60">{t.common.noData}</div>
          ) : (
            <div className="divide-y divide-[#4A2511]/10">
              {data.recentOrders.map((order) => (
                <div
                  key={order.id}
                  onClick={() => onNavigate('orders')}
                  className="p-4 hover:bg-[#FDF6E7]/60 transition-colors flex flex-wrap items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-extrabold text-sm text-[#5B0E14]">
                        {order.order_number}
                      </span>
                      <span className="text-xs font-semibold text-[#4A2511]/60">
                        {order.bill_number}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                          STATUS_BADGE[order.kitchen_status] || STATUS_BADGE['New Order']
                        }`}
                      >
                        {getLocalizedStatus(order.kitchen_status, lang)}
                      </span>
                    </div>
                    <p className="text-xs text-[#4A2511]/80 mt-1 truncate">
                      {order.items_summary}
                    </p>
                    <p className="text-[11px] text-[#4A2511]/55 mt-0.5">
                      {order.display_date} • {order.display_time} •{' '}
                      {getLocalizedPayment(order.order_type, lang)}
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-extrabold text-base text-[#3B1E10]">
                      {formatCurrency(order.grand_total, currency)}
                    </div>
                    <div className="text-[11px] font-semibold text-[#4A2511]/70">
                      {getLocalizedPayment(order.payment_method, lang)} •{' '}
                      <span
                        className={
                          order.payment_status === 'Paid' ? 'text-emerald-700' : 'text-amber-700'
                        }
                      >
                        {getLocalizedPayment(order.payment_status, lang)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Most Popular Food Items */}
        <div className="lg:col-span-5 rounded-2xl bg-white border border-[#4A2511]/15 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-[#4A2511]/10 flex items-center gap-2 bg-[#FFFDF8]">
            <TrendingUp className="w-5 h-5 text-[#D97706]" />
            <h3 className="font-bold text-base text-[#3B1E10]">{t.dashboard.popularItems}</h3>
          </div>

          {!data?.popularItems?.length ? (
            <div className="p-8 text-center text-sm text-[#4A2511]/60">{t.common.noData}</div>
          ) : (
            <div className="divide-y divide-[#4A2511]/10">
              {data.popularItems.map((item, idx) => (
                <div key={item.item_name} className="p-4 flex items-center gap-3.5">
                  <div className="w-7 h-7 rounded-full bg-[#5B0E14] text-[#F59E0B] font-extrabold text-xs flex items-center justify-center shrink-0">
                    {idx + 1}
                  </div>
                  <img
                    src={item.image_url || '/images/jalebi-platter.jpg'}
                    alt={item.item_name}
                    className="w-12 h-12 rounded-xl object-cover border border-[#4A2511]/15 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm text-[#3B1E10] truncate">
                      {item.item_name}
                    </div>
                    <div className="text-xs text-[#4A2511]/70">
                      {item.total_qty} {t.dashboard.soldQty} • {item.order_count}{' '}
                      {t.dashboard.ordersCount}
                    </div>
                  </div>
                  <div className="font-extrabold text-sm text-[#5B0E14] shrink-0">
                    {formatCurrency(item.total_revenue, currency)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function KpiCard({ icon: Icon, label, value, subValue, accent, highlight = false, onClick }) {
  return (
    <div
      onClick={onClick}
      className={`rounded-2xl p-4 sm:p-5 border shadow-xs transition-all ${
        highlight
          ? 'bg-gradient-to-br from-[#FFFDF8] to-[#F6E9CE] border-[#D97706]/40'
          : 'bg-white border-[#4A2511]/15'
      } ${onClick ? 'cursor-pointer hover:border-[#D97706]' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className={`p-2.5 rounded-xl ${accent}`}>
          <Icon className="w-5 h-5" />
        </div>
      </div>
      <div className="mt-3">
        <div className="text-xs font-semibold text-[#4A2511]/70 leading-snug">{label}</div>
        <div className="font-extrabold text-xl sm:text-2xl text-[#3B1E10] mt-1">{value}</div>
        {subValue && (
          <div className="text-[11px] font-semibold text-amber-800 mt-1">{subValue}</div>
        )}
      </div>
    </div>
  );
}
