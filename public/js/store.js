// Zentraler State-, Auth-, Firestore- & Offline-Sync-Store für WOrLdBEReiser Ausgaben

import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  reauthenticateWithPopup,
  reauthenticateWithRedirect,
  linkWithPopup,
  linkWithRedirect,
  getRedirectResult,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import {
  initializeFirestore,
  persistentLocalCache,
  memoryLocalCache,
  terminate,
  clearIndexedDbPersistence,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  onSnapshot,
  writeBatch,
  waitForPendingWrites,
  enableNetwork,
  arrayUnion
} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';

import { FIREBASE_CONFIG } from './firebase-config.js';
import { DEFAULT_CATEGORIES, DEFAULT_PAYMENT_METHODS } from './constants.js';
import { computeRecurringDates, daysBetweenInclusive, generateId, generateInviteCode, getDateRangeList, todayISO } from './utils.js';
import { getExchangeRateToEur } from './fx.js';
import {
  DRIVE_SCOPE,
  clearDriveSessionToken,
  isDriveBackupEnabled,
  setPendingDriveRedirectAction,
  storeDriveSessionToken
} from './gdrive-export.js';

const LAST_SYNC_KEY = 'wb_ausgaben_last_sync_v1';
const PREFS_KEY = 'wb_ausgaben_prefs_v1';

const app = initializeApp(FIREBASE_CONFIG);
export const auth = getAuth(app);

let db;
db = initializeFirestore(app, {
  localCache: memoryLocalCache()
});
export { db };

const SNAPSHOT_CACHE_KEY = 'wb_ausgaben_snapshot_v1';
const OFFLINE_QUEUE_KEY = 'wb_ausgaben_offline_queue_v1';

function loadOfflineQueue() {
  try {
    const arr = JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveOfflineQueue(queue) {
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  } catch { /* ignore quota */ }
  state.pendingQueueCount = queue.length;
  state.hasPendingWrites = queue.length > 0;
}

function isNetworkLikeError(err) {
  if (!navigator.onLine) return true;
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || '').toLowerCase();
  return (
    code.includes('unavailable') ||
    code.includes('deadline-exceeded') ||
    code.includes('network') ||
    msg.includes('offline') ||
    msg.includes('failed to fetch') ||
    msg.includes('network')
  );
}

function mergeExpensesWithQueue(serverItems, tripId) {
  const queue = loadOfflineQueue().filter(op => op.tripId === tripId);
  if (!queue.length) return serverItems;
  const map = new Map(serverItems.map(item => [item.id, item]));
  for (const op of queue) {
    if (op.type === 'setExpense' && op.docId && op.data) {
      map.set(op.docId, { id: op.docId, ...op.data, _offlinePending: true });
    } else if (op.type === 'deleteExpense' && op.docId) {
      map.delete(op.docId);
    }
  }
  const merged = [...map.values()];
  merged.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0));
  return merged;
}

function applyOpsLocally(tripId, ops) {
  const active = getActiveTrip();
  if (active && active.id === tripId) {
    const map = new Map(state.expenses.map(e => [e.id, e]));
    for (const op of ops) {
      if (op.type === 'setExpense' && op.docId && op.data) {
        map.set(op.docId, { id: op.docId, ...op.data, _offlinePending: true });
      } else if (op.type === 'deleteExpense' && op.docId) {
        map.delete(op.docId);
      }
    }
    const next = [...map.values()];
    next.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0));
    state.expenses = next;
  }
  for (const op of ops) {
    if (op.type === 'updateTrip' && op.patch) {
      state.trips = state.trips.map(t => t.id === tripId ? { ...t, ...op.patch } : t);
    }
  }
  saveLocalSnapshot();
}

function enqueueOfflineOps(tripId, ops) {
  const queue = loadOfflineQueue();
  const stamped = ops.map(op => ({
    qid: generateId('q'),
    tripId,
    type: op.type,
    docId: op.docId || '',
    data: op.data || null,
    patch: op.patch || null,
    queuedAt: Date.now()
  }));
  const next = [...queue, ...stamped];
  saveOfflineQueue(next);
  applyOpsLocally(tripId, stamped);
  emit();
}

function saveLocalSnapshot() {
  if (!state.user) return;
  try {
    localStorage.setItem(SNAPSHOT_CACHE_KEY, JSON.stringify({
      uid: state.user.uid,
      trips: state.trips,
      activeTripId: state.activeTripId,
      expenses: state.expenses,
      recurring: state.recurring,
      savedAt: Date.now()
    }));
  } catch { /* ignore quota */ }
}

function loadLocalSnapshot(uid) {
  try {
    const raw = JSON.parse(localStorage.getItem(SNAPSHOT_CACHE_KEY) || 'null');
    if (raw && raw.uid === uid && Array.isArray(raw.trips)) {
      return raw;
    }
  } catch { /* ignore */ }
  return null;
}

