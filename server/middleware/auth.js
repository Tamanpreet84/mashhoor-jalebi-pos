import crypto from 'node:crypto';

const AUTH_SECRET =
  process.env.AUTH_SECRET ||
  process.env.SESSION_SECRET ||
  crypto.createHash('sha256').update(`${process.cwd()}:mashhoor-jalebi-2026`).digest('hex');

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(String(password), salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function hashOtp(otp) {
  return crypto.createHmac('sha256', AUTH_SECRET).update(String(otp)).digest('hex');
}

export function signToken(payload, expiresInSeconds = 60 * 60 * 24 * 7) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const body = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url');
  const signature = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function extractToken(req, cookieName) {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  const cookieHeader = req.headers.cookie;
  if (cookieHeader && cookieName) {
    const cookies = cookieHeader.split(';');
    for (const part of cookies) {
      const idx = part.indexOf('=');
      if (idx > -1) {
        const k = part.slice(0, idx).trim();
        const v = part.slice(idx + 1).trim();
        if (k === cookieName) {
          return decodeURIComponent(v);
        }
      }
    }
  }
  return null;
}

export function requireStaffAuth(req, res, next) {
  const token = extractToken(req, 'staff_token');
  const payload = verifyToken(token);
  if (!payload || payload.scope !== 'staff') {
    return res.status(401).json({ error: 'Staff authentication required.' });
  }
  req.staff = payload;
  return next();
}

export function requirePasswordChanged(req, res, next) {
  if (req.staff?.must_change_password) {
    return res.status(403).json({
      code: 'PASSWORD_CHANGE_REQUIRED',
      error: 'You must change your initial password before accessing staff tools.',
    });
  }
  return next();
}

export function requireStaffRole(...roles) {
  return (req, res, next) => {
    if (!req.staff || req.staff.scope !== 'staff') {
      return res.status(401).json({ error: 'Staff authentication required.' });
    }
    if (!roles.includes(req.staff.role)) {
      return res.status(403).json({
        error: 'Access denied. Insufficient permissions for this action.',
      });
    }
    return next();
  };
}

export function requireCustomerAuth(req, res, next) {
  const token = extractToken(req, 'customer_token');
  const payload = verifyToken(token);
  if (!payload || payload.scope !== 'customer') {
    return res.status(401).json({ error: 'Please sign in to your customer account.' });
  }
  req.customer = payload;
  return next();
}
