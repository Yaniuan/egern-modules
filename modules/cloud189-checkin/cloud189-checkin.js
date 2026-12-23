const WEB_URL = 'https://cloud.189.cn';
const AUTH_URL = 'https://open.e.189.cn';
const API_URL = 'https://api.cloud.189.cn';
const VIRTUAL_STATUS_URL = `${WEB_URL}/__egern/status`;
const VIRTUAL_CHECKIN_URL = `${WEB_URL}/__egern/checkin`;

const APP_ID = '8025431004';
const DEFAULT_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/87.0.4280.88 Safari/537.36';
const HTTP_TIMEOUT_MS = 20000;
const DEFAULT_RANDOM_WINDOW = '08-11';
const MAX_JITTER_SEC = 14;

const SETTINGS = {
  captureEnabled: 'CLOUD189_CAPTURE',
  captureNotify: 'CLOUD189_CAPTURE_NOTIFY',
  checkinEnabled: 'CLOUD189_CHECKIN_ENABLED',
  checkinNotify: 'CLOUD189_CHECKIN_NOTIFY',
  randomSchedule: 'CLOUD189_RANDOM_SCHEDULE',
  randomWindow: 'CLOUD189_RANDOM_WINDOW',
  accessTokenEnv: 'CLOUD189_ACCESS_TOKEN',
  refreshTokenEnv: 'CLOUD189_REFRESH_TOKEN',
  sessionKeyEnv: 'CLOUD189_SESSION_KEY',
  familiesEnv: 'CLOUD189_FAMILIES',
  policy: 'CLOUD189_POLICY',
  syncCode: 'CLOUD189_SYNC_CODE',
  syncUrl: 'CLOUD189_SYNC_URL',
};

const SYNC_MODULE_ID = 'cloud189-checkin';
const DEFAULT_SYNC_URL = 'https://davflare.anixuan.org';
const SYNC_SCHEMA_VERSION = 1;
const SYNC_HTTP_TIMEOUT_MS = 8000;

const KEYS = {
  accessToken: 'cloud189.access_token',
  refreshToken: 'cloud189.refresh_token',
  sessionKey: 'cloud189.session_key',
  authUpdatedAt: 'cloud189.auth_updated_at',
  lastResult: 'cloud189.last_result',
  lastSuccess: 'cloud189.last_success',
  lastStats: 'cloud189.last_stats',
  dailyPlan: 'cloud189.daily_plan',
  captureNoticeState: 'cloud189.capture_notice_state',
  syncStatus: 'cloud189.sync_status',
  lastSyncedSig: 'cloud189.last_synced_sig',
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
    if (typeof headers.get === 'function') { const v = headers.get(name); if (v) return String(v).trim(); }
    const lower = name.toLowerCase();
    const k = Object.keys(headers).find((x) => x.toLowerCase() === lower);
    const v = k ? headers[k] : '';
    return Array.isArray(v) ? String(v[0] ?? '') : String(v ?? '');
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
    if (typeof ctx.storage.getJSON === 'function') { const v = await Promise.resolve(ctx.storage.getJSON(key)); return v == null ? fallback : v; }
    const raw = await storageGet(ctx, key, '');
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}

