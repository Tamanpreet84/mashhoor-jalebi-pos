import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Download, Share2, Navigation } from 'lucide-react';
import { customerFetch, getCustomerToken } from '../../api/client.js';
import { useSettings } from '../../context/SettingsContext.jsx';
import { useRouter } from '../../context/RouterContext.jsx';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { getLocalizedPayment, getLocalizedStatus } from '../../i18n/translations.js';
import { formatCurrency } from '../../utils/imageCompress.js';
import { downloadCustomerSlipPdf } from '../../utils/pdfClient.js';

export default function OrderConfirmationPage({ orderId }) {
  const { settings } = useSettings();
  const { navigate } = useRouter();
  const { t, lang } = useLanguage();
  const currency = settings.currency_symbol || '₹';

  const [order, setOrder] = useState(null);
  const [waText, setWaText] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!orderId) return;
    customerFetch(`/api/customer/orders/${orderId}`)
      .then((res) => {
        setOrder(res.order);
        setWaText(res.whatsappShareText || '');
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [orderId]);

  const downloadServerPdf = async () => {
    try {
      const res = await fetch(`/api/customer/orders/${order.id}/receipt.pdf`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${getCustomerToken()}` },
      });
      if (!res.ok) throw new Error('Server PDF download failed');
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

  if (loading) return <div className="p-12 text-center text-sm">{t.common.loading}</div>;
  if (error || !order) {
    return (
      <div className="max-w-xl mx-auto p-8 text-center text-sm text-red-700">
        {error || 'Order not found.'}
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-8 animate-fade-up">
      <div className="bg-white rounded-3xl border border-[#D97706]/35 shadow-xl overflow-hidden">
        <div className="bg-gradient-to-r from-[#5B0E14] to-[#7A141C] text-[#FDF6E7] p-6 text-center space-y-2">
          <CheckCircle2 className="w-12 h-12 text-[#F59E0B] mx-auto" />
          <h1 className="font-display font-extrabold text-xl sm:text-2xl text-[#FDE68A]">
            {t.customer.orderSuccessTitle}
          </h1>
          <p className="text-xs sm:text-sm text-[#FDF6E7]/85">
            Thank you for ordering from {settings.shop_name}.
          </p>
        </div>

        <div className="p-6 space-y-5">
          <div className="grid grid-cols-2 gap-3 p-4 rounded-2xl bg-[#FDF6E7] border border-[#D97706]/25 text-sm">
            <div>
              <div className="text-xs text-[#4A2511]/70">Order Number</div>
              <div className="font-extrabold text-lg text-[#5B0E14]">{order.order_number}</div>
            </div>
            <div>
              <div className="text-xs text-[#4A2511]/70">Bill Number</div>
              <div className="font-extrabold text-lg text-[#3B1E10]">{order.bill_number}</div>
            </div>
            <div>
              <div className="text-xs text-[#4A2511]/70">Date & Time</div>
              <div className="font-bold">
                {order.display_date} • {order.display_time}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#4A2511]/70">Order Type</div>
              <div className="font-bold">{getLocalizedPayment(order.order_type, lang)}</div>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 flex items-center gap-3">
            <Clock className="w-6 h-6 text-[#5B0E14] shrink-0" />
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-amber-800">
                {t.customer.estPrepTime}
              </div>
              <div className="font-extrabold text-base text-[#3B1E10]">
                {order.prep_time_minutes} Minutes ({getLocalizedStatus(order.order_status, lang)})
              </div>
            </div>
          </div>

          <div className="space-y-2 border-t border-[#4A2511]/10 pt-4">
            {order.items.map((item) => (
              <div key={item.id} className="flex justify-between text-sm">
                <span>
                  {item.item_name} × {item.quantity}
                </span>
                <span className="font-bold">{formatCurrency(item.line_total, currency)}</span>
              </div>
            ))}
            <div className="flex justify-between font-extrabold text-base text-[#5B0E14] pt-2 border-t border-[#4A2511]/10">
              <span>{t.common.grandTotal}</span>
              <span>{formatCurrency(order.grand_total, currency)}</span>
            </div>
            <div className="flex justify-between text-xs font-bold text-[#4A2511]/75">
              <span>Payment: {getLocalizedPayment(order.payment_method, lang)}</span>
              <span>Status: {getLocalizedPayment(order.payment_status, lang)}</span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => navigate(`/track/${order.id}`)}
              className="flex-1 py-3 px-4 rounded-xl bg-[#5B0E14] text-[#FDE68A] font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Navigation className="w-4 h-4" />
              {t.customer.trackMyOrder}
            </button>
            <button
              type="button"
              onClick={downloadServerPdf}
              className="py-3 px-4 rounded-xl bg-[#F6E9CE] text-[#3B1E10] font-bold text-xs sm:text-sm flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {t.customer.downloadPdf}
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(waText)}`}
              target="_blank"
              rel="noreferrer"
              className="py-3 px-4 rounded-xl bg-emerald-700 text-white font-bold text-xs sm:text-sm flex items-center gap-1.5"
            >
              <Share2 className="w-4 h-4" />
              {t.customer.shareWhatsapp}
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
