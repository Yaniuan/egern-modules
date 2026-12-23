const BASE_URL = 'https://webapi.leigod.com';
const VIRTUAL_STATUS_URL = `${BASE_URL}/__egern/status`;
const VIRTUAL_PAUSE_URL = `${BASE_URL}/__egern/pause`;

const DEFAULT_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const HTTP_TIMEOUT_MS = 20000;
const DEFAULT_RANDOM_WINDOW = '03-04';
const MAX_JITTER_SEC = 14;

const SETTINGS = {
  captureEnabled: 'LEIGOD_CAPTURE',
  captureNotify: 'LEIGOD_CAPTURE_NOTIFY',
  pauseEnabled: 'LEIGOD_PAUSE_ENABLED',
  pauseNotify: 'LEIGOD_PAUSE_NOTIFY',
  notifyOnNoop: 'LEIGOD_NOTIFY_ON_NOOP',
  randomSchedule: 'LEIGOD_RANDOM_SCHEDULE',
  randomWindow: 'LEIGOD_RANDOM_WINDOW',
  tokenEnv: 'LEIGOD_TOKEN',
  cookieEnv: 'LEIGOD_COOKIE',
  policy: 'LEIGOD_POLICY',
  syncCode: 'LEIGOD_SYNC_CODE',
  syncUrl: 'LEIGOD_SYNC_URL',
};

const SYNC_MODULE_ID = 'leigod-pause';
const DEFAULT_SYNC_URL = 'https://davflare.anixuan.org';
const SYNC_SCHEMA_VERSION = 1;
const SYNC_HTTP_TIMEOUT_MS = 8000;

const KEYS = {
  accountToken: 'leigod.account_token',
  authUpdatedAt: 'leigod.auth_updated_at',
  lastResult: 'leigod.last_result',
  lastSuccess: 'leigod.last_success',
  lastStats: 'leigod.last_stats',
  dailyPlan: 'leigod.daily_plan',
  captureNoticeState: 'leigod.capture_notice_state',
  syncStatus: 'leigod.sync_status',
  lastSyncedSig: 'leigod.last_synced_sig',
};

function settingEnabled(ctx, name, fallback = true) {
  const v = ctx?.env?.[name];
  if (v == null || String(v).trim() === '') return fallback;
  return !['false', '0', 'no', 'off'].includes(String(v).trim().toLowerCase());
}

function getEnvString(ctx, name) {
  const v = ctx?.env?.[name];
  return typeof v === 'string' ? v.trim() : String(v ?? '').trim();
}

function firstHeader(headers, name) {
  if (!headers) return '';
  try {
    if (typeof headers.get === 'function') {
      const v = headers.get(name);
      if (v) return String(v).trim();
    }
    const lower = name.toLowerCase();
    const k = Object.keys(headers).find((x) => x.toLowerCase() === lower);
    const v = k ? headers[k] : '';
    return Array.isArray(v) ? v.join('; ') : String(v ?? '');
  } catch { return ''; }
}

async function storageGet(ctx, key, fallback = '') {
  if (!ctx?.storage || typeof ctx.storage.get !== 'function') return fallback;
  try { const v = await Promise.resolve(ctx.storage.get(key)); return v == null ? fallback : String(v); } catch { return fallback; }
}

async function storageSet(ctx, key, value) {
  if (!ctx?.storage || typeof ctx.storage.set !== 'function') return;
  try { await Promise.resolve(ctx.storage.set(key, String(value ?? ''))); } catch { /* ignore */ }
}

