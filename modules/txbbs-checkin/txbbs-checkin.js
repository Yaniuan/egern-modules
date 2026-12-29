const MODULE_ID = 'txbbs-checkin';
const MODULE_NAME = '提现笔笔省';
const FULL_NAME = '提现笔笔省每日领券';
const API_HOST = 'discount.wxpapp.wechatpay.cn';
const API_BASE = `https://${API_HOST}`;
const QUERY_URL = `${API_BASE}/txbbs-mall/coupon/querydailygiftcoupons`;
const CLAIM_URL = `${API_BASE}/txbbs-mall/coupon/claimdailygiftcoupon`;
const BALANCE_URL = `${API_BASE}/txbbs-mall/cashoutfree/getbalance`;
const VIRTUAL_STATUS_URL = `${API_BASE}/__egern/status`;
const VIRTUAL_CHECKIN_URL = `${API_BASE}/__egern/checkin`;

const DEFAULT_APPID = 'wxdb3c0e388702f785';
const DEFAULT_MODULE_NAME = 'mmpaytxbbsmp';
const DEFAULT_PAGE = 'pages/gift/index';
const DEFAULT_REFERER = `https://servicewechat.com/${DEFAULT_APPID}/245/page-frame.html`;
const DEFAULT_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.54 NetType/WIFI Language/zh_CN';

const RETRYABLE_CLAIM_ERRCODE = 268594069;
const RETRY_DELAY_MS = 1000;
const HTTP_TIMEOUT_MS = 15000;
const DEFAULT_RANDOM_SCHEDULE = true;
const DEFAULT_RANDOM_WINDOW = '08-11';
const MAX_JITTER_SEC = 14;
const DEFAULT_SYNC_URL = 'https://davflare.anixuan.org';
const SYNC_SCHEMA_VERSION = 1;
const SYNC_HTTP_TIMEOUT_MS = 8000;

const KEYS = {
  sessionToken: 'txbbs.session_token',
  userAgent: 'txbbs.user_agent',
  referer: 'txbbs.referer',
  appid: 'txbbs.appid',
  moduleName: 'txbbs.module_name',
  authUpdatedAt: 'txbbs.auth_updated_at',
  lastResult: 'txbbs.last_result',
  lastSuccess: 'txbbs.last_success',
  lastStats: 'txbbs.last_stats',
  dailyPlan: 'txbbs.daily_plan',
  captureNoticeState: 'txbbs.capture_notice_state',
  syncStatus: 'txbbs.sync_status',
  lastSyncedSig: 'txbbs.last_synced_sig',
};

const SETTINGS = {
  capture: 'TXBBS_CAPTURE',
  captureNotify: 'TXBBS_CAPTURE_NOTIFY',
  checkinEnabled: 'TXBBS_CHECKIN_ENABLED',
  checkinNotify: 'TXBBS_CHECKIN_NOTIFY',
  randomSchedule: 'TXBBS_RANDOM_SCHEDULE',
  randomWindow: 'TXBBS_RANDOM_WINDOW',
  sessionToken: 'TXBBS_SESSION_TOKEN',
  policy: 'TXBBS_POLICY',
  syncCode: 'TXBBS_SYNC_CODE',
  syncUrl: 'TXBBS_SYNC_URL',
};

