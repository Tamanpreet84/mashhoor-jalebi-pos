import express from 'express';
import { getDb } from '../db/index.js';
import {
  requirePasswordChanged,
  requireStaffAuth,
  requireStaffRole,
} from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import {
  dispatchCustomerStatusUpdate,
  dispatchOrderConfirmedNotifications,
} from '../services/notifications.js';
import { generateCustomerReceiptPdfBuffer } from '../services/pdfReceipt.js';
import { refundRazorpayPayment } from '../services/razorpay.js';
import { emitCustomerOrderEvent, emitStaffEvent } from '../services/realtime.js';
import { getRawSettingsMap } from '../services/settingsHelper.js';
import {
  addMinutesIso,
  computeDefaultPrepMinutes,
  formatOrderSeq,
  getShopDateParts,
  roundMoney,
} from '../utils/formatters.js';

const router = express.Router();
router.use(requireStaffAuth, requirePasswordChanged, requireStaffRole('owner', 'cashier'));

const ORDER_TYPES = new Set(['Takeaway', 'Home Delivery', 'Dine-in']);
const ORDER_STATUSES = new Set([
  'Order Received',
  'Order Accepted',
  'Preparing',
  'Ready for Pickup',
  'Out for Delivery',
  'Completed',
]);

async function attachItemsAndNotifications(db, orders) {
  if (!orders.length) return [];
  const ids = orders.map((o) => o.id);
  const ph = ids.map(() => '?').join(',');
  const items = await db.all(
    `SELECT * FROM order_items WHERE order_id IN (${ph}) ORDER BY id ASC`,
    ids
  );
  const notifs = await db.all(
    `SELECT id, order_id, recipient_type, recipient_phone, channel, event_type, status, error_message, created_at
     FROM notifications WHERE order_id IN (${ph}) ORDER BY id ASC`,
    ids
  );

  const itemsMap = new Map();
  for (const i of items) {
    if (!itemsMap.has(i.order_id)) itemsMap.set(i.order_id, []);
    itemsMap.get(i.order_id).push({
      ...i,
      unit_price: roundMoney(i.unit_price),
      line_total: roundMoney(i.line_total),
      is_custom: Boolean(i.is_custom),
    });
  }

  const notifMap = new Map();
  for (const n of notifs) {
    if (!notifMap.has(n.order_id)) notifMap.set(n.order_id, []);
    notifMap.get(n.order_id).push(n);
  }

  return orders.map((o) => ({
    ...o,
    subtotal: roundMoney(o.subtotal),
    discount_value: roundMoney(o.discount_value),
    discount_amount: roundMoney(o.discount_amount),
    delivery_charge: roundMoney(o.delivery_charge),
    tax_rate: roundMoney(o.tax_rate),
    tax_amount: roundMoney(o.tax_amount),
    grand_total: roundMoney(o.grand_total),
    items: itemsMap.get(o.id) || [],
    notifications: notifMap.get(o.id) || [],
  }));
}

