import { useCallback, useEffect, useRef, useState } from 'react';
import { ChefHat, Clock, Volume2, VolumeX, RefreshCw, CheckCircle2, Flame, Truck, Check } from 'lucide-react';
import { staffFetch } from '../../api/client.js';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { useSync } from '../../offline/SyncContext.jsx';
import { getLocalizedPayment, getLocalizedStatus } from '../../i18n/translations.js';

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
    // ignore
  }
}

export default function StaffKitchenPage() {
  const { t, lang } = useLanguage();
  const { socket } = useSync();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCompleted, setShowCompleted] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [updatingId, setUpdatingId] = useState(null);
  const knownIdsRef = useRef(null);

  const loadKitchen = useCallback(async () => {
    try {
      const res = await staffFetch(
        `/api/staff/orders/kitchen/active?includeCompleted=${showCompleted ? 'true' : 'false'}`
      );
      const next = res.orders || [];
      if (knownIdsRef.current !== null) {
        const hasNew = next.some(
          (o) =>
            ['Order Received', 'Order Accepted'].includes(o.order_status) &&
            !knownIdsRef.current.has(o.id)
        );
        if (hasNew && soundEnabled) playKitchenChime();
      }
      knownIdsRef.current = new Set(next.map((o) => o.id));
      setOrders(next);
    } catch {
      // ignore transient offline error
    } finally {
      setLoading(false);
    }
  }, [showCompleted, soundEnabled]);

  useEffect(() => {
    loadKitchen();
    const timer = setInterval(loadKitchen, 4000);
    return () => clearInterval(timer);
  }, [loadKitchen]);

  useEffect(() => {
    if (!socket) return;
    const onOrder = () => loadKitchen();
    socket.on('staff:order_created', onOrder);
    socket.on('staff:order_updated', onOrder);
    return () => {
      socket.off('staff:order_created', onOrder);
      socket.off('staff:order_updated', onOrder);
    };
  }, [socket, loadKitchen]);

  const setStatus = async (orderId, status) => {
    setUpdatingId(orderId);
    try {
      await staffFetch(`/api/staff/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadKitchen();
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-4 animate-fade-up">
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

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              soundEnabled ? 'bg-[#F59E0B] text-[#3B1E10]' : 'bg-white/10 text-[#FDF6E7]'
            }`}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            {soundEnabled ? t.kitchen.soundOn : t.kitchen.soundOff}
          </button>
          <button
            type="button"
            onClick={() => setShowCompleted((v) => !v)}
            className="px-3 py-2 rounded-xl bg-white/10 text-xs font-bold text-[#FDE68A] cursor-pointer"
          >
            {showCompleted ? t.kitchen.hideCompleted : t.kitchen.showCompleted}
          </button>
          <button
            type="button"
            onClick={loadKitchen}
            className="p-2 rounded-xl bg-white/10 text-[#FDE68A] cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {orders.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center border border-[#4A2511]/15 text-sm text-[#4A2511]/65">
          {t.kitchen.noOrders}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {orders.map((o) => {
            const busy = updatingId === o.id;
            return (
              <div
                key={o.id}
                className="rounded-2xl bg-white border-2 border-[#D97706]/40 shadow-sm overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="px-4 py-3 bg-[#5B0E14] text-[#FDF6E7] flex justify-between items-center">
                    <div>
                      <div className="font-black text-xl">{o.order_number}</div>
                      <div className="text-xs text-[#FDE68A] flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {o.display_time} • {getLocalizedPayment(o.order_type, lang)} •{' '}
                        {o.order_source.toUpperCase()}
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-[#F59E0B] text-[#3B1E10] text-xs font-extrabold">
                      {getLocalizedStatus(o.order_status, lang)}
                    </span>
                  </div>

                  <div className="p-4 space-y-2">
                    {o.items.map((item, idx) => (
                      <div
                        key={item.id || idx}
                        className="p-2.5 rounded-xl bg-[#FDF6E7] border border-[#D97706]/25 flex justify-between items-center"
                      >
                        <span className="font-extrabold text-base text-[#3B1E10]">
                          {idx + 1}. {item.item_name}
                        </span>
                        <span className="px-3 py-1 rounded-lg bg-[#5B0E14] text-[#FDE68A] font-black text-lg">
                          × {item.quantity}
                        </span>
                      </div>
                    ))}
                    {o.notes && (
                      <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-xs font-bold text-amber-950">
                        {t.kitchen.instructions}: {o.notes}
                      </div>
                    )}
                  </div>
                </div>

                {o.order_status !== 'Completed' && (
                  <div className="p-3 bg-[#FFFDF8] border-t border-[#4A2511]/10 flex gap-2">
                    {(o.order_status === 'Order Received' || o.order_status === 'Order Accepted') && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setStatus(o.id, 'Preparing')}
                        className="flex-1 py-2.5 rounded-xl bg-amber-600 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Flame className="w-4 h-4" />
                        {t.kitchen.startPreparing}
                      </button>
                    )}
                    {o.order_status === 'Preparing' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          setStatus(
                            o.id,
                            o.order_type === 'Home Delivery' ? 'Out for Delivery' : 'Ready for Pickup'
                          )
                        }
                        className="flex-1 py-2.5 rounded-xl bg-emerald-700 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        {o.order_type === 'Home Delivery' ? (
                          <Truck className="w-4 h-4" />
                        ) : (
                          <Check className="w-4 h-4" />
                        )}
                        {o.order_type === 'Home Delivery'
                          ? t.kitchen.outForDelivery
                          : t.kitchen.markReady}
                      </button>
                    )}
                    {(o.order_status === 'Ready for Pickup' ||
                      o.order_status === 'Out for Delivery') && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setStatus(o.id, 'Completed')}
                        className="flex-1 py-2.5 rounded-xl bg-[#5B0E14] text-[#FDE68A] font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer"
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
