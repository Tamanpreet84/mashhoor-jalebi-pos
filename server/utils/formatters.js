export function getShopDateParts(dateInput = new Date(), timeZone = 'Asia/Kolkata') {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).formatToParts(date);

  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }

  return {
    isoDate: `${map.year}-${map.month}-${map.day}`,
    displayDate: `${map.day}-${map.month}-${map.year}`,
    displayTime: `${map.hour}:${map.minute} ${(map.dayPeriod || '').toUpperCase()}`.trim(),
    isoTimestamp: date.toISOString(),
  };
}

export function roundMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function formatOrderSeq(prefix, num) {
  return `${prefix}-${String(num).padStart(4, '0')}`;
}

export function slugify(text) {
  return (
    String(text || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `cat-${Date.now()}`
  );
}

export function normalizeMobile(input) {
  const digits = String(input || '').replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}

export function formatWhatsAppE164(input) {
  const digits = String(input || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.startsWith('0') && digits.length === 11) return `91${digits.slice(1)}`;
  return digits;
}

export function computeDefaultPrepMinutes(items, settings) {
  const small = Math.max(5, Number(settings.prep_time_small_mins || 10));
  const medium = Math.max(5, Number(settings.prep_time_medium_mins || 15));
  const large = Math.max(5, Number(settings.prep_time_large_mins || 25));

  const totalQty = (items || []).reduce((acc, i) => acc + Number(i.quantity || 1), 0);
  const hasOneKg = (items || []).some((i) => /1\s*kg/i.test(String(i.item_name || '')));
  if (totalQty >= 6 || hasOneKg) return large;
  if (totalQty >= 3) return medium;
  return small;
}

export function addMinutesIso(isoTimestamp, minutes) {
  const dt = new Date(isoTimestamp);
  dt.setMinutes(dt.getMinutes() + Number(minutes || 15));
  return dt.toISOString();
}