async function insertCounterOrderTx(tx, settings, payload, actorUsername) {
  const {
    items,
    customer_name = '',
    customer_phone = '',
    whatsapp_number = '',
    delivery_address = '',
    landmark = '',
    order_type = 'Takeaway',
    payment_method = 'Cash',
    payment_status = 'Paid',
    discount_type = 'flat',
    discount_value = 0,
    notes = '',
    client_request_id = null,
    offline_ref = null,
    created_at_override = null,
    display_date_override = null,
    display_time_override = null,
    order_date_override = null,
    isSync = false,
  } = payload;

  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError(400, 'Order must contain at least one item.');
  }
  if (!ORDER_TYPES.has(order_type)) {
    throw new AppError(400, 'Invalid order type.');
  }

  const cleanReqId =
    client_request_id && String(client_request_id).trim()
      ? String(client_request_id).trim()
      : null;

  if (cleanReqId) {
    const dup = await tx.get('SELECT id FROM orders WHERE client_request_id = ?', [cleanReqId]);
    if (dup) return { id: dup.id, deduplicated: true };
  }

  const timeZone = settings.timezone || 'Asia/Kolkata';
  const nowParts = getShopDateParts(
    created_at_override ? new Date(created_at_override) : new Date(),
    timeZone
  );
  const isoDate = order_date_override || nowParts.isoDate;
  const displayDate = display_date_override || nowParts.displayDate;
  const displayTime = display_time_override || nowParts.displayTime;
  const createdAt = created_at_override || nowParts.isoTimestamp;
  const updatedAt = new Date().toISOString();

  let subtotal = 0;
  const resolvedItems = [];

  for (const rawItem of items) {
    const qty = Math.floor(Number(rawItem.quantity));
    if (!Number.isFinite(qty) || qty < 1 || qty > 1000) {
      throw new AppError(400, 'Item quantity must be between 1 and 1000.');
    }

    if (rawItem.menu_item_id && !rawItem.is_custom) {
      const menuItem = await tx.get('SELECT * FROM menu_items WHERE id = ?', [
        Number(rawItem.menu_item_id),
      ]);
      if (menuItem && menuItem.is_active) {
        if (!isSync && !menuItem.is_available) {
          throw new AppError(400, `"${menuItem.name}" is marked unavailable.`);
        }
        if (menuItem.stock_qty !== null && menuItem.stock_qty !== undefined) {
          const avail = Number(menuItem.stock_qty);
          if (!isSync && avail < qty) {
            throw new AppError(400, `Insufficient stock for "${menuItem.name}".`);
          }
          const nextStock = Math.max(0, avail - qty);
          await tx.run(
            'UPDATE menu_items SET stock_qty = ?, is_available = ?, updated_at = ? WHERE id = ?',
            [nextStock, nextStock > 0 ? 1 : 0, updatedAt, menuItem.id]
          );
        }
        const unitPrice = roundMoney(isSync && rawItem.unit_price !== undefined ? rawItem.unit_price : menuItem.price);
        const lineTotal = roundMoney(unitPrice * qty);
        subtotal = roundMoney(subtotal + lineTotal);
        resolvedItems.push({
          menu_item_id: menuItem.id,
          item_name: menuItem.name,
          unit_price: unitPrice,
          quantity: qty,
          line_total: lineTotal,
          is_custom: 0,
        });
      } else if (isSync) {
        const fallbackPrice = roundMoney(rawItem.unit_price || 0);
        const lineTotal = roundMoney(fallbackPrice * qty);
        subtotal = roundMoney(subtotal + lineTotal);
        resolvedItems.push({
          menu_item_id: null,
          item_name: String(rawItem.item_name || 'Item'),
          unit_price: fallbackPrice,
          quantity: qty,
          line_total: lineTotal,
          is_custom: 1,
        });
      } else {
        throw new AppError(400, 'Selected menu item is inactive or missing.');
      }
    } else {
      const customName = String(rawItem.item_name || '').trim();
      const customPrice = Number(rawItem.unit_price);
      if (!customName || !Number.isFinite(customPrice) || customPrice < 0) {
        throw new AppError(400, 'Custom item requires a valid name and non-negative price.');
      }
      const unitPrice = roundMoney(customPrice);
      const lineTotal = roundMoney(unitPrice * qty);
      subtotal = roundMoney(subtotal + lineTotal);
      resolvedItems.push({
        menu_item_id: null,
        item_name: customName,
        unit_price: unitPrice,
        quantity: qty,
        line_total: lineTotal,
        is_custom: 1,
      });
    }
  }

  const rawDisc = Math.max(0, Number(discount_value) || 0);
  const cleanDiscType = discount_type === 'percent' ? 'percent' : 'flat';
  const discountAmount =
    cleanDiscType === 'percent'
      ? roundMoney((subtotal * Math.min(100, rawDisc)) / 100)
      : roundMoney(Math.min(subtotal, rawDisc));

  const gstEnabled = settings.gst_enabled === 'true';
  const taxRate = gstEnabled ? Math.max(0, Number(settings.gst_rate || 0)) : 0;
  const taxable = Math.max(0, roundMoney(subtotal - discountAmount));
  const taxAmount = taxRate > 0 ? roundMoney((taxable * taxRate) / 100) : 0;
  const grandTotal = roundMoney(taxable + taxAmount);

  const prepMins = computeDefaultPrepMinutes(resolvedItems, settings);
  const estimatedReadyAt = addMinutesIso(createdAt, prepMins);

  await tx.run("INSERT INTO counters (name, value) VALUES ('order', 0) ON CONFLICT(name) DO NOTHING");
  await tx.run("INSERT INTO counters (name, value) VALUES ('bill', 0) ON CONFLICT(name) DO NOTHING");
  await tx.run("UPDATE counters SET value = value + 1 WHERE name = 'order'");
  await tx.run("UPDATE counters SET value = value + 1 WHERE name = 'bill'");

  const ordCnt = await tx.get("SELECT value FROM counters WHERE name = 'order'");
  const billCnt = await tx.get("SELECT value FROM counters WHERE name = 'bill'");
  const orderNumber = formatOrderSeq('ORD', Number(ordCnt.value));
  const billNumber = formatOrderSeq('BILL', Number(billCnt.value));

  const ins = await tx.run(
    `INSERT INTO orders (
      order_number, bill_number, offline_ref, order_source, order_date, display_date, display_time,
      customer_name, customer_phone, whatsapp_number, delivery_address, landmark,
      order_type, payment_method, payment_status, payment_gateway,
      order_status, prep_time_minutes, estimated_ready_at,
      subtotal, discount_type, discount_value, discount_amount, delivery_charge,
      tax_rate, tax_amount, grand_total, notes, created_by, client_request_id,
      synced_at, created_at, updated_at
    ) VALUES (?, ?, ?, 'counter', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'counter', 'Order Received', ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      orderNumber,
      billNumber,
      offline_ref || null,
      isoDate,
      displayDate,
      displayTime,
      String(customer_name || '').trim(),
      String(customer_phone || '').trim(),
      String(whatsapp_number || customer_phone || '').trim(),
      String(delivery_address || '').trim(),
      String(landmark || '').trim(),
      order_type,
      String(payment_method || 'Cash').trim(),
      payment_status === 'Unpaid' ? 'Unpaid' : 'Paid',
      prepMins,
      estimatedReadyAt,
      subtotal,
      cleanDiscType,
      roundMoney(rawDisc),
      discountAmount,
      roundMoney(taxRate),
      taxAmount,
      grandTotal,
      String(notes || '').trim(),
      actorUsername,
      cleanReqId,
      isSync ? updatedAt : null,
      createdAt,
      updatedAt,
    ]
  );

  for (const item of resolvedItems) {
    await tx.run(
      `INSERT INTO order_items (
        order_id, menu_item_id, item_name, unit_price, quantity, line_total, is_custom
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        ins.lastInsertRowid,
        item.menu_item_id,
        item.item_name,
        item.unit_price,
        item.quantity,
        item.line_total,
        item.is_custom,
      ]
    );
  }

  return { id: ins.lastInsertRowid, deduplicated: false };
}

