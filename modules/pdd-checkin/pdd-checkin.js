const API_BASE = 'https://m.pinduoduo.net/proxy/api/api';
const SIGN_INDEX_PATH = '/brand-burberry/bybt_point/index';
const SIGN_MANUAL_PATH = '/brand-burberry/bybt_point/manual_sign';
const LIGHT_INDEX_PATH = '/brand-sega/special-sale-coupon/index';
const LIGHT_START_PATH = '/brand-sega/light-up/start_task';
const LIGHT_END_PATH = '/brand-sega/light-up/end_task';
const LIGHT_MAX_WAIT_SEC = 55;

const VIRTUAL_STATUS_URL = 'https://m.pinduoduo.net/__egern/status';
const VIRTUAL_CHECKIN_URL = 'https://m.pinduoduo.net/__egern/checkin';

const DEFAULT_USER_AGENT = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Model/iPhone15,3 phh_ios_version/8.35.0 phh_ios_build/202612071710 pversion/0';
const DEFAULT_PAGE_URL = 'https://m.pinduoduo.net/tandy_vase.html?__rp_name=xbrand_points_landing&_pdd_fs=1&_pdd_tc=ffffff&_pdd_sbs=1&access_from=home&anchor_module=point_sign_module';
const DEFAULT_ORIGIN = 'https://m.pinduoduo.net';

const HTTP_TIMEOUT_MS = 20000;
const DEFAULT_RANDOM_WINDOW = '08-11';
const MAX_JITTER_SEC = 14;

const LIGHT_STATUS_TEXT = {
  20: '可点亮',
  21: '点亮中',
  22: '今日已点亮',
  23: '可点亮',
  24: '已达标待兑换',
  25: '点亮失败',
  26: '已兑换',
  27: '已兑换',
  28: '需解锁',
  29: '需解锁',
  30: '版本不支持',
  40: '待领券',
  41: '补券中',
  99: '设备限制',
};

const SETTINGS = {
  captureEnabled: 'PDD_CAPTURE',
  captureNotify: 'PDD_CAPTURE_NOTIFY',
  checkinEnabled: 'PDD_CHECKIN_ENABLED',
  signEnabled: 'PDD_SIGN_ENABLED',
  lightEnabled: 'PDD_LIGHT_ENABLED',
  checkinNotify: 'PDD_CHECKIN_NOTIFY',
  randomSchedule: 'PDD_RANDOM_SCHEDULE',
  randomWindow: 'PDD_RANDOM_WINDOW',
  cookieEnv: 'PDD_COOKIE',
  policy: 'PDD_POLICY',
  syncCode: 'PDD_SYNC_CODE',
  syncUrl: 'PDD_SYNC_URL',
};

const SYNC_MODULE_ID = 'pdd-checkin';
const DEFAULT_SYNC_URL = 'https://davflare.anixuan.org';
const SYNC_SCHEMA_VERSION = 1;
const SYNC_HTTP_TIMEOUT_MS = 8000;

const KEYS = {
  cookies: 'pdd.cookies',
  apiCookies: 'pdd.api_cookies',
  token: 'pdd.token',
  uid: 'pdd.uid',
  uin: 'pdd.uin',
  etag: 'pdd.etag',
  antiToken: 'pdd.anti_token',
  userAgent: 'pdd.user_agent',
  pageUrl: 'pdd.page_url',
  accessFrom: 'pdd.access_from',
  bsPageUrl: 'pdd.bs_page_url',
  lightEncrypt: 'pdd.light_encrypt',
  lightAccessFrom: 'pdd.light_access_from',
  lightPageSeenAt: 'pdd.light_page_seen_at',
  authUpdatedAt: 'pdd.auth_updated_at',
  lastResult: 'pdd.last_result',
  lastSuccess: 'pdd.last_success',
  lastStats: 'pdd.last_stats',
  dailyPlan: 'pdd.daily_plan',
  captureNoticeState: 'pdd.capture_notice_state',
  syncStatus: 'pdd.sync_status',
  lastSyncedSig: 'pdd.last_synced_sig',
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
    // 忽略存储写入异常，避免阻断主流程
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
    // 忽略存储写入异常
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
    try {
      return await msg.text();
    } catch {
      // fall through
    }
  }
  if (typeof msg.json === 'function') {
    try {
      const parsed = await msg.json();
      return parsed == null ? '' : JSON.stringify(parsed);
    } catch {
      return '';
    }
  }
  if (typeof msg.body === 'string') return msg.body;
  return '';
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
  const dateStr = formatUtc8(nowMs).slice(0, 10);
  return Date.parse(`${dateStr}T00:00:00+08:00`);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function redactSyncSecret(text, secret) {
  const out = String(text ?? '');
  if (!secret || !out.includes(secret)) return out;
  return out.split(secret).join('***');
}

function sanitizeMessage(rawMsg, fallback = '未知错误') {
  const text = String(rawMsg ?? '').trim();
  if (!text) return fallback;
  return text
    .replace(/(PDDAccessToken|pdd_user_id|pdd_user_uin|anti-token|ETag|encrypt_access_from|accesstoken)\s*[=:]\s*[^;\s,&]+/gi, '$1=***')
    .slice(0, 160);
}

function parseRandomWindow(raw) {
  const text = String(raw || '').trim();
  const match = text.match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
  if (match) {
    const startHour = Number(match[1]);
    const endHour = Number(match[2]);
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

function parseCookiePair(value) {
  const pair = String(value || '').split(';', 1)[0].trim();
  const separator = pair.indexOf('=');
  if (separator <= 0) return null;
  const name = pair.slice(0, separator).trim();
  const val = pair.slice(separator + 1).trim();
  if (!name) return null;
  return { name, value: val };
}

function parseCookieStringIntoJar(cookieHeaderStr, jar) {
  if (!cookieHeaderStr) return false;
  let updated = false;
  for (const item of String(cookieHeaderStr).split(';')) {
    const pair = parseCookiePair(item);
    if (pair && pair.value !== '') {
      if (jar[pair.name] !== pair.value) {
        jar[pair.name] = pair.value;
        updated = true;
      }
    }
  }
  return updated;
}

function serializeCookieJar(jar) {
  return Object.entries(jar || {})
    .filter(([k, v]) => k && v !== null && v !== undefined && String(v) !== '')
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function parseQuery(url) {
  const out = {};
  const s = String(url || '');
  const q = s.indexOf('?');
  if (q < 0) return out;
  let str = s.slice(q + 1);
  const h = str.indexOf('#');
  if (h >= 0) str = str.slice(0, h);
  for (const pair of str.split('&')) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx);
    let val = pair.slice(idx + 1);
    try {
      val = decodeURIComponent(val.replace(/\+/g, '%20'));
    } catch {
      // keep raw
    }
    out[key] = val;
  }
  return out;
}

function isPddCaptureURL(url) {
  return /^https?:\/\/(?:m\.pinduoduo\.net\/(?!__egern\/)|api\.pinduoduo\.com\/|mobile\.yangkeduo\.com\/)/i.test(String(url || ''));
}

function isApiHostURL(url) {
  return /^https?:\/\/api\.pinduoduo\.com\//i.test(String(url || ''));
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
    if (!key || v === null || v === undefined || v === '') continue;
    clean[key] = String(v);
  }
  return Object.keys(clean).length > 0 ? clean : null;
}

function normalizeUsableSuccessRecord(record) {
  if (!record || typeof record !== 'object' || record.ok !== true) return null;
  const hasValidDate = typeof record.date === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(record.date)
    && Number.isFinite(Date.parse(`${record.date}T00:00:00+08:00`));
  const hasValidAt = typeof record.at === 'string' && Number.isFinite(Date.parse(record.at));
  return hasValidDate || hasValidAt ? record : null;
}

function sanitizeSyncSuccessRecord(record, secret = '') {
  const valid = normalizeUsableSuccessRecord(record);
  if (!valid) return null;
  const atMs = typeof valid.at === 'string' ? Date.parse(valid.at) : NaN;
  const hasValidDate = typeof valid.date === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(valid.date)
    && Number.isFinite(Date.parse(`${valid.date}T00:00:00+08:00`));
  const date = hasValidDate ? valid.date : (Number.isFinite(atMs) ? formatUtc8(atMs).slice(0, 10) : '');
  const at = Number.isFinite(atMs) ? new Date(atMs).toISOString() : new Date(`${date}T00:00:00+08:00`).toISOString();
  return {
    at,
    date,
    ok: true,
    status: typeof valid.status === 'string' && valid.status ? valid.status : 'success',
    alreadySignedIn: Boolean(valid.alreadySignedIn),
    message: redactSyncSecret(sanitizeMessage(valid.message, ''), secret),
  };
}

function sanitizeSyncStats(stats) {
  if (!stats || typeof stats !== 'object' || Array.isArray(stats)) return null;
  const clean = {};
  for (const key of ['point', 'days', 'lightStatus', 'lightCur', 'lightTarget']) {
    const n = toFiniteNumber(stats[key]);
    if (n !== null) clean[key] = n;
  }
  if (typeof stats.lightStatusText === 'string' && stats.lightStatusText.trim()) {
    clean.lightStatusText = stats.lightStatusText.trim().slice(0, 40);
  }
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
  if (Number.isFinite(atMs)) return atMs;
  return parseTimestampMs(valid.date ? `${valid.date}T00:00:00+08:00` : '');
}

async function readLocalAuthState(ctx) {
  const [
    cookiesRaw,
    apiCookiesRaw,
    token,
    uid,
    uin,
    etag,
    antiToken,
    userAgent,
    pageUrl,
    accessFrom,
    bsPageUrl,
    lightEncrypt,
    lightAccessFrom,
    lightPageSeenAt,
    authUpdatedAt,
  ] = await Promise.all([
    readJSON(ctx, KEYS.cookies, {}),
    readJSON(ctx, KEYS.apiCookies, {}),
    storageGet(ctx, KEYS.token, ''),
    storageGet(ctx, KEYS.uid, ''),
    storageGet(ctx, KEYS.uin, ''),
    storageGet(ctx, KEYS.etag, ''),
    storageGet(ctx, KEYS.antiToken, ''),
    storageGet(ctx, KEYS.userAgent, ''),
    storageGet(ctx, KEYS.pageUrl, ''),
    storageGet(ctx, KEYS.accessFrom, ''),
    storageGet(ctx, KEYS.bsPageUrl, ''),
    storageGet(ctx, KEYS.lightEncrypt, ''),
    storageGet(ctx, KEYS.lightAccessFrom, ''),
    storageGet(ctx, KEYS.lightPageSeenAt, ''),
    storageGet(ctx, KEYS.authUpdatedAt, ''),
  ]);
  return {
    cookies: cookiesRaw && typeof cookiesRaw === 'object' && !Array.isArray(cookiesRaw) ? { ...cookiesRaw } : {},
    apiCookies: apiCookiesRaw && typeof apiCookiesRaw === 'object' && !Array.isArray(apiCookiesRaw) ? { ...apiCookiesRaw } : {},
    token,
    uid,
    uin,
    etag,
    antiToken,
    userAgent,
    pageUrl,
    accessFrom,
    bsPageUrl,
    lightEncrypt,
    lightAccessFrom,
    lightPageSeenAt,
    authUpdatedAt,
  };
}

