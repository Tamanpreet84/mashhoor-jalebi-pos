import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChefHat,
  Clock,
  Volume2,
  VolumeX,
  RefreshCw,
  CheckCircle2,
  Flame,
  BellRing,
  Check,
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { getLocalizedPayment, getLocalizedStatus } from '../i18n/translations.js';

function playKitchenChime() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    [660, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.14);
      gain.gain.setValueAtTime(0.18, now + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.36);
    });
  } catch {
    // ignore browser audio restriction
  }
}

const CARD_THEME = {
  'New Order': {
    border: 'border-red-500 ring-2 ring-red-500/20',
    header: 'bg-red-700 text-white',
    badge: 'bg-red-100 text-red-900',
  },
  Preparing: {
    border: 'border-amber-500 ring-2 ring-amber-500/20',
    header: 'bg-amber-600 text-white',
    badge: 'bg-amber-100 text-amber-900',
  },
  Ready: {
    border: 'border-emerald-600 ring-2 ring-emerald-500/20',
    header: 'bg-emerald-700 text-white',
    badge: 'bg-emerald-100 text-emerald-900',
  },
  Completed: {
    border: 'border-stone-300 opacity-80',
    header: 'bg-stone-600 text-white',
    badge: 'bg-stone-200 text-stone-800',
  },
};