router.get(
  '/kitchen/active',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const settings = await getRawSettingsMap(db);
    const { isoDate } = getShopDateParts(new Date(), settings.timezone || 'Asia/Kolkata');
    const includeCompleted = req.query.includeCompleted === 'true';

    const statuses = includeCompleted
      ? ['Order Received', 'Order Accepted', 'Preparing', 'Ready for Pickup', 'Out for Delivery', 'Completed']
      : ['Order Received', 'Order Accepted', 'Preparing', 'Ready for Pickup', 'Out for Delivery'];
    const ph = statuses.map(() => '?').join(',');

    const orders = await db.all(
      `SELECT id, order_number, bill_number, order_source, order_date, display_date, display_time,
              order_type, order_status, prep_time_minutes, estimated_ready_at, notes, created_at, updated_at
       FROM orders
       WHERE order_status IN (${ph})
         AND (order_status != 'Completed' OR order_date = ?)
       ORDER BY id ASC`,
      [...statuses, isoDate]
    );

    if (!orders.length) return res.json({ orders: [] });

    const ids = orders.map((o) => o.id);
    const itemPh = ids.map(() => '?').join(',');
    const items = await db.all(
      `SELECT id, order_id, item_name, quantity, is_custom FROM order_items WHERE order_id IN (${itemPh}) ORDER BY id ASC`,
      ids
    );
    const map = new Map();
    for (const i of items) {
      if (!map.has(i.order_id)) map.set(i.order_id, []);
      map.get(i.order_id).push({ ...i, is_custom: Boolean(i.is_custom) });
    }

    res.json({
      orders: orders.map((o) => ({ ...o, items: map.get(o.id) || [] })),
    });
  })
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const {
      search,
      date,
      source = 'all',
      paymentMethod = 'all',
      paymentStatus = 'all',
      orderStatus = 'all',
      limit = '150',
      offset = '0',
    } = req.query;

    const conditions = [];
    const params = [];

    if (search && String(search).trim()) {
      const q = `%${String(search).trim()}%`;
      conditions.push(
        '(order_number LIKE ? OR bill_number LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ? OR COALESCE(offline_ref, \'\') LIKE ?)'
      );
      params.push(q, q, q, q, q);
    }
    if (date) {
      conditions.push('order_date = ?');
      params.push(String(date));
    }
    if (source !== 'all') {
      conditions.push('order_source = ?');
      params.push(String(source));
    }
    if (paymentMethod !== 'all') {
      conditions.push('payment_method = ?');
      params.push(String(paymentMethod));
    }
    if (paymentStatus !== 'all') {
      conditions.push('payment_status = ?');
      params.push(String(paymentStatus));
    }
    if (orderStatus !== 'all') {
      conditions.push('order_status = ?');
      params.push(String(orderStatus));
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const safeLimit = Math.min(500, Math.max(1, Number(limit) || 150));
    const safeOffset = Math.max(0, Number(offset) || 0);

    const countRow = await db.get(`SELECT COUNT(*) as total FROM orders ${where}`, params);
    const rows = await db.all(
      `SELECT * FROM orders ${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
      [...params, safeLimit, safeOffset]
    );
    const orders = await attachItemsAndNotifications(db, rows);
    res.json({ orders, total: Number(countRow?.total || 0) });
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const settings = await getRawSettingsMap(db);
    const result = await db.transaction((tx) =>
      insertCounterOrderTx(tx, settings, req.body || {}, req.staff.username)
    );
    const row = await db.get('SELECT * FROM orders WHERE id = ?', [result.id]);
    const [order] = await attachItemsAndNotifications(db, [row]);
    if (!result.deduplicated) {
      emitStaffEvent('staff:order_created', { order });
    }
    res.status(result.deduplicated ? 200 : 201).json({
      order,
      deduplicated: result.deduplicated,
    });
  })
);

router.post(
  '/sync',
  asyncHandler(async (req, res) => {
    const incoming = req.body?.orders;
    if (!Array.isArray(incoming)) {
      throw new AppError(400, 'Expected orders array for sync.');
    }

    const db = await getDb();
    const settings = await getRawSettingsMap(db);
    const results = [];

    for (const rawOrder of incoming) {
      try {
        const resTx = await db.transaction((tx) =>
          insertCounterOrderTx(
            tx,
            settings,
            {
              ...rawOrder,
              isSync: true,
            },
            req.staff.username
          )
        );
        const row = await db.get('SELECT * FROM orders WHERE id = ?', [resTx.id]);
        const [hydrated] = await attachItemsAndNotifications(db, [row]);
        if (!resTx.deduplicated) {
          emitStaffEvent('staff:order_created', { order: hydrated });
        }
        results.push({
          client_request_id: rawOrder.client_request_id,
          offline_ref: rawOrder.offline_ref,
          status: resTx.deduplicated ? 'duplicate_skipped' : 'synced',
          order: hydrated,
        });
      } catch (err) {
        results.push({
          client_request_id: rawOrder.client_request_id,
          offline_ref: rawOrder.offline_ref,
          status: 'conflict',
          error: err.message,
        });
      }
    }

    res.json({ ok: true, results });
  })
);

router.post(
  '/:id/accept',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const prepMins = req.body?.prep_time_minutes ? Number(req.body.prep_time_minutes) : null;
    const db = await getDb();
    const order = await db.get('SELECT * FROM orders WHERE id = ?', [id]);
    if (!order) throw new AppError(404, 'Order not found.');
    if (['Cancelled', 'Rejected', 'Completed'].includes(order.order_status)) {
      throw new AppError(400, `Cannot accept order in status "${order.order_status}".`);
    }

    const nextPrep = prepMins && prepMins > 0 ? prepMins : order.prep_time_minutes || 15;
    const now = new Date().toISOString();
    const estReady = addMinutesIso(now, nextPrep);

    await db.run(
      `UPDATE orders
       SET order_status = 'Order Accepted', prep_time_minutes = ?, estimated_ready_at = ?, updated_at = ?
       WHERE id = ?`,
      [nextPrep, estReady, now, id]
    );

    const row = await db.get('SELECT * FROM orders WHERE id = ?', [id]);
    const [hydrated] = await attachItemsAndNotifications(db, [row]);
    const settings = await getRawSettingsMap(db);
    await dispatchCustomerStatusUpdate(db, hydrated, settings);

    emitStaffEvent('staff:order_updated', { order: hydrated });
    emitCustomerOrderEvent(hydrated.customer_id, 'customer:order_updated', { order: hydrated });

    res.json({ order: hydrated });
  })
);

router.post(
  '/:id/reject',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const reason = String(req.body?.reason || 'Order rejected by shop').trim();
    const db = await getDb();
    const settings = await getRawSettingsMap(db);

    const order = await db.get('SELECT * FROM orders WHERE id = ?', [id]);
    if (!order) throw new AppError(404, 'Order not found.');
    if (['Cancelled', 'Rejected', 'Completed'].includes(order.order_status)) {
      throw new AppError(400, `Cannot reject order in status "${order.order_status}".`);
    }

    let refundId = '';
    let refundStatus = '';
    if (order.payment_status === 'Paid' && order.razorpay_payment_id) {
      const refRes = await refundRazorpayPayment({
        paymentId: order.razorpay_payment_id,
        amountPaise: Math.round(Number(order.grand_total) * 100),
        notes: { reason, order_number: order.order_number },
        keyId: settings.razorpay_key_id,
        keySecret: settings.razorpay_key_secret,
      });
      refundId = refRes.refundId || '';
      refundStatus = refRes.status || 'failed';
    }

    const now = new Date().toISOString();
    await db.transaction(async (tx) => {
      await tx.run(
        `UPDATE orders
         SET order_status = 'Rejected',
             rejection_reason = ?,
             refund_id = ?,
             refund_status = ?,
             payment_status = CASE WHEN ? != '' THEN 'Refunded' ELSE payment_status END,
             cancelled_at = ?,
             updated_at = ?
         WHERE id = ?`,
        [reason, refundId, refundStatus, refundId, now, now, id]
      );

      const orderItems = await tx.all(
        'SELECT menu_item_id, quantity FROM order_items WHERE order_id = ? AND menu_item_id IS NOT NULL',
        [id]
      );
      for (const oi of orderItems) {
        const mi = await tx.get('SELECT id, stock_qty FROM menu_items WHERE id = ?', [
          oi.menu_item_id,
        ]);
        if (mi && mi.stock_qty !== null && mi.stock_qty !== undefined) {
          await tx.run(
            'UPDATE menu_items SET stock_qty = ?, is_available = 1, updated_at = ? WHERE id = ?',
            [Number(mi.stock_qty) + Number(oi.quantity), now, mi.id]
          );
        }
      }
    });

    const row = await db.get('SELECT * FROM orders WHERE id = ?', [id]);
    const [hydrated] = await attachItemsAndNotifications(db, [row]);
    await dispatchCustomerStatusUpdate(db, hydrated, settings);

    emitStaffEvent('staff:order_updated', { order: hydrated });
    emitCustomerOrderEvent(hydrated.customer_id, 'customer:order_updated', { order: hydrated });

    res.json({ order: hydrated });
  })
);

router.patch(
  '/:id/status',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { status, prep_time_minutes } = req.body || {};
    if (status && !ORDER_STATUSES.has(status)) {
      throw new AppError(400, 'Invalid order status.');
    }

    const db = await getDb();
    const order = await db.get('SELECT * FROM orders WHERE id = ?', [id]);
    if (!order) throw new AppError(404, 'Order not found.');
    if (['Cancelled', 'Rejected'].includes(order.order_status)) {
      throw new AppError(400, `Cannot modify a ${order.order_status.toLowerCase()} order.`);
    }

    const now = new Date().toISOString();
    const nextStatus = status || order.order_status;
    const nextPrep =
      prep_time_minutes !== undefined && Number(prep_time_minutes) > 0
        ? Number(prep_time_minutes)
        : order.prep_time_minutes;
    const estReady =
      prep_time_minutes !== undefined
        ? addMinutesIso(order.created_at || now, nextPrep)
        : order.estimated_ready_at;

    await db.run(
      `UPDATE orders
       SET order_status = ?, prep_time_minutes = ?, estimated_ready_at = ?, updated_at = ?
       WHERE id = ?`,
      [nextStatus, nextPrep, estReady, now, id]
    );

    const row = await db.get('SELECT * FROM orders WHERE id = ?', [id]);
    const [hydrated] = await attachItemsAndNotifications(db, [row]);
    const settings = await getRawSettingsMap(db);
    if (hydrated.order_source === 'online' && status) {
      await dispatchCustomerStatusUpdate(db, hydrated, settings);
    }

    emitStaffEvent('staff:order_updated', { order: hydrated });
    emitCustomerOrderEvent(hydrated.customer_id, 'customer:order_updated', { order: hydrated });

    res.json({ order: hydrated });
  })
);

router.patch(
  '/:id/payment',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { payment_method, payment_status } = req.body || {};
    const db = await getDb();
    const order = await db.get('SELECT * FROM orders WHERE id = ?', [id]);
    if (!order) throw new AppError(404, 'Order not found.');
    if (['Cancelled', 'Rejected'].includes(order.order_status)) {
      throw new AppError(400, 'Cannot modify payment of cancelled/rejected order.');
    }

    const now = new Date().toISOString();
    await db.run(
      'UPDATE orders SET payment_method = ?, payment_status = ?, updated_at = ? WHERE id = ?',
      [
        payment_method || order.payment_method,
        payment_status || order.payment_status,
        now,
        id,
      ]
    );

    const row = await db.get('SELECT * FROM orders WHERE id = ?', [id]);
    const [hydrated] = await attachItemsAndNotifications(db, [row]);
    emitStaffEvent('staff:order_updated', { order: hydrated });
    emitCustomerOrderEvent(hydrated.customer_id, 'customer:order_updated', { order: hydrated });

    res.json({ order: hydrated });
  })
);

router.post(
  '/:id/cancel',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const reason = String(req.body?.reason || '').trim();
    const db = await getDb();
    const order = await db.get('SELECT * FROM orders WHERE id = ?', [id]);
    if (!order) throw new AppError(404, 'Order not found.');
    if (order.order_status === 'Cancelled') {
      throw new AppError(400, 'Order is already cancelled.');
    }

    const now = new Date().toISOString();
    await db.transaction(async (tx) => {
      await tx.run(
        "UPDATE orders SET order_status = 'Cancelled', cancel_reason = ?, cancelled_at = ?, updated_at = ? WHERE id = ?",
        [reason, now, now, id]
      );
      const orderItems = await tx.all(
        'SELECT menu_item_id, quantity FROM order_items WHERE order_id = ? AND menu_item_id IS NOT NULL',
        [id]
      );
      for (const oi of orderItems) {
        const mi = await tx.get('SELECT id, stock_qty FROM menu_items WHERE id = ?', [
          oi.menu_item_id,
        ]);
        if (mi && mi.stock_qty !== null && mi.stock_qty !== undefined) {
          await tx.run(
            'UPDATE menu_items SET stock_qty = ?, is_available = 1, updated_at = ? WHERE id = ?',
            [Number(mi.stock_qty) + Number(oi.quantity), now, mi.id]
          );
        }
      }
    });

    const row = await db.get('SELECT * FROM orders WHERE id = ?', [id]);
    const [hydrated] = await attachItemsAndNotifications(db, [row]);
    emitStaffEvent('staff:order_updated', { order: hydrated });
    emitCustomerOrderEvent(hydrated.customer_id, 'customer:order_updated', { order: hydrated });

    res.json({ order: hydrated });
  })
);

router.get(
  '/:id/receipt.pdf',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const db = await getDb();
    const row = await db.get('SELECT * FROM orders WHERE id = ?', [id]);
    if (!row) throw new AppError(404, 'Order not found.');
    const [order] = await attachItemsAndNotifications(db, [row]);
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

router.post(
  '/:id/resend-whatsapp',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const db = await getDb();
    const row = await db.get('SELECT * FROM orders WHERE id = ?', [id]);
    if (!row) throw new AppError(404, 'Order not found.');
    const [order] = await attachItemsAndNotifications(db, [row]);
    const settings = await getRawSettingsMap(db);

    // Clear previous failed/not_configured record so dispatch retries cleanly
    await db.run(
      "DELETE FROM notifications WHERE order_id = ? AND status IN ('failed', 'not_configured')",
      [id]
    );
    const results = await dispatchOrderConfirmedNotifications(db, order, settings);
    res.json({ ok: true, notifications: results });
  })
);

export default router;