async function buildEffectiveAuth(ctx) {
  const state = await readLocalAuthState(ctx);
  const cookies = { ...state.cookies };
  let token = state.token || cookies.PDDAccessToken || '';
  let uid = state.uid && state.uid !== '0'
    ? state.uid
    : (cookies.pdd_user_id && cookies.pdd_user_id !== '0' ? cookies.pdd_user_id : '');
  let uin = state.uin || cookies.pdd_user_uin || '';
  let etag = state.etag || cookies.ETag || cookies.etag || '';

  const envCookie = getEnvString(ctx, SETTINGS.cookieEnv);
  if (envCookie) {
    const envJar = {};
    parseCookieStringIntoJar(envCookie, envJar);
    Object.assign(cookies, envJar);
    if (envJar.PDDAccessToken) token = envJar.PDDAccessToken;
    if (envJar.pdd_user_id && envJar.pdd_user_id !== '0') uid = envJar.pdd_user_id;
    if (envJar.pdd_user_uin) uin = envJar.pdd_user_uin;
    if (envJar.ETag || envJar.etag) etag = envJar.ETag || envJar.etag;
  }

  if (token) cookies.PDDAccessToken = token;
  if (uid && uid !== '0') cookies.pdd_user_id = uid;
  if (uin) cookies.pdd_user_uin = uin;

  const hasToken = Boolean(token);
  const hasUid = Boolean(uid && uid !== '0');
  const isComplete = hasToken && hasUid;
  const hasPartialAuth = hasToken || hasUid;
  const hasLightEntry = Boolean(state.lightEncrypt || state.bsPageUrl);
  const cookieCount = Object.keys(cookies).filter((k) => k && cookies[k] != null && String(cookies[k]) !== '').length;

  return {
    ...state,
    cookies,
    token,
    uid,
    uin,
    etag,
    hasToken,
    hasUid,
    hasPartialAuth,
    isComplete,
    hasLightEntry,
    cookieCount,
    cookieHeader: serializeCookieJar(cookies),
  };
}

function buildSyncPayload({ lastSuccess = null, lastStats = null, auth = null, nowMs = Date.now(), secret = '' }) {
  const cleanSuccess = sanitizeSyncSuccessRecord(lastSuccess, secret);
  const cleanStats = sanitizeSyncStats(lastStats);
  const cleanCookies = sanitizeSyncCookies(auth?.cookies);
  const hasAuth = Boolean(auth && auth.token && auth.uid && auth.uid !== '0');
  if (!cleanSuccess && !cleanCookies && !hasAuth) return null;

  const cookieCount = cleanCookies ? Object.keys(cleanCookies).length : 0;
  const updatedAt = new Date(nowMs).toISOString();
  const authAtMs = parseTimestampMs(auth?.authUpdatedAt);
  const cleanAuthUpdatedAt = (cleanCookies || hasAuth)
    ? (Number.isFinite(authAtMs) ? new Date(authAtMs).toISOString() : updatedAt)
    : null;

  const authMeta = {};
  if (auth?.token) authMeta.token = String(auth.token);
  if (auth?.uid && auth.uid !== '0') authMeta.uid = String(auth.uid);
  if (auth?.uin) authMeta.uin = String(auth.uin);
  if (auth?.etag) authMeta.etag = String(auth.etag);
  if (auth?.antiToken) authMeta.antiToken = String(auth.antiToken);
  if (auth?.userAgent) authMeta.userAgent = String(auth.userAgent);
  if (auth?.pageUrl) authMeta.pageUrl = String(auth.pageUrl);
  if (auth?.accessFrom) authMeta.accessFrom = String(auth.accessFrom);
  if (auth?.bsPageUrl) authMeta.bsPageUrl = String(auth.bsPageUrl);
  if (auth?.lightEncrypt) authMeta.lightEncrypt = String(auth.lightEncrypt);
  if (auth?.lightAccessFrom) authMeta.lightAccessFrom = String(auth.lightAccessFrom);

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
      pddAuth: Object.keys(authMeta).length > 0 ? authMeta : null,
      authUpdatedAt: cleanAuthUpdatedAt,
    },
  };
}

function parseRemoteSyncSnapshot(rawText, secret = '') {
  if (typeof rawText !== 'string' || !rawText.trim()) return null;
  const parsed = parseJsonSafe(rawText);
  if (!parsed || typeof parsed !== 'object') return null;
  const payload = (parsed.ok === true && parsed.data && typeof parsed.data === 'object') ? parsed.data : parsed;
  if (!payload || typeof payload !== 'object' || payload.version !== SYNC_SCHEMA_VERSION) return null;

  const lastSuccess = sanitizeSyncSuccessRecord(payload.lastSuccess, secret);
  const lastStats = sanitizeSyncStats(payload.lastStats);
  const cookies = sanitizeSyncCookies(payload.cookies);
  const rawAuth = payload.pddAuth && typeof payload.pddAuth === 'object' && !Array.isArray(payload.pddAuth)
    ? payload.pddAuth
    : null;
  const pddAuth = rawAuth
    ? {
        token: typeof rawAuth.token === 'string' ? rawAuth.token : '',
        uid: typeof rawAuth.uid === 'string' && rawAuth.uid !== '0' ? rawAuth.uid : '',
        uin: typeof rawAuth.uin === 'string' ? rawAuth.uin : '',
        etag: typeof rawAuth.etag === 'string' ? rawAuth.etag : '',
        antiToken: typeof rawAuth.antiToken === 'string' ? rawAuth.antiToken : '',
        userAgent: typeof rawAuth.userAgent === 'string' ? rawAuth.userAgent : '',
        pageUrl: typeof rawAuth.pageUrl === 'string' ? rawAuth.pageUrl : '',
        accessFrom: typeof rawAuth.accessFrom === 'string' ? rawAuth.accessFrom : '',
        bsPageUrl: typeof rawAuth.bsPageUrl === 'string' ? rawAuth.bsPageUrl : '',
        lightEncrypt: typeof rawAuth.lightEncrypt === 'string' ? rawAuth.lightEncrypt : '',
        lightAccessFrom: typeof rawAuth.lightAccessFrom === 'string' ? rawAuth.lightAccessFrom : '',
      }
    : null;
  if (!lastSuccess && !cookies && !(pddAuth?.token && pddAuth?.uid)) return null;

  const updatedAtMs = parseTimestampMs(payload.updatedAt);
  const updatedAt = Number.isFinite(updatedAtMs) ? new Date(updatedAtMs).toISOString() : (lastSuccess?.at || new Date().toISOString());
  const authAtMs = parseTimestampMs(payload.authUpdatedAt);
  const authUpdatedAt = Number.isFinite(authAtMs) ? new Date(authAtMs).toISOString() : updatedAt;
  return { lastSuccess, lastStats, cookies, pddAuth, authUpdatedAt, updatedAt };
}

function computeLocalSyncSignature(lastSuccess, authUpdatedAt = '') {
  const cleanSuccess = normalizeUsableSuccessRecord(lastSuccess);
  let successStamp = '';
  if (cleanSuccess) {
    const atMs = typeof cleanSuccess.at === 'string' ? Date.parse(cleanSuccess.at) : NaN;
    successStamp = Number.isFinite(atMs)
      ? new Date(atMs).toISOString()
      : (typeof cleanSuccess.date === 'string' ? cleanSuccess.date : '');
  }
  const authMs = parseTimestampMs(authUpdatedAt);
  const authStamp = Number.isFinite(authMs) ? new Date(authMs).toISOString() : '';
  if (!successStamp && !authStamp) return '';
  return `${successStamp}|${authStamp}`;
}

export async function pullRemoteCache(ctx, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.get !== 'function') {
    return { used: false, updatedLocal: false, unauthorized: false, reason: 'unconfigured' };
  }
  try {
    const url = `${config.baseUrl}/api/egern/sync?module=${encodeURIComponent(config.moduleId)}`;
    const resp = await ctx.http.get(url, {
      headers: { Authorization: `Bearer ${config.code}`, 'X-Egern-Code': config.code, Accept: 'application/json' },
      timeout: SYNC_HTTP_TIMEOUT_MS,
    });
    const status = Number(resp?.status);
    if (status === 401 || status === 403) {
      await storageSet(ctx, KEYS.syncStatus, 'unauthorized');
      return { used: false, updatedLocal: false, unauthorized: true, reason: 'unauthorized' };
    }
    if (!isHttpSuccess(resp)) {
      return { used: false, updatedLocal: false, unauthorized: false, reason: status === 404 ? 'not_found' : `http_${status || 'error'}` };
    }
    const snapshot = parseRemoteSyncSnapshot(await readBodyTextSafe(resp), config.code);
    if (!snapshot) return { used: false, updatedLocal: false, unauthorized: false, reason: 'invalid_snapshot' };

    let updatedLocal = false;
    let validToday = false;
    if (snapshot.lastSuccess) {
      const localSuccess = normalizeUsableSuccessRecord(await readJSON(ctx, KEYS.lastSuccess, null));
      const remoteValidity = inspectDailyCacheValidity(snapshot.lastSuccess, null, nowMs);
      validToday = remoteValidity.isValid;
      if (!localSuccess || getSuccessTimestampMs(snapshot.lastSuccess) > getSuccessTimestampMs(localSuccess)) {
        await writeJSON(ctx, KEYS.lastSuccess, snapshot.lastSuccess);
        if (snapshot.lastStats) await writeJSON(ctx, KEYS.lastStats, snapshot.lastStats);
        if (remoteValidity.isValid) await writeJSON(ctx, KEYS.lastResult, snapshot.lastSuccess);
        updatedLocal = true;
      }
    }

    const remoteToken = snapshot.pddAuth?.token || snapshot.cookies?.PDDAccessToken || '';
    const remoteUid = snapshot.pddAuth?.uid || (snapshot.cookies?.pdd_user_id && snapshot.cookies.pdd_user_id !== '0' ? snapshot.cookies.pdd_user_id : '');
    if (remoteToken && remoteUid) {
      const localState = await readLocalAuthState(ctx);
      const localComplete = Boolean(localState.token && localState.uid && localState.uid !== '0');
      const localAuthTs = parseTimestampMs(localState.authUpdatedAt);
      const remoteAuthTs = parseTimestampMs(snapshot.authUpdatedAt);
      if (!localComplete || remoteAuthTs > localAuthTs) {
        if (snapshot.cookies) await writeJSON(ctx, KEYS.cookies, snapshot.cookies);
        await storageSet(ctx, KEYS.token, remoteToken);
        await storageSet(ctx, KEYS.uid, remoteUid);
        const pa = snapshot.pddAuth || {};
        if (pa.uin) await storageSet(ctx, KEYS.uin, pa.uin);
        if (pa.etag) await storageSet(ctx, KEYS.etag, pa.etag);
        if (pa.antiToken) await storageSet(ctx, KEYS.antiToken, pa.antiToken);
        if (pa.userAgent) await storageSet(ctx, KEYS.userAgent, pa.userAgent);
        if (pa.pageUrl) await storageSet(ctx, KEYS.pageUrl, pa.pageUrl);
        if (pa.accessFrom) await storageSet(ctx, KEYS.accessFrom, pa.accessFrom);
        if (pa.bsPageUrl) await storageSet(ctx, KEYS.bsPageUrl, pa.bsPageUrl);
        if (pa.lightEncrypt) await storageSet(ctx, KEYS.lightEncrypt, pa.lightEncrypt);
        if (pa.lightAccessFrom) await storageSet(ctx, KEYS.lightAccessFrom, pa.lightAccessFrom);
        await storageSet(ctx, KEYS.authUpdatedAt, snapshot.authUpdatedAt);
        updatedLocal = true;
      }
    }

    await storageSet(ctx, KEYS.syncStatus, 'synced');
    if (updatedLocal || validToday) {
      const effectiveLocalSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
      const effectiveLocalAuthAt = await storageGet(ctx, KEYS.authUpdatedAt, '');
      const syncedSig = computeLocalSyncSignature(effectiveLocalSuccess, effectiveLocalAuthAt);
      if (syncedSig) await storageSet(ctx, KEYS.lastSyncedSig, syncedSig);
    }
    return { used: true, updatedLocal, unauthorized: false, validToday, snapshot };
  } catch {
    return { used: false, updatedLocal: false, unauthorized: false, reason: 'network_error' };
  }
}

