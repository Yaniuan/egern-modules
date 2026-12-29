/*
 * WorkBuddy 每日签到（Egern 免 MITM 模块）
 * 协议参考：Yaniuan/CF-Workers-WBDaily（上游 CMToolbox/CF-Workers-WBDaily）
 */

const MODULE_ID = 'workbuddy-checkin';
const MODULE_NAME = 'WorkBuddy';
const FULL_NAME = 'WorkBuddy 每日签到';

const UPSTREAM_ORIGIN = 'https://copilot.tencent.com';
const STATUS_URL = `${UPSTREAM_ORIGIN}/v2/billing/meter/checkin-status`;
const DAILY_URL = `${UPSTREAM_ORIGIN}/v2/billing/meter/daily-checkin`;
const REFRESH_URL = `${UPSTREAM_ORIGIN}/v2/plugin/auth/token/refresh`;
const SUMMARY_URL = `${UPSTREAM_ORIGIN}/billing/meter/get-user-resource-summary`;

const VIRTUAL_STATUS_URL = 'http://workbuddy-checkin.egern/status';
const VIRTUAL_CHECKIN_URL = 'http://workbuddy-checkin.egern/checkin';

const CLIENT_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const CODE_ALREADY_CHECKED_IN = 10001;
const DEFAULT_REFRESH_SKEW_MS = 5 * 60 * 1000;
const HTTP_TIMEOUT_MS = 12000;

const DEFAULT_RANDOM_SCHEDULE = true;
const DEFAULT_RANDOM_WINDOW = '08-11';
const MAX_JITTER_SEC = 14;
const DEFAULT_SYNC_URL = 'https://davflare.anixuan.org';
const SYNC_SCHEMA_VERSION = 1;
const SYNC_HTTP_TIMEOUT_MS = 8000;

const KEYS = {
  accessToken: 'workbuddy.access_token',
  refreshToken: 'workbuddy.refresh_token',
  expiresAt: 'workbuddy.expires_at',
  domain: 'workbuddy.domain',
  envAuthSig: 'workbuddy.env_auth_sig',
  authUpdatedAt: 'workbuddy.auth_updated_at',
  lastResult: 'workbuddy.last_result',
  lastSuccess: 'workbuddy.last_success',
  lastStats: 'workbuddy.last_stats',
  dailyPlan: 'workbuddy.daily_plan',
  syncStatus: 'workbuddy.sync_status',
  lastSyncedSig: 'workbuddy.last_synced_sig',
};

const SETTINGS = {
  checkinEnabled: 'WORKBUDDY_CHECKIN_ENABLED',
  checkinNotify: 'WORKBUDDY_CHECKIN_NOTIFY',
  randomSchedule: 'WORKBUDDY_RANDOM_SCHEDULE',
  randomWindow: 'WORKBUDDY_RANDOM_WINDOW',
  token: 'WORKBUDDY_TOKEN',
  refreshToken: 'WORKBUDDY_REFRESH_TOKEN',
  uid: 'WORKBUDDY_UID',
  enterpriseId: 'WORKBUDDY_ENTERPRISE_ID',
  domain: 'WORKBUDDY_DOMAIN',
  policy: 'WORKBUDDY_POLICY',
  syncCode: 'WORKBUDDY_SYNC_CODE',
  syncUrl: 'WORKBUDDY_SYNC_URL',
};

function getEnvString(ctx, name) {
  const value = ctx?.env?.[name];
  return typeof value === 'string' ? value.trim() : String(value ?? '').trim();
}

function settingEnabled(ctx, name, fallback = true) {
  const raw = ctx?.env?.[name];
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  return !['false', '0', 'no', 'off'].includes(String(raw).trim().toLowerCase());
}

async function storageGet(ctx, key) {
  if (!ctx?.storage || typeof ctx.storage.get !== 'function') return null;
  try {
    const value = await Promise.resolve(ctx.storage.get(key));
    return value == null ? null : String(value);
  } catch {
    return null;
  }
}

async function storageSet(ctx, key, value) {
  if (!ctx?.storage || typeof ctx.storage.set !== 'function') return false;
  try {
    await Promise.resolve(ctx.storage.set(key, String(value ?? '')));
    return true;
  } catch {
    return false;
  }
}

