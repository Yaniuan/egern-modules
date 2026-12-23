const OPEN_BASE_URL = 'https://open.ys7.com';
const VIRTUAL_STATUS_URL = 'http://ezviz-capture.egern/status';
const VIRTUAL_CAPTURE_URL = 'http://ezviz-capture.egern/capture';

const DEFAULT_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const HTTP_TIMEOUT_MS = 20000;

const SETTINGS = {
  captureEnabled: 'EZVIZ_CAPTURE_ENABLED',
  captureNotify: 'EZVIZ_CAPTURE_NOTIFY',
  authEnv: 'EZVIZ_AUTH',
  appKeyEnv: 'EZVIZ_APP_KEY',
  appSecretEnv: 'EZVIZ_APP_SECRET',
  deviceSerial: 'EZVIZ_DEVICE_SERIAL',
  channelNo: 'EZVIZ_CHANNEL_NO',
  policy: 'EZVIZ_POLICY',
  syncCode: 'EZVIZ_SYNC_CODE',
  syncUrl: 'EZVIZ_SYNC_URL',
};

const SYNC_MODULE_ID = 'ezviz-capture';
const DEFAULT_SYNC_URL = 'https://davflare.anixuan.org';
const SYNC_SCHEMA_VERSION = 1;
const SYNC_HTTP_TIMEOUT_MS = 8000;

const KEYS = {
  lastResult: 'ezviz.last_result',
  lastSuccess: 'ezviz.last_success',
  lastStats: 'ezviz.last_stats',
  syncStatus: 'ezviz.sync_status',
  lastSyncedSig: 'ezviz.last_synced_sig',
};

function settingEnabled(ctx, name, fallback = true) {
  const v = ctx?.env?.[name];
  if (v == null || String(v).trim() === '') return fallback;
  return !['false', '0', 'no', 'off'].includes(String(v).trim().toLowerCase());
}

function getEnvString(ctx, name) {
  const v = ctx?.env?.[name];
  return typeof v === 'string' ? v.trim() : String(v ?? '').trim();
}

function firstHeader(headers, name) {
  if (!headers) return '';
  try {
    if (typeof headers.get === 'function') {
      const v = headers.get(name);
      if (v) return String(v).trim();
    }
    const lower = name.toLowerCase();
    const k = Object.keys(headers).find((x) => x.toLowerCase() === lower);
    const v = k ? headers[k] : '';
    return Array.isArray(v) ? String(v[0] ?? '') : String(v ?? '');
  } catch { return ''; }
}

async function storageGet(ctx, key, fallback = '') {
  if (!ctx?.storage || typeof ctx.storage.get !== 'function') return fallback;
  try { const v = await Promise.resolve(ctx.storage.get(key)); return v == null ? fallback : String(v); } catch { return fallback; }
}

async function storageSet(ctx, key, value) {
  if (!ctx?.storage || typeof ctx.storage.set !== 'function') return;
  try { await Promise.resolve(ctx.storage.set(key, String(value ?? ''))); } catch { /* ignore */ }
}

