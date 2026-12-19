import express from 'express';
import { getDb } from '../db/index.js';
import {
  requirePasswordChanged,
  requireStaffAuth,
  requireStaffRole,
} from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { getRawSettingsMap } from '../services/settingsHelper.js';
import { getShopDateParts, roundMoney } from '../utils/formatters.js';

const router = express.Router();
router.use(requireStaffAuth, requirePasswordChanged, requireStaffRole('owner'));

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const settings = await getRawSettingsMap(db);
    const { isoDate: today } = getShopDateParts(new Date(), settings.timezone || 'Asia/Kolkata');
    const targetDate = req.query.date ? String(req.query.date) : today;

    const summary = await db.get(
      `SELECT
         COALESCE(SUM(CASE WHEN order_status NOT IN ('Cancelled', 'Rejected') THEN grand_total ELSE 0 END), 0) as today_revenue,
         COALESCE(SUM(CASE WHEN order_status NOT IN ('Cancelled', 'Rejected') THEN 1 ELSE 0 END), 0) as today_total_orders,
         COALESCE(SUM(CASE WHEN order_status NOT IN ('Cancelled', 'Rejected') AND order_source = 'online' THEN 1 ELSE 0 END), 0) as online_orders,
         COALESCE(SUM(CASE WHEN order_status NOT IN ('Cancelled', 'Rejected') AND order_source = 'counter' THEN 1 ELSE 0 END), 0) as counter_orders,
         COALESCE(SUM(CASE WHEN order_status IN ('Order Received', 'Order Accepted') THEN 1 ELSE 0 END), 0) as pending_orders,
         COALESCE(SUM(CASE WHEN order_status = 'Preparing' THEN 1 ELSE 0 END), 0) as preparing_orders,
         COALESCE(SUM(CASE WHEN order_status = 'Completed' THEN 1 ELSE 0 END), 0) as completed_orders,
         COALESCE(SUM(CASE WHEN order_status IN ('Cancelled', 'Rejected') THEN 1 ELSE 0 END), 0) as cancelled_orders,
         COALESCE(SUM(CASE WHEN order_status NOT IN ('Cancelled', 'Rejected') AND payment_method IN ('Cash', 'Cash on Pickup', 'Cash on Delivery') AND payment_status = 'Paid' THEN grand_total ELSE 0 END), 0) as cash_payments,
         COALESCE(SUM(CASE WHEN order_status NOT IN ('Cancelled', 'Rejected') AND payment_method IN ('UPI', 'Razorpay') AND payment_status = 'Paid' THEN grand_total ELSE 0 END), 0) as upi_payments,
         COALESCE(SUM(CASE WHEN order_status NOT IN ('Cancelled', 'Rejected') AND payment_method = 'Card' AND payment_status = 'Paid' THEN grand_total ELSE 0 END), 0) as card_payments,
         COALESCE(SUM(CASE WHEN order_status NOT IN ('Cancelled', 'Rejected') AND payment_status = 'Unpaid' THEN grand_total ELSE 0 END), 0) as unpaid_amount
       FROM orders
       WHERE order_date = ?`,
      [targetDate]
    );

    const liveQueue = await db.get(
      `SELECT
         COALESCE(SUM(CASE WHEN order_status IN ('Order Received', 'Order Accepted') THEN 1 ELSE 0 END), 0) as pending_live,
         COALESCE(SUM(CASE WHEN order_status = 'Preparing' THEN 1 ELSE 0 END), 0) as preparing_live
       FROM orders`
    );

    const recentRows = await db.all('SELECT * FROM orders ORDER BY id DESC LIMIT 10');
    let recentOrders = [];
    if (recentRows.length) {
      const ids = recentRows.map((o) => o.id);
      const ph = ids.map(() => '?').join(',');
      const items = await db.all(
        `SELECT order_id, item_name, quantity FROM order_items WHERE order_id IN (${ph}) ORDER BY id ASC`,
        ids
      );
      const map = new Map();
      for (const i of items) {
        if (!map.has(i.order_id)) map.set(i.order_id, []);
        map.get(i.order_id).push(`${i.item_name} × ${i.quantity}`);
      }
      recentOrders = recentRows.map((o) => ({
        ...o,
        grand_total: roundMoney(o.grand_total),
        items_summary: (map.get(o.id) || []).join(', '),
      }));
    }

    const popularItems = await db.all(
      `SELECT
         oi.item_name,
         SUM(oi.quantity) as total_qty,
         SUM(oi.line_total) as total_revenue,
         COUNT(DISTINCT oi.order_id) as order_count,
         MAX(m.image_url) as image_url
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       LEFT JOIN menu_items m ON m.id = oi.menu_item_id
       WHERE o.order_status NOT IN ('Cancelled', 'Rejected')
       GROUP BY oi.item_name
       ORDER BY total_qty DESC, total_revenue DESC
       LIMIT 6`
    );

    res.json({
      date: targetDate,
      metrics: {
        todayRevenue: roundMoney(summary?.today_revenue || 0),
        todayTotalOrders: Number(summary?.today_total_orders || 0),
        onlineOrders: Number(summary?.online_orders || 0),
        counterOrders: Number(summary?.counter_orders || 0),
        pendingOrders: Number(liveQueue?.pending_live ?? summary?.pending_orders ?? 0),
        preparingOrders: Number(liveQueue?.preparing_live ?? summary?.preparing_orders ?? 0),
        completedOrders: Number(summary?.completed_orders || 0),
        cancelledOrders: Number(summary?.cancelled_orders || 0),
        cashPayments: roundMoney(summary?.cash_payments || 0),
        upiPayments: roundMoney(summary?.upi_payments || 0),
        cardPayments: roundMoney(summary?.card_payments || 0),
        unpaidAmount: roundMoney(summary?.unpaid_amount || 0),
      },
      recentOrders,
      popularItems: popularItems.map((p) => ({
        item_name: p.item_name,
        total_qty: Number(p.total_qty || 0),
        total_revenue: roundMoney(p.total_revenue || 0),
        order_count: Number(p.order_count || 0),
        image_url: p.image_url || '',
      })),
    });
  })
);

export default router;
