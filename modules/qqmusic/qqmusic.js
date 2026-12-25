/*
 * Egern adapter for QQ音乐 签到与金币领奖.
 * Original logic: ZenmoFeiShi/Qx qqmusic.js
 * The Qx globals below are scoped compatibility shims backed by Egern ctx.
 */

const MODULE_ID = "qqmusic";
const MODULE_NAME = "QQ音乐 签到与金币领奖";
const PREFIX = "QQMUSIC";
const LAST_RESULT_KEY = "qqmusic.legacy.last_result";
const LAST_SUCCESS_KEY = `${MODULE_ID}.last_success`;
const AUTH_CAPTURED_KEY = `${MODULE_ID}.auth_captured`;
const AUTH_UPDATED_AT_KEY = `${MODULE_ID}.auth_updated_at`;
const DAILY_PLAN_KEY = `${MODULE_ID}.daily_plan`;
const CAPTURE_NOTICE_KEY = `${MODULE_ID}.capture_notice_state`;
const SYNC_STATUS_KEY = `${MODULE_ID}.sync_status`;
const LAST_SYNCED_SIG_KEY = `${MODULE_ID}.last_synced_sig`;
const VIRTUAL_STATUS_URL = "https://u6.y.qq.com/__egern/status";
const VIRTUAL_CHECKIN_URL = "https://u6.y.qq.com/__egern/checkin";
const DEFAULT_RANDOM_SCHEDULE = false;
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
    //2026/12/19
    /*
    @Name：QQ音乐 签到与金币领奖
    @Author：TG@ZenMoFiShi
    @Version：2.0.1
    @使用：进入 QQ 音乐金币签到页更新本机登录状态。任务需在客户端完成，只领取已可领的奖励。每轮启动和每次签到、领奖、抽奖前等待 2 秒。
    [rewrite_local]
    ^https:\/\/u6\.y\.qq\.com\/cgi-bin\/musics\.fcg\?(?:[^&]*&)*_webcgikey=GetSignInSummary(?:_[A-Za-z0-9_]+)?(?:&|$) url script-request-body https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/qqmusic.js?v=2.0.1

    [task_local]
    0,5,10,15,20,25,30,35,40,45,50,55 * * * * https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/qqmusic.js?v=2.0.1, tag=QQ音乐全部任务, enabled=true

    [mitm]
    hostname = u6.y.qq.com
    */
    const VERSION = '2.0.1';
    const INTERVAL = 2000;
    const WINDOW_MS = 50000;
    const LOCK = 'qqmusic_qx_lock';
    const QK = 'qqmusic_qx_data';
    const QLOG = 'qqmusic_qx_logs';
    let started = 0, lease = '', day = '';
    const MINI = 'https://u.y.qq.com/cgi-bin/musicu.fcg';
    const APP = 'https://u6.y.qq.com/cgi-bin/musics.fcg';

    function businessDay() {
        return new Date(Date.now() + 28800000).toISOString().slice(0, 10);
    }

    function text(value) {
        return String(value || '').replace(/https?:\/\/[^\s]+/gi, '[链接]').replace(/(?:cookie|authst|authorization|token|musickey|qm_keyst|refresh_key|uin|openid|sign=|bearer)[\s\S]*/gi, '[已隐藏]').replace(/[a-zA-Z0-9_=-]{19,}|\d{7,}/g, '…').replace(/[\r\n\t]+/g, ' ').slice(0, 96);
    }

    function qlog(stage, msg) {
        const line = new Date(Date.now()+28800000).toISOString().slice(0,19).replace('T',' ') + ' [' + stage + '] ' + msg;
        console.log('[QQMusic] ' + line);
        try {
            const old = read(QLOG, []);
            write(QLOG, (Array.isArray(old) ? old.slice(-199) : []).concat(line));
        } catch (_) {}
    }

    function number(x) {
        if (typeof x === 'number' && Number.isFinite(x)) return x;
        return typeof x === 'string' && /^-?\d+$/.test(x) && Number.isFinite(Number(x)) ? Number(x) : null;
    }

    function problem(message, kind) {
        const e = new Error(message);
        e.qq = true;
        e.kind = kind || 'failed';
        return e;
    }

    function errText(e) {
        return e && e.qq ? e.message : '运行异常，未确认结果';
    }

    function decode(response, business) {
        const req = response && response.req_0;
        const value = req && req.data;
        const top = number(response && response.code), code = number(req && req.code);
        const ret = number(value && (value.retCode !== undefined ? value.retCode : value.RetCode !== undefined ? value.RetCode : value.ret));
        if (top !== 0 || code !== 0 || !value || typeof value !== 'object' || (ret !== null && ret !== 0) || (business && ret !== 0)) {
            const msg = text(value && (value.retMsg || value.RetMsg) || req && req.msg);
            const detail = [top,code,ret].map(n => n === null ? '缺失' : n).join('/');
            throw problem('接口返回 ' + detail + (msg ? ' ' + msg : ''));
        }
        return value;
    }

    function remaining() { return WINDOW_MS - (Date.now() - started); }

    function guard(data) {
        if (String($prefs.valueForKey(LOCK)) !== lease || businessDay() !== day) throw problem('运行锁变化或已跨日，留到下轮', 'stop');
        const current = read(QK, null);
        if (!current || String(current.uin) !== String(data.uin) || current.authst !== data.authst) throw problem('登录状态发生变化，请重新运行', 'stop');
    }

    async function pause(label) {
        if (typeof setTimeout !== 'function') throw problem('运行环境不支持定时器，已停止', 'stop');
        if (remaining() < INTERVAL + 2500) throw problem('本轮时间预算已用完，未处理项下轮重新查询', 'later');
        qlog('等待', label + ' · 2 秒');
        await new Promise(resolve => setTimeout(resolve, INTERVAL));
    }

    function fetchJSON(url, body, cookie) {
        if (remaining() < 1000) throw problem('未请求，时间不足，留到下轮', 'later');
        const headers = { 'Content-Type':'application/x-www-form-urlencoded', 'User-Agent':UA, 'Accept':'application/json' };
        if (cookie) headers.Cookie = cookie;
        return new Promise((resolve,reject) => {
            let settled = false;
            const timer = setTimeout(() => finish(problem('请求超时，结果待核对', 'network')), Math.min(9000, remaining()));
            function finish(error, result) {
                if (settled) return;
                settled = true;
                if (typeof clearTimeout === 'function') clearTimeout(timer);
                if (error) reject(error); else resolve(result);
            }
            $task.fetch({url,method:'POST',headers,body:typeof body === 'string' ? body : JSON.stringify(body),opts:{hints:false,redirection:false}}).then(r => {
                const code = number(r && r.statusCode);
                if (!code || code < 200 || code >= 300) {
                    const halt = [401,403,429].includes(code);
                    finish(problem('HTTP ' + (code || '未知'), halt ? 'stop' : 'network'));
                    return;
                }
                try { finish(null,JSON.parse(r.body)); } catch (_) { finish(problem('响应不是有效 JSON', 'network')); }
            }, () => finish(problem('网络异常，结果待核对', 'network')));
        });
    }

    const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) MicroMessenger/8.0 miniProgram";

    function read(key, fallback) {
        try {
            const value = $prefs.valueForKey(key);
            return value ? JSON.parse(value) : fallback;
        } catch (e) {
            return fallback;
        }
    }

    function write(key, value) {
        return $prefs.setValueForKey(JSON.stringify(value), key);
    }

    function cookieMap(headers) {
        const result = {};
        const names = Object.keys(headers || {});
        for (const name of names) {
            if (name.toLowerCase() !== "cookie") continue;
            const parts = String(headers[name] || "").replace(/cookie\s*:\s*/gi, "").split(";");
            for (const part of parts) {
                const index = part.indexOf("=");
                if (index > 0) result[part.slice(0, index).trim()] = part.slice(index + 1).trim();
            }
        }
        return result;
    }

    function requestParts(body) {
        try {
            const data = JSON.parse(body || "{}");
            return Object.keys(data).filter(k => /^req_?\d+$/.test(k)).map(k => data[k]).filter(Boolean);
        } catch (e) {
            return [];
        }
    }

    async function capture() {
        const url = String($request.url || '');
        if (!url.startsWith(APP + '?') || !/[?&]_webcgikey=GetSignInSummary(?:_[A-Za-z0-9_]+)?(?:&|$)/.test(url)) return;
        const cookie = cookieMap($request.headers);
        const parts = requestParts($request.body);
        const authst = cookie.qm_keyst || cookie.qqmusic_key || "";
        const uin = String(cookie.uin || cookie.wxuin || "").replace(/^o/, "");
        if (!parts.some(x => x.method === 'GetSignInSummary')) return;
        const state = read(QK, {}) || {};
        const old = String(state.uin || '') === uin ? state : {};
        if (authst && /^\d+$/.test(uin)) {
            const summary = parts.find(x => x.method === "GetSignInSummary");
            const taskList = parts.find(x => x.method === "GetSignInTaskList");
            const data = {
                uin,
                authst,
                refresh_key: cookie.refresh_key || old.refresh_key || "",
                login_type: cookie.tmeLoginType || old.login_type || "1",
                act_id: summary && summary.param && summary.param.ActID || old.act_id || "Z25hHGi",
                scene_id: taskList && taskList.param && taskList.param.ScenesID || old.scene_id || "2",
                updated_at: Date.now()
            };
            for (const field of ['last_daily','last_refresh_day','lottery_daily','lottery_sign']) if (old[field]) data[field] = old[field];
            const changed = old.authst !== data.authst || old.refresh_key !== data.refresh_key;
            if (write(QK, data) === false) throw problem('登录状态保存失败');
            qlog("凭证", changed ? "登录材料已更新" : "登录材料已校验");
            qlog("凭证", data.refresh_key ? "自动续期材料完整" : "缺少 refresh_key");
        }
    }

    function appComm(data, ct, cv, mesh) {
        return {
            g_tk: hash33(data.authst),
            uin: Number(data.uin),
            format: "json",
            inCharset: "utf-8",
            outCharset: "utf-8",
            notice: 0,
            platform: "h5",
            needNewCode: 1,
            ct: ct === undefined ? 23 : ct,
            cv: cv === undefined ? 0 : cv,
            mesh_devops: mesh || "DevopsBase"
        };
    }

    async function appPost(data, method, requests, options) {
        if (MUTATIONS[method]) await pause(MUTATIONS[method]);
        guard(data);
        const list = Array.isArray(requests) ? requests : [requests];
        const opts = options || {};
        const payload = { comm: appComm(data, opts.ct, opts.cv, opts.mesh) };
        list.forEach((req, index) => payload["req_" + index] = req);
        const body = JSON.stringify(payload);
        const url = APP + "?_webcgikey=" + encodeURIComponent(method) + "&_=" + Date.now() + "&sign=" + zzcSign(body);
        return fetchJSON(url, body, "uin=o" + data.uin + "; qm_keyst=" + data.authst);
    }

    async function refreshKey(data) {
        if (!data.refresh_key) return { ok: false, message: "缺少 refresh_key" };
        qlog("续期", "开始刷新 musickey");
        const response = await fetchJSON(MINI, {
            comm: {
                ct: 24,
                cv: 0,
                format: "json",
                tmeAppID: "qqmusic",
                tmeLoginType: data.login_type || "1",
                uin: Number(data.uin),
                authst: data.authst
            },
            req1: {
                module: "music.login.LoginServer",
                method: "Login",
                param: {
                    str_musicid: data.uin,
                    musicid: Number(data.uin),
                    musickey: data.authst,
                    refresh_key: data.refresh_key,
                    loginMode: 2
                }
            }
        });
        const req = response.req1 || response.req_0;
        const result = req && req.data;
        if (response.code === 0 && req && req.code === 0 && result && result.musickey) {
            guard(data);
            data.authst = result.musickey;
            if (result.refresh_key) data.refresh_key = result.refresh_key;
            data.updated_at = Date.now();
            const state = {};
            for (const key of ['uin','authst','refresh_key','login_type','act_id','scene_id','updated_at','last_daily','lottery_daily','lottery_sign','last_refresh_day']) {
                if (data[key] !== undefined) state[key] = data[key];
            }
            if (write(QK, state) === false) throw problem('续期成功但本机未保存','stop');
            const days = Math.round(Number(result.keyExpiresIn || 0) / 86400);
            qlog("续期", "成功，约 " + days + " 天有效");
            return { ok: true, days };
        }
        const message = '续期被拒绝 code=' + number(req && req.code !== undefined ? req.code : response.code);
        qlog("续期", message);
        return { ok: false, message };
    }

    async function signState(data, actID) {
        const activity = actID || data.act_id || "Z25hHGi";
        const response = await appPost(data, "GetSignInSummary_GetSignInTaskList", [{
            module: "music.actCenter.ActCenterSignNewSvr",
            method: "GetSignInSummary",
            param: { ActID: activity }
        }, {
            module: "music.actCenter.ActCenterSignNewSvr",
            method: "GetSignInTaskList",
            param: { ActID: activity, ScenesID: data.scene_id || "2" }
        }]);
        const summary = response.req_0;
        const tasks = response.req_1;
        if (response.code !== 0 || !summary || summary.code !== 0 || !tasks || tasks.code !== 0) throw problem('签到查询失败：' + [number(response.code),number(summary && summary.code),number(tasks && tasks.code)].join('/'));
        const summaryData = summary.data || {};
        const taskData = tasks.data || {};
        if (summaryData.retCode !== 0 || taskData.retCode !== 0) throw problem('签到状态异常：' + number(summaryData.retCode || taskData.retCode));
        const list = (taskData.TaskListInfo || {}).TaskList || {};
        return {
            info: taskData.Info || summaryData.Info || {},
            tasks: Object.assign({}, list.ContinueTaskList || {}, list.MonthTaskList || {}, list.WeekTaskList || {}, list.YearTaskList || {}, list.AccTaskList || {}, list.ByDayTaskList || {})
        };
    }

    const MUTATIONS = {SignIn:'签到', AwardPrize:'领取签到奖励', UserCoinLottery:'抽奖'};

    function storeDay(data, field) {
        guard(data);
        const state = read(QK, {});
        data[field] = state[field] = day;
        if (write(QK, state) === false) throw problem('签到记录保存失败，请检查本机存储', 'stop');
    }

    async function dailySign(data, actID) {
        const activity = actID || data.act_id || 'Z25hHGi';
        let state = await signState(data, activity), signed = false, count = 0;
        const signedFlag = state.info.IsSignIn;
        if (![true,false,0,1,'0','1'].includes(signedFlag)) throw problem('签到状态不明，未提交');
        if (!Number(signedFlag)) {
            const response = await appPost(data, 'SignIn', {
                module:'music.actCenter.ActCenterSignNewSvr', method:'SignIn',
                param:{ActID:activity, ScenesID:data.scene_id || '2'}
            });
            const result = decode(response, true);
            if (!result.Info || Number(result.Info.IsSignIn) !== 1) throw problem('签到回执未确认');
            signed = true;
            state = await signState(data, activity);
        }
        const seen = new Set();
        for (const task of Object.values(state.tasks)) {
            if (!task || number(task.State) !== 2 || !task.ID || seen.has(String(task.ID))) continue;
            seen.add(String(task.ID));
            const response = await appPost(data, 'AwardPrize', {
                module:'music.actCenter.ActCenterSignNewSvr', method:'AwardPrize',
                param:{ActID:activity,TaskID:task.ID}
            });
            const item = response && response.req_0;
            if (item && item.data && number(item.data.retCode) === 100004) {
                const fresh = await signState(data,activity);
                const same = Object.values(fresh.tasks).find(x => x && String(x.ID) === String(task.ID));
                if (!same || number(same.State) !== 1) throw problem('签到奖励状态待核对（100004）');
                continue;
            }
            decode(response, true);
            count++;
            qlog('签到', '奖励已领取：' + (text(task.Name) || '签到奖励'));
        }
        return (signed ? '签到成功' : '今日已签到') + (count ? '，领取签到奖励 ' + count + ' 次' : '');
    }

    async function lottery(data, stats) {
        const play = { Param:1, Playid:'PR-Lottery-20240408-33489273491' };
        if (data.act_id !== 'Z156KEu' && !today(data.lottery_sign)) {
            stats.daily.push('抽奖活动：' + await dailySign(data, 'Z156KEu'));
            storeDay(data, 'lottery_sign');
        }
        let prior = Infinity;
        while (true) {
            const response = await appPost(data, 'GetCoinUserInfo', {
                module:'music.actCenter.CoinLotterySvr',method:'GetCoinUserInfo',param:play
            }, {mesh:'DevopsLiaoyu'});
            const result = decode(response, false);
            const left = number(result.lotteryRemain);
            if (left === null || left < 0 || !Number.isInteger(left)) throw problem('抽奖剩余次数未知');
            if (!left) break;
            if (left >= prior) throw problem('抽奖剩余次数未减少，暂停处理');
            prior = left;
            const raw = await appPost(data,'UserCoinLottery',{
                module:'music.actCenter.CoinLotterySvr',method:'UserCoinLottery',param:play
            },{mesh:'DevopsLiaoyu'});
            const gift = decode(raw,false);
            if (number(gift.ret) !== 0) throw problem('抽奖结果未确认');
            stats.draws++;
            try {
                const g = typeof gift.lotteryGift === 'string' ? JSON.parse(gift.lotteryGift) : gift.lotteryGift;
                for (const row of g && Array.isArray(g.results) ? g.results : []) {
                    const name = text(row && row.info && row.info.prizeName);
                    if (name) stats.gifts.push(name + '×' + (number(row.num) || 1));
                }
            } catch (_) { qlog('抽奖','回执成功，奖品详情不可读'); }
        }
        storeDay(data, 'lottery_daily');
        qlog('抽奖', '剩余 0 次，本轮抽取 ' + stats.draws + ' 次');
    }

    function excludedTask(task) {
        const text = (task.Name || "") + " " + (task.TaskActTypID || "");
        return /红包雨|集卡|RedPacket/i.test(text);
    }

    function sources() {
        const list = [];
        function add(label, act, module, method, param, options) {
            list.push({label,act,request:{module,method,param},options});
        }
        const floorIds = [193,71,161,123,144,104,347,77];
        for (const id of floorIds) {
            add(id === 193 ? '日常任务' : id === 71 ? '视频进度' : '任务列表' + id, 'Z1NRf2o', 'music.activeCenter.FloorManagerSvr', 'GetFloors', {
                Release:1, PageID:'18NtBy', PersonalityMode:1, FloorIDs:[id]
            },{ct:1,cv:200305,mesh:'DevopsCoinCenter3'});
        }
        const modules = [['定时宝箱','Z1NRf2o','ZGp4ja'],['音响力','1nsAQf','Z1jtHy7']];
        modules.forEach(([label,act,id]) => add(label, act, 'music.activeCenter.ActTaskNewSvr', 'GetTaskModules', {actID:act,taskModuleIDs:[id]}));
        for (const method of ['EatMainPage','SleepMainPage']) add(method === 'EatMainPage' ? '吃饭页' : '睡觉页','GHs5y','music.actCenter.CoinsActiveSvr',method,{PageID:''});
        return list;
    }

    function taskKey(t) { return String(t._actID) + ':' + String(t.ID); }
    function taskTitle(t) { return text(t.Name) || '未命名任务'; }
    function video(t) {
        if ([1003,1004].includes(number(t.Type)) || /视频|看广告|翻倍广告/.test(t.Name || '')) return true;
        try {
            let ext = t.Ext && t.Ext.ActExt;
            if (typeof ext === 'string') ext = JSON.parse(ext);
            return !!(ext && ext.adPos && ext.adPos.ios);
        } catch (_) { return false; }
    }
    function tier(t) { return /^积分中心看视频广告得金币任务/.test(t.Name || ''); }
    function classify(t) {
        if (excludedTask(t)) return 'excluded';
        const s = number(t.State);
        if (s === 2) return 'ready';
        if (s === 3 || (number(t.TaskMaxTimes) > 0 && number(t.TaskFinishTime) >= number(t.TaskMaxTimes))) return 'done';
        if (s !== 1) return 'inactive';
        if (tier(t)) return 'tier';
        if (video(t)) return 'video';
        if (number(t.Type) === 600) return 'timer';
        return 'pending';
    }

    function collect(root,source) {
        const map = new Map();
        let nodes = 0;
        function visit(v,act,depth) {
            if (depth > 30 || ++nodes > 80000) throw problem('任务数据过大，已跳过该组');
            if (typeof v === 'string') {
                if (!/^\s*[\[{]/.test(v)) return;
                try { v = JSON.parse(v); } catch (_) { return; }
            }
            if (!v || typeof v !== 'object') return;
            if (Array.isArray(v)) { for (const x of v) visit(x,act,depth+1); return; }
            const current = v.ActID || v.actID || act;
            if (v.ID && current && v.Type !== undefined && v.State !== undefined && Array.isArray(v.PrizeList)) {
                const task = Object.assign({}, v, {_actID:current,_src:source});
                const k = taskKey(task);
                if (!map.has(k) || number(task.State) === 3 || (number(task.State) === 2 && number(map.get(k).State) !== 3)) map.set(k,task);
            }
            for (const k of Object.keys(v)) if (typeof v[k] === 'object' || typeof v[k] === 'string') visit(v[k], current, depth+1);
        }
        visit(root,source.act,0);
        return map;
    }

    function problemAt(stats,stage,e) {
        if (e && (e.kind === 'stop' || e.kind === 'later')) throw e;
        const msg = stage + '：' + errText(e);
        stats.issues.push(msg);
        qlog('异常',msg);
    }

    async function scan(data,src,stats) {
        const r = await appPost(data,src.request.method,src.request,src.options);
        const value = decode(r,false);
        const group = collect(value,src);
        for (const [key,t] of stats.tasks) if (t._src === src && !group.has(key)) stats.tasks.delete(key);
        for (const [key,t] of group) stats.tasks.set(key,t);
        return group;
    }

    async function queryTasks(data,stats) {
        const list = sources();
        let failures = 0;
        for (const src of list) {
            try { await scan(data,src,stats); failures = 0; }
            catch (e) {
                problemAt(stats,src.label,e);
                if (e.kind === 'network' && ++failures >= 2) throw problem('网络连续异常，本轮停止','stop');
            }
        }
        if (!stats.tasks.size) throw problem('本轮未取得有效任务列表');
        const ordinary = list[0];
        const pending = Array.from(stats.tasks.values()).some(t => t._src === ordinary && classify(t) === 'pending');
        if (pending && remaining() > 12000) {
            qlog('复查','重新核对普通任务进度');
            try { await scan(data,ordinary,stats); } catch (e) { problemAt(stats,'复查日常进度',e); }
        }
    }

    async function completeAllTasks(data,stats) {
        await queryTasks(data,stats);
        const priority = t => video(t) ? 2 : number(t.Type) === 600 ? 1 : 0;
        const queue = Array.from(stats.tasks.values()).filter(t => classify(t) === 'ready').sort((a,b) => priority(a)-priority(b));
        qlog('任务', '去重后 ' + stats.tasks.size + ' 项，可领取 ' + queue.length + ' 项');
        const touched = new Set(), unavailable = new Set();
        for (const initial of queue) {
            const key = taskKey(initial);
            const task = stats.tasks.get(key);
            if (!task || classify(task) !== 'ready' || stats.tried.has(key) || unavailable.has(task._src)) continue;
            const label = taskTitle(task);
            await pause('领奖：' + label);
            let latest;
            try { latest = (await scan(data,task._src,stats)).get(key); }
            catch (e) {
                unavailable.add(task._src);
                problemAt(stats,'领奖前复查 ' + task._src.label,e);
                continue;
            }
            if (!latest || classify(latest) !== 'ready') {
                qlog('跳过',label + '：当前已非可领状态');
                continue;
            }
            if (remaining() < 3200) throw problem('时间不足，剩余可领项下轮继续','later');
            stats.tried.add(key);
            touched.add(latest._src);
            let reply;
            try {
                reply = await appPost(data,'AwardTaskPrize',{
                    module:'music.activeCenter.ActTaskNewSvr',method:'AwardTaskPrize',
                    param:{actID:latest._actID,TaskID:latest.ID}
                });
            } catch (e) {
                if (e.kind === 'stop' || e.kind === 'later') throw e;
                stats.unknown.add(key);
                qlog('待核实', label + '：' + errText(e) + '，本轮不重试');
                continue;
            }
            let result;
            try { result = decode(reply,true); }
            catch (e) { problemAt(stats,'领奖 ' + label,e); continue; }
            const status = result.taskStatusInfo || {};
            const amount = number(result.awardValue);
            const advanced = number(status.State) === 3 || (number(status.TaskFinishTime) !== null && number(latest.TaskFinishTime) !== null && number(status.TaskFinishTime) > number(latest.TaskFinishTime));
            if (!(amount > 0 || result.bAwardPrize === true || advanced)) {
                stats.unknown.add(key);
                qlog('待核实',label + '：回执未确认发奖，本轮不重试');
                continue;
            }
            stats.paid.add(key);
            if (amount > 0) stats.coins += amount;
            if (amount === null) stats.noAmount++;
            Object.assign(latest,status);
            qlog('领奖',label + (amount > 0 ? '：回执 +' + amount + ' 金币' : '：已确认领取，未计金币'));
        }
        for (const src of touched) {
            if (remaining() < 4500) break;
            try {
                const group = await scan(data,src,stats);
                for (const [k,t] of group) {
                    if (stats.unknown.has(k) && classify(t) === 'done') {
                        stats.unknown.delete(k); stats.reconciled++;
                        qlog('核对',taskTitle(t) + '：已是完成状态，无金额回执，不计入本轮金币');
                    }
                }
            } catch (e) { problemAt(stats,'领奖后复查 ' + src.label,e); }
        }
    }

    async function coinBalance(data) {
        const result = decode(await appPost(data,'QueryWithdrawTierInfo',{
            module:'music.adsEarning.PointWithdrawSvr',method:'QueryWithdrawTierInfo',param:{placeholder:''}
        }), false);
        const balance = number(result.pointBalance);
        if (balance === null || balance < 0) throw problem('余额字段缺失');
        return balance;
    }

    function summarize(stats) {
        const counts = {ready:0,pending:0,inactive:0,done:0,video:0,timer:0,excluded:0,tier:0};
        const tiers = new Map();
        for (const [k,t] of stats.tasks) {
            const kind = stats.paid.has(k) ? 'done' : classify(t);
            if (tier(t)) {
                const group = tiers.get(t._actID) || {progress:null,total:null};
                const progress = number(t.Progress), target = number(t.TargetNum);
                if (Number.isSafeInteger(progress) && progress >= 0 && (group.progress === null || progress > group.progress)) group.progress = progress;
                if (Number.isSafeInteger(target) && target > 0 && (group.total === null || target > group.total)) group.total = target;
                tiers.set(t._actID,group);
                if (kind !== 'ready') continue;
            }
            if (kind === 'ready' && stats.tried.has(k)) continue;
            counts[kind]++;
        }
        const parts = ['任务领奖 ' + stats.paid.size + ' 次，回执 +' + stats.coins + ' 金币'];
        if (stats.noAmount) parts.push('其中 ' + stats.noAmount + ' 次未提供金额');
        if (stats.balance !== null) parts.push('余额 ' + stats.balance);
        if (stats.tasks.size) {
            parts.push('待完成 ' + counts.pending + ' · 待计时 ' + counts.timer + ' · 其他视频 ' + counts.video);
            if (!tiers.size) parts.push('累计视频 进度未知');
            for (const g of tiers.values()) {
                if (g.progress === null) parts.push('累计视频 进度未知' + (g.total === null ? '' : '（共 ' + g.total + ' 档）'));
                else parts.push('累计视频 ' + g.progress + '/' + (g.total === null ? '未知' : g.total));
            }
            qlog('状态', '已完成/已领（不含累计视频）' + counts.done + ' · 未开放或状态未知 ' + counts.inactive + ' · 已排除 ' + counts.excluded);
        }
        if (counts.ready) parts.push('留待下轮复查 ' + counts.ready + ' 项');
        if (stats.reconciled) parts.push('另 ' + stats.reconciled + ' 项已完成，未计金额');
        if (stats.unknown.size) parts.push('发奖待核实 ' + stats.unknown.size + ' 项');
        if (stats.draws) parts.push('抽奖 ' + stats.draws + ' 次 ' + stats.gifts.slice(0,4).join('、'));
        parts.push(...stats.daily);
        if (stats.later) parts.push(stats.later);
        if (stats.issues.length) parts.push('异常 ' + stats.issues.length + ' 项：' + stats.issues.slice(0,3).join('；'));
        qlog('汇总',parts.join(' ｜ '));
        if (stats.first || stats.paid.size || stats.draws || stats.daily.length || stats.issues.length || stats.unknown.size || stats.reconciled || stats.later) {
            $notify('QQ音乐 · ' + VERSION, parts[0], parts.slice(1).join('\n'));
        }
    }

    function today(value) {
        if (value === day) return true;
        const now = new Date();
        return now.getTimezoneOffset() === -480 && value === now.toDateString();
    }

    async function run() {
        const data = read(QK, null);
        if (!data || !data.uin || !data.authst) {
            $notify('QQ音乐 · ' + VERSION,'没有本机登录状态','更新并开启 QQ 音乐重写，重开 App 进入金币签到页一次');
            return;
        }
        started = Date.now(); day = businessDay();
        const since = started - Number($prefs.valueForKey(LOCK) || 0);
        if (since >= 0 && since < 120000) { qlog('跳过','上一轮还在运行'); return; }
        lease = String(started);
        if ($prefs.setValueForKey(lease,LOCK) === false) throw problem('无法保存运行锁');
        const stats = {first:!today(data.last_daily),daily:[],tasks:new Map(),tried:new Set(),paid:new Set(),unknown:new Set(),coins:0,noAmount:0,draws:0,gifts:[],issues:[],reconciled:0,balance:null,later:''};
        try {
            qlog('运行','v' + VERSION + ' · 只领取可领任务 · 间隔 2 秒');
            await pause('本轮启动');
            guard(data);
            if (stats.first && !today(data.last_refresh_day)) {
                try {
                    const renew = await refreshKey(data);
                    if (!renew.ok) stats.daily.push('续期未完成，使用当前登录状态查询');
                    else storeDay(data,'last_refresh_day');
                } catch (e) { problemAt(stats,'续期',e); }
            }
            if (stats.first) {
                try {
                    stats.daily.push(await dailySign(data));
                    storeDay(data,'last_daily');
                } catch (e) { problemAt(stats,'签到',e); }
            }
            try { await completeAllTasks(data,stats); }
            catch (e) { problemAt(stats,'任务列表',e); }
            if (!today(data.lottery_daily)) {
                try { await lottery(data,stats); }
                catch (e) { problemAt(stats,'抽奖',e); }
            }
            if (remaining() > 1800) {
                try { stats.balance = await coinBalance(data); }
                catch (e) { problemAt(stats,'余额',e); }
            }
        } catch (e) {
            if (e.kind === 'later') stats.later = errText(e);
            else { stats.issues.push(errText(e)); qlog('停止',errText(e)); }
        } finally {
            try { summarize(stats); qlog('运行','任务结束'); }
            finally { if (String($prefs.valueForKey(LOCK)) === lease) $prefs.removeValueForKey(LOCK); }
        }
    }

    function hash33(text) {
        let hash = 5381;
        for (let i = 0; i < text.length; i++) hash = (hash + (hash << 5) + text.charCodeAt(i)) & 0x7fffffff;
        return hash;
    }

    function rotateLeft(value, bits) {
        return value << bits | value >>> (32 - bits);
    }

    function sha1Hex(text) {
        const input = unescape(encodeURIComponent(text));
        const words = [];
        for (let i = 0; i < input.length; i++) words[i >> 2] = (words[i >> 2] || 0) | input.charCodeAt(i) << (24 - i % 4 * 8);
        words[input.length >> 2] = (words[input.length >> 2] || 0) | 0x80 << (24 - input.length % 4 * 8);
        words[((input.length + 8 >> 6) + 1) * 16 - 1] = input.length * 8;
        let h0 = 0x67452301;
        let h1 = 0xefcdab89;
        let h2 = 0x98badcfe;
        let h3 = 0x10325476;
        let h4 = 0xc3d2e1f0;
        const w = new Array(80);
        for (let offset = 0; offset < words.length; offset += 16) {
            for (let i = 0; i < 80; i++) w[i] = i < 16 ? words[offset + i] || 0 : rotateLeft(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
            let a = h0, b = h1, c = h2, d = h3, e = h4;
            for (let i = 0; i < 80; i++) {
                let f, k;
                if (i < 20) {
                    f = b & c | ~b & d;
                    k = 0x5a827999;
                } else if (i < 40) {
                    f = b ^ c ^ d;
                    k = 0x6ed9eba1;
                } else if (i < 60) {
                    f = b & c | b & d | c & d;
                    k = 0x8f1bbcdc;
                } else {
                    f = b ^ c ^ d;
                    k = 0xca62c1d6;
                }
                const temp = (rotateLeft(a, 5) + f + e + k + w[i]) | 0;
                e = d;
                d = c;
                c = rotateLeft(b, 30);
                b = a;
                a = temp;
            }
            h0 = h0 + a | 0;
            h1 = h1 + b | 0;
            h2 = h2 + c | 0;
            h3 = h3 + d | 0;
            h4 = h4 + e | 0;
        }
        return [h0, h1, h2, h3, h4].map(x => (x >>> 0).toString(16).padStart(8, "0")).join("");
    }

    function bytesToBase64(bytes) {
        const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        let output = "";
        for (let i = 0; i < bytes.length; i += 3) {
            const a = bytes[i], b = i + 1 < bytes.length ? bytes[i + 1] : 0, c = i + 2 < bytes.length ? bytes[i + 2] : 0;
            const value = a << 16 | b << 8 | c;
            output += chars[value >>> 18 & 63] + chars[value >>> 12 & 63];
            output += i + 1 < bytes.length ? chars[value >>> 6 & 63] : "=";
            output += i + 2 < bytes.length ? chars[value & 63] : "=";
        }
        return output;
    }

    function zzcSign(payload) {
        const hash = sha1Hex(payload).toUpperCase();
        const one = [23, 14, 6, 36, 16, 7, 19].map(i => hash[i]).join("");
        const two = [16, 1, 32, 12, 19, 27, 8, 5].map(i => hash[i]).join("");
        const scramble = [89, 39, 179, 150, 218, 82, 58, 252, 177, 52, 186, 123, 120, 64, 242, 133, 143, 161, 121, 179];
        const bytes = scramble.map((value, i) => value ^ parseInt(hash.slice(i * 2, i * 2 + 2), 16));
        return ("zzc" + one + bytesToBase64(bytes).replace(/[\\/+=]/g, "") + two).toLowerCase();
    }

    if (typeof $request !== 'undefined') {
        capture().catch(() => console.log('[QQMusic] 本机登录状态未更新')).finally(() => $done({}));
    } else {
        run().catch(e => {
            qlog('异常',errText(e));
            $notify('QQ音乐 · ' + VERSION, '本轮中止', errText(e));
        }).finally(() => $done());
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
