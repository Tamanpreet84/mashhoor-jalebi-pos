import express from 'express';
import { getDb } from '../db/index.js';
import {
  hashPassword,
  verifyPassword,
  signToken,
  requireAuth,
  requireRole,
} from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';

const router = express.Router();

function setAuthCookie(res, token) {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie('pos_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd && Boolean(process.env.VERCEL),
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

router.get(
  '/defaults-status',
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    const rows = await db.all(
      'SELECT username, role, full_name FROM users WHERE is_default_pw = 1 AND is_active = 1 ORDER BY id ASC'
    );
    res.json({ defaultAccounts: rows });
  })
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { username, password } = req.body || {};
    if (!username || !password) {
      throw new AppError(400, 'Username and password are required.');
    }

    const db = await getDb();
    const user = await db.get(
      'SELECT id, username, full_name, role, password_hash, is_default_pw, is_active FROM users WHERE LOWER(username) = LOWER(?)',
      [String(username).trim()]
    );

    if (!user || !user.is_active || !verifyPassword(password, user.password_hash)) {
      throw new AppError(401, 'Invalid username or password.');
    }

    const payload = {
      id: user.id,
      username: user.username,
      full_name: user.full_name,
      role: user.role,
    };
    const token = signToken(payload);
    setAuthCookie(res, token);

    res.json({
      token,
      user: {
        ...payload,
        is_default_pw: Boolean(user.is_default_pw),
      },
    });
  })
);

router.post('/logout', (_req, res) => {
  res.clearCookie('pos_token', { path: '/' });
  res.json({ ok: true });
});

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const user = await db.get(
      'SELECT id, username, full_name, role, is_default_pw, is_active FROM users WHERE id = ?',
      [req.user.id]
    );
    if (!user || !user.is_active) {
      throw new AppError(401, 'Account is disabled or no longer exists.');
    }
    res.json({
      user: {
        id: user.id,
        username: user.username,
        full_name: user.full_name,
        role: user.role,
        is_default_pw: Boolean(user.is_default_pw),
      },
    });
  })
);

router.post(
  '/change-password',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      throw new AppError(400, 'Current password and new password are required.');
    }
    if (String(newPassword).length < 6) {
      throw new AppError(400, 'New password must be at least 6 characters.');
    }

    const db = await getDb();
    const user = await db.get('SELECT id, password_hash FROM users WHERE id = ?', [req.user.id]);
    if (!user || !verifyPassword(currentPassword, user.password_hash)) {
      throw new AppError(400, 'Current password is incorrect.');
    }

    const now = new Date().toISOString();
    await db.run(
      'UPDATE users SET password_hash = ?, is_default_pw = 0, updated_at = ? WHERE id = ?',
      [hashPassword(newPassword), now, req.user.id]
    );
    res.json({ ok: true, message: 'Password updated successfully.' });
  })
);

router.get(
  '/users',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    const users = await db.all(
      'SELECT id, username, full_name, role, is_default_pw, is_active, created_at, updated_at FROM users ORDER BY id ASC'
    );
    res.json({
      users: users.map((u) => ({
        ...u,
        is_default_pw: Boolean(u.is_default_pw),
        is_active: Boolean(u.is_active),
      })),
    });
  })
);

