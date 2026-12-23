const API_BASE = 'https://api005.dnshe.com/index.php?m=domain_hub&endpoint=subdomains';
const VIRTUAL_STATUS_URL = 'http://dnshe-renew.egern/status';
const VIRTUAL_RENEW_URL = 'http://dnshe-renew.egern/renew';

const DEFAULT_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const HTTP_TIMEOUT_MS = 20000;
const DEFAULT_RANDOM_WINDOW = '08-11';
const MAX_JITTER_SEC = 14;

const SETTINGS = {
  checkinEnabled: 'DNSHE_CHECKIN_ENABLED',
  checkinNotify: 'DNSHE_CHECKIN_NOTIFY',
  randomSchedule: 'DNSHE_RANDOM_SCHEDULE',
  randomWindow: 'DNSHE_RANDOM_WINDOW',
  apiAuth: 'DNSHE_API_AUTH',
  apiKey: 'DNSHE_API_KEY',
  apiSecret: 'DNSHE_API_SECRET',
  renewDays: 'DNSHE_RENEW_DAYS',
  domainFilter: 'DNSHE_DOMAIN_FILTER',
  policy: 'DNSHE_POLICY',
  syncCode: 'DNSHE_SYNC_CODE',
  syncUrl: 'DNSHE_SYNC_URL',
};

const SYNC_MODULE_ID = 'dnshe-renew';
const DEFAULT_SYNC_URL = 'https://davflare.anixuan.org';
const SYNC_SCHEMA_VERSION = 1;
const SYNC_HTTP_TIMEOUT_MS = 8000;

