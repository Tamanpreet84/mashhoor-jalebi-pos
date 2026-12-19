import { roundMoney } from './formatters.js';

const ESC = '\x1b';
const GS = '\x1d';

const CMD = {
  INIT: `${ESC}@`,
  ALIGN_LEFT: `${ESC}a\x00`,
  ALIGN_CENTER: `${ESC}a\x01`,
  ALIGN_RIGHT: `${ESC}a\x02`,
  BOLD_ON: `${ESC}E\x01`,
  BOLD_OFF: `${ESC}E\x00`,
  SIZE_NORMAL: `${GS}!\x00`,
  SIZE_DOUBLE_H: `${GS}!\x01`,
  SIZE_DOUBLE_W: `${GS}!\x10`,
  SIZE_DOUBLE: `${GS}!\x11`,
  CUT: `${GS}V\x42\x03`,
  FEED_3: '\n\n\n',
};

function sanitizeAscii(str) {
  return String(str ?? '')
    .replace(/₹/g, 'Rs.')
    .replace(/[^\x20-\x7E\n]/g, ' ');
}

function padRight(str, len) {
  const s = sanitizeAscii(str);
  if (s.length >= len) return s.slice(0, len);
  return s + ' '.repeat(len - s.length);
}

function padLeft(str, len) {
  const s = sanitizeAscii(str);
  if (s.length >= len) return s.slice(0, len);
  return ' '.repeat(len - s.length) + s;
}

function twoCol(left, right, width) {
  const l = sanitizeAscii(left);
  const r = sanitizeAscii(right);
  const space = Math.max(1, width - l.length - r.length);
  if (l.length + r.length + 1 > width) {
    return `${l.slice(0, Math.max(1, width - r.length - 1))} ${r}`;
  }
  return `${l}${' '.repeat(space)}${r}`;
}

export function buildCustomerEscPos(order, settings, paperWidth = '80mm') {
  const width = paperWidth === '58mm' ? 32 : 48;
  const line = '-'.repeat(width);
  const shopName = sanitizeAscii(settings.shop_name || "FAMOUS HARYANA'S MASHHOOR JALEBI").toUpperCase();
  const address = sanitizeAscii(settings.shop_address || '');
  const phone = sanitizeAscii(settings.shop_phone || '');
  const gst = sanitizeAscii(settings.shop_gst || '');
  const footer = sanitizeAscii(settings.receipt_footer || 'Thank you for visiting!\nPlease visit again.');

  const out = [];
  out.push(CMD.INIT);
  out.push(CMD.ALIGN_CENTER, CMD.BOLD_ON, CMD.SIZE_DOUBLE_H);
  out.push(`${shopName}\n`);
  out.push(CMD.SIZE_NORMAL, CMD.BOLD_OFF);
  if (address) out.push(`${address}\n`);
  if (phone) out.push(`Ph: ${phone}\n`);
  if (gst) out.push(`GSTIN: ${gst}\n`);

  out.push(CMD.ALIGN_LEFT);
  out.push(`${line}\n`);
  out.push(`BILL NO : ${order.bill_number}\n`);
  out.push(`ORDER NO: ${order.order_number}\n`);
  out.push(`DATE    : ${order.display_date}   TIME: ${order.display_time}\n`);
  out.push(`TYPE    : ${sanitizeAscii(order.order_type).toUpperCase()}\n`);
  if (order.customer_name) out.push(`CUSTOMER: ${sanitizeAscii(order.customer_name)}\n`);
  if (order.customer_phone) out.push(`PHONE   : ${sanitizeAscii(order.customer_phone)}\n`);
  out.push(`${line}\n`);

  const nameW = width - 15;
  out.push(CMD.BOLD_ON);
  out.push(`${padRight('Item Name', nameW)} ${padLeft('Qty', 4)} ${padLeft('Amount', 8)}\n`);
  out.push(CMD.BOLD_OFF);
  out.push(`${line}\n`);

  for (const item of order.items || []) {
    const amt = `Rs.${roundMoney(item.line_total)}`;
    out.push(`${padRight(item.item_name, nameW)} ${padLeft(String(item.quantity), 4)} ${padLeft(amt, 8)}\n`);
  }

  out.push(`${line}\n`);
  out.push(`${twoCol('Subtotal:', `Rs.${roundMoney(order.subtotal)}`, width)}\n`);
  out.push(`${twoCol('Discount:', `Rs.${roundMoney(order.discount_amount)}`, width)}\n`);
  if (Number(order.delivery_charge) > 0) {
    out.push(`${twoCol('Delivery:', `Rs.${roundMoney(order.delivery_charge)}`, width)}\n`);
  }
  if (Number(order.tax_amount) > 0) {
    out.push(`${twoCol(`GST (${order.tax_rate}%):`, `Rs.${roundMoney(order.tax_amount)}`, width)}\n`);
  }
  out.push(CMD.BOLD_ON, CMD.SIZE_DOUBLE_H);
  out.push(`${twoCol('TOTAL:', `Rs.${roundMoney(order.grand_total)}`, width)}\n`);
  out.push(CMD.SIZE_NORMAL, CMD.BOLD_OFF);
  out.push(`${line}\n`);

  out.push(`Payment: ${sanitizeAscii(order.payment_method).toUpperCase()}\n`);
  out.push(`Status : ${sanitizeAscii(order.payment_status).toUpperCase()}\n`);
  out.push('\n');
  out.push(CMD.ALIGN_CENTER);
  out.push(`${footer}\n`);
  out.push(CMD.FEED_3, CMD.CUT);

  return out.join('');
}

