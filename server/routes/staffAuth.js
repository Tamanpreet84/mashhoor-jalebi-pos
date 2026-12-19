import express from 'express';
import rateLimit from 'express-rate-limit';
import { getDb } from '../db/index.js';
import {
  hashPassword,
  requirePasswordChanged,
  requireStaffAuth,
  requireStaffRole,
  signToken,
  verifyPassword,
} from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';

const router = express.Router();

const staffLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please wait 15 minutes and try again.' },
});

function setStaffCookie(res, token) {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie('staff_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd && Boolean(process.env.VERCEL),
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

router.post(
  '/login',
  staffLoginLimiter,
  asyncHandler(async (req, res) => {
    const { username, password } = req.body || {};
    if (!username || !password) {
      throw new AppError(400, 'Staff username and password are required.');
    }

    const db = await getDb();
    const staff = await db.get(
      'SELECT * FROM staff_users WHERE LOWER(username) = LOWER(?)',
      [String(username).trim()]
    );

    if (!staff || !staff.is_active || !verifyPassword(password, staff.password_hash)) {
      throw new AppError(401, 'Invalid staff credentials.');
    }

    const payload = {
      scope: 'staff',
      id: staff.id,
      username: staff.username,
      full_name: staff.full_name,
      role: staff.role,
      must_change_password: Boolean(staff.must_change_password),
    };
    const token = signToken(payload);
    setStaffCookie(res, token);

    await db.run(
      'INSERT INTO audit_logs (actor_type, actor_username, action, created_at) VALUES (?, ?, ?, ?)',
      ['staff', staff.username, 'staff_login', new Date().toISOString()]
    );

    res.json({ token, staff: payload });
  })
);

router.post('/logout', (_req, res) => {
  res.clearCookie('staff_token', { path: '/' });
  res.json({ ok: true });
});

router.get(
  '/me',
  requireStaffAuth,
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const staff = await db.get(
      'SELECT id, username, full_name, role, must_change_password, is_active FROM staff_users WHERE id = ?',
      [req.staff.id]
    );
    if (!staff || !staff.is_active) {
      throw new AppError(401, 'Staff account is disabled or missing.');
    }
    res.json({
      staff: {
        scope: 'staff',
        id: staff.id,
        username: staff.username,
        full_name: staff.full_name,
        role: staff.role,
        must_change_password: Boolean(staff.must_change_password),
      },
    });
  })
);

router.post(
  '/change-password',
  requireStaffAuth,
  asyncHandler(async (req, res) => {
    const { current_password, new_password, confirm_password } = req.body || {};
    if (!current_password || !new_password) {
      throw new AppError(400, 'Current password and new password are required.');
    }
    if (String(new_password).length < 8) {
      throw new AppError(400, 'New staff password must be at least 8 characters.');
    }
    if (confirm_password !== undefined && new_password !== confirm_password) {
      throw new AppError(400, 'New password and confirm password do not match.');
    }
    if (current_password === new_password) {
      throw new AppError(400, 'New password must be different from your current password.');
    }

    const db = await getDb();
    const staff = await db.get('SELECT * FROM staff_users WHERE id = ?', [req.staff.id]);
    if (!staff || !verifyPassword(current_password, staff.password_hash)) {
      throw new AppError(400, 'Current password is incorrect.');
    }

    const now = new Date().toISOString();
    await db.run(
      'UPDATE staff_users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?',
      [hashPassword(new_password), now, staff.id]
    );

    await db.run(
      'INSERT INTO audit_logs (actor_type, actor_username, action, created_at) VALUES (?, ?, ?, ?)',
      ['staff', staff.username, 'password_changed', now]
    );

    const payload = {
      scope: 'staff',
      id: staff.id,
      username: staff.username,
      full_name: staff.full_name,
      role: staff.role,
      must_change_password: false,
    };
    const token = signToken(payload);
    setStaffCookie(res, token);

    res.json({ ok: true, token, staff: payload });
  })
);

// Owner-only staff account management (cashier & owner accounts only, never kitchen user)
router.get(
  '/users',
  requireStaffAuth,
  requirePasswordChanged,
  requireStaffRole('owner'),
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    const rows = await db.all(
      'SELECT id, username, full_name, role, must_change_password, is_active, created_at, updated_at FROM staff_users ORDER BY id ASC'
    );
    res.json({
      users: rows.map((u) => ({
        ...u,
        must_change_password: Boolean(u.must_change_password),
        is_active: Boolean(u.is_active),
      })),
    });
  })
);

