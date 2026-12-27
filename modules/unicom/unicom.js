/*
 * Egern adapter for 中国联通净化与签到.
 * Sign logic: Tag36/Surge unicom_sign.js (multi-account).
 * Ad-clean logic: Tag36/Surge unicom-ad-clean.js.
 * Qx/Surge globals below are scoped compatibility shims backed by Egern ctx.
 */

const MODULE_ID = "unicom";
const MODULE_NAME = "中国联通签到";
const PREFIX = "UNICOM";
const LAST_RESULT_KEY = "cmcc-sign.legacy.last_result";
const LAST_SUCCESS_KEY = `${MODULE_ID}.last_success`;
const AUTH_CAPTURED_KEY = `${MODULE_ID}.auth_captured`;
const AUTH_UPDATED_AT_KEY = `${MODULE_ID}.auth_updated_at`;
const DAILY_PLAN_KEY = `${MODULE_ID}.daily_plan`;
const CAPTURE_NOTICE_KEY = `${MODULE_ID}.capture_notice_state`;
const SYNC_STATUS_KEY = `${MODULE_ID}.sync_status`;
const LAST_SYNCED_SIG_KEY = `${MODULE_ID}.last_synced_sig`;
const VIRTUAL_STATUS_URL = "https://act.10010.com/__egern/status";
const VIRTUAL_CHECKIN_URL = "https://act.10010.com/__egern/checkin";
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