export function buildKitchenEscPos(order, settings, paperWidth = '80mm') {
  const width = paperWidth === '58mm' ? 32 : 48;
  const line = '-'.repeat(width);
  const shopName = sanitizeAscii(settings.shop_name || "FAMOUS HARYANA'S MASHHOOR JALEBI").toUpperCase();

  const out = [];
  out.push(CMD.INIT);
  out.push(CMD.ALIGN_CENTER, CMD.BOLD_ON);
  out.push(`${shopName}\n\n`);
  out.push(CMD.SIZE_DOUBLE);
  out.push('KITCHEN ORDER\n');
  out.push(CMD.SIZE_NORMAL, CMD.BOLD_OFF);

  out.push(CMD.ALIGN_LEFT);
  out.push(`${line}\n`);
  out.push(CMD.BOLD_ON, CMD.SIZE_DOUBLE_H);
  out.push(`ORDER NO: ${order.order_number}\n`);
  out.push(CMD.SIZE_NORMAL, CMD.BOLD_OFF);
  out.push(`BILL NO : ${order.bill_number}\n`);
  out.push(`DATE    : ${order.display_date}   TIME: ${order.display_time}\n`);
  out.push(`TYPE    : ${sanitizeAscii(order.order_type).toUpperCase()}\n`);
  out.push(`${line}\n`);
  out.push(CMD.BOLD_ON);
  out.push('ORDER ITEMS:\n\n');
  out.push(CMD.BOLD_OFF);

  (order.items || []).forEach((item, idx) => {
    out.push(CMD.BOLD_ON, CMD.SIZE_DOUBLE_H);
    out.push(`${idx + 1}. ${sanitizeAscii(item.item_name).toUpperCase()}\n`);
    out.push(`   QUANTITY: ${item.quantity}\n\n`);
    out.push(CMD.SIZE_NORMAL, CMD.BOLD_OFF);
  });

  out.push(`${line}\n`);
  out.push(CMD.BOLD_ON);
  out.push('SPECIAL INSTRUCTIONS:\n');
  out.push(CMD.BOLD_OFF);
  out.push(`${sanitizeAscii(order.notes || 'No special instructions.')}\n`);
  out.push(`${line}\n`);
  out.push(CMD.ALIGN_CENTER, CMD.BOLD_ON, CMD.SIZE_DOUBLE_H);
  out.push('PREPARE ORDER\n');
  out.push(CMD.SIZE_NORMAL, CMD.BOLD_OFF);
  out.push(CMD.FEED_3, CMD.CUT);

  return out.join('');
}
