import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { SCHEMA_SQL } from './schema.js';
import { PG_SCHEMA_SQL, PG_RLS_SQL } from './schema-pg.js';
import { hashPassword } from '../middleware/auth.js';
import { slugify } from '../utils/formatters.js';

export const SECRET_SETTING_KEYS = new Set([
  'razorpay_key_secret',
  'razorpay_webhook_secret',
  'meta_whatsapp_token',
  'meta_whatsapp_verify_token',
  'sms_api_key',
  'call_webhook_url',
]);

export const PUBLIC_SETTING_KEYS = new Set([
  'shop_name',
  'shop_tagline',
  'shop_address',
  'shop_phone',
  'owner_whatsapp',
  'shop_gst',
  'shop_logo',
  'receipt_footer',
  'gst_enabled',
  'gst_rate',
  'currency_symbol',
  'timezone',
  'online_ordering_enabled',
  'delivery_enabled',
  'delivery_charge',
  'free_delivery_above',
  'delivery_service_areas',
  'cod_enabled',
  'cash_on_pickup_enabled',
  'prep_time_small_mins',
  'prep_time_medium_mins',
  'prep_time_large_mins',
  'default_language',
]);

export const DEFAULT_SETTINGS = {
  shop_name: "Famous Haryana's Mashhoor Jalebi",
  shop_tagline: 'Crispy Outside, Juicy Inside... A Sweet Delight in Every Bite!',
  shop_address: 'NK Road, Nandyal - 518501, Near Sai Baba Mandir',
  shop_phone: '+91 9215211025, +91 9215511025',
  owner_whatsapp: '+919215211025',
  shop_gst: '',
  shop_logo: '/images/logo.jpg',
  receipt_footer: 'Thank you for visiting!\nPlease visit again.',
  gst_enabled: 'false',
  gst_rate: '5',
  currency_symbol: '₹',
  timezone: 'Asia/Kolkata',
  online_ordering_enabled: 'true',
  delivery_enabled: 'true',
  delivery_charge: '30',
  free_delivery_above: '500',
  delivery_service_areas: 'Nandyal (518501), NK Road, Near Sai Baba Mandir, Town Center',
  cod_enabled: 'true',
  cash_on_pickup_enabled: 'true',
  prep_time_small_mins: '10',
  prep_time_medium_mins: '15',
  prep_time_large_mins: '25',
  printer_mode: 'browser',
  printer_bridge_url: 'http://localhost:9100',
  customer_printer_name: 'Thermal-80mm-Counter',
  kitchen_printer_name: 'Thermal-80mm-Kitchen',
  paper_width: '80mm',
  auto_print_both: 'true',
  default_language: 'en',
  // Integrations (secrets kept private on server; env vars override DB values)
  razorpay_key_id: '',
  razorpay_key_secret: '',
  razorpay_webhook_secret: '',
  meta_whatsapp_token: '',
  meta_whatsapp_phone_id: '',
  meta_whatsapp_verify_token: '',
  meta_whatsapp_template_owner: '',
  meta_whatsapp_template_customer: '',
  sms_provider: 'none',
  sms_api_key: '',
  sms_sender_id: 'MHJLEB',
  call_webhook_url: '',
  allow_otp_sandbox_preview: 'true',
};

const INITIAL_CATEGORIES = [
  { name: 'Jalebi', sort_order: 1 },
  { name: 'Samosa', sort_order: 2 },
  { name: 'Snacks', sort_order: 3 },
  { name: 'Beverages', sort_order: 4 },
  { name: 'Other Items', sort_order: 5 },
];

