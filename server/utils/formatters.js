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

  const day = map.day;
  const month = map.month;
  const year = map.year;
  const dayPeriod = (map.dayPeriod || '').toUpperCase();
  const hour = map.hour;
  const minute = map.minute;

  return {
    isoDate: `${year}-${month}-${day}`,
    displayDate: `${day}-${month}-${year}`,
    displayTime: `${hour}:${minute} ${dayPeriod}`.trim(),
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
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `cat-${Date.now()}`;
}
