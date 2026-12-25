/*
 * Egern adapter for T3打车 签到与福气任务.
 * Original logic: ZenmoFeiShi/Qx t3.js
 * The Qx globals below are scoped compatibility shims backed by Egern ctx.
 */

const MODULE_ID = "t3cx";
const MODULE_NAME = "T3打车 签到与福气任务";
const PREFIX = "T3";
const LAST_RESULT_KEY = "t3cx.legacy.last_result";
const LAST_SUCCESS_KEY = `${MODULE_ID}.last_success`;
const AUTH_CAPTURED_KEY = `${MODULE_ID}.auth_captured`;
const AUTH_UPDATED_AT_KEY = `${MODULE_ID}.auth_updated_at`;
const DAILY_PLAN_KEY = `${MODULE_ID}.daily_plan`;
const CAPTURE_NOTICE_KEY = `${MODULE_ID}.capture_notice_state`;
const SYNC_STATUS_KEY = `${MODULE_ID}.sync_status`;
const LAST_SYNCED_SIG_KEY = `${MODULE_ID}.last_synced_sig`;
const VIRTUAL_STATUS_URL = "https://passenger.t3go.cn/__egern/status";
const VIRTUAL_CHECKIN_URL = "https://passenger.t3go.cn/__egern/checkin";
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
    //2026/12/22
    /*
    @Name：T3打车签到与福气任务（自动获取CK/自动签到/自动领取与完成任务/自动刷新CK）
    @Author：TG@ZenMoFiShi
    @Version：1.0.0
    [rewrite_local]
    ^https:\/\/passenger\.t3go\.cn\/ url script-request-body https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/t3.js?v=1.0.0
    ^https:\/\/passenger\.t3go\.cn\/cua-user-api-c\/api\/passenger\/v1\/wpn\/checkLogin url script-response-body https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/t3.js?v=1.0.0

    [task_local]
    18 9 * * * https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/t3.js?v=1.0.0, tag=T3打车签到与福气任务, require-devices=18784FD7C73A, enabled=true

    [MITM]
    hostname = passenger.t3go.cn
    */

    const T3_NAME = "T3打车";
    const T3_STATE_KEY = "t3_qx_state_v1";
    const T3_HOST = "https://passenger.t3go.cn";
    const T3_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x1800512d) NetType/WIFI Language/zh_CN miniProgram/wxe241a1d8464bc578";
    const T3_DEFAULT_CITY = "110101";
    const T3_DEFAULT_LAT = 39.9042;
    const T3_DEFAULT_LNG = 116.4074;
    const T3_GRAY_VERSION = "P_i_2.0.4";
    const T3_AUTH_CODES = [4012, 4018, 4019, 4020, 4021, 4117];
    const T3_AUTO_EVENTS = { SHARE_SOMETHING: 1, INTEREST_T3_WE_CHAT_ACCOUNT: 1, APP_OPEN_PUSH: 1, BROWSE_PAGE: 1 };
    const T3_SUB_NAMES = {
        COMPLETE_FIRST_ORDER: "完成首单",
        FIRST_INPUT_START_POINT: "首次输入出发地",
        FIRST_INPUT_END_POINT: "首次输入目的地",
        FIRST_CALL: "首次呼叫",
        PAYMENT_ORDER: "支付订单",
        COMMON_ADDRESS: "添加常用地址",
        MEMBER_SHOPPING_MALL: "福利商城购物",
        EVALUATE_DRIVER: "评价司机"
    };

    function t3Header(headers, name) {
        const keys = Object.keys(headers || {});
        for (let i = 0; i < keys.length; i++) {
            if (keys[i].toLowerCase() === String(name).toLowerCase()) return String(headers[keys[i]] || "");
        }
        return "";
    }

    function t3Log(text) {
        console.log("[T3打车] " + text);
    }

    function t3Error(err) {
        return (err && (err.message || err.error)) || String(err || "未知错误");
    }

    function t3Sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    function t3Today() {
        return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
    }

    function t3Load() {
        try { return JSON.parse($prefs.valueForKey(T3_STATE_KEY) || "{}") || {}; } catch (e) { return {}; }
    }

    function t3Save(st) {
        $prefs.setValueForKey(JSON.stringify(st), T3_STATE_KEY);
    }

    function t3Defaults(st) {
        if (!/^\d{6}$/.test(String(st.cityCode || ""))) st.cityCode = T3_DEFAULT_CITY;
        let lat = Number(st.lat);
        let lng = Number(st.lng);
        if (!isFinite(lat) || lat <= 3 || lat >= 54) st.lat = T3_DEFAULT_LAT;
        if (!isFinite(lng) || lng <= 73 || lng >= 136) st.lng = T3_DEFAULT_LNG;
        if (!st.grayVersion) st.grayVersion = T3_GRAY_VERSION;
        return st;
    }

    function t3IsAuthError(json) {
        if (!json) return false;
        const code = Number(json.code !== undefined ? json.code : json.errCode);
        const errCode = Number(json.errCode);
        if (T3_AUTH_CODES.indexOf(code) >= 0 || T3_AUTH_CODES.indexOf(errCode) >= 0) return true;
        const msg = String(json.msg || json.message || "");
        if (json.success === false && code === 500 && /(登录|过期|token)/i.test(msg)) return true;
        return false;
    }

    function t3IsOk(json) {
        if (!json) return false;
        if (json.success === false) return false;
        if (json.success === true) return true;
        return Number(json.code) === 200;
    }

    function t3Notify(subtitle, message) {
        $notify(T3_NAME, subtitle, message || "");
    }

    function t3ScanLocation(obj, out, depth) {
        if (!obj || typeof obj !== "object" || depth > 3) return;
        const keys = Object.keys(obj);
        for (let i = 0; i < keys.length; i++) {
            const k = keys[i];
            const v = obj[k];
            if (v && typeof v === "object") {
                t3ScanLocation(v, out, depth + 1);
                continue;
            }
            const lk = k.toLowerCase();
            if (out.cityCode === undefined && (lk === "citycode" || lk === "areacode" || lk === "adcode") && /^\d{6}$/.test(String(v))) out.cityCode = String(v);
            if (out.lat === undefined && (lk === "lat" || lk === "latitude")) {
                const n = Number(v);
                if (isFinite(n) && n > 3 && n < 54) out.lat = n;
            }
            if (out.lng === undefined && (lk === "lng" || lk === "longitude")) {
                const n = Number(v);
                if (isFinite(n) && n > 73 && n < 136) out.lng = n;
            }
        }
    }

    function t3ApplyToken(st, token, source) {
        token = String(token || "").trim();
        if (!token || token.length < 8 || token.length > 500 || !/^[A-Za-z0-9._~+/=%:-]+$/.test(token)) return false;
        if (st.token === token) return false;
        const first = !st.token;
        st.token = token;
        st.updatedAt = Date.now();
        t3Save(st);
        t3Log("CK 已" + (first ? "获取" : "更新") + "（" + source + "）");
        try {
            if (first) t3Notify("CK 获取成功", "登录凭证已自动保存，将每日签到并完成福气任务");
            else t3Notify("CK 已更新", "登录凭证已自动更新");
        } catch (e) {}
        return true;
    }

    function t3CaptureRequest(req) {
        const headers = (req && req.headers) || {};
        const st = t3Defaults(t3Load());
        let changed = false;
        let token = t3Header(headers, "token").trim();
        if (!token && req && req.url) {
            const m = String(req.url).match(/[?&](?:miniToken|token)=([^&#]+)/);
            if (m) token = decodeURIComponent(m[1]);
        }
        if (token) {
            if (t3ApplyToken(st, token, "请求头")) changed = true;
        }
        const gray = t3Header(headers, "grayversion").trim();
        if (gray && st.grayVersion !== gray) { st.grayVersion = gray; changed = true; }
        if (changed) t3Save(st);
    }

    function t3CaptureBody(req) {
        if (!req || !req.body) return;
        let data = null;
        const raw = String(req.body);
        try { data = JSON.parse(raw); } catch (e) {
            if (raw.indexOf("=") > 0) {
                data = {};
                raw.split("&").forEach(pair => {
                    const idx = pair.indexOf("=");
                    if (idx > 0) {
                        const k = decodeURIComponent(pair.slice(0, idx));
                        const v = decodeURIComponent(pair.slice(idx + 1));
                        data[k] = v;
                    }
                });
            }
        }
        if (!data || typeof data !== "object") return;
        const found = {};
        const top = {};
        Object.keys(data).forEach(k => {
            const lk = k.toLowerCase();
            if (lk === "citycode" || lk === "areacode" || lk === "adcode") top.cityCode = String(data[k]);
            if (lk === "lat" || lk === "latitude") { const n = Number(data[k]); if (isFinite(n)) top.lat = n; }
            if (lk === "lng" || lk === "longitude") { const n = Number(data[k]); if (isFinite(n)) top.lng = n; }
        });
        t3ScanLocation(top, found, 0);
        if (found.cityCode === undefined || found.lat === undefined || found.lng === undefined) {
            const all = {};
            t3ScanLocation(data, all, 0);
            if (found.cityCode === undefined && all.cityCode !== undefined) found.cityCode = all.cityCode;
            if (found.lat === undefined && all.lat !== undefined) found.lat = all.lat;
            if (found.lng === undefined && all.lng !== undefined) found.lng = all.lng;
        }
        const st = t3Defaults(t3Load());
        let changed = false;
        if (found.cityCode && /^\d{6}$/.test(found.cityCode) && st.cityCode !== found.cityCode) { st.cityCode = found.cityCode; changed = true; }
        if (found.lat !== undefined && isFinite(found.lat) && found.lat > 3 && found.lat < 54 && Number(st.lat) !== found.lat) { st.lat = found.lat; changed = true; }
        if (found.lng !== undefined && isFinite(found.lng) && found.lng > 73 && found.lng < 136 && Number(st.lng) !== found.lng) { st.lng = found.lng; changed = true; }
        if (changed) t3Save(st);
    }

    function t3CaptureResponse(resp) {
        const url = String((resp && resp.url) || "");
        if (!/wpn\/checkLogin/.test(url)) return;
        let j = null;
        try { j = JSON.parse(resp.body || ""); } catch (e) { return; }
        if (!j || j.success !== true) return;
        const d = j.data || {};
        const st = t3Defaults(t3Load());
        const token = d.token || d.accessToken || (d.data && d.data.token) || "";
        const rt = d.refreshToken || d.refresh_token || (d.data && d.data.refreshToken) || "";
        let changed = false;
        if (token) { if (t3ApplyToken(st, token, "登录响应")) changed = true; }
        if (rt && st.refreshToken !== rt) { st.refreshToken = rt; changed = true; }
        if (d.uuid && st.uuid !== d.uuid) { st.uuid = d.uuid; changed = true; }
        if (d.mobile && st.mobile !== d.mobile) { st.mobile = d.mobile; changed = true; }
        if (changed) t3Save(st);
    }

    function t3Http(method, url, body, headers) {
        const opt = { url: url, method: method, headers: headers || {} };
        if (body !== undefined && body !== null && method !== "GET") opt.body = typeof body === "string" ? body : JSON.stringify(body);
        return $task.fetch(opt).then(resp => {
            const status = Number((resp && resp.statusCode) || 0);
            const text = (resp && resp.body) || "";
            let json = null;
            try { json = JSON.parse(text); } catch (e) {}
            return { status: status, text: text, json: json };
        });
    }

    async function t3Api(prefix, path, body, opt) {
        opt = opt || {};
        const st = t3Defaults(t3Load());
        const token = opt.token !== undefined ? opt.token : st.token;
        const headers = {
            "Content-Type": "application/json;charset=UTF-8",
            "Accept": "application/json, text/plain, */*",
            "Origin": "https://static.t3go.cn",
            "Referer": "https://static.t3go.cn/t3-member/",
            "User-Agent": T3_UA,
            "grayVersion": st.grayVersion || T3_GRAY_VERSION
        };
        if (token) headers.token = token;
        if (opt.riskDeviceToken) headers.riskDeviceToken = opt.riskDeviceToken;
        if (opt.headers) Object.keys(opt.headers).forEach(k => { headers[k] = opt.headers[k]; });
        let r;
        try {
            r = await t3Http("POST", T3_HOST + prefix + path, body || {}, headers);
        } catch (e) {
            const err = new Error("网络请求失败：" + t3Error(e));
            err.t3Network = true;
            throw err;
        }
        if (!r.json) throw new Error("HTTP " + r.status + " 非 JSON 响应");
        const json = r.json;
        t3Log(path + " -> " + (json.code !== undefined ? json.code : r.status) + (json.msg ? " " + json.msg : ""));
        if (t3IsAuthError(json)) {
            const err = new Error(json.msg || json.message || "登录凭证已失效");
            err.t3NeedLogin = true;
            throw err;
        }
        return json;
    }

    async function t3GetRiskToken() {
        try {
            const r = await t3Http("GET", "https://dingxiang.t3go.cn:8663/udid/c1", null, { "Param": "j10086", "User-Agent": T3_UA });
            const j = r.json || {};
            const d = j.data !== undefined ? j.data : (j.result !== undefined ? j.result : j.token);
            if (typeof d === "string" && d) return d;
            if (d && typeof d === "object" && d.token) return String(d.token);
        } catch (e) {}
        return "";
    }

    async function t3GetAccount() {
        let data = null;
        try {
            const j = await t3Api("/member-app-api", "/api/integral/detail/queryAccount", { source: "1" });
            if (t3IsOk(j)) data = j.data || {};
        } catch (e) {
            if (e.t3NeedLogin) throw e;
        }
        if (!data || data.totalAccount === undefined) {
            try {
                const j2 = await t3Api("/member-app-api", "/api/integral/detail/available", {});
                if (t3IsOk(j2)) data = j2.data || data || {};
            } catch (e) {
                if (e.t3NeedLogin) throw e;
            }
        }
        return data || {};
    }

    function t3CountSignDays(infos, today) {
        let n = 0;
        (infos || []).forEach(item => {
            if (!item) return;
            if (item.isSure) n++;
            else if (String(item.signDate || "") < today) n = 0;
        });
        return n;
    }

    async function t3DoSign(st) {
        const today = t3Today();
        let signed = false;
        let days = 0;
        let pageData = null;
        try {
            const j = await t3Api("/member-app-api", "/api/v1/sign/pageData", {});
            if (t3IsOk(j)) {
                const d = j.data || {};
                pageData = d;
                const infos = Array.isArray(d.signInfos) ? d.signInfos : [];
                const todayItem = infos.filter(x => x && x.signDate === today)[0];
                signed = !!(todayItem && todayItem.isSure) || infos.some(x => x && x.signDate === today && x.isSure);
                days = t3CountSignDays(infos, today);
            }
        } catch (e) {
            if (e.t3NeedLogin) throw e;
        }
        if (signed) return { signed: true, already: true, days: days };
        const risk = await t3GetRiskToken();
        let j;
        try {
            j = await t3Api("/member-app-api", "/api/v1/sign/signIn", {
                cityCode: st.cityCode,
                lat: Number(st.lat),
                lng: Number(st.lng),
                source: "4"
            }, { riskDeviceToken: risk });
        } catch (e) {
            if (e.t3NeedLogin) throw e;
            return { signed: false, error: t3Error(e) };
        }
        const code = Number(j.code);
        if (code === 31000) return { signed: true, already: true, days: days, msg: j.msg || "请勿重复签到" };
        if (code === 31001) return { signed: false, ended: true, error: j.msg || "活动已结束" };
        if (t3IsOk(j)) {
            let arr = Array.isArray(j.data) ? j.data : (j.data ? [j.data] : []);
            const main = arr.filter(x => Number(x.isSureCounter) === 0)[0] || arr[0] || {};
            const extra = arr.filter(x => Number(x.isSureCounter) === 1)[0] || {};
            let reward = Number(main.rewardNum || 0);
            let coupon = 0;
            if (extra && extra.rewardNum) {
                if (String(extra.rewardTypeCode || "") === "coupon") coupon = Number(extra.rewardNum || 0);
                else reward += Number(extra.rewardNum || 0);
            }
            const newDays = Number(main.signDays || main.counterDay || main.continuousDays || days || 0);
            return { signed: true, already: false, reward: reward, coupon: coupon, days: newDays, date: main.signDate || today };
        }
        return { signed: false, error: j.msg || ("签到失败(" + code + ")") };
    }

    async function t3VisitReport() {
        try {
            const q = await t3Api("/member-app-api", "/api/v1/sign/queryTodayVisit", { bizType: "1" });
            const cnt = Number(q && q.data && (q.data.data !== undefined ? q.data.data : q.data)) || 0;
            if (!cnt) await t3Api("/member-app-api", "/api/v1/sign/addVisit", { bizType: "1" });
        } catch (e) {
            if (e.t3NeedLogin) throw e;
        }
    }

    async function t3ReceivePending(st, account) {
        const list = [];
        if (account && Array.isArray(account.receives)) account.receives.forEach(x => list.push(x));
        let count = 0;
        let amount = 0;
        let needAll = false;
        for (let i = 0; i < list.length; i++) {
            const item = list[i];
            if (!item || item.isReceived || item.isExpired) continue;
            const amt = Number(item.receiveAmount || item.amount || 0);
            if (!(amt > 0)) continue;
            const jid = item.journeyId || item.orderId || item.id || "";
            if (!jid) { needAll = true; continue; }
            try {
                const j = await t3Api("/member-app-api", "/api/integral/detail/receiveScore", { journeyId: jid });
                if (t3IsOk(j)) { count++; amount += amt; }
            } catch (e) {
                if (e.t3NeedLogin) throw e;
            }
        }
        if (needAll) {
            try {
                const j = await t3Api("/member-app-api", "/api/integral/detail/receiveAllScore", {});
                if (t3IsOk(j)) count++;
            } catch (e) {
                if (e.t3NeedLogin) throw e;
            }
        }
        return { count: count, amount: amount };
    }

    function t3ExtractTasks(j) {
        const d = j && j.data;
        if (Array.isArray(d)) return d;
        if (d && Array.isArray(d.list)) return d.list;
        if (d && Array.isArray(d.taskList)) return d.taskList;
        if (j && Array.isArray(j.list)) return j.list;
        return [];
    }

    async function t3Receive(st, taskUuid, receiveType, rewardRecordUuid) {
        const body = { receiveType: receiveType, taskUuid: taskUuid, cityCode: st.cityCode };
        if (receiveType === "REWARD") body.rewardRecordUuid = rewardRecordUuid || "";
        let j;
        try {
            j = await t3Api("/member-app-api", "/api/taskCenter/receive", body);
        } catch (e) {
            if (e.t3NeedLogin) throw e;
            return { ok: false, msg: t3Error(e) };
        }
        const d = (j && j.data) || {};
        const ok = Number(j.code) === 200 && d.receiveStatus === "SUCCESS";
        return { ok: ok, msg: d.tips || j.msg || "", json: j };
    }

    async function t3RunTasks(st, cfgData) {
        const stats = { claimed: 0, completed: 0, rewards: 0, rewardAmount: 0, manual: [], failed: 0 };
        const tc = cfgData.taskCfg || {};
        let taskUuidList = [];
        if (Array.isArray(tc.taskList)) {
            tc.taskList.forEach(x => {
                if (!x) return;
                if (typeof x === "string" && x) taskUuidList.push(x);
                else if (typeof x === "object") {
                    const u = x.taskUuid || x.uuid || x.taskId || "";
                    if (u) taskUuidList.push(u);
                }
            });
        }
        if (!taskUuidList.length) return stats;
        const triedComplete = {};
        const triedReward = {};
        for (let round = 0; round < 4; round++) {
            let j;
            try {
                j = await t3Api("/member-app-api", "/api/taskCenter/findTaskOrAcquiredListForTb", {
                    taskUuidList: taskUuidList,
                    cityCode: st.cityCode,
                    taskType: "1",
                    sourceType: "H5"
                });
            } catch (e) {
                if (e.t3NeedLogin) throw e;
                break;
            }
            if (!t3IsOk(j)) break;
            const tasks = t3ExtractTasks(j);
            if (!tasks.length) break;
            let acted = false;
            for (let ti = 0; ti < tasks.length; ti++) {
                const task = tasks[ti];
                if (!task) continue;
                const status = Number(task.buttonStatus);
                const taskUuid = task.taskUuid || "";
                if (!taskUuid) continue;
                const subs = Array.isArray(task.subTaskList) ? task.subTaskList : [];
                if (status === 0) {
                    const r = await t3Receive(st, taskUuid, "TASK_PACKAGE", "");
                    if (r.ok) { stats.claimed++; acted = true; }
                    else stats.failed++;
                    continue;
                }
                if (status === 1) {
                    let handled = false;
                    const list = subs.length ? subs : [task];
                    for (let si = 0; si < list.length; si++) {
                        const sub = list[si] || {};
                        if (Number(sub.rewardStatus) === 2) continue;
                        const type = sub.taskSubType || task.taskSubType || "";
                        if (!type) continue;
                        const key = taskUuid + ":" + type;
                        if (triedComplete[key]) { handled = true; continue; }
                        if (type === "OPEN_FOOT_PRINT") {
                            triedComplete[key] = 1;
                            try {
                                const r = await t3Api("/member-app-api", "/api/taskCenter/joinTaskEvent", { eventType: "OPEN_FOOT_PRINT" });
                                if (t3IsOk(r)) { stats.completed++; acted = true; }
                                handled = true;
                            } catch (e) { if (e.t3NeedLogin) throw e; }
                        } else if (T3_AUTO_EVENTS[type]) {
                            triedComplete[key] = 1;
                            if (type === "INTEREST_T3_WE_CHAT_ACCOUNT") {
                                try { await t3Api("/passenger-activity-api", "/api/officialAccount/queryByPassengerUuid", {}); } catch (e) { if (e.t3NeedLogin) throw e; }
                            }
                            let body;
                            if (type === "BROWSE_PAGE") body = { eventType: "BROWSE_PAGE", eventTime: Date.now(), taskUuid: taskUuid };
                            else body = { eventType: type };
                            try {
                                const r = await t3Api("/member-app-api", "/api/taskCenter/reportEvent", body);
                                if (t3IsOk(r)) { stats.completed++; acted = true; }
                                handled = true;
                            } catch (e) { if (e.t3NeedLogin) throw e; }
                        } else {
                            const nm = T3_SUB_NAMES[type] || task.taskName || type;
                            if (stats.manual.indexOf(nm) < 0) stats.manual.push(nm);
                            handled = true;
                        }
                    }
                    if (handled) continue;
                    continue;
                }
                if (status === 2) {
                    const list = subs.length ? subs : [task];
                    for (let si = 0; si < list.length; si++) {
                        const sub = list[si] || {};
                        const rrid = sub.rewardRecordUuid || "";
                        if (!rrid) continue;
                        if (Number(sub.rewardStatus) === 2) continue;
                        const key = taskUuid + ":" + rrid;
                        if (triedReward[key]) continue;
                        triedReward[key] = 1;
                        const r = await t3Receive(st, taskUuid, "REWARD", rrid);
                        if (r.ok) {
                            stats.rewards++;
                            const amt = Number(sub.sendQty || sub.rewardNum || 0);
                            if (amt > 0) stats.rewardAmount += amt;
                            acted = true;
                        }
                    }
                    continue;
                }
            }
            if (!acted) break;
            await t3Sleep(1500);
        }
        return stats;
    }

    async function t3GetExchange(st) {
        try {
            const j = await t3Api("/member-app-api", "/api/v1/sm/v3/scoreExchange", {
                cityCode: st.cityCode,
                lat: Number(st.lat),
                lng: Number(st.lng)
            });
            if (t3IsOk(j)) {
                const d = j.data || {};
                let best = d.bestSpu || null;
                if (!best && Array.isArray(d.spuList) && d.spuList.length) best = d.spuList[0];
                return { best: best, raw: d };
            }
        } catch (e) {
            if (e.t3NeedLogin) throw e;
        }
        return { best: null, raw: null };
    }

    function t3CollectSpuCodes(obj, out) {
        if (!obj || typeof obj !== "object") return;
        if (typeof obj.spuCode === "string" && obj.spuCode && out.indexOf(obj.spuCode) < 0) out.push(obj.spuCode);
        const keys = Object.keys(obj);
        for (let i = 0; i < keys.length; i++) t3CollectSpuCodes(obj[keys[i]], out);
    }

    async function t3GetExchangeGoods(st) {
        try {
            const info = await t3Api("/mall-app-api", "/api/v1/page/info", { pageType: "6" }, { token: "" });
            if (!t3IsOk(info)) return [];
            const codes = [];
            t3CollectSpuCodes(info.data || {}, codes);
            if (!codes.length) return [];
            const r = await t3Api("/mall-app-api", "/api/v1/page/resource", { cityCode: st.cityCode, spuCodes: codes });
            if (!t3IsOk(r)) return [];
            const arr = Array.isArray(r.data) ? r.data : (r.data && Array.isArray(r.data.list) ? r.data.list : []);
            const out = [];
            const seen = {};
            for (let i = 0; i < arr.length; i++) {
                const x = arr[i] || {};
                const name = x.skuName || x.spuName || "";
                const cost = Number(x.skuSellIntegral || 0);
                const status = x.skuStatus === undefined ? 1 : Number(x.skuStatus);
                const availRaw = x.availableNum;
                const avail = availRaw === undefined ? 1 : Number(availRaw);
                if (!name || !(cost > 0) || status !== 1 || avail <= 0) continue;
                const key = name + "|" + cost;
                if (seen[key]) continue;
                seen[key] = 1;
                out.push({ name: name, cost: cost, avail: avail });
            }
            out.sort((a, b) => a.cost - b.cost || b.avail - a.avail);
            return out;
        } catch (e) {
            if (e.t3NeedLogin) throw e;
            return [];
        }
    }

    async function t3TryRefresh(st) {
        if (!st.refreshToken) return false;
        const cands = [
            { prefix: "/open-app-api", path: "/api/common/v1/account/refreshToken", useAccessToken: true },
            { prefix: "/cua-user-api-c", path: "/api/passenger/v1/wpn/refreshToken", useAccessToken: false },
            { prefix: "/cua-user-api-c", path: "/api/passenger/v1/wpn/refresh", useAccessToken: false },
            { prefix: "/member-app-api", path: "/api/passenger/v1/wpn/refreshToken", useAccessToken: false }
        ];
        for (let i = 0; i < cands.length; i++) {
            try {
                const r = await t3Http("POST", T3_HOST + cands[i].prefix + cands[i].path, { refreshToken: st.refreshToken }, {
                    "Content-Type": "application/json;charset=UTF-8",
                    "User-Agent": T3_UA,
                    "grayVersion": st.grayVersion || T3_GRAY_VERSION,
                    "token": cands[i].useAccessToken ? st.token : st.refreshToken
                });
                const j = r.json;
                if (!j || j.success === false || t3IsAuthError(j)) continue;
                const d = j.data || {};
                const nt = d.token || d.accessToken || (d.data && d.data.token) || "";
                if (nt) {
                    st.token = nt;
                    if (d.refreshToken) st.refreshToken = d.refreshToken;
                    st.updatedAt = Date.now();
                    t3Save(st);
                    t3Log("CK 已自动续期");
                    return true;
                }
            } catch (e) {}
        }
        return false;
    }

    async function t3Execute() {
        const st = t3Defaults(t3Load());
        if (!st.token) {
            t3Notify("未获取 CK", "请打开 T3 小程序「省钱中心」页一次，QX 会自动捕获登录凭证");
            return;
        }
        let cfg;
        try {
            cfg = await t3Api("/member-app-api", "/api/v1/sm/v3/pageCfg", { areaCode: st.cityCode });
        } catch (e) {
            if (e.t3NeedLogin) {
                const ok = await t3TryRefresh(st);
                if (ok) cfg = await t3Api("/member-app-api", "/api/v1/sm/v3/pageCfg", { areaCode: st.cityCode });
                else throw e;
            } else throw e;
        }
        const cfgOk = t3IsOk(cfg);
        const cfgData = (cfg && cfg.data) || {};
        if (!cfgOk && cfg && cfg.msg) t3Log("配置接口提示：" + cfg.msg);
        const signOn = String(cfgData.signOnOff !== undefined ? cfgData.signOnOff : "1") === "1";
        const taskOn = String(cfgData.taskOnOff !== undefined ? cfgData.taskOnOff : "1") === "1";

        let accountBefore = {};
        try { accountBefore = await t3GetAccount(); } catch (e) { if (e.t3NeedLogin) throw e; }

        let signRes = null;
        if (signOn) {
            try { signRes = await t3DoSign(st); } catch (e) { if (e.t3NeedLogin) throw e; signRes = { signed: false, error: t3Error(e) }; }
        }
        try { await t3VisitReport(); } catch (e) { if (e.t3NeedLogin) throw e; }

        let pending = { count: 0, amount: 0 };
        try {
            const accMid = await t3GetAccount();
            pending = await t3ReceivePending(st, accMid);
        } catch (e) { if (e.t3NeedLogin) throw e; }

        let taskStats = null;
        if (taskOn) {
            try { taskStats = await t3RunTasks(st, cfgData); } catch (e) { if (e.t3NeedLogin) throw e; t3Log("任务异常：" + t3Error(e)); }
        }

        let accountAfter = {};
        try { accountAfter = await t3GetAccount(); } catch (e) { if (e.t3NeedLogin) throw e; }
        const balance = Number(accountAfter.totalAccount !== undefined ? accountAfter.totalAccount : (accountBefore.totalAccount !== undefined ? accountBefore.totalAccount : 0)) || 0;
        const nearExpire = Number(accountAfter.nearExpireScore || 0) || 0;

        let exchange = { best: null };
        try { exchange = await t3GetExchange(st); } catch (e) { if (e.t3NeedLogin) throw e; }
        let goods = [];
        try { goods = await t3GetExchangeGoods(st); } catch (e) { if (e.t3NeedLogin) throw e; }

        const lines = [];
        if (signRes) {
            if (signRes.signed) {
                if (signRes.already) lines.push("签到：今日已签到" + (signRes.days ? "（连续 " + signRes.days + " 天）" : ""));
                else lines.push("签到：成功 +" + (signRes.reward || 0) + " 福气" + (signRes.coupon ? " +" + signRes.coupon + "元券" : "") + (signRes.days ? "（连续 " + signRes.days + " 天）" : ""));
            } else {
                lines.push("签到：" + (signRes.error || "未完成"));
            }
        } else {
            lines.push("签到：未开启");
        }
        if (taskStats) {
            const parts = [];
            if (taskStats.claimed) parts.push("领任务 " + taskStats.claimed + " 个");
            if (taskStats.completed) parts.push("完成 " + taskStats.completed + " 个");
            if (taskStats.rewards) parts.push("领奖 " + taskStats.rewards + " 笔" + (taskStats.rewardAmount ? " +" + taskStats.rewardAmount + " 福气" : ""));
            lines.push("任务：" + (parts.length ? parts.join("，") : "今日无新进展"));
            if (taskStats.manual.length) lines.push("需手动：" + taskStats.manual.join("、"));
        } else if (!taskOn && cfgData.taskOnOff !== undefined) {
            lines.push("任务：未开启");
        }
        if (pending.count) lines.push("待到账福气：领取 " + pending.count + " 笔" + (pending.amount ? " +" + pending.amount + " 福气" : ""));
        let delta = 0;
        if (accountBefore && accountBefore.totalAccount !== undefined && accountAfter && accountAfter.totalAccount !== undefined) {
            delta = Number(accountAfter.totalAccount) - Number(accountBefore.totalAccount);
        }
        lines.push("当前余额：" + balance + " 福气" + (nearExpire > 0 ? "（月底过期 " + nearExpire + "）" : "") + (delta > 0 ? "（本轮 +" + delta + "）" : ""));

        const best = exchange && exchange.best;
        const redeem = [];
        const redeemSeen = {};
        if (best) {
            const nm = best.skuName || best.spuName || best.title || "福气兑换";
            const cost = Number(best.skuSellIntegral || 0);
            const step = Number(best.stepNum || 0);
            if (cost > 0 && cost <= balance && step === 0 && !redeemSeen[nm]) {
                redeemSeen[nm] = 1;
                redeem.push({ name: nm, cost: cost });
            }
        }
        for (let i = 0; i < goods.length; i++) {
            const g = goods[i];
            if (g.cost <= balance && !redeemSeen[g.name]) {
                redeemSeen[g.name] = 1;
                redeem.push(g);
            }
        }
        redeem.sort((a, b) => a.cost - b.cost);
        if (redeem.length) {
            lines.push("可兑换：" + redeem.slice(0, 4).map(x => x.name + "(" + x.cost + "福气)").join("、"));
        } else if (goods.length) {
            const low = goods[0];
            lines.push("福气兑换：暂无可兑（最低 " + low.name + " 需 " + low.cost + " 福气" + (low.cost > balance ? "，还差 " + (low.cost - balance) : "") + "）");
        } else if (best) {
            const nm = best.skuName || best.spuName || best.title || "福气兑换";
            const cost = Number(best.skuSellIntegral || 0);
            const step = Number(best.stepNum || 0);
            let status;
            if (step === 0 && cost > 0 && balance < cost) status = "还差 " + (cost - balance) + " 福气";
            else if (step > 0) status = "还差 " + step + " 步任务";
            else status = "可兑换";
            lines.push("福气兑换：" + nm + (cost > 0 ? " 需 " + cost + " 福气" : "") + " · " + status);
        } else {
            lines.push("福气兑换：暂无可用兑换");
        }

        let gain = delta > 0 ? delta : ((signRes && signRes.signed && !signRes.already ? (signRes.reward || 0) : 0) + (taskStats ? taskStats.rewardAmount : 0) + pending.amount);
        const title = gain > 0 ? "今日 +" + gain + " 福气" : "每日任务已完成";
        const body = lines.join("\n");
        t3Log(body.replace(/\n/g, " | "));
        t3Notify(title, body);
        st.lastRun = t3Today();
        st.lastResult = title;
        t3Save(st);
    }

    if (typeof $response !== "undefined" && $response) {
        try { t3CaptureResponse($response); } catch (e) { t3Log("CK 保存失败：" + t3Error(e)); }
        $done({ body: $response.body });
    } else if (typeof $request !== "undefined" && $request) {
        try { t3CaptureRequest($request); } catch (e) { t3Log("CK 保存失败：" + t3Error(e)); }
        try { t3CaptureBody($request); } catch (e) { t3Log("位置保存失败：" + t3Error(e)); }
        $done({});
    } else if (typeof $task !== "undefined" && $task) {
        t3Execute().catch(err => {
            const msg = t3Error(err);
            t3Log("任务失败：" + msg);
            if (err && err.t3NeedLogin) {
                const st = t3Defaults(t3Load());
                if (!st.token) {
                    t3Notify("未获取 CK", "请打开 T3 小程序「省钱中心」页一次，QX 会自动捕获登录凭证");
                } else if (st.lastLoginNotify !== t3Today()) {
                    st.lastLoginNotify = t3Today();
                    t3Save(st);
                    t3Notify("CK 已失效", "请打开 T3 小程序并进入「省钱中心」页一次，QX 会自动更新 CK");
                } else {
                    t3Log("CK 已失效，今日已提醒");
                }
            } else {
                t3Notify("任务失败", msg.slice(0, 160));
            }
        }).then(() => $done(), () => $done());
    } else if (typeof $done === "function") {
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