const INITIAL_MENU_ITEMS = [
  {
    category: 'Jalebi',
    name: 'Jalebi 1 Kg',
    name_pa: 'ਜਲੇਬੀ 1 ਕਿਲੋ',
    name_te: 'జిలేబీ 1 కిలో',
    name_hi: 'जलेबी 1 किलो',
    description: '1 Kg Box Available — Crispy outside, juicy saffron sugar syrup inside',
    price: 280,
    unit_label: '1 Kg Box',
    image_url: '/images/jalebi-platter.jpg',
    sort_order: 1,
  },
  {
    category: 'Jalebi',
    name: 'Jalebi 500 gm',
    name_pa: 'ਜਲੇਬੀ 500 ਗ੍ਰਾਮ',
    name_te: 'జిలేబీ 500 గ్రాములు',
    name_hi: 'जलेबी 500 ग्राम',
    description: 'Half Kg fresh hot traditional jalebi pack',
    price: 140,
    unit_label: '500 gm',
    image_url: '/images/jalebi-platter.jpg',
    sort_order: 2,
  },
  {
    category: 'Jalebi',
    name: 'Jalebi 250 gm',
    name_pa: 'ਜਲੇਬੀ 250 ਗ੍ਰਾਮ',
    name_te: 'జిలేబీ 250 గ్రాములు',
    name_hi: 'जलेबी 250 ग्राम',
    description: 'Quarter Kg crisp hot jalebi serving',
    price: 70,
    unit_label: '250 gm',
    image_url: '/images/jalebi-platter.jpg',
    sort_order: 3,
  },
  {
    category: 'Jalebi',
    name: 'Jalebi 200 gm',
    name_pa: 'ਜਲੇਬੀ 200 ਗ੍ਰਾਮ',
    name_te: 'జిలేబీ 200 గ్రాములు',
    name_hi: 'जलेबी 200 ग्राम',
    description: 'Medium snack pack of fresh jalebi',
    price: 60,
    unit_label: '200 gm',
    image_url: '/images/jalebi-platter.jpg',
    sort_order: 4,
  },
  {
    category: 'Jalebi',
    name: 'Jalebi 100 gm',
    name_pa: 'ਜਲੇਬੀ 100 ਗ੍ਰਾਮ',
    name_te: 'జిలేబీ 100 గ్రాములు',
    name_hi: 'जलेबी 100 ग्राम',
    description: 'Small fresh jalebi serving',
    price: 30,
    unit_label: '100 gm',
    image_url: '/images/jalebi-piece.jpg',
    sort_order: 5,
  },
  {
    category: 'Jalebi',
    name: '1 Piece Jalebi',
    name_pa: '1 ਪੀਸ ਜਲੇਬੀ',
    name_te: 'జిలేబీ 1 పీస్',
    name_hi: '1 पीस जलेबी',
    description: 'Single hot crispy jalebi piece',
    price: 15,
    unit_label: '1 Pc',
    image_url: '/images/jalebi-piece.jpg',
    sort_order: 6,
  },
  {
    category: 'Samosa',
    name: 'Samosa',
    name_pa: 'ਸਮੋਸਾ',
    name_te: 'సమోసా',
    name_hi: 'समोसा',
    description: 'Freshly fried crispy spiced potato samosa served with tamarind chutney (per piece)',
    price: 25,
    unit_label: 'per piece',
    image_url: '/images/samosa-plate.jpg',
    sort_order: 7,
  },
];

function generateInitialPassword() {
  return `Mhj#${crypto.randomBytes(8).toString('base64url')}`;
}

let initialized = false;

