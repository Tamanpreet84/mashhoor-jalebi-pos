import express from 'express';
import { getDb } from '../db/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { formatOrderSeq, getShopDateParts, roundMoney } from '../utils/formatters.js';

const router = express.Router();

const ORDER_TYPES = new Set(['Takeaway', 'Dine-in']);
const PAYMENT_METHODS = new Set(['Cash', 'UPI', 'Card']);
const PAYMENT_STATUSES = new Set(['Paid', 'Unpaid']);
const KITCHEN_STATUSES = new Set(['New Order', 'Preparing', 'Ready', 'Completed']);

async function getSettingsMap(executor) {
  const rows = await executor.all('SELECT key, value FROM settings');
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

async function attachOrderItems(db, orders) {
  if (!orders.length) return [];
  const ids = orders.map((o) => o.id);
  const placeholders = ids.map(() => '?').join(',');
  const items = await db.all(
    `SELECT * FROM order_items WHERE order_id IN (${placeholders}) ORDER BY id ASC`,
    ids
  );
  const byOrder = new Map();
  for (const item of items) {
    if (!byOrder.has(item.order_id)) byOrder.set(item.order_id, []);
    byOrder.get(item.order_id).push({
      ...item,
      unit_price: roundMoney(item.unit_price),
      line_total: roundMoney(item.line_total),
      is_custom: Boolean(item.is_custom),
    });
  }
  return orders.map((o) => ({
    ...o,
    subtotal: roundMoney(o.subtotal),
    discount_value: roundMoney(o.discount_value),
    discount_amount: roundMoney(o.discount_amount),
    tax_rate: roundMoney(o.tax_rate),
    tax_amount: roundMoney(o.tax_amount),
    grand_total: roundMoney(o.grand_total),
    items: byOrder.get(o.id) || [],
  }));
}

// Kitchen Display feed: explicitly omits all prices, totals, payment info, and customer phone
router.get(
  '/kitchen/active',
  requireAuth,
  requireRole('admin', 'cashier', 'kitchen'),
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const settings = await getSettingsMap(db);
    const { isoDate } = getShopDateParts(new Date(), settings.timezone || 'Asia/Kolkata');
    const includeCompleted = req.query.includeCompleted !== 'false';

    const statusList = includeCompleted
      ? ['New Order', 'Preparing', 'Ready', 'Completed']
      : ['New Order', 'Preparing', 'Ready'];
    const placeholders = statusList.map(() => '?').join(',');

    const orders = await db.all(
      `SELECT id, order_number, bill_number, order_date, display_date, display_time,
              order_type, kitchen_status, notes, created_at, updated_at
       FROM orders
       WHERE kitchen_status IN (${placeholders})
         AND (kitchen_status != 'Completed' OR order_date = ?)
       ORDER BY
         CASE kitchen_status
           WHEN 'New Order' THEN 1
           WHEN 'Preparing' THEN 2
           WHEN 'Ready' THEN 3
           ELSE 4
         END ASC,
         id ASC`,
      [...statusList, isoDate]
    );

    if (!orders.length) {
      return res.json({ orders: [] });
    }

    const ids = orders.map((o) => o.id);
    const itemPlaceholders = ids.map(() => '?').join(',');
    const items = await db.all(
      `SELECT id, order_id, item_name, quantity, is_custom
       FROM order_items
       WHERE order_id IN (${itemPlaceholders})
       ORDER BY id ASC`,
      ids
    );

    const byOrder = new Map();
    for (const item of items) {
      if (!byOrder.has(item.order_id)) byOrder.set(item.order_id, []);
      byOrder.get(item.order_id).push({
        id: item.id,
        item_name: item.item_name,
        quantity: item.quantity,
        is_custom: Boolean(item.is_custom),
      });
    }

    res.json({
      orders: orders.map((o) => ({
        ...o,
        items: byOrder.get(o.id) || [],
      })),
    });
  })
);

