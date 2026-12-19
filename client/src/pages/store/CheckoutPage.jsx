import { useEffect, useMemo, useState } from 'react';
import { CreditCard, MapPin, ShieldAlert, Truck, ShoppingBag } from 'lucide-react';
import { customerFetch } from '../../api/client.js';
import { useCustomerAuth } from '../../context/CustomerAuthContext.jsx';
import { useCart } from '../../context/CartContext.jsx';
import { useSettings } from '../../context/SettingsContext.jsx';
import { useRouter } from '../../context/RouterContext.jsx';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { getLocalizedItemName, getLocalizedPayment } from '../../i18n/translations.js';
import { formatCurrency } from '../../utils/imageCompress.js';
import CustomerAuthPanel from '../../components/CustomerAuthPanel.jsx';

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function CheckoutPage() {
  const { customer } = useCustomerAuth();
  const { items, subtotal, clearCart } = useCart();
  const { settings } = useSettings();
  const { navigate } = useRouter();
  const { t, lang } = useLanguage();
  const currency = settings.currency_symbol || '₹';

  const [savedAddresses, setSavedAddresses] = useState([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [orderType, setOrderType] = useState('Takeaway');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash on Pickup');
  const [requestId] = useState(() =>
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `co-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!customer) return;
    setCustomerName((prev) => prev || customer.full_name || '');
    setCustomerPhone((prev) => prev || customer.mobile || '');
    setWhatsappNumber((prev) => prev || customer.whatsapp_number || customer.mobile || '');
    customerFetch('/api/customer/auth/addresses')
      .then((res) => {
        const list = res.addresses || [];
        setSavedAddresses(list);
        const def = list.find((a) => a.is_default) || list[0];
        if (def && !deliveryAddress) {
          setDeliveryAddress(def.address_line);
          setLandmark(def.landmark || '');
        }
      })
      .catch(() => {});
  }, [customer]);

  const deliveryEnabled = settings.delivery_enabled === 'true';
  const codEnabled = settings.cod_enabled === 'true';
  const pickupCashEnabled = settings.cash_on_pickup_enabled !== 'false';
  const razorpayConfigured = Boolean(settings.razorpay_configured);

  const totals = useMemo(() => {
    const freeAbove = Number(settings.free_delivery_above || 0);
    const baseDelivery = Number(settings.delivery_charge || 0);
    const deliveryCharge =
      orderType === 'Home Delivery' && deliveryEnabled && (freeAbove <= 0 || subtotal < freeAbove)
        ? baseDelivery
        : 0;
    const gstEnabled = settings.gst_enabled === 'true';
    const taxRate = gstEnabled ? Math.max(0, Number(settings.gst_rate || 0)) : 0;
    const taxAmount = taxRate > 0 ? Math.round(((subtotal * taxRate) / 100) * 100) / 100 : 0;
    const grandTotal = Math.round((subtotal + deliveryCharge + taxAmount) * 100) / 100;
    return { deliveryCharge, taxRate, taxAmount, grandTotal };
  }, [orderType, deliveryEnabled, settings, subtotal]);

  if (items.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-10 text-center space-y-4">
        <ShoppingBag className="w-12 h-12 mx-auto text-[#D97706]/50" />
        <p className="text-sm text-[#4A2511]/75">Your cart is empty.</p>
        <button
          type="button"
          onClick={() => navigate('/menu')}
          className="px-5 py-3 rounded-xl bg-[#5B0E14] text-[#FDE68A] font-bold text-sm cursor-pointer"
        >
          {t.storeNav.orderNow}
        </button>
      </div>
    );
  }

  if (!customer) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8 space-y-4 animate-fade-up">
        <div className="text-center text-sm font-semibold text-[#5B0E14]">
          Please sign in or register with OTP to complete your online order (your cart is saved).
        </div>
        <CustomerAuthPanel titleOverride="Register or Sign In to Checkout" />
      </div>
    );
  }

  const handleCheckout = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const res = await customerFetch('/api/customer/orders/checkout', {
        method: 'POST',
        body: JSON.stringify({
          items: items.map((i) => ({ menu_item_id: i.menu_item_id, quantity: i.quantity })),
          customer_name: customerName,
          customer_phone: customerPhone,
          whatsapp_number: whatsappNumber,
          order_type: orderType,
          delivery_address: orderType === 'Home Delivery' ? deliveryAddress : '',
          landmark: orderType === 'Home Delivery' ? landmark : '',
          payment_method: paymentMethod,
          notes,
          client_request_id: requestId,
        }),
      });

      if (!res.requiresPayment) {
        try {
          sessionStorage.setItem(`mhj_last_order_${res.order.id}`, JSON.stringify(res));
        } catch {
          // ignore
        }
        clearCart();
        navigate(`/order-confirmation/${res.order.id}`);
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        throw new Error('Could not load Razorpay checkout SDK. Check internet connection.');
      }

      const rp = res.razorpay;
      const rzp = new window.Razorpay({
        key: rp.keyId,
        amount: rp.amountPaise,
        currency: rp.currency || 'INR',
        name: settings.shop_name,
        description: `Order ${res.order.order_number} (${res.order.bill_number})`,
        order_id: rp.orderId,
        prefill: {
          name: customerName,
          contact: customerPhone,
          email: customer.email || '',
        },
        theme: { color: '#5B0E14' },
        handler: async (response) => {
          try {
            const verifyRes = await customerFetch(`/api/customer/orders/${res.order.id}/verify-razorpay`, {
              method: 'POST',
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });
            try {
              sessionStorage.setItem(`mhj_last_order_${res.order.id}`, JSON.stringify(verifyRes));
            } catch {
              // ignore
            }
            clearCart();
            navigate(`/order-confirmation/${res.order.id}`);
          } catch (verifyErr) {
            setError(verifyErr.message);
            setSubmitting(false);
          }
        },
        modal: {
          ondismiss: () => {
            setError('Payment cancelled before completion. Order is not confirmed or paid.');
            setSubmitting(false);
          },
        },
      });
      rzp.open();
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6 animate-fade-up">
      <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#5B0E14]">
        Checkout
      </h1>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-bold">
          {error}
        </div>
      )}

      <form onSubmit={handleCheckout} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-5">
          {/* Contact Details */}
          <div className="bg-white rounded-2xl p-5 border border-[#4A2511]/15 shadow-xs space-y-3">
            <h2 className="font-bold text-base text-[#5B0E14]">Customer Details</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="Customer Name"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
              />
              <input
                type="tel"
                required
                placeholder="Mobile Number"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
              />
              <input
                type="tel"
                required
                placeholder="WhatsApp Number (for bill PDF)"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                className="sm:col-span-2 px-3.5 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
              />
            </div>
          </div>

          {/* Order Type & Delivery Address */}
          <div className="bg-white rounded-2xl p-5 border border-[#4A2511]/15 shadow-xs space-y-4">
            <h2 className="font-bold text-base text-[#5B0E14] flex items-center gap-2">
              <Truck className="w-4 h-4" />
              {t.pos.orderType || 'Order Type'}
            </h2>
            <div className="grid grid-cols-3 gap-2">
              {['Takeaway', ...(deliveryEnabled ? ['Home Delivery'] : []), 'Dine-in'].map(
                (type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => {
                      setOrderType(type);
                      if (type !== 'Home Delivery' && paymentMethod === 'Cash on Delivery') {
                        setPaymentMethod('Cash on Pickup');
                      }
                    }}
                    className={`py-2.5 px-2 rounded-xl text-xs sm:text-sm font-bold border cursor-pointer ${
                      orderType === type
                        ? 'bg-[#5B0E14] text-[#FDE68A] border-[#5B0E14]'
                        : 'bg-[#FDF6E7] text-[#4A2511] border-[#4A2511]/20'
                    }`}
                  >
                    {getLocalizedPayment(type, lang)}
                  </button>
                )
              )}
            </div>

            {orderType === 'Home Delivery' && (
              <div className="space-y-3 pt-2 border-t border-[#4A2511]/10">
                <div className="text-xs text-[#4A2511]/75 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#5B0E14]" />
                  Service Areas: {settings.delivery_service_areas}
                </div>
                {savedAddresses.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {savedAddresses.map((addr) => (
                      <button
                        key={addr.id}
                        type="button"
                        onClick={() => {
                          setDeliveryAddress(addr.address_line);
                          setLandmark(addr.landmark || '');
                        }}
                        className="px-3 py-1.5 rounded-xl bg-[#F6E9CE] hover:bg-[#F59E0B]/40 text-xs font-bold border border-[#D97706]/30 cursor-pointer"
                      >
                        {addr.label}: {addr.address_line.slice(0, 26)}...
                      </button>
                    ))}
                  </div>
                )}
                <textarea
                  required
                  rows={2}
                  placeholder="Full Delivery Address (House No, Street, Colony)"
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
                />
                <input
                  type="text"
                  placeholder="Nearby Landmark (e.g. Near Sai Baba Mandir)"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-[#4A2511] mb-1">
                {t.pos.orderNotes}
              </label>
              <input
                type="text"
                placeholder={t.pos.notesPlaceholder}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
              />
            </div>
          </div>

          {/* Payment Methods */}
          <div className="bg-white rounded-2xl p-5 border border-[#4A2511]/15 shadow-xs space-y-3">
            <h2 className="font-bold text-base text-[#5B0E14] flex items-center gap-2">
              <CreditCard className="w-4 h-4" />
              Payment Method
            </h2>

            {!razorpayConfigured && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <span>
                  Online payment gateway (Razorpay / UPI) is not configured yet. Orders cannot be marked Paid online until verified by Razorpay; Cash on Pickup{codEnabled ? ' / Cash on Delivery' : ''} is available.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[
                { id: 'UPI', label: 'UPI (via Razorpay)', enabled: razorpayConfigured },
                { id: 'Razorpay', label: 'Razorpay Card / NetBanking', enabled: razorpayConfigured },
                {
                  id: 'Cash on Pickup',
                  label: 'Cash on Pickup',
                  enabled: pickupCashEnabled && orderType !== 'Home Delivery',
                },
                {
                  id: 'Cash on Delivery',
                  label: 'Cash on Delivery',
                  enabled: codEnabled && orderType === 'Home Delivery',
                },
              ].map((pm) => (
                <button
                  key={pm.id}
                  type="button"
                  disabled={!pm.enabled}
                  onClick={() => setPaymentMethod(pm.id)}
                  className={`p-3 rounded-xl text-left border text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    paymentMethod === pm.id
                      ? 'bg-[#5B0E14] text-[#FDE68A] border-[#5B0E14]'
                      : 'bg-[#FDF6E7] text-[#4A2511] border-[#4A2511]/20'
                  }`}
                >
                  {pm.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Summary Card */}
        <div className="lg:col-span-5 bg-white rounded-2xl p-5 border border-[#D97706]/30 shadow-sm space-y-4">
          <h2 className="font-bold text-lg text-[#5B0E14]">Order Summary</h2>
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {items.map((i) => (
              <div key={i.menu_item_id} className="flex justify-between text-xs sm:text-sm">
                <span>
                  {getLocalizedItemName(i, lang)} × {i.quantity}
                </span>
                <span className="font-bold">{formatCurrency(i.price * i.quantity, currency)}</span>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-[#4A2511]/15 space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span>{t.common.subtotal}</span>
              <span className="font-bold">{formatCurrency(subtotal, currency)}</span>
            </div>
            {totals.deliveryCharge > 0 && (
              <div className="flex justify-between">
                <span>{t.common.delivery}</span>
                <span className="font-bold">{formatCurrency(totals.deliveryCharge, currency)}</span>
              </div>
            )}
            {totals.taxAmount > 0 && (
              <div className="flex justify-between">
                <span>
                  {t.common.tax} ({totals.taxRate}%)
                </span>
                <span className="font-bold">{formatCurrency(totals.taxAmount, currency)}</span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-[#4A2511]/15 font-extrabold text-lg text-[#5B0E14]">
              <span>{t.common.grandTotal}</span>
              <span>{formatCurrency(totals.grandTotal, currency)}</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#5B0E14] to-[#7A141C] text-[#FDE68A] font-extrabold text-sm shadow-lg cursor-pointer disabled:opacity-50"
          >
            {submitting
              ? t.common.loading
              : paymentMethod === 'Razorpay' || paymentMethod === 'UPI'
                ? t.customer.payNow
                : t.customer.placeOrder}
          </button>
        </div>
      </form>
    </div>
  );
}
