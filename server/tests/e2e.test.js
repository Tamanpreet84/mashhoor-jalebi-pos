import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkj-pos-test-'));
process.env.DB_PATH = path.join(tmpDir, 'test-pos.db');

const { createApp } = await import('../app.js');
const { resetDbForTests } = await import('../db/index.js');
const { resetSeedFlagForTests } = await import('../db/seed.js');

async function startTestServer() {
  const app = await createApp();
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function api(baseUrl, pathStr, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${baseUrl}${pathStr}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

try {
  let { server, baseUrl } = await startTestServer();

  // 1. Public shop branding
  const pub = await api(baseUrl, '/api/settings/public');
  assert.equal(pub.status, 200);
  assert.equal(pub.data.settings.shop_name, "Famous Haryana's Mashhoor Jalebi");

  // 2. Logins (Admin, Cashier, Kitchen)
  const adminLogin = await api(baseUrl, '/api/auth/login', {
    method: 'POST',
    body: { username: 'admin', password: 'admin123' },
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.data.token;

  const cashierLogin = await api(baseUrl, '/api/auth/login', {
    method: 'POST',
    body: { username: 'cashier', password: 'cashier123' },
  });
  assert.equal(cashierLogin.status, 200);
  const cashierToken = cashierLogin.data.token;

  const kitchenLogin = await api(baseUrl, '/api/auth/login', {
    method: 'POST',
    body: { username: 'kitchen', password: 'kitchen123' },
  });
  assert.equal(kitchenLogin.status, 200);
  const kitchenToken = kitchenLogin.data.token;

  // 3. Verify kitchen staff is blocked from financial endpoints
  const kDash = await api(baseUrl, '/api/dashboard', { token: kitchenToken });
  assert.equal(kDash.status, 403);
  const kOrders = await api(baseUrl, '/api/orders', { token: kitchenToken });
  assert.equal(kOrders.status, 403);
  const kReports = await api(baseUrl, '/api/reports', { token: kitchenToken });
  assert.equal(kReports.status, 403);

  // 4. Verify initial categories & menu items
  const catRes = await api(baseUrl, '/api/menu/categories', { token: cashierToken });
  assert.equal(catRes.status, 200);
  assert.deepEqual(
    catRes.data.categories.map((c) => c.name),
    ['Jalebi', 'Samosa', 'Snacks', 'Beverages', 'Other Items']
  );

  const itemRes = await api(baseUrl, '/api/menu/items', { token: cashierToken });
  assert.equal(itemRes.status, 200);
  assert.equal(itemRes.data.items.length, 7);

  const jalebi500 = itemRes.data.items.find((i) => i.name === 'Jalebi 500 gm');
  const samosa = itemRes.data.items.find((i) => i.name === 'Samosa');
  assert.equal(jalebi500.price, 140);
  assert.equal(samosa.price, 25);

  // 5. Place Order #1 (matching prompt's exact calculation example!)
  const reqId = 'dedup-test-001';
  const order1Res = await api(baseUrl, '/api/orders', {
    method: 'POST',
    token: cashierToken,
    body: {
      items: [
        { menu_item_id: jalebi500.id, quantity: 2 },
        { menu_item_id: samosa.id, quantity: 2 },
      ],
      customer_name: 'Ramesh',
      order_type: 'Takeaway',
      payment_method: 'Cash',
      payment_status: 'Paid',
      discount_type: 'flat',
      discount_value: 0,
      notes: 'Extra crispy jalebi',
      client_request_id: reqId,
    },
  });
  assert.equal(order1Res.status, 201);
  const o1 = order1Res.data.order;
  assert.equal(o1.order_number, 'ORD-0001');
  assert.equal(o1.bill_number, 'BILL-0001');
  assert.equal(o1.subtotal, 330);
  assert.equal(o1.discount_amount, 0);
  assert.equal(o1.grand_total, 330);

  // Deduplication check: resubmitting same client_request_id must return ORD-0001 without creating ORD-0002
  const dupRes = await api(baseUrl, '/api/orders', {
    method: 'POST',
    token: cashierToken,
    body: {
      items: [{ menu_item_id: samosa.id, quantity: 1 }],
      client_request_id: reqId,
    },
  });
  assert.equal(dupRes.status, 200);
  assert.equal(dupRes.data.order.order_number, 'ORD-0001');

  // 6. Test ESC/POS dual slip payloads (Customer has prices; Kitchen has NO prices)
  const escRes = await api(baseUrl, `/api/print/escpos/${o1.id}`, {
    method: 'POST',
    token: cashierToken,
  });
  assert.equal(escRes.status, 200);
  assert.match(escRes.data.customerText, /BILL-0001/);
  assert.match(escRes.data.customerText, /Rs\.330/);
  assert.match(escRes.data.kitchenText, /KITCHEN ORDER/);
  assert.match(escRes.data.kitchenText, /JALEBI 500 GM/);
  assert.match(escRes.data.kitchenText, /QUANTITY: 2/);
  assert.equal(escRes.data.kitchenText.includes('330'), false);
  assert.equal(escRes.data.kitchenText.includes('CASH'), false);

  // 7. Test Kitchen Display feed & transitions
  const kFeed = await api(baseUrl, '/api/orders/kitchen/active', { token: kitchenToken });
  assert.equal(kFeed.status, 200);
  assert.equal(kFeed.data.orders.length, 1);
  assert.equal(kFeed.data.orders[0].grand_total, undefined);
  assert.equal(kFeed.data.orders[0].payment_method, undefined);

  for (const nextStatus of ['Preparing', 'Ready', 'Completed']) {
    const stRes = await api(baseUrl, `/api/orders/${o1.id}/kitchen-status`, {
      method: 'PATCH',
      token: kitchenToken,
      body: { status: nextStatus },
    });
    assert.equal(stRes.status, 200);
    assert.equal(stRes.data.order.kitchen_status, nextStatus);
  }

  // 8. Simulate full application restart & verify persistent sequence numbering (ORD-0002)
  await new Promise((r) => server.close(r));
  resetDbForTests();
  resetSeedFlagForTests();
  ({ server, baseUrl } = await startTestServer());

  const order2Res = await api(baseUrl, '/api/orders', {
    method: 'POST',
    token: cashierToken,
    body: {
      items: [{ item_name: 'Special Rabri Cup', unit_price: 50, quantity: 1, is_custom: true }],
      order_type: 'Dine-in',
      payment_method: 'UPI',
      payment_status: 'Paid',
      discount_type: 'flat',
      discount_value: 10,
    },
  });
  assert.equal(order2Res.status, 201);
  assert.equal(order2Res.data.order.order_number, 'ORD-0002');
  assert.equal(order2Res.data.order.bill_number, 'BILL-0002');
  assert.equal(order2Res.data.order.grand_total, 40);

  // 9. Cancel order #2 and verify dashboard totals
  const cancelRes = await api(baseUrl, `/api/orders/${order2Res.data.order.id}/cancel`, {
    method: 'POST',
    token: adminToken,
    body: { reason: 'Test cancel' },
  });
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.data.order.kitchen_status, 'Cancelled');

  const dashRes = await api(baseUrl, '/api/dashboard', { token: adminToken });
  assert.equal(dashRes.status, 200);
  assert.equal(dashRes.data.metrics.todaySales, 330);
  assert.equal(dashRes.data.metrics.totalOrdersToday, 1);
  assert.equal(dashRes.data.metrics.completedOrders, 1);
  assert.equal(dashRes.data.metrics.cancelledOrders, 1);
  assert.equal(dashRes.data.metrics.cashCollection, 330);

  // 10. Menu CRUD & Reports & JSON Backup/Restore
  const beveragesCat = catRes.data.categories.find((c) => c.name === 'Beverages');
  const newItemRes = await api(baseUrl, '/api/menu/items', {
    method: 'POST',
    token: adminToken,
    body: {
      category_id: beveragesCat.id,
      name: 'Masala Chai',
      price: 20,
      unit_label: '1 Cup',
    },
  });
  assert.equal(newItemRes.status, 201);

  const reportRes = await api(baseUrl, '/api/reports?period=daily', { token: adminToken });
  assert.equal(reportRes.status, 200);
  assert.equal(reportRes.data.summary.netRevenue, 330);

  const backupRes = await api(baseUrl, '/api/settings/backup/json', { token: adminToken });
  assert.equal(backupRes.status, 200);
  assert.equal(backupRes.data.orders.length, 2);

  await new Promise((r) => server.close(r));
  resetDbForTests();
  console.log('ALL E2E POS TESTS PASSED SUCCESSFULLY!');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