export async function initializeDatabase(db) {
  if (initialized) return;

  if (db.dialect === 'postgres') {
    await db.exec(PG_SCHEMA_SQL);
    try {
      await db.exec(PG_RLS_SQL);
    } catch (err) {
      console.warn('[DB] PostgreSQL RLS policy setup skipped:', err.message);
    }
  } else {
    await db.exec(SCHEMA_SQL);
  }

  const now = new Date().toISOString();

  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    const isSecret = SECRET_SETTING_KEYS.has(key) ? 1 : 0;
    await db.run(
      'INSERT INTO settings (key, value, is_secret) VALUES (?, ?, ?) ON CONFLICT(key) DO NOTHING',
      [key, value, isSecret]
    );
  }

  await db.run(
    'INSERT INTO counters (name, value) VALUES (?, ?) ON CONFLICT(name) DO NOTHING',
    ['order', 0]
  );
  await db.run(
    'INSERT INTO counters (name, value) VALUES (?, ?) ON CONFLICT(name) DO NOTHING',
    ['bill', 0]
  );

  const catCount = await db.get('SELECT COUNT(*) as cnt FROM categories');
  if (!catCount || Number(catCount.cnt) === 0) {
    for (const cat of INITIAL_CATEGORIES) {
      await db.run(
        'INSERT INTO categories (name, slug, sort_order, is_active, created_at) VALUES (?, ?, ?, 1, ?) ON CONFLICT(name) DO NOTHING',
        [cat.name, slugify(cat.name), cat.sort_order, now]
      );
    }
  }

  const itemCount = await db.get('SELECT COUNT(*) as cnt FROM menu_items');
  if (!itemCount || Number(itemCount.cnt) === 0) {
    const cats = await db.all('SELECT id, name FROM categories');
    const catByName = Object.fromEntries(cats.map((c) => [c.name.toLowerCase(), c.id]));

    for (const item of INITIAL_MENU_ITEMS) {
      const catId = catByName[item.category.toLowerCase()] || cats[0]?.id;
      if (catId) {
        await db.run(
          `INSERT INTO menu_items (
            category_id, name, name_pa, name_te, name_hi, description,
            price, unit_label, image_url, is_available, is_active, stock_qty,
            sort_order, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, NULL, ?, ?, ?)`,
          [
            catId,
            item.name,
            item.name_pa,
            item.name_te,
            item.name_hi,
            item.description,
            item.price,
            item.unit_label,
            item.image_url,
            item.sort_order,
            now,
            now,
          ]
        );
      }
    }
  }

  // Strictly only two staff roles: owner & cashier
  // Usernames and passwords come from environment variables (passwords are never hardcoded!)
  const staffCount = await db.get('SELECT COUNT(*) as cnt FROM staff_users');
  if (!staffCount || Number(staffCount.cnt) === 0) {
    const ownerUsername = (process.env.INITIAL_OWNER_USERNAME || 'HRMD1313').trim();
    const cashierUsername = (process.env.INITIAL_CASHIER_USERNAME || 'HRMD7777').trim();
    const ownerPw = process.env.INITIAL_OWNER_PASSWORD || generateInitialPassword();
    const cashierPw = process.env.INITIAL_CASHIER_PASSWORD || generateInitialPassword();
    const forceFirstChange = process.env.SKIP_FIRST_LOGIN_PW_CHANGE === 'true' ? 0 : 1;

    await db.run(
      `INSERT INTO staff_users (username, full_name, role, password_hash, must_change_password, is_active, created_at, updated_at)
       VALUES (?, ?, 'owner', ?, ?, 1, ?, ?)`,
      [ownerUsername, 'Shop Owner / Admin', hashPassword(ownerPw), forceFirstChange, now, now]
    );
    await db.run(
      `INSERT INTO staff_users (username, full_name, role, password_hash, must_change_password, is_active, created_at, updated_at)
       VALUES (?, ?, 'cashier', ?, ?, 1, ?, ?)`,
      [cashierUsername, 'Counter Cashier', hashPassword(cashierPw), forceFirstChange, now, now]
    );

    if (!process.env.INITIAL_OWNER_PASSWORD && !process.env.VERCEL && !process.env.SILENT_BOOTSTRAP_LOG) {
      const credDir = path.resolve(process.cwd(), 'data');
      try {
        if (!fs.existsSync(credDir)) fs.mkdirSync(credDir, { recursive: true });
        const credPath = path.join(credDir, '.initial-staff-credentials.txt');
        fs.writeFileSync(
          credPath,
          [
            "Famous Haryana's Mashhoor Jalebi - One-Time Initial Staff Setup Credentials",
            'Change both passwords immediately upon first login at /staff-login.',
            `Owner   Username: ${ownerUsername}   Initial Password: ${ownerPw}`,
            `Cashier Username: ${cashierUsername} Initial Password: ${cashierPw}`,
            '',
          ].join('\n'),
          { mode: 0o600 }
        );
        console.log(
          `[SETUP] Generated initial staff credentials in ${credPath} (delete after first login).`
        );
      } catch {
        // ignore filesystem write failure
      }
    }
  }

  initialized = true;
}

export function resetSeedFlagForTests() {
  initialized = false;
}
