export default function KitchenReceipt({ order, settings, forPrint = false }) {
  if (!order) return null;

  const is58 = settings?.paper_width === '58mm';
  const shopName = (settings?.shop_name || "FAMOUS HARYANA'S MASHHOOR JALEBI").toUpperCase();

  return (
    <div
      className={
        forPrint
          ? `thermal-slip-print ${is58 ? 'thermal-slip-print--58' : ''}`
          : `thermal-slip-preview ${is58 ? 'thermal-slip-preview--58' : ''}`
      }
    >
      <div className="text-center font-bold uppercase text-[12px] tracking-wide">
        {shopName}
      </div>

      <div className="text-center font-black uppercase text-[18px] tracking-wider mt-1.5 border-y-2 border-black py-1">
        KITCHEN ORDER
      </div>

      <div className="my-2 space-y-0.5">
        <div className="flex justify-between items-baseline">
          <span className="font-bold text-[12px]">ORDER NO:</span>
          <span className="font-black text-[18px]">{order.order_number}</span>
        </div>
        <div className="flex justify-between text-[11.5px]">
          <span>BILL NO:</span>
          <span className="font-bold">{order.bill_number}</span>
        </div>
        <div className="flex justify-between text-[11.5px]">
          <span>DATE: {order.display_date}</span>
          <span>TIME: {order.display_time}</span>
        </div>
        <div className="font-bold text-[12px] uppercase">
          TYPE: {order.order_type || 'TAKEAWAY'}
        </div>
      </div>

      <div className="border-t-2 border-dashed border-black my-2" />

      <div className="font-black text-[13px] uppercase mb-2">ORDER ITEMS:</div>

      <div className="space-y-2.5">
        {(order.items || []).map((item, idx) => (
          <div key={item.id || idx} className="pb-1.5 border-b border-dotted border-black/50">
            <div className="font-black text-[15px] leading-tight uppercase">
              {idx + 1}. {item.item_name}
            </div>
            <div className="font-black text-[16px] pl-4 mt-0.5">
              QUANTITY: {item.quantity}
            </div>
          </div>
        ))}
      </div>

      <div className="border-t-2 border-dashed border-black my-2.5" />

      <div className="space-y-1">
        <div className="font-bold text-[12px] uppercase">SPECIAL INSTRUCTIONS:</div>
        <div className="text-[13px] font-bold leading-snug">
          {order.notes && order.notes.trim() ? order.notes : 'No special instructions.'}
        </div>
      </div>

      <div className="border-t-2 border-dashed border-black my-2.5" />

      <div className="text-center font-black text-[14px] tracking-widest uppercase py-1">
        PREPARE ORDER
      </div>
    </div>
  );
}
