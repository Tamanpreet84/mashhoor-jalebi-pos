import { formatCurrency } from '../../utils/imageCompress.js';

export default function CustomerReceipt({ order, settings, forPrint = false }) {
  if (!order) return null;

  const is58 = settings?.paper_width === '58mm';
  const currency = settings?.currency_symbol || '₹';
  const shopName = (settings?.shop_name || "FAMOUS HARYANA'S MASHHOOR JALEBI").toUpperCase();
  const footerLines = (settings?.receipt_footer || 'Thank you for visiting!\nPlease visit again.')
    .split('\n')
    .filter(Boolean);

  return (
    <div
      className={
        forPrint
          ? `thermal-slip-print ${is58 ? 'thermal-slip-print--58' : ''}`
          : `thermal-slip-preview ${is58 ? 'thermal-slip-preview--58' : ''}`
      }
    >
      <div className="text-center font-bold uppercase tracking-wide text-[14px] leading-tight">
        {shopName}
      </div>
      {settings?.shop_address && (
        <div className="text-center text-[11px] mt-1 leading-snug">{settings.shop_address}</div>
      )}
      {settings?.shop_phone && (
        <div className="text-center text-[11px]">Ph: {settings.shop_phone}</div>
      )}
      {settings?.shop_gst && (
        <div className="text-center text-[11px] font-semibold">GSTIN: {settings.shop_gst}</div>
      )}

      <div className="border-t border-dashed border-black my-2" />

      <div className="text-[11.5px] space-y-0.5">
        <div className="flex justify-between">
          <span className="font-bold">BILL NO:</span>
          <span className="font-bold">{order.bill_number}</span>
        </div>
        <div className="flex justify-between">
          <span className="font-bold">ORDER NO:</span>
          <span className="font-bold">{order.order_number}</span>
        </div>
        <div className="flex justify-between">
          <span>DATE: {order.display_date}</span>
          <span>TIME: {order.display_time}</span>
        </div>
        <div className="flex justify-between">
          <span>TYPE: {String(order.order_type || 'Takeaway').toUpperCase()}</span>
          {order.customer_name && <span>CUST: {order.customer_name}</span>}
        </div>
        {order.customer_phone && (
          <div>PHONE: {order.customer_phone}</div>
        )}
      </div>

      <div className="border-t border-dashed border-black my-2" />

      <div className="grid grid-cols-12 font-bold text-[11.5px] pb-1 border-b border-dashed border-black">
        <div className="col-span-6">Item Name</div>
        <div className="col-span-2 text-center">Qty</div>
        <div className="col-span-4 text-right">Amount</div>
      </div>

      <div className="py-1.5 space-y-1 text-[11.5px]">
        {(order.items || []).map((item, idx) => (
          <div key={item.id || idx} className="grid grid-cols-12 items-start">
            <div className="col-span-6 pr-1 break-words font-semibold">{item.item_name}</div>
            <div className="col-span-2 text-center font-semibold">{item.quantity}</div>
            <div className="col-span-4 text-right font-semibold">
              {formatCurrency(item.line_total, currency)}
            </div>
          </div>
        ))}
      </div>

      <div className="border-t border-dashed border-black my-2" />

      <div className="space-y-0.5 text-[12px]">
        <div className="flex justify-between">
          <span>Subtotal:</span>
          <span>{formatCurrency(order.subtotal, currency)}</span>
        </div>
        <div className="flex justify-between">
          <span>Discount:</span>
          <span>{formatCurrency(order.discount_amount || 0, currency)}</span>
        </div>
        {Number(order.tax_amount) > 0 && (
          <div className="flex justify-between">
            <span>GST ({order.tax_rate}%):</span>
            <span>{formatCurrency(order.tax_amount, currency)}</span>
          </div>
        )}
        <div className="flex justify-between font-bold text-[15px] pt-1 border-t border-black mt-1">
          <span>TOTAL:</span>
          <span>{formatCurrency(order.grand_total, currency)}</span>
        </div>
      </div>

      <div className="border-t border-dashed border-black my-2" />

      <div className="flex justify-between text-[11.5px] font-bold">
        <span>Payment: {String(order.payment_method || 'CASH').toUpperCase()}</span>
        <span>Status: {String(order.payment_status || 'PAID').toUpperCase()}</span>
      </div>

      <div className="text-center text-[11px] mt-3 space-y-0.5">
        {footerLines.map((line, i) => (
          <div key={i}>{line}</div>
        ))}
      </div>
    </div>
  );
}