async function readJSON(ctx, key, fallback = null) {
  if (!ctx?.storage) return fallback;
  try {
    if (typeof ctx.storage.getJSON === 'function') {
      const val = await Promise.resolve(ctx.storage.getJSON(key));
      return val == null ? fallback : val;
    }
    const raw = await storageGet(ctx, key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

async function writeJSON(ctx, key, value) {
  if (!ctx?.storage) return false;
  try {
    if (typeof ctx.storage.setJSON === 'function') {
      await Promise.resolve(ctx.storage.setJSON(key, value));
      return true;
    }
    return await storageSet(ctx, key, JSON.stringify(value));
  } catch {
    return false;
  }
}

function redact(value, secrets = []) {
  let out = String(value ?? '')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer ***')
    .replace(/(access[_-]?token|refresh[_-]?token|token|authorization|cookie|secret|egc_[A-Za-z0-9_-]+)\s*[=:]\s*[^;\s,"]+/gi, '$1=***')
    .replace(/[A-Za-z0-9_-]{36,}/g, '***');
  for (const s of secrets) {
    if (typeof s === 'string' && s.length >= 6 && out.includes(s)) {
      out = out.split(s).join('***');
    }
  }
  return out.slice(0, 1000);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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

function parseRandomWindow(raw) {
  const m = String(raw || '').trim().match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
  if (m) {
    const startHour = Number(m[1]);
    const endHour = Number(m[2]);
    if (
      Number.isInteger(startHour)
      && Number.isInteger(endHour)
      && startHour >= 0
      && endHour <= 24
      && startHour < endHour
    ) {
      return {
        startHour,
        endHour,
        key: `${String(startHour).padStart(2, '0')}-${String(endHour).padStart(2, '0')}`,
      };
    }
  }
  return { startHour: 8, endHour: 11, key: DEFAULT_RANDOM_WINDOW };
}

function sleepMs(ms) {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

function fingerprint(text) {
  const s = String(text ?? '');
  if (!s) return '';
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ((c + i) & 0xff), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function firstHeader(headers, name) {
  if (!headers) return '';
  const obj = typeof headers.entries === 'function' ? Object.fromEntries(headers.entries()) : headers;
  const lower = String(name || '').toLowerCase();
  const key = Object.keys(obj).find((k) => k.toLowerCase() === lower);
  return key ? String(obj[key] ?? '').trim() : '';
}

async function readBodyText(resp) {
  if (!resp) return '';
  if (typeof resp.body === 'string') return resp.body;
  if (typeof resp.text === 'function') {
    try { return await resp.text(); } catch {}
  }
  if (typeof resp.json === 'function') {
    try { return JSON.stringify(await resp.json()); } catch {}
  }
  return '';
}

function b64urlDecodeText(input) {
  const norm = String(input || '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = norm + '='.repeat((4 - (norm.length % 4)) % 4);
  if (typeof atob === 'function') {
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    if (typeof TextDecoder === 'function') return new TextDecoder('utf-8').decode(bytes);
    return bin;
  }
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(padded, 'base64').toString('utf8');
  }
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  let buf = 0;
  let bits = 0;
  for (let i = 0; i < norm.length; i += 1) {
    const idx = alphabet.indexOf(norm[i]);
    if (idx < 0) continue;
    buf = (buf << 6) | idx;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((buf >> bits) & 0xff);
    }
  }
  return out;
}

export function decodeJwtPayload(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const parsed = JSON.parse(b64urlDecodeText(parts[1]));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function tokenExpiresAtMs(token) {
  const payload = decodeJwtPayload(token);
  if (!payload) return null;
  const exp = typeof payload.exp === 'number' ? payload.exp : Number(payload.exp);
  if (!Number.isFinite(exp) || exp <= 0) return null;
  return exp > 1e12 ? Math.trunc(exp) : Math.trunc(exp * 1000);
}

function stripBearer(raw) {
  return String(raw || '').trim().replace(/^Bearer\s+/i, '').trim();
}

export function parseEnvCredentials(ctx) {
  const rawTokenField = getEnvString(ctx, SETTINGS.token);
  let token = '';
  let refreshToken = getEnvString(ctx, SETTINGS.refreshToken);
  let uid = getEnvString(ctx, SETTINGS.uid);
  let enterpriseId = getEnvString(ctx, SETTINGS.enterpriseId);
  let domain = getEnvString(ctx, SETTINGS.domain);

  if (rawTokenField.startsWith('{')) {
    try {
      const parsed = JSON.parse(rawTokenField);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        token = stripBearer(parsed.accessToken || parsed.access_token || parsed.token || '');
        if (!refreshToken) refreshToken = String(parsed.refreshToken || parsed.refresh_token || '').trim();
        if (!uid) uid = String(parsed.uid || parsed.userId || parsed.user_id || '').trim();
        if (!enterpriseId) enterpriseId = String(parsed.enterpriseId || parsed.enterprise_id || '').trim();
        if (!domain) domain = String(parsed.domain || '').trim();
      }
    } catch {
      token = stripBearer(rawTokenField);
    }
  } else {
    token = stripBearer(rawTokenField);
  }

  return { token, refreshToken, uid, enterpriseId, domain };
}

async function resolveAccount(ctx, nowMs = Date.now()) {
  const envCred = parseEnvCredentials(ctx);
  const envSig = (envCred.token || envCred.refreshToken)
    ? fingerprint(`${envCred.token}|${envCred.refreshToken}`)
    : '';
  const storedEnvSig = await storageGet(ctx, KEYS.envAuthSig) || '';

  if (envSig && envSig !== storedEnvSig) {
    if (envCred.token) await storageSet(ctx, KEYS.accessToken, envCred.token);
    if (envCred.refreshToken) await storageSet(ctx, KEYS.refreshToken, envCred.refreshToken);
    const expMs = tokenExpiresAtMs(envCred.token);
    if (expMs !== null) await storageSet(ctx, KEYS.expiresAt, String(expMs));
    if (envCred.domain) await storageSet(ctx, KEYS.domain, envCred.domain);
    await storageSet(ctx, KEYS.envAuthSig, envSig);
    await storageSet(ctx, KEYS.authUpdatedAt, new Date(nowMs).toISOString());
  }

  const storedToken = await storageGet(ctx, KEYS.accessToken) || '';
  const storedRefresh = await storageGet(ctx, KEYS.refreshToken) || '';
  const storedExpRaw = await storageGet(ctx, KEYS.expiresAt);
  const storedExp = storedExpRaw && Number.isFinite(Number(storedExpRaw)) ? Number(storedExpRaw) : null;
  const storedDomain = await storageGet(ctx, KEYS.domain) || '';

  return {
    token: storedToken || envCred.token,
    refreshToken: storedRefresh || envCred.refreshToken,
    expiresAt: storedExp ?? tokenExpiresAtMs(storedToken || envCred.token),
    uid: envCred.uid,
    enterpriseId: envCred.enterpriseId,
    domain: storedDomain || envCred.domain,
  };
}

function buildUpstreamHeaders(account, extra = {}) {
  const headers = {
    accept: 'application/json, text/plain, */*',
    'accept-language': 'zh-CN,zh;q=0.9',
    authorization: `Bearer ${account.token || ''}`,
    'content-type': 'application/json',
    'user-agent': CLIENT_USER_AGENT,
    origin: UPSTREAM_ORIGIN,
    referer: `${UPSTREAM_ORIGIN}/`,
  };
  if (account.uid) headers['x-user-id'] = account.uid;
  if (account.enterpriseId) {
    headers['x-enterprise-id'] = account.enterpriseId;
    headers['x-tenant-id'] = account.enterpriseId;
  }
  if (account.domain) headers['x-domain'] = account.domain;
  for (const [k, v] of Object.entries(extra)) {
    if (typeof v === 'string' && v) headers[k.toLowerCase()] = v;
  }
  return headers;
}

function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function toFiniteNumber(value) {
  return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))
    ? Number(value)
    : null;
}

function parseTimestampMs(iso) {
  if (typeof iso !== 'string' || !iso) return -Infinity;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : -Infinity;
}

function normalizeUsableSuccessRecord(record) {
  if (!record || typeof record !== 'object' || record.ok !== true) return null;
  const hasDate = typeof record.date === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(record.date)
    && Number.isFinite(Date.parse(`${record.date}T00:00:00+08:00`));
  const hasAt = typeof record.at === 'string' && Number.isFinite(Date.parse(record.at));
  return hasDate || hasAt ? record : null;
}

function getSuccessTimestampMs(record) {
  const v = normalizeUsableSuccessRecord(record);
  if (!v) return -Infinity;
  const atMs = parseTimestampMs(v.at);
  return Number.isFinite(atMs) ? atMs : parseTimestampMs(v.date ? `${v.date}T00:00:00+08:00` : '');
}

function inspectDailyCacheValidity(lastSuccess, lastResult, nowMs = Date.now()) {
  const todayDate = formatUtc8(nowMs).slice(0, 10);
  const dayStartMs = getUtc8DayStartMs(nowMs);
  const effectiveSuccess = normalizeUsableSuccessRecord(lastSuccess) || normalizeUsableSuccessRecord(lastResult);
  const successAtMs = effectiveSuccess?.at ? Date.parse(effectiveSuccess.at) : NaN;
  const hasDate = typeof effectiveSuccess?.date === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(effectiveSuccess.date)
    && Number.isFinite(Date.parse(`${effectiveSuccess.date}T00:00:00+08:00`));
  const successDate = hasDate
    ? effectiveSuccess.date
    : (Number.isFinite(successAtMs) ? formatUtc8(successAtMs).slice(0, 10) : '');
  const lastAtMs = lastResult?.at ? Date.parse(lastResult.at) : NaN;
  const lastDate = lastResult?.date || (Number.isFinite(lastAtMs) ? formatUtc8(lastAtMs).slice(0, 10) : '');
  const isValid = Boolean(effectiveSuccess && successDate === todayDate);
  const isExpired = Boolean(effectiveSuccess && successDate !== todayDate);
  const todayFailed = Boolean(lastResult && lastResult.ok === false && lastDate === todayDate);
  const refetchFailed = Boolean(isExpired && todayFailed);
  const validityStatus = isValid ? 'valid' : refetchFailed ? 'expired_refetch_failed' : isExpired ? 'expired' : 'missing';
  const validityLabel = validityStatus === 'valid'
    ? '有效（今日已签）'
    : validityStatus === 'expired_refetch_failed'
      ? '数据已过期 · 重新签到失败（保留上次成功数据）'
      : validityStatus === 'expired'
        ? '数据已过期 · 待重新签到'
        : '暂无有效数据 · 待签到';
  return {
    todayDate,
    isValid,
    checkedInToday: isValid,
    isExpired,
    isMissing: !effectiveSuccess,
    todayFailed,
    refetchFailed,
    validityStatus,
    validityLabel,
    expiresAt: isValid ? new Date(dayStartMs + 86400000).toISOString() : null,
    lastSuccess: effectiveSuccess,
    successAtMs,
    successDate,
    lastAtMs,
    lastDate,
  };
}

function sanitizeStats(stats) {
  if (!stats || typeof stats !== 'object') return null;
  const totalLeft = toFiniteNumber(stats.totalLeft);
  const credit = toFiniteNumber(stats.credit);
  const streakDays = toFiniteNumber(stats.streakDays);
  if (totalLeft === null && credit === null && streakDays === null) return null;
  return {
    totalLeft: totalLeft === null ? null : round2(totalLeft),
    credit,
    streakDays,
  };
}

function getSyncConfig(ctx) {
  const code = getEnvString(ctx, SETTINGS.syncCode);
  if (!code) return null;
  const rawUrl = getEnvString(ctx, SETTINGS.syncUrl) || DEFAULT_SYNC_URL;
  if (!/^https?:\/\//i.test(rawUrl)) return null;
  return {
    baseUrl: rawUrl.replace(/\/+$/, ''),
    code,
    moduleId: MODULE_ID,
  };
}

function sanitizeSyncRecord(record, secrets = []) {
  if (!record || typeof record !== 'object') return null;
  const atMs = typeof record.at === 'string' ? Date.parse(record.at) : NaN;
  const hasDate = typeof record.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(record.date);
  const date = hasDate ? record.date : (Number.isFinite(atMs) ? formatUtc8(atMs).slice(0, 10) : '');
  if (!date && !Number.isFinite(atMs)) return null;
  const at = Number.isFinite(atMs) ? new Date(atMs).toISOString() : new Date(`${date}T00:00:00+08:00`).toISOString();
  return {
    at,
    date,
    ok: Boolean(record.ok),
    status: typeof record.status === 'string' && record.status ? record.status : (record.ok ? 'success' : 'error'),
    message: redact(record.message || record.title || '', secrets).slice(0, 240),
  };
}

function computeLocalSyncSignature(lastSuccess, lastResult, lastStats, authUpdatedAt = '') {
  const s = lastSuccess?.at || lastSuccess?.date || '';
  const r = lastResult?.at || '';
  const t = lastStats?.totalLeft ?? '';
  const d = lastStats?.streakDays ?? '';
  return (s || r || t !== '' || d !== '' || authUpdatedAt) ? `${s}|${r}|${t}|${d}|${authUpdatedAt}` : '';
}

function formatStatsBrief(stats) {
  if (!stats) return '';
  const parts = [];
  if (toFiniteNumber(stats.totalLeft) !== null) parts.push(`余${stats.totalLeft}`);
  if (toFiniteNumber(stats.streakDays) !== null) parts.push(`连${stats.streakDays}天`);
  return parts.join(' · ');
}

async function pullRemoteCache(ctx, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.get !== 'function') {
    return { used: false, updatedLocal: false, unauthorized: false, reason: 'unconfigured' };
  }
  const envCred = parseEnvCredentials(ctx);
  const secrets = [config.code, envCred.token, envCred.refreshToken, await storageGet(ctx, KEYS.accessToken) || '', await storageGet(ctx, KEYS.refreshToken) || ''];
  try {
    const resp = await ctx.http.get(`${config.baseUrl}/api/egern/sync?module=${encodeURIComponent(config.moduleId)}`, {
      headers: { Authorization: `Bearer ${config.code}`, 'X-Egern-Code': config.code, Accept: 'application/json' },
      timeout: SYNC_HTTP_TIMEOUT_MS,
    });
    const status = Number(resp?.status ?? resp?.statusCode ?? 0);
    if (status === 401 || status === 403) {
      await storageSet(ctx, KEYS.syncStatus, 'unauthorized');
      return { used: false, updatedLocal: false, unauthorized: true, reason: 'unauthorized' };
    }
    if (!Number.isFinite(status) || status < 200 || status >= 300) {
      return { used: false, updatedLocal: false, unauthorized: false, reason: status === 404 ? 'not_found' : `http_${status || 'error'}` };
    }
    const raw = await readBodyText(resp);
    let parsed = null;
    try { parsed = raw ? JSON.parse(raw) : null; } catch { return { used: false, updatedLocal: false, unauthorized: false, reason: 'invalid_json' }; }
    const payload = (parsed?.ok === true && parsed?.data && typeof parsed.data === 'object') ? parsed.data : parsed;
    if (!payload || payload.version !== SYNC_SCHEMA_VERSION) {
      return { used: false, updatedLocal: false, unauthorized: false, reason: 'invalid_snapshot' };
    }
    const remoteSuccess = sanitizeSyncRecord(payload.lastSuccess, secrets);
    const remoteResult = sanitizeSyncRecord(payload.lastResult, secrets);
    const remoteStats = sanitizeStats(payload.lastStats);
    let updatedLocal = false;
    let validToday = false;
    if (remoteSuccess && remoteSuccess.ok) {
      const localSuccess = normalizeUsableSuccessRecord(await readJSON(ctx, KEYS.lastSuccess, null));
      const rv = inspectDailyCacheValidity(remoteSuccess, null, nowMs);
      validToday = rv.isValid;
      if (!localSuccess || getSuccessTimestampMs(remoteSuccess) > getSuccessTimestampMs(localSuccess)) {
        await writeJSON(ctx, KEYS.lastSuccess, remoteSuccess);
        if (rv.isValid) await writeJSON(ctx, KEYS.lastResult, remoteSuccess);
        updatedLocal = true;
      }
    }
    if (remoteResult && !(await readJSON(ctx, KEYS.lastResult, null))) {
      await writeJSON(ctx, KEYS.lastResult, remoteResult);
      updatedLocal = true;
    }
    if (remoteStats && (updatedLocal || !(await readJSON(ctx, KEYS.lastStats, null)))) {
      await writeJSON(ctx, KEYS.lastStats, remoteStats);
    }
    await storageSet(ctx, KEYS.syncStatus, 'synced');
    if (updatedLocal || validToday) {
      const sig = computeLocalSyncSignature(
        await readJSON(ctx, KEYS.lastSuccess, null),
        await readJSON(ctx, KEYS.lastResult, null),
        await readJSON(ctx, KEYS.lastStats, null),
        await storageGet(ctx, KEYS.authUpdatedAt) || '',
      );
      if (sig) await storageSet(ctx, KEYS.lastSyncedSig, sig);
    }
    return { used: true, updatedLocal, unauthorized: false, validToday };
  } catch {
    return { used: false, updatedLocal: false, unauthorized: false, reason: 'network_error' };
  }
}

async function pushRemoteCache(ctx, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.post !== 'function') {
    return { uploaded: false, reason: 'unconfigured' };
  }
  const envCred = parseEnvCredentials(ctx);
  const secrets = [config.code, envCred.token, envCred.refreshToken, await storageGet(ctx, KEYS.accessToken) || '', await storageGet(ctx, KEYS.refreshToken) || ''];
  const lastSuccess = sanitizeSyncRecord(await readJSON(ctx, KEYS.lastSuccess, null), secrets);
  const lastResult = sanitizeSyncRecord(await readJSON(ctx, KEYS.lastResult, null), secrets);
  const lastStats = sanitizeStats(await readJSON(ctx, KEYS.lastStats, null));
  const hasAuth = Boolean(envCred.token || envCred.refreshToken || await storageGet(ctx, KEYS.accessToken));
  const authUpdatedAt = await storageGet(ctx, KEYS.authUpdatedAt) || null;
  if (!lastSuccess && !lastResult && !hasAuth) {
    return { uploaded: false, reason: 'empty_payload' };
  }
  // Never upload access_token / refresh_token / credentials; only sanitized status metadata.
  const brief = formatStatsBrief(lastStats);
  const payload = {
    meta: {
      date: lastSuccess?.date || lastResult?.date || null,
      summary: brief || lastSuccess?.message || lastResult?.message || (hasAuth ? '已配置凭据' : null),
      checkedIn: Boolean(lastSuccess && inspectDailyCacheValidity(lastSuccess, null, nowMs).isValid),
      hasAuth,
    },
    data: {
      version: SYNC_SCHEMA_VERSION,
      updatedAt: new Date(nowMs).toISOString(),
      date: lastSuccess?.date || lastResult?.date || null,
      lastSuccess,
      lastResult,
      lastStats,
      authUpdatedAt,
    },
  };
  try {
    const resp = await ctx.http.post(`${config.baseUrl}/api/egern/sync?module=${encodeURIComponent(config.moduleId)}`, {
      headers: {
        Authorization: `Bearer ${config.code}`,
        'X-Egern-Code': config.code,
        'Content-Type': 'application/json; charset=utf-8',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      timeout: SYNC_HTTP_TIMEOUT_MS,
    });
    const status = Number(resp?.status ?? resp?.statusCode ?? 0);
    if (status === 401 || status === 403) {
      await storageSet(ctx, KEYS.syncStatus, 'unauthorized');
      return { uploaded: false, unauthorized: true, reason: 'unauthorized' };
    }
    if (!Number.isFinite(status) || status < 200 || status >= 300) {
      return { uploaded: false, reason: `http_${status || 'error'}` };
    }
    await storageSet(ctx, KEYS.syncStatus, 'synced');
    const sig = computeLocalSyncSignature(lastSuccess, lastResult, lastStats, authUpdatedAt || '');
    if (sig) await storageSet(ctx, KEYS.lastSyncedSig, sig);
    return { uploaded: true, status };
  } catch {
    return { uploaded: false, reason: 'network_error' };
  }
}

async function backfillRemoteIfNeeded(ctx, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.post !== 'function') {
    return { uploaded: false, reason: 'unconfigured' };
  }
  const lastSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
  if (!inspectDailyCacheValidity(lastSuccess, null, nowMs).isValid) {
    return { uploaded: false, reason: 'not_valid_today' };
  }
  const sig = computeLocalSyncSignature(
    lastSuccess,
    await readJSON(ctx, KEYS.lastResult, null),
    await readJSON(ctx, KEYS.lastStats, null),
    await storageGet(ctx, KEYS.authUpdatedAt) || '',
  );
  if (!sig || await storageGet(ctx, KEYS.lastSyncedSig) === sig) {
    return { uploaded: false, reason: 'already_synced' };
  }
  return pushRemoteCache(ctx, nowMs);
}

async function getOrCreateDailyPlan(ctx, nowMs, randomFn = Math.random) {
  const todayDate = formatUtc8(nowMs).slice(0, 10);
  const win = parseRandomWindow(getEnvString(ctx, SETTINGS.randomWindow));
  const cached = await readJSON(ctx, KEYS.dailyPlan, null);
  if (cached && cached.date === todayDate && cached.window === win.key && Number.isFinite(cached.targetAtMs)) {
    return cached;
  }
  const dayStartMs = getUtc8DayStartMs(nowMs);
  const totalMinutes = (win.endHour - win.startHour) * 60;
  const offsetMin = Math.min(totalMinutes - 1, Math.max(0, Math.floor(randomFn() * totalMinutes)));
  const jitterSec = Math.min(MAX_JITTER_SEC, Math.max(0, Math.floor(randomFn() * (MAX_JITTER_SEC + 1))));
  const targetAtMs = dayStartMs + win.startHour * 3600000 + offsetMin * 60000;
  const plan = {
    date: todayDate,
    window: win.key,
    targetAtMs,
    targetTime: formatUtc8(targetAtMs).slice(11),
    jitterSec,
  };
  await writeJSON(ctx, KEYS.dailyPlan, plan);
  return plan;
}

function makeNotify(ctx, allowed, title, body, sound = false, secrets = []) {
  if (!allowed) return;
  try {
    ctx?.notify?.({
      title: redact(title, secrets),
      body: redact(body, secrets),
      sound,
      duration: 8,
    });
  } catch {}
}

async function postUpstream(ctx, url, account, extraHeaders = {}, body = '{}') {
  if (typeof ctx?.http?.post !== 'function') {
    throw new Error('缺少 ctx.http.post 运行环境');
  }
  const options = {
    headers: buildUpstreamHeaders(account, extraHeaders),
    body,
    timeout: HTTP_TIMEOUT_MS,
  };
  const policy = getEnvString(ctx, SETTINGS.policy);
  if (policy) options.policy = policy;
  const resp = await ctx.http.post(url, options);
  const status = Number(resp?.status ?? resp?.statusCode ?? 0);
  const raw = await readBodyText(resp);
  let parsed = null;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    parsed = null;
  }
  return { status, raw, parsed };
}

function shouldRefreshToken(account, nowMs, skewMs = DEFAULT_REFRESH_SKEW_MS) {
  if (!account?.refreshToken) return false;
  const fromJwt = tokenExpiresAtMs(account.token);
  const known = fromJwt === null ? (Number.isFinite(account.expiresAt) ? account.expiresAt : null) : fromJwt;
  if (known === null) return false;
  return known - nowMs <= skewMs;
}

async function ensureFreshToken(ctx, account, nowMs, { force = false } = {}) {
  const needed = force ? Boolean(account.refreshToken) : shouldRefreshToken(account, nowMs);
  if (!needed) return { account, refreshed: false, error: null };
  if (!account.token || !account.refreshToken) return { account, refreshed: false, error: '缺少续期所需凭据' };

  try {
    const res = await postUpstream(ctx, REFRESH_URL, account, {
      'x-refresh-token': account.refreshToken,
      'x-auth-refresh-source': 'plugin',
    }, '{}');
    if (res.status < 200 || res.status >= 300) {
      return { account, refreshed: false, error: `HTTP ${res.status}` };
    }
    const code = Number(res.parsed?.code);
    if (Number.isFinite(code) && code !== 0 && code !== 200) {
      return { account, refreshed: false, error: `code=${code}${res.parsed?.msg ? `：${res.parsed.msg}` : ''}` };
    }
    const data = res.parsed?.data;
    const newAccess = String(data?.accessToken || data?.access_token || '').trim();
    if (!newAccess) {
      return { account, refreshed: false, error: '刷新响应缺少 accessToken' };
    }
    const newRefresh = String(data?.refreshToken || data?.refresh_token || '').trim() || account.refreshToken;
    const newDomain = String(data?.domain || '').trim() || account.domain;
    let newExp = null;
    const rawExpAt = Number(data?.expiresAt ?? data?.expires_at);
    if (Number.isFinite(rawExpAt) && rawExpAt > 0) {
      newExp = rawExpAt > 1e12 ? Math.trunc(rawExpAt) : Math.trunc(rawExpAt * 1000);
    } else {
      const expiresIn = Number(data?.expiresIn ?? data?.expires_in);
      if (Number.isFinite(expiresIn) && expiresIn > 0) newExp = nowMs + Math.trunc(expiresIn) * 1000;
      else newExp = tokenExpiresAtMs(newAccess);
    }

    await storageSet(ctx, KEYS.accessToken, newAccess);
    if (newRefresh) await storageSet(ctx, KEYS.refreshToken, newRefresh);
    if (newExp !== null) await storageSet(ctx, KEYS.expiresAt, String(newExp));
    if (newDomain) await storageSet(ctx, KEYS.domain, newDomain);
    await storageSet(ctx, KEYS.authUpdatedAt, new Date(nowMs).toISOString());

    return {
      account: { ...account, token: newAccess, refreshToken: newRefresh, expiresAt: newExp, domain: newDomain },
      refreshed: true,
      error: null,
    };
  } catch (err) {
    return { account, refreshed: false, error: String(err?.message || err || '刷新网络异常') };
  }
}

async function fetchCreditsSummarySafely(ctx, account) {
  try {
    const res = await postUpstream(ctx, SUMMARY_URL, account, {}, '{}');
    if (res.status < 200 || res.status >= 300 || !res.parsed) return null;
    const code = Number(res.parsed?.code);
    if (Number.isFinite(code) && code !== 0 && code !== 200) return null;
    const packages = res.parsed?.data?.Packages ?? res.parsed?.Packages;
    if (!Array.isArray(packages)) return null;
    const sum = packages.reduce((acc, item) => acc + Math.max(0, Number(item?.CycleRemainCapacity) || 0), 0);
    return round2(sum);
  } catch {
    return null;
  }
}

async function runCheckinOnce(ctx, account, secrets) {
  let statusRes;
  try {
    statusRes = await postUpstream(ctx, STATUS_URL, account, {}, '{}');
  } catch (err) {
    return { ok: false, status: 'network_error', tokenInvalid: false, message: `查询签到状态网络异常：${redact(err?.message || err, secrets)}` };
  }

  if (statusRes.status === 401) {
    return { ok: false, status: 'auth_expired', tokenInvalid: true, message: 'Token 已失效（HTTP 401）' };
  }
  if (statusRes.status === 403) {
    return { ok: false, status: 'network_error', tokenInvalid: false, message: '上游拒绝访问（HTTP 403）：可能是出口 IP 被风控或限流，请稍后重试' };
  }
  if (statusRes.status === 429) {
    return { ok: false, status: 'network_error', tokenInvalid: false, message: '上游限流（HTTP 429），请稍后再试' };
  }
  if (statusRes.status >= 500) {
    return { ok: false, status: 'network_error', tokenInvalid: false, message: `上游服务异常（HTTP ${statusRes.status}）` };
  }
  if (statusRes.status < 200 || statusRes.status >= 300 || !statusRes.parsed || statusRes.parsed.code !== 0) {
    const code = statusRes.parsed?.code ?? statusRes.status;
    const msg = statusRes.parsed?.msg || statusRes.parsed?.message || `HTTP ${statusRes.status || 'error'}`;
    return { ok: false, status: 'error', tokenInvalid: false, message: `查询签到状态失败（${code}）：${redact(msg, secrets)}` };
  }

  const sData = statusRes.parsed.data || {};
  const sStreak = toFiniteNumber(sData.streak_days ?? sData.streakDays);
  if (sData.today_checked_in === true) {
    return {
      ok: true,
      status: 'already_checked_in',
      tokenInvalid: false,
      credit: null,
      streakDays: sStreak,
      message: `今日已签到，连续 ${sStreak ?? 0} 天`,
    };
  }

  let dailyRes;
  try {
    dailyRes = await postUpstream(ctx, DAILY_URL, account, {}, '{}');
  } catch (err) {
    return { ok: false, status: 'network_error', tokenInvalid: false, message: `执行签到网络异常：${redact(err?.message || err, secrets)}` };
  }

  if (dailyRes.status === 401) {
    return { ok: false, status: 'auth_expired', tokenInvalid: true, message: 'Token 已失效（HTTP 401）' };
  }
  if (dailyRes.status === 403) {
    return { ok: false, status: 'network_error', tokenInvalid: false, message: '上游拒绝访问（HTTP 403）：可能是出口 IP 被风控或限流，请稍后重试' };
  }
  if (dailyRes.status === 429) {
    return { ok: false, status: 'network_error', tokenInvalid: false, message: '上游限流（HTTP 429），请稍后再试' };
  }
  if (dailyRes.status >= 500) {
    return { ok: false, status: 'network_error', tokenInvalid: false, message: `上游服务异常（HTTP ${dailyRes.status}）` };
  }

  // Non-2xx with business body { code: 10001 } means already checked in today (idempotent).
  if (dailyRes.parsed && Number(dailyRes.parsed.code) === CODE_ALREADY_CHECKED_IN) {
    return {
      ok: true,
      status: 'already_checked_in',
      tokenInvalid: false,
      credit: null,
      streakDays: sStreak,
      message: redact(dailyRes.parsed.msg || dailyRes.parsed.message || '今天已签到，请明天再来', secrets),
    };
  }

  if (dailyRes.status < 200 || dailyRes.status >= 300 || !dailyRes.parsed || dailyRes.parsed.code !== 0) {
    const code = dailyRes.parsed?.code ?? dailyRes.status;
    const msg = dailyRes.parsed?.msg || dailyRes.parsed?.message || `HTTP ${dailyRes.status || 'error'}`;
    return { ok: false, status: 'error', tokenInvalid: false, message: `签到失败（${code}）：${redact(msg, secrets)}` };
  }

  const dData = dailyRes.parsed.data || {};
  const credit = toFiniteNumber(dData.credit);
  const streakDays = toFiniteNumber(dData.streak_days ?? dData.streakDays);
  return {
    ok: true,
    status: 'success',
    tokenInvalid: false,
    credit,
    streakDays,
    message: `签到成功，+${credit ?? 0} 额度，连续 ${streakDays ?? 0} 天`,
  };
}

async function recordRunResult(ctx, item, stats, nowMs) {
  await writeJSON(ctx, KEYS.lastResult, item);
  if (item.ok) {
    await writeJSON(ctx, KEYS.lastSuccess, {
      at: item.at,
      date: item.date,
      ok: true,
      status: item.status,
      message: item.message,
    });
  }
  if (stats) {
    const cleanStats = sanitizeStats(stats);
    if (cleanStats) await writeJSON(ctx, KEYS.lastStats, cleanStats);
  }
  if (getSyncConfig(ctx) && item.ok) {
    await pushRemoteCache(ctx, nowMs);
  }
}

export async function runCheckin(ctx = {}, { nowMs = Date.now(), notify = true } = {}) {
  const date = formatUtc8(nowMs).slice(0, 10);
  const at = new Date(nowMs).toISOString();
  const initialAccount = await resolveAccount(ctx, nowMs);
  const syncCode = getEnvString(ctx, SETTINGS.syncCode);
  const secrets = [initialAccount.token, initialAccount.refreshToken, syncCode];

  if (!initialAccount.token) {
    const item = {
      at,
      date,
      ok: false,
      status: 'missing_auth',
      message: '未配置 WORKBUDDY_TOKEN，请在模块环境变量中填入 WorkBuddy access_token（推荐同时填写 refresh_token）',
    };
    await recordRunResult(ctx, item, null, nowMs);
    makeNotify(ctx, notify, `${MODULE_NAME} · 未配置`, item.message, true, secrets);
    return item;
  }

  const prepared = await ensureFreshToken(ctx, initialAccount, nowMs);
  let effective = prepared.account;
  let refreshError = prepared.error;
  secrets.push(effective.token, effective.refreshToken);

  let outcome = await runCheckinOnce(ctx, effective, secrets);
  if (outcome.tokenInvalid && !prepared.refreshed && effective.refreshToken) {
    const forced = await ensureFreshToken(ctx, effective, nowMs, { force: true });
    if (forced.refreshed) {
      effective = forced.account;
      refreshError = null;
      secrets.push(effective.token, effective.refreshToken);
      outcome = await runCheckinOnce(ctx, effective, secrets);
    } else if (forced.error) {
      refreshError = forced.error;
    }
  }

  if (outcome.status === 'auth_expired' && refreshError) {
    outcome = {
      ...outcome,
      message: `Token 已失效（HTTP 401），自动续期失败：${redact(refreshError, secrets)}`,
    };
  }

  let stats = null;
  let finalMessage = outcome.message;
  if (outcome.ok) {
    const totalLeft = await fetchCreditsSummarySafely(ctx, effective);
    stats = { totalLeft, credit: outcome.credit ?? null, streakDays: outcome.streakDays ?? null };
    if (totalLeft !== null) finalMessage = `${outcome.message} · 剩余 ${totalLeft}`;
  }

  const item = {
    at,
    date,
    ok: outcome.ok,
    status: outcome.status,
    message: redact(finalMessage, secrets).slice(0, 240),
  };
  await recordRunResult(ctx, item, stats, nowMs);

  const titleSuffix = item.status === 'success'
    ? '签到成功'
    : item.status === 'already_checked_in'
      ? '今日已签'
      : item.status === 'auth_expired'
        ? '登录失效'
        : item.status === 'network_error'
          ? '网络/风控异常'
          : '签到失败';
  makeNotify(ctx, notify, `${MODULE_NAME} · ${titleSuffix}`, item.message, !item.ok, secrets);
  return item;
}

export async function getStatusSnapshot(ctx = {}, nowMs = Date.now()) {
  const envCred = parseEnvCredentials(ctx);
  const storedToken = await storageGet(ctx, KEYS.accessToken) || '';
  const storedRefresh = await storageGet(ctx, KEYS.refreshToken) || '';
  const hasAuth = Boolean(storedToken || envCred.token);
  const hasRefreshToken = Boolean(storedRefresh || envCred.refreshToken);
  const lastSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
  const lastResult = await readJSON(ctx, KEYS.lastResult, null);
  const lastStats = sanitizeStats(await readJSON(ctx, KEYS.lastStats, null));
  const dailyPlan = await readJSON(ctx, KEYS.dailyPlan, null);
  const randomEnabled = settingEnabled(ctx, SETTINGS.randomSchedule, DEFAULT_RANDOM_SCHEDULE);
  const randomWindow = parseRandomWindow(getEnvString(ctx, SETTINGS.randomWindow)).key;
  const validity = inspectDailyCacheValidity(lastSuccess, lastResult, nowMs);
  const authUpdatedAtMs = parseTimestampMs(await storageGet(ctx, KEYS.authUpdatedAt) || '');
  const isAuthExpiredResult = Boolean(
    lastResult && lastResult.ok === false && (lastResult.status === 'auth_expired' || lastResult.status === 'expired'),
  );
  const latestGoodAuthMs = Math.max(
    Number.isFinite(validity.successAtMs) ? validity.successAtMs : 0,
    Number.isFinite(authUpdatedAtMs) ? authUpdatedAtMs : 0,
  );
  const authExpired = Boolean(
    hasAuth
    && isAuthExpiredResult
    && (!Number.isFinite(validity.lastAtMs) || latestGoodAuthMs === 0 || validity.lastAtMs >= latestGoodAuthMs),
  );
  const plannedTime = !validity.checkedInToday && randomEnabled && dailyPlan?.date === validity.todayDate && dailyPlan?.targetTime
    ? dailyPlan.targetTime
    : null;

  let badgeLabel = '待签到';
  let badgeTone = 'warn';
  if (validity.checkedInToday) {
    badgeLabel = '今日已签';
    badgeTone = 'ok';
  } else if (authExpired) {
    badgeLabel = '登录失效';
    badgeTone = 'error';
  } else if (validity.refetchFailed) {
    badgeLabel = '已过期·失败';
    badgeTone = 'error';
  } else if (validity.todayFailed) {
    badgeLabel = lastResult?.status === 'missing_auth' ? '未配置' : '签到异常';
    badgeTone = 'error';
  } else if (!hasAuth) {
    badgeLabel = '未配置';
    badgeTone = 'error';
  } else if (validity.isExpired) {
    badgeLabel = '数据已过期';
    badgeTone = 'warn';
  }

  const secrets = [envCred.token, envCred.refreshToken, storedToken, storedRefresh, getEnvString(ctx, SETTINGS.syncCode)];
  const lastSuccessTimeShort = Number.isFinite(validity.successAtMs)
    ? (validity.successDate === validity.todayDate ? formatUtc8(validity.successAtMs).slice(11) : formatUtc8(validity.successAtMs).slice(5))
    : '--';
  const totalLeftText = lastStats?.totalLeft !== null && lastStats?.totalLeft !== undefined ? String(lastStats.totalLeft) : '--';
  const streakText = lastStats?.streakDays !== null && lastStats?.streakDays !== undefined ? `连签 ${lastStats.streakDays} 天` : '';
  const todayStatusText = validity.checkedInToday
    ? (streakText || '今日已签到')
    : authExpired
      ? 'Token 已失效，请更新配置'
      : plannedTime
        ? `今日计划 ${plannedTime} 签到`
        : (validity.todayFailed ? redact(lastResult?.message || '今日异常', secrets).slice(0, 60) : '今日尚未执行');
  const authStatus = authExpired
    ? '已失效（请更新 token / refresh_token）'
    : hasAuth
      ? (hasRefreshToken ? '已配置（含自动续期）' : '已配置（无 refresh_token）')
      : '未配置';
  const authShortStatus = authExpired ? '已失效' : hasAuth ? (hasRefreshToken ? '可续期' : '已配置') : '未配置';
  const authTone = authExpired ? 'error' : hasAuth ? 'ok' : 'error';
  const syncConfigured = Boolean(getSyncConfig(ctx));
  const syncStatus = syncConfigured ? (await storageGet(ctx, KEYS.syncStatus) || 'ready') : 'disabled';

  return {
    module: MODULE_ID,
    name: MODULE_NAME,
    hasAuth,
    hasRefreshToken,
    authExpired,
    checkedInToday: validity.checkedInToday,
    isExpired: validity.isExpired,
    refetchFailed: validity.refetchFailed,
    validityStatus: validity.validityStatus,
    validityLabel: validity.validityLabel,
    badgeLabel,
    badgeTone,
    authStatus,
    authShortStatus,
    authTone,
    totalLeftText,
    lastStats,
    todayStatusText,
    lastSuccess: validity.lastSuccess,
    lastResult,
    lastSuccessTimeShort,
    lastSummary: lastResult?.message ? `${redact(lastResult.message, secrets).slice(0, 100)} (${formatUtc8(validity.lastAtMs || nowMs)})` : '暂无记录',
    lastSuccessSummary: validity.lastSuccess?.message ? `${redact(validity.lastSuccess.message, secrets).slice(0, 100)} (${formatUtc8(validity.successAtMs)})` : '暂无成功记录',
    plannedTime,
    randomScheduleEnabled: randomEnabled,
    randomWindow,
    syncConfigured,
    syncStatus,
  };
}

function wantsJsonResponse(ctx, defaultJson = false) {
  const url = String(ctx?.request?.url || '');
  if (/[?&]format=json(?:&|$)/i.test(url)) return true;
  if (/[?&]format=html(?:&|$)/i.test(url)) return false;
  const accept = firstHeader(ctx?.request?.headers, 'accept');
  if (/application\/json/i.test(accept) && !/text\/html/i.test(accept)) return true;
  if (/text\/html/i.test(accept)) return false;
  return defaultJson;
}

function renderHtmlPage(title, s) {
  const banner = s.authExpired
    ? '<div class="banner error">Token 已失效，请在模块环境变量中更新 WORKBUDDY_TOKEN 与 WORKBUDDY_REFRESH_TOKEN。</div>'
    : (s.checkedInToday ? '<div class="banner ok">今日签到已完成，当前数据有效。</div>' : '');
  const dataDate = formatUtc8Seconds(s.lastSuccess?.at ? Date.parse(s.lastSuccess.at) : NaN) || s.lastSuccess?.date || '暂无';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${escapeHtml(title)}</title>
<style>:root{color-scheme:light dark;--bg:#f6f7fb;--card:#fff;--fg:#111827;--muted:#6b7280;--bd:#e5e7eb;--accent:#2563eb}@media(prefers-color-scheme:dark){:root{--bg:#111318;--card:#1b1f27;--fg:#f3f4f6;--muted:#9ca3af;--bd:#2b313d;--accent:#60a5fa}}body{margin:0;padding:20px 16px;font-family:-apple-system,sans-serif;background:var(--bg);color:var(--fg)}.wrap{max-width:480px;margin:0 auto}.card{background:var(--card);border:1px solid var(--bd);border-radius:14px;padding:18px}h1{font-size:18px;margin:0 0 12px}.banner{padding:10px 12px;border-radius:10px;font-size:14px;font-weight:600;margin-bottom:14px}.banner.ok,.ok{color:#15803d}.banner.ok{background:rgba(21,128,61,.12)}.warn{color:#b45309}.banner.error,.error{color:#b91c1c}.banner.error{background:rgba(185,28,28,.12)}.row{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid var(--bd);font-size:14px}.row:last-of-type{border-bottom:none}.k{color:var(--muted)}.v{text-align:right;font-weight:500}.actions{display:flex;gap:10px;margin-top:16px}a.btn{flex:1;text-align:center;padding:10px;border-radius:10px;text-decoration:none;font-size:14px;font-weight:600;background:var(--accent);color:#fff}a.btn.sec{background:transparent;color:var(--fg);border:1px solid var(--bd)}</style></head>
<body><div class="wrap"><div class="card"><h1>${escapeHtml(title)}</h1>${banner}
<div class="row"><span class="k">数据状态</span><span class="v ${escapeHtml(s.badgeTone)}">${escapeHtml(s.validityLabel)}</span></div>
<div class="row"><span class="k">数据日期</span><span class="v">${escapeHtml(dataDate)}</span></div>
<div class="row"><span class="k">剩余积分</span><span class="v">${escapeHtml(s.totalLeftText)}</span></div>
<div class="row"><span class="k">凭据状态</span><span class="v ${escapeHtml(s.authTone)}">${escapeHtml(s.authStatus)}</span></div>
<div class="row"><span class="k">随机调度</span><span class="v">${s.randomScheduleEnabled ? escapeHtml(`开启（${s.randomWindow}${s.plannedTime ? ' · 今日 ' + s.plannedTime : ''}）`) : '关闭'}</span></div>
<div class="row"><span class="k">同步状态</span><span class="v">${s.syncConfigured ? escapeHtml(s.syncStatus) : '仅本地'}</span></div>
<div class="row"><span class="k">上次成功</span><span class="v">${escapeHtml(s.lastSuccessSummary)}</span></div>
<div class="row"><span class="k">最近结果</span><span class="v">${escapeHtml(s.lastSummary)}</span></div>
<div class="actions"><a class="btn" href="${VIRTUAL_CHECKIN_URL}">立即签到</a><a class="btn sec" href="${VIRTUAL_CHECKIN_URL}?force=1">强刷</a><a class="btn sec" href="${VIRTUAL_STATUS_URL}">刷新</a></div>
</div></div></body></html>`;
}

const TONES = {
  ok: { bg: { light: '#E7F6EC', dark: '#163522' }, fg: { light: '#15803D', dark: '#4ADE80' } },
  warn: { bg: { light: '#FEF3C7', dark: '#3D2B10' }, fg: { light: '#B45309', dark: '#FBBF24' } },
  error: { bg: { light: '#FEE2E2', dark: '#451A1A' }, fg: { light: '#B91C1C', dark: '#F87171' } },
};

function makeText(text, font, textColor, extra = {}) {
  return { type: 'text', text: String(text ?? ''), font, textColor, maxLines: 1, minScale: 0.72, ...extra };
}

export function computeRefreshAfter(nowMs, snap) {
  const dayStartMs = getUtc8DayStartMs(nowMs);
  if (snap.checkedInToday) return new Date(dayStartMs + 86400000 + 300000).toISOString();
  const win = parseRandomWindow(snap.randomWindow);
  const ws = dayStartMs + win.startHour * 3600000;
  const we = dayStartMs + win.endHour * 3600000;
  if (snap.randomScheduleEnabled && nowMs < ws) return new Date(ws + 300000).toISOString();
  if (nowMs >= ws && nowMs < we) return new Date(nowMs + 600000).toISOString();
  return new Date(nowMs + 1800000).toISOString();
}

export function buildWidgetFromSnapshot(snap, family = 'systemMedium', nowMs = Date.now()) {
  const badgeTone = TONES[snap.badgeTone] || TONES.warn;
  const authTone = TONES[snap.authTone] || TONES.error;
  const refreshAfter = computeRefreshAfter(nowMs, snap);
  const primaryFg = { light: '#111827', dark: '#F3F4F6' };
  const secondaryFg = { light: '#6B7280', dark: '#9CA3AF' };
  const mutedFg = { light: '#9CA3AF', dark: '#6B7280' };
  const accentFg = { light: '#2563EB', dark: '#60A5FA' };

  if (family === 'accessoryInline') {
    const label = snap.totalLeftText !== '--' ? `${MODULE_NAME} 余${snap.totalLeftText}` : `${MODULE_NAME} · ${snap.badgeLabel}`;
    return {
      type: 'widget',
      refreshAfter,
      children: [makeText(label, { size: 'caption1', weight: 'medium' }, primaryFg)],
    };
  }
  if (family === 'accessoryCircular') {
    return {
      type: 'widget',
      refreshAfter,
      padding: 4,
      children: [{
        type: 'stack',
        direction: 'column',
        alignItems: 'center',
        gap: 2,
        children: [
          { type: 'image', src: 'sf-symbol:sparkles', width: 20, height: 20, color: '#FFFFFF' },
          makeText(snap.badgeLabel, { size: 10, weight: 'semibold' }, '#FFFFFF', { opacity: 0.72, minScale: 0.6 }),
        ],
      }],
    };
  }
  if (family === 'accessoryRectangular') {
    return {
      type: 'widget',
      refreshAfter,
      padding: [4, 8, 4, 8],
      gap: 2,
      children: [
        {
          type: 'stack',
          direction: 'row',
          alignItems: 'center',
          gap: 4,
          children: [
            makeText(MODULE_NAME, { size: 12, weight: 'bold' }, '#FFFFFF'),
            { type: 'spacer' },
            makeText(snap.badgeLabel, { size: 10, weight: 'semibold' }, '#FFFFFF', { opacity: 0.72 }),
          ],
        },
        makeText(snap.todayStatusText, { size: 10 }, '#FFFFFF', { opacity: 0.72 }),
        makeText(`积分：${snap.totalLeftText} · ${snap.authShortStatus}`, { size: 10 }, '#FFFFFF', { opacity: 0.50 }),
      ],
    };
  }

  const isSmall = family === 'systemSmall';
  const isLarge = family === 'systemLarge' || family === 'systemExtraLarge';
  const syncBadge = snap.syncConfigured
    ? (snap.syncStatus === 'synced' ? 'Davflare 已同步' : snap.syncStatus === 'unauthorized' ? 'Davflare 未授权' : 'Davflare 同步')
    : '';
  const footerLeft = isSmall
    ? (syncBadge || (snap.randomScheduleEnabled ? '随机窗口签到' : '定时签到'))
    : (syncBadge ? `免 MITM · ${syncBadge}` : (snap.randomScheduleEnabled ? `随机窗口 ${snap.randomWindow}` : '按 Cron 定时执行'));

  const rows = isSmall
    ? [
      makeText(snap.todayStatusText, { size: 12, weight: 'semibold' }, badgeTone.fg, { maxLines: 2 }),
      makeText(`积分：${snap.totalLeftText}`, { size: 10, weight: 'medium', family: 'Menlo' }, primaryFg),
      makeText(`凭据：${snap.authShortStatus}`, { size: 10 }, authTone.fg),
    ]
    : [
      {
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        gap: 8,
        children: [
          makeText('今日状态', { size: 12 }, secondaryFg),
          { type: 'spacer' },
          makeText(snap.todayStatusText, { size: isLarge ? 14 : 12, weight: 'semibold' }, badgeTone.fg, { textAlign: 'right' }),
        ],
      },
      {
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        gap: 8,
        children: [
          makeText('剩余积分', { size: 12 }, secondaryFg),
          { type: 'spacer' },
          makeText(snap.totalLeftText, { size: isLarge ? 14 : 12, weight: 'semibold', family: 'Menlo' }, primaryFg, { textAlign: 'right' }),
        ],
      },
      {
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        gap: 8,
        children: [
          makeText('凭据状态', { size: 12 }, secondaryFg),
          { type: 'spacer' },
          makeText(snap.authShortStatus, { size: isLarge ? 14 : 12, weight: 'semibold' }, authTone.fg, { textAlign: 'right' }),
        ],
      },
      ...(isLarge ? [{
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        gap: 8,
        children: [
          makeText('最近执行', { size: 12 }, secondaryFg),
          { type: 'spacer' },
          makeText(snap.lastSummary, { size: 12 }, secondaryFg, { textAlign: 'right' }),
        ],
      }] : []),
    ];

  return {
    type: 'widget',
    refreshAfter,
    padding: 12,
    gap: isSmall ? 6 : (isLarge ? 12 : 8),
    backgroundColor: { light: '#F6F8FA', dark: '#171A1D' },
    children: [
      {
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        gap: 6,
        children: [
          { type: 'image', src: 'sf-symbol:sparkles', width: isSmall ? 14 : 16, height: isSmall ? 14 : 16, color: accentFg },
          makeText(MODULE_NAME, { size: isSmall ? 12 : (isLarge ? 16 : 14), weight: 'bold' }, primaryFg),
          { type: 'spacer' },
          {
            type: 'stack',
            direction: 'row',
            alignItems: 'center',
            padding: [2, 6, 2, 6],
            borderRadius: 999,
            backgroundColor: badgeTone.bg,
            children: [makeText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg)],
          },
        ],
      },
      {
        type: 'stack',
        direction: 'column',
        gap: isSmall ? 4 : (isLarge ? 10 : 6),
        padding: isSmall ? [8, 10, 8, 10] : (isLarge ? [12, 14, 12, 14] : [8, 12, 8, 12]),
        borderRadius: 12,
        backgroundColor: { light: '#FFFFFF', dark: '#1E2229' },
        children: rows,
      },
      { type: 'spacer' },
      {
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        children: [
          makeText(footerLeft, { size: 10 }, mutedFg),
          { type: 'spacer' },
          makeText(snap.isExpired ? `上次 ${snap.lastSuccessTimeShort}` : `刷新 ${formatUtc8(nowMs).slice(11)}`, { size: 10, family: 'Menlo' }, mutedFg),
        ],
      },
    ],
  };
}

function respondPayload(ctx, payload) {
  return typeof ctx?.respond === 'function' ? ctx.respond(payload) : { response: payload };
}

export default async function (ctx = {}) {
  const mode = String(ctx?.env?.MODE || '');
  const nowMs = Number.isFinite(ctx?._nowMs) ? Number(ctx._nowMs) : Date.now();
  const randomFn = typeof ctx?._randomFn === 'function' ? ctx._randomFn : Math.random;
  const sleepFn = typeof ctx?._sleepFn === 'function' ? ctx._sleepFn : sleepMs;
  const family = ctx?.widgetFamily || 'systemMedium';
  const notifyCheckin = settingEnabled(ctx, SETTINGS.checkinNotify, true);
  const checkinEnabled = settingEnabled(ctx, SETTINGS.checkinEnabled, true);
  const randomEnabled = settingEnabled(ctx, SETTINGS.randomSchedule, DEFAULT_RANDOM_SCHEDULE);

  if (mode === 'notification-test') {
    makeNotify(ctx, true, FULL_NAME, 'Egern 通知脚本已成功运行。', false);
    const snap = await getStatusSnapshot(ctx, nowMs);
    return buildWidgetFromSnapshot(snap, family, nowMs);
  }

  if (mode === 'status') {
    const snap = await getStatusSnapshot(ctx, nowMs);
    return buildWidgetFromSnapshot(snap, family, nowMs);
  }

  if (mode === 'http-status') {
    if (getSyncConfig(ctx)) {
      const localV = inspectDailyCacheValidity(
        await readJSON(ctx, KEYS.lastSuccess, null),
        await readJSON(ctx, KEYS.lastResult, null),
        nowMs,
      );
      if (!localV.isValid) await pullRemoteCache(ctx, nowMs);
      else await backfillRemoteIfNeeded(ctx, nowMs);
    }
    const snap = await getStatusSnapshot(ctx, nowMs);
    const payload = wantsJsonResponse(ctx, false)
      ? {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
        body: JSON.stringify({ ok: true, ...snap }),
      }
      : {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
        body: renderHtmlPage(`${FULL_NAME} · 状态`, snap),
      };
    return respondPayload(ctx, payload);
  }

  if (mode === 'http-checkin') {
    const force = /[?&]force=(?:1|true)(?:&|$)/i.test(String(ctx?.request?.url || ''));
    if (!force) {
      let preV = inspectDailyCacheValidity(
        await readJSON(ctx, KEYS.lastSuccess, null),
        await readJSON(ctx, KEYS.lastResult, null),
        nowMs,
      );
      let fromRemoteCache = false;
      if (!preV.isValid && getSyncConfig(ctx)) {
        const remote = await pullRemoteCache(ctx, nowMs);
        if (remote.updatedLocal) {
          preV = inspectDailyCacheValidity(
            await readJSON(ctx, KEYS.lastSuccess, null),
            await readJSON(ctx, KEYS.lastResult, null),
            nowMs,
          );
          if (preV.isValid) fromRemoteCache = true;
        }
      }
      if (preV.isValid) {
        if (!fromRemoteCache) await backfillRemoteIfNeeded(ctx, nowMs);
        const snap = await getStatusSnapshot(ctx, nowMs);
        const payload = wantsJsonResponse(ctx, false)
          ? {
            status: 200,
            headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
            body: JSON.stringify({ ok: true, reusedCache: true, fromRemoteCache, ...snap }),
          }
          : {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
            body: renderHtmlPage(`${MODULE_NAME} · 今日已签（复用缓存）`, snap),
          };
        return respondPayload(ctx, payload);
      }
    }
    const result = await runCheckin(ctx, { nowMs, notify: notifyCheckin });
    const snap = await getStatusSnapshot(ctx, nowMs);
    const payload = wantsJsonResponse(ctx, false)
      ? {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
        body: JSON.stringify({ ...snap, ok: result.ok, result }),
      }
      : {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
        body: renderHtmlPage(`${FULL_NAME} · 执行结果`, snap),
      };
    return respondPayload(ctx, payload);
  }

  if (mode === 'checkin-manual') {
    return runCheckin(ctx, { nowMs, notify: notifyCheckin });
  }

  if (mode === 'checkin') {
    if (!checkinEnabled) return { skipped: true, reason: 'disabled' };
    if (randomEnabled) {
      let validity = inspectDailyCacheValidity(
        await readJSON(ctx, KEYS.lastSuccess, null),
        await readJSON(ctx, KEYS.lastResult, null),
        nowMs,
      );
      if (validity.isValid) {
        await backfillRemoteIfNeeded(ctx, nowMs);
        return { skipped: true, reason: 'already_checked_in', date: validity.todayDate };
      }
      if (getSyncConfig(ctx)) {
        const remote = await pullRemoteCache(ctx, nowMs);
        if (remote.updatedLocal) {
          validity = inspectDailyCacheValidity(
            await readJSON(ctx, KEYS.lastSuccess, null),
            await readJSON(ctx, KEYS.lastResult, null),
            nowMs,
          );
          if (validity.isValid) {
            return { skipped: true, reason: 'already_checked_in', date: validity.todayDate, fromRemoteCache: true };
          }
        }
      }
      const plan = await getOrCreateDailyPlan(ctx, nowMs, randomFn);
      if (nowMs < plan.targetAtMs) {
        return { skipped: true, reason: 'before_random_target', date: validity.todayDate, targetTime: plan.targetTime, targetAtMs: plan.targetAtMs };
      }
      if (plan.jitterSec > 0) {
        await sleepFn(Math.min(plan.jitterSec, MAX_JITTER_SEC) * 1000);
      }
    }
    return runCheckin(ctx, { nowMs, notify: notifyCheckin });
  }

  const snap = await getStatusSnapshot(ctx, nowMs);
  return buildWidgetFromSnapshot(snap, family, nowMs);
}
