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
  authorizeGoogleDrive,
  loginWithEmail,
  registerWithEmail,
  logout,
  manualSync,
  resetOfflineCache,
  getActiveTrip,
  selectTrip,
  createTrip,
  updateTrip,
  deleteTrip,
  regenerateInviteCode,
  joinTripByCode,
  saveExpense,
  deleteExpense,
  deleteSpreadGroup,
  getSpreadGroupRange,
  importExpensesBatch,
  saveRecurringRule,
  materializeRecurringRule,
  deleteRecurringRule,
  getTitleSuggestions,
  updatePrefs
} from './store.js';
import {
  addDaysISO,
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
import {
  computeTripStats,
  renderBurnDownSvg,
  renderDailyTrendSvg,
  renderDonutSvg,
  renderMonthlyTrendSvg,
  renderWeekdaySvg
} from './charts.js';
import { buildTripCsv, downloadCsv, mapCsvRowsToExpenses, parseCsvText } from './csv.js';
import { exportInfographicPdf } from './pdf.js';
import {
  DRIVE_FREQUENCIES,
  buildDriveFilename,
  consumePendingDriveRedirectAction,
  disconnectDriveBackup,
  formatDriveDateTimeDE,
  formatNextDueDE,
  getDriveBackupConfig,
  getDriveSessionToken,
  getFrequencyInfo,
  isDriveBackupDue,
  normalizeFolderPath,
  performDriveBackup,
  saveDriveBackupConfig
} from './gdrive-export.js';

// ---------- UI State ----------
const ui = {
  tab: 'overview',
  filter: 'all', // all | today | ontrip | pretrip
  search: '',
  statsTimeframe: 'all', // all | month | week7 | ontrip | pretrip
  selectedStatCat: null,
  selectedStatCountry: null,
  selectedStatDay: null,
  selectedStatKeyword: null,
  authMode: 'login', // login | register
  detectedGeo: null,
  pendingJoinCode: new URLSearchParams(window.location.search).get('join') || '',
  driveBannerDismissed: false,
  driveExportRunning: false,
  driveAutoCheckedTripId: ''
};

const HERO_WIDGET_DEFS = [
  { id: 'today', label: 'Heute ausgegeben (vor Ort)' },
  { id: 'surplus', label: 'Überschuss / Unterdeckung (Badge)' },
  { id: 'dailyRestVsOrig', label: 'Tagesbudget: Rest vs. Original (Ladebalken)' },
  { id: 'budgetBar', label: 'Gesamtbudget-Ladebalken (Vor Ort vs. Vorab)' },
  { id: 'total', label: 'Kachel: Gesamt (inkl. Vorab)' },
  { id: 'avgDaily', label: 'Kachel: Ø / Tag (vor Ort)' },
  { id: 'preTrip', label: 'Kachel: Vorab / Forecast' },
  { id: 'remainingDays', label: 'Kachel: Rest/Tag oder Tagesziel' }
];

const STATS_WIDGET_DEFS = [
  { id: 'highlights', label: 'Highlights (Teuerster Tag, Top-Eintrag)' },
  { id: 'budgetGauge', label: 'Budget-Status & Hochrechnung' },
  { id: 'categories', label: 'Ausgaben nach Kategorie (Donut + Liste)' },
  { id: 'burnDown', label: 'Budget-Verlauf (Burn-Down-Kurve)' },
  { id: 'dailyTrend', label: 'Tagesverlauf (vor Ort)' },
  { id: 'monthlyTrend', label: 'Monatsverlauf (Vor Ort & Vorab)' },
  { id: 'weekday', label: 'Wochentags-Analyse (Mo–So)' },
  { id: 'countries', label: 'Statistik pro Land' },
  { id: 'currencies', label: 'Währungen & Beträge' },
  { id: 'topKeywords', label: 'Top Schlagworte (z. B. Bier, Bubble Tea)' },
  { id: 'topExpenses', label: 'Top 5 Einzelausgaben' },
  { id: 'frequentItems', label: 'Häufigste Einträge (z. B. Mixue)' },
  { id: 'preTripBreakdown', label: 'Vorab / Forecast-Aufschlüsselung' },
  { id: 'payments', label: 'Zahlungsmittel' },
  { id: 'members', label: 'Einträge nach Person' }
];

let toastTimer = null;
function showToast(msg, ms = 2800) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
}

