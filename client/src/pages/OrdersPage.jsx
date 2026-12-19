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
  Calendar,
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { usePrint } from '../context/PrintContext.jsx';
import { getLocalizedPayment, getLocalizedStatus } from '../i18n/translations.js';
import { formatCurrency } from '../utils/imageCompress.js';
import ConfirmModal from '../components/ConfirmModal.jsx';
import PrintModal from '../components/receipts/PrintModal.jsx';

const STATUS_BADGE = {
  'New Order': 'bg-red-100 text-red-800 border-red-200',
  Preparing: 'bg-amber-100 text-amber-900 border-amber-300',
  Ready: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  Completed: 'bg-stone-200 text-stone-800 border-stone-300',
  Cancelled: 'bg-rose-100 text-rose-900 border-rose-300',
};

export default function OrdersPage() {
  const { t, lang } = useLanguage();
  const { settings } = useSettings();
  const { triggerPrint } = usePrint();
  const currency = settings.currency_symbol || '₹';

  const [orders, setOrders] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [selectedOrder, setSelectedOrder] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const loadOrders = useCallback(async () => {
    try {
      setError('');
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (dateFilter) params.set('date', dateFilter);
      if (paymentFilter !== 'all') params.set('paymentMethod', paymentFilter);
      if (statusFilter !== 'all') params.set('kitchenStatus', statusFilter);
      params.set('limit', '200');

      const res = await apiFetch(`/api/orders?${params.toString()}`);
      setOrders(res.orders || []);
      setTotal(res.total || 0);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [search, dateFilter, paymentFilter, statusFilter]);

  useEffect(() => {
    const timer = setTimeout(loadOrders, 150);
    return () => clearTimeout(timer);
  }, [loadOrders]);

  const markPaid = async (order) => {
    try {
      await apiFetch(`/api/orders/${order.id}/payment`, {
        method: 'PATCH',
        body: JSON.stringify({ payment_status: 'Paid' }),
      });
      await loadOrders();
    } catch (err) {
      setError(err.message);
    }
  };

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await apiFetch(`/api/orders/${cancelTarget.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason }),
      });
      setCancelTarget(null);
      setCancelReason('');
      await loadOrders();
    } catch (err) {
      setError(err.message);
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-4 animate-fade-up">
      {/* Header & Filters */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#4A2511]/15 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-xl text-[#5B0E14]">{t.orders.title}</h2>
            <p className="text-xs sm:text-sm text-[#4A2511]/70">
              {t.orders.subtitle} ({total})
            </p>
          </div>
          <button
            type="button"
            onClick={loadOrders}
            className="px-3.5 py-2 rounded-xl bg-[#FDF6E7] hover:bg-[#F6E9CE] border border-[#4A2511]/20 text-xs font-bold flex items-center gap-1.5 cursor-pointer min-h-[40px]"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            {t.common.refresh}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
          <div className="lg:col-span-5 relative">
            <Search className="w-4 h-4 text-[#4A2511]/50 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.orders.searchPlaceholder}
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm focus:outline-none focus:ring-2 focus:ring-[#D97706]"
            />
          </div>

          <div className="lg:col-span-3 relative">
            <Calendar className="w-4 h-4 text-[#4A2511]/50 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm focus:outline-none focus:ring-2 focus:ring-[#D97706]"
            />
          </div>

          <div className="lg:col-span-2">
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#D97706]"
            >
              <option value="all">{t.orders.allPayments}</option>
              <option value="Cash">{getLocalizedPayment('Cash', lang)}</option>
              <option value="UPI">{getLocalizedPayment('UPI', lang)}</option>
              <option value="Card">{getLocalizedPayment('Card', lang)}</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#D97706]"
            >
              <option value="all">{t.orders.allStatuses}</option>
              {['New Order', 'Preparing', 'Ready', 'Completed', 'Cancelled'].map((st) => (
                <option key={st} value={st}>
                  {getLocalizedStatus(st, lang)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-semibold">
          {error}
        </div>
      )}

      {/* Orders List */}
      {orders.length === 0 ? (
        <div className="bg-white rounded-2xl p-10 text-center border border-[#4A2511]/15 text-sm text-[#4A2511]/60">
          {t.common.noData}
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => {
            const isCancelled = order.kitchen_status === 'Cancelled';
            return (
              <div
                key={order.id}
                className={`rounded-2xl bg-white border p-4 shadow-xs transition-all ${
                  isCancelled ? 'border-rose-200 bg-rose-50/30' : 'border-[#4A2511]/15'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  {/* Left Summary */}
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-base text-[#5B0E14]">
                        {order.order_number}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-[#F6E9CE] text-[#4A2511] text-xs font-bold">
                        {order.bill_number}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                          STATUS_BADGE[order.kitchen_status] || STATUS_BADGE['New Order']
                        }`}
                      >
                        {getLocalizedStatus(order.kitchen_status, lang)}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-stone-100 text-stone-700 text-xs font-semibold">
                        {getLocalizedPayment(order.order_type, lang)}
                      </span>
                    </div>

                    <div className="text-xs sm:text-sm text-[#3B1E10] font-medium">
                      {(order.items || [])
                        .map((i) => `${i.item_name} × ${i.quantity}`)
                        .join(', ')}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#4A2511]/65">
                      <span>
                        {order.display_date} • {order.display_time}
                      </span>
                      {order.customer_name && <span>Customer: {order.customer_name}</span>}
                      {order.customer_phone && <span>Ph: {order.customer_phone}</span>}
                      {order.notes && <span className="italic text-amber-800">Note: {order.notes}</span>}
                    </div>
                  </div>

                  {/* Right Financial & Actions */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-2 lg:pt-0 border-t lg:border-t-0 border-[#4A2511]/10">
                    <div className="sm:text-right mr-2">
                      <div
                        className={`font-extrabold text-lg ${
                          isCancelled ? 'line-through text-rose-700' : 'text-[#5B0E14]'
                        }`}
                      >
                        {formatCurrency(order.grand_total, currency)}
                      </div>
                      <div className="text-xs font-bold">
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

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedOrder(order)}
                        className="px-3 py-2 rounded-xl bg-[#FDF6E7] hover:bg-[#F6E9CE] border border-[#4A2511]/20 text-xs font-bold flex items-center gap-1 cursor-pointer min-h-[38px]"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#5B0E14]" />
                        {t.common.viewDetails}
                      </button>

                      <button
                        type="button"
                        onClick={() => triggerPrint(order, 'customer')}
                        className="px-2.5 py-2 rounded-xl bg-white hover:bg-[#FDF6E7] border border-[#4A2511]/20 text-xs font-bold flex items-center gap-1 cursor-pointer min-h-[38px]"
                        title={t.orders.reprintCustomer}
                      >
                        <Receipt className="w-3.5 h-3.5 text-[#5B0E14]" />
                        <span className="hidden sm:inline">{t.orders.reprintCustomer}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => triggerPrint(order, 'kitchen')}
                        className="px-2.5 py-2 rounded-xl bg-white hover:bg-[#FDF6E7] border border-[#4A2511]/20 text-xs font-bold flex items-center gap-1 cursor-pointer min-h-[38px]"
                        title={t.orders.reprintKitchen}
                      >
                        <ChefHat className="w-3.5 h-3.5 text-[#D97706]" />
                        <span className="hidden sm:inline">{t.orders.reprintKitchen}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => triggerPrint(order, 'both')}
                        className="px-3 py-2 rounded-xl bg-[#5B0E14] hover:bg-[#43090E] text-[#FDE68A] text-xs font-bold flex items-center gap-1 cursor-pointer min-h-[38px]"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        {t.orders.reprintBoth}
                      </button>

                      {!isCancelled && order.payment_status === 'Unpaid' && (
                        <button
                          type="button"
                          onClick={() => markPaid(order)}
                          className="px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer min-h-[38px]"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {t.orders.markPaid}
                        </button>
                      )}

                      {!isCancelled && (
                        <button
                          type="button"
                          onClick={() => setCancelTarget(order)}
                          className="px-2.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold flex items-center gap-1 cursor-pointer min-h-[38px]"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">{t.orders.cancelOrder}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Details + Dual Receipt Modal */}
      {selectedOrder && (
        <PrintModal order={selectedOrder} onClose={() => setSelectedOrder(null)} />
      )}

      {/* Cancel Confirmation Modal */}
      <ConfirmModal
        open={Boolean(cancelTarget)}
        title={t.orders.confirmCancelTitle}
        message={`${t.orders.confirmCancelMsg} (${cancelTarget?.order_number} / ${cancelTarget?.bill_number})`}
        confirmLabel={t.orders.cancelOrder}
        cancelLabel={t.common.back}
        loading={cancelling}
        onCancel={() => {
          setCancelTarget(null);
          setCancelReason('');
        }}
        onConfirm={confirmCancel}
      >
        <div>
          <label className="block text-xs font-bold text-[#4A2511] mb-1">
            {t.orders.cancelReason}
          </label>
          <input
            type="text"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-white border border-[#4A2511]/20 text-sm"
          />
        </div>
      </ConfirmModal>
    </div>
  );
}
