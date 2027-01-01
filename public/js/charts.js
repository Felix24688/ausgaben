// Berechnungslogik & interaktive SVG-Charts für Statistiken (100% offline-fähig, keine externen Abhängigkeiten)

import { countryCodeToFlag, getCountryName } from './constants.js';
import { daysBetweenInclusive, escapeHtml, formatDateDE, formatMoney, getDateRangeList, todayISO } from './utils.js';

export function computeTripStats(trip, expenses) {
  const catMap = new Map((trip.categories || []).map(c => [c.id, c]));
  const today = todayISO();

  let totalEur = 0;
  let onTripEur = 0;
  let preTripEur = 0;
  let todayEur = 0;

  const byCategory = new Map();
  const byCountry = new Map();
  const byDay = new Map();
  const byPayment = new Map();
  const titleCounts = new Map();
  const countryDays = new Map();

  for (const e of expenses) {
    const eur = Number(e.amountEur) || 0;
    totalEur += eur;

    const isPre = Boolean(e.isPreTrip);
    if (isPre) {
      preTripEur += eur;
    } else {
      onTripEur += eur;
    }

    // Kategorie
    const catId = e.categoryId || 'andere';
    const cat = catMap.get(catId) || { id: catId, name: 'Andere Ausgaben', icon: '📦', color: '#94a3b8' };
    if (!byCategory.has(catId)) {
      byCategory.set(catId, { ...cat, totalEur: 0, onTripEur: 0, preTripEur: 0, count: 0 });
    }
    const cEntry = byCategory.get(catId);
    cEntry.totalEur += eur;
    cEntry.count += 1;
    if (isPre) cEntry.preTripEur += eur;
    else cEntry.onTripEur += eur;

    // Land
    const cCode = (e.countryCode || 'XX').toUpperCase();
    const cName = e.countryCode ? (e.countryName || getCountryName(cCode)) : 'Ohne Land';
    if (!byCountry.has(cCode)) {
      byCountry.set(cCode, {
        code: cCode,
        name: cName,
        flag: e.countryCode ? countryCodeToFlag(cCode) : '🌍',
        totalEur: 0,
        onTripEur: 0,
        preTripEur: 0,
        count: 0
      });
    }
    const coEntry = byCountry.get(cCode);
    coEntry.totalEur += eur;
    coEntry.count += 1;
    if (isPre) coEntry.preTripEur += eur;
    else coEntry.onTripEur += eur;

    // Zahlungsmittel
    const pm = (e.paymentMethod || '').trim() || 'Nicht angegeben';
    byPayment.set(pm, (byPayment.get(pm) || 0) + eur);

    // Häufigste Titel (z.B. Mixue)
    const tKey = (e.title || '').trim();
    if (tKey) {
      const lower = tKey.toLowerCase();
      if (!titleCounts.has(lower)) titleCounts.set(lower, { title: tKey, count: 0, totalEur: 0 });
      const tc = titleCounts.get(lower);
      tc.count += 1;
      tc.totalEur += eur;
    }

    // Mehrtags-Verteilung für Tagesdurchschnitt, Heute & Tagesverlauf
    const expStart = e.date || today;
    const expEnd = e.endDate && e.endDate >= expStart ? e.endDate : expStart;
    const days = getDateRangeList(expStart, expEnd);
    const perDay = days.length ? eur / days.length : eur;

    for (const d of days) {
      if (!isPre) {
        byDay.set(d, (byDay.get(d) || 0) + perDay);
        if (d === today) todayEur += perDay;
        if (e.countryCode) {
          if (!countryDays.has(cCode)) countryDays.set(cCode, new Set());
          countryDays.get(cCode).add(d);
        }
      }
    }
  }

  // Reisedauer & Tagesbudget
  const start = trip.startDate || today;
  const end = trip.endDate && trip.endDate >= start ? trip.endDate : null;
  const totalTripDays = end ? daysBetweenInclusive(start, end) : Math.max(1, daysBetweenInclusive(start, today));
  const elapsedEnd = end && end < today ? end : today;
  const elapsedDays = start <= today ? Math.max(1, daysBetweenInclusive(start, elapsedEnd)) : 0;
  const remainingDays = end ? Math.max(0, daysBetweenInclusive(today > start ? today : start, end)) : null;

  const budgetEur = Number(trip.budgetEur) || 0;
  const remainingBudgetEur = budgetEur - totalEur;
  const availableForDailyBudgetEur = Math.max(0, budgetEur - preTripEur);
  const dailyBudgetTargetEur = budgetEur > 0 ? availableForDailyBudgetEur / totalTripDays : 0;
  const avgDailyOnTripEur = elapsedDays > 0 ? onTripEur / elapsedDays : 0;
  const avgDailyTotalEur = elapsedDays > 0 ? totalEur / elapsedDays : 0;
  const remainingDailyAllowanceEur = remainingDays && remainingDays > 0
    ? (budgetEur - totalEur) / remainingDays
    : 0;

  // Sortierte Arrays
  const categories = [...byCategory.values()].sort((a, b) => b.totalEur - a.totalEur);
  const countries = [...byCountry.values()]
    .map(c => {
      const dCount = countryDays.get(c.code)?.size || 0;
      return { ...c, days: dCount, avgPerDay: dCount > 0 ? c.onTripEur / dCount : 0 };
    })
    .sort((a, b) => b.totalEur - a.totalEur);
  const payments = [...byPayment.entries()]
    .map(([name, total]) => ({ name, totalEur: total }))
    .sort((a, b) => b.totalEur - a.totalEur);

  const dailySeries = [...byDay.entries()]
    .map(([date, amount]) => ({ date, amount }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const topDay = dailySeries.length
    ? dailySeries.reduce((max, cur) => (cur.amount > max.amount ? cur : max), dailySeries[0])
    : null;
  const mostFrequentTitle = [...titleCounts.values()].sort((a, b) => b.count - a.count || b.totalEur - a.totalEur)[0] || null;

  return {
    totalEur,
    onTripEur,
    preTripEur,
    todayEur,
    budgetEur,
    remainingBudgetEur,
    availableForDailyBudgetEur,
    dailyBudgetTargetEur,
    avgDailyOnTripEur,
    avgDailyTotalEur,
    remainingDailyAllowanceEur,
    totalTripDays,
    elapsedDays,
    remainingDays,
    expenseCount: expenses.length,
    categories,
    countries,
    payments,
    dailySeries,
    topDay,
    mostFrequentTitle
  };
}

export function renderDonutSvg(categories, totalEur, { size = 210, stroke = 28 } = {}) {
  const cx = size / 2;
  const cy = size / 2;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;

  if (!categories.length || totalEur <= 0) {
    return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" class="donut-svg">
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="${stroke}" />
      <text x="${cx}" y="${cy + 5}" text-anchor="middle" fill="#8d99ad" font-size="13">Keine Daten</text>
    </svg>`;
  }

  let offset = 0;
  const segments = categories.map((cat) => {
    const pct = cat.totalEur / totalEur;
    const len = pct * circ;
    const seg = `<circle
      cx="${cx}" cy="${cy}" r="${r}"
      fill="none"
      stroke="${cat.color || '#38bdf8'}"
      stroke-width="${stroke}"
      stroke-dasharray="${Math.max(1, len - 1.5)} ${circ}"
      stroke-dashoffset="${-offset}"
      transform="rotate(-90 ${cx} ${cy})"
      class="donut-seg"
      data-cat-id="${escapeHtml(cat.id)}"
      data-cat-name="${escapeHtml(cat.name)}"
      data-cat-icon="${escapeHtml(cat.icon)}"
      data-cat-eur="${cat.totalEur.toFixed(2)}"
      data-cat-pct="${(pct * 100).toFixed(1)}"
    />`;
    offset += len;
    return seg;
  }).join('');

  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" class="donut-svg" role="img" aria-label="Ausgaben nach Kategorie">
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="${stroke}" />
    ${segments}
    <text x="${cx}" y="${cy - 6}" text-anchor="middle" fill="#8d99ad" font-size="11" class="donut-center-label">Gesamt</text>
    <text x="${cx}" y="${cy + 16}" text-anchor="middle" fill="#f7f8fa" font-size="18" font-weight="700" class="donut-center-val">${escapeHtml(formatMoney(totalEur, 'EUR', 0))}</text>
  </svg>`;
}

export function renderDailyTrendSvg(dailySeries, dailyTarget = 0, { height = 160 } = {}) {
  const slice = dailySeries.slice(-21);
  if (!slice.length) {
    return `<div class="chart-empty">Noch keine laufenden Tagesausgaben vorhanden.</div>`;
  }
  const width = Math.max(320, slice.length * 26);
  const padTop = 18;
  const padBottom = 26;
  const padX = 12;
  const chartH = height - padTop - padBottom;
  const maxVal = Math.max(...slice.map(d => d.amount), dailyTarget || 0, 10) * 1.15;
  const barW = Math.max(10, Math.min(24, (width - padX * 2) / slice.length - 6));
  const step = (width - padX * 2) / slice.length;

  const bars = slice.map((d, i) => {
    const h = Math.max(2, (d.amount / maxVal) * chartH);
    const x = padX + i * step + (step - barW) / 2;
    const y = padTop + (chartH - h);
    const over = dailyTarget > 0 && d.amount > dailyTarget;
    const fill = over ? '#fb7185' : '#38bdf8';
    const showLabel = slice.length <= 10 || i % Math.ceil(slice.length / 7) === 0 || i === slice.length - 1;
    return `<g class="bar-group">
      <title>${escapeHtml(formatDateDE(d.date))}: ${escapeHtml(formatMoney(d.amount, 'EUR'))}</title>
      <rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="4" fill="${fill}" opacity="0.92" />
      ${showLabel ? `<text x="${x + barW / 2}" y="${height - 8}" text-anchor="middle" fill="#8d99ad" font-size="10">${escapeHtml(formatDateDE(d.date, { short: true }))}</text>` : ''}
    </g>`;
  }).join('');

  let targetLine = '';
  if (dailyTarget > 0) {
    const ty = padTop + (chartH - (dailyTarget / maxVal) * chartH);
    targetLine = `<line x1="${padX}" y1="${ty}" x2="${width - padX}" y2="${ty}" stroke="#eae0d0" stroke-width="1.5" stroke-dasharray="5 4" opacity="0.7" />
      <text x="${width - padX}" y="${Math.max(12, ty - 5)}" text-anchor="end" fill="#eae0d0" font-size="10">Ziel ${escapeHtml(formatMoney(dailyTarget, 'EUR', 0))}/Tag</text>`;
  }

  return `<svg viewBox="0 0 ${width} ${height}" class="trend-svg" preserveAspectRatio="xMidYMid meet">
    ${bars}
    ${targetLine}
  </svg>`;
}