export default function KitchenDisplayPage() {
  const { t, lang } = useLanguage();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCompleted, setShowCompleted] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [updatingId, setUpdatingId] = useState(null);
  const knownIdsRef = useRef(null);

  const loadKitchenOrders = useCallback(async () => {
    try {
      const res = await apiFetch(
        `/api/orders/kitchen/active?includeCompleted=${showCompleted ? 'true' : 'false'}`
      );
      const next = res.orders || [];
      if (knownIdsRef.current !== null) {
        const hasBrandNew = next.some(
          (o) => o.kitchen_status === 'New Order' && !knownIdsRef.current.has(o.id)
        );
        if (hasBrandNew && soundEnabled) {
          playKitchenChime();
        }
      }
      knownIdsRef.current = new Set(next.map((o) => o.id));
      setOrders(next);
    } catch {
      // keep existing UI if transient poll error
    } finally {
      setLoading(false);
    }
  }, [showCompleted, soundEnabled]);

  useEffect(() => {
    loadKitchenOrders();
    const timer = setInterval(loadKitchenOrders, 3000);
    return () => clearInterval(timer);
  }, [loadKitchenOrders]);

  const updateStatus = async (orderId, status) => {
    setUpdatingId(orderId);
    try {
      await apiFetch(`/api/orders/${orderId}/kitchen-status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadKitchenOrders();
    } finally {
      setUpdatingId(null);
    }
  };

  const visibleOrders = orders.filter((o) =>
    statusFilter === 'all' ? true : o.kitchen_status === statusFilter
  );

  const counts = {
    'New Order': orders.filter((o) => o.kitchen_status === 'New Order').length,
    Preparing: orders.filter((o) => o.kitchen_status === 'Preparing').length,
    Ready: orders.filter((o) => o.kitchen_status === 'Ready').length,
    Completed: orders.filter((o) => o.kitchen_status === 'Completed').length,
  };

  return (
    <div className="space-y-4 animate-fade-up">
      {/* Header Toolbar */}
      <div className="rounded-2xl bg-[#5B0E14] text-[#FDF6E7] p-4 sm:p-5 shadow-md border border-[#F59E0B]/30 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-[#F59E0B] text-[#3B1E10]">
            <ChefHat className="w-6 h-6" />
          </div>
          <div>
            <h2 className="font-display font-bold text-lg sm:text-xl text-[#FDE68A]">
              {t.kitchen.title}
            </h2>
            <p className="text-xs text-[#FDF6E7]/80">{t.kitchen.subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer min-h-[40px] ${
              soundEnabled
                ? 'bg-[#F59E0B] text-[#3B1E10]'
                : 'bg-white/10 text-[#FDF6E7]'
            }`}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            {soundEnabled ? t.kitchen.soundOn : t.kitchen.soundOff}
          </button>

          <button
            type="button"
            onClick={() => setShowCompleted((v) => !v)}
            className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-[#FDE68A] cursor-pointer min-h-[40px]"
          >
            {showCompleted ? t.kitchen.hideCompleted : t.kitchen.showCompleted}
          </button>

          <button
            type="button"
            onClick={loadKitchenOrders}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-[#FDE68A] cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Status Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer min-h-[38px] ${
            statusFilter === 'all'
              ? 'bg-[#5B0E14] text-[#FDE68A]'
              : 'bg-white text-[#4A2511] border border-[#4A2511]/15'
          }`}
        >
          {t.common.all} ({orders.length})
        </button>
        {['New Order', 'Preparing', 'Ready', ...(showCompleted ? ['Completed'] : [])].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer min-h-[38px] ${
              statusFilter === st
                ? 'bg-[#5B0E14] text-[#FDE68A]'
                : 'bg-white text-[#4A2511] border border-[#4A2511]/15'
            }`}
          >
            {getLocalizedStatus(st, lang)} ({counts[st] || 0})
          </button>
        ))}
      </div>

      {/* Order Cards */}
      {visibleOrders.length === 0 ? (
        <div className="rounded-2xl bg-white p-12 text-center border border-[#4A2511]/15 text-[#4A2511]/65 space-y-2">
          <ChefHat className="w-12 h-12 mx-auto text-[#D97706]/45" />
          <p className="font-semibold text-sm">{t.kitchen.noOrders}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleOrders.map((order) => {
            const theme = CARD_THEME[order.kitchen_status] || CARD_THEME['New Order'];
            const busy = updatingId === order.id;

            return (
              <div
                key={order.id}
                className={`rounded-2xl bg-white border-2 shadow-sm overflow-hidden flex flex-col justify-between ${theme.border}`}
              >
                <div>
                  {/* Card Top Bar */}
                  <div className={`px-4 py-3 flex items-center justify-between gap-2 ${theme.header}`}>
                    <div>
                      <div className="font-black text-xl tracking-wide">{order.order_number}</div>
                      <div className="text-xs opacity-90 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        {order.display_time} • {getLocalizedPayment(order.order_type, lang)}
                      </div>
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-xs font-extrabold ${theme.badge}`}>
                      {getLocalizedStatus(order.kitchen_status, lang)}
                    </span>
                  </div>

                  {/* Items List (Large & Readable, NO Prices!) */}
                  <div className="p-4 space-y-2.5">
                    {order.items.map((item, idx) => (
                      <div
                        key={item.id || idx}
                        className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[#FDF6E7] border border-[#D97706]/25"
                      >
                        <span className="font-extrabold text-base text-[#3B1E10] leading-snug">
                          {idx + 1}. {item.item_name}
                        </span>
                        <span className="px-3 py-1 rounded-lg bg-[#5B0E14] text-[#FDE68A] font-black text-lg shrink-0">
                          × {item.quantity}
                        </span>
                      </div>
                    ))}

                    {order.notes && order.notes.trim() && (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs sm:text-sm font-bold">
                        <span className="uppercase tracking-wider text-[10px] block text-amber-700 mb-0.5">
                          {t.kitchen.instructions}:
                        </span>
                        {order.notes}
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Buttons */}
                {order.kitchen_status !== 'Completed' && (
                  <div className="p-3 bg-[#FFFDF8] border-t border-[#4A2511]/10 flex flex-wrap gap-2">
                    {order.kitchen_status === 'New Order' && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => updateStatus(order.id, 'Preparing')}
                          className="flex-1 py-2.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer min-h-[44px] disabled:opacity-50"
                        >
                          <BellRing className="w-4 h-4" />
                          {t.kitchen.acceptOrder}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => updateStatus(order.id, 'Preparing')}
                          className="flex-1 py-2.5 px-3 rounded-xl bg-[#5B0E14] hover:bg-[#43090E] text-[#FDE68A] font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer min-h-[44px] disabled:opacity-50"
                        >
                          <Flame className="w-4 h-4" />
                          {t.kitchen.startPreparing}
                        </button>
                      </>
                    )}

                    {order.kitchen_status === 'Preparing' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => updateStatus(order.id, 'Ready')}
                        className="w-full py-2.5 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer min-h-[44px] disabled:opacity-50"
                      >
                        <Check className="w-4 h-4" />
                        {t.kitchen.markReady}
                      </button>
                    )}

                    {order.kitchen_status === 'Ready' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => updateStatus(order.id, 'Completed')}
                        className="w-full py-2.5 px-3 rounded-xl bg-[#5B0E14] hover:bg-[#43090E] text-[#FDE68A] font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer min-h-[44px] disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {t.kitchen.completeOrder}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
