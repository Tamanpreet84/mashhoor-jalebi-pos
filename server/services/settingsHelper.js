import {
  DEFAULT_SETTINGS,
  PUBLIC_SETTING_KEYS,
  SECRET_SETTING_KEYS,
} from '../db/seed.js';

const ENV_OVERRIDES = {
  owner_whatsapp: 'OWNER_WHATSAPP',
  razorpay_key_id: 'RAZORPAY_KEY_ID',
  razorpay_key_secret: 'RAZORPAY_KEY_SECRET',
  razorpay_webhook_secret: 'RAZORPAY_WEBHOOK_SECRET',
  meta_whatsapp_token: 'META_WHATSAPP_TOKEN',
  meta_whatsapp_phone_id: 'META_WHATSAPP_PHONE_ID',
  meta_whatsapp_verify_token: 'META_WHATSAPP_VERIFY_TOKEN',
  sms_provider: 'SMS_PROVIDER',
  sms_api_key: 'SMS_API_KEY',
  sms_sender_id: 'SMS_SENDER_ID',
  call_webhook_url: 'CALL_WEBHOOK_URL',
};

export async function getRawSettingsMap(executor) {
  const rows = await executor.all('SELECT key, value FROM settings');
  const merged = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    merged[r.key] = r.value;
  }
  for (const [settingKey, envName] of Object.entries(ENV_OVERRIDES)) {
    if (process.env[envName]) {
      merged[settingKey] = process.env[envName];
    }
  }
  return merged;
}

export async function getPublicSettingsMap(executor) {
  const raw = await getRawSettingsMap(executor);
  const pub = {};
  for (const key of PUBLIC_SETTING_KEYS) {
    pub[key] = raw[key] ?? '';
  }
  // Safe boolean capabilities (never leak secret keys!)
  pub.razorpay_configured = Boolean(raw.razorpay_key_id && raw.razorpay_key_secret);
  pub.razorpay_key_id = raw.razorpay_key_id || '';
  pub.whatsapp_configured = Boolean(raw.meta_whatsapp_token && raw.meta_whatsapp_phone_id);
  pub.sms_configured = Boolean(raw.sms_provider && raw.sms_provider !== 'none' && raw.sms_api_key);
  return pub;
}

export async function getCashierSettingsMap(executor) {
  const pub = await getPublicSettingsMap(executor);
  const raw = await getRawSettingsMap(executor);
  return {
    ...pub,
    printer_mode: raw.printer_mode,
    printer_bridge_url: raw.printer_bridge_url,
    customer_printer_name: raw.customer_printer_name,
    kitchen_printer_name: raw.kitchen_printer_name,
    paper_width: raw.paper_width,
    auto_print_both: raw.auto_print_both,
  };
}

export function maskSecret(val) {
  if (!val) return '';
  if (val.length <= 6) return '******';
  return `${'*'.repeat(Math.min(12, val.length - 4))}${val.slice(-4)}`;
}

export async function getOwnerSettingsMap(executor) {
  const raw = await getRawSettingsMap(executor);
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (SECRET_SETTING_KEYS.has(k)) {
      out[k] = '';
      out[`${k}_configured`] = Boolean(v);
      out[`${k}_masked`] = maskSecret(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}
