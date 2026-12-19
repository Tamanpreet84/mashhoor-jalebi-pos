import crypto from 'node:crypto';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { getDb } from '../db/index.js';
import {
  hashOtp,
  hashPassword,
  requireCustomerAuth,
  signToken,
  verifyPassword,
} from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { sendOtpMessage } from '../services/notifications.js';
import { getRawSettingsMap } from '../services/settingsHelper.js';
import { normalizeMobile } from '../utils/formatters.js';

const router = express.Router();

const otpLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many OTP requests. Please wait a few minutes and try again.' },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please try again later.' },
});

function setCustomerCookie(res, token) {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie('customer_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd && Boolean(process.env.VERCEL),
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

async function createAndDispatchOtp(db, mobile, purpose, settings) {
  const otp = String(crypto.randomInt(100000, 999999));
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

  const dispatch = await sendOtpMessage({ mobile, otp, purpose, settings });

  await db.run(
    `INSERT INTO otp_verifications (
      mobile, purpose, otp_hash, expires_at, attempts, delivery_provider, delivery_status, created_at
    ) VALUES (?, ?, ?, ?, 0, ?, ?, ?)`,
    [mobile, purpose, hashOtp(otp), expiresAt, dispatch.provider, dispatch.status, now]
  );

  const allowPreview =
    dispatch.status !== 'sent' &&
    settings.allow_otp_sandbox_preview === 'true';

  return {
    deliveryProvider: dispatch.provider,
    deliveryStatus: dispatch.status,
    deliveryError: dispatch.error || '',
    ...(allowPreview ? { sandboxOtpPreview: otp } : {}),
  };
}

router.post(
  '/register',
  otpLimiter,
  asyncHandler(async (req, res) => {
    const {
      full_name,
      mobile,
      whatsapp_number,
      email = '',
      password,
      confirm_password,
    } = req.body || {};

    const cleanName = String(full_name || '').trim();
    const cleanMobile = normalizeMobile(mobile);
    const cleanWhatsapp = normalizeMobile(whatsapp_number || mobile);

    if (!cleanName) throw new AppError(400, 'Full name is required.');
    if (!/^\d{10}$/.test(cleanMobile)) {
      throw new AppError(400, 'Please enter a valid 10-digit mobile number.');
    }
    if (!password || String(password).length < 6) {
      throw new AppError(400, 'Password must be at least 6 characters.');
    }
    if (confirm_password !== undefined && password !== confirm_password) {
      throw new AppError(400, 'Password and confirm password do not match.');
    }

    const db = await getDb();
    const settings = await getRawSettingsMap(db);
    const existing = await db.get('SELECT * FROM customers WHERE mobile = ?', [cleanMobile]);
    const now = new Date().toISOString();
    const pwHash = hashPassword(password);

    if (existing && existing.is_verified) {
      throw new AppError(409, 'This mobile number is already registered. Please log in.');
    }

    if (existing && !existing.is_verified) {
      await db.run(
        `UPDATE customers SET full_name = ?, whatsapp_number = ?, email = ?, password_hash = ?, updated_at = ?
         WHERE id = ?`,
        [cleanName, cleanWhatsapp, String(email || '').trim(), pwHash, now, existing.id]
      );
    } else {
      await db.run(
        `INSERT INTO customers (
          full_name, mobile, whatsapp_number, email, password_hash, is_verified, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 0, 1, ?, ?)`,
        [cleanName, cleanMobile, cleanWhatsapp, String(email || '').trim(), pwHash, now, now]
      );
    }

    const otpMeta = await createAndDispatchOtp(db, cleanMobile, 'register', settings);
    res.status(201).json({
      requiresOtp: true,
      mobile: cleanMobile,
      ...otpMeta,
    });
  })
);

router.post(
  '/resend-otp',
  otpLimiter,
  asyncHandler(async (req, res) => {
    const cleanMobile = normalizeMobile(req.body?.mobile);
    const purpose = req.body?.purpose === 'reset_password' ? 'reset_password' : 'register';
    if (!/^\d{10}$/.test(cleanMobile)) {
      throw new AppError(400, 'Valid 10-digit mobile number is required.');
    }
    const db = await getDb();
    const customer = await db.get('SELECT id FROM customers WHERE mobile = ?', [cleanMobile]);
    if (!customer) {
      throw new AppError(404, 'No account found with this mobile number.');
    }
    const settings = await getRawSettingsMap(db);
    const otpMeta = await createAndDispatchOtp(db, cleanMobile, purpose, settings);
    res.json({ ok: true, mobile: cleanMobile, ...otpMeta });
  })
);

router.post(
  '/verify-otp',
  authLimiter,
  asyncHandler(async (req, res) => {
    const cleanMobile = normalizeMobile(req.body?.mobile);
    const otp = String(req.body?.otp || '').trim();
    const purpose = req.body?.purpose === 'reset_password' ? 'reset_password' : 'register';

    if (!/^\d{10}$/.test(cleanMobile) || !/^\d{6}$/.test(otp)) {
      throw new AppError(400, 'Valid 10-digit mobile number and 6-digit OTP are required.');
    }

    const db = await getDb();
    const record = await db.get(
      `SELECT * FROM otp_verifications
       WHERE mobile = ? AND purpose = ? AND verified_at IS NULL
       ORDER BY id DESC LIMIT 1`,
      [cleanMobile, purpose]
    );

    if (!record) {
      throw new AppError(400, 'No pending OTP found. Please request a new OTP.');
    }
    if (new Date(record.expires_at).getTime() < Date.now()) {
      throw new AppError(400, 'OTP has expired. Please request a new OTP.');
    }
    if (Number(record.attempts) >= 5) {
      throw new AppError(429, 'Too many wrong OTP attempts. Please request a new OTP.');
    }

    if (record.otp_hash !== hashOtp(otp)) {
      await db.run('UPDATE otp_verifications SET attempts = attempts + 1 WHERE id = ?', [record.id]);
      throw new AppError(400, 'Invalid OTP. Please check and try again.');
    }

    const now = new Date().toISOString();
    await db.run('UPDATE otp_verifications SET verified_at = ? WHERE id = ?', [now, record.id]);

    if (purpose === 'register') {
      await db.run('UPDATE customers SET is_verified = 1, updated_at = ? WHERE mobile = ?', [
        now,
        cleanMobile,
      ]);
      const customer = await db.get(
        'SELECT id, full_name, mobile, whatsapp_number, email, is_verified, created_at FROM customers WHERE mobile = ?',
        [cleanMobile]
      );
      const token = signToken({
        scope: 'customer',
        id: customer.id,
        mobile: customer.mobile,
        whatsapp_number: customer.whatsapp_number || customer.mobile,
        email: customer.email || '',
        full_name: customer.full_name,
        is_verified: true,
      });
      setCustomerCookie(res, token);
      return res.json({
        token,
        customer: { ...customer, is_verified: Boolean(customer.is_verified) },
      });
    }

    res.json({ ok: true, verified: true });
  })
);

router.post(
  '/login',
  authLimiter,
  asyncHandler(async (req, res) => {
    const cleanMobile = normalizeMobile(req.body?.mobile);
    const password = String(req.body?.password || '');

    if (!/^\d{10}$/.test(cleanMobile) || !password) {
      throw new AppError(400, 'Mobile number and password are required.');
    }

    const db = await getDb();
    const customer = await db.get('SELECT * FROM customers WHERE mobile = ?', [cleanMobile]);
    if (!customer || !customer.is_active || !verifyPassword(password, customer.password_hash)) {
      throw new AppError(401, 'Invalid mobile number or password.');
    }

    if (!customer.is_verified) {
      const settings = await getRawSettingsMap(db);
      const otpMeta = await createAndDispatchOtp(db, cleanMobile, 'register', settings);
      return res.status(403).json({
        code: 'OTP_REQUIRED',
        error: 'Please verify your mobile number via OTP first.',
        mobile: cleanMobile,
        ...otpMeta,
      });
    }

    const token = signToken({
      scope: 'customer',
      id: customer.id,
      mobile: customer.mobile,
      whatsapp_number: customer.whatsapp_number || customer.mobile,
      email: customer.email || '',
      full_name: customer.full_name,
      is_verified: true,
    });
    setCustomerCookie(res, token);

    res.json({
      token,
      customer: {
        id: customer.id,
        full_name: customer.full_name,
        mobile: customer.mobile,
        whatsapp_number: customer.whatsapp_number,
        email: customer.email,
        is_verified: true,
        created_at: customer.created_at,
      },
    });
  })
);

router.post('/logout', (_req, res) => {
  res.clearCookie('customer_token', { path: '/' });
  res.json({ ok: true });
});

router.post(
  '/forgot-password',
  otpLimiter,
  asyncHandler(async (req, res) => {
    const cleanMobile = normalizeMobile(req.body?.mobile);
    if (!/^\d{10}$/.test(cleanMobile)) {
      throw new AppError(400, 'Please enter a valid 10-digit registered mobile number.');
    }
    const db = await getDb();
    const customer = await db.get('SELECT id, is_active FROM customers WHERE mobile = ?', [
      cleanMobile,
    ]);
    if (!customer || !customer.is_active) {
      throw new AppError(404, 'No active customer account found for this mobile number.');
    }

    const settings = await getRawSettingsMap(db);
    const otpMeta = await createAndDispatchOtp(db, cleanMobile, 'reset_password', settings);
    res.json({ ok: true, mobile: cleanMobile, ...otpMeta });
  })
);

router.post(
  '/reset-password',
  authLimiter,
  asyncHandler(async (req, res) => {
    const cleanMobile = normalizeMobile(req.body?.mobile);
    const otp = String(req.body?.otp || '').trim();
    const newPassword = String(req.body?.new_password || '');
    const confirmPassword = String(req.body?.confirm_password || '');

    if (!/^\d{10}$/.test(cleanMobile) || !/^\d{6}$/.test(otp)) {
      throw new AppError(400, 'Valid mobile number and 6-digit OTP are required.');
    }
    if (newPassword.length < 6) {
      throw new AppError(400, 'New password must be at least 6 characters.');
    }
    if (confirmPassword && newPassword !== confirmPassword) {
      throw new AppError(400, 'Passwords do not match.');
    }

    const db = await getDb();
    const record = await db.get(
      `SELECT * FROM otp_verifications
       WHERE mobile = ? AND purpose = 'reset_password' AND verified_at IS NULL
       ORDER BY id DESC LIMIT 1`,
      [cleanMobile]
    );
    if (!record || new Date(record.expires_at).getTime() < Date.now()) {
      throw new AppError(400, 'OTP is missing or expired. Please request a new OTP.');
    }
    if (Number(record.attempts) >= 5) {
      throw new AppError(429, 'Too many attempts. Request a new OTP.');
    }
    if (record.otp_hash !== hashOtp(otp)) {
      await db.run('UPDATE otp_verifications SET attempts = attempts + 1 WHERE id = ?', [record.id]);
      throw new AppError(400, 'Incorrect OTP.');
    }

    const now = new Date().toISOString();
    await db.run('UPDATE otp_verifications SET verified_at = ? WHERE id = ?', [now, record.id]);
    await db.run(
      'UPDATE customers SET password_hash = ?, is_verified = 1, updated_at = ? WHERE mobile = ?',
      [hashPassword(newPassword), now, cleanMobile]
    );

    res.json({ ok: true, message: 'Password reset successfully. You may now sign in.' });
  })
);

router.get(
  '/me',
  requireCustomerAuth,
  asyncHandler(async (req, res) => {
    const db = await getDb();
    let customer = await db.get(
      `SELECT id, full_name, mobile, whatsapp_number, email, is_verified, is_active, created_at
       FROM customers WHERE id = ?`,
      [req.customer.id]
    );
    if (!customer && !db.persistent && req.customer.is_verified && req.customer.mobile) {
      const now = new Date().toISOString();
      await db.run(
        `INSERT INTO customers (
          full_name, mobile, whatsapp_number, email, password_hash, is_verified, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 1, 1, ?, ?)
        ON CONFLICT(mobile) DO NOTHING`,
        [
          req.customer.full_name || 'Customer',
          req.customer.mobile,
          req.customer.whatsapp_number || req.customer.mobile,
          req.customer.email || '',
          hashPassword(crypto.randomBytes(16).toString('hex')),
          now,
          now,
        ]
      );
      customer = await db.get(
        `SELECT id, full_name, mobile, whatsapp_number, email, is_verified, is_active, created_at
         FROM customers WHERE mobile = ?`,
        [req.customer.mobile]
      );
    }
    if (!customer || !customer.is_active) {
      throw new AppError(401, 'Customer account not found or disabled.');
    }
    res.json({
      customer: {
        ...customer,
        is_verified: Boolean(customer.is_verified),
      },
    });
  })
);

router.put(
  '/profile',
  requireCustomerAuth,
  asyncHandler(async (req, res) => {
    const { full_name, whatsapp_number, email } = req.body || {};
    const db = await getDb();
    const existing = await db.get('SELECT * FROM customers WHERE id = ?', [req.customer.id]);
    if (!existing) throw new AppError(404, 'Customer not found.');

    const nextName = full_name !== undefined ? String(full_name).trim() : existing.full_name;
    if (!nextName) throw new AppError(400, 'Full name cannot be empty.');
    const nextWa =
      whatsapp_number !== undefined
        ? normalizeMobile(whatsapp_number) || existing.mobile
        : existing.whatsapp_number;
    const nextEmail = email !== undefined ? String(email).trim() : existing.email;

    const now = new Date().toISOString();
    await db.run(
      'UPDATE customers SET full_name = ?, whatsapp_number = ?, email = ?, updated_at = ? WHERE id = ?',
      [nextName, nextWa, nextEmail, now, req.customer.id]
    );

    const updated = await db.get(
      'SELECT id, full_name, mobile, whatsapp_number, email, is_verified, created_at FROM customers WHERE id = ?',
      [req.customer.id]
    );
    res.json({ customer: { ...updated, is_verified: Boolean(updated.is_verified) } });
  })
);

router.post(
  '/change-password',
  requireCustomerAuth,
  asyncHandler(async (req, res) => {
    const { current_password, new_password } = req.body || {};
    if (!current_password || !new_password || String(new_password).length < 6) {
      throw new AppError(400, 'Current password and new password (min 6 chars) are required.');
    }
    const db = await getDb();
    const customer = await db.get('SELECT id, password_hash FROM customers WHERE id = ?', [
      req.customer.id,
    ]);
    if (!customer || !verifyPassword(current_password, customer.password_hash)) {
      throw new AppError(400, 'Current password is incorrect.');
    }
    await db.run('UPDATE customers SET password_hash = ?, updated_at = ? WHERE id = ?', [
      hashPassword(new_password),
      new Date().toISOString(),
      req.customer.id,
    ]);
    res.json({ ok: true });
  })
);

router.get(
  '/addresses',
  requireCustomerAuth,
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const rows = await db.all(
      'SELECT * FROM customer_addresses WHERE customer_id = ? ORDER BY is_default DESC, id DESC',
      [req.customer.id]
    );
    res.json({
      addresses: rows.map((a) => ({ ...a, is_default: Boolean(a.is_default) })),
    });
  })
);