async function writeJSON(ctx, key, value) {
  if (!ctx?.storage) return;
  try {
    if (typeof ctx.storage.setJSON === 'function') { await Promise.resolve(ctx.storage.setJSON(key, value)); return; }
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

function sanitizeMessage(raw, fallback = '未知错误') {
  return (String(raw ?? '').trim() || fallback).replace(/(accessToken|refreshToken|sessionKey)\s*[=:]\s*[^;\s,&]+/gi, '$1=***').slice(0, 160);
}

function redactSyncSecret(text, secret) {
  const out = String(text ?? '');
  return (!secret || !out.includes(secret)) ? out : out.split(secret).join('***');
}

function parseRandomWindow(raw) {
  const m = String(raw || '').trim().match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
  if (m) {
    const startHour = Number(m[1]); const endHour = Number(m[2]);
    if (Number.isInteger(startHour) && Number.isInteger(endHour) && startHour >= 0 && endHour <= 24 && startHour < endHour) {
      return { startHour, endHour, key: `${String(startHour).padStart(2, '0')}-${String(endHour).padStart(2, '0')}` };
    }
  }
  return { startHour: 8, endHour: 11, key: DEFAULT_RANDOM_WINDOW };
}

function sleepMs(ms) {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

function fmtSize(bytes) {
  const n = toFiniteNumber(bytes);
  if (n === null || n <= 0) return '未知';
  const gb = n / 1024 / 1024 / 1024;
  return gb >= 1024 ? `${(gb / 1024).toFixed(2)} TB` : `${gb.toFixed(2)} GB`;
}

function parseFamilies(raw) {
  const text = String(raw || '').trim();
  if (!text) return [];
  if (text.startsWith('[')) {
    const arr = parseJsonSafe(text);
    return Array.isArray(arr) ? arr.map((x) => String(x || '').trim()).filter(Boolean) : [];
  }
  return text.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
}

function encodeQuery(obj) {
  return Object.entries(obj).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&');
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
  return { at, date, ok: true, status: typeof valid.status === 'string' && valid.status ? valid.status : 'success', alreadySignedIn: Boolean(valid.alreadySignedIn), message: redactSyncSecret(sanitizeMessage(valid.message, ''), secret) };
}

function sanitizeSyncStats(stats) {
  if (!stats || typeof stats !== 'object' || Array.isArray(stats)) return null;
  const clean = {};
  for (const k of ['bonusMb', 'usedBytes', 'totalBytes']) {
    const n = toFiniteNumber(stats[k]);
    if (n !== null) clean[k] = n;
  }
  return Object.keys(clean).length > 0 ? clean : null;
}

function parseTimestampMs(iso) {
  if (typeof iso !== 'string' || !iso) return -Infinity;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : -Infinity;
}

function getSuccessTimestampMs(record) {
  const v = normalizeUsableSuccessRecord(record);
  if (!v) return -Infinity;
  const atMs = parseTimestampMs(v.at);
  return Number.isFinite(atMs) ? atMs : parseTimestampMs(v.date ? `${v.date}T00:00:00+08:00` : '');
}

async function buildEffectiveAuth(ctx) {
  const [stAt, stRt, stSk] = await Promise.all([
    storageGet(ctx, KEYS.accessToken, ''),
    storageGet(ctx, KEYS.refreshToken, ''),
    storageGet(ctx, KEYS.sessionKey, ''),
  ]);
  const accessToken = getEnvString(ctx, SETTINGS.accessTokenEnv) || stAt;
  const refreshToken = getEnvString(ctx, SETTINGS.refreshTokenEnv) || stRt;
  const sessionKey = getEnvString(ctx, SETTINGS.sessionKeyEnv) || stSk;
  const isComplete = Boolean(accessToken || refreshToken || sessionKey);
  return { accessToken, refreshToken, sessionKey, isComplete };
}

function computeLocalSyncSignature(lastSuccess, authUpdatedAt = '') {
  const c = normalizeUsableSuccessRecord(lastSuccess);
  let s = '';
  if (c) { const m = typeof c.at === 'string' ? Date.parse(c.at) : NaN; s = Number.isFinite(m) ? new Date(m).toISOString() : (typeof c.date === 'string' ? c.date : ''); }
  const a = parseTimestampMs(authUpdatedAt);
  const ast = Number.isFinite(a) ? new Date(a).toISOString() : '';
  return (s || ast) ? `${s}|${ast}` : '';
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
    const lastSuccess = sanitizeSyncSuccessRecord(payload.lastSuccess, config.code);
    const lastStats = sanitizeSyncStats(payload.lastStats);
    const tokens = payload.tokens && typeof payload.tokens === 'object' ? payload.tokens : null;
    const authUpdatedAt = Number.isFinite(parseTimestampMs(payload.authUpdatedAt)) ? new Date(parseTimestampMs(payload.authUpdatedAt)).toISOString() : (payload.updatedAt || new Date().toISOString());
    if (!lastSuccess && !tokens) return { used: false, updatedLocal: false, unauthorized: false, reason: 'invalid_snapshot' };
    let updatedLocal = false; let validToday = false;
    if (lastSuccess) {
      const localSuccess = normalizeUsableSuccessRecord(await readJSON(ctx, KEYS.lastSuccess, null));
      const rv = inspectDailyCacheValidity(lastSuccess, null, nowMs);
      validToday = rv.isValid;
      if (!localSuccess || getSuccessTimestampMs(lastSuccess) > getSuccessTimestampMs(localSuccess)) {
        await writeJSON(ctx, KEYS.lastSuccess, lastSuccess);
        if (lastStats) await writeJSON(ctx, KEYS.lastStats, lastStats);
        if (rv.isValid) await writeJSON(ctx, KEYS.lastResult, lastSuccess);
        updatedLocal = true;
      }
    }
    if (tokens && (tokens.accessToken || tokens.refreshToken || tokens.sessionKey)) {
      const localAuth = await buildEffectiveAuth(ctx);
      if (!localAuth.isComplete || parseTimestampMs(authUpdatedAt) > parseTimestampMs(await storageGet(ctx, KEYS.authUpdatedAt, ''))) {
        if (tokens.accessToken) await storageSet(ctx, KEYS.accessToken, tokens.accessToken);
        if (tokens.refreshToken) await storageSet(ctx, KEYS.refreshToken, tokens.refreshToken);
        if (tokens.sessionKey) await storageSet(ctx, KEYS.sessionKey, tokens.sessionKey);
        await storageSet(ctx, KEYS.authUpdatedAt, authUpdatedAt);
        updatedLocal = true;
      }
    }
    await storageSet(ctx, KEYS.syncStatus, 'synced');
    if (updatedLocal || validToday) {
      const sig = computeLocalSyncSignature(await readJSON(ctx, KEYS.lastSuccess, null), await storageGet(ctx, KEYS.authUpdatedAt, ''));
      if (sig) await storageSet(ctx, KEYS.lastSyncedSig, sig);
    }
    return { used: true, updatedLocal, unauthorized: false, validToday };
  } catch { return { used: false, updatedLocal: false, unauthorized: false, reason: 'network_error' }; }
}

async function backfillRemoteIfNeeded(ctx, lastSuccess, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.post !== 'function') return { uploaded: false, reason: 'unconfigured' };
  if (!inspectDailyCacheValidity(lastSuccess, null, nowMs).isValid) return { uploaded: false, reason: 'not_valid_today' };
  const sig = computeLocalSyncSignature(lastSuccess, await storageGet(ctx, KEYS.authUpdatedAt, ''));
  if (!sig || (await storageGet(ctx, KEYS.lastSyncedSig, '')) === sig) return { uploaded: false, reason: 'already_synced' };
  return pushRemoteCache(ctx, lastSuccess, await readJSON(ctx, KEYS.lastStats, null), nowMs);
}

export async function pushRemoteCache(ctx, lastSuccess = null, lastStats = null, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.post !== 'function') return { uploaded: false, reason: 'unconfigured' };
  const cleanSuccess = sanitizeSyncSuccessRecord(lastSuccess, config.code);
  const cleanStats = sanitizeSyncStats(lastStats);
  const [at, rt, sk, authUpdatedAt] = await Promise.all([
    storageGet(ctx, KEYS.accessToken, ''),
    storageGet(ctx, KEYS.refreshToken, ''),
    storageGet(ctx, KEYS.sessionKey, ''),
    storageGet(ctx, KEYS.authUpdatedAt, ''),
  ]);
  const hasAuth = Boolean(at || rt || sk);
  if (!cleanSuccess && !hasAuth) return { uploaded: false, reason: 'empty_payload' };
  const payload = {
    meta: { date: cleanSuccess?.date || null, summary: cleanSuccess?.message || (hasAuth ? '已同步登录态' : null), checkedIn: Boolean(cleanSuccess), hasAuth },
    data: { version: SYNC_SCHEMA_VERSION, updatedAt: new Date(nowMs).toISOString(), date: cleanSuccess?.date || null, lastSuccess: cleanSuccess, lastStats: cleanStats, tokens: hasAuth ? { accessToken: at || null, refreshToken: rt || null, sessionKey: sk || null } : null, authUpdatedAt: hasAuth ? (authUpdatedAt || new Date(nowMs).toISOString()) : null },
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
    const sig = computeLocalSyncSignature(lastSuccess, authUpdatedAt);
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
  const validityLabel = validityStatus === 'valid' ? '有效（今日已签）' : validityStatus === 'expired_refetch_failed' ? '数据已过期 · 重新抓取失败（保留上次成功数据）' : validityStatus === 'expired' ? '数据已过期 · 待重新抓取' : '暂无有效数据 · 待抓取';
  let expiresAt = null;
  if (isValid) expiresAt = new Date(dayStartMs + 86400000).toISOString();
  return { todayDate, isValid, checkedInToday: isValid, isExpired, isMissing: !effectiveSuccess, todayFailed, refetchFailed, validityStatus, validityLabel, expiresAt, lastSuccess: effectiveSuccess, successAtMs, successDate, lastAtMs, lastDate };
}

export async function runScheduledCheckin(ctx, options = {}) {
  const { nowMs = Date.now(), randomFn = Math.random, sleepFn = sleepMs } = options;
  if (!settingEnabled(ctx, SETTINGS.checkinEnabled)) return { skipped: true, reason: 'disabled' };
  let validity = inspectDailyCacheValidity(await readJSON(ctx, KEYS.lastSuccess, null), await readJSON(ctx, KEYS.lastResult, null), nowMs);
  if (validity.isValid) { await backfillRemoteIfNeeded(ctx, validity.lastSuccess, nowMs); return { skipped: true, reason: 'already_checked_in', date: validity.todayDate }; }
  const remote = await pullRemoteCache(ctx, nowMs);
  if (remote.updatedLocal) {
    validity = inspectDailyCacheValidity(await readJSON(ctx, KEYS.lastSuccess, null), await readJSON(ctx, KEYS.lastResult, null), nowMs);
    if (validity.isValid) return { skipped: true, reason: 'already_checked_in', date: validity.todayDate, fromRemoteCache: true };
  }
  if (settingEnabled(ctx, SETTINGS.randomSchedule, true)) {
    const plan = await getOrCreateDailyPlan(ctx, nowMs, randomFn);
    if (nowMs < plan.targetAtMs) return { skipped: true, reason: 'before_random_target', date: validity.todayDate, targetTime: plan.targetTime, targetAtMs: plan.targetAtMs };
    if (plan.jitterSec > 0) await sleepFn(Math.min(plan.jitterSec, MAX_JITTER_SEC) * 1000);
  }
  return checkin(ctx, { manual: false, nowMs, sleepFn });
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

function cloud189CaptureSnapshot(tokens) {
  const accessToken = typeof tokens?.accessToken === 'string' ? tokens.accessToken.trim() : '';
  const refreshToken = typeof tokens?.refreshToken === 'string' ? tokens.refreshToken.trim() : '';
  const sessionKey = typeof tokens?.sessionKey === 'string' ? tokens.sessionKey.trim() : '';
  const state = (accessToken || sessionKey) ? 'complete' : (refreshToken ? 'partial' : 'none');
  const fp = state === 'none' ? '' : captureFingerprint({ accessToken, refreshToken, sessionKey });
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

async function saveCapturedTokens(ctx, { accessToken = '', refreshToken = '', sessionKey = '' }) {
  const cleanAt = typeof accessToken === 'string' ? accessToken.trim() : '';
  const cleanRt = typeof refreshToken === 'string' ? refreshToken.trim() : '';
  const cleanSk = typeof sessionKey === 'string' ? sessionKey.trim() : '';
  if (!cleanAt && !cleanRt && !cleanSk) return;

  const prevTokens = {
    accessToken: await storageGet(ctx, KEYS.accessToken, ''),
    refreshToken: await storageGet(ctx, KEYS.refreshToken, ''),
    sessionKey: await storageGet(ctx, KEYS.sessionKey, ''),
  };
  const nextTokens = {
    accessToken: cleanAt || prevTokens.accessToken,
    refreshToken: cleanRt || prevTokens.refreshToken,
    sessionKey: cleanSk || prevTokens.sessionKey,
  };
  const prevSnap = cloud189CaptureSnapshot(prevTokens);
  const nextSnap = cloud189CaptureSnapshot(nextTokens);
  const meaningfulChanged = prevSnap.state !== nextSnap.state || prevSnap.fp !== nextSnap.fp;

  if (cleanAt && cleanAt !== prevTokens.accessToken) await storageSet(ctx, KEYS.accessToken, cleanAt);
  if (cleanRt && cleanRt !== prevTokens.refreshToken) await storageSet(ctx, KEYS.refreshToken, cleanRt);
  if (cleanSk && cleanSk !== prevTokens.sessionKey) await storageSet(ctx, KEYS.sessionKey, cleanSk);
  if (meaningfulChanged) {
    await storageSet(ctx, KEYS.authUpdatedAt, new Date().toISOString());
  }
  await emitUnifiedCaptureNotice(ctx, prevSnap, nextSnap, {
    partial: { title: '天翼云盘登录态抓取进行中', body: '已捕获 refreshToken，请继续访问天翼云盘以补齐访问凭证。', sound: false, duration: 6 },
    complete: { title: '天翼云盘登录态抓取完成', body: '已捕获登录凭证，后续将自动执行每日签到。', sound: false, duration: 6 },
    updated: { title: '天翼云盘登录态已更新', body: '检测到登录凭证变化，已自动更新本地存储。', sound: false, duration: 6 },
  });
  if (meaningfulChanged && nextSnap.state === 'complete') {
    await pushRemoteCache(ctx, await readJSON(ctx, KEYS.lastSuccess, null), await readJSON(ctx, KEYS.lastStats, null));
  }
}

export async function captureRequest(ctx) {
  if (!settingEnabled(ctx, SETTINGS.captureEnabled)) return;
  const url = String(ctx?.request?.url || '');
  if (!/^https:\/\/(?:cloud\.189\.cn\/(?!__egern\/)|api\.cloud\.189\.cn\/|open\.e\.189\.cn\/)/i.test(url)) return;
  const q = url.includes('?') ? url.slice(url.indexOf('?') + 1) : '';
  const body = typeof ctx?.request?.body === 'string' ? ctx.request.body : '';
  const merged = `${q}&${body}`;
  const atM = merged.match(/(?:^|[?&])accessToken=([^&\s#]+)/i);
  const rtM = merged.match(/(?:^|[?&])refreshToken=([^&\s#]+)/i);
  const skM = merged.match(/(?:^|[?&])sessionKey=([^&\s#]+)/i);
  if (atM || rtM || skM) {
    await saveCapturedTokens(ctx, {
      accessToken: atM ? decodeURIComponent(atM[1]) : '',
      refreshToken: rtM ? decodeURIComponent(rtM[1]) : '',
      sessionKey: skM ? decodeURIComponent(skM[1]) : '',
    });
  }
}

export async function captureResponse(ctx) {
  if (!settingEnabled(ctx, SETTINGS.captureEnabled)) return;
  const url = String(ctx?.request?.url || '');
  if (!/^https:\/\/(?:cloud\.189\.cn\/(?!__egern\/)|api\.cloud\.189\.cn\/|open\.e\.189\.cn\/)/i.test(url)) return;
  const json = parseJsonSafe(await readBodyTextSafe(ctx?.response));
  if (!json || typeof json !== 'object') return;
  const at = typeof json.accessToken === 'string' ? json.accessToken : '';
  const rt = typeof json.refreshToken === 'string' ? json.refreshToken : '';
  const sk = typeof json.sessionKey === 'string' ? json.sessionKey : '';
  if (at || rt || sk) await saveCapturedTokens(ctx, { accessToken: at, refreshToken: rt, sessionKey: sk });
}

function readSize(info) {
  for (const node of [info?.userSizeInfo, info?.netdiskInfo, info]) {
    if (node && (node.totalSize || node.maxSize)) {
      return { usedBytes: Number(node.fileSize ?? node.usedSize ?? 0), totalBytes: Number(node.totalSize ?? node.maxSize ?? 0) };
    }
  }
  return { usedBytes: 0, totalBytes: 0 };
}

async function resolveSessionKey(ctx, auth, nowMs) {
  const policy = getEnvString(ctx, SETTINGS.policy);
  const headers = { 'User-Agent': DEFAULT_USER_AGENT, Accept: 'application/json;charset=UTF-8', Referer: `${WEB_URL}/web/main/` };
  const opts = { headers, timeout: HTTP_TIMEOUT_MS, ...(policy ? { policy } : {}) };

  const fetchSk = async (at) => {
    const q = encodeQuery({ appId: APP_ID, clientType: 'TELEPC', version: '6.2', channelId: 'web_cloud.189.cn', rand: nowMs, accessToken: at });
    const resp = await ctx.http.get(`${API_URL}/getSessionForPC.action?${q}`, opts);
    return parseJsonSafe(await readBodyTextSafe(resp)) || {};
  };

  if (auth.accessToken) {
    let j = await fetchSk(auth.accessToken);
    if (j.sessionKey) {
      await storageSet(ctx, KEYS.sessionKey, j.sessionKey);
      return { ok: true, sessionKey: j.sessionKey };
    }
    if (auth.refreshToken && typeof ctx.http.post === 'function') {
      const rfBody = encodeQuery({ clientId: APP_ID, refreshToken: auth.refreshToken, grantType: 'refresh_token', format: 'json' });
      const rfResp = await ctx.http.post(`${AUTH_URL}/api/oauth2/refreshToken.do`, {
        headers: { 'User-Agent': DEFAULT_USER_AGENT, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: rfBody,
        timeout: HTTP_TIMEOUT_MS,
        ...(policy ? { policy } : {}),
      });
      const rfJson = parseJsonSafe(await readBodyTextSafe(rfResp)) || {};
      if (rfJson.accessToken) {
        const nextRt = rfJson.refreshToken || auth.refreshToken;
        await storageSet(ctx, KEYS.accessToken, rfJson.accessToken);
        await storageSet(ctx, KEYS.refreshToken, nextRt);
        await storageSet(ctx, KEYS.authUpdatedAt, new Date(nowMs).toISOString());
        j = await fetchSk(rfJson.accessToken);
        if (j.sessionKey) {
          await storageSet(ctx, KEYS.sessionKey, j.sessionKey);
          return { ok: true, sessionKey: j.sessionKey };
        }
      }
    }
    if (auth.sessionKey) return { ok: true, sessionKey: auth.sessionKey };
    return { ok: false, error: sanitizeMessage(j.res_message || j.errorMsg || j.res_code || 'accessToken 已失效') };
  }

  if (auth.refreshToken && typeof ctx.http.post === 'function') {
    const rfBody = encodeQuery({ clientId: APP_ID, refreshToken: auth.refreshToken, grantType: 'refresh_token', format: 'json' });
    const rfResp = await ctx.http.post(`${AUTH_URL}/api/oauth2/refreshToken.do`, {
      headers: { 'User-Agent': DEFAULT_USER_AGENT, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: rfBody,
      timeout: HTTP_TIMEOUT_MS,
      ...(policy ? { policy } : {}),
    });
    const rfJson = parseJsonSafe(await readBodyTextSafe(rfResp)) || {};
    if (rfJson.accessToken) {
      await storageSet(ctx, KEYS.accessToken, rfJson.accessToken);
      if (rfJson.refreshToken) await storageSet(ctx, KEYS.refreshToken, rfJson.refreshToken);
      await storageSet(ctx, KEYS.authUpdatedAt, new Date(nowMs).toISOString());
      const j = await fetchSk(rfJson.accessToken);
      if (j.sessionKey) {
        await storageSet(ctx, KEYS.sessionKey, j.sessionKey);
        return { ok: true, sessionKey: j.sessionKey };
      }
    }
  }

  if (auth.sessionKey) return { ok: true, sessionKey: auth.sessionKey };
  return { ok: false, error: '无法换取有效 sessionKey' };
}

async function recordAndNotify(ctx, record, { manual, notifyTitle }) {
  await writeJSON(ctx, KEYS.lastResult, record);
  if (record?.ok === true) {
    await writeJSON(ctx, KEYS.lastSuccess, record);
    await pushRemoteCache(ctx, record, await readJSON(ctx, KEYS.lastStats, null));
  }
  if (manual || settingEnabled(ctx, SETTINGS.checkinNotify)) {
    safeNotify(ctx, { title: notifyTitle || '天翼云盘签到', body: record.message, sound: record.ok === false, duration: record.ok === false ? 8 : 5 });
  }
  return record;
}

export async function checkin(ctx, options = {}) {
  const { manual = false, nowMs = Date.now(), sleepFn = sleepMs } = options;
  if (!manual && !settingEnabled(ctx, SETTINGS.checkinEnabled)) return { skipped: true, reason: 'disabled' };
  const dateStr = formatUtc8(nowMs).slice(0, 10);
  const atIso = new Date(nowMs).toISOString();

  let auth = await buildEffectiveAuth(ctx);
  if (!auth.isComplete && getSyncConfig(ctx)) {
    const pulled = await pullRemoteCache(ctx, nowMs);
    if (pulled.updatedLocal) auth = await buildEffectiveAuth(ctx);
  }
  if (!auth.isComplete) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'missing_auth', message: '未捕获到天翼云盘授权（accessToken/refreshToken/sessionKey），请开启 MITM 访问 cloud.189.cn 或填写模块环境变量' }, { manual, notifyTitle: '天翼云盘签到 · 缺少授权' });
  }

  let skRes;
  try {
    skRes = await resolveSessionKey(ctx, auth, nowMs);
  } catch (err) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'network_error', message: `网络异常：${sanitizeMessage(err instanceof Error ? err.message : String(err))}` }, { manual, notifyTitle: '天翼云盘签到 · 网络异常' });
  }
  if (!skRes.ok) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'auth_expired', message: `天翼云盘授权已失效：${skRes.error}` }, { manual, notifyTitle: '天翼云盘签到 · 授权失效' });
  }

  const policy = getEnvString(ctx, SETTINGS.policy);
  const getOpts = { headers: { 'User-Agent': DEFAULT_USER_AGENT, Accept: 'application/json;charset=UTF-8', Referer: `${WEB_URL}/web/main/` }, timeout: HTTP_TIMEOUT_MS, ...(policy ? { policy } : {}) };
  const apiGet = async (host, path, params = {}) => parseJsonSafe(await readBodyTextSafe(await ctx.http.get(`${host}${path}?${encodeQuery({ ...params, sessionKey: skRes.sessionKey })}`, getOpts))) || {};

  let size = { usedBytes: 0, totalBytes: 0 };
  try {
    size = readSize(await apiGet(WEB_URL, '/api/portal/getUserSizeInfo.action'));
  } catch { /* best-effort initial size query */ }
  let bonusMb = 0;
  let status = 'success';
  const parts = [];

  try {
    const signRes = await apiGet(WEB_URL, '/mkt/userSign.action', { rand: nowMs, clientType: 'TELEANDROID', version: '9.0.6', model: 'KB2000' });
    if (signRes.errorCode) return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'error', message: `个人签到失败：${sanitizeMessage(signRes.errorMsg || signRes.errorCode)}` }, { manual, notifyTitle: '天翼云盘签到失败' });
    if (signRes.isSign) { status = 'already'; parts.push('个人今日已签'); }
    else {
      const bonus = toFiniteNumber(signRes.netdiskBonus) || 0;
      bonusMb += bonus;
      parts.push(bonus > 0 ? `个人 +${bonus}M` : '个人签到完成');
    }
  } catch (err) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'error', message: `个人签到异常：${sanitizeMessage(err instanceof Error ? err.message : String(err))}` }, { manual, notifyTitle: '天翼云盘签到失败' });
  }

  const families = parseFamilies(getEnvString(ctx, SETTINGS.familiesEnv));
  if (families.length > 0) {
    try {
      const famListRes = await apiGet(API_URL, '/open/family/manage/getFamilyList.action');
      const list = Array.isArray(famListRes.familyInfoResp) ? famListRes.familyInfoResp : [];
      const target = list.find((f) => families.includes(String(f.remarkName || ''))) || list[0];
      if (target?.familyId) {
        const fRes = await apiGet(API_URL, '/open/family/manage/exeFamilyUserSign.action', { familyId: target.familyId });
        if (!fRes.signStatus && Number(fRes.bonusSpace) > 0) {
          bonusMb += Number(fRes.bonusSpace);
          parts.push(`家庭 +${fRes.bonusSpace}M`);
        } else {
          parts.push('家庭已签');
        }
      }
    } catch { /* best-effort */ }
  }

  await sleepFn(1000);
  try {
    const after = readSize(await apiGet(WEB_URL, '/api/portal/getUserSizeInfo.action'));
    if (after.totalBytes > 0) size = after;
  } catch { /* ignore */ }

  const stats = { bonusMb, usedBytes: size.usedBytes, totalBytes: size.totalBytes };
  await writeJSON(ctx, KEYS.lastStats, stats);
  const sizeText = size.totalBytes > 0 ? `容量 ${fmtSize(size.usedBytes)} / ${fmtSize(size.totalBytes)}` : '';
  const message = [...parts, sizeText].filter(Boolean).join(' · ');
  return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: true, status, alreadySignedIn: status === 'already', bonusMb, message }, { manual, notifyTitle: '天翼云盘签到' });
}

