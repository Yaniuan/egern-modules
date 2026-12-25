/*
 * Egern adapter for 奶茶先生.
 * Original logic: ZenmoFeiShi/Qx ncxs.js
 * The Qx globals below are scoped compatibility shims backed by Egern ctx.
 */

const MODULE_ID = "ncxs";
const MODULE_NAME = "奶茶先生";
const PREFIX = "NCXS";
const LAST_RESULT_KEY = "ncxs.legacy.last_result";
const LAST_SUCCESS_KEY = `${MODULE_ID}.last_success`;
const AUTH_CAPTURED_KEY = `${MODULE_ID}.auth_captured`;
const AUTH_UPDATED_AT_KEY = `${MODULE_ID}.auth_updated_at`;
const DAILY_PLAN_KEY = `${MODULE_ID}.daily_plan`;
const CAPTURE_NOTICE_KEY = `${MODULE_ID}.capture_notice_state`;
const SYNC_STATUS_KEY = `${MODULE_ID}.sync_status`;
const LAST_SYNCED_SIG_KEY = `${MODULE_ID}.last_synced_sig`;
const VIRTUAL_STATUS_URL = "https://pos.meituan.com/__egern/status";
const VIRTUAL_CHECKIN_URL = "https://pos.meituan.com/__egern/checkin";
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
  const $argument = typeof ctx?.env?.NCXS_ARGS === 'string' ? ctx.env.NCXS_ARGS : '';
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
    //2026/12/25
    /*
    @Name：奶茶先生
    @Author：TG@ZenMoFiShi
    @Version：1.0.0
    @Desc：奶茶先生小程序每日自动签到，累计天数奖励随签到由服务端自动发放并核对下一档进度；通过 x-user 自动换取新 token 刷新短效 CK（约2小时有效 JWT 免 wx.login code 自动续期）；自动捕获登录凭证、自动恢复 cardId 与按月轮换的活动 ID（打开奶茶先生小程序一次即可获取或恢复登录态）
    [rewrite_local]
    ^https?:\/\/(?:pos|rms)\.meituan\.com\/(?:api\/v1\/crm\/|api\/v1\/rmsmina\/|diancan\/api\/) url script-request-header https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/ncxs.js?v=1.0.0
    ^https?:\/\/pos\.meituan\.com\/api\/v1\/adapters\/crm\/member\/(?:login|register) url script-response-body https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/ncxs.js?v=1.0.0

    [task_local]
    35 7 * * * https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/ncxs.js?v=1.0.0, tag=奶茶先生, enabled=true

    [MITM]
    hostname = pos.meituan.com, rms.meituan.com
    */
    var NCXS_PREF_KEY = "ncxs_qx_state_v1";
    var NCXS_APP_ID = "wx824d634dc642de75";
    var NCXS_TENANT_ID = "11750547";
    var NCXS_ORG_ID = "2102753";
    var NCXS_DEF_CAMPAIGN_ID = "1013425466";
    var NCXS_BASE = "https://pos.meituan.com";
    var NCXS_QS = "?yodaReady=wx&csecappid=wx824d634dc642de75&csecplatform=3&csecversionname=130.44.000&csecversion=1.4.0";
    var NCXS_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x18005131) NetType/WIFI Language/zh_CN";
    var NCXS_REFERER = "https://servicewechat.com/" + NCXS_APP_ID + "/119/page-frame.html";
    var NCXS_REFRESH_HDR_KEYS = ["app-id", "x-appid", "tenantid", "orgid", "poiid", "poitype", "businessline", "appcode", "user-agent", "referer"];
    var NCXS_CTX_KEYS = ["app-id", "x-appid", "tenantid", "orgid", "poiid", "poitype", "businessline", "appcode", "cardid", "x-cardid", "x-openid", "x-unionid", "app-version", "versioncode", "app-platform", "app-type", "app-template", "app-container", "x-platform", "user-agent", "referer"];
    var NCXS_IS_TASK = (typeof $request === "undefined") && (typeof $response === "undefined");
    var NCXS_IS_RESP = (typeof $response !== "undefined");
    var NCXS_FINISHED = false;

    function ncxsLowerHeaders(obj) {
      var out = {}, k;
      if (!obj) return out;
      for (k in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, k)) out[String(k).toLowerCase()] = obj[k];
      }
      return out;
    }

    function ncxsDefHeaders() {
      return {
        "app-id": NCXS_APP_ID,
        "x-appid": NCXS_APP_ID,
        "tenantid": NCXS_TENANT_ID,
        "orgid": NCXS_ORG_ID,
        "poiid": "0",
        "poitype": "1",
        "businessline": "600",
        "appcode": "50",
        "app-version": "6.31.10",
        "versioncode": "6311000",
        "app-platform": "1",
        "app-type": "1",
        "app-template": "2",
        "app-container": "1",
        "x-platform": "71",
        "user-agent": NCXS_UA,
        "referer": NCXS_REFERER,
        "content-type": "application/json"
      };
    }

    function ncxsIsGoodVal(v) {
      return typeof v === "string" && v.length > 0 && v !== "undefined" && v !== "null" && v !== "null,null";
    }

    function ncxsB64Bytes(str) {
      var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
      var s = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
      while (s.length % 4) s += "=";
      var out = [], i, c1, c2, c3, c4, L = s.length;
      for (i = 0; i < L; i += 4) {
        c1 = chars.indexOf(s.charAt(i));
        c2 = chars.indexOf(s.charAt(i + 1));
        c3 = chars.indexOf(s.charAt(i + 2));
        c4 = chars.indexOf(s.charAt(i + 3));
        if (c1 < 0 || c2 < 0) break;
        out.push(String.fromCharCode(((c1 << 2) | (c2 >> 4)) & 255));
        if (s.charAt(i + 2) !== "=" && c3 >= 0) {
          out.push(String.fromCharCode((((c2 & 15) << 4) | (c3 >> 2)) & 255));
          if (s.charAt(i + 3) !== "=" && c4 >= 0) {
            out.push(String.fromCharCode((((c3 & 3) << 6) | c4) & 255));
          }
        }
      }
      return out.join("");
    }

    function ncxsJwtRaw(token) {
      var s = String(token || "");
      var idx = s.indexOf(":");
      if (s.indexOf("UNI-TOKEN-") === 0 && idx > 0) s = s.slice(idx + 1);
      var parts = s.split(".");
      return parts.length >= 2 ? parts[1] : "";
    }

    function ncxsJwtPayload(token) {
      try {
        var seg = ncxsJwtRaw(token);
        if (!seg) return {};
        var jsonStr = ncxsB64Bytes(seg);
        try {
          return JSON.parse(decodeURIComponent(jsonStr.split("").map(function(ch) {
            var h = ch.charCodeAt(0).toString(16);
            return "%" + (h.length === 1 ? "0" + h : h);
          }).join(""))) || {};
        } catch (e2) {
          return JSON.parse(jsonStr) || {};
        }
      } catch (e) {
        return {};
      }
    }

    function ncxsNormalizeToken(raw, tenantid) {
      if (!ncxsIsGoodVal(raw)) return "";
      var s = raw.replace(/^\s+|\s+$/g, "");
      if (s.indexOf("UNI-TOKEN-") === 0) {
        var p = s.split(":");
        if (p.length < 2 || p[1].indexOf(".") < 0) return "";
        return s;
      }
      if (s.indexOf("eyJ") !== 0 || s.split(".").length < 3) return "";
      var tid = tenantid || NCXS_TENANT_ID;
      return "UNI-TOKEN-" + tid + ":" + s;
    }

    function ncxsReadState() {
      var st = { xuser: "", token: "", exp: 0, headers: {}, campaignId: NCXS_DEF_CAMPAIGN_ID, cardId: "", memberId: "" };
      try {
        var raw = $prefs.valueForKey(NCXS_PREF_KEY);
        if (raw) {
          var j = JSON.parse(raw);
          if (j && typeof j === "object") {
            for (var k in j) {
              if (Object.prototype.hasOwnProperty.call(j, k)) st[k] = j[k];
            }
          }
        }
      } catch (e) {}
      if (!st.headers || typeof st.headers !== "object") st.headers = {};
      return st;
    }

    function ncxsSaveState(st) {
      try {
        $prefs.setValueForKey(JSON.stringify(st), NCXS_PREF_KEY);
      } catch (e) {}
    }

    function ncxsMergeCtxHeaders(st, h) {
      var changed = false, i, k, v;
      for (i = 0; i < NCXS_CTX_KEYS.length; i++) {
        k = NCXS_CTX_KEYS[i];
        v = h[k];
        if (!ncxsIsGoodVal(v)) continue;
        if ((k === "cardid" || k === "x-cardid") && String(v) === "0") continue;
        if (st.headers[k] !== v) {
          st.headers[k] = v;
          changed = true;
        }
      }
      return changed;
    }

    function ncxsBuildBizHeaders(st, token) {
      var h = ncxsDefHeaders(), i, k, v;
      for (i = 0; i < NCXS_CTX_KEYS.length; i++) {
        k = NCXS_CTX_KEYS[i];
        v = st.headers && st.headers[k];
        if (ncxsIsGoodVal(v)) h[k] = v;
      }
      if (st.xuser) h["x-user"] = st.xuser;
      if (token) h["x-token"] = token;
      if (st.cardId && String(st.cardId) !== "0") {
        h["cardid"] = String(st.cardId);
        h["x-cardid"] = String(st.cardId);
      }
      h["content-type"] = "application/json";
      return h;
    }

    function ncxsBuildRefreshHeaders(st) {
      var d = ncxsDefHeaders(), h = { "content-type": "application/json" }, i, k;
      for (i = 0; i < NCXS_REFRESH_HDR_KEYS.length; i++) {
        k = NCXS_REFRESH_HDR_KEYS[i];
        if (st.headers && ncxsIsGoodVal(st.headers[k])) h[k] = st.headers[k];
        else if (ncxsIsGoodVal(d[k])) h[k] = d[k];
      }
      h["x-user"] = st.xuser;
      return h;
    }

    function ncxsPad2(n) {
      return n < 10 ? "0" + n : String(n);
    }

    function ncxsTodayStr() {
      var d = new Date();
      return d.getFullYear() + "-" + ncxsPad2(d.getMonth() + 1) + "-" + ncxsPad2(d.getDate());
    }

    function ncxsShortTitle(s) {
      var t = String(s || "").replace(/^\s+|\s+$/g, "").replace(/^【[^】]*】\s*/, "");
      return t || String(s || "");
    }

    function ncxsMsgOf(j, fallback) {
      if (j) {
        if (j.msg) return String(j.msg);
        if (j.message) return String(j.message);
        if (j.status && j.status.msg) return String(j.status.msg);
      }
      return String(fallback || "未知错误");
    }

    function ncxsFetchJson(method, url, headers, bodyObj, policy, timeoutMs) {
      return new Promise(function(resolve) {
        var settled = false;
        var timer = setTimeout(function() {
          if (settled) return;
          settled = true;
          resolve({ ok: false, networkError: true, msg: "请求超时" });
        }, timeoutMs || 20000);
        var opts = { hints: false };
        if (policy) opts.policy = policy;
        var req = { url: url, method: method, headers: headers, opts: opts };
        if (bodyObj !== null && bodyObj !== undefined) {
          req.body = JSON.stringify(bodyObj);
          if (!req.headers["content-type"]) req.headers["content-type"] = "application/json";
        }
        try {
          $task.fetch(req).then(function(resp) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            var body = resp && typeof resp.body === "string" ? resp.body : "";
            var j = null;
            try { j = JSON.parse(body); } catch (e) {}
            resolve({ ok: true, statusCode: resp ? resp.statusCode : 0, json: j, raw: body.slice(0, 200) });
          }, function(err) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            var m = "网络请求异常";
            try {
              if (err) m = String(err.error || err.message || err);
            } catch (e) {}
            resolve({ ok: false, networkError: true, msg: m.slice(0, 120) });
          });
        } catch (e) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve({ ok: false, networkError: true, msg: String(e).slice(0, 120) });
        }
      });
    }

    function ncxsCheckToken(state, token, policy) {
      return ncxsFetchJson("GET", NCXS_BASE + "/api/v1/crm/frontend/customer/member/queryMemberId" + NCXS_QS, ncxsBuildBizHeaders(state, token), null, policy, 18000).then(function(r) {
        var j = r.json || {};
        var code = j.code;
        var valid = !!(r.ok && j && Number(code) === 0 && j.data !== null && j.data !== undefined);
        return { valid: valid, memberId: j ? j.data : null, code: code, msg: ncxsMsgOf(j, r.msg) };
      });
    }

    function ncxsRefreshViaXuser(state, policy) {
      if (!state.xuser) {
        return Promise.resolve({ ok: false, msg: "未捕获到 x-user（userTokenStr）凭证" });
      }
      return ncxsFetchJson("POST", NCXS_BASE + "/api/v1/adapters/crm/member/login", ncxsBuildRefreshHeaders(state), { verifyType: 9 }, policy, 20000).then(function(r) {
        var j = r.json || {};
        var rawTok = j && j.data && j.data.token ? String(j.data.token) : "";
        if (!r.ok || !j || Number(j.code) !== 0 || !rawTok) {
          return { ok: false, msg: ncxsMsgOf(j, r.msg || ("HTTP " + r.statusCode)) };
        }
        var tid = (state.headers && state.headers.tenantid) || NCXS_TENANT_ID;
        var norm = ncxsNormalizeToken(rawTok, tid);
        if (!norm) return { ok: false, msg: "刷新返回的 token 格式异常" };
        var exp = Number(ncxsJwtPayload(norm).exp || 0);
        return ncxsCheckToken(state, norm, policy).then(function(c) {
          if (!c.valid) return { ok: false, msg: "新 token 校验未通过：" + (c.msg || c.code) };
          return { ok: true, token: norm, exp: exp, memberId: c.memberId };
        });
      });
    }

    function ncxsEnsureToken(state, policy, forceRefresh) {
      var tok = state.token || "";
      var exp = tok ? Number(ncxsJwtPayload(tok).exp || state.exp || 0) : 0;
      function tryRefresh() {
        return ncxsRefreshViaXuser(state, policy).then(function(r) {
          if (r.ok) {
            if (state.memberId && r.memberId && String(state.memberId) !== String(r.memberId)) {
              return { ok: false, mismatch: true, msg: "刷新后的会员与原账号不一致" };
            }
            state.token = r.token;
            state.exp = r.exp || Number(ncxsJwtPayload(r.token).exp || 0);
            if (r.memberId) state.memberId = r.memberId;
            ncxsSaveState(state);
            return { ok: true, token: r.token, refreshed: true, memberId: r.memberId };
          }
          if (tok) {
            return ncxsCheckToken(state, tok, policy).then(function(c) {
              if (c.valid && (!state.memberId || String(state.memberId) === String(c.memberId))) {
                return { ok: true, token: tok, refreshed: false, memberId: c.memberId };
              }
              return { ok: false, msg: r.msg || "CK 已失效" };
            });
          }
          return { ok: false, msg: r.msg || "CK 已失效" };
        });
      }
      if (tok && exp * 1000 - Date.now() > 600000 && !forceRefresh) {
        return ncxsCheckToken(state, tok, policy).then(function(c) {
          if (c.valid) {
            if (state.memberId && c.memberId && String(state.memberId) !== String(c.memberId)) {
              return { ok: false, mismatch: true, msg: "当前 token 与原账号不一致" };
            }
            if (c.memberId) state.memberId = c.memberId;
            state.exp = exp;
            ncxsSaveState(state);
            return { ok: true, token: tok, refreshed: false, memberId: c.memberId };
          }
          return tryRefresh();
        });
      }
      return tryRefresh();
    }

    function ncxsIncentiveLabels(list) {
      var out = [];
      for (var i = 0; i < (list || []).length; i++) {
        var it = list[i] || {};
        var amt = Number(it.amount) || 0;
        var t = Number(it.incentiveType);
        if (t === 3) {
          out.push((amt || 1) + "积分");
        } else if (t === 1) {
          var title = it.simpleCouponTemplateTO && it.simpleCouponTemplateTO.title ? it.simpleCouponTemplateTO.title : (it.incentiveName || "优惠券");
          title = ncxsShortTitle(title);
          out.push(title + (amt > 1 ? "×" + amt : ""));
        } else if (t === 7) {
          out.push(it.incentiveName || "勋章");
        } else if (it.incentiveName) {
          out.push(String(it.incentiveName) + (amt > 1 ? "×" + amt : ""));
        }
      }
      return out;
    }

    function ncxsParseRules(data) {
      var groups = (data && data.incentiveRuleGroups) || [];
      var milestones = [], dailyLabels = [];
      for (var gi = 0; gi < groups.length; gi++) {
        var g = groups[gi] || {};
        var rules = g.incentiveRules || [];
        if (Number(g.ruleGroupCode) === 1) {
          for (var ri = 0; ri < rules.length; ri++) {
            var r = rules[ri] || {}, attrs = r.attributes || [], days = 0;
            for (var ai = 0; ai < attrs.length; ai++) {
              var ak = attrs[ai] && attrs[ai].attributeKey;
              var av = attrs[ai] && attrs[ai].attributeValue;
              if (ak === "CAMPAIGN_STEP_AMOUNT_THRESHOLD") days = parseInt(av, 10) || 0;
              if (ak === "INTERACTIVE_TASK_PROGRESS_CONFIG" && !days) {
                try { days = parseInt(JSON.parse(av).targetAmount, 10) || 0; } catch (e) {}
              }
            }
            var labels = ncxsIncentiveLabels(r.incentives || []);
            if (days > 0 && labels.length) milestones.push({ days: days, label: labels.join(" + ") });
          }
        } else if (Number(g.ruleGroupCode) === 0) {
          for (var di = 0; di < rules.length; di++) {
            dailyLabels = dailyLabels.concat(ncxsIncentiveLabels((rules[di] || {}).incentives || []));
          }
        }
      }
      milestones.sort(function(a, b) { return a.days - b.days; });
      return { milestones: milestones, dailyLabels: dailyLabels };
    }

    function ncxsCouponTitlesFromIssued(arr) {
      var out = [];
      for (var i = 0; i < (arr || []).length; i++) {
        var it = arr[i] || {};
        var cand = it.couponTitle || it.title || (it.data && (it.data.name || it.data.couponTitle)) || (it.displayData && it.displayData.title) || (it.originData && it.originData.title) || (it.couponTemplate && it.couponTemplate.title) || "";
        if (cand) out.push(ncxsShortTitle(cand));
      }
      return out;
    }

    function ncxsStripTags(s) {
      return String(s || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
    }

    function ncxsFinish() {
      if (NCXS_FINISHED) return;
      NCXS_FINISHED = true;
      try { $done(); } catch (e) {}
    }

    function ncxsRunTask() {
      var policy = "";
      var args = {};
      try {
        if (typeof $argument === "string" && $argument) {
          var pairs = $argument.split("&");
          for (var i = 0; i < pairs.length; i++) {
            var p = pairs[i].split("=");
            if (p.length >= 2) args[decodeURIComponent(p[0])] = decodeURIComponent(p.slice(1).join("="));
          }
        }
      } catch (e) {}
      if (args.policy) policy = args.policy;
      var forceRefresh = args.force === "1" || args.force === "true";
      var state = ncxsReadState();
      var defH = ncxsDefHeaders(), hk;
      for (hk in defH) {
        if (!ncxsIsGoodVal(state.headers[hk])) state.headers[hk] = defH[hk];
      }
      if (state.cardId && String(state.cardId) !== "0") {
        state.headers.cardid = String(state.cardId);
        state.headers["x-cardid"] = String(state.cardId);
      }
      var campaignId = String(args.campaignId || state.campaignId || NCXS_DEF_CAMPAIGN_ID);
      var timeoutGuard = setTimeout(function() { ncxsFinish(); }, 48000);

      function notifyOnceDaily(subtitle, body, forceNotify) {
        var t = ncxsTodayStr();
        if (!forceNotify && state.lastFailNotifyDate === t) return;
        state.lastFailNotifyDate = t;
        try { $notify("奶茶先生", subtitle, body); } catch (e) {}
      }

      function apiPost(path, bodyObj, token) {
        return ncxsFetchJson("POST", NCXS_BASE + path + NCXS_QS, ncxsBuildBizHeaders(state, token), bodyObj, policy, 20000);
      }

      ncxsEnsureToken(state, policy, forceRefresh).then(function(ens) {
        if (!ens.ok) {
          var why = ens.mismatch ? "刷新出的会员与已记录账号不一致，已停止以防串号" : ("自动刷新失败：" + (ens.msg || "未知原因"));
          var bodyTxt = why + "\n当前 token 有效期约 2 小时，脚本平时靠已捕获的 x-user 自动换新 token。若 x-user 也已过期，请在 QX 开启抓包后打开一次「奶茶先生」小程序（首页或签到页停留几秒），抓到后下次运行会自动签到并发放天数奖励。";
          state.lastRun = { at: Date.now(), ok: false, text: "CK 失效\n" + bodyTxt };
          ncxsSaveState(state);
          notifyOnceDaily("CK 失效，待重新抓取", bodyTxt, forceRefresh || args.manual === "1");
          console.log("奶茶先生: CK 失效 " + why);
          clearTimeout(timeoutGuard);
          ncxsFinish();
          return;
        }
        var token = ens.token;
        var refreshed = ens.refreshed;

        apiPost("/api/v1/crm/frontend/campaign/display", { campaignId: String(campaignId) }, token).then(function(dispR) {
          var dj = dispR.json || {};
          if (!dispR.ok || !dj || Number(dj.code) !== 0 || !dj.data || !dj.data.campaignInfo) {
            var em = ncxsMsgOf(dj, dispR.msg || ("code " + (dj.code || dispR.statusCode)));
            state.lastRun = { at: Date.now(), ok: false, text: "活动信息获取失败：" + em };
            ncxsSaveState(state);
            try { $notify("奶茶先生", "活动查询失败", state.lastRun.text); } catch (e) {}
            clearTimeout(timeoutGuard);
            ncxsFinish();
            return;
          }
          var d = dj.data;
          var ci = d.campaignInfo || {};
          var cardInfo = (d.userInfo && d.userInfo.cardInfo) || {};
          var nowMs = Date.now();
          if (cardInfo.memberId && state.memberId && String(cardInfo.memberId) !== String(state.memberId)) {
            var mm = "会员卡所属会员与当前 token 不一致，已停止以防串号";
            state.lastRun = { at: Date.now(), ok: false, text: mm };
            ncxsSaveState(state);
            try { $notify("奶茶先生", "账号校验不一致", mm); } catch (e2) {}
            clearTimeout(timeoutGuard);
            ncxsFinish();
            return;
          }
          var cardId = cardInfo.cardId || state.cardId || state.headers.cardid || "";
          if (cardId && String(cardId) !== "0") {
            state.cardId = String(cardId);
            state.headers.cardid = String(cardId);
            state.headers["x-cardid"] = String(cardId);
          }
          state.campaignId = String(campaignId);
          var rulesInfo = ncxsParseRules(d);
          var actName = ci.name || "签到送好礼";
          var attrName = "";
          var ciAttrs = ci.attributes || [];
          for (var ai = 0; ai < ciAttrs.length; ai++) {
            if (ciAttrs[ai].attributeKey === "REGISTER_CARD_TYPE_NAME") attrName = ciAttrs[ai].attributeValue || "";
          }

          if ((ci.startTime && nowMs < ci.startTime) || (ci.endTime && nowMs > ci.endTime)) {
            var endTxt = ci.endTime ? new Date(ci.endTime) : null;
            var endStr = endTxt ? (endTxt.getFullYear() + "-" + ncxsPad2(endTxt.getMonth() + 1) + "-" + ncxsPad2(endTxt.getDate())) : "";
            var campMsg = "当前活动「" + actName + "」" + (ci.endTime && nowMs > ci.endTime ? ("已于 " + endStr + " 结束") : "尚未开始") + "。请打开一次小程序「签到」页面，抓到新一期活动 ID 后会自动继续签到。";
            state.lastRun = { at: Date.now(), ok: false, text: campMsg };
            ncxsSaveState(state);
            notifyOnceDaily("签到活动未在进行中", campMsg, forceRefresh);
            clearTimeout(timeoutGuard);
            ncxsFinish();
            return;
          }

          if (!cardId || String(cardId) === "0") {
            var ncMsg = "未获取到会员卡 cardId，请打开一次小程序「签到」页面完成抓取";
            state.lastRun = { at: Date.now(), ok: false, text: ncMsg };
            ncxsSaveState(state);
            notifyOnceDaily("缺少会员卡信息", ncMsg, forceRefresh);
            clearTimeout(timeoutGuard);
            ncxsFinish();
            return;
          }

          var startMs = ci.startTime || (nowMs - 45 * 86400000);
          var endMs = ci.endTime || (nowMs + 45 * 86400000);
          function getRecords() {
            return apiPost("/api/v1/crm/frontend/campaign/sign-in/records-and-incentives", { startTime: startMs, endTime: endMs, queryOnlySignInRecordInRange: false, campaignId: String(campaignId) }, token);
          }

          getRecords().then(function(rec1R) {
            var rec1 = rec1R.json || {};
            if (!rec1R.ok || !rec1 || Number(rec1.code) !== 0) {
              var rm = "查询签到状态失败：" + ncxsMsgOf(rec1, rec1R.msg || ("HTTP " + rec1R.statusCode));
              state.lastRun = { at: Date.now(), ok: false, text: rm };
              ncxsSaveState(state);
              try { $notify("奶茶先生", "签到状态查询失败", rm); } catch (e3) {}
              clearTimeout(timeoutGuard);
              ncxsFinish();
              return;
            }
            ncxsSaveState(state);

            var signedBefore = rec1.alreadySignedInToday === true;
            var partPromise;
            if (signedBefore) {
              partPromise = Promise.resolve({ skipped: true, code: 0 });
            } else {
              var cidNum = Number(cardId);
              var bodyCard = isNaN(cidNum) ? String(cardId) : cidNum;
              partPromise = apiPost("/api/v1/crm/frontend/campaign/sign-in/participate", { campaignId: String(campaignId), cardId: bodyCard, couponDisplayScene: 44, styleVersion: 2 }, token).then(function(pr) {
                var pj = pr.json || {};
                if (!pr.ok) return { networkError: true, msg: pr.msg || "签到请求网络异常" };
                if (pj && Number(pj.code) === 0) return { ok: true, code: 0, raw: pj };
                var pmsg = ncxsMsgOf(pj, "签到返回异常");
                if (Number(pj && pj.code) === 90600 || pmsg.indexOf("已签到") >= 0) return { ok: true, already: true, code: pj.code, raw: pj };
                return { ok: false, code: pj && pj.code, msg: pmsg, raw: pj };
              });
            }

            partPromise.then(function(partRes) {
              getRecords().then(function(rec2R) {
                var rec = (rec2R.ok && rec2R.json && Number(rec2R.json.code) === 0) ? rec2R.json : rec1;
                var trs = rec.totalSignInRecords || {};
                var inRange = rec.signInRecordsInRange || [];
                var totalCount = (trs.totalSignInCount !== null && trs.totalSignInCount !== undefined && !isNaN(Number(trs.totalSignInCount))) ? Number(trs.totalSignInCount) : inRange.length;
                var totalPoint = Number(trs.totalIssuedPointAmount) || 0;
                var totalCoupon = Number(trs.totalIssuedCouponNum) || 0;
                var signedNow = rec.alreadySignedInToday === true || signedBefore || (partRes && (partRes.ok === true));

                var issueParts = [];
                if (partRes && partRes.ok && partRes.raw) {
                  var praw = partRes.raw;
                  var pPoint = Number(praw.issuedPointAmount) || 0;
                  var pCoupon = Number(praw.issuedCouponNum) || 0;
                  var pMedal = Number(praw.issuedMedalNum) || 0;
                  if (pPoint > 0) issueParts.push(pPoint + "积分");
                  var ctitles = ncxsCouponTitlesFromIssued(praw.issuedCouponDisplayInfos);
                  if (ctitles.length) {
                    issueParts = issueParts.concat(ctitles);
                  } else if (pCoupon > 0) {
                    var hitM = null;
                    for (var mi = 0; mi < rulesInfo.milestones.length; mi++) {
                      if (rulesInfo.milestones[mi].days === totalCount) hitM = rulesInfo.milestones[mi];
                    }
                    if (hitM) issueParts.push(hitM.label);
                    else issueParts.push("优惠券×" + pCoupon);
                  }
                  if (pMedal > 0) issueParts.push("勋章×" + pMedal);
                }

                var reached = [], nextM = null;
                for (var i = 0; i < rulesInfo.milestones.length; i++) {
                  var m = rulesInfo.milestones[i];
                  if (m.days <= totalCount) reached.push(m);
                  else if (!nextM) nextM = m;
                }

                var lines = [];
                lines.push("活动：" + actName + (attrName ? "（" + attrName + "）" : ""));
                var statusText = "签到成功";
                if (partRes && partRes.skipped) statusText = "今日已签到";
                else if (partRes && partRes.already) statusText = "今日已签到";
                else if (partRes && partRes.ok) statusText = "签到成功";
                else if (partRes && !partRes.ok) statusText = "签到失败（" + (partRes.msg || "未知原因") + "）";
                lines.push("签到状态：" + statusText);

                if (issueParts.length) {
                  lines.push("本次获得：" + issueParts.join(" + "));
                } else if (partRes && partRes.ok && !partRes.skipped && !partRes.already && rulesInfo.dailyLabels.length) {
                  lines.push("今日奖励：" + rulesInfo.dailyLabels.join(" + ") + "（签到自动发放）");
                }

                lines.push("累计签到：" + totalCount + " 天");
                if (rulesInfo.milestones.length) {
                  var mLine = "天数奖励（签到自动发放）：已达成 " + reached.length + "/" + rulesInfo.milestones.length + " 档";
                  lines.push(mLine);
                  if (nextM) {
                    lines.push("下一档：再签 " + (nextM.days - totalCount) + " 天（满 " + nextM.days + " 天）得 " + nextM.label);
                  } else {
                    lines.push("天数奖励：" + rulesInfo.milestones.length + " 档已全部达成");
                  }
                } else {
                  var nsText = rec.nextStepIncentives && rec.nextStepIncentives.nextStepIncentivesContent ? ncxsStripTags(rec.nextStepIncentives.nextStepIncentivesContent) : "";
                  lines.push("天数奖励：签到达标自动发放" + (nsText ? " · " + nsText : ""));
                }
                lines.push("累计已发：积分 " + totalPoint + (totalCoupon > 0 ? " · 券 " + totalCoupon + " 张" : ""));
                lines.push("凭证：" + (refreshed ? "已自动刷新 CK" : "当前 CK 有效"));

                var isFail = !!(partRes && partRes.ok === false);
                var subtitle = isFail ? "签到失败" : (partRes && (partRes.skipped || partRes.already) && !issueParts.length ? "今日已签到" : (signedNow ? "签到成功" : "已执行签到"));
                state.lastSignDate = ncxsTodayStr();
                state.lastSignOk = !isFail;
                state.lastRun = { at: Date.now(), ok: !isFail, text: lines.join("\n") };
                ncxsSaveState(state);
                try { $notify("奶茶先生", subtitle, lines.join("\n")); } catch (e4) {}
                console.log("奶茶先生: " + subtitle + "，累计 " + totalCount + " 天，凭证" + (refreshed ? "已自动刷新" : "复用"));
                clearTimeout(timeoutGuard);
                ncxsFinish();
              });
            });
          });
        });
      }).catch(function(err) {
        var em = "脚本异常：" + String(err && err.message ? err.message : err).slice(0, 100);
        try { console.log("奶茶先生: " + em); } catch (e5) {}
        try { $notify("奶茶先生", "运行异常", em); } catch (e6) {}
        clearTimeout(timeoutGuard);
        ncxsFinish();
      });
    }

    function ncxsCaptureFromHeaders(st, h) {
      var changed = false;
      var hadXuser = !!st.xuser;
      var xuChanged = false;
      if (ncxsIsGoodVal(h["x-user"]) && String(h["x-user"]).length >= 10) {
        if (st.xuser !== h["x-user"]) {
          st.xuser = String(h["x-user"]);
          st.memberId = "";
          changed = true;
          xuChanged = true;
        }
      }
      if (ncxsMergeCtxHeaders(st, h)) changed = true;
      var xtok = ncxsNormalizeToken(h["x-token"], st.headers.tenantid);
      if (xtok) {
        var pl = ncxsJwtPayload(xtok);
        var newExp = Number(pl.exp || 0);
        var oldExp = Number(st.exp || 0);
        if (xtok !== st.token && newExp >= oldExp - 60) {
          st.token = xtok;
          st.exp = newExp || oldExp;
          changed = true;
        }
      }
      var cid = h["cardid"] || h["x-cardid"];
      if (ncxsIsGoodVal(cid) && String(cid) !== "0") {
        if (String(st.cardId) !== String(cid)) { st.cardId = String(cid); changed = true; }
        st.headers.cardid = String(cid);
        st.headers["x-cardid"] = String(cid);
      }
      if (h["campaigntype"] === "87" && ncxsIsGoodVal(h["campaignid"])) {
        if (String(st.campaignId) !== String(h["campaignid"])) {
          st.campaignId = String(h["campaignid"]);
          changed = true;
        }
      }
      var url = typeof $request !== "undefined" && $request ? String($request.url || "") : "";
      var m = url.match(/[?&]campaignId=([0-9]{5,20})/);
      if (m && (url.indexOf("sign-in") >= 0 || (h["campaigntype"] === "87"))) {
        if (String(st.campaignId) !== String(m[1])) { st.campaignId = String(m[1]); changed = true; }
      }
      return { changed: changed, firstCapture: !hadXuser && !!st.xuser, xuChanged: xuChanged };
    }

    function ncxsHandleRequest() {
      try {
        var h = ncxsLowerHeaders($request && $request.headers);
        if (!ncxsIsGoodVal(h["x-user"]) && !ncxsIsGoodVal(h["x-token"])) {
          $done({});
          return;
        }
        var st = ncxsReadState();
        var r = ncxsCaptureFromHeaders(st, h);
        if (r.changed) {
          st.updatedAt = Date.now();
          ncxsSaveState(st);
          var now = Date.now();
          if (r.firstCapture) {
            st.lastCkNotifyAt = now;
            ncxsSaveState(st);
            $notify("奶茶先生", "CK 已获取", "已捕获登录凭证，后续将自动刷新 CK、签到并发放累计天数奖励");
          } else if (r.xuChanged && (!st.lastCkNotifyAt || now - st.lastCkNotifyAt > 86400000)) {
            st.lastCkNotifyAt = now;
            ncxsSaveState(st);
            $notify("奶茶先生", "CK 已自动更新", "检测到新的登录凭证，已自动保存");
          }
        }
      } catch (e) {
        try { console.log("奶茶先生抓 CK 异常: " + String(e)); } catch (e2) {}
      }
      try { $done({}); } catch (e3) {}
    }

    function ncxsHandleResponse() {
      try {
        var body = $response && $response.body ? String($response.body) : "";
        if (body && body.indexOf('"token"') >= 0) {
          var j = JSON.parse(body);
          if (j && Number(j.code) === 0 && j.data && j.data.token) {
            var reqH = ncxsLowerHeaders(typeof $request !== "undefined" && $request ? $request.headers : {});
            var st = ncxsReadState();
            var r = ncxsCaptureFromHeaders(st, reqH);
            var changed = r.changed, first = r.firstCapture;
            var tid = st.headers.tenantid || NCXS_TENANT_ID;
            var norm = ncxsNormalizeToken(String(j.data.token), tid);
            if (norm) {
              var exp = Number(ncxsJwtPayload(norm).exp || 0);
              if (exp >= Number(st.exp || 0) - 60) {
                if (st.token !== norm) { st.token = norm; changed = true; }
                if (exp) st.exp = exp;
              }
            }
            if (j.data.cardId && String(j.data.cardId) !== "0") {
              st.cardId = String(j.data.cardId);
              st.headers.cardid = String(j.data.cardId);
              st.headers["x-cardid"] = String(j.data.cardId);
              changed = true;
            }
            if (changed) {
              st.updatedAt = Date.now();
              ncxsSaveState(st);
              if (first) {
                st.lastCkNotifyAt = Date.now();
                ncxsSaveState(st);
                $notify("奶茶先生", "CK 已获取", "登录/注册成功，新 CK 已保存");
              }
            }
          }
        }
      } catch (e) {
        try { console.log("奶茶先生响应抓 CK 异常: " + String(e)); } catch (e2) {}
      }
      try { $done({}); } catch (e3) {}
    }

    if (NCXS_IS_TASK) {
      ncxsRunTask();
    } else if (NCXS_IS_RESP) {
      ncxsHandleResponse();
    } else {
      ncxsHandleRequest();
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