export async function resetOfflineCache() {
  try {
    cleanupListeners();
    localStorage.removeItem(SNAPSHOT_CACHE_KEY);
    await terminate(db);
  } catch (err) {
    console.warn('terminate warning:', err);
  }
  if (typeof indexedDB !== 'undefined' && indexedDB.databases) {
    try {
      const dbs = await indexedDB.databases();
      for (const info of dbs) {
        if (info.name && info.name.includes('firestore')) {
          indexedDB.deleteDatabase(info.name);
        }
      }
    } catch { /* ignore */ }
  }
  window.location.reload();
}

const listeners = new Set();
let unsubTrips = null;
let unsubExpenses = null;
let unsubRecurring = null;
let _flushingQueue = false;

function loadPrefs() {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
  } catch {
    return {};
  }
}

function savePrefs(patch) {
  const next = { ...loadPrefs(), ...patch };
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  state.prefs = next;
  return next;
}

const initialPrefs = loadPrefs();
const initialQueue = loadOfflineQueue();

const DEFAULT_HERO_WIDGETS = [
  'today',
  'dailyRestVsOrig',
  'budgetBar',
  'total',
  'avgDaily',
  'preTrip',
  'surplus',
  'countryTimeline',
  'tripNotes'
];

const DEFAULT_STATS_WIDGETS = [
  'highlights',
  'budgetGauge',
  'categories',
  'burnDown',
  'dailyTrend',
  'weekday',
  'countries',
  'topKeywords',
  'topExpenses',
  'payments'
];

export const state = {
  authReady: false,
  user: null,
  trips: [],
  activeTripId: initialPrefs.activeTripId || null,
  expenses: [],
  recurring: [],
  isOnline: navigator.onLine,
  isSyncing: false,
  hasPendingWrites: initialQueue.length > 0,
  pendingQueueCount: initialQueue.length,
  lastSyncAt: Number(localStorage.getItem(LAST_SYNC_KEY) || 0) || null,
  syncError: null,
  prefs: {
    lastCurrency: initialPrefs.lastCurrency || 'EUR',
    lastCountryCode: initialPrefs.lastCountryCode || '',
    lastCountryName: initialPrefs.lastCountryName || '',
    lastPaymentMethod: initialPrefs.lastPaymentMethod ?? '',
    activeTripId: initialPrefs.activeTripId || null,
    heroWidgets: Array.isArray(initialPrefs.heroWidgets) ? initialPrefs.heroWidgets : [...DEFAULT_HERO_WIDGETS],
    statsWidgets: Array.isArray(initialPrefs.statsWidgets) ? initialPrefs.statsWidgets : [...DEFAULT_STATS_WIDGETS]
  }
};

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  listeners.forEach(fn => {
    try { fn(state); } catch (e) { console.error(e); }
  });
}

function markSynced() {
  state.lastSyncAt = Date.now();
  state.syncError = null;
  try { localStorage.setItem(LAST_SYNC_KEY, String(state.lastSyncAt)); } catch { /* ignore */ }
}

export function getActiveTrip() {
  if (!state.trips.length) return null;
  return state.trips.find(t => t.id === state.activeTripId) || state.trips[0];
}

export function updatePrefs(patch) {
  savePrefs(patch);
  if (state.user && navigator.onLine) {
    setDoc(doc(db, 'users', state.user.uid), {
      lastTripId: state.prefs.activeTripId || '',
      lastCurrency: state.prefs.lastCurrency || 'EUR',
      lastCountryCode: state.prefs.lastCountryCode || '',
      lastPaymentMethod: state.prefs.lastPaymentMethod || '',
      updatedAt: Date.now()
    }, { merge: true }).catch(() => {});
  }
  emit();
}

// ---------- Online/Offline Events ----------
window.addEventListener('online', () => {
  state.isOnline = true;
  emit();
  manualSync({ silent: true });
});

window.addEventListener('offline', () => {
  state.isOnline = false;
  emit();
});

export async function flushOfflineQueue() {
  if (!state.user || !navigator.onLine || _flushingQueue) return 0;
  let queue = loadOfflineQueue();
  if (!queue.length) {
    state.pendingQueueCount = 0;
    state.hasPendingWrites = false;
    return 0;
  }
  _flushingQueue = true;
  let syncedCount = 0;
  try {
    while (queue.length > 0 && navigator.onLine) {
      const next = queue[0];
      // Batch consecutive expense ops for the same trip (max 15 ops per batch)
      if (next.type === 'setExpense' || next.type === 'deleteExpense') {
        const batchOps = [];
        let idx = 0;
        while (
          idx < queue.length &&
          batchOps.length < 15 &&
          queue[idx].tripId === next.tripId &&
          (queue[idx].type === 'setExpense' || queue[idx].type === 'deleteExpense')
        ) {
          batchOps.push(queue[idx]);
          idx++;
        }
        try {
          const batch = writeBatch(db);
          for (const op of batchOps) {
            const ref = doc(db, 'trips', op.tripId, 'expenses', op.docId);
            if (op.type === 'deleteExpense') batch.delete(ref);
            else batch.set(ref, op.data);
          }
          await batch.commit();
          queue = queue.slice(batchOps.length);
          saveOfflineQueue(queue);
          syncedCount += batchOps.length;
        } catch (err) {
          if (isNetworkLikeError(err)) {
            break;
          }
          // Non-network error: try single op fallback so one bad op doesn't block the queue
          console.error('Offline queue batch error:', err);
          queue = queue.slice(1);
          saveOfflineQueue(queue);
          state.syncError = err?.code || 'Sync-Fehler bei einem Eintrag';
        }
      } else if (next.type === 'updateTrip') {
        try {
          await updateDoc(doc(db, 'trips', next.tripId), { ...next.patch, updatedAt: Date.now() });
          queue = queue.slice(1);
          saveOfflineQueue(queue);
          syncedCount += 1;
        } catch (err) {
          if (isNetworkLikeError(err)) break;
          console.error('Offline queue updateTrip error:', err);
          queue = queue.slice(1);
          saveOfflineQueue(queue);
        }
      } else {
        queue = queue.slice(1);
        saveOfflineQueue(queue);
      }
    }
    if (syncedCount > 0) {
      markSynced();
    }
    return syncedCount;
  } finally {
    _flushingQueue = false;
    emit();
  }
}

