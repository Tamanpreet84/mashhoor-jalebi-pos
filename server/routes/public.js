import express from 'express';
import { getDb } from '../db/index.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { getPublicSettingsMap } from '../services/settingsHelper.js';
import { roundMoney } from '../utils/formatters.js';

const router = express.Router();

router.get(
  '/config',
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    const settings = await getPublicSettingsMap(db);
    res.json({
      settings,
      storage: {
        mode: db.mode,
        persistent: db.persistent,
      },
    });
  })
);

router.get(
  '/menu',
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    const categories = await db.all(
      'SELECT id, name, slug, sort_order FROM categories WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
    );
    const items = await db.all(
      `SELECT m.id, m.category_id, m.name, m.name_pa, m.name_te, m.name_hi,
              m.description, m.price, m.unit_label, m.image_url,
              m.is_available, m.stock_qty, m.sort_order,
              c.name as category_name, c.slug as category_slug
       FROM menu_items m
       JOIN categories c ON c.id = m.category_id
       WHERE m.is_active = 1 AND c.is_active = 1
       ORDER BY c.sort_order ASC, m.sort_order ASC, m.id ASC`
    );

    res.json({
      categories,
      items: items.map((item) => ({
        ...item,
        price: roundMoney(item.price),
        is_available: Boolean(item.is_available),
        stock_qty: item.stock_qty === null || item.stock_qty === undefined ? null : Number(item.stock_qty),
      })),
    });
  })
);

export default router;
