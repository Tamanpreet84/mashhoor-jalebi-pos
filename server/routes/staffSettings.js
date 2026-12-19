import express from 'express';
import { getDb } from '../db/index.js';
import { DEFAULT_SETTINGS, SECRET_SETTING_KEYS } from '../db/seed.js';
import {
  requirePasswordChanged,
  requireStaffAuth,
  requireStaffRole,
} from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { emitPublicMenuUpdate } from '../services/realtime.js';
import {
  getCashierSettingsMap,
  getOwnerSettingsMap,
} from '../services/settingsHelper.js';

const router = express.Router();
router.use(requireStaffAuth, requirePasswordChanged);

const ALLOWED_KEYS = new Set(Object.keys(DEFAULT_SETTINGS));

router.get(
  '/pos',
  requireStaffRole('owner', 'cashier'),
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    const settings = await getCashierSettingsMap(db);
    res.json({
      settings,
      storage: { mode: db.mode, persistent: db.persistent },
    });
  })
);

router.get(
  '/',
  requireStaffRole('owner'),
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    const settings = await getOwnerSettingsMap(db);
    res.json({
      settings,
      storage: {
        mode: db.mode,
        persistent: db.persistent,
        dbPath: db.dbPath,
      },
    });
  })
);

router.put(
  '/',
  requireStaffRole('owner'),
  asyncHandler(async (req, res) => {
    const updates = req.body || {};
    const db = await getDb();

    await db.transaction(async (tx) => {
      for (const [key, value] of Object.entries(updates)) {
        if (!ALLOWED_KEYS.has(key)) continue;
        // Skip blank updates for secret fields so existing encrypted/stored secret isn't accidentally wiped
        if (SECRET_SETTING_KEYS.has(key) && (value === '' || value === undefined || value === null)) {
          continue;
        }
        const strVal = value === null || value === undefined ? '' : String(value);
        const isSecret = SECRET_SETTING_KEYS.has(key) ? 1 : 0;
        await tx.run(
          'INSERT INTO settings (key, value, is_secret) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, is_secret = excluded.is_secret',
          [key, strVal, isSecret]
        );
      }
    });

    await db.run(
      'INSERT INTO audit_logs (actor_type, actor_username, action, created_at) VALUES (?, ?, ?, ?)',
      ['staff', req.staff.username, 'settings_updated', new Date().toISOString()]
    );

    const settings = await getOwnerSettingsMap(db);
    emitPublicMenuUpdate({ type: 'settings_updated' });
    res.json({ settings });
  })
);

router.get(
  '/customers',
  requireStaffRole('owner'),
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    const rows = await db.all(
      `SELECT c.id, c.full_name, c.mobile, c.whatsapp_number, c.email, c.is_verified, c.is_active, c.created_at,
              COUNT(o.id) as orders_count,
              COALESCE(SUM(CASE WHEN o.order_status NOT IN ('Cancelled', 'Rejected') THEN o.grand_total ELSE 0 END), 0) as total_spent
       FROM customers c
       LEFT JOIN orders o ON o.customer_id = c.id
       GROUP BY c.id
       ORDER BY c.id DESC`
    );
    res.json({
      customers: rows.map((c) => ({
        ...c,
        is_verified: Boolean(c.is_verified),
        is_active: Boolean(c.is_active),
        orders_count: Number(c.orders_count || 0),
        total_spent: Number(c.total_spent || 0),
      })),
    });
  })
);

router.get(
  '/backup/json',
  requireStaffRole('owner'),
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    const safeSettings = await db.all('SELECT key, value FROM settings WHERE is_secret = 0');
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 2,
      settings: safeSettings,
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
  requireStaffRole('owner'),
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    const buffer = await db.checkpointAndGetBuffer();
    if (!buffer) {
      throw new AppError(
        400,
        'Raw SQLite .db file download is only available in local SQLite mode. Use JSON backup for PostgreSQL/Turso.'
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
  requireStaffRole('owner'),
  asyncHandler(async (req, res) => {
    const data = req.body;
    if (
      !data ||
      !Array.isArray(data.categories) ||
      !Array.isArray(data.menu_items) ||
      !Array.isArray(data.orders) ||
      !Array.isArray(data.order_items)
    ) {
      throw new AppError(400, 'Invalid backup file format.');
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
          if (s?.key && ALLOWED_KEYS.has(s.key) && !SECRET_SETTING_KEYS.has(s.key)) {
            await tx.run(
              'INSERT INTO settings (key, value, is_secret) VALUES (?, ?, 0) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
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
            id, order_number, bill_number, offline_ref, order_source, order_date, display_date, display_time,
            customer_name, customer_phone, whatsapp_number, delivery_address, landmark,
            order_type, payment_method, payment_status, payment_gateway,
            order_status, prep_time_minutes, estimated_ready_at,
            subtotal, discount_type, discount_value, discount_amount, delivery_charge,
            tax_rate, tax_amount, grand_total, notes, rejection_reason, cancel_reason,
            created_by, client_request_id, synced_at, created_at, updated_at, cancelled_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            o.id,
            o.order_number,
            o.bill_number,
            o.offline_ref || null,
            o.order_source || 'counter',
            o.order_date,
            o.display_date,
            o.display_time,
            o.customer_name || '',
            o.customer_phone || '',
            o.whatsapp_number || '',
            o.delivery_address || '',
            o.landmark || '',
            o.order_type || 'Takeaway',
            o.payment_method || 'Cash',
            o.payment_status || 'Paid',
            o.payment_gateway || '',
            o.order_status || 'Order Received',
            o.prep_time_minutes || 15,
            o.estimated_ready_at || null,
            Number(o.subtotal || 0),
            o.discount_type || 'flat',
            Number(o.discount_value || 0),
            Number(o.discount_amount || 0),
            Number(o.delivery_charge || 0),
            Number(o.tax_rate || 0),
            Number(o.tax_amount || 0),
            Number(o.grand_total || 0),
            o.notes || '',
            o.rejection_reason || '',
            o.cancel_reason || '',
            o.created_by || 'owner',
            o.client_request_id || null,
            o.synced_at || null,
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
      }
    });

    res.json({ ok: true, message: 'Backup restored successfully.' });
  })
);

export default router;