router.get(
  '/',
  requireAuth,
  requireRole('admin', 'cashier'),
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const {
      search,
      date,
      startDate,
      endDate,
      paymentMethod,
      paymentStatus,
      kitchenStatus,
      limit = '100',
      offset = '0',
    } = req.query;

    const conditions = [];
    const params = [];

    if (search && String(search).trim()) {
      const q = `%${String(search).trim()}%`;
      conditions.push(
        '(order_number LIKE ? OR bill_number LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ?)'
      );
      params.push(q, q, q, q);
    }
    if (date) {
      conditions.push('order_date = ?');
      params.push(String(date));
    } else {
      if (startDate) {
        conditions.push('order_date >= ?');
        params.push(String(startDate));
      }
      if (endDate) {
        conditions.push('order_date <= ?');
        params.push(String(endDate));
      }
    }
    if (paymentMethod && paymentMethod !== 'all') {
      conditions.push('payment_method = ?');
      params.push(String(paymentMethod));
    }
    if (paymentStatus && paymentStatus !== 'all') {
      conditions.push('payment_status = ?');
      params.push(String(paymentStatus));
    }
    if (kitchenStatus && kitchenStatus !== 'all') {
      conditions.push('kitchen_status = ?');
      params.push(String(kitchenStatus));
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const safeLimit = Math.min(500, Math.max(1, Number(limit) || 100));
    const safeOffset = Math.max(0, Number(offset) || 0);

    const countRow = await db.get(
      `SELECT COUNT(*) as total FROM orders ${whereClause}`,
      params
    );
    const rows = await db.all(
      `SELECT * FROM orders ${whereClause} ORDER BY id DESC LIMIT ? OFFSET ?`,
      [...params, safeLimit, safeOffset]
    );

    const orders = await attachOrderItems(db, rows);
    res.json({
      orders,
      total: Number(countRow?.total || 0),
    });
  })
);

router.get(
  '/:id',
  requireAuth,
  requireRole('admin', 'cashier'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const db = await getDb();
    const row = await db.get('SELECT * FROM orders WHERE id = ?', [id]);
    if (!row) {
      throw new AppError(404, 'Order not found.');
    }
    const [order] = await attachOrderItems(db, [row]);
    res.json({ order });
  })
);

