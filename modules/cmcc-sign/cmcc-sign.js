/*
 * Egern adapter for 中国移动签到.
 * Original logic: ZenmoFeiShi/Qx cmcc_sign.js
 * The Qx globals below are scoped compatibility shims backed by Egern ctx.
 */

const MODULE_ID = "cmcc-sign";
const MODULE_NAME = "中国移动签到";
const PREFIX = "CMCC";
const LAST_RESULT_KEY = "cmcc-sign.legacy.last_result";
const LAST_SUCCESS_KEY = `${MODULE_ID}.last_success`;
const AUTH_CAPTURED_KEY = `${MODULE_ID}.auth_captured`;
const AUTH_UPDATED_AT_KEY = `${MODULE_ID}.auth_updated_at`;
const DAILY_PLAN_KEY = `${MODULE_ID}.daily_plan`;
const CAPTURE_NOTICE_KEY = `${MODULE_ID}.capture_notice_state`;
const SYNC_STATUS_KEY = `${MODULE_ID}.sync_status`;
const LAST_SYNCED_SIG_KEY = `${MODULE_ID}.last_synced_sig`;
const VIRTUAL_STATUS_URL = "https://wx.10086.cn/__egern/status";
const VIRTUAL_CHECKIN_URL = "https://wx.10086.cn/__egern/checkin";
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
    //2026/12/23
    /*
    @Name：中国移动签到
    @Author：TG@ZenMoFiShi
    @Version：1.0.1
    [rewrite_local]
    ^https:\/\/wx\.10086\.cn\/qwhdhub\/api\/mark\/ url script-request-header https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/cmcc_sign.js?v=1.0.1
    ^https:\/\/wx\.10086\.cn\/qwhdhub\/qwhdmark\/ url script-response-header https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/cmcc_sign.js?v=1.0.1
    ^https:\/\/wx\.10086\.cn\/qwhdsso\/appTokenLogin url script-request-body https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/cmcc_sign.js?v=1.0.1
    ^https:\/\/wx\.10086\.cn\/qwhdsso\/appTokenLogin url script-response-body https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/cmcc_sign.js?v=1.0.1
    ^https:\/\/client\.app\.coc\.10086\.cn\/biz-orange\/LN\/.+autoLogin url script-request-body https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/cmcc_sign.js?v=1.0.1
    ^https:\/\/client\.app\.coc\.10086\.cn\/biz-orange\/LN\/.+autoLogin url script-response-body https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/cmcc_sign.js?v=1.0.1

    [task_local]
    5 8 * * * https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/cmcc_sign.js?v=1.0.1, tag=中国移动签到, enabled=true

    [MITM]
    hostname = wx.10086.cn, client.app.coc.10086.cn
    */

    function cmHex(s) {
      var o = new Uint8Array(s.length / 2);
      for (var i = 0; i < o.length; i++) o[i] = parseInt(s.substr(i * 2, 2), 16);
      return o;
    }

    var CM_AES = (function () {
      var S = new Uint8Array(256), I = new Uint8Array(256), d = new Uint8Array(256);
      var i, x = 0, xi = 0;
      for (i = 0; i < 256; i++) d[i] = i < 128 ? i << 1 : (i << 1) ^ 0x11b;
      for (i = 0; i < 256; i++) {
        var s = xi ^ (xi << 1) ^ (xi << 2) ^ (xi << 3) ^ (xi << 4);
        s = (s >>> 8) ^ (s & 255) ^ 0x63;
        S[x] = s;
        I[s] = x;
        var x2 = d[x], x4 = d[x2], x8 = d[x4];
        if (!x) { x = xi = 1; } else { x = x2 ^ d[d[d[x8 ^ x2]]]; xi ^= d[d[xi]]; }
      }
      var T = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
      var U = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
      for (i = 0; i < 256; i++) {
        var a = S[i], a2 = d[a], a3 = a2 ^ a;
        var t = ((a2 << 24) | (a << 16) | (a << 8) | a3) >>> 0;
        T[0][i] = t; T[1][i] = ((t >>> 8) | (t << 24)) >>> 0; T[2][i] = ((t >>> 16) | (t << 16)) >>> 0; T[3][i] = ((t >>> 24) | (t << 8)) >>> 0;
        var b = I[i], b2 = d[b], b4 = d[b2], b8 = d[b4];
        var m9 = b8 ^ b, mb = b8 ^ b2 ^ b, md = b8 ^ b4 ^ b, me = b8 ^ b4 ^ b2;
        var u = ((me << 24) | (m9 << 16) | (md << 8) | mb) >>> 0;
        U[0][i] = u; U[1][i] = ((u >>> 8) | (u << 24)) >>> 0; U[2][i] = ((u >>> 16) | (u << 16)) >>> 0; U[3][i] = ((u >>> 24) | (u << 8)) >>> 0;
      }
      function expand(k) {
        var w = new Uint32Array(44), r = 1;
        for (var n = 0; n < 4; n++) w[n] = ((k[n * 4] << 24) | (k[n * 4 + 1] << 16) | (k[n * 4 + 2] << 8) | k[n * 4 + 3]) >>> 0;
        for (n = 4; n < 44; n++) {
          var v = w[n - 1];
          if (n % 4 === 0) {
            v = ((S[(v >>> 16) & 255] << 24) | (S[(v >>> 8) & 255] << 16) | (S[v & 255] << 8) | S[v >>> 24]) ^ (r << 24);
            r = d[r] & 255;
          }
          w[n] = (w[n - 4] ^ v) >>> 0;
        }
        return w;
      }
      function invExpand(w) {
        var o = new Uint32Array(44);
        for (var r = 0; r <= 10; r++) {
          for (var c = 0; c < 4; c++) {
            var v = w[(10 - r) * 4 + c];
            o[r * 4 + c] = (r === 0 || r === 10) ? v : (U[0][S[v >>> 24]] ^ U[1][S[(v >>> 16) & 255]] ^ U[2][S[(v >>> 8) & 255]] ^ U[3][S[v & 255]]) >>> 0;
          }
        }
        return o;
      }
      function be(b, p) { return ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0; }
      function put(b, p, v) { b[p] = v >>> 24; b[p + 1] = (v >>> 16) & 255; b[p + 2] = (v >>> 8) & 255; b[p + 3] = v & 255; }
      function encrypt(pt, key, iv) {
        var w = expand(key), pad = 16 - (pt.length % 16), n = pt.length + pad, out = new Uint8Array(n);
        out.set(pt);
        for (var i = pt.length; i < n; i++) out[i] = pad;
        var c0 = be(iv, 0), c1 = be(iv, 4), c2 = be(iv, 8), c3 = be(iv, 12);
        var T0 = T[0], T1 = T[1], T2 = T[2], T3 = T[3];
        for (var p = 0; p < n; p += 16) {
          var a = (be(out, p) ^ c0 ^ w[0]) >>> 0, b = (be(out, p + 4) ^ c1 ^ w[1]) >>> 0, c = (be(out, p + 8) ^ c2 ^ w[2]) >>> 0, e = (be(out, p + 12) ^ c3 ^ w[3]) >>> 0;
          var k = 4;
          for (var r = 1; r < 10; r++) {
            var a1 = T0[a >>> 24] ^ T1[(b >>> 16) & 255] ^ T2[(c >>> 8) & 255] ^ T3[e & 255] ^ w[k++];
            var b1 = T0[b >>> 24] ^ T1[(c >>> 16) & 255] ^ T2[(e >>> 8) & 255] ^ T3[a & 255] ^ w[k++];
            var c1x = T0[c >>> 24] ^ T1[(e >>> 16) & 255] ^ T2[(a >>> 8) & 255] ^ T3[b & 255] ^ w[k++];
            var e1 = T0[e >>> 24] ^ T1[(a >>> 16) & 255] ^ T2[(b >>> 8) & 255] ^ T3[c & 255] ^ w[k++];
            a = a1 >>> 0; b = b1 >>> 0; c = c1x >>> 0; e = e1 >>> 0;
          }
          c0 = (((S[a >>> 24] << 24) | (S[(b >>> 16) & 255] << 16) | (S[(c >>> 8) & 255] << 8) | S[e & 255]) ^ w[k++]) >>> 0;
          c1 = (((S[b >>> 24] << 24) | (S[(c >>> 16) & 255] << 16) | (S[(e >>> 8) & 255] << 8) | S[a & 255]) ^ w[k++]) >>> 0;
          c2 = (((S[c >>> 24] << 24) | (S[(e >>> 16) & 255] << 16) | (S[(a >>> 8) & 255] << 8) | S[b & 255]) ^ w[k++]) >>> 0;
          c3 = (((S[e >>> 24] << 24) | (S[(a >>> 16) & 255] << 16) | (S[(b >>> 8) & 255] << 8) | S[c & 255]) ^ w[k++]) >>> 0;
          put(out, p, c0); put(out, p + 4, c1); put(out, p + 8, c2); put(out, p + 12, c3);
        }
        return out;
      }
      function decrypt(ct, key, iv) {
        if (!ct.length || ct.length % 16) return null;
        var w = invExpand(expand(key)), out = new Uint8Array(ct.length);
        var c0 = be(iv, 0), c1 = be(iv, 4), c2 = be(iv, 8), c3 = be(iv, 12);
        var U0 = U[0], U1 = U[1], U2 = U[2], U3 = U[3];
        for (var p = 0; p < ct.length; p += 16) {
          var n0 = be(ct, p), n1 = be(ct, p + 4), n2 = be(ct, p + 8), n3 = be(ct, p + 12);
          var a = (n0 ^ w[0]) >>> 0, b = (n1 ^ w[1]) >>> 0, c = (n2 ^ w[2]) >>> 0, e = (n3 ^ w[3]) >>> 0;
          var k = 4;
          for (var r = 1; r < 10; r++) {
            var a1 = U0[a >>> 24] ^ U1[(e >>> 16) & 255] ^ U2[(c >>> 8) & 255] ^ U3[b & 255] ^ w[k++];
            var b1 = U0[b >>> 24] ^ U1[(a >>> 16) & 255] ^ U2[(e >>> 8) & 255] ^ U3[c & 255] ^ w[k++];
            var c1x = U0[c >>> 24] ^ U1[(b >>> 16) & 255] ^ U2[(a >>> 8) & 255] ^ U3[e & 255] ^ w[k++];
            var e1 = U0[e >>> 24] ^ U1[(c >>> 16) & 255] ^ U2[(b >>> 8) & 255] ^ U3[a & 255] ^ w[k++];
            a = a1 >>> 0; b = b1 >>> 0; c = c1x >>> 0; e = e1 >>> 0;
          }
          var o0 = ((I[a >>> 24] << 24) | (I[(e >>> 16) & 255] << 16) | (I[(c >>> 8) & 255] << 8) | I[b & 255]) ^ w[k++];
          var o1 = ((I[b >>> 24] << 24) | (I[(a >>> 16) & 255] << 16) | (I[(e >>> 8) & 255] << 8) | I[c & 255]) ^ w[k++];
          var o2 = ((I[c >>> 24] << 24) | (I[(b >>> 16) & 255] << 16) | (I[(a >>> 8) & 255] << 8) | I[e & 255]) ^ w[k++];
          var o3 = ((I[e >>> 24] << 24) | (I[(c >>> 16) & 255] << 16) | (I[(b >>> 8) & 255] << 8) | I[a & 255]) ^ w[k++];
          put(out, p, (o0 ^ c0) >>> 0); put(out, p + 4, (o1 ^ c1) >>> 0); put(out, p + 8, (o2 ^ c2) >>> 0); put(out, p + 12, (o3 ^ c3) >>> 0);
          c0 = n0; c1 = n1; c2 = n2; c3 = n3;
        }
        var pad = out[out.length - 1];
        if (pad < 1 || pad > 16) return null;
        for (var q = out.length - pad; q < out.length; q++) if (out[q] !== pad) return null;
        return out.subarray(0, out.length - pad);
      }
      return { encrypt: encrypt, decrypt: decrypt };
    })();

    var CM_B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    function cmB64Dec(s) {
      s = s.replace(/\s+/g, "");
      if (!s.length || s.length % 4 || !/^[A-Za-z0-9+\/]+={0,2}$/.test(s)) return null;
      var map = cmB64Dec.m;
      if (!map) { map = cmB64Dec.m = new Uint8Array(256); for (var i = 0; i < 64; i++) map[CM_B64.charCodeAt(i)] = i; }
      var pad = s.charAt(s.length - 1) === "=" ? (s.charAt(s.length - 2) === "=" ? 2 : 1) : 0;
      var n = s.length / 4 * 3 - pad, o = new Uint8Array(n), p = 0;
      for (var j = 0; j < s.length; j += 4) {
        var v = (map[s.charCodeAt(j)] << 18) | (map[s.charCodeAt(j + 1)] << 12) | (map[s.charCodeAt(j + 2)] << 6) | map[s.charCodeAt(j + 3)];
        if (p < n) o[p++] = v >>> 16;
        if (p < n) o[p++] = (v >>> 8) & 255;
        if (p < n) o[p++] = v & 255;
      }
      return o;
    }
    function cmB64Enc(b) {
      var parts = [], cur = [], n = b.length;
      for (var i = 0; i < n; i += 3) {
        var a = b[i], c = i + 1 < n ? b[i + 1] : 0, e = i + 2 < n ? b[i + 2] : 0;
        cur.push(CM_B64.charAt(a >>> 2), CM_B64.charAt(((a & 3) << 4) | (c >>> 4)), i + 1 < n ? CM_B64.charAt(((c & 15) << 2) | (e >>> 6)) : "=", i + 2 < n ? CM_B64.charAt(e & 63) : "=");
        if (cur.length >= 8192) { parts.push(cur.join("")); cur = []; }
      }
      parts.push(cur.join(""));
      return parts.join("");
    }
    function cmUtf8Dec(b) {
      var parts = [], cur = [], i = 0, n = b.length;
      while (i < n) {
        var c = b[i++], u;
        if (c < 0x80) u = c;
        else if (c < 0xe0) u = ((c & 31) << 6) | (b[i++] & 63);
        else if (c < 0xf0) u = ((c & 15) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
        else u = ((c & 7) << 18) | ((b[i++] & 63) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
        if (u > 0xffff) { u -= 0x10000; cur.push(0xd800 + (u >> 10), 0xdc00 + (u & 1023)); } else cur.push(u);
        if (cur.length >= 4096) { parts.push(String.fromCharCode.apply(null, cur)); cur = []; }
      }
      parts.push(String.fromCharCode.apply(null, cur));
      return parts.join("");
    }
    function cmUtf8Enc(s) {
      var n = s.length, o = new Uint8Array(n * 3), p = 0;
      for (var i = 0; i < n; i++) {
        var c = s.charCodeAt(i);
        if (c >= 0xd800 && c < 0xdc00 && i + 1 < n) { c = 0x10000 + ((c - 0xd800) << 10) + (s.charCodeAt(++i) - 0xdc00); }
        if (c < 0x80) o[p++] = c;
        else if (c < 0x800) { o[p++] = 0xc0 | (c >> 6); o[p++] = 0x80 | (c & 63); }
        else if (c < 0x10000) { o[p++] = 0xe0 | (c >> 12); o[p++] = 0x80 | ((c >> 6) & 63); o[p++] = 0x80 | (c & 63); }
        else { o[p++] = 0xf0 | (c >> 18); o[p++] = 0x80 | ((c >> 12) & 63); o[p++] = 0x80 | ((c >> 6) & 63); o[p++] = 0x80 | (c & 63); }
      }
      return o.subarray(0, p);
    }
    function cmMd5(str) {
      var b = cmUtf8Enc(str), n = b.length, words = ((n + 8) >>> 6) + 1, X = new Int32Array(words * 16), i;
      for (i = 0; i < n; i++) X[i >> 2] |= b[i] << ((i % 4) * 8);
      X[n >> 2] |= 0x80 << ((n % 4) * 8);
      X[words * 16 - 2] = n * 8;
      var K = cmMd5.K;
      if (!K) { K = cmMd5.K = new Int32Array(64); for (i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0; }
      var R = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
      var A = 0x67452301, B = 0xefcdab89 | 0, C = 0x98badcfe | 0, D = 0x10325476;
      for (var o = 0; o < X.length; o += 16) {
        var a = A, c1 = B, c = C, d = D;
        for (i = 0; i < 64; i++) {
          var f, g, q = i >> 4;
          if (q === 0) { f = (c1 & c) | (~c1 & d); g = i; }
          else if (q === 1) { f = (d & c1) | (~d & c); g = (5 * i + 1) % 16; }
          else if (q === 2) { f = c1 ^ c ^ d; g = (3 * i + 5) % 16; }
          else { f = c ^ (c1 | ~d); g = (7 * i) % 16; }
          var s = R[q * 4 + (i % 4)], t = (a + f + K[i] + X[o + g]) | 0, tmp = d;
          d = c; c = c1; c1 = (c1 + ((t << s) | (t >>> (32 - s)))) | 0; a = tmp;
        }
        A = (A + a) | 0; B = (B + c1) | 0; C = (C + c) | 0; D = (D + d) | 0;
      }
      var out = "", arr = [A, B, C, D];
      for (i = 0; i < 4; i++) for (var j = 0; j < 4; j++) { var v = (arr[i] >>> (j * 8)) & 255; out += (v < 16 ? "0" : "") + v.toString(16); }
      return out;
    }

    const CMCC_STORE = "cmcc_sign_qx_v1";
    const CMCC_BASE = "https://wx.10086.cn";
    const CMCC_ACTIVITY = "1021122301";
    const CMCC_CHANNEL = "P00000132551";
    const CMCC_HUB = "qwhdhub";
    const CMCC_H5_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148/wkwebview leadeon/12.5.9/CMCCIT";
    const CMCC_APP_UA = "ChinaMobile/12.5.9 (iPhone; iOS 27.0.1; Scale/3.00)";
    const CMCC_REQ_KEY = "tVkdaRWRY0ZkV1Vr";
    const CMCC_REQ_IV = "VjFSQ1ZtVkQxRTlQ";
    const CMCC_RESP_KEY = "RYV0hCV1lV25KYVJ";
    const CMCC_TOK_KEY = "bAIgvwAuA4tbDr9d";
    const CMCC_TOK_IV = "9791027341711819";
    const CMCC_SALT = "Leadeon/SecurityOrganization";

    function cmccError(err) {
        return (err && (err.message || err.error)) || String(err || "未知错误");
    }

    function cmccLog(text) {
        console.log("[中国移动签到] " + text);
    }

    function cmccMaskPhone(p) {
        var s = String(p || "").replace(/\D/g, "");
        if (s.length === 11) return s.slice(0, 3) + "****" + s.slice(7);
        return s || "";
    }

    function cmccStatePhone(st) {
        if (!st) return "";
        if (st.base && st.base.userCheckId) {
            var n = parseInt(String(st.base.userCheckId), 16);
            if (n && String(n).length === 11) return String(n);
        }
        if (st.phone) return String(st.phone);
        return "";
    }

    function cmccNotify(subtitle, body) {
        var st = cmccLoad();
        var ph = cmccMaskPhone(cmccStatePhone(st));
        var sub = (ph ? ph + " · " : "") + (subtitle || "");
        try { $notify("中国移动签到", sub, body || ""); } catch (e) {}
    }

    function cmccCaptureNotify(detail) {
        var st = cmccLoad();
        var now = Date.now();
        if (st.ckNotifyAt && now - Number(st.ckNotifyAt) < 120000) return;
        st.ckNotifyAt = now;
        cmccSave(st);
        cmccNotify("CK 已获取", detail || "之后会自动签到，也可先手动运行任务「中国移动签到」");
    }

    function cmccSleep(ms) {
        return new Promise(function (resolve) { setTimeout(resolve, ms); });
    }

    function cmccPad(n) {
        return n < 10 ? "0" + n : String(n);
    }

    function cmccToday() {
        var d = new Date(Date.now() + 8 * 3600 * 1000);
        return String(d.getUTCFullYear()) + cmccPad(d.getUTCMonth() + 1) + cmccPad(d.getUTCDate());
    }

    function cmccBytes(s) {
        var out = new Uint8Array(s.length);
        for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 255;
        return out;
    }

    function cmccAesEncStr(text, keyStr, ivStr) {
        return cmB64Enc(CM_AES.encrypt(cmUtf8Enc(text), cmccBytes(keyStr), cmccBytes(ivStr)));
    }

    function cmccAesDecStr(body, keyStr, ivStr) {
        if (typeof body !== "string") return null;
        var ct = cmB64Dec(body);
        if (!ct || !ct.length) return null;
        var pt = CM_AES.decrypt(ct, cmccBytes(keyStr), cmccBytes(ivStr));
        if (!pt) return null;
        return cmUtf8Dec(pt);
    }

    function cmccUuid() {
        return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
            var r = Math.floor(Math.random() * 16);
            var v = c === "x" ? r : ((r & 3) | 8);
            return v.toString(16);
        });
    }

    function cmccHeader(headers, name) {
        var keys = Object.keys(headers || {});
        for (var i = 0; i < keys.length; i++) {
            if (keys[i].toLowerCase() === name.toLowerCase()) {
                var v = headers[keys[i]];
                return v == null ? "" : String(v);
            }
        }
        return "";
    }

    function cmccCookieList(raw) {
        if (!raw) return [];
        if (Array.isArray(raw)) return raw.map(function (x) { return String(x || ""); });
        return String(raw).split(/,(?=\s*[A-Za-z][A-Za-z0-9_\-]*=)/);
    }

    function cmccCookieMap(raw) {
        var list = cmccCookieList(raw), map = {};
        for (var i = 0; i < list.length; i++) {
            var seg = String(list[i] || "").trim().split(";")[0];
            var eq = seg.indexOf("=");
            if (eq < 1) continue;
            var k = seg.slice(0, eq).trim();
            var v = seg.slice(eq + 1).trim();
            if (k) map[k] = v;
        }
        return map;
    }

    function cmccAppTokenFromHeaders(headers) {
        var list = cmccCookieList(cmccHeader(headers, "set-cookie"));
        for (var i = 0; i < list.length; i++) {
            var sc = String(list[i] || "").trim();
            if (/(?:^|;\s*)JSESSIONID=/.test(sc)) return sc;
        }
        return "";
    }

    function cmccLoad() {
        try { return JSON.parse($prefs.valueForKey(CMCC_STORE) || "{}") || {}; } catch (e) { return {}; }
    }

    function cmccSave(state) {
        try { $prefs.setValueForKey(JSON.stringify(state), CMCC_STORE); } catch (e) {}
    }

    function cmccUpdate(patch) {
        var st = cmccLoad();
        var keys = Object.keys(patch || {});
        for (var i = 0; i < keys.length; i++) {
            var k = keys[i];
            if (k === "base" && patch.base && st.base) st.base = Object.assign({}, st.base, patch.base);
            else st[k] = patch[k];
        }
        cmccSave(st);
        return st;
    }

    function cmccPickParams(text, out) {
        if (!text) return;
        var s = String(text);
        var m = /\/qwhdmark\/(\d+)/.exec(s);
        if (m && m[1]) out.activityId = m[1];
        var c = /[?&]channelId=([A-Za-z0-9]+)/.exec(s);
        if (c && c[1]) out.channelId = c[1];
    }

    function cmccLearnParams(url, referer) {
        var patch = {};
        function add(s) {
            if (!s) return;
            var str = String(s);
            cmccPickParams(str, patch);
            try {
                var dec = decodeURIComponent(str);
                if (dec !== str) cmccPickParams(dec, patch);
                var m = /[?&]actUrl=([^&#]+)/.exec(dec);
                if (m) {
                    var au = decodeURIComponent(m[1]);
                    cmccPickParams(au, patch);
                    try { cmccPickParams(decodeURIComponent(au), patch); } catch (e) {}
                }
            } catch (e) {}
        }
        add(url);
        add(referer);
        if (Object.keys(patch).length) cmccUpdate(patch);
    }

    function cmccOnRequestHeader() {
        var url = ($request && $request.url) || "";
        var headers = ($request && $request.headers) || {};
        if (/\/qwhdhub\/api\/mark\//.test(url)) {
            var ck = cmccHeader(headers, "cookie");
            var m = /(?:^|;\s*)QWHD_SESSION_TOKEN=([^;]+)/.exec(ck);
            if (m) {
                var patch = { h5Token: m[1], h5At: Date.now(), h5Cookie: ck };
                var ref = cmccHeader(headers, "referer");
                if (/\/qwhdmark\//.test(ref)) patch.referer = ref;
                cmccUpdate(patch);
                cmccCaptureNotify("活动 CK 已获取");
            }
            cmccLearnParams(url, cmccHeader(headers, "referer"));
        }
    }

    function cmccOnRequestBody() {
        var url = ($request && $request.url) || "";
        var body = ($request && $request.body) || "";
        var headers = ($request && $request.headers) || {};
        if (/\/qwhdsso\/appTokenLogin/i.test(url)) {
            var obj = null;
            try { obj = JSON.parse(body); } catch (e) {}
            if (!obj) return;
            var patch = {};
            if (obj.token && /JSESSIONID=/.test(String(obj.token))) {
                patch.appToken = String(obj.token);
                patch.appTokenAt = Date.now();
            }
            if (obj.jwtToken) patch.jwt = String(obj.jwtToken);
            var base = {};
            ["provinceCode", "cityCode", "userCheckId", "carrierOperator", "appVersionCode"].forEach(function (k) {
                if (obj[k]) base[k] = String(obj[k]);
            });
            if (Object.keys(base).length) patch.base = base;
            var ua = cmccHeader(headers, "user-agent");
            if (ua) patch.h5Ua = ua;
            cmccUpdate(patch);
            cmccLearnParams(url, cmccHeader(headers, "referer"));
            if (patch.appToken || patch.base) cmccCaptureNotify("App CK 已保存，之后可自动签到");
            return;
        }
        if (/\/biz-orange\/LN\/.+\/autoLogin/i.test(url)) {
            var plain = cmccAesDecStr(body, CMCC_REQ_KEY, CMCC_REQ_IV);
            if (!plain) return;
            var tpl = null;
            try { tpl = JSON.parse(plain); } catch (e) {}
            if (!tpl || !tpl.xk) return;
            var p = { tpl: plain, xk: String(tpl.xk), tplUrl: url, tplAt: Date.now() };
            var ua2 = cmccHeader(headers, "user-agent");
            if (ua2) p.tplUa = ua2;
            if (tpl.tel) p.phone = String(tpl.tel);
            var hadTpl = !!cmccLoad().tpl;
            cmccUpdate(p);
            if (!hadTpl) cmccCaptureNotify("自动登录模板已保存，可自动刷新 CK");
        }
    }

    function cmccOnResponse() {
        var headers = ($response && $response.headers) || {};
        var body = ($response && $response.body) || "";
        var map = cmccCookieMap(cmccHeader(headers, "set-cookie"));
        if (map.QWHD_SESSION_TOKEN) {
            var parts = [];
            if (map.qwhd_center_router) parts.push("qwhd_center_router=" + map.qwhd_center_router);
            if (map.yx) parts.push("yx=" + map.yx);
            parts.push("QWHD_SESSION_TOKEN=" + map.QWHD_SESSION_TOKEN);
            var patch = { h5Token: map.QWHD_SESSION_TOKEN, h5At: Date.now(), h5Cookie: parts.join("; ") };
            var reqUrl = (typeof $request !== "undefined" && $request && $request.url) || "";
            if (/\/qwhdmark\//.test(reqUrl)) patch.referer = reqUrl;
            cmccUpdate(patch);
            cmccCaptureNotify("活动 CK 已获取");
        }
        if (typeof body !== "string" || !body.length) return;
        var obj = null;
        try { obj = JSON.parse(body); } catch (e) {}
        if (obj) {
            if (obj.code === "SUCCESS" && obj.data && obj.data.jwt) {
                cmccUpdate({ jwt: String(obj.data.jwt), jwtAt: Date.now() });
                cmccCaptureNotify("登录凭证已更新");
                if (obj.data.url) {
                    try { cmccLearnParams("", decodeURIComponent(obj.data.url)); } catch (e) { cmccLearnParams("", obj.data.url); }
                }
            }
            return;
        }
        if (body.length > 200000 || !/^[A-Za-z0-9+/=\s]+$/.test(body)) return;
        var dec = cmccAesDecStr(body, CMCC_RESP_KEY, CMCC_REQ_IV);
        if (!dec) return;
        var d = null;
        try { d = JSON.parse(dec); } catch (e) {}
        if (d && String(d.retCode) === "000000") {
            var at = cmccAppTokenFromHeaders(headers);
            if (at) {
                var okPatch = { appToken: at, appTokenAt: Date.now() };
                if (d.rspBody && /^1\d{10}$/.test(String(d.rspBody.userName || ""))) okPatch.phone = String(d.rspBody.userName);
                cmccUpdate(okPatch);
                cmccCaptureNotify("App CK 已获取");
            }
        }
    }

    function cmccEnsureBase(st) {
        var tpl = null;
        try { tpl = JSON.parse(st.tpl || "{}"); } catch (e) { tpl = null; }
        var b = st.base || {};
        if (!b.provinceCode && tpl && tpl.prov) b.provinceCode = String(tpl.prov);
        if (!b.cityCode && tpl && tpl.city) b.cityCode = String(tpl.city);
        if (!b.userCheckId) {
            var ph = st.phone || (tpl && tpl.tel) || "";
            if (/^1\d{10}$/.test(String(ph))) b.userCheckId = parseInt(String(ph), 10).toString(16);
        }
        if (!b.appVersionCode && tpl && tpl.cv) b.appVersionCode = String(tpl.cv);
        if (!b.carrierOperator) b.carrierOperator = "002";
        if (!b.provinceCode) b.provinceCode = "571";
        if (!b.cityCode) b.cityCode = "0579";
        if (!b.appVersionCode) b.appVersionCode = "12.5.9";
        st.base = b;
        return b;
    }

    function cmccMintAllowed(st) {
        var tpl = null;
        try { tpl = JSON.parse(st.tpl || "{}"); } catch (e) { tpl = null; }
        if (!tpl || !st.xk) return false;
        if (st.base && st.base.userCheckId && tpl.tel) {
            var dec = String(parseInt(String(st.base.userCheckId), 16));
            if (dec !== String(tpl.tel)) return false;
        }
        return true;
    }

    async function cmccGetLoginPage(st) {
        var activityId = st.activityId || CMCC_ACTIVITY;
        var channelId = st.channelId || CMCC_CHANNEL;
        var actUrl = CMCC_BASE + "/" + CMCC_HUB + "/qwhdmark/" + activityId + "?channelId=" + channelId;
        var loginUrl = CMCC_BASE + "/qwhdsso/login?dlwmh=true&actUrl=" + encodeURIComponent(actUrl);
        var res = await $task.fetch({
            url: loginUrl,
            method: "GET",
            headers: {
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language": "zh-CN,zh-Hans;q=0.9",
                "User-Agent": st.h5Ua || CMCC_H5_UA
            }
        });
        if (res.statusCode < 200 || res.statusCode >= 300) throw new Error("登录页 HTTP " + res.statusCode);
        var html = String(res.body || "");
        var m = /loginPath\s*=\s*['"]([^'"]+)['"]/.exec(html);
        if (!m) m = /(\/appTokenLogin\?sid=[A-Za-z0-9]+)/.exec(html);
        if (!m) throw new Error("登录页未返回 sid");
        var p = m[1];
        if (p.charAt(0) !== "/") p = "/" + p;
        if (p.indexOf("/qwhdsso/") !== 0) p = "/qwhdsso" + p;
        return { url: CMCC_BASE + p, actUrl: actUrl, loginUrl: loginUrl };
    }

    async function cmccPostLogin(st, lp, kind, value) {
        var base = cmccEnsureBase(st);
        var body = {
            jwtToken: kind === "jwt" ? value : null,
            token: kind === "jwt" ? "" : value,
            provinceCode: base.provinceCode,
            cityCode: base.cityCode,
            userCheckId: base.userCheckId,
            carrierOperator: base.carrierOperator || "002",
            appVersionCode: base.appVersionCode || "12.5.9",
            took: 60 + Math.floor(Math.random() * 300)
        };
        var res = await $task.fetch({
            url: lp.url,
            method: "POST",
            headers: {
                "Accept": "*/*",
                "Content-Type": "application/json;charset=UTF-8",
                "Origin": CMCC_BASE,
                "Referer": lp.loginUrl,
                "Accept-Language": "zh-CN,zh-Hans;q=0.9",
                "User-Agent": st.h5Ua || CMCC_H5_UA
            },
            body: JSON.stringify(body)
        });
        var json = null;
        try { json = JSON.parse(res.body || ""); } catch (e) {}
        if (!json) throw new Error("登录返回无法解析（HTTP " + res.statusCode + "）");
        return json;
    }

    async function cmccMint(st) {
        var now = Date.now();
        if (!cmccMintAllowed(st)) throw new Error("缺少可用的自动登录模板，请冷启动中国移动 App 一次");
        if (st.blockedUntil && Number(st.blockedUntil) > now) throw new Error("登录风控静默中，暂不自动刷新 CK");
        if (st.mintAt && now - Number(st.mintAt) < 10 * 60 * 1000) throw new Error("距上次自动刷新不足 10 分钟");
        var url = st.tplUrl || "https://client.app.coc.10086.cn/biz-orange/LN/uamrandcodelogin/autoLogin";
        var plain = String(st.tpl || "");
        var xk = String(st.xk || "");
        var ts = String(now);
        var nonce = String(10000000 + Math.floor(Math.random() * 90000000));
        var jsid = cmccUuid();
        var path = url.replace(/^https?:\/\/[^/]+/, "");
        var tok = cmB64Enc(CM_AES.encrypt(cmUtf8Enc(xk + "_" + path + "_" + ts + "_" + nonce), cmccBytes(CMCC_TOK_KEY), cmccBytes(CMCC_TOK_IV)));
        var xs = cmMd5(url + "_" + plain + "_" + CMCC_SALT);
        var sign = cmMd5(tok + "_" + ts + "_" + nonce + "_" + jsid);
        var payload = cmccAesEncStr(plain, CMCC_REQ_KEY, CMCC_REQ_IV);
        st.mintAt = now;
        cmccSave(st);
        var res = await $task.fetch({
            url: url,
            method: "POST",
            headers: {
                "Accept": "*/*",
                "xs": xs,
                "x-sign": sign,
                "x-nonce": nonce,
                "x-token": tok,
                "x-qen": "14",
                "x-time": ts,
                "Accept-Encoding": "deflate",
                "Accept-Language": "zh-Hans-CN;q=1",
                "Content-Type": "application/Json",
                "User-Agent": st.tplUa || CMCC_APP_UA,
                "Cookie": "JSESSIONID=" + jsid + "; UID=placeholder"
            },
            body: payload
        });
        var dec = cmccAesDecStr(res.body, CMCC_RESP_KEY, CMCC_REQ_IV);
        var obj = null;
        try { obj = JSON.parse(dec || ""); } catch (e) {}
        if (!obj) throw new Error("自动登录返回无法解密（HTTP " + res.statusCode + "）");
        var code = String(obj.retCode || "");
        if (code !== "000000") {
            var block = 0;
            if (code === "214100") block = 2 * 3600 * 1000;
            else if (code === "214103") block = 24 * 3600 * 1000;
            else if (code === "213245") block = 2 * 3600 * 1000;
            else if (code === "233031") block = 10 * 60 * 1000;
            else if (code === "420000") block = 2 * 3600 * 1000;
            if (block) {
                st.blockedUntil = Date.now() + block;
                st.blockedCode = code;
                cmccSave(st);
            }
            throw new Error("自动登录失败：" + code + " " + (obj.retDesc || ""));
        }
        var at = cmccAppTokenFromHeaders(res.headers);
        if (!at) throw new Error("自动登录未返回新的 App 会话");
        st.appToken = at;
        st.appTokenAt = Date.now();
        st.blockedUntil = 0;
        st.blockedCode = "";
        cmccSave(st);
        cmccLog("已自动刷新 App CK");
        return at;
    }

    async function cmccEstablish(st, force) {
        var now = Date.now();
        if (!force && st.h5Cookie && st.referer && now - Number(st.h5At || 0) < 20 * 60 * 1000) {
            return { cookie: st.h5Cookie, referer: st.referer };
        }
        var lp = await cmccGetLoginPage(st);
        var resp = null;
        if (st.jwt) {
            resp = await cmccPostLogin(st, lp, "jwt", st.jwt);
            if (resp.code !== "SUCCESS") resp = null;
        }
        if (!resp && st.appToken) {
            resp = await cmccPostLogin(st, lp, "token", st.appToken);
            if (resp.code !== "SUCCESS") resp = null;
        }
        if (!resp) {
            var fresh = await cmccMint(st);
            resp = await cmccPostLogin(st, lp, "token", fresh);
            if (resp.code !== "SUCCESS") throw new Error("App 登录失败：" + (resp.code || "") + " " + (resp.msg || ""));
        }
        var data = resp.data || {};
        if (!data.url) throw new Error("登录响应缺少活动页地址");
        if (data.jwt) {
            st.jwt = String(data.jwt);
            st.jwtAt = now;
        }
        var res = await $task.fetch({
            url: data.url,
            method: "GET",
            headers: {
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language": "zh-CN,zh-Hans;q=0.9",
                "User-Agent": st.h5Ua || CMCC_H5_UA
            }
        });
        if (res.statusCode < 200 || res.statusCode >= 400) throw new Error("活动页 HTTP " + res.statusCode);
        var map = cmccCookieMap(cmccHeader(res.headers, "set-cookie"));
        if (!map.QWHD_SESSION_TOKEN) throw new Error("活动会话未下发 QWHD_SESSION_TOKEN");
        var parts = [];
        if (map.qwhd_center_router) parts.push("qwhd_center_router=" + map.qwhd_center_router);
        if (map.yx) parts.push("yx=" + map.yx);
        parts.push("QWHD_SESSION_TOKEN=" + map.QWHD_SESSION_TOKEN);
        st.h5Cookie = parts.join("; ");
        st.h5Token = map.QWHD_SESSION_TOKEN;
        st.h5At = now;
        st.referer = data.url;
        cmccSave(st);
        cmccLog("活动 CK 已刷新");
        cmccLearnParams("", data.url);
        return { cookie: st.h5Cookie, referer: data.url };
    }

    async function cmccMarkApi(st, session, path, body) {
        var res = await $task.fetch({
            url: CMCC_BASE + "/" + CMCC_HUB + "/api/mark/" + path,
            method: "POST",
            headers: {
                "Accept": "*/*",
                "Content-Type": "application/json;charset=UTF-8",
                "Origin": CMCC_BASE,
                "Referer": session.referer,
                "login-check": "1",
                "x-requested-with": "XMLHttpRequest",
                "Accept-Language": "zh-CN,zh-Hans;q=0.9",
                "User-Agent": st.h5Ua || CMCC_H5_UA,
                "Cookie": session.cookie
            },
            body: JSON.stringify(body || {})
        });
        if (res.statusCode < 200 || res.statusCode >= 300) throw new Error("接口 HTTP " + res.statusCode);
        var json = null;
        try { json = JSON.parse(res.body || ""); } catch (e) {}
        if (!json) throw new Error("接口返回无法解析");
        var map = cmccCookieMap(cmccHeader(res.headers, "set-cookie"));
        if (map.QWHD_SESSION_TOKEN) {
            var parts = [];
            if (map.qwhd_center_router) parts.push("qwhd_center_router=" + map.qwhd_center_router);
            if (map.yx) parts.push("yx=" + map.yx);
            parts.push("QWHD_SESSION_TOKEN=" + map.QWHD_SESSION_TOKEN);
            st.h5Cookie = parts.join("; ");
            st.h5Token = map.QWHD_SESSION_TOKEN;
            st.h5At = Date.now();
            cmccSave(st);
            if (session) session.cookie = st.h5Cookie;
        }
        return json;
    }

    function cmccStoredSession(st) {
        if (st && st.h5Cookie && st.referer) return { cookie: st.h5Cookie, referer: st.referer };
        return null;
    }

    function cmccSignedToday(data, today) {
        var list = data && Array.isArray(data.markstatus) ? data.markstatus : [];
        for (var i = 0; i < list.length; i++) {
            if (String(list[i].date) === today && (String(list[i].status) === "1" || String(list[i].status) === "2")) return true;
        }
        return false;
    }

    function cmccMarkOk(mark) {
        return !!mark && (mark.code === "SUCCESS" || mark.status === "HAVE_MARKED" || /已签/.test(String(mark.msg || "")));
    }

    function cmccMarkError(mark) {
        if (!mark) return "无返回";
        return ((mark.code || "") + " " + (mark.status || "") + " " + (mark.msg || "")).trim() || "无返回";
    }

    async function cmccSafeMark(st, session, path, body) {
        try {
            return await cmccMarkApi(st, session, path, body);
        } catch (e) {
            var msg = cmccError(e);
            return { code: /HTTP (401|403)/.test(msg) ? "__AUTH__" : "__ERR__", msg: msg };
        }
    }

    async function cmccTask() {
        var st = cmccLoad();
        cmccEnsureBase(st);
        if (!cmccStoredSession(st) && !st.jwt && !st.appToken && !st.tpl) {
            cmccNotify("尚未获取 CK", "请打开中国移动 App → 我的 → 签到有礼，进入签到页一次后自动获取");
            return;
        }
        var today = cmccToday();
        var lines = [];
        var session = cmccStoredSession(st);
        var refreshed = false;

        async function refresh() {
            refreshed = true;
            session = await cmccEstablish(st, true);
            return session;
        }

        async function status() {
            if (!session) await refresh();
            return await cmccSafeMark(st, session, "mark31/markstatus", {});
        }

        function accOf(d) {
            return d && d.userinfo && d.userinfo.accumulateTimes != null ? d.userinfo.accumulateTimes : "?";
        }

        var stResp = await status();
        if (stResp && stResp.code === "__ERR__") throw new Error("查询签到状态失败：" + cmccMarkError(stResp));
        if (!stResp || stResp.code !== "SUCCESS") {
            if (!refreshed) {
                cmccLog("现有 CK 失效，刷新 CK 后重试");
                await refresh();
                stResp = await status();
            }
            if (!stResp || stResp.code !== "SUCCESS") throw new Error("查询签到状态失败：" + cmccMarkError(stResp));
        }
        var data = stResp.data || {};
        var acc = accOf(data);
        if (cmccSignedToday(data, today)) {
            lines.push("今日已签到（累计 " + acc + " 天）");
        } else {
            var mark = await cmccSafeMark(st, session, "mark31/domark", { date: today });
            if (!cmccMarkOk(mark)) {
                var probe = await cmccSafeMark(st, session, "mark31/markstatus", {});
                if (probe && probe.code === "SUCCESS") {
                    data = probe.data || data;
                    acc = accOf(data);
                    if (cmccSignedToday(data, today)) {
                        mark = { code: "SUCCESS", status: "HAVE_MARKED", msg: "已签", data: data };
                    } else {
                        throw new Error("签到失败：" + cmccMarkError(mark));
                    }
                } else if (!refreshed && probe && probe.code !== "__ERR__") {
                    cmccLog("签到失败且 CK 失效，刷新 CK 后重试");
                    await refresh();
                    var chk = await cmccSafeMark(st, session, "mark31/markstatus", {});
                    if (chk && chk.code === "SUCCESS") {
                        data = chk.data || data;
                        acc = accOf(data);
                    }
                    if (cmccSignedToday(data, today)) {
                        mark = { code: "SUCCESS", status: "HAVE_MARKED", msg: "已签", data: data };
                    } else {
                        mark = await cmccSafeMark(st, session, "mark31/domark", { date: today });
                    }
                } else {
                    throw new Error("签到失败：" + cmccMarkError(mark));
                }
            }
            if (!cmccMarkOk(mark)) throw new Error("签到失败：" + cmccMarkError(mark));
            var again = await cmccSafeMark(st, session, "mark31/markstatus", {});
            if (again && again.code === "SUCCESS") {
                data = again.data || data;
                acc = accOf(data);
            } else if (mark && mark.data && Array.isArray(mark.data.taskAwardChance)) {
                data.taskAwardChance = mark.data.taskAwardChance;
            }
            if (mark.status === "HAVE_MARKED") {
                lines.push("今日已签到（累计 " + acc + " 天）");
            } else {
                var prize = mark.data && mark.data.markPrize && mark.data.markPrize.name ? mark.data.markPrize.name : "";
                lines.push("签到成功（累计 " + acc + " 天）" + (prize ? "，获得：" + prize : ""));
            }
        }
        var chances = Array.isArray(data.taskAwardChance) ? data.taskAwardChance : [];
        if (!chances.length) lines.push("可领奖励：无");
        for (var j = 0; j < chances.length; j++) {
            var t = chances[j] || {};
            if (!t.id) continue;
            var r = await cmccSafeMark(st, session, "mark31/taskAward/" + encodeURIComponent(String(t.id)), {});
            var pn = r && r.data && r.data.prizeName ? r.data.prizeName : "";
            if (r && r.code === "SUCCESS" && pn) lines.push("领奖：" + pn);
            else lines.push("领奖 " + t.id + "：" + ((r && (r.msg || r.status || r.code)) || "失败"));
            await cmccSleep(1200);
        }
        st.lastRun = new Date().toISOString();
        st.lastDate = today;
        st.lastResult = lines.join("；");
        cmccSave(st);
        cmccLog(lines.join(" | "));
        if (lines.length === 1) cmccNotify(lines[0], "");
        else cmccNotify(lines[0], lines.slice(1).join("\n"));
    }

    function cmccRewrite() {
        if (typeof $response !== "undefined" && $response) {
            cmccOnResponse();
            return;
        }
        if (typeof $request !== "undefined" && $request) {
            var url = $request.url || "";
            if (/\/qwhdsso\/appTokenLogin/i.test(url) || /\/biz-orange\/LN\/.+\/autoLogin/i.test(url)) cmccOnRequestBody();
            else if (/\/qwhdhub\/api\/mark\//.test(url)) cmccOnRequestHeader();
        }
    }

    if (typeof $request === "undefined" && typeof $response === "undefined") {
        cmccTask().catch(function (err) {
            var msg = cmccError(err);
            cmccLog("任务失败：" + msg);
            if (/CK|登录|会话|sid|风控|模板|App/.test(msg)) {
                cmccNotify("CK 已失效，请重新获取", msg + "\n请打开中国移动 App → 我的 → 签到有礼 进入签到页一次");
            } else {
                cmccNotify("签到失败", msg.slice(0, 160));
            }
        }).then(function () { $done(); }, function () { $done(); });
    } else {
        try { cmccRewrite(); } catch (e) { cmccLog("CK 捕获失败：" + cmccError(e)); }
        $done({});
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
