import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getDb } from '../db/index.js';
import { initializeDatabase } from '../db/seed.js';
import { hashPassword } from '../middleware/auth.js';

const db = await getDb();
await initializeDatabase(db);

const ownerUsername = (process.env.INITIAL_OWNER_USERNAME || 'HRMD1313').trim();
const cashierUsername = (process.env.INITIAL_CASHIER_USERNAME || 'HRMD7777').trim();
const ownerPw = process.env.INITIAL_OWNER_PASSWORD || `Mhj#${crypto.randomBytes(8).toString('base64url')}`;
const cashierPw = process.env.INITIAL_CASHIER_PASSWORD || `Mhj#${crypto.randomBytes(8).toString('base64url')}`;
const forceFirstChange = process.env.SKIP_FIRST_LOGIN_PW_CHANGE === 'true' ? 0 : 1;
const now = new Date().toISOString();

await db.run(
  "UPDATE staff_users SET username = ?, password_hash = ?, must_change_password = ?, is_active = 1, updated_at = ? WHERE role = 'owner'",
  [ownerUsername, hashPassword(ownerPw), forceFirstChange, now]
);
await db.run(
  "UPDATE staff_users SET username = ?, password_hash = ?, must_change_password = ?, is_active = 1, updated_at = ? WHERE role = 'cashier'",
  [cashierUsername, hashPassword(cashierPw), forceFirstChange, now]
);

const credDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(credDir)) fs.mkdirSync(credDir, { recursive: true });
const credPath = path.join(credDir, '.initial-staff-credentials.txt');
fs.writeFileSync(
  credPath,
  [
    "Famous Haryana's Mashhoor Jalebi - Regenerated One-Time Staff Setup Credentials",
    'Change both passwords immediately upon login at /staff-login.',
    `Owner   Username: ${ownerUsername}   Password: ${ownerPw}`,
    `Cashier Username: ${cashierUsername} Password: ${cashierPw}`,
    '',
  ].join('\n'),
  { mode: 0o600 }
);

console.log(`New one-time staff credentials saved to ${credPath}`);
process.exit(0);
