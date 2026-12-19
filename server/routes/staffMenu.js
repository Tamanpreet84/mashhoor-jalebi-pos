import express from 'express';
import { getDb } from '../db/index.js';
import {
  requirePasswordChanged,
  requireStaffAuth,
  requireStaffRole,
} from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { emitPublicMenuUpdate } from '../services/realtime.js';
import { roundMoney, slugify } from '../utils/formatters.js';

const router = express.Router();
router.use(requireStaffAuth, requirePasswordChanged);

function formatItem(row) {
  return {
    ...row,
    price: roundMoney(row.price),
    is_available: Boolean(row.is_available),
    is_active: Boolean(row.is_active),
    stock_qty: row.stock_qty === null || row.stock_qty === undefined ? null : Number(row.stock_qty),
  };
}

router.get(
  '/categories',
  requireStaffRole('owner', 'cashier'),
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const activeOnly = req.query.activeOnly === 'true';
    const where = activeOnly ? 'WHERE c.is_active = 1' : '';
    const rows = await db.all(
      `SELECT c.*, (SELECT COUNT(*) FROM menu_items m WHERE m.category_id = c.id) as item_count
       FROM categories c ${where}
       ORDER BY c.sort_order ASC, c.id ASC`
    );
    res.json({
      categories: rows.map((r) => ({
        ...r,
        is_active: Boolean(r.is_active),
        item_count: Number(r.item_count || 0),
      })),
    });
  })
);

router.post(
  '/categories',
  requireStaffRole('owner'),
  asyncHandler(async (req, res) => {
    const { name, sort_order, is_active } = req.body || {};
    const cleanName = String(name || '').trim();
    if (!cleanName) throw new AppError(400, 'Category name is required.');

    const db = await getDb();
    const dup = await db.get('SELECT id FROM categories WHERE LOWER(name) = LOWER(?)', [cleanName]);
    if (dup) throw new AppError(409, 'Category already exists.');

    const maxRow = await db.get('SELECT COALESCE(MAX(sort_order), 0) as maxOrder FROM categories');
    const nextOrder =
      sort_order !== undefined && Number.isFinite(Number(sort_order))
        ? Number(sort_order)
        : Number(maxRow?.maxOrder || 0) + 1;

    let slug = slugify(cleanName);
    const slugDup = await db.get('SELECT id FROM categories WHERE slug = ?', [slug]);
    if (slugDup) slug = `${slug}-${Date.now().toString().slice(-4)}`;

    const resIns = await db.run(
      'INSERT INTO categories (name, slug, sort_order, is_active, created_at) VALUES (?, ?, ?, ?, ?)',
      [cleanName, slug, nextOrder, is_active === false ? 0 : 1, new Date().toISOString()]
    );
    const created = await db.get('SELECT * FROM categories WHERE id = ?', [resIns.lastInsertRowid]);
    emitPublicMenuUpdate({ type: 'category_created' });
    res.status(201).json({
      category: { ...created, is_active: Boolean(created.is_active), item_count: 0 },
    });
  })
);

router.put(
  '/categories/:id',
  requireStaffRole('owner'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const db = await getDb();
    const existing = await db.get('SELECT * FROM categories WHERE id = ?', [id]);
    if (!existing) throw new AppError(404, 'Category not found.');

    const nextName = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
    if (!nextName) throw new AppError(400, 'Category name cannot be empty.');
    const dup = await db.get(
      'SELECT id FROM categories WHERE LOWER(name) = LOWER(?) AND id != ?',
      [nextName, id]
    );
    if (dup) throw new AppError(409, 'Another category already uses this name.');

    await db.run(
      'UPDATE categories SET name = ?, sort_order = ?, is_active = ? WHERE id = ?',
      [
        nextName,
        req.body?.sort_order !== undefined ? Number(req.body.sort_order) : existing.sort_order,
        req.body?.is_active !== undefined ? (req.body.is_active ? 1 : 0) : existing.is_active,
        id,
      ]
    );
    const updated = await db.get('SELECT * FROM categories WHERE id = ?', [id]);
    emitPublicMenuUpdate({ type: 'category_updated' });
    res.json({ category: { ...updated, is_active: Boolean(updated.is_active) } });
  })
);

