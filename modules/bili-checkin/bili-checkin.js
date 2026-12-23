const API_BASE = 'https://api.bilibili.com';
const LIVE_BASE = 'https://api.live.bilibili.com';
const MANGA_BASE = 'https://manga.bilibili.com';
const VIRTUAL_STATUS_URL = `${API_BASE}/__egern/status`;
const VIRTUAL_CHECKIN_URL = `${API_BASE}/__egern/checkin`;

const DEFAULT_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const HTTP_TIMEOUT_MS = 20000;
const DEFAULT_RANDOM_WINDOW = '08-11';
const MAX_JITTER_SEC = 14;

const MIXIN_KEY_ENC_TAB = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49,
  33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40,
  61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11,
  36, 20, 34, 44, 52,
];

const SETTINGS = {
  captureEnabled: 'BILI_CAPTURE',
  captureNotify: 'BILI_CAPTURE_NOTIFY',
  checkinEnabled: 'BILI_CHECKIN_ENABLED',
  checkinNotify: 'BILI_CHECKIN_NOTIFY',
  coinNum: 'BILI_COIN_NUM',
  randomSchedule: 'BILI_RANDOM_SCHEDULE',
  randomWindow: 'BILI_RANDOM_WINDOW',
  cookieEnv: 'BILI_COOKIE',
  policy: 'BILI_POLICY',
  syncCode: 'BILI_SYNC_CODE',
  syncUrl: 'BILI_SYNC_URL',
};

const SYNC_MODULE_ID = 'bili-checkin';
const DEFAULT_SYNC_URL = 'https://davflare.anixuan.org';
const SYNC_SCHEMA_VERSION = 1;
const SYNC_HTTP_TIMEOUT_MS = 8000;

