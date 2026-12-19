import { formatWhatsAppE164, roundMoney } from '../utils/formatters.js';
import { generateCustomerReceiptPdfBuffer } from './pdfReceipt.js';

async function sendMetaWhatsAppText({ token, phoneNumberId, toPhone, text }) {
  const to = formatWhatsAppE164(toPhone);
  if (!token || !phoneNumberId || !to) {
    return { status: 'not_configured', providerMessageId: '', error: 'Meta WhatsApp API credentials not configured.' };
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to,
          type: 'text',
          text: { preview_url: false, body: text },
        }),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        status: 'failed',
        providerMessageId: '',
        error: data?.error?.message || `Meta API HTTP ${res.status}`,
      };
    }
    return {
      status: 'sent',
      providerMessageId: data?.messages?.[0]?.id || '',
      error: '',
    };
  } catch (err) {
    return { status: 'failed', providerMessageId: '', error: err.message };
  }
}

async function uploadMetaWhatsAppPdf({ token, phoneNumberId, pdfBuffer, filename }) {
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', 'application/pdf');
  form.append('file', new Blob([pdfBuffer], { type: 'application/pdf' }), filename);

  const res = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/media`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) {
    throw new Error(data?.error?.message || `Meta media upload failed (${res.status})`);
  }
  return data.id;
}

async function sendMetaWhatsAppDocument({ token, phoneNumberId, toPhone, pdfBuffer, filename, caption }) {
  const to = formatWhatsAppE164(toPhone);
  if (!token || !phoneNumberId || !to) {
    return { status: 'not_configured', providerMessageId: '', error: 'Meta WhatsApp API credentials not configured.' };
  }

  try {
    const mediaId = await uploadMetaWhatsAppPdf({ token, phoneNumberId, pdfBuffer, filename });
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to,
          type: 'document',
          document: {
            id: mediaId,
            filename,
            caption,
          },
        }),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        status: 'failed',
        providerMessageId: '',
        error: data?.error?.message || `Meta document API HTTP ${res.status}`,
      };
    }
    return {
      status: 'sent',
      providerMessageId: data?.messages?.[0]?.id || '',
      error: '',
    };
  } catch (err) {
    return { status: 'failed', providerMessageId: '', error: err.message };
  }
}

export async function sendSmsMessage({ provider, apiKey, senderId, toPhone, message }) {
  const digits = formatWhatsAppE164(toPhone);
  const mobile10 = digits.startsWith('91') && digits.length === 12 ? digits.slice(2) : digits;
  if (!provider || provider === 'none' || !apiKey || !mobile10) {
    return { status: 'not_configured', providerMessageId: '', error: 'SMS provider not configured.' };
  }

  try {
    if (provider === 'fast2sms') {
      const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          authorization: apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          route: 'q',
          message,
          language: 'english',
          flash: 0,
          numbers: mobile10,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.return === false) {
        return { status: 'failed', providerMessageId: '', error: data.message || `Fast2SMS HTTP ${res.status}` };
      }
      return { status: 'sent', providerMessageId: data.request_id || '', error: '' };
    }

    if (provider === 'msg91') {
      const res = await fetch('https://control.msg91.com/api/v5/flow/', {
        method: 'POST',
        headers: {
          authkey: apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender: senderId || 'MHJLEB',
          mobiles: `91${mobile10}`,
          VAR1: message,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.type === 'error') {
        return { status: 'failed', providerMessageId: '', error: data.message || `MSG91 HTTP ${res.status}` };
      }
      return { status: 'sent', providerMessageId: data.request_id || '', error: '' };
    }

    return { status: 'not_configured', providerMessageId: '', error: `Unsupported SMS provider: ${provider}` };
  } catch (err) {
    return { status: 'failed', providerMessageId: '', error: err.message };
  }
}

export async function sendOtpMessage({ mobile, otp, purpose, settings }) {
  const text =
    purpose === 'reset_password'
      ? `Famous Haryana's Mashhoor Jalebi: Your password reset OTP is ${otp}. Valid for 10 minutes. Do not share with anyone.`
      : `Famous Haryana's Mashhoor Jalebi: Your verification OTP is ${otp}. Valid for 10 minutes.`;

  // 1. Try Indian SMS provider if configured
  if (settings.sms_provider && settings.sms_provider !== 'none' && settings.sms_api_key) {
    const smsRes = await sendSmsMessage({
      provider: settings.sms_provider,
      apiKey: settings.sms_api_key,
      senderId: settings.sms_sender_id,
      toPhone: mobile,
      message: text,
    });
    if (smsRes.status === 'sent') {
      return { provider: settings.sms_provider, status: 'sent', error: '' };
    }
  }

  // 2. Fallback to Meta WhatsApp Business Cloud API if configured
  if (settings.meta_whatsapp_token && settings.meta_whatsapp_phone_id) {
    const waRes = await sendMetaWhatsAppText({
      token: settings.meta_whatsapp_token,
      phoneNumberId: settings.meta_whatsapp_phone_id,
      toPhone: mobile,
      text,
    });
    if (waRes.status === 'sent') {
      return { provider: 'meta_whatsapp', status: 'sent', error: '' };
    }
    return { provider: 'meta_whatsapp', status: waRes.status, error: waRes.error };
  }

  return {
    provider: 'none',
    status: 'not_configured',
    error: 'SMS / WhatsApp OTP provider not configured yet.',
  };
}