// Helper: Modal header with back arrow (←) top-left + close button
function modalHeaderHtml(title) {
  return `
    <div class="modal-head">
      <div class="modal-head-left">
        <button type="button" class="modal-back" data-close-modal aria-label="Zurück" title="Zurück">←</button>
        <h2>${escapeHtml(title)}</h2>
      </div>
      <button type="button" class="modal-close" data-close-modal aria-label="Schließen">×</button>
    </div>
  `;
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
document.getElementById('globalSearchBtn').addEventListener('click', () => openGlobalSearchModal());
document.getElementById('tripSwitcherBtn').addEventListener('click', () => switchTab('trips'));
document.getElementById('fabAdd').addEventListener('click', () => {
  const trip = getActiveTrip();
  if (!trip) openTripModal();
  else openExpenseModal();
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
  modalSheet.querySelectorAll('[data-close-modal]').forEach(btn => {
    btn.addEventListener('click', closeModal);
  });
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

// Helper: Render single expense row button
function renderExpenseRowHtml(e, catMap, { showDate = false } = {}) {
  const cat = catMap.get(e.categoryId) || { name: 'Andere Ausgaben', icon: '📦' };
  const curInfo = getCurrencyInfo(e.currency);
  const showOrig = e.currency && e.currency !== 'EUR';
  const flag = e.countryCode ? countryCodeToFlag(e.countryCode) : '';
  const splitLabel = e.spreadGroupId
    ? `Tag ${e.spreadDayIndex || 1}/${e.spreadDays || 1}`
    : (e.spreadDays > 1 ? `${e.spreadDays} Tage` : '');
  return `
    <button type="button" class="expense-item ${e.isPreTrip ? 'pre-trip' : ''}" data-edit-exp="${escapeHtml(e.id)}">
      <div class="exp-icon">${escapeHtml(cat.icon)}</div>
      <div class="exp-body">
        <div class="exp-title">${escapeHtml(e.title)}</div>
        <div class="exp-meta">
          ${showDate ? `<span>${escapeHtml(formatDateDE(e.date, { short: true }))} ·</span>` : ''}
          <span>${escapeHtml(cat.name)}</span>
          ${flag ? `<span>${flag}</span>` : ''}
          ${e.paymentMethod ? `<span>· ${escapeHtml(e.paymentMethod)}</span>` : ''}
          ${e.isPreTrip ? `<span class="tag tag-pre">Vorab</span>` : ''}
          ${splitLabel ? `<span class="tag tag-spread">${escapeHtml(splitLabel)}</span>` : ''}
          ${e.recurringId ? `<span class="tag tag-rec">↻</span>` : ''}
          ${e._offlinePending ? `<span class="tag tag-offline">⏳ Offline</span>` : ''}
        </div>
      </div>
      <div class="exp-amounts">
        <div class="exp-eur">${escapeHtml(formatMoney(e.amountEur, 'EUR'))}</div>
        ${showOrig ? `<div class="exp-orig">${escapeHtml(formatMoney(e.amount, e.currency))} ${curInfo.flag}</div>` : ''}
      </div>
    </button>
  `;
}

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
  const pending = state.pendingQueueCount || 0;
  if (state.isSyncing) {
    syncBtn.classList.add('syncing');
    syncLabel.textContent = pending > 0 ? `Sync (${pending})…` : 'Sync…';
  } else if (!state.isOnline) {
    syncBtn.classList.add('offline');
    syncLabel.textContent = pending > 0
      ? `Offline · ${pending} offen`
      : (timeStr ? `Offline · ${timeStr}` : 'Offline');
  } else if (pending > 0 || state.hasPendingWrites) {
    syncBtn.classList.add('pending');
    syncLabel.textContent = pending > 0 ? `Lokal (${pending})` : 'Lokal…';
  } else {
    syncLabel.textContent = timeStr ? `Sync ${timeStr}` : 'Sync';
  }
}

// ---------- Global Search Modal ----------
function openGlobalSearchModal() {
  const trip = getActiveTrip();
  if (!trip) {
    showToast('Bitte zuerst eine Reise auswählen.');
    return;
  }
  const catMap = new Map((trip.categories || []).map(c => [c.id, c]));

  openModal(`
    ${modalHeaderHtml('Alle Einträge durchsuchen')}
    <div class="field">
      <input id="globalSearchInput" type="search" class="search-input" placeholder="Titel, Kategorie, Land, Währung, Notiz…" autocomplete="off" autofocus />
    </div>
    <div id="globalSearchSummary" class="search-summary"></div>
    <div id="globalSearchResults" class="list-stack" style="max-height:55dvh;overflow-y:auto;"></div>
  `);

  const input = modalSheet.querySelector('#globalSearchInput');
  const summary = modalSheet.querySelector('#globalSearchSummary');
  const resultsBox = modalSheet.querySelector('#globalSearchResults');

  const runSearch = () => {
    const q = input.value.trim().toLowerCase();
    const matches = state.expenses.filter(e => {
      if (!q) return true;
      const cat = catMap.get(e.categoryId);
      const hay = `${e.title} ${cat?.name || ''} ${e.countryName || ''} ${e.countryCode || ''} ${e.paymentMethod || ''} ${e.note || ''} ${e.currency || ''} ${e.date || ''}`.toLowerCase();
      return hay.includes(q);
    });
    const sumEur = matches.reduce((s, e) => s + (Number(e.amountEur) || 0), 0);
    summary.innerHTML = `<span>${matches.length} ${matches.length === 1 ? 'Treffer' : 'Treffer'}</span><strong>Summe: ${escapeHtml(formatMoney(sumEur, 'EUR'))}</strong>`;
    resultsBox.innerHTML = matches.length
      ? matches.slice(0, 80).map(e => renderExpenseRowHtml(e, catMap, { showDate: true })).join('')
      : `<div class="empty-state" style="padding:20px;">Keine passenden Einträge gefunden.</div>`;
    resultsBox.querySelectorAll('[data-edit-exp]').forEach(btn => {
      btn.addEventListener('click', () => {
        const exp = state.expenses.find(x => x.id === btn.dataset.editExp);
        if (exp) openExpenseModal(exp);
      });
    });
  };

  input.addEventListener('input', runSearch);
  runSearch();
  setTimeout(() => input.focus(), 80);
}

// ---------- Hero Customize Modal ----------
function openHeroCustomizeModal() {
  const current = new Set(state.prefs.heroWidgets || []);
  const rows = HERO_WIDGET_DEFS.map(w => `
    <label class="toggle-row" style="cursor:pointer;">
      <span style="font-size:14px;">${escapeHtml(w.label)}</span>
      <input type="checkbox" data-hero-w="${escapeHtml(w.id)}" ${current.has(w.id) ? 'checked' : ''} />
    </label>
  `).join('');

  openModal(`
    ${modalHeaderHtml('Übersicht anpassen')}
    <p style="margin:0 0 12px;font-size:13px;color:var(--text-secondary);">Wähle aus, welche Kennzahlen und Ladebalken oben auf der Startseite angezeigt werden sollen.</p>
    <div id="heroWidgetsForm">${rows}</div>
    <button type="button" id="saveHeroWidgetsBtn" class="btn btn-primary btn-block" style="margin-top:8px;">Auswahl speichern</button>
  `);

  modalSheet.querySelector('#saveHeroWidgetsBtn').addEventListener('click', () => {
    const selected = [...modalSheet.querySelectorAll('[data-hero-w]:checked')].map(el => el.dataset.heroW);
    updatePrefs({ heroWidgets: selected });
    closeModal();
    showToast('Übersicht angepasst');
    renderOverview();
  });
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
  const w = new Set(state.prefs.heroWidgets || ['today', 'surplus', 'dailyRestVsOrig', 'budgetBar', 'total', 'avgDaily', 'preTrip']);

  const isOver = stats.budgetEur > 0 && stats.remainingBudgetEur < 0;
  const pctOn = stats.budgetEur > 0 ? Math.min(100, (stats.onTripEur / stats.budgetEur) * 100) : 0;
  const pctPre = stats.budgetEur > 0 ? Math.min(100 - pctOn, (stats.preTripEur / stats.budgetEur) * 100) : 0;
  const pctOver = isOver ? Math.min(100, (Math.abs(stats.remainingBudgetEur) / stats.budgetEur) * 100) : 0;

  const badgeHtml = stats.budgetEur > 0
    ? (isOver
        ? `<span class="hero-badge over">▲ ${escapeHtml(formatMoney(Math.abs(stats.remainingBudgetEur), 'EUR', 0))} über Budget</span>`
        : `<span class="hero-badge ok">✓ ${Math.max(0, Math.round((stats.remainingBudgetEur / stats.budgetEur) * 100))}% Budget frei</span>`)
    : `<span class="hero-badge neutral">Kein Budget</span>`;

  // Prominentes Überschuss / Unterdeckung-Panel (mit zentrierter 0€-Waage!)
  let surplusPanelHtml = '';
  if (w.has('surplus') && stats.budgetEur > 0) {
    const isActiveTrip = stats.elapsedDays > 0;
    const val = isActiveTrip ? stats.surplusToDateEur : stats.remainingBudgetEur;
    const isPos = val >= 0;
    const refScale = isActiveTrip
      ? Math.max(stats.plannedBudgetToDateEur, stats.dailyBudgetTargetEur * 5, Math.abs(val), 1)
      : Math.max(stats.budgetEur, Math.abs(val), 1);
    const barHalfPct = Math.min(50, Math.max(3, (Math.abs(val) / refScale) * 50));
    const titleLabel = isActiveTrip
      ? (isPos ? 'Überschuss bis heute' : 'Unterdeckung bis heute')
      : (isPos ? 'Budget-Überschuss (Forecast)' : 'Budget-Unterdeckung (Forecast)');
    const subLeft = isActiveTrip
      ? `Soll bis Tag ${stats.elapsedDays}: <strong>${escapeHtml(formatMoney(stats.plannedBudgetToDateEur, 'EUR', 0))}</strong> · Ist vor Ort: <strong>${escapeHtml(formatMoney(stats.onTripUpToTodayEur, 'EUR', 0))}</strong>`
      : `Gesamtbudget: <strong>${escapeHtml(formatMoney(stats.budgetEur, 'EUR', 0))}</strong> · Verplant: <strong>${escapeHtml(formatMoney(stats.totalEur, 'EUR', 0))}</strong>`;
    const subRight = isActiveTrip
      ? `Gesamt frei: <strong class="${isOver ? 'c-red' : 'c-green'}">${escapeHtml(formatMoney(stats.remainingBudgetEur, 'EUR', 0))}</strong>`
      : (stats.dailyBudgetTargetEur > 0 ? `Ø Tagesbudget: <strong>${escapeHtml(formatMoney(stats.dailyBudgetTargetEur, 'EUR'))}/T</strong>` : '');

    surplusPanelHtml = `
      <div class="surplus-panel ${isPos ? 'pos' : 'neg'}">
        <div class="surplus-top">
          <div>
            <div class="surplus-kicker">${isPos ? '🟢' : '🔴'} ${titleLabel}</div>
            <div class="surplus-val ${isPos ? 'c-green' : 'c-red'}">${isPos ? '+' : ''}${escapeHtml(formatMoney(val, 'EUR'))}</div>
          </div>
          <div class="surplus-pill ${isPos ? 'pos' : 'neg'}">
            ${isPos ? 'Im Plan' : 'Über Plan'}
          </div>
        </div>
        <div class="surplus-scale" aria-hidden="true">
          <div class="surplus-center-line"></div>
          ${isPos
            ? `<div class="surplus-fill pos" style="left:50%;width:${barHalfPct}%"></div>`
            : `<div class="surplus-fill neg" style="right:50%;width:${barHalfPct}%"></div>`
          }
        </div>
        <div class="surplus-sub">
          <span>${subLeft}</span>
          ${subRight ? `<span>${subRight}</span>` : ''}
        </div>
      </div>
    `;
  }

  // Tagesbudget Rest vs. Original Ladebalken
  let dailyMeterHtml = '';
  if (w.has('dailyRestVsOrig') && stats.dailyBudgetTargetEur > 0) {
    const origDaily = stats.dailyBudgetTargetEur;
    const restToday = origDaily - stats.todayEur;
    const overToday = restToday < 0;
    const pctToday = Math.min(100, (stats.todayEur / origDaily) * 100);
    dailyMeterHtml = `
      <div class="daily-meter">
        <div class="daily-meter-top">
          <span>Tagesbudget heute: <strong>${escapeHtml(formatMoney(stats.todayEur, 'EUR'))}</strong> / ${escapeHtml(formatMoney(origDaily, 'EUR'))}</span>
          <strong class="${overToday ? 'c-red' : 'c-green'}">${overToday ? `${escapeHtml(formatMoney(restToday, 'EUR'))}` : `+${escapeHtml(formatMoney(restToday, 'EUR'))} frei`}</strong>
        </div>
        <div class="daily-meter-track">
          <div class="daily-meter-fill ${overToday ? 'over' : 'under'}" style="width:${pctToday}%"></div>
        </div>
      </div>
    `;
  }

  // Mini KPI tiles
  const miniTiles = [];
  if (w.has('total')) {
    miniTiles.push(`<div class="kpi-mini"><div class="kpi-mini-label">Gesamt (inkl. Vorab)</div><div class="kpi-mini-val c-sky">${escapeHtml(formatMoney(stats.totalEur, 'EUR', 0))}</div></div>`);
  }
  if (w.has('avgDaily')) {
    miniTiles.push(`<div class="kpi-mini"><div class="kpi-mini-label">Ø / Tag (vor Ort)</div><div class="kpi-mini-val c-sand">${escapeHtml(formatMoney(stats.avgDailyOnTripEur, 'EUR'))}</div></div>`);
  }
  if (w.has('preTrip')) {
    miniTiles.push(`<div class="kpi-mini"><div class="kpi-mini-label">Vorab / Forecast</div><div class="kpi-mini-val c-purple">${escapeHtml(formatMoney(stats.preTripEur, 'EUR', 0))}</div></div>`);
  }
  if (w.has('remainingDays')) {
    miniTiles.push(`<div class="kpi-mini"><div class="kpi-mini-label">${stats.remainingDays !== null && stats.budgetEur > 0 ? `Rest/Tag (${stats.remainingDays} T.)` : 'Tagesziel'}</div><div class="kpi-mini-val ${stats.remainingDailyAllowanceEur < 0 ? 'c-red' : 'c-green'}">${
      stats.remainingDays !== null && stats.budgetEur > 0
        ? escapeHtml(formatMoney(stats.remainingDailyAllowanceEur, 'EUR'))
        : stats.dailyBudgetTargetEur > 0
          ? escapeHtml(formatMoney(stats.dailyBudgetTargetEur, 'EUR'))
          : '—'
    }</div></div>`);
  }

  // Chronologische Länder-Timeline mit Flaggen
  let countryTimelineHtml = '';
  if (w.has('countryTimeline')) {
    const cMap = new Map();
    for (const e of state.expenses) {
      if (!e.countryCode) continue;
      const code = e.countryCode.toUpperCase();
      if (!cMap.has(code)) {
        cMap.set(code, {
          code,
          name: e.countryName || getCountryName(code),
          flag: countryCodeToFlag(code),
          firstDate: e.date || '9999-12-31',
          totalEur: 0,
          count: 0
        });
      }
      const item = cMap.get(code);
      if (e.date && e.date < item.firstDate) item.firstDate = e.date;
      item.totalEur += Number(e.amountEur) || 0;
      item.count += 1;
    }
    const timeline = [...cMap.values()].sort((a, b) => a.firstDate.localeCompare(b.firstDate));
    if (timeline.length) {
      countryTimelineHtml = `
        <div class="country-timeline" aria-label="Länder-Timeline">
          ${timeline.map((c, idx) => `
            <button type="button" class="country-pill ${ui.countryFilter === c.code ? 'active' : ''}" data-country-filter="${escapeHtml(c.code)}">
              <span class="country-pill-flag">${c.flag}</span>
              <span class="country-pill-name">${escapeHtml(c.name)}</span>
              <span class="country-pill-sum">${escapeHtml(formatMoney(c.totalEur, 'EUR', 0))}</span>
            </button>${idx < timeline.length - 1 ? '<span class="timeline-arrow">→</span>' : ''}
          `).join('')}
        </div>
      `;
    }
  }

  // Reise-Notizen Card
  let tripNotesHtml = '';
  if (w.has('tripNotes')) {
    const hasNotes = Boolean((trip.description || '').trim());
    tripNotesHtml = `
      <div class="trip-notes-card">
        <div class="trip-notes-head">
          <span>📝 Reise-Notizen</span>
          <button type="button" id="editTripNotesBtn" class="hero-customize-btn">${hasNotes ? '✏️ Bearbeiten' : '＋ Notiz'}</button>
        </div>
        ${hasNotes
          ? `<div class="trip-notes-body">${escapeHtml(trip.description).replace(/\n/g, '<br>')}</div>`
          : `<div class="trip-notes-empty">Noch keine Notizen – z. B. Route, Buchungsnummern oder Budget-Ziele festhalten.</div>`
        }
      </div>
    `;
  }

  // Filter expenses
  const today = todayISO();
  const q = ui.search.trim().toLowerCase();
  const filtered = state.expenses.filter(e => {
    if (ui.filter === 'today') {
      if (e.date !== today || e.isPreTrip) return false;
    } else if (ui.filter === 'ontrip' && e.isPreTrip) {
      return false;
    } else if (ui.filter === 'pretrip' && !e.isPreTrip) {
      return false;
    }
    if (ui.countryFilter && (e.countryCode || '').toUpperCase() !== ui.countryFilter) {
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
        const rows = items.map(e => renderExpenseRowHtml(e, catMap)).join('');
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
        <div>${ui.search || ui.filter !== 'all' || ui.countryFilter ? 'Keine passenden Einträge gefunden.' : 'Noch keine Ausgaben erfasst.'}</div>
        <div style="margin-top:10px;"><button type="button" class="btn btn-primary btn-sm" data-action="new-expense">＋ Erste Ausgabe eintragen</button></div>
      </div>`;

  el.innerHTML = `
    <div class="card hero">
      <div class="hero-top">
        <div>
          ${w.has('today')
            ? `<div class="hero-label">Heute ausgegeben (vor Ort)</div><div class="hero-today">${escapeHtml(formatMoney(stats.todayEur, 'EUR'))}</div>`
            : `<div class="hero-label">Reise-Übersicht</div><div class="hero-today" style="font-size:24px;">${escapeHtml(trip.name)}</div>`
          }
        </div>
        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px;">
          ${badgeHtml}
          <button type="button" id="customizeHeroBtn" class="hero-customize-btn">⚙️ Anpassen</button>
        </div>
      </div>

      ${surplusPanelHtml}
      ${dailyMeterHtml}

      ${w.has('budgetBar') && stats.budgetEur > 0 ? `
      <div class="budget-bar-wrap">
        <div class="budget-track">
          <div class="budget-seg-on" style="width:${pctOn}%"></div>
          <div class="budget-seg-pre" style="width:${pctPre}%"></div>
          ${isOver ? `<div class="budget-seg-over" style="width:${Math.min(10, pctOver)}%"></div>` : ''}
        </div>
        <div class="budget-legend">
          <span><span class="dot" style="background:var(--accent-sky)"></span>Vor Ort: ${escapeHtml(formatMoney(stats.onTripEur, 'EUR', 0))}</span>
          <span><span class="dot" style="background:var(--accent-purple)"></span>Vorab: ${escapeHtml(formatMoney(stats.preTripEur, 'EUR', 0))}</span>
          <span>Budget: ${escapeHtml(formatMoney(stats.budgetEur, 'EUR', 0))}</span>
        </div>
      </div>` : ''}

      ${miniTiles.length ? `<div class="kpi-mini-grid">${miniTiles.join('')}</div>` : ''}
    </div>

    ${countryTimelineHtml}
    ${tripNotesHtml}

    <div class="toolbar">
      <div class="chip-row">
        <button type="button" class="chip ${ui.filter === 'all' ? 'active' : ''}" data-filter="all">Alle (${state.expenses.length})</button>
        <button type="button" class="chip ${ui.filter === 'today' ? 'active' : ''}" data-filter="today">Heute</button>
        <button type="button" class="chip ${ui.filter === 'ontrip' ? 'active' : ''}" data-filter="ontrip">Vor Ort</button>
        <button type="button" class="chip forecast ${ui.filter === 'pretrip' ? 'active' : ''}" data-filter="pretrip">Vorab / Forecast</button>
        ${ui.countryFilter ? `<button type="button" class="chip active" id="clearCountryFilterBtn">${countryCodeToFlag(ui.countryFilter)} ${escapeHtml(getCountryName(ui.countryFilter))} ×</button>` : ''}
      </div>
      <input id="searchExpensesInput" type="search" class="search-input" placeholder="Schnellsuche nach Titel, Kategorie, Land, Notiz…" value="${escapeHtml(ui.search)}" />
    </div>

    ${listHtml}
  `;

  bindCommonActions(el);
  el.querySelector('#customizeHeroBtn')?.addEventListener('click', openHeroCustomizeModal);
  el.querySelector('#editTripNotesBtn')?.addEventListener('click', () => openTripNotesModal(trip));
  el.querySelectorAll('[data-country-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      const code = btn.dataset.countryFilter;
      ui.countryFilter = ui.countryFilter === code ? '' : code;
      renderOverview();
    });
  });
  el.querySelector('#clearCountryFilterBtn')?.addEventListener('click', () => {
    ui.countryFilter = '';
    renderOverview();
  });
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

function openTripNotesModal(trip) {
  openModal(`
    ${modalHeaderHtml('Reise-Notizen')}
    <form id="tripNotesForm">
      <div class="field">
        <label for="tripNotesTextarea">Notizen zu „${escapeHtml(trip.name)}“</label>
        <textarea id="tripNotesTextarea" rows="6" maxlength="500" placeholder="Route, Hotels, Flüge, wichtige Hinweise…">${escapeHtml(trip.description || '')}</textarea>
      </div>
      <button type="submit" id="saveNotesBtn" class="btn btn-primary btn-block">Notizen speichern</button>
    </form>
  `);
  let isSaving = false;
  modalSheet.querySelector('#tripNotesForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSaving) return;
    isSaving = true;
    const btn = modalSheet.querySelector('#saveNotesBtn');
    btn.disabled = true;
    btn.textContent = 'Speichert…';
    try {
      const description = modalSheet.querySelector('#tripNotesTextarea').value.trim().slice(0, 500);
      const res = await updateTrip(trip.id, { description });
      closeModal();
      showToast(res?.queuedOffline ? 'Notiz offline gespeichert' : 'Reise-Notizen gespeichert');
    } catch {
      showToast('Fehler beim Speichern');
      isSaving = false;
      btn.disabled = false;
      btn.textContent = 'Notizen speichern';
    }
  });
}

// ---------- View 2: Interactive Statistics ----------
function filterExpensesByTimeframe(expenses, tf) {
  const today = todayISO();
  if (tf === 'month') {
    const ym = today.slice(0, 7);
    return expenses.filter(e => (e.date || '').startsWith(ym));
  }
  if (tf === 'week7') {
    const start = addDaysISO(today, -6);
    return expenses.filter(e => (e.date || '') >= start && (e.date || '') <= today);
  }
  if (tf === 'ontrip') return expenses.filter(e => !e.isPreTrip);
  if (tf === 'pretrip') return expenses.filter(e => e.isPreTrip);
  return expenses;
}

function openStatsCustomizeModal() {
  const current = new Set(state.prefs.statsWidgets || []);
  const rows = STATS_WIDGET_DEFS.map(w => `
    <label class="toggle-row" style="cursor:pointer;">
      <span style="font-size:14px;">${escapeHtml(w.label)}</span>
      <input type="checkbox" data-stats-w="${escapeHtml(w.id)}" ${current.has(w.id) ? 'checked' : ''} />
    </label>
  `).join('');

  openModal(`
    ${modalHeaderHtml('Statistiken anpassen')}
    <p style="margin:0 0 12px;font-size:13px;color:var(--text-secondary);">Wähle aus, welche Statistiken angezeigt werden. Diese Auswahl gilt auch für den <strong>Export als PDF</strong> – der <strong>Export als CSV</strong> enthält immer alle verfügbaren Daten.</p>
    <div style="display:flex;gap:8px;margin-bottom:10px;">
      <button type="button" id="statsSelectAllBtn" class="btn btn-secondary btn-sm" style="flex:1;">Alle an</button>
      <button type="button" id="statsSelectNoneBtn" class="btn btn-secondary btn-sm" style="flex:1;">Alle aus</button>
    </div>
    <div id="statsWidgetsForm">${rows}</div>
    <button type="button" id="saveStatsWidgetsBtn" class="btn btn-primary btn-block" style="margin-top:8px;">Auswahl speichern</button>
  `);

  modalSheet.querySelector('#statsSelectAllBtn').addEventListener('click', () => {
    modalSheet.querySelectorAll('[data-stats-w]').forEach(el => { el.checked = true; });
  });
  modalSheet.querySelector('#statsSelectNoneBtn').addEventListener('click', () => {
    modalSheet.querySelectorAll('[data-stats-w]').forEach(el => { el.checked = false; });
  });
  modalSheet.querySelector('#saveStatsWidgetsBtn').addEventListener('click', () => {
    const selected = [...modalSheet.querySelectorAll('[data-stats-w]:checked')].map(el => el.dataset.statsW);
    updatePrefs({ statsWidgets: selected });
    closeModal();
    showToast('Statistik-Ansicht gespeichert');
    renderStats();
  });
}

function renderStats() {
  const el = document.getElementById('view-stats');
  const trip = getActiveTrip();
  if (!trip) {
    el.innerHTML = renderNoTripCard();
    bindCommonActions(el);
    return;
  }

  const enabledList = state.prefs.statsWidgets || [];
  const w = new Set(enabledList);
  const scopedExpenses = filterExpensesByTimeframe(state.expenses, ui.statsTimeframe);
  const catMap = new Map((trip.categories || []).map(c => [c.id, c]));
  const stats = computeTripStats(trip, scopedExpenses);

  const donutSvg = renderDonutSvg(stats.categories, stats.totalEur);
  const trendSvg = renderDailyTrendSvg(stats.dailySeries, stats.dailyBudgetTargetEur);
  const burnDownSvg = renderBurnDownSvg(stats.dailySeries, stats.availableForDailyBudgetEur, stats.totalTripDays);
  const monthlySvg = renderMonthlyTrendSvg(stats.months);
  const weekdaySvg = renderWeekdaySvg(scopedExpenses);

  const maxCountry = stats.countries[0]?.totalEur || 1;
  const maxCat = stats.categories[0]?.totalEur || 1;
  const maxPay = stats.payments[0]?.totalEur || 1;
  const maxCur = stats.currencies[0]?.totalEur || 1;
  const maxPreCat = stats.preTripCategories[0]?.totalEur || 1;
  const maxMember = stats.members[0]?.totalEur || 1;

  // Drill-down: Kategorie
  let catDrillHtml = '';
  if (ui.selectedStatCat) {
    const cat = stats.categories.find(c => c.id === ui.selectedStatCat);
    const items = scopedExpenses.filter(e => (e.categoryId || 'andere') === ui.selectedStatCat).slice(0, 15);
    if (cat && items.length) {
      catDrillHtml = `<div class="drilldown-box">
        <div class="drilldown-head"><span>${escapeHtml(cat.icon)} ${escapeHtml(cat.name)} (${items.length})</span><button type="button" class="btn btn-secondary btn-sm" id="closeCatDrill">Schließen</button></div>
        ${items.map(e => renderExpenseRowHtml(e, catMap, { showDate: true })).join('')}
      </div>`;
    }
  }

  // Drill-down: Land
  let countryDrillHtml = '';
  if (ui.selectedStatCountry) {
    const country = stats.countries.find(c => c.code === ui.selectedStatCountry);
    const items = scopedExpenses.filter(e => (e.countryCode || 'XX').toUpperCase() === ui.selectedStatCountry).slice(0, 15);
    if (country && items.length) {
      countryDrillHtml = `<div class="drilldown-box">
        <div class="drilldown-head"><span>${escapeHtml(country.flag)} ${escapeHtml(country.name)} (${items.length})</span><button type="button" class="btn btn-secondary btn-sm" id="closeCountryDrill">Schließen</button></div>
        ${items.map(e => renderExpenseRowHtml(e, catMap, { showDate: true })).join('')}
      </div>`;
    }
  }

  // Drill-down: Tag
  let dayDrillHtml = '';
  if (ui.selectedStatDay) {
    const items = scopedExpenses.filter(e => e.date === ui.selectedStatDay && !e.isPreTrip);
    const sum = items.reduce((s, e) => s + (Number(e.amountEur) || 0), 0);
    dayDrillHtml = `<div class="drilldown-box">
      <div class="drilldown-head"><span>${escapeHtml(formatDateDE(ui.selectedStatDay, { withWeekday: true }))} · ${escapeHtml(formatMoney(sum, 'EUR'))}</span><button type="button" class="btn btn-secondary btn-sm" id="closeDayDrill">Schließen</button></div>
      ${items.length ? items.map(e => renderExpenseRowHtml(e, catMap)).join('') : '<div style="font-size:12px;color:var(--text-muted);">Keine Einzeleinträge an diesem Tag.</div>'}
    </div>`;
  }

  const top5 = [...scopedExpenses].sort((a, b) => (Number(b.amountEur) || 0) - (Number(a.amountEur) || 0)).slice(0, 5);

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

  const countryRows = stats.countries.map(c => {
    const isActive = ui.selectedStatCountry === c.code;
    return `
      <div class="stat-row ${isActive ? 'active' : ''}" data-stat-country="${escapeHtml(c.code)}">
        <div class="stat-row-top">
          <div class="stat-row-name"><span>${escapeHtml(c.flag)} ${escapeHtml(c.name)} ${c.days > 0 ? `<small style="color:var(--text-muted)">(${c.days} T.)</small>` : ''}</span></div>
          <div class="stat-row-val">${escapeHtml(formatMoney(c.totalEur, 'EUR', 0))}${c.avgPerDay > 0 ? ` <small>· Ø ${escapeHtml(formatMoney(c.avgPerDay, 'EUR', 0))}/T</small>` : ''}</div>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:${(c.totalEur / maxCountry) * 100}%;background:linear-gradient(90deg,#38bdf8,#34d399)"></div></div>
      </div>
    `;
  }).join('') || '<div class="chart-empty">Noch keine Länderdaten.</div>';

  const payRows = stats.payments.map(p => `
    <div class="stat-row">
      <div class="stat-row-top">
        <div class="stat-row-name"><span>💳 ${escapeHtml(p.name)}</span></div>
        <div class="stat-row-val">${escapeHtml(formatMoney(p.totalEur, 'EUR', 0))}</div>
      </div>
      <div class="bar-track"><div class="bar-fill" style="width:${(p.totalEur / maxPay) * 100}%;background:#eae0d0"></div></div>
    </div>
  `).join('') || '<div class="chart-empty">Keine Daten.</div>';

  const curRows = stats.currencies.map(c => {
    const info = getCurrencyInfo(c.code);
    return `<div class="stat-row">
      <div class="stat-row-top">
        <div class="stat-row-name"><span>${info.flag} ${escapeHtml(c.code)} <small style="color:var(--text-muted)">(${c.count}×)</small></span></div>
        <div class="stat-row-val">${escapeHtml(formatMoney(c.totalEur, 'EUR', 0))}${c.code !== 'EUR' ? ` <small>· ${escapeHtml(formatMoney(c.totalOrig, c.code, 0))}</small>` : ''}</div>
      </div>
      <div class="bar-track"><div class="bar-fill" style="width:${(c.totalEur / maxCur) * 100}%;background:#38bdf8"></div></div>
    </div>`;
  }).join('') || '<div class="chart-empty">Keine Währungsdaten.</div>';

  const preTripRows = stats.preTripCategories.map(c => `
    <div class="stat-row">
      <div class="stat-row-top">
        <div class="stat-row-name"><span>${escapeHtml(c.icon)} ${escapeHtml(c.name)} <small style="color:var(--text-muted)">(${c.count}×)</small></span></div>
        <div class="stat-row-val">${escapeHtml(formatMoney(c.totalEur, 'EUR', 0))}</div>
      </div>
      <div class="bar-track"><div class="bar-fill" style="width:${(c.totalEur / maxPreCat) * 100}%;background:#c084fc"></div></div>
    </div>
  `).join('') || '<div class="chart-empty">Keine Vorab / Forecast-Einträge.</div>';

  const memberRows = stats.members.map(m => `
    <div class="stat-row">
      <div class="stat-row-top">
        <div class="stat-row-name"><span>👤 ${escapeHtml(m.name)} <small style="color:var(--text-muted)">(${m.count}×)</small></span></div>
        <div class="stat-row-val">${escapeHtml(formatMoney(m.totalEur, 'EUR', 0))}</div>
      </div>
      <div class="bar-track"><div class="bar-fill" style="width:${(m.totalEur / maxMember) * 100}%;background:#34d399"></div></div>
    </div>
  `).join('') || '<div class="chart-empty">Keine Daten.</div>';

  const freqRows = stats.frequentItems.map(it => `
    <div class="stat-row">
      <div class="stat-row-top">
        <div class="stat-row-name"><span>${escapeHtml(it.title)}</span></div>
        <div class="stat-row-val">${it.count}× <small>· ${escapeHtml(formatMoney(it.totalEur, 'EUR', 0))} (Ø ${escapeHtml(formatMoney(it.totalEur / it.count, 'EUR'))})</small></div>
      </div>
    </div>
  `).join('') || '<div class="chart-empty">Noch keine Einträge.</div>';

  const cards = [];

  if (w.has('highlights')) {
    cards.push(`<div class="card">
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
    </div>`);
  }

  if (w.has('budgetGauge')) {
    const pctUsed = stats.budgetEur > 0 ? Math.min(100, (stats.totalEur / stats.budgetEur) * 100) : 0;
    const isOver = stats.budgetEur > 0 && stats.remainingBudgetEur < 0;
    cards.push(`<div class="card">
      <div class="card-header">
        <h2 class="card-title">Budget-Status &amp; Hochrechnung</h2>
        <span class="card-sub">${stats.budgetEur > 0 ? `${pctUsed.toFixed(0)}% verbraucht` : 'Kein Budget gesetzt'}</span>
      </div>
      <div class="hl-grid">
        <div class="hl-tile">
          <div class="hl-label">Verbleibend</div>
          <div class="hl-val ${isOver ? 'c-red' : 'c-green'}">${stats.budgetEur > 0 ? escapeHtml(formatMoney(stats.remainingBudgetEur, 'EUR', 0)) : '—'}</div>
          <div class="hl-sub">${stats.budgetEur > 0 ? `von ${escapeHtml(formatMoney(stats.budgetEur, 'EUR', 0))}` : ''}</div>
        </div>
        <div class="hl-tile">
          <div class="hl-label">Hochrechnung (Gesamt)</div>
          <div class="hl-val c-sand">${escapeHtml(formatMoney(stats.projectedTotalEur, 'EUR', 0))}</div>
          <div class="hl-sub">bei ${escapeHtml(formatMoney(stats.avgDailyOnTripEur, 'EUR'))}/Tag</div>
        </div>
        <div class="hl-tile">
          <div class="hl-label">Tagesbudget-Ziel</div>
          <div class="hl-val c-sky">${stats.dailyBudgetTargetEur > 0 ? escapeHtml(formatMoney(stats.dailyBudgetTargetEur, 'EUR')) : '—'}</div>
          <div class="hl-sub">${stats.remainingDays !== null ? `${stats.remainingDays} Tage übrig` : `${stats.elapsedDays} Tage vergangen`}</div>
        </div>
      </div>
      ${stats.budgetEur > 0 ? `<div class="daily-meter" style="margin-top:12px;">
        <div class="daily-meter-track"><div class="daily-meter-fill ${isOver ? 'over' : 'under'}" style="width:${pctUsed}%"></div></div>
      </div>` : ''}
    </div>`);
  }

  if (w.has('categories')) {
    cards.push(`<div class="card">
      <div class="card-header">
        <h2 class="card-title">Ausgaben nach Kategorie</h2>
        <span class="card-sub">Antippen für Einzeleinträge</span>
      </div>
      <div class="donut-wrap">
        <div id="donutBox">${donutSvg}</div>
        <div class="cat-legend">${catRows}</div>
      </div>
      ${catDrillHtml}
    </div>`);
  }

  if (w.has('burnDown')) {
    cards.push(`<div class="card">
      <div class="card-header">
        <h2 class="card-title">Budget-Verlauf (Burn-Down)</h2>
        <span class="card-sub">Kumuliert vs. Planlinie</span>
      </div>
      <div class="trend-scroll">${burnDownSvg}</div>
    </div>`);
  }

  if (w.has('dailyTrend')) {
    cards.push(`<div class="card">
      <div class="card-header">
        <h2 class="card-title">Tagesverlauf (vor Ort)</h2>
        <span class="card-sub">Balken antippen für Tagesliste</span>
      </div>
      <div class="trend-scroll">${trendSvg}</div>
      ${dayDrillHtml}
    </div>`);
  }

  if (w.has('monthlyTrend')) {
    cards.push(`<div class="card">
      <div class="card-header">
        <h2 class="card-title">Monatsverlauf</h2>
        <span class="card-sub">Blau: vor Ort · Lila: vorab</span>
      </div>
      <div class="trend-scroll">${monthlySvg}</div>
    </div>`);
  }

  if (w.has('weekday')) {
    cards.push(`<div class="card">
      <div class="card-header">
        <h2 class="card-title">Wochentags-Analyse</h2>
        <span class="card-sub">Wann gebt ihr am meisten aus?</span>
      </div>
      <div class="trend-scroll">${weekdaySvg}</div>
    </div>`);
  }

  if (w.has('countries')) {
    cards.push(`<div class="card">
      <div class="card-header">
        <h2 class="card-title">Statistik pro Land</h2>
        <span class="card-sub">Antippen für Einträge (${stats.countries.length})</span>
      </div>
      <div class="cat-legend">${countryRows}</div>
      ${countryDrillHtml}
    </div>`);
  }

  if (w.has('currencies')) {
    cards.push(`<div class="card">
      <div class="card-header">
        <h2 class="card-title">Währungen &amp; Beträge</h2>
        <span class="card-sub">${stats.currencies.length} Währungen</span>
      </div>
      <div class="cat-legend">${curRows}</div>
    </div>`);
  }

  if (w.has('topExpenses')) {
    cards.push(`<div class="card">
      <div class="card-header">
        <h2 class="card-title">Top 5 Einzelausgaben</h2>
      </div>
      <div class="list-stack">
        ${top5.length ? top5.map(e => renderExpenseRowHtml(e, catMap, { showDate: true })).join('') : '<div class="chart-empty">Keine Daten.</div>'}
      </div>
    </div>`);
  }

  if (w.has('frequentItems')) {
    cards.push(`<div class="card">
      <div class="card-header">
        <h2 class="card-title">Häufigste Einträge</h2>
        <span class="card-sub">Nach Anzahl &amp; Ø-Preis</span>
      </div>
      <div class="cat-legend">${freqRows}</div>
    </div>`);
  }

  if (w.has('preTripBreakdown')) {
    cards.push(`<div class="card">
      <div class="card-header">
        <h2 class="card-title">Vorab / Forecast-Aufschlüsselung</h2>
        <span class="card-sub">${escapeHtml(formatMoney(stats.preTripEur, 'EUR', 0))} gesamt</span>
      </div>
      <div class="cat-legend">${preTripRows}</div>
    </div>`);
  }

  if (w.has('payments')) {
    cards.push(`<div class="card">
      <div class="card-header">
        <h2 class="card-title">Zahlungsmittel</h2>
      </div>
      <div class="cat-legend">${payRows}</div>
    </div>`);
  }

  if (w.has('topKeywords')) {
    const kws = stats.topKeywords || [];
    const maxKwCount = kws[0]?.count || 1;
    let kwDrillHtml = '';
    if (ui.selectedStatKeyword) {
      const selectedKw = kws.find(k => k.key === ui.selectedStatKeyword);
      if (selectedKw) {
        const idSet = new Set(selectedKw.expenseIds);
        const items = scopedExpenses.filter(e => idSet.has(e.id)).slice(0, 15);
        kwDrillHtml = `<div class="drilldown-box">
          <div class="drilldown-head"><span>#${escapeHtml(selectedKw.keyword)} (${selectedKw.count}× · ${escapeHtml(formatMoney(selectedKw.totalEur, 'EUR'))})</span><button type="button" class="btn btn-secondary btn-sm" id="closeKwDrill">Schließen</button></div>
          ${items.map(e => renderExpenseRowHtml(e, catMap, { showDate: true })).join('')}
        </div>`;
      }
    }
    const kwChips = kws.map(k => {
      const ratio = k.count / maxKwCount;
      const isHot = ratio >= 0.65;
      const isActive = ui.selectedStatKeyword === k.key;
      return `<button type="button" class="kw-tag ${isHot ? 'hot' : ''} ${isActive ? 'active' : ''}" data-stat-kw="${escapeHtml(k.key)}">
        <span>${escapeHtml(k.keyword)}</span>
        <span class="kw-count">${k.count}×</span>
        <small>${escapeHtml(formatMoney(k.totalEur, 'EUR', 0))}</small>
      </button>`;
    }).join('');
    cards.push(`<div class="card">
      <div class="card-header">
        <h2 class="card-title">Top Schlagworte</h2>
        <span class="card-sub">Antippen für Einträge</span>
      </div>
      ${kws.length ? `<div class="kw-cloud">${kwChips}</div>` : '<div class="chart-empty">Noch keine Schlagworte erkannt.</div>'}
      ${kwDrillHtml}
    </div>`);
  }

  if (w.has('members')) {
    cards.push(`<div class="card">
      <div class="card-header">
        <h2 class="card-title">Einträge nach Person</h2>
        <span class="card-sub">Reine Übersicht</span>
      </div>
      <div class="cat-legend">${memberRows}</div>
    </div>`);
  }

  el.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
      <div class="chip-row" style="flex:1;min-width:0;">
        <button type="button" class="chip ${ui.statsTimeframe === 'all' ? 'active' : ''}" data-stf="all">Gesamt</button>
        <button type="button" class="chip ${ui.statsTimeframe === 'month' ? 'active' : ''}" data-stf="month">Dieser Monat</button>
        <button type="button" class="chip ${ui.statsTimeframe === 'week7' ? 'active' : ''}" data-stf="week7">Letzte 7 Tage</button>
        <button type="button" class="chip ${ui.statsTimeframe === 'ontrip' ? 'active' : ''}" data-stf="ontrip">Vor Ort</button>
        <button type="button" class="chip forecast ${ui.statsTimeframe === 'pretrip' ? 'active' : ''}" data-stf="pretrip">Vorab</button>
      </div>
      <button type="button" id="customizeStatsBtn" class="hero-customize-btn" style="flex-shrink:0;" title="Statistiken anpassen">⚙️ Anpassen</button>
    </div>

    ${cards.length ? cards.join('\n') : `<div class="card empty-state"><div class="empty-icon">📊</div><div>Keine Statistiken ausgewählt.</div><button type="button" class="btn btn-primary btn-sm" id="customizeStatsEmptyBtn" style="margin-top:10px;">⚙️ Statistiken auswählen</button></div>`}

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Export</h2>
        <span class="card-sub">PDF, CSV &amp; Google Drive</span>
      </div>
      <div class="stats-actions" style="margin-top:0;">
        <button type="button" class="btn btn-primary" id="exportPdfBtn">📄 Export als PDF</button>
        <button type="button" class="btn btn-secondary" id="exportCsvBtn">📥 Export als CSV</button>
      </div>
      ${renderDriveExportCardHtml()}
    </div>
  `;

  el.querySelector('#customizeStatsBtn')?.addEventListener('click', openStatsCustomizeModal);
  el.querySelector('#customizeStatsEmptyBtn')?.addEventListener('click', openStatsCustomizeModal);

  el.querySelectorAll('[data-stat-kw]').forEach(btn => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.statKw;
      ui.selectedStatKeyword = ui.selectedStatKeyword === k ? null : k;
      renderStats();
    });
  });
  el.querySelector('#closeKwDrill')?.addEventListener('click', () => { ui.selectedStatKeyword = null; renderStats(); });

  el.querySelectorAll('[data-stf]').forEach(btn => {
    btn.addEventListener('click', () => {
      ui.statsTimeframe = btn.dataset.stf;
      ui.selectedStatCat = null;
      ui.selectedStatCountry = null;
      ui.selectedStatDay = null;
      ui.selectedStatKeyword = null;
      renderStats();
    });
  });

  // PDF nutzt exakt die gewählten Statistik-Kacheln & Zeitraum
  el.querySelector('#exportPdfBtn').addEventListener('click', () => exportInfographicPdf(trip, scopedExpenses, enabledList));

  // CSV enthält IMMER absolut alle verfügbaren Daten dieser Reise!
  el.querySelector('#exportCsvBtn').addEventListener('click', () => {
    const csv = buildTripCsv(trip, state.expenses);
    const slug = (trip.name || 'reise').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadCsv(`worldbereiser-${slug}-${todayISO()}.csv`, csv);
    showToast(`CSV heruntergeladen (${state.expenses.length} Einträge)`);
  });

  bindDriveExportCardEvents(el);

  // Interaktives Kategorie-Drill-Down
  el.querySelectorAll('.donut-seg, [data-stat-cat]').forEach(node => {
    node.addEventListener('click', () => {
      const catId = node.dataset.catId || node.dataset.statCat;
      ui.selectedStatCat = ui.selectedStatCat === catId ? null : catId;
      renderStats();
    });
  });
  el.querySelector('#closeCatDrill')?.addEventListener('click', () => { ui.selectedStatCat = null; renderStats(); });

  // Interaktives Länder-Drill-Down
  el.querySelectorAll('[data-stat-country]').forEach(row => {
    row.addEventListener('click', () => {
      const code = row.dataset.statCountry;
      ui.selectedStatCountry = ui.selectedStatCountry === code ? null : code;
      renderStats();
    });
  });
  el.querySelector('#closeCountryDrill')?.addEventListener('click', () => { ui.selectedStatCountry = null; renderStats(); });

  // Interaktiver Klick auf Tagesbalken
  el.querySelectorAll('[data-trend-date]').forEach(bar => {
    bar.addEventListener('click', () => {
      const d = bar.dataset.trendDate;
      ui.selectedStatDay = ui.selectedStatDay === d ? null : d;
      renderStats();
    });
  });
  el.querySelector('#closeDayDrill')?.addEventListener('click', () => { ui.selectedStatDay = null; renderStats(); });

  // Klickbare Einträge in Drill-Down & Top 5
  el.querySelectorAll('[data-edit-exp]').forEach(btn => {
    btn.addEventListener('click', () => {
      const exp = state.expenses.find(x => x.id === btn.dataset.editExp);
      if (exp) openExpenseModal(exp);
    });
  });
}

// ---------- View 3: Trips & Recurring (OHNE Teilen/Beitreten – jetzt in Mehr!) ----------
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
  if (active) {
    el.querySelector('#newRecurringBtn')?.addEventListener('click', () => openRecurringModal(active));
    el.querySelectorAll('[data-gen-rec]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const rule = state.recurring.find(x => x.id === btn.dataset.genRec);
        if (!rule) return;
        btn.disabled = true;
        try {
          const count = await materializeRecurringRule(active.id, rule, 'all');
          showToast(count > 0 ? `${count} Termine erzeugt` : 'Alle Termine bereits vorhanden');
        } finally {
          btn.disabled = false;
        }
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

// ---------- View 4: Settings / Mehr (inkl. Reise teilen & beitreten!) ----------
function renderSettings() {
  const el = document.getElementById('view-settings');
  const trip = getActiveTrip();
  const user = state.user;

  const categoriesHtml = trip ? (trip.categories || []).map(c => `
    <button type="button" class="cat-manage-chip" data-edit-cat="${escapeHtml(c.id)}" title="Antippen zum Bearbeiten">
      <span class="cat-chip-dot" style="background:${c.color || '#38bdf8'}"></span>
      <span class="cat-chip-icon">${escapeHtml(c.icon)}</span>
      <span>${escapeHtml(c.name)}</span>
    </button>
  `).join('') : '';

  const pmList = trip ? (trip.paymentMethods || []) : [];
  const pmHtml = pmList.map((pm, idx) => `
    <div class="pm-manage-row" draggable="true" data-pm-idx="${idx}">
      <span class="pm-drag-handle" title="Ziehen zum Sortieren">☰</span>
      <span class="pm-label">${escapeHtml(pm)}</span>
      <div class="pm-actions">
        <button type="button" class="pm-move-btn" data-pm-move="${idx}" data-pm-dir="-1" ${idx === 0 ? 'disabled' : ''} aria-label="Nach oben" title="Nach oben">↑</button>
        <button type="button" class="pm-move-btn" data-pm-move="${idx}" data-pm-dir="1" ${idx === pmList.length - 1 ? 'disabled' : ''} aria-label="Nach unten" title="Nach unten">↓</button>
        <button type="button" class="btn btn-danger btn-sm" data-del-pm="${escapeHtml(pm)}" aria-label="Löschen" title="Löschen">✕</button>
      </div>
    </div>
  `).join('');

  const inviteSection = trip ? `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Reise teilen (${escapeHtml(trip.name)})</h2>
      </div>
      <p style="margin:0 0 10px;font-size:13px;color:var(--text-secondary);">Teile den Code oder Link mit Svenja oder anderen Mitreisenden, damit ihr gemeinsam in Echtzeit buchen könnt.</p>
      <div class="invite-box">
        <div>
          <div style="font-size:11px;color:var(--text-muted);text-transform:uppercase;">Einladungscode</div>
          <div class="invite-code">${escapeHtml(trip.inviteCode || '—')}</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary btn-sm" id="copyInviteLinkBtn">Link kopieren</button>
          <button type="button" class="btn btn-secondary btn-sm" id="shareInviteBtn">Teilen</button>
          ${trip.ownerId === state.user?.uid ? `<button type="button" class="btn btn-secondary btn-sm" id="regenInviteBtn">Neu</button>` : ''}
        </div>
      </div>
    </div>
  ` : '';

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

    ${trip ? `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Kategorien verwalten</h2>
          <div class="card-sub">Chip antippen zum Umbenennen oder Icon ändern</div>
        </div>
      </div>
      <div class="cat-chip-wrap" style="margin-bottom:12px;">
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
        <div>
          <h2 class="card-title">Zahlungsmittel</h2>
          <div class="card-sub">Reihenfolge per ↑ / ↓ oder Ziehen anpassen</div>
        </div>
      </div>
      <div id="pmListStack" class="list-stack" style="margin-bottom:12px;">
        ${pmHtml || '<div style="font-size:13px;color:var(--text-muted);">Keine Zahlungsmittel angelegt.</div>'}
      </div>
      <form id="addPmForm" style="display:flex;gap:8px;">
        <input id="newPmInput" type="text" class="search-input" placeholder="Neues Zahlungsmittel (z. B. Wise)" required />
        <button type="submit" class="btn btn-secondary btn-sm">＋</button>
      </form>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Export, Google Drive &amp; Import</h2>
      </div>
      <p style="margin:0 0 12px;font-size:13px;color:var(--text-secondary);">Exportiere alle Daten im klaren UTF-8 ISO-Format (ideal für Gemini &amp; Excel), richte einen automatischen Google-Drive-Export ein oder importiere eine <strong>WOrLdBEReiser-</strong> bzw. <strong>TravelSpend-CSV</strong>.</p>
      <div style="display:flex;flex-wrap:wrap;gap:10px;">
        <button type="button" class="btn btn-primary btn-sm" id="settingsCsvExportBtn">📥 Export als CSV</button>
        <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
          📤 CSV / TravelSpend Import
          <input type="file" id="csvImportInput" accept=".csv,text/csv" class="hidden" />
        </label>
      </div>
      ${renderDriveExportCardHtml()}
    </div>
    ` : ''}

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Sync &amp; Offline-Status</h2>
      </div>
      <div style="font-size:13px;color:var(--text-secondary);margin-bottom:10px;">
        Status: <strong>${state.isOnline ? 'Online' : 'Offline'}</strong> · Letzter Sync: <strong>${state.lastSyncAt ? formatTimeDE(state.lastSyncAt) + ' Uhr' : 'noch nie'}</strong>
        ${state.pendingQueueCount > 0 ? `<br><span style="color:var(--accent-amber);">⏳ ${state.pendingQueueCount} lokale Änderung(en) warten auf Sync</span>` : ''}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;">
        <button type="button" class="btn btn-secondary btn-sm" id="settingsSyncBtn">↻ Jetzt synchronisieren</button>
        <button type="button" class="btn btn-secondary btn-sm" id="resetCacheBtn">🧹 Offline-Cache reparieren</button>
      </div>
    </div>
  `;

  el.querySelector('#logoutBtn').addEventListener('click', () => logout());
  el.querySelector('#settingsSyncBtn').addEventListener('click', () => manualSync());
  el.querySelector('#resetCacheBtn').addEventListener('click', async () => {
    if (!confirm('Lokalen Offline-Cache zurücksetzen und neu laden? (Cloud-Daten bleiben vollständig erhalten.)')) return;
    await resetOfflineCache();
  });

  el.querySelector('#joinTripForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = el.querySelector('#joinCodeInput').value.trim();
    if (!code) return;
    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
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
    } finally {
      btn.disabled = false;
    }
  });

  if (!trip) return;

  const shareUrl = `${window.location.origin}/?join=${trip.inviteCode}`;
  el.querySelector('#copyInviteLinkBtn')?.addEventListener('click', async () => {
    await navigator.clipboard?.writeText(shareUrl).catch(() => {});
    showToast('Einladungslink kopiert!');
  });
  el.querySelector('#shareInviteBtn')?.addEventListener('click', async () => {
    if (navigator.share) {
      await navigator.share({ title: `Reise „${trip.name}“`, text: `Tritt unserer Reise „${trip.name}“ in WOrLdBEReiser Ausgaben bei! Code: ${trip.inviteCode}`, url: shareUrl }).catch(() => {});
    } else {
      await navigator.clipboard?.writeText(shareUrl).catch(() => {});
      showToast('Einladungslink kopiert!');
    }
  });
  el.querySelector('#regenInviteBtn')?.addEventListener('click', async () => {
    if (!confirm('Neuen Einladungscode generieren? Der alte Link wird ungültig.')) return;
    await regenerateInviteCode(trip);
    showToast('Neuer Code erstellt');
  });

  // Edit category via clickable chip modal
  el.querySelectorAll('[data-edit-cat]').forEach(btn => {
    btn.addEventListener('click', () => {
      const cat = (trip.categories || []).find(c => c.id === btn.dataset.editCat);
      if (cat) openCategoryEditModal(trip, cat);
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

  // Payment methods (Reihenfolge per ↑/↓ & Drag-and-Drop + Löschen/Hinzufügen)
  const movePaymentMethod = async (fromIdx, toIdx) => {
    const list = [...(trip.paymentMethods || [])];
    if (fromIdx < 0 || toIdx < 0 || fromIdx >= list.length || toIdx >= list.length || fromIdx === toIdx) return;
    const [item] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, item);
    await updateTrip(trip.id, { paymentMethods: list });
  };

  el.querySelectorAll('[data-pm-move]').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.pmMove);
      const dir = Number(btn.dataset.pmDir);
      movePaymentMethod(idx, idx + dir);
    });
  });

  let dragFromIdx = null;
  el.querySelectorAll('.pm-manage-row').forEach(row => {
    row.addEventListener('dragstart', (e) => {
      dragFromIdx = Number(row.dataset.pmIdx);
      row.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
    });
    row.addEventListener('dragend', () => {
      dragFromIdx = null;
      row.classList.remove('dragging');
      el.querySelectorAll('.pm-manage-row.drag-over').forEach(r => r.classList.remove('drag-over'));
    });
    row.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      row.classList.add('drag-over');
    });
    row.addEventListener('dragleave', () => row.classList.remove('drag-over'));
    row.addEventListener('drop', (e) => {
      e.preventDefault();
      row.classList.remove('drag-over');
      const toIdx = Number(row.dataset.pmIdx);
      if (dragFromIdx !== null && dragFromIdx !== toIdx) {
        movePaymentMethod(dragFromIdx, toIdx);
      }
    });
  });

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

  bindDriveExportCardEvents(el);
}

function bindCommonActions(root) {
  root.querySelectorAll('[data-action="new-trip"]').forEach(b => b.addEventListener('click', () => openTripModal()));
  root.querySelectorAll('[data-action="new-expense"]').forEach(b => b.addEventListener('click', () => openExpenseModal()));
  root.querySelectorAll('[data-action="join-trip-prompt"]').forEach(b => b.addEventListener('click', () => switchTab('settings')));
}

// ---------- Category Edit Modal ----------
function openCategoryEditModal(trip, cat) {
  let chosenEmoji = cat.icon || '📦';
  let chosenColor = cat.color || '#38bdf8';
  const palette = ['#38bdf8', '#34d399', '#4ade80', '#22d3ee', '#60a5fa', '#818cf8', '#c084fc', '#e879f9', '#f472b6', '#f87171', '#fb923c', '#f59e0b', '#fbbf24', '#94a3b8'];

  openModal(`
    ${modalHeaderHtml('Kategorie bearbeiten')}
    <form id="editCatForm">
      <div class="field">
        <label for="editCatName">Name</label>
        <div style="display:flex;gap:8px;align-items:center;">
          <span id="editCatPreviewIcon" class="cat-emoji-btn" style="display:flex;align-items:center;justify-content:center;">${escapeHtml(chosenEmoji)}</span>
          <input id="editCatName" type="text" required maxlength="40" value="${escapeHtml(cat.name)}" style="flex:1;" />
        </div>
      </div>

      <div class="field">
        <label>Farbe</label>
        <div class="color-dot-row">
          ${palette.map(col => `<button type="button" class="color-dot-btn ${col === chosenColor ? 'selected' : ''}" data-pick-col="${col}" style="background:${col}" aria-label="${col}"></button>`).join('')}
        </div>
      </div>

      <div class="field">
        <label>System-Emoji wählen</label>
        <div class="emoji-grid" style="max-height:170px;overflow-y:auto;">
          ${EMOJI_PICKER_LIST.map(em => `<button type="button" class="emoji-btn ${em === chosenEmoji ? 'selected' : ''}" data-pick-em="${em}">${em}</button>`).join('')}
        </div>
      </div>

      <div class="field">
        <label for="editCatCustomEmoji">Oder eigenes Emoji eingeben</label>
        <input id="editCatCustomEmoji" type="text" maxlength="4" placeholder="z. B. 🧋" />
      </div>

      <div style="display:flex;gap:8px;margin-top:8px;">
        ${!cat.isDefault ? `<button type="button" id="deleteCatModalBtn" class="btn btn-danger btn-sm">Löschen</button>` : ''}
        <button type="submit" class="btn btn-primary" style="flex:1;">Speichern</button>
      </div>
    </form>
  `);

  const previewEl = modalSheet.querySelector('#editCatPreviewIcon');
  const customInput = modalSheet.querySelector('#editCatCustomEmoji');

  modalSheet.querySelectorAll('[data-pick-col]').forEach(btn => {
    btn.addEventListener('click', () => {
      chosenColor = btn.dataset.pickCol;
      modalSheet.querySelectorAll('[data-pick-col]').forEach(b => b.classList.toggle('selected', b.dataset.pickCol === chosenColor));
    });
  });

  modalSheet.querySelectorAll('[data-pick-em]').forEach(btn => {
    btn.addEventListener('click', () => {
      chosenEmoji = btn.dataset.pickEm;
      previewEl.textContent = chosenEmoji;
      customInput.value = '';
      modalSheet.querySelectorAll('[data-pick-em]').forEach(b => b.classList.toggle('selected', b.dataset.pickEm === chosenEmoji));
    });
  });

  customInput.addEventListener('input', () => {
    const val = customInput.value.trim();
    if (val) {
      chosenEmoji = val;
      previewEl.textContent = chosenEmoji;
    }
  });

  modalSheet.querySelector('#deleteCatModalBtn')?.addEventListener('click', async () => {
    if (!confirm(`Kategorie „${cat.name}“ wirklich löschen?`)) return;
    const updated = (trip.categories || []).filter(c => c.id !== cat.id);
    await updateTrip(trip.id, { categories: updated });
    closeModal();
    showToast('Kategorie gelöscht');
  });

  modalSheet.querySelector('#editCatForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const newName = modalSheet.querySelector('#editCatName').value.trim();
    if (!newName) return;
    const updated = (trip.categories || []).map(c =>
      c.id === cat.id ? { ...c, name: newName, icon: chosenEmoji, color: chosenColor } : c
    );
    await updateTrip(trip.id, { categories: updated });
    closeModal();
    showToast('Kategorie gespeichert');
  });
}

// ---------- Emoji Picker Modal ----------
function openEmojiPickerModal(onPick) {
  const buttons = EMOJI_PICKER_LIST.map(em => `<button type="button" class="emoji-btn" data-em="${em}">${em}</button>`).join('');
  openModal(`
    ${modalHeaderHtml('Icon auswählen')}
    <div class="emoji-grid">${buttons}</div>
    <div class="field" style="margin-top:14px;">
      <label for="customEmojiInput">Oder eigenes Emoji einfügen</label>
      <div style="display:flex;gap:8px;">
        <input id="customEmojiInput" type="text" maxlength="4" placeholder="z. B. 🧋" />
        <button type="button" class="btn btn-primary btn-sm" id="useCustomEmojiBtn">OK</button>
      </div>
    </div>
  `);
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
async function openExpenseModal(existing = null, template = null) {
  const trip = getActiveTrip();
  if (!trip) return;

  const isEdit = Boolean(existing);
  const src = existing || template;
  const groupInfo = existing?.spreadGroupId ? getSpreadGroupRange(existing.spreadGroupId) : null;
  const isSpread = Boolean(groupInfo && groupInfo.count > 1);

  const categories = trip.categories || [];
  let selectedCat = src?.categoryId || categories[0]?.id || 'andere';
  let currentCurrency = src?.currency || state.prefs.lastCurrency || trip.defaultCurrency || 'EUR';
  let currentCountryCode = src?.countryCode || state.prefs.lastCountryCode || '';
  let currentDate = groupInfo ? groupInfo.startDate : (existing?.date || todayISO());
  let currentEndDate = groupInfo ? groupInfo.endDate : '';
  let spreadOpen = isSpread;
  const initialAmount = groupInfo ? groupInfo.totalAmount : (src ? src.amount : '');
  let currentRateToEur = src?.exchangeRateToEur || 1;
  let currentRateDate = existing?.rateDate || currentDate;
  let manualOverride = Boolean(existing?.rateManualOverride);

  const curOptions = CURRENCIES.map(c =>
    `<option value="${c.code}" ${c.code === currentCurrency ? 'selected' : ''}>${c.flag} ${c.code}</option>`
  ).join('');

  const pmOptions = `<option value="">Ohne Angabe</option>` +
    (trip.paymentMethods || []).map(pm => {
      const sel = (src ? (src.paymentMethod || '') : (state.prefs.lastPaymentMethod || '')) === pm;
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

  const spreadBanner = groupInfo ? `
    <div class="spread-banner">
      <strong>Haupteintrag: ${escapeHtml(formatMoney(groupInfo.totalEur, 'EUR'))}${currentCurrency !== 'EUR' ? ` (${escapeHtml(formatMoney(groupInfo.totalAmount, currentCurrency))})` : ''}</strong>
      <small>Verteilt auf ${groupInfo.count} Tage (${escapeHtml(formatDateDE(groupInfo.startDate, { short: true }))} – ${escapeHtml(formatDateDE(groupInfo.endDate, { short: true }))}) · Änderungen gelten für den gesamten Zeitraum.</small>
    </div>
  ` : '';

  openModal(`
    ${modalHeaderHtml(isEdit ? (groupInfo ? 'Haupteintrag bearbeiten' : 'Ausgabe bearbeiten') : (template ? 'Ausgabe duplizieren' : 'Neue Ausgabe'))}
    ${spreadBanner}
    <form id="expenseForm">
      <div class="row-amount">
        <div class="field">
          <label for="expAmount">${groupInfo ? 'Gesamtsumme' : 'Betrag'}</label>
          <input id="expAmount" type="number" step="0.01" min="0.01" required class="amount-big" placeholder="0,00" value="${initialAmount}" autofocus />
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
        <input id="expTitle" type="text" required maxlength="140" placeholder="z. B. Zwei Bubble Teas bei Mixue" autocomplete="off" value="${escapeHtml(src?.title || '')}" />
        <div id="autocompleteList" class="autocomplete-list hidden"></div>
      </div>

      <div class="field">
        <label>Kategorie</label>
        <div id="catPicker" class="cat-picker">${catGrid}</div>
      </div>

      <div class="date-split-row" style="margin-bottom:12px;">
        <div class="field" style="margin-bottom:0;">
          <label for="expDate">${spreadOpen ? 'Startdatum' : 'Datum'}</label>
          <input id="expDate" type="date" required value="${currentDate}" />
        </div>
        <button type="button" id="toggleSpreadBtn" class="btn-spread-toggle ${spreadOpen ? 'active' : ''}">
          📅 Auf Tage verteilen
        </button>
      </div>

      <div id="spreadRangeBox" class="spread-range-box ${spreadOpen ? '' : 'hidden'}">
        <div class="field" style="margin-bottom:8px;">
          <label for="expEndDate">Verteilen bis (inklusive)</label>
          <input id="expEndDate" type="date" value="${currentEndDate}" />
        </div>
        <div id="spreadHint" style="font-size:12px;color:var(--accent-sky);margin-bottom:8px;"></div>
      </div>

      <div class="toggle-row">
        <div>
          <div style="font-size:14px;font-weight:600;">Vorab / Forecast-Ausgabe</div>
          <div style="font-size:11px;color:var(--text-muted);">Zählt ins Gesamtbudget, aber nicht ins laufende Tagesbudget</div>
        </div>
        <input id="expPreTrip" type="checkbox" ${src?.isPreTrip ? 'checked' : ''} />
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
        <textarea id="expNote" maxlength="1000" placeholder="Details, Ort, Wechselkurs-Info…">${escapeHtml(src?.note || '')}</textarea>
      </div>

      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;">
        ${isEdit ? `<button type="button" id="deleteExpBtn" class="btn btn-danger btn-sm">${groupInfo ? `Alle ${groupInfo.count} Tage löschen` : 'Löschen'}</button>` : ''}
        ${isEdit ? `<button type="button" id="duplicateExpBtn" class="btn btn-secondary btn-sm">📋 Duplizieren</button>` : ''}
        <button type="submit" id="saveExpSubmitBtn" class="btn btn-primary" style="flex:1;">${isEdit ? 'Änderungen speichern' : 'Ausgabe speichern'}</button>
      </div>
    </form>
  `);

  const amountEl = modalSheet.querySelector('#expAmount');
  const currencyEl = modalSheet.querySelector('#expCurrency');
  const dateEl = modalSheet.querySelector('#expDate');
  const endDateEl = modalSheet.querySelector('#expEndDate');
  const spreadRangeBox = modalSheet.querySelector('#spreadRangeBox');
  const toggleSpreadBtn = modalSheet.querySelector('#toggleSpreadBtn');
  const spreadHint = modalSheet.querySelector('#spreadHint');
  const dateLabel = modalSheet.querySelector('label[for="expDate"]');
  const titleEl = modalSheet.querySelector('#expTitle');
  const acList = modalSheet.querySelector('#autocompleteList');
  const fxText = modalSheet.querySelector('#fxText');
  const fxOverrideRow = modalSheet.querySelector('#fxOverrideRow');
  const fxOverrideInput = modalSheet.querySelector('#expRateOverride');
  const countryEl = modalSheet.querySelector('#expCountry');

  const updateFxPreview = () => {
    const val = Number(amountEl.value) || 0;
    const eur = val * currentRateToEur;
    if (currencyEl.value === 'EUR') {
      fxText.textContent = 'Heimatwährung EUR (Kurs 1,00)';
    } else {
      const inv = currentRateToEur > 0 ? (1 / currentRateToEur) : 0;
      fxText.textContent = `≈ ${formatMoney(eur, 'EUR')} · 1 € = ${inv.toFixed(2)} ${currencyEl.value} (${formatDateDE(currentRateDate, { short: true })}${manualOverride ? ' · manuell' : ''})`;
    }
    if (spreadOpen) {
      const s = dateEl.value;
      const e = endDateEl.value;
      if (s && e && e > s && val > 0) {
        const dCount = daysBetweenInclusive(s, e);
        spreadHint.textContent = `→ ${dCount} Einträge in der Übersicht à ${formatMoney(eur / dCount, 'EUR')}/Tag`;
      } else if (s && e && e < s) {
        spreadHint.textContent = 'Bitte ein Enddatum ab dem Startdatum wählen.';
      } else {
        spreadHint.textContent = 'Wähle ein zweites Datum, um die Summe auf mehrere Tage aufzuteilen.';
      }
    } else {
      spreadHint.textContent = '';
    }
  };

  toggleSpreadBtn.addEventListener('click', () => {
    spreadOpen = !spreadOpen;
    toggleSpreadBtn.classList.toggle('active', spreadOpen);
    spreadRangeBox.classList.toggle('hidden', !spreadOpen);
    dateLabel.textContent = spreadOpen ? 'Startdatum' : 'Datum';
    if (spreadOpen && (!endDateEl.value || endDateEl.value <= dateEl.value)) {
      endDateEl.value = addDaysISO(dateEl.value || todayISO(), 1);
    }
    if (!spreadOpen) {
      endDateEl.value = '';
    }
    updateFxPreview();
  });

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
    if (isEdit && !force && cur === existing.currency && dt === currentDate) {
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
          if (!countryEl.value) countryEl.value = geo.countryCode;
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
  dateEl.addEventListener('change', () => {
    if (spreadOpen && endDateEl.value && endDateEl.value < dateEl.value) {
      endDateEl.value = dateEl.value;
    }
    manualOverride = false;
    refreshRate(true);
    updateFxPreview();
  });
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

  if (isEdit) {
    modalSheet.querySelector('#duplicateExpBtn')?.addEventListener('click', () => {
      const tpl = {
        title: titleEl.value.trim(),
        amount: Number(amountEl.value) || initialAmount,
        currency: currencyEl.value,
        exchangeRateToEur: currentRateToEur,
        categoryId: selectedCat,
        countryCode: countryEl.value,
        paymentMethod: modalSheet.querySelector('#expPayment').value,
        isPreTrip: modalSheet.querySelector('#expPreTrip').checked,
        note: modalSheet.querySelector('#expNote').value.trim()
      };
      openExpenseModal(null, tpl);
    });
    modalSheet.querySelector('#deleteExpBtn').addEventListener('click', async () => {
      if (groupInfo) {
        if (!confirm(`Gesamten Haupteintrag (alle ${groupInfo.count} Tageseinträge) löschen?`)) return;
        const { count, queuedOffline } = await deleteSpreadGroup(trip.id, groupInfo.spreadGroupId);
        closeModal();
        showToast(queuedOffline ? `${count} Einträge offline gelöscht (Sync folgt)` : `${count} Tageseinträge gelöscht`);
      } else {
        if (!confirm('Diesen Eintrag wirklich löschen?')) return;
        const res = await deleteExpense(trip.id, existing.id);
        closeModal();
        showToast(res?.queuedOffline ? 'Offline gelöscht (Sync folgt)' : 'Ausgabe gelöscht');
      }
    });
  }

  // Save with double-submit guard
  let isSubmitting = false;
  modalSheet.querySelector('#expenseForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    const amount = Number(amountEl.value);
    if (!(amount > 0)) return;
    isSubmitting = true;
    const submitBtn = modalSheet.querySelector('#saveExpSubmitBtn');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Speichert…';
    try {
      const cCode = countryEl.value;
      const dateVal = dateEl.value || todayISO();
      const endDateVal = spreadOpen && endDateEl.value && endDateEl.value >= dateVal ? endDateEl.value : dateVal;
      const res = await saveExpense(trip.id, {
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
      const offlineSuffix = res.queuedOffline ? ' (offline – Sync folgt)' : '';
      showToast(
        (res.createdCount > 1 ? `Auf ${res.createdCount} Tage verteilt` : (isEdit ? 'Ausgabe aktualisiert' : 'Ausgabe gespeichert')) + offlineSuffix
      );
    } catch (err) {
      console.error('Save expense failed:', err);
      const detail = err?.code || err?.message || 'Unbekannter Fehler';
      showToast(`Fehler beim Speichern: ${detail}`, 5000);
      isSubmitting = false;
      submitBtn.disabled = false;
      submitBtn.textContent = isEdit ? 'Änderungen speichern' : 'Ausgabe speichern';
    }
  });
}

// ---------- Trip Create/Edit Modal ----------
function openTripModal(existing = null) {
  const isEdit = Boolean(existing);
  openModal(`
    ${modalHeaderHtml(isEdit ? 'Reise bearbeiten' : 'Neue Reise anlegen')}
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
      <button type="submit" id="saveTripSubmitBtn" class="btn btn-primary btn-block">${isEdit ? 'Speichern' : 'Reise erstellen'}</button>
    </form>
  `);
  let isSubmitting = false;
  modalSheet.querySelector('#tripForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    isSubmitting = true;
    const submitBtn = modalSheet.querySelector('#saveTripSubmitBtn');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Speichert…';
    try {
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
    } catch (err) {
      showToast('Fehler beim Speichern');
      isSubmitting = false;
      submitBtn.disabled = false;
      submitBtn.textContent = isEdit ? 'Speichern' : 'Reise erstellen';
    }
  });
}

// ---------- Recurring Expense Modal (Double-Submit Guard!) ----------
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
    ${modalHeaderHtml('Wiederkehrende Ausgabe')}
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
      <button type="submit" id="saveRecSubmitBtn" class="btn btn-primary btn-block">Regel speichern</button>
    </form>
  `);
  let isSubmitting = false;
  modalSheet.querySelector('#recForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    isSubmitting = true;
    const submitBtn = modalSheet.querySelector('#saveRecSubmitBtn');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Wird angelegt…';
    try {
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
      showToast(res.duplicateSkipped ? 'Wird bereits angelegt…' : `Regel gespeichert (${res.generatedCount} Einträge erzeugt)`);
    } catch (err) {
      console.error(err);
      showToast('Fehler beim Anlegen der Regel');
      isSubmitting = false;
      submitBtn.disabled = false;
      submitBtn.textContent = 'Regel speichern';
    }
  });
}

// ---------- Google Drive Auto-Export UI, Modal & Automatik ----------
let _driveAutoTimer = null;

function renderDriveExportCardHtml() {
  const cfg = getDriveBackupConfig();
  const freq = getFrequencyInfo(cfg.frequency);
  const due = isDriveBackupDue(cfg);
  const running = ui.driveExportRunning;

  if (!cfg.enabled) {
    return `
      <div class="drive-export-box">
        <div class="drive-export-head">
          <div class="drive-export-title">☁️ Automatischer Google Drive Export</div>
          <span class="drive-status-pill off">Nicht aktiv</span>
        </div>
        <p style="margin:0 0 10px;font-size:12.5px;color:var(--text-secondary);line-height:1.45;">
          Einmal einrichten (<strong>1× täglich</strong>, <strong>wöchentlich</strong> oder <strong>monatlich</strong>) und alle Reisedaten automatisch als CSV in einen Ordner deiner Wahl auf Google Drive sichern.
        </p>
        ${cfg.lastExportAt ? `<div style="font-size:11.5px;color:var(--text-muted);margin-bottom:10px;">Letzter Drive-Export: ${escapeHtml(formatDriveDateTimeDE(cfg.lastExportAt))}</div>` : ''}
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <button type="button" class="btn btn-primary btn-sm" data-drive-setup>☁️ Google Drive einrichten</button>
          ${cfg.lastFolderUrl ? `<a class="btn btn-secondary btn-sm" href="${escapeHtml(cfg.lastFolderUrl)}" target="_blank" rel="noopener noreferrer">📂 Ordner öffnen</a>` : ''}
        </div>
      </div>
    `;
  }

  const boxCls = due ? 'drive-export-box due' : 'drive-export-box active';
  const pillCls = due ? 'drive-status-pill due' : 'drive-status-pill ok';
  const pillText = running ? 'Exportiert…' : (due ? `Fällig · ${freq.short}` : `Aktiv · ${freq.short}`);
  const modeText = cfg.filenameMode === 'overwrite' ? 'Immer überschreiben' : 'Archiv mit Datum';

  return `
    <div class="${boxCls}">
      <div class="drive-export-head">
        <div class="drive-export-title">☁️ Google Drive Auto-Export</div>
        <span class="${pillCls}">${escapeHtml(pillText)}</span>
      </div>
      <div class="drive-meta-grid">
        <div class="drive-meta-item" style="grid-column:1 / -1;">
          <div class="drive-meta-label">Zielpfad in Google Drive</div>
          <div class="drive-meta-val" title="Meine Ablage / ${escapeHtml(cfg.folderPath)}">Meine Ablage / ${escapeHtml(cfg.folderPath)}</div>
        </div>
        <div class="drive-meta-item">
          <div class="drive-meta-label">Intervall &amp; Modus</div>
          <div class="drive-meta-val">${escapeHtml(freq.label)} · ${escapeHtml(modeText)}</div>
        </div>
        <div class="drive-meta-item">
          <div class="drive-meta-label">Nächster Export</div>
          <div class="drive-meta-val">${escapeHtml(formatNextDueDE(cfg))}</div>
        </div>
        <div class="drive-meta-item" style="grid-column:1 / -1;">
          <div class="drive-meta-label">Letzter Export${cfg.connectedEmail ? ` (${escapeHtml(cfg.connectedEmail)})` : ''}</div>
          <div class="drive-meta-val">
            ${escapeHtml(formatDriveDateTimeDE(cfg.lastExportAt))}
            ${cfg.lastFileUrl ? ` · <a href="${escapeHtml(cfg.lastFileUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(cfg.lastFileName || 'Datei öffnen')}</a>` : ''}
          </div>
        </div>
      </div>
      ${cfg.lastError ? `<div class="drive-error-note">⚠️ ${escapeHtml(cfg.lastError)}</div>` : ''}
      <div style="display:flex;flex-wrap:wrap;gap:8px;">
        <button type="button" class="btn btn-primary btn-sm" data-drive-run-now ${running ? 'disabled' : ''}>${running ? '⏳ Exportiert…' : '☁️ Jetzt auf Drive sichern'}</button>
        <button type="button" class="btn btn-secondary btn-sm" data-drive-setup>⚙️ Anpassen</button>
        ${cfg.lastFolderUrl ? `<a class="btn btn-secondary btn-sm" href="${escapeHtml(cfg.lastFolderUrl)}" target="_blank" rel="noopener noreferrer">📂 Ordner</a>` : ''}
      </div>
    </div>
  `;
}

function bindDriveExportCardEvents(root) {
  root.querySelectorAll('[data-drive-setup]').forEach(btn => {
    btn.addEventListener('click', () => openDriveBackupModal());
  });
  root.querySelectorAll('[data-drive-run-now]').forEach(btn => {
    btn.addEventListener('click', () => runDriveExportNow({ interactive: true }));
  });
}

function renderDriveDueBanner() {
  const banner = document.getElementById('driveDueBanner');
  if (!banner) return;
  const trip = getActiveTrip();
  const cfg = getDriveBackupConfig();
  const shouldShow = Boolean(
    state.user &&
    trip &&
    state.isOnline &&
    cfg.enabled &&
    isDriveBackupDue(cfg) &&
    !ui.driveBannerDismissed &&
    !ui.driveExportRunning
  );

  if (!shouldShow) {
    banner.classList.add('hidden');
    banner.innerHTML = '';
    return;
  }

  const freq = getFrequencyInfo(cfg.frequency);
  banner.classList.remove('hidden');
  banner.innerHTML = `
    <div class="drive-due-info">
      <strong>☁️ Google Drive Auto-Export fällig (${escapeHtml(freq.short)})</strong>
      <span>Ziel: Meine Ablage / ${escapeHtml(cfg.folderPath)}</span>
    </div>
    <div class="drive-due-actions">
      <button type="button" class="btn btn-primary btn-sm" id="driveBannerRunBtn">Jetzt sichern</button>
      <button type="button" class="icon-btn" id="driveBannerCloseBtn" aria-label="Schließen" title="Später">✕</button>
    </div>
  `;
  banner.querySelector('#driveBannerRunBtn')?.addEventListener('click', () => {
    runDriveExportNow({ interactive: true });
  });
  banner.querySelector('#driveBannerCloseBtn')?.addEventListener('click', () => {
    ui.driveBannerDismissed = true;
    renderDriveDueBanner();
  });
}

async function runDriveExportNow({ interactive = true, silent = false } = {}) {
  if (ui.driveExportRunning) return null;
  const trip = getActiveTrip();
  if (!trip) {
    if (!silent) showToast('Bitte zuerst eine Reise anlegen oder auswählen.');
    return null;
  }
  if (!navigator.onLine) {
    if (!silent) showToast('Offline – Google Drive Export startet, sobald du wieder online bist.');
    return null;
  }

  ui.driveExportRunning = true;
  renderDriveDueBanner();
  if (ui.tab === 'stats' || ui.tab === 'settings') renderCurrentView();

  try {
    let accessToken = getDriveSessionToken();
    if (!accessToken) {
      if (!interactive) return null;
      const authRes = await authorizeGoogleDrive({ pendingAction: 'export' });
      if (authRes?.redirecting) return null;
      accessToken = authRes?.accessToken;
    }

    let result;
    try {
      result = await performDriveBackup({ trip, expenses: state.expenses, accessToken });
    } catch (err) {
      if ((err?.code === 'DRIVE_AUTH_REQUIRED' || err?.code === 'DRIVE_FORBIDDEN') && interactive) {
        const retryAuth = await authorizeGoogleDrive({ pendingAction: 'export', forceConsent: true });
        if (retryAuth?.redirecting) return null;
        result = await performDriveBackup({ trip, expenses: state.expenses, accessToken: retryAuth.accessToken });
      } else {
        throw err;
      }
    }

    ui.driveBannerDismissed = false;
    if (!silent) {
      showToast(`☁️ Google Drive Export fertig (${result.count} Einträge → ${result.folderPath})`);
    }
    return result;
  } catch (err) {
    console.error('Google Drive Export Fehler:', err);
    if (!silent) {
      showToast(err?.message || 'Google Drive Export fehlgeschlagen');
    }
    return null;
  } finally {
    ui.driveExportRunning = false;
    renderDriveDueBanner();
    if (ui.tab === 'stats' || ui.tab === 'settings') renderCurrentView();
  }
}

function scheduleAutoDriveCheck() {
  if (_driveAutoTimer) clearTimeout(_driveAutoTimer);
  const trip = getActiveTrip();
  if (!state.user || !trip || !state.isOnline) {
    renderDriveDueBanner();
    return;
  }

  const delayMs = state.expenses.length > 0 ? 350 : 1400;
  _driveAutoTimer = setTimeout(async () => {
    const activeTrip = getActiveTrip();
    if (!state.user || !activeTrip || !navigator.onLine || ui.driveExportRunning) return;

    const pendingRedirect = consumePendingDriveRedirectAction();
    if (pendingRedirect && getDriveSessionToken()) {
      await runDriveExportNow({ interactive: false, silent: false });
      return;
    }

    const cfg = getDriveBackupConfig();
    if (!cfg.enabled || !isDriveBackupDue(cfg)) {
      renderDriveDueBanner();
      return;
    }

    // Wenn bereits ein gültiges Drive-Session-Token vorhanden ist -> komplett automatisch im Hintergrund!
    if (getDriveSessionToken()) {
      await runDriveExportNow({ interactive: false, silent: false });
    } else {
      // Ohne gültiges 1h-Browser-Token: dezenten 1-Tap-Banner anzeigen
      renderDriveDueBanner();
    }
  }, delayMs);
}

function openDriveBackupModal() {
  const trip = getActiveTrip();
  const cfg = getDriveBackupConfig();
  let selectedFreq = cfg.frequency || 'weekly';
  let selectedMode = cfg.filenameMode || 'dated';

  const freqButtonsHtml = DRIVE_FREQUENCIES.map(f => `
    <button type="button" class="drive-freq-btn ${f.id === selectedFreq ? 'active' : ''}" data-drive-freq="${f.id}">
      ${escapeHtml(f.label)}
      <small>${escapeHtml(f.hint)}</small>
    </button>
  `).join('');

  const samplePath = normalizeFolderPath(cfg.folderPath) || 'WOrLdBEReiser/Ausgaben';
  const sampleFile = buildDriveFilename(trip || { name: 'Reise' }, selectedMode, todayISO());

  openModal(`
    ${modalHeaderHtml('Google Drive Auto-Export')}
    <form id="driveBackupForm">
      <div class="toggle-row">
        <div>
          <div style="font-size:14px;font-weight:700;">Automatischen Export aktivieren</div>
          <div style="font-size:11.5px;color:var(--text-muted);">Exportiert alle Einträge der aktiven Reise im gewählten Intervall</div>
        </div>
        <input id="driveEnabledToggle" type="checkbox" ${cfg.enabled || !cfg.lastExportAt ? 'checked' : ''} />
      </div>

      <div class="field">
        <label>Export-Intervall</label>
        <div class="drive-freq-grid">
          ${freqButtonsHtml}
        </div>
      </div>

      <div class="field">
        <label for="driveFolderPathInput">Zielpfad in deiner Google Drive</label>
        <input id="driveFolderPathInput" type="text" required maxlength="240" placeholder="z. B. WOrLdBEReiser/Ausgaben" value="${escapeHtml(samplePath)}" />
        <div id="drivePathPreview" class="drive-path-preview">📁 Meine Ablage / ${escapeHtml(samplePath)} / ${escapeHtml(sampleFile)}</div>
        <div class="drive-path-chips">
          <button type="button" class="drive-path-chip" data-path-preset="WOrLdBEReiser/Ausgaben">WOrLdBEReiser/Ausgaben</button>
          <button type="button" class="drive-path-chip" data-path-preset="Backups/WOrLdBEReiser">Backups/WOrLdBEReiser</button>
          ${trip?.name ? `<button type="button" class="drive-path-chip" data-path-preset="WOrLdBEReiser/${escapeHtml(trip.name.replace(/[\\/]+/g, ' ').trim())}">WOrLdBEReiser/${escapeHtml(trip.name.replace(/[\\/]+/g, ' ').trim())}</button>` : ''}
        </div>
      </div>

      <div class="field">
        <label for="driveFilenameMode">Dateiname / Versionierung</label>
        <select id="driveFilenameMode">
          <option value="dated" ${selectedMode === 'dated' ? 'selected' : ''}>Archiv – pro Export neue Datei mit Datum</option>
          <option value="overwrite" ${selectedMode === 'overwrite' ? 'selected' : ''}>Immer dieselbe aktuelle Datei überschreiben</option>
        </select>
      </div>

      <div class="drive-info-note">
        🔒 <strong>Datenschutz &amp; Ablauf:</strong> Die App nutzt nur die minimale Google-Drive-Berechtigung (<code>drive.file</code>) und erstellt fehlende Unterordner automatisch. Die CSV enthält immer <strong>alle verfügbaren Reisedaten</strong> (ideal auch für Gemini). Sobald das Intervall fällig ist, startet der Export automatisch beim Öffnen der App (falls die Google-Sitzung abgelaufen ist, reicht 1 Tipp im Hinweis-Banner).
      </div>

      <div style="display:flex;flex-direction:column;gap:8px;">
        <button type="submit" id="driveSaveAndTestBtn" class="btn btn-primary btn-block">☁️ Verbinden, speichern &amp; jetzt testen</button>
        <div style="display:flex;gap:8px;">
          <button type="button" id="driveSaveOnlyBtn" class="btn btn-secondary" style="flex:1;">💾 Nur Einstellungen speichern</button>
          ${cfg.enabled || cfg.connectedEmail ? `<button type="button" id="driveDisconnectBtn" class="btn btn-danger btn-sm">Trennen</button>` : ''}
        </div>
      </div>
    </form>
  `);

  const pathInput = modalSheet.querySelector('#driveFolderPathInput');
  const modeSelect = modalSheet.querySelector('#driveFilenameMode');
  const previewEl = modalSheet.querySelector('#drivePathPreview');

  const updatePreview = () => {
    const p = normalizeFolderPath(pathInput.value) || 'WOrLdBEReiser/Ausgaben';
    const fn = buildDriveFilename(trip || { name: 'Reise' }, modeSelect.value, todayISO());
    previewEl.textContent = `📁 Meine Ablage / ${p} / ${fn}`;
  };

  modalSheet.querySelectorAll('[data-drive-freq]').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedFreq = btn.dataset.driveFreq;
      modalSheet.querySelectorAll('[data-drive-freq]').forEach(b => b.classList.toggle('active', b.dataset.driveFreq === selectedFreq));
    });
  });

  modalSheet.querySelectorAll('[data-path-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      pathInput.value = btn.dataset.pathPreset;
      updatePreview();
    });
  });

  pathInput.addEventListener('input', updatePreview);
  modeSelect.addEventListener('change', updatePreview);

  const readFormPatch = () => {
    const cleanPath = normalizeFolderPath(pathInput.value);
    if (!cleanPath) {
      showToast('Bitte einen gültigen Ordnerpfad angeben.');
      return null;
    }
    return {
      enabled: modalSheet.querySelector('#driveEnabledToggle').checked,
      frequency: selectedFreq,
      folderPath: cleanPath,
      filenameMode: modeSelect.value,
      lastError: ''
    };
  };

  modalSheet.querySelector('#driveSaveOnlyBtn').addEventListener('click', () => {
    const patch = readFormPatch();
    if (!patch) return;
    saveDriveBackupConfig(patch);
    ui.driveBannerDismissed = false;
    closeModal();
    renderDriveDueBanner();
    renderCurrentView();
    showToast('Google-Drive-Einstellungen gespeichert');
  });

  modalSheet.querySelector('#driveDisconnectBtn')?.addEventListener('click', () => {
    if (!confirm('Automatischen Google Drive Export deaktivieren und Verbindung trennen? (Bereits exportierte Dateien auf deiner Drive bleiben erhalten.)')) return;
    disconnectDriveBackup();
    ui.driveBannerDismissed = false;
    closeModal();
    renderDriveDueBanner();
    renderCurrentView();
    showToast('Google Drive Verbindung getrennt');
  });

  modalSheet.querySelector('#driveBackupForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const patch = readFormPatch();
    if (!patch) return;
    const submitBtn = modalSheet.querySelector('#driveSaveAndTestBtn');
    submitBtn.disabled = true;
    submitBtn.textContent = '⏳ Verbinde & exportiere…';
    saveDriveBackupConfig(patch);
    ui.driveBannerDismissed = false;
    try {
      const res = await runDriveExportNow({ interactive: true, silent: false });
      if (res) {
        closeModal();
        renderCurrentView();
      } else {
        submitBtn.disabled = false;
        submitBtn.textContent = '☁️ Verbinden, speichern & jetzt testen';
      }
    } catch {
      submitBtn.disabled = false;
      submitBtn.textContent = '☁️ Verbinden, speichern & jetzt testen';
    }
  });
}

// ---------- Main Render Loop ----------
function renderCurrentView() {
  renderTopbar();
  if (!state.user) return;
  renderDriveDueBanner();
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
    if (ui.pendingJoinCode && ui.tab !== 'settings') {
      switchTab('settings');
      showToast('Einladungscode erkannt – einfach auf „Beitreten“ tippen!');
      return;
    }
    renderCurrentView();
    scheduleAutoDriveCheck();
  } else {
    appShell.classList.add('hidden');
    authScreen.classList.remove('hidden');
  }
});

initAuth();