export async function manualSync({ silent = false } = {}) {
  if (!state.user) return;
  if (!navigator.onLine) {
    state.isOnline = false;
    state.syncError = 'Keine Internetverbindung';
    emit();
    return;
  }
  state.isOnline = true;
  state.isSyncing = true;
  state.syncError = null;
  emit();
  try {
    await enableNetwork(db);
    await flushOfflineQueue();
    await waitForPendingWrites(db);
    const active = getActiveTrip();
    if (active && state.prefs.lastCurrency && state.prefs.lastCurrency !== 'EUR') {
      await getExchangeRateToEur(state.prefs.lastCurrency, todayISO());
    }
    const remaining = loadOfflineQueue().length;
    state.pendingQueueCount = remaining;
    state.hasPendingWrites = remaining > 0;
    if (remaining === 0) markSynced();
  } catch (err) {
    console.warn('Sync warning:', err);
    if (!silent) state.syncError = 'Sync fehlgeschlagen';
  } finally {
    state.isSyncing = false;
    emit();
  }
}

// ---------- Auth ----------
function captureGoogleDriveTokenFromResult(result) {
  if (!result) return null;
  const cred = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = cred?.accessToken || '';
  if (!accessToken) return null;
  const expireSec = Number(result?._tokenResponse?.oauthExpireIn || 3500);
  const email = result?.user?.email || auth.currentUser?.email || '';
  storeDriveSessionToken(accessToken, email, expireSec);
  return { accessToken, email };
}

export function initAuth() {
  getRedirectResult(auth)
    .then((res) => {
      if (res) {
        captureGoogleDriveTokenFromResult(res);
        emit();
      }
    })
    .catch(() => {});

  onAuthStateChanged(auth, async (user) => {
    state.authReady = true;
    state.user = user;
    if (user) {
      if (navigator.onLine) {
        setDoc(doc(db, 'users', user.uid), {
          displayName: user.displayName || '',
          email: user.email || '',
          photoURL: user.photoURL || '',
          updatedAt: Date.now()
        }, { merge: true }).catch(() => {});
      }
      listenTrips(user.uid);
      if (navigator.onLine && loadOfflineQueue().length > 0) {
        flushOfflineQueue().catch(() => {});
      }
    } else {
      cleanupListeners();
      state.trips = [];
      state.expenses = [];
      state.recurring = [];
    }
    emit();
  });
}

export async function loginWithGoogle() {
  const provider = new GoogleAuthProvider();
  const params = { prompt: 'select_account' };
  if (isDriveBackupEnabled()) {
    provider.addScope(DRIVE_SCOPE);
    params.include_granted_scopes = 'true';
  }
  provider.setCustomParameters(params);
  try {
    const res = await signInWithPopup(auth, provider);
    if (isDriveBackupEnabled()) {
      captureGoogleDriveTokenFromResult(res);
    }
  } catch (err) {
    if (err?.code === 'auth/popup-blocked' || err?.code === 'auth/cancelled-popup-request') {
      await signInWithRedirect(auth, provider);
    } else {
      throw err;
    }
  }
}

