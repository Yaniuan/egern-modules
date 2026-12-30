/*
 * Egern adapter for 晨光牛奶签到.
 * Original logic: ZenmoFeiShi/Qx chenguang.js (v1.0.2, 2026-12-29)
 * The Qx globals below are scoped compatibility shims backed by Egern ctx.
 */

const MODULE_ID = "chenguang";
const MODULE_NAME = "晨光牛奶签到";
const PREFIX = "CHENGUANG";
const LAST_RESULT_KEY = "chenguang.legacy.last_result";
const LAST_SUCCESS_KEY = `${MODULE_ID}.last_success`;
const AUTH_CAPTURED_KEY = `${MODULE_ID}.auth_captured`;
const AUTH_UPDATED_AT_KEY = `${MODULE_ID}.auth_updated_at`;
const DAILY_PLAN_KEY = `${MODULE_ID}.daily_plan`;
const CAPTURE_NOTICE_KEY = `${MODULE_ID}.capture_notice_state`;
const SYNC_STATUS_KEY = `${MODULE_ID}.sync_status`;
const LAST_SYNCED_SIG_KEY = `${MODULE_ID}.last_synced_sig`;
const VIRTUAL_STATUS_URL = "https://www.tianshangding.net/__egern/chenguang/status";
const VIRTUAL_CHECKIN_URL = "https://www.tianshangding.net/__egern/chenguang/checkin";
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
    const authExpiredHit = /登录超时|登录失效|登录过期|登录凭证已失效|凭证已失效|重新登录|未登录|未授权|CK\s*已失效|Cookie\s*已失效|Token\s*已失效|鉴权失败/i.test(resultText);
    const missingAuthHit = /尚未获取|未获取|未捕获|缺少.*(?:CK|登录|凭据|Token)/i.test(resultText);
    const failed = /失败|异常|错误|失效|过期|缺少/.test(resultText);
    const positive = /^[^\u4e00-\u9fa5]*(?:签到成功|今日已签到)/.test(item.subtitle) || (!failed && !authExpiredHit && /(?:签到|打卡)\s*(?:成功|完成)|已(?:签到|打卡)|今日已完成|保活成功|领取成功/.test(resultText));
    const networkHit = /网络请求失败|网络异常|网络超时/.test(resultText);

    item.date = date;
    if (positive) { item.ok = true; item.status = 'success'; }
    else if (authExpiredHit) { item.ok = false; item.status = 'auth_expired'; }
    else if (missingAuthHit) { item.ok = false; item.status = 'missing_auth'; }
    else if ((httpNetworkError || networkHit) && !positive) { item.ok = false; item.status = 'network_error'; }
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
    if (saved && isCapture && key === 'chenguang_milk_qx_v1') {
      // Only a substantive main-credential change counts as a capture update;
      // timestamp/cookie-merge rewrites of the same credential stay silent and
      // must not clear a prior auth_expired state.
      let prevId = '';
      let nextId = '';
      try { const parsed = JSON.parse(prev || '{}'); prevId = String(parsed?.vipId || parsed?.openid || ''); } catch {}
      try { const parsed = JSON.parse(valStr || '{}'); nextId = String(parsed?.vipId || parsed?.openid || ''); } catch {}
      if (nextId) {
        storageSet(ctx, AUTH_CAPTURED_KEY, 'true');
        capturedWrites.push(`${key}=${captureFingerprint(nextId)}`);
        if (prevId !== nextId) {
          captureChanged = true;
          storageSet(ctx, AUTH_UPDATED_AT_KEY, new Date(nowMs).toISOString());
        }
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
  const variables = { ...(ctx?.env || {}), target: ctx?.env?.CHENGUANG_TARGET || ctx?.env?.target || '', policy: ctx?.env?.[PREFIX + '_POLICY'] || ctx?.env?.policy || '' };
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
    //2026/12/29
    /*
    @Name：晨光牛奶签到
    @Author：TG@ZenMoFiShi
    @Version：1.0.2
    @Desc：晨光牛奶新鲜订（天上订小程序）每日自动签到，核对今日实得积分、连签天数与 10/20/30 天档位奖励发放记录，按日签与连签档位测算目标商品兑换缺口与预计天数（不自动补签、不扣积分）；vipId/openid 自动重解刷新并长期有效，自动捕获登录态（openid 或 vipId 任一捕获均即时通知确认，去重冷却不再锁死）
    @Params：任务 URL 的 ?v=1.0.2 后可追加参数。示例：#target=保鲜盒；未指定时仍可读取本地 chenguang_target。
    [rewrite_local]
    ^https:\/\/www\.tianshangding\.net\/XcxWebService\/TsdXcx\.asmx\/(?:get_vipId|GetOpenid_v2|Get_sessionKey)(?:\?|$) url script-response-body https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/chenguang.js?v=1.0.2
    ^https:\/\/www\.tianshangding\.net\/.*[?&](?:nzid|openid|vipId)= url script-request-header https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/chenguang.js?v=1.0.2
    ^https:\/\/vip\.tianshangding\.net\/api\/ url script-request-header https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/chenguang.js?v=1.0.2

    [task_local]
    16 8 * * * https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/chenguang.js?v=1.0.2, tag=晨光牛奶新鲜订, enabled=true

    [MITM]
    hostname = www.tianshangding.net, vip.tianshangding.net
    */

    var CG_TITLE = "晨光牛奶新鲜订";
    var CG_KEY = "chenguang_milk_qx_v1";
    var CG_COM = "CGRY";
    var CG_NZ = "CGRY87";
    var CG_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x18005131) NetType/WIFI Language/zh_CN";
    var CG_REF = "https://servicewechat.com/wx932ecb7b1a882869/67/page-frame.html";
    var CG_WWW = "https://www.tianshangding.net";
    var CG_VIP = "https://vip.tianshangding.net";
    var cgFinished = false;

    function cgDone(v) {
        if (cgFinished) return;
        cgFinished = true;
        if (typeof $done === "function") {
            try {
                if (v !== undefined) $done(v);
                else $done();
            } catch (e) {}
        }
    }

    function cgNotify(sub, body) {
        var s = sub || "";
        var m = body || "";
        try { console.log(CG_TITLE + " | " + s + "\n" + m); } catch (e) {}
        try { $notify(CG_TITLE, s, m); } catch (e2) { console.log(CG_TITLE + " 通知发送失败: " + e2); }
    }

    function cgReadState() {
        try {
            var raw = $prefs.valueForKey(CG_KEY);
            if (!raw) return {};
            var o = JSON.parse(raw);
            return (o && typeof o === "object" && !Array.isArray(o)) ? o : {};
        } catch (e) { console.log(CG_TITLE + " 读取本地存储异常"); return {}; }
    }

    function cgWriteState(st) {
        var keep = [
            "openid", "unionid", "sessionKey", "vipId", "comId", "nzid",
            "name", "telephone", "ua", "referer", "targetSpid",
            "pointsCache", "capturedAt", "lastRefreshAt",
            "lastCaptureNotifyKey", "lastCaptureNotifyAt"
        ];
        var cur = cgReadState();
        var merged = {};
        for (var i = 0; i < keep.length; i++) {
            var k = keep[i];
            if (cur[k] !== undefined && cur[k] !== null) merged[k] = cur[k];
            if (st[k] !== undefined && st[k] !== null && st[k] !== "") merged[k] = st[k];
        }
        if (st.openid === undefined || st.openid === "") {
            if (cur.openid) merged.openid = cur.openid;
        }
        if (st.vipId === undefined || st.vipId === "") {
            if (cur.vipId) merged.vipId = cur.vipId;
        }
        merged.lastCaptureNotifyAt = Math.max(st.lastCaptureNotifyAt || 0, cur.lastCaptureNotifyAt || 0);
        merged.capturedAt = Math.max(st.capturedAt || 0, cur.capturedAt || 0);
        try { $prefs.setValueForKey(JSON.stringify(merged), CG_KEY); } catch (e) { console.log(CG_TITLE + " | 写入本地存储异常: " + e); }
    }

    function cgHeader(h, name) {
        if (!h) return "";
        var low = name.toLowerCase();
        for (var k in h) {
            if (Object.prototype.hasOwnProperty.call(h, k) && k.toLowerCase() === low) return h[k] || "";
        }
        return "";
    }

    function cgParam(url, name) {
        if (!url) return "";
        var re = new RegExp("[?&]" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "=([^&#]*)");
        var m = url.match(re);
        if (!m) return "";
        try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
    }

    function cgParse(text) {
        if (!text) return null;
        var o = null;
        try { o = JSON.parse(text); } catch (e) { return null; }
        if (o && typeof o === "object" && !Array.isArray(o) && o.d !== undefined) {
            if (typeof o.d === "string") {
                try { return JSON.parse(o.d); } catch (e2) { return o.d; }
            }
            return o.d;
        }
        return o;
    }

    function cgTailPhone(p) {
        p = String(p || "").replace(/\D/g, "");
        return p.length >= 4 ? p.slice(-4) : "";
    }

    function cgNum(v, def) {
        var n = parseFloat(v);
        return isFinite(n) ? n : (def || 0);
    }

    function cgFmtNum(n) {
        n = Math.round(cgNum(n, 0) * 100) / 100;
        return (n % 1 === 0) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
    }

    function cgBjToday() {
        var d = new Date(Date.now() + 8 * 3600 * 1000);
        var y = d.getUTCFullYear();
        var m = d.getUTCMonth() + 1;
        var day = d.getUTCDate();
        var ymd = y + "-" + (m < 10 ? "0" + m : m) + "-" + (day < 10 ? "0" + day : day);
        return { ymd: ymd, year: y, month: m };
    }

    function cgSleep(ms) {
        return new Promise(function (resolve) { setTimeout(resolve, ms); });
    }

    function cgFetch(method, url, obj, st) {
        var headers = {
            "User-Agent": (st && st.ua) || CG_UA,
            "Referer": (st && st.referer) || CG_REF,
            "Accept": "*/*"
        };
        var opts = {
            url: url,
            method: method,
            headers: headers,
            opts: { hints: false, redirection: true }
        };
        if (obj !== null && obj !== undefined) {
            headers["Content-Type"] = "application/json;charset=utf-8";
            opts.body = JSON.stringify(obj);
        }
        return $task.fetch(opts).then(function (r) {
            var body = r && r.body !== undefined ? r.body : "";
            return { status: r ? r.statusCode : 0, json: cgParse(body), text: body };
        }, function (err) {
            var msg = "";
            try { msg = String((err && err.error) || err || "网络异常"); } catch (e) { msg = "网络异常"; }
            return { status: -1, json: null, text: "", error: msg.slice(0, 120) };
        });
    }

    function cgOk(j) {
        return !!(j && (j.success === true || j.code === 10000 || j.code === 200));
    }

    function cgGetVipListUrl(openid, comId) {
        return CG_WWW + "/XcxWebService/TsdXcx.asmx/get_vipId?openid=" + encodeURIComponent(openid) + "&comid=" + encodeURIComponent(comId || CG_COM);
    }

    function cgPickMember(arr) {
        if (!Array.isArray(arr) || !arr.length) return null;
        for (var i = 0; i < arr.length; i++) {
            if (arr[i] && arr[i].oid && String(arr[i].status) === "1") return arr[i];
        }
        for (var j = 0; j < arr.length; j++) {
            if (arr[j] && arr[j].oid) return arr[j];
        }
        return null;
    }

    function cgApplyMember(st, m) {
        if (!m) return;
        if (m.oid) st.vipId = String(m.oid);
        if (m.com_id) st.comId = String(m.com_id);
        if (m.openid) st.openid = String(m.openid);
        if (m.name !== undefined && m.name !== null) st.name = String(m.name);
        if (m.telephone !== undefined && m.telephone !== null) st.telephone = String(m.telephone);
        if (m.points !== undefined && m.points !== null && isFinite(parseFloat(m.points))) {
            st.pointsCache = cgNum(m.points, 0);
        }
    }

    function cgCapture() {
        try {
            var st = cgReadState();
            var hadCk = !!(st.vipId || st.openid);
            var beforeId = st.vipId || st.openid || "";
            var url = ($request && $request.url) || "";
            var reqH = ($request && $request.headers) || {};
            var shortPath = String(url).split("?")[0].replace(/^https?:\/\/[^\/]+/i, "");

            var ua = cgHeader(reqH, "User-Agent");
            var ref = cgHeader(reqH, "Referer");
            if (ua && ua.indexOf("MicroMessenger") >= 0) st.ua = ua;
            if (ref && ref.indexOf("servicewechat.com") >= 0 && ref.indexOf("wx932ecb7b1a882869") >= 0) st.referer = ref;

            var qOpenid = cgParam(url, "openid");
            if (qOpenid && qOpenid.length >= 10) st.openid = qOpenid;
            var qNz = cgParam(url, "nzid");
            if (qNz && /^CGRY\d+$/i.test(qNz)) st.nzid = qNz;
            var qCom = cgParam(url, "comid");
            if (qCom && qCom === CG_COM) st.comId = qCom;
            var qVip = cgParam(url, "vipId");
            if (qVip && qVip.length >= 16 && qVip !== "undefined" && qVip !== "null") st.vipId = qVip;

            if (typeof $response !== "undefined" && $response) {
                var j = cgParse($response.body || "");
                if (/getopenid_v2|get_sessionkey/i.test(url)) {
                    if (j && typeof j === "object") {
                        var src = j;
                        if (!src.openid && j.data && typeof j.data === "object") src = j.data;
                        if (src.openid) st.openid = String(src.openid);
                        if (src.unionid) st.unionid = String(src.unionid);
                        if (src.session_key) st.sessionKey = String(src.session_key);
                    }
                } else if (/get_vipid/i.test(url)) {
                    var m = cgPickMember(j);
                    if (m) cgApplyMember(st, m);
                }
            } else if ($request && $request.body && url.indexOf("vip.tianshangding.net") >= 0) {
                var bj = cgParse($request.body);
                if (bj && typeof bj === "object") {
                    if (!st.vipId && bj.vipId && String(bj.vipId).length >= 16) st.vipId = String(bj.vipId);
                    if (bj.comId && String(bj.comId) === CG_COM) st.comId = String(bj.comId);
                }
            }

            if (!st.comId) st.comId = CG_COM;
            var spid = cgParam(url, "spid");
            if (spid && /jifen/i.test(url)) st.targetSpid = spid;

            st.capturedAt = Date.now();

            var nowId = st.vipId || "";
            var nowKey = nowId || st.openid || "";
            var didNotify = false;
            if (nowKey) {
                var latest = cgReadState();
                var lastKey = latest.lastCaptureNotifyKey || "";
                var lastAt = latest.lastCaptureNotifyAt || st.lastCaptureNotifyAt || 0;
                var now = Date.now();
                if (!lastKey || nowKey !== lastKey || (now - lastAt > 6 * 3600 * 1000)) {
                    st.lastCaptureNotifyKey = nowKey;
                    st.lastCaptureNotifyAt = now;
                    cgWriteState(st);
                    didNotify = true;
                    var tail = cgTailPhone(st.telephone);
                    if (nowId) {
                        cgNotify(
                            "CK 已自动" + (hadCk && nowId !== beforeId ? "更新" : "获取"),
                            "凭证：" + (st.openid ? "openid + vipId（支持自动刷新）" : "vipId 已捕获") +
                            (tail ? "\n手机号尾号：" + tail : "") +
                            "\n同一账号重复打开不再提醒"
                        );
                    } else {
                        cgNotify(
                            "CK 已自动获取",
                            "已捕获 openid 登录凭证（运行任务时自动换取会员信息）" +
                            (tail ? "\n手机号尾号：" + tail : "") +
                            "\n同一账号重复打开不再提醒"
                        );
                    }
                }
            }
            if (!didNotify) {
                cgWriteState(st);
                console.log(CG_TITLE + " | 捕获处理完成（" + shortPath + "，openid:" + (st.openid ? "有" : "无") + " vipId:" + (st.vipId ? "有" : "无") + "，去重或冷却中不重复通知）");
            }
        } catch (e) {
            try { console.log(CG_TITLE + " | 捕获异常已放行: " + e); } catch (e2) {}
        }
        cgDone({});
    }

    async function cgRefreshCk(st) {
        if (st.openid) {
            var r = await cgFetch("GET", cgGetVipListUrl(st.openid, st.comId || CG_COM), null, st);
            var m = cgPickMember(r.json);
            if (m && m.oid) {
                cgApplyMember(st, m);
                st.lastRefreshAt = Date.now();
                cgWriteState(st);
                var tail = cgTailPhone(m.telephone);
                return {
                    ok: true,
                    member: m,
                    ckLine: "CK：已自动刷新并校验有效" + (tail ? "（尾号" + tail + "）" : "")
                };
            }
        }
        if (st.vipId) {
            var u = CG_VIP + "/api/appApi/getVipContinuousDays?vipId=" + encodeURIComponent(st.vipId);
            var r2 = await cgFetch("POST", u, { vipId: "" }, st);
            if (r2.status === 200 && cgOk(r2.json) && r2.json.data !== undefined && r2.json.data !== null && r2.json.data !== "") {
                st.lastRefreshAt = Date.now();
                cgWriteState(st);
                return {
                    ok: true,
                    member: null,
                    contDays: cgNum(r2.json.data, 0),
                    ckLine: "CK：校验有效（vipId 直连长期有效）"
                };
            }
        }
        return { ok: false };
    }

    function cgFetchGoods(st) {
        var nz = st.nzid || CG_NZ;
        var url = CG_WWW + "/XcxWebService/TsdXcx.asmx/get_online_jifen_sp?dnqd=WX&nzid=" + encodeURIComponent(nz) + "&first_mlid=";
        return cgFetch("GET", url, null, st).then(function (r) {
            var list = cgParseGoods(r.json);
            if (list.length || nz === CG_NZ) return list;
            var url2 = CG_WWW + "/XcxWebService/TsdXcx.asmx/get_online_jifen_sp?dnqd=WX&nzid=" + encodeURIComponent(CG_NZ) + "&first_mlid=";
            return cgFetch("GET", url2, null, st).then(function (r2) {
                return cgParseGoods(r2.json);
            });
        });
    }

    function cgParseGoods(j) {
        var out = [];
        var seen = {};
        if (!j || typeof j !== "object" || !j.online_sp || typeof j.online_sp !== "object") return out;
        var sp = j.online_sp;
        var keys = Object.keys(sp).sort(function (a, b) {
            if (a === "hd_jifen") return -1;
            if (b === "hd_jifen") return 1;
            return 0;
        });
        for (var i = 0; i < keys.length; i++) {
            var arr = sp[keys[i]];
            if (!Array.isArray(arr)) continue;
            for (var k = 0; k < arr.length; k++) {
                var it = arr[k];
                if (!it || !it.spid || seen[it.spid]) continue;
                var rawCost = it.price;
                if (rawCost === undefined || rawCost === null) rawCost = it.sale_price;
                if (rawCost === undefined || rawCost === null) rawCost = it.real_price;
                var cost = cgNum(rawCost, 0);
                if (cost <= 0) continue;
                seen[it.spid] = true;
                out.push({
                    spid: String(it.spid),
                    name: String(it.spmc || it.spid),
                    cost: cost,
                    stock: !(it.shouqing === true || it.xiajia === true)
                });
            }
        }
        return out;
    }

    function cgParseRules(j) {
        var out = [];
        if (!cgOk(j) || !Array.isArray(j.data)) return out;
        for (var i = 0; i < j.data.length; i++) {
            var d = cgNum(j.data[i] && j.data[i].continuousDays, 0);
            var p = cgNum(j.data[i] && j.data[i].rewardPoints, 0);
            if (d > 0) out.push({ d: d, p: p });
        }
        out.sort(function (a, b) { return a.d - b.d; });
        return out;
    }

    function cgDaysNeeded(need, streak, basePts, rules) {
        if (need <= 0) return 0;
        if (basePts <= 0 && (!rules || !rules.length)) return null;
        var acc = 0;
        var days = 0;
        var s = streak || 0;
        while (days < 200000) {
            days++;
            s++;
            var gain = basePts;
            for (var i = 0; i < rules.length; i++) {
                if (rules[i].d === s) gain += rules[i].p;
            }
            acc += gain;
            if (acc >= need) return days;
        }
        return null;
    }

    function cgFmtDays(days) {
        if (days === null || days === undefined) return "暂无法估算";
        if (days <= 0) return "今天即可兑换";
        if (days < 365) return "预计还需约 " + days + " 天";
        return "预计还需约 " + days + " 天（约 " + (days / 365).toFixed(1) + " 年）";
    }

    function cgShortGoods(g, curPoints, streak, basePts, rules) {
        var s = g.name + " 需" + cgFmtNum(g.cost) + "分";
        if (curPoints === null || curPoints === undefined) return s;
        var diff = Math.max(0, g.cost - curPoints);
        if (diff <= 0) return s + "（积分已够）";
        var d = cgDaysNeeded(diff, streak, basePts, rules);
        s += "（差" + cgFmtNum(diff) + "分";
        if (d !== null) s += "，约" + d + "天";
        return s + "）";
    }

    function cgGetRecords(vipId, year, month, st) {
        var u = CG_VIP + "/api/rewardManage/checkin/getUserRecords?vipId=" + encodeURIComponent(vipId) +
            "&year=" + encodeURIComponent(year) + "&month=" + encodeURIComponent(month);
        return cgFetch("POST", u, { vipId: "" }, st).then(function (r) {
            if (r.status === 200 && cgOk(r.json) && Array.isArray(r.json.data)) return r.json.data;
            return [];
        });
    }

    function cgGetContDays(vipId, st) {
        var u = CG_VIP + "/api/appApi/getVipContinuousDays?vipId=" + encodeURIComponent(vipId);
        return cgFetch("POST", u, { vipId: "" }, st).then(function (r) {
            if (r.status === 200 && cgOk(r.json) && r.json.data !== undefined && r.json.data !== null && r.json.data !== "") {
                return cgNum(r.json.data, 0);
            }
            return null;
        });
    }

    function cgFindTodayRec(list, ymd) {
        if (!Array.isArray(list)) return null;
        for (var i = 0; i < list.length; i++) {
            if (list[i] && String(list[i].checkinDate || "").slice(0, 10) === ymd) return list[i];
        }
        return null;
    }

    function cgParseTargetArg() {
        var kw = "";
        try {
            var vars = typeof $environment !== "undefined" && $environment && $environment.variables || {};
            if (Object.prototype.hasOwnProperty.call(vars, "target") && typeof vars.target === "string") {
                kw = vars.target.trim();
            }
            if (!kw) {
                var saved = $prefs.valueForKey("chenguang_target");
                if (saved) kw = String(saved);
            }
        } catch (e) { console.log(CG_TITLE + " 读取目标参数异常"); }
        return kw.replace(/^\s+|\s+$/g, "");
    }

    function cgPickTarget(goods, targetKw, st) {
        var note = "";
        if (targetKw) {
            var low = targetKw.toLowerCase();
            var matches = goods.filter(function (g) {
                return g.name.toLowerCase().indexOf(low) >= 0 ||
                    g.spid.toLowerCase() === low ||
                    g.spid.toLowerCase().indexOf(low) >= 0;
            });
            if (matches.length) {
                matches.sort(function (a, b) { return a.cost - b.cost; });
                return { target: matches[0], note: note };
            }
            note = "提示：未找到「" + targetKw + "」商品，已按默认目标估算";
        }
        if (st.targetSpid) {
            for (var i = 0; i < goods.length; i++) {
                if (goods[i].spid === st.targetSpid) return { target: goods[i], note: note };
            }
        }
        var pool = goods.filter(function (g) { return g.stock; });
        if (!pool.length) pool = goods;
        if (!pool.length) return { target: null, note: note };
        pool.sort(function (a, b) { return a.cost - b.cost; });
        return { target: pool[0], note: note };
    }

    async function cgRunTask() {
        var st = cgReadState();
        var targetKw = cgParseTargetArg();
        var ck = await cgRefreshCk(st);
        if (!ck.ok) {
            cgNotify("❌ CK 失效或未捕获", "未能用现有凭证查到会员信息。\n请用微信打开「晨光牛奶新鲜订」小程序并进入签到页停留几秒，脚本会自动重新捕获并更新 CK。");
            return;
        }

        var comId = st.comId || CG_COM;
        var vid = st.vipId;
        var today = cgBjToday();

        var prePack = await Promise.all([
            cgFetch("POST", CG_VIP + "/api/appApi/getAppContinueCheckInReward?comId=" + encodeURIComponent(comId), { vipId: "" }, st),
            cgFetch("POST", CG_VIP + "/api/appApi/getAppCheckInRule?comId=" + encodeURIComponent(comId), { comId: comId }, st),
            cgFetchGoods(st),
            cgGetRecords(vid, today.year, today.month, st),
            cgGetContDays(vid, st)
        ]);

        var rules = cgParseRules(prePack[0].json);
        var basePts = 1;
        if (cgOk(prePack[1].json) && prePack[1].json.data && prePack[1].json.data.rewardPoint !== undefined) {
            basePts = cgNum(prePack[1].json.data.rewardPoint, 1);
        }
        var goods = prePack[2] || [];
        var preRecords = prePack[3] || [];
        var preStreak = prePack[4];
        var preTodayRec = cgFindTodayRec(preRecords, today.ymd);
        var memberLast = ck.member && ck.member.last_checkin_date ? String(ck.member.last_checkin_date).slice(0, 10) : "";
        var alreadySigned = !!preTodayRec || memberLast === today.ymd;

        var signedNow = false;
        var signFailMsg = "";
        var signData = null;
        var prePoints = (ck.member && ck.member.points !== undefined && ck.member.points !== null && isFinite(parseFloat(ck.member.points))) ?
            cgNum(ck.member.points, 0) : (typeof st.pointsCache === "number" ? st.pointsCache : null);
        var memberFromPost = false;

        if (!alreadySigned) {
            var du = CG_VIP + "/api/rewardManage/checkin/doCheckIn?vipId=" + encodeURIComponent(vid);
            var dr = await cgFetch("POST", du, { vipId: "" }, st);
            var dj = dr.json;
            if (dr.status === 200 && cgOk(dj)) {
                signedNow = true;
                signData = dj.data || null;
            } else if (dj && dj.message && String(dj.message).indexOf("已签到") >= 0) {
                alreadySigned = true;
            } else {
                signFailMsg = (dj && dj.message) ? String(dj.message) : (dr.error || ("HTTP " + dr.status));
            }
            await cgSleep(500);
            var postPack = await Promise.all([
                cgGetRecords(vid, today.year, today.month, st),
                cgGetContDays(vid, st),
                st.openid ? cgFetch("GET", cgGetVipListUrl(st.openid, comId), null, st) : Promise.resolve(null)
            ]);
            var postRecs = postPack[0] || [];
            var postTodayRec = cgFindTodayRec(postRecs, today.ymd);
            var postStreak = postPack[1];
            var postMember = cgPickMember(postPack[2] ? postPack[2].json : null);
            if (postTodayRec) {
                preTodayRec = postTodayRec;
                preRecords = postRecs;
            }
            if (postStreak !== null && postStreak !== undefined) preStreak = postStreak;
            if (postMember) {
                cgApplyMember(st, postMember);
                ck.member = postMember;
                memberFromPost = true;
            }
        }

        if (!signedNow && !alreadySigned && preTodayRec) {
            alreadySigned = true;
            signFailMsg = "";
        }

        var streak = 0;
        if (preStreak !== null && preStreak !== undefined) streak = preStreak;
        else if (signData && signData.continuousDays) streak = cgNum(signData.continuousDays, 0);
        else if (ck.member && ck.member.checkin_continuous_days !== undefined) streak = cgNum(ck.member.checkin_continuous_days, 0);
        if (signedNow && streak < 1) streak = Math.max(1, cgNum(signData && signData.continuousDays, 1));

        var todayRec = preTodayRec || cgFindTodayRec(preRecords, today.ymd);
        var baseEarned = basePts;
        var contEarned = 0;
        var pointEarned = 0;
        if (todayRec) {
            baseEarned = cgNum(todayRec.basePoints, basePts);
            contEarned = cgNum(todayRec.continuousPoints, 0);
            pointEarned = cgNum(todayRec.pointEarned, baseEarned + contEarned);
        } else if (signData) {
            pointEarned = cgNum(signData.points, basePts);
            var rm = String(signData.remark || "").match(/连续签到奖励积分[：:]\s*([\d.]+)/);
            if (rm) contEarned = cgNum(rm[1], 0);
            else contEarned = Math.max(0, pointEarned - baseEarned);
            baseEarned = Math.max(0, pointEarned - contEarned);
        }

        var curPoints = null;
        if (memberFromPost && ck.member && ck.member.points !== undefined && ck.member.points !== null) {
            curPoints = cgNum(ck.member.points, 0);
        } else if (signedNow && prePoints !== null) {
            curPoints = prePoints + pointEarned;
        } else if (prePoints !== null) {
            curPoints = prePoints;
        }
        if (curPoints !== null) st.pointsCache = curPoints;
        cgWriteState(st);

        var lines = [];
        lines.push(ck.ckLine);

        var sub = "";
        if (signedNow) {
            sub = "签到成功 · 连签 " + streak + " 天";
            lines.push("签到：本次成功 +" + cgFmtNum(pointEarned) + " 积分｜连签 " + streak + " 天");
        } else if (alreadySigned || todayRec) {
            sub = "今日已签到 · 连签 " + streak + " 天";
            lines.push("签到：今日已签" + (pointEarned > 0 ? "（+" + cgFmtNum(pointEarned) + " 分）" : "") + "｜连签 " + streak + " 天");
        } else {
            sub = "签到失败";
            lines.push("签到：失败（" + (signFailMsg || "未知原因") + "）");
        }

        if (contEarned > 0) {
            var hitTier = "";
            for (var ri = 0; ri < rules.length; ri++) {
                if (rules[ri].d === streak) hitTier = "（" + rules[ri].d + "天档）";
            }
            lines.push("天数奖励：已自动领取 +" + cgFmtNum(contEarned) + " 分" + hitTier);
        } else {
            var nextRule = null;
            for (var rj = 0; rj < rules.length; rj++) {
                if (rules[rj].d > streak) { nextRule = rules[rj]; break; }
            }
            if (nextRule) {
                lines.push("天数奖励：再签 " + (nextRule.d - streak) + " 天自动得 +" + cgFmtNum(nextRule.p) + " 分（" + nextRule.d + "天档）");
            } else if (rules.length) {
                lines.push("天数奖励：已达最高 " + rules[rules.length - 1].d + " 天档，今日 +0");
            } else {
                lines.push("天数奖励：店铺未配置连签档位奖励");
            }
        }

        var picked = cgPickTarget(goods, targetKw, st);
        if (picked.note) lines.push(picked.note);
        if (!goods.length) {
            lines.push("兑换商品：积分商城暂未查到上架商品");
        } else if (picked.target) {
            var tg = picked.target;
            lines.push("目标兑换：" + tg.name + "（需 " + cgFmtNum(tg.cost) + " 积分）" + (tg.stock ? "" : " [缺货/下架]"));
            if (curPoints === null || curPoints === undefined) {
                lines.push("当前积分：暂未读取到（打开一次小程序首页可补全）");
            } else {
                var diff = tg.cost - curPoints;
                if (diff <= 0) {
                    lines.push("当前 " + cgFmtNum(curPoints) + " 积分｜已够兑换（多 " + cgFmtNum(-diff) + "）");
                    lines.push("预计时间：积分已够，可直接兑换");
                } else {
                    lines.push("积分缺口：现有 " + cgFmtNum(curPoints) + "｜还差 " + cgFmtNum(diff) + " 积分");
                    lines.push(cgFmtDays(cgDaysNeeded(diff, streak, basePts, rules)));
                }
            }
            if (!targetKw && goods.length > 1) {
                var others = goods.filter(function (g) { return g.spid !== tg.spid; });
                others.sort(function (a, b) {
                    if (a.stock !== b.stock) return a.stock ? -1 : 1;
                    return a.cost - b.cost;
                });
                for (var oi = 0; oi < Math.min(2, others.length); oi++) {
                    lines.push("其他：" + cgShortGoods(others[oi], curPoints, streak, basePts, rules));
                }
            }
        }

        var basis = "测算口径：日签+" + cgFmtNum(basePts);
        if (rules.length) {
            var rparts = [];
            for (var bi = 0; bi < rules.length; bi++) rparts.push(rules[bi].d + "天+" + cgFmtNum(rules[bi].p));
            basis += "，连签 " + rparts.join("/");
        }
        lines.push(basis + "（不含消费/分享）");

        cgNotify(sub, lines.join("\n"));
    }

    if (typeof $request !== "undefined" && $request && $request.url) {
        cgCapture();
    } else {
        setTimeout(function () {
            if (!cgFinished) {
                try { console.log(CG_TITLE + " 任务超时兜底结束"); } catch (e) {}
                cgDone();
            }
        }, 55000);
        var cgStartAt = Date.now();
        console.log(CG_TITLE + " 开始执行签到任务");
        Promise.resolve().then(cgRunTask).then(function () {
            console.log(CG_TITLE + " 任务结束，耗时 " + (Date.now() - cgStartAt) + " ms");
            cgDone();
        }, function (err) {
            cgNotify("脚本异常", String((err && err.message) || err).slice(0, 200));
            cgDone();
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
