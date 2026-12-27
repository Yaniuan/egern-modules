/*
 * Egern adapter for 卫岗牛奶签到.
 * Original logic: ZenmoFeiShi/Qx weigang.js (v1.0.0, 2026-12-26)
 * The Qx globals below are scoped compatibility shims backed by Egern ctx.
 */

const MODULE_ID = "weigang";
const MODULE_NAME = "卫岗牛奶签到";
const PREFIX = "WEIGANG";
const LAST_RESULT_KEY = "weigang.legacy.last_result";
const LAST_SUCCESS_KEY = `${MODULE_ID}.last_success`;
const AUTH_CAPTURED_KEY = `${MODULE_ID}.auth_captured`;
const AUTH_UPDATED_AT_KEY = `${MODULE_ID}.auth_updated_at`;
const DAILY_PLAN_KEY = `${MODULE_ID}.daily_plan`;
const CAPTURE_NOTICE_KEY = `${MODULE_ID}.capture_notice_state`;
const SYNC_STATUS_KEY = `${MODULE_ID}.sync_status`;
const LAST_SYNCED_SIG_KEY = `${MODULE_ID}.last_synced_sig`;
const VIRTUAL_STATUS_URL = "https://h5.youzan.com/__egern/weigang/status";
const VIRTUAL_CHECKIN_URL = "https://h5.youzan.com/__egern/weigang/checkin";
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
    const positive = /^(?:签到成功|今日已签到)/.test(item.subtitle) || (!failed && !authExpiredHit && /(?:签到|打卡)\s*(?:成功|完成)|已(?:签到|打卡)|今日已完成|保活成功|领取成功/.test(resultText));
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
    if (saved && isCapture && key === 'weigang_qx_auth_v1') {
      // Only a substantive main-credential change (new sid) counts as a capture
      // update; same-sid cookie merges and seen/meta candidate writes stay silent
      // and must not clear a prior auth_expired state.
      let prevSid = '';
      let nextSid = '';
      try { prevSid = String(JSON.parse(prev || '{}')?.sid || ''); } catch {}
      try { nextSid = String(JSON.parse(valStr || '{}')?.sid || ''); } catch {}
      if (nextSid) {
        storageSet(ctx, AUTH_CAPTURED_KEY, 'true');
        capturedWrites.push(`${key}=${nextSid}`);
        if (prevSid !== nextSid) {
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
    //2026/12/26
    /*
    @Name：卫岗牛奶签到
    @Author：TG@ZenMoFiShi
    @Version：1.0.0
    @Desc：卫岗牛奶微信小程序每日自动签到，核对连签天数与累计签到档位奖励（已发放/发放异常/还差天数），通过 login_ticket 滚动续期会话（30 天），按 appId 与 kdt_id 严格隔离店铺凭证；自动捕获登录态（打开卫岗牛奶小程序进入「我的」或签到页一次即可获取或恢复 CK）
    [rewrite_local]
    ^https:\/\/uic\.youzan\.com\/passport\/ url script-request-header https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/weigang.js?v=1.0.0
    ^https:\/\/uic\.youzan\.com\/passport\/general\/auth\.json url script-response-body https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/weigang.js?v=1.0.0
    ^https:\/\/h5\.youzan\.com\/ url script-request-header https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/weigang.js?v=1.0.0

    [task_local]
    12 8 * * * https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/weigang.js?v=1.0.0, tag=卫岗牛奶, enabled=true

    [MITM]
    hostname = uic.youzan.com, h5.youzan.com
    */
    const WG_NAME = "卫岗牛奶";
    const WG_KEY = "weigang_qx_auth_v1";
    const WG_SEEN_KEY = "weigang_qx_seen_v1";
    const WG_META_KEY = "weigang_qx_meta_v1";
    const WG_APPID = "wx4aecbcde2d174feb";
    const WG_KDT = "93047526";
    const WG_CHECKIN_FALLBACK = "2889270";
    const WG_MP_VER = "2.256.7";
    const WG_UIC = "https://uic.youzan.com";
    const WG_H5 = "https://h5.youzan.com";
    const WG_UA_UIC = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x18005131) NetType/WIFI Language/zh_CN";
    const WG_UA_H5 = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x18005131) NetType/WIFI Language/zh_CN miniProgram/" + WG_APPID;

    function wgLoad(key) {
        try {
            const raw = $prefs.valueForKey(key);
            return raw ? JSON.parse(raw) || {} : {};
        } catch (e) {
            wgLog("读取存储失败：" + key + " -> " + wgErrText(e));
            return {};
        }
    }

    function wgSave(key, obj) {
        try {
            return $prefs.setValueForKey(JSON.stringify(obj || {}), key);
        } catch (e) {
            wgLog("写入存储失败：" + key + " -> " + wgErrText(e));
            return false;
        }
    }

    function wgHdr(headers, name) {
        const h = headers || {};
        const keys = Object.keys(h);
        for (let i = 0; i < keys.length; i++) {
            if (keys[i].toLowerCase() === name.toLowerCase()) return h[keys[i]];
        }
        return undefined;
    }

    function wgErrText(e) {
        if (!e) return "未知错误";
        if (typeof e === "string") return e;
        return String(e.message || e.error || "请求异常").slice(0, 120);
    }

    function wgSafeText(s) {
        let out = String(s === undefined || s === null ? "" : s);
        out = out.replace(/YZ[0-9A-Za-z]{20,}/g, "YZ***");
        out = out.replace(/\b[0-9a-fA-F]{28,40}\b/g, "<hex>");
        out = out.replace(/1[3-9]\d{9}/g, m => m.slice(0, 3) + "****" + m.slice(7));
        out = out.replace(/([?&](?:access_token|accessToken|login_ticket|ticket|sid)=)[^&#\s]+/gi, "$1***");
        return out;
    }

    function wgLog(msg) {
        try { console.log("[" + WG_NAME + "] " + wgSafeText(msg)); } catch (e) { return; }
    }

    function wgNotify(title, subtitle, body, options) {
        wgLog("弹窗通知｜标题=" + title + "｜副标题=" + subtitle);
        wgLog("弹窗正文：\n" + (body || ""));
        try { $notify(title, subtitle, body || "", options || {}); }
        catch (e) { wgLog("弹窗发送失败：" + wgErrText(e)); }
    }

    function wgPathOf(url) {
        try {
            const m = String(url || "").match(/^https?:\/\/([^\/]+)(\/[^?#]*)?/i);
            return m ? m[1] + (m[2] || "/") : String(url || "").split("?")[0];
        } catch (e) {
            return "unknown";
        }
    }

    function wgTail(v) {
        const s = String(v || "");
        return s ? ("尾号" + s.slice(-4)) : "无";
    }

    function wgCookieNamesText(cookieStr) {
        const obj = wgCkParse(cookieStr || "");
        return Object.keys(obj).join(",") || "无";
    }

    function wgSleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    function wgCkParse(str) {
        const out = {};
        String(str || "").split(";").forEach(part => {
            const p = part.trim();
            const i = p.indexOf("=");
            if (i > 0) {
                const k = p.slice(0, i).trim();
                if (k) out[k] = p.slice(i + 1).trim();
            }
        });
        return out;
    }

    function wgCkStr(obj) {
        return Object.keys(obj || {}).map(k => k + "=" + obj[k]).join("; ");
    }

    function wgSetCookieList(headers) {
        const raw = wgHdr(headers, "Set-Cookie");
        if (!raw) return [];
        if (Array.isArray(raw)) return raw.map(x => String(x)).filter(Boolean);
        const s = String(raw);
        return s.split(/,\s*(?=[A-Za-z0-9_][A-Za-z0-9_.-]*=)/).map(x => x.trim()).filter(Boolean);
    }

    function wgMergeSetCookies(cookieStr, headers) {
        const obj = wgCkParse(cookieStr);
        wgSetCookieList(headers).forEach(line => {
            const semi = line.indexOf(";");
            const kv = (semi >= 0 ? line.slice(0, semi) : line).trim();
            const eq = kv.indexOf("=");
            if (eq <= 0) return;
            const k = kv.slice(0, eq).trim();
            const v = kv.slice(eq + 1);
            if ((v === "" && /Max-Age\s*=\s*0|1970/i.test(line)) || k === "guide-relation-params-order") delete obj[k];
            else obj[k] = v;
        });
        return obj;
    }

    function wgPinSessionCookie(cookieObj, sid) {
        const out = {};
        Object.keys(cookieObj || {}).forEach(k => { out[k] = cookieObj[k]; });
        if (sid) out["KDTWEAPPSESSIONID"] = sid;
        return out;
    }

    function wgDropSessionCookies(cookieObj) {
        const out = {};
        Object.keys(cookieObj || {}).forEach(k => {
            if (["KDTSESSIONID", "nobody_sign", "KDTWEAPPSESSIONID"].indexOf(k) < 0) out[k] = cookieObj[k];
        });
        return out;
    }

    function wgQuery(url) {
        const out = {};
        const i = String(url || "").indexOf("?");
        if (i < 0) return out;
        const qs = String(url).slice(i + 1).split("#")[0];
        qs.split("&").forEach(kv => {
            if (!kv) return;
            const eq = kv.indexOf("=");
            const k = eq >= 0 ? kv.slice(0, eq) : kv;
            const v = eq >= 0 ? kv.slice(eq + 1) : "";
            try { out[decodeURIComponent(k.replace(/\+/g, " "))] = decodeURIComponent(v.replace(/\+/g, " ")); }
            catch (e) { out[k] = v; }
        });
        return out;
    }

    function wgBuildQs(params) {
        return Object.keys(params || {}).filter(k => params[k] !== undefined && params[k] !== null && params[k] !== "").map(k => encodeURIComponent(k) + "=" + encodeURIComponent(String(params[k]))).join("&");
    }

    function wgParseJson(s) {
        try { return JSON.parse(String(s || "")); }
        catch (e) {
            wgLog("JSON 解析失败：" + wgErrText(e) + "，文本长度=" + String(s || "").length);
            return null;
        }
    }

    function wgMaskMobile(m) {
        const s = String(m || "");
        if (/^\d{11}$/.test(s)) return s.slice(0, 3) + "****" + s.slice(7);
        if (s.length >= 7) return s.slice(0, 2) + "****" + s.slice(-2);
        return "";
    }

    function wgExtraDataObj(st, bizEnv) {
        const base = st.extraData && typeof st.extraData === "object" ? st.extraData : {};
        const ed = {
            sid: st.sid || "",
            version: st.version || base.version || WG_MP_VER,
            clientType: "weapp-miniprogram",
            client: "weapp",
            bizEnv: bizEnv !== undefined ? bizEnv : (base.bizEnv || "wsc"),
            ftime: Date.now()
        };
        if (base.uuid) ed.uuid = base.uuid;
        return ed;
    }

    function wgPinKdtCookie(cookieStr) {
        const obj = wgCkParse(cookieStr || "");
        obj["_kdt_id_"] = WG_KDT;
        return wgCkStr(obj);
    }

    function wgBodyParams(body) {
        if (!body) return {};
        if (typeof body === "object") return body;
        const str = String(body);
        try {
            const o = JSON.parse(str);
            if (o && typeof o === "object") return o;
        } catch (e) {}
        const out = {};
        str.split("&").forEach(kv => {
            const i = kv.indexOf("=");
            if (i > 0) {
                try { out[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1)); }
                catch (e) { out[kv.slice(0, i)] = kv.slice(i + 1); }
            }
        });
        return out;
    }

    function wgRefererAppId(headers) {
        const ref = String(wgHdr(headers, "Referer") || "");
        const m = ref.match(/servicewechat\.com\/([^\/]+)\//i);
        return m ? m[1] : "";
    }

    function wgIsOurShop(url, headers, body, respData, ed) {
        const q = wgQuery(url);
        const bp = wgBodyParams(body);
        const reqCkObj = wgCkParse(String(wgHdr(headers, "Cookie") || ""));
        const refApp = wgRefererAppId(headers);
        if (refApp && refApp !== WG_APPID) return false;
        const appCandidates = [refApp, q.app_id, q.appId, bp.app_id, bp.appId, ed && ed.app_id, ed && ed.appId, respData && respData.app_id, respData && respData.appId].map(x => String(x || "")).filter(Boolean);
        const kdtCandidates = [q.kdt_id, q.kdtId, bp.kdt_id, bp.kdtId, ed && ed.kdt_id, ed && ed.kdtId, respData && respData.kdtId, respData && respData.kdt_id, reqCkObj._kdt_id_].map(x => String(x || "")).filter(Boolean);
        if (appCandidates.indexOf(WG_APPID) >= 0) return true;
        if (kdtCandidates.indexOf(WG_KDT) >= 0) return true;
        return false;
    }

    function wgBaseParams(st) {
        const p = {
            app_id: WG_APPID,
            kdt_id: WG_KDT,
            appId: WG_APPID,
            kdtId: WG_KDT
        };
        if (st.accessToken) p.access_token = st.accessToken;
        return p;
    }

    function wgHeaders(st, isH5, useCookie, withEd, bizEnv) {
        const appId = st.appId || WG_APPID;
        const h = {
            "User-Agent": isH5 ? WG_UA_H5 : WG_UA_UIC,
            "Accept": "application/json, text/plain, */*",
            "Referer": "https://servicewechat.com/" + appId + "/107/page-frame.html"
        };
        if (withEd !== false && st.sid) h["Extra-Data"] = JSON.stringify(wgExtraDataObj(st, bizEnv));
        if (useCookie && st.cookie) h["Cookie"] = wgPinKdtCookie(st.cookie);
        return h;
    }

    function wgHttp(url, method, headers, body, redirection) {
        const req = {
            url: url,
            method: method || "GET",
            headers: headers || {},
            opts: { hints: false, redirection: !!redirection, "auto-cookie": false }
        };
        if (body !== undefined && body !== null) req.body = typeof body === "string" ? body : JSON.stringify(body);
        const label = (req.method || "GET") + " " + wgPathOf(url);
        return $task.fetch(req).then(r => {
            const stCode = r && r.statusCode || 0;
            const bodyText = r && r.body || "";
            wgLog("网络请求完成：" + label + " -> HTTP " + stCode + "，返回长度=" + bodyText.length);
            return { status: stCode, headers: r && r.headers || {}, body: bodyText };
        }, err => {
            wgLog("网络请求异常：" + label + " -> " + wgErrText(err));
            throw new Error(wgErrText(err));
        });
    }

    async function wgGetJson(url, headers, redirection) {
        const r = await wgHttp(url, "GET", headers, undefined, redirection);
        const obj = wgParseJson(r.body);
        return { status: r.status, headers: r.headers, obj: obj, raw: r.body };
    }

    function wgMergeIntoJar(st, headers) {
        const merged = wgMergeSetCookies(st.cookie || "", headers);
        st.cookie = wgCkStr(wgPinSessionCookie(merged, st.sid));
    }

    function wgIsAuthMsg(code, msg) {
        const m = String(msg || "");
        if (Number(code) === 1000000002 || /已达最大参与次数|已签|已经签/i.test(m)) return false;
        return /token.*(?:invalid|expired|error)|未登录|请先登录|登录失效|登录过期|session.*(?:invalid|expired)|invalid.*session|未授权|授权过期/i.test(m);
    }

    function wgHttpUrlOk(u) {
        return /^https:\/\/h5\.youzan\.com\//i.test(String(u || ""));
    }

    function wgHttpResolve(base, loc) {
        try {
            if (!loc) return "";
            if (/^https:\/\//i.test(loc)) return loc;
            if (loc.indexOf("//") === 0) return "https:" + loc;
            const b = String(base).match(/^(https:\/\/[^\/]+)/);
            if (loc.charAt(0) === "/" && b) return b[1] + loc;
            const path = String(base).split("?")[0].split("#")[0];
            const dir = path.slice(0, path.lastIndexOf("/") + 1);
            return dir + loc;
        } catch (e) {
            return "";
        }
    }

    function wgShouldNotifySid(meta, sid, field, cooldownMs) {
        const now = Date.now();
        const lastSid = meta[field + "Sid"] || "";
        const lastAt = Number(meta[field + "At"] || 0);
        if (sid && lastSid === sid) return false;
        if (now - lastAt < (cooldownMs || 60000)) return false;
        meta[field + "Sid"] = sid || "";
        meta[field + "At"] = now;
        return true;
    }

    function wgCapture() {
        if (typeof $request === "undefined" || !$request) return;
        if (String($request.method || "GET").toUpperCase() === "OPTIONS") return;
        const url = String($request.url || "");
        const hostMatch = url.match(/^https?:\/\/([^\/]+)/i);
        const host = hostMatch ? hostMatch[1].toLowerCase() : "";
        const path = url.split("?")[0].replace(/^https?:\/\/[^\/]+/i, "") || "/";
        const q = wgQuery(url);
        const reqHeaders = $request.headers || {};
        const reqCk = String(wgHdr(reqHeaders, "Cookie") || "");
        const reqCkObj = wgCkParse(reqCk);
        let ed = {};
        const edRaw = wgHdr(reqHeaders, "Extra-Data");
        if (edRaw) {
            const parsed = typeof edRaw === "string" ? wgParseJson(edRaw) : edRaw;
            if (parsed && typeof parsed === "object") ed = parsed;
        }

        const state = wgLoad(WG_KEY);
        const meta = wgLoad(WG_META_KEY);
        const isResp = typeof $response !== "undefined" && $response;
        wgLog("捕获命中：" + (isResp ? "response" : "request") + " " + String($request.method || "GET").toUpperCase() + " " + wgPathOf(url));

        if (host === "uic.youzan.com" && path.indexOf("/passport/") === 0) {
            if (typeof $response !== "undefined" && $response && $response.body) {
                const obj = wgParseJson($response.body);
                const d = obj && Number(obj.code) === 0 ? obj.data : null;
                if (!wgIsOurShop(url, reqHeaders, $request && $request.body, d, ed)) {
                    wgLog("auth 响应非卫岗店铺（appId/kdtId 不匹配），已忽略以防串店");
                    return;
                }
                wgLog("auth 接口响应：code=" + (obj && obj.code) + "，含 sessionId=" + Boolean(d && d.sessionId) + "，含 accessToken=" + Boolean(d && d.accessToken));
                if (d && d.sessionId && d.accessToken) {
                    const sid = String(d.sessionId);
                    wgLog("捕获到登录态：sessionId=" + wgTail(sid) + "，手机号=" + (wgMaskMobile(d.mobile) || "未返回") + "，较原存储是否变化=" + (state.sid !== sid));
                    let jarObj = {};
                    if (state.sid && state.sid !== sid) jarObj = wgDropSessionCookies(wgCkParse(state.cookie || ""));
                    else jarObj = wgCkParse(state.cookie || "");
                    jarObj = wgMergeSetCookies(wgCkStr(jarObj), $response.headers || {});
                    jarObj["KDTWEAPPSESSIONID"] = sid;
                    const next = {
                        sid: sid,
                        accessToken: String(d.accessToken || ""),
                        refreshToken: d.refreshToken ? String(d.refreshToken) : (state.refreshToken || ""),
                        appId: q.app_id || q.appId || state.appId || WG_APPID,
                        kdtId: String(d.kdtId || q.kdt_id || q.kdtId || state.kdtId || WG_KDT),
                        version: ed.version || state.version || WG_MP_VER,
                        extraData: ed.sid !== undefined ? ed : (state.extraData || {}),
                        cookie: wgCkStr(jarObj),
                        mobile: d.mobile || state.mobile || "",
                        nickname: d.nickName || d.nickname || state.nickname || "",
                        userId: d.userId || state.userId || "",
                        checkInId: state.checkInId || "",
                        updatedAt: Date.now(),
                        source: "auth"
                    };
                    wgSave(WG_KEY, next);
                    wgSave(WG_SEEN_KEY, next);
                    if (!state.sid || state.sid !== sid) {
                        if (wgShouldNotifySid(meta, sid, "ckNotify", 5 * 60 * 1000)) {
                            wgSave(WG_META_KEY, meta);
                            const phone = wgMaskMobile(next.mobile);
                            wgNotify(WG_NAME, "登录凭证已自动获取", (phone ? "账号 " + phone + "\n" : "") + "已自动保存并开启会话续期");
                        } else {
                            wgLog("新 sid 已保存，但距上次通知不足冷却时间，本次只更新存储与日志、不重复弹窗");
                        }
                    } else {
                        wgLog("同一 sessionId 再次登录响应，已静默刷新 accessToken/Cookie 到主存储（不重复弹窗）");
                    }
                }
                return;
            }

            if (!wgIsOurShop(url, reqHeaders, $request.body, null, ed)) {
                wgLog("UIC 请求非卫岗店铺（appId/kdtId 不匹配），忽略凭证捕获");
                return;
            }
            const at = String(q.access_token || q.accessToken || "");
            const sid = String(ed.sid || reqCkObj.KDTWEAPPSESSIONID || "");
            wgLog("UIC 请求解析：sid=" + wgTail(sid) + "，accessToken长度=" + at.length + "，请求Cookie键=[" + wgCookieNamesText(reqCk) + "]");
            if (!sid || sid.length < 20) {
                wgLog("未携带有效 sid，已原样放行，不改动存储");
                return;
            }
            const seenJar = wgCkStr(wgPinSessionCookie(reqCkObj, sid));
            const seen = {
                sid: sid,
                accessToken: at || (state.sid === sid ? state.accessToken || "" : ""),
                appId: q.app_id || q.appId || WG_APPID,
                kdtId: String(q.kdt_id || q.kdtId || state.kdtId || WG_KDT),
                version: ed.version || state.version || WG_MP_VER,
                extraData: ed,
                cookie: seenJar,
                checkInId: state.checkInId || "",
                capturedAt: Date.now()
            };
            wgSave(WG_SEEN_KEY, seen);
            if (!state.sid) {
                const initState = Object.assign({}, seen, { mobile: "", nickname: "", userId: "", updatedAt: Date.now(), source: "header" });
                wgSave(WG_KEY, initState);
                if (wgShouldNotifySid(meta, sid, "ckNotify", 5 * 60 * 1000)) {
                    wgSave(WG_META_KEY, meta);
                    wgNotify(WG_NAME, "登录凭证已自动获取", "已自动保存，每日自动签到与续期");
                }
            } else if (state.sid === sid) {
                const mergedCk = {};
                const a = wgCkParse(state.cookie || "");
                const b = reqCkObj;
                Object.keys(a).forEach(k => { mergedCk[k] = a[k]; });
                Object.keys(b).forEach(k => { if (b[k] !== "") mergedCk[k] = b[k]; });
                const next = Object.assign({}, state, {
                    accessToken: at || state.accessToken || "",
                    cookie: wgCkStr(wgPinSessionCookie(mergedCk, sid)),
                    version: ed.version || state.version || WG_MP_VER,
                    extraData: Object.keys(ed).length ? ed : state.extraData || {},
                    updatedAt: Date.now()
                });
                wgSave(WG_KEY, next);
                wgLog("UIC 同 sid 请求：已合并最新 Cookie/Token 到主存储");
            } else {
                wgLog("UIC 新 sid 与当前主存储不同：已存为候选（不直接覆盖主存储，待任务校验 hasLogin 后自动切换）");
            }
            return;
        }

        if (host === "h5.youzan.com") {
            if (!wgIsOurShop(url, reqHeaders, $request.body, null, ed)) return;
            const at = String(q.accessToken || q.access_token || "");
            const sid = String(ed.sid || reqCkObj.KDTWEAPPSESSIONID || "");
            const cid = q.checkinId || q.checkin_id || "";
            if (!sid || sid.length < 20) {
                if (cid && state.sid) {
                    wgSave(WG_KEY, Object.assign({}, state, { checkInId: String(cid) }));
                    wgLog("H5 请求无 sid，但更新到 checkInId=" + cid);
                } else {
                    wgLog("H5 请求无有效 sid，已忽略凭证更新");
                }
                return;
            }
            const seen = {
                sid: sid,
                accessToken: at.length >= 20 ? at : (state.sid === sid ? state.accessToken || "" : ""),
                appId: q.app_id || q.appId || WG_APPID,
                kdtId: String(q.kdt_id || q.kdtId || reqCkObj._kdt_id_ || state.kdtId || WG_KDT),
                version: ed.version || state.version || WG_MP_VER,
                extraData: Object.keys(ed).length ? ed : state.extraData || {},
                cookie: wgCkStr(wgPinSessionCookie(reqCkObj, sid)),
                checkInId: String(cid || state.checkInId || ""),
                capturedAt: Date.now()
            };
            wgSave(WG_SEEN_KEY, seen);
            if (!state.sid) {
                wgSave(WG_KEY, Object.assign({}, seen, { mobile: "", nickname: "", userId: "", updatedAt: Date.now(), source: "h5" }));
                if (wgShouldNotifySid(meta, sid, "ckNotify", 5 * 60 * 1000)) {
                    wgSave(WG_META_KEY, meta);
                    wgNotify(WG_NAME, "登录凭证已自动获取", "已自动保存，每日自动签到与续期");
                }
            } else if (state.sid === sid) {
                const mergedCk = wgCkParse(state.cookie || "");
                Object.keys(reqCkObj).forEach(k => {
                    if (["KDTSESSIONID", "KDTWEAPPSESSIONID", "nobody_sign", "_kdt_id_", "acw_tc"].indexOf(k) >= 0 || mergedCk[k] === undefined) mergedCk[k] = reqCkObj[k];
                });
                wgSave(WG_KEY, Object.assign({}, state, {
                    accessToken: at.length >= 20 ? at : state.accessToken || "",
                    cookie: wgCkStr(wgPinSessionCookie(mergedCk, sid)),
                    checkInId: String(cid || state.checkInId || ""),
                    updatedAt: Date.now()
                }));
                wgLog("H5 同 sid 请求：已合并最新会话 Cookie 到主存储（Cookie键=" + wgCookieNamesText(reqCk) + "）");
            } else {
                wgLog("H5 新 sid 与当前主存储不同：已存为候选 sid=" + wgTail(sid) + "，主存储保持不变");
            }
        }
    }

    async function wgCheckLogin(st, useCookie) {
        try {
            const u = WG_H5 + "/wscaccount/api/authorize/data.json?" + wgBuildQs(wgBaseParams(st));
            const r = await wgGetJson(u, wgHeaders(st, true, useCookie !== false && !!st.cookie, true, "wsc"), false);
            if (r.obj && r.headers) {
                const objCk = wgCkParse(st.cookie || "");
                const hasWeappCk = objCk.KDTWEAPPSESSIONID === st.sid;
                wgMergeIntoJar(st, r.headers);
                if (st.sid && !hasWeappCk) st.cookie = wgCkStr(wgPinSessionCookie(wgCkParse(st.cookie), st.sid));
            }
            const ui = r.obj && Number(r.obj.code) === 0 && r.obj.data ? r.obj.data.userInfo : null;
            if (ui && ui.hasLogin === true) {
                st.mobile = ui.mobile || st.mobile || "";
                st.nickname = ui.nickname || st.nickname || "";
                st.userId = ui.userId || st.userId || "";
                wgLog("登录态校验通过 hasLogin=true：账号=" + (wgMaskMobile(st.mobile) || "已登录") + "，sid=" + wgTail(st.sid));
                return { ok: true, user: ui };
            }
            wgLog("登录态校验未通过：code=" + (r.obj && r.obj.code) + "，hasLogin=" + (ui ? ui.hasLogin : "无") + "，msg=" + ((r.obj && r.obj.msg) || ("HTTP " + r.status)));
            return { ok: false, msg: (r.obj && r.obj.msg) || ("HTTP " + r.status) };
        } catch (e) {
            wgLog("登录态校验异常：" + wgErrText(e));
            return { ok: false, netError: true, msg: wgErrText(e) };
        }
    }

    async function wgRefreshCk(st) {
        wgLog("开始 CK 自动续期：sid=" + wgTail(st.sid) + "，Cookie键=[" + wgCookieNamesText(st.cookie) + "]");
        let ticket = "";
        try {
            const u = WG_UIC + "/passport/api/get-webview-ticket?" + wgBuildQs({
                app_id: st.appId || WG_APPID,
                kdt_id: st.kdtId || WG_KDT,
                access_token: st.accessToken || ""
            });
            const r = await wgGetJson(u, wgHeaders(st, false, true, true, ""), false);
            if (r.headers) wgMergeIntoJar(st, r.headers);
            if (r.obj && Number(r.obj.code) === 0 && r.obj.data && r.obj.data.ticket) {
                ticket = String(r.obj.data.ticket);
                wgLog("get-webview-ticket 成功：已获取新 login_ticket（服务端同时滚动续 30 天 KDTWEAPPSESSIONID）");
            } else {
                wgLog("get-webview-ticket 未返回票据：code=" + (r.obj && r.obj.code) + "，msg=" + ((r.obj && r.obj.msg) || "空返回"));
            }
        } catch (e) {
            wgLog("get-webview-ticket 请求失败：" + wgErrText(e));
        }

        if (ticket) {
            wgLog("使用 login_ticket 刷新 H5 会话 Cookie");
            try {
                const params = {
                    login_ticket: ticket,
                    weappType: "share",
                    weappVersion: st.version || WG_MP_VER,
                    mpVersion: st.version || WG_MP_VER,
                    bizEnv: "wsc",
                    accessToken: st.accessToken || "",
                    kdt_id: st.kdtId || WG_KDT,
                    isWeapp: 1
                };
                if (!st.accessToken && st.sid) params.sid = st.sid;
                let cur = WG_H5 + "/wscuser/scrm/missioncenter?" + wgBuildQs(params);
                for (let hop = 0; hop < 3; hop++) {
                    if (!wgHttpUrlOk(cur)) {
                        wgLog("H5 续期地址非 h5.youzan.com，停止跟随");
                        break;
                    }
                    const r = await wgHttp(cur, "GET", wgHeaders(st, true, true, true, "wsc"), undefined, false);
                    if (r.headers) wgMergeIntoJar(st, r.headers);
                    const scNames = (wgSetCookieList(r.headers) || []).map(x => String(x).split("=")[0]).join(",");
                    const loc = wgHdr(r.headers, "Location") || wgHdr(r.headers, "location") || "";
                    wgLog("H5 续期 hop" + (hop + 1) + "：HTTP " + r.status + "，Set-Cookie键=[" + scNames + "]");
                    if (r.status >= 301 && r.status <= 308 && loc) {
                        const next = wgHttpResolve(cur, String(loc));
                        if (!next || next.indexOf(WG_H5 + "/") !== 0) {
                            wgLog("跳转目标非 h5.youzan.com，停止跟随（会话已由 Extra-Data.sid 保证）");
                            break;
                        }
                        cur = next;
                        wgLog("继续跟随本域跳转：" + wgPathOf(cur));
                        continue;
                    }
                    break;
                }
            } catch (e) {
                wgLog("H5 login_ticket 续期异常（不影响 Extra-Data.sid 鉴权）：" + wgErrText(e));
            }
        } else {
            wgLog("未取得 login_ticket，跳过 H5 票据跳转，直接用现有 Cookie/sid 校验登录态");
        }
        const chk = await wgCheckLogin(st, true);
        wgLog("本轮 CK 续期校验结果：ok=" + chk.ok + (chk.ok ? "" : "，原因=" + (chk.msg || "")));
        return chk;
    }

    function wgPersistTaskState(st, startAt) {
        try {
            const cur = wgLoad(WG_KEY);
            if (cur.sid && st.sid && cur.sid !== st.sid && Number(cur.updatedAt || 0) > Number(startAt || 0)) {
                cur.checkInId = cur.checkInId || st.checkInId || "";
                wgSave(WG_KEY, cur);
                wgLog("任务执行期间捕获到更新的 sid，保留新凭证不被本次旧 sid 覆盖");
                return;
            }
            const next = Object.assign({}, cur, {
                sid: st.sid || cur.sid || "",
                accessToken: st.accessToken || cur.accessToken || "",
                refreshToken: st.refreshToken || cur.refreshToken || "",
                appId: st.appId || cur.appId || WG_APPID,
                kdtId: st.kdtId || cur.kdtId || WG_KDT,
                version: st.version || cur.version || WG_MP_VER,
                extraData: st.extraData || cur.extraData || {},
                cookie: st.cookie || cur.cookie || "",
                mobile: st.mobile || cur.mobile || "",
                nickname: st.nickname || cur.nickname || "",
                userId: st.userId || cur.userId || "",
                checkInId: st.checkInId || cur.checkInId || "",
                lastRefreshAt: st.lastRefreshAt || cur.lastRefreshAt || 0,
                updatedAt: Date.now()
            });
            wgSave(WG_KEY, next);
            if (next.sid) {
                const seen = wgLoad(WG_SEEN_KEY);
                if (!seen.sid || seen.sid === next.sid) wgSave(WG_SEEN_KEY, next);
            }
        } catch (e) {
            wgLog("保存任务状态异常：" + wgErrText(e));
        }
    }

    async function wgEnsureCk(st, seen) {
        if (st.sid || (st.cookie && st.cookie.indexOf("KDTSESSIONID=") >= 0)) {
            const r = await wgRefreshCk(st);
            if (r.ok) {
                st.lastRefreshAt = Date.now();
                return { ok: true, ckStatus: "已自动续期" };
            }
            if (!r.netError) {
                wgLog("票据续期校验未通过，尝试用现有凭证直接校验登录态");
                const direct = await wgCheckLogin(st, true);
                if (direct.ok) {
                    st.lastRefreshAt = Date.now();
                    return { ok: true, ckStatus: "会话有效" };
                }
            } else {
                wgLog("CK 校验遇到网络错误，本轮不判定为凭证失效");
                return { ok: false, network: true, msg: r.msg || "网络请求失败" };
            }
        } else {
            wgLog("本地无主 sid 且无 KDTSESSIONID，进入候选凭证检查");
        }

        const candidates = [];
        if (seen && seen.sid && seen.sid !== st.sid) candidates.push(seen);
        for (let i = 0; i < candidates.length; i++) {
            const c = candidates[i];
            if (c.kdtId && String(c.kdtId) !== WG_KDT) {
                wgLog("跳过非卫岗店铺的候选 sid（候选 kdtId 不匹配）");
                continue;
            }
            const cand = Object.assign({}, st, {
                sid: c.sid,
                accessToken: c.accessToken || "",
                appId: WG_APPID,
                kdtId: WG_KDT,
                cookie: wgPinKdtCookie(c.cookie || ""),
                version: c.version || st.version || WG_MP_VER,
                extraData: c.extraData || {}
            });
            wgLog("尝试候选 sid " + wgTail(c.sid) + " 自动续期并切换");
            const r = await wgRefreshCk(cand);
            if (r.ok) {
                st.sid = cand.sid;
                st.accessToken = cand.accessToken;
                st.cookie = cand.cookie;
                st.version = cand.version;
                st.extraData = cand.extraData;
                st.mobile = cand.mobile || st.mobile || "";
                st.nickname = cand.nickname || st.nickname || "";
                st.userId = cand.userId || st.userId || "";
                st.lastRefreshAt = Date.now();
                wgLog("候选 sid 通过续期与登录校验，已切换保存");
                return { ok: true, ckStatus: "已自动更新登录凭证", switched: true };
            }
            const chk = await wgCheckLogin(cand, true);
            if (chk.ok) {
                st.sid = cand.sid;
                st.accessToken = cand.accessToken;
                st.cookie = cand.cookie;
                st.version = cand.version;
                st.extraData = cand.extraData;
                wgLog("候选 sid 通过直接登录校验，已切换保存");
                return { ok: true, ckStatus: "已自动更新登录凭证", switched: true };
            }
            wgLog("候选 sid 直接校验结果：ok=" + chk.ok);
        }
        wgLog("主凭证与所有候选凭证均未通过 hasLogin 校验");
        return { ok: false, network: false, msg: "登录态已失效" };
    }

    async function wgFetchCheckinId(st) {
        try {
            const u = WG_H5 + "/wscump/checkin/check-in-info.json?" + wgBuildQs(wgBaseParams(st));
            const r = await wgGetJson(u, wgHeaders(st, true, true, true, "wsc"), false);
            if (r.headers) wgMergeIntoJar(st, r.headers);
            if (r.obj && Number(r.obj.code) === 0 && r.obj.data && r.obj.data.checkInId) {
                const cid = String(r.obj.data.checkInId);
                wgLog("动态获取 checkInId 成功：" + cid);
                return cid;
            }
            wgLog("动态获取 checkInId 未成功：code=" + (r.obj && r.obj.code));
        } catch (e) {
            wgLog("获取 checkInId 异常：" + wgErrText(e));
        }
        return "";
    }

    async function wgFetchActivity(st, cid) {
        try {
            const p = Object.assign({}, wgBaseParams(st), { checkinId: cid });
            const u = WG_H5 + "/wscump/checkin/get_activity_by_yzuid_v2.json?" + wgBuildQs(p);
            const r = await wgGetJson(u, wgHeaders(st, true, true, true, "wsc"), false);
            if (r.headers) wgMergeIntoJar(st, r.headers);
            if (r.obj) { r.obj._httpStatus = r.status; return r.obj; }
            return { code: -999, _httpStatus: r.status, msg: r.status ? "HTTP " + r.status : "网络返回为空" };
        } catch (e) {
            wgLog("查询签到状态异常：" + wgErrText(e));
            return { code: -1, _httpStatus: 0, msg: "网络异常：" + wgErrText(e) };
        }
    }

    async function wgSubmitCheckin(st, cid) {
        try {
            wgLog("提交签到请求：GET checkinV2.json，checkInId=" + cid);
            const p = Object.assign({}, wgBaseParams(st), { checkinId: cid });
            const u = WG_H5 + "/wscump/checkin/checkinV2.json?" + wgBuildQs(p);
            const r = await wgHttp(u, "GET", wgHeaders(st, true, true, true, "wsc"), undefined, false);
            if (r.headers) wgMergeIntoJar(st, r.headers);
            const o = wgParseJson(r.body);
            if (o) { o._httpStatus = r.status; return o; }
            return { code: -999, _httpStatus: r.status, msg: r.status ? "HTTP " + r.status : "网络返回为空" };
        } catch (e) {
            wgLog("签到请求网络异常：" + wgErrText(e) + "，稍后回读服务端签到状态确认");
            return { code: -1, _networkError: true, _httpStatus: 0, msg: "网络异常：" + wgErrText(e) };
        }
    }

    async function wgFetchMonth(st, cid) {
        try {
            const now = new Date(Date.now() + 8 * 3600 * 1000);
            const p = Object.assign({}, wgBaseParams(st), {
                checkin_id: cid,
                year: now.getUTCFullYear(),
                month: now.getUTCMonth() + 1
            });
            const u = WG_H5 + "/wscump/checkin/find_checkin_info_by_month.json?" + wgBuildQs(p);
            const r = await wgGetJson(u, wgHeaders(st, true, true, true, "wsc"), false);
            if (r.headers) wgMergeIntoJar(st, r.headers);
            if (r.obj && Number(r.obj.code) === 0 && r.obj.data) return r.obj.data;
            wgLog("月历查询未返回成功数据：code=" + (r.obj && r.obj.code));
        } catch (e) {
            wgLog("月历查询异常：" + wgErrText(e));
        }
        return null;
    }

    async function wgFetchPoints(st) {
        try {
            const u = WG_H5 + "/wscump/integral/user_points.json?" + wgBuildQs(wgBaseParams(st));
            const r = await wgGetJson(u, wgHeaders(st, true, true, true, "wsc"), false);
            if (r.headers) wgMergeIntoJar(st, r.headers);
            if (r.obj && Number(r.obj.code) === 0 && r.obj.data) {
                const d = r.obj.data;
                if (d.current_points !== undefined && d.current_points !== null) return Number(d.current_points);
                if (d.real_points !== undefined && d.real_points !== null) return Number(d.real_points);
            }
            wgLog("积分查询未返回成功数据：code=" + (r.obj && r.obj.code));
        } catch (e) {
            wgLog("积分查询异常：" + wgErrText(e));
        }
        return null;
    }

    function wgPrizeText(prizes) {
        if (!Array.isArray(prizes) || !prizes.length) return "";
        const parts = [];
        prizes.forEach(p => {
            if (!p || typeof p !== "object") return;
            const d = p.desc;
            if (d && typeof d === "object") {
                const mid = d.middle !== undefined ? d.middle : (d.amount !== undefined ? d.amount : "");
                const s = String(d.left || "") + String(mid) + String(d.right || "");
                if (s.trim()) parts.push(s.trim());
            } else if (typeof d === "string" && d.trim()) parts.push(d.trim());
            else {
                const s = p.title || p.name || "";
                if (s) parts.push(String(s));
            }
        });
        return parts.join("、");
    }

    function wgItemLabel(item) {
        if (!item || typeof item !== "object") return "";
        const infos = item.infos && typeof item.infos === "object" ? item.infos : {};
        const kind = typeof item.type === "string" ? item.type : "";
        let label = "";
        const title = typeof infos.title === "string" && infos.title.trim() ? infos.title.trim() : (typeof item.title === "string" ? item.title.trim() : (typeof item.desc === "string" ? item.desc.trim() : ""));
        const amount = infos.amount !== undefined && infos.amount !== null && infos.amount !== "" ? infos.amount : (item.amount !== undefined ? item.amount : "");
        const unit = infos.copyWriting || infos.unit || (kind === "credit" ? "积分" : "");

        if (title) {
            if (/^\d+(?:\.\d+)?$/.test(title) && unit) label = title + unit;
            else label = title;
        } else if (amount !== "") {
            label = String(amount) + String(unit || "");
        } else if (item.points !== undefined && item.points !== null) {
            label = String(item.points) + "积分";
        } else {
            label = kind === "credit" ? "积分" : kind === "coupon" ? "优惠券" : kind === "bonus" ? "赠品" : "奖励";
        }

        if (item.isSuccess === false) {
            const why = String(item.msg || item.failMsg || item.sendFailInfo || "").slice(0, 30);
            label += why ? "（发放失败：" + why + "）" : "（发放失败）";
        }
        return label;
    }

    function wgExtractEarned(d) {
        const out = [];
        if (!d || typeof d !== "object") return out;
        if (Array.isArray(d.list)) {
            d.list.forEach(item => {
                const s = wgItemLabel(item);
                if (s) out.push(s);
            });
        }
        if (!out.length && Array.isArray(d.prizes)) {
            d.prizes.forEach(p => {
                if (p && p.points !== undefined) out.push(String(p.points) + "积分");
                else {
                    const s = wgItemLabel(p || {});
                    if (s) out.push(s);
                }
            });
        }
        if (!out.length && (d.point || d.points)) out.push("+" + String(d.point || d.points) + "积分");
        return out;
    }

    function wgMilestoneLines(act) {
        const lines = [];
        const list = act && Array.isArray(act.rewards) ? act.rewards.slice() : [];
        list.sort((a, b) => (Number(a.duration) || 0) - (Number(b.duration) || 0));
        const days = act && typeof act.continuesDay === "number" && !isNaN(act.continuesDay) ? act.continuesDay : null;
        list.slice(0, 6).forEach(r => {
            const dur = Number(r.duration) || 0;
            const pt = wgPrizeText(r.prize) || r.name || r.title || "";
            const head = dur + "天" + (pt ? " " + pt : "");
            let stTxt = "";
            const fail = typeof r.sendFailInfo === "string" ? r.sendFailInfo.trim() : "";
            if (fail) stTxt = "发放异常（" + fail.slice(0, 24) + "）";
            else if (r.fetched === true || (r.receivedMark && !fail)) stTxt = "已发放";
            else if (days !== null && days >= dur) stTxt = "已达门槛";
            else if (days !== null) stTxt = "差 " + Math.max(0, dur - days) + " 天";
            lines.push(stTxt ? head + "：" + stTxt : head);
        });
        return lines;
    }

    async function wgRunTask() {
        const t0 = Date.now();
        wgLog("======== 开始执行「卫岗牛奶」签到任务 ========");
        try {
            await wgRunTaskInner();
        } catch (e) {
            wgLog("任务抛出未捕获异常：" + wgErrText(e));
            wgNotify(WG_NAME, "执行异常", wgErrText(e));
        } finally {
            wgLog("======== 签到任务结束，总耗时 " + (Date.now() - t0) + " ms ========");
        }
    }

    async function wgRunTaskInner() {
        const startAt = Date.now();
        const saved = wgLoad(WG_KEY);
        const seen = wgLoad(WG_SEEN_KEY);
        const st = Object.assign({
            sid: saved.sid || "",
            accessToken: saved.accessToken || "",
            cookie: saved.cookie || "",
            appId: saved.appId || WG_APPID,
            kdtId: saved.kdtId || WG_KDT,
            version: saved.version || WG_MP_VER,
            extraData: saved.extraData || {},
            mobile: saved.mobile || "",
            nickname: saved.nickname || "",
            userId: saved.userId || "",
            checkInId: saved.checkInId || ""
        });
        st.appId = WG_APPID;
        st.kdtId = WG_KDT;
        st.cookie = wgPinKdtCookie(st.cookie);

        if (!st.sid && seen.sid && (!seen.kdtId || String(seen.kdtId) === WG_KDT)) {
            st.sid = seen.sid;
            st.accessToken = seen.accessToken || st.accessToken;
            st.cookie = seen.cookie || st.cookie;
            st.extraData = seen.extraData || st.extraData;
            wgLog("主存储无 sid，先用捕获缓存中的候选 sid 启动");
        }
        wgLog("本地凭证概况：sid=" + wgTail(st.sid) + "，accessToken=" + (st.accessToken ? "已存" : "无") + "，Cookie长度=" + (st.cookie || "").length + "，候选sid=" + wgTail(seen.sid));

        wgLog("【步骤1】检查并自动续期 CK");
        const ck = await wgEnsureCk(st, seen);
        wgLog("CK 阶段结论：ok=" + ck.ok + "，状态=" + (ck.ckStatus || ck.msg || ""));
        if (!ck.ok) {
            wgPersistTaskState(st, startAt);
            if (ck.network) {
                wgNotify(WG_NAME, "网络请求失败", "登录态校验暂时无法连接服务器：" + (ck.msg || "") + "\n请稍后手动重跑任务");
            } else if (!st.sid) {
                wgNotify(WG_NAME, "未获取到登录凭证", "打开「卫岗牛奶」微信小程序进入「我的」或签到页，脚本会自动捕获凭证。", { "open-url": "weixin://" });
            } else {
                wgNotify(WG_NAME, "登录凭证已失效", "已尝试自动续期与新凭证切换均未通过校验。\n请打开「卫岗牛奶」微信小程序进入「我的」或签到页，脚本会自动获取新凭证。", { "open-url": "weixin://" });
            }
            return;
        }

        wgLog("【步骤2】获取签到活动 ID 与当前签到状态");
        let cid = await wgFetchCheckinId(st);
        if (cid) st.checkInId = cid;
        else {
            cid = st.checkInId || WG_CHECKIN_FALLBACK;
            wgLog("动态 checkInId 不可用，使用" + (st.checkInId ? "缓存" : "内置默认") + "值：" + cid);
        }
        st.checkInId = cid;
        wgLog("本次使用 checkInId=" + cid);

        let actRes = await wgFetchActivity(st, cid);
        if (Number(actRes.code) === 160540418) {
            wgLog("状态查询返回 160540418，刷新 checkInId 后重查一次");
            cid = (await wgFetchCheckinId(st)) || cid;
            st.checkInId = cid;
            actRes = await wgFetchActivity(st, cid);
        }
        if (actRes && Number(actRes.code) !== 0 && (wgIsAuthMsg(actRes.code, actRes.msg) || actRes._httpStatus === 401 || actRes._httpStatus === 403)) {
            wgLog("状态查询提示登录态异常，重新刷新 CK 后重查一次");
            await wgRefreshCk(st);
            actRes = await wgFetchActivity(st, cid);
        }
        wgLog("活动状态返回：code=" + (actRes && actRes.code) + "，msg=" + ((actRes && actRes.msg) || ""));
        if (actRes && actRes.data) {
            wgLog("活动字段：isOpen=" + actRes.data.isOpen + "，isCheckin=" + actRes.data.isCheckin + "，continuesDay(连签)=" + actRes.data.continuesDay + "，cycleTimes(周期)=" + actRes.data.cycleTimes + "，天数档位数量=" + (Array.isArray(actRes.data.rewards) ? actRes.data.rewards.length : 0));
        }

        if (!actRes || Number(actRes.code) !== 0 || !actRes.data) {
            wgPersistTaskState(st, startAt);
            wgNotify(WG_NAME, "获取签到信息失败", (actRes && actRes.msg ? actRes.msg : "未知返回") + (actRes ? "（code=" + actRes.code + "）" : ""));
            return;
        }

        let act = actRes.data;
        let signLine = "";
        let signedBefore = false;
        let earned = [];

        wgLog("【步骤3】执行签到与天数奖励发放核对");
        if (act.isOpen === false) {
            wgLog("活动 isOpen=false，跳过签到");
            signLine = "签到活动未开启或已结束";
        } else if (act.isCheckin === true) {
            wgLog("服务端 isCheckin=true，今日已签，跳过重复提交");
            signedBefore = true;
            signLine = "今日已签到";
        } else {
            wgLog("服务端 isCheckin=false，开始执行签到");
            let res = await wgSubmitCheckin(st, cid);
            if (res && res._networkError) {
                wgLog("签到请求网络异常，800ms 后回读 isCheckin 确认是否已提交成功");
                await wgSleep(800);
                const chk = await wgFetchActivity(st, cid);
                if (chk && Number(chk.code) === 0 && chk.data) {
                    act = chk.data;
                    if (act.isCheckin === true) {
                        res = { code: 0, data: { success: true, list: [] } };
                        wgLog("回读确认服务端已签到成功（网络异常实际已生效）");
                    }
                }
            }

            if (res && Number(res.code) === 160540418) {
                wgLog("签到返回 160540418，刷新 checkInId 并重试一次");
                cid = (await wgFetchCheckinId(st)) || cid;
                st.checkInId = cid;
                actRes = await wgFetchActivity(st, cid);
                if (actRes && Number(actRes.code) === 0 && actRes.data) {
                    act = actRes.data;
                    if (act.isCheckin === true) {
                        signedBefore = true;
                        signLine = "今日已签到";
                    }
                }
                if (!signLine) {
                    res = await wgSubmitCheckin(st, cid);
                }
            }

            if (res && Number(res.code) !== 0 && (wgIsAuthMsg(res.code, res.msg) || res._httpStatus === 401 || res._httpStatus === 403)) {
                wgLog("签到返回登录态异常，刷新 CK 后重试一次");
                await wgRefreshCk(st);
                res = await wgSubmitCheckin(st, cid);
            }
            wgLog("签到结果：code=" + (res && res.code) + "，success=" + (res && res.data ? res.data.success : "无") + "，msg=" + ((res && (res.msg || res.message)) || "") + "，list条数=" + (res && res.data && Array.isArray(res.data.list) ? res.data.list.length : 0));

            if (signLine) {
                earned = [];
            } else if (res && Number(res.code) === 0) {
                const d = res.data || {};
                earned = wgExtractEarned(d);
                await wgSleep(500);
                try {
                    const after = await wgFetchActivity(st, cid);
                    if (after && Number(after.code) === 0 && after.data) {
                        act = after.data;
                        if (d.success === false && act.isCheckin !== true) signLine = "签到未生效（" + (res.msg || "请稍后重试") + "）";
                        else {
                            signLine = "签到成功";
                            if (!earned.length && Array.isArray(act.dailyRewards) && act.dailyRewards[0] && act.dailyRewards[0].desc) earned.push(String(act.dailyRewards[0].desc).replace(/^\+/, ""));
                        }
                    } else if (d.success !== false) {
                        signLine = "签到成功";
                    } else {
                        signLine = "签到未成功：" + (d.msg || res.msg || "服务端未确认");
                    }
                } catch (e) {
                    wgLog("签到后即时复核异常：" + wgErrText(e));
                    signLine = d.success !== false ? "签到成功" : "签到未成功";
                }
            } else {
                const msg = (res && (res.msg || res.message)) || ("code=" + (res ? res.code : -1));
                if (/已签|已经签|签到过|已达最大参与次数|重复签到/i.test(String(msg))) {
                    signedBefore = true;
                    signLine = "今日已签到";
                } else if (Number(res && res.code) === 1000000002 || /userId must be|未注册|注册会员|开通会员/i.test(String(msg))) {
                    signLine = "当前账号未开通该店会员（请先在小程序开通）";
                } else {
                    signLine = "签到失败：" + String(msg).slice(0, 60);
                }
            }
        }

        const extra = await Promise.all([
            wgFetchActivity(st, cid).catch(() => null),
            wgFetchMonth(st, cid),
            wgFetchPoints(st)
        ]);
        const freshAct = extra[0] && Number(extra[0].code) === 0 && extra[0].data ? extra[0].data : null;
        const finalAct = freshAct || act;
        const month = extra[1];
        const points = extra[2];

        wgPersistTaskState(st, startAt);
        wgLog("【步骤4】汇总核对结果并写回存储");
        wgLog("天数奖励档位明细：" + (wgMilestoneLines(finalAct).join("；") || "无"));
        if (month && Array.isArray(month.checkin_date)) wgLog("本月已签天数：" + month.checkin_date.length);
        else wgLog("本月日历数据未获取到，通知中省略该项");
        wgLog("当前积分：" + (points !== null ? points : "未获取到"));
        wgLog("签到结论：" + signLine + "；本次获得：" + (earned.join("、") || "无明细"));

        const cont = finalAct && typeof finalAct.continuesDay === "number" && !isNaN(finalAct.continuesDay) ? finalAct.continuesDay : null;
        const signOk = /签到成功|今日已签到/.test(signLine);
        let sub = signOk ? (signLine.indexOf("签到成功") === 0 ? "签到成功" : "今日已签到") : "签到未完成";
        if (cont !== null) sub += " · 连签 " + cont + " 天";

        const lines = [];
        lines.push("签到：" + signLine.replace(/^签到：/, ""));
        if (earned.length) lines.push("本次获得：" + earned.slice(0, 6).join("、"));

        const ms = wgMilestoneLines(finalAct);
        if (ms.length) lines.push("天数奖励：" + ms.join("；"));

        const tail = [];
        if (month && Array.isArray(month.checkin_date)) tail.push("本月已签 " + month.checkin_date.length + " 天");
        if (typeof points === "number" && !isNaN(points)) tail.push("当前积分 " + points);
        if (tail.length) lines.push(tail.join(" · "));
        lines.push("CK：" + ck.ckStatus);

        wgNotify(WG_NAME, sub, lines.join("\n"));
    }

    if (typeof $request !== "undefined" && $request) {
        try { wgCapture(); } catch (e) { wgLog("捕获脚本处理异常：" + wgErrText(e)); }
        $done({});
    } else {
        wgRunTask().catch(function (e) {
            wgLog("任务兜底异常：" + wgErrText(e));
            wgNotify(WG_NAME, "执行异常", wgErrText(e));
        }).then(function () {
            try { $done(); } catch (e) { wgLog("结束回调异常：" + wgErrText(e)); }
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