async function readJSON(ctx, key, fallback) {
  if (!ctx?.storage) return fallback;
  try {
    if (typeof ctx.storage.getJSON === 'function') {
      const v = await Promise.resolve(ctx.storage.getJSON(key));
      return v == null ? fallback : v;
    }
    const raw = await storageGet(ctx, key, '');
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}

async function writeJSON(ctx, key, value) {
  if (!ctx?.storage) return;
  try {
    if (typeof ctx.storage.setJSON === 'function') {
      await Promise.resolve(ctx.storage.setJSON(key, value));
      return;
    }
    await storageSet(ctx, key, JSON.stringify(value));
  } catch { /* ignore */ }
}

function safeNotify(ctx, opts) {
  if (ctx && typeof ctx.notify === 'function') { try { ctx.notify(opts); } catch { /* ignore */ } }
}

function parseJsonSafe(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

async function readBodyTextSafe(msg) {
  if (!msg) return '';
  if (typeof msg.text === 'function') { try { return await msg.text(); } catch { /* fall through */ } }
  if (typeof msg.json === 'function') { try { const p = await msg.json(); return p == null ? '' : JSON.stringify(p); } catch { return ''; } }
  return typeof msg.body === 'string' ? msg.body : '';
}

function isHttpSuccess(resp) {
  const s = Number(resp?.status);
  return Number.isFinite(s) && s >= 200 && s < 300;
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

function escapeHtml(v) {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function redactSecrets(text, appKey = '', appSecret = '', accessToken = '', syncCode = '') {
  let out = String(text ?? '');
  for (const s of [appKey, appSecret, accessToken, syncCode]) {
    if (s && out.includes(s)) out = out.split(s).join('***');
  }
  return out;
}

function sanitizeMessage(raw, fallback = '未知错误') {
  return (String(raw ?? '').trim() || fallback)
    .replace(/(appKey|appSecret|accessToken)\s*[=:]\s*[^;\s,&"']+/gi, '$1=***')
    .slice(0, 220);
}

function encodeForm(obj) {
  return Object.entries(obj)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
}

export function parseEzvizAuth(ctx) {
  const combined = getEnvString(ctx, SETTINGS.authEnv);
  if (combined) {
    const sep = combined.includes('&') ? '&' : (combined.includes(';') ? ';' : '');
    if (sep) {
      const idx = combined.indexOf(sep);
      const appKey = combined.slice(0, idx).trim();
      const appSecret = combined.slice(idx + 1).trim();
      if (appKey && appSecret) return { appKey, appSecret };
    }
  }
  const appKey = getEnvString(ctx, SETTINGS.appKeyEnv);
  const appSecret = getEnvString(ctx, SETTINGS.appSecretEnv);
  return (appKey && appSecret) ? { appKey, appSecret } : null;
}

function getSyncConfig(ctx) {
  const code = getEnvString(ctx, SETTINGS.syncCode);
  if (!code) return null;
  const rawUrl = getEnvString(ctx, SETTINGS.syncUrl) || DEFAULT_SYNC_URL;
  return /^https?:\/\//i.test(rawUrl) ? { baseUrl: rawUrl.replace(/\/+$/, ''), code, moduleId: SYNC_MODULE_ID } : null;
}

function normalizeUsableSuccessRecord(record) {
  if (!record || typeof record !== 'object' || record.ok !== true) return null;
  const hasDate = typeof record.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(record.date) && Number.isFinite(Date.parse(`${record.date}T00:00:00+08:00`));
  const hasAt = typeof record.at === 'string' && Number.isFinite(Date.parse(record.at));
  return hasDate || hasAt ? record : null;
}

function sanitizeSyncSuccessRecord(record, auth = null, secret = '') {
  const valid = normalizeUsableSuccessRecord(record);
  if (!valid) return null;
  const atMs = typeof valid.at === 'string' ? Date.parse(valid.at) : NaN;
  const hasDate = typeof valid.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valid.date) && Number.isFinite(Date.parse(`${valid.date}T00:00:00+08:00`));
  const date = hasDate ? valid.date : (Number.isFinite(atMs) ? formatUtc8(atMs).slice(0, 10) : '');
  const at = Number.isFinite(atMs) ? new Date(atMs).toISOString() : new Date(`${date}T00:00:00+08:00`).toISOString();
  return {
    at, date, ok: true,
    status: typeof valid.status === 'string' && valid.status ? valid.status : 'success',
    message: redactSecrets(sanitizeMessage(valid.message, ''), auth?.appKey, auth?.appSecret, '', secret),
  };
}

function sanitizeSyncStats(stats) {
  if (!stats || typeof stats !== 'object' || Array.isArray(stats)) return null;
  const clean = {};
  if (typeof stats.serial === 'string' && stats.serial.trim()) clean.serial = stats.serial.trim().slice(0, 64);
  if (typeof stats.channelNo === 'string' || typeof stats.channelNo === 'number') clean.channelNo = String(stats.channelNo).slice(0, 8);
  if (typeof stats.picUrl === 'string' && /^https?:\/\//i.test(stats.picUrl)) clean.picUrl = stats.picUrl.trim().slice(0, 512);
  return Object.keys(clean).length > 0 ? clean : null;
}

function sanitizeSyncResultRecord(record, auth = null, secret = '') {
  if (!record || typeof record !== 'object') return null;
  const atMs = typeof record.at === 'string' ? Date.parse(record.at) : NaN;
  const hasDate = typeof record.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(record.date) && Number.isFinite(Date.parse(`${record.date}T00:00:00+08:00`));
  if (!hasDate && !Number.isFinite(atMs)) return null;
  const date = hasDate ? record.date : formatUtc8(atMs).slice(0, 10);
  const at = Number.isFinite(atMs) ? new Date(atMs).toISOString() : new Date(`${date}T00:00:00+08:00`).toISOString();
  return {
    at,
    date,
    ok: record.ok === true,
    status: typeof record.status === 'string' && record.status ? record.status : (record.ok === true ? 'success' : 'error'),
    message: redactSecrets(sanitizeMessage(record.message, ''), auth?.appKey, auth?.appSecret, '', secret),
  };
}

function computeLocalSyncSignature(lastSuccess, lastResult = null) {
  const s = normalizeUsableSuccessRecord(lastSuccess);
  const r = lastResult && typeof lastResult === 'object' ? lastResult : null;
  const sKey = s ? (Number.isFinite(Date.parse(s.at || '')) ? new Date(Date.parse(s.at)).toISOString() : String(s.date || '')) : '';
  const rKey = r ? `${r.ok === true ? '1' : '0'}:${r.status || ''}:${Number.isFinite(Date.parse(r.at || '')) ? new Date(Date.parse(r.at)).toISOString() : String(r.date || '')}` : '';
  if (!sKey && !rKey) return '';
  return `${sKey}|${rKey}`;
}

export async function pullRemoteCache(ctx, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.get !== 'function') return { used: false, updatedLocal: false, unauthorized: false, reason: 'unconfigured' };
  try {
    const resp = await ctx.http.get(`${config.baseUrl}/api/egern/sync?module=${encodeURIComponent(config.moduleId)}`, {
      headers: { Authorization: `Bearer ${config.code}`, 'X-Egern-Code': config.code, Accept: 'application/json' },
      timeout: SYNC_HTTP_TIMEOUT_MS,
    });
    const status = Number(resp?.status);
    if (status === 401 || status === 403) { await storageSet(ctx, KEYS.syncStatus, 'unauthorized'); return { used: false, updatedLocal: false, unauthorized: true, reason: 'unauthorized' }; }
    if (!isHttpSuccess(resp)) return { used: false, updatedLocal: false, unauthorized: false, reason: status === 404 ? 'not_found' : `http_${status || 'error'}` };
    const parsed = parseJsonSafe(await readBodyTextSafe(resp));
    const payload = (parsed?.ok === true && parsed?.data && typeof parsed.data === 'object') ? parsed.data : parsed;
    if (!payload || payload.version !== SYNC_SCHEMA_VERSION) return { used: false, updatedLocal: false, unauthorized: false, reason: 'invalid_snapshot' };
    const auth = parseEzvizAuth(ctx);
    const lastSuccess = sanitizeSyncSuccessRecord(payload.lastSuccess, auth, config.code);
    const lastResult = sanitizeSyncResultRecord(payload.lastResult, auth, config.code);
    const lastStats = sanitizeSyncStats(payload.lastStats);
    if (!lastSuccess && !lastResult) return { used: false, updatedLocal: false, unauthorized: false, reason: 'invalid_snapshot' };
    const localSuccess = normalizeUsableSuccessRecord(await readJSON(ctx, KEYS.lastSuccess, null));
    let updatedLocal = false;
    if (lastSuccess) {
      const remoteTs = Date.parse(lastSuccess.at);
      const localTs = localSuccess?.at ? Date.parse(localSuccess.at) : -Infinity;
      if (!localSuccess || remoteTs > localTs) {
        await writeJSON(ctx, KEYS.lastSuccess, lastSuccess);
        if (lastStats) await writeJSON(ctx, KEYS.lastStats, lastStats);
        updatedLocal = true;
      }
    }
    if (lastResult) {
      const localResult = await readJSON(ctx, KEYS.lastResult, null);
      const remoteResTs = Date.parse(lastResult.at);
      const localResTs = localResult?.at ? Date.parse(localResult.at) : -Infinity;
      if (!localResult || remoteResTs > localResTs) {
        await writeJSON(ctx, KEYS.lastResult, lastResult);
        updatedLocal = true;
      }
    }
    await storageSet(ctx, KEYS.syncStatus, 'synced');
    if (updatedLocal) {
      const sig = computeLocalSyncSignature(await readJSON(ctx, KEYS.lastSuccess, null), await readJSON(ctx, KEYS.lastResult, null));
      if (sig) await storageSet(ctx, KEYS.lastSyncedSig, sig);
    }
    return { used: true, updatedLocal, unauthorized: false };
  } catch { return { used: false, updatedLocal: false, unauthorized: false, reason: 'network_error' }; }
}

async function backfillRemoteIfNeeded(ctx, lastSuccess, lastResult = null, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.post !== 'function') return { uploaded: false, reason: 'unconfigured' };
  const sig = computeLocalSyncSignature(lastSuccess, lastResult);
  if (!sig) return { uploaded: false, reason: 'empty_local' };
  if ((await storageGet(ctx, KEYS.lastSyncedSig, '')) === sig) return { uploaded: false, reason: 'already_synced' };
  return pushRemoteCache(ctx, lastSuccess, await readJSON(ctx, KEYS.lastStats, null), nowMs, lastResult);
}

// IMPORTANT: Never upload appKey, appSecret, or accessToken to Davflare.
export async function pushRemoteCache(ctx, lastSuccess = null, lastStats = null, nowMs = Date.now(), lastResult = null) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.post !== 'function') return { uploaded: false, reason: 'unconfigured' };
  const auth = parseEzvizAuth(ctx);
  const cleanSuccess = sanitizeSyncSuccessRecord(lastSuccess, auth, config.code);
  const cleanResult = sanitizeSyncResultRecord(lastResult, auth, config.code);
  const cleanStats = sanitizeSyncStats(lastStats);
  if (!cleanSuccess && !cleanResult) return { uploaded: false, reason: 'empty_payload' };
  const primary = (cleanResult && cleanResult.ok === false) ? cleanResult : (cleanSuccess || cleanResult);
  const payload = {
    meta: {
      date: primary.date,
      summary: primary.message,
      checkedIn: Boolean(cleanSuccess && (!cleanResult || cleanResult.ok !== false)),
      hasAuth: false,
    },
    data: {
      version: SYNC_SCHEMA_VERSION,
      updatedAt: new Date(nowMs).toISOString(),
      date: primary.date,
      lastSuccess: cleanSuccess,
      lastResult: cleanResult,
      lastStats: cleanStats,
    },
  };
  try {
    const resp = await ctx.http.post(`${config.baseUrl}/api/egern/sync?module=${encodeURIComponent(config.moduleId)}`, {
      headers: { Authorization: `Bearer ${config.code}`, 'X-Egern-Code': config.code, 'Content-Type': 'application/json; charset=utf-8', Accept: 'application/json' },
      body: JSON.stringify(payload),
      timeout: SYNC_HTTP_TIMEOUT_MS,
    });
    const status = Number(resp?.status);
    if (status === 401 || status === 403) { await storageSet(ctx, KEYS.syncStatus, 'unauthorized'); return { uploaded: false, unauthorized: true, reason: 'unauthorized' }; }
    if (!isHttpSuccess(resp)) return { uploaded: false, reason: `http_${status || 'error'}` };
    await storageSet(ctx, KEYS.syncStatus, 'synced');
    const sig = computeLocalSyncSignature(cleanSuccess, cleanResult);
    if (sig) await storageSet(ctx, KEYS.lastSyncedSig, sig);
    return { uploaded: true, status };
  } catch { return { uploaded: false, reason: 'network_error' }; }
}

async function postForm(ctx, url, data) {
  const policy = getEnvString(ctx, SETTINGS.policy);
  const resp = await ctx.http.post(url, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': DEFAULT_USER_AGENT },
    body: encodeForm(data),
    timeout: HTTP_TIMEOUT_MS,
    ...(policy ? { policy } : {}),
  });
  return parseJsonSafe(await readBodyTextSafe(resp)) || { code: String(resp?.status || 'net_error'), msg: `HTTP ${resp?.status || '?'}` };
}

async function recordAndNotify(ctx, record, { manual, notifyTitle, notifyBody }) {
  await writeJSON(ctx, KEYS.lastResult, record);
  const lastStats = await readJSON(ctx, KEYS.lastStats, null);
  if (record?.ok === true) {
    await writeJSON(ctx, KEYS.lastSuccess, record);
    await pushRemoteCache(ctx, record, lastStats, Date.now(), record);
  } else {
    await pushRemoteCache(ctx, await readJSON(ctx, KEYS.lastSuccess, null), lastStats, Date.now(), record);
  }
  if (manual || settingEnabled(ctx, SETTINGS.captureNotify)) {
    safeNotify(ctx, { title: notifyTitle || '萤石定时抓拍', body: notifyBody || record.message, sound: record.ok === false, duration: record.ok === false ? 8 : 6 });
  }
  return record;
}

export async function captureSnapshot(ctx, options = {}) {
  const { manual = false, nowMs = Date.now() } = options;
  if (!manual && !settingEnabled(ctx, SETTINGS.captureEnabled)) return { skipped: true, reason: 'disabled' };
  const dateStr = formatUtc8(nowMs).slice(0, 10);
  const atIso = new Date(nowMs).toISOString();
  const auth = parseEzvizAuth(ctx);
  if (!auth) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'missing_auth', message: '未配置 EZVIZ_AUTH（格式：AppKey&Secret）' }, { manual, notifyTitle: '萤石抓拍 · 缺少凭据' });
  }

  let tokenRes;
  try {
    tokenRes = await postForm(ctx, `${OPEN_BASE_URL}/api/lapp/token/get`, { appKey: auth.appKey, appSecret: auth.appSecret });
  } catch (err) {
    const errMsg = redactSecrets(sanitizeMessage(err instanceof Error ? err.message : String(err)), auth.appKey, auth.appSecret);
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'network_error', message: `换取 Token 异常：${errMsg}` }, { manual, notifyTitle: '萤石抓拍 · 网络异常' });
  }
  if (String(tokenRes?.code) !== '200' || !tokenRes?.data?.accessToken) {
    const err = redactSecrets(sanitizeMessage(tokenRes?.msg || tokenRes?.code), auth.appKey, auth.appSecret);
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'auth_expired', message: `换取 Token 失败：${err}` }, { manual, notifyTitle: '萤石抓拍失败' });
  }

  const accessToken = String(tokenRes.data.accessToken);
  const areaDomain = String(tokenRes.data.areaDomain || OPEN_BASE_URL).replace(/\/+$/, '');
  const channelNo = getEnvString(ctx, SETTINGS.channelNo) || '1';
  let serial = getEnvString(ctx, SETTINGS.deviceSerial);

  if (!serial) {
    let listRes;
    try {
      listRes = await postForm(ctx, `${areaDomain}/api/lapp/device/list`, { accessToken, pageStart: 0, pageSize: 10 });
    } catch (err) {
      const errMsg = redactSecrets(sanitizeMessage(err instanceof Error ? err.message : String(err)), auth.appKey, auth.appSecret, accessToken);
      return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'network_error', message: `查询设备列表异常：${errMsg}` }, { manual, notifyTitle: '萤石抓拍 · 网络异常' });
    }
    if (String(listRes?.code) !== '200') {
      const err = redactSecrets(sanitizeMessage(listRes?.msg || listRes?.code), auth.appKey, auth.appSecret, accessToken);
      return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'error', message: `查询设备列表失败：${err}` }, { manual, notifyTitle: '萤石抓拍失败' });
    }
    const devs = Array.isArray(listRes.data) ? listRes.data : [];
    const online = devs.find((d) => String(d?.status) === '1');
    if (!online?.deviceSerial) {
      return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'no_online_device', message: '账号下没有在线摄像头' }, { manual, notifyTitle: '萤石抓拍失败' });
    }
    serial = String(online.deviceSerial);
  }

  let capRes;
  try {
    capRes = await postForm(ctx, `${areaDomain}/api/lapp/device/capture`, { accessToken, deviceSerial: serial, channelNo });
  } catch (err) {
    const errMsg = redactSecrets(sanitizeMessage(err instanceof Error ? err.message : String(err)), auth.appKey, auth.appSecret, accessToken);
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'network_error', message: `抓拍请求异常：${errMsg}` }, { manual, notifyTitle: '萤石抓拍 · 网络异常' });
  }
  if (String(capRes?.code) !== '200' || !capRes?.data?.picUrl) {
    const err = redactSecrets(sanitizeMessage(capRes?.msg || capRes?.code), auth.appKey, auth.appSecret, accessToken);
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'error', message: `抓拍失败：${err}` }, { manual, notifyTitle: '萤石抓拍失败' });
  }

  const picUrl = String(capRes.data.picUrl);
  const stats = { serial, channelNo, picUrl };
  await writeJSON(ctx, KEYS.lastStats, stats);
  const message = `摄像头 ${serial}（通道 ${channelNo}）抓拍成功`;
  return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: true, status: 'success', serial, channelNo, picUrl, message }, {
    manual,
    notifyTitle: '萤石定时抓拍成功',
    notifyBody: `${message}\n${picUrl}`,
  });
}

