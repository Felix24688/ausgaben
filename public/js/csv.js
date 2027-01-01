// Gemini-freundlicher CSV-Export (UTF-8, klare ISO-Spalten, Komma-getrennt) & Backup-Import

import { getCountryName } from './constants.js';
import { daysBetweenInclusive, generateId, todayISO } from './utils.js';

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
  // UTF-8 BOM für korrekte Umlaute in Excel & kompatibel mit Gemini/Python/Sheets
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

  const headers = rows[0].map(h => h.trim().toLowerCase());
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
  let cleaned = String(s).trim().replace(/\s/g, '');
  if (cleaned.includes(',') && cleaned.includes('.')) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',')) {
    cleaned = cleaned.replace(',', '.');
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

export function mapCsvRowsToExpenses(rows, trip, currentUser) {
  const catById = new Map((trip.categories || []).map(c => [c.id.toLowerCase(), c]));
  const catByName = new Map((trip.categories || []).map(c => [c.name.toLowerCase(), c]));
  const imported = [];

  for (const r of rows) {
    const date = r.date || r.datum || todayISO();
    const endDate = r.end_date || r.enddatum || date;
    const title = r.title || r.titel || r.beschreibung || 'Importierte Ausgabe';
    const amount = parseNum(r.amount_original || r.betrag || r.amount, 0);
    const amountEur = parseNum(r.amount_eur || r.betrag_eur || amount, amount);
    if (amount <= 0 && amountEur <= 0) continue;

    const currency = (r.currency || r.waehrung || 'EUR').toUpperCase().slice(0, 3);
    const rate = parseNum(r.exchange_rate_to_eur || r.kurs, amount > 0 ? amountEur / amount : 1);

    const catKeyId = (r.category_id || '').toLowerCase();
    const catKeyName = (r.category || r.kategorie || '').toLowerCase();
    const matchedCat = catById.get(catKeyId) || catByName.get(catKeyName);
    const categoryId = matchedCat ? matchedCat.id : 'andere';

    const countryCode = (r.country_code || r.land_code || '').toUpperCase().slice(0, 2);
    const countryName = r.country_name || r.land || (countryCode ? getCountryName(countryCode) : '');
    const isPreTrip = String(r.is_pre_trip || r.vorab || '').toLowerCase() === 'true' || String(r.is_pre_trip || '') === '1';

    imported.push({
      id: r.id || generateId('exp'),
      title: title.slice(0, 140),
      amount: amount > 0 ? amount : amountEur,
      currency,
      amountEur: amountEur > 0 ? amountEur : amount * rate,
      exchangeRateToEur: rate > 0 ? rate : 1,
      rateDate: r.rate_date || date,
      rateManualOverride: String(r.rate_manual_override || '').toLowerCase() === 'true',
      categoryId,
      countryCode,
      countryName,
      date,
      endDate: endDate >= date ? endDate : date,
      spreadDays: daysBetweenInclusive(date, endDate >= date ? endDate : date),
      isPreTrip,
      paymentMethod: r.payment_method || r.zahlungsmittel || '',
      note: (r.note || r.notiz || '').slice(0, 1000),
      createdBy: currentUser?.uid || 'import',
      createdByName: r.created_by_name || currentUser?.displayName || currentUser?.email || '',
      createdAt: Date.now(),
      updatedAt: Date.now()
    });
  }

  return imported;
}
