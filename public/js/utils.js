// Allgemeine Hilfsfunktionen: Formatierung, Datum, Mehrtags-Aufteilung, IDs, Escape

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function todayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseISODate(iso) {
  if (!iso || typeof iso !== 'string') return null;
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

export function toISODate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function daysBetweenInclusive(startISO, endISO) {
  const s = parseISODate(startISO);
  const e = parseISODate(endISO || startISO);
  if (!s || !e) return 1;
  const utcS = Date.UTC(s.getFullYear(), s.getMonth(), s.getDate());
  const utcE = Date.UTC(e.getFullYear(), e.getMonth(), e.getDate());
  const diff = Math.round((utcE - utcS) / 86400000);
  return diff >= 0 ? diff + 1 : 1;
}

export function getDateRangeList(startISO, endISO) {
  const s = parseISODate(startISO);
  const e = parseISODate(endISO || startISO);
  if (!s) return [];
  const end = e && e >= s ? e : s;
  const list = [];
  const cur = new Date(s.getFullYear(), s.getMonth(), s.getDate());
  let guard = 0;
  while (cur <= end && guard < 1825) {
    list.push(toISODate(cur));
    cur.setDate(cur.getDate() + 1);
    guard++;
  }
  return list;
}

export function addDaysISO(iso, days) {
  const d = parseISODate(iso);
  if (!d) return todayISO();
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

export function formatDateDE(iso, options = {}) {
  const d = parseISODate(iso);
  if (!d) return iso || '—';
  const defaultOpts = options.short
    ? { day: '2-digit', month: '2-digit' }
    : options.withWeekday
      ? { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }
      : { day: '2-digit', month: '2-digit', year: 'numeric' };
  return d.toLocaleDateString('de-DE', defaultOpts);
}

export function formatRelativeDay(iso) {
  const today = todayISO();
  if (iso === today) return 'Heute';
  if (iso === addDaysISO(today, -1)) return 'Gestern';
  if (iso === addDaysISO(today, 1)) return 'Morgen';
  return formatDateDE(iso, { withWeekday: true });
}

export function formatTimeDE(epochMs) {
  if (!epochMs) return 'noch nie';
  const d = new Date(epochMs);
  return d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}

export function formatMoney(amount, currency = 'EUR', maxDecimals = 2) {
  const val = Number(amount) || 0;
  const zeroDecimal = ['JPY', 'KRW', 'VND', 'IDR', 'CLP', 'PYG', 'UGX', 'RWF', 'MGA', 'LAK', 'KHR', 'MMK', 'HUF', 'ISK'].includes(currency);
  const decimals = zeroDecimal ? 0 : maxDecimals;
  try {
    return new Intl.NumberFormat('de-DE', {
      style: 'currency',
      currency,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    }).format(val);
  } catch {
    return `${val.toLocaleString('de-DE', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })} ${currency}`;
  }
}

export function formatNumberDE(val, decimals = 2) {
  return (Number(val) || 0).toLocaleString('de-DE', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

export function generateId(prefix = '') {
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
    : Math.random().toString(36).slice(2) + Date.now().toString(36);
  return prefix ? `${prefix}_${rand}` : rand;
}

export function generateInviteCode(length = 10) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => alphabet[b % alphabet.length]).join('');
}

export function slugifyCategory(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 32) || generateId('cat');
}

// Berechnet wiederkehrende Termine für eine Regel (z.B. nächste 6x jeden 1. im Monat)
export function computeRecurringDates(rule, upToDateISO = null) {
  const start = parseISODate(rule.startDate);
  if (!start) return [];
  const limitDate = upToDateISO ? parseISODate(upToDateISO) : null;
  const endLimit = rule.endDate ? parseISODate(rule.endDate) : null;
  const maxCount = Number(rule.maxOccurrences) > 0 ? Math.min(Number(rule.maxOccurrences), 365) : 365;
  const interval = Math.max(1, Number(rule.interval) || 1);
  const dates = [];

  for (let i = 0; i < maxCount; i++) {
    let d;
    if (rule.frequency === 'daily') {
      d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i * interval);
    } else if (rule.frequency === 'weekly') {
      d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i * 7 * interval);
    } else {
      // monthly
      const targetYear = start.getFullYear();
      const targetMonth = start.getMonth() + i * interval;
      const desiredDay = Number(rule.dayOfMonth) || start.getDate();
      const lastDay = new Date(targetYear, targetMonth + 1, 0).getDate();
      d = new Date(targetYear, targetMonth, Math.min(desiredDay, lastDay));
    }
    if (endLimit && d > endLimit) break;
    if (limitDate && d > limitDate) break;
    dates.push(toISODate(d));
  }
  return dates;
}

// Berechnet eine Ausgabe anteilig auf den Zeitraum [rangeStart, rangeEnd]
export function getExpenseAmountInRange(expense, rangeStartISO, rangeEndISO) {
  const total = Number(expense.amountEur) || 0;
  const expStart = expense.date;
  const expEnd = expense.endDate && expense.endDate >= expStart ? expense.endDate : expStart;
  if (expEnd === expStart) {
    return (expStart >= rangeStartISO && expStart <= rangeEndISO) ? total : 0;
  }
  const days = getDateRangeList(expStart, expEnd);
  if (!days.length) return 0;
  const perDay = total / days.length;
  const overlap = days.filter(d => d >= rangeStartISO && d <= rangeEndISO).length;
  return overlap * perDay;
}

export function debounce(fn, ms = 250) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}
