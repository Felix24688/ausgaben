// WOrLdBEReiser Ausgaben – Haupt-UI & Interaktionslogik

import {
  CURRENCIES,
  COUNTRY_TO_CURRENCY,
  EMOJI_PICKER_LIST,
  countryCodeToFlag,
  getCountryName,
  getCurrencyInfo
} from './constants.js';
import {
  state,
  subscribe,
  initAuth,
  loginWithGoogle,
  loginWithEmail,
  registerWithEmail,
  logout,
  manualSync,
  getActiveTrip,
  selectTrip,
  createTrip,
  updateTrip,
  deleteTrip,
  regenerateInviteCode,
  joinTripByCode,
  saveExpense,
  deleteExpense,
  importExpensesBatch,
  saveRecurringRule,
  materializeRecurringRule,
  deleteRecurringRule,
  getTitleSuggestions,
  updatePrefs
} from './store.js';
import {
  daysBetweenInclusive,
  escapeHtml,
  formatDateDE,
  formatMoney,
  formatRelativeDay,
  formatTimeDE,
  slugifyCategory,
  todayISO
} from './utils.js';
import { detectLocationCurrency, getExchangeRateToEur } from './fx.js';
import { computeTripStats, renderDailyTrendSvg, renderDonutSvg } from './charts.js';
import { buildTripCsv, downloadCsv, mapCsvRowsToExpenses, parseCsvText } from './csv.js';
import { exportInfographicPdf } from './pdf.js';

// ---------- UI State ----------
const ui = {
  tab: 'overview',
  filter: 'all', // all | today | ontrip | pretrip
  search: '',
  selectedStatCat: null,
  authMode: 'login', // login | register
  detectedGeo: null,
  pendingJoinCode: new URLSearchParams(window.location.search).get('join') || ''
};

let toastTimer = null;
function showToast(msg, ms = 2800) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
}

// ---------- Service Worker ----------
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// ---------- Auth Binding ----------
const authScreen = document.getElementById('authScreen');
const appShell = document.getElementById('appShell');
const authError = document.getElementById('authError');

function setAuthError(msg) {
  if (!msg) {
    authError.classList.add('hidden');
    authError.textContent = '';
  } else {
    authError.textContent = msg;
    authError.classList.remove('hidden');
  }
}

document.getElementById('googleLoginBtn').addEventListener('click', async () => {
  setAuthError('');
  try {
    await loginWithGoogle();
  } catch (err) {
    console.error(err);
    setAuthError(err?.message || 'Google-Login fehlgeschlagen.');
  }
});

document.getElementById('authToggleBtn').addEventListener('click', () => {
  ui.authMode = ui.authMode === 'login' ? 'register' : 'login';
  const isReg = ui.authMode === 'register';
  document.getElementById('authNameField').classList.toggle('hidden', !isReg);
  document.getElementById('emailAuthSubmit').textContent = isReg ? 'Konto erstellen' : 'Anmelden';
  document.getElementById('authToggleText').textContent = isReg ? 'Schon ein Konto?' : 'Noch kein Konto?';
  document.getElementById('authToggleBtn').textContent = isReg ? 'Anmelden' : 'Registrieren';
  setAuthError('');
});

document.getElementById('emailAuthForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  setAuthError('');
  const email = document.getElementById('authEmail').value.trim();
  const pw = document.getElementById('authPassword').value;
  const name = document.getElementById('authName').value.trim();
  try {
    if (ui.authMode === 'register') {
      await registerWithEmail(name, email, pw);
    } else {
      await loginWithEmail(email, pw);
    }
  } catch (err) {
    setAuthError(err?.message || 'Anmeldung fehlgeschlagen.');
  }
});

// ---------- Global Controls ----------
document.getElementById('syncBtn').addEventListener('click', () => manualSync());
document.getElementById('tripSwitcherBtn').addEventListener('click', () => switchTab('trips'));
document.getElementById('fabAdd').addEventListener('click', () => {
  const trip = getActiveTrip();
  if (!trip) {
    openTripModal();
  } else {
    openExpenseModal();
  }
});

