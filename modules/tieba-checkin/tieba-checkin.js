const BASE_URL = 'https://tieba.baidu.com';
const TBS_URL = `${BASE_URL}/dc/common/tbs`;
const FORUMS_URL = `${BASE_URL}/mo/q/newmoindex`;
const SIGN_URL = `${BASE_URL}/c/c/forum/sign`;
const VIRTUAL_STATUS_URL = `${BASE_URL}/__egern/status`;
const VIRTUAL_CHECKIN_URL = `${BASE_URL}/__egern/checkin`;

const DEFAULT_USER_AGENT = 'Mozilla/5.0 (Linux; Android 13; MI 5 Build/TQ2A.230505.002; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36';
const HTTP_TIMEOUT_MS = 20000;
const DEFAULT_RANDOM_WINDOW = '08-11';
const MAX_JITTER_SEC = 14;

const SETTINGS = {
  captureEnabled: 'TIEBA_CAPTURE',
  captureNotify: 'TIEBA_CAPTURE_NOTIFY',
  checkinEnabled: 'TIEBA_CHECKIN_ENABLED',
  checkinNotify: 'TIEBA_CHECKIN_NOTIFY',
  randomSchedule: 'TIEBA_RANDOM_SCHEDULE',
  randomWindow: 'TIEBA_RANDOM_WINDOW',
  bdussEnv: 'TIEBA_BDUSS',
  policy: 'TIEBA_POLICY',
  syncCode: 'TIEBA_SYNC_CODE',
  syncUrl: 'TIEBA_SYNC_URL',
};

const SYNC_MODULE_ID = 'tieba-checkin';
const DEFAULT_SYNC_URL = 'https://davflare.anixuan.org';
const SYNC_SCHEMA_VERSION = 1;
const SYNC_HTTP_TIMEOUT_MS = 8000;

const KEYS = {
  bduss: 'tieba.bduss',
  authUpdatedAt: 'tieba.auth_updated_at',
  lastResult: 'tieba.last_result',
  lastSuccess: 'tieba.last_success',
  lastStats: 'tieba.last_stats',
  dailyPlan: 'tieba.daily_plan',
  captureNoticeState: 'tieba.capture_notice_state',
  syncStatus: 'tieba.sync_status',
  lastSyncedSig: 'tieba.last_synced_sig',
};

const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];
const MD5_K = [
  0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
  0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
  0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
  0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
  0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
  0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
  0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
  0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391,
];

function utf8ToBytes(str) {
  const input = String(str ?? '');
  const bytes = [];
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
      const next = input.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        const cp = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
        i += 1;
      } else bytes.push(0xef, 0xbf, 0xbd);
    } else if (code >= 0xd800 && code <= 0xdfff) bytes.push(0xef, 0xbf, 0xbd);
    else bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  return bytes;
}

export function md5Hex(input) {
  const bytes = utf8ToBytes(input);
  const origLen = bytes.length;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0x00);
  const bitLenLow = (origLen * 8) >>> 0;
  const bitLenHigh = Math.floor(origLen / 0x20000000) >>> 0;
  for (let i = 0; i < 4; i += 1) bytes.push((bitLenLow >>> (i * 8)) & 0xff);
  for (let i = 0; i < 4; i += 1) bytes.push((bitLenHigh >>> (i * 8)) & 0xff);
  let a0 = 0x67452301; let b0 = 0xefcdab89; let c0 = 0x98badcfe; let d0 = 0x10325476;
  const m = new Uint32Array(16);
  for (let offset = 0; offset < bytes.length; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      const idx = offset + i * 4;
      m[i] = (bytes[idx] | (bytes[idx + 1] << 8) | (bytes[idx + 2] << 16) | (bytes[idx + 3] << 24)) >>> 0;
    }
    let a = a0; let b = b0; let c = c0; let d = d0;
    for (let i = 0; i < 64; i += 1) {
      let f = 0; let g = 0;
      if (i < 16) { f = (b & c) | (~b & d); g = i; }
      else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
      else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
      else { f = c ^ (b | ~d); g = (7 * i) % 16; }
      const sum = (a + (f >>> 0) + MD5_K[i] + m[g]) >>> 0;
      const s = MD5_S[i];
      a = d; d = c; c = b; b = (b + (((sum << s) | (sum >>> (32 - s))) >>> 0)) >>> 0;
    }
    a0 = (a0 + a) >>> 0; b0 = (b0 + b) >>> 0; c0 = (c0 + c) >>> 0; d0 = (d0 + d) >>> 0;
  }
  const le = (w) => [0, 8, 16, 24].map((sh) => ((w >>> sh) & 0xff).toString(16).padStart(2, '0')).join('');
  return le(a0) + le(b0) + le(c0) + le(d0);
}