export async function authorizeGoogleDrive({ pendingAction = 'export', forceConsent = false } = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error('Bitte zuerst anmelden.');

  const provider = new GoogleAuthProvider();
  provider.addScope(DRIVE_SCOPE);
  const customParams = { include_granted_scopes: 'true' };
  if (forceConsent) customParams.prompt = 'consent';
  if (user.email) customParams.login_hint = user.email;
  provider.setCustomParameters(customParams);

  const hasGoogleProvider = (user.providerData || []).some(p => p.providerId === 'google.com');

  try {
    const result = hasGoogleProvider
      ? await reauthenticateWithPopup(user, provider)
      : await linkWithPopup(user, provider);
    const tokenInfo = captureGoogleDriveTokenFromResult(result);
    if (!tokenInfo?.accessToken) {
      throw new Error('Kein Google-Drive-Zugriffstoken erhalten. Bitte erneut versuchen.');
    }
    return tokenInfo;
  } catch (err) {
    if (err?.code === 'auth/popup-blocked' || err?.code === 'auth/cancelled-popup-request') {
      setPendingDriveRedirectAction(pendingAction);
      if (hasGoogleProvider) {
        await reauthenticateWithRedirect(user, provider);
      } else {
        await linkWithRedirect(user, provider);
      }
      return { redirecting: true };
    }
    if (err?.code === 'auth/popup-closed-by-user') {
      throw new Error('Google-Anmeldung wurde abgebrochen.');
    }
    if (err?.code === 'auth/user-mismatch') {
      throw new Error(`Bitte wähle dein angemeldetes Google-Konto (${user.email || 'aktuelles Konto'}) aus.`);
    }
    if (err?.code === 'auth/credential-already-in-use') {
      throw new Error('Dieses Google-Konto wird bereits separat genutzt. Melde dich am besten direkt mit Google an, um Google Drive zu verbinden.');
    }
    throw err;
  }
}

export async function loginWithEmail(email, password) {
  await signInWithEmailAndPassword(auth, email, password);
}

export async function registerWithEmail(name, email, password) {
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  if (name) {
    await updateProfile(cred.user, { displayName: name });
  }
}

export async function logout() {
  clearDriveSessionToken();
  cleanupListeners();
  await signOut(auth);
}

function cleanupListeners() {
  if (unsubTrips) { unsubTrips(); unsubTrips = null; }
  if (unsubExpenses) { unsubExpenses(); unsubExpenses = null; }
  if (unsubRecurring) { unsubRecurring(); unsubRecurring = null; }
}

function listenTrips(uid) {
  if (unsubTrips) unsubTrips();
  const cached = loadLocalSnapshot(uid);
  if (cached && cached.trips.length && !state.trips.length) {
    state.trips = cached.trips;
    state.activeTripId = cached.activeTripId || cached.trips[0].id;
    state.expenses = mergeExpensesWithQueue(Array.isArray(cached.expenses) ? cached.expenses : [], state.activeTripId);
    state.recurring = Array.isArray(cached.recurring) ? cached.recurring : [];
    emit();
  }
  const q = query(collection(db, 'trips'), where('memberIds', 'array-contains', uid));
  unsubTrips = onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
    const qLen = loadOfflineQueue().length;
    state.pendingQueueCount = qLen;
    state.hasPendingWrites = snap.metadata.hasPendingWrites || qLen > 0;
    if (!snap.metadata.fromCache) {
      markSynced();
    }
    const trips = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    trips.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    state.trips = trips;

    if (trips.length > 0) {
      const stillValid = trips.some(t => t.id === state.activeTripId);
      if (!stillValid) {
        const activeFirst = trips.find(t => t.status === 'active') || trips[0];
        state.activeTripId = activeFirst.id;
        savePrefs({ activeTripId: activeFirst.id });
      }
      listenActiveTripData(state.activeTripId);
    } else {
      if (unsubExpenses) { unsubExpenses(); unsubExpenses = null; }
      if (unsubRecurring) { unsubRecurring(); unsubRecurring = null; }
      state.expenses = [];
      state.recurring = [];
    }
    saveLocalSnapshot();
    emit();
  }, (err) => {
    console.error('Trips listener error:', err);
    state.syncError = err.message;
    emit();
  });
}

function listenActiveTripData(tripId) {
  if (unsubExpenses) unsubExpenses();
  if (unsubRecurring) unsubRecurring();

  unsubExpenses = onSnapshot(
    collection(db, 'trips', tripId, 'expenses'),
    { includeMetadataChanges: true },
    (snap) => {
      const qLen = loadOfflineQueue().length;
      state.pendingQueueCount = qLen;
      state.hasPendingWrites = snap.metadata.hasPendingWrites || qLen > 0;
      if (!snap.metadata.fromCache) markSynced();
      const serverItems = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      state.expenses = mergeExpensesWithQueue(serverItems, tripId);
      saveLocalSnapshot();
      emit();
    },
    (err) => console.error('Expenses listener error:', err)
  );

  unsubRecurring = onSnapshot(
    collection(db, 'trips', tripId, 'recurring'),
    { includeMetadataChanges: true },
    (snap) => {
      const rules = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      rules.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      state.recurring = rules;
      saveLocalSnapshot();
      emit();
    },
    (err) => console.error('Recurring listener error:', err)
  );
}

export function selectTrip(tripId) {
  if (state.activeTripId === tripId) return;
  state.activeTripId = tripId;
  savePrefs({ activeTripId: tripId });
  listenActiveTripData(tripId);
  emit();
}

