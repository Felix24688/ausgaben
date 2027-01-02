// Automatischer & manueller CSV-Export auf die persönliche Google Drive (Drive API v3)
// Nutzt den datenschutzfreundlichen Scope "drive.file": erstellt & aktualisiert den
// gewählten Zielordner-Pfad unter "Meine Ablage" ohne Zugriff auf fremde Dateien.

import { buildTripCsv } from './csv.js';
import { todayISO } from './utils.js';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DRIVE_CONFIG_KEY = 'wb_ausgaben_drive_backup_v1';
const DRIVE_TOKEN_KEY = 'wb_ausgaben_drive_token_v1';
const DRIVE_REDIRECT_KEY = 'wb_ausgaben_drive_redirect_v1';

export const DRIVE_FREQUENCIES = [
  { id: 'daily', label: '1× täglich', short: 'Täglich', hint: 'Einmal pro Tag' },
  { id: 'weekly', label: '1× pro Woche', short: 'Wöchentlich', hint: 'Alle 7 Tage' },
  { id: 'monthly', label: '1× pro Monat', short: 'Monatlich', hint: 'Einmal im Monat' }
];

const DEFAULT_CONFIG = {
  enabled: false,
  frequency: 'weekly',
  folderPath: 'WOrLdBEReiser/Ausgaben',
  filenameMode: 'dated', // 'dated' | 'overwrite'
  connectedEmail: '',
  lastExportAt: null,
  lastExportDate: '',
  lastTripId: '',
  lastTripName: '',
  lastFileName: '',
  lastFileUrl: '',
  lastFolderId: '',
  lastFolderUrl: '',
  cachedFolderPath: '',
  lastError: ''
};

// ---------- Pfad-, Datei- & Zeitplan-Logik ----------

export function splitFolderPath(rawPath) {
  return String(rawPath || '')
    .replace(/\\/g, '/')
    .split('/')
    .map(seg => seg.trim())
    .filter(seg => seg && seg !== '.' && seg !== '..')
    .map(seg => seg.slice(0, 120));
}

export function normalizeFolderPath(rawPath) {
  return splitFolderPath(rawPath).join('/');
}

export function getFrequencyInfo(freqId) {
  return DRIVE_FREQUENCIES.find(f => f.id === freqId) || DRIVE_FREQUENCIES[1];
}

export function buildDriveFilename(trip, filenameMode = 'dated', dateIso = todayISO()) {
  const slug = String(trip?.name || 'reise')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'reise';
  if (filenameMode === 'overwrite') {
    return `worldbereiser-${slug}-aktuell.csv`;
  }
  return `worldbereiser-${slug}-${dateIso}.csv`;
}

export function getNextDueTimestamp(cfg, now = Date.now()) {
  if (!cfg || !cfg.enabled) return null;
  if (!cfg.lastExportAt) return now;

  const last = new Date(cfg.lastExportAt);
  if (Number.isNaN(last.getTime())) return now;

  const freq = cfg.frequency || 'weekly';
  if (freq === 'daily') {
    // Nächster Kalendertag um 00:00 Ortszeit
    return new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1, 0, 0, 0, 0).getTime();
  }
  if (freq === 'monthly') {
    // Gleicher Tag im Folgemonat (auf Monatsende begrenzt) um 00:00 Ortszeit
    const targetYear = last.getFullYear();
    const targetMonth = last.getMonth() + 1;
    const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
    const day = Math.min(last.getDate(), maxDay);
    return new Date(targetYear, targetMonth, day, 0, 0, 0, 0).getTime();
  }
  // weekly: +7 Kalendertage um 00:00 Ortszeit
  return new Date(last.getFullYear(), last.getMonth(), last.getDate() + 7, 0, 0, 0, 0).getTime();
}

export function isDriveBackupDue(cfg, now = Date.now()) {
  if (!cfg || !cfg.enabled) return false;
  if (!normalizeFolderPath(cfg.folderPath)) return false;
  const nextDue = getNextDueTimestamp(cfg, now);
  return nextDue !== null && now >= nextDue;
}