export function tiebaAppSign(params) {
  const raw = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('');
  return md5Hex(`${raw}tiebaclient!!!`).toUpperCase();
}

function extractBduss(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  const m = text.match(/BDUSS=([^;\s]+)/);
  return m ? m[1] : text;
}

function settingEnabled(ctx, name, fallback = true) {
  const value = ctx?.env?.[name];
  if (value == null || String(value).trim() === '') return fallback;
  return !['false', '0', 'no', 'off'].includes(String(value).trim().toLowerCase());
}

function getEnvString(ctx, name) {
  const value = ctx?.env?.[name];
  return typeof value === 'string' ? value.trim() : String(value ?? '').trim();
}

function getHeader(headers, name) {
  if (!headers) return null;
  try {
    if (typeof headers.getAll === 'function') {
      const v = headers.getAll(name);
      if (Array.isArray(v) && v.length > 0) return v;
    }
    if (typeof headers.get === 'function') {
      const v = headers.get(name);
      if (v) return [v];
    }
    const lower = name.toLowerCase();
    const k = Object.keys(headers).find((x) => x.toLowerCase() === lower);
    const v = k ? headers[k] : undefined;
    return v == null ? null : Array.isArray(v) ? v : [String(v)];
  } catch { return null; }
}

function firstHeader(headers, name) {
  const v = getHeader(headers, name);
  return v && v.length ? String(v[0]).trim() : '';
}

async function storageGet(ctx, key, fallback = '') {
  if (!ctx?.storage || typeof ctx.storage.get !== 'function') return fallback;
  try {
    const v = await Promise.resolve(ctx.storage.get(key));
    return v == null ? fallback : String(v);
  } catch { return fallback; }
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
    if (typeof ctx.storage.setJSON === 'function') { await Promise.resolve(ctx.storage.setJSON(key, value)); return; }
    await storageSet(ctx, key, JSON.stringify(value));
  } catch { /* ignore */ }
}