// ---------- Trip CRUD & Sharing ----------
export async function createTrip({ name, description = '', startDate, endDate = '', budgetEur = 0, status = 'active', defaultCurrency = 'EUR' }) {
  if (!state.user) throw new Error('Nicht angemeldet');
  const tripId = generateId('trip');
  const inviteCode = generateInviteCode(10);
  const now = Date.now();
  const uid = state.user.uid;

  const tripData = {
    name: String(name).trim().slice(0, 100),
    description: String(description || '').trim().slice(0, 500),
    startDate: startDate || todayISO(),
    endDate: endDate || '',
    budgetEur: Math.max(0, Number(budgetEur) || 0),
    baseCurrency: 'EUR',
    defaultCurrency: (defaultCurrency || 'EUR').toUpperCase().slice(0, 3),
    status: ['active', 'upcoming', 'completed'].includes(status) ? status : 'active',
    ownerId: uid,
    memberIds: [uid],
    members: {
      [uid]: {
        displayName: state.user.displayName || state.user.email || 'Reisende/r',
        email: state.user.email || '',
        photoURL: state.user.photoURL || '',
        joinedAt: now
      }
    },
    inviteCode,
    categories: DEFAULT_CATEGORIES.map(c => ({ ...c })),
    paymentMethods: [...DEFAULT_PAYMENT_METHODS],
    createdAt: now,
    updatedAt: now
  };

  await setDoc(doc(db, 'trips', tripId), tripData);
  await setDoc(doc(db, 'invites', inviteCode), {
    tripId,
    tripName: tripData.name,
    ownerId: uid,
    active: true,
    createdAt: now
  });

  state.activeTripId = tripId;
  savePrefs({ activeTripId: tripId });
  listenActiveTripData(tripId);
  emit();
  return tripId;
}

export async function updateTrip(tripId, patch) {
  if (!state.user) return;
  const data = { ...patch, updatedAt: Date.now() };
  if (!navigator.onLine) {
    enqueueOfflineOps(tripId, [{ type: 'updateTrip', patch }]);
    return { queuedOffline: true };
  }
  try {
    await updateDoc(doc(db, 'trips', tripId), data);
    return { queuedOffline: false };
  } catch (err) {
    if (isNetworkLikeError(err)) {
      enqueueOfflineOps(tripId, [{ type: 'updateTrip', patch }]);
      return { queuedOffline: true };
    }
    throw err;
  }
}

export async function regenerateInviteCode(trip) {
  if (!state.user || trip.ownerId !== state.user.uid) return null;
  const oldCode = trip.inviteCode;
  const newCode = generateInviteCode(10);
  const now = Date.now();
  await setDoc(doc(db, 'invites', newCode), {
    tripId: trip.id,
    tripName: trip.name,
    ownerId: state.user.uid,
    active: true,
    createdAt: now
  });
  await updateDoc(doc(db, 'trips', trip.id), { inviteCode: newCode, updatedAt: now });
  if (oldCode) {
    deleteDoc(doc(db, 'invites', oldCode)).catch(() => {});
  }
  return newCode;
}

export async function joinTripByCode(rawCode) {
  if (!state.user) throw new Error('Bitte melde dich zuerst an.');
  const code = String(rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 6) throw new Error('Ungültiger Beitrittscode.');

  const inviteSnap = await getDoc(doc(db, 'invites', code));
  if (!inviteSnap.exists() || !inviteSnap.data().active) {
    throw new Error('Dieser Einladungscode wurde nicht gefunden oder ist abgelaufen.');
  }
  const { tripId, tripName } = inviteSnap.data();
  const uid = state.user.uid;
  const now = Date.now();

  await updateDoc(doc(db, 'trips', tripId), {
    memberIds: arrayUnion(uid),
    [`members.${uid}`]: {
      displayName: state.user.displayName || state.user.email || 'Mitreisende/r',
      email: state.user.email || '',
      photoURL: state.user.photoURL || '',
      joinedAt: now
    },
    joinInviteCode: code,
    updatedAt: now
  });

  state.activeTripId = tripId;
  savePrefs({ activeTripId: tripId });
  listenActiveTripData(tripId);
  emit();
  return { tripId, tripName };
}

export async function deleteTrip(tripId) {
  if (!state.user) return;
  const trip = state.trips.find(t => t.id === tripId);
  if (!trip || trip.ownerId !== state.user.uid) return;
  if (trip.inviteCode) {
    deleteDoc(doc(db, 'invites', trip.inviteCode)).catch(() => {});
  }
  await deleteDoc(doc(db, 'trips', tripId));
}

export function getSpreadGroupRange(spreadGroupId) {
  if (!spreadGroupId) return null;
  const members = state.expenses.filter(e => e.spreadGroupId === spreadGroupId);
  if (!members.length) return null;
  const dates = members.map(e => e.date).filter(Boolean).sort();
  const ref = members[0];
  return {
    spreadGroupId,
    startDate: dates[0],
    endDate: dates[dates.length - 1],
    count: members.length,
    totalAmount: Number(ref.spreadTotalAmount || members.reduce((s, e) => s + (Number(e.amount) || 0), 0)),
    totalEur: Number(ref.spreadTotalEur || members.reduce((s, e) => s + (Number(e.amountEur) || 0), 0)),
    members
  };
}