const KEYS = {
  cookies: 'bili.cookies',
  authUpdatedAt: 'bili.auth_updated_at',
  lastResult: 'bili.last_result',
  lastSuccess: 'bili.last_success',
  lastStats: 'bili.last_stats',
  dailyPlan: 'bili.daily_plan',
  captureNoticeState: 'bili.capture_notice_state',
  syncStatus: 'bili.sync_status',
  lastSyncedSig: 'bili.last_synced_sig',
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

export function getMixinKey(imgKey, subKey) {
  const raw = `${imgKey}${subKey}`;
  return MIXIN_KEY_ENC_TAB.map((i) => raw[i] || '').join('').slice(0, 32);
}

export function wbiSign(params, mixinKey, tsSec = Math.floor(Date.now() / 1000)) {
  const next = { ...params, wts: tsSec };
  const query = Object.keys(next).sort()
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(next[k]).replace(/[!'()*]/g, ''))}`)
    .join('&');
  return { ...next, w_rid: md5Hex(`${query}${mixinKey}`) };
}

function settingEnabled(ctx, name, fallback = true) {
  const v = ctx?.env?.[name];
  if (v == null || String(v).trim() === '') return fallback;
  return !['false', '0', 'no', 'off'].includes(String(v).trim().toLowerCase());
}

function getEnvString(ctx, name) {
  const v = ctx?.env?.[name];
  return typeof v === 'string' ? v.trim() : String(v ?? '').trim();
}

function getHeader(headers, name) {
  if (!headers) return null;
  try {
    if (typeof headers.getAll === 'function') { const v = headers.getAll(name); if (Array.isArray(v) && v.length > 0) return v; }
    if (typeof headers.get === 'function') { const v = headers.get(name); if (v) return [v]; }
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
  return (String(raw ?? '').trim() || fallback).replace(/(SESSDATA|bili_jct|DedeUserID)\s*[=:]\s*[^;\s,&]+/gi, '$1=***').slice(0, 160);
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

function parseCookieStringIntoJar(raw, jar) {
  let updated = false;
  const text = String(raw || '').trim().replace(/^cookie:\s*/i, '');
  for (const part of text.split(';')) {
    const p = part.trim();
    const idx = p.indexOf('=');
    if (idx <= 0) continue;
    const k = p.slice(0, idx).trim();
    const v = p.slice(idx + 1).trim();
    if (k && v !== '' && jar[k] !== v) { jar[k] = v; updated = true; }
  }
  return updated;
}

function serializeCookieJar(jar) {
  return Object.entries(jar || {}).filter(([k, v]) => k && v != null && String(v) !== '').map(([k, v]) => `${k}=${v}`).join('; ');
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
  for (const k of ['level', 'money', 'coinedToday']) {
    const n = toFiniteNumber(stats[k]);
    if (n !== null) clean[k] = n;
  }
  for (const k of ['watched', 'shared', 'liveSigned', 'mangaSigned']) {
    if (typeof stats[k] === 'boolean') clean[k] = stats[k];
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
  const stored = await readJSON(ctx, KEYS.cookies, {});
  const jar = stored && typeof stored === 'object' && !Array.isArray(stored) ? { ...stored } : {};
  const envCookie = getEnvString(ctx, SETTINGS.cookieEnv);
  if (envCookie) { const envJar = {}; parseCookieStringIntoJar(envCookie, envJar); Object.assign(jar, envJar); }
  const hasSess = Boolean(jar.SESSDATA);
  const csrf = typeof jar.bili_jct === 'string' ? jar.bili_jct : '';
  const hasCsrf = Boolean(csrf);
  const cookieCount = Object.keys(jar).filter((k) => k && jar[k] != null && String(jar[k]) !== '').length;
  return { jar, csrf, hasSess, hasCsrf, isComplete: hasSess && hasCsrf, cookieCount, cookieHeader: serializeCookieJar(jar) };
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
    const cookies = payload.cookies && typeof payload.cookies === 'object' && !Array.isArray(payload.cookies) ? payload.cookies : null;
    const authUpdatedAt = Number.isFinite(parseTimestampMs(payload.authUpdatedAt)) ? new Date(parseTimestampMs(payload.authUpdatedAt)).toISOString() : (payload.updatedAt || new Date().toISOString());
    if (!lastSuccess && !cookies) return { used: false, updatedLocal: false, unauthorized: false, reason: 'invalid_snapshot' };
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
    if (cookies?.SESSDATA && cookies?.bili_jct) {
      const localJar = await readJSON(ctx, KEYS.cookies, {});
      if (!(localJar?.SESSDATA && localJar?.bili_jct) || parseTimestampMs(authUpdatedAt) > parseTimestampMs(await storageGet(ctx, KEYS.authUpdatedAt, ''))) {
        await writeJSON(ctx, KEYS.cookies, cookies);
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
  const cookies = await readJSON(ctx, KEYS.cookies, null);
  const hasAuth = Boolean(cookies?.SESSDATA && cookies?.bili_jct);
  const authUpdatedAt = await storageGet(ctx, KEYS.authUpdatedAt, '');
  if (!cleanSuccess && !cookies) return { uploaded: false, reason: 'empty_payload' };
  const payload = {
    meta: { date: cleanSuccess?.date || null, summary: cleanSuccess?.message || (hasAuth ? '已同步登录态' : null), checkedIn: Boolean(cleanSuccess), hasAuth },
    data: { version: SYNC_SCHEMA_VERSION, updatedAt: new Date(nowMs).toISOString(), date: cleanSuccess?.date || null, lastSuccess: cleanSuccess, lastStats: cleanStats, cookies: cookies || null, authUpdatedAt: cookies ? (authUpdatedAt || new Date(nowMs).toISOString()) : null },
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

function biliCaptureSnapshot(jar) {
  const safe = jar && typeof jar === 'object' ? jar : {};
  const SESSDATA = typeof safe.SESSDATA === 'string' ? safe.SESSDATA.trim() : '';
  const bili_jct = typeof safe.bili_jct === 'string' ? safe.bili_jct.trim() : '';
  const DedeUserID = typeof safe.DedeUserID === 'string' ? safe.DedeUserID.trim() : '';
  const state = (SESSDATA && bili_jct) ? 'complete' : ((SESSDATA || bili_jct) ? 'partial' : 'none');
  const fp = state === 'none' ? '' : captureFingerprint({ SESSDATA, bili_jct, DedeUserID });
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
  if (!req || !/^https:\/\/(?:api\.bilibili\.com\/(?!__egern\/)|api\.live\.bilibili\.com\/|manga\.bilibili\.com\/)/i.test(String(req.url || ''))) return;
  const cookieHeaders = getHeader(req.headers, 'cookie') || [];
  if (cookieHeaders.length === 0) return;
  const incoming = {};
  for (const h of cookieHeaders) parseCookieStringIntoJar(h, incoming);
  const incomingHasAuth = Boolean(
    (typeof incoming.SESSDATA === 'string' && incoming.SESSDATA.trim())
    || (typeof incoming.bili_jct === 'string' && incoming.bili_jct.trim())
    || (typeof incoming.DedeUserID === 'string' && incoming.DedeUserID.trim()),
  );
  if (!incomingHasAuth) return;
  const storedRaw = await readJSON(ctx, KEYS.cookies, {}) || {};
  const stored = { ...storedRaw };
  const prevSnap = biliCaptureSnapshot(storedRaw);
  let changed = false;
  for (const [k, v] of Object.entries(incoming)) {
    const cleanVal = typeof v === 'string' ? v.trim() : v;
    if (cleanVal !== '' && stored[k] !== cleanVal) { stored[k] = cleanVal; changed = true; }
  }
  const nextSnap = biliCaptureSnapshot(stored);
  const meaningfulChanged = prevSnap.state !== nextSnap.state || prevSnap.fp !== nextSnap.fp;
  if (changed) {
    await writeJSON(ctx, KEYS.cookies, stored);
    if (meaningfulChanged) {
      await storageSet(ctx, KEYS.authUpdatedAt, new Date().toISOString());
    }
  }
  await emitUnifiedCaptureNotice(ctx, prevSnap, nextSnap, {
    partial: { title: 'B站登录态抓取进行中', body: '请完整访问一次 B站以补齐 SESSDATA 与 bili_jct。', sound: false, duration: 6 },
    complete: { title: 'B站登录态抓取完成', body: '已捕获 SESSDATA 与 bili_jct，可自动完成每日任务。', sound: false, duration: 6 },
    updated: { title: 'B站登录态已更新', body: '检测到登录凭证变化，已自动更新本地存储。', sound: false, duration: 6 },
  });
  if (meaningfulChanged && nextSnap.state === 'complete') {
    await pushRemoteCache(ctx, await readJSON(ctx, KEYS.lastSuccess, null), await readJSON(ctx, KEYS.lastStats, null));
  }
}

function buildHeaders(auth, referer = 'https://www.bilibili.com/', form = false) {
  const h = { 'User-Agent': DEFAULT_USER_AGENT, Cookie: auth.cookieHeader, Referer: referer, Origin: 'https://www.bilibili.com', Accept: 'application/json, text/plain, */*' };
  if (auth.jar?.buvid3) {
    h['x-bili-device-req-json'] = JSON.stringify({ platform: 'web', device: 'pc', spmid: '333.788' });
    h['x-bili-aurora-eid'] = auth.jar.buvid3;
  }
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
    safeNotify(ctx, { title: notifyTitle || 'B站每日任务', body: record.message, sound: record.ok === false, duration: record.ok === false ? 8 : 5 });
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
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'missing_auth', message: '未捕获到完整 B站 Cookie（需 SESSDATA 与 bili_jct）' }, { manual, notifyTitle: 'B站每日任务 · 缺少登录态' });
  }

  const policy = getEnvString(ctx, SETTINGS.policy);
  const rawCoinNum = Number(getEnvString(ctx, SETTINGS.coinNum) || '0');
  const targetCoins = Number.isFinite(rawCoinNum) ? Math.max(0, Math.min(5, Math.floor(rawCoinNum))) : 0;

  const getJson = async (url, referer) => parseJsonSafe(await readBodyTextSafe(await ctx.http.get(url, { headers: buildHeaders(auth, referer), timeout: HTTP_TIMEOUT_MS, ...(policy ? { policy } : {}) }))) || {};
  const postJson = async (url, data, referer) => parseJsonSafe(await readBodyTextSafe(await ctx.http.post(url, { headers: buildHeaders(auth, referer, true), body: encodeForm(data), timeout: HTTP_TIMEOUT_MS, ...(policy ? { policy } : {}) }))) || {};

  let nav;
  let reward;
  try {
    nav = await getJson(`${API_BASE}/x/web-interface/nav`);
  } catch (err) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'network_error', message: `网络异常：${sanitizeMessage(err instanceof Error ? err.message : String(err))}` }, { manual, notifyTitle: 'B站每日任务 · 网络异常' });
  }
  if (nav.code !== 0 || !nav.data?.isLogin) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'auth_expired', message: 'B站 Cookie 已过期或未登录' }, { manual, notifyTitle: 'B站每日任务 · 登录失效' });
  }
  const level = toFiniteNumber(nav.data?.level_info?.current_level);
  const money = toFiniteNumber(nav.data?.money);
  const imgM = String(nav.data?.wbi_img?.img_url || '').match(/\/([0-9a-f]+)\.png/);
  const subM = String(nav.data?.wbi_img?.sub_url || '').match(/\/([0-9a-f]+)\.png/);
  const mixinKey = (imgM && subM) ? getMixinKey(imgM[1], subM[1]) : '';

  try {
    reward = (await getJson(`${API_BASE}/x/member/web/exp/reward`)).data || {};
  } catch (err) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'network_error', message: `网络异常：${sanitizeMessage(err instanceof Error ? err.message : String(err))}` }, { manual, notifyTitle: 'B站每日任务 · 网络异常' });
  }
  let watched = Boolean(reward.watch);
  let shared = Boolean(reward.share);
  let coinedToday = toFiniteNumber(reward.coins) || 0;
  const needCoin = Math.max(0, targetCoins - coinedToday);

  let videos = [];
  if (!watched || !shared || needCoin > 0) {
    try {
      const params = mixinKey ? wbiSign({ ps: 20, pn: 1 }, mixinKey, Math.floor(nowMs / 1000)) : { ps: 20, pn: 1 };
      const pop = await getJson(`${API_BASE}/x/web-interface/popular?${encodeForm(params)}`);
      const lst = pop?.data?.list;
      videos = Array.isArray(lst) ? lst.filter((v) => v && v.aid && v.cid) : [];
    } catch { /* best-effort */ }
  }

  const parts = [];
  if (level !== null) parts.push(`Lv${level}`);
  if (money !== null) parts.push(`硬币${money}`);

  if (!watched && videos.length > 0) {
    try {
      const v = videos[0];
      const wRes = await postJson(`${API_BASE}/x/click-interface/web/heartbeat`, { aid: v.aid, cid: v.cid, played_time: 60, realtime: 60, start_ts: Math.floor(nowMs / 1000), type: 3, dt: 2, play_type: 1, csrf: auth.csrf }, `https://www.bilibili.com/video/${v.bvid || ''}`);
      if (wRes.code === 0) { watched = true; parts.push('观看✓'); }
    } catch { /* best-effort */ }
  }
  if (!shared && videos.length > 0) {
    try {
      const v = videos[1] || videos[0];
      const sRes = await postJson(`${API_BASE}/x/web-interface/share/add`, { aid: v.aid, csrf: auth.csrf }, `https://www.bilibili.com/video/${v.bvid || ''}`);
      if (sRes.code === 0) {
        const check = (await getJson(`${API_BASE}/x/member/web/exp/reward`)).data || {};
        if (check.share) { shared = true; parts.push('分享✓'); }
      }
    } catch { /* best-effort */ }
  }
  if (needCoin > 0 && videos.length > 0 && (money === null || money > 0)) {
    let added = 0;
    for (const v of videos) {
      if (added >= needCoin) break;
      try {
        const cRes = await postJson(`${API_BASE}/x/web-interface/coin/add`, { aid: v.aid, multiply: 1, select_like: 1, cross_domain: 'true', csrf: auth.csrf }, `https://www.bilibili.com/video/${v.bvid || ''}`);
        if (cRes.code === 0) { added += 1; coinedToday += 1; await sleepFn(1500); }
      } catch { /* best-effort */ }
    }
    if (added > 0) parts.push(`投币+${added}`);
  }

  let liveSigned = false;
  try {
    const liveRes = await getJson(`${LIVE_BASE}/xlive/web-ucenter/v1/sign/DoSign`, 'https://live.bilibili.com/');
    if (liveRes.code === 0 || liveRes.code === 1011040 || String(liveRes.message || '').includes('已签到')) { liveSigned = true; parts.push('直播✓'); }
  } catch { /* best-effort */ }

  let mangaSigned = false;
  try {
    const mRes = await postJson(`${MANGA_BASE}/twirp/activity.v1.Activity/ClockIn`, { platform: 'android' }, 'https://manga.bilibili.com/');
    if (mRes.code === 0 || mRes.code === 1000006 || String(mRes.msg || mRes.message || '').includes('已签到')) { mangaSigned = true; parts.push('漫画✓'); }
  } catch { /* best-effort */ }

  try {
    await postJson(`${LIVE_BASE}/xlive/revenue/v1/wallet/silver2coin`, { csrf_token: auth.csrf, csrf: auth.csrf }, 'https://live.bilibili.com/');
  } catch { /* best-effort */ }

  const stats = { level, money, watched, shared, coinedToday, liveSigned, mangaSigned };
  await writeJSON(ctx, KEYS.lastStats, stats);
  const message = parts.join(' · ') || '每日任务完成';
  return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: true, status: 'success', alreadySignedIn: false, ...stats, message }, { manual, notifyTitle: 'B站每日任务完成' });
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
  else if (validity.todayFailed) { badgeLabel = lastResult?.status === 'missing_auth' ? '未登录' : '任务异常'; badgeTone = 'error'; }
  else if (!auth.isComplete) { badgeLabel = '未登录'; badgeTone = 'error'; }
  else if (validity.isExpired) { badgeLabel = '数据已过期'; badgeTone = 'warn'; }
  const level = toFiniteNumber(stats.level);
  const money = toFiniteNumber(stats.money);
  const statsSummary = [level !== null ? `Lv${level}` : '', money !== null ? `${money}硬币` : ''].filter(Boolean).join(' · ') || '暂无统计';
  const lastSuccessTimeShort = Number.isFinite(validity.successAtMs) ? (validity.successDate === validity.todayDate ? formatUtc8(validity.successAtMs).slice(11) : formatUtc8(validity.successAtMs).slice(5)) : '--';
  const todayStatusText = validity.checkedInToday ? (validity.lastSuccess?.message || '今日已完成') : authExpired ? '登录态已失效，请重新抓取或登录' : plannedTime ? `今日计划 ${plannedTime} 执行` : (validity.todayFailed ? (lastResult?.message || '今日异常') : '今日尚未执行');
  const authStatus = authExpired ? '已失效（请重新抓取或登录）' : auth.isComplete ? `完整（${auth.cookieCount} 项 Cookie）` : '未捕获完整 Cookie';
  const authShortStatus = authExpired ? '已失效' : auth.isComplete ? '完整' : '未捕获';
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
<style>:root{color-scheme:light dark;--bg:#f6f7fb;--card:#fff;--fg:#111827;--muted:#6b7280;--bd:#e5e7eb;--accent:#fb7299}@media(prefers-color-scheme:dark){:root{--bg:#111318;--card:#1b1f27;--fg:#f3f4f6;--muted:#9ca3af;--bd:#2b313d;--accent:#f472b6}}body{margin:0;padding:20px 16px;font-family:-apple-system,sans-serif;background:var(--bg);color:var(--fg)}.wrap{max-width:480px;margin:0 auto}.card{background:var(--card);border:1px solid var(--bd);border-radius:14px;padding:18px}h1{font-size:18px;margin:0 0 12px}.banner{padding:10px 12px;border-radius:10px;font-size:14px;font-weight:600;margin-bottom:14px}.banner.ok,.ok{color:#15803d}.banner.ok{background:rgba(21,128,61,.12)}.warn{color:#b45309}.banner.error,.error{color:#b91c1c}.banner.error{background:rgba(185,28,28,.12)}.row{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid var(--bd);font-size:14px}.row:last-of-type{border-bottom:none}.k{color:var(--muted)}.v{text-align:right;font-weight:500}.actions{display:flex;gap:10px;margin-top:16px}a.btn{flex:1;text-align:center;padding:10px;border-radius:10px;text-decoration:none;font-size:14px;font-weight:600;background:var(--accent);color:#fff}a.btn.sec{background:transparent;color:var(--fg);border:1px solid var(--bd)}</style></head>
<body><div class="wrap"><div class="card"><h1>${escapeHtml(title)}</h1>${banner}
<div class="row"><span class="k">数据状态</span><span class="v ${escapeHtml(s.badgeTone)}">${escapeHtml(s.validityLabel)}</span></div>
<div class="row"><span class="k">数据日期</span><span class="v">${escapeHtml(dataDate)}</span></div>
<div class="row"><span class="k">登录态</span><span class="v ${escapeHtml(s.authTone)}">${escapeHtml(s.authStatus)}</span></div>
<div class="row"><span class="k">账号统计</span><span class="v">${escapeHtml(s.statsSummary)}</span></div>
<div class="row"><span class="k">上次成功</span><span class="v">${escapeHtml(s.lastSuccessSummary)}</span></div>
<div class="row"><span class="k">最近结果</span><span class="v">${escapeHtml(s.lastSummary)}</span></div>
<div class="actions"><a class="btn" href="${VIRTUAL_CHECKIN_URL}">立即执行</a><a class="btn sec" href="${VIRTUAL_CHECKIN_URL}?force=1">强刷</a><a class="btn sec" href="${VIRTUAL_STATUS_URL}">刷新</a></div>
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
  const accentFg = { light: '#FB7299', dark: '#F472B6' };

  if (family === 'accessoryInline') return { type: 'widget', refreshAfter, children: [makeText(`B站 · ${snap.badgeLabel}`, { size: 'caption1', weight: 'medium' }, primaryFg)] };
  if (family === 'accessoryCircular') return { type: 'widget', refreshAfter, padding: 4, children: [{ type: 'stack', direction: 'column', alignItems: 'center', gap: 1, children: [makeText('B站', { size: 9.5, weight: 'bold' }, accentFg), makeText(snap.badgeLabel, { size: 9.5, weight: 'semibold' }, badgeTone.fg, { minScale: 0.6 })] }] };
  if (family === 'accessoryRectangular') return { type: 'widget', refreshAfter, padding: 6, gap: 3, children: [{ type: 'stack', direction: 'row', alignItems: 'center', gap: 4, children: [makeText('B站每日任务', { size: 11, weight: 'bold' }, primaryFg), { type: 'spacer' }, makeText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg)] }, makeText(`统计：${snap.statsSummary}`, { size: 10 }, primaryFg), makeText(`凭证：${snap.authShortStatus}`, { size: 10 }, secondaryFg)] };

  const isSmall = family === 'systemSmall';
  const isLarge = family === 'systemLarge' || family === 'systemExtraLarge';
  const syncBadge = snap.syncConfigured ? (snap.syncStatus === 'synced' ? 'Davflare 已同步' : snap.syncStatus === 'unauthorized' ? 'Davflare 未授权' : 'Davflare 同步') : '';
  const footerLeft = isSmall ? (syncBadge || '随机窗口签到') : (syncBadge ? `每日自动任务 · ${syncBadge}` : '观看/分享/直播/漫画 · 随机窗口');
  const rows = isSmall
    ? [makeText(snap.todayStatusText, { size: 11.5, weight: 'semibold' }, badgeTone.fg, { maxLines: 2 }), makeText(`凭证：${snap.authShortStatus}`, { size: 10.5 }, authTone.fg), makeText(snap.statsSummary, { size: 9.5, family: 'Menlo' }, secondaryFg)]
    : [
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('今日状态', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.todayStatusText, { size: isLarge ? 13 : 12, weight: 'semibold' }, badgeTone.fg, { textAlign: 'right' })] },
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('登录凭证', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.authShortStatus, { size: isLarge ? 13 : 12, weight: 'semibold' }, authTone.fg, { textAlign: 'right' })] },
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('等级硬币', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.statsSummary, { size: isLarge ? 12.5 : 11.5, family: 'Menlo' }, primaryFg, { textAlign: 'right' })] },
        ...(isLarge ? [{ type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('最近执行', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.lastSummary, { size: 12 }, secondaryFg, { textAlign: 'right' })] }] : []),
      ];
  return {
    type: 'widget', refreshAfter,
    padding: isSmall ? [10, 11, 10, 11] : (isLarge ? 14 : [10, 14, 10, 14]),
    gap: isSmall ? 5 : (isLarge ? 10 : 6),
    backgroundColor: { light: '#F6F7FB', dark: '#14161A' },
    children: [
      { type: 'stack', direction: 'row', alignItems: 'center', gap: 6, children: [{ type: 'image', src: 'sf-symbol:play.tv.fill', color: accentFg, width: isSmall ? 13 : 15, height: isSmall ? 13 : 15 }, makeText(isSmall ? 'B站签到' : 'B站每日任务', { size: isSmall ? 12 : (isLarge ? 15 : 13.5), weight: 'bold' }, primaryFg), { type: 'spacer' }, { type: 'stack', direction: 'row', alignItems: 'center', padding: [2, 6, 2, 6], borderRadius: 999, backgroundColor: badgeTone.bg, children: [makeText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg)] }] },
      { type: 'stack', direction: 'column', gap: isSmall ? 6 : (isLarge ? 10 : 7), padding: isSmall ? [8, 9, 8, 9] : (isLarge ? [12, 14, 12, 14] : [8, 12, 8, 12]), borderRadius: 12, backgroundColor: { light: '#FFFFFF', dark: '#1E2229' }, children: rows },
      { type: 'spacer' },
      { type: 'stack', direction: 'row', alignItems: 'center', children: [makeText(footerLeft, { size: 10 }, mutedFg), { type: 'spacer' }, makeText(snap.isExpired ? `上次 ${snap.lastSuccessTimeShort}` : `刷新 ${formatUtc8(nowMs).slice(11)}`, { size: 10, family: 'Menlo' }, mutedFg)] },
    ],
  };
}

export default async function (ctx = {}) {
  const mode = ctx?.env?.MODE;
  if (mode === 'notification-test') {
    safeNotify(ctx, { title: 'B站通知测试', body: 'Egern 通知脚本已成功运行。', sound: false, duration: 8 });
    return { type: 'widget', children: [{ type: 'text', text: '通知测试已发送', font: { size: 'body', weight: 'semibold' }, textColor: '#24352A' }], backgroundColor: '#E8F3EC', padding: 16 };
  }
  if (mode === 'http-status') {
    const snap = await getStatusSnapshot(ctx);
    return wantsJsonResponse(ctx)
      ? sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify({ ok: true, ...snap }) })
      : sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: renderHtmlPage('B站每日任务 · 状态', snap) });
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
      : sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: renderHtmlPage('B站每日任务 · 结果', snap, actionResult) });
  }
  if (mode === 'status') return buildStatusWidget(ctx);
  if (mode === 'capture-request') { await captureRequest(ctx); return; }
  if (mode === 'checkin-manual') return buildStatusWidget(ctx, Date.now(), await checkin(ctx, { manual: true }));
  return runScheduledCheckin(ctx);
}
