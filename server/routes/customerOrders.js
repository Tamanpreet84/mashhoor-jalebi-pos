import crypto from 'node:crypto';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { getDb } from '../db/index.js';
import { hashPassword, requireCustomerAuth } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import {
  buildCustomerBillMessage,
  buildOwnerNewOrderMessage,
  dispatchOrderConfirmedNotifications,
} from '../services/notifications.js';
import { generateCustomerReceiptPdfBuffer } from '../services/pdfReceipt.js';
import {
  createRazorpayOrder,
  fetchRazorpayPayment,
  verifyRazorpaySignature,
} from '../services/razorpay.js';
import { emitStaffEvent } from '../services/realtime.js';
import { getRawSettingsMap } from '../services/settingsHelper.js';
import {
  addMinutesIso,
  computeDefaultPrepMinutes,
  formatOrderSeq,
  formatWhatsAppE164,
  getShopDateParts,
  normalizeMobile,
  roundMoney,
} from '../utils/formatters.js';

function buildSlipShareLinks(order, settings) {
  const customerText = buildCustomerBillMessage(order, settings);
  const ownerText = buildOwnerNewOrderMessage(order, settings);
  const custPhone = formatWhatsAppE164(order.whatsapp_number || order.customer_phone);
  const ownerPhone = formatWhatsAppE164(settings.owner_whatsapp || '+919215211025');
  return {
    whatsappShareText: customerText,
    ownerWhatsappText: ownerText,
    customerWhatsappUrl: custPhone
      ? `https://wa.me/${custPhone}?text=${encodeURIComponent(customerText)}`
      : `https://wa.me/?text=${encodeURIComponent(customerText)}`,
    ownerWhatsappUrl: `https://wa.me/${ownerPhone}?text=${encodeURIComponent(ownerText)}`,
  };
}

const router = express.Router();

const checkoutLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many checkout requests. Please wait a moment.' },
});

const ALLOWED_TYPES = new Set(['Takeaway', 'Home Delivery', 'Dine-in']);
const ALLOWED_METHODS = new Set(['Razorpay', 'UPI', 'Cash on Pickup', 'Cash on Delivery']);

async function hydrateCustomerOrders(db, rows) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const ph = ids.map(() => '?').join(',');
  const items = await db.all(
    `SELECT id, order_id, menu_item_id, item_name, unit_price, quantity, line_total
     FROM order_items WHERE order_id IN (${ph}) ORDER BY id ASC`,
    ids
  );
  const notifs = await db.all(
    `SELECT id, order_id, recipient_type, channel, event_type, status, created_at
     FROM notifications WHERE order_id IN (${ph}) AND recipient_type = 'customer'`,
    ids
  );

  const itemsMap = new Map();
  for (const i of items) {
    if (!itemsMap.has(i.order_id)) itemsMap.set(i.order_id, []);
    itemsMap.get(i.order_id).push({
      ...i,
      unit_price: roundMoney(i.unit_price),
      line_total: roundMoney(i.line_total),
    });
  }
  const notifMap = new Map();
  for (const n of notifs) {
    if (!notifMap.has(n.order_id)) notifMap.set(n.order_id, []);
    notifMap.get(n.order_id).push(n);
  }

  return rows.map((o) => ({
    id: o.id,
    order_number: o.order_number,
    bill_number: o.bill_number,
    order_source: o.order_source,
    order_date: o.order_date,
    display_date: o.display_date,
    display_time: o.display_time,
    customer_name: o.customer_name,
    customer_phone: o.customer_phone,
    whatsapp_number: o.whatsapp_number,
    delivery_address: o.delivery_address,
    landmark: o.landmark,
    order_type: o.order_type,
    payment_method: o.payment_method,
    payment_status: o.payment_status,
    razorpay_payment_id: o.razorpay_payment_id,
    refund_status: o.refund_status,
    order_status: o.order_status,
    prep_time_minutes: o.prep_time_minutes,
    estimated_ready_at: o.estimated_ready_at,
    subtotal: roundMoney(o.subtotal),
    discount_amount: roundMoney(o.discount_amount),
    delivery_charge: roundMoney(o.delivery_charge),
    tax_rate: roundMoney(o.tax_rate),
    tax_amount: roundMoney(o.tax_amount),
    grand_total: roundMoney(o.grand_total),
    notes: o.notes,
    rejection_reason: o.rejection_reason,
    created_at: o.created_at,
    updated_at: o.updated_at,
    items: itemsMap.get(o.id) || [],
    notifications: notifMap.get(o.id) || [],
  }));
}