document.querySelectorAll('.nav-btn').forEach(btn => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

function switchTab(tab) {
  ui.tab = tab;
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  ['overview', 'stats', 'trips', 'settings'].forEach(t => {
    document.getElementById(`view-${t}`).classList.toggle('hidden', t !== tab);
  });
  renderCurrentView();
}

// Modal Helpers
const modalOverlay = document.getElementById('modalOverlay');
const modalSheet = document.getElementById('modalSheet');

function openModal(html) {
  modalSheet.innerHTML = html;
  modalOverlay.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeModal() {
  modalOverlay.classList.add('hidden');
  modalSheet.innerHTML = '';
  document.body.style.overflow = '';
}

modalOverlay.addEventListener('click', (e) => {
  if (e.target === modalOverlay) closeModal();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !modalOverlay.classList.contains('hidden')) closeModal();
});

// ---------- Topbar Sync Renderer ----------
function renderTopbar() {
  const trip = getActiveTrip();
  document.getElementById('topbarTripName').textContent = trip ? trip.name : 'WOrLdBEReiser Ausgaben';
  document.getElementById('topbarTripSub').textContent = trip
    ? `${trip.status === 'upcoming' ? 'Forecast · ' : ''}${trip.memberIds?.length || 1} ${(trip.memberIds?.length || 1) === 1 ? 'Person' : 'Personen'} · wechseln ▾`
    : 'Erste Reise anlegen ▾';

  const syncBtn = document.getElementById('syncBtn');
  const syncLabel = document.getElementById('syncLabel');
  syncBtn.classList.remove('offline', 'pending', 'syncing');

  const timeStr = state.lastSyncAt ? formatTimeDE(state.lastSyncAt) : '';
  if (state.isSyncing) {
    syncBtn.classList.add('syncing');
    syncLabel.textContent = 'Sync…';
  } else if (!state.isOnline) {
    syncBtn.classList.add('offline');
    syncLabel.textContent = timeStr ? `Offline · ${timeStr}` : 'Offline';
  } else if (state.hasPendingWrites) {
    syncBtn.classList.add('pending');
    syncLabel.textContent = 'Lokal…';
  } else {
    syncLabel.textContent = timeStr ? `Sync ${timeStr}` : 'Sync';
  }
}

// ---------- Empty Trip Onboarding ----------
function renderNoTripCard() {
  return `
    <div class="card hero empty-state">
      <div class="empty-icon">🌍</div>
      <h2 style="margin:0 0 6px;">Willkommen bei WOrLdBEReiser Ausgaben</h2>
      <p style="margin:0 0 18px;font-size:14px;color:var(--text-secondary);">Lege eure erste Reise an oder tritt einer geteilten Reise per Einladungscode bei.</p>
      <div style="display:flex;flex-direction:column;gap:10px;max-width:280px;margin:0 auto;">
        <button type="button" class="btn btn-primary" data-action="new-trip">＋ Neue Reise anlegen</button>
        <button type="button" class="btn btn-secondary" data-action="join-trip-prompt">🔑 Mit Code beitreten</button>
      </div>
    </div>
  `;
}

// ---------- View 1: Overview ----------
function renderOverview() {
  const el = document.getElementById('view-overview');
  const trip = getActiveTrip();
  if (!trip) {
    el.innerHTML = renderNoTripCard();
    bindCommonActions(el);
    return;
  }

  const stats = computeTripStats(trip, state.expenses);
  const catMap = new Map((trip.categories || []).map(c => [c.id, c]));
  const isOver = stats.budgetEur > 0 && stats.remainingBudgetEur < 0;
  const pctOn = stats.budgetEur > 0 ? Math.min(100, (stats.onTripEur / stats.budgetEur) * 100) : 0;
  const pctPre = stats.budgetEur > 0 ? Math.min(100 - pctOn, (stats.preTripEur / stats.budgetEur) * 100) : 0;
  const pctOver = isOver ? Math.min(100, (Math.abs(stats.remainingBudgetEur) / stats.budgetEur) * 100) : 0;

  const badgeHtml = stats.budgetEur > 0
    ? (isOver
        ? `<span class="hero-badge over">▲ ${escapeHtml(formatMoney(Math.abs(stats.remainingBudgetEur), 'EUR', 0))} drüber</span>`
        : `<span class="hero-badge ok">✓ ${escapeHtml(formatMoney(stats.remainingBudgetEur, 'EUR', 0))} frei</span>`)
    : `<span class="hero-badge neutral">Kein Budget gesetzt</span>`;

  // Filter expenses
  const today = todayISO();
  const q = ui.search.trim().toLowerCase();
  const filtered = state.expenses.filter(e => {
    if (ui.filter === 'today') {
      const end = e.endDate && e.endDate >= e.date ? e.endDate : e.date;
      if (!(e.date <= today && end >= today) || e.isPreTrip) return false;
    } else if (ui.filter === 'ontrip' && e.isPreTrip) {
      return false;
    } else if (ui.filter === 'pretrip' && !e.isPreTrip) {
      return false;
    }
    if (q) {
      const cat = catMap.get(e.categoryId);
      const hay = `${e.title} ${cat?.name || ''} ${e.countryName || ''} ${e.paymentMethod || ''} ${e.note || ''} ${e.currency || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // Group by date
  const groups = new Map();
  for (const e of filtered) {
    const key = e.date || today;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  const sortedDays = [...groups.keys()].sort((a, b) => b.localeCompare(a));

  const listHtml = sortedDays.length
    ? sortedDays.map(day => {
        const items = groups.get(day);
        const daySum = items.reduce((s, e) => s + (Number(e.amountEur) || 0), 0);
        const rows = items.map(e => {
          const cat = catMap.get(e.categoryId) || { name: 'Andere Ausgaben', icon: '📦' };
          const curInfo = getCurrencyInfo(e.currency);
          const showOrig = e.currency && e.currency !== 'EUR';
          const flag = e.countryCode ? countryCodeToFlag(e.countryCode) : '';
          return `
            <button type="button" class="expense-item ${e.isPreTrip ? 'pre-trip' : ''}" data-edit-exp="${escapeHtml(e.id)}">
              <div class="exp-icon">${escapeHtml(cat.icon)}</div>
              <div class="exp-body">
                <div class="exp-title">${escapeHtml(e.title)}</div>
                <div class="exp-meta">
                  <span>${escapeHtml(cat.name)}</span>
                  ${flag ? `<span>${flag}</span>` : ''}
                  ${e.paymentMethod ? `<span>· ${escapeHtml(e.paymentMethod)}</span>` : ''}
                  ${e.isPreTrip ? `<span class="tag tag-pre">Vorab</span>` : ''}
                  ${e.spreadDays > 1 ? `<span class="tag tag-spread">${e.spreadDays} Tage</span>` : ''}
                  ${e.recurringId ? `<span class="tag tag-rec">↻</span>` : ''}
                </div>
              </div>
              <div class="exp-amounts">
                <div class="exp-eur">${escapeHtml(formatMoney(e.amountEur, 'EUR'))}</div>
                ${showOrig ? `<div class="exp-orig">${escapeHtml(formatMoney(e.amount, e.currency))} ${curInfo.flag}</div>` : ''}
              </div>
            </button>
          `;
        }).join('');
        return `
          <div class="day-group">
            <div class="day-header">
              <span>${escapeHtml(formatRelativeDay(day))}</span>
              <span class="day-header-sum">${escapeHtml(formatMoney(daySum, 'EUR'))}</span>
            </div>
            ${rows}
          </div>
        `;
      }).join('')
    : `<div class="card empty-state">
        <div class="empty-icon">🧾</div>
        <div>${ui.search || ui.filter !== 'all' ? 'Keine passenden Einträge gefunden.' : 'Noch keine Ausgaben erfasst.'}</div>
        <div style="margin-top:10px;"><button type="button" class="btn btn-primary btn-sm" data-action="new-expense">＋ Erste Ausgabe eintragen</button></div>
      </div>`;

  el.innerHTML = `
    <div class="card hero">
      <div class="hero-top">
        <div>
          <div class="hero-label">Heute ausgegeben (vor Ort)</div>
          <div class="hero-today">${escapeHtml(formatMoney(stats.todayEur, 'EUR'))}</div>
        </div>
        ${badgeHtml}
      </div>

      ${stats.budgetEur > 0 ? `
      <div class="budget-bar-wrap">
        <div class="budget-track">
          <div class="budget-seg-on" style="width:${pctOn}%"></div>
          <div class="budget-seg-pre" style="width:${pctPre}%"></div>
          ${isOver ? `<div class="budget-seg-over" style="width:${Math.min(10, pctOver)}%"></div>` : ''}
        </div>
        <div class="budget-legend">
          <span><span class="dot" style="background:var(--accent-sky)"></span>Vor Ort: ${escapeHtml(formatMoney(stats.onTripEur, 'EUR', 0))}</span>
          <span><span class="dot" style="background:var(--accent-purple)"></span>Vorab/Forecast: ${escapeHtml(formatMoney(stats.preTripEur, 'EUR', 0))}</span>
          <span>Budget: ${escapeHtml(formatMoney(stats.budgetEur, 'EUR', 0))}</span>
        </div>
      </div>` : ''}

      <div class="kpi-mini-grid">
        <div class="kpi-mini">
          <div class="kpi-mini-label">Gesamt (inkl. Vorab)</div>
          <div class="kpi-mini-val c-sky">${escapeHtml(formatMoney(stats.totalEur, 'EUR', 0))}</div>
        </div>
        <div class="kpi-mini">
          <div class="kpi-mini-label">Ø / Tag (vor Ort)</div>
          <div class="kpi-mini-val c-sand">${escapeHtml(formatMoney(stats.avgDailyOnTripEur, 'EUR'))}</div>
        </div>
        <div class="kpi-mini">
          <div class="kpi-mini-label">Vorab / Forecast</div>
          <div class="kpi-mini-val c-purple">${escapeHtml(formatMoney(stats.preTripEur, 'EUR', 0))}</div>
        </div>
        <div class="kpi-mini">
          <div class="kpi-mini-label">${stats.remainingDays !== null && stats.budgetEur > 0 ? `Rest/Tag (${stats.remainingDays} T.)` : 'Tagesziel'}</div>
          <div class="kpi-mini-val ${stats.remainingDailyAllowanceEur < 0 ? 'c-red' : 'c-green'}">${
            stats.remainingDays !== null && stats.budgetEur > 0
              ? escapeHtml(formatMoney(stats.remainingDailyAllowanceEur, 'EUR'))
              : stats.dailyBudgetTargetEur > 0
                ? escapeHtml(formatMoney(stats.dailyBudgetTargetEur, 'EUR'))
                : '—'
          }</div>
        </div>
      </div>
    </div>

    <div class="toolbar">
      <div class="chip-row">
        <button type="button" class="chip ${ui.filter === 'all' ? 'active' : ''}" data-filter="all">Alle (${state.expenses.length})</button>
        <button type="button" class="chip ${ui.filter === 'today' ? 'active' : ''}" data-filter="today">Heute</button>
        <button type="button" class="chip ${ui.filter === 'ontrip' ? 'active' : ''}" data-filter="ontrip">Vor Ort</button>
        <button type="button" class="chip forecast ${ui.filter === 'pretrip' ? 'active' : ''}" data-filter="pretrip">Vorab / Forecast</button>
      </div>
      <input id="searchExpensesInput" type="search" class="search-input" placeholder="Suchen nach Titel, Kategorie, Land, Notiz…" value="${escapeHtml(ui.search)}" />
    </div>

    ${listHtml}
  `;

  bindCommonActions(el);
  el.querySelectorAll('[data-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      ui.filter = btn.dataset.filter;
      renderOverview();
    });
  });
  const searchEl = el.querySelector('#searchExpensesInput');
  if (searchEl) {
    searchEl.addEventListener('input', (e) => {
      ui.search = e.target.value;
      const pos = e.target.selectionStart;
      renderOverview();
      const refocused = document.getElementById('searchExpensesInput');
      if (refocused) { refocused.focus(); refocused.setSelectionRange(pos, pos); }
    });
  }
  el.querySelectorAll('[data-edit-exp]').forEach(btn => {
    btn.addEventListener('click', () => {
      const exp = state.expenses.find(x => x.id === btn.dataset.editExp);
      if (exp) openExpenseModal(exp);
    });
  });
}

// ---------- View 2: Stats ----------
function renderStats() {
  const el = document.getElementById('view-stats');
  const trip = getActiveTrip();
  if (!trip) {
    el.innerHTML = renderNoTripCard();
    bindCommonActions(el);
    return;
  }

  const stats = computeTripStats(trip, state.expenses);
  const donutSvg = renderDonutSvg(stats.categories, stats.totalEur);
  const trendSvg = renderDailyTrendSvg(stats.dailySeries, stats.dailyBudgetTargetEur);
  const maxCountry = stats.countries[0]?.totalEur || 1;
  const maxCat = stats.categories[0]?.totalEur || 1;
  const maxPay = stats.payments[0]?.totalEur || 1;

  const catRows = stats.categories.map(c => {
    const pct = stats.totalEur > 0 ? (c.totalEur / stats.totalEur) * 100 : 0;
    const isActive = ui.selectedStatCat === c.id;
    return `
      <div class="stat-row ${isActive ? 'active' : ''}" data-stat-cat="${escapeHtml(c.id)}">
        <div class="stat-row-top">
          <div class="stat-row-name"><span class="dot" style="background:${c.color}"></span><span>${escapeHtml(c.icon)} ${escapeHtml(c.name)}</span></div>
          <div class="stat-row-val">${escapeHtml(formatMoney(c.totalEur, 'EUR', 0))} <small>(${pct.toFixed(0)}%)</small></div>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:${(c.totalEur / maxCat) * 100}%;background:${c.color}"></div></div>
      </div>
    `;
  }).join('') || '<div class="chart-empty">Noch keine Kategoriedaten.</div>';

  const countryRows = stats.countries.map(c => `
    <div class="stat-row">
      <div class="stat-row-top">
        <div class="stat-row-name"><span>${escapeHtml(c.flag)} ${escapeHtml(c.name)} ${c.days > 0 ? `<small style="color:var(--text-muted)">(${c.days} T.)</small>` : ''}</span></div>
        <div class="stat-row-val">${escapeHtml(formatMoney(c.totalEur, 'EUR', 0))}${c.avgPerDay > 0 ? ` <small>· Ø ${escapeHtml(formatMoney(c.avgPerDay, 'EUR', 0))}/T</small>` : ''}</div>
      </div>
      <div class="bar-track"><div class="bar-fill" style="width:${(c.totalEur / maxCountry) * 100}%;background:linear-gradient(90deg,#38bdf8,#34d399)"></div></div>
    </div>
  `).join('') || '<div class="chart-empty">Noch keine Länderdaten.</div>';

  const payRows = stats.payments.map(p => `
    <div class="stat-row">
      <div class="stat-row-top">
        <div class="stat-row-name"><span>💳 ${escapeHtml(p.name)}</span></div>
        <div class="stat-row-val">${escapeHtml(formatMoney(p.totalEur, 'EUR', 0))}</div>
      </div>
      <div class="bar-track"><div class="bar-fill" style="width:${(p.totalEur / maxPay) * 100}%;background:#eae0d0"></div></div>
    </div>
  `).join('') || '<div class="chart-empty">Keine Daten.</div>';

  el.innerHTML = `
    <div class="stats-actions">
      <button type="button" class="btn btn-primary" id="exportPdfBtn">📄 Infografik-PDF</button>
      <button type="button" class="btn btn-secondary" id="exportCsvBtn">📥 CSV (Gemini)</button>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Highlights</h2>
        <span class="card-sub">${stats.expenseCount} Einträge</span>
      </div>
      <div class="hl-grid">
        <div class="hl-tile">
          <div class="hl-label">Teuerster Tag (vor Ort)</div>
          <div class="hl-val c-red">${stats.topDay ? escapeHtml(formatMoney(stats.topDay.amount, 'EUR')) : '—'}</div>
          <div class="hl-sub">${stats.topDay ? escapeHtml(formatDateDE(stats.topDay.date)) : ''}</div>
        </div>
        <div class="hl-tile">
          <div class="hl-label">Häufigster Eintrag</div>
          <div class="hl-val c-sand">${stats.mostFrequentTitle ? escapeHtml(stats.mostFrequentTitle.title) : '—'}</div>
          <div class="hl-sub">${stats.mostFrequentTitle ? `${stats.mostFrequentTitle.count}× · ${escapeHtml(formatMoney(stats.mostFrequentTitle.totalEur, 'EUR', 0))}` : ''}</div>
        </div>
        <div class="hl-tile">
          <div class="hl-label">Vor Ort vs. Vorab</div>
          <div class="hl-val c-sky">${escapeHtml(formatMoney(stats.onTripEur, 'EUR', 0))}</div>
          <div class="hl-sub" style="color:var(--accent-purple)">Vorab: ${escapeHtml(formatMoney(stats.preTripEur, 'EUR', 0))}</div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Ausgaben nach Kategorie</h2>
        <span class="card-sub">Antippen für Details</span>
      </div>
      <div class="donut-wrap">
        <div id="donutBox">${donutSvg}</div>
        <div class="cat-legend">${catRows}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Tagesverlauf (vor Ort)</h2>
        <span class="card-sub">Letzte 21 aktive Tage</span>
      </div>
      <div class="trend-scroll">${trendSvg}</div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Statistik pro Land</h2>
        <span class="card-sub">${stats.countries.length} ${stats.countries.length === 1 ? 'Land' : 'Länder'}</span>
      </div>
      <div class="cat-legend">${countryRows}</div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Zahlungsmittel</h2>
      </div>
      <div class="cat-legend">${payRows}</div>
    </div>
  `;

  el.querySelector('#exportPdfBtn').addEventListener('click', () => exportInfographicPdf(trip, state.expenses));
  el.querySelector('#exportCsvBtn').addEventListener('click', () => {
    const csv = buildTripCsv(trip, state.expenses);
    const slug = (trip.name || 'reise').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadCsv(`worldbereiser-${slug}-${todayISO()}.csv`, csv);
    showToast('CSV heruntergeladen (Gemini-ready)');
  });

  // Interaktives Donut-Highlighting
  const highlightCat = (catId) => {
    ui.selectedStatCat = ui.selectedStatCat === catId ? null : catId;
    const cat = stats.categories.find(c => c.id === ui.selectedStatCat);
    const centerLabel = el.querySelector('.donut-center-label');
    const centerVal = el.querySelector('.donut-center-val');
    el.querySelectorAll('.donut-seg').forEach(seg => {
      const match = !ui.selectedStatCat || seg.dataset.catId === ui.selectedStatCat;
      seg.classList.toggle('active', ui.selectedStatCat && match);
      seg.classList.toggle('dim', ui.selectedStatCat && !match);
    });
    el.querySelectorAll('[data-stat-cat]').forEach(row => {
      row.classList.toggle('active', row.dataset.statCat === ui.selectedStatCat);
    });
    if (centerLabel && centerVal) {
      if (cat) {
        centerLabel.textContent = `${cat.icon} ${cat.name.slice(0, 14)}`;
        centerVal.textContent = formatMoney(cat.totalEur, 'EUR', 0);
      } else {
        centerLabel.textContent = 'Gesamt';
        centerVal.textContent = formatMoney(stats.totalEur, 'EUR', 0);
      }
    }
  };

  el.querySelectorAll('.donut-seg').forEach(seg => {
    seg.addEventListener('click', () => highlightCat(seg.dataset.catId));
  });
  el.querySelectorAll('[data-stat-cat]').forEach(row => {
    row.addEventListener('click', () => highlightCat(row.dataset.statCat));
  });
}

// ---------- View 3: Trips & Recurring ----------
function renderTrips() {
  const el = document.getElementById('view-trips');
  const active = getActiveTrip();
  const statusLabels = { active: 'Aktiv', upcoming: 'Zukunft / Forecast', completed: 'Beendet' };

  const tripsHtml = state.trips.map(t => {
    const isCurrent = active?.id === t.id;
    const memberNames = Object.values(t.members || {}).map(m => m.displayName || m.email || 'Mitglied');
    const isOwner = t.ownerId === state.user?.uid;
    return `
      <div class="trip-card ${isCurrent ? 'active' : ''}">
        <div class="trip-card-top">
          <div>
            <div class="trip-name">${escapeHtml(t.name)}</div>
            <div class="trip-dates">${escapeHtml(formatDateDE(t.startDate))}${t.endDate ? ` – ${escapeHtml(formatDateDE(t.endDate))}` : ' – offen'} · Budget: ${escapeHtml(formatMoney(t.budgetEur || 0, 'EUR', 0))}</div>
            <div class="trip-dates">Mit dabei: ${escapeHtml(memberNames.join(', ') || 'Nur du')}</div>
          </div>
          <span class="trip-status ${t.status}">${statusLabels[t.status] || 'Aktiv'}</span>
        </div>
        <div class="trip-actions">
          ${!isCurrent ? `<button type="button" class="btn btn-primary btn-sm" data-select-trip="${escapeHtml(t.id)}">Öffnen</button>` : `<span class="tag tag-spread">Aktive Reise</span>`}
          <button type="button" class="btn btn-secondary btn-sm" data-edit-trip="${escapeHtml(t.id)}">Bearbeiten</button>
          ${isOwner ? `<button type="button" class="btn btn-danger btn-sm" data-del-trip="${escapeHtml(t.id)}">Löschen</button>` : ''}
        </div>
      </div>
    `;
  }).join('');

  const inviteSection = active ? `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Reise teilen (${escapeHtml(active.name)})</h2>
      </div>
      <p style="margin:0 0 10px;font-size:13px;color:var(--text-secondary);">Teile den Code oder Link mit Svenja oder anderen Mitreisenden, damit ihr gemeinsam in Echtzeit buchen könnt.</p>
      <div class="invite-box">
        <div>
          <div style="font-size:11px;color:var(--text-muted);text-transform:uppercase;">Einladungscode</div>
          <div class="invite-code">${escapeHtml(active.inviteCode || '—')}</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary btn-sm" id="copyInviteLinkBtn">Link kopieren</button>
          <button type="button" class="btn btn-secondary btn-sm" id="shareInviteBtn">Teilen</button>
          ${active.ownerId === state.user?.uid ? `<button type="button" class="btn btn-secondary btn-sm" id="regenInviteBtn">Neu</button>` : ''}
        </div>
      </div>
    </div>
  ` : '';

  const recurringHtml = active ? `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Wiederkehrende Ausgaben</h2>
          <div class="card-sub">z. B. Handyvertrag 6× jeden 1. im Monat</div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="newRecurringBtn">＋ Regel</button>
      </div>
      <div class="list-stack">
        ${state.recurring.length ? state.recurring.map(r => {
          const cat = (active.categories || []).find(c => c.id === r.categoryId) || { icon: '📦', name: 'Andere' };
          const freqLabel = r.frequency === 'daily' ? 'Täglich' : r.frequency === 'weekly' ? 'Wöchentlich' : `Monatlich am ${r.dayOfMonth || 1}.`;
          return `
            <div class="trip-card">
              <div class="trip-card-top">
                <div>
                  <div class="trip-name" style="font-size:15px;">${escapeHtml(cat.icon)} ${escapeHtml(r.title)}</div>
                  <div class="trip-dates">${escapeHtml(formatMoney(r.amount, r.currency))} · ${freqLabel}${r.maxOccurrences ? ` · ${r.maxOccurrences}×` : ''} · ${(r.generatedDates || []).length} erzeugt</div>
                </div>
                <span class="trip-status ${r.active ? 'active' : 'completed'}">${r.active ? 'Aktiv' : 'Pausiert'}</span>
              </div>
              <div class="trip-actions">
                <button type="button" class="btn btn-secondary btn-sm" data-gen-rec="${escapeHtml(r.id)}">Alle Termine erzeugen</button>
                <button type="button" class="btn btn-danger btn-sm" data-del-rec="${escapeHtml(r.id)}">Löschen</button>
              </div>
            </div>
          `;
        }).join('') : `<div style="color:var(--text-muted);font-size:13px;">Noch keine wiederkehrenden Einträge angelegt.</div>`}
      </div>
    </div>
  ` : '';

  el.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Meine Reisen &amp; Forecast</h2>
          <div class="card-sub">Aktuelle &amp; zukünftige Reisen verwalten</div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" data-action="new-trip">＋ Neue Reise</button>
      </div>
      <div class="list-stack">
        ${tripsHtml || '<div style="color:var(--text-muted);font-size:13px;">Noch keine Reisen vorhanden.</div>'}
      </div>
    </div>

    ${inviteSection}

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Geteilter Reise beitreten</h2>
      </div>
      <form id="joinTripForm" style="display:flex;gap:8px;">
        <input id="joinCodeInput" type="text" class="search-input" placeholder="Einladungscode (z. B. AB12CD34EF)" value="${escapeHtml(ui.pendingJoinCode)}" style="text-transform:uppercase;font-family:var(--font-mono);" />
        <button type="submit" class="btn btn-sand">Beitreten</button>
      </form>
    </div>

    ${recurringHtml}
  `;

  bindCommonActions(el);
  el.querySelectorAll('[data-select-trip]').forEach(btn => {
    btn.addEventListener('click', () => {
      selectTrip(btn.dataset.selectTrip);
      showToast('Reise gewechselt');
      switchTab('overview');
    });
  });
  el.querySelectorAll('[data-edit-trip]').forEach(btn => {
    btn.addEventListener('click', () => {
      const t = state.trips.find(x => x.id === btn.dataset.editTrip);
      if (t) openTripModal(t);
    });
  });
  el.querySelectorAll('[data-del-trip]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const t = state.trips.find(x => x.id === btn.dataset.delTrip);
      if (!t || !confirm(`Reise „${t.name}“ wirklich löschen?`)) return;
      await deleteTrip(t.id);
      showToast('Reise gelöscht');
    });
  });
  el.querySelector('#joinTripForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = el.querySelector('#joinCodeInput').value.trim();
    if (!code) return;
    try {
      const res = await joinTripByCode(code);
      ui.pendingJoinCode = '';
      if (window.location.search.includes('join=')) {
        window.history.replaceState({}, '', window.location.pathname);
      }
      showToast(`Reise „${res.tripName}“ beigetreten!`);
      switchTab('overview');
    } catch (err) {
      showToast(err.message || 'Beitritt fehlgeschlagen');
    }
  });
  if (active) {
    const shareUrl = `${window.location.origin}/?join=${active.inviteCode}`;
    el.querySelector('#copyInviteLinkBtn')?.addEventListener('click', async () => {
      await navigator.clipboard?.writeText(shareUrl).catch(() => {});
      showToast('Einladungslink kopiert!');
    });
    el.querySelector('#shareInviteBtn')?.addEventListener('click', async () => {
      if (navigator.share) {
        await navigator.share({ title: `Reise „${active.name}“`, text: `Tritt unserer Reise „${active.name}“ in WOrLdBEReiser Ausgaben bei! Code: ${active.inviteCode}`, url: shareUrl }).catch(() => {});
      } else {
        await navigator.clipboard?.writeText(shareUrl).catch(() => {});
        showToast('Einladungslink kopiert!');
      }
    });
    el.querySelector('#regenInviteBtn')?.addEventListener('click', async () => {
      if (!confirm('Neuen Einladungscode generieren? Der alte Link wird ungültig.')) return;
      await regenerateInviteCode(active);
      showToast('Neuer Code erstellt');
    });
    el.querySelector('#newRecurringBtn')?.addEventListener('click', () => openRecurringModal(active));
    el.querySelectorAll('[data-gen-rec]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const rule = state.recurring.find(x => x.id === btn.dataset.genRec);
        if (!rule) return;
        const count = await materializeRecurringRule(active.id, rule, 'all');
        showToast(count > 0 ? `${count} Termine als Forecast/Buchung erzeugt` : 'Alle Termine bereits vorhanden');
      });
    });
    el.querySelectorAll('[data-del-rec]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('Wiederkehrende Regel löschen? (Bereits erzeugte Ausgaben bleiben erhalten)')) return;
        await deleteRecurringRule(active.id, btn.dataset.delRec);
        showToast('Regel gelöscht');
      });
    });
  }
}