// ---------- Expense CRUD (mit echter Offline-Warteschlange!) ----------
async function commitExpenseOpsOnline(tripId, ops, chunkSize = 15) {
  for (let i = 0; i < ops.length; i += chunkSize) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + chunkSize)) {
      const ref = doc(db, 'trips', tripId, 'expenses', op.docId);
      if (op.type === 'deleteExpense') batch.delete(ref);
      else batch.set(ref, op.data);
    }
    await batch.commit();
  }
}

async function executeExpenseOps(tripId, ops) {
  if (!ops.length) return { queuedOffline: false };
  if (!navigator.onLine) {
    enqueueOfflineOps(tripId, ops);
    return { queuedOffline: true };
  }
  try {
    await commitExpenseOpsOnline(tripId, ops, 15);
    return { queuedOffline: false };
  } catch (err) {
    if (isNetworkLikeError(err)) {
      enqueueOfflineOps(tripId, ops);
      return { queuedOffline: true };
    }
    throw err;
  }
}

export async function saveExpense(tripId, expenseInput) {
  if (!state.user || !tripId) throw new Error('Keine aktive Reise');
  const now = Date.now();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(expenseInput.date || '')) ? expenseInput.date : todayISO();
  const rawEnd = String(expenseInput.endDate || '');
  const endDate = /^\d{4}-\d{2}-\d{2}$/.test(rawEnd) && rawEnd >= date ? rawEnd : date;
  const dayList = endDate > date ? getDateRangeList(date, endDate) : [date];
  if (dayList.length > 1825) {
    throw new Error('Maximal 1825 Tage (5 Jahre) aufteilbar.');
  }
  const oldGroupId = String(expenseInput.spreadGroupId || '');
  const rawTotalAmount = Number(expenseInput.amount);
  const totalAmount = Number.isFinite(rawTotalAmount) && rawTotalAmount > 0 ? rawTotalAmount : 0.01;
  const rawRate = Number(expenseInput.exchangeRateToEur);
  const exchangeRateToEur = Number.isFinite(rawRate) && rawRate > 0 ? rawRate : 1;
  const rawTotalEur = Number(expenseInput.amountEur);
  const totalEur = Number.isFinite(rawTotalEur) && rawTotalEur > 0
    ? rawTotalEur
    : Number((totalAmount * exchangeRateToEur).toFixed(2));
  const safeTotalEur = Math.max(0.01, Number(totalEur.toFixed(2)));
  const safeCreatedAt = Number.isFinite(Number(expenseInput.createdAt)) && Number(expenseInput.createdAt) > 0
    ? Math.floor(Number(expenseInput.createdAt))
    : now;

  // Letzte Auswahl merken (Währung, Land, Zahlungsmittel)
  const rawCur = String(expenseInput.currency || 'EUR').toUpperCase().slice(0, 3);
  const currency = /^[A-Z]{3}$/.test(rawCur) ? rawCur : 'EUR';
  const countryCode = String(expenseInput.countryCode || '').toUpperCase().slice(0, 2);
  const countryName = String(expenseInput.countryName || '').slice(0, 80);
  const paymentMethod = String(expenseInput.paymentMethod || '').slice(0, 60);

  savePrefs({
    lastCurrency: currency,
    lastCountryCode: countryCode || state.prefs.lastCountryCode,
    lastCountryName: countryName || state.prefs.lastCountryName,
    lastPaymentMethod: paymentMethod
  });

  const baseMeta = {
    title: (String(expenseInput.title || '').trim() || 'Ausgabe').slice(0, 140),
    currency,
    exchangeRateToEur,
    rateDate: String(expenseInput.rateDate || date).slice(0, 32),
    rateManualOverride: Boolean(expenseInput.rateManualOverride),
    categoryId: String(expenseInput.categoryId || 'andere').slice(0, 64),
    countryCode,
    countryName,
    isPreTrip: Boolean(expenseInput.isPreTrip),
    paymentMethod,
    note: String(expenseInput.note || '').slice(0, 1000),
    recurringId: String(expenseInput.recurringId || '').slice(0, 128),
    createdBy: String(expenseInput.createdBy || state.user.uid).slice(0, 128),
    createdByName: String(expenseInput.createdByName || state.user.displayName || state.user.email || '').slice(0, 100),
    updatedAt: now
  };

  // Fall 1: Auf mehrere Tage verteilen (neu ODER bestehenden Eintrag nachträglich verteilen/ändern)
  if (dayList.length > 1) {
    const spreadGroupId = generateId('grp');
    const n = dayList.length;
    const baseDailyAmt = Math.floor((totalAmount / n) * 100) / 100;
    const baseDailyEur = Math.floor((safeTotalEur / n) * 100) / 100;
    const remAmt = Number((totalAmount - baseDailyAmt * n).toFixed(2));
    const remEur = Number((safeTotalEur - baseDailyEur * n).toFixed(2));

    const deleteOps = [];
    if (oldGroupId) {
      for (const old of state.expenses.filter(e => e.spreadGroupId === oldGroupId)) {
        deleteOps.push({ type: 'deleteExpense', docId: old.id });
      }
    } else if (expenseInput.id) {
      deleteOps.push({ type: 'deleteExpense', docId: expenseInput.id });
    }

    const createOps = [];
    let firstCreated = null;
    for (let i = 0; i < n; i++) {
      const isLast = i === n - 1;
      const dayAmt = Number((baseDailyAmt + (isLast ? remAmt : 0)).toFixed(2));
      const dayEur = Number((baseDailyEur + (isLast ? remEur : 0)).toFixed(2));
      const id = `${spreadGroupId}_d${String(i + 1).padStart(4, '0')}`;
      const dIso = dayList[i];
      const payload = {
        ...baseMeta,
        amount: Math.max(0.01, dayAmt),
        amountEur: Math.max(0.01, dayEur),
        date: dIso,
        endDate: dIso,
        spreadDays: n,
        spreadGroupId,
        spreadTotalAmount: Number(totalAmount.toFixed(2)),
        spreadTotalEur: safeTotalEur,
        spreadDayIndex: i + 1,
        createdAt: safeCreatedAt + i
      };
      createOps.push({ type: 'setExpense', docId: id, data: payload });
      if (!firstCreated) firstCreated = { id, ...payload };
    }
    const { queuedOffline } = await executeExpenseOps(tripId, [...createOps, ...deleteOps]);
    return { ...firstCreated, createdCount: n, wasSpread: true, queuedOffline };
  }

  // Fall 2: Einzelner Tag (falls vorher verteilt war, alte Gruppe sauber auflösen!)
  if (oldGroupId) {
    const id = generateId('exp');
    const payload = {
      ...baseMeta,
      amount: totalAmount,
      amountEur: safeTotalEur,
      date,
      endDate: date,
      spreadDays: 1,
      createdAt: safeCreatedAt
    };
    const deleteOps = state.expenses
      .filter(e => e.spreadGroupId === oldGroupId)
      .map(old => ({ type: 'deleteExpense', docId: old.id }));
    const { queuedOffline } = await executeExpenseOps(tripId, [{ type: 'setExpense', docId: id, data: payload }, ...deleteOps]);
    return { id, ...payload, createdCount: 1, wasSpread: false, queuedOffline };
  }

  // Normaler einzelner Eintrag
  const id = expenseInput.id || generateId('exp');
  const payload = {
    ...baseMeta,
    amount: totalAmount,
    amountEur: safeTotalEur,
    date,
    endDate: date,
    spreadDays: 1,
    createdAt: safeCreatedAt
  };
  const { queuedOffline } = await executeExpenseOps(tripId, [{ type: 'setExpense', docId: id, data: payload }]);
  return { id, ...payload, createdCount: 1, wasSpread: false, queuedOffline };
}

