import express from 'express';
import { getDb } from '../db/index.js';
import { DEFAULT_SETTINGS } from '../db/seed.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { buildCustomerEscPos, buildKitchenEscPos } from '../utils/escpos.js';

const router = express.Router();

async function loadOrderAndSettings(db, orderId) {
  const order = await db.get('SELECT * FROM orders WHERE id = ?', [Number(orderId)]);
  if (!order) throw new AppError(404, 'Order not found.');
  const items = await db.all('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC', [
    order.id,
  ]);
  const rows = await db.all('SELECT key, value FROM settings');
  const settings = { ...DEFAULT_SETTINGS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
  return { order: { ...order, items }, settings };
}

router.post(
  '/escpos/:orderId',
  requireAuth,
  requireRole('admin', 'cashier'),
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const { order, settings } = await loadOrderAndSettings(db, req.params.orderId);
    const width = settings.paper_width || '80mm';
    const customerEscPos = buildCustomerEscPos(order, settings, width);
    const kitchenEscPos = buildKitchenEscPos(order, settings, width);

    res.json({
      customerBase64: Buffer.from(customerEscPos, 'binary').toString('base64'),
      kitchenBase64: Buffer.from(kitchenEscPos, 'binary').toString('base64'),
      customerText: customerEscPos.replace(/[\x00-\x1F\x7F]/g, (ch) => (ch === '\n' ? '\n' : '')),
      kitchenText: kitchenEscPos.replace(/[\x00-\x1F\x7F]/g, (ch) => (ch === '\n' ? '\n' : '')),
    });
  })
);

router.post(
  '/bridge/:orderId',
  requireAuth,
  requireRole('admin', 'cashier'),
  asyncHandler(async (req, res) => {
    const { slip = 'both' } = req.body || {};
    const db = await getDb();
    const { order, settings } = await loadOrderAndSettings(db, req.params.orderId);
    const bridgeUrl = (settings.printer_bridge_url || 'http://localhost:9100').replace(/\/+$/, '');
    const width = settings.paper_width || '80mm';

    const jobs = [];
    if (slip === 'customer' || slip === 'both') {
      jobs.push({
        role: 'customer',
        printerName: settings.customer_printer_name || 'Thermal-80mm-Counter',
        orderNumber: order.order_number,
        billNumber: order.bill_number,
        rawBase64: Buffer.from(buildCustomerEscPos(order, settings, width), 'binary').toString(
          'base64'
        ),
      });
    }
    if (slip === 'kitchen' || slip === 'both') {
      jobs.push({
        role: 'kitchen',
        printerName: settings.kitchen_printer_name || 'Thermal-80mm-Kitchen',
        orderNumber: order.order_number,
        billNumber: order.bill_number,
        rawBase64: Buffer.from(buildKitchenEscPos(order, settings, width), 'binary').toString(
          'base64'
        ),
      });
    }

    try {
      const response = await fetch(`${bridgeUrl}/print`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobs }),
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(`Print bridge responded ${response.status}: ${text}`);
      }
      const data = await response.json().catch(() => ({ ok: true }));
      res.json({ ok: true, bridge: data });
    } catch (err) {
      throw new AppError(
        502,
        `Local print bridge unreachable at ${bridgeUrl}. Start print-agent/server.js or switch to Browser Print mode in Settings. (${err.message})`
      );
    }
  })
);

export default router;