// ---------- View 4: Settings ----------
function renderSettings() {
  const el = document.getElementById('view-settings');
  const trip = getActiveTrip();
  const user = state.user;

  const categoriesHtml = trip ? (trip.categories || []).map(c => `
    <div class="cat-manage-row" data-cat-id="${escapeHtml(c.id)}">
      <button type="button" class="cat-emoji-btn" data-pick-emoji="${escapeHtml(c.id)}" title="Icon ändern">${escapeHtml(c.icon)}</button>
      <input type="text" class="cat-name-input" value="${escapeHtml(c.name)}" data-rename-cat="${escapeHtml(c.id)}" />
      ${!c.isDefault ? `<button type="button" class="btn btn-danger btn-sm" data-del-cat="${escapeHtml(c.id)}">✕</button>` : ''}
    </div>
  `).join('') : '';

  const pmHtml = trip ? (trip.paymentMethods || []).map(pm => `
    <span class="chip" style="display:inline-flex;align-items:center;gap:6px;">
      ${escapeHtml(pm)}
      <button type="button" data-del-pm="${escapeHtml(pm)}" style="background:none;border:0;color:var(--accent-red);padding:0;font-weight:700;">×</button>
    </span>
  `).join('') : '';

  el.innerHTML = `
    <div class="card">
      <div class="user-row">
        ${user?.photoURL ? `<img src="${escapeHtml(user.photoURL)}" class="user-avatar" alt="" />` : `<div class="user-avatar">${escapeHtml((user?.displayName || user?.email || '?')[0].toUpperCase())}</div>`}
        <div style="flex:1;min-width:0;">
          <div style="font-weight:700;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(user?.displayName || 'Reisende/r')}</div>
          <div style="font-size:12px;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;">${escapeHtml(user?.email || '')}</div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="logoutBtn">Abmelden</button>
      </div>
    </div>

    ${trip ? `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Kategorien verwalten</h2>
          <div class="card-sub">Namen &amp; System-Emojis direkt anpassen</div>
        </div>
      </div>
      <div class="list-stack" style="margin-bottom:12px;">
        ${categoriesHtml}
      </div>
      <form id="addCatForm" style="display:flex;gap:8px;">
        <button type="button" id="newCatEmojiBtn" class="cat-emoji-btn">⭐</button>
        <input id="newCatNameInput" type="text" class="search-input" placeholder="Neue Kategorie…" required />
        <button type="submit" class="btn btn-primary btn-sm">＋</button>
      </form>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Zahlungsmittel</h2>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
        ${pmHtml}
      </div>
      <form id="addPmForm" style="display:flex;gap:8px;">
        <input id="newPmInput" type="text" class="search-input" placeholder="Neues Zahlungsmittel (z. B. Wise)" required />
        <button type="submit" class="btn btn-secondary btn-sm">＋</button>
      </form>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">CSV Backup &amp; Import</h2>
      </div>
      <p style="margin:0 0 12px;font-size:13px;color:var(--text-secondary);">Exportiere eure Daten im klaren UTF-8 ISO-Format (ideal für Gemini-Analysen &amp; Excel) oder importiere eine Backup-CSV zurück in diese Reise.</p>
      <div style="display:flex;flex-wrap:wrap;gap:10px;">
        <button type="button" class="btn btn-primary btn-sm" id="settingsCsvExportBtn">📥 CSV Export</button>
        <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
          📤 CSV Import
          <input type="file" id="csvImportInput" accept=".csv,text/csv" class="hidden" />
        </label>
      </div>
    </div>
    ` : ''}

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Sync &amp; Offline-Status</h2>
      </div>
      <div style="font-size:13px;color:var(--text-secondary);margin-bottom:10px;">
        Status: <strong>${state.isOnline ? 'Online' : 'Offline'}</strong> · Letzter Sync: <strong>${state.lastSyncAt ? formatTimeDE(state.lastSyncAt) + ' Uhr' : 'noch nie'}</strong>
      </div>
      <button type="button" class="btn btn-secondary btn-sm" id="settingsSyncBtn">↻ Jetzt synchronisieren</button>
    </div>
  `;

  el.querySelector('#logoutBtn').addEventListener('click', () => logout());
  el.querySelector('#settingsSyncBtn').addEventListener('click', () => manualSync());

  if (!trip) return;

  // Rename category on blur/change
  el.querySelectorAll('[data-rename-cat]').forEach(input => {
    input.addEventListener('change', async () => {
      const catId = input.dataset.renameCat;
      const newName = input.value.trim();
      if (!newName) return;
      const updated = (trip.categories || []).map(c => c.id === catId ? { ...c, name: newName } : c);
      await updateTrip(trip.id, { categories: updated });
      showToast('Kategorie umbenannt');
    });
  });

  // Change category icon
  el.querySelectorAll('[data-pick-emoji]').forEach(btn => {
    btn.addEventListener('click', () => {
      const catId = btn.dataset.pickEmoji;
      openEmojiPickerModal(async (emoji) => {
        const updated = (trip.categories || []).map(c => c.id === catId ? { ...c, icon: emoji } : c);
        await updateTrip(trip.id, { categories: updated });
        showToast('Icon aktualisiert');
      });
    });
  });

  // Delete custom category
  el.querySelectorAll('[data-del-cat]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const catId = btn.dataset.delCat;
      const updated = (trip.categories || []).filter(c => c.id !== catId);
      await updateTrip(trip.id, { categories: updated });
      showToast('Kategorie gelöscht');
    });
  });

  // Add custom category
  let pickedNewEmoji = '⭐';
  const newEmojiBtn = el.querySelector('#newCatEmojiBtn');
  newEmojiBtn.addEventListener('click', () => {
    openEmojiPickerModal((emoji) => {
      pickedNewEmoji = emoji;
      newEmojiBtn.textContent = emoji;
    });
  });
  el.querySelector('#addCatForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = el.querySelector('#newCatNameInput').value.trim();
    if (!name) return;
    const id = `${slugifyCategory(name)}_${Math.random().toString(36).slice(2, 5)}`;
    const colors = ['#38bdf8', '#34d399', '#c084fc', '#fb923c', '#f472b6', '#fbbf24', '#4ade80'];
    const color = colors[(trip.categories?.length || 0) % colors.length];
    const updated = [...(trip.categories || []), { id, name, icon: pickedNewEmoji, color, isDefault: false }];
    await updateTrip(trip.id, { categories: updated });
    showToast(`Kategorie „${name}“ angelegt`);
  });

  // Payment methods
  el.querySelectorAll('[data-del-pm]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const pm = btn.dataset.delPm;
      const updated = (trip.paymentMethods || []).filter(x => x !== pm);
      await updateTrip(trip.id, { paymentMethods: updated });
    });
  });
  el.querySelector('#addPmForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pm = el.querySelector('#newPmInput').value.trim();
    if (!pm) return;
    const existing = trip.paymentMethods || [];
    if (!existing.includes(pm)) {
      await updateTrip(trip.id, { paymentMethods: [...existing, pm] });
      showToast(`Zahlungsmittel „${pm}“ hinzugefügt`);
    }
  });

  // CSV Export & Import
  el.querySelector('#settingsCsvExportBtn').addEventListener('click', () => {
    const csv = buildTripCsv(trip, state.expenses);
    const slug = (trip.name || 'reise').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadCsv(`worldbereiser-${slug}-${todayISO()}.csv`, csv);
    showToast('CSV heruntergeladen');
  });
  el.querySelector('#csvImportInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const rows = parseCsvText(text);
    const mapped = mapCsvRowsToExpenses(rows, trip, state.user);
    if (!mapped.length) {
      showToast('Keine gültigen Einträge in der CSV gefunden.');
      return;
    }
    if (!confirm(`${mapped.length} Ausgaben in „${trip.name}“ importieren?`)) return;
    const count = await importExpensesBatch(trip.id, mapped);
    showToast(`${count} Ausgaben importiert!`);
    e.target.value = '';
  });
}

