import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Download, Share2, Navigation, Printer, MessageCircle } from 'lucide-react';
import { customerFetch, getCustomerToken } from '../../api/client.js';
import { useSettings } from '../../context/SettingsContext.jsx';
import { useRouter } from '../../context/RouterContext.jsx';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { getLocalizedPayment, getLocalizedStatus } from '../../i18n/translations.js';
import { formatCurrency } from '../../utils/imageCompress.js';
import { downloadCustomerSlipPdf } from '../../utils/pdfClient.js';
import CustomerReceipt from '../../components/receipts/CustomerReceipt.jsx';

export default function OrderConfirmationPage({ orderId }) {
  const { settings } = useSettings();
  const { navigate } = useRouter();
  const { t, lang } = useLanguage();
  const currency = settings.currency_symbol || '₹';

  const [order, setOrder] = useState(null);
  const [waLinks, setWaLinks] = useState({
    whatsappShareText: '',
    ownerWhatsappText: '',
    customerWhatsappUrl: '',
    ownerWhatsappUrl: '',
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!orderId) return;
    let cached = null;
    try {
      const raw = sessionStorage.getItem(`mhj_last_order_${orderId}`);
      if (raw) cached = JSON.parse(raw);
    } catch {
      // ignore
    }

    if (cached?.order) {
      setOrder(cached.order);
      setWaLinks({
        whatsappShareText: cached.whatsappShareText || '',
        ownerWhatsappText: cached.ownerWhatsappText || '',
        customerWhatsappUrl: cached.customerWhatsappUrl || '',
        ownerWhatsappUrl: cached.ownerWhatsappUrl || '',
      });
      setLoading(false);
    }

    customerFetch(`/api/customer/orders/${orderId}`)
      .then((res) => {
        setOrder(res.order);
        setWaLinks({
          whatsappShareText: res.whatsappShareText || '',
          ownerWhatsappText: res.ownerWhatsappText || '',
          customerWhatsappUrl: res.customerWhatsappUrl || '',
          ownerWhatsappUrl: res.ownerWhatsappUrl || '',
        });
        setError('');
      })
      .catch((err) => {
        if (!cached?.order) setError(err.message);
      })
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

  const custDigits = String(order.whatsapp_number || order.customer_phone || '').replace(/\D/g, '');
  const custE164 = custDigits.length === 10 ? `91${custDigits}` : custDigits;
  const ownerDigits = String(settings.owner_whatsapp || '919215211025').replace(/\D/g, '');
  const ownerE164 = ownerDigits.length === 10 ? `91${ownerDigits}` : ownerDigits;

  const fallbackCustText =
    waLinks.whatsappShareText ||
    [
      `Thank you for ordering from ${settings.shop_name}!`,
      `Order Number: ${order.order_number}`,
      `Bill Number: ${order.bill_number}`,
      `Total: ₹${order.grand_total}`,
      `Status: ${order.payment_status}`,
    ].join('\n');

  const fallbackOwnerText =
    waLinks.ownerWhatsappText ||
    [
      `NEW ONLINE ORDER!`,
      `${settings.shop_name}`,
      `Order: ${order.order_number} (${order.bill_number})`,
      `Customer: ${order.customer_name || '-'} (${order.customer_phone || '-'})`,
      `Items: ${(order.items || []).map((i) => `${i.item_name} x ${i.quantity} = ₹${i.line_total}`).join(', ')}`,
      `TOTAL: ₹${order.grand_total}`,
      `Type: ${order.order_type} | Payment: ${order.payment_method} (${order.payment_status})`,
      `Prep Time: ${order.prep_time_minutes || 15} Minutes`,
    ].join('\n');

  const custWaHref =
    waLinks.customerWhatsappUrl ||
    `https://wa.me/${custE164}?text=${encodeURIComponent(fallbackCustText)}`;
  const ownerWaHref =
    waLinks.ownerWhatsappUrl ||
    `https://wa.me/${ownerE164}?text=${encodeURIComponent(fallbackOwnerText)}`;

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 animate-fade-up">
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

        <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Details + WhatsApp Slips */}
          <div className="lg:col-span-7 space-y-4">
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

            {/* Direct WhatsApp Slips to Customer & Owner Mobile Numbers */}
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2.5">
              <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-900">
                WhatsApp Slips (Customer & Owner Mobile Numbers)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <a
                  href={ownerWaHref}
                  target="_blank"
                  rel="noreferrer"
                  className="py-3 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 text-center"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span>Send Order Slip to Owner (+91 9215211025)</span>
                </a>
                <a
                  href={custWaHref}
                  target="_blank"
                  rel="noreferrer"
                  className="py-3 px-4 rounded-xl bg-[#5B0E14] hover:bg-[#43090E] text-[#FDE68A] font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 text-center"
                >
                  <Share2 className="w-4 h-4 shrink-0" />
                  <span>Send Bill to My WhatsApp</span>
                </a>
              </div>
              <p className="text-[11px] text-emerald-900/80">
                {settings.whatsapp_configured
                  ? 'Automatic Meta WhatsApp API is active; you can also use the buttons above to resend manually.'
                  : 'Automatic Meta WhatsApp Cloud API is not configured yet — tap the buttons above to deliver the complete order slip & bill directly via WhatsApp.'}
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1">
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
              <button
                type="button"
                onClick={() => window.print()}
                className="py-3 px-4 rounded-xl bg-white border border-[#4A2511]/20 text-[#3B1E10] font-bold text-xs sm:text-sm flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Print
              </button>
            </div>

            <div className="text-xs text-[#4A2511]/70">
              Total Amount: <strong>{formatCurrency(order.grand_total, currency)}</strong> •{' '}
              {getLocalizedPayment(order.payment_method, lang)} ({getLocalizedPayment(order.payment_status, lang)})
            </div>
          </div>

          {/* Right: Customer Slip Preview */}
          <div className="lg:col-span-5">
            <div className="text-center text-xs font-extrabold uppercase tracking-wider text-[#5B0E14] mb-2">
              Customer Bill Slip
            </div>
            <CustomerReceipt order={order} settings={settings} />
          </div>
        </div>
      </div>
    </div>
  );
}
