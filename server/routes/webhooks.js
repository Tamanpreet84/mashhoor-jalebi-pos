import express from 'express';
import { getDb } from '../db/index.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { dispatchOrderConfirmedNotifications } from '../services/notifications.js';
import { verifyRazorpayWebhookSignature } from '../services/razorpay.js';
import { emitCustomerOrderEvent, emitStaffEvent } from '../services/realtime.js';
import { getRawSettingsMap } from '../services/settingsHelper.js';

const router = express.Router();

router.get(
  '/whatsapp',
  asyncHandler(async (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    const db = await getDb();
    const settings = await getRawSettingsMap(db);
    if (
      mode === 'subscribe' &&
      settings.meta_whatsapp_verify_token &&
      token === settings.meta_whatsapp_verify_token
    ) {
      return res.status(200).send(String(challenge || ''));
    }
    return res.status(403).send('Forbidden');
  })
);

router.post(
  '/whatsapp',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const entries = req.body?.entry || [];
    const now = new Date().toISOString();

    for (const entry of entries) {
      for (const change of entry?.changes || []) {
        for (const st of change?.value?.statuses || []) {
          if (!st.id || !st.status) continue;
          const mappedStatus =
            st.status === 'delivered' || st.status === 'read'
              ? 'delivered'
              : st.status === 'failed'
                ? 'failed'
                : 'sent';
          const errMsg = st.errors?.[0]?.title || st.errors?.[0]?.message || '';
          await db.run(
            'UPDATE notifications SET status = ?, error_message = ?, updated_at = ? WHERE provider_message_id = ?',
            [mappedStatus, errMsg, now, st.id]
          );
        }
      }
    }
    res.json({ ok: true });
  })
);

router.post(
  '/razorpay',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const settings = await getRawSettingsMap(db);
    const sig = req.headers['x-razorpay-signature'];
    const rawBody = req.rawBody || JSON.stringify(req.body || {});

    if (
      !settings.razorpay_webhook_secret ||
      !verifyRazorpayWebhookSignature(rawBody, sig, settings.razorpay_webhook_secret)
    ) {
      return res.status(400).json({ error: 'Invalid Razorpay webhook signature.' });
    }

    const event = req.body?.event;
    const paymentEntity = req.body?.payload?.payment?.entity;

    if (event === 'payment.captured' && paymentEntity?.order_id) {
      const order = await db.get('SELECT * FROM orders WHERE razorpay_order_id = ?', [
        paymentEntity.order_id,
      ]);
      if (order && order.payment_status !== 'Paid') {
        const now = new Date().toISOString();
        await db.run(
          "UPDATE orders SET payment_status = 'Paid', razorpay_payment_id = ?, updated_at = ? WHERE id = ?",
          [paymentEntity.id, now, order.id]
        );
        const items = await db.all('SELECT * FROM order_items WHERE order_id = ?', [order.id]);
        const updatedOrder = { ...order, payment_status: 'Paid', razorpay_payment_id: paymentEntity.id, items };
        await dispatchOrderConfirmedNotifications(db, updatedOrder, settings);
        emitStaffEvent('staff:order_created', { order: updatedOrder });
        emitCustomerOrderEvent(order.customer_id, 'customer:order_updated', { order: updatedOrder });
      }
    }

    res.json({ ok: true });
  })
);

export default router;
