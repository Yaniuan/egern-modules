const API_BASE = 'https://webapi.qmai.cn/web';
const VIRTUAL_STATUS_URL = 'https://webapi.qmai.cn/__egern/status';
const VIRTUAL_CHECKIN_URL = 'https://webapi.qmai.cn/__egern/checkin';

const DEFAULT_APPID = 'wx6970ed1a10abf76e';
const DEFAULT_STORE_ID = '32090';
const DEFAULT_ACTIVITY_ID = '1211599998900015105';
const DEFAULT_SHOP_ID = '292098';
const DEFAULT_LONGITUDE = 116.03198459201388;
const DEFAULT_LATITUDE = 33.200481228298614;
const DEFAULT_USER_AGENT = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x1800512c) NetType/WIFI Language/zh_CN';

const HTTP_TIMEOUT_MS = 20000;
const DEFAULT_RANDOM_WINDOW = '08-11';
const MAX_JITTER_SEC = 14;
const RETRY_DELAY_MS = 1200;

const SETTINGS = {
  captureEnabled: 'LNJ_CAPTURE',
  captureNotify: 'LNJ_CAPTURE_NOTIFY',
  checkinEnabled: 'LNJ_CHECKIN_ENABLED',
  checkinNotify: 'LNJ_CHECKIN_NOTIFY',
  checkGoods: 'LNJ_CHECK_GOODS',
  randomSchedule: 'LNJ_RANDOM_SCHEDULE',
  randomWindow: 'LNJ_RANDOM_WINDOW',
  tokenEnv: 'LNJ_TOKEN',
  storeIdEnv: 'LNJ_STORE_ID',
  activityIdEnv: 'LNJ_ACTIVITY_ID',
  policy: 'LNJ_POLICY',
  syncCode: 'LNJ_SYNC_CODE',
  syncUrl: 'LNJ_SYNC_URL',
};

const SYNC_MODULE_ID = 'laoniangjiu-checkin';
const DEFAULT_SYNC_URL = 'https://davflare.anixuan.org';
const SYNC_SCHEMA_VERSION = 1;
const SYNC_HTTP_TIMEOUT_MS = 8000;

const KEYS = {
  auth: 'laoniangjiu.auth',
  authUpdatedAt: 'laoniangjiu.auth_updated_at',
  lastResult: 'laoniangjiu.last_result',
  lastSuccess: 'laoniangjiu.last_success',
  lastStats: 'laoniangjiu.last_stats',
  dailyPlan: 'laoniangjiu.daily_plan',
  captureNoticeState: 'laoniangjiu.capture_notice_state',
  syncStatus: 'laoniangjiu.sync_status',
  lastSyncedSig: 'laoniangjiu.last_synced_sig',
};