async function readJSON(ctx, key, fallback) {
  if (!ctx?.storage) return fallback;
  try {
    if (typeof ctx.storage.getJSON === 'function') {
      const v = await Promise.resolve(ctx.storage.getJSON(key));
      return v == null ? fallback : v;
    }
    const raw = await storageGet(ctx, key, '');
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}

async function writeJSON(ctx, key, value) {
  if (!ctx?.storage) return;
  try {
    if (typeof ctx.storage.setJSON === 'function') {
      await Promise.resolve(ctx.storage.setJSON(key, value));
      return;
    }
    await storageSet(ctx, key, JSON.stringify(value));
  } catch { /* ignore */ }
}

function safeNotify(ctx, opts) {
  if (ctx && typeof ctx.notify === 'function') { try { ctx.notify(opts); } catch { /* ignore */ } }
}

function toFiniteNumber(v) {
  return v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
}

function parseJsonSafe(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

async function readBodyTextSafe(msg) {
  if (!msg) return '';
  if (typeof msg.text === 'function') { try { return await msg.text(); } catch { /* fall through */ } }
  if (typeof msg.json === 'function') { try { const p = await msg.json(); return p == null ? '' : JSON.stringify(p); } catch { return ''; } }
  return typeof msg.body === 'string' ? msg.body : '';
}

function isHttpSuccess(resp) {
  const s = Number(resp?.status);
  return Number.isFinite(s) && s >= 200 && s < 300;
}

function formatUtc8(ms) {
  if (!Number.isFinite(ms)) return '--';
  const d = new Date(ms + 8 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

function formatUtc8Seconds(ms) {
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms + 8 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}

function getUtc8DayStartMs(nowMs) {
  return Date.parse(`${formatUtc8(nowMs).slice(0, 10)}T00:00:00+08:00`);
}

function escapeHtml(v) {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function redactSecrets(text, token = '', syncCode = '') {
  let out = String(text ?? '');
  for (const s of [token, syncCode]) {
    if (s && out.includes(s)) out = out.split(s).join('***');
  }
  return out;
}

function sanitizeMessage(raw, fallback = '未知错误') {
  return (String(raw ?? '').trim() || fallback)
    .replace(/(account_token|auth_token|leigod_token|token)\s*[=:]\s*[^;\s,&"']+/gi, '$1=***')
    .slice(0, 160);
}

function parseRandomWindow(raw) {
  const m = String(raw || '').trim().match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
  if (m) {
    const startHour = Number(m[1]); const endHour = Number(m[2]);
    if (Number.isInteger(startHour) && Number.isInteger(endHour) && startHour >= 0 && endHour <= 24 && startHour < endHour) {
      return { startHour, endHour, key: `${String(startHour).padStart(2, '0')}-${String(endHour).padStart(2, '0')}` };
    }
  }
  return { startHour: 3, endHour: 4, key: DEFAULT_RANDOM_WINDOW };
}

function sleepMs(ms) {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

export function extractTokenFromCookie(cookie) {
  const text = String(cookie || '');
  for (const name of ['account_token', 'token', 'auth_token', 'leigod_token']) {
    const m = text.match(new RegExp(`(?:^|[;\\s])${name}=([^;\\s]+)`, 'i'));
    if (m) {
      try { return decodeURIComponent(m[1].trim()); } catch { return m[1].trim(); }
    }
  }
  return '';
}

function getSyncConfig(ctx) {
  const code = getEnvString(ctx, SETTINGS.syncCode);
  if (!code) return null;
  const rawUrl = getEnvString(ctx, SETTINGS.syncUrl) || DEFAULT_SYNC_URL;
  return /^https?:\/\//i.test(rawUrl) ? { baseUrl: rawUrl.replace(/\/+$/, ''), code, moduleId: SYNC_MODULE_ID } : null;
}

function normalizeUsableSuccessRecord(record) {
  if (!record || typeof record !== 'object' || record.ok !== true) return null;
  const hasDate = typeof record.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(record.date) && Number.isFinite(Date.parse(`${record.date}T00:00:00+08:00`));
  const hasAt = typeof record.at === 'string' && Number.isFinite(Date.parse(record.at));
  return hasDate || hasAt ? record : null;
}

function sanitizeSyncSuccessRecord(record, secret = '') {
  const valid = normalizeUsableSuccessRecord(record);
  if (!valid) return null;
  const atMs = typeof valid.at === 'string' ? Date.parse(valid.at) : NaN;
  const hasDate = typeof valid.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valid.date) && Number.isFinite(Date.parse(`${valid.date}T00:00:00+08:00`));
  const date = hasDate ? valid.date : (Number.isFinite(atMs) ? formatUtc8(atMs).slice(0, 10) : '');
  const at = Number.isFinite(atMs) ? new Date(atMs).toISOString() : new Date(`${date}T00:00:00+08:00`).toISOString();
  return {
    at, date, ok: true,
    status: typeof valid.status === 'string' && valid.status ? valid.status : 'success',
    message: redactSecrets(sanitizeMessage(valid.message, ''), '', secret),
  };
}

function sanitizeSyncStats(stats) {
  if (!stats || typeof stats !== 'object' || Array.isArray(stats)) return null;
  const clean = {};
  if (typeof stats.paused === 'boolean') clean.paused = stats.paused;
  if (typeof stats.pauseStatusId === 'string' || typeof stats.pauseStatusId === 'number') clean.pauseStatusId = String(stats.pauseStatusId);
  const remain = toFiniteNumber(stats.lastPauseTime);
  if (remain !== null) clean.lastPauseTime = remain;
  return Object.keys(clean).length > 0 ? clean : null;
}

function sanitizeSyncResultRecord(record, token = '', syncCode = '') {
  if (!record || typeof record !== 'object') return null;
  const atMs = typeof record.at === 'string' ? Date.parse(record.at) : NaN;
  const hasDate = typeof record.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(record.date) && Number.isFinite(Date.parse(`${record.date}T00:00:00+08:00`));
  if (!hasDate && !Number.isFinite(atMs)) return null;
  const date = hasDate ? record.date : formatUtc8(atMs).slice(0, 10);
  const at = Number.isFinite(atMs) ? new Date(atMs).toISOString() : new Date(`${date}T00:00:00+08:00`).toISOString();
  return {
    at,
    date,
    ok: record.ok === true,
    status: typeof record.status === 'string' && record.status ? record.status : (record.ok === true ? 'success' : 'error'),
    message: redactSecrets(sanitizeMessage(record.message, ''), token, syncCode),
  };
}

function computeLocalSyncSignature(lastSuccess, lastResult = null) {
  const s = normalizeUsableSuccessRecord(lastSuccess);
  const r = lastResult && typeof lastResult === 'object' ? lastResult : null;
  const sKey = s ? (Number.isFinite(Date.parse(s.at || '')) ? new Date(Date.parse(s.at)).toISOString() : String(s.date || '')) : '';
  const rKey = r ? `${r.ok === true ? '1' : '0'}:${r.status || ''}:${Number.isFinite(Date.parse(r.at || '')) ? new Date(Date.parse(r.at)).toISOString() : String(r.date || '')}` : '';
  if (!sKey && !rKey) return '';
  return `${sKey}|${rKey}`;
}

export async function pullRemoteCache(ctx, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.get !== 'function') return { used: false, updatedLocal: false, unauthorized: false, reason: 'unconfigured' };
  try {
    const resp = await ctx.http.get(`${config.baseUrl}/api/egern/sync?module=${encodeURIComponent(config.moduleId)}`, {
      headers: { Authorization: `Bearer ${config.code}`, 'X-Egern-Code': config.code, Accept: 'application/json' },
      timeout: SYNC_HTTP_TIMEOUT_MS,
    });
    const status = Number(resp?.status);
    if (status === 401 || status === 403) { await storageSet(ctx, KEYS.syncStatus, 'unauthorized'); return { used: false, updatedLocal: false, unauthorized: true, reason: 'unauthorized' }; }
    if (!isHttpSuccess(resp)) return { used: false, updatedLocal: false, unauthorized: false, reason: status === 404 ? 'not_found' : `http_${status || 'error'}` };
    const parsed = parseJsonSafe(await readBodyTextSafe(resp));
    const payload = (parsed?.ok === true && parsed?.data && typeof parsed.data === 'object') ? parsed.data : parsed;
    if (!payload || payload.version !== SYNC_SCHEMA_VERSION) return { used: false, updatedLocal: false, unauthorized: false, reason: 'invalid_snapshot' };
    const storedToken = await storageGet(ctx, KEYS.accountToken, '');
    const lastSuccess = sanitizeSyncSuccessRecord(payload.lastSuccess, config.code);
    const lastResult = sanitizeSyncResultRecord(payload.lastResult, storedToken, config.code);
    const lastStats = sanitizeSyncStats(payload.lastStats);
    if (!lastSuccess && !lastResult) return { used: false, updatedLocal: false, unauthorized: false, reason: 'invalid_snapshot' };
    const rv = inspectDailyCacheValidity(lastSuccess, lastResult, nowMs);
    const localSuccess = normalizeUsableSuccessRecord(await readJSON(ctx, KEYS.lastSuccess, null));
    let updatedLocal = false;
    if (lastSuccess) {
      const remoteTs = Date.parse(lastSuccess.at);
      const localTs = localSuccess?.at ? Date.parse(localSuccess.at) : -Infinity;
      if (!localSuccess || remoteTs > localTs) {
        await writeJSON(ctx, KEYS.lastSuccess, lastSuccess);
        if (lastStats) await writeJSON(ctx, KEYS.lastStats, lastStats);
        if (rv.isValid) await writeJSON(ctx, KEYS.lastResult, lastSuccess);
        updatedLocal = true;
      }
    }
    if (lastResult) {
      const localResult = await readJSON(ctx, KEYS.lastResult, null);
      const remoteResTs = Date.parse(lastResult.at);
      const localResTs = localResult?.at ? Date.parse(localResult.at) : -Infinity;
      if (!localResult || remoteResTs > localResTs) {
        await writeJSON(ctx, KEYS.lastResult, lastResult);
        updatedLocal = true;
      }
    }
    await storageSet(ctx, KEYS.syncStatus, 'synced');
    if (updatedLocal || rv.isValid) {
      const sig = computeLocalSyncSignature(await readJSON(ctx, KEYS.lastSuccess, null), await readJSON(ctx, KEYS.lastResult, null));
      if (sig) await storageSet(ctx, KEYS.lastSyncedSig, sig);
    }
    return { used: true, updatedLocal, unauthorized: false, validToday: rv.isValid };
  } catch { return { used: false, updatedLocal: false, unauthorized: false, reason: 'network_error' }; }
}

async function backfillRemoteIfNeeded(ctx, lastSuccess, lastResult = null, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.post !== 'function') return { uploaded: false, reason: 'unconfigured' };
  const sig = computeLocalSyncSignature(lastSuccess, lastResult);
  if (!sig) return { uploaded: false, reason: 'empty_local' };
  if ((await storageGet(ctx, KEYS.lastSyncedSig, '')) === sig) return { uploaded: false, reason: 'already_synced' };
  return pushRemoteCache(ctx, lastSuccess, await readJSON(ctx, KEYS.lastStats, null), nowMs, lastResult);
}

// IMPORTANT: Never upload account_token or Cookie to Davflare — status/stats only.
export async function pushRemoteCache(ctx, lastSuccess = null, lastStats = null, nowMs = Date.now(), lastResult = null) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.post !== 'function') return { uploaded: false, reason: 'unconfigured' };
  const storedToken = await storageGet(ctx, KEYS.accountToken, '');
  const cleanSuccess = sanitizeSyncSuccessRecord(lastSuccess, config.code);
  if (cleanSuccess && storedToken && cleanSuccess.message.includes(storedToken)) {
    cleanSuccess.message = redactSecrets(cleanSuccess.message, storedToken, config.code);
  }
  const cleanResult = sanitizeSyncResultRecord(lastResult, storedToken, config.code);
  const cleanStats = sanitizeSyncStats(lastStats);
  if (!cleanSuccess && !cleanResult) return { uploaded: false, reason: 'empty_payload' };
  const primary = (cleanResult && cleanResult.ok === false) ? cleanResult : (cleanSuccess || cleanResult);
  const payload = {
    meta: {
      date: primary.date,
      summary: primary.message,
      checkedIn: Boolean(cleanSuccess && (!cleanResult || cleanResult.ok !== false)),
      hasAuth: false,
    },
    data: {
      version: SYNC_SCHEMA_VERSION,
      updatedAt: new Date(nowMs).toISOString(),
      date: primary.date,
      lastSuccess: cleanSuccess,
      lastResult: cleanResult,
      lastStats: cleanStats,
    },
  };
  try {
    const resp = await ctx.http.post(`${config.baseUrl}/api/egern/sync?module=${encodeURIComponent(config.moduleId)}`, {
      headers: { Authorization: `Bearer ${config.code}`, 'X-Egern-Code': config.code, 'Content-Type': 'application/json; charset=utf-8', Accept: 'application/json' },
      body: JSON.stringify(payload),
      timeout: SYNC_HTTP_TIMEOUT_MS,
    });
    const status = Number(resp?.status);
    if (status === 401 || status === 403) { await storageSet(ctx, KEYS.syncStatus, 'unauthorized'); return { uploaded: false, unauthorized: true, reason: 'unauthorized' }; }
    if (!isHttpSuccess(resp)) return { uploaded: false, reason: `http_${status || 'error'}` };
    await storageSet(ctx, KEYS.syncStatus, 'synced');
    const sig = computeLocalSyncSignature(cleanSuccess, cleanResult);
    if (sig) await storageSet(ctx, KEYS.lastSyncedSig, sig);
    return { uploaded: true, status };
  } catch { return { uploaded: false, reason: 'network_error' }; }
}

async function getOrCreateDailyPlan(ctx, nowMs, randomFn = Math.random) {
  const todayDate = formatUtc8(nowMs).slice(0, 10);
  const window = parseRandomWindow(getEnvString(ctx, SETTINGS.randomWindow));
  const cached = await readJSON(ctx, KEYS.dailyPlan, null);
  if (cached && cached.date === todayDate && cached.window === window.key && Number.isFinite(cached.targetAtMs)) return cached;
  const dayStartMs = getUtc8DayStartMs(nowMs);
  const totalMinutes = (window.endHour - window.startHour) * 60;
  const offsetMin = Math.min(totalMinutes - 1, Math.max(0, Math.floor(randomFn() * totalMinutes)));
  const jitterSec = Math.min(MAX_JITTER_SEC, Math.max(0, Math.floor(randomFn() * (MAX_JITTER_SEC + 1))));
  const targetAtMs = dayStartMs + window.startHour * 3600000 + offsetMin * 60000;
  const plan = { date: todayDate, window: window.key, targetAtMs, targetTime: formatUtc8(targetAtMs).slice(11), jitterSec };
  await writeJSON(ctx, KEYS.dailyPlan, plan);
  return plan;
}

export function inspectDailyCacheValidity(lastSuccess, lastResult, nowMs = Date.now()) {
  const todayDate = formatUtc8(nowMs).slice(0, 10);
  const dayStartMs = getUtc8DayStartMs(nowMs);
  const effectiveSuccess = normalizeUsableSuccessRecord(lastSuccess) || normalizeUsableSuccessRecord(lastResult);
  const successAtMs = effectiveSuccess?.at ? Date.parse(effectiveSuccess.at) : NaN;
  const hasDate = typeof effectiveSuccess?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(effectiveSuccess.date) && Number.isFinite(Date.parse(`${effectiveSuccess.date}T00:00:00+08:00`));
  const successDate = hasDate ? effectiveSuccess.date : (Number.isFinite(successAtMs) ? formatUtc8(successAtMs).slice(0, 10) : '');
  const lastAtMs = lastResult?.at ? Date.parse(lastResult.at) : NaN;
  const lastDate = lastResult?.date || (Number.isFinite(lastAtMs) ? formatUtc8(lastAtMs).slice(0, 10) : '');
  const isValid = Boolean(effectiveSuccess && successDate === todayDate);
  const isExpired = Boolean(effectiveSuccess && successDate !== todayDate);
  const todayFailed = Boolean(lastResult && lastResult.ok === false && lastDate === todayDate);
  const refetchFailed = Boolean(isExpired && todayFailed);
  const validityStatus = isValid ? 'valid' : refetchFailed ? 'expired_refetch_failed' : isExpired ? 'expired' : 'missing';
  const validityLabel = validityStatus === 'valid' ? '有效（今日已查）' : validityStatus === 'expired_refetch_failed' ? '数据已过期 · 检查失败' : validityStatus === 'expired' ? '数据已过期 · 待检查' : '暂无有效数据 · 待检查';
  let expiresAt = null;
  if (isValid) expiresAt = new Date(dayStartMs + 86400000).toISOString();
  return { todayDate, isValid, checkedInToday: isValid, isExpired, isMissing: !effectiveSuccess, todayFailed, refetchFailed, validityStatus, validityLabel, expiresAt, lastSuccess: effectiveSuccess, successAtMs, successDate, lastAtMs, lastDate };
}

async function resolveAccountToken(ctx) {
  const envToken = getEnvString(ctx, SETTINGS.tokenEnv);
  if (envToken) return envToken;
  const envCookieToken = extractTokenFromCookie(getEnvString(ctx, SETTINGS.cookieEnv));
  if (envCookieToken) return envCookieToken;
  return storageGet(ctx, KEYS.accountToken, '');
}

function stableStringify(value) {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'object') return JSON.stringify(String(value).trim());
  if (Array.isArray(value)) return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  const keys = Object.keys(value).sort();
  const parts = [];
  for (const k of keys) {
    const v = value[k];
    if (v === undefined || v === null || v === '') continue;
    const s = stableStringify(v);
    if (s && s !== '""' && s !== '{}') parts.push(`${JSON.stringify(k)}:${s}`);
  }
  return `{${parts.join(',')}}`;
}

function captureFingerprint(meaningful) {
  const text = stableStringify(meaningful);
  if (!text || text === '{}') return '';
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ((c + i) & 0xff), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function parseCaptureNoticeRecord(raw) {
  if (!raw) return { state: '', fp: '', at: 0 };
  if (typeof raw === 'object') {
    return { state: String(raw.state || ''), fp: String(raw.fp || ''), at: Number(raw.at || 0) };
  }
  const text = String(raw).trim();
  if (text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object') {
        return { state: String(parsed.state || ''), fp: String(parsed.fp || ''), at: Number(parsed.at || 0) };
      }
    } catch {}
  }
  return { state: text, fp: '', at: 0 };
}

function leigodCaptureSnapshot(token) {
  const clean = typeof token === 'string' ? token.trim() : '';
  const state = clean ? 'complete' : 'none';
  const fp = clean ? captureFingerprint({ accountToken: clean }) : '';
  return { state, fp };
}

const CAPTURE_NOTICE_RECENT = new WeakMap();

async function emitUnifiedCaptureNotice(ctx, prevSnap, nextSnap, messages) {
  if (nextSnap.state === 'none' || !nextSnap.fp) return;
  const lastNotice = parseCaptureNoticeRecord(await storageGet(ctx, KEYS.captureNoticeState, ''));
  if (prevSnap.state === nextSnap.state && prevSnap.fp === nextSnap.fp) {
    if (lastNotice.state !== nextSnap.state || lastNotice.fp !== nextSnap.fp) {
      await storageSet(ctx, KEYS.captureNoticeState, JSON.stringify({ state: nextSnap.state, fp: nextSnap.fp, at: Date.now() }));
    }
    return;
  }
  if (lastNotice.state === nextSnap.state && lastNotice.fp === nextSnap.fp) return;
  const nowMs = Date.now();
  const noticeKey = `${nextSnap.state}:${nextSnap.fp}`;
  const storeRef = ctx && typeof ctx.storage === 'object' && ctx.storage ? ctx.storage : null;
  if (storeRef) {
    const recent = CAPTURE_NOTICE_RECENT.get(storeRef);
    if (recent && recent.key === noticeKey && nowMs - recent.at < 2000) return;
    CAPTURE_NOTICE_RECENT.set(storeRef, { key: noticeKey, at: nowMs });
  }
  await storageSet(ctx, KEYS.captureNoticeState, JSON.stringify({ state: nextSnap.state, fp: nextSnap.fp, at: nowMs }));
  if (!settingEnabled(ctx, SETTINGS.captureNotify)) return;
  if (prevSnap.state === 'none' && nextSnap.state === 'partial') {
    safeNotify(ctx, messages.partial);
  } else if (nextSnap.state === 'complete' && (prevSnap.state === 'none' || prevSnap.state === 'partial')) {
    safeNotify(ctx, messages.complete);
  } else if (prevSnap.state !== 'none' && prevSnap.state === nextSnap.state && prevSnap.fp !== nextSnap.fp) {
    safeNotify(ctx, messages.updated);
  }
}

async function saveCapturedToken(ctx, token) {
  const clean = String(token || '').trim();
  if (!clean) return;
  const prev = await storageGet(ctx, KEYS.accountToken, '');
  const prevSnap = leigodCaptureSnapshot(prev);
  const nextSnap = leigodCaptureSnapshot(clean);
  if (clean !== prev) {
    await storageSet(ctx, KEYS.accountToken, clean);
    await storageSet(ctx, KEYS.authUpdatedAt, new Date().toISOString());
  }
  await emitUnifiedCaptureNotice(ctx, prevSnap, nextSnap, {
    complete: { title: '雷神加速器凭证抓取完成', body: '已捕获 account_token，后续将定时检查并暂停计时。', sound: false, duration: 6 },
    updated: { title: '雷神加速器凭证已更新', body: '检测到 account_token 变化，已自动更新本地存储。', sound: false, duration: 6 },
  });
}

export async function captureRequest(ctx) {
  if (!settingEnabled(ctx, SETTINGS.captureEnabled)) return;
  const url = String(ctx?.request?.url || '');
  if (!/^https:\/\/(?:webapi\.leigod\.com\/(?!__egern\/)|www\.leigod\.com\/)/i.test(url)) return;
  const cookieToken = extractTokenFromCookie(firstHeader(ctx?.request?.headers, 'cookie'));
  if (cookieToken) { await saveCapturedToken(ctx, cookieToken); return; }
  const json = parseJsonSafe(typeof ctx?.request?.body === 'string' ? ctx.request.body : '');
  if (json && typeof json.account_token === 'string' && json.account_token.trim()) {
    await saveCapturedToken(ctx, json.account_token);
  }
}

export async function captureResponse(ctx) {
  if (!settingEnabled(ctx, SETTINGS.captureEnabled)) return;
  const url = String(ctx?.request?.url || '');
  if (!/^https:\/\/(?:webapi\.leigod\.com\/(?!__egern\/)|www\.leigod\.com\/)/i.test(url)) return;
  const json = parseJsonSafe(await readBodyTextSafe(ctx?.response));
  const token = json?.data?.login_info?.account_token || json?.data?.account_token || '';
  if (typeof token === 'string' && token.trim()) {
    await saveCapturedToken(ctx, token);
  }
}

async function postLeigod(ctx, path, payload) {
  const policy = getEnvString(ctx, SETTINGS.policy);
  const resp = await ctx.http.post(`${BASE_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': DEFAULT_USER_AGENT,
      Referer: 'https://www.leigod.com/',
    },
    body: JSON.stringify(payload),
    timeout: HTTP_TIMEOUT_MS,
    ...(policy ? { policy } : {}),
  });
  return parseJsonSafe(await readBodyTextSafe(resp)) || { code: String(resp?.status || 'net_error'), msg: `HTTP ${resp?.status || '?'}` };
}

async function recordAndNotify(ctx, record, { manual, notifyTitle, shouldNotify }) {
  await writeJSON(ctx, KEYS.lastResult, record);
  const lastStats = await readJSON(ctx, KEYS.lastStats, null);
  if (record?.ok === true) {
    await writeJSON(ctx, KEYS.lastSuccess, record);
    await pushRemoteCache(ctx, record, lastStats, Date.now(), record);
  } else {
    await pushRemoteCache(ctx, await readJSON(ctx, KEYS.lastSuccess, null), lastStats, Date.now(), record);
  }
  const allowNotify = shouldNotify !== undefined ? shouldNotify : (manual || settingEnabled(ctx, SETTINGS.pauseNotify));
  if (allowNotify) {
    safeNotify(ctx, { title: notifyTitle || '雷神加速器时长暂停', body: record.message, sound: record.ok === false, duration: record.ok === false ? 8 : 5 });
  }
  return record;
}

export async function pauseAccount(ctx, options = {}) {
  const { manual = false, nowMs = Date.now() } = options;
  if (!manual && !settingEnabled(ctx, SETTINGS.pauseEnabled)) return { skipped: true, reason: 'disabled' };
  const dateStr = formatUtc8(nowMs).slice(0, 10);
  const atIso = new Date(nowMs).toISOString();

  const token = await resolveAccountToken(ctx);
  if (!token) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'missing_auth', message: '未捕获到雷神 account_token，请开启 MITM 登录 leigod.com 或填写 LEIGOD_TOKEN' }, { manual, notifyTitle: '雷神暂停 · 缺少凭证', shouldNotify: true });
  }

  let infoRes;
  try {
    infoRes = await postLeigod(ctx, '/api/user/info', { account_token: token, lang: 'zh_CN' });
  } catch (err) {
    const errMsg = redactSecrets(sanitizeMessage(err instanceof Error ? err.message : String(err)), token);
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'network_error', message: `查询状态异常：${errMsg}` }, { manual, notifyTitle: '雷神暂停 · 网络异常', shouldNotify: true });
  }
  if (String(infoRes?.code) !== '0') {
    const errMsg = redactSecrets(sanitizeMessage(infoRes?.msg || infoRes?.message || `错误码 ${infoRes?.code}`), token);
    const expired = /过期|token|登录|失效/i.test(errMsg);
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: expired ? 'auth_expired' : 'error', message: `查询状态失败：${errMsg}` }, { manual, notifyTitle: '雷神暂停失败', shouldNotify: true });
  }

  const info = infoRes?.data || {};
  const notifyOnNoop = settingEnabled(ctx, SETTINGS.notifyOnNoop, false);
  if (String(info.pause_status_id) === '1') {
    await writeJSON(ctx, KEYS.lastStats, { paused: true, pauseStatusId: '1', lastPauseTime: toFiniteNumber(info.last_pause_time) });
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: true, status: 'already_paused', message: '加速器已处于暂停状态，无需重复暂停' }, { manual, notifyTitle: '雷神加速器 · 已暂停', shouldNotify: manual || notifyOnNoop });
  }

  let pauseRes;
  try {
    pauseRes = await postLeigod(ctx, '/api/user/pause', { account_token: token, lang: 'zh_CN' });
  } catch (err) {
    const errMsg = redactSecrets(sanitizeMessage(err instanceof Error ? err.message : String(err)), token);
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'network_error', message: `暂停请求异常：${errMsg}` }, { manual, notifyTitle: '雷神暂停 · 网络异常', shouldNotify: true });
  }
  const pMsg = redactSecrets(String(pauseRes?.msg || ''), token);
  const pauseOk = String(pauseRes?.code) === '0' || pMsg === 'OK';
  if (!pauseOk) {
    if (/paused|已经暂停/i.test(pMsg)) {
      await writeJSON(ctx, KEYS.lastStats, { paused: true, pauseStatusId: '1', lastPauseTime: toFiniteNumber(info.last_pause_time) });
      return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: true, status: 'already_paused', message: '加速器已处于暂停状态' }, { manual, notifyTitle: '雷神加速器 · 已暂停', shouldNotify: manual || notifyOnNoop });
    }
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'error', message: `暂停失败：${sanitizeMessage(pMsg || pauseRes?.code)}` }, { manual, notifyTitle: '雷神暂停失败', shouldNotify: true });
  }

  let verifyRes = null;
  try {
    verifyRes = await postLeigod(ctx, '/api/user/info', { account_token: token, lang: 'zh_CN' });
  } catch { /* best-effort verification */ }
  const verifiedPaused = String(verifyRes?.code) === '0' && String(verifyRes?.data?.pause_status_id) === '1';
  await writeJSON(ctx, KEYS.lastStats, { paused: verifiedPaused, pauseStatusId: String(verifyRes?.data?.pause_status_id ?? ''), lastPauseTime: toFiniteNumber(verifyRes?.data?.last_pause_time) });
  const message = verifiedPaused ? '已暂停计时，时长不再扣除' : '暂停接口已返回成功，建议在客户端确认状态';
  return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: true, status: verifiedPaused ? 'paused' : 'pause_requested', message }, { manual, notifyTitle: '雷神加速器已暂停', shouldNotify: manual || settingEnabled(ctx, SETTINGS.pauseNotify) });
}

export async function runScheduledPause(ctx, options = {}) {
  const { nowMs = Date.now(), randomFn = Math.random, sleepFn = sleepMs } = options;
  if (!settingEnabled(ctx, SETTINGS.pauseEnabled)) return { skipped: true, reason: 'disabled' };
  if (settingEnabled(ctx, SETTINGS.randomSchedule, false)) {
    const plan = await getOrCreateDailyPlan(ctx, nowMs, randomFn);
    if (nowMs < plan.targetAtMs) return { skipped: true, reason: 'before_random_target', targetTime: plan.targetTime };
    if (plan.jitterSec > 0) await sleepFn(Math.min(plan.jitterSec, MAX_JITTER_SEC) * 1000);
  }
  return pauseAccount(ctx, { manual: false, nowMs });
}

async function getStatusSnapshot(ctx, nowMs = Date.now(), overrideResult = null) {
  const hasAuth = Boolean(await resolveAccountToken(ctx));
  let storedSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
  let lastResult = overrideResult || (await readJSON(ctx, KEYS.lastResult, null));
  let stats = await readJSON(ctx, KEYS.lastStats, {}) || {};
  const randomEnabled = settingEnabled(ctx, SETTINGS.randomSchedule, false);
  const randomWindow = parseRandomWindow(getEnvString(ctx, SETTINGS.randomWindow)).key;
  let validity = inspectDailyCacheValidity(overrideResult?.ok === true ? overrideResult : storedSuccess, lastResult, nowMs);
  if (!overrideResult && !validity.isValid) {
    const remote = await pullRemoteCache(ctx, nowMs);
    if (remote.updatedLocal) {
      storedSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
      lastResult = await readJSON(ctx, KEYS.lastResult, null);
      stats = await readJSON(ctx, KEYS.lastStats, {}) || {};
      validity = inspectDailyCacheValidity(storedSuccess, lastResult, nowMs);
    } else if (storedSuccess || lastResult) {
      await backfillRemoteIfNeeded(ctx, storedSuccess, lastResult, nowMs);
    }
  } else if (!overrideResult && (storedSuccess || lastResult)) {
    await backfillRemoteIfNeeded(ctx, storedSuccess || validity.lastSuccess, lastResult, nowMs);
  }
  const authUpdatedAtRaw = await storageGet(ctx, KEYS.authUpdatedAt, '');
  const authUpdatedAtMs = authUpdatedAtRaw ? Date.parse(authUpdatedAtRaw) : NaN;
  const isAuthExpiredResult = Boolean(
    lastResult && lastResult.ok === false && (lastResult.status === 'auth_expired' || lastResult.status === 'expired')
  );
  const latestGoodAuthMs = Math.max(
    Number.isFinite(validity.successAtMs) ? validity.successAtMs : 0,
    Number.isFinite(authUpdatedAtMs) ? authUpdatedAtMs : 0,
  );
  const authExpired = Boolean(
    hasAuth &&
    isAuthExpiredResult &&
    (!Number.isFinite(validity.lastAtMs) || latestGoodAuthMs === 0 || validity.lastAtMs >= latestGoodAuthMs)
  );
  let badgeLabel = '待检查'; let badgeTone = 'warn';
  if (validity.checkedInToday) { badgeLabel = stats.paused === false ? '待确认' : '已暂停'; badgeTone = stats.paused === false ? 'warn' : 'ok'; }
  else if (authExpired) { badgeLabel = '凭据失效'; badgeTone = 'error'; }
  else if (validity.todayFailed) { badgeLabel = lastResult?.status === 'missing_auth' ? '未登录' : '检查异常'; badgeTone = 'error'; }
  else if (!hasAuth) { badgeLabel = '未登录'; badgeTone = 'error'; }
  const pauseText = stats.paused === true ? '已暂停' : (stats.paused === false ? '计时中/待确认' : '暂无状态');
  const lastSuccessTimeShort = Number.isFinite(validity.successAtMs) ? (validity.successDate === validity.todayDate ? formatUtc8(validity.successAtMs).slice(11) : formatUtc8(validity.successAtMs).slice(5)) : '--';
  const todayStatusText = validity.checkedInToday ? (validity.lastSuccess?.message || '今日已检查') : authExpired ? '登录态已失效，请重新抓取或登录' : (validity.todayFailed ? (lastResult?.message || '今日异常') : '今日尚未检查');
  const authStatus = authExpired ? '已失效（请重新抓取或登录）' : hasAuth ? '已配置 account_token' : '未捕获凭证';
  const authShortStatus = authExpired ? '已失效' : hasAuth ? '已登录' : '未登录';
  const authTone = authExpired ? 'error' : hasAuth ? 'ok' : 'error';
  return {
    hasAuth, authExpired, checkedInToday: validity.checkedInToday, isExpired: validity.isExpired, validityStatus: validity.validityStatus, validityLabel: validity.validityLabel, lastSuccess: validity.lastSuccess || null, lastSuccessTimeShort, badgeLabel, badgeTone, authStatus, authShortStatus, authTone, statsSummary: pauseText, todayStatusText, lastSummary: lastResult?.message ? `${lastResult.message} (${formatUtc8(validity.lastAtMs || nowMs)})` : '暂无记录', lastSuccessSummary: validity.lastSuccess?.message ? `${validity.lastSuccess.message} (${formatUtc8(validity.successAtMs)})` : '暂无成功记录', randomScheduleEnabled: randomEnabled, randomWindow, syncConfigured: Boolean(getSyncConfig(ctx)), syncStatus: getSyncConfig(ctx) ? (await storageGet(ctx, KEYS.syncStatus, '') || 'ready') : 'disabled',
  };
}

function renderHtmlPage(title, s, actionResult = null) {
  const banner = actionResult
    ? `<div class="banner ${actionResult.ok ? 'ok' : 'error'}">${escapeHtml(actionResult.bannerMessage || actionResult.message)}</div>`
    : (s.authExpired ? '<div class="banner error">登录态已失效，请重新抓取或登录。</div>' : '');
  const dataDate = formatUtc8Seconds(s.lastSuccess?.at ? Date.parse(s.lastSuccess.at) : NaN) || s.lastSuccess?.date || '暂无';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${escapeHtml(title)}</title>
<style>:root{color-scheme:light dark;--bg:#f6f7fb;--card:#fff;--fg:#111827;--muted:#6b7280;--bd:#e5e7eb;--accent:#4f46e5}@media(prefers-color-scheme:dark){:root{--bg:#111318;--card:#1b1f27;--fg:#f3f4f6;--muted:#9ca3af;--bd:#2b313d;--accent:#818cf8}}body{margin:0;padding:20px 16px;font-family:-apple-system,sans-serif;background:var(--bg);color:var(--fg)}.wrap{max-width:480px;margin:0 auto}.card{background:var(--card);border:1px solid var(--bd);border-radius:14px;padding:18px}h1{font-size:18px;margin:0 0 12px}.banner{padding:10px 12px;border-radius:10px;font-size:14px;font-weight:600;margin-bottom:14px}.banner.ok,.ok{color:#15803d}.banner.ok{background:rgba(21,128,61,.12)}.warn{color:#b45309}.banner.error,.error{color:#b91c1c}.banner.error{background:rgba(185,28,28,.12)}.row{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid var(--bd);font-size:14px}.row:last-of-type{border-bottom:none}.k{color:var(--muted)}.v{text-align:right;font-weight:500}.actions{display:flex;gap:10px;margin-top:16px}a.btn{flex:1;text-align:center;padding:10px;border-radius:10px;text-decoration:none;font-size:14px;font-weight:600;background:var(--accent);color:#fff}a.btn.sec{background:transparent;color:var(--fg);border:1px solid var(--bd)}</style></head>
<body><div class="wrap"><div class="card"><h1>${escapeHtml(title)}</h1>${banner}
<div class="row"><span class="k">数据状态</span><span class="v ${escapeHtml(s.badgeTone)}">${escapeHtml(s.validityLabel)}</span></div>
<div class="row"><span class="k">数据日期</span><span class="v">${escapeHtml(dataDate)}</span></div>
<div class="row"><span class="k">登录凭证</span><span class="v ${escapeHtml(s.authTone)}">${escapeHtml(s.authStatus)}</span></div>
<div class="row"><span class="k">暂停状态</span><span class="v">${escapeHtml(s.statsSummary)}</span></div>
<div class="row"><span class="k">上次成功</span><span class="v">${escapeHtml(s.lastSuccessSummary)}</span></div>
<div class="row"><span class="k">最近结果</span><span class="v">${escapeHtml(s.lastSummary)}</span></div>
<div class="actions"><a class="btn" href="${VIRTUAL_PAUSE_URL}">立即检查暂停</a><a class="btn sec" href="${VIRTUAL_STATUS_URL}">刷新</a></div>
</div></div></body></html>`;
}

function wantsJsonResponse(ctx) {
  return /[?&]format=json(?:&|$)/i.test(String(ctx?.request?.url || '')) || (/application\/json/i.test(firstHeader(ctx?.request?.headers, 'accept')) && !/text\/html/i.test(firstHeader(ctx?.request?.headers, 'accept')));
}

function sendSyntheticResponse(ctx, payload) {
  return (ctx && typeof ctx.respond === 'function') ? ctx.respond(payload) : { response: payload };
}

const TONES = {
  ok: { bg: { light: '#E7F6EC', dark: '#163522' }, fg: { light: '#15803D', dark: '#4ADE80' } },
  warn: { bg: { light: '#FEF3C7', dark: '#3D2B10' }, fg: { light: '#B45309', dark: '#FBBF24' } },
  error: { bg: { light: '#FEE2E2', dark: '#451A1A' }, fg: { light: '#B91C1C', dark: '#F87171' } },
};

function makeText(text, font, textColor, extra = {}) {
  return { type: 'text', text: String(text), font, textColor, maxLines: 1, minScale: 0.72, ...extra };
}

function computeRefreshAfter(nowMs, snap) {
  const dayStartMs = getUtc8DayStartMs(nowMs);
  if (snap.checkedInToday) return new Date(dayStartMs + 86400000 + 300000).toISOString();
  return new Date(nowMs + 1800000).toISOString();
}

export async function buildStatusWidget(ctx, nowMs = Date.now(), overrideResult = null) {
  const family = ctx?.widgetFamily || 'systemMedium';
  const snap = await getStatusSnapshot(ctx, nowMs, overrideResult);
  const badgeTone = TONES[snap.badgeTone] || TONES.warn;
  const authTone = TONES[snap.authTone] || TONES.error;
  const refreshAfter = computeRefreshAfter(nowMs, snap);
  const primaryFg = { light: '#111827', dark: '#F3F4F6' };
  const secondaryFg = { light: '#6B7280', dark: '#9CA3AF' };
  const mutedFg = { light: '#9CA3AF', dark: '#6B7280' };
  const accentFg = { light: '#4F46E5', dark: '#818CF8' };

  if (family === 'accessoryInline') return { type: 'widget', refreshAfter, children: [makeText(`雷神 · ${snap.badgeLabel}`, { size: 'caption1', weight: 'medium' }, primaryFg)] };
  if (family === 'accessoryCircular') return { type: 'widget', refreshAfter, padding: 4, children: [{ type: 'stack', direction: 'column', alignItems: 'center', gap: 1, children: [makeText('雷神', { size: 9.5, weight: 'bold' }, accentFg), makeText(snap.badgeLabel, { size: 9.5, weight: 'semibold' }, badgeTone.fg, { minScale: 0.6 })] }] };
  if (family === 'accessoryRectangular') return { type: 'widget', refreshAfter, padding: 6, gap: 3, children: [{ type: 'stack', direction: 'row', alignItems: 'center', gap: 4, children: [makeText('雷神加速器', { size: 11, weight: 'bold' }, primaryFg), { type: 'spacer' }, makeText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg)] }, makeText(`状态：${snap.statsSummary}`, { size: 10 }, primaryFg), makeText(`凭证：${snap.authShortStatus}`, { size: 10 }, secondaryFg)] };

  const isSmall = family === 'systemSmall';
  const isLarge = family === 'systemLarge' || family === 'systemExtraLarge';
  const syncBadge = snap.syncConfigured ? (snap.syncStatus === 'synced' ? 'Davflare 已同步' : snap.syncStatus === 'unauthorized' ? 'Davflare 未授权' : 'Davflare 同步') : '';
  const footerLeft = isSmall ? (syncBadge || '定时暂停时长') : (syncBadge ? `时长暂停 · ${syncBadge}` : '每日 03:00 自动检查');
  const rows = isSmall
    ? [makeText(snap.todayStatusText, { size: 11.5, weight: 'semibold' }, badgeTone.fg, { maxLines: 2 }), makeText(`凭证：${snap.authShortStatus}`, { size: 10.5 }, authTone.fg), makeText(snap.statsSummary, { size: 9.5, family: 'Menlo' }, secondaryFg)]
    : [
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('今日状态', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.todayStatusText, { size: isLarge ? 13 : 12, weight: 'semibold' }, badgeTone.fg, { textAlign: 'right' })] },
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('登录凭证', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.authShortStatus, { size: isLarge ? 13 : 12, weight: 'semibold' }, authTone.fg, { textAlign: 'right' })] },
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('暂停状态', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.statsSummary, { size: isLarge ? 12.5 : 11.5, family: 'Menlo' }, primaryFg, { textAlign: 'right' })] },
        ...(isLarge ? [{ type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('最近执行', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.lastSummary, { size: 12 }, secondaryFg, { textAlign: 'right' })] }] : []),
      ];
  return {
    type: 'widget', refreshAfter,
    padding: isSmall ? [10, 11, 10, 11] : (isLarge ? 14 : [10, 14, 10, 14]),
    gap: isSmall ? 5 : (isLarge ? 10 : 6),
    backgroundColor: { light: '#F6F7FB', dark: '#14161A' },
    children: [
      { type: 'stack', direction: 'row', alignItems: 'center', gap: 6, children: [{ type: 'image', src: 'sf-symbol:pause.circle.fill', color: accentFg, width: isSmall ? 13 : 15, height: isSmall ? 13 : 15 }, makeText(isSmall ? '雷神暂停' : '雷神加速器暂停', { size: isSmall ? 12 : (isLarge ? 15 : 13.5), weight: 'bold' }, primaryFg), { type: 'spacer' }, { type: 'stack', direction: 'row', alignItems: 'center', padding: [2, 6, 2, 6], borderRadius: 999, backgroundColor: badgeTone.bg, children: [makeText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg)] }] },
      { type: 'stack', direction: 'column', gap: isSmall ? 6 : (isLarge ? 10 : 7), padding: isSmall ? [8, 9, 8, 9] : (isLarge ? [12, 14, 12, 14] : [8, 12, 8, 12]), borderRadius: 12, backgroundColor: { light: '#FFFFFF', dark: '#1E2229' }, children: rows },
      { type: 'spacer' },
      { type: 'stack', direction: 'row', alignItems: 'center', children: [makeText(footerLeft, { size: 10 }, mutedFg), { type: 'spacer' }, makeText(snap.isExpired ? `上次 ${snap.lastSuccessTimeShort}` : `刷新 ${formatUtc8(nowMs).slice(11)}`, { size: 10, family: 'Menlo' }, mutedFg)] },
    ],
  };
}

