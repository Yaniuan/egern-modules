/*
 * Egern adapter for 白帝订奶签到.
 * Original logic: ZenmoFeiShi/Qx baidi.js (v1.0.1, 2026-12-27)
 * The Qx globals below are scoped compatibility shims backed by Egern ctx.
 */

const MODULE_ID = "baidi";
const MODULE_NAME = "白帝订奶签到";
const PREFIX = "BAIDI";
const LAST_RESULT_KEY = "baidi.legacy.last_result";
const LAST_SUCCESS_KEY = `${MODULE_ID}.last_success`;
const AUTH_CAPTURED_KEY = `${MODULE_ID}.auth_captured`;
const AUTH_UPDATED_AT_KEY = `${MODULE_ID}.auth_updated_at`;
const DAILY_PLAN_KEY = `${MODULE_ID}.daily_plan`;
const CAPTURE_NOTICE_KEY = `${MODULE_ID}.capture_notice_state`;
const SYNC_STATUS_KEY = `${MODULE_ID}.sync_status`;
const LAST_SYNCED_SIG_KEY = `${MODULE_ID}.last_synced_sig`;
const VIRTUAL_STATUS_URL = "https://h5.youzan.com/__egern/baidi/status";
const VIRTUAL_CHECKIN_URL = "https://h5.youzan.com/__egern/baidi/checkin";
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
    if (saved && isCapture && key === 'baidi_milk_qx_v1') {
      // Only a substantive main-credential change counts as a capture update;
      // timestamp/cookie-merge rewrites of the same credential stay silent and
      // must not clear a prior auth_expired state.
      let prevId = '';
      let nextId = '';
      try { const parsed = JSON.parse(prev || '{}'); prevId = String(parsed?.sid || ''); } catch {}
      try { const parsed = JSON.parse(valStr || '{}'); nextId = String(parsed?.sid || ''); } catch {}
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
    //2026/12/27
    /*
    @Name：白帝订奶签到
    @Author：TG@ZenMoFiShi
    @Version：1.0.1
    @Desc：白帝订奶官方商城（有赞）微信小程序每日自动签到，核对连签天数与 30 天档位奖励发放状态（已领取 / 本次到账 / 发放失败 / 进度），通过 KDTWEAPPSESSIONID 自动滚动续期会话（30 天）并采纳换发的新 sid，按 appId 与 kdt_id 严格隔离店铺凭证（覆盖店铺专属 H5 签到域；首次/更新/已存凭证确认均可见通知，同状态按冷却去重）
    [rewrite_local]
    ^https:\/\/(?:h5(?:\.m)?\.youzan\.com\/.*[?&](?:(?:kdt_id|kdtId)=19208477|(?:app_id|appId)=wxa1dd37e8fb080d9a)(?:&|$)|shop19400645(?:\.m)?\.youzan\.com\/) url script-request-header https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/baidi.js?v=1.0.1

    [task_local]
    12 8 * * * https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/baidi.js?v=1.0.1, tag=白帝订奶签到, enabled=true

    [MITM]
    hostname = h5.youzan.com, h5.m.youzan.com, shop19400645.m.youzan.com, shop19400645.youzan.com
    */

    var BD_TITLE = "白帝订奶官方商城";
    var BD_STORE_KEY = "baidi_milk_qx_v1";
    var BD_KDT_ID = "19208477";
    var BD_APP_ID = "wxa1dd37e8fb080d9a";
    var BD_DEFAULT_CID = "3145151";
    var BD_H5 = "https://h5.youzan.com";
    var BD_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x18005131) NetType/WIFI Language/zh_CN";
    var BD_REFERER = "https://servicewechat.com/" + BD_APP_ID + "/204/page-frame.html";
    var bdDoneCalled = false;

    function bdDone(v) {
        if (bdDoneCalled) return;
        bdDoneCalled = true;
        if (typeof $done === "function") {
            if (v !== undefined) $done(v);
            else $done();
        }
    }

    function bdNotify(sub, body) {
        var s = sub || "";
        var m = body || "";
        try { console.log(BD_TITLE + " | " + s + "\n" + m); } catch (e) {}
        try { $notify(BD_TITLE, s, m); } catch (e2) { console.log(BD_TITLE + " notify failed: " + e2); }
    }

    function bdReadState() {
        try {
            var s = $prefs.valueForKey(BD_STORE_KEY);
            if (!s) return {};
            var o = JSON.parse(s);
            return (o && typeof o === "object") ? o : {};
        } catch (e) { console.log(BD_TITLE + " 读取本地存储异常"); return {}; }
    }

    function bdWriteState(st) {
        try {
            var cur = bdReadState();
            var clean = {
                sid: st.sid || cur.sid || "",
                expiresAt: st.expiresAt || 0,
                nickname: st.nickname || cur.nickname || "",
                checkinId: st.checkinId || cur.checkinId || "",
                capturedAt: st.capturedAt || cur.capturedAt || 0,
                lastRefreshAt: st.lastRefreshAt || cur.lastRefreshAt || 0,
                lastCaptureNotifyAt: Math.max(st.lastCaptureNotifyAt || 0, cur.lastCaptureNotifyAt || 0)
            };
            $prefs.setValueForKey(JSON.stringify(clean), BD_STORE_KEY);
        } catch (e) { console.log(BD_TITLE + " | 写入本地存储异常: " + e); }
    }

    function bdHeader(headers, name) {
        if (!headers) return null;
        var keys = Object.keys(headers);
        var low = name.toLowerCase();
        for (var i = 0; i < keys.length; i++) {
            if (keys[i].toLowerCase() === low) return headers[keys[i]];
        }
        return null;
    }

    function bdCookieList(raw) {
        if (!raw) return [];
        if (Array.isArray(raw)) return raw.map(function (x) { return String(x || ""); });
        return String(raw).split(/,(?=\s*[A-Za-z][A-Za-z0-9_\-]*=)/);
    }

    function bdParseSetCookieSid(headers) {
        var list = bdCookieList(bdHeader(headers, "set-cookie"));
        for (var i = 0; i < list.length; i++) {
            var sc = String(list[i] || "");
            if (!/(?:^|;\s*)KDTWEAPPSESSIONID=/i.test(sc)) continue;
            var m = sc.match(/(?:^|;\s*)KDTWEAPPSESSIONID=([^;]+)/i);
            if (!m) continue;
            var sid = m[1].trim();
            var expMs = 0;
            var em = sc.match(/(?:^|;\s*)expires=([^;]+)/i);
            if (em) {
                var t = Date.parse(em[1].trim());
                if (!isNaN(t)) expMs = t;
            }
            return { sid: sid, expiresAt: expMs };
        }
        return null;
    }

    function bdApplyRenewal(headers, st, allowNewSid) {
        var sc = bdParseSetCookieSid(headers);
        if (!sc || !sc.sid) return false;
        var changed = false;
        if (allowNewSid && sc.sid !== st.sid) {
            st.sid = sc.sid;
            changed = true;
        }
        if (sc.expiresAt && sc.expiresAt !== st.expiresAt && (allowNewSid || sc.sid === st.sid)) {
            st.expiresAt = sc.expiresAt;
            st.lastRefreshAt = Date.now();
            changed = true;
        }
        return changed;
    }

    function bdQuery(params) {
        var arr = [];
        for (var k in params) {
            if (Object.prototype.hasOwnProperty.call(params, k) && params[k] !== undefined && params[k] !== null) {
                arr.push(encodeURIComponent(k) + "=" + encodeURIComponent(String(params[k])));
            }
        }
        return arr.length ? "?" + arr.join("&") : "";
    }

    function bdFetchJson(path, params, st, allowNewSid) {
        var base = { app_id: BD_APP_ID, kdt_id: BD_KDT_ID };
        if (params) {
            for (var k in params) {
                if (Object.prototype.hasOwnProperty.call(params, k)) base[k] = params[k];
            }
        }
        var headers = {
            "Content-Type": "application/json",
            "Accept": "application/json, text/plain, */*",
            "User-Agent": BD_UA,
            "Referer": BD_REFERER,
            "Extra-Data": JSON.stringify({
                is_weapp: 1,
                sid: st.sid || "",
                version: "2.251.7.101",
                client: "weapp",
                bizEnv: "wsc"
            }),
            "Cookie": "KDTWEAPPSESSIONID=" + (st.sid || "") + "; _kdt_id_=" + BD_KDT_ID
        };
        var req = { url: BD_H5 + path + bdQuery(base), method: "GET", headers: headers };
        var timer = null;
        var timeoutP = new Promise(function (resolve) {
            timer = setTimeout(function () { resolve(null); }, 15000);
        });
        var fetchP = $task.fetch(req).then(function (r) {
            var j = null;
            try { j = JSON.parse((r && r.body) || ""); } catch (e) {}
            return { statusCode: r ? r.statusCode : 0, headers: r ? r.headers : null, json: j };
        }, function () { return null; });
        return Promise.race([fetchP, timeoutP]).then(function (out) {
            if (timer) clearTimeout(timer);
            if (out && out.headers) bdApplyRenewal(out.headers, st, !!allowNewSid);
            return out;
        });
    }

    function bdSleep(ms) {
        return new Promise(function (resolve) { setTimeout(resolve, ms); });
    }

    function bdCheckSession(st) {
        return bdFetchJson("/wscaccount/api/authorize/data.json", {
            appId: BD_APP_ID,
            kdtId: BD_KDT_ID,
            secure: "1"
        }, st, false).then(function (res) {
            if (!res || !res.json) return { netFail: true, hasLogin: false };
            var ui = res.json.data && res.json.data.userInfo;
            var ok = !!(ui && ui.hasLogin === true);
            if (ok) {
                bdApplyRenewal(res.headers, st, true);
                if (ui.nickname) st.nickname = String(ui.nickname);
            }
            return { netFail: false, hasLogin: ok };
        });
    }

    function bdPrizeText(prize) {
        if (!Array.isArray(prize) || !prize.length) return "奖励";
        var out = [];
        for (var i = 0; i < prize.length; i++) {
            var p = prize[i] || {};
            var d = p.desc;
            var s = "";
            if (d && typeof d === "object") {
                if (p.type === "bonus") {
                    s = (d.left || "") + (d.right || "");
                } else {
                    s = (d.left || "") + (d.middle !== undefined && d.middle !== null ? String(d.middle) : "") + (d.right || "");
                }
            } else if (typeof d === "string") {
                s = d;
            }
            if (!s && p.descText) s = String(p.descText);
            if (s) out.push(s);
        }
        return out.length ? out.join("、") : "奖励";
    }

    function bdIsGranted(r) {
        if (!r) return false;
        return r.fetched === true || (!!r.receivedMark && r.receivedMark !== "0") || r.fetched === 1 || r.fetched === "1";
    }

    function bdFormatDay(ts) {
        if (!ts) return "";
        try {
            return new Date(ts + 8 * 3600 * 1000).toISOString().slice(0, 10);
        } catch (e) { return ""; }
    }

    function bdRewardLines(before, after) {
        var lines = [];
        var bList = (before && before.rewards) || [];
        var aList = (after && after.rewards) || [];
        var days = (after && typeof after.continuesDay === "number") ? after.continuesDay : 0;
        if (!aList.length) {
            lines.push("连签天数奖励：未配置档位");
            return lines;
        }
        for (var i = 0; i < aList.length; i++) {
            var r = aList[i] || {};
            var dur = Number(r.duration) || 0;
            var pt = bdPrizeText(r.prize);
            var bR = null;
            for (var j = 0; j < bList.length; j++) {
                if (String(bList[j].duration) === String(r.duration)) { bR = bList[j]; break; }
            }
            var grantedNow = bdIsGranted(r);
            var grantedBefore = bdIsGranted(bR);
            var tag = "连签" + dur + "天档";
            if (r.sendFailInfo) {
                lines.push("连签奖励[" + tag + "]：发放失败 ⚠️ " + r.sendFailInfo + "（" + pt + "）");
            } else if (grantedNow && !grantedBefore) {
                lines.push("连签奖励[" + tag + "]：本次已自动领取到账 ✅ " + pt);
            } else if (grantedNow) {
                lines.push("连签奖励[" + tag + "]：已领取 ✅ " + pt);
            } else if (days >= dur && dur > 0) {
                lines.push("连签奖励[" + tag + "]：已达连签天数，待系统发放确认（" + pt + "）");
            } else {
                lines.push("连签奖励[" + tag + "]：进度 " + days + "/" + dur + " 天，满 " + dur + " 天自动发 " + pt);
            }
        }
        return lines;
    }

    function bdValidSid(v) {
        var s = String(v === undefined || v === null ? "" : v).replace(/^\s+|\s+$/g, "");
        if (s.length < 10) return "";
        var low = s.toLowerCase();
        if (low === "null" || low === "undefined") return "";
        return s;
    }

    function bdIsOurShop(url, headers) {
        try {
            var u = String(url || "");
            var hostMatch = u.match(/^https?:\/\/([^\/:?#]+)/i);
            var host = hostMatch ? hostMatch[1].toLowerCase() : "";
            var q = {};
            var qs = u.split("?")[1] || "";
            qs.split("&").forEach(function (kv) {
                if (!kv) return;
                var i = kv.indexOf("=");
                var k = i >= 0 ? kv.slice(0, i) : kv;
                var v = i >= 0 ? kv.slice(i + 1) : "";
                var dk = k, dv = v;
                try { dk = decodeURIComponent(k); dv = decodeURIComponent(v); } catch (e) {}
                q[dk] = dv;
            });
            var ref = String(bdHeader(headers, "Referer") || "");
            var mRef = ref.match(/servicewechat\.com\/([^\/]+)\//i);
            var refApp = mRef ? mRef[1] : "";
            if (refApp && refApp !== BD_APP_ID) return false;

            var kdtQ = String(q.kdt_id || q.kdtId || q.KDT_ID || "");
            var appQ = String(q.app_id || q.appId || q.APP_ID || "");
            if (kdtQ && kdtQ !== BD_KDT_ID && appQ !== BD_APP_ID) return false;
            if (appQ && appQ !== BD_APP_ID && kdtQ !== BD_KDT_ID) return false;

            if (host.indexOf("shop19400645.") === 0) return true;
            if (refApp === BD_APP_ID || kdtQ === BD_KDT_ID || appQ === BD_APP_ID) return true;

            var ck = String(bdHeader(headers, "cookie") || "");
            var mK = ck.match(/(?:^|;\s*)_kdt_id_=(\d+)/);
            if (mK && mK[1] === BD_KDT_ID) return true;
            return false;
        } catch (e) {
            console.log(BD_TITLE + " | 店铺归属判断异常，已忽略本次捕获");
            return false;
        }
    }

    function bdCapture() {
        try {
            var reqH = ($request && $request.headers) || {};
            var url = String(($request && $request.url) || "");
            var shortPath = url.split("?")[0].replace(/^https?:\/\/[^\/]+/i, "");
            if (!bdIsOurShop(url, reqH)) {
                console.log(BD_TITLE + " | 捕获忽略：非白帝店铺归属 " + shortPath);
                bdDone({});
                return;
            }
            var sid = "";
            var rawExtra = bdHeader(reqH, "extra-data");
            if (rawExtra) {
                try {
                    var ed = typeof rawExtra === "string" ? JSON.parse(rawExtra) : rawExtra;
                    if (ed && ed.sid !== undefined && ed.sid !== null) sid = bdValidSid(ed.sid);
                } catch (e) {
                    console.log(BD_TITLE + " | Extra-Data 解析失败，回退 Cookie 读取");
                }
            }
            if (!sid) {
                var ck = bdHeader(reqH, "cookie");
                if (ck) {
                    var m = String(ck).match(/(?:^|;\s*)KDTWEAPPSESSIONID=([^;]+)/i);
                    if (m) sid = bdValidSid(m[1]);
                }
            }
            if (!sid) {
                console.log(BD_TITLE + " | 命中规则但未提取到有效 sid（" + shortPath + "），已透传");
                bdDone({});
                return;
            }

            var st = bdReadState();
            var now = Date.now();
            var hadOld = !!bdValidSid(st.sid);
            var oldSid = st.sid || "";

            if (!hadOld) {
                st.sid = sid;
                st.capturedAt = now;
                st.expiresAt = 0;
                st.lastCaptureNotifyAt = now;
                bdWriteState(st);
                console.log(BD_TITLE + " | 首次捕获 sid 成功（尾号 " + sid.slice(-4) + "），已保存");
                bdNotify("✅ CK 获取成功", "已保存登录凭证\n每日定时签到会自动执行，CK 随每次运行自动续期");
            } else if (oldSid !== sid) {
                st.sid = sid;
                st.capturedAt = now;
                st.expiresAt = 0;
                if (now - (st.lastCaptureNotifyAt || 0) > 30000) {
                    st.lastCaptureNotifyAt = now;
                    bdWriteState(st);
                    console.log(BD_TITLE + " | 捕获到新 sid（尾号 " + sid.slice(-4) + "），已替换并通知");
                    bdNotify("🔄 CK 已自动更新", "检测到新的登录凭证，已自动替换本地 CK");
                } else {
                    bdWriteState(st);
                    console.log(BD_TITLE + " | 30 秒内连续轮换 sid，最新 sid 已静默保存");
                }
            } else {
                if (now - (st.lastCaptureNotifyAt || 0) > 60000) {
                    var latest = bdReadState();
                    if (now - (latest.lastCaptureNotifyAt || 0) > 60000) {
                        st.lastCaptureNotifyAt = now;
                        bdWriteState(st);
                        console.log(BD_TITLE + " | 确认本地 sid 一致有效，已发送已就绪确认");
                        bdNotify("✅ CK 已就绪", "本地已保存相同登录凭证，无需重复抓取\n直接运行签到任务即可，CK 每日自动续期");
                    } else {
                        console.log(BD_TITLE + " | 并发确认去重，本次静默透传");
                    }
                } else {
                    console.log(BD_TITLE + " | 相同 sid 60 秒冷却内，静默透传");
                }
            }
        } catch (e) {
            console.log(BD_TITLE + " | 捕获异常: " + e);
        }
        bdDone({});
    }

    async function bdRun() {
        var st = bdReadState();
        if (!st.sid) {
            bdNotify("🚫 未获取 CK", "请确认重写与 MitM 已生效，然后打开「白帝订奶官方商城」小程序进入首页或签到页一次，即可自动抓取 CK");
            return;
        }
        var sess = await bdCheckSession(st);
        if (sess.netFail) {
            bdWriteState(st);
            bdNotify("⚠️ 网络异常", "登录状态查询超时或失败，请稍后手动运行一次或等下次定时执行");
            return;
        }
        if (!sess.hasLogin) {
            bdWriteState(st);
            bdNotify("🚫 CK 已失效", "打开「白帝订奶官方商城」小程序进入首页或签到页一次即可自动恢复\n（QX 无法自行获取 wx.login code，平时 CK 会随每日任务自动续期 30 天）");
            return;
        }

        var infoRes = await bdFetchJson("/wscump/checkin/check-in-info.json", {}, st, true);
        var checkinId = (infoRes && infoRes.json && infoRes.json.data && (infoRes.json.data.checkInId || infoRes.json.data.checkinId)) || st.checkinId || BD_DEFAULT_CID;
        st.checkinId = String(checkinId);

        var bRes = await bdFetchJson("/wscump/checkin/get_activity_by_yzuid_v2.json", { checkinId: checkinId }, st, true);
        if (!bRes || !bRes.json) {
            bdWriteState(st);
            bdNotify("⚠️ 状态查询失败", "签到活动查询网络异常，请稍后重试");
            return;
        }
        if (bRes.json.code !== 0 || !bRes.json.data) {
            bdWriteState(st);
            var bCode = bRes.json.code;
            var bMsg = bRes.json.msg || "";
            if (bCode === 1000000002 || /userId|登录|授权/.test(String(bMsg))) {
                bdNotify("🚫 登录状态异常", "查询签到返回 " + (bMsg || bCode) + "\n请重新进入小程序签到页一次以刷新 CK");
            } else {
                bdNotify("❌ 状态查询失败", (bMsg || ("code=" + bCode)));
            }
            return;
        }

        var before = bRes.json.data;
        if (before.isOpen === false) {
            bdWriteState(st);
            bdNotify("ℹ️ 签到活动未开放", "当前店铺签到活动已关闭或未开始");
            return;
        }

        var already = !!before.isCheckin;
        var signedNow = false;
        var failText = "";
        var gains = [];

        if (!already) {
            await bdSleep(600);
            var cRes = await bdFetchJson("/wscump/checkin/checkinV2.json", {
                checkinId: checkinId,
                kdt_id: BD_KDT_ID,
                utcOffsetMinutes: -480
            }, st, true);
            if (!cRes || !cRes.json) {
                failText = "签到请求网络异常，未确认结果";
            } else {
                var cj = cRes.json;
                var cd = cj.data || {};
                var cmsg = String(cj.msg || cd.desc || "");
                if (cj.code === 0 && cd.success === true) {
                    signedNow = true;
                    var list = Array.isArray(cd.list) ? cd.list : [];
                    for (var i = 0; i < list.length; i++) {
                        var it = list[i] || {};
                        var infos = it.infos || {};
                        var t = infos.title || infos.copyWriting || "";
                        if (t && it.isSuccess !== false) {
                            if (it.times && Number(it.times) > 1) t += "×" + it.times;
                            gains.push(String(t));
                        }
                    }
                } else if (cj.code === 1000030071 || /已签|已经签|签到过|重复/.test(cmsg)) {
                    already = true;
                } else {
                    if (cj.code === 1000000002 || /userId must be/i.test(cmsg)) {
                        var recheck = await bdCheckSession(st);
                        if (!recheck.netFail && !recheck.hasLogin) {
                            bdWriteState(st);
                            bdNotify("🚫 CK 已失效", "签到时服务端判定未登录，请重新打开小程序签到页一次自动恢复");
                            return;
                        }
                        failText = /未授权|未注册|绑定手机|手机号/.test(cmsg) ? cmsg : "未注册会员或未授权手机号（请在小程序内授权一次）";
                    } else {
                        failText = cmsg || ("签到返回异常 code=" + cj.code + (cd.desc ? " " + cd.desc : ""));
                    }
                }
            }
        }

        await bdSleep(800);
        var aRes = await bdFetchJson("/wscump/checkin/get_activity_by_yzuid_v2.json", { checkinId: checkinId }, st, true);
        var after = (aRes && aRes.json && aRes.json.code === 0 && aRes.json.data) ? aRes.json.data : null;
        if (!after) after = before;

        bdWriteState(st);

        var days = (typeof after.continuesDay === "number") ? after.continuesDay : null;
        var sub = "";
        if (signedNow) sub = "✅ 签到成功" + (days !== null ? " · 连签 " + days + " 天" : "");
        else if (already) sub = "✨ 今日已签到" + (days !== null ? " · 连签 " + days + " 天" : "");
        else sub = "❌ 签到失败";

        var lines = [];
        lines.push("账号：" + (st.nickname || "有赞会员"));
        if (failText) lines.push("签到结果：" + failText);
        else if (signedNow) lines.push("签到奖励：" + (gains.length ? gains.join("、") : "已发放"));
        else lines.push("签到奖励：今日已领取");

        var rLines = bdRewardLines(before, after);
        for (var k = 0; k < rLines.length; k++) lines.push(rLines[k]);

        if (st.expiresAt) lines.push("CK 续期：已自动刷新，有效期至 " + bdFormatDay(st.expiresAt));
        else lines.push("CK 状态：有效（已自动续期保持）");

        bdNotify(sub, lines.join("\n"));
    }

    if (typeof $request !== "undefined" && $request && $request.url) {
        bdCapture();
    } else {
        var bdStartAt = Date.now();
        console.log(BD_TITLE + " 开始执行签到任务");
        Promise.resolve().then(bdRun).then(function () {
            console.log(BD_TITLE + " 任务结束，耗时 " + (Date.now() - bdStartAt) + " ms");
            bdDone();
        }, function (err) {
            bdNotify("❌ 脚本异常", String((err && err.message) || err).slice(0, 200));
            bdDone();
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
