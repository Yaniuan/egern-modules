/*
 * Egern adapter for 星星充电 签到与任务.
 * Original logic: ZenmoFeiShi/Qx XXCD.js
 * The Qx globals below are scoped compatibility shims backed by Egern ctx.
 */

const MODULE_ID = "xxcd";
const MODULE_NAME = "星星充电 签到与任务";
const PREFIX = "XXCD";
const LAST_RESULT_KEY = "xxcd.legacy.last_result";
const LAST_SUCCESS_KEY = `${MODULE_ID}.last_success`;
const AUTH_CAPTURED_KEY = `${MODULE_ID}.auth_captured`;
const AUTH_UPDATED_AT_KEY = `${MODULE_ID}.auth_updated_at`;
const DAILY_PLAN_KEY = `${MODULE_ID}.daily_plan`;
const CAPTURE_NOTICE_KEY = `${MODULE_ID}.capture_notice_state`;
const SYNC_STATUS_KEY = `${MODULE_ID}.sync_status`;
const LAST_SYNCED_SIG_KEY = `${MODULE_ID}.last_synced_sig`;
const VIRTUAL_STATUS_URL = "https://gateway.starcharge.com/__egern/status";
const VIRTUAL_CHECKIN_URL = "https://gateway.starcharge.com/__egern/checkin";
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
    //2026/12/16 14:36
    /*
    @Name：星星充电签到与任务
    @Author：TG@ZenMoFiShi
    [rewrite_local]
    ^https:\/\/gateway\.(sccncdn\.com|starcharge\.com)\/apph5\/.* url script-request-header https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/XXCD.js

    [task_local]
    50 8 * * * https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/XXCD.js, tag=星星充电签到与任务, require-devices=18784FD7C73A, enabled=true

    [MITM]
    hostname = gateway.starcharge.com, gateway.sccncdn.com

    */

    const XXCD_NAME = "星星充电";
    const XXCD_AUTH_KEY = "xxcd_qx_auth_v1";
    const XXCD_SM2_PUB = "04BF7E8F5399634458895E49D71CD042C32BA22773EC929DCD8E9228BDF877F0929AAE8B12B7FCDF25D2BF63517CD23AC2737A9C78958BB0849C767DE4FC1A29CA";
    const XXCD_HOSTS = ["https://gateway.starcharge.com", "https://gateway.sccncdn.com"];
    const XXCD_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x1800512c) NetType/WIFI Language/zh_CN miniProgram/wxb8e2ba3a621b447d";

    function xxcdUtf8(str) {
      const out = [];
      for (let i = 0; i < str.length; i++) {
        let c = str.charCodeAt(i);
        if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
          const c2 = str.charCodeAt(i + 1);
          if (c2 >= 0xdc00 && c2 <= 0xdfff) {
            c = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
            i++;
          }
        }
        if (c < 0x80) out.push(c);
        else if (c < 0x800) {
          out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
        } else if (c < 0x10000) {
          out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        } else {
          out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        }
      }
      return out;
    }

    function xxcdBytesToHex(arr) {
      let s = "";
      for (let i = 0; i < arr.length; i++) {
        const b = arr[i] & 255;
        s += (b < 16 ? "0" : "") + b.toString(16);
      }
      return s;
    }

    function xxcdHexToBytes(hex) {
      const out = [];
      let h = hex.length % 2 ? "0" + hex : hex;
      for (let i = 0; i < h.length; i += 2) out.push(parseInt(h.substr(i, 2), 16));
      return out;
    }

    function xxcdMd5(input) {
      const msg = typeof input === "string" ? xxcdUtf8(input) : input.slice();
      const len = msg.length;
      const bitLen = len * 8;
      const padLen = (56 - ((len + 1) % 64) + 64) % 64;
      const bytes = msg.concat([0x80], new Array(padLen).fill(0));
      const lo = bitLen >>> 0;
      const hi = Math.floor(bitLen / 4294967296) >>> 0;
      bytes.push(lo & 255, (lo >>> 8) & 255, (lo >>> 16) & 255, (lo >>> 24) & 255, hi & 255, (hi >>> 8) & 255, (hi >>> 16) & 255, (hi >>> 24) & 255);
      if (!xxcdMd5.K) {
        xxcdMd5.K = [];
        for (let i = 0; i < 64; i++) xxcdMd5.K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;
      }
      const K = xxcdMd5.K;
      const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
      let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
      for (let off = 0; off < bytes.length; off += 64) {
        const M = new Array(16);
        for (let j = 0; j < 16; j++) {
          const p = off + j * 4;
          M[j] = (bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16) | (bytes[p + 3] << 24)) >>> 0;
        }
        let A = a0, B = b0, C = c0, D = d0;
        for (let i = 0; i < 64; i++) {
          let F, g;
          if (i < 16) {
            F = (B & C) | (~B & D);
            g = i;
          } else if (i < 32) {
            F = (D & B) | (~D & C);
            g = (5 * i + 1) % 16;
          } else if (i < 48) {
            F = B ^ C ^ D;
            g = (3 * i + 5) % 16;
          } else {
            F = C ^ (B | ~D);
            g = (7 * i) % 16;
          }
          const F2 = (F + A + K[i] + M[g]) >>> 0;
          const sh = S[i];
          const tmp = D;
          D = C;
          C = B;
          B = (B + (((F2 << sh) | (F2 >>> (32 - sh))) >>> 0)) >>> 0;
          A = tmp;
        }
        a0 = (a0 + A) >>> 0;
        b0 = (b0 + B) >>> 0;
        c0 = (c0 + C) >>> 0;
        d0 = (d0 + D) >>> 0;
      }
      let hex = "";
      const vals = [a0, b0, c0, d0];
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          const b = (vals[i] >>> (j * 8)) & 255;
          hex += (b < 16 ? "0" : "") + b.toString(16);
        }
      }
      return hex;
    }

    function xxcdSm3(input) {
      const msg = typeof input === "string" ? xxcdUtf8(input) : input.slice();
      const len = msg.length;
      const bitLen = len * 8;
      const padLen = (56 - ((len + 1) % 64) + 64) % 64;
      const bytes = msg.concat([0x80], new Array(padLen).fill(0));
      const hi = Math.floor(bitLen / 4294967296) >>> 0;
      const lo = bitLen >>> 0;
      bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255, (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
      const V = [0x7380166f, 0x4914b2b9, 0x172442d7, 0xda8a0600, 0xa96f30bc, 0x163138aa, 0xe38dee4d, 0xb0fb0e4e];
      const rotl = (x, n) => {
        n %= 32;
        return n === 0 ? x >>> 0 : (((x << n) | (x >>> (32 - n))) >>> 0);
      };
      const P0 = x => (x ^ rotl(x, 9) ^ rotl(x, 17)) >>> 0;
      const P1 = x => (x ^ rotl(x, 15) ^ rotl(x, 23)) >>> 0;
      const W = new Array(68);
      const W1 = new Array(64);
      for (let off = 0; off < bytes.length; off += 64) {
        for (let j = 0; j < 16; j++) {
          const p = off + j * 4;
          W[j] = ((bytes[p] << 24) | (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3]) >>> 0;
        }
        for (let j = 16; j < 68; j++) {
          W[j] = (P1((W[j - 16] ^ W[j - 9] ^ rotl(W[j - 3], 15)) >>> 0) ^ rotl(W[j - 13], 7) ^ W[j - 6]) >>> 0;
        }
        for (let j = 0; j < 64; j++) W1[j] = (W[j] ^ W[j + 4]) >>> 0;
        let A = V[0], B = V[1], C = V[2], D = V[3], E = V[4], F = V[5], G = V[6], H = V[7];
        for (let j = 0; j < 64; j++) {
          const T = j < 16 ? 0x79cc4519 : 0x7a879d8a;
          const SS1 = rotl((rotl(A, 12) + E + rotl(T, j)) >>> 0, 7);
          const SS2 = (SS1 ^ rotl(A, 12)) >>> 0;
          const FF = j < 16 ? (A ^ B ^ C) >>> 0 : ((A & B) | (A & C) | (B & C)) >>> 0;
          const GG = j < 16 ? (E ^ F ^ G) >>> 0 : ((E & F) | (~E & G)) >>> 0;
          const TT1 = (FF + D + SS2 + W1[j]) >>> 0;
          const TT2 = (GG + H + SS1 + W[j]) >>> 0;
          D = C;
          C = rotl(B, 9);
          B = A;
          A = TT1;
          H = G;
          G = rotl(F, 19);
          F = E;
          E = P0(TT2);
        }
        V[0] = (V[0] ^ A) >>> 0;
        V[1] = (V[1] ^ B) >>> 0;
        V[2] = (V[2] ^ C) >>> 0;
        V[3] = (V[3] ^ D) >>> 0;
        V[4] = (V[4] ^ E) >>> 0;
        V[5] = (V[5] ^ F) >>> 0;
        V[6] = (V[6] ^ G) >>> 0;
        V[7] = (V[7] ^ H) >>> 0;
      }
      const out = [];
      for (let i = 0; i < 8; i++) {
        out.push((V[i] >>> 24) & 255, (V[i] >>> 16) & 255, (V[i] >>> 8) & 255, V[i] & 255);
      }
      return out;
    }

    const XXCD_SM2 = (function () {
      const P = 0xFFFFFFFEFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF00000000FFFFFFFFFFFFFFFFn;
      const A = 0xFFFFFFFEFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF00000000FFFFFFFFFFFFFFFCn;
      const N = 0xFFFFFFFEFFFFFFFFFFFFFFFFFFFFFFFF7203DF6B21C6052B53BBF40939D54123n;
      const GX = 0x32C4AE2C1F1981195F9904466A39C9948FE30BBFF2660BE1715A4589334C74C7n;
      const GY = 0xBC3736A2F4F6779C59BDCEE36B692153D0A9877CC62A474002DF32E52139F0A0n;
      const mod = x => {
        const r = x % P;
        return r >= 0n ? r : r + P;
      };
      function inv(a) {
        let t = 0n, newt = 1n, r = P, newr = mod(a);
        while (newr !== 0n) {
          const q = r / newr;
          const nt = t - q * newt;
          t = newt;
          newt = nt;
          const nr = r - q * newr;
          r = newr;
          newr = nr;
        }
        if (r !== 1n) throw new Error("sm2 inverse");
        return t < 0n ? t + P : t;
      }
      const INF = { x: 0n, y: 1n, z: 0n };
      function jDouble(pt) {
        if (pt.z === 0n || pt.y === 0n) return INF;
        const X = pt.x, Y = pt.y, Z = pt.z;
        const Y2 = mod(Y * Y);
        const S = mod(4n * X * Y2);
        const Z2 = mod(Z * Z);
        const M = mod(3n * X * X + A * mod(Z2 * Z2));
        const X3 = mod(M * M - 2n * S);
        const Y3 = mod(M * (S - X3) - 8n * mod(Y2 * Y2));
        const Z3 = mod(2n * Y * Z);
        return { x: X3, y: Y3, z: Z3 };
      }
      function jAdd(p1, p2) {
        if (p1.z === 0n) return p2;
        if (p2.z === 0n) return p1;
        const Z1Z1 = mod(p1.z * p1.z);
        const Z2Z2 = mod(p2.z * p2.z);
        const U1 = mod(p1.x * Z2Z2);
        const U2 = mod(p2.x * Z1Z1);
        const S1 = mod(p1.y * p2.z * Z2Z2);
        const S2 = mod(p2.y * p1.z * Z1Z1);
        const H = mod(U2 - U1);
        const R = mod(S2 - S1);
        if (H === 0n) return R === 0n ? jDouble(p1) : INF;
        const H2 = mod(H * H);
        const H3 = mod(H * H2);
        const V = mod(U1 * H2);
        const X3 = mod(R * R - H3 - 2n * V);
        const Y3 = mod(R * (V - X3) - S1 * H3);
        const Z3 = mod(H * p1.z * p2.z);
        return { x: X3, y: Y3, z: Z3 };
      }
      function jMul(k, pt) {
        let result = INF, add = pt;
        while (k > 0n) {
          if (k & 1n) result = jAdd(result, add);
          add = jDouble(add);
          k >>= 1n;
        }
        return result;
      }
      function toAffine(pt) {
        if (pt.z === 0n) throw new Error("sm2 infinity");
        const zinv = inv(pt.z);
        const z2 = mod(zinv * zinv);
        const z3 = mod(z2 * zinv);
        return { x: mod(pt.x * z2), y: mod(pt.y * z3) };
      }
      function fixedHex(n, bytes) {
        let h = n.toString(16);
        const want = (bytes || 32) * 2;
        while (h.length < want) h = "0" + h;
        return h.slice(-want);
      }
      function randomScalar() {
        let h = "";
        for (let i = 0; i < 64; i++) h += Math.floor(Math.random() * 16).toString(16);
        return BigInt("0x" + h) % (N - 1n) + 1n;
      }
      function kdf(z, klen) {
        const out = [];
        let ct = 1;
        while (out.length < klen) {
          const ctb = [(ct >>> 24) & 255, (ct >>> 16) & 255, (ct >>> 8) & 255, ct & 255];
          const h = xxcdSm3(z.concat(ctb));
          for (let i = 0; i < h.length; i++) out.push(h[i]);
          ct++;
        }
        return out.slice(0, klen);
      }
      const pubBody = XXCD_SM2_PUB.slice(2);
      const PUB = { x: BigInt("0x" + pubBody.slice(0, 64)), y: BigInt("0x" + pubBody.slice(64, 128)), z: 1n };
      const G = { x: GX, y: GY, z: 1n };
      function encrypt(text) {
        const msg = xxcdUtf8(text);
        let k = randomScalar();
        while (k <= 0n || k >= N) k = randomScalar();
        const c1 = toAffine(jMul(k, G));
        const s = toAffine(jMul(k, PUB));
        const x2b = xxcdHexToBytes(fixedHex(s.x, 32));
        const y2b = xxcdHexToBytes(fixedHex(s.y, 32));
        const t = kdf(x2b.concat(y2b), msg.length);
        const c2 = [];
        for (let i = 0; i < msg.length; i++) c2.push((msg[i] ^ t[i]) & 255);
        const c3 = xxcdSm3(x2b.concat(msg, y2b));
        return "04" + fixedHex(c1.x, 32) + fixedHex(c1.y, 32) + xxcdBytesToHex(c2) + xxcdBytesToHex(c3);
      }
      return { encrypt: encrypt };
    })();

    function xxcdJson(text) {
      try {
        return JSON.parse(text || "{}");
      } catch (e) {
        return {};
      }
    }

    function xxcdHeader(headers, name) {
      const lower = name.toLowerCase();
      const keys = Object.keys(headers || {});
      for (let i = 0; i < keys.length; i++) {
        if (keys[i].toLowerCase() === lower) return headers[keys[i]];
      }
      return "";
    }

    function xxcdB64UrlDecode(str) {
      let s = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
      while (s.length % 4) s += "=";
      const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
      let out = "";
      for (let i = 0; i < s.length; i += 4) {
        const a = chars.indexOf(s[i]);
        const b = chars.indexOf(s[i + 1]);
        const c = chars.indexOf(s[i + 2]);
        const d = chars.indexOf(s[i + 3]);
        const n = (a << 18) | (b << 12) | ((c < 0 ? 0 : c) << 6) | (d < 0 ? 0 : d);
        out += String.fromCharCode((n >> 16) & 255);
        if (s[i + 2] !== "=") out += String.fromCharCode((n >> 8) & 255);
        if (s[i + 3] !== "=") out += String.fromCharCode(n & 255);
      }
      return out;
    }

    function xxcdJwtPayload(token) {
      const parts = String(token || "").split(".");
      if (parts.length !== 3) return null;
      try {
        return xxcdJson(xxcdB64UrlDecode(parts[1]));
      } catch (e) {
        return null;
      }
    }

    function xxcdTokenExpireMs(token) {
      const payload = xxcdJwtPayload(token);
      if (!payload) return 0;
      if (payload.expireTime) return Number(payload.expireTime);
      if (payload.exp) return Number(payload.exp) * 1000;
      return 0;
    }

    function xxcdUuid4() {
      let out = "";
      for (let i = 0; i < 32; i++) {
        if (i === 8 || i === 12 || i === 16 || i === 20) out += "-";
        let r = Math.floor(Math.random() * 16);
        if (i === 12) r = 4;
        if (i === 16) r = (r & 3) | 8;
        out += r.toString(16);
      }
      return out;
    }

    function xxcdCstDate() {
      return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
    }

    function xxcdFmtDate(ms) {
      if (!ms) return "未知";
      const d = new Date(Number(ms) + 8 * 3600000);
      return d.toISOString().slice(5, 10);
    }

    function xxcdUrlStringify(obj, encodeKeys) {
      const keys = Object.keys(obj);
      const out = [];
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        out.push((encodeKeys ? encodeURIComponent(k) : k) + "=" + obj[k]);
      }
      return out.join("&");
    }

    function xxcdClean(obj) {
      const out = {};
      const keys = Object.keys(obj || {});
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const v = obj[k];
        if (v !== undefined && v !== null && v !== "") out[k] = v;
      }
      return out;
    }

    function xxcdSign(params, timestamp) {
      const obj = {};
      const withTs = Object.assign({}, params, { timestamp: timestamp });
      Object.keys(withTs).sort().forEach(k => {
        obj[k] = withTs[k];
      });
      const raw = xxcdUrlStringify(obj, false);
      return xxcdMd5(xxcdMd5(raw) + timestamp).toUpperCase();
    }

    function xxcdBuildHeaders(auth, sig, timestamp, isPost) {
      const headers = {
        Accept: "application/json, text/plain, */*",
        Authorization: auth.token,
        "userId": auth.userId || "",
        "x-uid": auth.openId || "",
        "channel-id": String(auth.channelId || "100"),
        appVersion: String(auth.appVersion || "8.13.3.2"),
        "X-Encrypted": "true",
        positCity: String(auth.positCity || auth.city || "341600"),
        memberAdType: auth.memberAdType || "",
        "X-Ca-Timestamp": String(timestamp),
        "X-Ca-Signature": sig,
        Origin: "https://scm-app-h5.starcharge.com",
        Referer: "https://scm-app-h5.starcharge.com/",
        "User-Agent": XXCD_UA
      };
      if (isPost) headers["Content-Type"] = "application/x-www-form-urlencoded";
      return headers;
    }

    async function xxcdRequest(method, path, params, bff, auth) {
      const clean = xxcdClean(params || {});
      const nonce = xxcdUuid4();
      const payload = Object.assign({}, clean, { nonce: nonce });
      const timestamp = Date.now();
      const sig = xxcdSign(Object.assign({}, payload, { timestamp: timestamp }), timestamp);
      const bodyPlain = xxcdUrlStringify(payload, true);
      const cipher = XXCD_SM2.encrypt(bodyPlain);
      const isPost = method === "POST";
      const suffix = (bff ? "/apph5/v2" : "/apph5") + "/xcxApiV2/wechat/" + path;
      let lastErr = null;
      for (let i = 0; i < XXCD_HOSTS.length; i++) {
        const url = XXCD_HOSTS[i] + suffix + (isPost ? "" : "?data=" + cipher);
        const headers = xxcdBuildHeaders(auth, sig, timestamp, isPost);
        let resp;
        try {
          resp = await $task.fetch({
            url: url,
            method: method,
            headers: headers,
            body: isPost ? "data=" + cipher : undefined
          });
        } catch (e) {
          lastErr = e;
          continue;
        }
        const status = Number(resp.statusCode || 0);
        const text = resp.body || "";
        let json;
        try {
          json = JSON.parse(text);
        } catch (e) {
          lastErr = new Error("HTTP " + status + " 非 JSON 响应");
          if (status >= 500 || status === 0) continue;
          break;
        }
        const code = String(json.code === undefined ? "" : json.code);
        console.log(XXCD_NAME + " " + method + " " + path + " -> " + (code || status));
        if (code === "200") return json;
        if (code === "10403" || code === "10404") {
          const err = new Error("登录凭据已失效");
          err.xxcdAuthExpired = true;
          throw err;
        }
        const msg = json.text || json.msg || json.message || ("接口返回 " + code);
        const err = new Error(msg);
        err.xxcdCode = code;
        throw err;
      }
      throw lastErr || new Error("网络请求失败");
    }

    async function xxcdGet(path, params, bff, auth) {
      return xxcdRequest("GET", path, params, bff, auth);
    }

    async function xxcdPost(path, params, bff, auth) {
      return xxcdRequest("POST", path, params, bff, auth);
    }

    function xxcdLoadAuth() {
      return xxcdJson($prefs.valueForKey(XXCD_AUTH_KEY) || "{}");
    }

    function xxcdSaveAuth(next, notify) {
      const old = xxcdLoadAuth();
      $prefs.setValueForKey(JSON.stringify(next), XXCD_AUTH_KEY);
      if (notify && old.token !== next.token) {
        const tokenChanged = !!old.token;
        $notify(XXCD_NAME, tokenChanged ? "登录凭据已更新" : "登录凭据获取成功", "CK 有效期至 " + xxcdFmtDate(next.expireTime) + "，可执行每日任务");
      }
    }

    async function xxcdRefreshAuth(auth) {
      const res = await xxcdRequest("GET", "user/refreshToken", { token: auth.token }, false, auth);
      const d = res.data || {};
      if (!d.token) return auth;
      const exp = Number(d.expireTime) || xxcdTokenExpireMs(d.token);
      if (!exp || exp <= 0) return auth;
      const oldExp = Number(auth.expireTime) || xxcdTokenExpireMs(auth.token);
      if (d.token !== auth.token || exp > oldExp) {
        const payload = xxcdJwtPayload(d.token) || {};
        const next = Object.assign({}, auth, {
          token: d.token,
          expireTime: exp,
          userId: auth.userId || payload.userId || "",
          updatedAt: Date.now()
        });
        $prefs.setValueForKey(JSON.stringify(next), XXCD_AUTH_KEY);
        console.log(XXCD_NAME + " CK 已自动续期，有效期至 " + xxcdFmtDate(exp));
        return next;
      }
      return auth;
    }

    function xxcdCapture(req) {
      const headers = req && req.headers ? req.headers : {};
      let token = String(xxcdHeader(headers, "authorization") || "").trim();
      token = token.replace(/^bearer\s+/i, "");
      if (!token && req && req.url) {
        const m = String(req.url).match(/[?&](?:longToken|token)=([^&]+)/);
        if (m) token = decodeURIComponent(m[1]);
      }
      if (!token || token.split(".").length !== 3) return;
      const payload = xxcdJwtPayload(token);
      if (!payload) return;
      const expireMs = Number(payload.expireTime) || (Number(payload.exp) * 1000) || 0;
      if (!expireMs || expireMs <= Date.now()) return;
      const old = xxcdLoadAuth();
      const oldExp = Number(old.expireTime) || xxcdTokenExpireMs(old.token);
      if (old.token && token !== old.token && oldExp && expireMs < oldExp) return;
      const next = {
        token: token,
        userId: String(xxcdHeader(headers, "userid") || payload.userId || old.userId || ""),
        openId: String(xxcdHeader(headers, "x-uid") || old.openId || ""),
        channelId: String(xxcdHeader(headers, "channel-id") || old.channelId || "100"),
        appVersion: String(xxcdHeader(headers, "appversion") || old.appVersion || "8.13.3.2"),
        positCity: String(xxcdHeader(headers, "positcity") || old.positCity || old.city || "341600"),
        city: String(xxcdHeader(headers, "positcity") || old.city || "341600"),
        memberAdType: String(xxcdHeader(headers, "memberadtype") || old.memberAdType || ""),
        lmdTag: String(xxcdHeader(headers, "lmdtag") || old.lmdTag || "5"),
        expireTime: expireMs,
        updatedAt: Date.now()
      };
      const changed = old.token !== next.token || old.userId !== next.userId || old.openId !== next.openId || old.expireTime !== next.expireTime || old.positCity !== next.positCity;
      if (changed) {
        console.log(XXCD_NAME + " CK 已保存，有效期至 " + xxcdFmtDate(expireMs));
        xxcdSaveAuth(next, true);
      }
    }

    function xxcdTaskLabel(taskType) {
      switch (Number(taskType)) {
        case 1:
        case 2:
          return "需充电";
        case 3:
          return "需车辆认证";
        case 4:
          return "需添加车辆";
        case 5:
          return "需完善资料";
        case 9:
          return "需会员权益";
        default:
          return "需手动完成";
      }
    }

    function xxcdFmtPoints(v) {
      const n = Number(v || 0);
      return String(Math.round(n * 100) / 100);
    }

    async function xxcdRun() {
      let auth = xxcdLoadAuth();
      if (!auth || !auth.token) {
        $notify(XXCD_NAME, "尚未获取登录凭据", "请打开星星充电小程序并进入「星积分」页面，QX 会自动保存 CK");
        return;
      }
      let refreshed = false;
      try {
        const oldToken = auth.token;
        auth = await xxcdRefreshAuth(auth);
        if (auth.token !== oldToken) refreshed = true;
      } catch (e) {
        console.log(XXCD_NAME + " CK 续期检查失败：" + (e.message || e));
      }
      const exp = Number(auth.expireTime) || xxcdTokenExpireMs(auth.token);
      if (!exp || exp <= Date.now()) {
        $notify(XXCD_NAME, "登录凭据已过期", "请打开星星充电小程序并进入「星积分」页面，QX 会自动更新 CK");
        return;
      }
      auth.expireTime = exp;
      const city = String(auth.city || auth.positCity || "341600");
      const lines = [];
      let progress = 0;

      const userRes = await xxcdGet("star/point/user", { city: city }, true, auth);
      const userData = userRes.data || {};
      const pointsBefore = Number(userData.points || 0);

      let signedToday = false;
      try {
        const cal = await xxcdGet("starPoint/sign/calendar", { date: xxcdCstDate() }, false, auth);
        const days = Array.isArray(cal.data) ? cal.data : [];
        const todayKey = xxcdCstDate().slice(5).replace("-", ".");
        const today = days.find(d => d.today === true) || days.find(d => d.displayDate === todayKey);
        signedToday = !!(today && today.sign);
      } catch (e) {
        if (e.xxcdAuthExpired) throw e;
        console.log(XXCD_NAME + " 签到日历查询失败：" + (e.message || e));
      }
      if (!signedToday) {
        try {
          const sign = await xxcdPost("starPoint/sign", {}, false, auth);
          const sd = sign.data || {};
          progress++;
          const gained = Number(sd.basePoint || 0);
          const continuous = Number(sd.continuousDay || 0);
          lines.push("签到：成功 +" + xxcdFmtPoints(gained) + " 积分" + (continuous ? "（连续 " + continuous + " 天）" : ""));
        } catch (e) {
          if (e.xxcdAuthExpired) throw e;
          lines.push("签到：失败（" + (e.message || e) + "）");
        }
      } else {
        lines.push("签到：今日已签到");
      }

      try {
        const agg = await xxcdGet("star/rule/aggregate", { city: city }, false, auth);
        const aggData = agg.data || {};
        const ruleRewards = [];
        const ruleLists = [aggData.weekRules, aggData.monthRules];
        for (let i = 0; i < ruleLists.length; i++) {
          const rules = Array.isArray(ruleLists[i]) ? ruleLists[i] : [];
          for (let j = 0; j < rules.length; j++) {
            const r = rules[j];
            if (Number(r.receivedStatus) === 1 && r.ruleId) {
              try {
                const res = await xxcdPost("star/rule/get", { ruleId: r.ruleId, cycleId: r.cycleId }, false, auth);
                const gained = Number((res.data || {}).actualIntegral || 0);
                ruleRewards.push((r.ruleName || "充电奖励") + (gained ? " +" + xxcdFmtPoints(gained) : ""));
                progress++;
              } catch (e) {
                if (e.xxcdAuthExpired) throw e;
                console.log(XXCD_NAME + " 充电奖励领取失败：" + (e.message || e));
              }
            }
          }
        }
        if (ruleRewards.length) lines.push("充电奖励：" + ruleRewards.join("、"));

        const starTasks = Array.isArray(aggData.starTaskList) ? aggData.starTaskList : [];
        const starClaims = [];
        for (let i = 0; i < starTasks.length; i++) {
          const st = starTasks[i];
          if (Number(st.userTaskStatus) === 2 && st.taskId) {
            try {
              await xxcdPost("star/task/get", { city: city, taskId: st.taskId, taskType: st.taskType }, false, auth);
              starClaims.push((st.taskName || "新客任务") + (st.awardValue ? " +" + st.awardValue : ""));
              progress++;
            } catch (e) {
              if (e.xxcdAuthExpired) throw e;
              console.log(XXCD_NAME + " 新客任务领取失败：" + (e.message || e));
            }
          }
        }
        if (starClaims.length) lines.push("新客奖励：" + starClaims.join("、"));
      } catch (e) {
        if (e.xxcdAuthExpired) throw e;
        console.log(XXCD_NAME + " 规则奖励查询失败：" + (e.message || e));
      }

      const claimedTasks = [];
      const taskRewards = [];
      const pending = [];
      try {
        const modelsRes = await xxcdGet("userTask/model/list", { city: city }, false, auth);
        const models = Array.isArray(modelsRes.data) ? modelsRes.data : [];
        const tried = {};
        let finalTasks = [];
        for (let round = 0; round < 4; round++) {
          let did = false;
          finalTasks = [];
          for (let mi = 0; mi < models.length; mi++) {
            const model = models[mi];
            const listRes = await xxcdGet("userTask/list", { page: 1, pagecount: 20, modelId: model.id }, false, auth);
            const tasks = Array.isArray(listRes.data) ? listRes.data : [];
            for (let ti = 0; ti < tasks.length; ti++) {
              const t = tasks[ti];
              finalTasks.push(t);
              if (Number(t.taskStatus) === 1 && !tried["get:" + t.taskId]) {
                tried["get:" + t.taskId] = 1;
                try {
                  await xxcdGet("userTask/get", { taskId: t.taskId, taskType: t.taskType }, false, auth);
                  claimedTasks.push(t.taskName || "任务");
                  did = true;
                  progress++;
                } catch (e) {
                  if (e.xxcdAuthExpired) throw e;
                  console.log(XXCD_NAME + " 领取任务失败：" + (e.message || e));
                }
              } else if (Number(t.taskStatus) === 4 && t.rewardRecordId && !tried["reward:" + t.rewardRecordId]) {
                tried["reward:" + t.rewardRecordId] = 1;
                try {
                  await xxcdGet("userTask/reward/get", { rewardRecordId: t.rewardRecordId }, false, auth);
                  let val = "";
                  if (Array.isArray(t.rewardValues) && t.rewardValues[0] && t.rewardValues[0].rewardValue) val = " +" + t.rewardValues[0].rewardValue;
                  taskRewards.push((t.taskName || "任务奖励") + val);
                  did = true;
                  progress++;
                } catch (e) {
                  if (e.xxcdAuthExpired) throw e;
                  console.log(XXCD_NAME + " 领取奖励失败：" + (e.message || e));
                }
              }
            }
          }
          if (!did) break;
        }
        if (claimedTasks.length) lines.push("领取任务：" + claimedTasks.join("、"));
        if (taskRewards.length) lines.push("领取奖励：" + taskRewards.join("、"));
        const seen = {};
        for (let i = 0; i < finalTasks.length; i++) {
          const t = finalTasks[i];
          if (Number(t.taskStatus) === 2 && !seen[t.taskId]) {
            seen[t.taskId] = 1;
            pending.push((t.taskName || "任务") + "（" + xxcdTaskLabel(t.taskType) + "）");
          }
        }
        if (pending.length) lines.push("待完成：" + pending.slice(0, 4).join("、") + (pending.length > 4 ? " 等" + pending.length + "项" : ""));
      } catch (e) {
        if (e.xxcdAuthExpired) throw e;
        lines.push("任务：查询失败（" + (e.message || e) + "）");
      }

      let pointsAfter = pointsBefore;
      try {
        const after = await xxcdGet("star/point/user", { city: city }, true, auth);
        pointsAfter = Number((after.data || {}).points || pointsBefore);
      } catch (e) {
        if (e.xxcdAuthExpired) throw e;
      }
      const diff = pointsAfter - pointsBefore;
      lines.push("积分：" + xxcdFmtPoints(pointsBefore) + " → " + xxcdFmtPoints(pointsAfter) + (diff ? "（" + (diff > 0 ? "+" : "") + xxcdFmtPoints(diff) + "）" : ""));
      const daysLeft = Math.floor((exp - Date.now()) / 86400000);
      if (refreshed) lines.push("CK：已自动续期");
      if (daysLeft <= 2) lines.push("CK 将于 " + xxcdFmtDate(exp) + " 过期，请打开星星充电小程序自动更新");
      else lines.push("CK 有效期至 " + xxcdFmtDate(exp));

      let title;
      if (diff > 0) title = "任务完成 +" + xxcdFmtPoints(diff) + " 积分";
      else if (progress > 0) title = "任务执行完成";
      else title = "今日任务无变化";
      $notify(XXCD_NAME, title, lines.join("\n"));
    }

    if (typeof $request !== "undefined") {
      try {
        xxcdCapture($request);
      } catch (e) {
        console.log(XXCD_NAME + " 凭据保存失败：" + (e.message || e));
      }
      $done({});
    } else {
      (async () => {
        try {
          await xxcdRun();
        } catch (e) {
          console.log(XXCD_NAME + " 执行失败：" + (e.message || e));
          if (e.xxcdAuthExpired) {
            $notify(XXCD_NAME, "登录凭据已失效", "请打开星星充电小程序并进入「星积分」页面，QX 会自动更新 CK");
          } else {
            $notify(XXCD_NAME, "执行失败", String(e.message || e));
          }
        } finally {
          $done();
        }
      })();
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