async function getStatusSnapshot(ctx, nowMs = Date.now(), overrideResult = null) {
  const hasAuth = Boolean(parseEzvizAuth(ctx));
  let lastSuccess = normalizeUsableSuccessRecord(overrideResult?.ok === true ? overrideResult : await readJSON(ctx, KEYS.lastSuccess, null));
  let lastResult = overrideResult || (await readJSON(ctx, KEYS.lastResult, null));
  let stats = await readJSON(ctx, KEYS.lastStats, {}) || {};
  if (!overrideResult && !lastSuccess && getSyncConfig(ctx)) {
    const remote = await pullRemoteCache(ctx, nowMs);
    if (remote.updatedLocal) {
      lastSuccess = normalizeUsableSuccessRecord(await readJSON(ctx, KEYS.lastSuccess, null));
      lastResult = await readJSON(ctx, KEYS.lastResult, null);
      stats = await readJSON(ctx, KEYS.lastStats, {}) || {};
    } else if (lastResult) {
      await backfillRemoteIfNeeded(ctx, null, lastResult, nowMs);
    }
  } else if (!overrideResult && (lastSuccess || lastResult)) {
    await backfillRemoteIfNeeded(ctx, lastSuccess, lastResult, nowMs);
  }
  const successAtMs = lastSuccess?.at ? Date.parse(lastSuccess.at) : NaN;
  const lastAtMs = lastResult?.at ? Date.parse(lastResult.at) : NaN;
  const isAuthExpiredResult = Boolean(
    lastResult && lastResult.ok === false && (lastResult.status === 'auth_expired' || lastResult.status === 'expired')
  );
  const authExpired = Boolean(
    hasAuth &&
    isAuthExpiredResult &&
    (!Number.isFinite(lastAtMs) || !Number.isFinite(successAtMs) || lastAtMs >= successAtMs)
  );
  const hasPic = Boolean(stats.picUrl);
  let badgeLabel = '待抓拍'; let badgeTone = 'warn';
  if (authExpired) { badgeLabel = '凭据失效'; badgeTone = 'error'; }
  else if (lastResult && lastResult.ok === false) { badgeLabel = lastResult.status === 'missing_auth' ? '未配置' : '抓拍异常'; badgeTone = 'error'; }
  else if (lastSuccess) { badgeLabel = '已抓拍'; badgeTone = 'ok'; }
  else if (!hasAuth) { badgeLabel = '未配置'; badgeTone = 'error'; }
  const statsSummary = stats.serial ? `${stats.serial} · CH${stats.channelNo || 1}` : '暂无抓拍设备';
  const lastSuccessTimeShort = Number.isFinite(successAtMs) ? formatUtc8(successAtMs).slice(5) : '--';
  const authStatus = authExpired ? '已失效（请检查或更新 API 凭据）' : hasAuth ? '已配置 API 凭据' : '未配置（请填 EZVIZ_AUTH）';
  const authShortStatus = authExpired ? '已失效' : hasAuth ? '已配置' : '未配置';
  const authTone = authExpired ? 'error' : hasAuth ? 'ok' : 'error';
  return {
    hasAuth, authExpired, hasPic, lastSuccess, lastSuccessTimeShort, badgeLabel, badgeTone,
    authStatus,
    authShortStatus,
    authTone,
    statsSummary,
    picUrl: hasPic ? String(stats.picUrl) : '',
    todayStatusText: authExpired ? 'API 凭据已失效，请检查并更新配置' : (lastSuccess?.message || '暂无抓拍记录'),
    lastSummary: lastResult?.message ? `${lastResult.message} (${formatUtc8(lastAtMs || nowMs)})` : '暂无记录',
    lastSuccessSummary: lastSuccess?.message ? `${lastSuccess.message} (${formatUtc8(successAtMs)})` : '暂无成功记录',
    syncConfigured: Boolean(getSyncConfig(ctx)),
    syncStatus: getSyncConfig(ctx) ? (await storageGet(ctx, KEYS.syncStatus, '') || 'ready') : 'disabled',
  };
}