async function backfillRemoteIfNeeded(ctx, lastSuccess, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.post !== 'function') {
    return { uploaded: false, reason: 'unconfigured' };
  }
  if (!inspectDailyCacheValidity(lastSuccess, null, nowMs).isValid) {
    return { uploaded: false, reason: 'not_valid_today' };
  }
  const authUpdatedAt = await storageGet(ctx, KEYS.authUpdatedAt, '');
  const sig = computeLocalSyncSignature(lastSuccess, authUpdatedAt);
  if (!sig) return { uploaded: false, reason: 'empty_signature' };
  const lastSyncedSig = await storageGet(ctx, KEYS.lastSyncedSig, '');
  if (lastSyncedSig === sig) {
    return { uploaded: false, reason: 'already_synced' };
  }
  const lastStats = await readJSON(ctx, KEYS.lastStats, null);
  return pushRemoteCache(ctx, lastSuccess, lastStats, nowMs);
}

export async function pushRemoteCache(ctx, lastSuccess = null, lastStats = null, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.post !== 'function') {
    return { uploaded: false, reason: 'unconfigured' };
  }
  const auth = await readLocalAuthState(ctx);
  const payload = buildSyncPayload({
    lastSuccess,
    lastStats,
    auth,
    nowMs,
    secret: config.code,
  });
  if (!payload) return { uploaded: false, reason: 'empty_payload' };
  try {
    const url = `${config.baseUrl}/api/egern/sync?module=${encodeURIComponent(config.moduleId)}`;
    const resp = await ctx.http.post(url, {
      headers: {
        Authorization: `Bearer ${config.code}`,
        'X-Egern-Code': config.code,
        'Content-Type': 'application/json; charset=utf-8',
        Accept: 'application/json',
      },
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
    const syncedSig = computeLocalSyncSignature(lastSuccess, auth.authUpdatedAt);
    if (syncedSig) await storageSet(ctx, KEYS.lastSyncedSig, syncedSig);
    return { uploaded: true, status };
  } catch {
    return { uploaded: false, reason: 'network_error' };
  }
}

async function getOrCreateDailyPlan(ctx, nowMs, randomFn = Math.random) {
  const todayDate = formatUtc8(nowMs).slice(0, 10);
  const window = parseRandomWindow(getEnvString(ctx, SETTINGS.randomWindow));
  const cached = await readJSON(ctx, KEYS.dailyPlan, null);
  if (
    cached
    && cached.date === todayDate
    && cached.window === window.key
    && Number.isFinite(cached.targetAtMs)
  ) {
    return cached;
  }

  const dayStartMs = getUtc8DayStartMs(nowMs);
  const totalMinutes = (window.endHour - window.startHour) * 60;
  const offsetMin = Math.min(totalMinutes - 1, Math.max(0, Math.floor(randomFn() * totalMinutes)));
  const jitterSec = Math.min(MAX_JITTER_SEC, Math.max(0, Math.floor(randomFn() * (MAX_JITTER_SEC + 1))));
  const targetAtMs = dayStartMs + window.startHour * 3600 * 1000 + offsetMin * 60 * 1000;
  const targetTime = formatUtc8(targetAtMs).slice(11);
  const plan = {
    date: todayDate,
    window: window.key,
    targetAtMs,
    targetTime,
    jitterSec,
  };
  await writeJSON(ctx, KEYS.dailyPlan, plan);
  return plan;
}

/**
 * 统一判定每日签到缓存有效期（按 UTC+8 自然日计，次日 00:00 过期）。
 */
export function inspectDailyCacheValidity(lastSuccess, lastResult, nowMs = Date.now()) {
  const todayDate = formatUtc8(nowMs).slice(0, 10);
  const dayStartMs = getUtc8DayStartMs(nowMs);
  const effectiveSuccess = normalizeUsableSuccessRecord(lastSuccess) || normalizeUsableSuccessRecord(lastResult);
  const successAtMs = effectiveSuccess?.at ? Date.parse(effectiveSuccess.at) : NaN;
  const hasValidSuccessDate = typeof effectiveSuccess?.date === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(effectiveSuccess.date)
    && Number.isFinite(Date.parse(`${effectiveSuccess.date}T00:00:00+08:00`));
  const successDate = hasValidSuccessDate
    ? effectiveSuccess.date
    : (Number.isFinite(successAtMs) ? formatUtc8(successAtMs).slice(0, 10) : '');
  const lastAtMs = lastResult?.at ? Date.parse(lastResult.at) : NaN;
  const lastDate = lastResult?.date || (Number.isFinite(lastAtMs) ? formatUtc8(lastAtMs).slice(0, 10) : '');

  const isValid = Boolean(effectiveSuccess && successDate === todayDate);
  const isExpired = Boolean(effectiveSuccess && successDate !== todayDate);
  const isMissing = !effectiveSuccess;
  const todayFailed = Boolean(lastResult && lastResult.ok === false && lastDate === todayDate);
  const refetchFailed = Boolean(isExpired && todayFailed);

  let expiresAt = null;
  if (isValid) {
    expiresAt = new Date(dayStartMs + 24 * 3600 * 1000).toISOString();
  } else if (isExpired && successDate) {
    const successDayStart = Date.parse(`${successDate}T00:00:00+08:00`);
    if (Number.isFinite(successDayStart)) {
      expiresAt = new Date(successDayStart + 24 * 3600 * 1000).toISOString();
    }
  }

  const validityStatus = isValid
    ? 'valid'
    : refetchFailed
      ? 'expired_refetch_failed'
      : isExpired
        ? 'expired'
        : 'missing';

  const validityLabel = validityStatus === 'valid'
    ? '有效（今日已签）'
    : validityStatus === 'expired_refetch_failed'
      ? '数据已过期 · 重新抓取失败（保留上次成功数据）'
      : validityStatus === 'expired'
        ? '昨日数据 · 今日待签'
        : '暂无有效数据 · 待抓取';

  const refetchHint = validityStatus === 'valid'
    ? ''
    : validityStatus === 'expired_refetch_failed'
      ? '重新抓取失败，当前保留上次成功数据且仍已过期，请点击重新抓取'
      : validityStatus === 'expired'
        ? '当前展示的是昨日数据，等待今日自动签到或点击立即签到更新'
        : '暂无签到数据，请点击立即签到抓取';

  return {
    todayDate,
    isValid,
    checkedInToday: isValid,
    isExpired,
    isMissing,
    todayFailed,
    refetchFailed,
    validityStatus,
    validityLabel,
    refetchHint,
    expiresAt,
    lastSuccess: effectiveSuccess,
    successAtMs,
    successDate,
    lastAtMs,
    lastDate,
  };
}

/**
 * 定时签到入口：支持时间窗口内每日随机目标时间与秒级微抖动，已签或未到点毫秒级跳过。
 */
export async function runScheduledCheckin(ctx, options = {}) {
  const { nowMs = Date.now(), randomFn = Math.random, sleepFn = sleepMs } = options;
  if (!settingEnabled(ctx, SETTINGS.checkinEnabled)) {
    return { skipped: true, reason: 'disabled' };
  }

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
    if (validity.isValid) {
      return { skipped: true, reason: 'already_checked_in', date: validity.todayDate, fromRemoteCache: true };
    }
  }
  const todayDate = validity.todayDate;

  if (settingEnabled(ctx, SETTINGS.randomSchedule, true)) {
    const plan = await getOrCreateDailyPlan(ctx, nowMs, randomFn);
    if (nowMs < plan.targetAtMs) {
      return {
        skipped: true,
        reason: 'before_random_target',
        date: todayDate,
        targetTime: plan.targetTime,
        targetAtMs: plan.targetAtMs,
      };
    }
    if (plan.jitterSec > 0) {
      await sleepFn(Math.min(plan.jitterSec, MAX_JITTER_SEC) * 1000);
    }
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

function pddCaptureSnapshot(state) {
  const safe = state && typeof state === 'object' ? state : {};
  const cookies = safe.cookies && typeof safe.cookies === 'object' ? safe.cookies : {};
  const token = String(safe.token || cookies.PDDAccessToken || '').trim();
  const rawUid = String(safe.uid || cookies.pdd_user_id || '').trim();
  const uid = rawUid && rawUid !== '0' ? rawUid : '';
  const lightEncrypt = String(safe.lightEncrypt || '').trim();
  const lightAccessFrom = String(safe.lightAccessFrom || '').trim();
  const hasCore = Boolean(token || uid);
  const completeness = (token && uid) ? 'complete' : (hasCore ? 'partial' : 'none');
  const meaningful = hasCore ? { token, uid, lightEncrypt, lightAccessFrom } : {};
  const fp = hasCore ? captureFingerprint(meaningful) : '';
  return { state: completeness, fp };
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

async function notifyCaptureState(ctx, prevSnap, tokenChanged = false) {
  const nextStateObj = await readLocalAuthState(ctx);
  const nextSnap = pddCaptureSnapshot(nextStateObj);
  if (nextSnap.state === 'none') return nextSnap;

  const safePrev = prevSnap || { state: 'none', fp: '' };
  await emitUnifiedCaptureNotice(ctx, safePrev, nextSnap, {
    partial: {
      title: '拼多多登录态抓取进行中',
      body: '仅捕获到部分登录字段，请完整打开拼多多「百亿补贴 → 会员打卡页」以补齐凭证。',
      sound: false,
      duration: 8,
    },
    complete: {
      title: '拼多多登录态抓取完成',
      body: '已捕获 PDDAccessToken 与 pdd_user_id，请再打开一次百亿补贴消费券页以补齐点亮参数。',
      sound: false,
      duration: 6,
    },
    updated: {
      title: '拼多多登录态已更新',
      body: tokenChanged
        ? '已捕获新的 PDDAccessToken，后续将自动执行打卡与消费券点亮。'
        : '检测到登录凭证或消费券点亮参数变化，已自动更新本地存储。',
      sound: false,
      duration: 6,
    },
  });
  return nextSnap;
}

/**
 * 捕获 m.pinduoduo.net / api.pinduoduo.com / mobile.yangkeduo.com 请求凭证与消费券入口参数。
 */
export async function captureRequest(ctx) {
  if (!settingEnabled(ctx, SETTINGS.captureEnabled)) return;
  const request = ctx?.request;
  if (!request || !isPddCaptureURL(request.url)) return;

  const url = String(request.url || '');
  const headers = request.headers || {};
  const isApiHost = isApiHostURL(url);
  const state = await readLocalAuthState(ctx);
  const prevSnap = pddCaptureSnapshot(state);
  const oldToken = state.token || '';

  let dirty = false;
  let tokenChanged = false;

  const cookieHeaders = getHeader(headers, 'cookie') || [];
  const incomingCookies = {};
  for (const h of cookieHeaders) {
    parseCookieStringIntoJar(h, incomingCookies);
  }
  const targetJar = isApiHost ? { ...state.apiCookies } : { ...state.cookies };
  let jarChanged = false;
  for (const [k, v] of Object.entries(incomingCookies)) {
    if (v !== '' && targetJar[k] !== v) {
      targetJar[k] = v;
      jarChanged = true;
    }
  }
  if (jarChanged) {
    await writeJSON(ctx, isApiHost ? KEYS.apiCookies : KEYS.cookies, targetJar);
    dirty = true;
  }

  const webCookies = isApiHost ? state.cookies : targetJar;

  const ckEtag = incomingCookies.ETag || incomingCookies.etag || '';
  const hdrEtag = firstHeader(headers, 'etag');
  const etag = hdrEtag || ckEtag;
  if (etag && etag !== state.etag) {
    await storageSet(ctx, KEYS.etag, etag);
    dirty = true;
  }

  const hdrToken = firstHeader(headers, 'accesstoken').trim();
  const ckToken = !isApiHost && typeof incomingCookies.PDDAccessToken === 'string'
    ? incomingCookies.PDDAccessToken.trim()
    : '';
  let nextToken = oldToken;
  if (hdrToken) {
    if (hdrToken !== oldToken) {
      nextToken = hdrToken;
      await storageSet(ctx, KEYS.token, hdrToken);
      const updatedWeb = { ...webCookies, PDDAccessToken: hdrToken };
      await writeJSON(ctx, KEYS.cookies, updatedWeb);
      dirty = true;
      tokenChanged = true;
    }
  } else if (ckToken && ckToken !== oldToken) {
    nextToken = ckToken;
    await storageSet(ctx, KEYS.token, ckToken);
    dirty = true;
    tokenChanged = true;
  } else if (!oldToken && webCookies.PDDAccessToken) {
    nextToken = webCookies.PDDAccessToken;
    await storageSet(ctx, KEYS.token, nextToken);
    dirty = true;
    tokenChanged = true;
  }

  const uidMatch = url.match(/[?&]pdduid=(\d+)/);
  const uidCandidate = (uidMatch && uidMatch[1] !== '0' ? uidMatch[1] : '')
    || (webCookies.pdd_user_id && webCookies.pdd_user_id !== '0' ? webCookies.pdd_user_id : '');
  if (uidCandidate && uidCandidate !== '0' && uidCandidate !== state.uid) {
    await storageSet(ctx, KEYS.uid, uidCandidate);
    dirty = true;
  }

  if (webCookies.pdd_user_uin && webCookies.pdd_user_uin !== state.uin) {
    await storageSet(ctx, KEYS.uin, webCookies.pdd_user_uin);
    dirty = true;
  }

  const anti = firstHeader(headers, 'anti-token');
  if (anti && anti.length >= 20 && anti !== state.antiToken) {
    await storageSet(ctx, KEYS.antiToken, anti);
    dirty = true;
  }

  const ua = firstHeader(headers, 'user-agent');
  if (ua && !isApiHost && /iPhone|iPad|Android/i.test(ua) && ua !== state.userAgent) {
    await storageSet(ctx, KEYS.userAgent, ua);
    dirty = true;
  }

  const referer = firstHeader(headers, 'referer');
  if (referer && /xbrand_points_landing|tandy_vase/i.test(referer) && referer !== state.pageUrl) {
    await storageSet(ctx, KEYS.pageUrl, referer);
    dirty = true;
  }

  const urlQuery = parseQuery(url);
  const refQuery = parseQuery(referer);
  if (urlQuery.access_from && urlQuery.access_from !== state.accessFrom) {
    await storageSet(ctx, KEYS.accessFrom, urlQuery.access_from);
    dirty = true;
  }

  if (
    !isApiHost
    && /m\.pinduoduo\.net/i.test(url)
    && /brand_activity_subsidy\.html/i.test(url)
    && /[?&]home_rec_goods=/i.test(url)
    && url !== state.bsPageUrl
  ) {
    await storageSet(ctx, KEYS.bsPageUrl, url);
    dirty = true;
  }

  const lightByUrl = /(?:[?&]__rp_name=xbrand_special_sale(?:&|$)|xbrand_special_sale\.html)/i.test(url);
  const lightByRef = /(?:[?&]__rp_name=xbrand_special_sale(?:&|$)|xbrand_special_sale\.html)/i.test(referer);
  if (lightByUrl || lightByRef) {
    const encrypt = (lightByUrl && urlQuery.encrypt_access_from) || (lightByRef && refQuery.encrypt_access_from) || '';
    if (encrypt && encrypt !== state.lightEncrypt) {
      await storageSet(ctx, KEYS.lightEncrypt, encrypt);
      dirty = true;
    }
    const accessFrom = (lightByUrl && urlQuery.access_from) || (lightByRef && refQuery.access_from) || '';
    if (accessFrom && accessFrom !== state.lightAccessFrom) {
      await storageSet(ctx, KEYS.lightAccessFrom, accessFrom);
      dirty = true;
    }
    const now = Date.now();
    const prevSeen = Number(state.lightPageSeenAt || 0);
    if (!prevSeen || now - prevSeen > 86400000) {
      await storageSet(ctx, KEYS.lightPageSeenAt, String(now));
      dirty = true;
    }
  }

  const nextSnap = await notifyCaptureState(ctx, prevSnap, Boolean(nextToken && tokenChanged));
  const meaningfulChanged = prevSnap.state !== nextSnap.state || prevSnap.fp !== nextSnap.fp;
  if (dirty) {
    if (meaningfulChanged) {
      await storageSet(ctx, KEYS.authUpdatedAt, new Date().toISOString());
    }
    if (meaningfulChanged && nextSnap.state === 'complete') {
      await pushRemoteCache(ctx, await readJSON(ctx, KEYS.lastSuccess, null), await readJSON(ctx, KEYS.lastStats, null));
    }
  }
}

function getRespCode(json) {
  if (!json || typeof json !== 'object') return null;
  if (json.error_code !== undefined && json.error_code !== null && json.error_code !== '') {
    return toFiniteNumber(json.error_code);
  }
  if (json.errorCode !== undefined && json.errorCode !== null && json.errorCode !== '') {
    return toFiniteNumber(json.errorCode);
  }
  return null;
}

function getRespMsg(json) {
  if (!json || typeof json !== 'object') return '';
  return String(json.error_msg || json.errorMsg || json.message || json.toast || '');
}

function isAuthFail(status, json) {
  if (status === 401 || status === 403) return true;
  const code = getRespCode(json);
  return code === 40001 || code === 40003 || code === 43058;
}

function isRiskFail(json) {
  const code = getRespCode(json);
  const msg = getRespMsg(json);
  return code === 54001 || code === 54002 || code === 54003 || code === 43042 || code === 10018
    || /风控|验证|拦截|频繁|异常|anti/i.test(msg);
}

function buildPostOptions(ctx, auth, payload) {
  const headers = {
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'zh-CN,zh-Hans;q=0.9',
    'Content-Type': 'application/json;charset=UTF-8',
    Origin: DEFAULT_ORIGIN,
    Referer: auth.pageUrl || DEFAULT_PAGE_URL,
    'User-Agent': auth.userAgent || DEFAULT_USER_AGENT,
    Cookie: auth.cookieHeader,
    'p-mode': '1',
  };
  if (auth.antiToken) headers['anti-token'] = auth.antiToken;
  if (auth.etag) headers.ETag = auth.etag;
  const options = {
    headers,
    body: JSON.stringify(payload || {}),
    timeout: HTTP_TIMEOUT_MS,
  };
  const policy = getEnvString(ctx, SETTINGS.policy);
  if (policy) options.policy = policy;
  return options;
}

async function postPdd(ctx, auth, path, payload) {
  const sep = path.includes('?') ? '&' : '?';
  const url = `${API_BASE}${path}${sep}pdduid=${encodeURIComponent(auth.uid || '0')}`;
  const resp = await ctx.http.post(url, buildPostOptions(ctx, auth, payload));
  const status = Number(resp?.status);
  const raw = await readBodyTextSafe(resp);
  const json = parseJsonSafe(raw);
  return { status, okHttp: isHttpSuccess(resp), json, raw };
}

async function fetchPddPage(ctx, auth, url) {
  const headers = {
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'zh-CN,zh-Hans;q=0.9',
    Referer: 'https://m.pinduoduo.net/index.html',
    'User-Agent': auth.userAgent || DEFAULT_USER_AGENT,
    Cookie: auth.cookieHeader,
  };
  if (auth.etag) headers.ETag = auth.etag;
  const options = { headers, timeout: HTTP_TIMEOUT_MS };
  const policy = getEnvString(ctx, SETTINGS.policy);
  if (policy) options.policy = policy;
  const resp = await ctx.http.get(url, options);
  return {
    status: Number(resp?.status),
    okHttp: isHttpSuccess(resp),
    body: await readBodyTextSafe(resp),
  };
}

function analyzeSignIndex(json) {
  const root = (json && (json.result || json.data)) || {};
  const signIn = root.signIn || root.sign_in || {};
  const rawList = signIn.sevenSignItemList || signIn.seven_sign_item_list || [];
  const list = Array.isArray(rawList) ? rawList : [];
  const btnRaw = signIn.signBtnStatus !== undefined ? signIn.signBtnStatus : signIn.sign_btn_status;
  const btn = toFiniteNumber(btnRaw) ?? -1;

  let today = null;
  for (const it of list) {
    if (it && (it.todayItem === true || it.today_item === true)) {
      today = it;
      break;
    }
  }
  if (!today) {
    for (const it of list) {
      const s = toFiniteNumber(it?.status) ?? -1;
      if (it && (s === 0 || s === 3)) {
        today = it;
        break;
      }
    }
  }

  const status = today ? (toFiniteNumber(today.status) ?? -1) : -1;
  const isDraw = Boolean(today && (today.isDraw === true || today.is_draw === true));
  let state = 'unknown';
  if (isDraw) state = 'draw';
  else if (today && status === 0) state = 'can';
  else if (today && (status === 1 || status === 3)) state = 'signed';
  else if (!today && btn === 0) state = 'can';
  else if (!today && btn > 0) state = 'signed';
  else if (status === 4) state = 'notSign';

  const days = toFiniteNumber(signIn.signInStatus !== undefined ? signIn.signInStatus : signIn.sign_in_status);
  const point = toFiniteNumber(root.point !== undefined ? root.point : root.userPoint);

  return {
    state,
    status,
    btn,
    isDraw,
    days,
    point,
    hasSignModule: Boolean(root.signIn || root.sign_in),
  };
}

function extractLightEncrypt(html) {
  const s = String(html || '');
  const m = s.match(/"encrypt_access_from"\s*:\s*"([^"]+)"/);
  if (m) return m[1];
  const m2 = s.match(/encrypt_access_from(?:=|%3D)([^&"'\\]+)/i);
  if (m2) {
    try {
      return decodeURIComponent(m2[1]);
    } catch {
      return m2[1];
    }
  }
  return '';
}

function unwrapLight(json) {
  const root = (json && (json.result || json.data)) || {};
  if (root && typeof root === 'object' && root.data && typeof root.data === 'object') {
    return { outer: root, data: root.data };
  }
  return { outer: root || {}, data: root || {} };
}

function buildLightPayload(auth, extra = {}, encOverride = undefined) {
  const body = { isPostRisk: true };
  const af = auth.lightAccessFrom || auth.accessFrom;
  if (af) body.access_from = af;
  const enc = encOverride !== undefined ? encOverride : auth.lightEncrypt;
  if (enc) body.encrypt_access_from = enc;
  return { ...body, ...extra };
}

async function refreshLightEncrypt(ctx, auth) {
  if (!auth.bsPageUrl || !ctx?.http || typeof ctx.http.get !== 'function') return '';
  try {
    const res = await fetchPddPage(ctx, auth, auth.bsPageUrl);
    if (!res.okHttp) return '';
    const enc = extractLightEncrypt(res.body);
    if (enc) {
      if (enc !== auth.lightEncrypt) {
        auth.lightEncrypt = enc;
        await storageSet(ctx, KEYS.lightEncrypt, enc);
      }
      return enc;
    }
    return '';
  } catch {
    return '';
  }
}

async function fetchLightIndex(ctx, auth, enc) {
  const payload = buildLightPayload(auth, { access_from: auth.lightAccessFrom || auth.accessFrom || 'home' }, enc);
  const res = await postPdd(ctx, auth, LIGHT_INDEX_PATH, payload);
  const json = res.json;
  const root = (json && (json.result || json.data)) || {};
  const lm = root.light_up_module || root.lightUpModule || {};
  const statusVal = toFiniteNumber(lm.activity_status !== undefined ? lm.activity_status : lm.activityStatus);
  const curVal = toFiniteNumber(lm.current_num !== undefined ? lm.current_num : lm.currentNum);
  const targetVal = toFiniteNumber(lm.target_num !== undefined ? lm.target_num : lm.targetNum);
  const authFailed = isAuthFail(res.status, json);
  return {
    res,
    json,
    ok: Boolean(res.okHttp && json && json.success !== false && !authFailed),
    authFailed,
    status: statusVal !== null ? statusVal : -1,
    cur: curVal !== null ? curVal : -1,
    target: targetVal !== null ? targetVal : -1,
    text: String(lm.narrow_style_text || lm.narrowStyleText || ''),
  };
}

async function runSignTask(ctx, auth, sleepFn) {
  let indexRes;
  try {
    indexRes = await postPdd(ctx, auth, SIGN_INDEX_PATH, { access_from: 'home', isPostRisk: true });
  } catch (err) {
    return {
      ok: false,
      authFailed: false,
      status: 'error',
      text: `打卡请求失败(${sanitizeMessage(err instanceof Error ? err.message : String(err))})`,
      point: null,
      days: null,
    };
  }

  if (isAuthFail(indexRes.status, indexRes.json)) {
    return { ok: false, authFailed: true, status: 'auth_expired', text: '拼多多登录态已失效', point: null, days: null };
  }
  if (!indexRes.okHttp || !indexRes.json || indexRes.json.success === false) {
    const code = getRespCode(indexRes.json);
    const msg = sanitizeMessage(getRespMsg(indexRes.json) || `HTTP ${indexRes.status || '?'}`);
    const risk = isRiskFail(indexRes.json);
    return {
      ok: false,
      authFailed: false,
      status: risk ? 'risk' : 'error',
      text: `${risk ? '打卡被风控' : '打卡失败'}(${code !== null ? `${code}: ` : ''}${msg})`,
      point: null,
      days: null,
    };
  }

  const before = analyzeSignIndex(indexRes.json);
  if (before.state === 'signed') {
    const parts = ['今日已打卡'];
    if (before.point !== null) parts.push(`积分 ${before.point}`);
    if (before.days !== null) parts.push(`连续 ${before.days} 天`);
    return { ok: true, authFailed: false, status: 'already', alreadySignedIn: true, text: parts.join(' · '), point: before.point, days: before.days };
  }
  if (before.state === 'draw') {
    return { ok: true, authFailed: false, status: 'draw', alreadySignedIn: false, text: '今日抽奖日(已跳过)', point: before.point, days: before.days };
  }
  if (before.state !== 'can') {
    return {
      ok: false,
      authFailed: false,
      status: 'unknown',
      text: before.hasSignModule ? '今日暂不可打卡' : '页面未返回打卡模块',
      point: before.point,
      days: before.days,
    };
  }

  let signRes;
  try {
    signRes = await postPdd(ctx, auth, SIGN_MANUAL_PATH, { is_draw: false, isPostRisk: true });
  } catch (err) {
    return {
      ok: false,
      authFailed: false,
      status: 'error',
      text: `签到请求失败(${sanitizeMessage(err instanceof Error ? err.message : String(err))})`,
      point: before.point,
      days: before.days,
    };
  }

  if (isAuthFail(signRes.status, signRes.json)) {
    return { ok: false, authFailed: true, status: 'auth_expired', text: '拼多多登录态已失效', point: before.point, days: before.days };
  }
  if (!signRes.okHttp || !signRes.json || signRes.json.success === false) {
    const msg = sanitizeMessage(getRespMsg(signRes.json) || `HTTP ${signRes.status || '?'}`);
    if (/已打卡|已签到|已签|重复/.test(msg)) {
      return { ok: true, authFailed: false, status: 'already', alreadySignedIn: true, text: '今日已打卡', point: before.point, days: before.days };
    }
    const code = getRespCode(signRes.json);
    const risk = isRiskFail(signRes.json);
    return {
      ok: false,
      authFailed: false,
      status: risk ? 'risk' : 'error',
      text: `${risk ? '打卡被风控' : '打卡失败'}(${code !== null ? `${code}: ` : ''}${msg})`,
      point: before.point,
      days: before.days,
    };
  }

  const signResult = (signRes.json && signRes.json.result) || {};
  const toast = sanitizeMessage(signResult.toast || signRes.json.toast || '', '');

  await sleepFn(1000);
  let after = before;
  try {
    const again = await postPdd(ctx, auth, SIGN_INDEX_PATH, { access_from: 'home', isPostRisk: true });
    if (again.okHttp && again.json && again.json.success !== false && !isAuthFail(again.status, again.json)) {
      after = analyzeSignIndex(again.json);
    }
  } catch {
    // 复查失败不影响主结果
  }

  const parts = [toast || '打卡成功'];
  if (after.point !== null && before.point !== null && after.point !== before.point) {
    parts.push(`积分 +${after.point - before.point}(${after.point})`);
  } else if (after.point !== null) {
    parts.push(`积分 ${after.point}`);
  }
  if (after.days !== null) parts.push(`连续 ${after.days} 天`);
  return {
    ok: true,
    authFailed: false,
    status: 'success',
    alreadySignedIn: false,
    text: parts.join(' · '),
    point: after.point,
    days: after.days,
  };
}

async function runLightTask(ctx, auth, sleepFn) {
  let enc = auth.lightEncrypt || '';
  if (!enc && auth.bsPageUrl) {
    const fetched = await refreshLightEncrypt(ctx, auth);
    if (fetched) enc = fetched;
  }

  let idx;
  try {
    idx = await fetchLightIndex(ctx, auth, enc);
  } catch (err) {
    return {
      ok: false,
      authFailed: false,
      status: 'error',
      text: `消费券查询失败(${sanitizeMessage(err instanceof Error ? err.message : String(err))})`,
      lightStatus: -1,
      lightCur: null,
      lightTarget: null,
    };
  }

  if (idx.ok && (idx.status === 99 || idx.status === 28 || idx.status === -1) && auth.bsPageUrl) {
    const fresh = await refreshLightEncrypt(ctx, auth);
    if (fresh && fresh !== enc) {
      enc = fresh;
      try {
        idx = await fetchLightIndex(ctx, auth, enc);
      } catch (err) {
        return {
          ok: false,
          authFailed: false,
          status: 'error',
          text: `消费券查询失败(${sanitizeMessage(err instanceof Error ? err.message : String(err))})`,
          lightStatus: -1,
          lightCur: null,
          lightTarget: null,
        };
      }
    }
  }

  for (let attempt = 1; attempt <= 2; attempt++) {
    if (idx.ok && idx.status === 99 && enc) {
      await sleepFn(4000);
      try {
        idx = await fetchLightIndex(ctx, auth, enc);
      } catch (err) {
        return {
          ok: false,
          authFailed: false,
          status: 'error',
          text: `消费券查询失败(${sanitizeMessage(err instanceof Error ? err.message : String(err))})`,
          lightStatus: -1,
          lightCur: null,
          lightTarget: null,
        };
      }
    } else {
      break;
    }
  }

  if (idx.authFailed) {
    return { ok: false, authFailed: true, status: 'auth_expired', text: '拼多多登录态已失效', lightStatus: -1, lightCur: null, lightTarget: null };
  }
  if (!idx.ok) {
    const code = getRespCode(idx.json);
    const msg = sanitizeMessage(getRespMsg(idx.json) || `HTTP ${idx.res.status || '?'}`);
    return {
      ok: false,
      authFailed: false,
      status: 'error',
      text: `消费券查询失败(${code !== null ? `${code}: ` : ''}${msg})`,
      lightStatus: -1,
      lightCur: null,
      lightTarget: null,
    };
  }

  const prog = (idx.cur >= 0 && idx.target > 0) ? `${idx.cur}/${idx.target}` : '';
  const statsOut = {
    lightStatus: idx.status >= 0 ? idx.status : null,
    lightCur: idx.cur >= 0 ? idx.cur : null,
    lightTarget: idx.target > 0 ? idx.target : null,
  };

  if (idx.status === 22) {
    return { ok: true, authFailed: false, status: 'already', text: `消费券今日已点亮${prog ? `(${prog})` : ''}`, ...statsOut };
  }
  if (idx.status < 0) {
    return {
      ok: false,
      authFailed: false,
      status: 'unavailable',
      text: enc ? '消费券未返回点亮模块' : '消费券缺少入口参数',
      ...statsOut,
    };
  }
  if (idx.status === 99) {
    return {
      ok: false,
      authFailed: false,
      status: 'limit',
      text: enc ? '消费券设备限制(99)' : '消费券缺少入口参数',
      ...statsOut,
    };
  }
  if ((idx.status === 28 || idx.status === 29) && !enc) {
    return { ok: false, authFailed: false, status: 'missing_entry', text: '消费券缺少入口参数', ...statsOut };
  }
  if (idx.status !== 20 && idx.status !== 23) {
    const label = LIGHT_STATUS_TEXT[idx.status] || `状态${idx.status}`;
    const isMaxed = [24, 26, 27, 40, 41].includes(idx.status) && idx.target > 0 && idx.cur >= idx.target;
    return {
      ok: isMaxed,
      authFailed: false,
      status: isMaxed ? 'maxed' : 'skipped',
      text: `消费券${label}${prog ? `(${prog})` : ''}`,
      ...statsOut,
    };
  }
  if (idx.target > 0 && idx.cur >= idx.target) {
    return { ok: true, authFailed: false, status: 'maxed', text: `消费券已集满(${prog})`, ...statsOut };
  }

  let startRes;
  try {
    startRes = await postPdd(ctx, auth, LIGHT_START_PATH, buildLightPayload(auth));
  } catch (err) {
    return {
      ok: false,
      authFailed: false,
      status: 'error',
      text: `点亮开始失败(${sanitizeMessage(err instanceof Error ? err.message : String(err))})`,
      ...statsOut,
    };
  }
  if (isAuthFail(startRes.status, startRes.json)) {
    return { ok: false, authFailed: true, status: 'auth_expired', text: '拼多多登录态已失效', ...statsOut };
  }
  const startU = unwrapLight(startRes.json);
  const startStatus = toFiniteNumber(startU.data?.status) ?? -1;
  const startTaskId = startU.data?.taskId ?? startU.data?.task_id;
  const startDuration = toFiniteNumber(startU.data?.taskDuration ?? startU.data?.task_duration);
  const startMsg = sanitizeMessage(startU.data?.toast || startU.outer?.msg || getRespMsg(startRes.json) || `status=${startStatus}`, '');

  if (startStatus !== 0 || !startTaskId) {
    return {
      ok: false,
      authFailed: false,
      status: 'error',
      text: `点亮开始失败(${startMsg || `status=${startStatus}`})`,
      ...statsOut,
    };
  }

  let secs = startDuration !== null && startDuration > 0 ? Math.ceil(startDuration) : 0;
  if (secs > LIGHT_MAX_WAIT_SEC) secs = LIGHT_MAX_WAIT_SEC;
  if (secs > 0) {
    await sleepFn((secs + 1) * 1000);
  } else {
    await sleepFn(300);
  }

  let endData = null;
  let endStatus = -1;
  let endMsg = '';
  let endAuthFail = false;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const endRes = await postPdd(ctx, auth, LIGHT_END_PATH, buildLightPayload(auth, { task_id: String(startTaskId) }));
      if (isAuthFail(endRes.status, endRes.json)) {
        endAuthFail = true;
        break;
      }
      const endU = unwrapLight(endRes.json);
      endData = endU.data;
      endStatus = toFiniteNumber(endU.data?.status) ?? -1;
      endMsg = sanitizeMessage(endU.data?.toast || endU.outer?.msg || getRespMsg(endRes.json) || '', '');
      if (endStatus === 0) break;
    } catch (err) {
      endMsg = sanitizeMessage(err instanceof Error ? err.message : String(err));
    }
    if (attempt < 3) await sleepFn(2000);
  }

  if (endAuthFail) {
    return { ok: false, authFailed: true, status: 'auth_expired', text: '拼多多登录态已失效', ...statsOut };
  }

  await sleepFn(800);
  let after = null;
  try {
    after = await fetchLightIndex(ctx, auth, enc);
  } catch {
    // 复查失败不影响主结果
  }

  const finalStats = after && after.ok
    ? {
        lightStatus: after.status >= 0 ? after.status : statsOut.lightStatus,
        lightCur: after.cur >= 0 ? after.cur : statsOut.lightCur,
        lightTarget: after.target > 0 ? after.target : statsOut.lightTarget,
      }
    : statsOut;
  const afterProg = (finalStats.lightCur !== null && finalStats.lightTarget !== null)
    ? `${finalStats.lightCur}/${finalStats.lightTarget}`
    : '';

  if (endStatus === 0) {
    const allSuccess = Boolean(endData?.allSuccess === true || endData?.all_success === true);
    const tail = allSuccess || (finalStats.lightTarget !== null && finalStats.lightCur !== null && finalStats.lightCur >= finalStats.lightTarget)
      ? '·可兑换'
      : '';
    return {
      ok: true,
      authFailed: false,
      status: 'success',
      text: `消费券点亮成功${afterProg ? `(${afterProg})` : ''}${tail}`,
      ...finalStats,
    };
  }
  return {
    ok: false,
    authFailed: false,
    status: 'error',
    text: `消费券点亮失败(${endMsg || `status=${endStatus}`})`,
    ...finalStats,
  };
}

function formatStatsSummary(stats) {
  if (!stats || typeof stats !== 'object') return '暂无积分统计';
  const parts = [];
  const point = toFiniteNumber(stats.point);
  const days = toFiniteNumber(stats.days);
  const cur = toFiniteNumber(stats.lightCur);
  const target = toFiniteNumber(stats.lightTarget);
  if (point !== null) parts.push(`${point}积分`);
  if (days !== null) parts.push(`连续${days}天`);
  if (cur !== null && target !== null && target > 0) parts.push(`点亮${cur}/${target}`);
  return parts.length > 0 ? parts.join(' · ') : '暂无积分统计';
}

async function recordAndNotify(ctx, record, { manual, notifyTitle }) {
  await writeJSON(ctx, KEYS.lastResult, record);
  if (record?.ok === true) {
    await writeJSON(ctx, KEYS.lastSuccess, record);
    await pushRemoteCache(ctx, record, await readJSON(ctx, KEYS.lastStats, null));
  }
  if (manual || settingEnabled(ctx, SETTINGS.checkinNotify)) {
    safeNotify(ctx, {
      title: notifyTitle || '拼多多每日签到',
      body: record.message,
      sound: record.ok === false,
      duration: record.ok === false ? 8 : 5,
    });
  }
  return record;
}

/**
 * 执行拼多多每日签到：百亿补贴会员打卡 + 消费券点亮。
 */
export async function checkin(ctx, options = {}) {
  const { manual = false, nowMs = Date.now(), sleepFn = sleepMs } = options;
  if (!manual && !settingEnabled(ctx, SETTINGS.checkinEnabled)) {
    return { skipped: true, reason: 'disabled' };
  }

  const signEnabled = settingEnabled(ctx, SETTINGS.signEnabled, true);
  const lightEnabled = settingEnabled(ctx, SETTINGS.lightEnabled, true);
  if (!signEnabled && !lightEnabled) {
    return { skipped: true, reason: 'all_tasks_disabled' };
  }

  const dateStr = formatUtc8(nowMs).slice(0, 10);
  const atIso = new Date(nowMs).toISOString();

  let auth = await buildEffectiveAuth(ctx);
  if (!auth.isComplete && getSyncConfig(ctx)) {
    const pulled = await pullRemoteCache(ctx, nowMs);
    if (pulled.updatedLocal) auth = await buildEffectiveAuth(ctx);
  }
  if (!auth.isComplete) {
    return recordAndNotify(
      ctx,
      {
        at: atIso,
        date: dateStr,
        ok: false,
        status: 'missing_auth',
        message: '未捕获到完整拼多多登录态（PDDAccessToken/pdd_user_id），请开启 MITM 后打开拼多多百亿补贴会员打卡页',
      },
      { manual, notifyTitle: '拼多多每日签到 · 缺少登录态' },
    );
  }

  if (!ctx?.http || typeof ctx.http.post !== 'function') {
    throw new Error('缺少 ctx.http.post 运行环境');
  }

  const prevStats = await readJSON(ctx, KEYS.lastStats, {}) || {};
  const nextStats = { ...prevStats };
  let authFailed = false;
  let signRes = null;
  let lightRes = null;
  const parts = [];

  if (signEnabled) {
    signRes = await runSignTask(ctx, auth, sleepFn);
    if (signRes.text) parts.push(signRes.text);
    if (signRes.point !== null) nextStats.point = signRes.point;
    if (signRes.days !== null) nextStats.days = signRes.days;
    if (signRes.authFailed) authFailed = true;
  }

  if (!authFailed && lightEnabled) {
    lightRes = await runLightTask(ctx, auth, sleepFn);
    if (lightRes.text) parts.push(lightRes.text);
    if (lightRes.lightStatus !== null) {
      nextStats.lightStatus = lightRes.lightStatus;
      nextStats.lightStatusText = LIGHT_STATUS_TEXT[lightRes.lightStatus] || '';
    }
    if (lightRes.lightCur !== null) nextStats.lightCur = lightRes.lightCur;
    if (lightRes.lightTarget !== null) nextStats.lightTarget = lightRes.lightTarget;
    if (lightRes.authFailed) authFailed = true;
  }

  const cleanStats = sanitizeSyncStats(nextStats);
  if (cleanStats) {
    await writeJSON(ctx, KEYS.lastStats, cleanStats);
  }

  const primaryOk = signEnabled ? Boolean(signRes?.ok) : Boolean(lightRes?.ok);
  const ok = !authFailed && primaryOk;
  let overallStatus = 'error';
  if (authFailed) {
    overallStatus = 'auth_expired';
  } else if (ok) {
    const primary = signEnabled ? signRes : lightRes;
    overallStatus = primary?.status || 'success';
  } else if (signRes?.status === 'risk') {
    overallStatus = 'risk';
  }

  const message = ok
    ? parts.join('｜')
    : (authFailed ? '拼多多登录态已失效，请重新打开百亿补贴会员打卡页刷新 CK' : `签到失败：${parts.join('｜')}`);

  return recordAndNotify(
    ctx,
    {
      at: atIso,
      date: dateStr,
      ok,
      status: overallStatus,
      alreadySignedIn: overallStatus === 'already',
      signStatus: signRes?.status || 'disabled',
      lightStatus: lightRes?.status || 'disabled',
      point: cleanStats?.point ?? null,
      days: cleanStats?.days ?? null,
      lightCur: cleanStats?.lightCur ?? null,
      lightTarget: cleanStats?.lightTarget ?? null,
      message,
    },
    {
      manual,
      notifyTitle: ok ? '拼多多每日签到' : (authFailed ? '拼多多每日签到 · 登录态已失效' : '拼多多每日签到失败'),
    },
  );
}

async function getStatusSnapshot(ctx, nowMs = Date.now(), overrideResult = null) {
  let auth = await buildEffectiveAuth(ctx);
  let storedSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
  let lastResult = overrideResult || (await readJSON(ctx, KEYS.lastResult, null));
  let stats = await readJSON(ctx, KEYS.lastStats, {});
  const dailyPlan = await readJSON(ctx, KEYS.dailyPlan, null);
  const randomEnabled = settingEnabled(ctx, SETTINGS.randomSchedule, true);
  const randomWindow = parseRandomWindow(getEnvString(ctx, SETTINGS.randomWindow)).key;

  const effectiveLastSuccessArg = overrideResult?.ok === true ? overrideResult : storedSuccess;
  let validity = inspectDailyCacheValidity(effectiveLastSuccessArg, lastResult, nowMs);
  if (!overrideResult && (!validity.isValid || !auth.isComplete)) {
    const remote = await pullRemoteCache(ctx, nowMs);
    if (remote.updatedLocal) {
      auth = await buildEffectiveAuth(ctx);
      storedSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
      lastResult = await readJSON(ctx, KEYS.lastResult, null);
      stats = await readJSON(ctx, KEYS.lastStats, {});
      validity = inspectDailyCacheValidity(storedSuccess, lastResult, nowMs);
    }
  } else if (!overrideResult && validity.isValid) {
    await backfillRemoteIfNeeded(ctx, validity.lastSuccess, nowMs);
  }

  const {
    todayDate,
    checkedInToday,
    isExpired,
    todayFailed,
    refetchFailed,
    validityStatus,
    validityLabel,
    refetchHint,
    expiresAt: cacheExpiresAt,
    lastSuccess,
    successAtMs,
    successDate,
    lastAtMs,
    lastDate,
  } = validity;
  const plannedTime = !checkedInToday && randomEnabled && dailyPlan?.date === todayDate && dailyPlan?.targetTime
    ? dailyPlan.targetTime
    : null;

  let badgeLabel = '待签到';
  let badgeTone = 'warn';
  if (checkedInToday) {
    badgeLabel = '今日已签';
    badgeTone = 'ok';
  } else if (refetchFailed) {
    if (lastResult?.status === 'auth_expired') badgeLabel = '已过期·失效';
    else if (lastResult?.status === 'missing_auth') badgeLabel = '未登录';
    else badgeLabel = '已过期·失败';
    badgeTone = 'error';
  } else if (todayFailed) {
    if (lastResult?.status === 'auth_expired') badgeLabel = '登录失效';
    else if (lastResult?.status === 'missing_auth') badgeLabel = '未登录';
    else if (lastResult?.status === 'risk') badgeLabel = '风控拦截';
    else badgeLabel = '签到异常';
    badgeTone = 'error';
  } else if (!auth.isComplete) {
    badgeLabel = '未登录';
    badgeTone = 'error';
  } else if (isExpired) {
    badgeLabel = '待签到';
    badgeTone = 'warn';
  }

  const authUpdatedAtRaw = await storageGet(ctx, KEYS.authUpdatedAt, '');
  const authUpdatedAtMs = authUpdatedAtRaw ? Date.parse(authUpdatedAtRaw) : NaN;
  const authFailLooksExpired = Boolean(
    lastResult &&
    lastResult.ok === false &&
    (
      lastResult.status === 'auth_expired' ||
      lastResult.status === 'expired' ||
      /登录.*过期|登录.*失效|Cookie.*失效|请重新.*登录|令牌.*过期/i.test(String(lastResult.message || ''))
    )
  );
  const latestGoodAuthMs = Math.max(
    Number.isFinite(successAtMs) ? successAtMs : 0,
    Number.isFinite(authUpdatedAtMs) ? authUpdatedAtMs : 0,
  );
  const authExpired = Boolean(
    (auth.isComplete || auth.hasPartialAuth) &&
    authFailLooksExpired &&
    (!Number.isFinite(lastAtMs) || latestGoodAuthMs === 0 || lastAtMs >= latestGoodAuthMs)
  );
  if (authExpired && !checkedInToday) {
    badgeLabel = '登录失效';
    badgeTone = 'error';
  }

  const authStatus = authExpired
    ? '已失效（请重新捕获登录态）'
    : auth.isComplete
      ? `完整（含登录凭证${auth.hasLightEntry ? ' · 已抓点亮入口' : ' · 未抓点亮入口'}）`
      : auth.hasPartialAuth
        ? '不完整（缺少登录凭证字段）'
        : '未捕获';

  const authShortStatus = authExpired
    ? '已失效'
    : auth.isComplete
      ? (auth.hasLightEntry ? '完整+点亮' : '完整')
      : auth.hasPartialAuth
        ? '部分捕获'
        : '未捕获';

  const authTone = authExpired ? 'error' : auth.isComplete ? 'ok' : auth.hasPartialAuth ? 'warn' : 'error';

  const lastTimeShort = Number.isFinite(lastAtMs)
    ? (lastDate === todayDate ? formatUtc8(lastAtMs).slice(11) : formatUtc8(lastAtMs).slice(5))
    : '--';

  const lastSuccessTimeShort = Number.isFinite(successAtMs)
    ? (successDate === todayDate ? formatUtc8(successAtMs).slice(11) : formatUtc8(successAtMs).slice(5))
    : '--';

  const lastSuccessSummary = lastSuccess?.message
    ? `${lastSuccess.message} (${formatUtc8(successAtMs)})`
    : '暂无成功记录';

  const todayStatusText = checkedInToday
    ? (lastSuccess?.message || '今日已打卡')
    : refetchFailed
      ? `数据已过期 · 重新抓取失败（${lastResult?.message || '请求异常'}）`
      : todayFailed
        ? (lastResult?.message || '今日签到异常')
        : isExpired
          ? (plannedTime ? `今日计划 ${plannedTime} 签到（昨日数据）` : '今日待签到（展示昨日数据）')
          : plannedTime
            ? `今日计划 ${plannedTime} 签到`
            : '今日尚未签到';

  const lastSummary = refetchFailed
    ? `上次成功：${lastSuccessSummary}｜本次失败：${lastResult.message}`
    : lastResult?.message
      ? `${lastResult.message} (${formatUtc8(lastAtMs || nowMs)})`
      : '暂无签到记录';

  const statsSummary = formatStatsSummary(stats);

  return {
    hasToken: auth.hasToken,
    hasUid: auth.hasUid,
    hasLightEntry: auth.hasLightEntry,
    isComplete: auth.isComplete,
    cookieCount: auth.cookieCount,
    checkedInToday,
    todayFailed,
    isExpired,
    refetchFailed,
    validityStatus,
    validityLabel,
    refetchHint,
    expiresAt: cacheExpiresAt,
    lastSuccess: lastSuccess || null,
    lastSuccessAt: lastSuccess?.at || null,
    lastSuccessTimeShort,
    lastSuccessSummary,
    badgeLabel,
    badgeTone,
    authStatus,
    authShortStatus,
    authTone,
    authExpired,
    statsSummary,
    point: toFiniteNumber(stats?.point),
    days: toFiniteNumber(stats?.days),
    lightCur: toFiniteNumber(stats?.lightCur),
    lightTarget: toFiniteNumber(stats?.lightTarget),
    lastResult: lastResult || null,
    lastTimeShort,
    todayStatusText,
    lastSummary,
    plannedTime,
    randomScheduleEnabled: randomEnabled,
    randomWindow,
    syncConfigured: Boolean(getSyncConfig(ctx)),
    syncStatus: getSyncConfig(ctx) ? (await storageGet(ctx, KEYS.syncStatus, '') || 'ready') : 'disabled',
  };
}

function renderHtmlPage(title, statusData, actionResult = null) {
  let banner = '';
  if (actionResult) {
    if (actionResult.reusedCache) {
      banner = `<div class="banner ok">${escapeHtml(actionResult.bannerMessage || `今日数据仍在有效期内（复用缓存，未重复抓取）：${actionResult.message}`)}</div>`;
    } else if (actionResult.ok) {
      banner = `<div class="banner ok">${escapeHtml(actionResult.message)}</div>`;
    } else if (statusData.refetchFailed) {
      banner = `<div class="banner error">重新抓取失败：${escapeHtml(actionResult.message)}（已保留上次成功数据，数据仍已过期）</div>`;
    } else {
      banner = `<div class="banner error">${escapeHtml(actionResult.message)}</div>`;
    }
  } else if (statusData.authExpired) {
    banner = '<div class="banner error">登录态已失效，请重新抓取或登录。</div>';
  } else if (statusData.refetchFailed) {
    banner = `<div class="banner error">数据已过期 · 最近一次重新抓取失败（${escapeHtml(statusData.lastResult?.message || '未知错误')}），当前保留上次成功数据，请重新抓取。</div>`;
  } else if (statusData.isExpired) {
    banner = `<div class="banner warn">跨日待签：当前展示的是 ${escapeHtml(statusData.lastSuccess?.date || '')} 的昨日数据，今日尚未签到，等待自动签到或点击「立即签到」更新。</div>`;
  }
  const toneClass = statusData.authTone;
  const planText = !statusData.randomScheduleEnabled
    ? '固定 Cron 定时'
    : statusData.checkedInToday
      ? '今日已完成'
      : statusData.plannedTime
        ? `${statusData.plannedTime}（随机窗口 ${statusData.randomWindow}）`
        : `随机窗口 ${statusData.randomWindow}（待生成）`;
  const primaryAction = statusData.refetchFailed
    ? `<a class="btn" href="${VIRTUAL_CHECKIN_URL}">重新抓取（立即签到）</a>`
    : statusData.isExpired
      ? `<a class="btn" href="${VIRTUAL_CHECKIN_URL}">立即签到（更新今日数据）</a>`
      : statusData.checkedInToday
        ? `<a class="btn" href="${VIRTUAL_CHECKIN_URL}">立即签到（复用缓存）</a><a class="btn sec" href="${VIRTUAL_CHECKIN_URL}?force=1">强制重新抓取</a>`
        : `<a class="btn" href="${VIRTUAL_CHECKIN_URL}">立即签到</a>`;
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: light dark; --bg:#f6f7fb; --card:#ffffff; --fg:#111827; --muted:#6b7280; --bd:#e5e7eb; --accent:#e02e24; }
  @media (prefers-color-scheme: dark) { :root { --bg:#111318; --card:#1b1f27; --fg:#f3f4f6; --muted:#9ca3af; --bd:#2b313d; --accent:#f87171; } }
  body { margin:0; padding:20px 16px; font-family:-apple-system,BlinkMacSystemFont,sans-serif; background:var(--bg); color:var(--fg); }
  .wrap { max-width:480px; margin:0 auto; }
  .card { background:var(--card); border:1px solid var(--bd); border-radius:14px; padding:18px; }
  h1 { font-size:18px; margin:0 0 12px; }
  .banner { padding:10px 12px; border-radius:10px; font-size:14px; font-weight:600; margin-bottom:14px; }
  .banner.ok, .ok { color:#15803d; }
  .banner.ok { background:rgba(21,128,61,.12); }
  .warn { color:#b45309; }
  .banner.warn { background:rgba(180,83,9,.12); }
  .banner.error, .error { color:#b91c1c; }
  .banner.error { background:rgba(185,28,28,.12); }
  .row { display:flex; justify-content:space-between; gap:12px; padding:8px 0; border-bottom:1px solid var(--bd); font-size:14px; }
  .row:last-of-type { border-bottom:none; }
  .k { color:var(--muted); flex-shrink:0; }
  .v { text-align:right; font-weight:500; word-break:break-word; }
  .actions { display:flex; gap:10px; flex-wrap:wrap; margin-top:16px; }
  a.btn { flex:1; min-width:110px; text-align:center; padding:10px 12px; border-radius:10px; text-decoration:none; font-size:14px; font-weight:600; background:var(--accent); color:#fff; }
  a.btn.sec { background:transparent; color:var(--fg); border:1px solid var(--bd); }
</style>
</head>
<body>
<div class="wrap">
  <div class="card">
    <h1>${escapeHtml(title)}</h1>
    ${banner}
    <div class="row"><span class="k">签到状态</span><span class="v ${escapeHtml(statusData.badgeTone)}">${escapeHtml(statusData.validityLabel)}</span></div>
    <div class="row"><span class="k">数据日期</span><span class="v">${escapeHtml(formatUtc8Seconds(statusData.lastSuccess?.at ? Date.parse(statusData.lastSuccess.at) : NaN) || statusData.lastSuccess?.date || '暂无')}</span></div>
    <div class="row"><span class="k">登录态</span><span class="v ${escapeHtml(toneClass)}">${escapeHtml(statusData.authStatus)}</span></div>
    <div class="row"><span class="k">积分进度</span><span class="v">${escapeHtml(statusData.statsSummary)}</span></div>
    <div class="row"><span class="k">签到计划</span><span class="v">${escapeHtml(planText)}</span></div>
    <div class="row"><span class="k">上次成功</span><span class="v">${escapeHtml(statusData.lastSuccessSummary)}</span></div>
    <div class="row"><span class="k">最近结果</span><span class="v">${escapeHtml(statusData.lastSummary)}</span></div>
    <div class="actions">
      ${primaryAction}
      <a class="btn sec" href="${VIRTUAL_STATUS_URL}">刷新状态</a>
    </div>
  </div>
</div>
</body>
</html>`;
}

function wantsJsonResponse(ctx) {
  const url = String(ctx?.request?.url || '');
  if (/[?&]format=json(?:&|$)/i.test(url)) return true;
  const accept = firstHeader(ctx?.request?.headers, 'accept');
  return /application\/json/i.test(accept) && !/text\/html/i.test(accept);
}

function sendSyntheticResponse(ctx, { status = 200, headers = {}, body = '' }) {
  const payload = { status, headers, body };
  if (ctx && typeof ctx.respond === 'function') {
    return ctx.respond(payload);
  }
  return { response: payload };
}

const WIDGET_TONES = {
  ok: {
    bg: { light: '#E7F6EC', dark: '#163522' },
    fg: { light: '#15803D', dark: '#4ADE80' },
  },
  warn: {
    bg: { light: '#FEF3C7', dark: '#3D2B10' },
    fg: { light: '#B45309', dark: '#FBBF24' },
  },
  error: {
    bg: { light: '#FEE2E2', dark: '#451A1A' },
    fg: { light: '#B91C1C', dark: '#F87171' },
  },
};

function makeWidgetText(text, font, textColor, extra = {}) {
  return {
    type: 'text',
    text: String(text),
    font,
    textColor,
    maxLines: 1,
    minScale: 0.72,
    ...extra,
  };
}

function makeWidgetRow(label, value, valueColor, valueFont = { size: 12, weight: 'medium' }) {
  return {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    gap: 8,
    children: [
      makeWidgetText(label, { size: 12 }, { light: '#6B7280', dark: '#9CA3AF' }),
      { type: 'spacer' },
      makeWidgetText(value, valueFont, valueColor, { textAlign: 'right' }),
    ],
  };
}

function computeWidgetRefreshAfter(nowMs, snap) {
  const dayStartMs = getUtc8DayStartMs(nowMs);
  if (snap.checkedInToday) {
    return new Date(dayStartMs + 24 * 3600 * 1000 + 5 * 60 * 1000).toISOString();
  }
  const win = parseRandomWindow(snap.randomWindow);
  const windowStartMs = dayStartMs + win.startHour * 3600 * 1000;
  const windowEndMs = dayStartMs + win.endHour * 3600 * 1000;
  if (snap.randomScheduleEnabled && nowMs < windowStartMs) {
    return new Date(windowStartMs + 5 * 60 * 1000).toISOString();
  }
  if (nowMs >= windowStartMs && nowMs < windowEndMs) {
    return new Date(nowMs + 10 * 60 * 1000).toISOString();
  }
  return new Date(nowMs + 30 * 60 * 1000).toISOString();
}

export async function buildStatusWidget(ctx, nowMs = Date.now(), overrideResult = null) {
  const family = ctx?.widgetFamily || 'systemMedium';
  const snap = await getStatusSnapshot(ctx, nowMs, overrideResult);
  const badgeTone = WIDGET_TONES[snap.badgeTone] || WIDGET_TONES.warn;
  const authTone = WIDGET_TONES[snap.authTone] || WIDGET_TONES.error;
  const refreshAfter = computeWidgetRefreshAfter(nowMs, snap);
  const primaryFg = { light: '#111827', dark: '#F3F4F6' };
  const secondaryFg = { light: '#6B7280', dark: '#9CA3AF' };
  const mutedFg = { light: '#9CA3AF', dark: '#6B7280' };
  const accentFg = { light: '#E02E24', dark: '#F87171' };

  if (family === 'accessoryInline') {
    return {
      type: 'widget',
      refreshAfter,
      children: [
        makeWidgetText(`拼多多 · ${snap.badgeLabel}`, { size: 'caption1', weight: 'medium' }, primaryFg),
      ],
    };
  }

  if (family === 'accessoryCircular') {
    return {
      type: 'widget',
      refreshAfter,
      padding: 4,
      children: [
        {
          type: 'stack',
          direction: 'column',
          alignItems: 'center',
          gap: 1,
          children: [
            makeWidgetText('拼多多', { size: 9.5, weight: 'bold' }, accentFg),
            makeWidgetText(snap.badgeLabel, { size: 9.5, weight: 'semibold' }, badgeTone.fg, { minScale: 0.6 }),
          ],
        },
      ],
    };
  }

  if (family === 'accessoryRectangular') {
    return {
      type: 'widget',
      refreshAfter,
      padding: 6,
      gap: 3,
      children: [
        {
          type: 'stack',
          direction: 'row',
          alignItems: 'center',
          gap: 4,
          children: [
            makeWidgetText('拼多多签到', { size: 11, weight: 'bold' }, primaryFg),
            { type: 'spacer' },
            makeWidgetText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg),
          ],
        },
        makeWidgetText(`状态：${snap.todayStatusText}`, { size: 10 }, primaryFg),
        makeWidgetText(`凭证：${snap.authShortStatus}`, { size: 10 }, secondaryFg),
      ],
    };
  }

  const isSmall = family === 'systemSmall';
  const isLarge = family === 'systemLarge' || family === 'systemExtraLarge';
  const cardBg = { light: '#FFFFFF', dark: '#1E2229' };
  const widgetBg = { light: '#F6F7FB', dark: '#14161A' };

  const header = {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    gap: isSmall ? 5 : 6,
    children: [
      {
        type: 'image',
        src: 'sf-symbol:bag.badge.plus',
        color: accentFg,
        width: isSmall ? 13 : (isLarge ? 16 : 14),
        height: isSmall ? 13 : (isLarge ? 16 : 14),
      },
      makeWidgetText(
        isSmall ? '拼多多签到' : '拼多多每日签到',
        { size: isSmall ? 12 : (isLarge ? 15 : 13.5), weight: 'bold' },
        primaryFg,
      ),
      { type: 'spacer' },
      {
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        padding: isLarge ? [3, 8, 3, 8] : [2, 6, 2, 6],
        borderRadius: 999,
        backgroundColor: badgeTone.bg,
        children: [
          makeWidgetText(snap.badgeLabel, { size: isLarge ? 11 : 10, weight: 'semibold' }, badgeTone.fg),
        ],
      },
    ],
  };

  let body;
  if (isSmall) {
    body = {
      type: 'stack',
      direction: 'column',
      gap: 6,
      padding: [8, 9, 8, 9],
      borderRadius: 10,
      backgroundColor: cardBg,
      children: [
        makeWidgetText(snap.todayStatusText, { size: 11.5, weight: 'semibold' }, badgeTone.fg, { maxLines: 2 }),
        makeWidgetText(`凭证：${snap.authShortStatus}`, { size: 10.5 }, authTone.fg),
        makeWidgetText(snap.statsSummary, { size: 9.5, family: 'Menlo' }, secondaryFg),
      ],
    };
  } else {
    const rows = [
      makeWidgetRow('今日状态', snap.todayStatusText, (snap.checkedInToday || snap.isExpired || snap.todayFailed) ? badgeTone.fg : primaryFg, { size: isLarge ? 13 : 12, weight: 'semibold' }),
      makeWidgetRow('登录凭证', snap.authShortStatus, authTone.fg, { size: isLarge ? 13 : 12, weight: 'semibold' }),
      makeWidgetRow('积分进度', snap.statsSummary, primaryFg, { size: isLarge ? 12.5 : 11.5, weight: 'medium', family: 'Menlo' }),
    ];
    if (isLarge) {
      rows.push(makeWidgetRow('最近执行', snap.lastSummary, secondaryFg, { size: 12, weight: 'regular' }));
    }
    body = {
      type: 'stack',
      direction: 'column',
      gap: isLarge ? 10 : 7,
      padding: isLarge ? [12, 14, 12, 14] : [8, 12, 8, 12],
      borderRadius: 12,
      backgroundColor: cardBg,
      children: rows,
    };
  }

  const syncBadge = snap.syncConfigured
    ? (snap.syncStatus === 'synced' ? 'Davflare 已同步' : snap.syncStatus === 'unauthorized' ? 'Davflare 未授权' : 'Davflare 同步')
    : '';
  const syncBadgeCompact = snap.syncConfigured
    ? (snap.syncStatus === 'synced' ? 'Davflare 已同步' : snap.syncStatus === 'unauthorized' ? 'Davflare 未授权' : 'Davflare')
    : '';
  const footerLeft = snap.isExpired
    ? (isSmall
      ? (snap.refetchFailed ? '已过期 · 抓取失败' : (syncBadgeCompact ? `昨日数据 · ${syncBadgeCompact}` : '昨日数据 · 待签'))
      : `${snap.refetchFailed ? '数据已过期 · 保留上次成功数据 · 请在状态页重抓' : '昨日数据 · 今日待签到'}${syncBadge ? ` · ${syncBadge}` : ''}`)
    : (isSmall
      ? (syncBadgeCompact || '随机窗口签到')
      : (syncBadge ? `每日自动签到 · ${syncBadge}` : '百亿补贴打卡 + 点亮 · 随机窗口签到'));
  const footerRight = snap.isExpired
    ? `上次 ${snap.lastSuccessTimeShort}`
    : (isSmall ? snap.lastTimeShort : `刷新 ${formatUtc8(nowMs).slice(11)}`);
  const footer = {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    children: [
      makeWidgetText(footerLeft, { size: isLarge ? 11 : 10 }, mutedFg),
      { type: 'spacer' },
      makeWidgetText(footerRight, { size: isLarge ? 11 : 10, family: 'Menlo' }, mutedFg, { textAlign: 'right' }),
    ],
  };

  return {
    type: 'widget',
    refreshAfter,
    padding: isSmall ? [10, 11, 10, 11] : (isLarge ? 14 : [10, 14, 10, 14]),
    gap: isSmall ? 5 : (isLarge ? 10 : 6),
    backgroundColor: widgetBg,
    children: [header, body, { type: 'spacer' }, footer],
  };
}

export default async function (ctx = {}) {
  const mode = ctx?.env?.MODE;
  if (mode === 'notification-test') {
    safeNotify(ctx, {
      title: '拼多多通知测试',
      body: 'Egern 通知脚本已成功运行。',
      sound: false,
      duration: 8,
    });
    return {
      type: 'widget',
      children: [
        {
          type: 'text',
          text: '通知测试已发送',
          font: { size: 'body', weight: 'semibold' },
          textColor: '#24352A',
        },
      ],
      backgroundColor: '#E8F3EC',
      padding: 16,
    };
  }

  if (mode === 'http-status') {
    const snap = await getStatusSnapshot(ctx);
    if (wantsJsonResponse(ctx)) {
      return sendSyntheticResponse(ctx, {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
        body: JSON.stringify({ ok: true, ...snap }),
      });
    }
    return sendSyntheticResponse(ctx, {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      body: renderHtmlPage('拼多多每日签到 · 状态', snap),
    });
  }

  if (mode === 'http-checkin') {
    const nowMs = Date.now();
    const force = /[?&]force=(?:1|true)(?:&|$)/i.test(String(ctx?.request?.url || ''));
    let storedSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
    let storedResult = await readJSON(ctx, KEYS.lastResult, null);
    let preValidity = inspectDailyCacheValidity(storedSuccess, storedResult, nowMs);
    let fromRemoteCache = false;
    if (!preValidity.isValid && !force) {
      const remote = await pullRemoteCache(ctx, nowMs);
      if (remote.updatedLocal) {
        storedSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
        storedResult = await readJSON(ctx, KEYS.lastResult, null);
        preValidity = inspectDailyCacheValidity(storedSuccess, storedResult, nowMs);
        if (preValidity.isValid) fromRemoteCache = true;
      }
    }
    let actionResult;
    if (preValidity.isValid && !force) {
      if (!fromRemoteCache) {
        await backfillRemoteIfNeeded(ctx, preValidity.lastSuccess, nowMs);
      }
      actionResult = {
        ...preValidity.lastSuccess,
        reusedCache: true,
        cached: true,
        fromRemoteCache,
        bannerMessage: fromRemoteCache
          ? `已从跨设备同步缓存复用今日数据（未重复抓取）：${preValidity.lastSuccess.message}`
          : `今日数据仍在有效期内，已复用缓存（未重复抓取）：${preValidity.lastSuccess.message}`,
      };
    } else {
      try {
        actionResult = await checkin(ctx, { manual: true, nowMs });
      } catch (error) {
        const message = sanitizeMessage(error instanceof Error ? error.message : String(error));
        actionResult = {
          at: new Date(nowMs).toISOString(),
          date: formatUtc8(nowMs).slice(0, 10),
          ok: false,
          status: 'error',
          message,
        };
        await writeJSON(ctx, KEYS.lastResult, actionResult);
        safeNotify(ctx, {
          title: '拼多多每日签到失败',
          body: message,
          sound: true,
          duration: 8,
        });
      }
    }
    const snap = await getStatusSnapshot(ctx, nowMs, actionResult);
    if (wantsJsonResponse(ctx)) {
      return sendSyntheticResponse(ctx, {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
        body: JSON.stringify({ ok: Boolean(actionResult.ok), result: actionResult, status: snap }),
      });
    }
    return sendSyntheticResponse(ctx, {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      body: renderHtmlPage('拼多多每日签到 · 结果', snap, actionResult),
    });
  }

  if (mode === 'status') {
    return buildStatusWidget(ctx);
  }

  try {
    switch (mode) {
      case 'capture-request':
        await captureRequest(ctx);
        return;
      case 'checkin-manual': {
        const res = await checkin(ctx, { manual: true });
        return buildStatusWidget(ctx, Date.now(), res);
      }
      case 'checkin':
      default:
        return await runScheduledCheckin(ctx);
    }
  } catch (error) {
    const message = sanitizeMessage(error instanceof Error ? error.message : String(error));
    const isCheckin = !mode || mode === 'checkin' || mode === 'checkin-manual';
    if (isCheckin) {
      const errRecord = {
        at: new Date().toISOString(),
        date: formatUtc8(Date.now()).slice(0, 10),
        ok: false,
        status: 'error',
        message,
      };
      await writeJSON(ctx, KEYS.lastResult, errRecord);
      if (mode === 'checkin-manual' || settingEnabled(ctx, SETTINGS.checkinNotify)) {
        safeNotify(ctx, {
          title: '拼多多每日签到失败',
          body: message,
          sound: true,
          duration: 8,
        });
      }
      if (mode === 'checkin-manual') {
        return buildStatusWidget(ctx, Date.now(), errRecord);
      }
    }
    throw error;
  }
}
