import { useCallback, useEffect, useState } from 'react';
import {
  Search,
  Printer,
  Receipt,
  ChefHat,
  Eye,
  XCircle,
  CheckCircle2,
  RefreshCw,
  Clock,
  Share2,
  Send,
  ThumbsUp,
  Ban,
} from 'lucide-react';
import { staffFetch } from '../../api/client.js';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { useSettings } from '../../context/SettingsContext.jsx';
import { usePrint } from '../../context/PrintContext.jsx';
import { useSync } from '../../offline/SyncContext.jsx';
import { listOfflineOrders } from '../../offline/idb.js';
import { getLocalizedPayment, getLocalizedStatus } from '../../i18n/translations.js';
import { formatCurrency } from '../../utils/imageCompress.js';
import ConfirmModal from '../../components/ConfirmModal.jsx';
import PrintModal from '../../components/receipts/PrintModal.jsx';

const STATUS_BADGE = {
  'Order Received': 'bg-red-100 text-red-800 border-red-200',
  'Order Accepted': 'bg-orange-100 text-orange-900 border-orange-300',
  Preparing: 'bg-amber-100 text-amber-900 border-amber-300',
  'Ready for Pickup': 'bg-emerald-100 text-emerald-800 border-emerald-300',
  'Out for Delivery': 'bg-sky-100 text-sky-900 border-sky-300',
  Completed: 'bg-stone-200 text-stone-800 border-stone-300',
  Rejected: 'bg-rose-100 text-rose-900 border-rose-300',
  Cancelled: 'bg-rose-100 text-rose-900 border-rose-300',
};

