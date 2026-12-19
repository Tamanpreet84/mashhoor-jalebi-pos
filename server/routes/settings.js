import express from 'express';
import { getDb } from '../db/index.js';
import { DEFAULT_SETTINGS } from '../db/seed.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';

const router = express.Router();

const ALLOWED_KEYS = new Set(Object.keys(DEFAULT_SETTINGS));

async function readSettingsMap(db) {
  const rows = await db.all('SELECT key, value FROM settings');
  return { ...DEFAULT_SETTINGS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
}

router.get(
  '/public',
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    const settings = await readSettingsMap(db);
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
  '/',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    const settings = await readSettingsMap(db);
    res.json({
      settings,
      storage: {
        mode: db.mode,
        persistent: db.persistent,
        dbPath: db.mode === 'turso-libsql' ? 'Turso Cloud SQLite' : db.dbPath,
      },
    });
  })
);

router.put(
  '/',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const updates = req.body || {};
    const db = await getDb();

    await db.transaction(async (tx) => {
      for (const [key, value] of Object.entries(updates)) {
        if (!ALLOWED_KEYS.has(key)) continue;
        const strVal = value === null || value === undefined ? '' : String(value);
        await tx.run(
          'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
          [key, strVal]
        );
      }
    });

    const settings = await readSettingsMap(db);
    res.json({ settings });
  })
);

router.get(
  '/backup/json',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 1,
      settings: await db.all('SELECT * FROM settings'),
      categories: await db.all('SELECT * FROM categories ORDER BY id ASC'),
      menu_items: await db.all('SELECT * FROM menu_items ORDER BY id ASC'),
      counters: await db.all('SELECT * FROM counters'),
      orders: await db.all('SELECT * FROM orders ORDER BY id ASC'),
      order_items: await db.all('SELECT * FROM order_items ORDER BY id ASC'),
    };
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="mashhoor-jalebi-backup-${stamp}.json"`
    );
    res.send(JSON.stringify(payload, null, 2));
  })
);

router.get(
  '/backup/sqlite',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    const buffer = await db.checkpointAndGetBuffer();
    if (!buffer) {
      throw new AppError(
        400,
        'Raw SQLite file download is only available in local SQLite mode. Use JSON Backup for cloud mode.'
      );
    }
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/x-sqlite3');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="mashhoor-jalebi-pos-${stamp}.db"`
    );
    res.send(buffer);
  })
);

router.post(
  '/restore/json',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const data = req.body;
    if (
      !data ||
      !Array.isArray(data.categories) ||
      !Array.isArray(data.menu_items) ||
      !Array.isArray(data.orders) ||
      !Array.isArray(data.order_items)
    ) {
      throw new AppError(400, 'Invalid backup file structure.');
    }

    const db = await getDb();
    await db.transaction(async (tx) => {
      await tx.run('DELETE FROM order_items');
      await tx.run('DELETE FROM orders');
      await tx.run('DELETE FROM menu_items');
      await tx.run('DELETE FROM categories');
      await tx.run('DELETE FROM counters');

      if (Array.isArray(data.settings)) {
        for (const s of data.settings) {
          if (s?.key && ALLOWED_KEYS.has(s.key)) {
            await tx.run(
              'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
              [s.key, String(s.value ?? '')]
            );
          }
        }
      }

      for (const c of data.categories) {
        await tx.run(
          'INSERT INTO categories (id, name, slug, sort_order, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          [c.id, c.name, c.slug, c.sort_order ?? 0, c.is_active ?? 1, c.created_at || new Date().toISOString()]
        );
      }

      for (const m of data.menu_items) {
        await tx.run(
          `INSERT INTO menu_items (
            id, category_id, name, name_pa, name_te, name_hi, description,
            price, unit_label, image_url, is_available, is_active, stock_qty,
            sort_order, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            m.id,
            m.category_id,
            m.name,
            m.name_pa || '',
            m.name_te || '',
            m.name_hi || '',
            m.description || '',
            Number(m.price || 0),
            m.unit_label || '',
            m.image_url || '',
            m.is_available ?? 1,
            m.is_active ?? 1,
            m.stock_qty ?? null,
            m.sort_order ?? 0,
            m.created_at || new Date().toISOString(),
            m.updated_at || new Date().toISOString(),
          ]
        );
      }

      for (const o of data.orders) {
        await tx.run(
          `INSERT INTO orders (
            id, order_number, bill_number, order_date, display_date, display_time,
            customer_name, customer_phone, order_type, payment_method, payment_status,
            kitchen_status, subtotal, discount_type, discount_value, discount_amount,
            tax_rate, tax_amount, grand_total, notes, cancel_reason, created_by,
            client_request_id, created_at, updated_at, cancelled_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            o.id,
            o.order_number,
            o.bill_number,
            o.order_date,
            o.display_date,
            o.display_time,
            o.customer_name || '',
            o.customer_phone || '',
            o.order_type || 'Takeaway',
            o.payment_method || 'Cash',
            o.payment_status || 'Paid',
            o.kitchen_status || 'New Order',
            Number(o.subtotal || 0),
            o.discount_type || 'flat',
            Number(o.discount_value || 0),
            Number(o.discount_amount || 0),
            Number(o.tax_rate || 0),
            Number(o.tax_amount || 0),
            Number(o.grand_total || 0),
            o.notes || '',
            o.cancel_reason || '',
            o.created_by || 'admin',
            o.client_request_id || null,
            o.created_at || new Date().toISOString(),
            o.updated_at || new Date().toISOString(),
            o.cancelled_at || null,
          ]
        );
      }

      for (const oi of data.order_items) {
        await tx.run(
          `INSERT INTO order_items (
            id, order_id, menu_item_id, item_name, unit_price, quantity, line_total, is_custom
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            oi.id,
            oi.order_id,
            oi.menu_item_id ?? null,
            oi.item_name,
            Number(oi.unit_price || 0),
            Number(oi.quantity || 1),
            Number(oi.line_total || 0),
            oi.is_custom ?? 0,
          ]
        );
      }

      if (Array.isArray(data.counters) && data.counters.length) {
        for (const cnt of data.counters) {
          await tx.run('INSERT INTO counters (name, value) VALUES (?, ?)', [
            cnt.name,
            Number(cnt.value || 0),
          ]);
        }
      } else {
        const maxRow = await tx.get('SELECT COALESCE(MAX(id), 0) as maxId FROM orders');
        await tx.run("INSERT INTO counters (name, value) VALUES ('order', ?)", [maxRow?.maxId || 0]);
        await tx.run("INSERT INTO counters (name, value) VALUES ('bill', ?)", [maxRow?.maxId || 0]);
      }
    });

    res.json({ ok: true, message: 'Backup restored successfully.' });
  })
);

export default router;
