const BASE_URL = 'https://www.v2ex.com';
const DAILY_URL = `${BASE_URL}/mission/daily`;
const VIRTUAL_STATUS_URL = `${BASE_URL}/__egern/status`;
const VIRTUAL_CHECKIN_URL = `${BASE_URL}/__egern/checkin`;

const DEFAULT_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const HTTP_TIMEOUT_MS = 20000;
const DEFAULT_RANDOM_WINDOW = '08-11';
const MAX_JITTER_SEC = 14;

const SETTINGS = {
  captureEnabled: 'V2EX_CAPTURE',
  captureNotify: 'V2EX_CAPTURE_NOTIFY',
  checkinEnabled: 'V2EX_CHECKIN_ENABLED',
  checkinNotify: 'V2EX_CHECKIN_NOTIFY',
  randomSchedule: 'V2EX_RANDOM_SCHEDULE',
  randomWindow: 'V2EX_RANDOM_WINDOW',
  cookieEnv: 'V2EX_COOKIE',
  policy: 'V2EX_POLICY',
  syncCode: 'V2EX_SYNC_CODE',
  syncUrl: 'V2EX_SYNC_URL',
};

const SYNC_MODULE_ID = 'v2ex-checkin';
const DEFAULT_SYNC_URL = 'https://davflare.anixuan.org';
const SYNC_SCHEMA_VERSION = 1;
const SYNC_HTTP_TIMEOUT_MS = 8000;

const KEYS = {
  cookies: 'v2ex.cookies',
  authUpdatedAt: 'v2ex.auth_updated_at',
  lastResult: 'v2ex.last_result',
  lastSuccess: 'v2ex.last_success',
  lastStats: 'v2ex.last_stats',
  dailyPlan: 'v2ex.daily_plan',
  captureNoticeState: 'v2ex.capture_notice_state',
  syncStatus: 'v2ex.sync_status',
  lastSyncedSig: 'v2ex.last_synced_sig',
};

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
      const values = headers.getAll(name);
      if (Array.isArray(values) && values.length > 0) return values;
    }
    if (typeof headers.get === 'function') {
      const value = headers.get(name);
      if (value) return [value];
    }
    const lower = name.toLowerCase();
    const matchedKey = Object.keys(headers).find((k) => k.toLowerCase() === lower);
    const value = matchedKey ? headers[matchedKey] : undefined;
    return value == null ? null : Array.isArray(value) ? value : [String(value)];
  } catch {
    return null;
  }
}

function firstHeader(headers, name) {
  const values = getHeader(headers, name);
  return values && values.length ? String(values[0]).trim() : '';
}

async function storageGet(ctx, key, fallback = '') {
  if (!ctx?.storage || typeof ctx.storage.get !== 'function') return fallback;
  try {
    const value = await Promise.resolve(ctx.storage.get(key));
    return value == null ? fallback : String(value);
  } catch {
    return fallback;
  }
}

async function storageSet(ctx, key, value) {
  if (!ctx?.storage || typeof ctx.storage.set !== 'function') return;
  try {
    await Promise.resolve(ctx.storage.set(key, String(value ?? '')));
  } catch {
    // 忽略存储异常
  }
}

async function readJSON(ctx, key, fallback) {
  if (!ctx?.storage) return fallback;
  try {
    if (typeof ctx.storage.getJSON === 'function') {
      const value = await Promise.resolve(ctx.storage.getJSON(key));
      return value == null ? fallback : value;
    }
    const raw = await storageGet(ctx, key, '');
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

async function writeJSON(ctx, key, value) {
  if (!ctx?.storage) return;
  try {
    if (typeof ctx.storage.setJSON === 'function') {
      await Promise.resolve(ctx.storage.setJSON(key, value));
      return;
    }
    await storageSet(ctx, key, JSON.stringify(value));
  } catch {
    // 忽略存储异常
  }
}

function safeNotify(ctx, options) {
  if (!ctx || typeof ctx.notify !== 'function') return;
  try {
    ctx.notify(options);
  } catch {
    // 忽略通知异常
  }
}

function toFiniteNumber(value) {
  return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))
    ? Number(value)
    : null;
}

function parseJsonSafe(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) return null;
  try {
    return JSON.parse(rawText);
  } catch {
    return null;
  }
}

async function readBodyTextSafe(msg) {
  if (!msg) return '';
  if (typeof msg.text === 'function') {
    try { return await msg.text(); } catch { /* fall through */ }
  }
  if (typeof msg.json === 'function') {
    try {
      const parsed = await msg.json();
      return parsed == null ? '' : JSON.stringify(parsed);
    } catch { return ''; }
  }
  return typeof msg.body === 'string' ? msg.body : '';
}

function isHttpSuccess(response) {
  const status = Number(response?.status);
  return Number.isFinite(status) && status >= 200 && status < 300;
}