router.post(
  '/users',
  requireStaffAuth,
  requirePasswordChanged,
  requireStaffRole('owner'),
  asyncHandler(async (req, res) => {
    const { username, full_name, role = 'cashier', password } = req.body || {};
    const cleanUser = String(username || '').trim();
    const cleanName = String(full_name || '').trim();
    if (!cleanUser || !/^[A-Za-z0-9_.-]{3,32}$/.test(cleanUser)) {
      throw new AppError(400, 'Username must be 3-32 characters (letters, numbers, _, ., -).');
    }
    if (!cleanName) throw new AppError(400, 'Full name is required.');
    if (!['owner', 'cashier'].includes(role)) {
      throw new AppError(400, 'Only owner and cashier staff roles are supported.');
    }
    if (!password || String(password).length < 8) {
      throw new AppError(400, 'Initial password must be at least 8 characters.');
    }

    const db = await getDb();
    const dup = await db.get('SELECT id FROM staff_users WHERE LOWER(username) = LOWER(?)', [
      cleanUser,
    ]);
    if (dup) throw new AppError(409, 'Username already exists.');

    const now = new Date().toISOString();
    const resIns = await db.run(
      `INSERT INTO staff_users (username, full_name, role, password_hash, must_change_password, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, 1, ?, ?)`,
      [cleanUser, cleanName, role, hashPassword(password), now, now]
    );
    const created = await db.get(
      'SELECT id, username, full_name, role, must_change_password, is_active, created_at FROM staff_users WHERE id = ?',
      [resIns.lastInsertRowid]
    );
    res.status(201).json({
      user: {
        ...created,
        must_change_password: Boolean(created.must_change_password),
        is_active: Boolean(created.is_active),
      },
    });
  })
);

router.patch(
  '/users/:id',
  requireStaffAuth,
  requirePasswordChanged,
  requireStaffRole('owner'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const db = await getDb();
    const target = await db.get('SELECT * FROM staff_users WHERE id = ?', [id]);
    if (!target) throw new AppError(404, 'Staff user not found.');
    if (id === req.staff.id && req.body?.is_active === false) {
      throw new AppError(400, 'Cannot disable your own active owner account.');
    }

    const { full_name, role, is_active, password } = req.body || {};
    if (role !== undefined && !['owner', 'cashier'].includes(role)) {
      throw new AppError(400, 'Role must be owner or cashier.');
    }
    if (password !== undefined && password !== '' && String(password).length < 8) {
      throw new AppError(400, 'Password must be at least 8 characters.');
    }

    const nextActive = is_active !== undefined ? (is_active ? 1 : 0) : target.is_active;
    const nextRole = role ?? target.role;
    if (target.role === 'owner' && (nextRole !== 'owner' || nextActive === 0)) {
      const owners = await db.get(
        "SELECT COUNT(*) as cnt FROM staff_users WHERE role = 'owner' AND is_active = 1 AND id != ?",
        [id]
      );
      if (!owners || Number(owners.cnt) === 0) {
        throw new AppError(400, 'At least one active owner account must remain.');
      }
    }

    const now = new Date().toISOString();
    await db.run(
      `UPDATE staff_users
       SET full_name = ?, role = ?, is_active = ?, password_hash = ?, must_change_password = ?, updated_at = ?
       WHERE id = ?`,
      [
        full_name !== undefined ? String(full_name).trim() || target.full_name : target.full_name,
        nextRole,
        nextActive,
        password ? hashPassword(password) : target.password_hash,
        password ? 1 : target.must_change_password,
        now,
        id,
      ]
    );

    const updated = await db.get(
      'SELECT id, username, full_name, role, must_change_password, is_active, created_at, updated_at FROM staff_users WHERE id = ?',
      [id]
    );
    res.json({
      user: {
        ...updated,
        must_change_password: Boolean(updated.must_change_password),
        is_active: Boolean(updated.is_active),
      },
    });
  })
);

router.delete(
  '/users/:id',
  requireStaffAuth,
  requirePasswordChanged,
  requireStaffRole('owner'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (id === req.staff.id) throw new AppError(400, 'Cannot delete your own account.');
    const db = await getDb();
    const target = await db.get('SELECT * FROM staff_users WHERE id = ?', [id]);
    if (!target) throw new AppError(404, 'Staff user not found.');
    if (target.role === 'owner') {
      const owners = await db.get(
        "SELECT COUNT(*) as cnt FROM staff_users WHERE role = 'owner' AND is_active = 1 AND id != ?",
        [id]
      );
      if (!owners || Number(owners.cnt) === 0) {
        throw new AppError(400, 'Cannot delete the last active owner.');
      }
    }
    await db.run('DELETE FROM staff_users WHERE id = ?', [id]);
    res.json({ ok: true });
  })
);

export default router;
