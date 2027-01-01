// Gemini-freundlicher CSV-Export (UTF-8, klare ISO-Spalten, Komma-getrennt)
// & Backup-Import inkl. automatischer TravelSpend-CSV-Erkennung

import { COUNTRY_TO_CURRENCY, getCountryName } from './constants.js';
import { addDaysISO, daysBetweenInclusive, generateId, getDateRangeList, todayISO } from './utils.js';

export const CSV_HEADERS = [
  'date',
  'end_date',
  'spread_days',
  'title',
  'category',
  'category_id',
  'amount_original',
  'currency',
  'amount_eur',
  'exchange_rate_to_eur',
  'rate_date',
  'rate_manual_override',
  'country_code',
  'country_name',
  'payment_method',
  'is_pre_trip',
  'note',
  'created_by_name',
  'id'
];

function escapeCsvCell(val) {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildTripCsv(trip, expenses) {
  const catMap = new Map((trip.categories || []).map(c => [c.id, c]));
  const sorted = [...expenses].sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.createdAt || 0) - (b.createdAt || 0));

  const rows = [CSV_HEADERS.join(',')];
  for (const e of sorted) {
    const cat = catMap.get(e.categoryId);
    const cells = [
      e.date || '',
      e.endDate || e.date || '',
      e.spreadDays || daysBetweenInclusive(e.date, e.endDate || e.date),
      e.title || '',
      cat ? cat.name : (e.categoryId || 'Andere Ausgaben'),
      e.categoryId || 'andere',
      Number(e.amount || 0).toFixed(2),
      e.currency || 'EUR',
      Number(e.amountEur || 0).toFixed(2),
      Number(e.exchangeRateToEur || 1).toFixed(6),
      e.rateDate || e.date || '',
      e.rateManualOverride ? 'true' : 'false',
      e.countryCode || '',
      e.countryName || (e.countryCode ? getCountryName(e.countryCode) : ''),
      e.paymentMethod || '',
      e.isPreTrip ? 'true' : 'false',
      e.note || '',
      e.createdByName || '',
      e.id || ''
    ];
    rows.push(cells.map(escapeCsvCell).join(','));
  }
  return '\uFEFF' + rows.join('\n');
}

export function downloadCsv(filename, csvContent) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// Robuster RFC-4180 CSV-Parser (unterstützt Komma und Semikolon automatisch)
export function parseCsvText(rawText) {
  const text = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!text) return [];
  const firstLine = text.split('\n')[0];
  const delimiter = (firstLine.split(';').length > firstLine.split(',').length) ? ';' : ',';

  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some(c => c.trim() !== '')) rows.push(row);
  if (rows.length < 2) return [];

  const headers = rows[0].map(h => h.trim().toLowerCase().replace(/\s+/g, '_'));
  return rows.slice(1)
    .filter(r => r.some(c => c.trim() !== ''))
    .map(r => {
      const obj = {};
      headers.forEach((h, idx) => { obj[h] = (r[idx] ?? '').trim(); });
      return obj;
    });
}