router.post(
  '/addresses',
  requireCustomerAuth,
  asyncHandler(async (req, res) => {
    const { label = 'Home', address_line, landmark = '', area = '', pincode = '', is_default = false } =
      req.body || {};
    if (!String(address_line || '').trim()) {
      throw new AppError(400, 'Address line is required.');
    }
    const db = await getDb();
    if (is_default) {
      await db.run('UPDATE customer_addresses SET is_default = 0 WHERE customer_id = ?', [
        req.customer.id,
      ]);
    }
    const now = new Date().toISOString();
    const resIns = await db.run(
      `INSERT INTO customer_addresses (customer_id, label, address_line, landmark, area, pincode, is_default, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.customer.id,
        String(label || 'Home').trim(),
        String(address_line).trim(),
        String(landmark || '').trim(),
        String(area || '').trim(),
        String(pincode || '').trim(),
        is_default ? 1 : 0,
        now,
      ]
    );
    const created = await db.get('SELECT * FROM customer_addresses WHERE id = ? AND customer_id = ?', [
      resIns.lastInsertRowid,
      req.customer.id,
    ]);
    res.status(201).json({ address: { ...created, is_default: Boolean(created.is_default) } });
  })
);

router.delete(
  '/addresses/:id',
  requireCustomerAuth,
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const del = await db.run(
      'DELETE FROM customer_addresses WHERE id = ? AND customer_id = ?',
      [Number(req.params.id), req.customer.id]
    );
    if (del.changes === 0) throw new AppError(404, 'Address not found.');
    res.json({ ok: true });
  })
);

export default router;