router.delete(
  '/categories/:id',
  requireStaffRole('owner'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const db = await getDb();
    const existing = await db.get('SELECT * FROM categories WHERE id = ?', [id]);
    if (!existing) throw new AppError(404, 'Category not found.');
    const cnt = await db.get('SELECT COUNT(*) as cnt FROM menu_items WHERE category_id = ?', [id]);
    if (cnt && Number(cnt.cnt) > 0) {
      throw new AppError(400, 'Remove or reassign items inside this category before deleting it.');
    }
    await db.run('DELETE FROM categories WHERE id = ?', [id]);
    emitPublicMenuUpdate({ type: 'category_deleted' });
    res.json({ ok: true });
  })
);

router.get(
  '/items',
  requireStaffRole('owner', 'cashier'),
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const { categoryId, activeOnly, search } = req.query;
    const conditions = [];
    const params = [];

    if (categoryId && categoryId !== 'all') {
      conditions.push('m.category_id = ?');
      params.push(Number(categoryId));
    }
    if (activeOnly === 'true') {
      conditions.push('m.is_active = 1 AND c.is_active = 1');
    }
    if (search && String(search).trim()) {
      const q = `%${String(search).trim()}%`;
      conditions.push('(m.name LIKE ? OR m.name_pa LIKE ? OR m.name_te LIKE ? OR m.name_hi LIKE ?)');
      params.push(q, q, q, q);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = await db.all(
      `SELECT m.*, c.name as category_name, c.slug as category_slug
       FROM menu_items m JOIN categories c ON c.id = m.category_id
       ${where}
       ORDER BY c.sort_order ASC, m.sort_order ASC, m.id ASC`,
      params
    );
    res.json({ items: rows.map(formatItem) });
  })
);