function bindCommonActions(root) {
  root.querySelectorAll('[data-action="new-trip"]').forEach(b => b.addEventListener('click', () => openTripModal()));
  root.querySelectorAll('[data-action="new-expense"]').forEach(b => b.addEventListener('click', () => openExpenseModal()));
  root.querySelectorAll('[data-action="join-trip-prompt"]').forEach(b => b.addEventListener('click', () => switchTab('trips')));
}

// ---------- Emoji Picker Modal ----------
function openEmojiPickerModal(onPick) {
  const buttons = EMOJI_PICKER_LIST.map(em => `<button type="button" class="emoji-btn" data-em="${em}">${em}</button>`).join('');
  openModal(`
    <div class="modal-head">
      <h2>Icon auswählen</h2>
      <button type="button" class="modal-close" id="closeModalBtn">×</button>
    </div>
    <div class="emoji-grid">${buttons}</div>
    <div class="field" style="margin-top:14px;">
      <label for="customEmojiInput">Oder eigenes Emoji einfügen</label>
      <div style="display:flex;gap:8px;">
        <input id="customEmojiInput" type="text" maxlength="4" placeholder="z. B. 🧋" />
        <button type="button" class="btn btn-primary btn-sm" id="useCustomEmojiBtn">OK</button>
      </div>
    </div>
  `);
  modalSheet.querySelector('#closeModalBtn').addEventListener('click', closeModal);
  modalSheet.querySelectorAll('[data-em]').forEach(btn => {
    btn.addEventListener('click', () => {
      closeModal();
      onPick(btn.dataset.em);
    });
  });
  modalSheet.querySelector('#useCustomEmojiBtn').addEventListener('click', () => {
    const val = modalSheet.querySelector('#customEmojiInput').value.trim();
    if (val) {
      closeModal();
      onPick(val);
    }
  });
}

