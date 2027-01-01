// Moderner Infografik-PDF Reise-Rückblick (One-Pager Poster via Print-to-PDF)
// Berücksichtigt dynamisch die auf der Statistik-Seite aktivierten Kacheln (`enabledWidgets`)

import { computeTripStats, renderBurnDownSvg, renderDailyTrendSvg, renderDonutSvg, renderMonthlyTrendSvg, renderWeekdaySvg } from './charts.js';
import { getCurrencyInfo } from './constants.js';
import { escapeHtml, formatDateDE, formatMoney } from './utils.js';

export function exportInfographicPdf(trip, expenses, enabledWidgets = null) {
  const stats = computeTripStats(trip, expenses);
  const w = new Set(Array.isArray(enabledWidgets) && enabledWidgets.length
    ? enabledWidgets
    : ['highlights', 'budgetGauge', 'categories', 'burnDown', 'dailyTrend', 'weekday', 'countries', 'topExpenses', 'payments']);

  const donut = renderDonutSvg(stats.categories, stats.totalEur, { size: 185, stroke: 24 });
  const topCats = stats.categories.slice(0, 8);
  const topCountries = stats.countries.slice(0, 8);
  const maxCountry = topCountries[0]?.totalEur || 1;
  const maxCat = topCats[0]?.totalEur || 1;
  const maxPay = stats.payments[0]?.totalEur || 1;
  const maxCur = stats.currencies[0]?.totalEur || 1;
  const maxPreCat = stats.preTripCategories[0]?.totalEur || 1;
  const maxMember = stats.members[0]?.totalEur || 1;

  const pctUsed = stats.budgetEur > 0 ? Math.min(100, (stats.totalEur / stats.budgetEur) * 100) : 0;
  const pctOnTrip = stats.budgetEur > 0 ? Math.min(100, (stats.onTripEur / stats.budgetEur) * 100) : 0;
  const pctPreTrip = stats.budgetEur > 0 ? Math.min(100 - pctOnTrip, (stats.preTripEur / stats.budgetEur) * 100) : 0;
  const isOver = stats.budgetEur > 0 && stats.remainingBudgetEur < 0;

  const periodLabel = trip.endDate
    ? `${formatDateDE(trip.startDate)} – ${formatDateDE(trip.endDate)}`
    : `ab ${formatDateDE(trip.startDate)} · ${stats.elapsedDays} Tage`;

  const catMap = new Map((trip.categories || []).map(c => [c.id, c]));

  const sections = [];

  if (w.has('budgetGauge') && stats.budgetEur > 0) {
    sections.push(`
    <div class="card">
      <h2>Budget-Status &amp; Prognose</h2>
      <div class="progress-track">
        <div class="seg-on" style="width:${pctOnTrip}%"></div>
        <div class="seg-pre" style="width:${pctPreTrip}%"></div>
      </div>
      <div class="legend-inline">
        <span><span class="dot" style="background:#38bdf8"></span>Vor Ort: ${escapeHtml(formatMoney(stats.onTripEur, 'EUR', 0))}</span>
        <span><span class="dot" style="background:#c084fc"></span>Vorab: ${escapeHtml(formatMoney(stats.preTripEur, 'EUR', 0))}</span>
        <span><span class="dot" style="background:rgba(255,255,255,0.2)"></span>${isOver ? 'Überzogen' : 'Frei'}: ${escapeHtml(formatMoney(Math.abs(stats.remainingBudgetEur), 'EUR', 0))}</span>
        ${stats.projectedTotalEur > 0 ? `<span>Hochrechnung: <strong>${escapeHtml(formatMoney(stats.projectedTotalEur, 'EUR', 0))}</strong></span>` : ''}
      </div>
    </div>`);
  }

  if (w.has('highlights')) {
    sections.push(`
    <div class="card">
      <h2>Reise-Highlights</h2>
      <div class="highlights">
        <div class="hl-box">
          <div class="hl-label">Teuerster Tag (vor Ort)</div>
          <div class="hl-val">${stats.topDay ? escapeHtml(formatMoney(stats.topDay.amount, 'EUR')) : '—'}</div>
          <div class="hl-sub">${stats.topDay ? escapeHtml(formatDateDE(stats.topDay.date)) : ''}</div>
        </div>
        <div class="hl-box">
          <div class="hl-label">Häufigster Eintrag</div>
          <div class="hl-val">${stats.mostFrequentTitle ? escapeHtml(stats.mostFrequentTitle.title) : '—'}</div>
          <div class="hl-sub">${stats.mostFrequentTitle ? `${stats.mostFrequentTitle.count}× · ${escapeHtml(formatMoney(stats.mostFrequentTitle.totalEur, 'EUR', 0))}` : ''}</div>
        </div>
        <div class="hl-box">
          <div class="hl-label">Top-Kategorie</div>
          <div class="hl-val">${stats.categories[0] ? `${escapeHtml(stats.categories[0].icon)} ${escapeHtml(stats.categories[0].name)}` : '—'}</div>
          <div class="hl-sub">${stats.categories[0] ? escapeHtml(formatMoney(stats.categories[0].totalEur, 'EUR', 0)) : ''}</div>
        </div>
      </div>
    </div>`);
  }

  if (w.has('categories')) {
    const catLegend = topCats.map(c => {
      const pct = stats.totalEur > 0 ? (c.totalEur / stats.totalEur) * 100 : 0;
      return `<div class="cat-row">
        <div class="cat-name"><span class="dot" style="background:${c.color}"></span><span>${escapeHtml(c.icon)} ${escapeHtml(c.name)}</span></div>
        <div class="cat-bar-wrap"><div class="cat-bar" style="width:${(c.totalEur / maxCat) * 100}%;background:${c.color}"></div></div>
        <div class="cat-val">${escapeHtml(formatMoney(c.totalEur, 'EUR', 0))} <small>(${pct.toFixed(0)}%)</small></div>
      </div>`;
    }).join('');
    sections.push(`
    <div class="card">
      <h2>Ausgaben nach Kategorie</h2>
      <div class="two-col">
        <div>${donut}</div>
        <div>${catLegend || '<div class="muted">Keine Ausgaben vorhanden.</div>'}</div>
      </div>
    </div>`);
  }

  if (w.has('burnDown')) {
    sections.push(`
    <div class="card">
      <h2>Budget-Verlauf (Burn-Down)</h2>
      ${renderBurnDownSvg(stats.dailySeries, stats.availableForDailyBudgetEur, stats.totalTripDays, { height: 145 })}
    </div>`);
  }

  if (w.has('dailyTrend')) {
    sections.push(`
    <div class="card">
      <h2>Tagesverlauf (vor Ort)</h2>
      ${renderDailyTrendSvg(stats.dailySeries, stats.dailyBudgetTargetEur, { height: 140 })}
    </div>`);
  }

  if (w.has('monthlyTrend') && stats.months.length) {
    sections.push(`
    <div class="card">
      <h2>Monatsverlauf</h2>
      ${renderMonthlyTrendSvg(stats.months, { height: 140 })}
    </div>`);
  }

  if (w.has('weekday')) {
    sections.push(`
    <div class="card">
      <h2>Wochentags-Analyse</h2>
      ${renderWeekdaySvg(expenses, { height: 125 })}
    </div>`);
  }

  if (w.has('countries')) {
    const countryRows = topCountries.map(c => `
      <div class="country-row">
        <div class="country-name">${escapeHtml(c.flag)} ${escapeHtml(c.name)} ${c.days > 0 ? `<small>${c.days} T.</small>` : ''}</div>
        <div class="country-bar-wrap"><div class="country-bar" style="width:${(c.totalEur / maxCountry) * 100}%"></div></div>
        <div class="country-val">${escapeHtml(formatMoney(c.totalEur, 'EUR', 0))}${c.avgPerDay > 0 ? ` <small>Ø ${escapeHtml(formatMoney(c.avgPerDay, 'EUR', 0))}/T</small>` : ''}</div>
      </div>`).join('');
    sections.push(`
    <div class="card">
      <h2>Länder-Ranking</h2>
      ${countryRows || '<div class="muted">Keine Länder zugeordnet.</div>'}
    </div>`);
  }

  if (w.has('currencies') && stats.currencies.length) {
    const curRows = stats.currencies.slice(0, 8).map(c => {
      const info = getCurrencyInfo(c.code);
      return `<div class="country-row">
        <div class="country-name">${info.flag} ${escapeHtml(c.code)} <small>${c.count}×</small></div>
        <div class="country-bar-wrap"><div class="country-bar" style="width:${(c.totalEur / maxCur) * 100}%;background:#38bdf8"></div></div>
        <div class="country-val">${escapeHtml(formatMoney(c.totalEur, 'EUR', 0))}</div>
      </div>`;
    }).join('');
    sections.push(`<div class="card"><h2>Währungen</h2>${curRows}</div>`);
  }

  if (w.has('topExpenses') && expenses.length) {
    const top5 = [...expenses].sort((a, b) => (Number(b.amountEur) || 0) - (Number(a.amountEur) || 0)).slice(0, 5);
    const rows = top5.map(e => {
      const cat = catMap.get(e.categoryId) || { icon: '📦' };
      return `<div class="simple-row">
        <span>${escapeHtml(cat.icon)} ${escapeHtml(e.title)} <small>(${escapeHtml(formatDateDE(e.date, { short: true }))})</small></span>
        <strong>${escapeHtml(formatMoney(e.amountEur, 'EUR'))}</strong>
      </div>`;
    }).join('');
    sections.push(`<div class="card"><h2>Top 5 Einzelausgaben</h2>${rows}</div>`);
  }

  if (w.has('topKeywords') && stats.topKeywords && stats.topKeywords.length) {
    const chips = stats.topKeywords.slice(0, 14).map(k =>
      `<span class="kw-chip"><strong>${escapeHtml(k.keyword)}</strong> <small>${k.count}× · ${escapeHtml(formatMoney(k.totalEur, 'EUR', 0))}</small></span>`
    ).join(' ');
    sections.push(`<div class="card"><h2>Top Schlagworte</h2><div class="kw-wrap">${chips}</div></div>`);
  }

  if (w.has('frequentItems') && stats.frequentItems.length) {
    const rows = stats.frequentItems.slice(0, 6).map(it => `<div class="simple-row">
      <span>${escapeHtml(it.title)} <small>(${it.count}× · Ø ${escapeHtml(formatMoney(it.totalEur / it.count, 'EUR'))})</small></span>
      <strong>${escapeHtml(formatMoney(it.totalEur, 'EUR', 0))}</strong>
    </div>`).join('');
    sections.push(`<div class="card"><h2>Häufigste Einträge</h2>${rows}</div>`);
  }

  if (w.has('preTripBreakdown') && stats.preTripCategories.length) {
    const rows = stats.preTripCategories.map(c => `<div class="country-row">
      <div class="country-name">${escapeHtml(c.icon)} ${escapeHtml(c.name)}</div>
      <div class="country-bar-wrap"><div class="country-bar" style="width:${(c.totalEur / maxPreCat) * 100}%;background:#c084fc"></div></div>
      <div class="country-val">${escapeHtml(formatMoney(c.totalEur, 'EUR', 0))}</div>
    </div>`).join('');
    sections.push(`<div class="card"><h2>Vorab / Forecast-Aufschlüsselung</h2>${rows}</div>`);
  }

  if (w.has('payments') && stats.payments.length) {
    const rows = stats.payments.slice(0, 6).map(p => `<div class="country-row">
      <div class="country-name">💳 ${escapeHtml(p.name)}</div>
      <div class="country-bar-wrap"><div class="country-bar" style="width:${(p.totalEur / maxPay) * 100}%;background:#eae0d0"></div></div>
      <div class="country-val">${escapeHtml(formatMoney(p.totalEur, 'EUR', 0))}</div>
    </div>`).join('');
    sections.push(`<div class="card"><h2>Zahlungsmittel</h2>${rows}</div>`);
  }

  if (w.has('members') && stats.members.length) {
    const rows = stats.members.map(m => `<div class="country-row">
      <div class="country-name">👤 ${escapeHtml(m.name)} <small>${m.count}×</small></div>
      <div class="country-bar-wrap"><div class="country-bar" style="width:${(m.totalEur / maxMember) * 100}%;background:#34d399"></div></div>
      <div class="country-val">${escapeHtml(formatMoney(m.totalEur, 'EUR', 0))}</div>
    </div>`).join('');
    sections.push(`<div class="card"><h2>Einträge nach Person</h2>${rows}</div>`);
  }

  const html = `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8" />
  <title>Reise-Rückblick – ${escapeHtml(trip.name)}</title>
  <style>
    @page { size: A4 portrait; margin: 0; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #06080c;
      color: #f7f8fa;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .poster {
      width: 210mm;
      min-height: 297mm;
      margin: 0 auto;
      padding: 14mm 14mm 12mm;
      background: radial-gradient(ellipse 90% 40% at 50% 0%, rgba(56,189,248,0.14), transparent 65%), #090d14;
      display: flex;
      flex-direction: column;
      gap: 11px;
    }
    .no-print { position: fixed; top: 16px; right: 16px; display: flex; gap: 8px; z-index: 10; }
    .no-print button { background: #38bdf8; color: #06121b; border: 0; padding: 10px 18px; border-radius: 999px; font-weight: 700; cursor: pointer; box-shadow: 0 8px 24px rgba(0,0,0,0.4); }
    .no-print button.secondary { background: #1b2230; color: #f7f8fa; border: 1px solid rgba(255,255,255,0.2); }
    @media print { .no-print { display: none !important; } }
    .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 1px solid rgba(234,224,208,0.24); padding-bottom: 10px; }
    .brand { font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #eae0d0; font-weight: 700; margin-bottom: 4px; }
    h1 { margin: 0; font-size: 26px; letter-spacing: -0.02em; }
    .period { font-size: 12px; color: #9aa7bd; text-align: right; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 9px; }
    .kpi { background: #141b27; border: 1px solid rgba(234,224,208,0.16); border-radius: 12px; padding: 10px 12px; }
    .kpi-label { font-size: 10px; color: #8d99ad; text-transform: uppercase; letter-spacing: 0.06em; }
    .kpi-val { font-size: 19px; font-weight: 800; margin-top: 3px; }
    .kpi-sub { font-size: 10px; color: #9aa7bd; margin-top: 2px; }
    .green { color: #34d399; } .red { color: #fb7185; } .sky { color: #38bdf8; } .sand { color: #eae0d0; }
    .card { background: #141b27; border: 1px solid rgba(255,255,255,0.1); border-radius: 14px; padding: 12px 14px; break-inside: avoid; }
    .card h2 { margin: 0 0 8px; font-size: 12px; color: #eae0d0; text-transform: uppercase; letter-spacing: 0.08em; }
    .progress-track { height: 12px; border-radius: 999px; background: rgba(255,255,255,0.08); overflow: hidden; display: flex; }
    .seg-on { background: #38bdf8; height: 100%; } .seg-pre { background: #c084fc; height: 100%; }
    .legend-inline { display: flex; gap: 16px; font-size: 11px; color: #bcc6d6; margin-top: 7px; flex-wrap: wrap; }
    .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 5px; }
    .two-col { display: grid; grid-template-columns: 195px 1fr; gap: 12px; align-items: center; }
    .cat-row, .country-row { display: grid; grid-template-columns: 155px 1fr 105px; gap: 8px; align-items: center; margin-bottom: 6px; font-size: 11.5px; }
    .cat-name, .country-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .cat-bar-wrap, .country-bar-wrap { height: 7px; background: rgba(255,255,255,0.07); border-radius: 999px; overflow: hidden; }
    .cat-bar { height: 100%; border-radius: 999px; }
    .country-bar { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #38bdf8, #34d399); }
    .cat-val, .country-val { text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; }
    .simple-row { display: flex; justify-content: space-between; font-size: 11.5px; padding: 4px 0; border-bottom: 1px solid rgba(255,255,255,0.06); }
    .simple-row:last-child { border-bottom: 0; }
    .kw-wrap { display: flex; flex-wrap: wrap; gap: 6px; }
    .kw-chip { display: inline-flex; align-items: center; gap: 4px; background: rgba(56,189,248,0.12); border: 1px solid rgba(56,189,248,0.3); border-radius: 999px; padding: 3px 9px; font-size: 11px; color: #f7f8fa; }
    small { color: #8d99ad; font-weight: 400; }
    .muted { color: #8d99ad; font-size: 12px; }
    .highlights { display: grid; grid-template-columns: repeat(3, 1fr); gap: 9px; }
    .hl-box { background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.09); border-radius: 10px; padding: 9px 11px; }
    .hl-label { font-size: 9.5px; color: #8d99ad; text-transform: uppercase; letter-spacing: 0.06em; }
    .hl-val { font-size: 14px; font-weight: 700; margin-top: 3px; color: #f7f8fa; }
    .hl-sub { font-size: 10.5px; color: #9aa7bd; }
    .trend-svg { width: 100%; height: auto; display: block; }
    .footer { margin-top: auto; display: flex; justify-content: space-between; font-size: 10px; color: #6f7c92; border-top: 1px solid rgba(255,255,255,0.08); padding-top: 8px; }
  </style>
</head>
<body>
  <div class="no-print">
    <button onclick="window.print()">Als PDF speichern / Drucken</button>
    <button class="secondary" onclick="window.close()">Schließen</button>
  </div>
  <div class="poster">
    <div class="header">
      <div>
        <div class="brand">WOrLdBEReiser Ausgaben · Reise-Rückblick</div>
        <h1>${escapeHtml(trip.name)}</h1>
      </div>
      <div class="period">
        <div>${escapeHtml(periodLabel)}</div>
        <div>${stats.expenseCount} Einträge · ${stats.countries.length} Länder</div>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi">
        <div class="kpi-label">Gesamtausgaben</div>
        <div class="kpi-val sky">${escapeHtml(formatMoney(stats.totalEur, 'EUR', 0))}</div>
        <div class="kpi-sub">inkl. Vorab-Buchungen</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Budget-Bilanz</div>
        <div class="kpi-val ${isOver ? 'red' : 'green'}">${stats.budgetEur > 0 ? (isOver ? '' : '+') + escapeHtml(formatMoney(stats.remainingBudgetEur, 'EUR', 0)) : '—'}</div>
        <div class="kpi-sub">${stats.budgetEur > 0 ? `von ${escapeHtml(formatMoney(stats.budgetEur, 'EUR', 0))} (${pctUsed.toFixed(0)}%)` : 'kein Budget gesetzt'}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Ø pro Tag (vor Ort)</div>
        <div class="kpi-val sand">${escapeHtml(formatMoney(stats.avgDailyOnTripEur, 'EUR'))}</div>
        <div class="kpi-sub">${stats.dailyBudgetTargetEur > 0 ? `Ziel: ${escapeHtml(formatMoney(stats.dailyBudgetTargetEur, 'EUR'))}/Tag` : 'ohne Vorab-Kosten'}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Vorab / Forecast</div>
        <div class="kpi-val" style="color:#c084fc">${escapeHtml(formatMoney(stats.preTripEur, 'EUR', 0))}</div>
        <div class="kpi-sub">Flüge, Hotels etc.</div>
      </div>
    </div>

    ${sections.join('\n')}

    <div class="footer">
      <span>Erstellt mit WOrLdBEReiser Ausgaben · ausgaben.worldbereiser.de</span>
      <span>Stand: ${escapeHtml(new Date().toLocaleDateString('de-DE'))}</span>
    </div>
  </div>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=900,height=1100');
  if (!win) {
    alert('Bitte Pop-ups erlauben, um den Infografik-PDF-Export zu öffnen.');
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
}