export function formatDriveDateTimeDE(epochMs) {
  if (!epochMs) return 'noch nie';
  const d = new Date(epochMs);
  if (Number.isNaN(d.getTime())) return 'noch nie';
  return d.toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }) + ' Uhr';
}

export function formatNextDueDE(cfg, now = Date.now()) {
  if (!cfg?.enabled) return 'Deaktiviert';
  const nextDue = getNextDueTimestamp(cfg, now);
  if (nextDue === null) return 'Deaktiviert';
  if (now >= nextDue) return 'Jetzt fällig';
  const d = new Date(nextDue);
  return d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
}

// ---------- Lokale Persistenz (Konfiguration & Session-Token) ----------

export function getDriveBackupConfig() {
  try {
    const raw = JSON.parse(localStorage.getItem(DRIVE_CONFIG_KEY) || '{}');
    return {
      ...DEFAULT_CONFIG,
      ...raw,
      folderPath: normalizeFolderPath(raw.folderPath ?? DEFAULT_CONFIG.folderPath) || DEFAULT_CONFIG.folderPath
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function isDriveBackupEnabled() {
  return Boolean(getDriveBackupConfig().enabled);
}

export function saveDriveBackupConfig(patch) {
  const prev = getDriveBackupConfig();
  const nextFolderPath = patch.folderPath !== undefined
    ? normalizeFolderPath(patch.folderPath)
    : prev.folderPath;

  const next = {
    ...prev,
    ...patch,
    folderPath: nextFolderPath || DEFAULT_CONFIG.folderPath
  };

  // Falls sich der Ordnerpfad geändert hat, gecachte Ordner-ID verwerfen
  if (patch.folderPath !== undefined && next.folderPath !== prev.folderPath && !patch.cachedFolderPath) {
    next.lastFolderId = '';
    next.lastFolderUrl = '';
    next.cachedFolderPath = '';
  }

  try {
    localStorage.setItem(DRIVE_CONFIG_KEY, JSON.stringify(next));
  } catch { /* ignore quota */ }
  return next;
}

export function disconnectDriveBackup() {
  clearDriveSessionToken();
  return saveDriveBackupConfig({
    enabled: false,
    connectedEmail: '',
    lastFolderId: '',
    lastFolderUrl: '',
    cachedFolderPath: '',
    lastError: ''
  });
}

export function storeDriveSessionToken(accessToken, email = '', expiresInSec = 3500) {
  if (!accessToken) return;
  const payload = {
    accessToken,
    email: email || '',
    expiresAt: Date.now() + Math.max(300, Number(expiresInSec) - 120) * 1000
  };
  try {
    sessionStorage.setItem(DRIVE_TOKEN_KEY, JSON.stringify(payload));
  } catch { /* ignore */ }
  if (email) {
    const cfg = getDriveBackupConfig();
    if (cfg.connectedEmail !== email) {
      saveDriveBackupConfig({ connectedEmail: email });
    }
  }
}

export function getDriveSessionToken() {
  try {
    const raw = JSON.parse(sessionStorage.getItem(DRIVE_TOKEN_KEY) || 'null');
    if (raw && raw.accessToken && Number(raw.expiresAt) > Date.now()) {
      return raw.accessToken;
    }
  } catch { /* ignore */ }
  return null;
}

export function clearDriveSessionToken() {
  try { sessionStorage.removeItem(DRIVE_TOKEN_KEY); } catch { /* ignore */ }
}

export function setPendingDriveRedirectAction(action) {
  try {
    if (action) sessionStorage.setItem(DRIVE_REDIRECT_KEY, JSON.stringify({ action, at: Date.now() }));
    else sessionStorage.removeItem(DRIVE_REDIRECT_KEY);
  } catch { /* ignore */ }
}

export function consumePendingDriveRedirectAction() {
  try {
    const raw = JSON.parse(sessionStorage.getItem(DRIVE_REDIRECT_KEY) || 'null');
    sessionStorage.removeItem(DRIVE_REDIRECT_KEY);
    if (raw && raw.action && Date.now() - Number(raw.at || 0) < 10 * 60 * 1000) {
      return raw.action;
    }
  } catch { /* ignore */ }
  return null;
}

// ---------- Google Drive API v3 Client ----------

function escapeDriveQuery(val) {
  return String(val || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

class DriveApiError extends Error {
  constructor(message, code = 'DRIVE_ERROR', status = 0) {
    super(message);
    this.name = 'DriveApiError';
    this.code = code;
    this.status = status;
  }
}

async function driveFetch(url, accessToken, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(options.headers || {})
    }
  });
  if (res.status === 401) {
    clearDriveSessionToken();
    throw new DriveApiError('Google Drive Sitzung abgelaufen – bitte kurz neu verbinden.', 'DRIVE_AUTH_REQUIRED', 401);
  }
  if (!res.ok) {
    let apiMsg = '';
    try {
      const errJson = await res.json();
      apiMsg = errJson?.error?.message || '';
    } catch { /* ignore */ }
    if (res.status === 403) {
      clearDriveSessionToken();
      throw new DriveApiError(
        apiMsg.includes('insufficient')
          ? 'Google Drive Berechtigung fehlt – bitte Drive-Zugriff erneut freigeben.'
          : (apiMsg || 'Kein Zugriff auf Google Drive (HTTP 403).'),
        'DRIVE_FORBIDDEN',
        403
      );
    }
    throw new DriveApiError(apiMsg || `Google Drive Fehler (HTTP ${res.status})`, 'DRIVE_HTTP_ERROR', res.status);
  }
  return res.json();
}

async function verifyFolderExists(accessToken, folderId) {
  if (!folderId) return null;
  try {
    const data = await driveFetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=id,name,trashed,webViewLink`,
      accessToken
    );
    if (data && data.id && !data.trashed) {
      return {
        folderId: data.id,
        folderUrl: data.webViewLink || `https://drive.google.com/drive/folders/${data.id}`
      };
    }
  } catch (err) {
    if (err.code === 'DRIVE_AUTH_REQUIRED' || err.code === 'DRIVE_FORBIDDEN') throw err;
  }
  return null;
}