router.post(
  '/users',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const { username, full_name, role, password } = req.body || {};
    const cleanUsername = String(username || '').trim().toLowerCase();
    const cleanName = String(full_name || '').trim();
    if (!cleanUsername || !/^[a-z0-9_.-]{3,32}$/.test(cleanUsername)) {
      throw new AppError(400, 'Username must be 3-32 characters (letters, numbers, ., _, -).');
    }
    if (!cleanName) {
      throw new AppError(400, 'Full name is required.');
    }
    if (!['admin', 'cashier', 'kitchen'].includes(role)) {
      throw new AppError(400, 'Role must be admin, cashier, or kitchen.');
    }
    if (!password || String(password).length < 6) {
      throw new AppError(400, 'Password must be at least 6 characters.');
    }

    const db = await getDb();
    const existing = await db.get('SELECT id FROM users WHERE LOWER(username) = LOWER(?)', [
      cleanUsername,
    ]);
    if (existing) {
      throw new AppError(409, 'Username already exists.');
    }

    const now = new Date().toISOString();
    const result = await db.run(
      `INSERT INTO users (username, full_name, role, password_hash, is_default_pw, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 0, 1, ?, ?)`,
      [cleanUsername, cleanName, role, hashPassword(password), now, now]
    );

    const created = await db.get(
      'SELECT id, username, full_name, role, is_default_pw, is_active, created_at, updated_at FROM users WHERE id = ?',
      [result.lastInsertRowid]
    );
    res.status(201).json({
      user: {
        ...created,
        is_default_pw: Boolean(created.is_default_pw),
        is_active: Boolean(created.is_active),
      },
    });
  })
);

router.patch(
  '/users/:id',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const db = await getDb();
    const target = await db.get('SELECT * FROM users WHERE id = ?', [id]);
    if (!target) {
      throw new AppError(404, 'User not found.');
    }

    const { full_name, role, is_active, password } = req.body || {};
    if (id === req.user.id && is_active === false) {
      throw new AppError(400, 'You cannot deactivate your own logged-in account.');
    }
    if (role !== undefined && !['admin', 'cashier', 'kitchen'].includes(role)) {
      throw new AppError(400, 'Invalid role.');
    }
    if (password !== undefined && password !== '' && String(password).length < 6) {
      throw new AppError(400, 'Password must be at least 6 characters.');
    }

    const nextActive = is_active !== undefined ? (is_active ? 1 : 0) : target.is_active;
    const nextRole = role ?? target.role;

    if (target.role === 'admin' && (nextRole !== 'admin' || nextActive === 0)) {
      const adminCount = await db.get(
        "SELECT COUNT(*) as cnt FROM users WHERE role = 'admin' AND is_active = 1 AND id != ?",
        [id]
      );
      if (!adminCount || Number(adminCount.cnt) === 0) {
        throw new AppError(400, 'At least one active admin user must remain.');
      }
    }

    const now = new Date().toISOString();
    const nextHash = password ? hashPassword(password) : target.password_hash;
    const nextDefaultPw = password ? 0 : target.is_default_pw;

    await db.run(
      `UPDATE users
       SET full_name = ?, role = ?, is_active = ?, password_hash = ?, is_default_pw = ?, updated_at = ?
       WHERE id = ?`,
      [
        full_name !== undefined ? String(full_name).trim() || target.full_name : target.full_name,
        nextRole,
        nextActive,
        nextHash,
        nextDefaultPw,
        now,
        id,
      ]
    );

    const updated = await db.get(
      'SELECT id, username, full_name, role, is_default_pw, is_active, created_at, updated_at FROM users WHERE id = ?',
      [id]
    );
    res.json({
      user: {
        ...updated,
        is_default_pw: Boolean(updated.is_default_pw),
        is_active: Boolean(updated.is_active),
      },
    });
  })
);

router.delete(
  '/users/:id',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (id === req.user.id) {
      throw new AppError(400, 'You cannot delete your own logged-in account.');
    }
    const db = await getDb();
    const target = await db.get('SELECT * FROM users WHERE id = ?', [id]);
    if (!target) {
      throw new AppError(404, 'User not found.');
    }
    if (target.role === 'admin') {
      const adminCount = await db.get(
        "SELECT COUNT(*) as cnt FROM users WHERE role = 'admin' AND is_active = 1 AND id != ?",
        [id]
      );
      if (!adminCount || Number(adminCount.cnt) === 0) {
        throw new AppError(400, 'Cannot delete the last active admin.');
      }
    }
    await db.run('DELETE FROM users WHERE id = ?', [id]);
    res.json({ ok: true });
  })
);

export default router;