async function getStatusSnapshot(ctx, nowMs = Date.now(), overrideResult = null) {
  let auth = await buildEffectiveAuth(ctx);
  let storedSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
  let lastResult = overrideResult || (await readJSON(ctx, KEYS.lastResult, null));
  let stats = await readJSON(ctx, KEYS.lastStats, {}) || {};
  const dailyPlan = await readJSON(ctx, KEYS.dailyPlan, null);
  const randomEnabled = settingEnabled(ctx, SETTINGS.randomSchedule, true);
  const randomWindow = parseRandomWindow(getEnvString(ctx, SETTINGS.randomWindow)).key;
  let validity = inspectDailyCacheValidity(overrideResult?.ok === true ? overrideResult : storedSuccess, lastResult, nowMs);
  if (!overrideResult && (!validity.isValid || !auth.isComplete)) {
    const remote = await pullRemoteCache(ctx, nowMs);
    if (remote.updatedLocal) {
      auth = await buildEffectiveAuth(ctx);
      storedSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
      lastResult = await readJSON(ctx, KEYS.lastResult, null);
      stats = await readJSON(ctx, KEYS.lastStats, {}) || {};
      validity = inspectDailyCacheValidity(storedSuccess, lastResult, nowMs);
    }
  } else if (!overrideResult && validity.isValid) {
    await backfillRemoteIfNeeded(ctx, validity.lastSuccess, nowMs);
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
    auth.isComplete &&
    isAuthExpiredResult &&
    (!Number.isFinite(validity.lastAtMs) || latestGoodAuthMs === 0 || validity.lastAtMs >= latestGoodAuthMs)
  );
  const plannedTime = !validity.checkedInToday && randomEnabled && dailyPlan?.date === validity.todayDate && dailyPlan?.targetTime ? dailyPlan.targetTime : null;
  let badgeLabel = '待签到'; let badgeTone = 'warn';
  if (validity.checkedInToday) { badgeLabel = '今日已签'; badgeTone = 'ok'; }
  else if (authExpired) { badgeLabel = '登录失效'; badgeTone = 'error'; }
  else if (validity.refetchFailed) { badgeLabel = '已过期·失败'; badgeTone = 'error'; }
  else if (validity.todayFailed) { badgeLabel = lastResult?.status === 'missing_auth' ? '未登录' : '签到异常'; badgeTone = 'error'; }
  else if (!auth.isComplete) { badgeLabel = '未登录'; badgeTone = 'error'; }
  else if (validity.isExpired) { badgeLabel = '数据已过期'; badgeTone = 'warn'; }
  const totalBytes = toFiniteNumber(stats.totalBytes);
  const statsSummary = totalBytes && totalBytes > 0 ? `${fmtSize(stats.usedBytes)} / ${fmtSize(totalBytes)}` : '暂无容量统计';
  const lastSuccessTimeShort = Number.isFinite(validity.successAtMs) ? (validity.successDate === validity.todayDate ? formatUtc8(validity.successAtMs).slice(11) : formatUtc8(validity.successAtMs).slice(5)) : '--';
  const todayStatusText = validity.checkedInToday ? (validity.lastSuccess?.message || '今日已签') : authExpired ? '登录态已失效，请重新抓取或登录' : plannedTime ? `今日计划 ${plannedTime} 签到` : (validity.todayFailed ? (lastResult?.message || '今日异常') : '今日尚未签到');
  const authStatus = authExpired ? '已失效（请重新抓取或登录）' : auth.isComplete ? '已配置授权' : '未捕获授权';
  const authShortStatus = authExpired ? '已失效' : auth.isComplete ? '已授权' : '未授权';
  const authTone = authExpired ? 'error' : auth.isComplete ? 'ok' : 'error';
  return {
    isComplete: auth.isComplete, authExpired, checkedInToday: validity.checkedInToday, isExpired: validity.isExpired, refetchFailed: validity.refetchFailed, validityStatus: validity.validityStatus, validityLabel: validity.validityLabel, lastSuccess: validity.lastSuccess || null, lastSuccessTimeShort, badgeLabel, badgeTone, authStatus, authShortStatus, authTone, statsSummary, todayStatusText, lastSummary: lastResult?.message ? `${lastResult.message} (${formatUtc8(validity.lastAtMs || nowMs)})` : '暂无记录', lastSuccessSummary: validity.lastSuccess?.message ? `${validity.lastSuccess.message} (${formatUtc8(validity.successAtMs)})` : '暂无成功记录', plannedTime, randomScheduleEnabled: randomEnabled, randomWindow, syncConfigured: Boolean(getSyncConfig(ctx)), syncStatus: getSyncConfig(ctx) ? (await storageGet(ctx, KEYS.syncStatus, '') || 'ready') : 'disabled',
  };
}

