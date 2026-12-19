import { SCHEMA_SQL } from './schema.js';
import { hashPassword } from '../middleware/auth.js';
import { slugify } from '../utils/formatters.js';

export const DEFAULT_SETTINGS = {
  shop_name: "Famous Haryana's Mashhoor Jalebi",
  shop_tagline: 'Crispy Outside, Juicy Inside... A Sweet Delight in Every Bite!',
  shop_address: 'NK Road, Nandyal - 518501, Near Sai Baba Mandir',
  shop_phone: '9215211025, 9215511025',
  shop_gst: '',
  shop_logo: '/images/logo.jpg',
  receipt_footer: 'Thank you for visiting!\nPlease visit again.',
  gst_enabled: 'false',
  gst_rate: '5',
  currency_symbol: '₹',
  timezone: 'Asia/Kolkata',
  printer_mode: 'browser',
  printer_bridge_url: 'http://localhost:9100',
  customer_printer_name: 'Thermal-80mm-Counter',
  kitchen_printer_name: 'Thermal-80mm-Kitchen',
  paper_width: '80mm',
  auto_print_both: 'true',
  default_language: 'en',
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
    description: '1 Kg Box Available — Crispy outside, juicy saffron syrup inside',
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
    category: 'Snacks',
    name: 'Samosa',
    name_pa: 'ਸਮੋਸਾ',
    name_te: 'సమోసా',
    name_hi: 'समोसा',
    description: 'Hot crispy spiced potato samosa served with chutney (per piece)',
    price: 25,
    unit_label: 'per piece',
    image_url: '/images/samosa-plate.jpg',
    sort_order: 7,
  },
];

let initialized = false;

export async function initializeDatabase(db) {
  if (initialized) return;
  await db.exec(SCHEMA_SQL);

  const now = new Date().toISOString();

  // Seed missing settings keys without overwriting customized ones
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await db.run(
      'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)',
      [key, value]
    );
  }

  // Seed counters if missing
  await db.run('INSERT OR IGNORE INTO counters (name, value) VALUES (?, ?)', ['order', 0]);
  await db.run('INSERT OR IGNORE INTO counters (name, value) VALUES (?, ?)', ['bill', 0]);

  // Seed categories only if empty
  const catCount = await db.get('SELECT COUNT(*) as cnt FROM categories');
  if (!catCount || Number(catCount.cnt) === 0) {
    for (const cat of INITIAL_CATEGORIES) {
      await db.run(
        'INSERT INTO categories (name, slug, sort_order, is_active, created_at) VALUES (?, ?, ?, 1, ?)',
        [cat.name, slugify(cat.name), cat.sort_order, now]
      );
    }
  }

  // Seed menu items only if empty AND no orders exist yet (fresh DB)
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

  // Seed default users if empty
  const userCount = await db.get('SELECT COUNT(*) as cnt FROM users');
  if (!userCount || Number(userCount.cnt) === 0) {
    const defaultUsers = [
      { username: 'admin', full_name: 'Shop Admin', role: 'admin', pw: 'admin123' },
      { username: 'cashier', full_name: 'Counter Cashier', role: 'cashier', pw: 'cashier123' },
      { username: 'kitchen', full_name: 'Kitchen Staff', role: 'kitchen', pw: 'kitchen123' },
    ];
    for (const u of defaultUsers) {
      await db.run(
        `INSERT INTO users (username, full_name, role, password_hash, is_default_pw, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, 1, 1, ?, ?)`,
        [u.username, u.full_name, u.role, hashPassword(u.pw), now, now]
      );
    }
  }

  initialized = true;
}

export function resetSeedFlagForTests() {
  initialized = false;
}