const CAPTURE_NOTICE_RECENT = new WeakMap();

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
    .replace(/(session[-_]?token|cookie|token|authorization|auth|openid|unionid|jscode|exposure[-_]?token|egc_[A-Za-z0-9_-]+)\s*[=:]\s*[^;\s,"]+/gi, '$1=***')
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

function headerObject(headers) {
  if (!headers) return {};
  if (typeof headers.entries === 'function') {
    try { return Object.fromEntries(headers.entries()); } catch {}
  }
  return { ...headers };
}

function firstHeader(headers, name) {
  const obj = headerObject(headers);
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

function formatFenToYuan(fen) {
  const num = Number(fen);
  if (!Number.isFinite(num)) return '';
  const yuan = num / 100;
  return Number.isInteger(yuan) ? String(yuan) : yuan.toFixed(2).replace(/\.?0+$/, '');
}

function captureFingerprint(text) {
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
    ? '有效（今日已领）'
    : validityStatus === 'expired_refetch_failed'
      ? '数据已过期 · 重新领取失败（保留上次成功数据）'
      : validityStatus === 'expired'
        ? '数据已过期 · 待重新领取'
        : '暂无有效数据 · 待领取';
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
  const balanceFen = Number.isFinite(Number(stats.balanceFen)) ? Number(stats.balanceFen) : null;
  const balanceYuan = typeof stats.balanceYuan === 'string' && stats.balanceYuan.trim()
    ? stats.balanceYuan.trim().slice(0, 24)
    : (balanceFen !== null ? formatFenToYuan(balanceFen) : '');
  const totalDeductYuan = typeof stats.totalDeductYuan === 'string' ? stats.totalDeductYuan.trim().slice(0, 24) : '';
  const couponName = typeof stats.couponName === 'string' ? stats.couponName.trim().slice(0, 48) : '';
  const faceValueYuan = typeof stats.faceValueYuan === 'string' ? stats.faceValueYuan.trim().slice(0, 24) : '';
  if (balanceFen === null && !balanceYuan && !totalDeductYuan && !couponName && !faceValueYuan) return null;
  return {
    balanceFen,
    balanceYuan,
    totalDeductYuan,
    couponName,
    faceValueYuan,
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
  const b = lastStats?.balanceYuan || '';
  return (s || r || b || authUpdatedAt) ? `${s}|${r}|${b}|${authUpdatedAt}` : '';
}

async function pullRemoteCache(ctx, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.get !== 'function') {
    return { used: false, updatedLocal: false, unauthorized: false, reason: 'unconfigured' };
  }
  const sessionToken = getEnvString(ctx, SETTINGS.sessionToken) || await storageGet(ctx, KEYS.sessionToken) || '';
  const secrets = [config.code, sessionToken];
  try {
    const resp = await ctx.http.get(`${config.baseUrl}/api/egern/sync?module=${encodeURIComponent(config.moduleId)}`, {
      headers: {
        Authorization: `Bearer ${config.code}`,
        'X-Egern-Code': config.code,
        Accept: 'application/json',
      },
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
    try {
      parsed = raw ? JSON.parse(raw) : null;
    } catch {
      return { used: false, updatedLocal: false, unauthorized: false, reason: 'invalid_json' };
    }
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
    const localAuthUpdated = await storageGet(ctx, KEYS.authUpdatedAt) || '';
    if (typeof payload.authUpdatedAt === 'string' && parseTimestampMs(payload.authUpdatedAt) > parseTimestampMs(localAuthUpdated)) {
      await storageSet(ctx, KEYS.authUpdatedAt, payload.authUpdatedAt);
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
  const sessionToken = getEnvString(ctx, SETTINGS.sessionToken) || await storageGet(ctx, KEYS.sessionToken) || '';
  const secrets = [config.code, sessionToken];
  const lastSuccess = sanitizeSyncRecord(await readJSON(ctx, KEYS.lastSuccess, null), secrets);
  const lastResult = sanitizeSyncRecord(await readJSON(ctx, KEYS.lastResult, null), secrets);
  const lastStats = sanitizeStats(await readJSON(ctx, KEYS.lastStats, null));
  const hasAuth = Boolean(sessionToken);
  const authUpdatedAt = await storageGet(ctx, KEYS.authUpdatedAt) || null;
  if (!lastSuccess && !lastResult && !hasAuth) {
    return { uploaded: false, reason: 'empty_payload' };
  }
  // Never upload session-token or any credentials; only sanitized summary metadata.
  const metaSummary = lastStats?.faceValueYuan && lastStats?.balanceYuan
    ? `领${lastStats.faceValueYuan}元 · 额${lastStats.balanceYuan}元`
    : lastStats?.faceValueYuan
      ? `领${lastStats.faceValueYuan}元`
      : lastStats?.balanceYuan
        ? `额${lastStats.balanceYuan}元`
        : (lastSuccess?.message || lastResult?.message || (hasAuth ? '已捕获登录态' : null));
  const payload = {
    meta: {
      date: lastSuccess?.date || lastResult?.date || null,
      summary: metaSummary,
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

async function handleCaptureRequest(ctx, nowMs) {
  if (!settingEnabled(ctx, SETTINGS.capture, true)) {
    return { captured: false, reason: 'capture_disabled' };
  }
  const headers = ctx?.request?.headers;
  const token = firstHeader(headers, 'session-token');
  if (!token || token.length < 16) {
    return { captured: false, reason: 'missing_or_invalid_token' };
  }
  const prevToken = await storageGet(ctx, KEYS.sessionToken) || '';
  const isFirst = !prevToken;
  const changed = prevToken !== token;

  await storageSet(ctx, KEYS.sessionToken, token);
  const ua = firstHeader(headers, 'user-agent');
  const referer = firstHeader(headers, 'referer');
  const appid = firstHeader(headers, 'x-appid');
  const modName = firstHeader(headers, 'x-module-name');
  if (ua) await storageSet(ctx, KEYS.userAgent, ua);
  if (referer) await storageSet(ctx, KEYS.referer, referer);
  if (appid) await storageSet(ctx, KEYS.appid, appid);
  if (modName) await storageSet(ctx, KEYS.moduleName, modName);

  if (!isFirst && !changed) {
    return { captured: true, updated: false, notified: false };
  }

  await storageSet(ctx, KEYS.authUpdatedAt, new Date(nowMs).toISOString());

  const fp = captureFingerprint(token);
  const prevNotice = await readJSON(ctx, KEYS.captureNoticeState, {}) || {};
  let shouldNotify = prevNotice.fp !== fp;
  const storeRef = ctx && typeof ctx.storage === 'object' && ctx.storage ? ctx.storage : null;
  if (shouldNotify && storeRef) {
    const recent = CAPTURE_NOTICE_RECENT.get(storeRef);
    if (recent && recent.fp === fp && nowMs - recent.at < 2000) {
      shouldNotify = false;
    } else {
      CAPTURE_NOTICE_RECENT.set(storeRef, { fp, at: nowMs });
    }
  }
  let notified = false;
  if (shouldNotify) {
    await writeJSON(ctx, KEYS.captureNoticeState, { fp, at: nowMs });
    const allowNotify = settingEnabled(ctx, SETTINGS.captureNotify, true);
    if (allowNotify) {
      const msg = isFirst ? '已捕获提现笔笔省 session-token，可自动领取每日提现券。' : '检测到 session-token 更新，已自动覆盖保存。';
      makeNotify(ctx, true, isFirst ? `${MODULE_NAME} · 抓取成功` : `${MODULE_NAME} · 登录态已更新`, msg, false, [token]);
      notified = true;
    }
  }
  return { captured: true, isFirst, updated: true, notified };
}

function makeTrackId(nowMs, randomFn) {
  const hex = Math.floor(randomFn() * 0xffffffffffff).toString(16).toUpperCase().padStart(12, '0');
  return `T${hex}${String(nowMs)}`;
}

function makeSessionId(nowMs, randomFn) {
  const tail = Math.floor(randomFn() * 1e10).toString(36);
  return `daily_reward-${nowMs}-${tail}`;
}

function isAuthErrorPayload(status, parsed, rawText = '') {
  if (status === 401 || status === 403) return true;
  const msg = String(parsed?.msg || parsed?.errmsg || parsed?.message || rawText || '');
  return /未登录|登录失效|登录过期|登录态|session.*(?:invalid|expired)|unauthorized|鉴权失败|token.*(?:invalid|expired)/i.test(msg);
}

function pickPlatformCoupon(parsed) {
  const items = parsed?.data?.coupon_items;
  if (!Array.isArray(items) || items.length === 0) return null;
  const exact = items.find((it) => it?.daily_gift_type === 'DGCT_PLATFORM');
  if (exact) return exact;
  return items.find((it) => it?.coupon_info?.coupon_type === 'COUPON_TYPE_CASH_OUT_FREE') || null;
}

async function fetchJsonWithPolicy(ctx, method, url, headers, body = undefined) {
  const options = { headers, timeout: HTTP_TIMEOUT_MS };
  const policy = getEnvString(ctx, SETTINGS.policy);
  if (policy) options.policy = policy;
  if (body !== undefined) options.body = body;
  let resp;
  if (method === 'POST') {
    if (typeof ctx?.http?.post !== 'function') throw new Error('缺少 ctx.http.post 运行环境');
    resp = await ctx.http.post(url, options);
  } else {
    if (typeof ctx?.http?.get !== 'function') throw new Error('缺少 ctx.http.get 运行环境');
    resp = await ctx.http.get(url, options);
  }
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

async function fetchBalanceSafely(ctx, baseHeaders, secrets) {
  try {
    const res = await fetchJsonWithPolicy(ctx, 'GET', BALANCE_URL, baseHeaders);
    if (res.status >= 200 && res.status < 300 && res.parsed?.errcode === 0 && res.parsed?.data) {
      const balanceFen = Number(res.parsed.data.balance);
      return {
        balanceFen: Number.isFinite(balanceFen) ? balanceFen : null,
        balanceYuan: Number.isFinite(balanceFen) ? formatFenToYuan(balanceFen) : '',
        totalDeductYuan: String(res.parsed.data.total_deduct_face_value ?? '').trim(),
      };
    }
  } catch {
    // Best-effort balance fetch; never fail the claim flow.
  }
  void secrets;
  return null;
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

export async function runClaim(ctx = {}, { nowMs = Date.now(), randomFn = Math.random, sleepFn = sleepMs, notify = true } = {}) {
  const envToken = getEnvString(ctx, SETTINGS.sessionToken);
  const storedToken = await storageGet(ctx, KEYS.sessionToken) || '';
  const sessionToken = envToken || storedToken;
  const syncCode = getEnvString(ctx, SETTINGS.syncCode);
  const secrets = [sessionToken, syncCode];
  const date = formatUtc8(nowMs).slice(0, 10);
  const at = new Date(nowMs).toISOString();

  if (!sessionToken) {
    const item = {
      at,
      date,
      ok: false,
      status: 'missing_auth',
      message: '未捕获 session-token，请打开微信支付「提现笔笔省」小程序触发抓取',
    };
    await recordRunResult(ctx, item, null, nowMs);
    makeNotify(ctx, notify, `${MODULE_NAME} · 未登录`, item.message, true, secrets);
    return item;
  }

  const baseHeaders = {
    'session-token': sessionToken,
    'X-Appid': await storageGet(ctx, KEYS.appid) || DEFAULT_APPID,
    'X-Module-Name': await storageGet(ctx, KEYS.moduleName) || DEFAULT_MODULE_NAME,
    'X-Page': DEFAULT_PAGE,
    'X-Track-Id': makeTrackId(nowMs, randomFn),
    'content-type': 'application/json',
    'User-Agent': await storageGet(ctx, KEYS.userAgent) || DEFAULT_UA,
    Referer: await storageGet(ctx, KEYS.referer) || DEFAULT_REFERER,
  };

  let queryRes;
  try {
    queryRes = await fetchJsonWithPolicy(ctx, 'GET', QUERY_URL, baseHeaders);
  } catch (err) {
    const item = {
      at,
      date,
      ok: false,
      status: 'network_error',
      message: `查询提现券网络异常：${redact(err?.message || err, secrets)}`,
    };
    await recordRunResult(ctx, item, null, nowMs);
    makeNotify(ctx, notify, `${MODULE_NAME} · 网络异常`, item.message, true, secrets);
    return item;
  }

  if (isAuthErrorPayload(queryRes.status, queryRes.parsed, queryRes.raw)) {
    const item = {
      at,
      date,
      ok: false,
      status: 'auth_expired',
      message: '登录态已失效，请重新打开「提现笔笔省」小程序刷新 session-token',
    };
    await recordRunResult(ctx, item, null, nowMs);
    makeNotify(ctx, notify, `${MODULE_NAME} · 登录失效`, item.message, true, secrets);
    return item;
  }

  if (queryRes.status < 200 || queryRes.status >= 300 || !queryRes.parsed || queryRes.parsed.errcode !== 0) {
    const errcode = queryRes.parsed?.errcode;
    const msg = queryRes.parsed?.msg || `HTTP ${queryRes.status || 'error'}`;
    const item = {
      at,
      date,
      ok: false,
      status: 'error',
      message: `查询提现券失败（${errcode ?? queryRes.status}）：${redact(msg, secrets)}`,
    };
    await recordRunResult(ctx, item, null, nowMs);
    makeNotify(ctx, notify, `${MODULE_NAME} · 查询失败`, item.message, true, secrets);
    return item;
  }

  const target = pickPlatformCoupon(queryRes.parsed);
  if (!target || !target.coupon_info) {
    const item = {
      at,
      date,
      ok: false,
      status: 'error',
      message: '未在每日好礼列表中找到平台提现免费券（DGCT_PLATFORM）',
    };
    await recordRunResult(ctx, item, null, nowMs);
    makeNotify(ctx, notify, `${MODULE_NAME} · 领取失败`, item.message, true, secrets);
    return item;
  }

  const couponInfo = target.coupon_info;
  const couponId = Number(couponInfo.coupon_id);
  const faceValue = Number(couponInfo.face_value);
  const couponName = String(couponInfo.name || `${formatFenToYuan(faceValue)}提现免费券`);
  const faceValueYuan = formatFenToYuan(faceValue);

  if (target.is_claimed === true) {
    const balance = await fetchBalanceSafely(ctx, baseHeaders, secrets);
    const stats = { ...(balance || {}), couponName, faceValueYuan };
    const balPart = balance?.balanceYuan ? ` · 免费额度 ${balance.balanceYuan} 元` : '';
    const item = {
      at,
      date,
      ok: true,
      status: 'already_claimed',
      message: `今日已领取 ${couponName}${balPart}`,
    };
    await recordRunResult(ctx, item, stats, nowMs);
    makeNotify(ctx, notify, `${MODULE_NAME} · 今日已领`, item.message, false, secrets);
    return item;
  }

  const exposureToken = String(queryRes.parsed?.data?.exposure_token || '').trim();
  const buildClaimBody = (expTok) => JSON.stringify({
    coupon_id: couponId,
    daily_gift_type: target.daily_gift_type || 'DGCT_PLATFORM',
    expected_send_amount: faceValue,
    exposure_token: expTok,
  });

  const executeClaimOnce = async (expTok, attemptNowMs) => {
    const claimHeaders = {
      ...baseHeaders,
      'session-id': makeSessionId(attemptNowMs, randomFn),
    };
    return fetchJsonWithPolicy(ctx, 'POST', CLAIM_URL, claimHeaders, buildClaimBody(expTok));
  };

  let claimRes;
  try {
    claimRes = await executeClaimOnce(exposureToken, nowMs);
  } catch (err) {
    const item = {
      at,
      date,
      ok: false,
      status: 'network_error',
      message: `领取提现券网络异常：${redact(err?.message || err, secrets)}`,
    };
    await recordRunResult(ctx, item, null, nowMs);
    makeNotify(ctx, notify, `${MODULE_NAME} · 网络异常`, item.message, true, secrets);
    return item;
  }

  // Matches miniapp behavior: errcode 268594069 triggers one re-query to refresh exposure_token + retry.
  if (claimRes.parsed?.errcode === RETRYABLE_CLAIM_ERRCODE) {
    await sleepFn(RETRY_DELAY_MS);
    try {
      const requery = await fetchJsonWithPolicy(ctx, 'GET', QUERY_URL, baseHeaders);
      if (isAuthErrorPayload(requery.status, requery.parsed, requery.raw)) {
        const item = {
          at,
          date,
          ok: false,
          status: 'auth_expired',
          message: '登录态已失效，请重新打开「提现笔笔省」小程序刷新 session-token',
        };
        await recordRunResult(ctx, item, null, nowMs);
        makeNotify(ctx, notify, `${MODULE_NAME} · 登录失效`, item.message, true, secrets);
        return item;
      }
      const freshTarget = pickPlatformCoupon(requery.parsed);
      if (freshTarget?.is_claimed === true) {
        const balance = await fetchBalanceSafely(ctx, baseHeaders, secrets);
        const stats = { ...(balance || {}), couponName, faceValueYuan };
        const balPart = balance?.balanceYuan ? ` · 免费额度 ${balance.balanceYuan} 元` : '';
        const item = {
          at,
          date,
          ok: true,
          status: 'already_claimed',
          message: `今日已领取 ${couponName}${balPart}`,
        };
        await recordRunResult(ctx, item, stats, nowMs);
        makeNotify(ctx, notify, `${MODULE_NAME} · 今日已领`, item.message, false, secrets);
        return item;
      }
      const freshExp = String(requery.parsed?.data?.exposure_token || '').trim();
      if (freshExp) {
        claimRes = await executeClaimOnce(freshExp, nowMs + RETRY_DELAY_MS);
      }
    } catch (err) {
      const item = {
        at,
        date,
        ok: false,
        status: 'network_error',
        message: `刷新领取参数网络异常：${redact(err?.message || err, secrets)}`,
      };
      await recordRunResult(ctx, item, null, nowMs);
      makeNotify(ctx, notify, `${MODULE_NAME} · 网络异常`, item.message, true, secrets);
      return item;
    }
  }

  if (isAuthErrorPayload(claimRes.status, claimRes.parsed, claimRes.raw)) {
    const item = {
      at,
      date,
      ok: false,
      status: 'auth_expired',
      message: '登录态已失效，请重新打开「提现笔笔省」小程序刷新 session-token',
    };
    await recordRunResult(ctx, item, null, nowMs);
    makeNotify(ctx, notify, `${MODULE_NAME} · 登录失效`, item.message, true, secrets);
    return item;
  }

  if (claimRes.status >= 200 && claimRes.status < 300 && claimRes.parsed?.errcode === 0) {
    const claimedInfo = claimRes.parsed?.data?.coupon_item?.coupon_info || couponInfo;
    const finalName = String(claimedInfo.name || couponName);
    const finalFaceYuan = formatFenToYuan(claimedInfo.face_value ?? faceValue);
    const balance = await fetchBalanceSafely(ctx, baseHeaders, secrets);
    const stats = { ...(balance || {}), couponName: finalName, faceValueYuan: finalFaceYuan };
    const balPart = balance?.balanceYuan ? ` · 免费额度 ${balance.balanceYuan} 元` : '';
    const item = {
      at,
      date,
      ok: true,
      status: 'success',
      message: `领取成功：${finalName}${balPart}`,
    };
    await recordRunResult(ctx, item, stats, nowMs);
    makeNotify(ctx, notify, `${MODULE_NAME} · 领取成功`, item.message, false, secrets);
    return item;
  }

  const errcode = claimRes.parsed?.errcode;
  const msg = claimRes.parsed?.msg || `HTTP ${claimRes.status || 'error'}`;
  const item = {
    at,
    date,
    ok: false,
    status: 'error',
    message: `领取失败（${errcode ?? claimRes.status}）：${redact(msg, secrets)}`,
  };
  await recordRunResult(ctx, item, null, nowMs);
  makeNotify(ctx, notify, `${MODULE_NAME} · 领取失败`, item.message, true, secrets);
  return item;
}

export async function getStatusSnapshot(ctx = {}, nowMs = Date.now()) {
  const envToken = getEnvString(ctx, SETTINGS.sessionToken);
  const storedToken = await storageGet(ctx, KEYS.sessionToken) || '';
  const hasAuth = Boolean(envToken || storedToken);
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

  let badgeLabel = '待领取';
  let badgeTone = 'warn';
  if (validity.checkedInToday) {
    badgeLabel = '今日已领';
    badgeTone = 'ok';
  } else if (authExpired) {
    badgeLabel = '登录失效';
    badgeTone = 'error';
  } else if (validity.refetchFailed) {
    badgeLabel = '已过期·失败';
    badgeTone = 'error';
  } else if (validity.todayFailed) {
    badgeLabel = lastResult?.status === 'missing_auth' ? '未登录' : '领取异常';
    badgeTone = 'error';
  } else if (!hasAuth) {
    badgeLabel = '未捕获';
    badgeTone = 'error';
  } else if (validity.isExpired) {
    badgeLabel = '数据已过期';
    badgeTone = 'warn';
  }

  const secrets = [envToken, storedToken, getEnvString(ctx, SETTINGS.syncCode)];
  const lastSuccessTimeShort = Number.isFinite(validity.successAtMs)
    ? (validity.successDate === validity.todayDate ? formatUtc8(validity.successAtMs).slice(11) : formatUtc8(validity.successAtMs).slice(5))
    : '--';
  const todayStatusText = validity.checkedInToday
    ? (lastStats?.couponName ? `已领 ${lastStats.couponName}` : '今日已领取')
    : authExpired
      ? '登录态已失效，请重新打开小程序'
      : plannedTime
        ? `今日计划 ${plannedTime} 领取`
        : (validity.todayFailed ? redact(lastResult?.message || '今日异常', secrets).slice(0, 60) : '今日尚未执行');
  const authStatus = authExpired ? '已失效（请重新打开小程序）' : hasAuth ? '已捕获' : '未捕获登录态';
  const authShortStatus = authExpired ? '已失效' : hasAuth ? '已捕获' : '未捕获';
  const authTone = authExpired ? 'error' : hasAuth ? 'ok' : 'error';
  const balanceText = lastStats?.balanceYuan ? `${lastStats.balanceYuan} 元` : '--';
  const todayCouponText = lastStats?.couponName
    ? (lastStats.faceValueYuan ? `${lastStats.couponName}（${lastStats.faceValueYuan} 元）` : lastStats.couponName)
    : (lastStats?.faceValueYuan ? `${lastStats.faceValueYuan} 元` : '--');
  const syncConfigured = Boolean(getSyncConfig(ctx));
  const syncStatus = syncConfigured ? (await storageGet(ctx, KEYS.syncStatus) || 'ready') : 'disabled';

  return {
    module: MODULE_ID,
    name: MODULE_NAME,
    hasAuth,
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
    balanceText,
    todayCouponText,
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
    ? '<div class="banner error">登录态已失效，请重新打开微信支付「提现笔笔省」小程序刷新 session-token。</div>'
    : (s.checkedInToday ? '<div class="banner ok">今日提现券已领取，当前数据有效。</div>' : '');
  const dataDate = formatUtc8Seconds(s.lastSuccess?.at ? Date.parse(s.lastSuccess.at) : NaN) || s.lastSuccess?.date || '暂无';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${escapeHtml(title)}</title>
<style>:root{color-scheme:light dark;--bg:#f6f7fb;--card:#fff;--fg:#111827;--muted:#6b7280;--bd:#e5e7eb;--accent:#16a34a}@media(prefers-color-scheme:dark){:root{--bg:#111318;--card:#1b1f27;--fg:#f3f4f6;--muted:#9ca3af;--bd:#2b313d;--accent:#22c55e}}body{margin:0;padding:20px 16px;font-family:-apple-system,sans-serif;background:var(--bg);color:var(--fg)}.wrap{max-width:480px;margin:0 auto}.card{background:var(--card);border:1px solid var(--bd);border-radius:14px;padding:18px}h1{font-size:18px;margin:0 0 12px}.banner{padding:10px 12px;border-radius:10px;font-size:14px;font-weight:600;margin-bottom:14px}.banner.ok,.ok{color:#15803d}.banner.ok{background:rgba(21,128,61,.12)}.warn{color:#b45309}.banner.error,.error{color:#b91c1c}.banner.error{background:rgba(185,28,28,.12)}.row{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid var(--bd);font-size:14px}.row:last-of-type{border-bottom:none}.k{color:var(--muted)}.v{text-align:right;font-weight:500}.actions{display:flex;gap:10px;margin-top:16px}a.btn{flex:1;text-align:center;padding:10px;border-radius:10px;text-decoration:none;font-size:14px;font-weight:600;background:var(--accent);color:#fff}a.btn.sec{background:transparent;color:var(--fg);border:1px solid var(--bd)}</style></head>
<body><div class="wrap"><div class="card"><h1>${escapeHtml(title)}</h1>${banner}
<div class="row"><span class="k">数据状态</span><span class="v ${escapeHtml(s.badgeTone)}">${escapeHtml(s.validityLabel)}</span></div>
<div class="row"><span class="k">数据日期</span><span class="v">${escapeHtml(dataDate)}</span></div>
<div class="row"><span class="k">今日券额</span><span class="v">${escapeHtml(s.todayCouponText)}</span></div>
<div class="row"><span class="k">免费额度</span><span class="v">${escapeHtml(s.balanceText)}</span></div>
<div class="row"><span class="k">登录态</span><span class="v ${escapeHtml(s.authTone)}">${escapeHtml(s.authStatus)}</span></div>
<div class="row"><span class="k">随机调度</span><span class="v">${s.randomScheduleEnabled ? escapeHtml(`开启（${s.randomWindow}${s.plannedTime ? ' · 今日 ' + s.plannedTime : ''}）`) : '关闭'}</span></div>
<div class="row"><span class="k">同步状态</span><span class="v">${s.syncConfigured ? escapeHtml(s.syncStatus) : '仅本地'}</span></div>
<div class="row"><span class="k">上次成功</span><span class="v">${escapeHtml(s.lastSuccessSummary)}</span></div>
<div class="row"><span class="k">最近结果</span><span class="v">${escapeHtml(s.lastSummary)}</span></div>
<div class="actions"><a class="btn" href="${VIRTUAL_CHECKIN_URL}">立即领券</a><a class="btn sec" href="${VIRTUAL_CHECKIN_URL}?force=1">强刷</a><a class="btn sec" href="${VIRTUAL_STATUS_URL}">刷新</a></div>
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
  const accentFg = { light: '#15803D', dark: '#4ADE80' };

  if (family === 'accessoryInline') {
    const label = snap.balanceText !== '--' ? `${MODULE_NAME} ${snap.balanceText}` : `${MODULE_NAME} · ${snap.badgeLabel}`;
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
          { type: 'image', src: 'sf-symbol:ticket.fill', width: 20, height: 20, color: '#FFFFFF' },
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
        makeText(`额度：${snap.balanceText} · ${snap.authShortStatus}`, { size: 10 }, '#FFFFFF', { opacity: 0.50 }),
      ],
    };
  }

  const isSmall = family === 'systemSmall';
  const isLarge = family === 'systemLarge' || family === 'systemExtraLarge';
  const syncBadge = snap.syncConfigured
    ? (snap.syncStatus === 'synced' ? 'Davflare 已同步' : snap.syncStatus === 'unauthorized' ? 'Davflare 未授权' : 'Davflare 同步')
    : '';
  const footerLeft = isSmall
    ? (syncBadge || (snap.randomScheduleEnabled ? '随机窗口领券' : '定时领券'))
    : (syncBadge ? `每日自动领券 · ${syncBadge}` : (snap.randomScheduleEnabled ? `随机窗口 ${snap.randomWindow}` : '按 Cron 定时执行'));

  const rows = isSmall
    ? [
      makeText(snap.todayStatusText, { size: 12, weight: 'semibold' }, badgeTone.fg, { maxLines: 2 }),
      makeText(`额度：${snap.balanceText}`, { size: 10, weight: 'medium', family: 'Menlo' }, primaryFg),
      makeText(`凭证：${snap.authShortStatus}`, { size: 10 }, authTone.fg),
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
          makeText('免费额度', { size: 12 }, secondaryFg),
          { type: 'spacer' },
          makeText(snap.balanceText, { size: isLarge ? 14 : 12, weight: 'semibold', family: 'Menlo' }, primaryFg, { textAlign: 'right' }),
        ],
      },
      {
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        gap: 8,
        children: [
          makeText('登录凭证', { size: 12 }, secondaryFg),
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
          { type: 'image', src: 'sf-symbol:ticket.fill', width: isSmall ? 14 : 16, height: isSmall ? 14 : 16, color: accentFg },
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

  if (mode === 'capture-request') {
    return handleCaptureRequest(ctx, nowMs);
  }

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
            body: renderHtmlPage(`${MODULE_NAME} · 今日已领取（复用缓存）`, snap),
          };
        return respondPayload(ctx, payload);
      }
    }
    const result = await runClaim(ctx, { nowMs, randomFn, sleepFn, notify: notifyCheckin });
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
    return runClaim(ctx, { nowMs, randomFn, sleepFn, notify: notifyCheckin });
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
    return runClaim(ctx, { nowMs, randomFn, sleepFn, notify: notifyCheckin });
  }

  const snap = await getStatusSnapshot(ctx, nowMs);
  return buildWidgetFromSnapshot(snap, family, nowMs);
}
