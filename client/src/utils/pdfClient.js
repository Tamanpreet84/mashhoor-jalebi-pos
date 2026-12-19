import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

function roundMoney(v) {
  return Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;
}

export function downloadCustomerSlipPdf(order, settings) {
  if (!order) return;
  const doc = new jsPDF({ unit: 'mm', format: [80, 175] });
  const shopName = (settings?.shop_name || "FAMOUS HARYANA'S MASHHOOR JALEBI").toUpperCase();

  let y = 10;
  doc.setFont('courier', 'bold');
  doc.setFontSize(10);
  doc.text(shopName, 40, y, { align: 'center', maxWidth: 72 });
  y += 8;

  doc.setFont('courier', 'normal');
  doc.setFontSize(7.5);
  if (settings?.shop_address) {
    doc.text(settings.shop_address, 40, y, { align: 'center', maxWidth: 72 });
    y += 7;
  }
  if (settings?.shop_phone) {
    doc.text(`Ph: ${settings.shop_phone}`, 40, y, { align: 'center', maxWidth: 72 });
    y += 4.5;
  }
  if (settings?.shop_gst) {
    doc.text(`GSTIN: ${settings.shop_gst}`, 40, y, { align: 'center' });
    y += 4.5;
  }

  doc.text('-----------------------------------------', 4, y);
  y += 4.5;
  doc.setFont('courier', 'bold');
  doc.text(`BILL NO : ${order.bill_number}`, 4, y);
  y += 4;
  doc.text(`ORDER NO: ${order.order_number}`, 4, y);
  y += 4;
  doc.setFont('courier', 'normal');
  doc.text(`DATE: ${order.display_date}  TIME: ${order.display_time}`, 4, y);
  y += 4;
  doc.text(`TYPE: ${String(order.order_type || 'Takeaway').toUpperCase()}`, 4, y);
  y += 4;
  if (order.customer_name) {
    doc.text(`CUSTOMER: ${order.customer_name}`, 4, y);
    y += 4;
  }
  doc.text('-----------------------------------------', 4, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    margin: { left: 4, right: 4 },
    theme: 'plain',
    styles: { font: 'courier', fontSize: 7.5, cellPadding: 1 },
    headStyles: { fontStyle: 'bold' },
    head: [['Item', 'Qty', 'Amount']],
    body: (order.items || []).map((i) => [
      i.item_name,
      String(i.quantity),
      `Rs.${roundMoney(i.line_total)}`,
    ]),
  });

  y = doc.lastAutoTable.finalY + 3;
  doc.text('-----------------------------------------', 4, y);
  y += 4.5;
  doc.text(`Subtotal: Rs.${roundMoney(order.subtotal)}`, 76, y, { align: 'right' });
  y += 4;
  doc.text(`Discount: Rs.${roundMoney(order.discount_amount || 0)}`, 76, y, { align: 'right' });
  y += 4;
  if (Number(order.delivery_charge) > 0) {
    doc.text(`Delivery: Rs.${roundMoney(order.delivery_charge)}`, 76, y, { align: 'right' });
    y += 4;
  }
  if (Number(order.tax_amount) > 0) {
    doc.text(`GST (${order.tax_rate}%): Rs.${roundMoney(order.tax_amount)}`, 76, y, { align: 'right' });
    y += 4;
  }
  doc.setFont('courier', 'bold');
  doc.setFontSize(10);
  doc.text(`TOTAL: Rs.${roundMoney(order.grand_total)}`, 76, y, { align: 'right' });
  y += 5;
  doc.setFont('courier', 'normal');
  doc.setFontSize(7.5);
  doc.text('-----------------------------------------', 4, y);
  y += 4.5;
  doc.setFont('courier', 'bold');
  doc.text(
    `Payment: ${String(order.payment_method).toUpperCase()}  |  ${String(order.payment_status).toUpperCase()}`,
    4,
    y
  );
  y += 6;
  doc.setFont('courier', 'normal');
  doc.text(
    settings?.receipt_footer || 'Thank you for visiting!',
    40,
    y,
    { align: 'center', maxWidth: 72 }
  );

  doc.save(`${order.bill_number}-customer.pdf`);
}

export function downloadKitchenSlipPdf(order, settings) {
  if (!order) return;
  const doc = new jsPDF({ unit: 'mm', format: [80, 155] });
  const shopName = (settings?.shop_name || "FAMOUS HARYANA'S MASHHOOR JALEBI").toUpperCase();

  let y = 10;
  doc.setFont('courier', 'bold');
  doc.setFontSize(9.5);
  doc.text(shopName, 40, y, { align: 'center', maxWidth: 72 });
  y += 8;

  doc.setFontSize(12);
  doc.text('*** KITCHEN ORDER ***', 40, y, { align: 'center' });
  y += 6;
  doc.setFontSize(8);
  doc.text('-----------------------------------------', 4, y);
  y += 5;

  doc.setFontSize(11);
  doc.text(`ORDER NO: ${order.order_number}`, 4, y);
  y += 5;
  doc.setFontSize(8.5);
  doc.text(`BILL NO : ${order.bill_number}`, 4, y);
  y += 4.5;
  doc.setFont('courier', 'normal');
  doc.text(`DATE: ${order.display_date}  TIME: ${order.display_time}`, 4, y);
  y += 4.5;
  doc.setFont('courier', 'bold');
  doc.text(`TYPE: ${String(order.order_type || 'Takeaway').toUpperCase()}`, 4, y);
  y += 5;
  doc.text('-----------------------------------------', 4, y);
  y += 6;

  doc.setFontSize(9.5);
  doc.text('ITEMS:', 4, y);
  y += 6;

  (order.items || []).forEach((item, idx) => {
    doc.setFont('courier', 'bold');
    doc.setFontSize(10.5);
    doc.text(`${idx + 1}. ${String(item.item_name).toUpperCase()}`, 4, y, { maxWidth: 72 });
    y += 5;
    doc.setFontSize(11.5);
    doc.text(`   QUANTITY: ${item.quantity}`, 4, y);
    y += 6.5;
  });

  doc.setFontSize(8);
  doc.text('-----------------------------------------', 4, y);
  y += 5;
  doc.setFont('courier', 'bold');
  doc.text('SPECIAL INSTRUCTIONS:', 4, y);
  y += 4.5;
  doc.setFont('courier', 'normal');
  doc.text(order.notes && order.notes.trim() ? order.notes : 'No special instructions.', 4, y, {
    maxWidth: 72,
  });
  y += 10;
  doc.setFont('courier', 'bold');
  doc.setFontSize(10);
  doc.text('PREPARE ORDER', 40, y, { align: 'center' });

  doc.save(`${order.order_number}-kitchen.pdf`);
}