function formatUtc8(ms) {
  if (!Number.isFinite(ms)) return '--';
  const d = new Date(ms + 8 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

function formatUtc8Seconds(ms) {
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms + 8 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

function getUtc8DayStartMs(nowMs) {
  return Date.parse(`${formatUtc8(nowMs).slice(0, 10)}T00:00:00+08:00`);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function unescapeHtml(value) {
  return String(value ?? '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function sanitizeMessage(rawMsg, fallback = '未知错误') {
  return (String(rawMsg ?? '').trim() || fallback)
    .replace(/(A2|PB3_SESSION|V2EX_TAB|once)\s*[=:]\s*[^;\s,&]+/gi, '$1=***')
    .slice(0, 160);
}

function redactSyncSecret(text, secret) {
  const out = String(text ?? '');
  return (!secret || !out.includes(secret)) ? out : out.split(secret).join('***');
}

function parseRandomWindow(raw) {
  const m = String(raw || '').trim().match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
  if (m) {
    const startHour = Number(m[1]);
    const endHour = Number(m[2]);
    if (Number.isInteger(startHour) && Number.isInteger(endHour) && startHour >= 0 && endHour <= 24 && startHour < endHour) {
      return { startHour, endHour, key: `${String(startHour).padStart(2, '0')}-${String(endHour).padStart(2, '0')}` };
    }
  }
  return { startHour: 8, endHour: 11, key: DEFAULT_RANDOM_WINDOW };
}

function sleepMs(ms) {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

function parseCookieStringIntoJar(cookieHeaderStr, jar) {
  let updated = false;
  const raw = String(cookieHeaderStr || '').trim().replace(/^cookie:\s*/i, '');
  for (const item of raw.split(';')) {
    const pair = item.trim();
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const k = pair.slice(0, idx).trim();
    const v = pair.slice(idx + 1).trim();
    if (k && v !== '' && jar[k] !== v) {
      jar[k] = v;
      updated = true;
    }
  }
  return updated;
}

function serializeCookieJar(jar) {
  return Object.entries(jar || {})
    .filter(([k, v]) => k && v != null && String(v) !== '')
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function getSyncConfig(ctx) {
  const code = getEnvString(ctx, SETTINGS.syncCode);
  if (!code) return null;
  const rawUrl = getEnvString(ctx, SETTINGS.syncUrl) || DEFAULT_SYNC_URL;
  if (!/^https?:\/\//i.test(rawUrl)) return null;
  return { baseUrl: rawUrl.replace(/\/+$/, ''), code, moduleId: SYNC_MODULE_ID };
}

function sanitizeSyncCookies(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const clean = {};
  for (const [k, v] of Object.entries(raw)) {
    const key = String(k || '').trim();
    if (key && v != null && v !== '') clean[key] = String(v);
  }
  return Object.keys(clean).length > 0 ? clean : null;
}

function normalizeUsableSuccessRecord(record) {
  if (!record || typeof record !== 'object' || record.ok !== true) return null;
  const hasValidDate = typeof record.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(record.date) && Number.isFinite(Date.parse(`${record.date}T00:00:00+08:00`));
  const hasValidAt = typeof record.at === 'string' && Number.isFinite(Date.parse(record.at));
  return hasValidDate || hasValidAt ? record : null;
}

function sanitizeSyncSuccessRecord(record, secret = '') {
  const valid = normalizeUsableSuccessRecord(record);
  if (!valid) return null;
  const atMs = typeof valid.at === 'string' ? Date.parse(valid.at) : NaN;
  const hasValidDate = typeof valid.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valid.date) && Number.isFinite(Date.parse(`${valid.date}T00:00:00+08:00`));
  const date = hasValidDate ? valid.date : (Number.isFinite(atMs) ? formatUtc8(atMs).slice(0, 10) : '');
  const at = Number.isFinite(atMs) ? new Date(atMs).toISOString() : new Date(`${date}T00:00:00+08:00`).toISOString();
  return {
    at, date, ok: true,
    status: typeof valid.status === 'string' && valid.status ? valid.status : 'success',
    alreadySignedIn: Boolean(valid.alreadySignedIn),
    message: redactSyncSecret(sanitizeMessage(valid.message, ''), secret),
  };
}

function sanitizeSyncStats(stats) {
  if (!stats || typeof stats !== 'object' || Array.isArray(stats)) return null;
  const clean = {};
  if (typeof stats.username === 'string' && stats.username.trim()) clean.username = stats.username.trim().slice(0, 40);
  const days = toFiniteNumber(stats.days);
  if (days !== null) clean.days = days;
  const coins = toFiniteNumber(stats.coins);
  if (coins !== null) clean.coins = coins;
  return Object.keys(clean).length > 0 ? clean : null;
}

function parseTimestampMs(iso) {
  if (typeof iso !== 'string' || !iso) return -Infinity;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : -Infinity;
}

function getSuccessTimestampMs(record) {
  const valid = normalizeUsableSuccessRecord(record);
  if (!valid) return -Infinity;
  const atMs = parseTimestampMs(valid.at);
  return Number.isFinite(atMs) ? atMs : parseTimestampMs(valid.date ? `${valid.date}T00:00:00+08:00` : '');
}

async function buildEffectiveAuth(ctx) {
  const storedJar = await readJSON(ctx, KEYS.cookies, {});
  const jar = storedJar && typeof storedJar === 'object' && !Array.isArray(storedJar) ? { ...storedJar } : {};
  const envCookie = getEnvString(ctx, SETTINGS.cookieEnv);
  if (envCookie) {
    const envJar = {};
    parseCookieStringIntoJar(envCookie, envJar);
    Object.assign(jar, envJar);
  }
  const hasA2 = typeof jar.A2 === 'string' && jar.A2.trim().length > 0;
  const cookieCount = Object.keys(jar).filter((k) => k && jar[k] != null && String(jar[k]) !== '').length;
  return { jar, hasA2, isComplete: hasA2, hasAny: cookieCount > 0, cookieCount, cookieHeader: serializeCookieJar(jar) };
}

function buildSyncPayload({ lastSuccess = null, lastStats = null, cookies = null, authUpdatedAt = '', nowMs = Date.now(), secret = '' }) {
  const cleanSuccess = sanitizeSyncSuccessRecord(lastSuccess, secret);
  const cleanStats = sanitizeSyncStats(lastStats);
  const cleanCookies = sanitizeSyncCookies(cookies);
  if (!cleanSuccess && !cleanCookies) return null;
  const cookieCount = cleanCookies ? Object.keys(cleanCookies).length : 0;
  const hasAuth = Boolean(cleanCookies && cleanCookies.A2);
  const updatedAt = new Date(nowMs).toISOString();
  const authAtMs = parseTimestampMs(authUpdatedAt);
  return {
    meta: {
      date: cleanSuccess?.date || null,
      summary: cleanSuccess?.message || (hasAuth ? `已同步登录态（${cookieCount} 项 Cookie）` : null),
      checkedIn: Boolean(cleanSuccess),
      hasAuth,
      cookieCount,
    },
    data: {
      version: SYNC_SCHEMA_VERSION,
      updatedAt,
      date: cleanSuccess?.date || null,
      lastSuccess: cleanSuccess,
      lastStats: cleanStats,
      cookies: cleanCookies,
      authUpdatedAt: cleanCookies ? (Number.isFinite(authAtMs) ? new Date(authAtMs).toISOString() : updatedAt) : null,
    },
  };
}

function parseRemoteSyncSnapshot(rawText, secret = '') {
  const parsed = parseJsonSafe(rawText);
  if (!parsed || typeof parsed !== 'object') return null;
  const payload = (parsed.ok === true && parsed.data && typeof parsed.data === 'object') ? parsed.data : parsed;
  if (!payload || typeof payload !== 'object' || payload.version !== SYNC_SCHEMA_VERSION) return null;
  const lastSuccess = sanitizeSyncSuccessRecord(payload.lastSuccess, secret);
  const lastStats = sanitizeSyncStats(payload.lastStats);
  const cookies = sanitizeSyncCookies(payload.cookies);
  if (!lastSuccess && !cookies) return null;
  const updatedAtMs = parseTimestampMs(payload.updatedAt);
  const updatedAt = Number.isFinite(updatedAtMs) ? new Date(updatedAtMs).toISOString() : (lastSuccess?.at || new Date().toISOString());
  const authAtMs = parseTimestampMs(payload.authUpdatedAt);
  return { lastSuccess, lastStats, cookies, authUpdatedAt: Number.isFinite(authAtMs) ? new Date(authAtMs).toISOString() : updatedAt, updatedAt };
}

function computeLocalSyncSignature(lastSuccess, authUpdatedAt = '') {
  const cleanSuccess = normalizeUsableSuccessRecord(lastSuccess);
  let successStamp = '';
  if (cleanSuccess) {
    const atMs = typeof cleanSuccess.at === 'string' ? Date.parse(cleanSuccess.at) : NaN;
    successStamp = Number.isFinite(atMs) ? new Date(atMs).toISOString() : (typeof cleanSuccess.date === 'string' ? cleanSuccess.date : '');
  }
  const authMs = parseTimestampMs(authUpdatedAt);
  const authStamp = Number.isFinite(authMs) ? new Date(authMs).toISOString() : '';
  return (successStamp || authStamp) ? `${successStamp}|${authStamp}` : '';
}

export async function pullRemoteCache(ctx, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.get !== 'function') {
    return { used: false, updatedLocal: false, unauthorized: false, reason: 'unconfigured' };
  }
  try {
    const resp = await ctx.http.get(`${config.baseUrl}/api/egern/sync?module=${encodeURIComponent(config.moduleId)}`, {
      headers: { Authorization: `Bearer ${config.code}`, 'X-Egern-Code': config.code, Accept: 'application/json' },
      timeout: SYNC_HTTP_TIMEOUT_MS,
    });
    const status = Number(resp?.status);
    if (status === 401 || status === 403) {
      await storageSet(ctx, KEYS.syncStatus, 'unauthorized');
      return { used: false, updatedLocal: false, unauthorized: true, reason: 'unauthorized' };
    }
    if (!isHttpSuccess(resp)) return { used: false, updatedLocal: false, unauthorized: false, reason: status === 404 ? 'not_found' : `http_${status || 'error'}` };
    const snapshot = parseRemoteSyncSnapshot(await readBodyTextSafe(resp), config.code);
    if (!snapshot) return { used: false, updatedLocal: false, unauthorized: false, reason: 'invalid_snapshot' };
    let updatedLocal = false;
    let validToday = false;
    if (snapshot.lastSuccess) {
      const localSuccess = normalizeUsableSuccessRecord(await readJSON(ctx, KEYS.lastSuccess, null));
      const rv = inspectDailyCacheValidity(snapshot.lastSuccess, null, nowMs);
      validToday = rv.isValid;
      if (!localSuccess || getSuccessTimestampMs(snapshot.lastSuccess) > getSuccessTimestampMs(localSuccess)) {
        await writeJSON(ctx, KEYS.lastSuccess, snapshot.lastSuccess);
        if (snapshot.lastStats) await writeJSON(ctx, KEYS.lastStats, snapshot.lastStats);
        if (rv.isValid) await writeJSON(ctx, KEYS.lastResult, snapshot.lastSuccess);
        updatedLocal = true;
      }
    }
    if (snapshot.cookies?.A2) {
      const localJar = await readJSON(ctx, KEYS.cookies, {});
      const localAuthTs = parseTimestampMs(await storageGet(ctx, KEYS.authUpdatedAt, ''));
      if (!localJar?.A2 || parseTimestampMs(snapshot.authUpdatedAt) > localAuthTs) {
        await writeJSON(ctx, KEYS.cookies, snapshot.cookies);
        await storageSet(ctx, KEYS.authUpdatedAt, snapshot.authUpdatedAt);
        updatedLocal = true;
      }
    }
    await storageSet(ctx, KEYS.syncStatus, 'synced');
    if (updatedLocal || validToday) {
      const sig = computeLocalSyncSignature(await readJSON(ctx, KEYS.lastSuccess, null), await storageGet(ctx, KEYS.authUpdatedAt, ''));
      if (sig) await storageSet(ctx, KEYS.lastSyncedSig, sig);
    }
    return { used: true, updatedLocal, unauthorized: false, validToday, snapshot };
  } catch {
    return { used: false, updatedLocal: false, unauthorized: false, reason: 'network_error' };
  }
}

async function backfillRemoteIfNeeded(ctx, lastSuccess, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.post !== 'function') return { uploaded: false, reason: 'unconfigured' };
  if (!inspectDailyCacheValidity(lastSuccess, null, nowMs).isValid) return { uploaded: false, reason: 'not_valid_today' };
  const authUpdatedAt = await storageGet(ctx, KEYS.authUpdatedAt, '');
  const sig = computeLocalSyncSignature(lastSuccess, authUpdatedAt);
  if (!sig || (await storageGet(ctx, KEYS.lastSyncedSig, '')) === sig) return { uploaded: false, reason: 'already_synced' };
  return pushRemoteCache(ctx, lastSuccess, await readJSON(ctx, KEYS.lastStats, null), nowMs);
}

export async function pushRemoteCache(ctx, lastSuccess = null, lastStats = null, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.post !== 'function') return { uploaded: false, reason: 'unconfigured' };
  const authUpdatedAt = await storageGet(ctx, KEYS.authUpdatedAt, '');
  const payload = buildSyncPayload({ lastSuccess, lastStats, cookies: await readJSON(ctx, KEYS.cookies, null), authUpdatedAt, nowMs, secret: config.code });
  if (!payload) return { uploaded: false, reason: 'empty_payload' };
  try {
    const resp = await ctx.http.post(`${config.baseUrl}/api/egern/sync?module=${encodeURIComponent(config.moduleId)}`, {
      headers: { Authorization: `Bearer ${config.code}`, 'X-Egern-Code': config.code, 'Content-Type': 'application/json; charset=utf-8', Accept: 'application/json' },
      body: JSON.stringify(payload),
      timeout: SYNC_HTTP_TIMEOUT_MS,
    });
    const status = Number(resp?.status);
    if (status === 401 || status === 403) {
      await storageSet(ctx, KEYS.syncStatus, 'unauthorized');
      return { uploaded: false, unauthorized: true, reason: 'unauthorized' };
    }
    if (!isHttpSuccess(resp)) return { uploaded: false, reason: `http_${status || 'error'}` };
    await storageSet(ctx, KEYS.syncStatus, 'synced');
    const sig = computeLocalSyncSignature(lastSuccess, authUpdatedAt);
    if (sig) await storageSet(ctx, KEYS.lastSyncedSig, sig);
    return { uploaded: true, status };
  } catch {
    return { uploaded: false, reason: 'network_error' };
  }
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
  const targetAtMs = dayStartMs + window.startHour * 3600 * 1000 + offsetMin * 60 * 1000;
  const plan = { date: todayDate, window: window.key, targetAtMs, targetTime: formatUtc8(targetAtMs).slice(11), jitterSec };
  await writeJSON(ctx, KEYS.dailyPlan, plan);
  return plan;
}

export function inspectDailyCacheValidity(lastSuccess, lastResult, nowMs = Date.now()) {
  const todayDate = formatUtc8(nowMs).slice(0, 10);
  const dayStartMs = getUtc8DayStartMs(nowMs);
  const effectiveSuccess = normalizeUsableSuccessRecord(lastSuccess) || normalizeUsableSuccessRecord(lastResult);
  const successAtMs = effectiveSuccess?.at ? Date.parse(effectiveSuccess.at) : NaN;
  const hasValidSuccessDate = typeof effectiveSuccess?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(effectiveSuccess.date) && Number.isFinite(Date.parse(`${effectiveSuccess.date}T00:00:00+08:00`));
  const successDate = hasValidSuccessDate ? effectiveSuccess.date : (Number.isFinite(successAtMs) ? formatUtc8(successAtMs).slice(0, 10) : '');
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
  else if (isExpired && successDate) {
    const s = Date.parse(`${successDate}T00:00:00+08:00`);
    if (Number.isFinite(s)) expiresAt = new Date(s + 86400000).toISOString();
  }
  return { todayDate, isValid, checkedInToday: isValid, isExpired, isMissing: !effectiveSuccess, todayFailed, refetchFailed, validityStatus, validityLabel, expiresAt, lastSuccess: effectiveSuccess, successAtMs, successDate, lastAtMs, lastDate };
}

export async function runScheduledCheckin(ctx, options = {}) {
  const { nowMs = Date.now(), randomFn = Math.random, sleepFn = sleepMs } = options;
  if (!settingEnabled(ctx, SETTINGS.checkinEnabled)) return { skipped: true, reason: 'disabled' };
  let lastSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
  let lastResult = await readJSON(ctx, KEYS.lastResult, null);
  let validity = inspectDailyCacheValidity(lastSuccess, lastResult, nowMs);
  if (validity.isValid) {
    await backfillRemoteIfNeeded(ctx, validity.lastSuccess, nowMs);
    return { skipped: true, reason: 'already_checked_in', date: validity.todayDate };
  }
  const remote = await pullRemoteCache(ctx, nowMs);
  if (remote.updatedLocal) {
    lastSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
    lastResult = await readJSON(ctx, KEYS.lastResult, null);
    validity = inspectDailyCacheValidity(lastSuccess, lastResult, nowMs);
    if (validity.isValid) return { skipped: true, reason: 'already_checked_in', date: validity.todayDate, fromRemoteCache: true };
  }
  if (settingEnabled(ctx, SETTINGS.randomSchedule, true)) {
    const plan = await getOrCreateDailyPlan(ctx, nowMs, randomFn);
    if (nowMs < plan.targetAtMs) return { skipped: true, reason: 'before_random_target', date: validity.todayDate, targetTime: plan.targetTime, targetAtMs: plan.targetAtMs };
    if (plan.jitterSec > 0) await sleepFn(Math.min(plan.jitterSec, MAX_JITTER_SEC) * 1000);
  }
  return checkin(ctx, { manual: false, nowMs });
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

function v2exCaptureSnapshot(jar) {
  const safe = jar && typeof jar === 'object' ? jar : {};
  const A2 = typeof safe.A2 === 'string' ? safe.A2.trim() : '';
  const state = A2 ? 'complete' : 'none';
  const fp = A2 ? captureFingerprint({ A2 }) : '';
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
  const request = ctx?.request;
  if (!request || !/^https:\/\/www\.v2ex\.com\/(?!__egern\/)/i.test(String(request.url || ''))) return;
  const cookieHeaders = getHeader(request.headers, 'cookie') || [];
  if (cookieHeaders.length === 0) return;
  const incoming = {};
  for (const h of cookieHeaders) parseCookieStringIntoJar(h, incoming);
  const incomingA2 = typeof incoming.A2 === 'string' ? incoming.A2.trim() : '';
  if (!incomingA2) return;
  const stored = await readJSON(ctx, KEYS.cookies, {});
  const jar = stored && typeof stored === 'object' && !Array.isArray(stored) ? { ...stored } : {};
  const prevSnap = v2exCaptureSnapshot(jar);
  let changed = false;
  for (const [k, v] of Object.entries(incoming)) {
    const cleanVal = typeof v === 'string' ? v.trim() : v;
    if (cleanVal !== '' && jar[k] !== cleanVal) {
      jar[k] = cleanVal;
      changed = true;
    }
  }
  const nextSnap = v2exCaptureSnapshot(jar);
  const meaningfulChanged = prevSnap.state !== nextSnap.state || prevSnap.fp !== nextSnap.fp;
  if (changed) {
    await writeJSON(ctx, KEYS.cookies, jar);
    if (meaningfulChanged) {
      await storageSet(ctx, KEYS.authUpdatedAt, new Date().toISOString());
    }
  }
  await emitUnifiedCaptureNotice(ctx, prevSnap, nextSnap, {
    complete: {
      title: 'V2EX 登录态抓取完成',
      body: '已捕获 A2 登录凭证，后续将自动执行每日签到。',
      sound: false,
      duration: 6,
    },
    updated: {
      title: 'V2EX 登录态已更新',
      body: '检测到 A2 登录凭证变化，已自动更新本地存储。',
      sound: false,
      duration: 6,
    },
  });
  if (meaningfulChanged && nextSnap.state === 'complete') {
    await pushRemoteCache(ctx, await readJSON(ctx, KEYS.lastSuccess, null), await readJSON(ctx, KEYS.lastStats, null));
  }
}

async function fetchPage(ctx, url, cookieHeader) {
  const options = {
    headers: {
      'User-Agent': DEFAULT_USER_AGENT,
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'zh-CN,zh;q=0.9',
      Referer: DAILY_URL,
      Cookie: cookieHeader,
    },
    timeout: HTTP_TIMEOUT_MS,
  };
  const policy = getEnvString(ctx, SETTINGS.policy);
  if (policy) options.policy = policy;
  const resp = await ctx.http.get(url, options);
  const status = Number(resp?.status);
  const finalUrl = String(resp?.url || url);
  const body = await readBodyTextSafe(resp);
  return { status, finalUrl, body };
}

function parseStatsFromPage(html) {
  const userMatch = html.match(/href="\/member\/([A-Za-z0-9_-]+)"\s+class="top"/);
  const daysMatch = html.match(/已连续登录\s*(\d+)\s*天/);
  const out = {};
  if (userMatch) out.username = userMatch[1];
  if (daysMatch) out.days = Number(daysMatch[1]);
  return out;
}

async function recordAndNotify(ctx, record, { manual, notifyTitle }) {
  await writeJSON(ctx, KEYS.lastResult, record);
  if (record?.ok === true) {
    await writeJSON(ctx, KEYS.lastSuccess, record);
    await pushRemoteCache(ctx, record, await readJSON(ctx, KEYS.lastStats, null));
  }
  if (manual || settingEnabled(ctx, SETTINGS.checkinNotify)) {
    safeNotify(ctx, { title: notifyTitle || 'V2EX 每日签到', body: record.message, sound: record.ok === false, duration: record.ok === false ? 8 : 5 });
  }
  return record;
}

export async function checkin(ctx, options = {}) {
  const { manual = false, nowMs = Date.now() } = options;
  if (!manual && !settingEnabled(ctx, SETTINGS.checkinEnabled)) return { skipped: true, reason: 'disabled' };
  const dateStr = formatUtc8(nowMs).slice(0, 10);
  const atIso = new Date(nowMs).toISOString();

  let auth = await buildEffectiveAuth(ctx);
  if (!auth.isComplete && getSyncConfig(ctx)) {
    const pulled = await pullRemoteCache(ctx, nowMs);
    if (pulled.updatedLocal) auth = await buildEffectiveAuth(ctx);
  }
  if (!auth.isComplete) {
    return recordAndNotify(ctx, {
      at: atIso, date: dateStr, ok: false, status: 'missing_auth',
      message: '未捕获到 V2EX 登录态（缺少 A2 Cookie），请开启 MITM 后访问一次 v2ex.com 或填写 V2EX_COOKIE',
    }, { manual, notifyTitle: 'V2EX 每日签到 · 缺少登录态' });
  }
  if (!ctx?.http || typeof ctx.http.get !== 'function') throw new Error('缺少 ctx.http.get 运行环境');

  let daily;
  try {
    daily = await fetchPage(ctx, DAILY_URL, auth.cookieHeader);
  } catch (err) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'network_error', message: `网络异常：${sanitizeMessage(err instanceof Error ? err.message : String(err))}` }, { manual, notifyTitle: 'V2EX 每日签到 · 网络异常' });
  }
  if (daily.status === 403) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'auth_expired', message: 'V2EX 访问被拒绝（403），Cookie 可能失效或触发验证' }, { manual, notifyTitle: 'V2EX 每日签到 · 访问受限' });
  }
  if (daily.status !== 200) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'error', message: `签到页打开失败（HTTP ${daily.status || '?'}）` }, { manual, notifyTitle: 'V2EX 每日签到失败' });
  }
  if (daily.finalUrl.includes('/signin') || daily.body.includes('需要先登录')) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'auth_expired', message: 'V2EX Cookie 已失效，请重新登录 v2ex.com 刷新凭证' }, { manual, notifyTitle: 'V2EX 每日签到 · 登录已失效' });
  }

  let stats = { ...(await readJSON(ctx, KEYS.lastStats, {}) || {}), ...parseStatsFromPage(daily.body) };
  if (daily.body.includes('每日登录奖励已领取')) {
    await writeJSON(ctx, KEYS.lastStats, stats);
    const daysText = toFiniteNumber(stats.days) !== null ? ` · 连签${stats.days}天` : '';
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: true, status: 'already', alreadySignedIn: true, message: `今日已签到${daysText}` }, { manual, notifyTitle: 'V2EX 每日签到' });
  }

  const unescaped = unescapeHtml(daily.body);
  const onceMatch = unescaped.match(/\/mission\/daily\/redeem\?once=([A-Za-z0-9]+)/);
  if (!onceMatch) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'error', message: '签到页未找到领取入口，可能 Cookie 失效或页面变动' }, { manual, notifyTitle: 'V2EX 每日签到失败' });
  }

  let redeem;
  try {
    redeem = await fetchPage(ctx, `${BASE_URL}/mission/daily/redeem?once=${onceMatch[1]}`, auth.cookieHeader);
  } catch (err) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'network_error', message: `领取请求异常：${sanitizeMessage(err instanceof Error ? err.message : String(err))}` }, { manual, notifyTitle: 'V2EX 每日签到 · 网络异常' });
  }
  if (redeem.finalUrl.includes('/signin')) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'auth_expired', message: 'V2EX Cookie 已失效（领取跳转登录页）' }, { manual, notifyTitle: 'V2EX 每日签到 · 登录已失效' });
  }

  stats = { ...stats, ...parseStatsFromPage(redeem.body) };
  let confirmed = redeem.body.includes('已成功领取每日登录奖励') || redeem.body.includes('每日登录奖励已领取');
  if (!confirmed) {
    try {
      const verify = await fetchPage(ctx, DAILY_URL, auth.cookieHeader);
      stats = { ...stats, ...parseStatsFromPage(verify.body) };
      confirmed = verify.body.includes('每日登录奖励已领取');
    } catch { /* ignore verify error */ }
  }
  await writeJSON(ctx, KEYS.lastStats, stats);

  if (confirmed) {
    const daysText = toFiniteNumber(stats.days) !== null ? ` · 连签${stats.days}天` : '';
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: true, status: 'success', alreadySignedIn: false, message: `签到成功，铜币已领取${daysText}` }, { manual, notifyTitle: 'V2EX 每日签到' });
  }
  return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'error', message: `已尝试领取但未确认成功（HTTP ${redeem.status || '?'}）` }, { manual, notifyTitle: 'V2EX 每日签到失败' });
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
  let badgeLabel = '待签到';
  let badgeTone = 'warn';
  if (validity.checkedInToday) { badgeLabel = '今日已签'; badgeTone = 'ok'; }
  else if (authExpired) { badgeLabel = '登录失效'; badgeTone = 'error'; }
  else if (validity.refetchFailed) { badgeLabel = '已过期·失败'; badgeTone = 'error'; }
  else if (validity.todayFailed) { badgeLabel = lastResult?.status === 'missing_auth' ? '未登录' : '签到异常'; badgeTone = 'error'; }
  else if (!auth.isComplete) { badgeLabel = '未登录'; badgeTone = 'error'; }
  else if (validity.isExpired) { badgeLabel = '数据已过期'; badgeTone = 'warn'; }

  const days = toFiniteNumber(stats.days);
  const statsSummary = [stats.username || '', days !== null ? `连签${days}天` : ''].filter(Boolean).join(' · ') || '暂无统计';
  const lastSuccessTimeShort = Number.isFinite(validity.successAtMs) ? (validity.successDate === validity.todayDate ? formatUtc8(validity.successAtMs).slice(11) : formatUtc8(validity.successAtMs).slice(5)) : '--';
  const lastTimeShort = Number.isFinite(validity.lastAtMs) ? (validity.lastDate === validity.todayDate ? formatUtc8(validity.lastAtMs).slice(11) : formatUtc8(validity.lastAtMs).slice(5)) : '--';
  const todayStatusText = validity.checkedInToday ? (validity.lastSuccess?.message || '今日已签到') : authExpired ? '登录态已失效，请重新抓取或登录' : validity.refetchFailed ? `数据已过期 · 重抓失败` : validity.todayFailed ? (lastResult?.message || '今日异常') : plannedTime ? `今日计划 ${plannedTime} 签到` : (validity.isExpired ? '数据已过期 · 待重抓' : '今日尚未签到');
  const authStatus = authExpired ? '已失效（请重新抓取或登录）' : auth.isComplete ? `完整（${auth.cookieCount} 项 Cookie）` : '未捕获（缺 A2）';
  const authShortStatus = authExpired ? '已失效' : auth.isComplete ? '完整' : '未捕获';
  const authTone = authExpired ? 'error' : auth.isComplete ? 'ok' : 'error';

  return {
    isComplete: auth.isComplete,
    authExpired,
    checkedInToday: validity.checkedInToday,
    isExpired: validity.isExpired,
    refetchFailed: validity.refetchFailed,
    validityStatus: validity.validityStatus,
    validityLabel: validity.validityLabel,
    lastSuccess: validity.lastSuccess || null,
    lastSuccessTimeShort,
    lastTimeShort,
    badgeLabel,
    badgeTone,
    authStatus,
    authShortStatus,
    authTone,
    statsSummary,
    todayStatusText,
    lastResult: lastResult || null,
    lastSummary: lastResult?.message ? `${lastResult.message} (${formatUtc8(validity.lastAtMs || nowMs)})` : '暂无记录',
    lastSuccessSummary: validity.lastSuccess?.message ? `${validity.lastSuccess.message} (${formatUtc8(validity.successAtMs)})` : '暂无成功记录',
    plannedTime,
    randomScheduleEnabled: randomEnabled,
    randomWindow,
    syncConfigured: Boolean(getSyncConfig(ctx)),
    syncStatus: getSyncConfig(ctx) ? (await storageGet(ctx, KEYS.syncStatus, '') || 'ready') : 'disabled',
  };
}

