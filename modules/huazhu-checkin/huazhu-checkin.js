const API_BASE = 'https://appgw.huazhu.com';
const SIGN_HEADER_URL = `${API_BASE}/game/sign_header`;
const SIGN_IN_URL = `${API_BASE}/game/sign_in`;
const VIRTUAL_STATUS_URL = `${API_BASE}/__egern/status`;
const VIRTUAL_CHECKIN_URL = `${API_BASE}/__egern/checkin`;

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.50 NetType/WIFI Language/zh_CN miniProgram/wx286efc12868f2559';
const DEFAULT_CLIENT_PLATFORM = 'WX-MP';
const HTTP_TIMEOUT_MS = 15000;

const SETTINGS = {
  captureEnabled: 'HUAZHU_CAPTURE',
  captureNotify: 'HUAZHU_CAPTURE_NOTIFY',
  checkinEnabled: 'HUAZHU_CHECKIN_ENABLED',
  checkinNotify: 'HUAZHU_CHECKIN_NOTIFY',
  randomSchedule: 'HUAZHU_RANDOM_SCHEDULE',
  randomWindow: 'HUAZHU_RANDOM_WINDOW',
  userTokenEnv: 'HUAZHU_USER_TOKEN',
  deviceTokenEnv: 'HUAZHU_DEVICE_TOKEN',
  policy: 'HUAZHU_POLICY',
  syncCode: 'HUAZHU_SYNC_CODE',
  syncUrl: 'HUAZHU_SYNC_URL',
};

const SYNC_MODULE_ID = 'huazhu-checkin';
const DEFAULT_SYNC_URL = 'https://davflare.anixuan.org';
const SYNC_SCHEMA_VERSION = 1;
const SYNC_HTTP_TIMEOUT_MS = 8000;

const KEYS = {
  cookies: 'huazhu.cookies',
  deviceToken: 'huazhu.device_token',
  userAgent: 'huazhu.user_agent',
  clientPlatform: 'huazhu.client_platform',
  authUpdatedAt: 'huazhu.auth_updated_at',
  lastResult: 'huazhu.last_result',
  lastSuccess: 'huazhu.last_success',
  lastStats: 'huazhu.last_stats',
  dailyPlan: 'huazhu.daily_plan',
  captureNoticeState: 'huazhu.capture_notice_state',
  captureCompleteness: 'huazhu.capture_completeness',
  syncStatus: 'huazhu.sync_status',
  lastSyncedSig: 'huazhu.last_synced_sig',
};
const DEFAULT_RANDOM_WINDOW = '08-11';
const MAX_JITTER_SEC = 14;