export async function resolveOrCreateFolderPath(accessToken, rawFolderPath, { cachedFolderPath = '', cachedFolderId = '' } = {}) {
  const segments = splitFolderPath(rawFolderPath);
  const normPath = segments.join('/');
  if (!segments.length) {
    return {
      folderId: 'root',
      folderUrl: 'https://drive.google.com/drive/my-drive',
      folderPath: ''
    };
  }

  // Gecachte Ordner-ID wiederverwenden, falls noch aktiv
  if (cachedFolderId && cachedFolderPath === normPath) {
    const verified = await verifyFolderExists(accessToken, cachedFolderId);
    if (verified) {
      return { ...verified, folderPath: normPath };
    }
  }

  let parentId = 'root';
  let lastLink = '';

  for (const seg of segments) {
    const q = `name = '${escapeDriveQuery(seg)}' and mimeType = 'application/vnd.google-apps.folder' and '${escapeDriveQuery(parentId)}' in parents and trashed = false`;
    const listUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,webViewLink)&spaces=drive&pageSize=5`;
    const listData = await driveFetch(listUrl, accessToken);
    const existing = listData?.files?.[0];

    if (existing?.id) {
      parentId = existing.id;
      lastLink = existing.webViewLink || `https://drive.google.com/drive/folders/${existing.id}`;
    } else {
      const created = await driveFetch(
        'https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink',
        accessToken,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json; charset=UTF-8' },
          body: JSON.stringify({
            name: seg,
            mimeType: 'application/vnd.google-apps.folder',
            parents: [parentId]
          })
        }
      );
      parentId = created.id;
      lastLink = created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`;
    }
  }

  return {
    folderId: parentId,
    folderUrl: lastLink || `https://drive.google.com/drive/folders/${parentId}`,
    folderPath: normPath
  };
}

