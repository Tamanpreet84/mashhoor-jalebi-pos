import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getDb } from '../db/index.js';
import { initializeDatabase } from '../db/seed.js';
import { hashPassword } from '../middleware/auth.js';

const db = await getDb();
await initializeDatabase(db);

const ownerPw = `Mhj#${crypto.randomBytes(8).toString('base64url')}`;
const cashierPw = `Mhj#${crypto.randomBytes(8).toString('base64url')}`;
const now = new Date().toISOString();

await db.run(
  "UPDATE staff_users SET password_hash = ?, must_change_password = 1, is_active = 1, updated_at = ? WHERE username = 'MHJ_Owner_2026'",
  [hashPassword(ownerPw), now]
);
await db.run(
  "UPDATE staff_users SET password_hash = ?, must_change_password = 1, is_active = 1, updated_at = ? WHERE username = 'MHJ_Counter_2026'",
  [hashPassword(cashierPw), now]
);

const credDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(credDir)) fs.mkdirSync(credDir, { recursive: true });
const credPath = path.join(credDir, '.initial-staff-credentials.txt');
fs.writeFileSync(
  credPath,
  [
    "Famous Haryana's Mashhoor Jalebi - Regenerated One-Time Staff Setup Credentials",
    'Change both passwords immediately upon login at /staff-login.',
    `Owner   Username: MHJ_Owner_2026   Password: ${ownerPw}`,
    `Cashier Username: MHJ_Counter_2026 Password: ${cashierPw}`,
    '',
  ].join('\n'),
  { mode: 0o600 }
);

console.log(`New one-time staff credentials saved to ${credPath}`);
process.exit(0);