export default async function (ctx = {}) {
  const mode = ctx?.env?.MODE;
  if (mode === 'notification-test') {
    safeNotify(ctx, { title: '雷神加速器通知测试', body: 'Egern 通知脚本已成功运行。', sound: false, duration: 8 });
    return { type: 'widget', children: [{ type: 'text', text: '通知测试已发送', font: { size: 'body', weight: 'semibold' }, textColor: '#24352A' }], backgroundColor: '#E8F3EC', padding: 16 };
  }
  if (mode === 'http-status') {
    const snap = await getStatusSnapshot(ctx);
    return wantsJsonResponse(ctx)
      ? sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify({ ok: true, ...snap }) })
      : sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: renderHtmlPage('雷神加速器暂停 · 状态', snap) });
  }
  if (mode === 'http-pause') {
    const nowMs = Date.now();
    let actionResult;
    try { actionResult = await pauseAccount(ctx, { manual: true, nowMs }); } catch (error) {
      actionResult = { at: new Date(nowMs).toISOString(), date: formatUtc8(nowMs).slice(0, 10), ok: false, status: 'error', message: sanitizeMessage(error instanceof Error ? error.message : String(error)) };
      await writeJSON(ctx, KEYS.lastResult, actionResult);
    }
    const snap = await getStatusSnapshot(ctx, nowMs, actionResult);
    return wantsJsonResponse(ctx)
      ? sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify({ ok: Boolean(actionResult.ok), result: actionResult, status: snap }) })
      : sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: renderHtmlPage('雷神加速器暂停 · 结果', snap, actionResult) });
  }
  if (mode === 'status') return buildStatusWidget(ctx);
  if (mode === 'capture-request') { await captureRequest(ctx); return; }
  if (mode === 'capture-response') { await captureResponse(ctx); return; }
  if (mode === 'pause-manual') return buildStatusWidget(ctx, Date.now(), await pauseAccount(ctx, { manual: true }));
  return runScheduledPause(ctx);
}
