// Wechselkurs-Service mit Offline-Cache & historischen Kursen (eingefroren am Buchungstag)
// Verwendet kostenlose, CORS-freundliche APIs ohne Key: Frankfurter (EZB) + open.er-api Fallback

import { todayISO } from './utils.js';

const CACHE_KEY = 'wb_ausgaben_fx_cache_v1';

// Fallback-Referenzkurse (1 EUR = X Fremdwährung), falls APIs & Cache komplett offline fehlen
const STATIC_FALLBACK_RATES_FROM_EUR = {
  EUR: 1, USD: 1.09, GBP: 0.85, CHF: 0.94, JPY: 162, THB: 37.5, VND: 27200,
  IDR: 17300, MYR: 4.85, SGD: 1.45, PHP: 62.5, KHR: 4420, LAK: 23500, CNY: 7.85,
  HKD: 8.5, TWD: 35, KRW: 1490, INR: 91, LKR: 325, NPR: 145, AUD: 1.66, NZD: 1.81,
  CAD: 1.5, MXN: 21.5, BRL: 6.2, ARS: 1120, CLP: 1030, COP: 4650, PEN: 4.05,
  CRC: 555, GTQ: 8.4, AED: 4.0, QAR: 3.97, OMR: 0.42, JOD: 0.77, TRY: 38.5,
  EGP: 53.5, MAD: 10.8, ZAR: 19.8, KES: 141, TZS: 2850, GEL: 2.95, PLN: 4.28,
  CZK: 25.1, HUF: 405, RON: 4.98, SEK: 11.4, NOK: 11.8, DKK: 7.46, ISK: 150,
  ALL: 99, RSD: 117, BAM: 1.96, BGN: 1.96, UAH: 45, ILS: 4.05, SAR: 4.09,
  DOP: 65, BOB: 7.5, UYU: 45, MUR: 50, MVR: 16.8, SCR: 14.8, FJD: 2.45
};

function loadCache() {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveCache(cache) {
  try {
    // Nur die letzten 40 Datumseinträge behalten, damit localStorage schlank bleibt
    const keys = Object.keys(cache).sort().slice(-40);
    const trimmed = {};
    keys.forEach(k => { trimmed[k] = cache[k]; });
    localStorage.setItem(CACHE_KEY, JSON.stringify(trimmed));
  } catch { /* ignore */ }
}

/**
 * Liefert Wechselkurs: wie viele EUR entspricht 1 Einheit von `currency`.
 * Speichert Kurse pro Datum (`YYYY-MM-DD`) im lokalen Cache.
 */
export async function getExchangeRateToEur(currency, dateISO = todayISO()) {
  const code = String(currency || 'EUR').toUpperCase();
  if (code === 'EUR') {
    return { rateToEur: 1, rateDate: dateISO, source: 'base' };
  }

  const today = todayISO();
  const queryDate = dateISO && dateISO < today ? dateISO : 'latest';
  const cacheKey = queryDate === 'latest' ? today : queryDate;
  const cache = loadCache();

  // 1. Treffer im lokalen Cache für exakt dieses Datum
  if (cache[cacheKey] && cache[cacheKey][code]) {
    return {
      rateToEur: 1 / cache[cacheKey][code],
      rateDate: cacheKey,
      source: 'cache'
    };
  }

  // 2. Frankfurter API (EZB-Referenzkurse, unterstützt historische Daten!)
  if (navigator.onLine) {
    try {
      const url = `https://api.frankfurter.app/${queryDate}?from=EUR`;
      const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (res.ok) {
        const data = await res.json();
        if (data && data.rates) {
          const effDate = data.date || cacheKey;
          cache[cacheKey] = { ...(cache[cacheKey] || {}), ...data.rates };
          saveCache(cache);
          if (data.rates[code]) {
            return {
              rateToEur: 1 / data.rates[code],
              rateDate: effDate,
              source: 'frankfurter'
            };
          }
        }
      }
    } catch { /* fallback below */ }

    // 3. open.er-api.com (unterstützt fast alle 160+ Weltwährungen!)
    try {
      const res = await fetch('https://open.er-api.com/v6/latest/EUR', { signal: AbortSignal.timeout(4500) });
      if (res.ok) {
        const data = await res.json();
        if (data && data.rates && data.rates[code]) {
          cache[today] = { ...(cache[today] || {}), ...data.rates };
          saveCache(cache);
          return {
            rateToEur: 1 / data.rates[code],
            rateDate: today,
            source: 'open-er-api'
          };
        }
      }
    } catch { /* fallback below */ }
  }

  // 4. Letzter gecachter Kurs aus beliebigem früheren Tag
  const cachedDates = Object.keys(cache).sort().reverse();
  for (const d of cachedDates) {
    if (cache[d] && cache[d][code]) {
      return {
        rateToEur: 1 / cache[d][code],
        rateDate: d,
        source: 'cache-stale'
      };
    }
  }

  // 5. Statischer Offline-Fallback
  if (STATIC_FALLBACK_RATES_FROM_EUR[code]) {
    return {
      rateToEur: 1 / STATIC_FALLBACK_RATES_FROM_EUR[code],
      rateDate: cacheKey,
      source: 'fallback'
    };
  }

  return {
    rateToEur: 1,
    rateDate: cacheKey,
    source: 'unknown'
  };
}

export function getCachedRateSync(currency, dateISO = todayISO()) {
  const code = String(currency || 'EUR').toUpperCase();
  if (code === 'EUR') return 1;
  const cache = loadCache();
  if (cache[dateISO]?.[code]) return 1 / cache[dateISO][code];
  const dates = Object.keys(cache).sort().reverse();
  for (const d of dates) {
    if (cache[d]?.[code]) return 1 / cache[d][code];
  }
  if (STATIC_FALLBACK_RATES_FROM_EUR[code]) return 1 / STATIC_FALLBACK_RATES_FROM_EUR[code];
  return 1;
}

/**
 * Browser-Geolocation + Reverse-Geocoding zu Land & Währung (BigDataCloud free client API).
 */
export async function detectLocationCurrency() {
  if (!navigator.geolocation || !navigator.onLine) return null;
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=de`;
          const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
          if (!res.ok) return resolve(null);
          const data = await res.json();
          if (data && data.countryCode) {
            resolve({
              countryCode: data.countryCode.toUpperCase(),
              countryName: data.countryName || data.countryCode,
              city: data.city || data.locality || ''
            });
            return;
          }
          resolve(null);
        } catch {
          resolve(null);
        }
      },
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 600000 }
    );
  });
}