function renderHtmlPage(title, s, actionResult = null) {
  const banner = actionResult
    ? `<div class="banner ${actionResult.ok ? 'ok' : 'error'}">${escapeHtml(actionResult.message)}</div>`
    : (s.authExpired ? '<div class="banner error">API 凭据已失效，请检查并更新环境变量配置。</div>' : '');
  const dataDate = formatUtc8Seconds(s.lastSuccess?.at ? Date.parse(s.lastSuccess.at) : NaN) || s.lastSuccess?.date || '暂无';
  const picRow = s.picUrl ? `<div class="row"><span class="k">最近抓拍</span><span class="v"><a href="${escapeHtml(s.picUrl)}" target="_blank" rel="noopener">查看图片</a></span></div>` : '';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${escapeHtml(title)}</title>
<style>:root{color-scheme:light dark;--bg:#f6f7fb;--card:#fff;--fg:#111827;--muted:#6b7280;--bd:#e5e7eb;--accent:#0891b2}@media(prefers-color-scheme:dark){:root{--bg:#111318;--card:#1b1f27;--fg:#f3f4f6;--muted:#9ca3af;--bd:#2b313d;--accent:#22d3ee}}body{margin:0;padding:20px 16px;font-family:-apple-system,sans-serif;background:var(--bg);color:var(--fg)}.wrap{max-width:480px;margin:0 auto}.card{background:var(--card);border:1px solid var(--bd);border-radius:14px;padding:18px}h1{font-size:18px;margin:0 0 12px}.banner{padding:10px 12px;border-radius:10px;font-size:14px;font-weight:600;margin-bottom:14px}.banner.ok,.ok{color:#15803d}.banner.ok{background:rgba(21,128,61,.12)}.warn{color:#b45309}.banner.error,.error{color:#b91c1c}.banner.error{background:rgba(185,28,28,.12)}.row{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid var(--bd);font-size:14px}.row:last-of-type{border-bottom:none}.k{color:var(--muted)}.v{text-align:right;font-weight:500}.actions{display:flex;gap:10px;margin-top:16px}a.btn{flex:1;text-align:center;padding:10px;border-radius:10px;text-decoration:none;font-size:14px;font-weight:600;background:var(--accent);color:#fff}a.btn.sec{background:transparent;color:var(--fg);border:1px solid var(--bd)}</style></head>
<body><div class="wrap"><div class="card"><h1>${escapeHtml(title)}</h1>${banner}
<div class="row"><span class="k">抓拍状态</span><span class="v ${escapeHtml(s.badgeTone)}">${escapeHtml(s.badgeLabel)}</span></div>
<div class="row"><span class="k">数据日期</span><span class="v">${escapeHtml(dataDate)}</span></div>
<div class="row"><span class="k">API 凭据</span><span class="v ${escapeHtml(s.authTone)}">${escapeHtml(s.authStatus)}</span></div>
<div class="row"><span class="k">设备信息</span><span class="v">${escapeHtml(s.statsSummary)}</span></div>
${picRow}
<div class="row"><span class="k">上次成功</span><span class="v">${escapeHtml(s.lastSuccessSummary)}</span></div>
<div class="row"><span class="k">最近结果</span><span class="v">${escapeHtml(s.lastSummary)}</span></div>
<div class="actions"><a class="btn" href="${VIRTUAL_CAPTURE_URL}">立即抓拍</a><a class="btn sec" href="${VIRTUAL_STATUS_URL}">刷新状态</a></div>
</div></div></body></html>`;
}

function wantsJsonResponse(ctx) {
  return /[?&]format=json(?:&|$)/i.test(String(ctx?.request?.url || '')) || (/application\/json/i.test(firstHeader(ctx?.request?.headers, 'accept')) && !/text\/html/i.test(firstHeader(ctx?.request?.headers, 'accept')));
}

function sendSyntheticResponse(ctx, payload) {
  return (ctx && typeof ctx.respond === 'function') ? ctx.respond(payload) : { response: payload };
}

const TONES = {
  ok: { bg: { light: '#E7F6EC', dark: '#163522' }, fg: { light: '#15803D', dark: '#4ADE80' } },
  warn: { bg: { light: '#FEF3C7', dark: '#3D2B10' }, fg: { light: '#B45309', dark: '#FBBF24' } },
  error: { bg: { light: '#FEE2E2', dark: '#451A1A' }, fg: { light: '#B91C1C', dark: '#F87171' } },
};

function makeText(text, font, textColor, extra = {}) {
  return { type: 'text', text: String(text), font, textColor, maxLines: 1, minScale: 0.72, ...extra };
}

export async function buildStatusWidget(ctx, nowMs = Date.now(), overrideResult = null) {
  const family = ctx?.widgetFamily || 'systemMedium';
  const snap = await getStatusSnapshot(ctx, nowMs, overrideResult);
  const badgeTone = TONES[snap.badgeTone] || TONES.warn;
  const authTone = TONES[snap.authTone] || TONES.error;
  const refreshAfter = new Date(nowMs + 1800000).toISOString();
  const primaryFg = { light: '#111827', dark: '#F3F4F6' };
  const secondaryFg = { light: '#6B7280', dark: '#9CA3AF' };
  const mutedFg = { light: '#9CA3AF', dark: '#6B7280' };
  const accentFg = { light: '#0891B2', dark: '#22D3EE' };

  if (family === 'accessoryInline') return { type: 'widget', refreshAfter, children: [makeText(`萤石 · ${snap.badgeLabel}`, { size: 'caption1', weight: 'medium' }, primaryFg)] };
  if (family === 'accessoryCircular') return { type: 'widget', refreshAfter, padding: 4, children: [{ type: 'stack', direction: 'column', alignItems: 'center', gap: 1, children: [makeText('萤石', { size: 9.5, weight: 'bold' }, accentFg), makeText(snap.badgeLabel, { size: 9.5, weight: 'semibold' }, badgeTone.fg, { minScale: 0.6 })] }] };
  if (family === 'accessoryRectangular') return { type: 'widget', refreshAfter, padding: 6, gap: 3, children: [{ type: 'stack', direction: 'row', alignItems: 'center', gap: 4, children: [makeText('萤石抓拍', { size: 11, weight: 'bold' }, primaryFg), { type: 'spacer' }, makeText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg)] }, makeText(`设备：${snap.statsSummary}`, { size: 10 }, primaryFg), makeText(`凭据：${snap.authShortStatus}`, { size: 10 }, secondaryFg)] };

  const isSmall = family === 'systemSmall';
  const isLarge = family === 'systemLarge' || family === 'systemExtraLarge';
  const syncBadge = snap.syncConfigured ? (snap.syncStatus === 'synced' ? 'Davflare 已同步' : snap.syncStatus === 'unauthorized' ? 'Davflare 未授权' : 'Davflare 同步') : '';
  const footerLeft = isSmall ? (syncBadge || '免 MITM 抓拍') : (syncBadge ? `定时抓拍 · ${syncBadge}` : '免 MITM · 开放平台 API');
  const rows = isSmall
    ? [makeText(snap.todayStatusText, { size: 11.5, weight: 'semibold' }, badgeTone.fg, { maxLines: 2 }), makeText(`凭据：${snap.authShortStatus}`, { size: 10.5 }, authTone.fg), makeText(snap.statsSummary, { size: 9.5, family: 'Menlo' }, secondaryFg)]
    : [
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('最近抓拍', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.todayStatusText, { size: isLarge ? 13 : 12, weight: 'semibold' }, badgeTone.fg, { textAlign: 'right' })] },
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('API 凭据', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.authShortStatus, { size: isLarge ? 13 : 12, weight: 'semibold' }, authTone.fg, { textAlign: 'right' })] },
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('设备信息', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.statsSummary, { size: isLarge ? 12.5 : 11.5, family: 'Menlo' }, primaryFg, { textAlign: 'right' })] },
        ...(isLarge ? [{ type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('最近执行', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.lastSummary, { size: 12 }, secondaryFg, { textAlign: 'right' })] }] : []),
      ];
  return {
    type: 'widget', refreshAfter,
    padding: isSmall ? [10, 11, 10, 11] : (isLarge ? 14 : [10, 14, 10, 14]),
    gap: isSmall ? 5 : (isLarge ? 10 : 6),
    backgroundColor: { light: '#F6F7FB', dark: '#14161A' },
    children: [
      { type: 'stack', direction: 'row', alignItems: 'center', gap: 6, children: [{ type: 'image', src: 'sf-symbol:camera.fill', color: accentFg, width: isSmall ? 13 : 15, height: isSmall ? 13 : 15 }, makeText(isSmall ? '萤石抓拍' : '萤石定时抓拍', { size: isSmall ? 12 : (isLarge ? 15 : 13.5), weight: 'bold' }, primaryFg), { type: 'spacer' }, { type: 'stack', direction: 'row', alignItems: 'center', padding: [2, 6, 2, 6], borderRadius: 999, backgroundColor: badgeTone.bg, children: [makeText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg)] }] },
      { type: 'stack', direction: 'column', gap: isSmall ? 6 : (isLarge ? 10 : 7), padding: isSmall ? [8, 9, 8, 9] : (isLarge ? [12, 14, 12, 14] : [8, 12, 8, 12]), borderRadius: 12, backgroundColor: { light: '#FFFFFF', dark: '#1E2229' }, children: rows },
      { type: 'spacer' },
      { type: 'stack', direction: 'row', alignItems: 'center', children: [makeText(footerLeft, { size: 10 }, mutedFg), { type: 'spacer' }, makeText(`上次 ${snap.lastSuccessTimeShort}`, { size: 10, family: 'Menlo' }, mutedFg)] },
    ],
  };
}

export default async function (ctx = {}) {
  const mode = ctx?.env?.MODE;
  if (mode === 'notification-test') {
    safeNotify(ctx, { title: '萤石抓拍通知测试', body: 'Egern 通知脚本已成功运行。', sound: false, duration: 8 });
    return { type: 'widget', children: [{ type: 'text', text: '通知测试已发送', font: { size: 'body', weight: 'semibold' }, textColor: '#24352A' }], backgroundColor: '#E8F3EC', padding: 16 };
  }
  if (mode === 'http-status') {
    const isCapture = /\/capture(?:[/?#]|$)/i.test(String(ctx?.request?.url || ''));
    const actionResult = isCapture ? await captureSnapshot(ctx, { manual: true }) : null;
    const snap = await getStatusSnapshot(ctx, Date.now(), actionResult);
    return wantsJsonResponse(ctx)
      ? sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify({ ok: actionResult ? Boolean(actionResult.ok) : true, result: actionResult, status: snap }) })
      : sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: renderHtmlPage('萤石定时抓拍 · 状态', snap, actionResult) });
  }
  if (mode === 'status') return buildStatusWidget(ctx);
  if (mode === 'capture-manual') return buildStatusWidget(ctx, Date.now(), await captureSnapshot(ctx, { manual: true }));
  return captureSnapshot(ctx, { manual: false });
}