// ---- Ad-clean upstream (Tag36/Surge) wrapped with scoped shims ----
function runUnicomAdClean($request, $response, $done, $persistentStore, $prefs, $argument, $notification, $httpClient, $task) {
    /*
     * 中国联通 App 净化脚本 (Surge)
     * 适用版本：中国联通 iOS 13.x（基于实机抓包与前端源码精准适配）
     * 功能：
     *  - 去除开屏广告、首页「附近 闪送」/弹窗/悬浮窗/顶栏营销动图/大促轮播/专属优惠/OMO卡片/底部瀑布流与兜底卡片/热搜词
     *  - 还原底栏第 3 栏「送话费」广告图标为干净的「商城」图标
     *  - 去除服务页营销位
     *  - 净化「我的」页：保留「我的套餐/家庭/副卡/合约/云盘」与「我的订单」，彻底隐藏「装宽带」横幅、右侧「套餐升级」、「我的设备」、底部两排推广图标、「到期积分」、「我的钱包/借钱」与红点
     *  - 内置「我的 → 净化设置」可视化开关面板，实时持久化至 Surge 本地存储
     */

    const STORE_KEY = "UNICOM_PURE_SETTINGS";
    const SIGN_ACCOUNTS_KEY = "UNICOM_SIGN_ACCOUNTS_V1";

    const DEFAULT_OPTS = {
      EnableAdClean: true,
      EnableSign: true,
      SignCapture: true,
      HideNearbyTab: true,
      HideHomeTabs: true,
      HideHomeFeed: true,
      HideReminder: false,
      HideMyDevice: true,
      HideMyPoints: true,
      HideMyWallet: true,
      HideMyGrid: true,
    };

    const OPT_KEYS = Object.keys(DEFAULT_OPTS);

    function safeParse(str) {
      try {
        return JSON.parse(str);
      } catch (e) {
        return null;
      }
    }

    function isPlainObj(v) {
      return v !== null && typeof v === "object" && !Array.isArray(v);
    }

    function toBool(v) {
      if (typeof v === "boolean") return v;
      const s = String(v).trim().toLowerCase();
      if (s === "true" || s === "1" || s === "yes") return true;
      if (s === "false" || s === "0" || s === "no") return false;
      return null;
    }

    function parseRawArgMap(raw) {
      const map = {};
      if (typeof raw !== "string" || !raw.trim()) return map;
      raw.split("&").forEach((pair) => {
        const idx = pair.indexOf("=");
        if (idx <= 0) return;
        const k = decodeURIComponent(pair.slice(0, idx).trim());
        const v = decodeURIComponent(pair.slice(idx + 1).trim());
        if (k) map[k] = v;
      });
      return map;
    }

    function parseArgs(raw) {
      const opts = Object.assign({}, DEFAULT_OPTS);
      const map = parseRawArgMap(raw);
      Object.keys(map).forEach((k) => {
        const v = toBool(map[k]);
        if (k in opts && v !== null) opts[k] = v;
      });
      return opts;
    }

    const RAW_ARG_STR = typeof $argument === "string" ? $argument : "";
    const WITH_SIGN = toBool(parseRawArgMap(RAW_ARG_STR).WithSign) === true;

    function readStoredSettings() {
      try {
        if (typeof $persistentStore === "undefined" || !$persistentStore || typeof $persistentStore.read !== "function") {
          return null;
        }
        const raw = $persistentStore.read(STORE_KEY);
        if (!raw) return null;
        const parsed = safeParse(raw);
        return isPlainObj(parsed) ? parsed : null;
      } catch (e) {
        return null;
      }
    }

    function writeStoredSettings(data) {
      try {
        if (typeof $persistentStore === "undefined" || !$persistentStore || typeof $persistentStore.write !== "function") {
          return { ok: false, err: "当前客户端不支持本地存储" };
        }
        const serialized = JSON.stringify(data);
        const written = $persistentStore.write(serialized, STORE_KEY);
        if (written === false) {
          return { ok: false, err: "存储写入返回false" };
        }
        const verify = $persistentStore.read(STORE_KEY);
        if (verify !== serialized) {
          return { ok: false, err: "回读校验失败" };
        }
        return { ok: true };
      } catch (e) {
        return { ok: false, err: "存储异常: " + (e && e.message ? e.message : String(e)) };
      }
    }

    function getSignAccountCount() {
      try {
        if (typeof $persistentStore === "undefined" || !$persistentStore || typeof $persistentStore.read !== "function") {
          return 0;
        }
        const raw = $persistentStore.read(SIGN_ACCOUNTS_KEY);
        if (!raw) return 0;
        const arr = safeParse(raw);
        return Array.isArray(arr) ? arr.filter((x) => isPlainObj(x) && x.v === 3 && (x.cookie || x.onlineBody)).length : 0;
      } catch (e) {
        return 0;
      }
    }

    function clearSignAccounts() {
      try {
        if (typeof $persistentStore === "undefined" || !$persistentStore || typeof $persistentStore.write !== "function") {
          return { ok: false, err: "当前客户端不支持本地存储" };
        }
        const written = $persistentStore.write("[]", SIGN_ACCOUNTS_KEY);
        if (written === false) {
          return { ok: false, err: "清空写入失败" };
        }
        return { ok: true };
      } catch (e) {
        return { ok: false, err: "清空异常: " + (e && e.message ? e.message : String(e)) };
      }
    }

    function loadEffectiveOpts() {
      const merged = parseArgs(RAW_ARG_STR);
      const saved = readStoredSettings();
      if (saved) {
        OPT_KEYS.forEach((k) => {
          const b = toBool(saved[k]);
          if (b !== null) merged[k] = b;
        });
      }
      return merged;
    }

    const OPTS = loadEffectiveOpts();

    function jsonResp(status, payload) {
      return {
        response: {
          status: status || 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-cache, no-store, must-revalidate",
          },
          body: JSON.stringify(payload),
        },
      };
    }

    function handleSettingsRequest(url) {
      if (/\/unicompure\/clear_sign(\?|$)/.test(url)) {
        const res = clearSignAccounts();
        if (!res.ok) return $done(jsonResp(200, { ok: false, err: res.err }));
        return $done(jsonResp(200, { ok: true, count: 0 }));
      }

      if (/\/unicompure\/reset(\?|$)/.test(url)) {
        const defaults = parseArgs(RAW_ARG_STR);
        const res = writeStoredSettings(defaults);
        if (!res.ok) return $done(jsonResp(200, { ok: false, err: res.err }));
        return $done(jsonResp(200, { ok: true, opts: defaults }));
      }

      if (/\/unicompure\/save(\?|$)/.test(url)) {
        const rawBody = ($request && $request.body) || "";
        const incoming = safeParse(rawBody);
        if (!isPlainObj(incoming)) {
          return $done(jsonResp(200, { ok: false, err: "未收到有效参数" }));
        }
        const next = loadEffectiveOpts();
        OPT_KEYS.forEach((k) => {
          if (k in incoming) {
            const b = toBool(incoming[k]);
            if (b !== null) next[k] = b;
          }
        });
        const res = writeStoredSettings(next);
        if (!res.ok) return $done(jsonResp(200, { ok: false, err: res.err }));
        return $done(jsonResp(200, { ok: true, opts: next }));
      }

      return $done({});
    }

    function buildNoCacheHeaders(origHeaders) {
      const headers = {};
      if (isPlainObj(origHeaders)) {
        Object.keys(origHeaders).forEach((k) => {
          const lk = k.toLowerCase();
          if (
            lk === "content-length" ||
            lk === "content-encoding" ||
            lk === "etag" ||
            lk === "last-modified" ||
            lk === "cache-control"
          ) {
            return;
          }
          headers[k] = origHeaders[k];
        });
      }
      headers["Cache-Control"] = "no-cache, no-store, must-revalidate";
      return headers;
    }

    function injectIntoHead(html, snippet) {
      if (/<\/head>/i.test(html)) {
        return html.replace(/<\/head>/i, snippet + "</head>");
      }
      return snippet + html;
    }

    function cleanHomeJingxuanHtml(html) {
      if (!OPTS.EnableAdClean || !OPTS.HideHomeFeed || typeof html !== "string") return null;
      const style =
        '<style id="unicom-pure-home">' +
        "#loadmon,#app{display:none!important;height:0!important;overflow:hidden!important}" +
        "html,body{margin:0!important;padding:0!important;height:0!important;min-height:0!important;max-height:0!important;overflow:hidden!important;background:transparent!important}" +
        "</style>";
      return injectIntoHead(html, style);
    }

    function cleanMyInfoHtml(html) {
      if (typeof html !== "string") return null;

      const baseCss =
        "#unicom-pure-entry.up-fallback{" +
        "margin:12px 12px 0;padding:14px 16px;background:#fff;border-radius:12px;" +
        "display:flex;align-items:center;justify-content:space-between;" +
        "box-shadow:0 1px 4px rgba(0,0,0,.04);cursor:pointer;-webkit-tap-highlight-color:transparent;" +
        "font-family:-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif;box-sizing:border-box}" +
        "#unicom-pure-entry.up-fallback .up-l{display:flex;align-items:center;gap:10px}" +
        "#unicom-pure-entry.up-fallback .up-ic{width:24px;height:24px;display:block;flex-shrink:0}" +
        "#unicom-pure-entry.up-fallback .up-t{font-size:15px;font-weight:500;color:#222}" +
        "#unicom-pure-entry.up-fallback .up-r{font-size:16px;color:#b5b5b5;font-weight:500}" +
        "#unicom-pure-entry.up-tile{cursor:pointer;-webkit-tap-highlight-color:transparent}" +
        "#unicom-pure-mask{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.45);" +
        "display:none;align-items:flex-end;justify-content:center;" +
        "font-family:-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif}" +
        "#unicom-pure-mask.show{display:flex}" +
        "#unicom-pure-sheet{width:100%;max-height:84vh;background:#f5f5f7;border-radius:18px 18px 0 0;" +
        "display:flex;flex-direction:column;overflow:hidden;box-sizing:border-box}" +
        "#unicom-pure-sheet .up-hd{display:flex;align-items:center;justify-content:space-between;" +
        "padding:14px 16px;background:#fff;border-bottom:1px solid #ececef;flex-shrink:0}" +
        "#unicom-pure-sheet .up-hd-t{font-size:16px;font-weight:600;color:#111}" +
        "#unicom-pure-sheet .up-hd-x{font-size:22px;line-height:1;color:#888;padding:0 4px;border:0;background:none}" +
        "#unicom-pure-sheet .up-bd{overflow-y:auto;-webkit-overflow-scrolling:touch;padding:10px 14px 8px;flex:1;min-height:0}" +
        "#unicom-pure-sheet .up-sec{font-size:12px;color:#8e8e93;padding:4px 4px 6px;font-weight:500}" +
        "#unicom-pure-sheet .up-grp{background:#fff;border-radius:12px;overflow:hidden;margin-bottom:10px}" +
        "#unicom-pure-sheet .up-row{display:flex;align-items:center;justify-content:space-between;" +
        "padding:11px 14px;border-bottom:1px solid #f2f2f5;font-size:15px;color:#222}" +
        "#unicom-pure-sheet .up-row:last-child{border-bottom:0}" +
        "#unicom-pure-sheet .up-sw{position:relative;width:46px;height:26px;flex-shrink:0}" +
        "#unicom-pure-sheet .up-sw input{opacity:0;width:0;height:0;position:absolute}" +
        "#unicom-pure-sheet .up-sl{position:absolute;inset:0;background:#d9d9de;border-radius:26px;transition:.2s}" +
        "#unicom-pure-sheet .up-sl:before{content:'';position:absolute;width:22px;height:22px;left:2px;top:2px;" +
        "background:#fff;border-radius:50%;box-shadow:0 1px 3px rgba(0,0,0,.22);transition:.2s}" +
        "#unicom-pure-sheet .up-sw input:checked+.up-sl{background:#34c759}" +
        "#unicom-pure-sheet .up-sw input:checked+.up-sl:before{transform:translateX(20px)}" +
        "#unicom-pure-sheet .up-ft{display:flex;gap:10px;padding:10px 14px 14px;background:#f5f5f7;" +
        "border-top:1px solid #e8e8ec;flex-shrink:0}" +
        "#unicom-pure-sheet .up-btn{flex:1;height:42px;border-radius:11px;border:0;font-size:15px;font-weight:600}" +
        "#unicom-pure-sheet .up-btn-save{background:#e60012;color:#fff}" +
        "#unicom-pure-sheet .up-btn-reset{background:#fff;color:#333;border:1px solid #dcdce0}" +
        "#unicom-pure-sheet .up-cnt{font-size:14px;color:#666}" +
        "#unicom-pure-sheet .up-btn-mini{padding:5px 12px;border-radius:8px;border:1px solid #f0cfd2;background:#fff5f5;color:#d93025;font-size:13px;font-weight:500}" +
        "#unicom-pure-toast{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:100000;" +
        "background:rgba(20,20,20,.88);color:#fff;padding:10px 18px;border-radius:10px;font-size:14px;" +
        "display:none;max-width:80vw;text-align:center;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif}";

      const bannerCss =
        "#myPackage .screenTypeDiv,#myPackage .new12-box>:not(.box-left){display:none!important}" +
        "#myPackage .new12-box .box-left{max-width:100%!important;width:100%!important;flex:1!important}" +
        "#myPackage .detail-box .detail-top-box{width:100%!important;margin-right:0!important}" +
        ".mypage>:not(.allbox):not(#unicom-pure-entry):not([data-up-keep]){display:none!important}";

      // 与「我的订单」线性轮廓图标同风格的深灰极简盾牌勾线图标（#222222，线宽 1.75，圆角端点）
      const iconSvgDataUri =
        "data:image/svg+xml;charset=utf-8," +
        encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#222222" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M12 3.2L5.2 5.9v5.1c0 4.5 2.9 8.3 6.8 9.8 3.9-1.5 6.8-5.3 6.8-9.8V5.9L12 3.2z"/>' +
            '<path d="M9.1 12.1l2 2 3.9-4.1"/>' +
          "</svg>"
        );

      const initialOptsJson = JSON.stringify(OPTS);
      const bannerCssJson = JSON.stringify(bannerCss);
      const iconUriJson = JSON.stringify(iconSvgDataUri);
      const withSignJson = JSON.stringify(WITH_SIGN);
      const signCountJson = JSON.stringify(WITH_SIGN ? getSignAccountCount() : 0);

      const script =
        "<script>(function(){" +
        "var opts=" + initialOptsJson + ";" +
        "var BANNER_CSS=" + bannerCssJson + ";" +
        "var ICON_URI=" + iconUriJson + ";" +
        "var WITH_SIGN=" + withSignJson + ";" +
        "var signCount=" + signCountJson + ";" +
        "var GROUPS=[" +
        "{title:'',items:[['EnableAdClean','净化总开关']]}," +
        "{title:'首页',items:[" +
        "['HideNearbyTab','隐藏「附近 闪送」']," +
        "['HideHomeTabs','隐藏购物频道栏']," +
        "['HideHomeFeed','隐藏底部推荐流']," +
        "['HideReminder','隐藏全部服务提醒']" +
        "]}," +
        "{title:'我的',items:[" +
        "['HideMyDevice','隐藏「我的设备」']," +
        "['HideMyPoints','隐藏「到期积分」']," +
        "['HideMyWallet','隐藏「我的钱包」']," +
        "['HideMyGrid','隐藏底部推广图标']" +
        "]}" +
        "];" +
        "if(WITH_SIGN){" +
        "GROUPS.push({title:'自动签到',isSign:true,items:[" +
        "['EnableSign','启用自动签到']," +
        "['SignCapture','抓取签到凭证']" +
        "]});" +
        "}" +
        "function syncBannerStyle(){" +
        "var st=document.getElementById('unicom-pure-banner-css');" +
        "if(opts.EnableAdClean){" +
        "if(!st){st=document.createElement('style');st.id='unicom-pure-banner-css';st.textContent=BANNER_CSS;(document.head||document.documentElement).appendChild(st);}" +
        "}else if(st&&st.parentNode){st.parentNode.removeChild(st);}" +
        "}" +
        "function showToast(msg){" +
        "var t=document.getElementById('unicom-pure-toast');" +
        "if(!t){t=document.createElement('div');t.id='unicom-pure-toast';document.body.appendChild(t);}" +
        "t.textContent=msg;t.style.display='block';" +
        "clearTimeout(t._tm);t._tm=setTimeout(function(){t.style.display='none';},2200);" +
        "}" +
        "function ensureModal(){" +
        "var mask=document.getElementById('unicom-pure-mask');" +
        "if(mask)return mask;" +
        "mask=document.createElement('div');mask.id='unicom-pure-mask';" +
        "var sections='';" +
        "for(var g=0;g<GROUPS.length;g++){" +
        "var grp=GROUPS[g];" +
        "if(grp.title)sections+='<div class=\"up-sec\">'+grp.title+'</div>';" +
        "var rows='';" +
        "for(var i=0;i<grp.items.length;i++){" +
        "var k=grp.items[i][0],label=grp.items[i][1];" +
        "rows+='<div class=\"up-row\"><span>'+label+'</span><label class=\"up-sw\"><input type=\"checkbox\" data-k=\"'+k+'\"><span class=\"up-sl\"></span></label></div>';" +
        "}" +
        "if(grp.isSign){" +
        "rows+='<div class=\"up-row\"><span class=\"up-cnt\">已保存 <span id=\"up-sign-cnt\">'+signCount+'</span> 个账号</span><button id=\"up-clear-sign\" class=\"up-btn-mini\" type=\"button\">清空账号</button></div>';" +
        "}" +
        "sections+='<div class=\"up-grp\">'+rows+'</div>';" +
        "}" +
        "mask.innerHTML='<div id=\"unicom-pure-sheet\">'+" +
        "'<div class=\"up-hd\"><span class=\"up-hd-t\">中国联通 · 净化设置</span><button class=\"up-hd-x\" type=\"button\">×</button></div>'+" +
        "'<div class=\"up-bd\">'+sections+'</div>'+" +
        "'<div class=\"up-ft\"><button class=\"up-btn up-btn-reset\" type=\"button\">恢复默认</button><button class=\"up-btn up-btn-save\" type=\"button\">保存设置</button></div>'+" +
        "'</div>';" +
        "mask.addEventListener('click',function(ev){if(ev.target===mask)mask.classList.remove('show');});" +
        "mask.querySelector('.up-hd-x').addEventListener('click',function(){mask.classList.remove('show');});" +
        "var clrBtn=mask.querySelector('#up-clear-sign');" +
        "if(clrBtn){" +
        "clrBtn.addEventListener('click',function(){" +
        "if(signCount<=0){showToast('当前无已保存账号');return;}" +
        "if(!clrBtn._armed){" +
        "clrBtn._armed=true;clrBtn.textContent='确认清空';" +
        "clearTimeout(clrBtn._tm);clrBtn._tm=setTimeout(function(){clrBtn._armed=false;clrBtn.textContent='清空账号';},3500);" +
        "return;" +
        "}" +
        "clearTimeout(clrBtn._tm);clrBtn._armed=false;clrBtn.textContent='清空账号';" +
        "fetch('/unicompure/clear_sign',{method:'POST'})" +
        ".then(function(r){return r.json();})" +
        ".then(function(d){" +
        "if(d&&d.ok){signCount=0;var c=mask.querySelector('#up-sign-cnt');if(c)c.textContent='0';showToast('已清空全部签到账号');}" +
        "else{showToast('清空失败：'+((d&&d.err)||'未知错误'));}" +
        "}).catch(function(e){showToast('清空失败：'+(e&&e.message?e.message:'请求异常'));});" +
        "});" +
        "}" +
        "mask.querySelector('.up-btn-save').addEventListener('click',function(){" +
        "var next={};var inputs=mask.querySelectorAll('input[data-k]');" +
        "for(var i=0;i<inputs.length;i++)next[inputs[i].getAttribute('data-k')]=!!inputs[i].checked;" +
        "fetch('/unicompure/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(next)})" +
        ".then(function(r){return r.json();})" +
        ".then(function(d){" +
        "if(d&&d.ok){opts=d.opts||next;syncBannerStyle();sweep();mask.classList.remove('show');showToast('已保存，重启联通后全部生效');}" +
        "else{showToast('保存失败：'+((d&&d.err)||'未知错误'));}" +
        "}).catch(function(e){showToast('保存失败：'+(e&&e.message?e.message:'请求异常'));});" +
        "});" +
        "mask.querySelector('.up-btn-reset').addEventListener('click',function(){" +
        "fetch('/unicompure/reset',{method:'POST'})" +
        ".then(function(r){return r.json();})" +
        ".then(function(d){" +
        "if(d&&d.ok){opts=d.opts||opts;syncModal();syncBannerStyle();sweep();mask.classList.remove('show');showToast('已恢复默认，重启联通生效');}" +
        "else{showToast('重置失败：'+((d&&d.err)||'未知错误'));}" +
        "}).catch(function(e){showToast('重置失败：'+(e&&e.message?e.message:'请求异常'));});" +
        "});" +
        "document.body.appendChild(mask);" +
        "return mask;" +
        "}" +
        "function syncModal(){" +
        "var mask=ensureModal();var inputs=mask.querySelectorAll('input[data-k]');" +
        "for(var i=0;i<inputs.length;i++){var k=inputs[i].getAttribute('data-k');inputs[i].checked=!!opts[k];}" +
        "}" +
        "function openSettings(ev){if(ev){ev.preventDefault();ev.stopPropagation();}syncModal();ensureModal().classList.add('show');}" +
        "function findOrderTile(orderCard){" +
        "var all=orderCard.querySelectorAll('div,span,p,a');" +
        "var labelEl=null;" +
        "for(var i=0;i<all.length;i++){" +
        "var n=all[i];" +
        "if(n.children.length===0&&(n.textContent||'').replace(/\\s+/g,'')==='我的订单'){labelEl=n;break;}" +
        "}" +
        "if(!labelEl)return null;" +
        "var cur=labelEl.parentElement;" +
        "for(var depth=0;depth<4&&cur&&cur!==orderCard;depth++){" +
        "var imgs=cur.querySelectorAll('img');" +
        "if(imgs.length===1&&cur.parentElement){return cur;}" +
        "cur=cur.parentElement;" +
        "}" +
        "return null;" +
        "}" +
        "function mountBesideOrder(orderCard){" +
        "var existing=document.getElementById('unicom-pure-entry');" +
        "if(existing&&existing.classList.contains('up-tile')&&orderCard.contains(existing))return true;" +
        "var tile=findOrderTile(orderCard);" +
        "if(!tile||!tile.parentElement)return false;" +
        "if(existing&&existing.parentNode)existing.parentNode.removeChild(existing);" +
        "var clone=tile.cloneNode(true);" +
        "clone.id='unicom-pure-entry';" +
        "clone.classList.add('up-tile');" +
        "var img=clone.querySelector('img');" +
        "if(img){img.src=ICON_URI;img.removeAttribute('data-src');img.style.objectFit='contain';}" +
        "var leaves=clone.querySelectorAll('div,span,p,a');" +
        "for(var i=0;i<leaves.length;i++){" +
        "if(leaves[i].children.length===0&&(leaves[i].textContent||'').replace(/\\s+/g,'')==='我的订单'){leaves[i].textContent='净化设置';}" +
        "}" +
        "var dots=clone.querySelectorAll('[class*=\"red\"],[class*=\"dot\"],[class*=\"badge\"],[class*=\"corner\"],[class*=\"mark\"],[class*=\"tip\"]');" +
        "for(var j=0;j<dots.length;j++){if(dots[j]!==img&&dots[j].textContent!=='净化设置')dots[j].style.display='none';}" +
        "clone.addEventListener('click',openSettings,true);" +
        "var box=tile.parentElement;" +
        "box.insertBefore(clone,tile.nextSibling);" +
        "try{var cs=window.getComputedStyle(box);if(box.children.length<=2&&(cs.justifyContent==='space-between'||cs.justifyContent==='space-around')){box.style.justifyContent='flex-start';}}catch(e){}" +
        "return true;" +
        "}" +
        "function ensureFallbackEntry(root){" +
        "if(document.getElementById('unicom-pure-entry'))return;" +
        "var card=document.createElement('div');card.id='unicom-pure-entry';card.className='up-fallback';" +
        "card.innerHTML='<div class=\"up-l\"><img class=\"up-ic\" src=\"'+ICON_URI+'\" alt=\"\"><span class=\"up-t\">净化设置</span></div><span class=\"up-r\">›</span>';" +
        "card.addEventListener('click',openSettings);" +
        "root.appendChild(card);" +
        "}" +
        "function setKeep(el,keep){" +
        "if(keep){el.setAttribute('data-up-keep','1');el.style.removeProperty('display');}" +
        "else{el.removeAttribute('data-up-keep');}" +
        "}" +
        "function sweep(){" +
        "syncBannerStyle();" +
        "var root=document.querySelector('.mypage');if(!root)return;" +
        "var on=!!opts.EnableAdClean;" +
        "var kids=root.children;" +
        "var mounted=false;" +
        "for(var i=0;i<kids.length;i++){" +
        "var el=kids[i];if(!el||el.id==='myPackage'||el.id==='unicom-pure-entry'||(el.classList&&el.classList.contains('allbox')))continue;" +
        "var txt=(el.textContent||'');" +
        "if(txt.indexOf('我的订单')!==-1){" +
        "setKeep(el,true);" +
        "if(mountBesideOrder(el))mounted=true;" +
        "var nodes=el.querySelectorAll('div,span,a,p');" +
        "for(var j=0;j<nodes.length;j++){" +
        "var t=(nodes[j].textContent||'').replace(/\\s+/g,'');" +
        "if(/^(流量套餐|领话费|领会员|领福利|送会员|送话费|话费券|优惠券|特惠套餐)>?$/.test(t)&&nodes[j].children.length<=2){" +
        "if(on){nodes[j].style.setProperty('display','none','important');}else{nodes[j].style.removeProperty('display');}" +
        "}" +
        "}" +
        "continue;" +
        "}" +
        "if(!on){setKeep(el,true);continue;}" +
        "if(txt.indexOf('我的设备')!==-1||txt.indexOf('换机享补贴')!==-1){setKeep(el,!opts.HideMyDevice);continue;}" +
        "if(txt.indexOf('享数码好物')!==-1||txt.indexOf('1元1GB')!==-1||txt.indexOf('积分兑好物')!==-1||(txt.indexOf('宽带办理')!==-1&&txt.indexOf('选靓号')!==-1)){setKeep(el,!opts.HideMyGrid);continue;}" +
        "if(txt.indexOf('到期积分')!==-1||txt.indexOf('可用积分')!==-1||txt.indexOf('积分当钱花')!==-1){setKeep(el,!opts.HideMyPoints);continue;}" +
        "if(txt.indexOf('我的钱包')!==-1||txt.indexOf('话费优惠')!==-1||txt.indexOf('话费立减')!==-1){setKeep(el,!opts.HideMyWallet);continue;}" +
        "setKeep(el,false);" +
        "}" +
        "if(!mounted&&sweep._allowFallback)ensureFallbackEntry(root);" +
        "}" +
        "var obs=new MutationObserver(sweep);" +
        "function boot(){sweep();obs.observe(document.documentElement,{childList:true,subtree:true});}" +
        "if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',boot);}else{boot();}" +
        "setTimeout(sweep,300);setTimeout(function(){sweep._allowFallback=true;sweep();},900);" +
        "})();</script>";

      const initialBannerStyle = OPTS.EnableAdClean
        ? '<style id="unicom-pure-banner-css">' + bannerCss + "</style>"
        : "";
      const style = '<style id="unicom-pure-base">' + baseCss + "</style>" + initialBannerStyle;
      return injectIntoHead(html, style + script);
    }

    function cleanAccountListData(obj) {
      if (!isPlainObj(obj)) return false;
      let changed = false;
      if (isPlainObj(obj.adv) && isPlainObj(obj.adv.startup_adv)) {
        if (Array.isArray(obj.adv.startup_adv.advCntList) && obj.adv.startup_adv.advCntList.length > 0) {
          obj.adv.startup_adv.advCntList = [];
          changed = true;
        }
        if (obj.adv.startup_adv.qkActId) {
          obj.adv.startup_adv.qkActId = "";
          changed = true;
        }
      }
      return changed;
    }

    const SIGNIN_TAB_URL =
      "https://img.client.10010.com/SigininApp/index.html?cdncachetime=cdncachetime&channel=shouye&webViewNavIsHidden=webViewNavIsHidden#/";
    const KEFU_MINI_URL =
      "https://edop_unicom?appid=edop_unicom_3652df63&publishType=2&path=index.html";

    function cleanClientConfig(obj) {
      if (!isPlainObj(obj) || typeof obj.DTO !== "string") return false;
      const dto = safeParse(obj.DTO);
      if (!isPlainObj(dto)) return false;
      dto.tencentAdvertFlag = "0";
      dto.adMaxTime = "0";
      dto.homePopUpUrl = "";
      dto.dailyLotteryIsShow = "0";
      dto.woKouLingOpen = "0";
      dto.logupload = "0";
      dto.clientClickLogUpload = "0";
      dto.isOpenClickCount = "0";
      obj.DTO = JSON.stringify(dto);
      return true;
    }

    function cleanQueryIndexCfig(obj) {
      if (!isPlainObj(obj) || !isPlainObj(obj.data)) return false;
      const d = obj.data;
      obj.cacheTime = "0";
      d.h5CDNCacheTime = 1;
      d.kaiPingShowFlag = "0";
      d.blackBarOpenFlag = false;
      d.blackBarUrl = "";
      d.badgeText = "";
      d.esimPadSwitchFlag = "0";
      d.esimIphoneTitle = "";
      d.esimIphoneJumpUrl = "";
      d.esimPadTitle = "";
      d.esimPadJumpUrl = "";
      d.satisfiedSwitch = "0";
      d.userGuidSwitch = "0";
      d.guidPageOpenFlag = false;
      d.signImg = "";
      d.signedImg = "";
      d.signDiffImg = "";
      d.signUrl = "";
      if (OPTS.HideNearbyTab) {
        d.indexHeadTabOpenFlag = false;
        if (isPlainObj(d.indexHeadTab)) {
          d.indexHeadTab.img = "";
          if (Array.isArray(d.indexHeadTab.tabCfgArray)) {
            d.indexHeadTab.tabCfgArray = d.indexHeadTab.tabCfgArray.filter(
              (t) => isPlainObj(t) && t.title === "首页"
            );
          }
        }
      }
      if (OPTS.HideHomeTabs) {
        d.indexSelectedTabOpenFlag = false;
        if (isPlainObj(d.indexSelectedTab)) {
          d.indexSelectedTab.tabCfgArray = [];
        }
      }
      if (OPTS.HideMyDevice) {
        d.myDeviceSwitchFlag = "0";
        d.myDeviceProgramUrls = "";
      }
      return true;
    }

    function cleanFuInter(obj) {
      if (!isPlainObj(obj)) return false;
      let changed = false;
      if (isPlainObj(obj["HomeFusion.backGroundQuery"])) {
        obj["HomeFusion.backGroundQuery"].result = [];
        changed = true;
      }
      if (isPlainObj(obj["HomeFusion.fuchuangAdv_A8"])) {
        obj["HomeFusion.fuchuangAdv_A8"].advCntList = [];
        changed = true;
      }
      if (isPlainObj(obj["HomeFusion.bottomLabel"])) {
        // 第 3 栏（商城）改为「签到」，第 4 栏（权益）改为「通通客服」（官方 edop_unicom_3652df63 小程序）
        obj["HomeFusion.bottomLabel"].bottomMallKey = {
          bottomStartTime: "2025-01-01 00:00:00",
          bottomEndTime: "2035-12-31 23:59:59",
          isLoad: "1",
          linkUrl: SIGNIN_TAB_URL,
          miniProgramUrl: "",
          pageType: "1",
          bottomPicInfoVo: [
            {
              arrangementType: "0",
              iconUrl: "https://img.client.10010.com/unicompure/tab_sign_unsel.png?v=2",
              indexType: "0",
              title: "签到",
              typeName: "点击前",
            },
            {
              arrangementType: "0",
              iconUrl: "https://img.client.10010.com/unicompure/tab_sign_sel.png?v=2",
              indexType: "1",
              title: "签到",
              typeName: "点击后",
            },
          ],
        };
        obj["HomeFusion.bottomLabel"].bottomWealthKey = {
          bottomStartTime: "2025-01-01 00:00:00",
          bottomEndTime: "2035-12-31 23:59:59",
          isLoad: "1",
          linkUrl: KEFU_MINI_URL,
          miniProgramUrl: KEFU_MINI_URL,
          pageType: "2",
          bottomPicInfoVo: [
            {
              arrangementType: "0",
              iconUrl: "https://img.client.10010.com/unicompure/tab_kefu_unsel.png?v=2",
              indexType: "0",
              title: "通通客服",
              typeName: "点击前",
            },
            {
              arrangementType: "0",
              iconUrl: "https://img.client.10010.com/unicompure/tab_kefu_sel.png?v=2",
              indexType: "1",
              title: "通通客服",
              typeName: "点击后",
            },
          ],
        };
        changed = true;
      }
      return changed;
    }

    function cleanNavHome(obj) {
      if (!isPlainObj(obj) || !isPlainObj(obj.datas)) return false;
      if (Array.isArray(obj.datas.homeTopMenuItems) && obj.datas.homeTopMenuItems.length > 0) {
        // 去掉首页顶栏右上角的「通通/客服」与「签到」，保留搜索框内「扫一扫」
        const filtered = obj.datas.homeTopMenuItems.filter((item) => {
          if (!isPlainObj(item)) return false;
          const name = String(item.menuName || "").trim();
          return name !== "通通" && name !== "签到" && name !== "客服";
        });
        if (filtered.length !== obj.datas.homeTopMenuItems.length) {
          obj.datas.homeTopMenuItems = filtered;
          return true;
        }
      }
      return false;
    }

    function cleanNineQueryCfig(obj) {
      if (!isPlainObj(obj) || !isPlainObj(obj.data)) return false;
      const d = obj.data;
      let changed = false;
      obj.cacheTime = "0";
      if (d.signImg || d.signedImg || d.signUrl || d.pageListItem) {
        d.signImg = "";
        d.signedImg = "";
        d.signUrl = "";
        d.pageListItem = null;
        changed = true;
      }
      if (isPlainObj(d.wifiVo)) {
        d.wifiVo.indexOpenFlag = false;
        d.wifiVo.indexIcon = "";
        d.wifiVo.indexLink = "";
        changed = true;
      }
      return changed;
    }

    function cleanHomePopUp() {
      return { status: "9999", msg: "弹窗返回空", data: null };
    }

    function cleanActivityPop() {
      return { code: "0201", desc: "弹窗总次数已达上限" };
    }

    function cleanTopAdGet(obj) {
      if (!isPlainObj(obj)) return false;
      if (Array.isArray(obj.data) && obj.data.length > 0) {
        obj.data = [];
        return true;
      }
      return false;
    }

    function cleanSearchScrollWord(obj) {
      if (!isPlainObj(obj)) return false;
      let changed = false;
      Object.keys(obj).forEach((k) => {
        if (Array.isArray(obj[k]) && obj[k].length > 0) {
          obj[k] = [];
          changed = true;
        }
      });
      return changed;
    }

    function cleanQuery517Active(obj) {
      if (!isPlainObj(obj) || !isPlainObj(obj.data)) return false;
      const d = obj.data;
      d.carouselFlag = false;
      d.fallbackShowFlag = false;
      d.homeShowFlag = false;
      d.myShowFlag = false;
      d.searchShowFlag = false;
      d.central = [];
      d.top = [];
      return true;
    }

    function cleanExclusiveOffers(obj) {
      if (!isPlainObj(obj)) return false;
      obj.cacheTime = "0";
      obj.respCode = "9999";
      obj.respMessage = "";
      obj.data = null;
      return true;
    }

    function cleanQueryOMO(obj) {
      if (!isPlainObj(obj) || !isPlainObj(obj.data)) return false;
      obj.cacheTime = "0";
      const d = obj.data;
      d.omoOpenFlag = "0";
      d.omoStarRateOpenFlag = false;
      d.useNewGoodsFlag = false;
      d.queryOMOHotRecommendDataFlag = false;
      d.deviceBlackShowFlag = false;
      d.listOMOInfo = [];
      return true;
    }

    function cleanIndexWaterfall(obj) {
      if (!isPlainObj(obj)) return false;
      obj.cacheTime = "0";
      obj.respCode = "9999";
      obj.respMessage = "";
      obj.data = null;
      return true;
    }

    function cleanServiceReminder(obj) {
      if (!isPlainObj(obj) || !isPlainObj(obj.data)) return false;
      const d = obj.data;
      const isRealUsageNotice = d.messageType === "2" && Boolean(d.flowNum);
      if (OPTS.HideReminder || !isRealUsageNotice) {
        obj.data = null;
        return true;
      }
      return false;
    }

    function cleanSmartService(obj) {
      if (!isPlainObj(obj)) return false;
      if (isPlainObj(obj.data) && Object.keys(obj.data).length > 0) {
        obj.data = {};
        return true;
      }
      return false;
    }

    function cleanServiceMarketingBits(obj) {
      if (!isPlainObj(obj) || !isPlainObj(obj.data)) return false;
      const d = obj.data;
      d.hiddenTop = true;
      d.hiddenBottom = true;
      d.topList = [];
      d.bottomList = [];
      return true;
    }

    function cleanMyUnicomDate(obj) {
      if (!isPlainObj(obj) || !isPlainObj(obj.data)) return false;
      const d = obj.data;
      let changed = false;
      ["tagTitle", "tagLinkUrl", "tagMaterialId", "tagQkActId"].forEach((k) => {
        if (d[k]) {
          d[k] = "";
          changed = true;
        }
      });
      return changed;
    }

    function cleanMyNewUserInfo(obj) {
      if (!isPlainObj(obj) || !isPlainObj(obj.data)) return false;
      const d = obj.data;
      let changed = false;
      if (isPlainObj(d.userInfoData) && d.userInfoData.trafficVo) {
        d.userInfoData.trafficVo = null;
        changed = true;
      }
      return changed;
    }

    function cleanPrecisionKeyAndActivity(obj) {
      if (!OPTS.HideMyGrid) return false;
      if (!isPlainObj(obj) || !isPlainObj(obj.data)) return false;
      if (Array.isArray(obj.data.goods) && obj.data.goods.length > 0) {
        obj.data.goods = [];
        return true;
      }
      return false;
    }

    function cleanMyPoints(obj) {
      if (!isPlainObj(obj) || !isPlainObj(obj.data)) return false;
      const d = obj.data;
      d.goodsList = [];
      d.myPointsRedShowFlag = false;
      if (OPTS.HideMyPoints) {
        d.myPointsShowFlag = false;
      }
      return true;
    }

    function cleanAggregateFloorConfig(obj) {
      if (!isPlainObj(obj) || !isPlainObj(obj.data)) return false;
      const d = obj.data;
      d.isCarousel = 0;
      d.aggregateFloorMore = null;
      if (isPlainObj(d.myOrder)) {
        d.myOrder.redDotSwitch = false;
        d.myOrder.cornerMarkData = {};
      }
      ["myPacks", "shoppingCart", "couponCollectionCenter", "browsingHistory"].forEach((k) => {
        if (isPlainObj(d[k])) {
          d[k].configFlag = false;
          d[k].dataFlag = false;
          d[k].redDotSwitch = false;
          d[k].cornerMarkData = {};
        }
      });
      return true;
    }

    function cleanMyDeviceInfo(obj) {
      if (!OPTS.HideMyDevice) return false;
      if (!isPlainObj(obj)) return false;
      obj.code = "9999";
      obj.data = null;
      return true;
    }

    function cleanMyColorfulRingtone(obj) {
      if (!isPlainObj(obj) || !isPlainObj(obj.data)) return false;
      obj.data.showFlag = false;
      obj.data.goodsList = [];
      return true;
    }

    function cleanMyRecommend(obj) {
      if (!isPlainObj(obj) || !isPlainObj(obj.data)) return false;
      obj.data.myRecommendShowFlag = false;
      obj.data.pageList = [];
      return true;
    }

    function cleanCopywritingAd(obj) {
      if (!isPlainObj(obj) || !isPlainObj(obj.data)) return false;
      obj.data.pageList = [];
      return true;
    }

    function cleanMyWallet(obj) {
      if (!isPlainObj(obj) || !isPlainObj(obj.data)) return false;
      const d = obj.data;
      d.redDataSize = 0;
      if (OPTS.HideMyWallet) {
        d.payShowFlag = false;
      } else if (isPlainObj(d.thirdPlace) && /借钱|贷款|金融/.test(d.thirdPlace.title || "")) {
        d.thirdPlace = null;
      }
      return true;
    }

    (function main() {
      const url = ($request && $request.url) || "";
      if (!url) return $done({});

      // 1. 内置「净化设置」保存/重置/清空账号接口（http-request）
      if (typeof $response === "undefined" || !$response) {
        if (/^https:\/\/img\.client\.10010\.com\/unicompure\/(save|reset|clear_sign)(\?|$)/.test(url)) {
          return handleSettingsRequest(url);
        }
        return $done({});
      }

      const body = $response.body || "";
      if (!body) return $done({});

      // 2. 「我的」页面 HTML（即使关闭净化总开关也保留「净化设置」入口，确保随时能重新开启）
      if (/^https:\/\/img\.client\.10010\.com\/myinfo12\/index\.html(\?|$)/.test(url)) {
        const out = cleanMyInfoHtml(body);
        if (out) {
          return $done({ headers: buildNoCacheHeaders($response.headers), body: out });
        }
        return $done({});
      }

      // 总开关关闭时放行其余全部响应
      if (!OPTS.EnableAdClean) return $done({});

      // 3. 首页精选 HTML
      if (/^https:\/\/img\.client\.10010\.com\/homejingxuan12\/index\.html(\?|$)/.test(url)) {
        const out = cleanHomeJingxuanHtml(body);
        if (out) {
          return $done({ headers: buildNoCacheHeaders($response.headers), body: out });
        }
        return $done({});
      }

      if (/\/mobileService\/activity\/homePopUpActivityNew\.htm(\?|$)/.test(url)) {
        return $done({ body: JSON.stringify(cleanHomePopUp()) });
      }
      if (/\/activityRecharge2026\/pop\/queryPopInfo(\?|$)/.test(url)) {
        return $done({ body: JSON.stringify(cleanActivityPop()) });
      }

      const obj = safeParse(body);
      if (!obj) return $done({});

      let modified = false;
      if (/\/mobileService\/customer\/accountListData\.htm(\?|$)/.test(url)) {
        modified = cleanAccountListData(obj);
      } else if (/\/mobileService\/customer\/getclientconfig\.htm(\?|$)/.test(url)) {
        modified = cleanClientConfig(obj);
      } else if (/\/clientIndex\/api\/v1\/index\/queryIndexCfig\//.test(url)) {
        modified = cleanQueryIndexCfig(obj);
      } else if (/\/clientIndex\/homefusion\/fuInter(\?|$)/.test(url)) {
        modified = cleanFuInter(obj);
      } else if (/\/clientIndex\/v1\/api\/navHome(\?|$)/.test(url)) {
        modified = cleanNavHome(obj);
      } else if (/\/mobileserviceNine\/api\/v1\/index\/queryCfig(\?|$)/.test(url)) {
        modified = cleanNineQueryCfig(obj);
      } else if (/\/getDataFromService\?.*methodType=topAdGet/.test(url)) {
        modified = cleanTopAdGet(obj);
      } else if (/\/search_service\/search\/searchScrollWord(\?|$)/.test(url)) {
        modified = cleanSearchScrollWord(obj);
      } else if (/\/clientIndex\/v1\/api\/query517Active(\?|$)/.test(url)) {
        modified = cleanQuery517Active(obj);
      } else if (/\/clientIndex\/api\/v1\/index\/queryIndexExclusiveOffers\//.test(url)) {
        modified = cleanExclusiveOffers(obj);
      } else if (/\/clientIndex\/api\/v1\/index\/queryOMO\//.test(url)) {
        modified = cleanQueryOMO(obj);
      } else if (/\/clientIndex\/api\/v1\/index\/queryIndexWaterfall\//.test(url)) {
        modified = cleanIndexWaterfall(obj);
      } else if (/\/clientIndex\/v1\/api\/serviceReminder(\?|$)/.test(url)) {
        modified = cleanServiceReminder(obj);
      } else if (/\/mobileserviceimportant\/customer\/querySmartServicekhd\.htm(\?|$)/.test(url)) {
        modified = cleanSmartService(obj);
      } else if (/\/mobileserviceNine\/api\/v1\/homeService\/getServiceHomeMarketingBits(\?|$)/.test(url)) {
        modified = cleanServiceMarketingBits(obj);
      } else if (/\/clientMyPage\/v1\/api\/getMyUnicomDate(\?|$)/.test(url)) {
        modified = cleanMyUnicomDate(obj);
      } else if (/\/clientMyPage\/v1\/api\/newUserInfo(\?|$)/.test(url)) {
        modified = cleanMyNewUserInfo(obj);
      } else if (/\/clientMyPage\/v1\/api\/precisionKeyAndActivity(\?|$)/.test(url)) {
        modified = cleanPrecisionKeyAndActivity(obj);
      } else if (/\/clientMyPage\/v1\/api\/myPoints(\?|$)/.test(url)) {
        modified = cleanMyPoints(obj);
      } else if (/\/clientMyPage\/v1\/api\/aggregateFloorConfig(\?|$)/.test(url)) {
        modified = cleanAggregateFloorConfig(obj);
      } else if (/\/clientMyPage\/v1\/api\/getDeviceInfo(\?|$)/.test(url)) {
        modified = cleanMyDeviceInfo(obj);
      } else if (/\/clientMyPage\/v1\/api\/myColorfulRingtone(\?|$)/.test(url)) {
        modified = cleanMyColorfulRingtone(obj);
      } else if (/\/clientMyPage\/v1\/api\/myRecommend(\?|$)/.test(url)) {
        modified = cleanMyRecommend(obj);
      } else if (/\/clientMyPage\/v1\/api\/copywritingAdvertisement(\?|$)/.test(url)) {
        modified = cleanCopywritingAd(obj);
      } else if (/\/clientMyPage\/v1\/api\/myWallet(\?|$)/.test(url)) {
        modified = cleanMyWallet(obj);
      }

      if (modified) {
        return $done({ body: JSON.stringify(obj) });
      }
      return $done({});
    })();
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

  if (mode === 'ad-clean' || mode === 'pure-settings' || mode === 'ad-reject') {
    if (!settingEnabled(ctx, PREFIX + '_AD_CLEAN_ENABLED', true)) {
      return ctx?.response ? { body: await responseBody(ctx.response) } : {};
    }
    if (mode === 'ad-reject') {
      const payload = { status: 404, headers: { 'Content-Type': 'text/plain' }, body: '' };
      return typeof ctx?.respond === 'function' ? ctx.respond(payload) : { response: payload };
    }
    const adDone = { called: false, value: undefined };
    let adResolve; const adPromise = new Promise((r) => { adResolve = r; });
    const adStore = {
      read: (k) => storageGet(ctx, k),
      write: (v, k) => storageSet(ctx, k, v == null ? '' : String(v)),
    };
    const adPrefs = {
      valueForKey: (k) => storageGet(ctx, k),
      setValueForKey: (v, k) => storageSet(ctx, k, v == null ? '' : String(v)),
      removeValueForKey: (k) => storageRemove(ctx, k),
    };
    const adReq = plainRequest(ctx?.request);
    const adRes = ctx?.response ? plainResponse(ctx.response, await responseBody(ctx.response), ctx?.request?.url) : undefined;
    try {
      runUnicomAdClean(adReq, adRes, (v) => { if (!adDone.called) { adDone.called = true; adDone.value = v; adResolve(); } },
        adStore, adPrefs, 'WithSign=true&EnableSign=' + settingEnabled(ctx, 'UNICOM_CHECKIN_ENABLED', true) +
        '&SignCapture=' + settingEnabled(ctx, 'UNICOM_CAPTURE', true) +
        '&HideNearbyTab=' + settingEnabled(ctx, 'UNICOM_HIDE_NEARBY_TAB', false) +
        '&HideHomeTabs=' + settingEnabled(ctx, 'UNICOM_HIDE_HOME_TABS', false) +
        '&HideHomeFeed=' + settingEnabled(ctx, 'UNICOM_HIDE_HOME_FEED', false) +
        '&HideReminder=' + settingEnabled(ctx, 'UNICOM_HIDE_REMINDER', false) +
        '&HideMyDevice=' + settingEnabled(ctx, 'UNICOM_HIDE_MY_DEVICE', false) +
        '&HideMyPoints=' + settingEnabled(ctx, 'UNICOM_HIDE_MY_POINTS', false) +
        '&HideMyWallet=' + settingEnabled(ctx, 'UNICOM_HIDE_MY_WALLET', false) +
        '&HideMyGrid=' + settingEnabled(ctx, 'UNICOM_HIDE_MY_GRID', false),
        { post: (t, s, b) => { try { ctx.notify?.({ title: t || MODULE_NAME, body: [s, b].filter(Boolean).join(String.fromCharCode(10)), sound: false, duration: 8 }); } catch {} } },
        undefined, undefined);
    } catch (err) {
      return ctx?.response ? { body: await responseBody(ctx.response) } : {};
    }
    if (!adDone.called) await Promise.race([adPromise, sleepMs(5000)]);
    const v = adDone.value;
    if (v && typeof v === 'object' && (v.body !== undefined || v.status !== undefined || v.headers !== undefined)) {
      if (mode === 'pure-settings' && (v.status !== undefined || v.headers !== undefined)) {
        const payload = { status: v.status || 200, headers: v.headers || { 'Content-Type': 'text/html; charset=utf-8' }, body: v.body || '' };
        return typeof ctx?.respond === 'function' ? ctx.respond(payload) : { response: payload };
      }
      return v;
    }
    return ctx?.response ? { body: await responseBody(ctx.response) } : {};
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
  const $argument = 'EnableSign=' + settingEnabled(ctx, PREFIX + '_CHECKIN_ENABLED', true) + '&SignCapture=' + settingEnabled(ctx, PREFIX + '_CAPTURE', true);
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
    //2026/12/23
    /*
     * 中国联通自动签到脚本 (Surge)
     * 功能：
     *  - 支持多账号自动抓取与去重，通知仅展示「账号 1 / 账号 2」保护隐私
     *  - 支持抓取 loginxx.10010.com/mobileService/onLine.htm 自动续期登录态（长期免重抓）
     *  - 自动执行新版 28 天话费红包每日签到（sixPalaceGridTurntableLottery/signin/daySign）
     *  - 自动检查并领取「月签有礼」（连续 3 个月额外红包奖励）
     *  - 自动查询最新连签进度、话费红包余额与当前积分
     *  - 支持与「中国联通 · 净化与签到」App 内「净化设置」面板联动开关与清空账号
     */

    const ACCOUNTS_KEY = "UNICOM_SIGN_ACCOUNTS_V1";
    const PURE_SETTINGS_KEY = "UNICOM_PURE_SETTINGS";
    const SIGNIN_REFERER = "https://img.client.10010.com/SigininApp/index.html";
    const SIGNIN_ORIGIN = "https://img.client.10010.com";
    const DEFAULT_WEB_UA =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 unicom{version:iphone_c@13.0300}";
    const DEFAULT_APP_UA =
      "ChinaUnicom4.x/13.3 (com.chinaunicom.mobilebusiness; build:77; iOS 18.7) Alamofire/4.7.3 unicom{version:iphone_c@13.0300}";

    const NOTIFY_TITLE = "中国联通签到";

    function safeParse(str) {
      try {
        return JSON.parse(str);
      } catch (e) {
        return null;
      }
    }

    function isPlainObj(v) {
      return v !== null && typeof v === "object" && !Array.isArray(v);
    }

    function toBool(v) {
      if (typeof v === "boolean") return v;
      const s = String(v).trim().toLowerCase();
      if (s === "true" || s === "1" || s === "yes") return true;
      if (s === "false" || s === "0" || s === "no") return false;
      return null;
    }

    function parseArgs(raw) {
      const opts = { enable: true, capture: true };
      if (typeof raw !== "string" || !raw.trim()) return opts;
      raw.split("&").forEach((pair) => {
        const idx = pair.indexOf("=");
        if (idx <= 0) return;
        const k = decodeURIComponent(pair.slice(0, idx).trim()).toLowerCase();
        const v = toBool(decodeURIComponent(pair.slice(idx + 1).trim()));
        if (v === null) return;
        if (k === "enable" || k === "enablesign") opts.enable = v;
        else if (k === "capture" || k === "signcapture") opts.capture = v;
      });
      return opts;
    }

    function loadConfig() {
      const cfg = parseArgs(typeof $argument === "string" ? $argument : "");
      try {
        const raw = $persistentStore.read(PURE_SETTINGS_KEY);
        if (raw) {
          const saved = safeParse(raw);
          if (isPlainObj(saved)) {
            const en = toBool(saved.EnableSign);
            const cap = toBool(saved.SignCapture);
            if (en !== null) cfg.enable = en;
            if (cap !== null) cfg.capture = cap;
          }
        }
      } catch (e) {}
      return cfg;
    }

    function getHeaderValuesCI(headers, name) {
      const target = name.toLowerCase();
      const values = [];
      if (Array.isArray(headers)) {
        for (let i = 0; i < headers.length; i++) {
          const item = headers[i];
          if (!isPlainObj(item)) continue;
          const k = item.field !== undefined ? item.field : item.name !== undefined ? item.name : item.key;
          if (k && String(k).toLowerCase() === target && item.value !== undefined && item.value !== null) {
            values.push(String(item.value));
          }
        }
        return values;
      }
      if (isPlainObj(headers)) {
        const keys = Object.keys(headers);
        for (let i = 0; i < keys.length; i++) {
          if (keys[i].toLowerCase() === target) {
            const val = headers[keys[i]];
            if (Array.isArray(val)) {
              val.forEach((v) => {
                if (v !== undefined && v !== null) values.push(String(v));
              });
            } else if (val !== undefined && val !== null) {
              values.push(String(val));
            }
          }
        }
      }
      return values;
    }

    function getHeaderCI(headers, name, sep) {
      const vals = getHeaderValuesCI(headers, name);
      if (vals.length === 0) return "";
      return sep !== undefined ? vals.join(sep) : vals[0];
    }

    function parseCookieToMap(cookieStr) {
      const map = {};
      if (typeof cookieStr !== "string" || !cookieStr.trim()) return map;
      cookieStr.split(";").forEach((part) => {
        const idx = part.indexOf("=");
        if (idx <= 0) return;
        const k = part.slice(0, idx).trim();
        const v = part.slice(idx + 1).trim();
        if (k) map[k] = v;
      });
      return map;
    }

    function mapToCookieString(map) {
      return Object.keys(map)
        .filter((k) => k && map[k] !== undefined && map[k] !== null)
        .map((k) => `${k}=${map[k]}`)
        .join("; ");
    }

    function parseSetCookieHeader(setCookieVal) {
      const updates = {};
      if (!setCookieVal) return updates;
      const rawList = Array.isArray(setCookieVal) ? setCookieVal : [String(setCookieVal)];
      const list = [];
      rawList.forEach((item) => {
        String(item)
          .split(/,(?=\s*[A-Za-z0-9_.-]+=)/)
          .forEach((seg) => list.push(seg));
      });
      const skipAttrs = {
        path: 1,
        domain: 1,
        expires: 1,
        "max-age": 1,
        samesite: 1,
        httponly: 1,
        secure: 1,
        version: 1,
        comment: 1,
        priority: 1,
      };
      list.forEach((entry) => {
        const firstPart = String(entry).split(";")[0].trim();
        const idx = firstPart.indexOf("=");
        if (idx <= 0) return;
        const k = firstPart.slice(0, idx).trim();
        const v = firstPart.slice(idx + 1).trim();
        if (!k || skipAttrs[k.toLowerCase()]) return;
        updates[k] = v;
      });
      return updates;
    }

    function mergeCookies(baseStr, patchMapOrStr) {
      const base = parseCookieToMap(baseStr);
      const patch = typeof patchMapOrStr === "string" ? parseCookieToMap(patchMapOrStr) : patchMapOrStr || {};
      Object.keys(patch).forEach((k) => {
        if (patch[k] !== undefined && patch[k] !== null && patch[k] !== "") {
          base[k] = patch[k];
        }
      });
      return mapToCookieString(base);
    }

    function parseFormBody(bodyStr) {
      const params = {};
      if (typeof bodyStr !== "string" || !bodyStr) return params;
      bodyStr.split("&").forEach((pair) => {
        const idx = pair.indexOf("=");
        if (idx <= 0) return;
        const k = pair.slice(0, idx).trim();
        const v = pair.slice(idx + 1);
        if (k) params[k] = v;
      });
      return params;
    }

    function cleanId(val) {
      const s = String(val || "").trim();
      return s && s !== "null" && s !== "undefined" ? s : "";
    }

    function extractIdentity(cookieStr, formParams) {
      const ck = parseCookieToMap(cookieStr);
      const mobile = cleanId(ck.c_mobile) || cleanId(ck.u_account);
      const tokenUid = cleanId(ck.TOKEN_UID);
      const deviceCode =
        cleanId(formParams && formParams.deviceCode ? decodeURIComponent(formParams.deviceCode) : "") ||
        cleanId(ck.d_deviceCode) ||
        cleanId(ck.devicedId);
      return { mobile, tokenUid, deviceCode };
    }

    function loadAccounts() {
      try {
        const raw = $persistentStore.read(ACCOUNTS_KEY);
        if (!raw) return [];
        const arr = safeParse(raw);
        if (!Array.isArray(arr)) return [];
        // 自动过滤旧版（v < 3）记录，避免冷启动拆分成两个账号的残留
        return arr.filter((x) => isPlainObj(x) && x.v === 3 && (x.cookie || x.onlineBody));
      } catch (e) {
        return [];
      }
    }

    function saveAccounts(list) {
      try {
        return $persistentStore.write(JSON.stringify(list), ACCOUNTS_KEY);
      } catch (e) {
        return false;
      }
    }

    function formatBeijingTime() {
      const d = new Date(Date.now() + 8 * 3600 * 1000);
      return d.toISOString().slice(0, 19).replace("T", " ");
    }

    function updateFormParam(bodyStr, key, newVal, encode) {
      if (typeof bodyStr !== "string" || !bodyStr || !key) return bodyStr;
      const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(^|&)${escapedKey}=[^&]*`);
      if (!re.test(bodyStr)) return bodyStr;
      const val = encode ? encodeURIComponent(String(newVal)) : String(newVal);
      return bodyStr.replace(re, `$1${key}=${val}`);
    }

    function refreshOnlineBodyReqtime(bodyStr) {
      if (typeof bodyStr !== "string" || !bodyStr) return bodyStr;
      const nowStr = formatBeijingTime();
      const shouldEncode = /reqtime=[^&]*%/.test(bodyStr);
      return updateFormParam(bodyStr, "reqtime", nowStr, shouldEncode);
    }

    function httpRequest(method, options) {
      return new Promise((resolve) => {
        const req = Object.assign({ timeout: 20, "auto-cookie": false, "full-header-mode": true }, options);
        const fn = method.toUpperCase() === "POST" ? $httpClient.post : $httpClient.get;
        fn(req, (err, resp, body) => {
          if (err) return resolve({ err: String(err), status: 0, headers: {}, body: "" });
          resolve({
            err: null,
            status: (resp && resp.status) || 0,
            headers: (resp && resp.headers) || {},
            body: body || "",
          });
        });
      });
    }

    function findMatchingAccountIndex(accounts, id) {
      // 1. 优先按手机号/登录账号精确匹配
      if (id.mobile) {
        const byMobile = accounts.findIndex((a) => a.mobile && a.mobile === id.mobile);
        if (byMobile !== -1) return byMobile;
      }
      // 2. 按 TOKEN_UID 匹配（若双方都有不同的 mobile，说明同机切换了账号，不合并）
      if (id.tokenUid) {
        const byTokenUid = accounts.findIndex((a) => {
          if (!a.tokenUid || a.tokenUid !== id.tokenUid) return false;
          if (id.mobile && a.mobile && a.mobile !== id.mobile) return false;
          return true;
        });
        if (byTokenUid !== -1) return byTokenUid;
      }
      // 3. 当某一方尚未拿到 mobile（如冷启动 onLine.htm）时，按 deviceCode 合并
      if (id.deviceCode) {
        const byDev = accounts.findIndex((a) => {
          if (!a.deviceCode || a.deviceCode !== id.deviceCode) return false;
          return !id.mobile || !a.mobile;
        });
        if (byDev !== -1) return byDev;
      }
      return -1;
    }

    function handleCapture(cfg) {
      if (!cfg.capture) return $done({});
      const url = ($request && $request.url) || "";
      const headers = ($request && $request.headers) || {};
      const cookie = getHeaderCI(headers, "Cookie", "; ");
      const ua = getHeaderCI(headers, "User-Agent");
      const body = ($request && $request.body) || "";
      const isOnline = /\/mobileService\/onLine\.htm(\?|$)/.test(url);

      if (isOnline && !/token_online=/.test(body)) {
        return $done({});
      }
      if (!isOnline && !cookie) {
        return $done({});
      }

      const formParams = isOnline ? parseFormBody(body) : {};
      const id = extractIdentity(cookie, formParams);
      if (!id.mobile && !id.tokenUid && !id.deviceCode) return $done({});

      const accounts = loadAccounts();
      let idx = findMatchingAccountIndex(accounts, id);
      let isNew = false;
      let upgradedOnline = false;

      if (idx === -1) {
        isNew = true;
        accounts.push({
          v: 3,
          uid: "",
          mobile: "",
          tokenUid: "",
          deviceCode: "",
          cookie: "",
          webUA: DEFAULT_WEB_UA,
          appUA: DEFAULT_APP_UA,
          onlineBody: "",
          updatedAt: Date.now(),
        });
        idx = accounts.length - 1;
      }

      const acc = accounts[idx];
      acc.v = 3;
      const prevHasOnline = Boolean(acc.onlineBody);
      const prevCookie = acc.cookie || "";
      if (id.mobile) acc.mobile = id.mobile;
      if (id.tokenUid) acc.tokenUid = id.tokenUid;
      if (id.deviceCode) acc.deviceCode = id.deviceCode;
      acc.uid = acc.mobile || acc.tokenUid || (acc.deviceCode ? "dev:" + acc.deviceCode : "");
      if (cookie) acc.cookie = mergeCookies(acc.cookie, cookie);
      if (isOnline) {
        acc.onlineBody = body;
        if (ua) acc.appUA = ua;
        if (!prevHasOnline) upgradedOnline = true;
      } else if (ua) {
        acc.webUA = ua;
      }
      acc.updatedAt = Date.now();

      const shouldNotify =
        isNew ||
        upgradedOnline ||
        (!isOnline && !prevCookie && Boolean(acc.cookie));

      saveAccounts(accounts);

      if (shouldNotify) {
        const label = `账号 ${idx + 1}`;
        const modeTip = acc.onlineBody ? "（已获取自动续期凭证）" : "（建议重启一次联通以补充自动续期凭证）";
        $notification.post(
          NOTIFY_TITLE,
          `${label}凭证${isNew ? "已保存" : "已升级"}`,
          `共 ${accounts.length} 个账号${modeTip}`
        );
      }
      return $done({});
    }

    function buildSignHeaders(acc, isPost) {
      const h = {
        Cookie: acc.cookie || "",
        "User-Agent": acc.webUA || DEFAULT_WEB_UA,
        Origin: SIGNIN_ORIGIN,
        Referer: SIGNIN_REFERER,
        Accept: "application/json, text/plain, */*",
      };
      if (isPost) {
        h["Content-Type"] = "application/x-www-form-urlencoded";
      }
      return h;
    }

    async function refreshSession(acc) {
      if (!acc.onlineBody) return { ok: false, skipped: true };
      const body = refreshOnlineBodyReqtime(acc.onlineBody);
      const res = await httpRequest("POST", {
        url: "https://loginxx.10010.com/mobileService/onLine.htm",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": acc.appUA || DEFAULT_APP_UA,
          Cookie: acc.cookie || "",
        },
        body,
      });
      if (res.err) return { ok: false, reason: res.err };

      const setCookieHeader = getHeaderValuesCI(res.headers, "Set-Cookie");
      const updates = parseSetCookieHeader(setCookieHeader);
      const json = safeParse(res.body);
      if (isPlainObj(json)) {
        if (json.ecs_token) updates.ecs_token = String(json.ecs_token);
        if (json.t3_token) updates.t3_token = String(json.t3_token);
        if (String(json.code) === "0" && json.token_online) {
          const shouldEncode = /token_online=[^&]*%/.test(acc.onlineBody);
          acc.onlineBody = updateFormParam(acc.onlineBody, "token_online", json.token_online, shouldEncode);
        }
      }
      if (Object.keys(updates).length > 0) {
        acc.cookie = mergeCookies(acc.cookie, updates);
        acc.updatedAt = Date.now();
        return { ok: true, refreshedKeys: Object.keys(updates).length };
      }
      if (isPlainObj(json) && String(json.code) !== "0") {
        return { ok: false, reason: json.dsc || json.msg || `code=${json.code}` };
      }
      return { ok: false, reason: "未返回新 Cookie" };
    }

    async function runAccount(acc, index) {
      const label = `账号 ${index + 1}`;
      const notes = [];

      // 1. 优先用 onLine.htm 自动续期
      const ref = await refreshSession(acc);
      if (!ref.ok && !ref.skipped) {
        console.log(`[${label}] 续期提示: ${ref.reason}`);
      }

      // 2. 查询连续签到状态
      const imei = encodeURIComponent(acc.deviceCode || "");
      const contUrl = `https://activity.10010.com/sixPalaceGridTurntableLottery/signin/getContinuous?taskId=&channel=shouye&imei=${imei}`;
      let contRes = await httpRequest("GET", { url: contUrl, headers: buildSignHeaders(acc, false) });
      if (contRes.err) {
        return `${label}：查询失败（${contRes.err}）`;
      }
      let contJson = safeParse(contRes.body);
      if (!isPlainObj(contJson) || contJson.code !== "0000" || !isPlainObj(contJson.data)) {
        const desc = (contJson && (contJson.desc || contJson.msg || contJson.code)) || `HTTP ${contRes.status}`;
        return `${label}：登录态可能失效（${desc}），请开启抓包并重进一次联通`;
      }

      let contData = contJson.data;
      const todaySigned = String(contData.todayIsSignIn || "").toLowerCase() === "y";

      // 3. 若未签到，执行每日签到
      if (!todaySigned) {
        const signRes = await httpRequest("POST", {
          url: "https://activity.10010.com/sixPalaceGridTurntableLottery/signin/daySign",
          headers: buildSignHeaders(acc, true),
          body: "channelFlag=&shareCl=&shareCode=",
        });
        const signJson = safeParse(signRes.body);
        if (!signRes.err && isPlainObj(signJson) && signJson.code === "0000") {
          const sd = signJson.data || {};
          const prizeText = [sd.prizeCount, sd.prizeName].filter(Boolean).join("") || "奖励已到账";
          notes.push(`签到成功（+${prizeText}）`);
          // 重新拉取最新连续天数
          const contRes2 = await httpRequest("GET", { url: contUrl, headers: buildSignHeaders(acc, false) });
          const contJson2 = safeParse(contRes2.body);
          if (isPlainObj(contJson2) && contJson2.code === "0000" && isPlainObj(contJson2.data)) {
            contData = contJson2.data;
          }
        } else {
          const msg = (signJson && (signJson.desc || signJson.msg || signJson.code)) || signRes.err || `HTTP ${signRes.status}`;
          notes.push(`签到失败（${msg}）`);
        }
      } else {
        notes.push("今日已签");
      }

      // 4. 自动检查并领取「月签有礼」（连续 3 个月额外话费红包）
      const monthRes = await httpRequest("GET", {
        url: "https://activity.10010.com/sixPalaceGridTurntableLottery/floor/getMonthSign",
        headers: buildSignHeaders(acc, false),
      });
      const monthJson = safeParse(monthRes.body);
      if (
        !monthRes.err &&
        isPlainObj(monthJson) &&
        monthJson.code === "0000" &&
        isPlainObj(monthJson.data) &&
        Array.isArray(monthJson.data.taskList)
      ) {
        const pending = monthJson.data.taskList.filter(
          (t) => isPlainObj(t) && String(t.taskStatus) === "1" && t.taskId && t.id
        );
        for (let i = 0; i < pending.length; i++) {
          const item = pending[i];
          const rewardUrl =
            `https://activity.10010.com/sixPalaceGridTurntableLottery/task/getTaskReward` +
            `?taskId=${encodeURIComponent(item.taskId)}&taskType=30&id=${encodeURIComponent(item.id)}`;
          const rwRes = await httpRequest("GET", { url: rewardUrl, headers: buildSignHeaders(acc, false) });
          const rwJson = safeParse(rwRes.body);
          const innerCode = rwJson && rwJson.data && rwJson.data.code;
          if (!rwRes.err && isPlainObj(rwJson) && rwJson.code === "0000" && (!innerCode || innerCode === "0000")) {
            notes.push(`月签${item.taskName || ""}已领`);
          }
        }
      }

      // 5. 查询话费红包余额与积分
      const [telRes, intRes] = await Promise.all([
        httpRequest("POST", {
          url: "https://act.10010.com/SigninApp/convert/getTelephone",
          headers: buildSignHeaders(acc, true),
          body: "",
        }),
        httpRequest("GET", {
          url: "https://activity.10010.com/sixPalaceGridTurntableLottery/signin/getIntegral",
          headers: buildSignHeaders(acc, false),
        }),
      ]);

      const telJson = safeParse(telRes.body);
      const intJson = safeParse(intRes.body);
      const days = contData.continueCountCur || contData.continueCount || "";
      if (days) {
        notes.push(`连签 ${days} 天`);
      }
      if (isPlainObj(telJson) && telJson.status === "0000" && isPlainObj(telJson.data) && telJson.data.telephone !== undefined) {
        notes.push(`红包 ${telJson.data.telephone} 元`);
      }
      if (isPlainObj(intJson) && intJson.code === "0000" && isPlainObj(intJson.data) && intJson.data.integralTotal !== undefined) {
        notes.push(`积分 ${intJson.data.integralTotal}`);
      }

      return `${label}：${notes.join("｜")}`;
    }

    const CAPTURE_URL_RE =
      /^https:\/\/(loginxx\.10010\.com\/mobileService\/onLine\.htm|act\.10010\.com\/SigninApp\/convert\/getTelephone|activity\.10010\.com\/sixPalaceGridTurntableLottery\/signin\/(getIntegral|getContinuous))(\?|$)/;

    (async function main() {
      const cfg = loadConfig();

      // 抓包模式（仅命中联通目标抓包接口时进入，避免 Surge 编辑器模拟 https://example.com 请求误判）
      if (
        typeof $request !== "undefined" &&
        $request &&
        typeof $request.url === "string" &&
        CAPTURE_URL_RE.test($request.url)
      ) {
        return handleCapture(cfg);
      }

      // 定时/手动签到模式
      if (!cfg.enable) {
        console.log("[中国联通签到] 自动签到开关已关闭，跳过本次运行");
        return $done();
      }

      const accounts = loadAccounts();
      if (accounts.length === 0) {
        const tip = "尚未获取账号凭证：请确认开启「抓取签到凭证」后，打开中国联通 App 并进入一次「签到」页面";
        console.log(`[中国联通签到] ${tip}`);
        $notification.post(NOTIFY_TITLE, "尚未获取账号凭证", "请确认开启「抓取签到凭证」后，打开中国联通 App 并进入一次「签到」页面");
        return $done();
      }

      console.log(`[中国联通签到] 开始执行，共 ${accounts.length} 个账号`);
      const lines = [];
      for (let i = 0; i < accounts.length; i++) {
        try {
          const line = await runAccount(accounts[i], i);
          lines.push(line);
          console.log(line);
        } catch (e) {
          const errLine = `账号 ${i + 1}：执行异常（${e && e.message ? e.message : String(e)}）`;
          lines.push(errLine);
          console.log(errLine);
        }
      }

      // 回写续期后的新 Cookie
      saveAccounts(accounts);

      $notification.post(NOTIFY_TITLE, "", lines.join("\n"));
      return $done();
    })();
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
