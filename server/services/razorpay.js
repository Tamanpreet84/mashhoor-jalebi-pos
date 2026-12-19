import crypto from 'node:crypto';

export async function createRazorpayOrder({ amountPaise, receipt, notes, keyId, keySecret }) {
  if (!keyId || !keySecret) {
    throw new Error('Razorpay payment gateway is not configured by shop admin.');
  }

  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: Math.round(amountPaise),
      currency: 'INR',
      receipt,
      notes: notes || {},
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.description || `Razorpay order creation failed (${res.status})`);
  }
  return data;
}

export function verifyRazorpaySignature({ orderId, paymentId, signature, keySecret }) {
  if (!orderId || !paymentId || !signature || !keySecret) return false;
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const sigBuf = Buffer.from(String(signature));
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export function verifyRazorpayWebhookSignature(rawBody, signature, webhookSecret) {
  if (!rawBody || !signature || !webhookSecret) return false;
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBody)
    .digest('hex');
  const sigBuf = Buffer.from(String(signature));
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export async function fetchRazorpayPayment({ paymentId, keyId, keySecret }) {
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.description || `Razorpay payment check failed (${res.status})`);
  }
  return data;
}

export async function refundRazorpayPayment({ paymentId, amountPaise, notes, keyId, keySecret }) {
  if (!keyId || !keySecret || !paymentId) {
    return { status: 'not_configured', refundId: '' };
  }
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const res = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}/refund`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...(amountPaise ? { amount: Math.round(amountPaise) } : {}),
        notes: notes || {},
      }),
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      status: 'failed',
      error: data?.error?.description || `Refund API failed (${res.status})`,
      refundId: '',
    };
  }
  return {
    status: data.status || 'processed',
    refundId: data.id || '',
  };
}