const KEYS = {
  lastResult: 'dnshe.last_result',
  lastSuccess: 'dnshe.last_success',
  lastStats: 'dnshe.last_stats',
  dailyPlan: 'dnshe.daily_plan',
  syncStatus: 'dnshe.sync_status',
  lastSyncedSig: 'dnshe.last_synced_sig',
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

function redactSecrets(text, key = '', secret = '', syncCode = '') {
  let out = String(text ?? '');
  for (const s of [key, secret, syncCode]) {
    if (s && out.includes(s)) out = out.split(s).join('***');
  }
  return out;
}

function sanitizeMessage(raw, fallback = '未知错误') {
  return (String(raw ?? '').trim() || fallback).slice(0, 160);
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

export function parseDnsheAuth(ctx) {
  const combined = getEnvString(ctx, SETTINGS.apiAuth);
  if (combined) {
    const sep = combined.includes('&') ? '&' : (combined.includes(';') ? ';' : '');
    if (sep) {
      const idx = combined.indexOf(sep);
      const key = combined.slice(0, idx).trim();
      const secret = combined.slice(idx + 1).trim();
      if (key && secret) return { key, secret };
    }
  }
  const key = getEnvString(ctx, SETTINGS.apiKey);
  const secret = getEnvString(ctx, SETTINGS.apiSecret);
  return (key && secret) ? { key, secret } : null;
}

function parseExpiresMs(value) {
  const text = String(value || '').trim();
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(text)) {
    const ms = Date.parse(`${text.replace(' ', 'T')}Z`);
    return Number.isFinite(ms) ? ms : null;
  }
  const ms = Date.parse(text.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(text) ? text : `${text}Z`);
  return Number.isFinite(ms) ? ms : null;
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
  return { at, date, ok: true, status: typeof valid.status === 'string' && valid.status ? valid.status : 'success', message: redactSecrets(sanitizeMessage(valid.message, ''), '', '', secret) };
}

function sanitizeSyncStats(stats) {
  if (!stats || typeof stats !== 'object' || Array.isArray(stats)) return null;
  const clean = {};
  for (const k of ['total', 'renewed', 'skipped', 'failed', 'minDaysLeft']) {
    const n = toFiniteNumber(stats[k]);
    if (n !== null) clean[k] = n;
  }
  return Object.keys(clean).length > 0 ? clean : null;
}

function sanitizeSyncResultRecord(record, key = '', secret = '', syncCode = '') {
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
    message: redactSecrets(sanitizeMessage(record.message, ''), key, secret, syncCode),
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
    const auth = parseDnsheAuth(ctx);
    const lastSuccess = sanitizeSyncSuccessRecord(payload.lastSuccess, config.code);
    const lastResult = sanitizeSyncResultRecord(payload.lastResult, auth?.key, auth?.secret, config.code);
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

export async function pushRemoteCache(ctx, lastSuccess = null, lastStats = null, nowMs = Date.now(), lastResult = null) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.post !== 'function') return { uploaded: false, reason: 'unconfigured' };
  const auth = parseDnsheAuth(ctx);
  const cleanSuccess = sanitizeSyncSuccessRecord(lastSuccess, config.code);
  if (cleanSuccess) {
    cleanSuccess.message = redactSecrets(cleanSuccess.message, auth?.key, auth?.secret, config.code);
  }
  const cleanResult = sanitizeSyncResultRecord(lastResult, auth?.key, auth?.secret, config.code);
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

export async function runScheduledCheckin(ctx, options = {}) {
  const { nowMs = Date.now(), randomFn = Math.random, sleepFn = sleepMs } = options;
  if (!settingEnabled(ctx, SETTINGS.checkinEnabled)) return { skipped: true, reason: 'disabled' };
  let validity = inspectDailyCacheValidity(await readJSON(ctx, KEYS.lastSuccess, null), await readJSON(ctx, KEYS.lastResult, null), nowMs);
  if (validity.isValid) { await backfillRemoteIfNeeded(ctx, validity.lastSuccess, await readJSON(ctx, KEYS.lastResult, null), nowMs); return { skipped: true, reason: 'already_checked_in', date: validity.todayDate }; }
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
  return checkAndRenew(ctx, { manual: false, nowMs });
}

async function recordAndNotify(ctx, record, { manual, notifyTitle }) {
  await writeJSON(ctx, KEYS.lastResult, record);
  const lastStats = await readJSON(ctx, KEYS.lastStats, null);
  if (record?.ok === true) {
    await writeJSON(ctx, KEYS.lastSuccess, record);
    await pushRemoteCache(ctx, record, lastStats, Date.now(), record);
  } else {
    await pushRemoteCache(ctx, await readJSON(ctx, KEYS.lastSuccess, null), lastStats, Date.now(), record);
  }
  if (manual || settingEnabled(ctx, SETTINGS.checkinNotify)) {
    safeNotify(ctx, { title: notifyTitle || 'DNSHE 域名续期', body: record.message, sound: record.ok === false, duration: record.ok === false ? 8 : 5 });
  }
  return record;
}

export async function checkAndRenew(ctx, options = {}) {
  const { manual = false, nowMs = Date.now() } = options;
  if (!manual && !settingEnabled(ctx, SETTINGS.checkinEnabled)) return { skipped: true, reason: 'disabled' };
  const dateStr = formatUtc8(nowMs).slice(0, 10);
  const atIso = new Date(nowMs).toISOString();
  const auth = parseDnsheAuth(ctx);
  if (!auth) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'missing_auth', message: '未配置 DNSHE_API_AUTH（格式：API Key&API Secret）' }, { manual, notifyTitle: 'DNSHE 续期 · 缺少凭据' });
  }

  const thresholdRaw = toFiniteNumber(getEnvString(ctx, SETTINGS.renewDays));
  const thresholdDays = thresholdRaw !== null ? thresholdRaw : 30;
  const domainFilter = getEnvString(ctx, SETTINGS.domainFilter);
  const policy = getEnvString(ctx, SETTINGS.policy);
  const headers = { 'Content-Type': 'application/json', 'User-Agent': DEFAULT_USER_AGENT, 'X-API-Key': auth.key, 'X-API-Secret': auth.secret };
  const baseOpts = { headers, timeout: HTTP_TIMEOUT_MS, ...(policy ? { policy } : {}) };

  let listResp;
  try {
    listResp = await ctx.http.get(`${API_BASE}&action=list&page=1&per_page=200`, baseOpts);
  } catch (err) {
    const msg = redactSecrets(sanitizeMessage(err instanceof Error ? err.message : String(err)), auth.key, auth.secret);
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'network_error', message: `拉取域名列表异常：${msg}` }, { manual, notifyTitle: 'DNSHE 续期 · 网络异常' });
  }
  const listStatus = Number(listResp?.status);
  const listJson = parseJsonSafe(await readBodyTextSafe(listResp)) || {};
  if (listStatus !== 200 || !listJson.success) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: (listStatus === 401 || listStatus === 403) ? 'auth_expired' : 'error', message: `拉取域名列表失败（HTTP ${listStatus || '?'}）` }, { manual, notifyTitle: 'DNSHE 续期失败' });
  }

  const list = listJson.subdomains || listJson.data || [];
  const domains = Array.isArray(list) ? list : [];
  let renewed = 0; let skipped = 0; let failed = 0; let minDaysLeft = null;

  for (const d of domains) {
    const full = String(d?.full_domain || d?.domain || '');
    if (domainFilter && full !== domainFilter) continue;
    const never = String(d?.never_expires ?? 0);
    if (never !== '0' && never !== '' && never !== 'None') { skipped += 1; continue; }
    const expMs = parseExpiresMs(d?.expires_at);
    if (expMs === null) { skipped += 1; continue; }
    const daysLeft = Math.floor((expMs - nowMs) / 86400000);
    if (minDaysLeft === null || daysLeft < minDaysLeft) minDaysLeft = daysLeft;
    if (daysLeft > thresholdDays) { skipped += 1; continue; }

    try {
      const rResp = await ctx.http.post(`${API_BASE}&action=renew`, { ...baseOpts, body: JSON.stringify({ subdomain_id: d?.id }) });
      const rStatus = Number(rResp?.status);
      const rJson = parseJsonSafe(await readBodyTextSafe(rResp)) || {};
      if (rStatus === 200 && rJson.success) renewed += 1;
      else if (rStatus === 422 || rJson.error_code === 'renewal_not_yet_available') skipped += 1;
      else failed += 1;
    } catch { failed += 1; }
  }

  const stats = { total: domains.length, renewed, skipped, failed, minDaysLeft };
  await writeJSON(ctx, KEYS.lastStats, stats);
  const ok = failed === 0;
  const minText = minDaysLeft !== null ? ` · 最近到期${minDaysLeft}天` : '';
  const message = `共${domains.length}域名 · 续期${renewed} · 跳过${skipped}${failed > 0 ? ` · 失败${failed}` : ''}${minText}`;
  return recordAndNotify(ctx, { at: atIso, date: dateStr, ok, status: ok ? 'success' : 'error', ...stats, message }, { manual, notifyTitle: ok ? 'DNSHE 域名检查完成' : 'DNSHE 域名续期失败' });
}

