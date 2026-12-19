import { useCallback, useEffect, useState } from 'react';
import { Clock, CheckCircle2, Download, Share2, XCircle, RefreshCw } from 'lucide-react';
import { customerFetch, getCustomerToken } from '../../api/client.js';
import { useCustomerAuth } from '../../context/CustomerAuthContext.jsx';
import { useSettings } from '../../context/SettingsContext.jsx';
import { useSync } from '../../offline/SyncContext.jsx';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { getLocalizedPayment, getLocalizedStatus } from '../../i18n/translations.js';
import { formatCurrency } from '../../utils/imageCompress.js';
import { downloadCustomerSlipPdf } from '../../utils/pdfClient.js';
import CustomerAuthPanel from '../../components/CustomerAuthPanel.jsx';

const STEPS_TAKEAWAY = ['Order Received', 'Order Accepted', 'Preparing', 'Ready for Pickup', 'Completed'];
const STEPS_DELIVERY = ['Order Received', 'Order Accepted', 'Preparing', 'Out for Delivery', 'Completed'];

export default function OrderTrackingPage({ orderId }) {
  const { customer } = useCustomerAuth();
  const { settings } = useSettings();
  const { socket } = useSync();
  const { t, lang } = useLanguage();
  const currency = settings.currency_symbol || '₹';

  const [orders, setOrders] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadOrders = useCallback(async () => {
    if (!customer) return;
    try {
      const res = await customerFetch('/api/customer/orders');
      const list = res.orders || [];
      setOrders(list);
      if (orderId) {
        const match = list.find((o) => Number(o.id) === Number(orderId));
        setSelected(match || list[0] || null);
      } else {
        setSelected((prev) =>
          prev ? list.find((o) => o.id === prev.id) || list[0] || null : list[0] || null
        );
      }
    } finally {
      setLoading(false);
    }
  }, [customer, orderId]);

  useEffect(() => {
    loadOrders();
    const timer = setInterval(loadOrders, 6000);
    return () => clearInterval(timer);
  }, [loadOrders]);

  useEffect(() => {
    if (!socket) return;
    const onUpdate = () => loadOrders();
    socket.on('customer:order_updated', onUpdate);
    return () => socket.off('customer:order_updated', onUpdate);
  }, [socket, loadOrders]);

  if (!customer) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-8">
        <CustomerAuthPanel titleOverride="Sign In to Track Your Orders" />
      </div>
    );
  }

  const downloadPdf = async (order) => {
    try {
      const res = await fetch(`/api/customer/orders/${order.id}/receipt.pdf`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${getCustomerToken()}` },
      });
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${order.bill_number}-${order.order_number}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      downloadCustomerSlipPdf(order, settings);
    }
  };

  const steps = selected?.order_type === 'Home Delivery' ? STEPS_DELIVERY : STEPS_TAKEAWAY;
  const activeStepIdx = selected ? steps.indexOf(selected.order_status) : -1;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-5 animate-fade-up">
      <div className="flex items-center justify-between">
        <h1 className="font-display font-extrabold text-2xl text-[#5B0E14]">
          {t.storeNav.trackOrder}
        </h1>
        <button
          type="button"
          onClick={loadOrders}
          className="px-3.5 py-2 rounded-xl bg-white border border-[#4A2511]/20 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          {t.common.refresh}
        </button>
      </div>

      {!orders.length ? (
        <div className="bg-white rounded-2xl p-10 text-center border border-[#4A2511]/15 text-sm text-[#4A2511]/65">
          You have not placed any online orders yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-4 space-y-2">
            {orders.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => setSelected(o)}
                className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer ${
                  selected?.id === o.id
                    ? 'bg-[#5B0E14] text-[#FDF6E7] border-[#F59E0B]'
                    : 'bg-white border-[#4A2511]/15 hover:bg-[#FFFDF8]'
                }`}
              >
                <div className="flex justify-between items-center">
                  <span className="font-extrabold text-sm">{o.order_number}</span>
                  <span className="text-xs font-bold">
                    {formatCurrency(o.grand_total, currency)}
                  </span>
                </div>
                <div className="text-[11px] opacity-80 mt-1">
                  {o.display_date} • {o.display_time}
                </div>
                <div className="text-xs font-bold mt-1 text-[#F59E0B]">
                  {getLocalizedStatus(o.order_status, lang)}
                </div>
              </button>
            ))}
          </div>

          {selected && (
            <div className="lg:col-span-8 bg-white rounded-2xl p-5 sm:p-6 border border-[#D97706]/30 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#4A2511]/10">
                <div>
                  <h2 className="font-extrabold text-xl text-[#5B0E14]">
                    {selected.order_number} • {selected.bill_number}
                  </h2>
                  <p className="text-xs text-[#4A2511]/70">
                    {selected.display_date} • {selected.display_time} •{' '}
                    {getLocalizedPayment(selected.order_type, lang)}
                  </p>
                </div>
                <div className="text-right">
                  <div className="font-extrabold text-lg text-[#5B0E14]">
                    {formatCurrency(selected.grand_total, currency)}
                  </div>
                  <div className="text-xs font-bold">
                    {getLocalizedPayment(selected.payment_method, lang)} •{' '}
                    {getLocalizedPayment(selected.payment_status, lang)}
                  </div>
                </div>
              </div>

              {['Rejected', 'Cancelled'].includes(selected.order_status) ? (
                <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 space-y-1">
                  <div className="font-extrabold flex items-center gap-2">
                    <XCircle className="w-5 h-5" />
                    {getLocalizedStatus(selected.order_status, lang)}
                  </div>
                  {selected.rejection_reason && (
                    <div className="text-xs">Reason: {selected.rejection_reason}</div>
                  )}
                  {selected.refund_status && (
                    <div className="text-xs font-bold">Refund Status: {selected.refund_status}</div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center gap-2.5 text-sm font-bold text-[#3B1E10]">
                    <Clock className="w-4 h-4 text-[#5B0E14]" />
                    <span>
                      {t.customer.estPrepTime}: {selected.prep_time_minutes} Mins
                      {selected.estimated_ready_at &&
                        ` (Ready around ${new Date(selected.estimated_ready_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })})`}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                    {steps.map((st, idx) => {
                      const done = activeStepIdx >= idx;
                      return (
                        <div
                          key={st}
                          className={`p-2.5 rounded-xl border text-center text-[11px] font-bold flex sm:flex-col items-center justify-center gap-1.5 ${
                            done
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                              : 'bg-stone-50 border-stone-200 text-stone-400'
                          }`}
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>{getLocalizedStatus(st, lang)}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-1.5 border-t border-[#4A2511]/10 pt-3 text-sm">
                {selected.items.map((i) => (
                  <div key={i.id} className="flex justify-between">
                    <span>
                      {i.item_name} × {i.quantity}
                    </span>
                    <span className="font-bold">{formatCurrency(i.line_total, currency)}</span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => downloadPdf(selected)}
                  className="px-4 py-2.5 rounded-xl bg-[#5B0E14] text-[#FDE68A] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  {t.customer.downloadPdf}
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(
                    `Famous Haryana's Mashhoor Jalebi\nOrder: ${selected.order_number} (${selected.bill_number})\nTotal: Rs.${selected.grand_total}\nStatus: ${selected.order_status}`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-4 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Share2 className="w-4 h-4" />
                  {t.customer.shareWhatsapp}
                </a>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