// ---------- Add / Edit Expense Modal ----------
async function openExpenseModal(existing = null) {
  const trip = getActiveTrip();
  if (!trip) return;

  const isEdit = Boolean(existing);
  const categories = trip.categories || [];
  let selectedCat = existing?.categoryId || categories[0]?.id || 'andere';
  let currentCurrency = existing?.currency || state.prefs.lastCurrency || trip.defaultCurrency || 'EUR';
  let currentCountryCode = existing?.countryCode || state.prefs.lastCountryCode || '';
  let currentCountryName = existing?.countryName || state.prefs.lastCountryName || '';
  let currentDate = existing?.date || todayISO();
  let currentRateToEur = existing?.exchangeRateToEur || 1;
  let currentRateDate = existing?.rateDate || currentDate;
  let manualOverride = Boolean(existing?.rateManualOverride);

  const curOptions = CURRENCIES.map(c =>
    `<option value="${c.code}" ${c.code === currentCurrency ? 'selected' : ''}>${c.flag} ${c.code}</option>`
  ).join('');

  const pmOptions = `<option value="">Ohne Angabe</option>` +
    (trip.paymentMethods || []).map(pm => {
      const sel = (existing ? (existing.paymentMethod || '') : (state.prefs.lastPaymentMethod || '')) === pm;
      return `<option value="${escapeHtml(pm)}" ${sel ? 'selected' : ''}>${escapeHtml(pm)}</option>`;
    }).join('');

  const countryOptions = `<option value="">Kein Land</option>` +
    Object.keys(COUNTRY_TO_CURRENCY).sort((a, b) => getCountryName(a).localeCompare(getCountryName(b), 'de')).map(code =>
      `<option value="${code}" ${code === currentCountryCode ? 'selected' : ''}>${countryCodeToFlag(code)} ${escapeHtml(getCountryName(code))}</option>`
    ).join('');

  const catGrid = categories.map(c => `
    <button type="button" class="cat-opt ${c.id === selectedCat ? 'selected' : ''}" data-cat="${escapeHtml(c.id)}">
      <span class="cat-opt-icon">${escapeHtml(c.icon)}</span>
      <span class="cat-opt-name">${escapeHtml(c.name)}</span>
    </button>
  `).join('');

  openModal(`
    <div class="modal-head">
      <h2>${isEdit ? 'Ausgabe bearbeiten' : 'Neue Ausgabe'}</h2>
      <button type="button" class="modal-close" id="closeModalBtn">×</button>
    </div>
    <form id="expenseForm">
      <div class="row-amount">
        <div class="field">
          <label for="expAmount">Betrag</label>
          <input id="expAmount" type="number" step="0.01" min="0.01" required class="amount-big" placeholder="0,00" value="${existing ? existing.amount : ''}" autofocus />
        </div>
        <div class="field">
          <label for="expCurrency">Währung</label>
          <select id="expCurrency">${curOptions}</select>
        </div>
      </div>

      <div id="fxBox" class="fx-hint">
        <span id="fxText">Lade Wechselkurs…</span>
        <button type="button" id="fxOverrideToggle" class="fx-override-btn">Kurs anpassen</button>
      </div>
      <div id="fxOverrideRow" class="field hidden">
        <label for="expRateOverride">Eigener Kurs (1 Einheit in EUR)</label>
        <input id="expRateOverride" type="number" step="0.000001" min="0.000001" value="${currentRateToEur}" />
      </div>

      <div class="field">
        <label for="expTitle">Beschreibung / Titel</label>
        <input id="expTitle" type="text" required maxlength="140" placeholder="z. B. Zwei Bubble Teas bei Mixue" autocomplete="off" value="${escapeHtml(existing?.title || '')}" />
        <div id="autocompleteList" class="autocomplete-list hidden"></div>
      </div>

      <div class="field">
        <label>Kategorie</label>
        <div id="catPicker" class="cat-picker">${catGrid}</div>
      </div>

      <div class="row-2">
        <div class="field">
          <label for="expDate">Datum</label>
          <input id="expDate" type="date" required value="${currentDate}" />
        </div>
        <div class="field">
          <label for="expEndDate">Verteilen bis (optional)</label>
          <input id="expEndDate" type="date" value="${existing?.endDate && existing.endDate > existing.date ? existing.endDate : ''}" />
        </div>
      </div>
      <div id="spreadHint" style="font-size:12px;color:var(--accent-sky);margin:-6px 0 10px;"></div>

      <div class="toggle-row">
        <div>
          <div style="font-size:14px;font-weight:600;">Vorab / Forecast-Ausgabe</div>
          <div style="font-size:11px;color:var(--text-muted);">Zählt ins Gesamtbudget, aber nicht ins laufende Tagesbudget</div>
        </div>
        <input id="expPreTrip" type="checkbox" ${existing?.isPreTrip ? 'checked' : ''} />
      </div>

      <div class="row-2">
        <div class="field">
          <label for="expCountry">Land</label>
          <select id="expCountry">${countryOptions}</select>
        </div>
        <div class="field">
          <label for="expPayment">Zahlungsmittel</label>
          <select id="expPayment">${pmOptions}</select>
        </div>
      </div>

      <div class="field">
        <label for="expNote">Notiz (optional)</label>
        <textarea id="expNote" maxlength="1000" placeholder="Details, Ort, Wechselkurs-Info…">${escapeHtml(existing?.note || '')}</textarea>
      </div>

      <div style="display:flex;gap:10px;margin-top:8px;">
        ${isEdit ? `<button type="button" id="deleteExpBtn" class="btn btn-danger">Löschen</button>` : ''}
        <button type="submit" class="btn btn-primary" style="flex:1;">${isEdit ? 'Änderungen speichern' : 'Ausgabe speichern'}</button>
      </div>
    </form>
  `);

  const amountEl = modalSheet.querySelector('#expAmount');
  const currencyEl = modalSheet.querySelector('#expCurrency');
  const dateEl = modalSheet.querySelector('#expDate');
  const endDateEl = modalSheet.querySelector('#expEndDate');
  const spreadHint = modalSheet.querySelector('#spreadHint');
  const titleEl = modalSheet.querySelector('#expTitle');
  const acList = modalSheet.querySelector('#autocompleteList');
  const fxText = modalSheet.querySelector('#fxText');
  const fxOverrideRow = modalSheet.querySelector('#fxOverrideRow');
  const fxOverrideInput = modalSheet.querySelector('#expRateOverride');
  const countryEl = modalSheet.querySelector('#expCountry');

  modalSheet.querySelector('#closeModalBtn').addEventListener('click', closeModal);

  const updateFxPreview = () => {
    const val = Number(amountEl.value) || 0;
    const eur = val * currentRateToEur;
    if (currencyEl.value === 'EUR') {
      fxText.textContent = 'Heimatwährung EUR (Kurs 1,00)';
    } else {
      const inv = currentRateToEur > 0 ? (1 / currentRateToEur) : 0;
      fxText.textContent = `≈ ${formatMoney(eur, 'EUR')} · 1 € = ${inv.toFixed(2)} ${currencyEl.value} (${formatDateDE(currentRateDate, { short: true })}${manualOverride ? ' · manuell' : ''})`;
    }
    const s = dateEl.value;
    const e = endDateEl.value;
    if (s && e && e > s && val > 0) {
      const dCount = daysBetweenInclusive(s, e);
      spreadHint.textContent = `Über ${dCount} Tage verteilt → je ${formatMoney(eur / dCount, 'EUR')}/Tag`;
    } else {
      spreadHint.textContent = '';
    }
  };

  const refreshRate = async (force = false) => {
    const cur = currencyEl.value;
    const dt = dateEl.value || todayISO();
    if (manualOverride && !force) {
      updateFxPreview();
      return;
    }
    if (cur === 'EUR') {
      currentRateToEur = 1;
      currentRateDate = dt;
      updateFxPreview();
      return;
    }
    if (isEdit && !force && cur === existing.currency && dt === existing.date) {
      currentRateToEur = existing.exchangeRateToEur;
      currentRateDate = existing.rateDate || dt;
      updateFxPreview();
      return;
    }
    fxText.textContent = 'Lade Wechselkurs…';
    const res = await getExchangeRateToEur(cur, dt);
    currentRateToEur = res.rateToEur;
    currentRateDate = res.rateDate;
    fxOverrideInput.value = currentRateToEur.toFixed(6);
    updateFxPreview();
  };

  // Auto-Geolocation nur bei neuer Ausgabe, falls noch nicht in dieser Session erkannt
  if (!isEdit) {
    refreshRate();
    if (!ui.detectedGeo && navigator.onLine) {
      detectLocationCurrency().then((geo) => {
        if (!geo) return;
        ui.detectedGeo = geo;
        const mappedCur = COUNTRY_TO_CURRENCY[geo.countryCode];
        if (!modalOverlay.classList.contains('hidden') && !amountEl.value) {
          if (mappedCur && currencyEl.value !== mappedCur) {
            currencyEl.value = mappedCur;
            refreshRate(true);
          }
          if (!countryEl.value) {
            countryEl.value = geo.countryCode;
          }
        }
      });
    } else if (ui.detectedGeo && !countryEl.value) {
      countryEl.value = ui.detectedGeo.countryCode;
    }
  } else {
    updateFxPreview();
  }

  amountEl.addEventListener('input', updateFxPreview);
  currencyEl.addEventListener('change', () => { manualOverride = false; refreshRate(true); });
  dateEl.addEventListener('change', () => { manualOverride = false; refreshRate(true); updateFxPreview(); });
  endDateEl.addEventListener('change', updateFxPreview);

  modalSheet.querySelector('#fxOverrideToggle').addEventListener('click', () => {
    fxOverrideRow.classList.toggle('hidden');
  });
  fxOverrideInput.addEventListener('input', () => {
    const r = Number(fxOverrideInput.value);
    if (r > 0) {
      currentRateToEur = r;
      manualOverride = true;
      updateFxPreview();
    }
  });

  // Category selection
  const selectCategory = (catId) => {
    selectedCat = catId;
    modalSheet.querySelectorAll('.cat-opt').forEach(b => b.classList.toggle('selected', b.dataset.cat === catId));
  };
  modalSheet.querySelectorAll('.cat-opt').forEach(btn => {
    btn.addEventListener('click', () => selectCategory(btn.dataset.cat));
  });

  // Autocomplete (NUR Titel + Kategorie!)
  titleEl.addEventListener('input', () => {
    const suggestions = getTitleSuggestions(titleEl.value);
    if (!suggestions.length) {
      acList.classList.add('hidden');
      acList.innerHTML = '';
      return;
    }
    const catMap = new Map(categories.map(c => [c.id, c]));
    acList.innerHTML = suggestions.map(s => {
      const cat = catMap.get(s.categoryId) || { icon: '📦', name: 'Andere' };
      return `<button type="button" class="autocomplete-item" data-s-title="${escapeHtml(s.title)}" data-s-cat="${escapeHtml(s.categoryId)}">
        <span>${escapeHtml(s.title)}</span>
        <span class="autocomplete-cat">${escapeHtml(cat.icon)} ${escapeHtml(cat.name)}</span>
      </button>`;
    }).join('');
    acList.classList.remove('hidden');
    acList.querySelectorAll('.autocomplete-item').forEach(btn => {
      btn.addEventListener('click', () => {
        titleEl.value = btn.dataset.sTitle;
        selectCategory(btn.dataset.sCat);
        acList.classList.add('hidden');
      });
    });
  });

  titleEl.addEventListener('blur', () => {
    setTimeout(() => acList.classList.add('hidden'), 180);
  });

  // Delete
  if (isEdit) {
    modalSheet.querySelector('#deleteExpBtn').addEventListener('click', async () => {
      if (!confirm('Diese Ausgabe wirklich löschen?')) return;
      await deleteExpense(trip.id, existing.id);
      closeModal();
      showToast('Ausgabe gelöscht');
    });
  }

  // Save
  modalSheet.querySelector('#expenseForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = Number(amountEl.value);
    if (!(amount > 0)) return;
    const cCode = countryEl.value;
    const dateVal = dateEl.value || todayISO();
    const endDateVal = endDateEl.value && endDateEl.value >= dateVal ? endDateEl.value : dateVal;

    await saveExpense(trip.id, {
      ...(existing || {}),
      title: titleEl.value.trim(),
      amount,
      currency: currencyEl.value,
      exchangeRateToEur: currentRateToEur,
      amountEur: Number((amount * currentRateToEur).toFixed(2)),
      rateDate: currentRateDate,
      rateManualOverride: manualOverride,
      categoryId: selectedCat,
      countryCode: cCode,
      countryName: cCode ? getCountryName(cCode) : '',
      date: dateVal,
      endDate: endDateVal,
      isPreTrip: modalSheet.querySelector('#expPreTrip').checked,
      paymentMethod: modalSheet.querySelector('#expPayment').value,
      note: modalSheet.querySelector('#expNote').value.trim()
    });
    closeModal();
    showToast(isEdit ? 'Ausgabe aktualisiert' : 'Ausgabe gespeichert');
  });
}