export default function StaffOrdersPage() {
  const { t, lang } = useLanguage();
  const { settings } = useSettings();
  const { triggerPrint, showNotice } = usePrint();
  const { socket, online } = useSync();
  const currency = settings.currency_symbol || '₹';

  const [orders, setOrders] = useState([]);
  const [offlineQueued, setOfflineQueued] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [selectedOrder, setSelectedOrder] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [actionReason, setActionReason] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const loadOrders = useCallback(async () => {
    try {
      setError('');
      const queued = await listOfflineOrders();
      setOfflineQueued(queued);
      if (!online) {
        setLoading(false);
        return;
      }
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (sourceFilter !== 'all') params.set('source', sourceFilter);
      if (statusFilter !== 'all') params.set('orderStatus', statusFilter);
      const res = await staffFetch(`/api/staff/orders?${params.toString()}`);
      setOrders(res.orders || []);
      setTotal(res.total || 0);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [online, search, sourceFilter, statusFilter]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    if (!socket) return;
    const onChange = () => loadOrders();
    socket.on('staff:order_created', onChange);
    socket.on('staff:order_updated', onChange);
    return () => {
      socket.off('staff:order_created', onChange);
      socket.off('staff:order_updated', onChange);
    };
  }, [socket, loadOrders]);

  const acceptOrder = async (order, prepMins) => {
    try {
      await staffFetch(`/api/staff/orders/${order.id}/accept`, {
        method: 'POST',
        body: JSON.stringify({ prep_time_minutes: prepMins }),
      });
      await loadOrders();
    } catch (err) {
      setError(err.message);
    }
  };

  const updateOrderStatus = async (order, status, prep_time_minutes) => {
    try {
      await staffFetch(`/api/staff/orders/${order.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...(status ? { status } : {}),
          ...(prep_time_minutes ? { prep_time_minutes } : {}),
        }),
      });
      await loadOrders();
    } catch (err) {
      setError(err.message);
    }
  };

  const markPaid = async (order) => {
    try {
      await staffFetch(`/api/staff/orders/${order.id}/payment`, {
        method: 'PATCH',
        body: JSON.stringify({ payment_status: 'Paid' }),
      });
      await loadOrders();
    } catch (err) {
      setError(err.message);
    }
  };

  const resendWhatsApp = async (order) => {
    try {
      await staffFetch(`/api/staff/orders/${order.id}/resend-whatsapp`, { method: 'POST' });
      showNotice(`Checked/dispatched WhatsApp notifications for ${order.order_number}`);
      await loadOrders();
    } catch (err) {
      setError(err.message);
    }
  };

  const confirmRejectOrCancel = async () => {
    setBusyAction(true);
    try {
      if (rejectTarget) {
        await staffFetch(`/api/staff/orders/${rejectTarget.id}/reject`, {
          method: 'POST',
          body: JSON.stringify({ reason: actionReason || 'Unable to fulfill at this moment' }),
        });
        setRejectTarget(null);
      } else if (cancelTarget) {
        await staffFetch(`/api/staff/orders/${cancelTarget.id}/cancel`, {
          method: 'POST',
          body: JSON.stringify({ reason: actionReason }),
        });
        setCancelTarget(null);
      }
      setActionReason('');
      await loadOrders();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="space-y-4 animate-fade-up">
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#4A2511]/15 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-xl text-[#5B0E14]">{t.orders.title}</h2>
            <p className="text-xs sm:text-sm text-[#4A2511]/70">
              {t.orders.subtitle} ({total} cloud • {offlineQueued.length} offline queued)
            </p>
          </div>
          <button
            type="button"
            onClick={loadOrders}
            className="px-3.5 py-2 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            {t.common.refresh}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-[#4A2511]/50 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.orders.searchPlaceholder}
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
            />
          </div>
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="px-3 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm font-semibold"
          >
            <option value="all">All Sources (Online + Counter)</option>
            <option value="online">Online Website Orders</option>
            <option value="counter">Counter POS Orders</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm font-semibold"
          >
            <option value="all">{t.orders.allStatuses}</option>
            {[
              'Order Received',
              'Order Accepted',
              'Preparing',
              'Ready for Pickup',
              'Out for Delivery',
              'Completed',
              'Rejected',
              'Cancelled',
            ].map((st) => (
              <option key={st} value={st}>
                {getLocalizedStatus(st, lang)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-semibold">
          {error}
        </div>
      )}

      {/* Offline Pending Sync Queue */}
      {offlineQueued.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-extrabold uppercase tracking-wider text-amber-900">
            Pending Offline Counter Queue ({offlineQueued.length})
          </div>
          {offlineQueued.map((q) => (
            <div
              key={q.client_request_id}
              className="rounded-2xl bg-amber-50 border-2 border-amber-300 p-4 flex flex-wrap justify-between items-center gap-3"
            >
              <div>
                <div className="font-extrabold text-sm text-[#5B0E14]">
                  {q.order_number} • {q.bill_number}
                  <span className="ml-2 px-2 py-0.5 rounded bg-amber-200 text-amber-950 text-[10px] uppercase">
                    {q.sync_status === 'conflict' ? `Conflict: ${q.sync_error}` : 'Pending Sync'}
                  </span>
                </div>
                <div className="text-xs text-[#4A2511]/80 mt-0.5">
                  {q.items.map((i) => `${i.item_name} × ${i.quantity}`).join(', ')}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-base text-[#5B0E14]">
                  {formatCurrency(q.grand_total, currency)}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedOrder(q)}
                  className="px-3 py-2 rounded-xl bg-[#5B0E14] text-[#FDE68A] text-xs font-bold cursor-pointer"
                >
                  Preview / Print
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Cloud Orders */}
      <div className="space-y-3">
        {orders.map((order) => {
          const isClosed = ['Cancelled', 'Rejected'].includes(order.order_status);
          const ownerNotif = (order.notifications || []).find((n) => n.recipient_type === 'owner');
          const custNotif = (order.notifications || []).find((n) => n.recipient_type === 'customer');
          const custWaText = `Famous Haryana's Mashhoor Jalebi\nOrder: ${order.order_number} (${order.bill_number})\nTotal: Rs.${order.grand_total}\nStatus: ${order.order_status}`;

          return (
            <div
              key={order.id}
              className={`rounded-2xl bg-white border p-4 shadow-xs space-y-3 ${
                isClosed ? 'border-rose-200 bg-rose-50/30' : 'border-[#4A2511]/15'
              }`}
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-base text-[#5B0E14]">
                      {order.order_number}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#F6E9CE] text-xs font-bold">
                      {order.bill_number}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-extrabold uppercase ${
                        order.order_source === 'online'
                          ? 'bg-sky-100 text-sky-900'
                          : 'bg-stone-100 text-stone-700'
                      }`}
                    >
                      {order.order_source}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                        STATUS_BADGE[order.order_status] || STATUS_BADGE['Order Received']
                      }`}
                    >
                      {getLocalizedStatus(order.order_status, lang)}
                    </span>
                    <span className="text-xs font-semibold text-[#4A2511]/70">
                      {getLocalizedPayment(order.order_type, lang)}
                    </span>
                  </div>

                  <div className="text-xs sm:text-sm font-medium text-[#3B1E10]">
                    {(order.items || []).map((i) => `${i.item_name} × ${i.quantity}`).join(', ')}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#4A2511]/65">
                    <span>
                      {order.display_date} • {order.display_time}
                    </span>
                    {order.customer_name && <span>Customer: {order.customer_name}</span>}
                    {order.customer_phone && <span>Ph: {order.customer_phone}</span>}
                    {order.delivery_address && <span>Addr: {order.delivery_address}</span>}
                    {order.notes && <span className="italic text-amber-800">Note: {order.notes}</span>}
                  </div>

                  {order.order_source === 'online' && (
                    <div className="flex flex-wrap items-center gap-3 text-[11px] pt-1">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Clock className="w-3.5 h-3.5 text-[#5B0E14]" />
                        Prep:
                        <select
                          value={order.prep_time_minutes || 15}
                          disabled={isClosed}
                          onChange={(e) => updateOrderStatus(order, null, Number(e.target.value))}
                          className="ml-1 px-1.5 py-0.5 rounded bg-[#FDF6E7] border border-[#4A2511]/20 font-bold"
                        >
                          {[10, 15, 20, 25, 30, 45, 60].map((m) => (
                            <option key={m} value={m}>
                              {m}m
                            </option>
                          ))}
                        </select>
                      </span>
                      {ownerNotif && (
                        <span className="text-[#4A2511]/75">
                          Owner Alert: <strong>{ownerNotif.status}</strong>
                        </span>
                      )}
                      {custNotif && (
                        <span className="text-[#4A2511]/75">
                          Customer WA: <strong>{custNotif.status}</strong>
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <div className="sm:text-right mr-2">
                    <div
                      className={`font-extrabold text-lg ${
                        isClosed ? 'line-through text-rose-700' : 'text-[#5B0E14]'
                      }`}
                    >
                      {formatCurrency(order.grand_total, currency)}
                    </div>
                    <div className="text-xs font-bold">
                      {getLocalizedPayment(order.payment_method, lang)} •{' '}
                      <span
                        className={
                          order.payment_status === 'Paid'
                            ? 'text-emerald-700'
                            : order.payment_status === 'Refunded'
                              ? 'text-sky-700'
                              : 'text-amber-700'
                        }
                      >
                        {getLocalizedPayment(order.payment_status, lang)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {!isClosed && order.order_status === 'Order Received' && (
                      <>
                        <button
                          type="button"
                          onClick={() => acceptOrder(order, order.prep_time_minutes || 15)}
                          className="px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => setRejectTarget(order)}
                          className="px-3 py-2 rounded-xl bg-rose-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          Reject
                        </button>
                      </>
                    )}

                    {!isClosed && order.order_status === 'Order Accepted' && (
                      <button
                        type="button"
                        onClick={() => updateOrderStatus(order, 'Preparing')}
                        className="px-3 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold cursor-pointer"
                      >
                        Start Preparing
                      </button>
                    )}

                    {!isClosed && order.order_status === 'Preparing' && (
                      <button
                        type="button"
                        onClick={() =>
                          updateOrderStatus(
                            order,
                            order.order_type === 'Home Delivery' ? 'Out for Delivery' : 'Ready for Pickup'
                          )
                        }
                        className="px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                      >
                        {order.order_type === 'Home Delivery' ? 'Out for Delivery' : 'Mark Ready'}
                      </button>
                    )}

                    {!isClosed &&
                      ['Ready for Pickup', 'Out for Delivery'].includes(order.order_status) && (
                        <button
                          type="button"
                          onClick={() => updateOrderStatus(order, 'Completed')}
                          className="px-3 py-2 rounded-xl bg-[#5B0E14] text-[#FDE68A] text-xs font-bold cursor-pointer"
                        >
                          Complete
                        </button>
                      )}

                    <button
                      type="button"
                      onClick={() => setSelectedOrder(order)}
                      className="px-2.5 py-2 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Slips
                    </button>

                    <button
                      type="button"
                      onClick={() => triggerPrint(order, 'customer')}
                      className="p-2 rounded-xl bg-white border border-[#4A2511]/20 text-[#5B0E14] cursor-pointer"
                      title={t.orders.reprintCustomer}
                    >
                      <Receipt className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => triggerPrint(order, 'kitchen')}
                      className="p-2 rounded-xl bg-white border border-[#4A2511]/20 text-[#D97706] cursor-pointer"
                      title={t.orders.reprintKitchen}
                    >
                      <ChefHat className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => triggerPrint(order, 'both')}
                      className="px-2.5 py-2 rounded-xl bg-[#5B0E14] text-[#FDE68A] text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Both
                    </button>

                    {order.customer_phone && (
                      <>
                        <a
                          href={`https://wa.me/${order.whatsapp_number || order.customer_phone}?text=${encodeURIComponent(
                            custWaText
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="p-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200"
                          title="Manual WhatsApp Share"
                        >
                          <Share2 className="w-4 h-4" />
                        </a>
                        <button
                          type="button"
                          onClick={() => resendWhatsApp(order)}
                          className="p-2 rounded-xl bg-sky-50 text-sky-700 border border-sky-200 cursor-pointer"
                          title="Send via Meta WhatsApp API"
                        >
                          <Send className="w-4 h-4" />
                        </button>
                      </>
                    )}

                    {!isClosed && order.payment_status === 'Unpaid' && (
                      <button
                        type="button"
                        onClick={() => markPaid(order)}
                        className="px-2.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Paid
                      </button>
                    )}

                    {!isClosed && (
                      <button
                        type="button"
                        onClick={() => setCancelTarget(order)}
                        className="p-2 rounded-xl bg-red-50 text-red-700 border border-red-200 cursor-pointer"
                        title={t.orders.cancelOrder}
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {selectedOrder && (
        <PrintModal order={selectedOrder} onClose={() => setSelectedOrder(null)} />
      )}

      <ConfirmModal
        open={Boolean(cancelTarget || rejectTarget)}
        title={rejectTarget ? t.orders.rejectOrder : t.orders.confirmCancelTitle}
        message={
          rejectTarget
            ? `Reject ${rejectTarget.order_number}? If paid via Razorpay, an automatic refund will be initiated.`
            : `${t.orders.confirmCancelMsg} (${cancelTarget?.order_number})`
        }
        confirmLabel={rejectTarget ? t.orders.rejectOrder : t.orders.cancelOrder}
        cancelLabel={t.common.back}
        loading={busyAction}
        onCancel={() => {
          setCancelTarget(null);
          setRejectTarget(null);
          setActionReason('');
        }}
        onConfirm={confirmRejectOrCancel}
      >
        <input
          type="text"
          placeholder="Reason (optional)"
          value={actionReason}
          onChange={(e) => setActionReason(e.target.value)}
          className="w-full px-3 py-2 rounded-xl bg-white border border-[#4A2511]/20 text-sm"
        />
      </ConfirmModal>
    </div>
  );
}