export async function deleteExpense(tripId, expenseId) {
  if (!state.user || !tripId || !expenseId) return { queuedOffline: false };
  return executeExpenseOps(tripId, [{ type: 'deleteExpense', docId: expenseId }]);
}

export async function deleteSpreadGroup(tripId, spreadGroupId) {
  if (!state.user || !tripId || !spreadGroupId) return { count: 0, queuedOffline: false };
  const targets = state.expenses.filter(e => e.spreadGroupId === spreadGroupId);
  if (!targets.length) return { count: 0, queuedOffline: false };
  const ops = targets.map(e => ({ type: 'deleteExpense', docId: e.id }));
  const { queuedOffline } = await executeExpenseOps(tripId, ops);
  return { count: targets.length, queuedOffline };
}

export async function importExpensesBatch(tripId, expensesList) {
  if (!state.user || !tripId || !expensesList.length) return 0;
  const ops = expensesList.map(item => {
    const id = item.id || generateId('exp');
    const { id: _ignore, ...data } = item;
    return { type: 'setExpense', docId: id, data };
  });
  await executeExpenseOps(tripId, ops);
  return ops.length;
}

// ---------- Recurring Rules ----------
const _inFlightRecurring = new Set();

export async function saveRecurringRule(tripId, ruleInput, { generateMode = 'due' } = {}) {
  if (!state.user || !tripId) throw new Error('Keine aktive Reise');
  const dedupeKey = `${tripId}|${(ruleInput.title || '').trim().toLowerCase()}|${ruleInput.amount}|${ruleInput.startDate}|${ruleInput.frequency}|${ruleInput.dayOfMonth || 1}`;
  if (!ruleInput.id && _inFlightRecurring.has(dedupeKey)) {
    return { id: null, generatedCount: 0, duplicateSkipped: true };
  }
  _inFlightRecurring.add(dedupeKey);
  try {
    const id = ruleInput.id || generateId('rec');
    const now = Date.now();
    const payload = {
      title: String(ruleInput.title || '').trim().slice(0, 140),
      amount: Number(ruleInput.amount),
      currency: String(ruleInput.currency || 'EUR').toUpperCase().slice(0, 3),
      categoryId: ruleInput.categoryId || 'andere',
      countryCode: String(ruleInput.countryCode || '').toUpperCase().slice(0, 2),
      countryName: String(ruleInput.countryName || '').slice(0, 80),
      paymentMethod: String(ruleInput.paymentMethod || '').slice(0, 60),
      note: String(ruleInput.note || '').slice(0, 1000),
      isPreTrip: Boolean(ruleInput.isPreTrip),
      frequency: ['daily', 'weekly', 'monthly'].includes(ruleInput.frequency) ? ruleInput.frequency : 'monthly',
      interval: Math.max(1, Math.min(12, Number(ruleInput.interval) || 1)),
      startDate: ruleInput.startDate || todayISO(),
      endDate: ruleInput.endDate || '',
      maxOccurrences: Number(ruleInput.maxOccurrences) > 0 ? Math.min(365, Number(ruleInput.maxOccurrences)) : 0,
      dayOfMonth: Number(ruleInput.dayOfMonth) > 0 ? Math.min(31, Number(ruleInput.dayOfMonth)) : 1,
      generatedDates: Array.isArray(ruleInput.generatedDates) ? ruleInput.generatedDates : [],
      active: ruleInput.active !== false,
      createdBy: ruleInput.createdBy || state.user.uid,
      createdAt: ruleInput.createdAt || now,
      updatedAt: now
    };

    await setDoc(doc(db, 'trips', tripId, 'recurring', id), payload);
    const generatedCount = await materializeRecurringRule(tripId, { id, ...payload }, generateMode);
    return { id, generatedCount };
  } finally {
    setTimeout(() => _inFlightRecurring.delete(dedupeKey), 2000);
  }
}