async function getStatusSnapshot(ctx, nowMs = Date.now(), overrideResult = null) {
  const hasAuth = Boolean(parseDnsheAuth(ctx));
  let storedSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
  let lastResult = overrideResult || (await readJSON(ctx, KEYS.lastResult, null));
  let stats = await readJSON(ctx, KEYS.lastStats, {}) || {};
  const dailyPlan = await readJSON(ctx, KEYS.dailyPlan, null);
  const randomEnabled = settingEnabled(ctx, SETTINGS.randomSchedule, true);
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
  const isAuthExpiredResult = Boolean(
    lastResult && lastResult.ok === false && (lastResult.status === 'auth_expired' || lastResult.status === 'expired')
  );
  const authExpired = Boolean(
    hasAuth &&
    isAuthExpiredResult &&
    (!Number.isFinite(validity.lastAtMs) || !Number.isFinite(validity.successAtMs) || validity.lastAtMs >= validity.successAtMs)
  );
  const plannedTime = !validity.checkedInToday && randomEnabled && dailyPlan?.date === validity.todayDate && dailyPlan?.targetTime ? dailyPlan.targetTime : null;
  let badgeLabel = '待检查'; let badgeTone = 'warn';
  if (validity.checkedInToday) { badgeLabel = '今日已查'; badgeTone = 'ok'; }
  else if (authExpired) { badgeLabel = '凭据失效'; badgeTone = 'error'; }
  else if (validity.todayFailed) { badgeLabel = lastResult?.status === 'missing_auth' ? '未配置' : '检查异常'; badgeTone = 'error'; }
  else if (!hasAuth && !validity.lastSuccess) { badgeLabel = '未配置'; badgeTone = 'error'; }
  const total = toFiniteNumber(stats.total);
  const minDaysLeft = toFiniteNumber(stats.minDaysLeft);
  const statsSummary = total !== null ? `${total}个域名${minDaysLeft !== null ? ` · 最短${minDaysLeft}天` : ''}` : '暂无域名统计';
  const lastSuccessTimeShort = Number.isFinite(validity.successAtMs) ? (validity.successDate === validity.todayDate ? formatUtc8(validity.successAtMs).slice(11) : formatUtc8(validity.successAtMs).slice(5)) : '--';
  const todayStatusText = validity.checkedInToday ? (validity.lastSuccess?.message || '今日已检查') : authExpired ? 'API 凭据已失效，请检查并更新配置' : plannedTime ? `今日计划 ${plannedTime} 检查` : (validity.todayFailed ? (lastResult?.message || '今日异常') : '今日尚未检查');
  const authStatus = authExpired ? '已失效（请检查或更新 API 凭据）' : hasAuth ? '已配置 API 凭据' : '未配置（请填 DNSHE_API_AUTH）';
  const authShortStatus = authExpired ? '已失效' : hasAuth ? '已配置' : '未配置';
  const authTone = authExpired ? 'error' : hasAuth ? 'ok' : 'error';
  return {
    hasAuth, authExpired, checkedInToday: validity.checkedInToday, isExpired: validity.isExpired, validityStatus: validity.validityStatus, validityLabel: validity.validityLabel, lastSuccess: validity.lastSuccess || null, lastSuccessTimeShort, badgeLabel, badgeTone, authStatus, authShortStatus, authTone, statsSummary, todayStatusText, lastSummary: lastResult?.message ? `${lastResult.message} (${formatUtc8(validity.lastAtMs || nowMs)})` : '暂无记录', lastSuccessSummary: validity.lastSuccess?.message ? `${validity.lastSuccess.message} (${formatUtc8(validity.successAtMs)})` : '暂无成功记录', plannedTime, randomScheduleEnabled: randomEnabled, randomWindow, syncConfigured: Boolean(getSyncConfig(ctx)), syncStatus: getSyncConfig(ctx) ? (await storageGet(ctx, KEYS.syncStatus, '') || 'ready') : 'disabled',
  };
}