export function buildOwnerNewOrderMessage(order, settings) {
  const shopName = (settings.shop_name || "FAMOUS HARYANA'S MASHHOOR JALEBI").toUpperCase();
  const itemsLines = (order.items || [])
    .map((i) => `${i.item_name} × ${i.quantity} = ₹${roundMoney(i.line_total)}`)
    .join('\n');

  return [
    'NEW ONLINE ORDER!',
    shopName,
    `Order Number: ${order.order_number}`,
    `Bill Number: ${order.bill_number}`,
    `Customer Name: ${order.customer_name || 'Guest'}`,
    `Customer Mobile: ${order.customer_phone || '-'}`,
    order.delivery_address ? `Delivery Address: ${order.delivery_address}` : null,
    '',
    'ITEMS:',
    itemsLines,
    '',
    `TOTAL: ₹${roundMoney(order.grand_total)}`,
    `Payment Method: ${String(order.payment_method).toUpperCase()}`,
    `Payment Status: ${String(order.payment_status).toUpperCase()}`,
    `Order Type: ${String(order.order_type).toUpperCase()}`,
    `Estimated Preparation Time: ${order.prep_time_minutes || 15} Minutes.`,
    order.notes ? `Special Instructions: ${order.notes}` : null,
  ]
    .filter((line) => line !== null)
    .join('\n');
}

export function buildCustomerBillMessage(order, settings) {
  const shopName = settings.shop_name || "Famous Haryana's Mashhoor Jalebi";
  return [
    `Thank you for ordering from ${shopName}!`,
    'Your order has been confirmed.',
    `Order Number: ${order.order_number}`,
    `Bill Number: ${order.bill_number}`,
    `Total: ₹${roundMoney(order.grand_total)}`,
    `Estimated Preparation Time: ${order.prep_time_minutes || 15} Minutes`,
    'Your bill is attached.',
    'Thank you for choosing us!',
  ].join('\n');
}

async function recordNotificationIdempotent(db, entry) {
  const now = new Date().toISOString();
  const existing = await db.get('SELECT * FROM notifications WHERE unique_key = ?', [
    entry.unique_key,
  ]);
  if (existing) {
    return existing;
  }

  await db.run(
    `INSERT INTO notifications (
      order_id, recipient_type, recipient_phone, channel, event_type,
      unique_key, status, provider_message_id, error_message, message_body,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(unique_key) DO NOTHING`,
    [
      entry.order_id,
      entry.recipient_type,
      entry.recipient_phone,
      entry.channel,
      entry.event_type,
      entry.unique_key,
      entry.status,
      entry.provider_message_id || '',
      entry.error_message || '',
      entry.message_body || '',
      now,
      now,
    ]
  );

  return db.get('SELECT * FROM notifications WHERE unique_key = ?', [entry.unique_key]);
}

