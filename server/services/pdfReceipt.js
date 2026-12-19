import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { roundMoney } from '../utils/formatters.js';

function resolveLogoBuffer(shopLogo) {
  try {
    if (shopLogo && shopLogo.startsWith('data:image/')) {
      const idx = shopLogo.indexOf(',');
      if (idx > -1) {
        return Buffer.from(shopLogo.slice(idx + 1), 'base64');
      }
    }
    const localLogo = path.resolve(process.cwd(), 'client', 'public', 'images', 'logo.jpg');
    if (fs.existsSync(localLogo)) {
      return fs.readFileSync(localLogo);
    }
  } catch {
    // ignore missing logo
  }
  return null;
}

export function generateCustomerReceiptPdfBuffer(order, settings) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A5', margin: 28 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const shopName = settings.shop_name || "Famous Haryana's Mashhoor Jalebi";
    const logoBuf = resolveLogoBuffer(settings.shop_logo);

    // Brand Header
    doc.rect(0, 0, doc.page.width, 82).fill('#5B0E14');
    if (logoBuf) {
      try {
        doc.image(logoBuf, 24, 14, { width: 52, height: 52 });
      } catch {
        // skip unsupported image format
      }
    }

    const titleX = logoBuf ? 88 : 28;
    doc
      .fillColor('#FDE68A')
      .font('Helvetica-Bold')
      .fontSize(15)
      .text(shopName.toUpperCase(), titleX, 18, { width: doc.page.width - titleX - 24 });

    doc
      .fillColor('#FDF6E7')
      .font('Helvetica')
      .fontSize(8.5)
      .text(settings.shop_address || '', titleX, 40, { width: doc.page.width - titleX - 24 });

    doc.text(`Contact: ${settings.shop_phone || '+91 9215211025, +91 9215511025'}`, titleX, 53);
    if (settings.shop_gst) {
      doc.text(`GSTIN: ${settings.shop_gst}`, titleX, 65);
    }

    doc.fillColor('#2B160B');
    let y = 96;

    doc.font('Helvetica-Bold').fontSize(11).text('CUSTOMER TAX / ORDER BILL', 28, y);
    y += 18;

    doc.font('Helvetica').fontSize(9);
    doc.text(`Bill No: ${order.bill_number}`, 28, y);
    doc.text(`Order No: ${order.order_number}`, 215, y);
    y += 14;
    doc.text(`Date: ${order.display_date}`, 28, y);
    doc.text(`Time: ${order.display_time}`, 215, y);
    y += 14;
    doc.text(`Order Type: ${order.order_type}`, 28, y);
    doc.text(`Source: ${order.order_source === 'online' ? 'Online Order' : 'Counter POS'}`, 215, y);
    y += 14;

    if (order.customer_name || order.customer_phone) {
      doc.text(
        `Customer: ${order.customer_name || '-'}   Mobile: ${order.customer_phone || '-'}`,
        28,
        y
      );
      y += 14;
    }
    if (order.delivery_address) {
      doc.text(
        `Delivery Address: ${order.delivery_address}${order.landmark ? ` (${order.landmark})` : ''}`,
        28,
        y,
        { width: doc.page.width - 56 }
      );
      y = doc.y + 6;
    }

    y += 4;
    doc.moveTo(28, y).lineTo(doc.page.width - 28, y).strokeColor('#D97706').lineWidth(1).stroke();
    y += 8;

    // Table Header
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#5B0E14');
    doc.text('Item Name', 28, y, { width: 175 });
    doc.text('Qty', 208, y, { width: 40, align: 'center' });
    doc.text('Rate', 252, y, { width: 65, align: 'right' });
    doc.text('Amount', 320, y, { width: 72, align: 'right' });
    y += 14;
    doc.moveTo(28, y).lineTo(doc.page.width - 28, y).strokeColor('#CBD5E1').lineWidth(0.5).stroke();
    y += 8;

    doc.font('Helvetica').fontSize(9.5).fillColor('#111827');
    for (const item of order.items || []) {
      doc.text(item.item_name, 28, y, { width: 175 });
      doc.text(String(item.quantity), 208, y, { width: 40, align: 'center' });
      doc.text(`Rs. ${roundMoney(item.unit_price)}`, 252, y, { width: 65, align: 'right' });
      doc.text(`Rs. ${roundMoney(item.line_total)}`, 320, y, { width: 72, align: 'right' });
      y = Math.max(doc.y, y + 14) + 3;
    }

    y += 4;
    doc.moveTo(28, y).lineTo(doc.page.width - 28, y).strokeColor('#CBD5E1').lineWidth(0.8).stroke();
    y += 10;

    const addSummaryRow = (label, value, bold = false) => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 11.5 : 9.5);
      doc.fillColor(bold ? '#5B0E14' : '#374151');
      doc.text(label, 210, y, { width: 105, align: 'right' });
      doc.text(value, 320, y, { width: 72, align: 'right' });
      y += bold ? 18 : 14;
    };

    addSummaryRow('Subtotal:', `Rs. ${roundMoney(order.subtotal)}`);
    addSummaryRow('Discount:', `Rs. ${roundMoney(order.discount_amount || 0)}`);
    if (Number(order.delivery_charge) > 0) {
      addSummaryRow('Delivery:', `Rs. ${roundMoney(order.delivery_charge)}`);
    }
    if (Number(order.tax_amount) > 0) {
      addSummaryRow(`GST (${order.tax_rate}%):`, `Rs. ${roundMoney(order.tax_amount)}`);
    }
    addSummaryRow('GRAND TOTAL:', `Rs. ${roundMoney(order.grand_total)}`, true);

    y += 6;
    doc.moveTo(28, y).lineTo(doc.page.width - 28, y).strokeColor('#D97706').lineWidth(0.8).stroke();
    y += 10;

    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#111827');
    doc.text(
      `Payment Method: ${String(order.payment_method).toUpperCase()}    |    Status: ${String(
        order.payment_status
      ).toUpperCase()}`,
      28,
      y
    );
    y += 16;

    if (order.razorpay_payment_id) {
      doc.font('Helvetica').fontSize(8).fillColor('#4B5563');
      doc.text(`Gateway Txn ID: ${order.razorpay_payment_id}`, 28, y);
      y += 14;
    }

    doc.font('Helvetica-Oblique').fontSize(9).fillColor('#5B0E14');
    doc.text(
      settings.receipt_footer || 'Thank you for ordering from Famous Haryana\'s Mashhoor Jalebi!',
      28,
      y + 6,
      { width: doc.page.width - 56, align: 'center' }
    );

    doc.end();
  });
}