function renderHtmlPage(title, s, actionResult = null) {
  const banner = actionResult
    ? `<div class="banner ${actionResult.ok ? 'ok' : 'error'}">${escapeHtml(actionResult.bannerMessage || actionResult.message)}</div>`
    : (s.authExpired ? '<div class="banner error">API 凭据已失效，请检查并更新环境变量配置。</div>' : '');
  const dataDate = formatUtc8Seconds(s.lastSuccess?.at ? Date.parse(s.lastSuccess.at) : NaN) || s.lastSuccess?.date || '暂无';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${escapeHtml(title)}</title>
<style>:root{color-scheme:light dark;--bg:#f6f7fb;--card:#fff;--fg:#111827;--muted:#6b7280;--bd:#e5e7eb;--accent:#0d9488}@media(prefers-color-scheme:dark){:root{--bg:#111318;--card:#1b1f27;--fg:#f3f4f6;--muted:#9ca3af;--bd:#2b313d;--accent:#2dd4bf}}body{margin:0;padding:20px 16px;font-family:-apple-system,sans-serif;background:var(--bg);color:var(--fg)}.wrap{max-width:480px;margin:0 auto}.card{background:var(--card);border:1px solid var(--bd);border-radius:14px;padding:18px}h1{font-size:18px;margin:0 0 12px}.banner{padding:10px 12px;border-radius:10px;font-size:14px;font-weight:600;margin-bottom:14px}.banner.ok,.ok{color:#15803d}.banner.ok{background:rgba(21,128,61,.12)}.warn{color:#b45309}.banner.error,.error{color:#b91c1c}.banner.error{background:rgba(185,28,28,.12)}.row{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid var(--bd);font-size:14px}.row:last-of-type{border-bottom:none}.k{color:var(--muted)}.v{text-align:right;font-weight:500}.actions{display:flex;gap:10px;margin-top:16px}a.btn{flex:1;text-align:center;padding:10px;border-radius:10px;text-decoration:none;font-size:14px;font-weight:600;background:var(--accent);color:#fff}a.btn.sec{background:transparent;color:var(--fg);border:1px solid var(--bd)}</style></head>
<body><div class="wrap"><div class="card"><h1>${escapeHtml(title)}</h1>${banner}
<div class="row"><span class="k">数据状态</span><span class="v ${escapeHtml(s.badgeTone)}">${escapeHtml(s.validityLabel)}</span></div>
<div class="row"><span class="k">数据日期</span><span class="v">${escapeHtml(dataDate)}</span></div>
<div class="row"><span class="k">API 凭据</span><span class="v ${escapeHtml(s.authTone)}">${escapeHtml(s.authStatus)}</span></div>
<div class="row"><span class="k">域名统计</span><span class="v">${escapeHtml(s.statsSummary)}</span></div>
<div class="row"><span class="k">上次成功</span><span class="v">${escapeHtml(s.lastSuccessSummary)}</span></div>
<div class="row"><span class="k">最近结果</span><span class="v">${escapeHtml(s.lastSummary)}</span></div>
<div class="actions"><a class="btn" href="${VIRTUAL_RENEW_URL}">立即检查续期</a><a class="btn sec" href="${VIRTUAL_STATUS_URL}">刷新状态</a></div>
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
  const accentFg = { light: '#0D9488', dark: '#2DD4BF' };

  if (family === 'accessoryInline') return { type: 'widget', refreshAfter, children: [makeText(`DNSHE · ${snap.badgeLabel}`, { size: 'caption1', weight: 'medium' }, primaryFg)] };
  if (family === 'accessoryCircular') return { type: 'widget', refreshAfter, padding: 4, children: [{ type: 'stack', direction: 'column', alignItems: 'center', gap: 1, children: [makeText('DNSHE', { size: 9, weight: 'bold' }, accentFg), makeText(snap.badgeLabel, { size: 9.5, weight: 'semibold' }, badgeTone.fg, { minScale: 0.6 })] }] };
  if (family === 'accessoryRectangular') return { type: 'widget', refreshAfter, padding: 6, gap: 3, children: [{ type: 'stack', direction: 'row', alignItems: 'center', gap: 4, children: [makeText('DNSHE 续期', { size: 11, weight: 'bold' }, primaryFg), { type: 'spacer' }, makeText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg)] }, makeText(`统计：${snap.statsSummary}`, { size: 10 }, primaryFg), makeText(`凭据：${snap.authShortStatus}`, { size: 10 }, secondaryFg)] };

  const isSmall = family === 'systemSmall';
  const isLarge = family === 'systemLarge' || family === 'systemExtraLarge';
  const syncBadge = snap.syncConfigured ? (snap.syncStatus === 'synced' ? 'Davflare 已同步' : snap.syncStatus === 'unauthorized' ? 'Davflare 未授权' : 'Davflare 同步') : '';
  const footerLeft = isSmall ? (syncBadge || '免 MITM 续期') : (syncBadge ? `域名续期 · ${syncBadge}` : '免 MITM · 随机窗口检查');
  const rows = isSmall
    ? [makeText(snap.todayStatusText, { size: 11.5, weight: 'semibold' }, badgeTone.fg, { maxLines: 2 }), makeText(`凭据：${snap.authShortStatus}`, { size: 10.5 }, authTone.fg), makeText(snap.statsSummary, { size: 9.5, family: 'Menlo' }, secondaryFg)]
    : [
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('今日状态', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.todayStatusText, { size: isLarge ? 13 : 12, weight: 'semibold' }, badgeTone.fg, { textAlign: 'right' })] },
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('API 凭据', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.authShortStatus, { size: isLarge ? 13 : 12, weight: 'semibold' }, authTone.fg, { textAlign: 'right' })] },
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('域名统计', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.statsSummary, { size: isLarge ? 12.5 : 11.5, family: 'Menlo' }, primaryFg, { textAlign: 'right' })] },
        ...(isLarge ? [{ type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('最近执行', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.lastSummary, { size: 12 }, secondaryFg, { textAlign: 'right' })] }] : []),
      ];
  return {
    type: 'widget', refreshAfter,
    padding: isSmall ? [10, 11, 10, 11] : (isLarge ? 14 : [10, 14, 10, 14]),
    gap: isSmall ? 5 : (isLarge ? 10 : 6),
    backgroundColor: { light: '#F6F7FB', dark: '#14161A' },
    children: [
      { type: 'stack', direction: 'row', alignItems: 'center', gap: 6, children: [{ type: 'image', src: 'sf-symbol:globe', color: accentFg, width: isSmall ? 13 : 15, height: isSmall ? 13 : 15 }, makeText(isSmall ? 'DNSHE' : 'DNSHE 域名续期', { size: isSmall ? 12 : (isLarge ? 15 : 13.5), weight: 'bold' }, primaryFg), { type: 'spacer' }, { type: 'stack', direction: 'row', alignItems: 'center', padding: [2, 6, 2, 6], borderRadius: 999, backgroundColor: badgeTone.bg, children: [makeText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg)] }] },
      { type: 'stack', direction: 'column', gap: isSmall ? 6 : (isLarge ? 10 : 7), padding: isSmall ? [8, 9, 8, 9] : (isLarge ? [12, 14, 12, 14] : [8, 12, 8, 12]), borderRadius: 12, backgroundColor: { light: '#FFFFFF', dark: '#1E2229' }, children: rows },
      { type: 'spacer' },
      { type: 'stack', direction: 'row', alignItems: 'center', children: [makeText(footerLeft, { size: 10 }, mutedFg), { type: 'spacer' }, makeText(snap.isExpired ? `上次 ${snap.lastSuccessTimeShort}` : `刷新 ${formatUtc8(nowMs).slice(11)}`, { size: 10, family: 'Menlo' }, mutedFg)] },
    ],
  };
}