function parseNum(s, fallback = 0) {
  if (s === undefined || s === null || s === '') return fallback;
  let cleaned = String(s).trim().replace(/[^0-9,.-]/g, '');
  if (!cleaned) return fallback;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (cleaned.includes(',')) {
    cleaned = cleaned.replace(',', '.');
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

export function normalizeImportDate(raw) {
  const s = String(raw || '').trim();
  if (!s) return todayISO();
  // YYYY-MM-DD or YYYY-MM-DDTHH:mm... or YYYY/MM/DD
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) {
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  }
  // DD.MM.YYYY or DD/MM/YYYY
  m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    // Falls MM/DD/YYYY (US-Format mit Monat <= 12 und Tag > 12)
    const [day, month] = b > 12 ? [b, a] : [a, b];
    return `${m[3]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  return todayISO();
}

// TravelSpend (EN & DE) Kategorien-Mapping auf unsere Standard-Kategorien
const TRAVELSPEND_CATEGORY_MAP = {
  'food': 'restaurants',
  'food & drinks': 'restaurants',
  'restaurant': 'restaurants',
  'restaurants': 'restaurants',
  'essen': 'restaurants',
  'essen & trinken': 'restaurants',
  'drinks': 'getraenke',
  'coffee': 'getraenke',
  'getränke': 'getraenke',
  'groceries': 'einkaeufe',
  'supermarket': 'einkaeufe',
  'einkäufe': 'einkaeufe',
  'lebensmittel': 'einkaeufe',
  'accommodation': 'unterkuenfte',
  'accommodations': 'unterkuenfte',
  'lodging': 'unterkuenfte',
  'hotel': 'unterkuenfte',
  'unterkunft': 'unterkuenfte',
  'unterkünfte': 'unterkuenfte',
  'transport': 'transport',
  'transportation': 'transport',
  'transit': 'transport',
  'flights': 'fluege',
  'flight': 'fluege',
  'flüge': 'fluege',
  'flug': 'fluege',
  'activities': 'aktivitaeten',
  'activity': 'aktivitaeten',
  'aktivitäten': 'aktivitaeten',
  'sightseeing': 'sehenswuerdigkeiten',
  'sehenswürdigkeiten': 'sehenswuerdigkeiten',
  'entertainment': 'unterhaltung',
  'unterhaltung': 'unterhaltung',
  'shopping': 'shopping',
  'fees': 'gebuehren',
  'fees & charges': 'gebuehren',
  'gebühren': 'gebuehren',
  'exchange': 'wechselgebuehren',
  'exchange fees': 'wechselgebuehren',
  'wechselgebühren': 'wechselgebuehren',
  'laundry': 'waesche',
  'wäsche': 'waesche',
  'internet': 'internet',
  'phone': 'internet',
  'sim': 'internet',
  'mobile': 'internet',
  'internet & mobilfunk': 'internet',
  'general': 'andere',
  'other': 'andere',
  'others': 'andere',
  'sonstiges': 'andere',
  'andere': 'andere',
  'andere ausgaben': 'andere'
};

// Reverse-Lookup: Deutscher oder Englischer Ländername -> ISO-2 Code
const COUNTRY_NAME_TO_CODE = (() => {
  const map = new Map();
  let enNames = null;
  try { enNames = new Intl.DisplayNames(['en'], { type: 'region' }); } catch { /* ignore */ }
  for (const code of Object.keys(COUNTRY_TO_CURRENCY)) {
    map.set(code.toLowerCase(), code);
    const de = getCountryName(code);
    if (de) map.set(de.toLowerCase(), code);
    if (enNames) {
      try {
        const en = enNames.of(code);
        if (en) map.set(en.toLowerCase(), code);
      } catch { /* ignore */ }
    }
  }
  return map;
})();

function resolveCountry(rawCode, rawName) {
  const c = String(rawCode || '').trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(c)) {
    return { countryCode: c, countryName: rawName || getCountryName(c) };
  }
  const n = String(rawName || '').trim();
  if (n) {
    const matched = COUNTRY_NAME_TO_CODE.get(n.toLowerCase());
    if (matched) return { countryCode: matched, countryName: getCountryName(matched) };
  }
  return { countryCode: '', countryName: n.slice(0, 80) };
}

export function mapCsvRowsToExpenses(rows, trip, currentUser) {
  const catById = new Map((trip.categories || []).map(c => [c.id.toLowerCase(), c]));
  const catByName = new Map((trip.categories || []).map(c => [c.name.toLowerCase(), c]));
  const imported = [];
  const baseNow = Date.now();

  for (let idx = 0; idx < rows.length; idx++) {
    const r = rows[idx];
    const date = normalizeImportDate(r.date || r.datum || r.start_date || r.startdate);

    const rawEnd = r.end_date || r.enddate || '';
    const spreadDaysCol = Math.max(1, Math.min(365, Math.floor(parseNum(r.spread_days || r.days || 1, 1))));
    let endDate = rawEnd ? normalizeImportDate(rawEnd) : date;
    if (endDate <= date && spreadDaysCol > 1) {
      endDate = addDaysISO(date, spreadDaysCol - 1);
    }

    const title = (
      r.title || r.titel || r.description || r.beschreibung || r.name || r.category || r.kategorie || 'Importierte Ausgabe'
    ).trim().slice(0, 140);

    const rawAmt = parseNum(
      r.amount_original || r.amount || r.betrag || r.price || r.cost || r.value,
      0
    );
    const rawEur = parseNum(
      r.amount_eur || r.amountinhomecurrency || r.amount_in_home_currency || r.home_amount || r.homeamount || r.converted_amount || r.convertedamount || r.eur || r.betrag_eur,
      0
    );

    const totalAmount = Math.abs(rawAmt) > 0 ? Math.abs(rawAmt) : Math.abs(rawEur);
    const totalEur = Math.abs(rawEur) > 0 ? Math.abs(rawEur) : totalAmount;
    if (!(totalAmount > 0) && !(totalEur > 0)) continue;

    const rawCur = (r.currency || r.waehrung || r.currency_code || r.currencycode || 'EUR').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
    const currency = /^[A-Z]{3}$/.test(rawCur) ? rawCur : 'EUR';
    const rate = parseNum(r.exchange_rate_to_eur || r.exchange_rate || r.exchangerate || r.kurs, totalAmount > 0 ? totalEur / totalAmount : 1);
    const safeRate = rate > 0 ? rate : 1;

    const catKeyId = (r.category_id || '').toLowerCase();
    const catKeyName = (r.category || r.kategorie || r.category_name || '').toLowerCase().trim();
    const mappedStdId = TRAVELSPEND_CATEGORY_MAP[catKeyName];
    const matchedCat = catById.get(catKeyId) || catByName.get(catKeyName) || (mappedStdId ? catById.get(mappedStdId) : null);
    const categoryId = matchedCat ? matchedCat.id : 'andere';

    const { countryCode, countryName } = resolveCountry(
      r.country_code || r.countrycode || r.land_code,
      r.country_name || r.country || r.land
    );

    const preRaw = String(r.is_pre_trip || r.pretrip || r.pre_trip || r.excludefrombudget || r.vorab || '').toLowerCase();
    const isPreTrip = preRaw === 'true' || preRaw === '1' || preRaw === 'yes' || preRaw === 'ja';

    const paymentMethod = String(r.payment_method || r.paymentmethod || r.payment || r.zahlungsmittel || '').slice(0, 60);
    const note = String(r.note || r.notes || r.notiz || r.comment || '').slice(0, 1000);
    const rateDate = r.rate_date ? normalizeImportDate(r.rate_date) : date;
    const rateManualOverride = String(r.rate_manual_override || '').toLowerCase() === 'true';

    // Falls TravelSpend-Eintrag über mehrere Tage verteilt war -> echte verknüpfte Tageseinträge erzeugen!
    const dayList = endDate > date ? getDateRangeList(date, endDate) : [date];
    if (dayList.length > 1) {
      const spreadGroupId = generateId('grp');
      const n = dayList.length;
      const baseDailyAmt = Math.floor((totalAmount / n) * 100) / 100;
      const baseDailyEur = Math.floor((totalEur / n) * 100) / 100;
      const remAmt = Number((totalAmount - baseDailyAmt * n).toFixed(2));
      const remEur = Number((totalEur - baseDailyEur * n).toFixed(2));
      for (let i = 0; i < n; i++) {
        const isLast = i === n - 1;
        imported.push({
          id: `${spreadGroupId}_d${String(i + 1).padStart(4, '0')}`,
          title,
          amount: Math.max(0.01, Number((baseDailyAmt + (isLast ? remAmt : 0)).toFixed(2))),
          currency,
          amountEur: Math.max(0.01, Number((baseDailyEur + (isLast ? remEur : 0)).toFixed(2))),
          exchangeRateToEur: safeRate,
          rateDate,
          rateManualOverride,
          categoryId,
          countryCode,
          countryName,
          date: dayList[i],
          endDate: dayList[i],
          spreadDays: n,
          spreadGroupId,
          spreadTotalAmount: Number(totalAmount.toFixed(2)),
          spreadTotalEur: Number(totalEur.toFixed(2)),
          spreadDayIndex: i + 1,
          isPreTrip,
          paymentMethod,
          note,
          recurringId: '',
          createdBy: currentUser?.uid || 'import',
          createdByName: (r.created_by_name || currentUser?.displayName || currentUser?.email || '').slice(0, 100),
          createdAt: baseNow + idx * 100 + i,
          updatedAt: baseNow
        });
      }
    } else {
      imported.push({
        id: r.id || generateId('exp'),
        title,
        amount: Math.max(0.01, Number(totalAmount.toFixed(2))),
        currency,
        amountEur: Math.max(0.01, Number(totalEur.toFixed(2))),
        exchangeRateToEur: safeRate,
        rateDate,
        rateManualOverride,
        categoryId,
        countryCode,
        countryName,
        date,
        endDate: date,
        spreadDays: 1,
        isPreTrip,
        paymentMethod,
        note,
        recurringId: '',
        createdBy: currentUser?.uid || 'import',
        createdByName: (r.created_by_name || currentUser?.displayName || currentUser?.email || '').slice(0, 100),
        createdAt: baseNow + idx,
        updatedAt: baseNow
      });
    }
  }

  return imported;
}