const CAPTURE_REQUEST_RE = /^https?:\/\/(?:webapi|qmwebapi)\.qmai\.cn\/web\//i;
const CAPTURE_LOGIN_RE = /^https?:\/\/(?:webapi|qmwebapi)\.qmai\.cn\/web\/account-center\/oauth\/mini-app-login(?:[/?#]|$)/i;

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
    if (typeof ctx.storage.setJSON === 'function') {
      await Promise.resolve(ctx.storage.setJSON(key, value));
      return;
    }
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

function fmtNum(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return String(n ?? '');
  return String(Math.round(v * 100) / 100);
}

function parseJsonSafe(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

async function readBodyTextSafe(msg) {
  if (!msg) return '';
  if (typeof msg.text === 'function') {
    try { return await msg.text(); } catch { /* fall through */ }
  }
  if (typeof msg.json === 'function') {
    try {
      const p = await msg.json();
      return p == null ? '' : JSON.stringify(p);
    } catch { return ''; }
  }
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
  return (String(raw ?? '').trim() || fallback)
    .replace(/(Qm-User-Token|LNJ_TOKEN|access_token|token)\s*[=:]\s*[^;\s,&"']+/gi, '$1=***')
    .slice(0, 240);
}

function redactSyncSecret(text, secret) {
  const out = String(text ?? '');
  return (!secret || !out.includes(secret)) ? out : out.split(secret).join('***');
}

function redactTokenValue(text, token) {
  const out = String(text ?? '');
  return (!token || token.length < 4 || !out.includes(token)) ? out : out.split(token).join('***');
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

export function isQmaiOk(json) {
  return Boolean(json && json.status === true && Number(json.code) === 0);
}

export function isQmaiAuthError(json, httpStatus = 200) {
  const hs = Number(httpStatus);
  if (hs === 401 || hs === 403) return true;
  const code = Number(json?.code);
  const msg = String(json?.message || json?.msg || '');
  return code === 9001 || code === 401 || /登录超时|登录失效|登录过期|重新登录|未登录|未授权|token/i.test(msg);
}

function extractRefererAppid(headers) {
  const ref = firstHeader(headers, 'referer');
  const m = String(ref).match(/servicewechat\.com\/(wx[0-9a-f]+)\//i);
  return m ? m[1] : '';
}

export function getRedeemableGoods(goods, points) {
  return (Array.isArray(goods) ? goods : []).filter((g) => {
    if (!g || g.pointsPrice === null || g.pointsPrice === undefined) return false;
    const price = Number(g.pointsPrice);
    if (!Number.isFinite(price)) return false;
    if (points !== null && points !== undefined && price > Number(points) + 1e-9) return false;
    if (g.remainStocks !== null && g.remainStocks !== undefined && Number(g.remainStocks) <= 0) return false;
    if (g.timeCycleExtraVo && g.timeCycleExtraVo.saleIng === false) return false;
    return true;
  }).sort((a, b) => Number(a.pointsPrice) - Number(b.pointsPrice));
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
  for (const k of ['signDays', 'points', 'gain', 'redeemableCount']) {
    const n = toFiniteNumber(stats[k]);
    if (n !== null) clean[k] = n;
  }
  if (typeof stats.shopId === 'string' && /^\d+$/.test(stats.shopId)) clean.shopId = stats.shopId;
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

async function readStoredAuth(ctx) {
  const raw = await readJSON(ctx, KEYS.auth, {});
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    token: typeof obj.token === 'string' ? obj.token.trim() : '',
    storeId: typeof obj.storeId === 'string' && obj.storeId.trim() ? obj.storeId.trim() : '',
    shopId: typeof obj.shopId === 'string' && obj.shopId.trim() ? obj.shopId.trim() : '',
    appid: typeof obj.appid === 'string' && obj.appid.trim() ? obj.appid.trim() : DEFAULT_APPID,
    activityId: typeof obj.activityId === 'string' && obj.activityId.trim() ? obj.activityId.trim() : '',
  };
}

async function buildEffectiveAuth(ctx) {
  const stored = await readStoredAuth(ctx);
  const envToken = getEnvString(ctx, SETTINGS.tokenEnv);
  const envStoreId = getEnvString(ctx, SETTINGS.storeIdEnv);
  const envActivityId = getEnvString(ctx, SETTINGS.activityIdEnv);
  const token = envToken || stored.token;
  const storeId = stored.storeId || envStoreId || DEFAULT_STORE_ID;
  const activityId = envActivityId || stored.activityId || DEFAULT_ACTIVITY_ID;
  const shopId = stored.shopId || DEFAULT_SHOP_ID;
  const appid = stored.appid || DEFAULT_APPID;
  return {
    token,
    storeId,
    activityId,
    shopId,
    appid,
    source: envToken ? 'env' : (stored.token ? 'captured' : 'none'),
    isComplete: Boolean(token),
  };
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
    if (!isHttpSuccess(resp)) {
      return { used: false, updatedLocal: false, unauthorized: false, reason: status === 404 ? 'not_found' : `http_${status || 'error'}` };
    }
    const parsed = parseJsonSafe(await readBodyTextSafe(resp));
    const payload = (parsed?.ok === true && parsed?.data && typeof parsed.data === 'object') ? parsed.data : parsed;
    if (!payload || payload.version !== SYNC_SCHEMA_VERSION) {
      return { used: false, updatedLocal: false, unauthorized: false, reason: 'invalid_snapshot' };
    }
    const lastSuccess = sanitizeSyncSuccessRecord(payload.lastSuccess, config.code);
    const lastStats = sanitizeSyncStats(payload.lastStats);
    const remoteAuth = payload.auth && typeof payload.auth === 'object' && !Array.isArray(payload.auth) ? payload.auth : null;
    const authUpdatedAt = Number.isFinite(parseTimestampMs(payload.authUpdatedAt))
      ? new Date(parseTimestampMs(payload.authUpdatedAt)).toISOString()
      : (payload.updatedAt || new Date(nowMs).toISOString());
    if (!lastSuccess && !remoteAuth?.token) {
      return { used: false, updatedLocal: false, unauthorized: false, reason: 'invalid_snapshot' };
    }
    let updatedLocal = false;
    let validToday = false;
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
    if (remoteAuth && typeof remoteAuth.token === 'string' && remoteAuth.token.trim()) {
      const localAuth = await readStoredAuth(ctx);
      if (!localAuth.token || parseTimestampMs(authUpdatedAt) > parseTimestampMs(await storageGet(ctx, KEYS.authUpdatedAt, ''))) {
        await writeJSON(ctx, KEYS.auth, {
          ...localAuth,
          token: remoteAuth.token.trim(),
          ...(typeof remoteAuth.storeId === 'string' && /^\d+$/.test(remoteAuth.storeId.trim()) ? { storeId: remoteAuth.storeId.trim() } : {}),
          ...(typeof remoteAuth.shopId === 'string' && /^\d+$/.test(remoteAuth.shopId.trim()) ? { shopId: remoteAuth.shopId.trim() } : {}),
          appid: DEFAULT_APPID,
        });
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
  } catch {
    return { used: false, updatedLocal: false, unauthorized: false, reason: 'network_error' };
  }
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
  const storedAuth = await readStoredAuth(ctx);
  const hasAuth = Boolean(storedAuth.token);
  const authUpdatedAt = await storageGet(ctx, KEYS.authUpdatedAt, '');
  if (!cleanSuccess && !hasAuth) return { uploaded: false, reason: 'empty_payload' };
  const authPayload = hasAuth
    ? { token: storedAuth.token, ...(storedAuth.storeId ? { storeId: storedAuth.storeId } : {}), ...(storedAuth.shopId ? { shopId: storedAuth.shopId } : {}), appid: storedAuth.appid || DEFAULT_APPID }
    : null;
  const payload = {
    meta: {
      date: cleanSuccess?.date || null,
      summary: cleanSuccess?.message || (hasAuth ? '已同步登录态' : null),
      checkedIn: Boolean(cleanSuccess),
      hasAuth,
    },
    data: {
      version: SYNC_SCHEMA_VERSION,
      updatedAt: new Date(nowMs).toISOString(),
      date: cleanSuccess?.date || null,
      lastSuccess: cleanSuccess,
      lastStats: cleanStats,
      auth: authPayload,
      authUpdatedAt: hasAuth ? (authUpdatedAt || new Date(nowMs).toISOString()) : null,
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
  const validityLabel = validityStatus === 'valid'
    ? '有效（今日已签）'
    : validityStatus === 'expired_refetch_failed'
      ? '数据已过期 · 重新抓取失败（保留上次成功数据）'
      : validityStatus === 'expired'
        ? '数据已过期 · 待重新抓取'
        : '暂无有效数据 · 待抓取';
  const expiresAt = isValid ? new Date(dayStartMs + 86400000).toISOString() : null;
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
    expiresAt,
    lastSuccess: effectiveSuccess,
    successAtMs,
    successDate,
    lastAtMs,
    lastDate,
  };
}

export async function runScheduledCheckin(ctx, options = {}) {
  const { nowMs = Date.now(), randomFn = Math.random, sleepFn = sleepMs } = options;
  if (!settingEnabled(ctx, SETTINGS.checkinEnabled)) return { skipped: true, reason: 'disabled' };
  let validity = inspectDailyCacheValidity(await readJSON(ctx, KEYS.lastSuccess, null), await readJSON(ctx, KEYS.lastResult, null), nowMs);
  if (validity.isValid) {
    await backfillRemoteIfNeeded(ctx, validity.lastSuccess, nowMs);
    return { skipped: true, reason: 'already_checked_in', date: validity.todayDate };
  }
  const remote = await pullRemoteCache(ctx, nowMs);
  if (remote.updatedLocal) {
    validity = inspectDailyCacheValidity(await readJSON(ctx, KEYS.lastSuccess, null), await readJSON(ctx, KEYS.lastResult, null), nowMs);
    if (validity.isValid) return { skipped: true, reason: 'already_checked_in', date: validity.todayDate, fromRemoteCache: true };
  }
  if (settingEnabled(ctx, SETTINGS.randomSchedule, true)) {
    const plan = await getOrCreateDailyPlan(ctx, nowMs, randomFn);
    if (nowMs < plan.targetAtMs) {
      return { skipped: true, reason: 'before_random_target', date: validity.todayDate, targetTime: plan.targetTime, targetAtMs: plan.targetAtMs };
    }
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
    } catch { /* ignore */ }
  }
  return { state: text, fp: '', at: 0 };
}

function authCaptureSnapshot(auth) {
  const token = typeof auth?.token === 'string' ? auth.token.trim() : '';
  const storeId = typeof auth?.storeId === 'string' ? auth.storeId.trim() : '';
  if (!token) return { state: 'none', fp: '' };
  return { state: 'complete', fp: captureFingerprint({ token, storeId }) };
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
  if (prevSnap.state === 'none' && nextSnap.state === 'complete') {
    safeNotify(ctx, messages.complete);
  } else if (prevSnap.state === 'complete' && nextSnap.state === 'complete' && prevSnap.fp !== nextSnap.fp) {
    safeNotify(ctx, messages.updated);
  }
}

async function applyCapturedFields(ctx, { token, storeId }) {
  const cleanToken = typeof token === 'string' ? token.trim() : '';
  const cleanStoreId = typeof storeId === 'string' && /^\d+$/.test(storeId.trim()) ? storeId.trim() : '';
  if (!cleanToken && !cleanStoreId) return false;

  const stored = await readStoredAuth(ctx);
  const prevSnap = authCaptureSnapshot(stored);
  const next = { ...stored, appid: DEFAULT_APPID };
  let changed = false;
  if (cleanStoreId && next.storeId !== cleanStoreId) {
    next.storeId = cleanStoreId;
    changed = true;
  }
  if (cleanToken && next.token !== cleanToken) {
    next.token = cleanToken;
    changed = true;
  }
  const nextSnap = authCaptureSnapshot(next);
  const meaningfulChanged = prevSnap.state !== nextSnap.state || prevSnap.fp !== nextSnap.fp;
  if (changed) {
    await writeJSON(ctx, KEYS.auth, next);
    if (meaningfulChanged) {
      await storageSet(ctx, KEYS.authUpdatedAt, new Date().toISOString());
    }
  }
  await emitUnifiedCaptureNotice(ctx, prevSnap, nextSnap, {
    complete: { title: '老娘舅登录态抓取完成', body: '已捕获登录凭证，可自动完成每日签到。', sound: false, duration: 6 },
    updated: { title: '老娘舅登录态已更新', body: '检测到登录凭证或门店信息变化，已自动更新本地存储。', sound: false, duration: 6 },
  });
  if (meaningfulChanged && nextSnap.state === 'complete') {
    await pushRemoteCache(ctx, await readJSON(ctx, KEYS.lastSuccess, null), await readJSON(ctx, KEYS.lastStats, null));
  }
  return meaningfulChanged;
}

export async function captureRequest(ctx) {
  if (!settingEnabled(ctx, SETTINGS.captureEnabled)) return;
  const req = ctx?.request;
  if (!req || !CAPTURE_REQUEST_RE.test(String(req.url || ''))) return;
  const appid = extractRefererAppid(req.headers);
  if (appid && appid !== DEFAULT_APPID) return;
  const token = firstHeader(req.headers, 'qm-user-token');
  const storeId = firstHeader(req.headers, 'store-id');
  if (!token && !storeId) return;
  await applyCapturedFields(ctx, { token, storeId });
}

export async function captureLoginResponse(ctx) {
  if (!settingEnabled(ctx, SETTINGS.captureEnabled)) return;
  const req = ctx?.request;
  const resp = ctx?.response;
  if (!resp) return;
  if (req && req.url && !CAPTURE_LOGIN_RE.test(String(req.url))) return;
  const rawText = await readBodyTextSafe(resp);
  const appid = req ? extractRefererAppid(req.headers) : '';
  if (appid && appid !== DEFAULT_APPID) return rawText ? { body: rawText } : undefined;
  if (!isHttpSuccess(resp)) return rawText ? { body: rawText } : undefined;
  const json = parseJsonSafe(rawText);
  const data = json && typeof json.data === 'object' ? json.data : {};
  const token = typeof data.token === 'string' ? data.token.trim() : '';
  const storeId = data.store && data.store.storeId !== undefined ? String(data.store.storeId).trim() : '';
  if (token || /^\d+$/.test(storeId)) {
    await applyCapturedFields(ctx, { token, storeId });
  }
  return rawText ? { body: rawText } : undefined;
}

function buildQmaiHeaders(auth) {
  const appid = auth.appid || DEFAULT_APPID;
  return {
    Accept: 'v=1.0',
    'content-type': 'application/json',
    'Qm-From': 'wechat',
    'Qm-From-Type': 'catering',
    'store-id': String(auth.storeId || DEFAULT_STORE_ID),
    'Qm-User-Token': String(auth.token || ''),
    'Accept-Language': 'zh-CN',
    'User-Agent': DEFAULT_USER_AGENT,
    Referer: `https://servicewechat.com/${appid}/346/page-frame.html`,
  };
}

async function qmaiPost(ctx, auth, apiPath, body, { policy = '', sleepFn = sleepMs } = {}) {
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await ctx.http.post(`${API_BASE}${apiPath}`, {
        headers: buildQmaiHeaders(auth),
        body: JSON.stringify(body),
        timeout: HTTP_TIMEOUT_MS,
        ...(policy ? { policy } : {}),
      });
      const status = Number(res?.status);
      const rawText = await readBodyTextSafe(res);
      if (status === 401 || status === 403) {
        const err = new Error(`HTTP ${status} 登录态已失效`);
        err.isAuthError = true;
        err.status = status;
        throw err;
      }
      if (!Number.isFinite(status) || status < 200 || status >= 300) {
        throw new Error(`HTTP ${status || 'error'}`);
      }
      const parsed = parseJsonSafe(rawText);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) {
      if (e?.isAuthError) throw e;
      lastErr = e;
      if (attempt === 0) await sleepFn(RETRY_DELAY_MS);
    }
  }
  const msg = redactTokenValue(lastErr instanceof Error ? lastErr.message : String(lastErr || '网络错误'), auth.token);
  throw new Error(msg || '网络错误');
}

async function queryShopId(ctx, auth, opts) {
  try {
    const r = await qmaiPost(ctx, auth, '/mall-apiserver/store/integral/list', {
      longitude: DEFAULT_LONGITUDE,
      latitude: DEFAULT_LATITUDE,
      pageNo: 1,
      pageSize: 1,
      appid: auth.appid,
    }, opts);
    const first = isQmaiOk(r) && Array.isArray(r.data) ? r.data[0] : null;
    const sid = first?.storeInfo?.storeId;
    if (sid !== undefined && sid !== null && /^\d+$/.test(String(sid).trim())) {
      const val = String(sid).trim();
      const stored = await readStoredAuth(ctx);
      if (stored.shopId !== val) {
        await writeJSON(ctx, KEYS.auth, { ...stored, shopId: val });
      }
      return val;
    }
  } catch { /* best-effort */ }
  return String(auth.shopId || DEFAULT_SHOP_ID);
}

async function queryGoods(ctx, auth, shopId, opts) {
  const all = [];
  for (let page = 1; page <= 10; page += 1) {
    const r = await qmaiPost(ctx, auth, '/mall-apiserver/integral/item/goods', {
      categoryId: '0',
      page,
      pageSize: 100,
      shopId,
      appid: auth.appid,
    }, opts);
    if (!isQmaiOk(r)) {
      if (page === 1) throw new Error(sanitizeMessage(r.message || r.msg, '积分商品查询失败'));
      break;
    }
    const d = r.data || {};
    const list = Array.isArray(d.data) ? d.data : [];
    for (const item of list) all.push(item);
    const total = Number(d.total || 0);
    if (list.length === 0 || all.length >= total) break;
  }
  return all;
}

async function recordAndNotify(ctx, record, { manual, notifyTitle, notifyBody }) {
  await writeJSON(ctx, KEYS.lastResult, record);
  if (record?.ok === true) {
    await writeJSON(ctx, KEYS.lastSuccess, record);
    await pushRemoteCache(ctx, record, await readJSON(ctx, KEYS.lastStats, null));
  }
  if (manual || settingEnabled(ctx, SETTINGS.checkinNotify)) {
    safeNotify(ctx, {
      title: notifyTitle || '老娘舅每日签到',
      body: notifyBody || record.message,
      sound: record.ok === false,
      duration: record.ok === false ? 8 : 5,
    });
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
    return recordAndNotify(ctx, {
      at: atIso,
      date: dateStr,
      ok: false,
      status: 'missing_auth',
      message: '未捕获老娘舅登录令牌，请打开小程序首页一次或填写 LNJ_TOKEN',
    }, { manual, notifyTitle: '老娘舅 · 缺少登录态' });
  }

  const policy = getEnvString(ctx, SETTINGS.policy);
  const reqOpts = { policy, sleepFn };

  let statsRes;
  try {
    statsRes = await qmaiPost(ctx, auth, '/cmk-center/sign/userSignStatistics', {
      activityId: auth.activityId,
      appid: auth.appid,
    }, reqOpts);
  } catch (err) {
    if (err?.isAuthError) {
      return recordAndNotify(ctx, {
        at: atIso,
        date: dateStr,
        ok: false,
        status: 'auth_expired',
        message: '老娘舅登录态已失效，请重新打开小程序首页抓取',
      }, { manual, notifyTitle: '老娘舅 · 登录失效' });
    }
    const msg = sanitizeMessage(redactTokenValue(err instanceof Error ? err.message : String(err), auth.token));
    return recordAndNotify(ctx, {
      at: atIso,
      date: dateStr,
      ok: false,
      status: 'network_error',
      message: `网络异常：${msg}`,
    }, { manual, notifyTitle: '老娘舅 · 网络异常' });
  }

  if (!isQmaiOk(statsRes)) {
    if (isQmaiAuthError(statsRes)) {
      return recordAndNotify(ctx, {
        at: atIso,
        date: dateStr,
        ok: false,
        status: 'auth_expired',
        message: '老娘舅登录态已失效，请重新打开小程序首页抓取',
      }, { manual, notifyTitle: '老娘舅 · 登录失效' });
    }
    const errMsg = sanitizeMessage(redactTokenValue(statsRes.message || statsRes.msg, auth.token), '签到状态查询失败');
    return recordAndNotify(ctx, {
      at: atIso,
      date: dateStr,
      ok: false,
      status: 'error',
      message: errMsg,
    }, { manual, notifyTitle: '老娘舅 · 签到失败' });
  }

  const before = statsRes.data || {};
  let alreadySignedIn = Number(before.signStatus) === 1;
  let signedNow = false;
  let gain = 0;
  const extras = [];

  if (!alreadySignedIn) {
    let act;
    try {
      act = await qmaiPost(ctx, auth, '/cmk-center/sign/takePartInSign', {
        activityId: auth.activityId,
        storeId: auth.storeId,
        appid: auth.appid,
        timestamp: String(nowMs),
        v: 1,
        version: 1,
      }, reqOpts);
    } catch (err) {
      if (err?.isAuthError) {
        return recordAndNotify(ctx, {
          at: atIso,
          date: dateStr,
          ok: false,
          status: 'auth_expired',
          message: '老娘舅登录态已失效，请重新打开小程序首页抓取',
        }, { manual, notifyTitle: '老娘舅 · 登录失效' });
      }
      const msg = sanitizeMessage(redactTokenValue(err instanceof Error ? err.message : String(err), auth.token));
      return recordAndNotify(ctx, {
        at: atIso,
        date: dateStr,
        ok: false,
        status: 'network_error',
        message: `网络异常：${msg}`,
      }, { manual, notifyTitle: '老娘舅 · 网络异常' });
    }

    if (isQmaiOk(act)) {
      signedNow = true;
      const list = Array.isArray(act.data?.rewardDetailList) ? act.data.rewardDetailList : [];
      for (const r of list) {
        if (!r) continue;
        const n = Number(r.sendNum || 0);
        const nm = String(r.rewardName || '');
        if (Number(r.rewardType) === 2 || /积分/.test(nm)) gain += Number.isFinite(n) ? n : 0;
        else if (nm) extras.push(nm + (n > 1 ? `×${n}` : ''));
      }
      try {
        const after = await qmaiPost(ctx, auth, '/cmk-center/sign/userSignStatistics', {
          activityId: auth.activityId,
          appid: auth.appid,
        }, reqOpts);
        if (isQmaiOk(after)) statsRes = after;
      } catch { /* best-effort */ }
    } else if (isQmaiAuthError(act)) {
      return recordAndNotify(ctx, {
        at: atIso,
        date: dateStr,
        ok: false,
        status: 'auth_expired',
        message: '老娘舅登录态已失效，请重新打开小程序首页抓取',
      }, { manual, notifyTitle: '老娘舅 · 登录失效' });
    } else if (/已签/.test(String(act.message || act.msg || ''))) {
      alreadySignedIn = true;
    } else {
      const errMsg = sanitizeMessage(redactTokenValue(act.message || act.msg, auth.token), '签到失败');
      return recordAndNotify(ctx, {
        at: atIso,
        date: dateStr,
        ok: false,
        status: 'error',
        message: errMsg,
      }, { manual, notifyTitle: '老娘舅 · 签到失败' });
    }
  }

  const sd = (isQmaiOk(statsRes) && statsRes.data) ? statsRes.data : before;
  const signDays = toFiniteNumber(sd.signDays ?? before.signDays);

  let points = null;
  for (const ptsPath of ['/catering/crm/points-info', '/mall-apiserver/integral/user/points-info']) {
    try {
      const pRes = await qmaiPost(ctx, auth, ptsPath, { appid: auth.appid }, reqOpts);
      if (isQmaiOk(pRes) && pRes.data && pRes.data.totalPoints !== null && pRes.data.totalPoints !== undefined) {
        const val = toFiniteNumber(pRes.data.totalPoints);
        if (val !== null) {
          points = val;
          break;
        }
      }
    } catch { /* try fallback */ }
  }

  let shopId = auth.shopId || DEFAULT_SHOP_ID;
  let goods = [];
  let goodsChecked = false;
  let goodsErr = '';
  if (settingEnabled(ctx, SETTINGS.checkGoods, true)) {
    goodsChecked = true;
    try {
      shopId = await queryShopId(ctx, auth, reqOpts);
      goods = await queryGoods(ctx, auth, shopId, reqOpts);
    } catch (e) {
      goodsErr = sanitizeMessage(redactTokenValue(e instanceof Error ? e.message : String(e), auth.token), '查询失败');
    }
  }

  const redeemable = goodsChecked && !goodsErr ? getRedeemableGoods(goods, points) : [];
  const redeemableCount = goodsChecked && !goodsErr ? redeemable.length : null;

  const summaryParts = [];
  const gainText = signedNow && gain > 0 ? ` +${fmtNum(gain)} 积分` : '';
  const extraText = signedNow && extras.length > 0 ? `，获得 ${extras.join('、')}` : '';
  summaryParts.push(signedNow ? `签到成功${gainText}${extraText}` : '今日已签到');
  if (signDays !== null && signDays > 0) summaryParts.push(`连续 ${signDays} 天`);
  if (points !== null) summaryParts.push(`当前 ${fmtNum(points)} 积分`);
  if (redeemableCount !== null && redeemableCount > 0) summaryParts.push(`可兑 ${redeemableCount} 件`);
  const message = summaryParts.join(' · ');

  const lines = [];
  const daysSuffix = signDays !== null && signDays > 0 ? `（连续 ${signDays} 天）` : '';
  lines.push(`${signedNow ? '✅ 签到成功' : '✅ 今日已签到'}${gainText}${extraText}${daysSuffix}`);
  lines.push(`当前积分：${points === null ? '查询失败' : fmtNum(points)}`);
  if (goodsChecked) {
    if (goodsErr) {
      lines.push('可兑换商品：查询失败');
    } else if (redeemable.length > 0) {
      lines.push(`可兑换商品（${redeemable.length}）：`);
      for (const g of redeemable.slice(0, 5)) {
        lines.push(`· ${g.goodsName || '商品'} ${fmtNum(g.pointsPrice)} 积分`);
      }
      if (redeemable.length > 5) lines.push(`…等共 ${redeemable.length} 件`);
    } else if (goods.length > 0) {
      const cheapest = getRedeemableGoods(goods, null)[0];
      lines.push(`可兑换商品：暂无${cheapest ? `（最低 ${fmtNum(cheapest.pointsPrice)} 积分：${cheapest.goodsName || '商品'}）` : ''}`);
    } else {
      lines.push('可兑换商品：暂无');
    }
  }

  const stats = {
    ...(signDays !== null ? { signDays } : {}),
    ...(points !== null ? { points } : {}),
    ...(signedNow ? { gain } : {}),
    ...(redeemableCount !== null ? { redeemableCount } : {}),
    ...(shopId && /^\d+$/.test(shopId) ? { shopId } : {}),
  };
  await writeJSON(ctx, KEYS.lastStats, stats);

  const record = {
    at: atIso,
    date: dateStr,
    ok: true,
    status: signedNow ? 'success' : 'already_signed',
    alreadySignedIn: !signedNow && alreadySignedIn,
    ...stats,
    message,
  };
  return recordAndNotify(ctx, record, {
    manual,
    notifyTitle: signedNow ? '老娘舅 · 签到成功' : '老娘舅 · 今日已签到',
    notifyBody: lines.join('\n'),
  });
}

export async function getStatusSnapshot(ctx, nowMs = Date.now(), overrideResult = null) {
  let auth = await buildEffectiveAuth(ctx);
  let storedSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
  let lastResult = overrideResult || (await readJSON(ctx, KEYS.lastResult, null));
  let stats = (await readJSON(ctx, KEYS.lastStats, {})) || {};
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
      stats = (await readJSON(ctx, KEYS.lastStats, {})) || {};
      validity = inspectDailyCacheValidity(storedSuccess, lastResult, nowMs);
    }
  } else if (!overrideResult && validity.isValid) {
    await backfillRemoteIfNeeded(ctx, validity.lastSuccess, nowMs);
  }
  const authUpdatedAtRaw = await storageGet(ctx, KEYS.authUpdatedAt, '');
  const authUpdatedAtMs = authUpdatedAtRaw ? Date.parse(authUpdatedAtRaw) : NaN;
  const isAuthExpiredResult = Boolean(
    lastResult && lastResult.ok === false && (lastResult.status === 'auth_expired' || lastResult.status === 'expired'),
  );
  const latestGoodAuthMs = Math.max(
    Number.isFinite(validity.successAtMs) ? validity.successAtMs : 0,
    Number.isFinite(authUpdatedAtMs) ? authUpdatedAtMs : 0,
  );
  const authExpired = Boolean(
    auth.isComplete
    && isAuthExpiredResult
    && (!Number.isFinite(validity.lastAtMs) || latestGoodAuthMs === 0 || validity.lastAtMs >= latestGoodAuthMs),
  );
  const plannedTime = !validity.checkedInToday && randomEnabled && dailyPlan?.date === validity.todayDate && dailyPlan?.targetTime
    ? dailyPlan.targetTime
    : null;
  let badgeLabel = '待签到';
  let badgeTone = 'warn';
  if (validity.checkedInToday) { badgeLabel = '今日已签'; badgeTone = 'ok'; }
  else if (authExpired) { badgeLabel = '登录失效'; badgeTone = 'error'; }
  else if (validity.refetchFailed) { badgeLabel = '已过期·失败'; badgeTone = 'error'; }
  else if (validity.todayFailed) { badgeLabel = lastResult?.status === 'missing_auth' ? '未登录' : '签到异常'; badgeTone = 'error'; }
  else if (!auth.isComplete) { badgeLabel = '未登录'; badgeTone = 'error'; }
  else if (validity.isExpired) { badgeLabel = '数据已过期'; badgeTone = 'warn'; }

  const points = toFiniteNumber(stats.points);
  const signDays = toFiniteNumber(stats.signDays);
  const redeemableCount = toFiniteNumber(stats.redeemableCount);
  const statsSummary = [
    points !== null ? `${fmtNum(points)}积分` : '',
    signDays !== null && signDays > 0 ? `连签${signDays}天` : '',
    redeemableCount !== null && redeemableCount > 0 ? `可兑${redeemableCount}件` : '',
  ].filter(Boolean).join(' · ') || '暂无统计';

  const lastSuccessTimeShort = Number.isFinite(validity.successAtMs)
    ? (validity.successDate === validity.todayDate ? formatUtc8(validity.successAtMs).slice(11) : formatUtc8(validity.successAtMs).slice(5))
    : '--';
  const todayStatusText = validity.checkedInToday
    ? (validity.lastSuccess?.message || '今日已签到')
    : authExpired
      ? '登录态已失效，请重新抓取或登录'
      : plannedTime
        ? `今日计划 ${plannedTime} 签到`
        : (validity.todayFailed ? (lastResult?.message || '今日异常') : '今日尚未签到');
  const authStatus = authExpired
    ? '已失效（请重新抓取或登录）'
    : auth.isComplete
      ? `完整（${auth.source === 'env' ? 'Env 令牌' : '已捕获令牌'} · 门店 ${auth.storeId}）`
      : '未捕获登录令牌';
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
    badgeLabel,
    badgeTone,
    authStatus,
    authShortStatus,
    authTone,
    statsSummary,
    todayStatusText,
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
  const banner = actionResult
    ? `<div class="banner ${actionResult.ok ? 'ok' : 'error'}">${escapeHtml(actionResult.bannerMessage || actionResult.message)}</div>`
    : (s.authExpired ? '<div class="banner error">登录态已失效，请重新抓取或登录。</div>' : '');
  const dataDate = formatUtc8Seconds(s.lastSuccess?.at ? Date.parse(s.lastSuccess.at) : NaN) || s.lastSuccess?.date || '暂无';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${escapeHtml(title)}</title>
<style>:root{color-scheme:light dark;--bg:#f6f7fb;--card:#fff;--fg:#111827;--muted:#6b7280;--bd:#e5e7eb;--accent:#e11d48}@media(prefers-color-scheme:dark){:root{--bg:#111318;--card:#1b1f27;--fg:#f3f4f6;--muted:#9ca3af;--bd:#2b313d;--accent:#fb7185}}body{margin:0;padding:20px 16px;font-family:-apple-system,sans-serif;background:var(--bg);color:var(--fg)}.wrap{max-width:480px;margin:0 auto}.card{background:var(--card);border:1px solid var(--bd);border-radius:14px;padding:18px}h1{font-size:18px;margin:0 0 12px}.banner{padding:10px 12px;border-radius:10px;font-size:14px;font-weight:600;margin-bottom:14px}.banner.ok,.ok{color:#15803d}.banner.ok{background:rgba(21,128,61,.12)}.warn{color:#b45309}.banner.error,.error{color:#b91c1c}.banner.error{background:rgba(185,28,28,.12)}.row{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid var(--bd);font-size:14px}.row:last-of-type{border-bottom:none}.k{color:var(--muted)}.v{text-align:right;font-weight:500}.actions{display:flex;gap:10px;margin-top:16px}a.btn{flex:1;text-align:center;padding:10px;border-radius:10px;text-decoration:none;font-size:14px;font-weight:600;background:var(--accent);color:#fff}a.btn.sec{background:transparent;color:var(--fg);border:1px solid var(--bd)}</style></head>
<body><div class="wrap"><div class="card"><h1>${escapeHtml(title)}</h1>${banner}
<div class="row"><span class="k">数据状态</span><span class="v ${escapeHtml(s.badgeTone)}">${escapeHtml(s.validityLabel)}</span></div>
<div class="row"><span class="k">数据日期</span><span class="v">${escapeHtml(dataDate)}</span></div>
<div class="row"><span class="k">登录态</span><span class="v ${escapeHtml(s.authTone)}">${escapeHtml(s.authStatus)}</span></div>
<div class="row"><span class="k">积分统计</span><span class="v">${escapeHtml(s.statsSummary)}</span></div>
<div class="row"><span class="k">上次成功</span><span class="v">${escapeHtml(s.lastSuccessSummary)}</span></div>
<div class="row"><span class="k">最近结果</span><span class="v">${escapeHtml(s.lastSummary)}</span></div>
<div class="actions"><a class="btn" href="${VIRTUAL_CHECKIN_URL}">立即签到</a><a class="btn sec" href="${VIRTUAL_CHECKIN_URL}?force=1">强刷</a><a class="btn sec" href="${VIRTUAL_STATUS_URL}">刷新</a></div>
</div></div></body></html>`;
}

function wantsJsonResponse(ctx) {
  return /[?&]format=json(?:&|$)/i.test(String(ctx?.request?.url || ''))
    || (/application\/json/i.test(firstHeader(ctx?.request?.headers, 'accept')) && !/text\/html/i.test(firstHeader(ctx?.request?.headers, 'accept')));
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
  const accentFg = { light: '#E11D48', dark: '#FB7185' };

  if (family === 'accessoryInline') {
    return { type: 'widget', refreshAfter, children: [makeText(`老娘舅 · ${snap.badgeLabel}`, { size: 'caption1', weight: 'medium' }, primaryFg)] };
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
        gap: 1,
        children: [
          makeText('老娘舅', { size: 9.5, weight: 'bold' }, accentFg),
          makeText(snap.badgeLabel, { size: 9.5, weight: 'semibold' }, badgeTone.fg, { minScale: 0.6 }),
        ],
      }],
    };
  }
  if (family === 'accessoryRectangular') {
    return {
      type: 'widget',
      refreshAfter,
      padding: 6,
      gap: 3,
      children: [
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 4, children: [makeText('老娘舅签到', { size: 11, weight: 'bold' }, primaryFg), { type: 'spacer' }, makeText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg)] },
        makeText(`积分：${snap.statsSummary}`, { size: 10 }, primaryFg),
        makeText(`凭证：${snap.authShortStatus}`, { size: 10 }, secondaryFg),
      ],
    };
  }

  const isSmall = family === 'systemSmall';
  const isLarge = family === 'systemLarge' || family === 'systemExtraLarge';
  const syncBadge = snap.syncConfigured ? (snap.syncStatus === 'synced' ? 'Davflare 已同步' : snap.syncStatus === 'unauthorized' ? 'Davflare 未授权' : 'Davflare 同步') : '';
  const footerLeft = isSmall ? (syncBadge || '随机窗口签到') : (syncBadge ? `每日自动签到 · ${syncBadge}` : '签到 / 积分 / 可兑商品 · 随机窗口');
  const rows = isSmall
    ? [
      makeText(snap.todayStatusText, { size: 11.5, weight: 'semibold' }, badgeTone.fg, { maxLines: 2 }),
      makeText(`凭证：${snap.authShortStatus}`, { size: 10.5 }, authTone.fg),
      makeText(snap.statsSummary, { size: 9.5, family: 'Menlo' }, secondaryFg),
    ]
    : [
      { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('今日状态', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.todayStatusText, { size: isLarge ? 13 : 12, weight: 'semibold' }, badgeTone.fg, { textAlign: 'right' })] },
      { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('登录凭证', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.authShortStatus, { size: isLarge ? 13 : 12, weight: 'semibold' }, authTone.fg, { textAlign: 'right' })] },
      { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('积分统计', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.statsSummary, { size: isLarge ? 12.5 : 11.5, family: 'Menlo' }, primaryFg, { textAlign: 'right' })] },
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
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        gap: 6,
        children: [
          { type: 'image', src: 'sf-symbol:fork.knife', color: accentFg, width: isSmall ? 13 : 15, height: isSmall ? 13 : 15 },
          makeText(isSmall ? '老娘舅' : '老娘舅每日签到', { size: isSmall ? 12 : (isLarge ? 15 : 13.5), weight: 'bold' }, primaryFg),
          { type: 'spacer' },
          { type: 'stack', direction: 'row', alignItems: 'center', padding: [2, 6, 2, 6], borderRadius: 999, backgroundColor: badgeTone.bg, children: [makeText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg)] },
        ],
      },
      {
        type: 'stack',
        direction: 'column',
        gap: isSmall ? 6 : (isLarge ? 10 : 7),
        padding: isSmall ? [8, 9, 8, 9] : (isLarge ? [12, 14, 12, 14] : [8, 12, 8, 12]),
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

export default async function (ctx = {}) {
  const mode = ctx?.env?.MODE;
  if (mode === 'notification-test') {
    safeNotify(ctx, { title: '老娘舅通知测试', body: 'Egern 通知脚本已成功运行。', sound: false, duration: 8 });
    return { type: 'widget', children: [{ type: 'text', text: '通知测试已发送', font: { size: 'body', weight: 'semibold' }, textColor: '#24352A' }], backgroundColor: '#E8F3EC', padding: 16 };
  }
  if (mode === 'http-status') {
    const snap = await getStatusSnapshot(ctx);
    return wantsJsonResponse(ctx)
      ? sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify({ ok: true, ...snap }) })
      : sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: renderHtmlPage('老娘舅每日签到 · 状态', snap) });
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
        actionResult = {
          at: new Date(nowMs).toISOString(),
          date: formatUtc8(nowMs).slice(0, 10),
          ok: false,
          status: 'error',
          message: sanitizeMessage(error instanceof Error ? error.message : String(error)),
        };
        await writeJSON(ctx, KEYS.lastResult, actionResult);
      }
    }
    const snap = await getStatusSnapshot(ctx, nowMs, actionResult);
    return wantsJsonResponse(ctx)
      ? sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify({ ok: Boolean(actionResult.ok), result: actionResult, status: snap }) })
      : sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: renderHtmlPage('老娘舅每日签到 · 结果', snap, actionResult) });
  }
  if (mode === 'status') return buildStatusWidget(ctx);
  if (mode === 'capture-request') { await captureRequest(ctx); return; }
  if (mode === 'capture-login-response') return captureLoginResponse(ctx);
  if (mode === 'checkin-manual') return buildStatusWidget(ctx, Date.now(), await checkin(ctx, { manual: true }));
  return runScheduledCheckin(ctx);
}
