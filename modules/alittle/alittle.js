/*
 * Egern adapter for 一点点奶茶签到.
 * Original logic: ZenmoFeiShi/Qx alittle_sign.js
 * The Qx globals below are scoped compatibility shims backed by Egern ctx.
 */

const MODULE_ID = "alittle";
const MODULE_NAME = "一点点奶茶签到";
const PREFIX = "ALITTLE";
const LAST_RESULT_KEY = "alittle.legacy.last_result";
const LAST_SUCCESS_KEY = `${MODULE_ID}.last_success`;
const AUTH_CAPTURED_KEY = `${MODULE_ID}.auth_captured`;
const AUTH_UPDATED_AT_KEY = `${MODULE_ID}.auth_updated_at`;
const DAILY_PLAN_KEY = `${MODULE_ID}.daily_plan`;
const CAPTURE_NOTICE_KEY = `${MODULE_ID}.capture_notice_state`;
const SYNC_STATUS_KEY = `${MODULE_ID}.sync_status`;
const LAST_SYNCED_SIG_KEY = `${MODULE_ID}.last_synced_sig`;
const VIRTUAL_STATUS_URL = "https://crmapi.alittle-group.cn/__egern/status";
const VIRTUAL_CHECKIN_URL = "https://crmapi.alittle-group.cn/__egern/checkin";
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
    //2026/12/24
    /*
    @Name：一点点奶茶签到
    @Author：TG@ZenMoFiShi
    @Version：1.0.0
    @Desc：一点点奶茶（alittleTea+）小程序每日签到与连签天数奖励核对、自动补签（仅消耗已有次数、不自动下单）、订阅保持50积分领取与分享积分任务（周上限100积分），自动获取并用 openid+unionid 自动刷新 CK（打开小程序我的/签到页一次即可捕获）
    [rewrite_local]
    ^https:\/\/crmapi\.alittle-group\.cn\/ url script-request-header https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/alittle_sign.js?v=1.0.0

    [task_local]
    38 8 * * * https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/alittle_sign.js?v=1.0.0, tag=一点点奶茶签到, enabled=true

    [MITM]
    hostname = crmapi.alittle-group.cn
    */

    var AL_NAME = "一点点奶茶签到";
    var AL_STORE = "alittle_qx_auth_v1";
    var AL_STATE = "alittle_qx_state_v1";
    var AL_API_URL = "https://crmapi.alittle-group.cn/open";
    var AL_APP_ID = "202201129689";
    var AL_KEY = "4645f747025858aa92bdf966eb3d3abc";
    var AL_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x18005131) NetType/WIFI Language/zh_CN";
    var AL_REF = "https://servicewechat.com/wxe87f500c8cef4c8a/342/page-frame.html";

    function alMd5(str) {
      function rotl(x, c) { return (x << c) | (x >>> (32 - c)); }
      function toBytes(s) {
        var out = [], i, c;
        for (i = 0; i < s.length; i++) {
          c = s.charCodeAt(i);
          if (c < 0x80) {
            out.push(c);
          } else if (c < 0x800) {
            out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
          } else if (c < 0xd800 || c >= 0xe000) {
            out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
          } else {
            i++;
            c = 0x10000 + (((c & 0x3ff) << 10) | (s.charCodeAt(i) & 0x3ff));
            out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
          }
        }
        return out;
      }
      var bytes = toBytes(String(str));
      var bitLen = bytes.length * 8;
      var hi = Math.floor(bitLen / 4294967296) >>> 0;
      bytes.push(0x80);
      while (bytes.length % 64 !== 56) bytes.push(0);
      bytes.push(bitLen & 255, (bitLen >>> 8) & 255, (bitLen >>> 16) & 255, (bitLen >>> 24) & 255, hi & 255, (hi >>> 8) & 255, (hi >>> 16) & 255, (hi >>> 24) & 255);
      var a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
      var shifts = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
      var K = [], i;
      for (i = 0; i < 64; i++) K.push(Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296));
      for (var off = 0; off < bytes.length; off += 64) {
        var M = [], j;
        for (j = 0; j < 16; j++) {
          var p = off + j * 4;
          M[j] = (bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16) | (bytes[p + 3] << 24)) >>> 0;
        }
        var A = a0, B = b0, C = c0, D = d0;
        for (var k = 0; k < 64; k++) {
          var F, g;
          if (k < 16) { F = (B & C) | (~B & D); g = k; }
          else if (k < 32) { F = (D & B) | (~D & C); g = (5 * k + 1) % 16; }
          else if (k < 48) { F = B ^ C ^ D; g = (3 * k + 5) % 16; }
          else { F = C ^ (B | ~D); g = (7 * k) % 16; }
          var tmp = D;
          D = C;
          C = B;
          B = (B + rotl((A + F + K[k] + M[g]) >>> 0, shifts[k])) >>> 0;
          A = tmp;
        }
        a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
      }
      function leHex(n) {
        var s = "", q;
        for (q = 0; q < 4; q++) {
          var b = (n >>> (q * 8)) & 0xff;
          s += (b < 16 ? "0" : "") + b.toString(16);
        }
        return s;
      }
      return leHex(a0) + leHex(b0) + leHex(c0) + leHex(d0);
    }

    function alGet(key, def) {
      try {
        var s = $prefs.valueForKey(key);
        return s ? JSON.parse(s) : def;
      } catch (e) {
        return def;
      }
    }

    function alSet(key, val) {
      try { $prefs.setValueForKey(JSON.stringify(val), key); } catch (e) {}
    }

    function alHeader(h, name) {
      h = h || {};
      var ks = Object.keys(h);
      for (var i = 0; i < ks.length; i++) if (ks[i].toLowerCase() === name.toLowerCase()) return String(h[ks[i]] || "");
      return "";
    }

    function alParseQuery(str) {
      var out = {};
      if (!str) return out;
      var q = String(str);
      var qi = q.indexOf("?");
      if (qi >= 0) q = q.slice(qi + 1);
      var hi = q.indexOf("#");
      if (hi >= 0) q = q.slice(0, hi);
      var parts = q.split("&");
      for (var i = 0; i < parts.length; i++) {
        if (!parts[i]) continue;
        var eq = parts[i].indexOf("=");
        var k = eq >= 0 ? parts[i].slice(0, eq) : parts[i];
        var v = eq >= 0 ? parts[i].slice(eq + 1) : "";
        try { k = decodeURIComponent(k.replace(/\+/g, " ")); v = decodeURIComponent(v.replace(/\+/g, " ")); } catch (e) {}
        out[k] = v;
      }
      return out;
    }

    function alMaskPhone(m) {
      m = String(m || "");
      return m.length >= 7 ? m.slice(0, 3) + "****" + m.slice(-4) : "";
    }

    function alPad(n) { return n < 10 ? "0" + n : String(n); }

    function alNowParts() {
      var d = new Date();
      var y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
      return { ymd: "" + y + alPad(m) + alPad(day), ym: y + "-" + alPad(m), yyyymm: "" + y + alPad(m), month: m, daysInMonth: new Date(y, m, 0).getDate(), label: y + "-" + alPad(m) + "-" + alPad(day) };
    }

    function alWeekKey() {
      var d = new Date();
      var date = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      var dayNum = (date.getDay() + 6) % 7;
      date.setDate(date.getDate() - dayNum + 3);
      var firstThursday = new Date(date.getFullYear(), 0, 4);
      var diff = date - firstThursday;
      var week = 1 + Math.round(diff / (7 * 24 * 3600 * 1000));
      return date.getFullYear() + "-W" + alPad(week);
    }

    function alSleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

    function alArgs() {
      var def = { autoProfile: true, autoResign: true, shareTask: true, shareCap: 100, birthday: "2000-01-01", gender: "3", nickName: "", province: "上海市", city: "上海市", area: "徐汇区" };
      var given = {};
      if (typeof $argument === "string" && $argument) {
        var pairs = alParseQuery($argument);
        for (var k in pairs) {
          given[k] = true;
          var v = pairs[k];
          if (v === "true") def[k] = true;
          else if (v === "false") def[k] = false;
          else if (k === "shareCap") def[k] = parseInt(v, 10) || 100;
          else def[k] = v;
        }
      }
      def._given = given;
      return def;
    }

    function alCapture() {
      try {
        var auth = alGet(AL_STORE, {}) || {};
        var st = alGet(AL_STATE, {}) || {};
        var q = alParseQuery($request.url || "");
        if (!q.token && $request.body) {
          try {
            var b = JSON.parse($request.body);
            if (b && typeof b === "object") {
              if (b.token) q.token = String(b.token);
              if (b.openid) q.openid = String(b.openid);
              if (b.unionid) q.unionid = String(b.unionid);
            }
          } catch (e) {}
        }
        var oldToken = auth.token || "";
        var changed = false;
        if (q.token && q.token.length >= 16) {
          if (q.token !== oldToken) changed = true;
          auth.token = q.token;
          auth.updatedAt = Date.now();
        }
        if (q.openid && q.openid !== auth.openid) auth.openid = q.openid;
        if (q.unionid && q.unionid !== auth.unionid) auth.unionid = q.unionid;
        var ua = alHeader($request.headers, "User-Agent");
        var ref = alHeader($request.headers, "Referer");
        if (ua && ref.indexOf("wxe87f500c8cef4c8a") >= 0) auth.ua = ua;
        else if (ua && /MicroMessenger/.test(ua)) auth.ua = ua;
        if (ref && ref.indexOf("servicewechat.com") >= 0) auth.referer = ref;
        alSet(AL_STORE, auth);
        var now = Date.now();
        if (changed && now - (st.lastCapNotify || 0) > 60000) {
          st.lastCapNotify = now;
          alSet(AL_STATE, st);
          $notify(AL_NAME, "CK 已获取", "登录凭证已自动保存，支持 token 失效自动刷新");
        }
        console.log("[" + AL_NAME + "] 捕获检查 token长度=" + (auth.token || "").length + " openid=" + (auth.openid ? "有" : "无") + " unionid=" + (auth.unionid ? "有" : "无"));
      } catch (e) {
        console.log("[" + AL_NAME + "] 捕获异常 " + String(e));
      }
      $done({});
    }

    function alMakeOpts(method, extra, token, openid, ua, referer) {
      var p = { method: method, app_id: AL_APP_ID, sign_type: "MD5", version: "1.0.0" };
      if (token) p.token = String(token);
      if (openid) p.openid = String(openid);
      if (extra) {
        for (var k in extra) {
          if (extra[k] !== undefined && extra[k] !== null) p[k] = String(extra[k]);
        }
      }
      var ks = Object.keys(p).sort();
      var s = ks.map(function (key) { return key + "=" + p[key]; }).join("&") + "&key=" + AL_KEY;
      p.sign = alMd5(s);
      var qs = Object.keys(p).map(function (key) { return encodeURIComponent(key) + "=" + encodeURIComponent(p[key]); }).join("&");
      return {
        url: AL_API_URL + "?" + qs,
        method: "GET",
        headers: { "Content-Type": "application/json", "User-Agent": ua || AL_UA, "Referer": referer || AL_REF },
        opts: { hints: false }
      };
    }

    function alFetchJson(opts, timeoutMs) {
      return new Promise(function (resolve) {
        var done = false;
        var timer = setTimeout(function () {
          if (done) return;
          done = true;
          resolve({ errCode: -408, errMsg: "请求超时" });
        }, timeoutMs || 12000);
        $task.fetch(opts).then(function (r) {
          if (done) return;
          done = true;
          clearTimeout(timer);
          try {
            var j = JSON.parse(r.body);
            j._http = r.statusCode;
            resolve(j);
          } catch (e) {
            resolve({ errCode: -500, errMsg: "非JSON响应(" + (r && r.statusCode) + ")" });
          }
        }, function (err) {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve({ errCode: -501, errMsg: String((err && err.error) || err || "网络异常").slice(0, 80) });
        });
      });
    }

    function alCreateClient(auth) {
      var ctx = { auth: auth, token: auth.token || "", openid: auth.openid || "", unionid: auth.unionid || "" };

      function refresh() {
        if (!ctx.openid || !ctx.unionid) {
          return Promise.resolve({ ok: false, errMsg: "缺少openid或unionid，请打开一次小程序" });
        }
        var opts = alMakeOpts("crm.member.wechat.user.login", { openid: ctx.openid, unionid: ctx.unionid }, null, null, ctx.auth.ua, ctx.auth.referer);
        return alFetchJson(opts, 12000).then(function (j) {
          if (j && j.errCode === 10000 && j.data && j.data.token) {
            ctx.token = j.data.token;
            ctx.auth.token = ctx.token;
            if (j.data.member_id) ctx.auth.memberId = j.data.member_id;
            if (j.data.account && /^\d{11}$/.test(String(j.data.account))) ctx.auth.mobile = String(j.data.account);
            ctx.auth.isMember = j.data.is_member;
            ctx.auth.loginAt = Date.now();
            alSet(AL_STORE, ctx.auth);
            return { ok: true, data: j.data };
          }
          return { ok: false, errCode: j && j.errCode, errMsg: (j && j.errMsg) || "刷新CK失败" };
        });
      }

      function api(method, extra, retried) {
        var run = function () {
          var opts = alMakeOpts(method, extra, ctx.token, ctx.openid, ctx.auth.ua, ctx.auth.referer);
          return alFetchJson(opts, 12000);
        };
        var start = ctx.token ? run() : refresh().then(function (r) { return r.ok ? run() : { errCode: -401, errMsg: r.errMsg }; });
        return start.then(function (j) {
          var invalid = j && (j.errCode === 10004 || j.errMsg === "无效的token");
          if (invalid && !retried && ctx.openid && ctx.unionid) {
            return refresh().then(function (r) {
              if (r.ok) return api(method, extra, true);
              return j;
            });
          }
          return j;
        });
      }

      function detail() {
        return api("crm.member.detail", { mobile: "", platform: "WECHAT", thirdparty_type: ctx.unionid ? "unionid" : "openid", thirdparty_id: ctx.unionid || ctx.openid }).then(function (j) {
          if (j && j.errCode === 10000 && j.data) {
            if (j.data.mobile) ctx.auth.mobile = String(j.data.mobile);
            return { ok: true, d: j.data };
          }
          return { ok: false, errMsg: (j && j.errMsg) || "查询会员资料失败" };
        });
      }

      function signConfig() {
        return api("crm.activity.sign.in.config", {}).then(function (j) {
          if (j && j.errCode === 10000 && j.data) return { ok: true, d: j.data };
          return { ok: false, errMsg: (j && j.errMsg) || "查询签到状态失败" };
        });
      }

      return { ctx: ctx, refresh: refresh, api: api, detail: detail, signConfig: signConfig };
    }

    function alTierName(key, d, daysInMonth) {
      if (key === "sign_3") return "连签3天(" + (d.d_3 || 5) + "积分)";
      if (key === "sign_7") return "连签7天(" + (d.d_7 || 10) + "积分)";
      if (key === "sign_10") return "连签10天(" + (d.d_10 || "9折券") + ")";
      if (key === "sign_month") return "满签" + (daysInMonth || 30) + "天(" + (d.d_month || 20) + "积分)";
      return key;
    }

    function alRunSign(c, args, parts, lines) {
      return c.signConfig().then(function (cfg0) {
        if (!cfg0.ok) { lines.push("签到：状态查询失败（" + cfg0.errMsg + "）"); return; }
        var beforeTask = cfg0.d.task || {};
        var todayItem = (cfg0.d.list || []).filter(function (x) { return String(x.day) === parts.ymd; })[0];
        var isSigned = !!(todayItem && Number(todayItem.is_sgin) === 1);

        function afterDaily() {
          return c.signConfig().then(function (cfg1) {
            if (!cfg1.ok) return cfg0;
            return cfg1;
          }).then(function (cfgNow) {
            return alRunResign(c, args, parts, cfgNow, lines).then(function (fin) {
              var finalTask = (fin.d.task) || {};
              var d = fin.d || cfgNow.d || {};
              var newly = [];
              ["sign_3", "sign_7", "sign_10", "sign_month"].forEach(function (k) {
                if (Number(beforeTask[k] || 0) === 0 && Number(finalTask[k] || 0) !== 0) newly.push(alTierName(k, d, parts.daysInMonth));
              });
              var doneCount = ["sign_3", "sign_7", "sign_10", "sign_month"].filter(function (k) { return Number(finalTask[k] || 0) !== 0; }).length;
              if (newly.length) lines.push("连签奖励：已随签到发放 " + newly.join("、"));
              else lines.push("连签奖励：已达成 " + doneCount + "/4 档（当前连签 " + (d.sign_d || 0) + " 天）");
            });
          });
        }

        if (isSigned) {
          lines.push("签到：今日已签到（连续 " + (cfg0.d.sign_d || 0) + " 天）");
          return afterDaily();
        }
        return c.api("crm.activity.sign.in.sign", {}).then(function (sj) {
          if (sj && sj.errCode === 10000 && sj.data) {
            var sd = sj.data;
            var t = Number(sd.type || 1);
            var pt = Number(sd.bonus);
            var ptTxt = isFinite(pt) && pt > 0 ? "+" + pt + "积分" : "";
            var tagMap = { 1: "签到成功", 2: "签到成功并达成连签3天奖励", 3: "签到成功并达成连签7天奖励", 5: "签到成功并达成连签10天券奖励", 4: "签到成功并达成整月满签奖励" };
            var sub = sd.up_desc ? "（" + sd.up_desc + "）" : "";
            lines.push("签到：" + (tagMap[t] || sd.up_title || "签到成功") + " " + ptTxt + sub);
          } else {
            var msg = (sj && sj.errMsg) || "未知错误";
            if (/已签|重复|签到过/.test(msg)) lines.push("签到：今日已签到（" + msg + "）");
            else lines.push("签到：失败（" + msg + "）");
          }
          return alSleep(600).then(afterDaily);
        });
      });
    }

    function alRunResign(c, args, parts, cfgNow, lines) {
      if (!args.autoResign) return Promise.resolve(cfgNow);
      var wc = Number(cfgNow.d.week_count || 0);
      if (wc <= 0) {
        lines.push("补签：本周补签次数已用完（0次）");
        return Promise.resolve(cfgNow);
      }
      return c.api("crm.activity.sign.in.list", { month: parts.ym }).then(function (ml) {
        if (!ml || ml.errCode !== 10000 || !ml.data || !ml.data.list) {
          lines.push("补签：月历查询失败");
          return cfgNow;
        }
        var missed = ml.data.list.filter(function (x) {
          var dy = String(x.day || x.day2 || "").replace(/-/g, "");
          return dy.length === 8 && dy.slice(0, 6) === parts.yyyymm && dy < parts.ymd && Number(x.is_sgin) === 0;
        });
        missed.sort(function (a, b) { return String(a.day).localeCompare(String(b.day)); });
        var todo = missed.slice(0, wc);
        if (!todo.length) {
          lines.push("补签：本月无需补签（本周剩 " + wc + " 次）");
          return cfgNow;
        }
        var okDays = [], lastErr = "";
        var chain = Promise.resolve();
        todo.forEach(function (item) {
          chain = chain.then(function () {
            if (lastErr) return;
            var dy = String(item.day || item.day2 || "").replace(/-/g, "");
            return alSleep(700).then(function () {
              return c.api("crm.activity.sign.in.sign", { day: dy });
            }).then(function (rj) {
              if (rj && rj.errCode === 10000) okDays.push(String(item.day2 || dy).slice(5));
              else lastErr = (rj && rj.errMsg) || "补签失败";
            });
          });
        });
        return chain.then(function () {
          return alSleep(500).then(function () {
            return c.signConfig().then(function (cfg2) {
              var fin = cfg2.ok ? cfg2 : cfgNow;
              var txt = "补签：成功补 " + okDays.length + " 天";
              if (okDays.length) txt += "（" + okDays.join("、") + "）";
              if (lastErr) txt += "，中断：" + lastErr;
              txt += "；本周剩 " + Number(fin.d.week_count || 0) + " 次";
              lines.push(txt);
              return fin;
            });
          });
        });
      }).catch(function () {
        lines.push("补签：执行异常已跳过");
        return cfgNow;
      });
    }

    function alRunProfile(c, args, lines) {
      if (!args.autoProfile) return c.detail().then(function () { lines.push("资料任务：开关已关闭"); });
      return c.detail().then(function (res) {
        if (!res.ok) { lines.push("资料任务：资料查询失败（" + res.errMsg + "）"); return; }
        return c.signConfig().then(function (sc) {
          var d = res.d || {};
          var cd = sc.ok ? Number((sc.d.task || {}).complete_data || 0) : -1;
          var perfectDone = (Number(d.is_perfect) === 1) || (cd > 0);
          if (perfectDone) {
            lines.push("资料100积分：资料已完善（任务已完成态）");
            return;
          }
          var given = args._given || {};
          var nick = given.nickName && args.nickName ? args.nickName : (d.nickname || args.nickName || ("茶友" + Math.floor(1000 + Math.random() * 9000)));
          var gender = given.gender ? args.gender : ((d.gender !== undefined && d.gender !== null && d.gender !== "") ? d.gender : args.gender);
          var birthday = given.birthday ? args.birthday : (d.birthday || args.birthday);
          var province = d.province || args.province;
          var city = d.city || args.city;
          var area = d.area || args.area;
          var payload = {
            nickname: String(nick),
            gender: String(gender),
            birthday: String(birthday || ""),
            province: String(province || ""),
            city: String(city || ""),
            area: String(area || "")
          };
          if (d.mobile) payload.mobile = String(d.mobile);
          if (d.avatar) payload.avatar = String(d.avatar);
          payload.platform = "WECHAT";
          payload.thirdparty_type = c.ctx.unionid ? "unionid" : "openid";
          payload.thirdparty_id = c.ctx.unionid || c.ctx.openid;
          var b0 = Number(d.bonus);
          return c.api("crm.member.perfect", payload).then(function (pf) {
            return alSleep(800).then(function () {
              return c.detail().then(function (res2) {
                var b1 = res2.ok ? Number(res2.d.bonus) : NaN;
                var isB = pf && pf.data ? Number(pf.data.is_bonus || 0) : 0;
                if (pf && pf.errCode === 10000 && ((isFinite(b1) && isFinite(b0) && b1 > b0) || isB === 1)) {
                  var gain = isFinite(b1) && isFinite(b0) && b1 > b0 ? (b1 - b0) : 100;
                  lines.push("资料100积分：已自动完善资料并领取 +" + gain + "积分");
                } else if (pf && pf.errCode === 10000) {
                  var np = (res2.ok && res2.d.is_perfect !== undefined) ? res2.d.is_perfect : "?";
                  lines.push("资料100积分：资料已提交（服务端未发分 is_bonus=" + isB + "，完善态=" + np + "）");
                } else {
                  lines.push("资料100积分：提交失败（" + ((pf && pf.errMsg) || "未知错误") + "）");
                }
              });
            });
          });
        });
      });
    }

    function alRunTasks(c, args, lines) {
      return c.api("crm.activity.msg.check50", {}).then(function (c50) {
        if (c50 && c50.errCode === 10000 && c50.data) {
          var isSign = String(c50.data.is_sign);
          if (isSign === "2") {
            return alSleep(400).then(function () {
              return c.api("crm.activity.msg.get50", {}).then(function (g50) {
                if (g50 && g50.errCode === 10000) {
                  var pt = g50.data && g50.data.integral !== undefined ? Number(g50.data.integral) : (Number(c50.data.integral) || 50);
                  lines.push("订阅保持奖励：领取成功 +" + pt + "积分");
                } else {
                  lines.push("订阅保持奖励：领取失败（" + ((g50 && g50.errMsg) || "") + "）");
                }
              });
            });
          }
          lines.push("订阅保持奖励：50积分已领取");
        } else {
          lines.push("订阅保持奖励：状态查询失败");
        }
      }).then(function () {
        if (!args.shareTask) return;
        return c.detail().then(function (d0) {
          if (!d0.ok) { lines.push("分享积分：余额查询失败"); return; }
          var st = alGet(AL_STATE, {}) || {};
          var wk = alWeekKey();
          if (!st.shareWeek || st.shareWeek.key !== wk) st.shareWeek = { key: wk, earned: 0, capped: false };
          if (Number(st.shareWeek.earned || 0) >= args.shareCap) st.shareWeek.capped = true;
          if (st.shareWeek.capped) {
            alSet(AL_STATE, Object.assign(alGet(AL_STATE, {}) || {}, { shareWeek: st.shareWeek }));
            lines.push("分享积分：本周奖励已领满（上限 " + args.shareCap + " 积分）");
            return;
          }
          return c.api("crm.activity.get.in.all", {}).then(function (ga) {
            var bp = ga && ga.data && ga.data.bonus_prize_info ? ga.data.bonus_prize_info : {};
            var actId = bp.id || "106";
            var actName = bp.name || "积分抽奖";
            var earnedRun = 0, cnt = 0, stopReason = "";
            var bal = Number(d0.d.bonus);
            var maxRounds = 12;
            var step = function (i) {
              if (i >= maxRounds) return Promise.resolve();
              if (Number(st.shareWeek.earned || 0) >= args.shareCap) { stopReason = "cap"; return Promise.resolve(); }
              var rnd = Math.random().toString(36).slice(2, 14);
              var memberPart = c.ctx.auth.memberId || "m";
              var sn = "pointlottery_" + memberPart + "_" + rnd;
              return c.api("crm.activity.share.integral", { sn: sn, activity_id: String(actId), activity_name: String(actName), type: "2" }).then(function (sh) {
                return alSleep(700).then(function () {
                  return c.detail().then(function (dn) {
                    if (sh && sh.errCode !== 10000) {
                      var m = sh.errMsg || "领取受限";
                      if (/上限|最多|已达/.test(m)) { st.shareWeek.capped = true; stopReason = "cap"; }
                      else stopReason = m;
                      return;
                    }
                    if (dn.ok && typeof dn.d.bonus === "number" && isFinite(bal) && dn.d.bonus > bal) {
                      var gain = dn.d.bonus - bal;
                      bal = dn.d.bonus;
                      earnedRun += gain;
                      cnt++;
                      st.shareWeek.earned = Number(st.shareWeek.earned || 0) + gain;
                      if (st.shareWeek.earned >= args.shareCap) { st.shareWeek.capped = true; stopReason = "cap"; return; }
                    } else if (dn.ok && typeof dn.d.bonus === "number" && isFinite(bal) && dn.d.bonus <= bal) {
                      st.shareWeek.capped = true;
                      stopReason = "cap";
                      return;
                    } else {
                      stopReason = "积分变动确认超时";
                      return;
                    }
                    return step(i + 1);
                  });
                });
              });
            };
            return step(0).then(function () {
              alSet(AL_STATE, Object.assign(alGet(AL_STATE, {}) || {}, { shareWeek: st.shareWeek }));
              var txt = "分享积分：";
              if (cnt > 0) txt += "完成 " + cnt + " 次，+" + earnedRun + "积分";
              else if (st.shareWeek.capped) txt += "本周已领满";
              else txt += "未完成";
              if (st.shareWeek.capped) txt += "（本周 " + args.shareCap + " 积分上限已达）";
              else if (stopReason && cnt === 0) txt += "（" + stopReason + "）";
              lines.push(txt);
            });
          });
        });
      });
    }

    function alMain() {
      var finished = false;
      function finish() {
        if (finished) return;
        finished = true;
        $done();
      }

      var args = alArgs();
      var parts = alNowParts();
      var auth = alGet(AL_STORE, {}) || {};
      var lines = [];

      if (!auth.token && !(auth.openid && auth.unionid)) {
        $notify(AL_NAME, "未获取到 CK", "请确认已加载重写并开启 MitM，打开「1点点 alittleTea+」小程序进入我的页面后再运行");
        finish();
        return;
      }

      var c = alCreateClient(auth);
      var pre = (auth.openid && auth.unionid) ? c.refresh() : Promise.resolve({ ok: !!auth.token, errMsg: "无openid/unionid，使用已存token" });

      pre.then(function (r) {
        if (!r.ok && !c.ctx.token) {
          $notify(AL_NAME, "CK 失效且刷新失败", r.errMsg || "请重新打开「1点点 alittleTea+」小程序更新 CK");
          finish();
          return null;
        }
        return c.detail().then(function (d0) {
          if (!d0.ok) {
            $notify(AL_NAME, "登录态校验失败", (d0.errMsg || "无效的token") + "；请打开一次「1点点 alittleTea+」小程序刷新 CK");
            finish();
            return null;
          }
          if (Number(c.ctx.auth.isMember) === 2) {
            $notify(AL_NAME, "非正式会员", "账号尚未开通一点点会员，请先在小程序完成入会");
            finish();
            return null;
          }
          var startBonus = Number(d0.d.bonus);
          var phone = alMaskPhone(d0.d.mobile || auth.mobile);
          var tag = phone || "会员账号";
          return alRunSign(c, args, parts, lines).then(function () {
            return alRunProfile(c, args, lines);
          }).then(function () {
            return alRunTasks(c, args, lines);
          }).then(function () {
            return alSleep(800).then(function () { return c.detail(); });
          }).then(function (df) {
            var fin = df.ok ? df.d : null;
            if (fin && isFinite(startBonus) && typeof fin.bonus === "number" && fin.bonus !== startBonus) {
              var diff = fin.bonus - startBonus;
              lines.push("积分变动：" + (diff > 0 ? "+" : "") + diff + "（当前积分 " + fin.bonus + "）");
            } else if (fin && typeof fin.bonus === "number") {
              lines.push("当前积分：" + fin.bonus);
            }
            $notify(AL_NAME + " · " + tag, lines[0] ? lines[0].replace(/^签到：/, "") : "执行完成", lines.join("\n"));
            console.log("[" + AL_NAME + "] 完成 " + lines.join(" | ").slice(0, 300));
            alSet(AL_STATE, Object.assign(alGet(AL_STATE, {}) || {}, { lastRun: Date.now(), lastLines: lines }));
            finish();
          });
        });
      }).catch(function (e) {
        $notify(AL_NAME, "脚本异常", String((e && e.message) || e).slice(0, 100));
        finish();
      });
    }

    (function () {
      try {
        var isCap = typeof $request !== "undefined" && $request && $request.headers;
        if (isCap) alCapture();
        else alMain();
      } catch (e) {
        if (typeof $response !== "undefined" || (typeof $request !== "undefined" && $request)) {
          try { $done({}); } catch (e2) {}
        } else {
          try { $notify(AL_NAME, "运行异常", String(e)); $done(); } catch (e3) {}
        }
      }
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