export async function uploadCsvToDrive({
  accessToken,
  folderPath,
  filename,
  csvContent,
  overwriteExisting = false,
  cachedFolderPath = '',
  cachedFolderId = ''
}) {
  const folder = await resolveOrCreateFolderPath(accessToken, folderPath, { cachedFolderPath, cachedFolderId });

  if (overwriteExisting) {
    const q = `name = '${escapeDriveQuery(filename)}' and '${escapeDriveQuery(folder.folderId)}' in parents and trashed = false`;
    const listUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,webViewLink)&spaces=drive&pageSize=5`;
    const found = await driveFetch(listUrl, accessToken);
    const existingFile = found?.files?.[0];
    if (existingFile?.id) {
      const updated = await driveFetch(
        `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingFile.id)}?uploadType=media&fields=id,name,webViewLink`,
        accessToken,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'text/csv; charset=UTF-8' },
          body: csvContent
        }
      );
      return {
        fileId: updated.id,
        fileName: updated.name || filename,
        fileUrl: updated.webViewLink || `https://drive.google.com/file/d/${updated.id}/view`,
        folderId: folder.folderId,
        folderUrl: folder.folderUrl,
        folderPath: folder.folderPath,
        updatedExisting: true
      };
    }
  }

  const boundary = 'wb_drive_boundary_' + Math.random().toString(36).slice(2);
  const metadata = {
    name: filename,
    mimeType: 'text/csv',
    parents: [folder.folderId],
    description: 'Automatischer CSV-Export aus WOrLdBEReiser Ausgaben (UTF-8, alle Reisedaten)'
  };
  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: text/csv; charset=UTF-8',
    '',
    csvContent,
    `--${boundary}--`
  ].join('\r\n');

  const created = await driveFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body: multipartBody
    }
  );

  return {
    fileId: created.id,
    fileName: created.name || filename,
    fileUrl: created.webViewLink || `https://drive.google.com/file/d/${created.id}/view`,
    folderId: folder.folderId,
    folderUrl: folder.folderUrl,
    folderPath: folder.folderPath,
    updatedExisting: false
  };
}

/**
 * Führt den CSV-Export (immer ALLE Daten der aktiven Reise) auf Google Drive aus
 * und aktualisiert Zeitstempel, Ordner-Cache und Datei-Link.
 */
export async function performDriveBackup({ trip, expenses, accessToken }) {
  if (!trip) throw new Error('Keine aktive Reise ausgewählt.');
  if (!accessToken) {
    throw new DriveApiError('Bitte kurz mit Google Drive verbinden.', 'DRIVE_AUTH_REQUIRED', 401);
  }
  const cfg = getDriveBackupConfig();
  const csvContent = buildTripCsv(trip, expenses || []);
  const filename = buildDriveFilename(trip, cfg.filenameMode, todayISO());

  try {
    const res = await uploadCsvToDrive({
      accessToken,
      folderPath: cfg.folderPath,
      filename,
      csvContent,
      overwriteExisting: cfg.filenameMode === 'overwrite',
      cachedFolderPath: cfg.cachedFolderPath,
      cachedFolderId: cfg.lastFolderId
    });

    const now = Date.now();
    const updatedCfg = saveDriveBackupConfig({
      lastExportAt: now,
      lastExportDate: todayISO(),
      lastTripId: trip.id,
      lastTripName: trip.name || '',
      lastFileName: res.fileName,
      lastFileUrl: res.fileUrl,
      lastFolderId: res.folderId,
      lastFolderUrl: res.folderUrl,
      cachedFolderPath: res.folderPath,
      lastError: ''
    });

    return { ...res, count: (expenses || []).length, config: updatedCfg };
  } catch (err) {
    saveDriveBackupConfig({ lastError: err?.message || 'Upload fehlgeschlagen' });
    throw err;
  }
}
