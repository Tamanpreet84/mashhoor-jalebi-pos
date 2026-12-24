import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkj-platform-test-'));
process.env.DB_PATH = path.join(tmpDir, 'test-platform.db');
process.env.INITIAL_OWNER_PASSWORD = 'OwnerInit#2026!';
process.env.INITIAL_CASHIER_PASSWORD = 'CashierInit#2026!';
process.env.SILENT_BOOTSTRAP_LOG = 'true';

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
  const text = await res.text();
  let data = {};
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data, headers: res.headers };
}

try {
  let { server, baseUrl } = await startTestServer();

  // 1. Public shop config & menu (no secrets exposed)
  const pubCfg = await api(baseUrl, '/api/public/config');
  assert.equal(pubCfg.status, 200);
  assert.equal(pubCfg.data.settings.shop_name, "Famous Haryana's Mashhoor Jalebi");
  assert.equal(pubCfg.data.settings.razorpay_key_secret, undefined);
  assert.equal(pubCfg.data.settings.meta_whatsapp_token, undefined);

  const pubMenu = await api(baseUrl, '/api/public/menu');
  assert.equal(pubMenu.status, 200);
  assert.equal(pubMenu.data.items.length, 7);
  const jalebi500 = pubMenu.data.items.find((i) => i.name === 'Jalebi 500 gm');
  const samosa = pubMenu.data.items.find((i) => i.name === 'Samosa');
  assert.equal(jalebi500.price, 140);
  assert.equal(samosa.price, 25);

  // 2. Customer Registration + Mobile OTP Verification + Isolation
  const reg1 = await api(baseUrl, '/api/customer/auth/register', {
    method: 'POST',
    body: {
      full_name: 'Rahul Sharma',
      mobile: '9876543210',
      whatsapp_number: '9876543210',
      password: 'CustomerPass#1',
      confirm_password: 'CustomerPass#1',
    },
  });
  assert.equal(reg1.status, 201);
  assert.equal(reg1.data.requiresOtp, true);
  assert.equal(reg1.data.deliveryStatus, 'not_configured');
  assert.match(reg1.data.sandboxOtpPreview, /^\d{6}$/);

  const otpVerify = await api(baseUrl, '/api/customer/auth/verify-otp', {
    method: 'POST',
    body: { mobile: '9876543210', otp: reg1.data.sandboxOtpPreview, purpose: 'register' },
  });
  assert.equal(otpVerify.status, 200);
  const customerToken = otpVerify.data.token;
  assert.ok(customerToken);

  // Returning customer login
  const custLogin = await api(baseUrl, '/api/customer/auth/login', {
    method: 'POST',
    body: { mobile: '9876543210', password: 'CustomerPass#1' },
  });
  assert.equal(custLogin.status, 200);

  // Customer token MUST NOT access staff endpoints
  const crossAccess = await api(baseUrl, '/api/staff/orders', { token: customerToken });
  assert.equal(crossAccess.status, 401);

  // 3. Customer Checkout (Cash on Pickup -> ORD-0001 / BILL-0001 + honest WhatsApp status)
  const checkoutRes = await api(baseUrl, '/api/customer/orders/checkout', {
    method: 'POST',
    token: customerToken,
    body: {
      items: [
        { menu_item_id: jalebi500.id, quantity: 2 },
        { menu_item_id: samosa.id, quantity: 2 },
      ],
      order_type: 'Takeaway',
      payment_method: 'Cash on Pickup',
      notes: 'Extra crispy jalebi',
      client_request_id: 'online-req-1',
    },
  });
  assert.equal(checkoutRes.status, 201);
  const onlineOrder = checkoutRes.data.order;
  assert.equal(onlineOrder.order_number, 'ORD-0001');
  assert.equal(onlineOrder.bill_number, 'BILL-0001');
  assert.equal(onlineOrder.grand_total, 330);
  assert.equal(onlineOrder.payment_status, 'Unpaid');
  assert.equal(onlineOrder.order_status, 'Order Received');
  assert.ok(onlineOrder.prep_time_minutes >= 10);

  // Razorpay without configured keys MUST NOT fake success
  const fakeRpRes = await api(baseUrl, '/api/customer/orders/checkout', {
    method: 'POST',
    token: customerToken,
    body: {
      items: [{ menu_item_id: samosa.id, quantity: 1 }],
      order_type: 'Takeaway',
      payment_method: 'Razorpay',
    },
  });
  assert.equal(fakeRpRes.status, 400);

  // Customer PDF receipt download works
  const pdfRes = await fetch(`${baseUrl}/api/customer/orders/${onlineOrder.id}/receipt.pdf`, {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  assert.equal(pdfRes.status, 200);
  assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');

  // Second customer cannot view first customer's order (row isolation!)
  const reg2 = await api(baseUrl, '/api/customer/auth/register', {
    method: 'POST',
    body: {
      full_name: 'Suresh',
      mobile: '9123456789',
      password: 'OtherUser#1',
      confirm_password: 'OtherUser#1',
    },
  });
  const verify2 = await api(baseUrl, '/api/customer/auth/verify-otp', {
    method: 'POST',
    body: { mobile: '9123456789', otp: reg2.data.sandboxOtpPreview, purpose: 'register' },
  });
  const stealAttempt = await api(baseUrl, `/api/customer/orders/${onlineOrder.id}`, {
    token: verify2.data.token,
  });
  assert.equal(stealAttempt.status, 404);

  // 4. Staff Login (HRMD1313 & HRMD7777) + Forced First-Login Password Change
  const ownerLogin = await api(baseUrl, '/api/staff/auth/login', {
    method: 'POST',
    body: { username: 'HRMD1313', password: process.env.INITIAL_OWNER_PASSWORD },
  });
  assert.equal(ownerLogin.status, 200);
  assert.equal(ownerLogin.data.staff.must_change_password, true);

  // Dashboard blocked until initial password is changed
  const blockedDash = await api(baseUrl, '/api/staff/dashboard', {
    token: ownerLogin.data.token,
  });
  assert.equal(blockedDash.status, 403);
  assert.equal(blockedDash.data.code, 'PASSWORD_CHANGE_REQUIRED');

  const ownerChange = await api(baseUrl, '/api/staff/auth/change-password', {
    method: 'POST',
    token: ownerLogin.data.token,
    body: {
      current_password: process.env.INITIAL_OWNER_PASSWORD,
      new_password: 'OwnerPrivate#2026',
      confirm_password: 'OwnerPrivate#2026',
    },
  });
  assert.equal(ownerChange.status, 200);
  const ownerToken = ownerChange.data.token;

  const cashierLogin = await api(baseUrl, '/api/staff/auth/login', {
    method: 'POST',
    body: { username: 'HRMD7777', password: process.env.INITIAL_CASHIER_PASSWORD },
  });
  const cashierChange = await api(baseUrl, '/api/staff/auth/change-password', {
    method: 'POST',
    token: cashierLogin.data.token,
    body: {
      current_password: process.env.INITIAL_CASHIER_PASSWORD,
      new_password: 'CashierPrivate#2026',
      confirm_password: 'CashierPrivate#2026',
    },
  });
  const cashierToken = cashierChange.data.token;

  // RBAC: Cashier MUST NOT access Owner settings, reports, menu edits, or staff accounts
  assert.equal((await api(baseUrl, '/api/staff/settings', { token: cashierToken })).status, 403);
  assert.equal((await api(baseUrl, '/api/staff/reports', { token: cashierToken })).status, 403);
  assert.equal(
    (
      await api(baseUrl, `/api/staff/menu/items/${samosa.id}`, {
        method: 'PUT',
        token: cashierToken,
        body: { price: 999 },
      })
    ).status,
    403
  );

  // 5. Cashier Accepts Online Order + Updates Prep Time & Status
  const acceptRes = await api(baseUrl, `/api/staff/orders/${onlineOrder.id}/accept`, {
    method: 'POST',
    token: cashierToken,
    body: { prep_time_minutes: 20 },
  });
  assert.equal(acceptRes.status, 200);
  assert.equal(acceptRes.data.order.order_status, 'Order Accepted');
  assert.equal(acceptRes.data.order.prep_time_minutes, 20);

  // Customer sees updated status & prep time
  const trackRes = await api(baseUrl, `/api/customer/orders/${onlineOrder.id}`, {
    token: customerToken,
  });
  assert.equal(trackRes.data.order.order_status, 'Order Accepted');
  assert.equal(trackRes.data.order.prep_time_minutes, 20);

  // 6. Offline Counter Order Sync (deduplication + timestamp preservation)
  const todayIst = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const offlineCreatedAt = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
  const syncRes = await api(baseUrl, '/api/staff/orders/sync', {
    method: 'POST',
    token: cashierToken,
    body: {
      orders: [
        {
          items: [{ menu_item_id: samosa.id, quantity: 3, unit_price: 25 }],
          order_type: 'Takeaway',
          payment_method: 'Cash',
          payment_status: 'Paid',
          offline_ref: 'OFF-0001',
          client_request_id: 'offline-sync-uuid-1',
          created_at_override: offlineCreatedAt,
          display_date_override: todayIst.split('-').reverse().join('-'),
          display_time_override: '05:45 PM',
          order_date_override: todayIst,
        },
      ],
    },
  });
  assert.equal(syncRes.status, 200);
  assert.equal(syncRes.data.results[0].status, 'synced');
  assert.equal(syncRes.data.results[0].order.order_number, 'ORD-0002');
  assert.equal(syncRes.data.results[0].order.created_at, offlineCreatedAt);

  // Re-syncing same offline order MUST NOT create duplicate ORD-0003
  const dupSync = await api(baseUrl, '/api/staff/orders/sync', {
    method: 'POST',
    token: cashierToken,
    body: {
      orders: [
        {
          items: [{ menu_item_id: samosa.id, quantity: 3, unit_price: 25 }],
          client_request_id: 'offline-sync-uuid-1',
        },
      ],
    },
  });
  assert.equal(dupSync.data.results[0].status, 'duplicate_skipped');
  assert.equal(dupSync.data.results[0].order.order_number, 'ORD-0002');

  // 7. Dual Thermal ESC/POS Print Verification (Customer first, Kitchen second without prices)
  const escRes = await api(baseUrl, `/api/staff/print/escpos/${onlineOrder.id}`, {
    method: 'POST',
    token: cashierToken,
  });
  assert.equal(escRes.status, 200);
  assert.match(escRes.data.customerText, /BILL-0001/);
  assert.match(escRes.data.customerText, /Rs\.330/);
  assert.match(escRes.data.kitchenText, /KITCHEN ORDER/);
  assert.equal(escRes.data.kitchenText.includes('330'), false);

  // 8. Owner Updates Price -> Reflects on Customer Public Menu
  const priceUpd = await api(baseUrl, `/api/staff/menu/items/${samosa.id}`, {
    method: 'PUT',
    token: ownerToken,
    body: { price: 30 },
  });
  assert.equal(priceUpd.status, 200);
  const pubMenuAfter = await api(baseUrl, '/api/public/menu');
  assert.equal(pubMenuAfter.data.items.find((i) => i.id === samosa.id).price, 30);

  // 9. Server Restart Persistence Check
  await new Promise((r) => server.close(r));
  resetDbForTests();
  resetSeedFlagForTests();
  ({ server, baseUrl } = await startTestServer());

  const dashAfter = await api(baseUrl, '/api/staff/dashboard', { token: ownerToken });
  assert.equal(dashAfter.status, 200);
  assert.equal(dashAfter.data.metrics.onlineOrders >= 1, true);
  assert.equal(dashAfter.data.metrics.counterOrders >= 1, true);

  await new Promise((r) => server.close(r));
  resetDbForTests();
  console.log('ALL 20-MODULE PLATFORM E2E TESTS PASSED SUCCESSFULLY!');
} finally {
  try { resetDbForTests(); } catch {}
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
}