function renderHtmlPage(title, s, actionResult = null) {
  let banner = '';
  if (actionResult) {
    banner = actionResult.reusedCache
      ? `<div class="banner ok">${escapeHtml(actionResult.bannerMessage || actionResult.message)}</div>`
      : `<div class="banner ${actionResult.ok ? 'ok' : 'error'}">${escapeHtml(actionResult.message)}</div>`;
  } else if (s.authExpired) {
    banner = '<div class="banner error">登录态已失效，请重新抓取或登录。</div>';
  } else if (s.isExpired) {
    banner = `<div class="banner ${s.refetchFailed ? 'error' : 'warn'}">数据已过期，请点击重新抓取。</div>`;
  }
  const dataDate = formatUtc8Seconds(s.lastSuccess?.at ? Date.parse(s.lastSuccess.at) : NaN) || s.lastSuccess?.date || '暂无';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${escapeHtml(title)}</title>
<style>:root{color-scheme:light dark;--bg:#f6f7fb;--card:#fff;--fg:#111827;--muted:#6b7280;--bd:#e5e7eb;--accent:#334155}@media(prefers-color-scheme:dark){:root{--bg:#111318;--card:#1b1f27;--fg:#f3f4f6;--muted:#9ca3af;--bd:#2b313d;--accent:#64748b}}body{margin:0;padding:20px 16px;font-family:-apple-system,sans-serif;background:var(--bg);color:var(--fg)}.wrap{max-width:480px;margin:0 auto}.card{background:var(--card);border:1px solid var(--bd);border-radius:14px;padding:18px}h1{font-size:18px;margin:0 0 12px}.banner{padding:10px 12px;border-radius:10px;font-size:14px;font-weight:600;margin-bottom:14px}.banner.ok,.ok{color:#15803d}.banner.ok{background:rgba(21,128,61,.12)}.warn{color:#b45309}.banner.warn{background:rgba(180,83,9,.12)}.banner.error,.error{color:#b91c1c}.banner.error{background:rgba(185,28,28,.12)}.row{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid var(--bd);font-size:14px}.row:last-of-type{border-bottom:none}.k{color:var(--muted)}.v{text-align:right;font-weight:500}.actions{display:flex;gap:10px;margin-top:16px}a.btn{flex:1;text-align:center;padding:10px;border-radius:10px;text-decoration:none;font-size:14px;font-weight:600;background:var(--accent);color:#fff}a.btn.sec{background:transparent;color:var(--fg);border:1px solid var(--bd)}</style></head>
<body><div class="wrap"><div class="card"><h1>${escapeHtml(title)}</h1>${banner}
<div class="row"><span class="k">数据状态</span><span class="v ${escapeHtml(s.badgeTone)}">${escapeHtml(s.validityLabel)}</span></div>
<div class="row"><span class="k">数据日期</span><span class="v">${escapeHtml(dataDate)}</span></div>
<div class="row"><span class="k">登录态</span><span class="v ${escapeHtml(s.authTone)}">${escapeHtml(s.authStatus)}</span></div>
<div class="row"><span class="k">账号统计</span><span class="v">${escapeHtml(s.statsSummary)}</span></div>
<div class="row"><span class="k">上次成功</span><span class="v">${escapeHtml(s.lastSuccessSummary)}</span></div>
<div class="row"><span class="k">最近结果</span><span class="v">${escapeHtml(s.lastSummary)}</span></div>
<div class="actions"><a class="btn" href="${VIRTUAL_CHECKIN_URL}">立即签到</a><a class="btn sec" href="${VIRTUAL_CHECKIN_URL}?force=1">强刷</a><a class="btn sec" href="${VIRTUAL_STATUS_URL}">刷新</a></div>
</div></div></body></html>`;
}

function wantsJsonResponse(ctx) {
  const url = String(ctx?.request?.url || '');
  if (/[?&]format=json(?:&|$)/i.test(url)) return true;
  const accept = firstHeader(ctx?.request?.headers, 'accept');
  return /application\/json/i.test(accept) && !/text\/html/i.test(accept);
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
  const accentFg = { light: '#334155', dark: '#CBD5E1' };

  if (family === 'accessoryInline') return { type: 'widget', refreshAfter, children: [makeText(`V2EX · ${snap.badgeLabel}`, { size: 'caption1', weight: 'medium' }, primaryFg)] };
  if (family === 'accessoryCircular') {
    return { type: 'widget', refreshAfter, padding: 4, children: [{ type: 'stack', direction: 'column', alignItems: 'center', gap: 1, children: [makeText('V2EX', { size: 9.5, weight: 'bold' }, accentFg), makeText(snap.badgeLabel, { size: 9.5, weight: 'semibold' }, badgeTone.fg, { minScale: 0.6 })] }] };
  }
  if (family === 'accessoryRectangular') {
    return { type: 'widget', refreshAfter, padding: 6, gap: 3, children: [{ type: 'stack', direction: 'row', alignItems: 'center', gap: 4, children: [makeText('V2EX 签到', { size: 11, weight: 'bold' }, primaryFg), { type: 'spacer' }, makeText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg)] }, makeText(`状态：${snap.todayStatusText}`, { size: 10 }, primaryFg), makeText(`凭证：${snap.authShortStatus}`, { size: 10 }, secondaryFg)] };
  }

  const isSmall = family === 'systemSmall';
  const isLarge = family === 'systemLarge' || family === 'systemExtraLarge';
  const syncBadge = snap.syncConfigured ? (snap.syncStatus === 'synced' ? 'Davflare 已同步' : snap.syncStatus === 'unauthorized' ? 'Davflare 未授权' : 'Davflare 同步') : '';
  const footerLeft = isSmall ? (syncBadge || '随机窗口签到') : (syncBadge ? `每日自动签到 · ${syncBadge}` : '每日铜币签到 · 随机窗口');
  const rows = isSmall
    ? [makeText(snap.todayStatusText, { size: 11.5, weight: 'semibold' }, badgeTone.fg, { maxLines: 2 }), makeText(`凭证：${snap.authShortStatus}`, { size: 10.5 }, authTone.fg), makeText(snap.statsSummary, { size: 9.5, family: 'Menlo' }, secondaryFg)]
    : [
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('今日状态', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.todayStatusText, { size: isLarge ? 13 : 12, weight: 'semibold' }, badgeTone.fg, { textAlign: 'right' })] },
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('登录凭证', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.authShortStatus, { size: isLarge ? 13 : 12, weight: 'semibold' }, authTone.fg, { textAlign: 'right' })] },
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('账号统计', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.statsSummary, { size: isLarge ? 12.5 : 11.5, family: 'Menlo' }, primaryFg, { textAlign: 'right' })] },
        ...(isLarge ? [{ type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('最近执行', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.lastSummary, { size: 12 }, secondaryFg, { textAlign: 'right' })] }] : []),
      ];

  return {
    type: 'widget',
    refreshAfter,
    padding: isSmall ? [10, 11, 10, 11] : (isLarge ? 14 : [10, 14, 10, 14]),
    gap: isSmall ? 5 : (isLarge ? 10 : 6),
    backgroundColor: { light: '#F6F7FB', dark: '#14161A' },
    children: [
      {
        type: 'stack', direction: 'row', alignItems: 'center', gap: 6,
        children: [
          { type: 'image', src: 'sf-symbol:v.circle.fill', color: accentFg, width: isSmall ? 13 : 15, height: isSmall ? 13 : 15 },
          makeText(isSmall ? 'V2EX' : 'V2EX 每日签到', { size: isSmall ? 12 : (isLarge ? 15 : 13.5), weight: 'bold' }, primaryFg),
          { type: 'spacer' },
          { type: 'stack', direction: 'row', alignItems: 'center', padding: [2, 6, 2, 6], borderRadius: 999, backgroundColor: badgeTone.bg, children: [makeText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg)] },
        ],
      },
      { type: 'stack', direction: 'column', gap: isSmall ? 6 : (isLarge ? 10 : 7), padding: isSmall ? [8, 9, 8, 9] : (isLarge ? [12, 14, 12, 14] : [8, 12, 8, 12]), borderRadius: 12, backgroundColor: { light: '#FFFFFF', dark: '#1E2229' }, children: rows },
      { type: 'spacer' },
      { type: 'stack', direction: 'row', alignItems: 'center', children: [makeText(footerLeft, { size: 10 }, mutedFg), { type: 'spacer' }, makeText(snap.isExpired ? `上次 ${snap.lastSuccessTimeShort}` : `刷新 ${formatUtc8(nowMs).slice(11)}`, { size: 10, family: 'Menlo' }, mutedFg)] },
    ],
  };
}

export default async function (ctx = {}) {
  const mode = ctx?.env?.MODE;
  if (mode === 'notification-test') {
    safeNotify(ctx, { title: 'V2EX 通知测试', body: 'Egern 通知脚本已成功运行。', sound: false, duration: 8 });
    return { type: 'widget', children: [{ type: 'text', text: '通知测试已发送', font: { size: 'body', weight: 'semibold' }, textColor: '#24352A' }], backgroundColor: '#E8F3EC', padding: 16 };
  }
  if (mode === 'http-status') {
    const snap = await getStatusSnapshot(ctx);
    return wantsJsonResponse(ctx)
      ? sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify({ ok: true, ...snap }) })
      : sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: renderHtmlPage('V2EX 每日签到 · 状态', snap) });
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
      try {
        actionResult = await checkin(ctx, { manual: true, nowMs });
      } catch (error) {
        actionResult = { at: new Date(nowMs).toISOString(), date: formatUtc8(nowMs).slice(0, 10), ok: false, status: 'error', message: sanitizeMessage(error instanceof Error ? error.message : String(error)) };
        await writeJSON(ctx, KEYS.lastResult, actionResult);
      }
    }
    const snap = await getStatusSnapshot(ctx, nowMs, actionResult);
    return wantsJsonResponse(ctx)
      ? sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify({ ok: Boolean(actionResult.ok), result: actionResult, status: snap }) })
      : sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: renderHtmlPage('V2EX 每日签到 · 结果', snap, actionResult) });
  }
  if (mode === 'status') return buildStatusWidget(ctx);
  if (mode === 'capture-request') { await captureRequest(ctx); return; }
  if (mode === 'checkin-manual') return buildStatusWidget(ctx, Date.now(), await checkin(ctx, { manual: true }));
  return runScheduledCheckin(ctx);
}