// ---------- Trip Create/Edit Modal ----------
function openTripModal(existing = null) {
  const isEdit = Boolean(existing);
  openModal(`
    <div class="modal-head">
      <h2>${isEdit ? 'Reise bearbeiten' : 'Neue Reise anlegen'}</h2>
      <button type="button" class="modal-close" id="closeModalBtn">×</button>
    </div>
    <form id="tripForm">
      <div class="field">
        <label for="tripName">Reisename</label>
        <input id="tripName" type="text" required maxlength="100" placeholder="z. B. Weltreise 2027" value="${escapeHtml(existing?.name || '')}" />
      </div>
      <div class="row-2">
        <div class="field">
          <label for="tripStart">Startdatum</label>
          <input id="tripStart" type="date" required value="${existing?.startDate || todayISO()}" />
        </div>
        <div class="field">
          <label for="tripEnd">Enddatum (optional)</label>
          <input id="tripEnd" type="date" value="${existing?.endDate || ''}" />
        </div>
      </div>
      <div class="row-2">
        <div class="field">
          <label for="tripBudget">Gesamtbudget (EUR)</label>
          <input id="tripBudget" type="number" step="1" min="0" placeholder="z. B. 5000" value="${existing?.budgetEur ?? ''}" />
        </div>
        <div class="field">
          <label for="tripStatus">Status</label>
          <select id="tripStatus">
            <option value="active" ${(!existing || existing.status === 'active') ? 'selected' : ''}>Aktiv</option>
            <option value="upcoming" ${existing?.status === 'upcoming' ? 'selected' : ''}>Zukunft / Forecast</option>
            <option value="completed" ${existing?.status === 'completed' ? 'selected' : ''}>Beendet</option>
          </select>
        </div>
      </div>
      <div class="field">
        <label for="tripDesc">Beschreibung (optional)</label>
        <textarea id="tripDesc" maxlength="500" placeholder="Route, Ziele, Notizen…">${escapeHtml(existing?.description || '')}</textarea>
      </div>
      <button type="submit" class="btn btn-primary btn-block">${isEdit ? 'Speichern' : 'Reise erstellen'}</button>
    </form>
  `);
  modalSheet.querySelector('#closeModalBtn').addEventListener('click', closeModal);
  modalSheet.querySelector('#tripForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      name: modalSheet.querySelector('#tripName').value.trim(),
      startDate: modalSheet.querySelector('#tripStart').value,
      endDate: modalSheet.querySelector('#tripEnd').value || '',
      budgetEur: Math.max(0, Number(modalSheet.querySelector('#tripBudget').value) || 0),
      status: modalSheet.querySelector('#tripStatus').value,
      description: modalSheet.querySelector('#tripDesc').value.trim()
    };
    if (isEdit) {
      await updateTrip(existing.id, payload);
      showToast('Reise aktualisiert');
    } else {
      await createTrip(payload);
      showToast('Reise erstellt!');
      switchTab('overview');
    }
    closeModal();
  });
}