function safeNotify(ctx, opts) {
  if (ctx && typeof ctx.notify === 'function') {
    try { ctx.notify(opts); } catch { /* ignore */ }
  }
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
  return (String(raw ?? '').trim() || fallback).replace(/(BDUSS|STOKEN|tbs)\s*[=:]\s*[^;\s,&]+/gi, '$1=***').slice(0, 160);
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
  for (const k of ['total', 'signed', 'already', 'failed']) {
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
  const stored = await storageGet(ctx, KEYS.bduss, '');
  const envVal = extractBduss(getEnvString(ctx, SETTINGS.bdussEnv));
  const bduss = envVal || stored;
  return { bduss, isComplete: Boolean(bduss), cookieHeader: bduss ? `BDUSS=${bduss}` : '' };
}

function computeLocalSyncSignature(lastSuccess, authUpdatedAt = '') {
  const c = normalizeUsableSuccessRecord(lastSuccess);
  let s = '';
  if (c) {
    const m = typeof c.at === 'string' ? Date.parse(c.at) : NaN;
    s = Number.isFinite(m) ? new Date(m).toISOString() : (typeof c.date === 'string' ? c.date : '');
  }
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
    const bduss = typeof payload.bduss === 'string' ? payload.bduss : '';
    const authUpdatedAt = Number.isFinite(parseTimestampMs(payload.authUpdatedAt)) ? new Date(parseTimestampMs(payload.authUpdatedAt)).toISOString() : (payload.updatedAt || new Date().toISOString());
    if (!lastSuccess && !bduss) return { used: false, updatedLocal: false, unauthorized: false, reason: 'invalid_snapshot' };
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
    if (bduss) {
      const localBduss = await storageGet(ctx, KEYS.bduss, '');
      if (!localBduss || parseTimestampMs(authUpdatedAt) > parseTimestampMs(await storageGet(ctx, KEYS.authUpdatedAt, ''))) {
        await storageSet(ctx, KEYS.bduss, bduss);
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
  const bduss = await storageGet(ctx, KEYS.bduss, '');
  const authUpdatedAt = await storageGet(ctx, KEYS.authUpdatedAt, '');
  if (!cleanSuccess && !bduss) return { uploaded: false, reason: 'empty_payload' };
  const payload = {
    meta: { date: cleanSuccess?.date || null, summary: cleanSuccess?.message || (bduss ? '已同步登录态' : null), checkedIn: Boolean(cleanSuccess), hasAuth: Boolean(bduss) },
    data: { version: SYNC_SCHEMA_VERSION, updatedAt: new Date(nowMs).toISOString(), date: cleanSuccess?.date || null, lastSuccess: cleanSuccess, lastStats: cleanStats, bduss: bduss || null, authUpdatedAt: bduss ? (authUpdatedAt || new Date(nowMs).toISOString()) : null },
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

function tiebaCaptureSnapshot(bduss) {
  const clean = typeof bduss === 'string' ? bduss.trim() : '';
  const state = clean ? 'complete' : 'none';
  const fp = clean ? captureFingerprint({ bduss: clean }) : '';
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

export async function captureRequest(ctx) {
  if (!settingEnabled(ctx, SETTINGS.captureEnabled)) return;
  const req = ctx?.request;
  if (!req || !/^https:\/\/tieba\.baidu\.com\/(?!__egern\/)/i.test(String(req.url || ''))) return;
  const cookies = (getHeader(req.headers, 'cookie') || []).join('; ');
  const m = cookies.match(/(?:^|;\s*)BDUSS=([^;\s]+)/);
  const incomingBduss = m && m[1] ? m[1].trim() : '';
  if (!incomingBduss) return;
  const prev = await storageGet(ctx, KEYS.bduss, '');
  const prevSnap = tiebaCaptureSnapshot(prev);
  const nextSnap = tiebaCaptureSnapshot(incomingBduss);
  const changed = prev !== incomingBduss;
  if (changed) {
    await storageSet(ctx, KEYS.bduss, incomingBduss);
    await storageSet(ctx, KEYS.authUpdatedAt, new Date().toISOString());
  }
  await emitUnifiedCaptureNotice(ctx, prevSnap, nextSnap, {
    complete: { title: '百度贴吧登录态抓取完成', body: '已捕获 BDUSS，后续将自动执行关注贴吧每日签到。', sound: false, duration: 6 },
    updated: { title: '百度贴吧登录态已更新', body: '检测到 BDUSS 变化，已自动更新本地存储。', sound: false, duration: 6 },
  });
  if (changed) {
    await pushRemoteCache(ctx, await readJSON(ctx, KEYS.lastSuccess, null), await readJSON(ctx, KEYS.lastStats, null));
  }
}

function buildHeaders(cookieHeader, form = false) {
  const h = { 'User-Agent': DEFAULT_USER_AGENT, Cookie: cookieHeader, Referer: `${BASE_URL}/` };
  if (form) h['Content-Type'] = 'application/x-www-form-urlencoded';
  return h;
}

function encodeForm(obj) {
  return Object.entries(obj).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v ?? ''))}`).join('&');
}

async function recordAndNotify(ctx, record, { manual, notifyTitle }) {
  await writeJSON(ctx, KEYS.lastResult, record);
  if (record?.ok === true) {
    await writeJSON(ctx, KEYS.lastSuccess, record);
    await pushRemoteCache(ctx, record, await readJSON(ctx, KEYS.lastStats, null));
  }
  if (manual || settingEnabled(ctx, SETTINGS.checkinNotify)) {
    safeNotify(ctx, { title: notifyTitle || '百度贴吧签到', body: record.message, sound: record.ok === false, duration: record.ok === false ? 8 : 5 });
  }
  return record;
}

export async function checkin(ctx, options = {}) {
  const { manual = false, nowMs = Date.now(), sleepFn = sleepMs, randomFn = Math.random } = options;
  if (!manual && !settingEnabled(ctx, SETTINGS.checkinEnabled)) return { skipped: true, reason: 'disabled' };
  const dateStr = formatUtc8(nowMs).slice(0, 10);
  const atIso = new Date(nowMs).toISOString();

  let auth = await buildEffectiveAuth(ctx);
  if (!auth.isComplete && getSyncConfig(ctx)) {
    const pulled = await pullRemoteCache(ctx, nowMs);
    if (pulled.updatedLocal) auth = await buildEffectiveAuth(ctx);
  }
  if (!auth.isComplete) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'missing_auth', message: '未捕获到贴吧 BDUSS，请开启 MITM 访问 tieba.baidu.com 或填写 TIEBA_BDUSS' }, { manual, notifyTitle: '百度贴吧签到 · 缺少登录态' });
  }

  const policy = getEnvString(ctx, SETTINGS.policy);
  const getOpts = { headers: buildHeaders(auth.cookieHeader), timeout: HTTP_TIMEOUT_MS, ...(policy ? { policy } : {}) };

  const tbsJson = parseJsonSafe(await readBodyTextSafe(await ctx.http.get(TBS_URL, getOpts)));
  if (!tbsJson || Number(tbsJson.is_login) !== 1 || !tbsJson.tbs) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'auth_expired', message: '贴吧 BDUSS 已过期或未登录' }, { manual, notifyTitle: '百度贴吧签到 · 登录失效' });
  }

  const forumJson = parseJsonSafe(await readBodyTextSafe(await ctx.http.get(FORUMS_URL, getOpts)));
  const rawList = forumJson?.data?.like_forum;
  const forums = Array.isArray(rawList) ? rawList.filter((f) => f && f.forum_id && f.forum_name) : [];
  if (forums.length === 0) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'error', message: '未取到关注的贴吧列表' }, { manual, notifyTitle: '百度贴吧签到失败' });
  }

  const todo = forums.filter((f) => !f.is_sign);
  let signed = 0;
  let already = forums.length - todo.length;
  const failedNames = [];

  for (let i = 0; i < todo.length; i += 1) {
    const f = todo[i];
    const params = {
      _client_id: 'wappc_1534235498291_488',
      _client_type: '2',
      _client_version: '9.7.8.0',
      _phone_imei: '000000000000000',
      BDUSS: auth.bduss,
      fid: String(f.forum_id),
      kw: String(f.forum_name),
      model: 'MI+5',
      net_type: '1',
      tbs: String(tbsJson.tbs),
    };
    params.sign = tiebaAppSign(params);
    try {
      const resp = await ctx.http.post(SIGN_URL, {
        headers: buildHeaders(auth.cookieHeader, true),
        body: encodeForm(params),
        timeout: HTTP_TIMEOUT_MS,
        ...(policy ? { policy } : {}),
      });
      const resJson = parseJsonSafe(await readBodyTextSafe(resp)) || {};
      const code = String(resJson.error_code ?? '');
      if (code === '0') signed += 1;
      else if (code === '160002') already += 1;
      else failedNames.push(String(f.forum_name));
    } catch {
      failedNames.push(String(f.forum_name));
    }
    if (i < todo.length - 1) await sleepFn(1000 + Math.floor(randomFn() * 1000));
  }

  const stats = { total: forums.length, signed, already, failed: failedNames.length };
  await writeJSON(ctx, KEYS.lastStats, stats);
  const ok = failedNames.length === 0;
  const message = `关注${stats.total}个吧 · 新签${signed} · 已签${already}${stats.failed > 0 ? ` · 失败${stats.failed}` : ''}`;
  return recordAndNotify(ctx, { at: atIso, date: dateStr, ok, status: ok ? (signed > 0 ? 'success' : 'already') : 'error', alreadySignedIn: ok && signed === 0, ...stats, message }, { manual, notifyTitle: ok ? '百度贴吧签到完成' : '百度贴吧签到部分失败' });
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
  const total = toFiniteNumber(stats.total);
  const signed = toFiniteNumber(stats.signed);
  const already = toFiniteNumber(stats.already);
  const statsSummary = total !== null ? `${(signed || 0) + (already || 0)}/${total} 吧已签` : '暂无贴吧统计';
  const lastSuccessTimeShort = Number.isFinite(validity.successAtMs) ? (validity.successDate === validity.todayDate ? formatUtc8(validity.successAtMs).slice(11) : formatUtc8(validity.successAtMs).slice(5)) : '--';
  const todayStatusText = validity.checkedInToday ? (validity.lastSuccess?.message || '今日已签') : authExpired ? '登录态已失效，请重新抓取或登录' : plannedTime ? `今日计划 ${plannedTime} 签到` : (validity.todayFailed ? (lastResult?.message || '今日异常') : '今日尚未签到');
  const authStatus = authExpired ? '已失效（请重新抓取或登录）' : auth.isComplete ? '已捕获 BDUSS' : '未捕获';
  const authShortStatus = authExpired ? '已失效' : auth.isComplete ? '已捕获' : '未捕获';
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
<style>:root{color-scheme:light dark;--bg:#f6f7fb;--card:#fff;--fg:#111827;--muted:#6b7280;--bd:#e5e7eb;--accent:#2563eb}@media(prefers-color-scheme:dark){:root{--bg:#111318;--card:#1b1f27;--fg:#f3f4f6;--muted:#9ca3af;--bd:#2b313d;--accent:#60a5fa}}body{margin:0;padding:20px 16px;font-family:-apple-system,sans-serif;background:var(--bg);color:var(--fg)}.wrap{max-width:480px;margin:0 auto}.card{background:var(--card);border:1px solid var(--bd);border-radius:14px;padding:18px}h1{font-size:18px;margin:0 0 12px}.banner{padding:10px 12px;border-radius:10px;font-size:14px;font-weight:600;margin-bottom:14px}.banner.ok,.ok{color:#15803d}.banner.ok{background:rgba(21,128,61,.12)}.warn{color:#b45309}.banner.error,.error{color:#b91c1c}.banner.error{background:rgba(185,28,28,.12)}.row{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid var(--bd);font-size:14px}.row:last-of-type{border-bottom:none}.k{color:var(--muted)}.v{text-align:right;font-weight:500}.actions{display:flex;gap:10px;margin-top:16px}a.btn{flex:1;text-align:center;padding:10px;border-radius:10px;text-decoration:none;font-size:14px;font-weight:600;background:var(--accent);color:#fff}a.btn.sec{background:transparent;color:var(--fg);border:1px solid var(--bd)}</style></head>
<body><div class="wrap"><div class="card"><h1>${escapeHtml(title)}</h1>${banner}
<div class="row"><span class="k">数据状态</span><span class="v ${escapeHtml(s.badgeTone)}">${escapeHtml(s.validityLabel)}</span></div>
<div class="row"><span class="k">数据日期</span><span class="v">${escapeHtml(dataDate)}</span></div>
<div class="row"><span class="k">登录态</span><span class="v ${escapeHtml(s.authTone)}">${escapeHtml(s.authStatus)}</span></div>
<div class="row"><span class="k">贴吧进度</span><span class="v">${escapeHtml(s.statsSummary)}</span></div>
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
  const accentFg = { light: '#2563EB', dark: '#60A5FA' };

  if (family === 'accessoryInline') return { type: 'widget', refreshAfter, children: [makeText(`贴吧 · ${snap.badgeLabel}`, { size: 'caption1', weight: 'medium' }, primaryFg)] };
  if (family === 'accessoryCircular') return { type: 'widget', refreshAfter, padding: 4, children: [{ type: 'stack', direction: 'column', alignItems: 'center', gap: 1, children: [makeText('贴吧', { size: 9.5, weight: 'bold' }, accentFg), makeText(snap.badgeLabel, { size: 9.5, weight: 'semibold' }, badgeTone.fg, { minScale: 0.6 })] }] };
  if (family === 'accessoryRectangular') return { type: 'widget', refreshAfter, padding: 6, gap: 3, children: [{ type: 'stack', direction: 'row', alignItems: 'center', gap: 4, children: [makeText('贴吧签到', { size: 11, weight: 'bold' }, primaryFg), { type: 'spacer' }, makeText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg)] }, makeText(`进度：${snap.statsSummary}`, { size: 10 }, primaryFg), makeText(`凭证：${snap.authShortStatus}`, { size: 10 }, secondaryFg)] };

  const isSmall = family === 'systemSmall';
  const isLarge = family === 'systemLarge' || family === 'systemExtraLarge';
  const syncBadge = snap.syncConfigured ? (snap.syncStatus === 'synced' ? 'Davflare 已同步' : snap.syncStatus === 'unauthorized' ? 'Davflare 未授权' : 'Davflare 同步') : '';
  const footerLeft = isSmall ? (syncBadge || '随机窗口签到') : (syncBadge ? `每日自动签到 · ${syncBadge}` : '关注贴吧批量签到 · 随机窗口');
  const rows = isSmall
    ? [makeText(snap.todayStatusText, { size: 11.5, weight: 'semibold' }, badgeTone.fg, { maxLines: 2 }), makeText(`凭证：${snap.authShortStatus}`, { size: 10.5 }, authTone.fg), makeText(snap.statsSummary, { size: 9.5, family: 'Menlo' }, secondaryFg)]
    : [
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('今日状态', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.todayStatusText, { size: isLarge ? 13 : 12, weight: 'semibold' }, badgeTone.fg, { textAlign: 'right' })] },
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('登录凭证', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.authShortStatus, { size: isLarge ? 13 : 12, weight: 'semibold' }, authTone.fg, { textAlign: 'right' })] },
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('贴吧进度', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.statsSummary, { size: isLarge ? 12.5 : 11.5, family: 'Menlo' }, primaryFg, { textAlign: 'right' })] },
        ...(isLarge ? [{ type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('最近执行', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.lastSummary, { size: 12 }, secondaryFg, { textAlign: 'right' })] }] : []),
      ];
  return {
    type: 'widget', refreshAfter,
    padding: isSmall ? [10, 11, 10, 11] : (isLarge ? 14 : [10, 14, 10, 14]),
    gap: isSmall ? 5 : (isLarge ? 10 : 6),
    backgroundColor: { light: '#F6F7FB', dark: '#14161A' },
    children: [
      { type: 'stack', direction: 'row', alignItems: 'center', gap: 6, children: [{ type: 'image', src: 'sf-symbol:bubble.left.and.text.bubble.right.fill', color: accentFg, width: isSmall ? 13 : 15, height: isSmall ? 13 : 15 }, makeText(isSmall ? '贴吧签到' : '百度贴吧签到', { size: isSmall ? 12 : (isLarge ? 15 : 13.5), weight: 'bold' }, primaryFg), { type: 'spacer' }, { type: 'stack', direction: 'row', alignItems: 'center', padding: [2, 6, 2, 6], borderRadius: 999, backgroundColor: badgeTone.bg, children: [makeText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg)] }] },
      { type: 'stack', direction: 'column', gap: isSmall ? 6 : (isLarge ? 10 : 7), padding: isSmall ? [8, 9, 8, 9] : (isLarge ? [12, 14, 12, 14] : [8, 12, 8, 12]), borderRadius: 12, backgroundColor: { light: '#FFFFFF', dark: '#1E2229' }, children: rows },
      { type: 'spacer' },
      { type: 'stack', direction: 'row', alignItems: 'center', children: [makeText(footerLeft, { size: 10 }, mutedFg), { type: 'spacer' }, makeText(snap.isExpired ? `上次 ${snap.lastSuccessTimeShort}` : `刷新 ${formatUtc8(nowMs).slice(11)}`, { size: 10, family: 'Menlo' }, mutedFg)] },
    ],
  };
}

export default async function (ctx = {}) {
  const mode = ctx?.env?.MODE;
  if (mode === 'notification-test') {
    safeNotify(ctx, { title: '贴吧通知测试', body: 'Egern 通知脚本已成功运行。', sound: false, duration: 8 });
    return { type: 'widget', children: [{ type: 'text', text: '通知测试已发送', font: { size: 'body', weight: 'semibold' }, textColor: '#24352A' }], backgroundColor: '#E8F3EC', padding: 16 };
  }
  if (mode === 'http-status') {
    const snap = await getStatusSnapshot(ctx);
    return wantsJsonResponse(ctx)
      ? sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify({ ok: true, ...snap }) })
      : sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: renderHtmlPage('百度贴吧签到 · 状态', snap) });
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
      : sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: renderHtmlPage('百度贴吧签到 · 结果', snap, actionResult) });
  }
  if (mode === 'status') return buildStatusWidget(ctx);
  if (mode === 'capture-request') { await captureRequest(ctx); return; }
  if (mode === 'checkin-manual') return buildStatusWidget(ctx, Date.now(), await checkin(ctx, { manual: true }));
  return runScheduledCheckin(ctx);
}