router.post(
  '/',
  requireAuth,
  requireRole('admin', 'cashier'),
  asyncHandler(async (req, res) => {
    const {
      items,
      customer_name = '',
      customer_phone = '',
      order_type = 'Takeaway',
      payment_method = 'Cash',
      payment_status = 'Paid',
      discount_type = 'flat',
      discount_value = 0,
      notes = '',
      client_request_id = null,
    } = req.body || {};

    if (!Array.isArray(items) || items.length === 0) {
      throw new AppError(400, 'Please add at least one item to create an order.');
    }
    if (!ORDER_TYPES.has(order_type)) {
      throw new AppError(400, 'Order type must be Takeaway or Dine-in.');
    }
    if (!PAYMENT_METHODS.has(payment_method)) {
      throw new AppError(400, 'Payment method must be Cash, UPI, or Card.');
    }
    if (!PAYMENT_STATUSES.has(payment_status)) {
      throw new AppError(400, 'Payment status must be Paid or Unpaid.');
    }

    const cleanReqId =
      client_request_id && String(client_request_id).trim()
        ? String(client_request_id).trim()
        : null;

    const db = await getDb();

    if (cleanReqId) {
      const existing = await db.get('SELECT * FROM orders WHERE client_request_id = ?', [
        cleanReqId,
      ]);
      if (existing) {
        const [hydrated] = await attachOrderItems(db, [existing]);
        return res.status(200).json({ order: hydrated, deduplicated: true });
      }
    }

    const createdOrderId = await db.transaction(async (tx) => {
      if (cleanReqId) {
        const existingInTx = await tx.get('SELECT id FROM orders WHERE client_request_id = ?', [
          cleanReqId,
        ]);
        if (existingInTx) return existingInTx.id;
      }

      const settings = await getSettingsMap(tx);
      const timeZone = settings.timezone || 'Asia/Kolkata';
      const { isoDate, displayDate, displayTime, isoTimestamp } = getShopDateParts(
        new Date(),
        timeZone
      );

      const resolvedItems = [];
      let subtotal = 0;

      for (const rawItem of items) {
        const qty = Math.floor(Number(rawItem.quantity));
        if (!Number.isFinite(qty) || qty < 1 || qty > 1000) {
          throw new AppError(400, 'Each item quantity must be between 1 and 1000.');
        }

        if (rawItem.menu_item_id && !rawItem.is_custom) {
          const menuItem = await tx.get('SELECT * FROM menu_items WHERE id = ?', [
            Number(rawItem.menu_item_id),
          ]);
          if (!menuItem || !menuItem.is_active) {
            throw new AppError(400, 'One of the selected menu items is no longer active.');
          }
          if (!menuItem.is_available) {
            throw new AppError(400, `"${menuItem.name}" is currently marked unavailable.`);
          }
          if (menuItem.stock_qty !== null && menuItem.stock_qty !== undefined) {
            const avail = Number(menuItem.stock_qty);
            if (avail < qty) {
              throw new AppError(
                400,
                `Insufficient stock for "${menuItem.name}" (available: ${avail}).`
              );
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
            is_custom: 0,
          });
        } else {
          const customName = String(rawItem.item_name || '').trim();
          const customPrice = Number(rawItem.unit_price);
          if (!customName) {
            throw new AppError(400, 'Custom item name is required.');
          }
          if (!Number.isFinite(customPrice) || customPrice < 0) {
            throw new AppError(400, 'Custom item price must be 0 or greater.');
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

      const rawDiscountVal = Math.max(0, Number(discount_value) || 0);
      const cleanDiscountType = discount_type === 'percent' ? 'percent' : 'flat';
      const discountAmount =
        cleanDiscountType === 'percent'
          ? roundMoney((subtotal * Math.min(100, rawDiscountVal)) / 100)
          : roundMoney(Math.min(subtotal, rawDiscountVal));

      const gstEnabled = settings.gst_enabled === 'true';
      const taxRate = gstEnabled ? Math.max(0, Number(settings.gst_rate || 0)) : 0;
      const taxable = Math.max(0, roundMoney(subtotal - discountAmount));
      const taxAmount = taxRate > 0 ? roundMoney((taxable * taxRate) / 100) : 0;
      const grandTotal = roundMoney(taxable + taxAmount);

      await tx.run("INSERT OR IGNORE INTO counters (name, value) VALUES ('order', 0)");
      await tx.run("INSERT OR IGNORE INTO counters (name, value) VALUES ('bill', 0)");
      await tx.run("UPDATE counters SET value = value + 1 WHERE name = 'order'");
      await tx.run("UPDATE counters SET value = value + 1 WHERE name = 'bill'");

      const orderCounter = await tx.get("SELECT value FROM counters WHERE name = 'order'");
      const billCounter = await tx.get("SELECT value FROM counters WHERE name = 'bill'");

      const orderNumber = formatOrderSeq('ORD', Number(orderCounter.value));
      const billNumber = formatOrderSeq('BILL', Number(billCounter.value));

      const orderRes = await tx.run(
        `INSERT INTO orders (
          order_number, bill_number, order_date, display_date, display_time,
          customer_name, customer_phone, order_type, payment_method, payment_status,
          kitchen_status, subtotal, discount_type, discount_value, discount_amount,
          tax_rate, tax_amount, grand_total, notes, cancel_reason, created_by,
          client_request_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'New Order', ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?)`,
        [
          orderNumber,
          billNumber,
          isoDate,
          displayDate,
          displayTime,
          String(customer_name || '').trim(),
          String(customer_phone || '').trim(),
          order_type,
          payment_method,
          payment_status,
          subtotal,
          cleanDiscountType,
          roundMoney(rawDiscountVal),
          discountAmount,
          roundMoney(taxRate),
          taxAmount,
          grandTotal,
          String(notes || '').trim(),
          req.user.username,
          cleanReqId,
          isoTimestamp,
          isoTimestamp,
        ]
      );

      for (const item of resolvedItems) {
        await tx.run(
          `INSERT INTO order_items (
            order_id, menu_item_id, item_name, unit_price, quantity, line_total, is_custom
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            orderRes.lastInsertRowid,
            item.menu_item_id,
            item.item_name,
            item.unit_price,
            item.quantity,
            item.line_total,
            item.is_custom,
          ]
        );
      }

      return orderRes.lastInsertRowid;
    });

    const row = await db.get('SELECT * FROM orders WHERE id = ?', [createdOrderId]);
    const [order] = await attachOrderItems(db, [row]);
    res.status(201).json({ order });
  })
);

router.patch(
  '/:id/kitchen-status',
  requireAuth,
  requireRole('admin', 'cashier', 'kitchen'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { status } = req.body || {};
    if (!KITCHEN_STATUSES.has(status)) {
      throw new AppError(400, 'Invalid kitchen status.');
    }

    const db = await getDb();
    const order = await db.get('SELECT * FROM orders WHERE id = ?', [id]);
    if (!order) {
      throw new AppError(404, 'Order not found.');
    }
    if (order.kitchen_status === 'Cancelled') {
      throw new AppError(400, 'Cannot update status of a cancelled order.');
    }

    const now = new Date().toISOString();
    await db.run('UPDATE orders SET kitchen_status = ?, updated_at = ? WHERE id = ?', [
      status,
      now,
      id,
    ]);

    const updated = await db.get(
      `SELECT id, order_number, bill_number, order_date, display_date, display_time,
              order_type, kitchen_status, notes, created_at, updated_at
       FROM orders WHERE id = ?`,
      [id]
    );
    const items = await db.all(
      'SELECT id, order_id, item_name, quantity, is_custom FROM order_items WHERE order_id = ? ORDER BY id ASC',
      [id]
    );

    res.json({
      order: {
        ...updated,
        items: items.map((i) => ({ ...i, is_custom: Boolean(i.is_custom) })),
      },
    });
  })
);

router.patch(
  '/:id/payment',
  requireAuth,
  requireRole('admin', 'cashier'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { payment_method, payment_status } = req.body || {};
    const db = await getDb();
    const order = await db.get('SELECT * FROM orders WHERE id = ?', [id]);
    if (!order) {
      throw new AppError(404, 'Order not found.');
    }
    if (order.kitchen_status === 'Cancelled') {
      throw new AppError(400, 'Cannot modify payment of a cancelled order.');
    }

    const nextMethod = payment_method || order.payment_method;
    const nextStatus = payment_status || order.payment_status;
    if (!PAYMENT_METHODS.has(nextMethod) || !PAYMENT_STATUSES.has(nextStatus)) {
      throw new AppError(400, 'Invalid payment method or status.');
    }

    const now = new Date().toISOString();
    await db.run(
      'UPDATE orders SET payment_method = ?, payment_status = ?, updated_at = ? WHERE id = ?',
      [nextMethod, nextStatus, now, id]
    );

    const updatedRow = await db.get('SELECT * FROM orders WHERE id = ?', [id]);
    const [hydrated] = await attachOrderItems(db, [updatedRow]);
    res.json({ order: hydrated });
  })
);

router.post(
  '/:id/cancel',
  requireAuth,
  requireRole('admin', 'cashier'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { reason = '' } = req.body || {};
    const db = await getDb();

    await db.transaction(async (tx) => {
      const order = await tx.get('SELECT * FROM orders WHERE id = ?', [id]);
      if (!order) {
        throw new AppError(404, 'Order not found.');
      }
      if (order.kitchen_status === 'Cancelled') {
        throw new AppError(400, 'Order is already cancelled.');
      }

      const now = new Date().toISOString();
      await tx.run(
        `UPDATE orders
         SET kitchen_status = 'Cancelled', cancel_reason = ?, cancelled_at = ?, updated_at = ?
         WHERE id = ?`,
        [String(reason || '').trim(), now, now, id]
      );

      // Restore stock if tracked on menu items
      const orderItems = await tx.all(
        'SELECT menu_item_id, quantity FROM order_items WHERE order_id = ? AND menu_item_id IS NOT NULL',
        [id]
      );
      for (const item of orderItems) {
        const menuItem = await tx.get('SELECT id, stock_qty FROM menu_items WHERE id = ?', [
          item.menu_item_id,
        ]);
        if (menuItem && menuItem.stock_qty !== null && menuItem.stock_qty !== undefined) {
          const restored = Number(menuItem.stock_qty) + Number(item.quantity);
          await tx.run(
            'UPDATE menu_items SET stock_qty = ?, is_available = 1, updated_at = ? WHERE id = ?',
            [restored, now, menuItem.id]
          );
        }
      }
    });

    const updatedRow = await db.get('SELECT * FROM orders WHERE id = ?', [id]);
    const [hydrated] = await attachOrderItems(db, [updatedRow]);
    res.json({ order: hydrated });
  })
);

export default router;
