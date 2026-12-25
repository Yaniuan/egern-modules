/*
 * Egern adapter for 拼多多打卡（自动获取 CK）.
 * Original logic: ZenmoFeiShi/Qx pdddk.js
 * The Qx globals below are scoped compatibility shims backed by Egern ctx.
 */

const MODULE_ID = "pdddk";
const MODULE_NAME = "拼多多打卡（自动获取 CK）";
const PREFIX = "PDDDK";
const LAST_RESULT_KEY = "pdddk.legacy.last_result";
const LAST_SUCCESS_KEY = `${MODULE_ID}.last_success`;
const AUTH_CAPTURED_KEY = `${MODULE_ID}.auth_captured`;
const AUTH_UPDATED_AT_KEY = `${MODULE_ID}.auth_updated_at`;
const DAILY_PLAN_KEY = `${MODULE_ID}.daily_plan`;
const CAPTURE_NOTICE_KEY = `${MODULE_ID}.capture_notice_state`;
const SYNC_STATUS_KEY = `${MODULE_ID}.sync_status`;
const LAST_SYNCED_SIG_KEY = `${MODULE_ID}.last_synced_sig`;
const VIRTUAL_STATUS_URL = "https://api.pinduoduo.com/__egern/pdddk/status";
const VIRTUAL_CHECKIN_URL = "https://api.pinduoduo.com/__egern/pdddk/checkin";
const DEFAULT_RANDOM_SCHEDULE = true;
const DEFAULT_RANDOM_WINDOW = '08-11';
const MAX_JITTER_SEC = 14;
const DEFAULT_SYNC_URL = 'https://davflare.anixuan.org';
const SYNC_SCHEMA_VERSION = 1;
const SYNC_HTTP_TIMEOUT_MS = 8000;

function storageGet(ctx, key) {
  try {
    const value = ctx?.storage?.get?.(key);
    return value == null ? null : String(value);
  } catch {
    return null;
  }
}

function storageSet(ctx, key, value) {
  try {
    ctx?.storage?.set?.(key, String(value ?? ''));
    return true;
  } catch {
    return false;
  }
}

function storageRemove(ctx, key) {
  try {
    if (typeof ctx?.storage?.remove === 'function') ctx.storage.remove(key);
    else ctx?.storage?.set?.(key, '');
    return true;
  } catch {
    return false;
  }
}

