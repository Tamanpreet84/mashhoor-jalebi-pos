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

function shiftIsoDate(isoDate, deltaDays) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const settings = await getRawSettingsMap(db);
    const { isoDate: today } = getShopDateParts(new Date(), settings.timezone || 'Asia/Kolkata');

    const period = String(req.query.period || 'daily');
    let startDate = req.query.startDate ? String(req.query.startDate) : today;
    let endDate = req.query.endDate ? String(req.query.endDate) : today;

    if (period === 'daily' && !req.query.startDate) {
      startDate = today;
      endDate = today;
    } else if (period === 'weekly' && !req.query.startDate) {
      startDate = shiftIsoDate(today, -6);
      endDate = today;
    } else if (period === 'monthly' && !req.query.startDate) {
      startDate = `${today.slice(0, 7)}-01`;
      endDate = today;
    }

    const summaryRow = await db.get(
      `SELECT
         COALESCE(SUM(CASE WHEN order_status NOT IN ('Cancelled', 'Rejected') THEN 1 ELSE 0 END), 0) as total_orders,
         COALESCE(SUM(CASE WHEN order_status IN ('Cancelled', 'Rejected') THEN 1 ELSE 0 END), 0) as cancelled_orders,
         COALESCE(SUM(CASE WHEN order_status NOT IN ('Cancelled', 'Rejected') THEN subtotal ELSE 0 END), 0) as gross_sales,
         COALESCE(SUM(CASE WHEN order_status NOT IN ('Cancelled', 'Rejected') THEN discount_amount ELSE 0 END), 0) as total_discount,
         COALESCE(SUM(CASE WHEN order_status NOT IN ('Cancelled', 'Rejected') THEN delivery_charge ELSE 0 END), 0) as total_delivery,
         COALESCE(SUM(CASE WHEN order_status NOT IN ('Cancelled', 'Rejected') THEN tax_amount ELSE 0 END), 0) as total_tax,
         COALESCE(SUM(CASE WHEN order_status NOT IN ('Cancelled', 'Rejected') THEN grand_total ELSE 0 END), 0) as net_revenue,
         COALESCE(SUM(CASE WHEN order_status NOT IN ('Cancelled', 'Rejected') AND order_source = 'online' THEN grand_total ELSE 0 END), 0) as online_revenue,
         COALESCE(SUM(CASE WHEN order_status NOT IN ('Cancelled', 'Rejected') AND order_source = 'counter' THEN grand_total ELSE 0 END), 0) as counter_revenue,
         COALESCE(SUM(CASE WHEN order_status NOT IN ('Cancelled', 'Rejected') AND payment_status IN ('Unpaid', 'Pending Verification') THEN grand_total ELSE 0 END), 0) as pending_payments
       FROM orders
       WHERE order_date >= ? AND order_date <= ?`,
      [startDate, endDate]
    );

    const paymentRows = await db.all(
      `SELECT
         payment_method,
         payment_status,
         COUNT(*) as order_count,
         COALESCE(SUM(grand_total), 0) as total_amount
       FROM orders
       WHERE order_date >= ? AND order_date <= ? AND order_status NOT IN ('Cancelled', 'Rejected')
       GROUP BY payment_method, payment_status`,
      [startDate, endDate]
    );

    const bestSellingRows = await db.all(
      `SELECT
         oi.item_name,
         SUM(oi.quantity) as total_qty,
         SUM(oi.line_total) as total_revenue,
         COUNT(DISTINCT oi.order_id) as order_count
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.order_date >= ? AND o.order_date <= ? AND o.order_status NOT IN ('Cancelled', 'Rejected')
       GROUP BY oi.item_name
       ORDER BY total_qty DESC, total_revenue DESC`,
      [startDate, endDate]
    );

    const dateWiseRows = await db.all(
      `SELECT
         order_date,
         MAX(display_date) as display_date,
         COUNT(*) as order_count,
         COALESCE(SUM(subtotal), 0) as subtotal,
         COALESCE(SUM(discount_amount), 0) as discount_amount,
         COALESCE(SUM(tax_amount), 0) as tax_amount,
         COALESCE(SUM(grand_total), 0) as revenue,
         COALESCE(SUM(CASE WHEN order_source = 'online' THEN grand_total ELSE 0 END), 0) as online_revenue,
         COALESCE(SUM(CASE WHEN order_source = 'counter' THEN grand_total ELSE 0 END), 0) as counter_revenue,
         COALESCE(SUM(CASE WHEN payment_method IN ('Cash', 'Cash on Pickup', 'Cash on Delivery') AND payment_status = 'Paid' THEN grand_total ELSE 0 END), 0) as cash_total,
         COALESCE(SUM(CASE WHEN payment_method IN ('UPI', 'Razorpay') AND payment_status = 'Paid' THEN grand_total ELSE 0 END), 0) as upi_total,
         COALESCE(SUM(CASE WHEN payment_method = 'Card' AND payment_status = 'Paid' THEN grand_total ELSE 0 END), 0) as card_total
       FROM orders
       WHERE order_date >= ? AND order_date <= ? AND order_status NOT IN ('Cancelled', 'Rejected')
       GROUP BY order_date
       ORDER BY order_date DESC`,
      [startDate, endDate]
    );

    const orderRows = await db.all(
      `SELECT * FROM orders WHERE order_date >= ? AND order_date <= ? ORDER BY id DESC`,
      [startDate, endDate]
    );

    let hydratedOrders = [];
    if (orderRows.length) {
      const ids = orderRows.map((o) => o.id);
      const ph = ids.map(() => '?').join(',');
      const items = await db.all(
        `SELECT order_id, item_name, quantity FROM order_items WHERE order_id IN (${ph}) ORDER BY id ASC`,
        ids
      );
      const map = new Map();
      for (const i of items) {
        if (!map.has(i.order_id)) map.set(i.order_id, []);
        map.get(i.order_id).push(`${i.item_name} x${i.quantity}`);
      }
      hydratedOrders = orderRows.map((o) => ({
        ...o,
        subtotal: roundMoney(o.subtotal),
        discount_amount: roundMoney(o.discount_amount),
        delivery_charge: roundMoney(o.delivery_charge),
        tax_amount: roundMoney(o.tax_amount),
        grand_total: roundMoney(o.grand_total),
        items_summary: (map.get(o.id) || []).join(', '),
      }));
    }

    const totalOrders = Number(summaryRow?.total_orders || 0);
    const netRevenue = roundMoney(summaryRow?.net_revenue || 0);

    res.json({
      period,
      startDate,
      endDate,
      summary: {
        totalOrders,
        cancelledOrders: Number(summaryRow?.cancelled_orders || 0),
        grossSales: roundMoney(summaryRow?.gross_sales || 0),
        totalDiscount: roundMoney(summaryRow?.total_discount || 0),
        totalDelivery: roundMoney(summaryRow?.total_delivery || 0),
        totalTax: roundMoney(summaryRow?.total_tax || 0),
        netRevenue,
        onlineRevenue: roundMoney(summaryRow?.online_revenue || 0),
        counterRevenue: roundMoney(summaryRow?.counter_revenue || 0),
        pendingPayments: roundMoney(summaryRow?.pending_payments || 0),
        avgOrderValue: totalOrders > 0 ? roundMoney(netRevenue / totalOrders) : 0,
      },
      paymentBreakdown: paymentRows.map((p) => ({
        payment_method: p.payment_method,
        payment_status: p.payment_status,
        order_count: Number(p.order_count || 0),
        total_amount: roundMoney(p.total_amount || 0),
      })),
      bestSellingItems: bestSellingRows.map((i) => ({
        item_name: i.item_name,
        total_qty: Number(i.total_qty || 0),
        total_revenue: roundMoney(i.total_revenue || 0),
        order_count: Number(i.order_count || 0),
      })),
      dateWiseSales: dateWiseRows.map((d) => ({
        order_date: d.order_date,
        display_date: d.display_date,
        order_count: Number(d.order_count || 0),
        subtotal: roundMoney(d.subtotal || 0),
        discount_amount: roundMoney(d.discount_amount || 0),
        tax_amount: roundMoney(d.tax_amount || 0),
        revenue: roundMoney(d.revenue || 0),
        online_revenue: roundMoney(d.online_revenue || 0),
        counter_revenue: roundMoney(d.counter_revenue || 0),
        cash_total: roundMoney(d.cash_total || 0),
        upi_total: roundMoney(d.upi_total || 0),
        card_total: roundMoney(d.card_total || 0),
      })),
      orders: hydratedOrders,
    });
  })
);

export default router;
