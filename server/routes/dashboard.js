import express from 'express';
import { getDb } from '../db/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { getShopDateParts, roundMoney } from '../utils/formatters.js';

const router = express.Router();

router.get(
  '/',
  requireAuth,
  requireRole('admin', 'cashier'),
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const tzRow = await db.get("SELECT value FROM settings WHERE key = 'timezone'");
    const timezone = tzRow?.value || 'Asia/Kolkata';
    const { isoDate: today } = getShopDateParts(new Date(), timezone);
    const targetDate = req.query.date ? String(req.query.date) : today;

    const summary = await db.get(
      `SELECT
         COALESCE(SUM(CASE WHEN kitchen_status != 'Cancelled' THEN grand_total ELSE 0 END), 0) as today_sales,
         COALESCE(SUM(CASE WHEN kitchen_status != 'Cancelled' THEN 1 ELSE 0 END), 0) as total_orders_today,
         COALESCE(SUM(CASE WHEN kitchen_status = 'Completed' THEN 1 ELSE 0 END), 0) as completed_orders,
         COALESCE(SUM(CASE WHEN kitchen_status = 'Cancelled' THEN 1 ELSE 0 END), 0) as cancelled_orders,
         COALESCE(SUM(CASE WHEN kitchen_status != 'Cancelled' AND payment_method = 'Cash' AND payment_status = 'Paid' THEN grand_total ELSE 0 END), 0) as cash_collection,
         COALESCE(SUM(CASE WHEN kitchen_status != 'Cancelled' AND payment_method = 'UPI' AND payment_status = 'Paid' THEN grand_total ELSE 0 END), 0) as upi_collection,
         COALESCE(SUM(CASE WHEN kitchen_status != 'Cancelled' AND payment_method = 'Card' AND payment_status = 'Paid' THEN grand_total ELSE 0 END), 0) as card_collection,
         COALESCE(SUM(CASE WHEN kitchen_status != 'Cancelled' AND payment_status = 'Unpaid' THEN grand_total ELSE 0 END), 0) as unpaid_amount
       FROM orders
       WHERE order_date = ?`,
      [targetDate]
    );

    const pendingKitchen = await db.get(
      `SELECT COUNT(*) as cnt FROM orders
       WHERE kitchen_status IN ('New Order', 'Preparing', 'Ready')`
    );

    const recentOrders = await db.all(
      `SELECT o.*, GROUP_CONCAT(oi.item_name || ' x' || oi.quantity, ', ') as items_summary
       FROM orders o
       LEFT JOIN order_items oi ON oi.order_id = o.id
       GROUP BY o.id
       ORDER BY o.id DESC
       LIMIT 8`
    );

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
       WHERE o.kitchen_status != 'Cancelled'
       GROUP BY oi.item_name
       ORDER BY total_qty DESC, total_revenue DESC
       LIMIT 6`
    );

    res.json({
      date: targetDate,
      metrics: {
        todaySales: roundMoney(summary?.today_sales || 0),
        totalOrdersToday: Number(summary?.total_orders_today || 0),
        pendingKitchenOrders: Number(pendingKitchen?.cnt || 0),
        completedOrders: Number(summary?.completed_orders || 0),
        cancelledOrders: Number(summary?.cancelled_orders || 0),
        cashCollection: roundMoney(summary?.cash_collection || 0),
        upiCollection: roundMoney(summary?.upi_collection || 0),
        cardCollection: roundMoney(summary?.card_collection || 0),
        unpaidAmount: roundMoney(summary?.unpaid_amount || 0),
      },
      recentOrders: recentOrders.map((o) => ({
        ...o,
        grand_total: roundMoney(o.grand_total),
      })),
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