router.post(
  '/items',
  requireStaffRole('owner'),
  asyncHandler(async (req, res) => {
    const {
      category_id,
      name,
      name_pa = '',
      name_te = '',
      name_hi = '',
      description = '',
      price,
      unit_label = '',
      image_url = '',
      is_available = true,
      is_active = true,
      stock_qty = null,
      sort_order,
    } = req.body || {};

    const cleanName = String(name || '').trim();
    if (!cleanName) throw new AppError(400, 'Product name is required.');
    const numPrice = Number(price);
    if (!Number.isFinite(numPrice) || numPrice < 0) {
      throw new AppError(400, 'Price must be a valid non-negative number.');
    }

    const db = await getDb();
    const cat = await db.get('SELECT id FROM categories WHERE id = ?', [Number(category_id)]);
    if (!cat) throw new AppError(400, 'Valid category is required.');

    const parsedStock =
      stock_qty === '' || stock_qty === null || stock_qty === undefined
        ? null
        : Math.max(0, Math.floor(Number(stock_qty)));
    const maxOrder = await db.get('SELECT COALESCE(MAX(sort_order), 0) as maxOrder FROM menu_items');
    const nextOrder =
      sort_order !== undefined && Number.isFinite(Number(sort_order))
        ? Number(sort_order)
        : Number(maxOrder?.maxOrder || 0) + 1;

    const now = new Date().toISOString();
    const resIns = await db.run(
      `INSERT INTO menu_items (
        category_id, name, name_pa, name_te, name_hi, description, price,
        unit_label, image_url, is_available, is_active, stock_qty,
        sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        Number(category_id),
        cleanName,
        String(name_pa || '').trim(),
        String(name_te || '').trim(),
        String(name_hi || '').trim(),
        String(description || '').trim(),
        roundMoney(numPrice),
        String(unit_label || '').trim(),
        String(image_url || '').trim(),
        is_available ? 1 : 0,
        is_active ? 1 : 0,
        Number.isFinite(parsedStock) ? parsedStock : null,
        nextOrder,
        now,
        now,
      ]
    );

    const created = await db.get(
      `SELECT m.*, c.name as category_name, c.slug as category_slug
       FROM menu_items m JOIN categories c ON c.id = m.category_id WHERE m.id = ?`,
      [resIns.lastInsertRowid]
    );
    emitPublicMenuUpdate({ type: 'item_created', itemId: created.id });
    res.status(201).json({ item: formatItem(created) });
  })
);

router.put(
  '/items/:id',
  requireStaffRole('owner'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const db = await getDb();
    const existing = await db.get('SELECT * FROM menu_items WHERE id = ?', [id]);
    if (!existing) throw new AppError(404, 'Menu item not found.');

    const body = req.body || {};
    const nextName = body.name !== undefined ? String(body.name).trim() : existing.name;
    if (!nextName) throw new AppError(400, 'Product name cannot be empty.');
    const nextPrice = body.price !== undefined ? Number(body.price) : existing.price;
    if (!Number.isFinite(nextPrice) || nextPrice < 0) {
      throw new AppError(400, 'Price must be non-negative.');
    }

    const nextCatId = body.category_id !== undefined ? Number(body.category_id) : existing.category_id;
    const cat = await db.get('SELECT id FROM categories WHERE id = ?', [nextCatId]);
    if (!cat) throw new AppError(400, 'Valid category is required.');

    let nextStock = existing.stock_qty;
    if (body.stock_qty !== undefined) {
      nextStock =
        body.stock_qty === '' || body.stock_qty === null
          ? null
          : Math.max(0, Math.floor(Number(body.stock_qty)));
    }

    const now = new Date().toISOString();
    await db.run(
      `UPDATE menu_items SET
        category_id = ?, name = ?, name_pa = ?, name_te = ?, name_hi = ?,
        description = ?, price = ?, unit_label = ?, image_url = ?,
        is_available = ?, is_active = ?, stock_qty = ?, sort_order = ?, updated_at = ?
       WHERE id = ?`,
      [
        nextCatId,
        nextName,
        body.name_pa !== undefined ? String(body.name_pa).trim() : existing.name_pa,
        body.name_te !== undefined ? String(body.name_te).trim() : existing.name_te,
        body.name_hi !== undefined ? String(body.name_hi).trim() : existing.name_hi,
        body.description !== undefined ? String(body.description).trim() : existing.description,
        roundMoney(nextPrice),
        body.unit_label !== undefined ? String(body.unit_label).trim() : existing.unit_label,
        body.image_url !== undefined ? String(body.image_url).trim() : existing.image_url,
        body.is_available !== undefined ? (body.is_available ? 1 : 0) : existing.is_available,
        body.is_active !== undefined ? (body.is_active ? 1 : 0) : existing.is_active,
        nextStock,
        body.sort_order !== undefined ? Number(body.sort_order) : existing.sort_order,
        now,
        id,
      ]
    );

    const updated = await db.get(
      `SELECT m.*, c.name as category_name, c.slug as category_slug
       FROM menu_items m JOIN categories c ON c.id = m.category_id WHERE m.id = ?`,
      [id]
    );
    emitPublicMenuUpdate({ type: 'item_updated', itemId: id });
    res.json({ item: formatItem(updated) });
  })
);

router.patch(
  '/items/:id/toggle',
  requireStaffRole('owner'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const db = await getDb();
    const existing = await db.get('SELECT * FROM menu_items WHERE id = ?', [id]);
    if (!existing) throw new AppError(404, 'Menu item not found.');

    const { is_available, is_active, stock_qty } = req.body || {};
    let nextStock = existing.stock_qty;
    if (stock_qty !== undefined) {
      nextStock =
        stock_qty === '' || stock_qty === null ? null : Math.max(0, Math.floor(Number(stock_qty)));
    }

    await db.run(
      'UPDATE menu_items SET is_available = ?, is_active = ?, stock_qty = ?, updated_at = ? WHERE id = ?',
      [
        is_available !== undefined ? (is_available ? 1 : 0) : existing.is_available,
        is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active,
        nextStock,
        new Date().toISOString(),
        id,
      ]
    );

    const updated = await db.get(
      `SELECT m.*, c.name as category_name, c.slug as category_slug
       FROM menu_items m JOIN categories c ON c.id = m.category_id WHERE m.id = ?`,
      [id]
    );
    emitPublicMenuUpdate({ type: 'item_toggled', itemId: id });
    res.json({ item: formatItem(updated) });
  })
);

router.delete(
  '/items/:id',
  requireStaffRole('owner'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const db = await getDb();
    const del = await db.run('DELETE FROM menu_items WHERE id = ?', [id]);
    if (del.changes === 0) throw new AppError(404, 'Menu item not found.');
    emitPublicMenuUpdate({ type: 'item_deleted', itemId: id });
    res.json({ ok: true });
  })
);

export default router;