export async function dispatchOrderConfirmedNotifications(db, order, settings) {
  // Never notify owner/customer as confirmed until online payment is actually PAID!
  const isOnlineGateway = order.payment_method === 'Razorpay' || order.payment_method === 'UPI';
  if (order.order_source === 'online' && isOnlineGateway && order.payment_status !== 'Paid') {
    return [];
  }

  const results = [];
  const ownerPhone = settings.owner_whatsapp || '+919215211025';
  const ownerMsg = buildOwnerNewOrderMessage(order, settings);
  const ownerKey = `owner_new_order:${order.id}`;

  const existingOwner = await db.get('SELECT * FROM notifications WHERE unique_key = ?', [ownerKey]);
  if (!existingOwner) {
    let waResult = await sendMetaWhatsAppText({
      token: settings.meta_whatsapp_token,
      phoneNumberId: settings.meta_whatsapp_phone_id,
      toPhone: ownerPhone,
      text: ownerMsg,
    });
    let channel = 'whatsapp';

    // SMS alternative if Meta WhatsApp not configured or failed and SMS IS configured
    if (
      waResult.status !== 'sent' &&
      settings.sms_provider &&
      settings.sms_provider !== 'none' &&
      settings.sms_api_key
    ) {
      const smsFallback = await sendSmsMessage({
        provider: settings.sms_provider,
        apiKey: settings.sms_api_key,
        senderId: settings.sms_sender_id,
        toPhone: ownerPhone,
        message: `${order.order_number} (${order.bill_number}) ₹${order.grand_total} ${order.order_type} ${order.payment_status}`,
      });
      if (smsFallback.status === 'sent') {
        waResult = smsFallback;
        channel = 'sms';
      }
    }

    results.push(
      await recordNotificationIdempotent(db, {
        order_id: order.id,
        recipient_type: 'owner',
        recipient_phone: ownerPhone,
        channel,
        event_type: 'new_online_order',
        unique_key: ownerKey,
        status: waResult.status,
        provider_message_id: waResult.providerMessageId,
        error_message: waResult.error,
        message_body: ownerMsg,
      })
    );

    // Optional automated phone-call alert webhook
    if (settings.call_webhook_url) {
      const callKey = `owner_call:${order.id}`;
      let callStatus = 'failed';
      let callErr = '';
      try {
        const res = await fetch(settings.call_webhook_url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: ownerPhone,
            orderNumber: order.order_number,
            total: order.grand_total,
            customerName: order.customer_name,
          }),
          signal: AbortSignal.timeout(4000),
        });
        callStatus = res.ok ? 'sent' : 'failed';
        if (!res.ok) callErr = `Webhook HTTP ${res.status}`;
      } catch (err) {
        callErr = err.message;
      }
      results.push(
        await recordNotificationIdempotent(db, {
          order_id: order.id,
          recipient_type: 'owner',
          recipient_phone: ownerPhone,
          channel: 'call',
          event_type: 'new_online_order_call',
          unique_key: callKey,
          status: callStatus,
          error_message: callErr,
          message_body: `Call trigger for ${order.order_number}`,
        })
      );
    }
  }

  // Customer WhatsApp Receipt (PDF) — NEVER sends kitchen receipt!
  const custPhone = order.whatsapp_number || order.customer_phone;
  if (custPhone) {
    const custKey = `customer_bill:${order.id}`;
    const existingCust = await db.get('SELECT * FROM notifications WHERE unique_key = ?', [custKey]);
    if (!existingCust) {
      const custMsg = buildCustomerBillMessage(order, settings);
      let custResult = {
        status: 'not_configured',
        providerMessageId: '',
        error: 'Meta WhatsApp API credentials not configured.',
      };

      if (settings.meta_whatsapp_token && settings.meta_whatsapp_phone_id) {
        const pdfBuffer = await generateCustomerReceiptPdfBuffer(order, settings);
        custResult = await sendMetaWhatsAppDocument({
          token: settings.meta_whatsapp_token,
          phoneNumberId: settings.meta_whatsapp_phone_id,
          toPhone: custPhone,
          pdfBuffer,
          filename: `${order.bill_number}-${order.order_number}.pdf`,
          caption: custMsg,
        });
      }

      results.push(
        await recordNotificationIdempotent(db, {
          order_id: order.id,
          recipient_type: 'customer',
          recipient_phone: custPhone,
          channel: 'whatsapp',
          event_type: 'customer_pdf_bill',
          unique_key: custKey,
          status: custResult.status,
          provider_message_id: custResult.providerMessageId,
          error_message: custResult.error,
          message_body: custMsg,
        })
      );
    }
  }

  return results;
}

export async function dispatchCustomerStatusUpdate(db, order, settings) {
  const custPhone = order.whatsapp_number || order.customer_phone;
  if (!custPhone) return null;

  const uniqueKey = `status:${order.id}:${order.order_status}`;
  const existing = await db.get('SELECT * FROM notifications WHERE unique_key = ?', [uniqueKey]);
  if (existing) return existing;

  const statusText = [
    `Famous Haryana's Mashhoor Jalebi`,
    `Order ${order.order_number} Update: ${order.order_status}`,
    order.order_status === 'Rejected' && order.rejection_reason
      ? `Reason: ${order.rejection_reason}`
      : `Estimated Prep Time: ${order.prep_time_minutes} Minutes`,
    order.refund_status ? `Refund Status: ${order.refund_status}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  let res = await sendMetaWhatsAppText({
    token: settings.meta_whatsapp_token,
    phoneNumberId: settings.meta_whatsapp_phone_id,
    toPhone: custPhone,
    text: statusText,
  });

  return recordNotificationIdempotent(db, {
    order_id: order.id,
    recipient_type: 'customer',
    recipient_phone: custPhone,
    channel: 'whatsapp',
    event_type: `status_${slugKey(order.order_status)}`,
    unique_key: uniqueKey,
    status: res.status,
    provider_message_id: res.providerMessageId,
    error_message: res.error,
    message_body: statusText,
  });
}

function slugKey(str) {
  return String(str || '').toLowerCase().replace(/[^a-z0-9]+/g, '_');
}