function renderHtmlPage(title, s, actionResult = null) {
  const banner = actionResult
    ? `<div class="banner ${actionResult.ok ? 'ok' : 'error'}">${escapeHtml(actionResult.bannerMessage || actionResult.message)}</div>`
    : (s.authExpired ? '<div class="banner error">登录态已失效，请重新抓取或登录。</div>' : '');
  const dataDate = formatUtc8Seconds(s.lastSuccess?.at ? Date.parse(s.lastSuccess.at) : NaN) || s.lastSuccess?.date || '暂无';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${escapeHtml(title)}</title>
<style>:root{color-scheme:light dark;--bg:#f6f7fb;--card:#fff;--fg:#111827;--muted:#6b7280;--bd:#e5e7eb;--accent:#0284c7}@media(prefers-color-scheme:dark){:root{--bg:#111318;--card:#1b1f27;--fg:#f3f4f6;--muted:#9ca3af;--bd:#2b313d;--accent:#38bdf8}}body{margin:0;padding:20px 16px;font-family:-apple-system,sans-serif;background:var(--bg);color:var(--fg)}.wrap{max-width:480px;margin:0 auto}.card{background:var(--card);border:1px solid var(--bd);border-radius:14px;padding:18px}h1{font-size:18px;margin:0 0 12px}.banner{padding:10px 12px;border-radius:10px;font-size:14px;font-weight:600;margin-bottom:14px}.banner.ok,.ok{color:#15803d}.banner.ok{background:rgba(21,128,61,.12)}.warn{color:#b45309}.banner.error,.error{color:#b91c1c}.banner.error{background:rgba(185,28,28,.12)}.row{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid var(--bd);font-size:14px}.row:last-of-type{border-bottom:none}.k{color:var(--muted)}.v{text-align:right;font-weight:500}.actions{display:flex;gap:10px;margin-top:16px}a.btn{flex:1;text-align:center;padding:10px;border-radius:10px;text-decoration:none;font-size:14px;font-weight:600;background:var(--accent);color:#fff}a.btn.sec{background:transparent;color:var(--fg);border:1px solid var(--bd)}</style></head>
<body><div class="wrap"><div class="card"><h1>${escapeHtml(title)}</h1>${banner}
<div class="row"><span class="k">数据状态</span><span class="v ${escapeHtml(s.badgeTone)}">${escapeHtml(s.validityLabel)}</span></div>
<div class="row"><span class="k">数据日期</span><span class="v">${escapeHtml(dataDate)}</span></div>
<div class="row"><span class="k">授权状态</span><span class="v ${escapeHtml(s.authTone)}">${escapeHtml(s.authStatus)}</span></div>
<div class="row"><span class="k">云盘容量</span><span class="v">${escapeHtml(s.statsSummary)}</span></div>
<div class="row"><span class="k">上次成功</span><span class="v">${escapeHtml(s.lastSuccessSummary)}</span></div>
<div class="row"><span class="k">最近结果</span><span class="v">${escapeHtml(s.lastSummary)}</span></div>
<div class="actions"><a class="btn" href="${VIRTUAL_CHECKIN_URL}">立即签到</a><a class="btn sec" href="${VIRTUAL_CHECKIN_URL}?force=1">强刷</a><a class="btn sec" href="${VIRTUAL_STATUS_URL}">刷新</a></div>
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
  const win = parseRandomWindow(snap.randomWindow);
  const ws = dayStartMs + win.startHour * 3600000;
  const we = dayStartMs + win.endHour * 3600000;
  if (snap.randomScheduleEnabled && nowMs < ws) return new Date(ws + 300000).toISOString();
  if (nowMs >= ws && nowMs < we) return new Date(nowMs + 600000).toISOString();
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
  const accentFg = { light: '#0284C7', dark: '#38BDF8' };

  if (family === 'accessoryInline') return { type: 'widget', refreshAfter, children: [makeText(`天翼云盘 · ${snap.badgeLabel}`, { size: 'caption1', weight: 'medium' }, primaryFg)] };
  if (family === 'accessoryCircular') return { type: 'widget', refreshAfter, padding: 4, children: [{ type: 'stack', direction: 'column', alignItems: 'center', gap: 1, children: [makeText('天翼', { size: 9.5, weight: 'bold' }, accentFg), makeText(snap.badgeLabel, { size: 9.5, weight: 'semibold' }, badgeTone.fg, { minScale: 0.6 })] }] };
  if (family === 'accessoryRectangular') return { type: 'widget', refreshAfter, padding: 6, gap: 3, children: [{ type: 'stack', direction: 'row', alignItems: 'center', gap: 4, children: [makeText('天翼云盘', { size: 11, weight: 'bold' }, primaryFg), { type: 'spacer' }, makeText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg)] }, makeText(`容量：${snap.statsSummary}`, { size: 10 }, primaryFg), makeText(`授权：${snap.authShortStatus}`, { size: 10 }, secondaryFg)] };

  const isSmall = family === 'systemSmall';
  const isLarge = family === 'systemLarge' || family === 'systemExtraLarge';
  const syncBadge = snap.syncConfigured ? (snap.syncStatus === 'synced' ? 'Davflare 已同步' : snap.syncStatus === 'unauthorized' ? 'Davflare 未授权' : 'Davflare 同步') : '';
  const footerLeft = isSmall ? (syncBadge || '随机窗口签到') : (syncBadge ? `每日自动签到 · ${syncBadge}` : '空间签到 · 自动续期');
  const rows = isSmall
    ? [makeText(snap.todayStatusText, { size: 11.5, weight: 'semibold' }, badgeTone.fg, { maxLines: 2 }), makeText(`授权：${snap.authShortStatus}`, { size: 10.5 }, authTone.fg), makeText(snap.statsSummary, { size: 9.5, family: 'Menlo' }, secondaryFg)]
    : [
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('今日状态', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.todayStatusText, { size: isLarge ? 13 : 12, weight: 'semibold' }, badgeTone.fg, { textAlign: 'right' })] },
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('授权状态', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.authShortStatus, { size: isLarge ? 13 : 12, weight: 'semibold' }, authTone.fg, { textAlign: 'right' })] },
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('云盘容量', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.statsSummary, { size: isLarge ? 12.5 : 11.5, family: 'Menlo' }, primaryFg, { textAlign: 'right' })] },
        ...(isLarge ? [{ type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('最近执行', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.lastSummary, { size: 12 }, secondaryFg, { textAlign: 'right' })] }] : []),
      ];
  return {
    type: 'widget', refreshAfter,
    padding: isSmall ? [10, 11, 10, 11] : (isLarge ? 14 : [10, 14, 10, 14]),
    gap: isSmall ? 5 : (isLarge ? 10 : 6),
    backgroundColor: { light: '#F6F7FB', dark: '#14161A' },
    children: [
      { type: 'stack', direction: 'row', alignItems: 'center', gap: 6, children: [{ type: 'image', src: 'sf-symbol:cloud.fill', color: accentFg, width: isSmall ? 13 : 15, height: isSmall ? 13 : 15 }, makeText(isSmall ? '天翼云盘' : '天翼云盘签到', { size: isSmall ? 12 : (isLarge ? 15 : 13.5), weight: 'bold' }, primaryFg), { type: 'spacer' }, { type: 'stack', direction: 'row', alignItems: 'center', padding: [2, 6, 2, 6], borderRadius: 999, backgroundColor: badgeTone.bg, children: [makeText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg)] }] },
      { type: 'stack', direction: 'column', gap: isSmall ? 6 : (isLarge ? 10 : 7), padding: isSmall ? [8, 9, 8, 9] : (isLarge ? [12, 14, 12, 14] : [8, 12, 8, 12]), borderRadius: 12, backgroundColor: { light: '#FFFFFF', dark: '#1E2229' }, children: rows },
      { type: 'spacer' },
      { type: 'stack', direction: 'row', alignItems: 'center', children: [makeText(footerLeft, { size: 10 }, mutedFg), { type: 'spacer' }, makeText(snap.isExpired ? `上次 ${snap.lastSuccessTimeShort}` : `刷新 ${formatUtc8(nowMs).slice(11)}`, { size: 10, family: 'Menlo' }, mutedFg)] },
    ],
  };
}

