import { useCallback, useEffect, useState } from 'react';
import {
  IndianRupee,
  ShoppingBag,
  Globe,
  Store,
  Clock,
  Flame,
  CheckCircle2,
  Banknote,
  Smartphone,
  TrendingUp,
  RefreshCw,
} from 'lucide-react';
import { staffFetch } from '../../api/client.js';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { useSettings } from '../../context/SettingsContext.jsx';
import { useRouter } from '../../context/RouterContext.jsx';
import { useSync } from '../../offline/SyncContext.jsx';
import { getLocalizedPayment, getLocalizedStatus } from '../../i18n/translations.js';
import { formatCurrency } from '../../utils/imageCompress.js';

export default function StaffDashboardPage() {
  const { t, lang } = useLanguage();
  const { settings } = useSettings();
  const { navigate } = useRouter();
  const { socket } = useSync();
  const currency = settings.currency_symbol || '₹';

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    try {
      setError('');
      const res = await staffFetch('/api/staff/dashboard');
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
    const timer = setInterval(loadDashboard, 12000);
    return () => clearInterval(timer);
  }, [loadDashboard]);

  useEffect(() => {
    if (!socket) return;
    const onOrder = () => loadDashboard();
    socket.on('staff:order_created', onOrder);
    socket.on('staff:order_updated', onOrder);
    return () => {
      socket.off('staff:order_created', onOrder);
      socket.off('staff:order_updated', onOrder);
    };
  }, [socket, loadDashboard]);

  const m = data?.metrics || {
    todayRevenue: 0,
    todayTotalOrders: 0,
    onlineOrders: 0,
    counterOrders: 0,
    pendingOrders: 0,
    preparingOrders: 0,
    completedOrders: 0,
    cancelledOrders: 0,
    cashPayments: 0,
    upiPayments: 0,
  };

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="rounded-2xl bg-gradient-to-r from-[#5B0E14] via-[#6F131A] to-[#4A2511] text-[#FDF6E7] p-5 shadow-lg border border-[#F59E0B]/35 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs uppercase tracking-widest text-[#F59E0B] font-bold">
            {t.dashboard.title} • {data?.date || ''}
          </div>
          <h2 className="font-display font-extrabold text-xl sm:text-2xl text-[#FDE68A]">
            {settings.shop_name}
          </h2>
          <p className="text-xs text-[#FDF6E7]/80 mt-0.5">{t.dashboard.subtitle}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate('/staff/pos')}
            className="px-4 py-2.5 rounded-xl bg-[#F59E0B] text-[#3B1E10] font-extrabold text-xs sm:text-sm flex items-center gap-1.5 cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
            {t.dashboard.quickBilling}
          </button>
          <button
            type="button"
            onClick={() => navigate('/staff/kitchen')}
            className="px-4 py-2.5 rounded-xl bg-white/15 text-[#FDF6E7] border border-[#F59E0B]/40 font-bold text-xs sm:text-sm cursor-pointer"
          >
            {t.dashboard.openKitchen}
          </button>
          <button
            type="button"
            onClick={loadDashboard}
            className="p-2.5 rounded-xl bg-white/10 text-[#FDE68A] cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-semibold">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        <Kpi icon={IndianRupee} label={t.dashboard.todaySales} value={formatCurrency(m.todayRevenue, currency)} highlight />
        <Kpi icon={ShoppingBag} label={t.dashboard.totalOrdersToday} value={String(m.todayTotalOrders)} />
        <Kpi icon={Globe} label={t.dashboard.onlineOrders} value={String(m.onlineOrders)} />
        <Kpi icon={Store} label={t.dashboard.counterOrders} value={String(m.counterOrders)} />
        <Kpi icon={Clock} label={t.dashboard.pendingOrders} value={String(m.pendingOrders)} onClick={() => navigate('/staff/orders')} />
        <Kpi icon={Flame} label={t.dashboard.preparingOrders} value={String(m.preparingOrders)} onClick={() => navigate('/staff/kitchen')} />
        <Kpi icon={CheckCircle2} label={t.dashboard.completedOrders} value={String(m.completedOrders)} />
        <Kpi icon={Banknote} label={t.dashboard.cashCollection} value={formatCurrency(m.cashPayments, currency)} />
        <Kpi icon={Smartphone} label={t.dashboard.upiCollection} value={formatCurrency(m.upiPayments, currency)} />
        <Kpi icon={TrendingUp} label={t.dashboard.cancelledOrders} value={String(m.cancelledOrders)} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#4A2511]/15 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#4A2511]/10 bg-[#FFFDF8] flex justify-between items-center">
            <h3 className="font-bold text-base text-[#5B0E14]">{t.dashboard.recentOrders}</h3>
            <button
              type="button"
              onClick={() => navigate('/staff/orders')}
              className="text-xs font-bold text-[#5B0E14] hover:underline cursor-pointer"
            >
              View All →
            </button>
          </div>
          {!data?.recentOrders?.length ? (
            <div className="p-8 text-center text-sm text-[#4A2511]/60">{t.common.noData}</div>
          ) : (
            <div className="divide-y divide-[#4A2511]/10">
              {data.recentOrders.map((o) => (
                <div
                  key={o.id}
                  onClick={() => navigate('/staff/orders')}
                  className="p-4 hover:bg-[#FDF6E7]/50 flex flex-wrap justify-between gap-2 cursor-pointer"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-sm text-[#5B0E14]">{o.order_number}</span>
                      <span className="text-[11px] px-2 py-0.5 rounded bg-[#F6E9CE] font-bold uppercase">
                        {o.order_source}
                      </span>
                      <span className="text-xs font-bold text-[#4A2511]/75">
                        {getLocalizedStatus(o.order_status, lang)}
                      </span>
                    </div>
                    <div className="text-xs text-[#4A2511]/75 mt-0.5">{o.items_summary}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-extrabold text-sm text-[#5B0E14]">
                      {formatCurrency(o.grand_total, currency)}
                    </div>
                    <div className="text-[11px] text-[#4A2511]/70">
                      {getLocalizedPayment(o.payment_method, lang)} • {getLocalizedPayment(o.payment_status, lang)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#4A2511]/15 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#4A2511]/10 bg-[#FFFDF8] font-bold text-base text-[#5B0E14]">
            {t.dashboard.popularItems}
          </div>
          {!data?.popularItems?.length ? (
            <div className="p-8 text-center text-sm text-[#4A2511]/60">{t.common.noData}</div>
          ) : (
            <div className="divide-y divide-[#4A2511]/10">
              {data.popularItems.map((p, idx) => (
                <div key={p.item_name} className="p-3.5 flex items-center gap-3">
                  <div className="w-7 h-7 rounded-full bg-[#5B0E14] text-[#F59E0B] font-extrabold text-xs flex items-center justify-center shrink-0">
                    {idx + 1}
                  </div>
                  <img
                    src={p.image_url || '/images/jalebi-platter.jpg'}
                    alt={p.item_name}
                    className="w-11 h-11 rounded-xl object-cover shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm truncate">{p.item_name}</div>
                    <div className="text-xs text-[#4A2511]/70">
                      {p.total_qty} {t.dashboard.soldQty}
                    </div>
                  </div>
                  <div className="font-extrabold text-sm text-[#5B0E14]">
                    {formatCurrency(p.total_revenue, currency)}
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

function Kpi({ icon: Icon, label, value, highlight = false, onClick }) {
  return (
    <div
      onClick={onClick}
      className={`rounded-2xl p-4 border shadow-xs ${
        highlight
          ? 'bg-gradient-to-br from-[#FFFDF8] to-[#F6E9CE] border-[#D97706]/40'
          : 'bg-white border-[#4A2511]/15'
      } ${onClick ? 'cursor-pointer hover:border-[#D97706]' : ''}`}
    >
      <Icon className="w-5 h-5 text-[#5B0E14]" />
      <div className="text-xs font-semibold text-[#4A2511]/75 mt-2">{label}</div>
      <div className="font-extrabold text-lg sm:text-xl text-[#3B1E10] mt-0.5">{value}</div>
    </div>
  );
}