// ---------- Recurring Expense Modal ----------
function openRecurringModal(trip) {
  const catOptions = (trip.categories || []).map(c =>
    `<option value="${escapeHtml(c.id)}">${escapeHtml(c.icon)} ${escapeHtml(c.name)}</option>`
  ).join('');
  const curOptions = CURRENCIES.map(c =>
    `<option value="${c.code}" ${c.code === (state.prefs.lastCurrency || 'EUR') ? 'selected' : ''}>${c.flag} ${c.code}</option>`
  ).join('');
  const pmOptions = `<option value="">Ohne Angabe</option>` + (trip.paymentMethods || []).map(pm =>
    `<option value="${escapeHtml(pm)}" ${pm === state.prefs.lastPaymentMethod ? 'selected' : ''}>${escapeHtml(pm)}</option>`
  ).join('');

  openModal(`
    <div class="modal-head">
      <h2>Wiederkehrende Ausgabe</h2>
      <button type="button" class="modal-close" id="closeModalBtn">×</button>
    </div>
    <form id="recForm">
      <div class="field">
        <label for="recTitle">Titel</label>
        <input id="recTitle" type="text" required maxlength="140" placeholder="z. B. Handyvertrag / eSIM" />
      </div>
      <div class="row-amount">
        <div class="field">
          <label for="recAmount">Betrag</label>
          <input id="recAmount" type="number" step="0.01" min="0.01" required placeholder="0,00" />
        </div>
        <div class="field">
          <label for="recCurrency">Währung</label>
          <select id="recCurrency">${curOptions}</select>
        </div>
      </div>
      <div class="row-2">
        <div class="field">
          <label for="recCat">Kategorie</label>
          <select id="recCat">${catOptions}</select>
        </div>
        <div class="field">
          <label for="recPm">Zahlungsmittel</label>
          <select id="recPm">${pmOptions}</select>
        </div>
      </div>
      <div class="row-2">
        <div class="field">
          <label for="recFreq">Intervall</label>
          <select id="recFreq">
            <option value="monthly" selected>Monatlich</option>
            <option value="weekly">Wöchentlich</option>
            <option value="daily">Täglich</option>
          </select>
        </div>
        <div class="field">
          <label for="recDay">Tag im Monat (1–31)</label>
          <input id="recDay" type="number" min="1" max="31" value="1" />
        </div>
      </div>
      <div class="row-2">
        <div class="field">
          <label for="recStart">Startdatum</label>
          <input id="recStart" type="date" required value="${todayISO()}" />
        </div>
        <div class="field">
          <label for="recMax">Anzahl Wiederholungen</label>
          <input id="recMax" type="number" min="1" max="365" placeholder="z. B. 6" value="6" />
        </div>
      </div>
      <div class="toggle-row">
        <div>
          <div style="font-size:14px;font-weight:600;">Alle Termine sofort anlegen</div>
          <div style="font-size:11px;color:var(--text-muted);">Zukünftige werden automatisch als Vorab/Forecast markiert</div>
        </div>
        <input id="recGenAll" type="checkbox" checked />
      </div>
      <button type="submit" class="btn btn-primary btn-block">Regel speichern</button>
    </form>
  `);
  modalSheet.querySelector('#closeModalBtn').addEventListener('click', closeModal);
  modalSheet.querySelector('#recForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const genAll = modalSheet.querySelector('#recGenAll').checked;
    const res = await saveRecurringRule(trip.id, {
      title: modalSheet.querySelector('#recTitle').value.trim(),
      amount: Number(modalSheet.querySelector('#recAmount').value),
      currency: modalSheet.querySelector('#recCurrency').value,
      categoryId: modalSheet.querySelector('#recCat').value,
      paymentMethod: modalSheet.querySelector('#recPm').value,
      frequency: modalSheet.querySelector('#recFreq').value,
      interval: 1,
      dayOfMonth: Number(modalSheet.querySelector('#recDay').value) || 1,
      startDate: modalSheet.querySelector('#recStart').value || todayISO(),
      maxOccurrences: Number(modalSheet.querySelector('#recMax').value) || 0,
      isPreTrip: false,
      active: true
    }, { generateMode: genAll ? 'all' : 'due' });
    closeModal();
    showToast(`Regel gespeichert (${res.generatedCount} Einträge erzeugt)`);
  });
}

// ---------- Main Render Loop ----------
function renderCurrentView() {
  renderTopbar();
  if (!state.user) return;
  if (ui.tab === 'overview') renderOverview();
  else if (ui.tab === 'stats') renderStats();
  else if (ui.tab === 'trips') renderTrips();
  else if (ui.tab === 'settings') renderSettings();
}

subscribe(() => {
  if (!state.authReady) return;
  if (state.user) {
    authScreen.classList.add('hidden');
    appShell.classList.remove('hidden');
    if (ui.pendingJoinCode && ui.tab !== 'trips') {
      switchTab('trips');
      showToast('Einladungscode erkannt – einfach auf „Beitreten“ tippen!');
      return;
    }
    renderCurrentView();
  } else {
    appShell.classList.add('hidden');
    authScreen.classList.remove('hidden');
  }
});

initAuth();