export default async function (ctx = {}) {
  const mode = ctx?.env?.MODE;
  if (mode === 'notification-test') {
    safeNotify(ctx, { title: '天翼云盘通知测试', body: 'Egern 通知脚本已成功运行。', sound: false, duration: 8 });
    return { type: 'widget', children: [{ type: 'text', text: '通知测试已发送', font: { size: 'body', weight: 'semibold' }, textColor: '#24352A' }], backgroundColor: '#E8F3EC', padding: 16 };
  }
  if (mode === 'http-status') {
    const snap = await getStatusSnapshot(ctx);
    return wantsJsonResponse(ctx)
      ? sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify({ ok: true, ...snap }) })
      : sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: renderHtmlPage('天翼云盘签到 · 状态', snap) });
  }
  if (mode === 'http-checkin') {
    const nowMs = Date.now();
    const force = /[?&]force=(?:1|true)(?:&|$)/i.test(String(ctx?.request?.url || ''));
    let preValidity = inspectDailyCacheValidity(await readJSON(ctx, KEYS.lastSuccess, null), await readJSON(ctx, KEYS.lastResult, null), nowMs);
    let fromRemoteCache = false;
    if (!preValidity.isValid && !force) {
      const remote = await pullRemoteCache(ctx, nowMs);
      if (remote.updatedLocal) {
        preValidity = inspectDailyCacheValidity(await readJSON(ctx, KEYS.lastSuccess, null), await readJSON(ctx, KEYS.lastResult, null), nowMs);
        if (preValidity.isValid) fromRemoteCache = true;
      }
    }
    let actionResult;
    if (preValidity.isValid && !force) {
      if (!fromRemoteCache) await backfillRemoteIfNeeded(ctx, preValidity.lastSuccess, nowMs);
      actionResult = { ...preValidity.lastSuccess, reusedCache: true, cached: true, fromRemoteCache, bannerMessage: `今日数据有效，已复用缓存：${preValidity.lastSuccess.message}` };
    } else {
      try { actionResult = await checkin(ctx, { manual: true, nowMs }); } catch (error) {
        actionResult = { at: new Date(nowMs).toISOString(), date: formatUtc8(nowMs).slice(0, 10), ok: false, status: 'error', message: sanitizeMessage(error instanceof Error ? error.message : String(error)) };
        await writeJSON(ctx, KEYS.lastResult, actionResult);
      }
    }
    const snap = await getStatusSnapshot(ctx, nowMs, actionResult);
    return wantsJsonResponse(ctx)
      ? sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify({ ok: Boolean(actionResult.ok), result: actionResult, status: snap }) })
      : sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: renderHtmlPage('天翼云盘签到 · 结果', snap, actionResult) });
  }
  if (mode === 'status') return buildStatusWidget(ctx);
  if (mode === 'capture-request') { await captureRequest(ctx); return; }
  if (mode === 'capture-response') { await captureResponse(ctx); return; }
  if (mode === 'checkin-manual') return buildStatusWidget(ctx, Date.now(), await checkin(ctx, { manual: true }));
  return runScheduledCheckin(ctx);
}