function readJSON(ctx, key, fallback = null) {
  try {
    const raw = storageGet(ctx, key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(ctx, key, value) {
  return storageSet(ctx, key, JSON.stringify(value));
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

function redact(value, extraSecret = '') {
  let out = String(value ?? '')
    .replace(/(cookie|token|authorization|auth|openid|unionid|session|sign|refract-key|refract-sign|access[_-]?token|refresh[_-]?token|egc_[A-Za-z0-9_-]+)\s*[=:]\s*[^;\s,]+/gi, '$1=***')
    .replace(/[A-Za-z0-9_-]{36,}/g, '***');
  if (extraSecret && out.includes(extraSecret)) out = out.split(extraSecret).join('***');
  return out.slice(0, 1200);
}

function escapeHtml(v) {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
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
    if (Number.isInteger(startHour) && Number.isInteger(endHour) && startHour >= 0 && endHour <= 24 && startHour < endHour) {
      return { startHour, endHour, key: `${String(startHour).padStart(2, '0')}-${String(endHour).padStart(2, '0')}` };
    }
  }
  return { startHour: 8, endHour: 11, key: DEFAULT_RANDOM_WINDOW };
}

function sleepMs(ms) {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

function headerObject(value) {
  if (!value) return {};
  if (typeof value.entries === 'function') {
    try { return Object.fromEntries(value.entries()); } catch {}
  }
  return { ...value };
}

function firstHeader(headers, name) {
  const h = headerObject(headers);
  const lower = String(name || '').toLowerCase();
  const k = Object.keys(h).find((x) => x.toLowerCase() === lower);
  return k ? String(h[k]).trim() : '';
}

async function responseBody(value) {
  if (!value) return '';
  if (typeof value.body === 'string') return value.body;
  if (typeof value.text === 'function') {
    try { return await value.text(); } catch {}
  }
  if (typeof value.json === 'function') {
    try { return JSON.stringify(await value.json()); } catch {}
  }
  return '';
}

function plainRequest(value) {
  if (!value) return undefined;
  return {
    url: String(value.url || ''),
    method: String(value.method || 'GET'),
    headers: headerObject(value.headers),
    body: typeof value.body === 'string' ? value.body : (value.body == null ? '' : String(value.body)),
  };
}

function plainResponse(value, body, requestUrl = '') {
  if (!value) return undefined;
  return {
    url: String(value.url || requestUrl || ''),
    status: Number(value.status ?? value.statusCode ?? 200),
    statusCode: Number(value.status ?? value.statusCode ?? 200),
    headers: headerObject(value.headers),
    body: String(body ?? ''),
  };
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

const CAPTURE_NOTICE_RECENT = new WeakMap();

function shouldEmitCaptureNotice(ctx, fp, nowMs) {
  if (!fp) return false;
  const prev = readJSON(ctx, CAPTURE_NOTICE_KEY, {}) || {};
  if (prev.fp === fp) return false;
  const storeRef = ctx && typeof ctx.storage === 'object' && ctx.storage ? ctx.storage : null;
  if (storeRef) {
    const recent = CAPTURE_NOTICE_RECENT.get(storeRef);
    if (recent && recent.fp === fp && nowMs - recent.at < 2000) return false;
    CAPTURE_NOTICE_RECENT.set(storeRef, { fp, at: nowMs });
  }
  writeJSON(ctx, CAPTURE_NOTICE_KEY, { fp, at: nowMs });
  return true;
}

function normalizeUsableSuccessRecord(record) {
  if (!record || typeof record !== 'object' || record.ok !== true) return null;
  const hasDate = typeof record.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(record.date) && Number.isFinite(Date.parse(`${record.date}T00:00:00+08:00`));
  const hasAt = typeof record.at === 'string' && Number.isFinite(Date.parse(record.at));
  return hasDate || hasAt ? record : null;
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

function inspectDailyCacheValidity(lastSuccess, lastResult, nowMs = Date.now()) {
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

function getOrCreateDailyPlan(ctx, nowMs, randomFn = Math.random) {
  const todayDate = formatUtc8(nowMs).slice(0, 10);
  const win = parseRandomWindow(getEnvString(ctx, PREFIX + '_RANDOM_WINDOW'));
  const cached = readJSON(ctx, DAILY_PLAN_KEY, null);
  if (cached && cached.date === todayDate && cached.window === win.key && Number.isFinite(cached.targetAtMs)) {
    return cached;
  }
  const dayStartMs = getUtc8DayStartMs(nowMs);
  const totalMinutes = (win.endHour - win.startHour) * 60;
  const offsetMin = Math.min(totalMinutes - 1, Math.max(0, Math.floor(randomFn() * totalMinutes)));
  const jitterSec = Math.min(MAX_JITTER_SEC, Math.max(0, Math.floor(randomFn() * (MAX_JITTER_SEC + 1))));
  const targetAtMs = dayStartMs + win.startHour * 3600000 + offsetMin * 60000;
  const plan = { date: todayDate, window: win.key, targetAtMs, targetTime: formatUtc8(targetAtMs).slice(11), jitterSec };
  writeJSON(ctx, DAILY_PLAN_KEY, plan);
  return plan;
}

function getSyncConfig(ctx) {
  const code = getEnvString(ctx, PREFIX + '_SYNC_CODE');
  if (!code) return null;
  const rawUrl = getEnvString(ctx, PREFIX + '_SYNC_URL') || DEFAULT_SYNC_URL;
  return /^https?:\/\//i.test(rawUrl) ? { baseUrl: rawUrl.replace(/\/+$/, ''), code, moduleId: MODULE_ID } : null;
}

function sanitizeSyncRecord(record, secret = '') {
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
    message: redact(record.message || record.title || '', secret).slice(0, 240),
  };
}

function computeLocalSyncSignature(lastSuccess, lastResult, authUpdatedAt = '') {
  const s = lastSuccess?.at || lastSuccess?.date || '';
  const r = lastResult?.at || '';
  return (s || r || authUpdatedAt) ? `${s}|${r}|${authUpdatedAt}` : '';
}

async function pullRemoteCache(ctx, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.get !== 'function') {
    return { used: false, updatedLocal: false, unauthorized: false, reason: 'unconfigured' };
  }
  try {
    const resp = await ctx.http.get(`${config.baseUrl}/api/egern/sync?module=${encodeURIComponent(config.moduleId)}`, {
      headers: { Authorization: `Bearer ${config.code}`, 'X-Egern-Code': config.code, Accept: 'application/json' },
      timeout: SYNC_HTTP_TIMEOUT_MS,
    });
    const status = Number(resp?.status ?? resp?.statusCode ?? 0);
    if (status === 401 || status === 403) {
      storageSet(ctx, SYNC_STATUS_KEY, 'unauthorized');
      return { used: false, updatedLocal: false, unauthorized: true, reason: 'unauthorized' };
    }
    if (!Number.isFinite(status) || status < 200 || status >= 300) {
      return { used: false, updatedLocal: false, unauthorized: false, reason: status === 404 ? 'not_found' : `http_${status || 'error'}` };
    }
    const raw = await responseBody(resp);
    let parsed = null;
    try { parsed = raw ? JSON.parse(raw) : null; } catch { return { used: false, updatedLocal: false, unauthorized: false, reason: 'invalid_json' }; }
    const payload = (parsed?.ok === true && parsed?.data && typeof parsed.data === 'object') ? parsed.data : parsed;
    if (!payload || payload.version !== SYNC_SCHEMA_VERSION) {
      return { used: false, updatedLocal: false, unauthorized: false, reason: 'invalid_snapshot' };
    }
    const remoteSuccess = sanitizeSyncRecord(payload.lastSuccess, config.code);
    const remoteResult = sanitizeSyncRecord(payload.lastResult, config.code);
    let updatedLocal = false;
    let validToday = false;
    if (remoteSuccess && remoteSuccess.ok) {
      const localSuccess = normalizeUsableSuccessRecord(readJSON(ctx, LAST_SUCCESS_KEY, null));
      const rv = inspectDailyCacheValidity(remoteSuccess, null, nowMs);
      validToday = rv.isValid;
      if (!localSuccess || getSuccessTimestampMs(remoteSuccess) > getSuccessTimestampMs(localSuccess)) {
        writeJSON(ctx, LAST_SUCCESS_KEY, remoteSuccess);
        if (rv.isValid) writeJSON(ctx, LAST_RESULT_KEY, { ...remoteSuccess, title: MODULE_NAME });
        updatedLocal = true;
      }
    }
    if (remoteResult && !readJSON(ctx, LAST_RESULT_KEY, null)) {
      writeJSON(ctx, LAST_RESULT_KEY, { ...remoteResult, title: MODULE_NAME });
      updatedLocal = true;
    }
    if (typeof payload.authUpdatedAt === 'string' && parseTimestampMs(payload.authUpdatedAt) > parseTimestampMs(storageGet(ctx, AUTH_UPDATED_AT_KEY, ''))) {
      storageSet(ctx, AUTH_UPDATED_AT_KEY, payload.authUpdatedAt);
    }
    storageSet(ctx, SYNC_STATUS_KEY, 'synced');
    if (updatedLocal || validToday) {
      const sig = computeLocalSyncSignature(readJSON(ctx, LAST_SUCCESS_KEY, null), readJSON(ctx, LAST_RESULT_KEY, null), storageGet(ctx, AUTH_UPDATED_AT_KEY, '') || '');
      if (sig) storageSet(ctx, LAST_SYNCED_SIG_KEY, sig);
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
  const lastSuccess = sanitizeSyncRecord(readJSON(ctx, LAST_SUCCESS_KEY, null), config.code);
  const lastResult = sanitizeSyncRecord(readJSON(ctx, LAST_RESULT_KEY, null), config.code);
  const hasAuth = storageGet(ctx, AUTH_CAPTURED_KEY) === 'true';
  const authUpdatedAt = storageGet(ctx, AUTH_UPDATED_AT_KEY) || null;
  if (!lastSuccess && !lastResult && !hasAuth) {
    return { uploaded: false, reason: 'empty_payload' };
  }
  // Never upload raw Cookie/Token/Secret values; only sanitized summary metadata.
  const payload = {
    meta: {
      date: lastSuccess?.date || lastResult?.date || null,
      summary: lastSuccess?.message || lastResult?.message || (hasAuth ? '已捕获登录态' : null),
      checkedIn: Boolean(lastSuccess && inspectDailyCacheValidity(lastSuccess, null, nowMs).isValid),
      hasAuth,
    },
    data: {
      version: SYNC_SCHEMA_VERSION,
      updatedAt: new Date(nowMs).toISOString(),
      date: lastSuccess?.date || lastResult?.date || null,
      lastSuccess,
      lastResult,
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
      storageSet(ctx, SYNC_STATUS_KEY, 'unauthorized');
      return { uploaded: false, unauthorized: true, reason: 'unauthorized' };
    }
    if (!Number.isFinite(status) || status < 200 || status >= 300) {
      return { uploaded: false, reason: `http_${status || 'error'}` };
    }
    storageSet(ctx, SYNC_STATUS_KEY, 'synced');
    const sig = computeLocalSyncSignature(readJSON(ctx, LAST_SUCCESS_KEY, null), readJSON(ctx, LAST_RESULT_KEY, null), authUpdatedAt || '');
    if (sig) storageSet(ctx, LAST_SYNCED_SIG_KEY, sig);
    return { uploaded: true, status };
  } catch {
    return { uploaded: false, reason: 'network_error' };
  }
}

async function backfillRemoteIfNeeded(ctx, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.post !== 'function') return { uploaded: false, reason: 'unconfigured' };
  const lastSuccess = readJSON(ctx, LAST_SUCCESS_KEY, null);
  if (!inspectDailyCacheValidity(lastSuccess, null, nowMs).isValid) return { uploaded: false, reason: 'not_valid_today' };
  const sig = computeLocalSyncSignature(lastSuccess, readJSON(ctx, LAST_RESULT_KEY, null), storageGet(ctx, AUTH_UPDATED_AT_KEY) || '');
  if (!sig || storageGet(ctx, LAST_SYNCED_SIG_KEY) === sig) return { uploaded: false, reason: 'already_synced' };
  return pushRemoteCache(ctx, nowMs);
}

function getStatusSnapshot(ctx, nowMs = Date.now()) {
  const hasAuth = storageGet(ctx, AUTH_CAPTURED_KEY) === 'true';
  const lastSuccess = readJSON(ctx, LAST_SUCCESS_KEY, null);
  const lastResult = readJSON(ctx, LAST_RESULT_KEY, null);
  const dailyPlan = readJSON(ctx, DAILY_PLAN_KEY, null);
  const randomEnabled = settingEnabled(ctx, PREFIX + '_RANDOM_SCHEDULE', DEFAULT_RANDOM_SCHEDULE);
  const randomWindow = parseRandomWindow(getEnvString(ctx, PREFIX + '_RANDOM_WINDOW')).key;
  const validity = inspectDailyCacheValidity(lastSuccess, lastResult, nowMs);
  const authUpdatedAtMs = parseTimestampMs(storageGet(ctx, AUTH_UPDATED_AT_KEY) || '');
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
  if (validity.checkedInToday) { badgeLabel = '今日已签'; badgeTone = 'ok'; }
  else if (authExpired) { badgeLabel = '登录失效'; badgeTone = 'error'; }
  else if (validity.refetchFailed) { badgeLabel = '已过期·失败'; badgeTone = 'error'; }
  else if (validity.todayFailed) { badgeLabel = lastResult?.status === 'missing_auth' ? '未登录' : '签到异常'; badgeTone = 'error'; }
  else if (!hasAuth) { badgeLabel = '未捕获'; badgeTone = 'error'; }
  else if (validity.isExpired) { badgeLabel = '数据已过期'; badgeTone = 'warn'; }

  const lastSuccessTimeShort = Number.isFinite(validity.successAtMs)
    ? (validity.successDate === validity.todayDate ? formatUtc8(validity.successAtMs).slice(11) : formatUtc8(validity.successAtMs).slice(5))
    : '--';
  const todayStatusText = validity.checkedInToday
    ? (validity.lastSuccess?.message || '今日已完成')
    : authExpired
      ? '登录态已失效，请重新抓取或登录'
      : plannedTime
        ? `今日计划 ${plannedTime} 签到`
        : (validity.todayFailed ? (lastResult?.message || '今日异常') : (lastResult?.title || '今日尚未执行'));
  const authStatus = authExpired ? '已失效（请重新抓取或登录）' : hasAuth ? '已捕获' : '未捕获登录态';
  const authShortStatus = authExpired ? '已失效' : hasAuth ? '已捕获' : '未捕获';
  const authTone = authExpired ? 'error' : hasAuth ? 'ok' : 'error';
  const syncConfigured = Boolean(getSyncConfig(ctx));
  const syncStatus = syncConfigured ? (storageGet(ctx, SYNC_STATUS_KEY) || 'ready') : 'disabled';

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
    todayStatusText: redact(todayStatusText).slice(0, 120),
    lastSuccess,
    lastResult,
    lastSuccessTimeShort,
    lastSummary: lastResult?.message ? `${redact(lastResult.message).slice(0, 100)} (${formatUtc8(validity.lastAtMs || nowMs)})` : '暂无记录',
    lastSuccessSummary: validity.lastSuccess?.message ? `${redact(validity.lastSuccess.message).slice(0, 100)} (${formatUtc8(validity.successAtMs)})` : '暂无成功记录',
    plannedTime,
    randomScheduleEnabled: randomEnabled,
    randomWindow,
    syncConfigured,
    syncStatus,
  };
}

function renderHtmlPage(title, s) {
  const banner = s.authExpired
    ? '<div class="banner error">登录态已失效，请重新打开对应 App / 小程序抓取或登录。</div>'
    : (s.checkedInToday ? '<div class="banner ok">今日签到已完成，当前数据有效。</div>' : '');
  const dataDate = formatUtc8Seconds(s.lastSuccess?.at ? Date.parse(s.lastSuccess.at) : NaN) || s.lastSuccess?.date || '暂无';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${escapeHtml(title)}</title>
<style>:root{color-scheme:light dark;--bg:#f6f7fb;--card:#fff;--fg:#111827;--muted:#6b7280;--bd:#e5e7eb;--accent:#2563eb}@media(prefers-color-scheme:dark){:root{--bg:#111318;--card:#1b1f27;--fg:#f3f4f6;--muted:#9ca3af;--bd:#2b313d;--accent:#60a5fa}}body{margin:0;padding:20px 16px;font-family:-apple-system,sans-serif;background:var(--bg);color:var(--fg)}.wrap{max-width:480px;margin:0 auto}.card{background:var(--card);border:1px solid var(--bd);border-radius:14px;padding:18px}h1{font-size:18px;margin:0 0 12px}.banner{padding:10px 12px;border-radius:10px;font-size:14px;font-weight:600;margin-bottom:14px}.banner.ok,.ok{color:#15803d}.banner.ok{background:rgba(21,128,61,.12)}.warn{color:#b45309}.banner.error,.error{color:#b91c1c}.banner.error{background:rgba(185,28,28,.12)}.row{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid var(--bd);font-size:14px}.row:last-of-type{border-bottom:none}.k{color:var(--muted)}.v{text-align:right;font-weight:500}.actions{display:flex;gap:10px;margin-top:16px}a.btn{flex:1;text-align:center;padding:10px;border-radius:10px;text-decoration:none;font-size:14px;font-weight:600;background:var(--accent);color:#fff}a.btn.sec{background:transparent;color:var(--fg);border:1px solid var(--bd)}</style></head>
<body><div class="wrap"><div class="card"><h1>${escapeHtml(title)}</h1>${banner}
<div class="row"><span class="k">数据状态</span><span class="v ${escapeHtml(s.badgeTone)}">${escapeHtml(s.validityLabel)}</span></div>
<div class="row"><span class="k">数据日期</span><span class="v">${escapeHtml(dataDate)}</span></div>
<div class="row"><span class="k">登录态</span><span class="v ${escapeHtml(s.authTone)}">${escapeHtml(s.authStatus)}</span></div>
<div class="row"><span class="k">随机调度</span><span class="v">${s.randomScheduleEnabled ? escapeHtml(`开启（${s.randomWindow}${s.plannedTime ? ' · 今日 ' + s.plannedTime : ''}）`) : '关闭'}</span></div>
<div class="row"><span class="k">同步状态</span><span class="v">${s.syncConfigured ? escapeHtml(s.syncStatus) : '仅本地'}</span></div>
<div class="row"><span class="k">上次成功</span><span class="v">${escapeHtml(s.lastSuccessSummary)}</span></div>
<div class="row"><span class="k">最近结果</span><span class="v">${escapeHtml(s.lastSummary)}</span></div>
<div class="actions"><a class="btn" href="${VIRTUAL_CHECKIN_URL}">立即执行</a><a class="btn sec" href="${VIRTUAL_CHECKIN_URL}?force=1">强刷</a><a class="btn sec" href="${VIRTUAL_STATUS_URL}">刷新</a></div>
</div></div></body></html>`;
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

const TONES = {
  ok: { bg: { light: '#E7F6EC', dark: '#163522' }, fg: { light: '#15803D', dark: '#4ADE80' } },
  warn: { bg: { light: '#FEF3C7', dark: '#3D2B10' }, fg: { light: '#B45309', dark: '#FBBF24' } },
  error: { bg: { light: '#FEE2E2', dark: '#451A1A' }, fg: { light: '#B91C1C', dark: '#F87171' } },
};

function makeText(text, font, textColor, extra = {}) {
  return { type: 'text', text: String(text ?? ''), font, textColor, maxLines: 1, minScale: 0.72, ...extra };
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

function buildWidget(ctx, nowMs = Date.now()) {
  const family = ctx?.widgetFamily || 'systemMedium';
  const snap = getStatusSnapshot(ctx, nowMs);
  const badgeTone = TONES[snap.badgeTone] || TONES.warn;
  const authTone = TONES[snap.authTone] || TONES.error;
  const refreshAfter = computeRefreshAfter(nowMs, snap);
  const primaryFg = { light: '#111827', dark: '#F3F4F6' };
  const secondaryFg = { light: '#6B7280', dark: '#9CA3AF' };
  const mutedFg = { light: '#9CA3AF', dark: '#6B7280' };
  const accentFg = { light: '#1976D2', dark: '#60A5FA' };

  if (family === 'accessoryInline') {
    return { type: 'widget', refreshAfter, children: [makeText(`${MODULE_NAME} · ${snap.badgeLabel}`, { size: 'caption1', weight: 'medium' }, primaryFg)] };
  }
  if (family === 'accessoryCircular') {
    return {
      type: 'widget', refreshAfter, padding: 4,
      children: [{ type: 'stack', direction: 'column', alignItems: 'center', gap: 1, children: [makeText(MODULE_NAME.slice(0, 4), { size: 9.5, weight: 'bold' }, accentFg), makeText(snap.badgeLabel, { size: 9.5, weight: 'semibold' }, badgeTone.fg, { minScale: 0.6 })] }],
    };
  }
  if (family === 'accessoryRectangular') {
    return {
      type: 'widget', refreshAfter, padding: 6, gap: 3,
      children: [
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 4, children: [makeText(MODULE_NAME, { size: 11, weight: 'bold' }, primaryFg), { type: 'spacer' }, makeText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg)] },
        makeText(snap.todayStatusText, { size: 10 }, primaryFg),
        makeText(`凭证：${snap.authShortStatus}`, { size: 10 }, secondaryFg),
      ],
    };
  }

  const isSmall = family === 'systemSmall';
  const isLarge = family === 'systemLarge' || family === 'systemExtraLarge';
  const syncBadge = snap.syncConfigured ? (snap.syncStatus === 'synced' ? 'Davflare 已同步' : snap.syncStatus === 'unauthorized' ? 'Davflare 未授权' : 'Davflare 同步') : '';
  const footerLeft = isSmall ? (syncBadge || (snap.randomScheduleEnabled ? '随机窗口签到' : '定时签到')) : (syncBadge ? `每日自动任务 · ${syncBadge}` : (snap.randomScheduleEnabled ? `随机窗口 ${snap.randomWindow}` : '按 Cron 定时执行'));
  const rows = isSmall
    ? [
      makeText(snap.todayStatusText, { size: 11.5, weight: 'semibold' }, badgeTone.fg, { maxLines: 2 }),
      makeText(`凭证：${snap.authShortStatus}`, { size: 10.5 }, authTone.fg),
    ]
    : [
      { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('今日状态', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.todayStatusText, { size: isLarge ? 13 : 12, weight: 'semibold' }, badgeTone.fg, { textAlign: 'right' })] },
      { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('登录凭证', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.authShortStatus, { size: isLarge ? 13 : 12, weight: 'semibold' }, authTone.fg, { textAlign: 'right' })] },
      ...(isLarge ? [{ type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('最近执行', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.lastSummary, { size: 12 }, secondaryFg, { textAlign: 'right' })] }] : []),
    ];

  return {
    type: 'widget', refreshAfter,
    padding: isSmall ? [10, 11, 10, 11] : (isLarge ? 14 : [10, 14, 10, 14]),
    gap: isSmall ? 5 : (isLarge ? 10 : 6),
    backgroundColor: { light: '#F6F8FA', dark: '#171A1D' },
    children: [
      {
        type: 'stack', direction: 'row', alignItems: 'center', gap: 6,
        children: [
          { type: 'image', src: 'sf-symbol:checkmark.seal.fill', width: isSmall ? 13 : 15, height: isSmall ? 13 : 15, color: accentFg },
          makeText(MODULE_NAME, { size: isSmall ? 12 : (isLarge ? 15 : 13.5), weight: 'bold' }, primaryFg),
          { type: 'spacer' },
          { type: 'stack', direction: 'row', alignItems: 'center', padding: [2, 6, 2, 6], borderRadius: 999, backgroundColor: badgeTone.bg, children: [makeText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg)] },
        ],
      },
      {
        type: 'stack', direction: 'column', gap: isSmall ? 6 : (isLarge ? 10 : 7),
        padding: isSmall ? [8, 9, 8, 9] : (isLarge ? [12, 14, 12, 14] : [8, 12, 8, 12]),
        borderRadius: 12, backgroundColor: { light: '#FFFFFF', dark: '#1E2229' }, children: rows,
      },
      { type: 'spacer' },
      {
        type: 'stack', direction: 'row', alignItems: 'center',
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
  const mode = String(ctx?.env?.MODE || '');
  const nowMs = Number.isFinite(ctx?._nowMs) ? Number(ctx._nowMs) : Date.now();
  const randomFn = typeof ctx?._randomFn === 'function' ? ctx._randomFn : Math.random;
  const sleepFn = typeof ctx?._sleepFn === 'function' ? ctx._sleepFn : sleepMs;
  const isHttpCheckin = mode === 'http-checkin';
  const isCapture = !isHttpCheckin && Boolean(ctx?.request || ctx?.response);
  const captureEnabled = settingEnabled(ctx, PREFIX + '_CAPTURE', true);
  const checkinEnabled = settingEnabled(ctx, PREFIX + '_CHECKIN_ENABLED', true);
  const notifyCapture = settingEnabled(ctx, PREFIX + '_CAPTURE_NOTIFY', true);
  const notifyCheckin = settingEnabled(ctx, PREFIX + '_CHECKIN_NOTIFY', true);
  const randomEnabled = settingEnabled(ctx, PREFIX + '_RANDOM_SCHEDULE', DEFAULT_RANDOM_SCHEDULE);

  if (mode === 'status') return buildWidget(ctx, nowMs);
  if (mode === 'notification-test') {
    try { ctx.notify?.({ title: MODULE_NAME, body: 'Egern 通知脚本已成功运行。', sound: false, duration: 8 }); } catch {}
    return buildWidget(ctx, nowMs);
  }
  if (mode === 'http-status') {
    if (getSyncConfig(ctx)) {
      const localV = inspectDailyCacheValidity(readJSON(ctx, LAST_SUCCESS_KEY, null), readJSON(ctx, LAST_RESULT_KEY, null), nowMs);
      if (!localV.isValid) await pullRemoteCache(ctx, nowMs);
      else await backfillRemoteIfNeeded(ctx, nowMs);
    }
    const snap = getStatusSnapshot(ctx, nowMs);
    const payload = wantsJsonResponse(ctx, true)
      ? {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
        body: JSON.stringify({ ok: true, ...snap }),
      }
      : {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
        body: renderHtmlPage(`${MODULE_NAME} · 状态`, snap),
      };
    return typeof ctx?.respond === 'function' ? ctx.respond(payload) : { response: payload };
  }
  if (isCapture && !captureEnabled) return ctx?.response ? { body: ctx.response.body } : {};

  // Scheme A random time scheduling (only for scheduled runs, never blocks manual/http-checkin)
  if (!isCapture && mode === 'schedule') {
    if (!checkinEnabled) return { skipped: true, reason: 'disabled' };
    if (randomEnabled) {
      let validity = inspectDailyCacheValidity(readJSON(ctx, LAST_SUCCESS_KEY, null), readJSON(ctx, LAST_RESULT_KEY, null), nowMs);
      if (validity.isValid) {
        await backfillRemoteIfNeeded(ctx, nowMs);
        return { skipped: true, reason: 'already_checked_in', date: validity.todayDate };
      }
      const remote = await pullRemoteCache(ctx, nowMs);
      if (remote.updatedLocal) {
        validity = inspectDailyCacheValidity(readJSON(ctx, LAST_SUCCESS_KEY, null), readJSON(ctx, LAST_RESULT_KEY, null), nowMs);
        if (validity.isValid) return { skipped: true, reason: 'already_checked_in', date: validity.todayDate, fromRemoteCache: true };
      }
      const plan = getOrCreateDailyPlan(ctx, nowMs, randomFn);
      if (nowMs < plan.targetAtMs) {
        return { skipped: true, reason: 'before_random_target', date: validity.todayDate, targetTime: plan.targetTime, targetAtMs: plan.targetAtMs };
      }
      if (plan.jitterSec > 0) await sleepFn(Math.min(plan.jitterSec, MAX_JITTER_SEC) * 1000);
    }
  }

  // http-checkin reuses today's valid cache unless ?force=1/true
  if (isHttpCheckin) {
    const force = /[?&]force=(?:1|true)(?:&|$)/i.test(String(ctx?.request?.url || ''));
    if (!force) {
      let preV = inspectDailyCacheValidity(readJSON(ctx, LAST_SUCCESS_KEY, null), readJSON(ctx, LAST_RESULT_KEY, null), nowMs);
      let fromRemoteCache = false;
      if (!preV.isValid && getSyncConfig(ctx)) {
        const remote = await pullRemoteCache(ctx, nowMs);
        if (remote.updatedLocal) {
          preV = inspectDailyCacheValidity(readJSON(ctx, LAST_SUCCESS_KEY, null), readJSON(ctx, LAST_RESULT_KEY, null), nowMs);
          if (preV.isValid) fromRemoteCache = true;
        }
      }
      if (preV.isValid) {
        if (!fromRemoteCache) await backfillRemoteIfNeeded(ctx, nowMs);
        const snap = getStatusSnapshot(ctx, nowMs);
        const payload = wantsJsonResponse(ctx, true)
          ? {
            status: 200,
            headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
            body: JSON.stringify({ ok: true, reusedCache: true, fromRemoteCache, ...snap }),
          }
          : {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
            body: renderHtmlPage(`${MODULE_NAME} · 今日已签到（复用缓存）`, snap),
          };
        return typeof ctx?.respond === 'function' ? ctx.respond(payload) : { response: payload };
      }
    }
  }

  const doneState = { called: false, value: undefined };
  let resolveDone;
  const donePromise = new Promise((resolve) => { resolveDone = resolve; });
  const legacyDone = (value) => {
    if (doneState.called) return;
    doneState.called = true;
    doneState.value = value;
    resolveDone();
  };

  let httpAuthError = false;
  let httpNetworkError = false;
  let recordedDuringRun = false;
  let captureChanged = false;
  const capturedWrites = [];

  const recordNotify = (title, subtitle, body) => {
    const syncCode = getEnvString(ctx, PREFIX + '_SYNC_CODE');
    const allowed = isCapture ? notifyCapture : notifyCheckin;
    const item = { title: redact(title || MODULE_NAME, syncCode), subtitle: redact(subtitle || '', syncCode), body: redact(body || '', syncCode), at: new Date(nowMs).toISOString() };
    const message = [item.subtitle, item.body].filter(Boolean).join('\n').slice(0, 1200);
    const resultText = [item.title, item.subtitle, item.body].filter(Boolean).join('\n').slice(0, 1200);
    const date = formatUtc8(nowMs).slice(0, 10);
    const authExpiredHit = /登录超时|登录失效|登录过期|重新登录|未登录|未授权|CK\s*已失效|Cookie\s*已失效|Token\s*已失效|鉴权失败/i.test(resultText);
    const missingAuthHit = /尚未获取|未获取|未捕获|缺少.*(?:CK|登录|凭据|Token)/i.test(resultText);
    const failed = /失败|异常|错误|失效|过期|缺少/.test(resultText);
    const positive = !failed && !authExpiredHit && /(?:签到|打卡)\s*(?:成功|完成)|已(?:签到|打卡)|今日已完成|保活成功|领取成功/.test(resultText);

    item.date = date;
    if (authExpiredHit) { item.ok = false; item.status = 'auth_expired'; }
    else if (missingAuthHit && !positive) { item.ok = false; item.status = 'missing_auth'; }
    else if (httpNetworkError && !positive) { item.ok = false; item.status = 'network_error'; }
    else if (positive) { item.ok = true; item.status = 'success'; }
    else if (failed) { item.ok = false; item.status = 'error'; }
    else { item.ok = false; item.status = 'info'; }
    item.message = message || item.title;

    if (!isCapture) {
      recordedDuringRun = true;
      storageSet(ctx, LAST_RESULT_KEY, JSON.stringify(item));
      if (positive) {
        storageSet(ctx, LAST_SUCCESS_KEY, JSON.stringify({ at: item.at, date, ok: true, status: 'success', message: item.message }));
      }
    } else if (!failed) {
      storageSet(ctx, AUTH_CAPTURED_KEY, 'true');
      storageSet(ctx, AUTH_UPDATED_AT_KEY, new Date(nowMs).toISOString());
      captureChanged = true;
    }

    if (!allowed) return;
    if (isCapture) {
      const fp = captureFingerprint(capturedWrites.length ? capturedWrites.join('|') : resultText);
      if (!shouldEmitCaptureNotice(ctx, fp, nowMs)) return;
    }
    try { ctx.notify?.({ title: item.title, body: [item.subtitle, item.body].filter(Boolean).join('\n'), sound: item.ok === false, duration: 10 }); } catch {}
  };

  const trackWrite = (key, value) => {
    const prev = storageGet(ctx, key);
    const valStr = String(value ?? '');
    const saved = storageSet(ctx, key, valStr);
    if (saved && isCapture) {
      storageSet(ctx, AUTH_CAPTURED_KEY, 'true');
      capturedWrites.push(`${key}=${valStr}`);
      if (prev !== valStr) {
        captureChanged = true;
        storageSet(ctx, AUTH_UPDATED_AT_KEY, new Date(nowMs).toISOString());
      }
    }
    return saved;
  };

  const pref = {
    valueForKey(key) { return storageGet(ctx, key); },
    setValueForKey(value, key) { return trackWrite(key, value); },
    removeValueForKey(key) { return storageRemove(ctx, key); },
  };
  const persistentStore = {
    read(key) { return storageGet(ctx, key); },
    write(value, key) { return trackWrite(key, value); },
  };
  const makeFetch = async (request) => {
    const req = request || {};
    const url = String(req.url || '');
    const method = String(req.method || 'GET').toUpperCase();
    const options = { headers: headerObject(req.headers) };
    if (req.body !== undefined && req.body !== null && req.body !== '') options.body = typeof req.body === 'string' ? req.body : String(req.body);
    const policy = ctx?.env?.[PREFIX + '_POLICY'] || ctx?.env?.policy;
    if (policy) options.policy = policy;
    if (req.timeout || req.opts?.timeout) options.timeout = Number(req.timeout || req.opts.timeout);
    try {
      let response;
      if (method === 'GET' && typeof ctx?.http?.get === 'function') response = await ctx.http.get(url, options);
      else if (method === 'POST' && typeof ctx?.http?.post === 'function') response = await ctx.http.post(url, options);
      else if (typeof ctx?.http?.request === 'function') response = await ctx.http.request(url, { ...options, method });
      else if (typeof ctx?.http?.post === 'function') response = await ctx.http.post(url, options);
      else throw new Error('缺少 Egern HTTP 运行环境');
      const status = Number(response?.status ?? response?.statusCode ?? 200);
      if (status === 401 || status === 403) httpAuthError = true;
      return { statusCode: status, headers: headerObject(response?.headers), body: await responseBody(response) };
    } catch (error) {
      httpNetworkError = true;
      throw { error: String(error?.message || error || '请求失败') };
    }
  };
  const task = { fetch: makeFetch };
  const httpClient = {
    get(request, callback) { makeFetch(typeof request === 'string' ? { url: request } : request).then((r) => callback?.(null, r, r.body), (e) => callback?.(e, null, '')); },
    post(request, callback) { makeFetch({ ...(typeof request === 'string' ? { url: request } : request), method: 'POST' }).then((r) => callback?.(null, r, r.body), (e) => callback?.(e, null, '')); },
  };
  const request = isHttpCheckin ? undefined : plainRequest(ctx?.request);
  const response = ctx?.response ? plainResponse(ctx.response, await responseBody(ctx.response), ctx?.request?.url) : undefined;
  const variables = { ...(ctx?.env || {}), policy: ctx?.env?.[PREFIX + '_POLICY'] || ctx?.env?.policy || '' };
  const $environment = { variables };
  const $argument = ctx?.env || {};
  const $notification = { post: (title, subtitle, body) => recordNotify(title, subtitle, body) };
  const $env = { isQX: true };
  const $loon = undefined;
  const $prefs = pref;
  const $persistentStore = persistentStore;
  const $task = task;
  const $httpClient = httpClient;
  const $request = request;
  const $response = response;
  const $notify = (title, subtitle, body) => recordNotify(title, subtitle, body);
  const $done = legacyDone;

  try {
    //2026/12/21
    /*
    @Name：拼多多打卡（自动获取 CK）
    @Author：TG@ZenMoFiShi
    @Version：1.2.0
    [rewrite_local]
    ^https:\/\/m\.pinduoduo\.net\/ url script-request-header https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/pdddk.js?v=1.2.0
    ^https:\/\/api\.pinduoduo\.com\/api\/ url script-request-header https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/pdddk.js?v=1.2.0
    ^https:\/\/mobile\.yangkeduo\.com\/ url script-request-header https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/pdddk.js?v=1.2.0

    [task_local]
    18 8 * * * https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/pdddk.js?v=1.2.0, tag=拼多多打卡, require-devices=18784FD7C73A, enabled=true

    [MITM]
    hostname = m.pinduoduo.net, api.pinduoduo.com, mobile.yangkeduo.com
    */

    const PDD_NAME = "拼多多打卡";
    const PDD_STATE_KEY = "pdd_qx_state_v1";
    const PDD_API_BASE = "https://m.pinduoduo.net/proxy/api/api";
    const PDD_DEFAULT_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Model/iPhone15,3 phh_ios_version/8.35.0 phh_ios_build/202612071710 pversion/0";
    const PDD_PAGE_URL = "https://m.pinduoduo.net/tandy_vase.html?__rp_name=xbrand_points_landing&_pdd_fs=1&_pdd_tc=ffffff&_pdd_sbs=1&access_from=home&anchor_module=point_sign_module";

    function pddHeader(headers, name) {
        const keys = Object.keys(headers || {});
        const target = String(name).toLowerCase();
        for (let i = 0; i < keys.length; i++) {
            if (keys[i].toLowerCase() === target) return String(headers[keys[i]] || "");
        }
        return "";
    }

    function pddLoad() {
        try {
            const raw = $prefs.valueForKey(PDD_STATE_KEY);
            const obj = JSON.parse(raw || "{}");
            return obj && typeof obj === "object" ? obj : {};
        } catch (e) {
            return {};
        }
    }

    function pddSave(state) {
        $prefs.setValueForKey(JSON.stringify(state), PDD_STATE_KEY);
    }

    function pddNotify(title, body) {
        $notify(PDD_NAME, title, body || "");
    }

    function pddLog(text) {
        console.log("[拼多多打卡] " + text);
    }

    function pddError(err) {
        return (err && (err.message || err.error)) || String(err || "未知错误");
    }

    function pddSleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    function pddParseCookie(str) {
        const map = {};
        String(str || "").split(";").forEach(part => {
            const idx = part.indexOf("=");
            if (idx <= 0) return;
            const key = part.slice(0, idx).trim();
            const val = part.slice(idx + 1).trim();
            if (key) map[key] = val;
        });
        return map;
    }

    function pddCookieLine(map) {
        return Object.keys(map || {}).filter(k => map[k] !== undefined && map[k] !== "").map(k => k + "=" + map[k]).join("; ");
    }

    function pddMergeCookies(dst, src) {
        let changed = false;
        Object.keys(src || {}).forEach(key => {
            const val = String(src[key] === undefined ? "" : src[key]);
            if (!val) return;
            if (String(dst[key] === undefined ? "" : dst[key]) !== val) {
                dst[key] = val;
                changed = true;
            }
        });
        return changed;
    }

    function pddNum(val, fallback) {
        const n = Number(val);
        return isFinite(n) ? n : fallback;
    }

    function pddVal(obj, keys) {
        if (!obj || typeof obj !== "object") return undefined;
        for (let i = 0; i < keys.length; i++) {
            const v = obj[keys[i]];
            if (v !== undefined && v !== null) return v;
        }
        return undefined;
    }

    function pddParseQuery(url) {
        const out = {};
        const s = String(url || "");
        const q = s.indexOf("?");
        if (q < 0) return out;
        let str = s.slice(q + 1);
        const h = str.indexOf("#");
        if (h >= 0) str = str.slice(0, h);
        str.split("&").forEach(pair => {
            const idx = pair.indexOf("=");
            if (idx <= 0) return;
            const key = pair.slice(0, idx);
            let val = pair.slice(idx + 1);
            try { val = decodeURIComponent(val.replace(/\+/g, "%20")); } catch (e) {}
            out[key] = val;
        });
        return out;
    }

    function pddCaptureRequest(req) {
        const url = String((req && req.url) || "");
        const headers = (req && req.headers) || {};
        const st = pddLoad();
        const isApiHost = /^https?:\/\/api\.pinduoduo\.com\//i.test(url);
        const bucketName = isApiHost ? "apiCookies" : "cookies";
        if (!st[bucketName] || typeof st[bucketName] !== "object") st[bucketName] = {};

        let dirty = false;
        const oldToken = st.token || "";

        const cookieMap = pddParseCookie(pddHeader(headers, "cookie"));
        if (Object.keys(cookieMap).length && pddMergeCookies(st[bucketName], cookieMap)) dirty = true;

        const ckEtag = cookieMap.ETag || cookieMap.etag || "";
        const hdrEtag = pddHeader(headers, "etag").trim();
        const etag = hdrEtag || ckEtag;
        if (etag && etag !== st.etag) {
            st.etag = etag;
            dirty = true;
        }

        const hdrToken = pddHeader(headers, "accesstoken").trim();
        const web = st.cookies || {};

        if (hdrToken) {
            if (hdrToken !== oldToken) {
                st.token = hdrToken;
                st.cookies = st.cookies || {};
                st.cookies.PDDAccessToken = hdrToken;
                dirty = true;
            }
        } else if (!oldToken && web.PDDAccessToken) {
            st.token = web.PDDAccessToken;
            dirty = true;
        }

        const uidMatch = url.match(/[?&]pdduid=(\d+)/);
        const uidCandidate = (uidMatch && uidMatch[1] !== "0" ? uidMatch[1] : "") || (web.pdd_user_id && web.pdd_user_id !== "0" ? web.pdd_user_id : "");
        if (uidCandidate && uidCandidate !== "0" && uidCandidate !== st.uid) {
            st.uid = uidCandidate;
            dirty = true;
        }
        if (web.pdd_user_uin && web.pdd_user_uin !== st.uin) {
            st.uin = web.pdd_user_uin;
            dirty = true;
        }

        const anti = pddHeader(headers, "anti-token").trim();
        if (anti && anti.length >= 20 && anti !== st.antiToken) {
            st.antiToken = anti;
            dirty = true;
        }

        const ua = pddHeader(headers, "user-agent").trim();
        if (ua && !isApiHost && /iPhone|iPad|Android/i.test(ua) && ua !== st.ua) {
            st.ua = ua;
            dirty = true;
        }

        const referer = pddHeader(headers, "referer").trim();
        if (referer && /xbrand_points_landing|tandy_vase/i.test(referer) && referer !== st.pageUrl) {
            st.pageUrl = referer;
            dirty = true;
        }

        const urlQuery = pddParseQuery(url);
        const refQuery = pddParseQuery(referer);
        if (urlQuery.access_from && urlQuery.access_from !== st.accessFrom) {
            st.accessFrom = urlQuery.access_from;
            dirty = true;
        }
        if (!isApiHost && /m\.pinduoduo\.net/i.test(url) && /brand_activity_subsidy\.html/i.test(url) && /[?&]home_rec_goods=/i.test(url) && url !== st.bsPageUrl) {
            st.bsPageUrl = url;
            dirty = true;
        }
        const lightByUrl = /(?:[?&]__rp_name=xbrand_special_sale(?:&|$)|xbrand_special_sale\.html)/i.test(url);
        const lightByRef = /(?:[?&]__rp_name=xbrand_special_sale(?:&|$)|xbrand_special_sale\.html)/i.test(referer);
        if (lightByUrl || lightByRef) {
            const encrypt = (lightByUrl && urlQuery.encrypt_access_from) || (lightByRef && refQuery.encrypt_access_from) || "";
            if (encrypt && encrypt !== st.lightEncrypt) {
                st.lightEncrypt = encrypt;
                dirty = true;
            }
            const accessFrom = (lightByUrl && urlQuery.access_from) || (lightByRef && refQuery.access_from) || "";
            if (accessFrom && accessFrom !== st.lightAccessFrom) {
                st.lightAccessFrom = accessFrom;
                dirty = true;
            }
            const now = Date.now();
            if (!st.lightPageSeenAt || now - st.lightPageSeenAt > 86400000) {
                st.lightPageSeenAt = now;
                dirty = true;
            }
        }

        const tokenChanged = !!(st.token && st.token !== oldToken);
        if (dirty) {
            st.updatedAt = Date.now();
            pddSave(st);
            if (tokenChanged) {
                pddLog("CK 已" + (oldToken ? "更新" : "获取") + "，Cookie 项数=" + Object.keys(st.cookies || {}).length + "，anti-token=" + (st.antiToken ? "有" : "无"));
                if (!oldToken) {
                    pddNotify("CK 获取成功", "登录凭证已自动保存，每日自动打卡");
                } else {
                    pddNotify("CK 已更新", "已捕获新的登录凭证");
                }
            }
        }
    }

    function pddBuildCookie(st) {
        const map = Object.assign({}, st.cookies || {});
        if (st.token) map.PDDAccessToken = st.token;
        if (st.uid) map.pdd_user_id = st.uid;
        if (st.uin) map.pdd_user_uin = st.uin;
        return pddCookieLine(map);
    }

    function pddEtagOf(st) {
        return st.etag || (st.cookies && (st.cookies.ETag || st.cookies.etag)) || "";
    }

    function pddPost(st, path, payload) {
        const url = PDD_API_BASE + path + (path.indexOf("?") >= 0 ? "&" : "?") + "pdduid=" + encodeURIComponent(st.uid || "0");
        const headers = {
            "Accept": "application/json, text/plain, */*",
            "Accept-Language": "zh-CN,zh-Hans;q=0.9",
            "Content-Type": "application/json;charset=UTF-8",
            "Origin": "https://m.pinduoduo.net",
            "Referer": st.pageUrl || PDD_PAGE_URL,
            "User-Agent": st.ua || PDD_DEFAULT_UA,
            "Cookie": pddBuildCookie(st),
            "p-mode": "1"
        };
        if (st.antiToken) headers["anti-token"] = st.antiToken;
        const etag = pddEtagOf(st);
        if (etag) headers["ETag"] = etag;
        const opts = {
            url: url,
            method: "POST",
            headers: headers,
            body: JSON.stringify(payload || {})
        };
        return new Promise((resolve, reject) => {
            let settled = false;
            const timer = setTimeout(() => {
                if (settled) return;
                settled = true;
                reject(new Error("请求超时"));
            }, 20000);
            $task.fetch(opts).then(res => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                let json = null;
                try { json = JSON.parse((res && res.body) || ""); } catch (e) { json = null; }
                resolve({ status: res && res.statusCode, json: json, body: (res && res.body) || "" });
            }, err => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                reject(new Error(pddError(err)));
            });
        });
    }

    function pddRespCode(json) {
        if (!json || typeof json !== "object") return null;
        if (json.error_code !== undefined && json.error_code !== null) return pddNum(json.error_code, null);
        if (json.errorCode !== undefined && json.errorCode !== null) return pddNum(json.errorCode, null);
        return null;
    }

    function pddRespMsg(json) {
        if (!json || typeof json !== "object") return "";
        return String(json.error_msg || json.errorMsg || json.message || json.toast || "");
    }

    function pddIsAuthFail(json) {
        const code = pddRespCode(json);
        return code === 40001 || code === 40003 || code === 43058;
    }

    function pddIsRisk(json) {
        const code = pddRespCode(json);
        const msg = pddRespMsg(json);
        return code === 54001 || code === 54002 || code === 54003 || code === 43042 || code === 10018 || /风控|验证|拦截|频繁|异常|anti/i.test(msg);
    }

    function pddAnalyzeIndex(json) {
        const root = (json && (json.result || json.data)) || {};
        const signIn = root.signIn || root.sign_in || {};
        const rawList = signIn.sevenSignItemList || signIn.seven_sign_item_list || [];
        const list = Array.isArray(rawList) ? rawList : [];
        const btn = signIn.signBtnStatus !== undefined ? pddNum(signIn.signBtnStatus, -1) : pddNum(signIn.sign_btn_status, -1);
        let today = null;
        for (let i = 0; i < list.length; i++) {
            const it = list[i];
            if (it && (it.todayItem === true || it.today_item === true)) { today = it; break; }
        }
        if (!today) {
            for (let i = 0; i < list.length; i++) {
                const it = list[i];
                if (it && (pddNum(it.status, -1) === 0 || pddNum(it.status, -1) === 3)) { today = it; break; }
            }
        }
        const status = today ? pddNum(today.status, -1) : -1;
        const isDraw = !!(today && (today.isDraw === true || today.is_draw === true));
        let state = "unknown";
        if (isDraw) state = "draw";
        else if (today && status === 0) state = "can";
        else if (today && (status === 1 || status === 3)) state = "signed";
        else if (!today && btn === 0) state = "can";
        else if (!today && btn > 0) state = "signed";
        else if (status === 4) state = "notSign";
        const daysRaw = signIn.signInStatus !== undefined ? signIn.signInStatus : signIn.sign_in_status;
        const days = daysRaw !== undefined && daysRaw !== null && daysRaw !== "" && isFinite(Number(daysRaw)) ? Number(daysRaw) : null;
        const pointRaw = root.point !== undefined ? root.point : root.userPoint;
        const point = pointRaw !== undefined && pointRaw !== null && pointRaw !== "" && isFinite(Number(pointRaw)) ? Number(pointRaw) : null;
        return {
            state: state,
            status: status,
            btn: btn,
            isDraw: isDraw,
            days: days,
            point: point,
            hasSignModule: !!(root.signIn || root.sign_in)
        };
    }

    function pddSummary(info) {
        const parts = [];
        if (info && info.point !== null && info.point !== undefined) parts.push("积分：" + info.point);
        if (info && info.days !== null && info.days !== undefined) parts.push("连续打卡：" + info.days + " 天");
        return parts.join("\n");
    }

    let pddAuthFailed = false;

    async function pddSignCron() {
        const st = pddLoad();
        if (!st.token && !st.uid) {
            pddNotify("未获取到 CK", "请先打开拼多多 → 百亿补贴会员页（打卡页）一次，自动获取登录凭证");
            return;
        }
        if (!st.token || !st.uid) {
            pddNotify("CK 不完整", "缺少 " + (!st.token ? "PDDAccessToken" : "pdd_user_id") + "，请打开拼多多百亿补贴会员页一次");
            return;
        }
        pddLog("开始：uid=" + st.uid + "，token 长度=" + st.token.length);

        let indexRes;
        try {
            indexRes = await pddPost(st, "/brand-burberry/bybt_point/index", { access_from: "home", isPostRisk: true });
        } catch (e) {
            pddNotify("打卡失败", "网络请求失败：" + pddError(e));
            return;
        }
        pddLog("index HTTP=" + indexRes.status + " body=" + String(indexRes.body || "").slice(0, 200));

        if (pddIsAuthFail(indexRes.json)) {
            pddAuthFailed = true;
            pddNotify("拼多多 CK 已失效", "请打开拼多多 App 或百亿补贴会员打卡页一次，自动捕获新的 CK");
            return;
        }
        if (!indexRes.json || indexRes.json.success === false) {
            const msg = pddRespMsg(indexRes.json) || ("HTTP " + indexRes.status);
            const code = pddRespCode(indexRes.json);
            pddNotify(pddIsRisk(indexRes.json) ? "打卡被风控" : "打卡失败", (code !== null ? "错误码：" + code + "\n" : "") + msg);
            return;
        }

        const before = pddAnalyzeIndex(indexRes.json);
        pddLog("状态=" + before.state + "，btn=" + before.btn + "，今日status=" + before.status + "，积分=" + before.point + "，连续=" + before.days);

        if (before.state === "signed") {
            pddNotify("今日已打卡", pddSummary(before) || "明日可继续打卡");
            st.lastRunDate = pddToday();
            st.lastResult = "signed";
            pddSave(st);
            return;
        }
        if (before.state === "draw") {
            pddNotify("今日为打卡抽奖日", "已跳过，不自动抽奖" + (pddSummary(before) ? "\n" + pddSummary(before) : ""));
            st.lastRunDate = pddToday();
            st.lastResult = "draw";
            pddSave(st);
            return;
        }
        if (before.state !== "can") {
            pddNotify("今日暂不可打卡", (before.hasSignModule ? "未找到可打卡状态" : "页面未返回打卡模块") + (pddSummary(before) ? "\n" + pddSummary(before) : ""));
            st.lastRunDate = pddToday();
            st.lastResult = "unknown";
            pddSave(st);
            return;
        }

        let signRes;
        try {
            signRes = await pddPost(st, "/brand-burberry/bybt_point/manual_sign", { is_draw: false, isPostRisk: true });
        } catch (e) {
            pddNotify("打卡失败", "签到请求失败：" + pddError(e));
            return;
        }
        pddLog("manual_sign HTTP=" + signRes.status + " body=" + String(signRes.body || "").slice(0, 200));

        if (pddIsAuthFail(signRes.json)) {
            pddAuthFailed = true;
            pddNotify("拼多多 CK 已失效", "请打开拼多多 App 或百亿补贴会员打卡页一次，自动捕获新的 CK");
            return;
        }
        if (!signRes.json || signRes.json.success === false) {
            const msg = pddRespMsg(signRes.json) || ("HTTP " + signRes.status);
            const code = pddRespCode(signRes.json);
            if (/已打卡|已签到|已签|重复/.test(msg)) {
                pddNotify("今日已打卡", (pddSummary(before) ? pddSummary(before) + "\n" : "") + msg);
                return;
            }
            pddNotify(pddIsRisk(signRes.json) ? "打卡被风控" : "打卡失败", (code !== null ? "错误码：" + code + "\n" : "") + msg);
            return;
        }

        const signResult = (signRes.json && (signRes.json.result || {})) || {};
        const toast = String(signResult.toast || signRes.json.toast || "").trim();

        await pddSleep(1000);
        let after = before;
        try {
            const again = await pddPost(st, "/brand-burberry/bybt_point/index", { access_from: "home", isPostRisk: true });
            if (again.json && again.json.success !== false && !pddIsAuthFail(again.json)) after = pddAnalyzeIndex(again.json);
        } catch (e) {
            pddLog("复查失败：" + pddError(e));
        }

        const lines = [];
        if (toast) lines.push(toast);
        if (after.point !== null && before.point !== null && after.point !== before.point) {
            lines.push("积分：" + before.point + " → " + after.point + "（+" + (after.point - before.point) + "）");
        } else if (after.point !== null) {
            lines.push("积分：" + after.point);
        }
        if (after.days !== null && after.days !== undefined) lines.push("连续打卡：" + after.days + " 天");
        pddNotify("拼多多打卡成功", lines.join("\n") || "打卡完成");

        st.lastRunDate = pddToday();
        st.lastResult = "signed";
        pddSave(st);
    }

    const PDD_LIGHT_INDEX = "/brand-sega/special-sale-coupon/index";
    const PDD_LIGHT_START = "/brand-sega/light-up/start_task";
    const PDD_LIGHT_END = "/brand-sega/light-up/end_task";
    const PDD_LIGHT_MAX_WAIT = 55;
    const PDD_LIGHT_STATUS_TEXT = {
        20: "可点亮",
        21: "点亮中",
        22: "今日已点亮",
        23: "可点亮",
        24: "已达标待兑换",
        25: "点亮失败",
        26: "已兑换",
        27: "已兑换",
        28: "需解锁",
        29: "需解锁",
        30: "版本不支持",
        40: "待领券",
        41: "补券中",
        99: "设备限制"
    };

    function pddLightEncryptOf(st) {
        return st.lightEncrypt || st.encryptAccessFrom || "";
    }

    function pddLightPayload(st, extra, enc) {
        const body = { isPostRisk: true };
        const af = st.lightAccessFrom || st.accessFrom;
        if (af) body.access_from = af;
        const e = enc !== undefined ? enc : pddLightEncryptOf(st);
        if (e) body.encrypt_access_from = e;
        return Object.assign(body, extra || {});
    }

    function pddFetchPage(url, st) {
        const headers = {
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh-Hans;q=0.9",
            "Referer": "https://m.pinduoduo.net/index.html",
            "User-Agent": st.ua || PDD_DEFAULT_UA,
            "Cookie": pddBuildCookie(st)
        };
        const pageEtag = pddEtagOf(st);
        if (pageEtag) headers["ETag"] = pageEtag;
        return new Promise((resolve, reject) => {
            let settled = false;
            const timer = setTimeout(() => {
                if (settled) return;
                settled = true;
                reject(new Error("请求超时"));
            }, 20000);
            $task.fetch({ url: url, method: "GET", headers: headers }).then(res => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                resolve({ status: res && res.statusCode, body: (res && res.body) || "" });
            }, err => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                reject(new Error(pddError(err)));
            });
        });
    }

    function pddExtractLightEncrypt(html) {
        const s = String(html || "");
        const m = s.match(/"encrypt_access_from"\s*:\s*"([^"]+)"/);
        if (m) return m[1];
        const m2 = s.match(/encrypt_access_from(?:=|%3D)([^&"'\\]+)/i);
        if (m2) {
            try { return decodeURIComponent(m2[1]); } catch (e) { return m2[1]; }
        }
        return "";
    }

    async function pddRefreshLightEncrypt(st) {
        if (!st.bsPageUrl) return "";
        const res = await pddFetchPage(st.bsPageUrl, st);
        if (!res || res.status !== 200) return "";
        const enc = pddExtractLightEncrypt(res.body);
        if (enc) {
            if (enc !== st.lightEncrypt) {
                st.lightEncrypt = enc;
                pddSave(st);
            }
            return enc;
        }
        return "";
    }

    function pddLightUnwrap(json) {
        const root = (json && (json.result || json.data)) || {};
        if (root && typeof root === "object" && root.data && typeof root.data === "object") return { outer: root, data: root.data };
        return { outer: root || {}, data: root || {} };
    }

    async function pddLightIndex(st, enc) {
        const res = await pddPost(st, PDD_LIGHT_INDEX, pddLightPayload(st, { access_from: st.lightAccessFrom || st.accessFrom || "home" }, enc));
        const json = res.json;
        const root = (json && (json.result || json.data)) || {};
        const lm = pddVal(root, ["light_up_module", "lightUpModule"]) || {};
        return {
            res: res,
            json: json,
            ok: !!(json && json.success !== false && !pddIsAuthFail(json)),
            auth: pddIsAuthFail(json),
            status: pddNum(pddVal(lm, ["activity_status", "activityStatus"]), -1),
            cur: pddNum(pddVal(lm, ["current_num", "currentNum"]), -1),
            target: pddNum(pddVal(lm, ["target_num", "targetNum"]), -1),
            text: String(pddVal(lm, ["narrow_style_text", "narrowStyleText"]) || "")
        };
    }

    async function pddLightStart(st) {
        const res = await pddPost(st, PDD_LIGHT_START, pddLightPayload(st));
        const u = pddLightUnwrap(res.json);
        return {
            res: res,
            json: res.json,
            auth: pddIsAuthFail(res.json),
            code: pddNum(pddVal(u.outer, ["code"]), null),
            msg: String(pddVal(u.outer, ["msg"]) || pddRespMsg(res.json) || ""),
            status: pddNum(pddVal(u.data, ["status"]), -1),
            toast: String(pddVal(u.data, ["toast"]) || ""),
            taskId: pddVal(u.data, ["taskId", "task_id"]),
            duration: pddNum(pddVal(u.data, ["taskDuration", "task_duration"]), NaN)
        };
    }

    async function pddLightEnd(st, taskId) {
        const res = await pddPost(st, PDD_LIGHT_END, pddLightPayload(st, { task_id: taskId }));
        const u = pddLightUnwrap(res.json);
        return {
            res: res,
            json: res.json,
            auth: pddIsAuthFail(res.json),
            code: pddNum(pddVal(u.outer, ["code"]), null),
            msg: String(pddVal(u.outer, ["msg"]) || pddRespMsg(res.json) || ""),
            status: pddNum(pddVal(u.data, ["status"]), -1),
            toast: String(pddVal(u.data, ["toast"]) || ""),
            allSuccess: !!(pddVal(u.data, ["allSuccess", "all_success"]) === true),
            failCode: pddVal(u.data, ["failCode", "fail_code"])
        };
    }

    function pddLightProgress(idx) {
        if (idx && idx.cur >= 0 && idx.target > 0) return "点亮进度：" + idx.cur + "/" + idx.target;
        return "";
    }

    async function pddLightUpCron() {
        const st = pddLoad();
        if (!st.token || !st.uid) return;
        let enc = pddLightEncryptOf(st);
        let encSource = st.lightEncrypt ? "页面" : (st.encryptAccessFrom ? "旧缓存" : "无");
        if (!st.lightEncrypt && st.bsPageUrl) {
            try {
                const fetched = await pddRefreshLightEncrypt(st);
                if (fetched) {
                    enc = fetched;
                    encSource = "自动获取";
                }
            } catch (e) {
                pddLog("点亮：获取入口参数失败：" + pddError(e));
            }
        }
        let idx;
        try {
            idx = await pddLightIndex(st, enc);
        } catch (e) {
            pddNotify("消费券点亮失败", "查询状态失败：" + pddError(e));
            return;
        }
        if (idx.ok && (idx.status === 99 || idx.status === 28 || idx.status === -1) && st.bsPageUrl) {
            let fresh = "";
            try {
                fresh = await pddRefreshLightEncrypt(st);
            } catch (e) {
                pddLog("点亮：刷新入口参数失败：" + pddError(e));
            }
            if (fresh && fresh !== enc) {
                enc = fresh;
                encSource = "自动刷新";
                try {
                    idx = await pddLightIndex(st, enc);
                } catch (e) {
                    pddNotify("消费券点亮失败", "查询状态失败：" + pddError(e));
                    return;
                }
            }
        }
        for (let attempt = 1; attempt <= 2; attempt++) {
            if (idx.ok && idx.status === 99 && enc) {
                pddLog("点亮：设备限制（99），4 秒后重试（" + attempt + "/2）");
                await pddSleep(4000);
                try {
                    idx = await pddLightIndex(st, enc);
                } catch (e) {
                    pddNotify("消费券点亮失败", "查询状态失败：" + pddError(e));
                    return;
                }
            } else {
                break;
            }
        }
        pddLog("点亮状态=" + idx.status + "（" + (PDD_LIGHT_STATUS_TEXT[idx.status] || "未知") + "），进度=" + idx.cur + "/" + idx.target + "，encrypt=" + (enc ? "有" : "无") + "，来源=" + encSource);
        if (idx.auth) {
            pddAuthFailed = true;
            return;
        }
        if (!idx.ok) {
            const code = pddRespCode(idx.json);
            const msg = pddRespMsg(idx.json) || ("HTTP " + (idx.res && idx.res.status));
            pddNotify("消费券查询失败", (code !== null ? "错误码：" + code + "\n" : "") + msg);
            return;
        }
        if (idx.status === 22) {
            pddLog("点亮：今日已点亮");
            return;
        }
        if (idx.status < 0) {
            pddLog("点亮：未返回点亮模块，body=" + String((idx.res && idx.res.body) || "").slice(0, 240));
            pddNotify("消费券点亮不可用", enc ? "接口未返回点亮模块，账号可能未参与该活动" : "未获取到点亮活动，请打开拼多多 → 百亿补贴 → 消费券页一次再运行");
            return;
        }
        if (idx.status === 99) {
            if (!enc) {
                pddNotify("消费券点亮缺少入口参数", "请打开拼多多 → 百亿补贴 → 消费券页一次，再运行任务");
            } else {
                pddLog("点亮：设备限制（99），跳过");
                pddNotify("消费券点亮未完成", "设备限制（99）：同一设备仅限一个账号，或接口临时限流，请稍后再试");
            }
            return;
        }
        if ((idx.status === 28 || idx.status === 29) && !enc) {
            pddNotify("消费券点亮缺少入口参数", "请打开拼多多 → 百亿补贴 → 消费券页一次，再运行任务");
            return;
        }
        if (idx.status !== 20 && idx.status !== 23) {
            if ([24, 26, 27, 40, 41].indexOf(idx.status) >= 0 && idx.target > 0 && idx.cur >= idx.target) {
                pddLog("点亮：已集满 " + idx.cur + "/" + idx.target + "（" + (PDD_LIGHT_STATUS_TEXT[idx.status] || "未知") + "）");
            } else {
                pddLog("点亮：当前不可点亮（" + idx.status + " " + (PDD_LIGHT_STATUS_TEXT[idx.status] || "未知") + "），跳过");
            }
            return;
        }
        if (idx.target > 0 && idx.cur >= idx.target) {
            pddLog("点亮：已集满 " + idx.cur + "/" + idx.target);
            return;
        }

        let start;
        try {
            start = await pddLightStart(st);
        } catch (e) {
            pddNotify("消费券点亮失败", "开始任务失败：" + pddError(e));
            return;
        }
        pddLog("start_task status=" + start.status + " code=" + start.code + " taskId=" + (start.taskId || "") + " duration=" + start.duration + " toast=" + start.toast + " msg=" + start.msg);
        if (start.auth) {
            pddAuthFailed = true;
            return;
        }
        if (start.status !== 0 || !start.taskId) {
            const reason = start.toast || start.msg || ("status=" + start.status);
            pddNotify("消费券点亮失败", "开始任务未成功" + (start.code !== null && start.code !== undefined ? "（" + start.code + "）" : "") + "\n" + reason);
            return;
        }
        const taskId = String(start.taskId);
        let secs = isFinite(start.duration) && start.duration > 0 ? Math.ceil(start.duration) : 0;
        if (secs > PDD_LIGHT_MAX_WAIT) {
            pddLog("点亮：任务时长 " + secs + " 秒超过上限 " + PDD_LIGHT_MAX_WAIT + " 秒，按上限等待");
            secs = PDD_LIGHT_MAX_WAIT;
        }
        if (secs > 0) {
            pddLog("点亮：浏览任务开始，等待 " + secs + " 秒后完成");
            await pddSleep((secs + 1) * 1000);
        } else {
            await pddSleep(300);
        }

        let end = null;
        for (let attempt = 1; attempt <= 3; attempt++) {
            try {
                end = await pddLightEnd(st, taskId);
            } catch (e) {
                pddLog("end_task 第 " + attempt + " 次请求异常：" + pddError(e));
                if (attempt < 3) {
                    await pddSleep(2000);
                    continue;
                }
                pddNotify("消费券点亮失败", "完成任务失败：" + pddError(e));
                return;
            }
            pddLog("end_task 第 " + attempt + " 次：status=" + end.status + " code=" + end.code + " allSuccess=" + end.allSuccess + " toast=" + end.toast + " msg=" + end.msg);
            if (end.auth) {
                pddAuthFailed = true;
                return;
            }
            if (end.status === 0) break;
            if (attempt < 3) await pddSleep(2000);
        }

        await pddSleep(800);
        let after = null;
        try {
            after = await pddLightIndex(st);
        } catch (e) {
            pddLog("点亮复查失败：" + pddError(e));
        }

        if (end && end.status === 0) {
            const lines = [];
            if (end.toast) lines.push(end.toast);
            lines.push("本次浏览：" + secs + " 秒");
            const prog = pddLightProgress(after);
            if (prog) lines.push(prog);
            if (end.allSuccess || (after && after.target > 0 && after.cur >= after.target)) lines.push("已集满，可到消费券页兑换");
            pddNotify("消费券点亮成功", lines.join("\n"));
        } else {
            const lines = [];
            const failCode = end ? end.code : null;
            const failMsg = (end && (end.toast || end.msg)) || "";
            if (failCode !== null && failCode !== undefined) lines.push("错误码：" + failCode);
            if (failMsg) lines.push(failMsg);
            const prog = pddLightProgress(after);
            if (prog) lines.push(prog);
            pddNotify("消费券点亮失败", lines.join("\n") || "完成任务未成功");
        }
    }

    async function pddCron() {
        pddAuthFailed = false;
        await pddSignCron();
        if (pddAuthFailed) return;
        try {
            await pddLightUpCron();
        } catch (e) {
            pddLog("消费券点亮异常：" + pddError(e));
            pddNotify("消费券点亮异常", pddError(e));
        }
    }

    function pddToday() {
        const d = new Date();
        return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    }

    const pddIsRequest = typeof $request !== "undefined" && $request !== null;

    if (pddIsRequest) {
        try {
            pddCaptureRequest($request);
        } catch (e) {
            pddLog("hook 异常：" + pddError(e));
        }
        $done({});
    } else {
        pddCron().catch(e => {
            pddLog("cron 异常：" + pddError(e));
            pddNotify("打卡异常", pddError(e));
        }).then(() => {
            if (typeof $done === "function") $done({});
        });
    }

  } catch (error) {
    recordNotify(MODULE_NAME, '脚本异常', String(error?.message || error));
    legacyDone();
  }
  if (!doneState.called) await donePromise;

  // If fetch hit 401/403 or network error without any explicit notify, persist truthful status
  if (!isCapture && !recordedDuringRun && (httpAuthError || httpNetworkError)) {
    const date = formatUtc8(nowMs).slice(0, 10);
    storageSet(ctx, LAST_RESULT_KEY, JSON.stringify({
      title: MODULE_NAME,
      at: new Date(nowMs).toISOString(),
      date,
      ok: false,
      status: httpAuthError ? 'auth_expired' : 'network_error',
      message: httpAuthError ? '登录态已失效，请重新抓取或登录' : '网络请求失败，请稍后重试',
    }));
  }

  // Push sanitized status to Davflare after check-in or meaningful capture update
  if ((!isCapture && recordedDuringRun) || (isCapture && captureChanged)) {
    await pushRemoteCache(ctx, nowMs);
  }

  const result = doneState.value ?? (response ? { body: response.body } : {});
  if (mode === 'http-checkin') {
    const snap = getStatusSnapshot(ctx, nowMs);
    const payload = wantsJsonResponse(ctx, true)
      ? {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
        body: JSON.stringify({ ok: Boolean(snap.lastResult?.ok), result, ...snap }),
      }
      : {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
        body: renderHtmlPage(`${MODULE_NAME} · 执行结果`, snap),
      };
    return typeof ctx?.respond === 'function' ? ctx.respond(payload) : { response: payload };
  }
  return result;
}