export async function materializeRecurringRule(tripId, rule, mode = 'due') {
  if (!rule.active) return 0;
  const upTo = mode === 'all' ? null : todayISO();
  const targetDates = computeRecurringDates(rule, upTo);
  const already = new Set(rule.generatedDates || []);
  const pending = targetDates.filter(d => !already.has(d));
  if (!pending.length) return 0;

  let created = 0;
  const newGenerated = [...already];
  for (const d of pending) {
    const fx = await getExchangeRateToEur(rule.currency, d);
    const amountEur = Number((rule.amount * fx.rateToEur).toFixed(2));
    const expId = `rec_${rule.id}_${d.replace(/-/g, '')}`;
    await setDoc(doc(db, 'trips', tripId, 'expenses', expId), {
      title: rule.title,
      amount: rule.amount,
      currency: rule.currency,
      amountEur,
      exchangeRateToEur: fx.rateToEur,
      rateDate: fx.rateDate,
      rateManualOverride: false,
      categoryId: rule.categoryId,
      countryCode: rule.countryCode || '',
      countryName: rule.countryName || '',
      date: d,
      endDate: d,
      spreadDays: 1,
      isPreTrip: Boolean(rule.isPreTrip || d > todayISO()),
      paymentMethod: rule.paymentMethod || '',
      note: rule.note || '',
      recurringId: rule.id,
      createdBy: rule.createdBy || state.user.uid,
      createdByName: state.user?.displayName || state.user?.email || '',
      createdAt: Date.now(),
      updatedAt: Date.now()
    });
    newGenerated.push(d);
    created++;
  }

  await updateDoc(doc(db, 'trips', tripId, 'recurring', rule.id), {
    generatedDates: newGenerated,
    updatedAt: Date.now()
  });
  return created;
}

export async function deleteRecurringRule(tripId, ruleId) {
  if (!state.user || !tripId || !ruleId) return;
  await deleteDoc(doc(db, 'trips', tripId, 'recurring', ruleId));
}

// ---------- Autocomplete (NUR Titel + Kategorie!) ----------
export function getTitleSuggestions(queryText, limit = 6) {
  const q = String(queryText || '').trim().toLowerCase();
  if (!q) return [];
  const stats = new Map();
  for (const e of state.expenses) {
    const title = (e.title || '').trim();
    if (!title) continue;
    const key = title.toLowerCase();
    const existing = stats.get(key);
    if (!existing) {
      stats.set(key, {
        title,
        categoryId: e.categoryId || 'andere',
        count: 1,
        lastUsed: e.createdAt || 0
      });
    } else {
      existing.count += 1;
      if ((e.createdAt || 0) >= existing.lastUsed) {
        existing.lastUsed = e.createdAt || 0;
        existing.categoryId = e.categoryId || existing.categoryId;
      }
    }
  }
  const matches = [...stats.values()].filter(item => item.title.toLowerCase().includes(q));
  matches.sort((a, b) => {
    const aStarts = a.title.toLowerCase().startsWith(q) ? 1 : 0;
    const bStarts = b.title.toLowerCase().startsWith(q) ? 1 : 0;
    if (aStarts !== bStarts) return bStarts - aStarts;
    if (b.count !== a.count) return b.count - a.count;
    return b.lastUsed - a.lastUsed;
  });
  return matches.slice(0, limit).map(({ title, categoryId }) => ({ title, categoryId }));
}