export default async function (ctx = {}) {
  const mode = ctx?.env?.MODE;
  if (mode === 'notification-test') {
    safeNotify(ctx, { title: 'DNSHE 通知测试', body: 'Egern 通知脚本已成功运行。', sound: false, duration: 8 });
    return { type: 'widget', children: [{ type: 'text', text: '通知测试已发送', font: { size: 'body', weight: 'semibold' }, textColor: '#24352A' }], backgroundColor: '#E8F3EC', padding: 16 };
  }
  if (mode === 'http-status') {
    const isRenew = /\/renew(?:[/?#]|$)/i.test(String(ctx?.request?.url || ''));
    const actionResult = isRenew ? await checkAndRenew(ctx, { manual: true }) : null;
    const snap = await getStatusSnapshot(ctx, Date.now(), actionResult);
    return wantsJsonResponse(ctx)
      ? sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify({ ok: actionResult ? Boolean(actionResult.ok) : true, result: actionResult, status: snap }) })
      : sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: renderHtmlPage('DNSHE 域名续期 · 状态', snap, actionResult) });
  }
  if (mode === 'status') return buildStatusWidget(ctx);
  if (mode === 'checkin-manual') return buildStatusWidget(ctx, Date.now(), await checkAndRenew(ctx, { manual: true }));
  return runScheduledCheckin(ctx);
}