function parseRandomWindow(raw) {
  const text = String(raw || '').trim();
  const match = text.match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
  if (match) {
    const startHour = Number(match[1]);
    const endHour = Number(match[2]);
    if (
      Number.isInteger(startHour) &&
      Number.isInteger(endHour) &&
      startHour >= 0 &&
      endHour <= 24 &&
      startHour < endHour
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

function getUtc8DayStartMs(nowMs) {
  const dateStr = formatUtc8(nowMs).slice(0, 10);
  return Date.parse(`${dateStr}T00:00:00+08:00`);
}

async function getOrCreateDailyPlan(ctx, nowMs, randomFn = Math.random) {
  const todayDate = formatUtc8(nowMs).slice(0, 10);
  const window = parseRandomWindow(getEnvString(ctx, SETTINGS.randomWindow));
  const cached = await readJSON(ctx, KEYS.dailyPlan, null);
  if (
    cached &&
    cached.date === todayDate &&
    cached.window === window.key &&
    Number.isFinite(cached.targetAtMs)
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

  return checkin(ctx, { manual: false, nowMs });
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
  return values && values.length ? String(values[0]) : '';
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

function isHuazhuURL(url) {
  return /^https:\/\/appgw\.huazhu\.com(?:\/|$)/i.test(String(url || ''));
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
    if (pair) {
      jar[pair.name] = pair.value;
      updated = true;
    }
  }
  return updated;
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

function redactSyncSecret(text, secret) {
  const out = String(text ?? '');
  if (!secret || !out.includes(secret)) return out;
  return out.split(secret).join('***');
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

function toFiniteNumber(value) {
  return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))
    ? Number(value)
    : null;
}

function sanitizeSyncStats(stats) {
  if (!stats || typeof stats !== 'object') return null;
  const clean = {};
  const memberPoint = toFiniteNumber(stats.memberPoint);
  const yearSignInCount = toFiniteNumber(stats.yearSignInCount);
  const lastPoint = toFiniteNumber(stats.lastPoint);
  if (memberPoint !== null) clean.memberPoint = memberPoint;
  if (yearSignInCount !== null) clean.yearSignInCount = yearSignInCount;
  if (lastPoint !== null) clean.lastPoint = lastPoint;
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

function buildSyncPayload({
  lastSuccess = null,
  lastStats = null,
  cookies = null,
  deviceToken = '',
  userAgent = '',
  clientPlatform = '',
  authUpdatedAt = '',
  nowMs = Date.now(),
  secret = '',
}) {
  const cleanSuccess = sanitizeSyncSuccessRecord(lastSuccess, secret);
  const cleanStats = sanitizeSyncStats(lastStats);
  const cleanCookies = sanitizeSyncCookies(cookies);
  const cleanDevice = typeof deviceToken === 'string' ? deviceToken.trim() : '';
  const cleanUA = typeof userAgent === 'string' ? userAgent.trim() : '';
  const cleanPlatform = typeof clientPlatform === 'string' ? clientPlatform.trim() : '';
  if (!cleanSuccess && !cleanCookies && !cleanDevice) return null;

  const cookieCount = cleanCookies ? Object.keys(cleanCookies).length : 0;
  const hasAuth = Boolean(cleanCookies && cleanCookies.userToken);
  const updatedAt = new Date(nowMs).toISOString();
  const authAtMs = parseTimestampMs(authUpdatedAt);
  const cleanAuthUpdatedAt = (cleanCookies || cleanDevice)
    ? (Number.isFinite(authAtMs) ? new Date(authAtMs).toISOString() : updatedAt)
    : null;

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
      deviceToken: cleanDevice || null,
      userAgent: cleanUA || null,
      clientPlatform: cleanPlatform || null,
      authUpdatedAt: cleanAuthUpdatedAt,
    },
  };
}

function parseRemoteSyncSnapshot(rawText, secret = '') {
  if (typeof rawText !== 'string' || !rawText.trim()) return null;
  let parsed;
  try { parsed = JSON.parse(rawText); } catch { return null; }
  if (!parsed || typeof parsed !== 'object') return null;
  const payload = (parsed.ok === true && parsed.data && typeof parsed.data === 'object') ? parsed.data : parsed;
  if (!payload || typeof payload !== 'object' || payload.version !== SYNC_SCHEMA_VERSION) return null;

  const lastSuccess = sanitizeSyncSuccessRecord(payload.lastSuccess, secret);
  const lastStats = sanitizeSyncStats(payload.lastStats);
  const cookies = sanitizeSyncCookies(payload.cookies);
  const deviceToken = typeof payload.deviceToken === 'string' ? payload.deviceToken.trim() : '';
  const userAgent = typeof payload.userAgent === 'string' ? payload.userAgent.trim() : '';
  const clientPlatform = typeof payload.clientPlatform === 'string' ? payload.clientPlatform.trim() : '';
  if (!lastSuccess && !cookies && !deviceToken) return null;

  const updatedAtMs = parseTimestampMs(payload.updatedAt);
  const updatedAt = Number.isFinite(updatedAtMs) ? new Date(updatedAtMs).toISOString() : (lastSuccess?.at || new Date().toISOString());
  const authAtMs = parseTimestampMs(payload.authUpdatedAt);
  const authUpdatedAt = Number.isFinite(authAtMs) ? new Date(authAtMs).toISOString() : updatedAt;
  return { lastSuccess, lastStats, cookies, deviceToken, userAgent, clientPlatform, authUpdatedAt, updatedAt };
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
    if (!snapshot) {
      return { used: false, updatedLocal: false, unauthorized: false, reason: 'invalid_snapshot' };
    }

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

    const localJar = await readJSON(ctx, KEYS.cookies, {});
    const localHasUserToken = Boolean(localJar && localJar.userToken);
    const localAuthTs = parseTimestampMs(await storageGet(ctx, KEYS.authUpdatedAt, ''));
    const remoteAuthTs = parseTimestampMs(snapshot.authUpdatedAt);
    if ((snapshot.cookies || snapshot.deviceToken) && (!localHasUserToken || remoteAuthTs > localAuthTs)) {
      if (snapshot.cookies) await writeJSON(ctx, KEYS.cookies, snapshot.cookies);
      if (snapshot.deviceToken) await storageSet(ctx, KEYS.deviceToken, snapshot.deviceToken);
      if (snapshot.userAgent) await storageSet(ctx, KEYS.userAgent, snapshot.userAgent);
      if (snapshot.clientPlatform) await storageSet(ctx, KEYS.clientPlatform, snapshot.clientPlatform);
      await storageSet(ctx, KEYS.authUpdatedAt, snapshot.authUpdatedAt);
      updatedLocal = true;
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
  const authUpdatedAt = await storageGet(ctx, KEYS.authUpdatedAt, '');
  const payload = buildSyncPayload({
    lastSuccess,
    lastStats,
    cookies: await readJSON(ctx, KEYS.cookies, null),
    deviceToken: await storageGet(ctx, KEYS.deviceToken, ''),
    userAgent: await storageGet(ctx, KEYS.userAgent, ''),
    clientPlatform: await storageGet(ctx, KEYS.clientPlatform, ''),
    authUpdatedAt,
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
    const syncedSig = computeLocalSyncSignature(lastSuccess, authUpdatedAt);
    if (syncedSig) await storageSet(ctx, KEYS.lastSyncedSig, syncedSig);
    return { uploaded: true, status };
  } catch {
    return { uploaded: false, reason: 'network_error' };
  }
}

async function mergeCookieHeaders(ctx, cookieHeaders) {
  if (!Array.isArray(cookieHeaders) || cookieHeaders.length === 0) return false;
  const jar = await readJSON(ctx, KEYS.cookies, {});
  let changed = false;
  for (const headerStr of cookieHeaders) {
    if (parseCookieStringIntoJar(headerStr, jar)) {
      changed = true;
    }
  }
  if (changed) {
    await writeJSON(ctx, KEYS.cookies, jar);
    await storageSet(ctx, KEYS.authUpdatedAt, new Date().toISOString());
  }
  return changed;
}

async function mergeSetCookies(ctx, setCookieHeaders) {
  if (!Array.isArray(setCookieHeaders) || setCookieHeaders.length === 0) return false;
  const jar = await readJSON(ctx, KEYS.cookies, {});
  let changed = false;
  for (const raw of setCookieHeaders) {
    const pair = parseCookiePair(raw);
    if (!pair) continue;
    const maxAge = String(raw).match(/;\s*max-age\s*=\s*(-?\d+)/i);
    const expires = String(raw).match(/;\s*expires\s*=\s*([^;]+)/i);
    const isExpired =
      (maxAge && Number(maxAge[1]) <= 0) ||
      (expires && Number.isFinite(Date.parse(expires[1])) && Date.parse(expires[1]) <= Date.now());
    if (isExpired) {
      if (Object.prototype.hasOwnProperty.call(jar, pair.name)) {
        delete jar[pair.name];
        changed = true;
      }
    } else if (jar[pair.name] !== pair.value) {
      jar[pair.name] = pair.value;
      changed = true;
    }
  }
  if (changed) {
    await writeJSON(ctx, KEYS.cookies, jar);
    await storageSet(ctx, KEYS.authUpdatedAt, new Date().toISOString());
  }
  return changed;
}

function safeNotify(ctx, options) {
  if (!ctx || typeof ctx.notify !== 'function') return;
  try {
    ctx.notify(options);
  } catch {
    // 忽略通知接口异常
  }
}

async function buildEffectiveAuth(ctx) {
  const storedJar = await readJSON(ctx, KEYS.cookies, {});
  const effectiveJar = storedJar && typeof storedJar === 'object' ? { ...storedJar } : {};

  const envToken = getEnvString(ctx, SETTINGS.userTokenEnv);
  if (envToken) {
    if (envToken.includes('=')) {
      const tempJar = {};
      parseCookieStringIntoJar(envToken, tempJar);
      Object.assign(effectiveJar, tempJar);
    } else {
      effectiveJar.userToken = envToken;
    }
  }

  const storedDeviceToken = await storageGet(ctx, KEYS.deviceToken, '');
  const envDeviceToken = getEnvString(ctx, SETTINGS.deviceTokenEnv);
  const deviceToken = envDeviceToken || storedDeviceToken;

  const userToken = typeof effectiveJar.userToken === 'string' ? effectiveJar.userToken.trim() : '';
  const cookieHeader = Object.entries(effectiveJar)
    .filter(([name, value]) => name && value != null && String(value) !== '')
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');

  return {
    hasUserToken: Boolean(userToken),
    hasDeviceToken: Boolean(deviceToken),
    deviceToken,
    cookieHeader,
    cookieCount: Object.keys(effectiveJar).length,
  };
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

function huazhuCaptureSnapshot(jar, deviceToken) {
  const safeJar = jar && typeof jar === 'object' ? jar : {};
  const userToken = typeof safeJar.userToken === 'string' ? safeJar.userToken.trim() : '';
  const dt = typeof deviceToken === 'string' ? deviceToken.trim() : '';
  const state = (userToken && dt) ? 'complete' : ((userToken || dt) ? 'partial' : 'none');
  const fp = state === 'none' ? '' : captureFingerprint({ userToken, deviceToken: dt });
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

async function notifyCaptureState(ctx, prevSnap) {
  const storedJar = await readJSON(ctx, KEYS.cookies, {});
  const storedDeviceToken = await storageGet(ctx, KEYS.deviceToken, '');
  const nextSnap = huazhuCaptureSnapshot(storedJar, storedDeviceToken);
  if (nextSnap.state === 'none') return nextSnap;

  await storageSet(ctx, KEYS.captureCompleteness, nextSnap.state);
  const safePrev = prevSnap || { state: 'none', fp: '' };
  await emitUnifiedCaptureNotice(ctx, safePrev, nextSnap, {
    partial: {
      title: '华住会登录态抓取进行中',
      body: '已捕获部分登录态；请在华住会小程序签到页点击一次「签到」以补齐 userToken 与 deviceToken。',
      sound: false,
      duration: 10,
    },
    complete: {
      title: '华住会登录态抓取完成',
      body: 'userToken 与设备指纹（deviceToken）均已捕获并保存。',
      sound: false,
      duration: 8,
    },
    updated: {
      title: '华住会登录态已更新',
      body: '检测到登录凭证或设备指纹变化，已自动更新本地存储。',
      sound: false,
      duration: 6,
    },
  });
  return nextSnap;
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

function extractDeviceTokenFromUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    if (parsed.pathname !== '/game/sign_in') return '';
    const token = parsed.searchParams.get('deviceToken');
    return typeof token === 'string' ? token.trim() : '';
  } catch {
    return '';
  }
}

/**
 * 捕获 appgw.huazhu.com 请求中的多段 HTTP/2 Cookie、客户端头与 /game/sign_in 的 deviceToken。
 */
export async function captureRequest(ctx) {
  if (!settingEnabled(ctx, SETTINGS.captureEnabled)) return;
  const request = ctx?.request;
  if (!request || !isHuazhuURL(request.url)) return;

  const prevJar = await readJSON(ctx, KEYS.cookies, {});
  const prevDeviceToken = await storageGet(ctx, KEYS.deviceToken, '');
  const prevSnap = huazhuCaptureSnapshot(prevJar, prevDeviceToken);

  const cookieHeaders = getHeader(request.headers, 'cookie') || [];
  let changed = await mergeCookieHeaders(ctx, cookieHeaders);

  const userAgent = firstHeader(request.headers, 'user-agent').trim();
  if (userAgent) {
    await storageSet(ctx, KEYS.userAgent, userAgent);
  }
  const clientPlatform = firstHeader(request.headers, 'client-platform').trim();
  if (clientPlatform) {
    await storageSet(ctx, KEYS.clientPlatform, clientPlatform);
  }

  const deviceToken = extractDeviceTokenFromUrl(request.url);
  if (deviceToken && deviceToken !== prevDeviceToken) {
    await storageSet(ctx, KEYS.deviceToken, deviceToken);
    await storageSet(ctx, KEYS.authUpdatedAt, new Date().toISOString());
    changed = true;
  }

  const nextSnap = await notifyCaptureState(ctx, prevSnap);
  const meaningfulChanged = prevSnap.state !== nextSnap.state || prevSnap.fp !== nextSnap.fp;
  if ((changed || meaningfulChanged) && meaningfulChanged && nextSnap.state !== 'none') {
    await pushRemoteCache(ctx, await readJSON(ctx, KEYS.lastSuccess, null), await readJSON(ctx, KEYS.lastStats, null));
  }
}

/**
 * 合并响应 Set-Cookie（含过期移除），确保会话 Cookie 与本地同步。
 */
export async function captureResponseCookie(ctx) {
  if (!settingEnabled(ctx, SETTINGS.captureEnabled)) return;
  const response = ctx?.response;
  if (!response) return;
  const prevJar = await readJSON(ctx, KEYS.cookies, {});
  const prevDeviceToken = await storageGet(ctx, KEYS.deviceToken, '');
  const prevSnap = huazhuCaptureSnapshot(prevJar, prevDeviceToken);

  const changed = await mergeSetCookies(ctx, getHeader(response.headers, 'set-cookie'));
  const nextSnap = await notifyCaptureState(ctx, prevSnap);
  const meaningfulChanged = prevSnap.state !== nextSnap.state || prevSnap.fp !== nextSnap.fp;
  if (changed && meaningfulChanged && nextSnap.state !== 'none') {
    await pushRemoteCache(ctx, await readJSON(ctx, KEYS.lastSuccess, null), await readJSON(ctx, KEYS.lastStats, null));
  }
}

function isHttpSuccess(response) {
  const status = Number(response?.status);
  return Number.isFinite(status) && status >= 200 && status < 300;
}

function sanitizeMessage(rawMsg, fallback = '未知错误') {
  const text = String(rawMsg || '').trim();
  if (!text) return fallback;
  // 防止意外回显较长令牌或 cookie 片段
  return text.replace(/userToken\s*=\s*[^;\s]+/gi, 'userToken=***').slice(0, 120);
}

function isAuthExpiredError(status, parsed) {
  if (status === 401 || status === 403) return true;
  const code = Number(parsed?.code);
  if (code === 401 || code === 403 || code === 40001) return true;
  const msg = `${parsed?.message || ''} ${parsed?.responseDes || ''}`;
  return /未登录|登录.*过期|登录.*失效|token.*失效|请先登录|unauthorized/i.test(msg);
}

function isAlreadySignedMessage(parsed) {
  const msg = `${parsed?.message || ''} ${parsed?.responseDes || ''}`;
  return /已签到|重复签到|请勿重复/i.test(msg);
}

function formatUtc8(ms) {
  if (!Number.isFinite(ms)) return '--';
  const d = new Date(ms + 8 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

async function buildApiHeaders(ctx, cookieHeader) {
  const userAgent = (await storageGet(ctx, KEYS.userAgent, '')) || DEFAULT_USER_AGENT;
  const clientPlatform = (await storageGet(ctx, KEYS.clientPlatform, '')) || DEFAULT_CLIENT_PLATFORM;
  const headers = {
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'zh-CN,zh-Hans;q=0.9',
    Origin: 'https://cdn.huazhu.com',
    Referer: 'https://cdn.huazhu.com/',
    'client-platform': clientPlatform,
    'User-Agent': userAgent,
  };
  if (cookieHeader) {
    headers.Cookie = cookieHeader;
  }
  return headers;
}

function buildHttpOptions(ctx, headers) {
  const options = {
    headers,
    timeout: HTTP_TIMEOUT_MS,
  };
  const policy = getEnvString(ctx, SETTINGS.policy);
  if (policy) options.policy = policy;
  return options;
}

function extractStats(content, prevStats = {}) {
  if (!content || typeof content !== 'object') return prevStats || {};
  const next = { ...(prevStats || {}) };
  const point = toFiniteNumber(content.point);
  const activityPoints = toFiniteNumber(content.activityPoints);
  const againSignInDays = toFiniteNumber(content.againSignInDays);
  const yearSignInCount = toFiniteNumber(content.yearSignInCount);
  const memberPoint = toFiniteNumber(content.memberPoint);
  const prevMemberPoint = toFiniteNumber(prevStats?.memberPoint);
  if (point !== null) next.point = point;
  if (activityPoints !== null) next.activityPoints = activityPoints;
  if (againSignInDays !== null) next.againSignInDays = againSignInDays;
  if (yearSignInCount !== null) next.yearSignInCount = yearSignInCount;
  if (memberPoint !== null) {
    next.memberPoint = memberPoint;
  } else if (content.signResult === true && prevMemberPoint !== null && point !== null) {
    next.memberPoint = prevMemberPoint + point;
  }
  return next;
}

async function recordAndNotify(ctx, record, { manual, notifyTitle }) {
  await writeJSON(ctx, KEYS.lastResult, record);
  if (record?.ok === true) {
    await writeJSON(ctx, KEYS.lastSuccess, record);
    await pushRemoteCache(ctx, record, await readJSON(ctx, KEYS.lastStats, null));
  }
  if (manual || settingEnabled(ctx, SETTINGS.checkinNotify)) {
    safeNotify(ctx, {
      title: notifyTitle || '华住会每日签到',
      body: record.message,
      sound: record.ok === false,
      duration: record.ok === false ? 8 : 5,
    });
  }
  return record;
}

/**
 * 执行华住会签到流程：先请求 /game/sign_header 检查今日状态，未签时再请求 /game/sign_in。
 */
export async function checkin(ctx, options = {}) {
  const { manual = false, nowMs = Date.now() } = options;
  if (!manual && !settingEnabled(ctx, SETTINGS.checkinEnabled)) {
    return { skipped: true, reason: 'disabled' };
  }

  const dateStr = formatUtc8(nowMs).slice(0, 10);
  const atIso = new Date(nowMs).toISOString();

  let auth = await buildEffectiveAuth(ctx);
  if (!auth.hasUserToken && getSyncConfig(ctx)) {
    const pulled = await pullRemoteCache(ctx, nowMs);
    if (pulled.updatedLocal) auth = await buildEffectiveAuth(ctx);
  }
  if (!auth.hasUserToken) {
    return recordAndNotify(
      ctx,
      {
        at: atIso,
        date: dateStr,
        ok: false,
        status: 'missing',
        message: '未捕获到华住会登录态，请开启 MITM 后打开华住会微信小程序签到页并点击签到一次',
      },
      { manual, notifyTitle: '华住会每日签到 · 缺少登录态' },
    );
  }

  if (!ctx?.http || typeof ctx.http.get !== 'function') {
    throw new Error('缺少 ctx.http.get 运行环境');
  }

  const headers = await buildApiHeaders(ctx, auth.cookieHeader);
  const httpOptions = buildHttpOptions(ctx, headers);
  let stats = await readJSON(ctx, KEYS.lastStats, {});

  // Step 1: 预检今日签到状态
  const headerResp = await ctx.http.get(SIGN_HEADER_URL, httpOptions);
  await mergeSetCookies(ctx, getHeader(headerResp?.headers, 'set-cookie'));
  const headerStatus = Number(headerResp?.status);
  const headerRaw = await readBodyTextSafe(headerResp);
  const headerJson = parseJsonSafe(headerRaw);

  if (isAuthExpiredError(headerStatus, headerJson)) {
    return recordAndNotify(
      ctx,
      {
        at: atIso,
        date: dateStr,
        ok: false,
        status: 'expired',
        message: '华住会登录态已过期，请重新打开华住会微信小程序签到页刷新登录态',
      },
      { manual, notifyTitle: '华住会每日签到 · 登录态已过期' },
    );
  }

  if (!isHttpSuccess(headerResp)) {
    const errMsg = sanitizeMessage(headerJson?.message || headerJson?.responseDes || `HTTP ${headerStatus || '异常'}`);
    return recordAndNotify(
      ctx,
      {
        at: atIso,
        date: dateStr,
        ok: false,
        status: 'error',
        message: `查询签到状态失败：${errMsg}`,
      },
      { manual, notifyTitle: '华住会每日签到失败' },
    );
  }

  if (!headerJson || typeof headerJson !== 'object') {
    return recordAndNotify(
      ctx,
      {
        at: atIso,
        date: dateStr,
        ok: false,
        status: 'error',
        message: '华住会签到状态接口返回非 JSON 数据',
      },
      { manual, notifyTitle: '华住会每日签到失败' },
    );
  }

  if (headerJson.code !== 200) {
    if (isAlreadySignedMessage(headerJson)) {
      return recordAndNotify(
        ctx,
        {
          at: atIso,
          date: dateStr,
          ok: true,
          status: 'already',
          alreadySignedIn: true,
          message: '今日已签到，无需重复领取',
        },
        { manual, notifyTitle: '华住会每日签到' },
      );
    }
    const errMsg = sanitizeMessage(headerJson.message || headerJson.responseDes || `业务错误 (${headerJson.code})`);
    return recordAndNotify(
      ctx,
      {
        at: atIso,
        date: dateStr,
        ok: false,
        status: 'error',
        message: `查询签到状态失败：${errMsg}`,
      },
      { manual, notifyTitle: '华住会每日签到失败' },
    );
  }

  const headerContent = headerJson.content;
  if (headerContent && typeof headerContent === 'object') {
    stats = extractStats(headerContent, stats);
    await writeJSON(ctx, KEYS.lastStats, stats);

    if (headerContent.signToday === true) {
      const extraParts = [];
      if (Number.isFinite(stats.memberPoint)) extraParts.push(`当前积分 ${stats.memberPoint}`);
      if (Number.isFinite(stats.yearSignInCount)) extraParts.push(`年度累计 ${stats.yearSignInCount} 次`);
      const suffix = extraParts.length ? `（${extraParts.join('，')}）` : '';
      return recordAndNotify(
        ctx,
        {
          at: atIso,
          date: dateStr,
          ok: true,
          status: 'already',
          alreadySignedIn: true,
          point: Number.isFinite(stats.point) ? stats.point : null,
          memberPoint: Number.isFinite(stats.memberPoint) ? stats.memberPoint : null,
          yearSignInCount: Number.isFinite(stats.yearSignInCount) ? stats.yearSignInCount : null,
          message: `今日已签到，无需重复领取${suffix}`,
        },
        { manual, notifyTitle: '华住会每日签到' },
      );
    }
  }

  // Step 2: 发起签到请求
  const unixSec = Math.floor(nowMs / 1000);
  const queryParts = [`date=${encodeURIComponent(String(unixSec))}`];
  if (auth.deviceToken) {
    queryParts.push(`deviceToken=${encodeURIComponent(auth.deviceToken)}`);
  }
  const signInUrl = `${SIGN_IN_URL}?${queryParts.join('&')}`;

  const signResp = await ctx.http.get(signInUrl, httpOptions);
  await mergeSetCookies(ctx, getHeader(signResp?.headers, 'set-cookie'));
  const signStatus = Number(signResp?.status);
  const signRaw = await readBodyTextSafe(signResp);
  const signJson = parseJsonSafe(signRaw);

  if (isAuthExpiredError(signStatus, signJson)) {
    return recordAndNotify(
      ctx,
      {
        at: atIso,
        date: dateStr,
        ok: false,
        status: 'expired',
        message: '华住会登录态已过期，请重新打开华住会微信小程序签到页刷新登录态',
      },
      { manual, notifyTitle: '华住会每日签到 · 登录态已过期' },
    );
  }

  if (!isHttpSuccess(signResp)) {
    const errMsg = sanitizeMessage(signJson?.message || signJson?.responseDes || `HTTP ${signStatus || '异常'}`);
    return recordAndNotify(
      ctx,
      {
        at: atIso,
        date: dateStr,
        ok: false,
        status: 'error',
        message: `签到失败：${errMsg}`,
      },
      { manual, notifyTitle: '华住会每日签到失败' },
    );
  }

  if (!signJson || typeof signJson !== 'object') {
    return recordAndNotify(
      ctx,
      {
        at: atIso,
        date: dateStr,
        ok: false,
        status: 'error',
        message: '华住会签到接口返回非 JSON 数据',
      },
      { manual, notifyTitle: '华住会每日签到失败' },
    );
  }

  if (signJson.code !== 200) {
    if (isAlreadySignedMessage(signJson)) {
      return recordAndNotify(
        ctx,
        {
          at: atIso,
          date: dateStr,
          ok: true,
          status: 'already',
          alreadySignedIn: true,
          message: '今日已签到，无需重复领取',
        },
        { manual, notifyTitle: '华住会每日签到' },
      );
    }
    const errMsg = sanitizeMessage(signJson.message || signJson.responseDes || `业务错误 (${signJson.code})`);
    return recordAndNotify(
      ctx,
      {
        at: atIso,
        date: dateStr,
        ok: false,
        status: 'error',
        message: `签到失败：${errMsg}`,
      },
      { manual, notifyTitle: '华住会每日签到失败' },
    );
  }

  const signContent = signJson.content;
  if (signContent && typeof signContent === 'object' && signContent.signResult === true) {
    stats = extractStats({ ...signContent, signResult: true }, stats);
    await writeJSON(ctx, KEYS.lastStats, stats);

    const pointText = Number.isFinite(stats.point) ? `，获得 ${stats.point} 积分` : '';
    const detailParts = [];
    if (Number.isFinite(stats.yearSignInCount)) detailParts.push(`年度累计 ${stats.yearSignInCount} 次`);
    if (Number.isFinite(stats.memberPoint)) detailParts.push(`当前积分 ${stats.memberPoint}`);
    const detailText = detailParts.length ? `（${detailParts.join('，')}）` : '';

    return recordAndNotify(
      ctx,
      {
        at: atIso,
        date: dateStr,
        ok: true,
        status: 'success',
        point: Number.isFinite(stats.point) ? stats.point : null,
        activityPoints: Number.isFinite(stats.activityPoints) ? stats.activityPoints : null,
        memberPoint: Number.isFinite(stats.memberPoint) ? stats.memberPoint : null,
        yearSignInCount: Number.isFinite(stats.yearSignInCount) ? stats.yearSignInCount : null,
        message: `今日签到成功${pointText}${detailText}`,
      },
      { manual, notifyTitle: '华住会每日签到' },
    );
  }

  if (isAlreadySignedMessage(signJson)) {
    return recordAndNotify(
      ctx,
      {
        at: atIso,
        date: dateStr,
        ok: true,
        status: 'already',
        alreadySignedIn: true,
        message: '今日已签到，无需重复领取',
      },
      { manual, notifyTitle: '华住会每日签到' },
    );
  }

  if (signContent && signContent.riskResult != null) {
    return recordAndNotify(
      ctx,
      {
        at: atIso,
        date: dateStr,
        ok: false,
        status: 'error',
        message: '华住会签到触发风控校验，请打开华住会微信小程序手动完成一次签到（并更新 deviceToken）',
      },
      { manual, notifyTitle: '华住会每日签到 · 风控提示' },
    );
  }

  const fallbackErr = sanitizeMessage(signJson.message || signJson.responseDes || '签到未成功（signResult 为 false）');
  return recordAndNotify(
    ctx,
    {
      at: atIso,
      date: dateStr,
      ok: false,
      status: 'error',
      message: fallbackErr,
    },
    { manual, notifyTitle: '华住会每日签到失败' },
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
  if (!overrideResult && (!validity.isValid || !auth.hasUserToken)) {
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
    badgeLabel = lastResult?.status === 'expired' ? '已过期·失效' : '已过期·失败';
    badgeTone = 'error';
  } else if (todayFailed) {
    badgeLabel = lastResult?.status === 'expired' ? '登录失效' : '签到异常';
    badgeTone = 'error';
  } else if (!auth.hasUserToken) {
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
    auth.hasUserToken &&
    authFailLooksExpired &&
    (!Number.isFinite(lastAtMs) || latestGoodAuthMs === 0 || lastAtMs >= latestGoodAuthMs)
  );
  if (authExpired && !checkedInToday) {
    badgeLabel = '登录失效';
    badgeTone = 'error';
  }

  const authStatus = authExpired
    ? '已失效（请重新捕获登录态）'
    : auth.hasUserToken && auth.hasDeviceToken
      ? '完整（含设备指纹）'
      : auth.hasUserToken
        ? '已捕获登录态（缺少 deviceToken）'
        : '未捕获';

  const authShortStatus = authExpired
    ? '已失效'
    : auth.hasUserToken && auth.hasDeviceToken
      ? '完整（含设备指纹）'
      : auth.hasUserToken
        ? '已捕获登录态'
        : '未捕获';

  const authTone = authExpired
    ? 'error'
    : auth.hasUserToken && auth.hasDeviceToken
      ? 'ok'
      : auth.hasUserToken
        ? 'warn'
        : 'error';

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
    ? (lastSuccess?.message || '今日已签到')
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

  const pointSummaryParts = [];
  if (Number.isFinite(stats?.memberPoint)) pointSummaryParts.push(`${stats.memberPoint} 积分`);
  if (Number.isFinite(stats?.yearSignInCount)) pointSummaryParts.push(`年签 ${stats.yearSignInCount} 天`);
  const statsSummary = pointSummaryParts.length ? pointSummaryParts.join(' · ') : '暂无积分统计';

  return {
    hasUserToken: auth.hasUserToken,
    hasDeviceToken: auth.hasDeviceToken,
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
    memberPoint: Number.isFinite(stats?.memberPoint) ? stats.memberPoint : null,
    yearSignInCount: Number.isFinite(stats?.yearSignInCount) ? stats.yearSignInCount : null,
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

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatUtc8Seconds(ms) {
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms + 8 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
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
  :root { color-scheme: light dark; --bg:#f6f7fb; --card:#ffffff; --fg:#111827; --muted:#6b7280; --bd:#e5e7eb; --accent:#2563eb; }
  @media (prefers-color-scheme: dark) { :root { --bg:#111318; --card:#1b1f27; --fg:#f3f4f6; --muted:#9ca3af; --bd:#2b313d; --accent:#60a5fa; } }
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
    <div class="row"><span class="k">签到状态</span><span class="v ${statusData.badgeTone}">${escapeHtml(statusData.validityLabel)}</span></div>
    <div class="row"><span class="k">数据日期</span><span class="v">${escapeHtml(formatUtc8Seconds(statusData.lastSuccess?.at ? Date.parse(statusData.lastSuccess.at) : NaN) || statusData.lastSuccess?.date || '暂无')}</span></div>
    <div class="row"><span class="k">登录态</span><span class="v ${toneClass}">${escapeHtml(statusData.authStatus)}</span></div>
    <div class="row"><span class="k">积分统计</span><span class="v">${escapeHtml(statusData.statsSummary)}</span></div>
    <div class="row"><span class="k">Cookie</span><span class="v">${statusData.cookieCount} 项</span></div>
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
    // 今日已签：当天不再刷新，次日 UTC+8 00:05 自动刷新恢复待签到状态
    return new Date(dayStartMs + 24 * 3600 * 1000 + 5 * 60 * 1000).toISOString();
  }
  const win = parseRandomWindow(snap.randomWindow);
  const windowStartMs = dayStartMs + win.startHour * 3600 * 1000;
  const windowEndMs = dayStartMs + win.endHour * 3600 * 1000;
  if (snap.randomScheduleEnabled && nowMs < windowStartMs) {
    // 窗口开始前（如凌晨）避免空刷，等到窗口开始后 5 分钟首次刷新
    return new Date(windowStartMs + 5 * 60 * 1000).toISOString();
  }
  if (nowMs >= windowStartMs && nowMs < windowEndMs) {
    // 签到窗口内每 10 分钟刷新一次，及时同步状态
    return new Date(nowMs + 10 * 60 * 1000).toISOString();
  }
  // 窗口结束后仍未签或异常：每 30 分钟刷新一次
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
  const accentFg = { light: '#2563EB', dark: '#60A5FA' };

  if (family === 'accessoryInline') {
    return {
      type: 'widget',
      refreshAfter,
      children: [
        makeWidgetText(`华住会 · ${snap.badgeLabel}`, { size: 'caption1', weight: 'medium' }, primaryFg),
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
            makeWidgetText('华住会', { size: 10, weight: 'bold' }, accentFg),
            makeWidgetText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg, { minScale: 0.6 }),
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
            makeWidgetText('华住会每日签到', { size: 11, weight: 'bold' }, primaryFg),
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
        src: 'sf-symbol:building.2.crop.circle.fill',
        color: accentFg,
        width: isSmall ? 13 : (isLarge ? 16 : 14),
        height: isSmall ? 13 : (isLarge ? 16 : 14),
      },
      makeWidgetText(
        isSmall ? '华住会签到' : '华住会每日签到',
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
        makeWidgetText(snap.todayStatusText, { size: 12, weight: 'semibold' }, badgeTone.fg, { maxLines: 2 }),
        makeWidgetText(`凭证：${snap.authShortStatus}`, { size: 10.5 }, authTone.fg),
        makeWidgetText(snap.statsSummary, { size: 10, family: 'Menlo' }, secondaryFg),
      ],
    };
  } else {
    const rows = [
      makeWidgetRow('今日状态', snap.todayStatusText, (snap.checkedInToday || snap.isExpired || snap.todayFailed) ? badgeTone.fg : primaryFg, { size: isLarge ? 13 : 12, weight: 'semibold' }),
      makeWidgetRow('登录凭证', snap.authShortStatus, authTone.fg, { size: isLarge ? 13 : 12, weight: 'semibold' }),
      makeWidgetRow('积分与年签', snap.statsSummary, primaryFg, { size: isLarge ? 12.5 : 11.5, weight: 'medium', family: 'Menlo' }),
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
      ? (syncBadgeCompact || '每日自动签到')
      : (syncBadge ? `每日自动签到 · ${syncBadge}` : '每日定时自动签到 · MITM 捕获'));
  const footerRight = snap.isExpired
    ? `上次 ${snap.lastSuccessTimeShort}`
    : (isSmall ? snap.lastTimeShort : `刷新 ${formatUtc8(nowMs).slice(11)}`);
  const footer = isSmall
    ? {
      type: 'stack',
      direction: 'row',
      alignItems: 'center',
      children: [
        makeWidgetText(footerLeft, { size: 10 }, mutedFg),
        { type: 'spacer' },
        makeWidgetText(footerRight, { size: 10, family: 'Menlo' }, mutedFg),
      ],
    }
    : {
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
      title: '华住会通知测试',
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
      body: renderHtmlPage('华住会每日签到 · 状态', snap),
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
          title: '华住会每日签到失败',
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
      body: renderHtmlPage('华住会每日签到 · 结果', snap, actionResult),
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
      case 'capture-response-cookie':
        await captureResponseCookie(ctx);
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
          title: '华住会每日签到失败',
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