router.post(
  '/checkout',
  requireCustomerAuth,
  checkoutLimiter,
  asyncHandler(async (req, res) => {
    const {
      items,
      customer_name,
      customer_phone,
      whatsapp_number,
      order_type = 'Takeaway',
      delivery_address = '',
      landmark = '',
      payment_method = 'Cash on Pickup',
      notes = '',
      client_request_id = null,
    } = req.body || {};

    if (!Array.isArray(items) || items.length === 0) {
      throw new AppError(400, 'Your cart is empty.');
    }
    if (!ALLOWED_TYPES.has(order_type)) {
      throw new AppError(400, 'Invalid order type.');
    }
    if (!ALLOWED_METHODS.has(payment_method)) {
      throw new AppError(400, 'Unsupported payment method.');
    }

    const db = await getDb();
    const settings = await getRawSettingsMap(db);
    if (settings.online_ordering_enabled === 'false') {
      throw new AppError(400, 'Online ordering is temporarily paused by the shop.');
    }

    if (order_type === 'Home Delivery') {
      if (settings.delivery_enabled !== 'true') {
        throw new AppError(400, 'Home delivery is currently disabled by the shop.');
      }
      if (!String(delivery_address || '').trim()) {
        throw new AppError(400, 'Delivery address is required for Home Delivery.');
      }
    }

    if (payment_method === 'Cash on Delivery') {
      if (order_type !== 'Home Delivery') {
        throw new AppError(400, 'Cash on Delivery is only available for Home Delivery orders.');
      }
      if (settings.cod_enabled !== 'true') {
        throw new AppError(400, 'Cash on Delivery is disabled by the shop.');
      }
    }
    if (payment_method === 'Cash on Pickup' && settings.cash_on_pickup_enabled !== 'true') {
      throw new AppError(400, 'Cash on Pickup is disabled by the shop.');
    }

    const isGatewayPayment = payment_method === 'Razorpay' || payment_method === 'UPI';
    if (isGatewayPayment && (!settings.razorpay_key_id || !settings.razorpay_key_secret)) {
      throw new AppError(
        400,
        'Online payment gateway (Razorpay/UPI) is not yet configured by the shop. Please choose Cash on Pickup or Cash on Delivery.'
      );
    }

    const cleanReqId =
      client_request_id && String(client_request_id).trim()
        ? `cust-${req.customer.id}-${String(client_request_id).trim()}`
        : null;

    if (cleanReqId) {
      const existing = await db.get(
        'SELECT * FROM orders WHERE client_request_id = ? AND customer_id = ?',
        [cleanReqId, req.customer.id]
      );
      if (existing) {
        const [hydrated] = await hydrateCustomerOrders(db, [existing]);
        return res.status(200).json({ order: hydrated, deduplicated: true });
      }
    }

    let customerRecord = await db.get('SELECT * FROM customers WHERE id = ?', [req.customer.id]);
    if (!customerRecord && !db.persistent && req.customer.is_verified && req.customer.mobile) {
      const now = new Date().toISOString();
      await db.run(
        `INSERT INTO customers (
          full_name, mobile, whatsapp_number, email, password_hash, is_verified, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 1, 1, ?, ?)
        ON CONFLICT(mobile) DO NOTHING`,
        [
          req.customer.full_name || customer_name || 'Customer',
          req.customer.mobile,
          req.customer.whatsapp_number || req.customer.mobile,
          req.customer.email || '',
          hashPassword(crypto.randomBytes(16).toString('hex')),
          now,
          now,
        ]
      );
      customerRecord = await db.get('SELECT * FROM customers WHERE mobile = ?', [
        req.customer.mobile,
      ]);
    }
    if (!customerRecord || !customerRecord.is_verified) {
      throw new AppError(403, 'Verified customer account required.');
    }
    const effectiveCustomerId = customerRecord.id;

    const cleanName = String(customer_name || customerRecord.full_name).trim();
    const cleanPhone = normalizeMobile(customer_phone || customerRecord.mobile);
    const cleanWa = normalizeMobile(whatsapp_number || customerRecord.whatsapp_number || cleanPhone);

    const createdId = await db.transaction(async (tx) => {
      if (cleanReqId) {
        const dupInTx = await tx.get('SELECT id FROM orders WHERE client_request_id = ?', [
          cleanReqId,
        ]);
        if (dupInTx) return dupInTx.id;
      }

      const timeZone = settings.timezone || 'Asia/Kolkata';
      const { isoDate, displayDate, displayTime, isoTimestamp } = getShopDateParts(
        new Date(),
        timeZone
      );

      let subtotal = 0;
      const resolvedItems = [];

      for (const reqItem of items) {
        const qty = Math.floor(Number(reqItem.quantity));
        if (!Number.isFinite(qty) || qty < 1 || qty > 200) {
          throw new AppError(400, 'Each item quantity must be between 1 and 200.');
        }
        const menuItem = await tx.get('SELECT * FROM menu_items WHERE id = ?', [
          Number(reqItem.menu_item_id),
        ]);
        if (!menuItem || !menuItem.is_active || !menuItem.is_available) {
          throw new AppError(
            400,
            `${menuItem ? menuItem.name : 'Selected item'} is currently unavailable.`
          );
        }
        if (menuItem.stock_qty !== null && menuItem.stock_qty !== undefined) {
          const avail = Number(menuItem.stock_qty);
          if (avail < qty) {
            throw new AppError(400, `Only ${avail} left for ${menuItem.name}.`);
          }
          const nextStock = avail - qty;
          await tx.run(
            'UPDATE menu_items SET stock_qty = ?, is_available = ?, updated_at = ? WHERE id = ?',
            [nextStock, nextStock > 0 ? 1 : 0, isoTimestamp, menuItem.id]
          );
        }
        const unitPrice = roundMoney(menuItem.price);
        const lineTotal = roundMoney(unitPrice * qty);
        subtotal = roundMoney(subtotal + lineTotal);
        resolvedItems.push({
          menu_item_id: menuItem.id,
          item_name: menuItem.name,
          unit_price: unitPrice,
          quantity: qty,
          line_total: lineTotal,
        });
      }

      const freeThreshold = Number(settings.free_delivery_above || 0);
      const baseDelivery = Number(settings.delivery_charge || 0);
      const deliveryCharge =
        order_type === 'Home Delivery' && (freeThreshold <= 0 || subtotal < freeThreshold)
          ? roundMoney(baseDelivery)
          : 0;

      const gstEnabled = settings.gst_enabled === 'true';
      const taxRate = gstEnabled ? Math.max(0, Number(settings.gst_rate || 0)) : 0;
      const taxAmount = taxRate > 0 ? roundMoney((subtotal * taxRate) / 100) : 0;
      const grandTotal = roundMoney(subtotal + deliveryCharge + taxAmount);

      const prepMins = computeDefaultPrepMinutes(resolvedItems, settings);
      const estimatedReadyAt = addMinutesIso(isoTimestamp, prepMins);

      await tx.run("INSERT INTO counters (name, value) VALUES ('order', 0) ON CONFLICT(name) DO NOTHING");
      await tx.run("INSERT INTO counters (name, value) VALUES ('bill', 0) ON CONFLICT(name) DO NOTHING");
      await tx.run("UPDATE counters SET value = value + 1 WHERE name = 'order'");
      await tx.run("UPDATE counters SET value = value + 1 WHERE name = 'bill'");

      const ordCnt = await tx.get("SELECT value FROM counters WHERE name = 'order'");
      const billCnt = await tx.get("SELECT value FROM counters WHERE name = 'bill'");
      const orderNumber = formatOrderSeq('ORD', Number(ordCnt.value));
      const billNumber = formatOrderSeq('BILL', Number(billCnt.value));

      const paymentStatus = isGatewayPayment ? 'Pending Verification' : 'Unpaid';

      const ins = await tx.run(
        `INSERT INTO orders (
          order_number, bill_number, order_source, customer_id, order_date, display_date, display_time,
          customer_name, customer_phone, whatsapp_number, delivery_address, landmark,
          order_type, payment_method, payment_status, payment_gateway,
          order_status, prep_time_minutes, estimated_ready_at,
          subtotal, discount_type, discount_value, discount_amount, delivery_charge,
          tax_rate, tax_amount, grand_total, notes, created_by, client_request_id,
          created_at, updated_at
        ) VALUES (?, ?, 'online', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Order Received', ?, ?, ?, 'flat', 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          orderNumber,
          billNumber,
          effectiveCustomerId,
          isoDate,
          displayDate,
          displayTime,
          cleanName,
          cleanPhone,
          cleanWa,
          String(delivery_address || '').trim(),
          String(landmark || '').trim(),
          order_type,
          payment_method,
          paymentStatus,
          isGatewayPayment ? 'razorpay' : 'offline_cash',
          prepMins,
          estimatedReadyAt,
          subtotal,
          deliveryCharge,
          roundMoney(taxRate),
          taxAmount,
          grandTotal,
          String(notes || '').trim(),
          `customer:${req.customer.id}`,
          cleanReqId,
          isoTimestamp,
          isoTimestamp,
        ]
      );

      for (const item of resolvedItems) {
        await tx.run(
          `INSERT INTO order_items (
            order_id, menu_item_id, item_name, unit_price, quantity, line_total, is_custom
          ) VALUES (?, ?, ?, ?, ?, ?, 0)`,
          [ins.lastInsertRowid, item.menu_item_id, item.item_name, item.unit_price, item.quantity, item.line_total]
        );
      }

      return ins.lastInsertRowid;
    });

    const row = await db.get('SELECT * FROM orders WHERE id = ?', [createdId]);
    const [order] = await hydrateCustomerOrders(db, [row]);

    if (isGatewayPayment) {
      try {
        const rpOrder = await createRazorpayOrder({
          amountPaise: Math.round(order.grand_total * 100),
          receipt: order.order_number,
          notes: {
            order_number: order.order_number,
            bill_number: order.bill_number,
            customer_mobile: cleanPhone,
          },
          keyId: settings.razorpay_key_id,
          keySecret: settings.razorpay_key_secret,
        });
        await db.run('UPDATE orders SET razorpay_order_id = ? WHERE id = ?', [
          rpOrder.id,
          order.id,
        ]);
        order.razorpay_order_id = rpOrder.id;
        return res.status(201).json({
          order,
          requiresPayment: true,
          razorpay: {
            orderId: rpOrder.id,
            amountPaise: rpOrder.amount,
            currency: rpOrder.currency || 'INR',
            keyId: settings.razorpay_key_id,
          },
        });
      } catch (err) {
        // Mark order failed if gateway order creation fails so it is never treated as paid
        await db.run(
          "UPDATE orders SET payment_status = 'Failed', order_status = 'Cancelled', cancel_reason = ? WHERE id = ?",
          [`Payment gateway error: ${err.message}`, order.id]
        );
        throw new AppError(502, `Could not initiate Razorpay payment: ${err.message}`);
      }
    }

    // Cash on Pickup / COD: confirmed immediately
    await dispatchOrderConfirmedNotifications(db, order, settings);
    const refreshedRow = await db.get('SELECT * FROM orders WHERE id = ?', [order.id]);
    const [hydrated] = await hydrateCustomerOrders(db, [refreshedRow]);
    emitStaffEvent('staff:order_created', { order: hydrated });

    res.status(201).json({
      order: hydrated,
      requiresPayment: false,
      ...buildSlipShareLinks(hydrated, settings),
    });
  })
);

router.post(
  '/:id/verify-razorpay',
  requireCustomerAuth,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      throw new AppError(400, 'Missing Razorpay payment verification parameters.');
    }

    const db = await getDb();
    const row = await db.get('SELECT * FROM orders WHERE id = ? AND customer_id = ?', [
      id,
      req.customer.id,
    ]);
    if (!row) throw new AppError(404, 'Order not found.');
    if (row.razorpay_order_id && row.razorpay_order_id !== razorpay_order_id) {
      throw new AppError(400, 'Razorpay order ID mismatch.');
    }
    if (row.payment_status === 'Paid') {
      const [already] = await hydrateCustomerOrders(db, [row]);
      return res.json({ order: already });
    }

    const settings = await getRawSettingsMap(db);
    const sigOk = verifyRazorpaySignature({
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature,
      keySecret: settings.razorpay_key_secret,
    });
    if (!sigOk) {
      throw new AppError(400, 'Payment signature verification failed. Order cannot be marked as paid.');
    }

    // Verify payment status & amount directly with Razorpay API
    const paymentDetails = await fetchRazorpayPayment({
      paymentId: razorpay_payment_id,
      keyId: settings.razorpay_key_id,
      keySecret: settings.razorpay_key_secret,
    });
    const expectedPaise = Math.round(Number(row.grand_total) * 100);
    if (
      !['captured', 'authorized'].includes(paymentDetails.status) ||
      Number(paymentDetails.amount) !== expectedPaise
    ) {
      throw new AppError(400, 'Gateway payment status or amount mismatch.');
    }

    const now = new Date().toISOString();
    await db.run(
      `UPDATE orders
       SET payment_status = 'Paid', razorpay_payment_id = ?, razorpay_signature = ?, updated_at = ?
       WHERE id = ? AND customer_id = ?`,
      [razorpay_payment_id, razorpay_signature, now, id, req.customer.id]
    );

    const updatedRow = await db.get('SELECT * FROM orders WHERE id = ?', [id]);
    const [hydrated] = await hydrateCustomerOrders(db, [updatedRow]);
    await dispatchOrderConfirmedNotifications(db, hydrated, settings);

    const finalRow = await db.get('SELECT * FROM orders WHERE id = ?', [id]);
    const [finalOrder] = await hydrateCustomerOrders(db, [finalRow]);
    emitStaffEvent('staff:order_created', { order: finalOrder });

    res.json({
      order: finalOrder,
      ...buildSlipShareLinks(finalOrder, settings),
    });
  })
);

router.get(
  '/',
  requireCustomerAuth,
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const rows = await db.all(
      'SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 100',
      [req.customer.id]
    );
    const orders = await hydrateCustomerOrders(db, rows);
    res.json({ orders });
  })
);

router.get(
  '/:id',
  requireCustomerAuth,
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const row = await db.get('SELECT * FROM orders WHERE id = ? AND customer_id = ?', [
      Number(req.params.id),
      req.customer.id,
    ]);
    if (!row) throw new AppError(404, 'Order not found.');
    const [order] = await hydrateCustomerOrders(db, [row]);
    const settings = await getRawSettingsMap(db);
    res.json({
      order,
      ...buildSlipShareLinks(order, settings),
    });
  })
);

router.get(
  '/:id/receipt.pdf',
  requireCustomerAuth,
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const row = await db.get('SELECT * FROM orders WHERE id = ? AND customer_id = ?', [
      Number(req.params.id),
      req.customer.id,
    ]);
    if (!row) throw new AppError(404, 'Order not found.');
    const [order] = await hydrateCustomerOrders(db, [row]);
    const settings = await getRawSettingsMap(db);
    const pdfBuffer = await generateCustomerReceiptPdfBuffer(order, settings);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${order.bill_number}-${order.order_number}.pdf"`
    );
    res.send(pdfBuffer);
  })
);

export default router;
