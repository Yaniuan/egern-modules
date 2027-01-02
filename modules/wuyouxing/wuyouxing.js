/*
 * Egern adapter for 无忧行签到与每日任务.
 * Original logic: ZenmoFeiShi/Qx wuyouxing.js (v1.0.0, 2027-01-01)
 * The Qx globals below are scoped compatibility shims backed by Egern ctx.
 */

const MODULE_ID = "wuyouxing";
const MODULE_NAME = "无忧行签到与每日任务";
const PREFIX = "WUYOUXING";
const LAST_RESULT_KEY = "wuyouxing.legacy.last_result";
const LAST_SUCCESS_KEY = `${MODULE_ID}.last_success`;
const AUTH_CAPTURED_KEY = `${MODULE_ID}.auth_captured`;
const AUTH_UPDATED_AT_KEY = `${MODULE_ID}.auth_updated_at`;
const DAILY_PLAN_KEY = `${MODULE_ID}.daily_plan`;
const CAPTURE_NOTICE_KEY = `${MODULE_ID}.capture_notice_state`;
const SYNC_STATUS_KEY = `${MODULE_ID}.sync_status`;
const LAST_SYNCED_SIG_KEY = `${MODULE_ID}.last_synced_sig`;
const VIRTUAL_STATUS_URL = "https://app3.jegotrip.com.cn/__egern/wuyouxing/status";
const VIRTUAL_CHECKIN_URL = "https://app3.jegotrip.com.cn/__egern/wuyouxing/checkin";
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
    const positive = /每日任务执行完成/.test(item.subtitle) || /^[^\u4e00-\u9fa5]*(?:签到成功|今日已签到)/.test(item.subtitle) || (!failed && !authExpiredHit && /(?:签到|打卡)\s*(?:成功|完成)|已(?:签到|打卡)|今日已完成|保活成功|领取成功/.test(resultText));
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
    if (saved && isCapture && key === 'wuyouxing_qx_state_v1') {
      // Only a substantive main-credential change counts as a capture update;
      // timestamp/cookie-merge rewrites of the same credential stay silent and
      // must not clear a prior auth_expired state.
      let prevId = '';
      let nextId = '';
      try { const parsed = JSON.parse(prev || '{}'); prevId = String(parsed?.token || ''); } catch {}
      try { const parsed = JSON.parse(valStr || '{}'); nextId = String(parsed?.token || ''); } catch {}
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
  const variables = { ...(ctx?.env || {}), comment: String(ctx?.env?.[PREFIX + '_COMMENT'] ?? '').toLowerCase() === 'false' ? '0' : (ctx?.env?.comment || ''), scope: ctx?.env?.[PREFIX + '_SCOPE'] || ctx?.env?.scope || 'daily', maxPraise: ctx?.env?.[PREFIX + '_MAX_PRAISE'] || ctx?.env?.maxPraise || '3', policy: ctx?.env?.[PREFIX + '_POLICY'] || ctx?.env?.policy || '' };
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
    //2027/01/01
    /*
    @Name：无忧行签到与每日任务
    @Author：TG@ZenMoFiShi
    @Version：1.0.0
    @Desc：无忧行 App（JegoTrip 8.9.8）每日签到、浏览/点赞/评论任务与待领奖励领取，自动获取 CK 并支持密码凭据自动重登与 autoLogin 保活（开启重写和 MitM 后打开无忧行 App「我的」或任务中心一次即可捕获）
    [rewrite_local]
    ^https:\/\/app3\.jegotrip\.com\.cn\/api\/userCenter\/v3\/signIn(\?.*)?$ url script-request-body https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/wuyouxing.js?v=1.0.0
    ^https:\/\/app3?\.jegotrip\.com\.cn\/.* url script-request-header https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/wuyouxing.js?v=1.0.0

    [task_local]
    37 7 * * * https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/wuyouxing.js?v=1.0.0, tag=无忧行, enabled=true

    [mitm]
    hostname = app.jegotrip.com.cn, app3.jegotrip.com.cn
    */
    function utf8Bytes(s) {
      var out = [];
      for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i);
        if (c < 0x80) {
          out.push(c);
        } else if (c < 0x800) {
          out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
        } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
          var c2 = s.charCodeAt(++i);
          var u = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
          out.push(0xf0 | (u >> 18), 0x80 | ((u >> 12) & 0x3f), 0x80 | ((u >> 6) & 0x3f), 0x80 | (u & 0x3f));
        } else {
          out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
        }
      }
      return out;
    }

    function utf8FromBytes(b) {
      var s = '', i = 0;
      while (i < b.length) {
        var c = b[i++];
        if (c < 0x80) {
          s += String.fromCharCode(c);
        } else if ((c & 0xe0) === 0xc0 && i < b.length) {
          s += String.fromCharCode(((c & 0x1f) << 6) | (b[i++] & 0x3f));
        } else if ((c & 0xf0) === 0xe0 && i + 1 < b.length) {
          s += String.fromCharCode(((c & 0x0f) << 12) | ((b[i++] & 0x3f) << 6) | (b[i++] & 0x3f));
        } else if ((c & 0xf8) === 0xf0 && i + 2 < b.length) {
          var u = ((c & 7) << 18) | ((b[i++] & 0x3f) << 12) | ((b[i++] & 0x3f) << 6) | (b[i++] & 0x3f);
          u -= 0x10000;
          s += String.fromCharCode(0xd800 + (u >> 10), 0xdc00 + (u & 0x3ff));
        }
      }
      return s;
    }

    var B64CH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    function b64Encode(b) {
      var out = '', i = 0;
      while (i < b.length) {
        var c1 = b[i++], c2 = i < b.length ? b[i++] : -1, c3 = i < b.length ? b[i++] : -1;
        out += B64CH[c1 >> 2];
        out += B64CH[((c1 & 3) << 4) | (c2 >= 0 ? (c2 >> 4) : 0)];
        out += c2 < 0 ? '=' : B64CH[((c2 & 15) << 2) | (c3 >= 0 ? (c3 >> 6) : 0)];
        out += c3 < 0 ? '=' : B64CH[c3 & 63];
      }
      return out;
    }

    function b64Decode(str) {
      var clean = String(str || '').replace(/[\r\n\t ]/g, '').replace(/-/g, '+').replace(/_/g, '/');
      var out = [], i = 0;
      while (i < clean.length) {
        var v1 = B64CH.indexOf(clean[i++]);
        var v2 = i < clean.length ? B64CH.indexOf(clean[i++]) : -1;
        var ch3 = i < clean.length ? clean[i++] : '=';
        var ch4 = i < clean.length ? clean[i++] : '=';
        var v3 = ch3 === '=' ? -1 : B64CH.indexOf(ch3);
        var v4 = ch4 === '=' ? -1 : B64CH.indexOf(ch4);
        if (v1 < 0 || v2 < 0) break;
        out.push((v1 << 2) | (v2 >> 4));
        if (v3 >= 0) out.push(((v2 & 15) << 4) | (v3 >> 2));
        if (v4 >= 0 && v3 >= 0) out.push(((v3 & 3) << 6) | v4);
      }
      return out;
    }

    function md5Hex(input) {
      var msg = Array.isArray(input) ? input.slice() : utf8Bytes(String(input));
      var bitLen = msg.length * 8;
      msg.push(0x80);
      while (msg.length % 64 !== 56) msg.push(0);
      var lo = bitLen >>> 0;
      var hi = Math.floor(bitLen / 4294967296) >>> 0;
      for (var q1 = 0; q1 < 4; q1++) { msg.push((lo >>> (8 * q1)) & 255); }
      for (var q2 = 0; q2 < 4; q2++) { msg.push((hi >>> (8 * q2)) & 255); }

      var S = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
      var K = [];
      for (var k = 0; k < 64; k++) K[k] = Math.floor(Math.abs(Math.sin(k + 1)) * 4294967296);
      var a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;

      for (var off = 0; off < msg.length; off += 64) {
        var M = [];
        for (var j = 0; j < 16; j++) {
          var p = off + j * 4;
          M[j] = (msg[p] | (msg[p+1] << 8) | (msg[p+2] << 16) | (msg[p+3] << 24)) >>> 0;
        }
        var A = a0, B = b0, C = c0, D = d0;
        for (var i = 0; i < 64; i++) {
          var F, g;
          if (i < 16) { F = (B & C) | (~B & D); g = i; }
          else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
          else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
          else { F = C ^ (B | ~D); g = (7 * i) % 16; }
          F = (F + A + K[i] + M[g]) | 0;
          A = D;
          D = C;
          C = B;
          B = (B + ((F << S[i]) | (F >>> (32 - S[i])))) | 0;
        }
        a0 = (a0 + A) | 0;
        b0 = (b0 + B) | 0;
        c0 = (c0 + C) | 0;
        d0 = (d0 + D) | 0;
      }
      var out = '';
      var words = [a0, b0, c0, d0];
      for (var w = 0; w < 4; w++) {
        for (var b = 0; b < 4; b++) {
          var v = (words[w] >>> (b * 8)) & 255;
          out += (v < 16 ? '0' : '') + v.toString(16);
        }
      }
      return out;
    }

    function sha1Hex(bytes) {
      var msg = bytes.slice();
      var bitLen = msg.length * 8;
      var hi = Math.floor(bitLen / 4294967296) >>> 0;
      var lo = bitLen >>> 0;
      msg.push(0x80);
      while (msg.length % 64 !== 56) msg.push(0);
      msg.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255);
      msg.push((lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
      var h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
      for (var off = 0; off < msg.length; off += 64) {
        var w = new Array(80);
        for (var t = 0; t < 16; t++) {
          var p = off + t * 4;
          w[t] = ((msg[p] << 24) | (msg[p+1] << 16) | (msg[p+2] << 8) | msg[p+3]) >>> 0;
        }
        for (t = 16; t < 80; t++) {
          var v = w[t-3] ^ w[t-8] ^ w[t-14] ^ w[t-16];
          w[t] = ((v << 1) | (v >>> 31)) >>> 0;
        }
        var a = h0, b = h1, c = h2, d = h3, e = h4;
        for (t = 0; t < 80; t++) {
          var f, k;
          if (t < 20) { f = (b & c) | ((~b) & d); k = 0x5a827999; }
          else if (t < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
          else if (t < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
          else { f = b ^ c ^ d; k = 0xca62c1d6; }
          var tmp = (((a << 5) | (a >>> 27)) + f + e + k + w[t]) | 0;
          e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = tmp;
        }
        h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
      }
      var hex = '';
      [h0, h1, h2, h3, h4].forEach(function (x) {
        var s = (x >>> 0).toString(16);
        hex += '00000000'.slice(0, 8 - s.length) + s;
      });
      return hex;
    }

    var AES_SBOX = null, AES_INV = null, AES_RCON = null;
    function initAesTables() {
      if (AES_SBOX) return;
      var sbox = new Array(256), inv = new Array(256);
      function gmul(a, b) {
        var r = 0;
        for (var i = 0; i < 8; i++) {
          if (b & 1) r ^= a;
          var hi = a & 0x80;
          a = (a << 1) & 0xff;
          if (hi) a ^= 0x1b;
          b >>= 1;
        }
        return r;
      }
      function rotl8(x, s) { return ((x << s) | (x >> (8 - s))) & 0xff; }
      for (var i = 0; i < 256; i++) {
        var x = 0;
        if (i !== 0) {
          for (var y = 1; y < 256; y++) { if (gmul(i, y) === 1) { x = y; break; } }
        }
        var s = (x ^ rotl8(x, 1) ^ rotl8(x, 2) ^ rotl8(x, 3) ^ rotl8(x, 4) ^ 0x63) & 0xff;
        sbox[i] = s;
        inv[s] = i;
      }
      AES_SBOX = sbox;
      AES_INV = inv;
      AES_RCON = [0, 1, 2, 4, 8, 16, 32, 64, 128, 27, 54];
    }

    function aesExpandKey(key) {
      initAesTables();
      var w = new Array(176);
      for (var i = 0; i < 16; i++) w[i] = key[i];
      for (var word = 4; word < 44; word++) {
        var pos = word * 4, prev = pos - 4;
        var t0 = w[prev], t1 = w[prev+1], t2 = w[prev+2], t3 = w[prev+3];
        if (word % 4 === 0) {
          var x0 = AES_SBOX[t1] ^ AES_RCON[word / 4];
          var x1 = AES_SBOX[t2], x2 = AES_SBOX[t3], x3 = AES_SBOX[t0];
          t0 = x0; t1 = x1; t2 = x2; t3 = x3;
        }
        w[pos] = w[pos - 16] ^ t0;
        w[pos+1] = w[pos - 15] ^ t1;
        w[pos+2] = w[pos - 14] ^ t2;
        w[pos+3] = w[pos - 13] ^ t3;
      }
      return w;
    }

    function gmulFast(a, b) {
      var r = 0;
      for (var i = 0; i < 8; i++) {
        if (b & 1) r ^= a;
        var hi = a & 0x80;
        a = (a << 1) & 0xff;
        if (hi) a ^= 0x1b;
        b >>= 1;
      }
      return r;
    }

    function aesEncryptBlock(b, w) {
      var s = [];
      for (var i = 0; i < 16; i++) s[i] = b[i] ^ w[i];
      for (var round = 1; round <= 10; round++) {
        for (i = 0; i < 16; i++) s[i] = AES_SBOX[s[i]];
        var t;
        t = s[1]; s[1] = s[5]; s[5] = s[9]; s[9] = s[13]; s[13] = t;
        t = s[2]; var t2 = s[6]; s[2] = s[10]; s[6] = s[14]; s[10] = t; s[14] = t2;
        t = s[15]; s[15] = s[11]; s[11] = s[7]; s[7] = s[3]; s[3] = t;
        if (round < 10) {
          for (var c = 0; c < 16; c += 4) {
            var a0 = s[c], a1 = s[c+1], a2 = s[c+2], a3 = s[c+3];
            var sum = a0 ^ a1 ^ a2 ^ a3;
            s[c] = a0 ^ sum ^ gmulFast(a0 ^ a1, 2);
            s[c+1] = a1 ^ sum ^ gmulFast(a1 ^ a2, 2);
            s[c+2] = a2 ^ sum ^ gmulFast(a2 ^ a3, 2);
            s[c+3] = a3 ^ sum ^ gmulFast(a3 ^ a0, 2);
          }
        }
        var rk = round * 16;
        for (i = 0; i < 16; i++) s[i] ^= w[rk + i];
      }
      return s;
    }

    function aesDecryptBlock(b, w) {
      var s = [];
      for (var i = 0; i < 16; i++) s[i] = b[i] ^ w[160 + i];
      for (var round = 9; round >= 0; round--) {
        var t = s[13]; s[13] = s[9]; s[9] = s[5]; s[5] = s[1]; s[1] = t;
        t = s[2]; var t2 = s[6]; s[2] = s[10]; s[6] = s[14]; s[10] = t; s[14] = t2;
        t = s[3]; s[3] = s[7]; s[7] = s[11]; s[11] = s[15]; s[15] = t;
        for (var i = 0; i < 16; i++) s[i] = AES_INV[s[i]];
        var rk = round * 16;
        for (i = 0; i < 16; i++) s[i] ^= w[rk + i];
        if (round > 0) {
          for (var c = 0; c < 16; c += 4) {
            var a0 = s[c], a1 = s[c+1], a2 = s[c+2], a3 = s[c+3];
            s[c] = gmulFast(a0,14) ^ gmulFast(a1,11) ^ gmulFast(a2,13) ^ gmulFast(a3,9);
            s[c+1] = gmulFast(a0,9) ^ gmulFast(a1,14) ^ gmulFast(a2,11) ^ gmulFast(a3,13);
            s[c+2] = gmulFast(a0,13) ^ gmulFast(a1,9) ^ gmulFast(a2,14) ^ gmulFast(a3,11);
            s[c+3] = gmulFast(a0,11) ^ gmulFast(a1,13) ^ gmulFast(a2,9) ^ gmulFast(a3,14);
          }
        }
      }
      return s;
    }

    function aes128EcbEncrypt(plain, key) {
      initAesTables();
      var w = aesExpandKey(key);
      var data = plain.slice();
      var pad = 16 - (data.length % 16);
      for (var i = 0; i < pad; i++) data.push(pad);
      var out = [];
      for (var off = 0; off < data.length; off += 16) {
        out = out.concat(aesEncryptBlock(data.slice(off, off + 16), w));
      }
      return out;
    }

    function aes128EcbDecrypt(cipher, key) {
      initAesTables();
      var w = aesExpandKey(key);
      var out = [];
      for (var off = 0; off < cipher.length; off += 16) {
        if (off + 16 > cipher.length) break;
        out = out.concat(aesDecryptBlock(cipher.slice(off, off + 16), w));
      }
      if (!out.length) return out;
      var pad = out[out.length - 1];
      if (pad < 1 || pad > 16) return out;
      for (var i = 0; i < pad; i++) {
        if (out[out.length - 1 - i] !== pad) return out;
      }
      return out.slice(0, out.length - pad);
    }

    function asciiBytes(s) {
      var b = [];
      for (var i = 0; i < s.length; i++) b.push(s.charCodeAt(i) & 0xff);
      return b;
    }

    function jegoSign(ts) {
      var raw = asciiBytes('jt97&^%!');
      var salt = [];
      for (var i = 0; i < 8; i++) salt.push((raw[i] + i) & 0xff);
      var tb = new Array(8);
      var v = Math.floor(ts);
      for (var k = 7; k >= 0; k--) { tb[k] = v % 256; v = Math.floor(v / 256); }
      return sha1Hex(salt.concat(tb));
    }

    function nativeTs() {
      return Math.floor((Date.now() / 1000 + 28800) * 1000);
    }

    function h5Key(salt) {
      return md5Hex('93EFE107DDE6DE51' + salt).toLowerCase().slice(8, 24);
    }

    function h5Encrypt(obj) {
      var salt = String(Date.now()) + String(Math.floor(900 * Math.random() + 100));
      var key = h5Key(salt);
      var sec = b64Encode(utf8Bytes('online_jego_h5;' + salt + ';01'));
      var body = b64Encode(aes128EcbEncrypt(utf8Bytes(JSON.stringify(obj)), asciiBytes(key)));
      return { sec: sec, body: body };
    }

    function h5Decrypt(sec, bodyB64) {
      var plainSec = utf8FromBytes(b64Decode(sec));
      var parts = plainSec.split(';');
      if (parts.length < 2) return null;
      var key = h5Key(parts[1]);
      var dec = utf8FromBytes(aes128EcbDecrypt(b64Decode(bodyB64), asciiBytes(key)));
      try { return JSON.parse(dec); } catch (e) { return dec; }
    }

    var STORE_KEY = 'wuyouxing_qx_state_v1';
    var APP_NAME = '无忧行';
    var DEFAULT_UA = 'Roam/2026112701 CFNetwork/3896.200.61 Darwin/27.2.0';
    var COMMENT_POOL = [
      '内容很实用，感谢分享！',
      '写得很好，学到了不少，收藏备用！',
      '风景真美，攻略很详细，感谢整理！',
      '很实用，正计划去，感谢楼主分享！',
      '感谢分享，已收藏慢慢看！'
    ];

    var finished = false;
    function finishOnce(result) {
      if (finished) return;
      finished = true;
      try {
        if (result === undefined) $done();
        else $done(result);
      } catch (e) {}
    }

    function sanitize(s) {
      var t = String(s === undefined || s === null ? '' : s);
      t = t.replace(/\b1\d{10}\b/g, function (m) { return m.slice(0, 3) + '****' + m.slice(7); });
      t = t.replace(/([?&]token=)[0-9a-zA-Z]+/gi, '$1<masked>');
      t = t.replace(/\b[0-9a-f]{32}\b/gi, '<32hex>');
      return t;
    }

    function notifyUnified(title, subtitle, body, traceText) {
      var t = sanitize(title), s = sanitize(subtitle), b = sanitize(body);
      var tr = traceText ? ('\n' + sanitize(traceText)) : '';
      try { console.log(t + ' | ' + s + '\n' + b + tr); } catch (e) {}
      try { $notify(t, s, b); } catch (e) {}
    }

    function loadState() {
      try {
        var raw = $prefs.valueForKey(STORE_KEY);
        if (!raw) return {};
        var o = JSON.parse(raw);
        return (o && typeof o === 'object') ? o : {};
      } catch (e) { return {}; }
    }

    function saveState(st) {
      try { return $prefs.setValueForKey(JSON.stringify(st || {}), STORE_KEY); }
      catch (e) { return false; }
    }

    function getParams() {
      var out = {};
      try {
        var v = $environment && $environment.variables;
        if (v && typeof v === 'object') {
          Object.keys(v).forEach(function (k) { out[k] = String(v[k]); });
        }
        var sp = ($environment && $environment.sourcePath) ? String($environment.sourcePath) : '';
        var h = sp.indexOf('#');
        if (h >= 0) {
          sp.slice(h + 1).split('&').forEach(function (pair) {
            if (!pair) return;
            var idx = pair.indexOf('=');
            var k = idx >= 0 ? pair.slice(0, idx) : pair;
            var val = idx >= 0 ? pair.slice(idx + 1) : '';
            try { k = decodeURIComponent(k); val = decodeURIComponent(val); } catch (e) {}
            if (!(k in out)) out[k] = val;
          });
        }
      } catch (e) {}
      return out;
    }

    function todayBj() {
      var d = new Date(Date.now() + 8 * 3600 * 1000);
      return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2);
    }

    function sleepMs(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

    function nativeKey(salt) {
      return md5Hex('03F0B33929245A16' + salt).toLowerCase().slice(8, 24);
    }

    function randomDigits(n) {
      var s = '';
      for (var i = 0; i < n; i++) s += String(Math.floor(Math.random() * 10));
      return s;
    }

    function nativeEncrypt(obj) {
      var salt = String(Math.floor(Date.now() / 1000 + 28800)) + randomDigits(6);
      var key = nativeKey(salt);
      return {
        sec: b64Encode(utf8Bytes('online_jego_app;' + salt + ';01')),
        body: b64Encode(aes128EcbEncrypt(utf8Bytes(JSON.stringify(obj)), asciiBytes(key)))
      };
    }

    function nativeDecrypt(sec, bodyB64) {
      var plainSec = utf8FromBytes(b64Decode(sec));
      var parts = plainSec.split(';');
      if (parts.length < 2 || !parts[1]) throw new Error('bad sec');
      var key = nativeKey(parts[1]);
      var dec = utf8FromBytes(aes128EcbDecrypt(b64Decode(bodyB64), asciiBytes(key)));
      try { return JSON.parse(dec); } catch (e) { return dec; }
    }

    function rawFetch(opts) {
      return new Promise(function (resolve) {
        $task.fetch(opts).then(function (resp) {
          var raw = (resp && resp.body) ? resp.body : '';
          var j = null;
          try { j = JSON.parse(raw); } catch (e) { j = null; }
          resolve({ http: resp ? resp.statusCode : -1, json: j, raw: raw });
        }, function (err) {
          resolve({ http: -1, json: null, raw: '', error: String(err && err.error !== undefined ? err.error : err) });
        });
      });
    }

    async function httpJson(opts, retryOnce) {
      var r = await rawFetch(opts);
      if (r.http === -1 && retryOnce !== false) {
        await sleepMs(1500);
        r = await rawFetch(opts);
      }
      return r;
    }

    async function callApp(path, plainObj, encrypt, token) {
      var url = 'https://app.jegotrip.com.cn' + path + '?token=' + encodeURIComponent(token || '') + '&lang=zh_CN';
      var body = encrypt ? h5Encrypt(plainObj || {}) : (plainObj || {});
      var r = await httpJson({
        url: url,
        method: 'POST',
        headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'User-Agent': DEFAULT_UA },
        body: JSON.stringify(body),
        opts: { 'redirection': true, 'skip-cert-verify': false, 'auto-cookie': false }
      });
      return normalizeApiResp(r);
    }

    async function callApp3(path, plainObj, token, encryptNative, useNToken, nTokenVal) {
      var ts = nativeTs();
      var sign = jegoSign(ts);
      var q = '';
      if (useNToken) {
        q = '?n_token=' + encodeURIComponent(nTokenVal || '') + '&timestamp=' + ts + '&sign=' + sign + '&lang=zh_CN';
      } else if (token) {
        q = '?token=' + encodeURIComponent(token) + '&timestamp=' + ts + '&sign=' + sign + '&lang=zh_CN';
      } else {
        q = '?n_token=&timestamp=' + ts + '&sign=' + sign + '&lang=zh_CN';
      }
      var body = encryptNative ? nativeEncrypt(plainObj || {}) : (plainObj || {});
      var r = await httpJson({
        url: 'https://app3.jegotrip.com.cn' + path + q,
        method: 'POST',
        headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'User-Agent': DEFAULT_UA },
        body: JSON.stringify(body),
        opts: { 'redirection': true, 'skip-cert-verify': true, 'auto-cookie': false }
      });
      return normalizeApiResp(r, encryptNative ? 'native' : 'h5');
    }

    function normalizeApiResp(r, decKind) {
      var out = { http: r.http, code: null, msg: '', body: null, error: r.error || null };
      var j = r.json;
      if (!j) {
        out.rawHead = (r.raw || '').slice(0, 120);
        return out;
      }
      out.code = j.code !== undefined && j.code !== null ? String(j.code) : null;
      out.msg = j.msg !== undefined && j.msg !== null ? String(j.msg) : '';
      var b = j.body;
      if (j.sec && typeof j.body === 'string' && j.body.length > 0) {
        var secPrefix = '';
        try { secPrefix = utf8FromBytes(b64Decode(j.sec)); } catch (e0) {}
        var order = secPrefix.indexOf('online_jego_app') === 0 ? ['native', 'h5'] : (secPrefix.indexOf('online_jego_h5') === 0 ? ['h5', 'native'] : [decKind === 'native' ? 'native' : 'h5']);
        for (var di = 0; di < order.length; di++) {
          try {
            b = order[di] === 'native' ? nativeDecrypt(j.sec, j.body) : h5Decrypt(j.sec, j.body);
            if (b !== null && b !== undefined) break;
          } catch (e) {}
        }
      }
      out.body = b;
      if (j.secAuthInfo || (b && typeof b === 'object' && b.secAuthInfo)) out.hasSecAuth = true;
      return out;
    }

    function isTokenInvalidCode(code) {
      return String(code) === '429' || String(code) === '444';
    }

    function okCode(code) {
      return String(code) === '0' || String(code) === '200';
    }

    function handleCaptureHeader(reqUrl) {
      var st = loadState();
      var qIdx = reqUrl.indexOf('?');
      var pathOnly = qIdx >= 0 ? reqUrl.slice(0, qIdx) : reqUrl;
      if (/\/signIn|\/signInByCode|\/phoneCodeLogin|\/oneKeyLogin|\/ssoLogin|\/thirdOneKeyLogin/.test(pathOnly)) {
        finishOnce({});
        return;
      }
      var m = /[?&]token=([^&#]+)/.exec(reqUrl);
      var tk = m ? decodeURIComponent(m[1]) : '';
      if (!/^[0-9a-fA-F]{24,64}$/.test(tk)) {
        finishOnce({});
        return;
      }
      var hadToken = !!st.token;
      var prevToken = st.token;
      st.token = tk;
      st.tokenUpdatedAt = Date.now();
      var nm = /[?&]n_token=([^&#]+)/.exec(reqUrl);
      if (nm && nm[1] && nm[1] !== '(null)') {
        var nt = decodeURIComponent(nm[1]);
        if (/^[0-9a-fA-F]{16,64}$/.test(nt)) st.nToken = nt;
      }
      if (!hadToken) {
        st.ckNotified = true;
        saveState(st);
        notifyUnified(APP_NAME, 'CK 已获取', '已自动保存登录态，后续自动签到、任务与保活');
      } else {
        saveState(st);
      }
      finishOnce({});
    }

    function handleCaptureBody(url, bodyStr) {
      if (!bodyStr) { finishOnce({}); return; }
      try {
        var obj = JSON.parse(bodyStr);
        if (obj && obj.sec && obj.body && /\/api\/userCenter\/v3\/signIn(?:\?|$)/.test(url)) {
          var inner = nativeDecrypt(obj.sec, obj.body);
          if (inner && typeof inner === 'object') {
            var st = loadState();
            if (inner.loginName) st.loginName = String(inner.loginName);
            if (typeof inner.password === 'string' && /^[0-9a-fA-F]{32}$/.test(inner.password)) st.pwdMd5 = inner.password.toLowerCase();
            if (inner.countryCode !== undefined && inner.countryCode !== null) st.countryCode = String(inner.countryCode);
            st.site = inner.site !== undefined ? inner.site : 1;
            st.userType = inner.userType !== undefined ? inner.userType : 0;
            st.credUpdatedAt = Date.now();
            saveState(st);
          }
        }
      } catch (e) {}
      finishOnce({});
    }

    async function learnLoginNameFromUser(token) {
      try {
        var r = await callApp3('/api/service/user/v1/getUser', {}, token, true, false);
        if (r.http === 200 && okCode(r.code) && r.body && typeof r.body === 'object') {
          var st = loadState();
          var un = r.body.user_name ? String(r.body.user_name) : '';
          var mb = r.body.mobile ? String(r.body.mobile) : '';
          var cc = r.body.country_code ? String(r.body.country_code).replace(/^\+/, '') : '86';
          var loginName = mb || (un.indexOf('86') === 0 && un.length === 13 ? un.slice(2) : un);
          if (loginName) {
            st.loginName = loginName;
            if (cc) st.countryCode = cc;
            saveState(st);
          }
        }
      } catch (e) {}
    }

    async function refreshTokenByPwd(st) {
      if (!st.loginName || !st.pwdMd5) return { ok: false, reason: 'no_cred' };
      var inner = {
        loginName: String(st.loginName).replace(/\s+/g, ''),
        password: String(st.pwdMd5).toLowerCase(),
        site: st.site !== undefined ? st.site : 1,
        userType: st.userType !== undefined ? st.userType : 0
      };
      if (st.countryCode) inner.countryCode = String(st.countryCode).replace(/^\+/, '');
      var nt = st.nToken || '';
      var r = await callApp3('/api/userCenter/v3/signIn', inner, '', true, true, nt);
      if (r.http === 200 && okCode(r.code) && r.body && typeof r.body === 'object' && r.body.token) {
        st.token = String(r.body.token);
        st.tokenUpdatedAt = Date.now();
        st.lastRefreshAt = Date.now();
        st.lastRefreshStatus = 'ok';
        if (r.body.expiredAt) st.expiredAt = String(r.body.expiredAt);
        saveState(st);
        return { ok: true };
      }
      var msg = r.msg || '';
      if (r.body && typeof r.body === 'object') {
        if (r.body.msg) msg = r.body.msg;
        if (r.body.errMsg) msg = r.body.errMsg;
        if (r.body.secAuthInfo || r.hasSecAuth) msg = '触发安全二次验证';
      }
      st.lastRefreshStatus = 'fail';
      st.lastRefreshAt = Date.now();
      saveState(st);
      return { ok: false, reason: msg || ('code=' + r.code) };
    }

    async function keepAliveToken(token) {
      try {
        var r = await callApp3('/api/service/user/v1/autoLogin', {}, token, false, false);
        return { code: r.code, msg: r.msg, http: r.http };
      } catch (e) { return { code: null, error: String(e) }; }
    }

    function parseSignList(list) {
      var arr = Array.isArray(list) ? list.slice() : [];
      arr.sort(function (a, b) { return Number(a.completeNumber || 0) - Number(b.completeNumber || 0); });
      var continu = 0, target = null, signedToday = false;
      for (var i = 0; i < arr.length; i++) {
        var s = Number(arr[i].isSign);
        if (s === 1 || s === 3) {
          continu++;
          if (s === 3) { signedToday = true; break; }
          continue;
        }
        if (s === 2 || s === 4) { target = arr[i]; break; }
      }
      if (signedToday) continu = Math.max(continu, 0);
      return { arr: arr, target: target, signedToday: signedToday, continu: continu };
    }

    function pickRandom(arr, seed) {
      if (!arr.length) return '';
      var idx = Math.abs(Number(seed) || 0) % arr.length;
      return arr[idx];
    }

    function extractParam(url, key) {
      if (!url) return '';
      var m = new RegExp('[?&]' + key + '=([^&#]+)').exec(String(url));
      return m ? m[1] : '';
    }

    async function withTokenGuard(st, doCall, summary, label) {
      var r = await doCall(st.token);
      if (r && isTokenInvalidCode(r.code)) {
        summary.logs.push(label + ' 触发 token 失效（code=' + r.code + '），尝试刷新 CK');
        var rf = await refreshTokenByPwd(st);
        if (rf.ok) {
          summary.refreshed = true;
          summary.logs.push('已通过保存凭据自动刷新 CK');
          r = await doCall(st.token);
        } else {
          st.needAppLogin = true;
          saveState(st);
          return { __fatalToken: true, result: r, reason: rf.reason };
        }
      }
      return r;
    }

    async function doSign(st, summary) {
      var qs = await withTokenGuard(st, function (tk) { return callApp('/api/service/v1/mission/sign/querySign', {}, false, tk); }, summary, '查询签到');
      if (qs.__fatalToken) { summary.aborted = true; summary.abortReason = qs.reason ? (qs.reason.reason || qs.reason || '') : ''; return { abort: true }; }
      if (qs.http !== 200 || !okCode(qs.code)) {
        summary.signLine = '签到查询失败：' + (qs.msg || qs.error || ('HTTP ' + qs.http));
        summary.logs.push(summary.signLine);
        return { abort: false };
      }
      var p = parseSignList(qs.body);
      if (p.signedToday || !p.target) {
        summary.signLine = '今日已签到（连续/周期第 ' + Math.max(p.continu, 1) + ' 天）';
        summary.logs.push(summary.signLine);
        return { abort: false };
      }
      var dayNum = p.target.completeNumber || (p.continu + 1);
      var rewardCoin = p.target.rewardCoin || '';
      var us = await withTokenGuard(st, function (tk) { return callApp('/api/service/v1/mission/sign/userSign', { signConfigId: p.target.id }, true, tk); }, summary, '签到提交');
      if (us.__fatalToken) { summary.aborted = true; summary.abortReason = us.reason ? (us.reason.reason || us.reason || '') : ''; return { abort: true }; }
      summary.logs.push('userSign 返回 code=' + us.code + ' body=' + JSON.stringify(us.body));
      if (us.http === 200 && okCode(us.code)) {
        var b = (us.body && typeof us.body === 'object') ? us.body : {};
        if (b.bizCode !== undefined && Number(b.bizCode) !== 0) {
          if (Number(b.bizCode) === 88101) summary.signLine = '签到风控拦截：当前网络环境存在安全风险（88101）';
          else if (Number(b.bizCode) === 88001) summary.signLine = '签到需二次安全验证（88001），请进 App 任务中心操作一次';
          else summary.signLine = '签到未成功：' + (b.bizMsg || b.rpcMsg || ('bizCode=' + b.bizCode));
          summary.logs.push(summary.signLine);
          return { abort: false };
        }
        await sleepMs(800);
        var qs2 = await callApp('/api/service/v1/mission/sign/querySign', {}, false, st.token);
        var p2 = parseSignList(qs2 && qs2.body);
        if (p2.signedToday) {
          summary.signLine = '签到成功（第 ' + dayNum + ' 天' + (rewardCoin ? '，+' + rewardCoin + ' 无忧币' : '') + '）';
          var extra = [];
          if (b.rewardQuantity && b.rewardType) extra.push('额外奖励 ' + (b.rewardName || b.rewardType) + ' ×' + b.rewardQuantity);
          if (extra.length) summary.signLine += '，' + extra.join('；');
        } else {
          summary.signLine = '签到结果待确认（接口返回成功但状态未翻转）';
        }
      } else if (String(us.code) === '24005') {
        var ro = (us.body && us.body.riskOperate !== undefined) ? String(us.body.riskOperate) : '';
        summary.signLine = '签到触发风控：' + (ro === '2' ? '需绑定微信' : '需滑块验证') + '，请进 App 操作';
      } else {
        summary.signLine = '签到失败：' + (us.msg || (us.body && us.body.bizMsg) || us.error || ('HTTP ' + us.http));
      }
      summary.logs.push(summary.signLine);
      return { abort: false };
    }

    async function claimUnclaimed(st, summary) {
      try {
        var uq = await withTokenGuard(st, function (tk) { return callApp('/api/service/v1/mission/task/unclaimed', {}, false, tk); }, summary, '查询待领奖励');
        if (uq.__fatalToken) return;
        var arr = Array.isArray(uq.body) ? uq.body : [];
        if (!arr.length) {
          summary.claimLine = '无待领取气泡奖励';
          return;
        }
        var claimed = 0;
        var all = await callApp('/api/service/v1/mission/task/receiveReward', {}, false, st.token);
        summary.logs.push('receiveReward 一键领取 code=' + all.code + ' msg=' + all.msg);
        if (all.http === 200 && okCode(all.code)) claimed += arr.length;
        await sleepMs(1200);
        var uq2 = await callApp('/api/service/v1/mission/task/unclaimed', {}, false, st.token);
        var rest = Array.isArray(uq2.body) ? uq2.body : [];
        for (var i = 0; i < rest.length && i < 10; i++) {
          var it = rest[i] || {};
          if (it.id === undefined && it.mongoId === undefined) continue;
          var rr = await callApp('/api/service/v1/mission/task/receiveReward', { rewardId: it.id, mongoId: it.mongoId }, false, st.token);
          summary.logs.push('逐个领取 rewardId=' + it.id + ' code=' + rr.code + ' msg=' + rr.msg);
          if (rr.http === 200 && okCode(rr.code)) claimed++;
          await sleepMs(1200);
        }
        summary.claimLine = claimed > 0 ? ('领取待领奖励完成（处理 ' + Math.min(arr.length, Math.max(claimed, 1)) + ' 项）') : ('有待领奖励 ' + arr.length + ' 项，领取返回失败');
      } catch (e) {
        summary.logs.push('领奖异常：' + String(e));
        summary.claimLine = '领奖异常已跳过';
      }
    }

    async function ensureTaskReceived(st, task, summary) {
      var name = task.taskName || ('任务' + task.id);
      var ca = await withTokenGuard(st, function (tk) { return callApp('/api/service/v1/mission/task/checkAuth', { taskId: task.id, taskCode: task.taskCode }, true, tk); }, summary, name + ' checkAuth');
      if (ca.__fatalToken) return { abort: true, ok: false };
      if (ca.http !== 200 || !okCode(ca.code)) {
        return { ok: false, reason: name + ' 资格校验未通过（' + (ca.msg || ca.code) + '，可能需绑定微信或人工验证）' };
      }
      if (Number(task.status) === 0) {
        var rt = await withTokenGuard(st, function (tk) { return callApp('/api/service/v1/mission/task/receiveTask', { taskId: task.id, taskType: task.taskType, eventCode: task.eventCode, restrictType: task.restrictType, taskCode: task.taskCode }, true, tk); }, summary, name + ' receiveTask');
        if (rt.__fatalToken) return { abort: true, ok: false };
        if (rt.http !== 200 || !okCode(rt.code)) {
          return { ok: false, reason: name + ' 领取任务失败（' + (rt.msg || rt.code) + '）' };
        }
        summary.logs.push(name + ' receiveTask 成功');
        await sleepMs(1200);
      }
      return { ok: true };
    }

    function getBalanceBody(r) {
      return (r && r.body && typeof r.body === 'object') ? r.body : {};
    }

    async function doTasks(st, params, summary) {
      var version = params.version || '898';
      var scopes = String(params.scope || 'daily').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      var listApis = [];
      if (scopes.indexOf('daily') >= 0) listApis.push({ name: '每日任务', path: '/api/service/v1/mission/task/queryEveryDataTask' });
      if (scopes.indexOf('weal') >= 0) listApis.push({ name: '福利任务', path: '/api/service/v1/mission/task/queryWealTask' });
      if (scopes.indexOf('special') >= 0 || scopes.indexOf('specialtask') >= 0) listApis.push({ name: '推荐任务', path: '/api/service/v1/mission/task/querySpecialTask' });
      if (!listApis.length) listApis.push({ name: '每日任务', path: '/api/service/v1/mission/task/queryEveryDataTask' });

      var maxPraise = parseInt(params.maxPraise || '3', 10);
      if (!(maxPraise >= 1)) maxPraise = 3;
      if (maxPraise > 10) maxPraise = 10;

      var commentEnabled = !(params.comment === '0' || params.comment === 'false' || params.comment === 'no');
      var customComments = params.comments ? String(params.comments).split('|').filter(Boolean) : [];
      var today = todayBj();

      var commentLog = (st.commentLog && st.commentLog.date === today && Array.isArray(st.commentLog.ids)) ? st.commentLog : { date: today, ids: [] };
      var praiseLog = (st.praiseLog && st.praiseLog.date === today && typeof st.praiseLog.count === 'number') ? st.praiseLog : { date: today, count: 0 };
      st.commentLog = commentLog;
      st.praiseLog = praiseLog;
      saveState(st);

      var results = [];
      for (var li = 0; li < listApis.length; li++) {
        var lapi = listApis[li];
        var dl = await withTokenGuard(st, function (tk) { return callApp(lapi.path, { version: version }, false, tk); }, summary, '查询' + lapi.name);
        if (dl.__fatalToken) { summary.aborted = true; return { abort: true, lines: results }; }
        var tasks = Array.isArray(dl.body) ? dl.body : [];
        summary.logs.push(lapi.name + ' 返回 ' + tasks.length + ' 项');
        for (var ti = 0; ti < tasks.length; ti++) {
          var task = tasks[ti] || {};
          var name = task.taskName || ('任务' + task.id);
          var ec = String(task.eventCode || '');
          var stNum = Number(task.status);
          var cnt = Number(task.count || 0);
          var comp = Number(task.completeNumber || 1);
          if (stNum === 2 || (cnt >= comp && comp > 0 && stNum !== 1)) {
            results.push(name + '：已完成（' + cnt + '/' + comp + '）');
            continue;
          }
          if (stNum === 4) {
            results.push(name + '：名额已满，跳过');
            continue;
          }
          if (stNum === 3 || (stNum !== 0 && stNum !== 1)) {
            results.push(name + '：状态 ' + stNum + ' 暂不可执行，跳过');
            continue;
          }

          if (ec === '1015' || ec === '1016') {
            var pre = await ensureTaskReceived(st, task, summary);
            if (pre.abort) { summary.aborted = true; return { abort: true, lines: results }; }
            if (!pre.ok) { results.push(pre.reason); continue; }
            var et = ec === '1015' ? 3 : 4;
            var se = await withTokenGuard(st, function (tk) { return callApp('/api/service/v1/mission/task/sendEvent', { eventType: et, remark: '' }, false, tk); }, summary, name + ' sendEvent');
            if (se.__fatalToken) { summary.aborted = true; return { abort: true, lines: results }; }
            summary.logs.push(name + ' sendEvent code=' + se.code + ' msg=' + se.msg);
            var cid = extractParam(task.url, 'contentId');
            if (cid) {
              var qd = await callApp3('/api/content/v1/pub/queryDetail', { contentId: cid, oldTargetType: '', osVersion: '8.3.4', errTip: false }, st.token, false, false);
              summary.logs.push(name + ' 浏览详情 queryDetail code=' + qd.code);
            }
            await sleepMs(4500);
            var chk = await callApp(lapi.path, { version: version }, false, st.token);
            var updated = findTaskById(chk.body, task.id);
            if (updated && (Number(updated.status) === 2 || Number(updated.count || 0) >= comp)) {
              results.push(name + '：已完成（' + (updated.count || comp) + '/' + comp + '）');
            } else {
              results.push(name + '：已上报浏览事件，当前进度 ' + (updated ? (updated.count || 0) : cnt) + '/' + comp + (se.msg ? '（' + se.msg + '）' : ''));
            }
          } else if (ec === '1001') {
            var preL = await ensureTaskReceived(st, task, summary);
            if (preL.abort) { summary.aborted = true; return { abort: true, lines: results }; }
            if (!preL.ok) { results.push(preL.reason); continue; }
            var candidates = [];
            var cidL = extractParam(task.url, 'contentId');
            var topicId = extractParam(task.url, 'topicId');
            if (cidL) {
              candidates.push({ id: cidL, targetType: 1 });
            } else if (topicId) {
              var tl = await callApp3('/api/socialcontact/v1/evaluate/getEvaluateByParams', { pageNum: 1, pageSize: 20, type: 1, isHot: 'true', topicId: topicId }, st.token, false, false);
              var items = tl.body && Array.isArray(tl.body.items) ? tl.body.items : [];
              for (var ii = 0; ii < items.length; ii++) {
                var itm = items[ii];
                if (itm && itm.id !== undefined) candidates.push({ id: String(itm.id), targetType: Number(itm.contentType) === 1 ? 1 : 6 });
              }
            }
            if (!candidates.length) {
              results.push(name + '：未获取到可点赞目标，跳过');
              continue;
            }
            var doneL = false, lastMsg = '';
            for (var ci = 0; ci < candidates.length && praiseLog.count < maxPraise; ci++) {
              var cand = candidates[ci];
              if (cand.targetType === 1) {
                var dq = await callApp3('/api/content/v1/pub/queryDetail', { contentId: cand.id, oldTargetType: '', osVersion: '8.3.4', errTip: false }, st.token, false, false);
                if (dq.body && Number(dq.body.likeUserStatus) === 1) {
                  summary.logs.push(name + ' 目标 ' + cand.id + ' 已赞过，换下一个');
                  continue;
                }
              }
              praiseLog.count++;
              st.praiseLog = praiseLog;
              saveState(st);
              var pr = await callApp3('/api/service/socialcontact/v1/comment/praise', { targetId: cand.id, targetType: cand.targetType, type: 0, source: 2, synDynamic: 0 }, st.token, false, false);
              lastMsg = pr.msg || ('code=' + pr.code);
              summary.logs.push(name + ' praise type=0 第' + praiseLog.count + '次 code=' + pr.code + ' msg=' + pr.msg);
              await sleepMs(2500);
              var chkL = await callApp(lapi.path, { version: version }, false, st.token);
              var upL = findTaskById(chkL.body, task.id);
              if (upL && (Number(upL.status) === 2 || Number(upL.count || 0) >= comp)) {
                doneL = true;
                results.push(name + '：已完成（' + (upL.count || comp) + '/' + comp + '）');
                break;
              }
            }
            if (!doneL) results.push(name + '：已执行点赞尝试但未确认达标' + (lastMsg ? '（' + lastMsg + '）' : '') + '，今日已用 ' + praiseLog.count + '/' + maxPraise + ' 次额度');
          } else if (ec === '1002') {
            var preC = await ensureTaskReceived(st, task, summary);
            if (preC.abort) { summary.aborted = true; return { abort: true, lines: results }; }
            if (!preC.ok) { results.push(preC.reason); continue; }
            var cidC = extractParam(task.url, 'contentId');
            if (!commentEnabled) {
              results.push(name + '：已领取任务，自动评论已关闭（#comment=0）');
            } else if (!cidC) {
              results.push(name + '：任务链接无 contentId，无法自动评论');
            } else if (commentLog.ids.indexOf(task.id) >= 0 || commentLog.ids.indexOf(String(task.id)) >= 0) {
              results.push(name + '：今日已提交过评论，待审核（T+1 发放奖励）');
            } else {
              await callApp3('/api/content/v1/pub/queryDetail', { contentId: cidC, oldTargetType: '', osVersion: '8.3.4', errTip: false }, st.token, false, false);
              var pool = customComments.length ? customComments : COMMENT_POOL;
              var dayNum = parseInt(todayBj().replace(/-/g, ''), 10) || 1;
              var text = pickRandom(pool, dayNum + Number(task.id || 0));
              var addR = await callApp3('/api/service/socialcontact/v1/comment/add', { targetId: String(cidC), targetType: 1, content: text, imgUrl: '', source: 2, parent: '', contentType: 1, parentCommentId: '', oldTargetType: '' }, st.token, false, false);
              summary.logs.push(name + ' comment/add code=' + addR.code + ' msg=' + addR.msg);
              if (addR.http === 200 && okCode(addR.code)) {
                commentLog.ids.push(task.id);
                st.commentLog = commentLog;
                saveState(st);
                results.push(name + '：评论已提交，待审核（T+1 发放奖励）');
              } else {
                results.push(name + '：评论提交失败（' + (addR.msg || addR.code) + '）');
              }
            }
          } else {
            results.push(name + '：暂不支持自动完成该事件类型（eventCode=' + ec + '）');
          }
          await sleepMs(1200);
        }
      }
      return { abort: false, lines: results };
    }

    function findTaskById(body, id) {
      if (!Array.isArray(body)) return null;
      for (var i = 0; i < body.length; i++) if (Number(body[i].id) === Number(id)) return body[i];
      return null;
    }

    async function runMainTask() {
      var t0 = Date.now();
      var params = getParams();
      var st = loadState();

      if (params.login) st.loginName = String(params.login);
      if (params.pwdmd5 && /^[0-9a-fA-F]{32}$/.test(params.pwdmd5)) st.pwdMd5 = params.pwdmd5.toLowerCase();
      if (params.pwd) st.pwdMd5 = md5Hex('20150727*' + String(params.pwd)).toLowerCase();
      if (params.login || params.pwd || params.pwdmd5) saveState(st);

      if (!st.token) {
        notifyUnified(APP_NAME, 'CK 未获取', '请打开无忧行 App 进入「我的/任务中心」（MitM 与重写需生效），脚本会自动抓取 CK；无需手动填 CK');
        return;
      }

      var summary = { logs: [], refreshed: false };
      summary.logs.push('开始执行，CK 更新时间=' + (st.tokenUpdatedAt ? new Date(Number(st.tokenUpdatedAt)).toISOString() : '未知'));

      var ka = await keepAliveToken(st.token);
      summary.logs.push('autoLogin 保活返回 code=' + ka.code + ' msg=' + (ka.msg || ''));

      var probe = await withTokenGuard(st, function (tk) { return callApp('/api/service/v1/mission/sign/querySign', {}, false, tk); }, summary, 'CK 有效性探测');
      if (probe.__fatalToken) {
        var rfReason = probe.reason ? String(probe.reason.reason || probe.reason) : '';
        notifyUnified(APP_NAME, 'CK 已失效', 'token 已过期且' + (st.loginName && st.pwdMd5 ? '自动重登未通过（' + rfReason + '）' : '尚未学习到密码凭据（非密码登录方式）') + '，请打开无忧行 App 登录/进入任务中心，QX 会自动更新 CK', summary.logs.join('\n'));
        return;
      }
      summary.logs.push('CK 探测通过，querySign code=' + probe.code);
      if (params.login && params.pwd) {
        summary.logs.push('已按 URL 参数生成加盐密码 MD5 凭据');
      }
      if (params.refresh !== '0' && st.loginName && st.pwdMd5 && (!st.lastRefreshAt || Date.now() - Number(st.lastRefreshAt) > 5 * 86400 * 1000)) {
        var stNow = loadState();
        var proRf = await refreshTokenByPwd(stNow);
        if (proRf.ok) { st.token = stNow.token; summary.refreshed = true; summary.logs.push('周期性主动刷新 CK 成功'); }
        else summary.logs.push('周期性主动刷新未成功，继续使用当前有效 token');
      }

      var bal0 = await callApp('/api/service/member/v1/expireRewardQuery', {}, false, st.token);
      var coin0 = getBalanceBody(bal0).tripcoins;
      if (typeof coin0 === 'number') summary.logs.push('开始无忧币=' + coin0);

      var signRes = await doSign(st, summary);
      var taskRes = { abort: false, lines: [] };
      if (!signRes.abort) taskRes = await doTasks(st, params, summary);

      if (!taskRes.abort) await claimUnclaimed(st, summary);

      var bal1 = await callApp('/api/service/member/v1/expireRewardQuery', {}, false, st.token);
      var coin1 = getBalanceBody(bal1).tripcoins;
      var lines = [];
      lines.push(summary.signLine || '签到未执行');
      if (taskRes.lines && taskRes.lines.length) lines = lines.concat(taskRes.lines);
      if (summary.claimLine) lines.push(summary.claimLine);
      if (typeof coin1 === 'number') {
        var delta = (typeof coin0 === 'number') ? (coin1 - coin0) : null;
        lines.push('无忧币余额：' + coin1 + (delta !== null ? '（本次' + (delta >= 0 ? '+' : '') + delta + '）' : ''));
      }
      if (summary.refreshed) lines.push('CK 已自动刷新');
      summary.logs.push(lines.join('；'));
      summary.logs.push('总耗时 ' + ((Date.now() - t0) / 1000).toFixed(1) + 's');
      var detailStr = summary.logs.join('\n');
      notifyUnified(APP_NAME, (summary.aborted || taskRes.abort) ? '部分完成（CK 失效）' : '每日任务执行完成', lines.join('\n'), detailStr);
    }


    (function () {
      try {
        var url = (typeof $request !== 'undefined' && $request && $request.url) ? String($request.url) : '';
        if (url) {
          if (/\/api\/userCenter\/v3\/signIn(?:\?|$)/.test(url) && $request.body !== undefined) {
            handleCaptureBody(url, $request.body);
          } else {
            handleCaptureHeader(url);
          }
          return;
        }
        runMainTask().then(function () {
          finishOnce();
        }, function (err) {
          try { notifyUnified(APP_NAME, '执行异常', String(err && err.message || err)); } catch (e) {}
          finishOnce();
        });
      } catch (e) {
        try { notifyUnified(APP_NAME, '执行异常', String(e && e.message || e)); } catch (e2) {}
        finishOnce();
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
