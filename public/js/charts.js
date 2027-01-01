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
  const byMonth = new Map();
  const byCurrency = new Map();
  const byMember = new Map();
  const preTripByCat = new Map();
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
    if (isPre) {
      cEntry.preTripEur += eur;
      if (!preTripByCat.has(catId)) preTripByCat.set(catId, { ...cat, totalEur: 0, count: 0 });
      preTripByCat.get(catId).totalEur += eur;
      preTripByCat.get(catId).count += 1;
    } else {
      cEntry.onTripEur += eur;
    }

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

    // Monat (YYYY-MM)
    const monthKey = (e.date || today).slice(0, 7);
    if (!byMonth.has(monthKey)) byMonth.set(monthKey, { month: monthKey, totalEur: 0, onTripEur: 0, preTripEur: 0, count: 0 });
    const mEntry = byMonth.get(monthKey);
    mEntry.totalEur += eur;
    mEntry.count += 1;
    if (isPre) mEntry.preTripEur += eur;
    else mEntry.onTripEur += eur;

    // Währung
    const cur = (e.currency || 'EUR').toUpperCase();
    if (!byCurrency.has(cur)) byCurrency.set(cur, { code: cur, totalOrig: 0, totalEur: 0, count: 0 });
    const curEntry = byCurrency.get(cur);
    curEntry.totalOrig += Number(e.amount) || 0;
    curEntry.totalEur += eur;
    curEntry.count += 1;

    // Person / Erfasst von
    const mName = (e.createdByName || '').trim() || 'Unbekannt';
    if (!byMember.has(mName)) byMember.set(mName, { name: mName, totalEur: 0, count: 0 });
    byMember.get(mName).totalEur += eur;
    byMember.get(mName).count += 1;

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

  let onTripUpToTodayEur = 0;
  for (const [d, amt] of byDay.entries()) {
    if (d <= today) onTripUpToTodayEur += amt;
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
  const plannedBudgetToDateEur = elapsedDays > 0 ? dailyBudgetTargetEur * elapsedDays : 0;
  const surplusToDateEur = elapsedDays > 0 ? (plannedBudgetToDateEur - onTripUpToTodayEur) : remainingBudgetEur;
  const avgDailyOnTripEur = elapsedDays > 0 ? onTripUpToTodayEur / elapsedDays : 0;
  const avgDailyTotalEur = elapsedDays > 0 ? totalEur / elapsedDays : 0;
  const remainingDailyAllowanceEur = remainingDays && remainingDays > 0
    ? (budgetEur - totalEur) / remainingDays
    : 0;
  const projectedTotalEur = preTripEur + (avgDailyOnTripEur * totalTripDays);

  // Sortierte Arrays
  const categories = [...byCategory.values()].sort((a, b) => b.totalEur - a.totalEur);
  const preTripCategories = [...preTripByCat.values()].sort((a, b) => b.totalEur - a.totalEur);
  const countries = [...byCountry.values()]
    .map(c => {
      const dCount = countryDays.get(c.code)?.size || 0;
      return { ...c, days: dCount, avgPerDay: dCount > 0 ? c.onTripEur / dCount : 0 };
    })
    .sort((a, b) => b.totalEur - a.totalEur);
  const payments = [...byPayment.entries()]
    .map(([name, total]) => ({ name, totalEur: total }))
    .sort((a, b) => b.totalEur - a.totalEur);
  const months = [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month));
  const currencies = [...byCurrency.values()].sort((a, b) => b.totalEur - a.totalEur);
  const members = [...byMember.values()].sort((a, b) => b.totalEur - a.totalEur);
  const frequentItems = [...titleCounts.values()].sort((a, b) => b.count - a.count || b.totalEur - a.totalEur).slice(0, 8);

  const dailySeries = [...byDay.entries()]
    .map(([date, amount]) => ({ date, amount }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const topDay = dailySeries.length
    ? dailySeries.reduce((max, cur) => (cur.amount > max.amount ? cur : max), dailySeries[0])
    : null;
  const mostFrequentTitle = frequentItems[0] || null;
  const topKeywords = extractTopKeywords(expenses, 18);

  return {
    totalEur,
    onTripEur,
    onTripUpToTodayEur,
    preTripEur,
    todayEur,
    budgetEur,
    remainingBudgetEur,
    availableForDailyBudgetEur,
    dailyBudgetTargetEur,
    plannedBudgetToDateEur,
    surplusToDateEur,
    avgDailyOnTripEur,
    avgDailyTotalEur,
    remainingDailyAllowanceEur,
    projectedTotalEur,
    totalTripDays,
    elapsedDays,
    remainingDays,
    expenseCount: expenses.length,
    categories,
    preTripCategories,
    countries,
    payments,
    months,
    currencies,
    members,
    frequentItems,
    topKeywords,
    dailySeries,
    topDay,
    mostFrequentTitle
  };
}

// Mehrwort-Begriffe, die als EIN Schlagwort gezählt werden (längste zuerst!)
const MULTI_WORD_PHRASES = [
  { pattern: /\bbubble\s*teas?\b/gi, label: 'Bubble Tea' },
  { pattern: /\bmilk\s*teas?\b/gi, label: 'Milk Tea' },
  { pattern: /\bmatcha\s*lattes?\b/gi, label: 'Matcha Latte' },
  { pattern: /\biced\s*coffees?\b/gi, label: 'Iced Coffee' },
  { pattern: /\biced\s*lattes?\b/gi, label: 'Iced Latte' },
  { pattern: /\bcold\s*brews?\b/gi, label: 'Cold Brew' },
  { pattern: /\bflat\s*whites?\b/gi, label: 'Flat White' },
  { pattern: /\bice\s*creams?\b/gi, label: 'Ice Cream' },
  { pattern: /\bsoft\s*serves?\b/gi, label: 'Soft Serve' },
  { pattern: /\bstreet\s*food\b/gi, label: 'Street Food' },
  { pattern: /\bnight\s*markets?\b/gi, label: 'Night Market' },
  { pattern: /\bpad\s*thai\b/gi, label: 'Pad Thai' },
  { pattern: /\bgreen\s*curry\b/gi, label: 'Green Curry' },
  { pattern: /\bred\s*curry\b/gi, label: 'Red Curry' },
  { pattern: /\bmassaman\s*curry\b/gi, label: 'Massaman Curry' },
  { pattern: /\bkatsu\s*curry\b/gi, label: 'Katsu Curry' },
  { pattern: /\btom\s*yum\b/gi, label: 'Tom Yum' },
  { pattern: /\bfried\s*rice\b/gi, label: 'Fried Rice' },
  { pattern: /\bfried\s*chicken\b/gi, label: 'Fried Chicken' },
  { pattern: /\bspring\s*rolls?\b/gi, label: 'Spring Rolls' },
  { pattern: /\bbanh\s*mi\b/gi, label: 'Bánh Mì' },
  { pattern: /\bdim\s*sum\b/gi, label: 'Dim Sum' },
  { pattern: /\bhot\s*pot\b/gi, label: 'Hot Pot' },
  { pattern: /\bpho\s*bo\b/gi, label: 'Phở Bò' },
  { pattern: /\bbun\s*cha\b/gi, label: 'Bún Chả' },
  { pattern: /\bnasi\s*goreng\b/gi, label: 'Nasi Goreng' },
  { pattern: /\bmie\s*goreng\b/gi, label: 'Mie Goreng' },
  { pattern: /\broti\s*canai\b/gi, label: 'Roti Canai' },
  { pattern: /\b7[\s-]*eleven\b/gi, label: '7-Eleven' },
  { pattern: /\bfamily\s*mart\b/gi, label: 'FamilyMart' },
  { pattern: /\bdon\s*quijote\b/gi, label: 'Don Quijote' },
  { pattern: /\btuk[\s-]*tuk\b/gi, label: 'Tuk-Tuk' },
  { pattern: /\be[\s-]*sim\b/gi, label: 'eSIM' },
  { pattern: /\bsim[\s-]*karte\b/gi, label: 'SIM-Karte' },
  { pattern: /\bpower\s*bank\b/gi, label: 'Powerbank' },
  { pattern: /\bu[\s-]*bahn\b/gi, label: 'U-Bahn' },
  { pattern: /\bs[\s-]*bahn\b/gi, label: 'S-Bahn' },
  { pattern: /\bhappy\s*hour\b/gi, label: 'Happy Hour' },
  { pattern: /\bcraft\s*beers?\b/gi, label: 'Craft Beer' },
  { pattern: /\broom\s*service\b/gi, label: 'Room Service' },
  { pattern: /\bcity\s*pass\b/gi, label: 'City Pass' },
  { pattern: /\bair\s*bnb\b/gi, label: 'Airbnb' },
  { pattern: /\bfresh\s*juices?\b/gi, label: 'Fresh Juice' },
  { pattern: /\bcoconut\s*water\b/gi, label: 'Coconut Water' },
  { pattern: /\bapple\s*pay\b/gi, label: 'Apple Pay' },
  { pattern: /\bgoogle\s*pay\b/gi, label: 'Google Pay' }
];

const KEYWORD_STOPWORDS = new Set([
  'der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'einem', 'einen', 'einer', 'eines',
  'und', 'oder', 'aber', 'mit', 'bei', 'von', 'vom', 'für', 'fuer', 'zum', 'zur', 'ins', 'im',
  'in', 'an', 'am', 'auf', 'aus', 'nach', 'vor', 'über', 'ueber', 'unter', 'bis', 'durch',
  'um', 'pro', 'per', 'als', 'wie', 'auch', 'noch', 'nur', 'sehr', 'mal', 'stück', 'stueck',
  'stk', 'einmal', 'zweimal', 'zwei', 'drei', 'vier', 'fünf', 'fuenf', 'sechs', 'sieben',
  'acht', 'neun', 'zehn', 'kleine', 'kleiner', 'kleines', 'große', 'grosse', 'großer',
  'grosser', 'großes', 'grosses', 'plus', 'ohne', 'zum', 'zur', 'the', 'and', 'for', 'from',
  'with', 'into', 'our', 'new', 'day', 'days', 'tag', 'tage', 'tagen', 'ca', 'inkl', 'eur',
  'usd', 'thb', 'vnd', 'idr', 'jpy', 'cny', 'myr', 'sgd', 'php', 'krw', 'twd', 'hkd', 'gbp',
  'chf', 'aud', 'nzd', 'bezahlt', 'kauf', 'gekauft', 'ausgabe', 'rechnung'
]);

const SINGULAR_NORMALIZATION = {
  biere: 'Bier',
  bieren: 'Bier',
  bierchen: 'Bier',
  kaffees: 'Kaffee',
  coffees: 'Coffee',
  teas: 'Tea',
  drinks: 'Drink',
  cocktails: 'Cocktail',
  snacks: 'Snack',
  hotels: 'Hotel',
  hostels: 'Hostel',
  flüge: 'Flug',
  fluege: 'Flug',
  flügen: 'Flug',
  touren: 'Tour',
  massagen: 'Massage',
  taxis: 'Taxi',
  busse: 'Bus',
  züge: 'Zug',
  zuege: 'Zug',
  fähren: 'Fähre',
  tempel: 'Tempel',
  museen: 'Museum',
  tickets: 'Ticket',
  wassern: 'Wasser',
  eintritte: 'Eintritt'
};

export function extractKeywordsFromTitle(rawTitle) {
  let text = String(rawTitle || '').trim();
  if (!text) return [];
  const found = [];

  // 1. Mehrwort-Begriffe zuerst herausziehen & mit Platzhalter entfernen
  for (const phrase of MULTI_WORD_PHRASES) {
    const matches = text.match(phrase.pattern);
    if (matches && matches.length) {
      found.push(phrase.label);
      text = text.replace(phrase.pattern, ' ');
    }
  }

  // 2. Übrige Einzelwörter bereinigen
  const tokens = text
    .replace(/[^\p{L}\p{N}-]+/gu, ' ')
    .split(/\s+/)
    .map(t => t.replace(/^-+|-+$/g, ''))
    .filter(t => t.length >= 3 && !/^\d+$/.test(t));

  for (const tok of tokens) {
    const lower = tok.toLowerCase();
    if (KEYWORD_STOPWORDS.has(lower)) continue;
    const normalized = SINGULAR_NORMALIZATION[lower]
      || (tok.charAt(0).toUpperCase() + tok.slice(1));
    found.push(normalized);
  }

  // Pro Eintrag jedes Schlagwort höchstens einmal zählen
  const seen = new Set();
  const unique = [];
  for (const kw of found) {
    const k = kw.toLowerCase();
    if (!seen.has(k)) {
      seen.add(k);
      unique.push(kw);
    }
  }
  return unique;
}

export function extractTopKeywords(expenses, limit = 18) {
  const map = new Map();
  for (const e of expenses) {
    const eur = Number(e.amountEur) || 0;
    const kws = extractKeywordsFromTitle(e.title);
    for (const kw of kws) {
      const key = kw.toLowerCase();
      if (!map.has(key)) {
        map.set(key, { key, keyword: kw, count: 0, totalEur: 0, expenseIds: [] });
      }
      const entry = map.get(key);
      entry.count += 1;
      entry.totalEur += eur;
      entry.expenseIds.push(e.id);
    }
  }
  return [...map.values()]
    .sort((a, b) => b.count - a.count || b.totalEur - a.totalEur)
    .slice(0, limit);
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
    return `<g class="bar-group clickable-bar" data-trend-date="${escapeHtml(d.date)}">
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

export function renderBurnDownSvg(dailySeries, availableBudgetEur, totalDays, { height = 170 } = {}) {
  if (!dailySeries.length) {
    return `<div class="chart-empty">Noch keine laufenden Ausgaben für die Budget-Kurve.</div>`;
  }
  const width = 460;
  const padL = 44;
  const padR = 16;
  const padT = 18;
  const padB = 26;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;

  let cum = 0;
  const pts = dailySeries.map((d, i) => {
    cum += d.amount;
    return { date: d.date, val: cum, idx: i };
  });

  const maxCum = pts[pts.length - 1].val;
  const targetAtEnd = availableBudgetEur > 0 ? availableBudgetEur : maxCum;
  const maxY = Math.max(maxCum, targetAtEnd, 10) * 1.12;
  const xCount = Math.max(pts.length - 1, 1);

  const toX = (i) => padL + (i / xCount) * chartW;
  const toY = (v) => padT + (chartH - (v / maxY) * chartH);

  const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.val).toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${toX(pts.length - 1).toFixed(1)} ${(padT + chartH).toFixed(1)} L ${toX(0).toFixed(1)} ${(padT + chartH).toFixed(1)} Z`;

  let planLine = '';
  if (availableBudgetEur > 0) {
    const planEnd = totalDays > 0 ? Math.min(availableBudgetEur, (availableBudgetEur / totalDays) * pts.length) : availableBudgetEur;
    const isOver = maxCum > planEnd;
    const strokeCol = isOver ? '#fb7185' : '#34d399';
    planLine = `<line x1="${padL}" y1="${toY(0).toFixed(1)}" x2="${(padL + chartW).toFixed(1)}" y2="${toY(planEnd).toFixed(1)}" stroke="#eae0d0" stroke-width="1.5" stroke-dasharray="5 4" opacity="0.7" />
      <path d="${areaPath}" fill="${strokeCol}" opacity="0.14" />
      <path d="${linePath}" fill="none" stroke="${strokeCol}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />`;
  } else {
    planLine = `<path d="${areaPath}" fill="#38bdf8" opacity="0.14" />
      <path d="${linePath}" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />`;
  }

  return `<svg viewBox="0 0 ${width} ${height}" class="trend-svg" preserveAspectRatio="xMidYMid meet">
    <text x="${padL - 6}" y="${padT + 6}" text-anchor="end" fill="#8d99ad" font-size="9">${escapeHtml(formatMoney(maxY, 'EUR', 0))}</text>
    <text x="${padL - 6}" y="${padT + chartH}" text-anchor="end" fill="#8d99ad" font-size="9">0 €</text>
    <line x1="${padL}" y1="${padT + chartH}" x2="${width - padR}" y2="${padT + chartH}" stroke="rgba(255,255,255,0.12)" stroke-width="1" />
    ${planLine}
    <text x="${padL}" y="${height - 8}" text-anchor="start" fill="#8d99ad" font-size="9">${escapeHtml(formatDateDE(pts[0].date, { short: true }))}</text>
    <text x="${width - padR}" y="${height - 8}" text-anchor="end" fill="#8d99ad" font-size="9">${escapeHtml(formatDateDE(pts[pts.length - 1].date, { short: true }))}</text>
    <circle cx="${toX(pts.length - 1).toFixed(1)}" cy="${toY(maxCum).toFixed(1)}" r="4" fill="#f7f8fa" />
  </svg>`;
}

export function renderWeekdaySvg(expenses, { height = 140 } = {}) {
  const labels = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const totals = [0, 0, 0, 0, 0, 0, 0];
  for (const e of expenses) {
    if (e.isPreTrip || !e.date) continue;
    const parts = e.date.split('-').map(Number);
    if (parts.length !== 3) continue;
    const dt = new Date(parts[0], parts[1] - 1, parts[2]);
    const wd = (dt.getDay() + 6) % 7; // Mo=0 .. So=6
    totals[wd] += Number(e.amountEur) || 0;
  }
  const maxVal = Math.max(...totals, 1);
  const hasAny = totals.some(v => v > 0);
  if (!hasAny) {
    return `<div class="chart-empty">Noch keine laufenden Ausgaben nach Wochentag.</div>`;
  }
  const width = 360;
  const padT = 18;
  const padB = 24;
  const padX = 14;
  const chartH = height - padT - padB;
  const step = (width - padX * 2) / 7;
  const barW = Math.min(28, step - 10);

  const bars = totals.map((val, i) => {
    const h = Math.max(2, (val / maxVal) * chartH);
    const x = padX + i * step + (step - barW) / 2;
    const y = padT + (chartH - h);
    const isMax = val === maxVal;
    return `<g>
      <title>${labels[i]}: ${escapeHtml(formatMoney(val, 'EUR'))}</title>
      <rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="5" fill="${isMax ? '#c084fc' : '#38bdf8'}" opacity="${isMax ? '1' : '0.78'}" />
      <text x="${x + barW / 2}" y="${height - 7}" text-anchor="middle" fill="#bcc6d6" font-size="11" font-weight="${isMax ? '700' : '400'}">${labels[i]}</text>
      ${val > 0 ? `<text x="${x + barW / 2}" y="${Math.max(10, y - 4)}" text-anchor="middle" fill="#8d99ad" font-size="9">${Math.round(val)}€</text>` : ''}
    </g>`;
  }).join('');

  return `<svg viewBox="0 0 ${width} ${height}" class="trend-svg" preserveAspectRatio="xMidYMid meet">${bars}</svg>`;
}

export function renderMonthlyTrendSvg(months, { height = 160 } = {}) {
  if (!months || !months.length) {
    return `<div class="chart-empty">Noch keine monatlichen Daten vorhanden.</div>`;
  }
  const monthNames = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
  const slice = months.slice(-12);
  const width = Math.max(320, slice.length * 46);
  const padT = 22;
  const padB = 28;
  const padX = 16;
  const chartH = height - padT - padB;
  const maxVal = Math.max(...slice.map(m => m.totalEur), 10) * 1.15;
  const step = (width - padX * 2) / slice.length;
  const barW = Math.min(34, step - 10);

  const bars = slice.map((m, i) => {
    const [yr, mo] = m.month.split('-').map(Number);
    const label = `${monthNames[(mo || 1) - 1]} ${String(yr || '').slice(-2)}`;
    const x = padX + i * step + (step - barW) / 2;
    const totalH = Math.max(2, (m.totalEur / maxVal) * chartH);
    const onH = m.totalEur > 0 ? (m.onTripEur / m.totalEur) * totalH : 0;
    const preH = totalH - onH;
    const yOn = padT + chartH - onH;
    const yPre = yOn - preH;
    return `<g>
      <title>${label}: ${escapeHtml(formatMoney(m.totalEur, 'EUR'))} (Vor Ort ${escapeHtml(formatMoney(m.onTripEur, 'EUR', 0))} · Vorab ${escapeHtml(formatMoney(m.preTripEur, 'EUR', 0))})</title>
      ${onH > 0 ? `<rect x="${x}" y="${yOn}" width="${barW}" height="${onH}" rx="4" fill="#38bdf8" />` : ''}
      ${preH > 0 ? `<rect x="${x}" y="${yPre}" width="${barW}" height="${preH}" rx="4" fill="#c084fc" opacity="0.9" />` : ''}
      <text x="${x + barW / 2}" y="${Math.max(12, yPre - 5)}" text-anchor="middle" fill="#bcc6d6" font-size="9">${Math.round(m.totalEur)}€</text>
      <text x="${x + barW / 2}" y="${height - 8}" text-anchor="middle" fill="#8d99ad" font-size="10">${escapeHtml(label)}</text>
    </g>`;
  }).join('');

  return `<svg viewBox="0 0 ${width} ${height}" class="trend-svg" preserveAspectRatio="xMidYMid meet">${bars}</svg>`;
}
