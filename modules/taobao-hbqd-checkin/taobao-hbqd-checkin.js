const H5_MTOP_BASE = 'https://h5api.m.taobao.com';
const MAJORPAGE_API = 'mtop.taobao.irises.hbqd.majorpage';
const MAJORPAGE_VERSION = '1.0';
const TAOCOIN_SIGN_API = 'mtop.taobao.pc.growth.taocoin.pcSign4Sync';
const TAOCOIN_INDEX_API = 'mtop.coingame.town.index.get.pc';
const TAOCOIN_SCENE_QUERY_API = 'mtop.taobao.pentaprism.scene.query';
const TAOCOIN_SCENE_TRIGGER_API = 'mtop.taobao.pentaprism.scene.trigger';
const TAOCOIN_SCENE_AWARD_API = 'mtop.taobao.pentaprism.scene.award';
const TAOCOIN_CLICK_GOODS_API = 'mtop.taobao.pc.growth.clickGoodsAd';
const TAOCOIN_API_VERSION = '1.0';
const TAOCOIN_ORIGIN = 'https://pages.tmall.com';
const TAOCOIN_REFERER = 'https://pages.tmall.com/wow/z/tmtjb/town/home';
const TAOCOIN_TASK_ORIGIN = 'https://huodong.taobao.com';
const TAOCOIN_TASK_REFERER = 'https://huodong.taobao.com/';
const TAOCOIN_PAGE_URL = 'https://huodong.taobao.com/wow/z/tbhome/pc-growth/tao-coin';
const TAOCOIN_PRODUCT_TASK_URL = 'https://huodong.taobao.com/wow/z/tbhome/pc-growth/product-task';
const TAOCOIN_SCENE_ID = '8676';
const TAOCOIN_ASAC_COIN = '2A24A178YUFG02XVGJNZFM';
const TAOCOIN_ASAC_CLICK = '2A24904DS0EK51UNN4AEG5';
const MAX_COIN_TASK_STEPS = 8;
const MAX_COIN_TASK_BUDGET_MS = 18000;
const H5_APP_KEY = '12574478';
const H5_JSV = '2.7.2';
const DEFAULT_PAGE_PARAMS = {
  pageType: 'hbqd2025',
  spmb: '29993575',
  source: '',
  helpWay: '',
};
const VIRTUAL_STATUS_URL = `${H5_MTOP_BASE}/__egern/status`;
const VIRTUAL_CHECKIN_URL = `${H5_MTOP_BASE}/__egern/checkin`;

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 AliApp(TB/10.70.16)';
const DEFAULT_REFERER = 'https://pages-fast.m.taobao.com/wow/z/vip/hbqd5/qd';
const DEFAULT_ORIGIN = 'https://pages-fast.m.taobao.com';
const HTTP_TIMEOUT_MS = 15000;

const COMPANION_COOKIE_KEYS = ['sgcookie', 'unb', 'cookie17', 'skt'];
const CORE_SESSION_COOKIE_KEYS = new Set(['cookie2', ...COMPANION_COOKIE_KEYS]);

const SETTINGS = {
  captureEnabled: 'TAOBAO_CAPTURE',
  captureNotify: 'TAOBAO_CAPTURE_NOTIFY',
  checkinEnabled: 'TAOBAO_CHECKIN_ENABLED',
  coinEnabled: 'TAOBAO_COIN_ENABLED',
  coinTasksEnabled: 'TAOBAO_COIN_TASKS_ENABLED',
  checkinNotify: 'TAOBAO_CHECKIN_NOTIFY',
  randomSchedule: 'TAOBAO_RANDOM_SCHEDULE',
  randomWindow: 'TAOBAO_RANDOM_WINDOW',
  cookieEnv: 'TAOBAO_COOKIE',
  policy: 'TAOBAO_POLICY',
  syncUrl: 'TAOBAO_SYNC_URL',
  syncCode: 'TAOBAO_SYNC_CODE',
};

const SYNC_MODULE_ID = 'taobao-hbqd-checkin';
const DEFAULT_SYNC_URL = 'https://davflare.anixuan.org';
const SYNC_SCHEMA_VERSION = 1;
const SYNC_HTTP_TIMEOUT_MS = 8000;

const KEYS = {
  cookies: 'taobao.hbqd.cookies',
  cookiesUpdatedAt: 'taobao.hbqd.cookies_updated_at',
  pageParams: 'taobao.hbqd.page_params',
  lastResult: 'taobao.hbqd.last_result',
  lastSuccess: 'taobao.hbqd.last_success',
  lastStats: 'taobao.hbqd.last_stats',
  dailyPlan: 'taobao.hbqd.daily_plan',
  captureNoticeState: 'taobao.hbqd.capture_notice_state',
  captureCompleteness: 'taobao.hbqd.capture_completeness',
  syncStatus: 'taobao.hbqd.sync_status',
  lastSyncedSig: 'taobao.hbqd.last_synced_sig',
};
const DEFAULT_RANDOM_WINDOW = '08-11';
const MAX_JITTER_SEC = 14;

function parseRandomWindow(raw) {
  const text = String(raw || '').trim();
  const match = text.match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
  if (match) {
    const startHour = Number(match[1]);
    const endHour = Number(match[2]);
    if (
      Number.isInteger(startHour) &&
      Number.isInteger(endHour) &&
      startHour >= 0 &&
      endHour <= 24 &&
      startHour < endHour
    ) {
      return {
        startHour,
        endHour,
        key: `${String(startHour).padStart(2, '0')}-${String(endHour).padStart(2, '0')}`,
      };
    }
  }
  return { startHour: 8, endHour: 11, key: DEFAULT_RANDOM_WINDOW };
}

function sleepMs(ms) {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

function getUtc8DayStartMs(nowMs) {
  const dateStr = formatUtc8(nowMs).slice(0, 10);
  return Date.parse(`${dateStr}T00:00:00+08:00`);
}

async function getOrCreateDailyPlan(ctx, nowMs, randomFn = Math.random) {
  const todayDate = formatUtc8(nowMs).slice(0, 10);
  const window = parseRandomWindow(getEnvString(ctx, SETTINGS.randomWindow));
  const cached = await readJSON(ctx, KEYS.dailyPlan, null);
  if (
    cached &&
    cached.date === todayDate &&
    cached.window === window.key &&
    Number.isFinite(cached.targetAtMs)
  ) {
    return cached;
  }

  const dayStartMs = getUtc8DayStartMs(nowMs);
  const totalMinutes = (window.endHour - window.startHour) * 60;
  const offsetMin = Math.min(totalMinutes - 1, Math.max(0, Math.floor(randomFn() * totalMinutes)));
  const jitterSec = Math.min(MAX_JITTER_SEC, Math.max(0, Math.floor(randomFn() * (MAX_JITTER_SEC + 1))));
  const targetAtMs = dayStartMs + window.startHour * 3600 * 1000 + offsetMin * 60 * 1000;
  const targetTime = formatUtc8(targetAtMs).slice(11);
  const plan = {
    date: todayDate,
    window: window.key,
    targetAtMs,
    targetTime,
    jitterSec,
  };
  await writeJSON(ctx, KEYS.dailyPlan, plan);
  return plan;
}

function normalizeUsableSuccessRecord(record) {
  if (!record || typeof record !== 'object' || record.ok !== true) return null;
  const hasValidDate = typeof record.date === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(record.date)
    && Number.isFinite(Date.parse(`${record.date}T00:00:00+08:00`));
  const hasValidAt = typeof record.at === 'string' && Number.isFinite(Date.parse(record.at));
  return hasValidDate || hasValidAt ? record : null;
}

function getSyncConfig(ctx) {
  const code = getEnvString(ctx, SETTINGS.syncCode);
  if (!code) return null;

  const rawUrl = getEnvString(ctx, SETTINGS.syncUrl) || DEFAULT_SYNC_URL;
  if (!/^https?:\/\//i.test(rawUrl)) return null;

  const baseUrl = rawUrl.replace(/\/+$/, '');
  return {
    baseUrl,
    code,
    moduleId: SYNC_MODULE_ID,
  };
}

function sanitizeSyncCookies(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const clean = {};
  for (const [key, value] of Object.entries(raw)) {
    const k = String(key || '').trim();
    if (!k || value === null || value === undefined || value === '') continue;
    clean[k] = String(value);
  }
  return Object.keys(clean).length > 0 ? clean : null;
}

function sanitizeSyncPageParams(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const clean = {};
  for (const key of ['pageType', 'spmb', 'source', 'helpWay']) {
    if (typeof raw[key] === 'string') {
      clean[key] = raw[key];
    }
  }
  return Object.keys(clean).length > 0 ? clean : null;
}

function sanitizeOptionalString(value) {
  if (value === null || value === undefined || value === '') return null;
  return String(value);
}

function redactSyncSecret(text, secret) {
  const out = String(text ?? '');
  if (!secret || !out.includes(secret)) return out;
  return out.split(secret).join('***');
}

function sanitizeSyncSuccessRecord(record, secret = '') {
  const valid = normalizeUsableSuccessRecord(record);
  if (!valid) return null;
  const atMs = typeof valid.at === 'string' ? Date.parse(valid.at) : NaN;
  const hasValidDate = typeof valid.date === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(valid.date)
    && Number.isFinite(Date.parse(`${valid.date}T00:00:00+08:00`));
  const date = hasValidDate
    ? valid.date
    : (Number.isFinite(atMs) ? formatUtc8(atMs).slice(0, 10) : '');
  const at = Number.isFinite(atMs)
    ? new Date(atMs).toISOString()
    : new Date(`${date}T00:00:00+08:00`).toISOString();
  const message = redactSyncSecret(sanitizeMessage(valid.message, ''), secret);

  return {
    at,
    date,
    ok: true,
    status: typeof valid.status === 'string' && valid.status ? valid.status : 'success',
    alreadySignedIn: Boolean(valid.alreadySignedIn),
    currentProgress: parseFiniteNumber(valid.currentProgress),
    totalProgress: parseFiniteNumber(valid.totalProgress),
    rewardText: redactSyncSecret(typeof valid.rewardText === 'string' ? valid.rewardText : '', secret),
    amount: parseFiniteNumber(valid.amount),
    cashValue: sanitizeOptionalString(valid.cashValue),
    hongbaoValue: sanitizeOptionalString(valid.hongbaoValue),
    coinStatus: typeof valid.coinStatus === 'string' && valid.coinStatus ? valid.coinStatus : '',
    coinAmount: parseFiniteNumber(valid.coinAmount),
    coinSaving: sanitizeOptionalString(valid.coinSaving),
    coinSignDesc: typeof valid.coinSignDesc === 'string' ? valid.coinSignDesc.slice(0, 40) : '',
    coinTaskDone: parseFiniteNumber(valid.coinTaskDone),
    coinTaskTotal: parseFiniteNumber(valid.coinTaskTotal),
    coinTaskReward: parseFiniteNumber(valid.coinTaskReward),
    message,
  };
}

function sanitizeSyncStatsRecord(stats) {
  if (!stats || typeof stats !== 'object') return null;
  return {
    autoSign: Boolean(stats.autoSign),
    signStatus: typeof stats.signStatus === 'string' ? stats.signStatus : '',
    currentProgress: parseFiniteNumber(stats.currentProgress),
    totalProgress: parseFiniteNumber(stats.totalProgress),
    rewardText: typeof stats.rewardText === 'string' ? stats.rewardText : '',
    popHongbao: typeof stats.popHongbao === 'string' ? stats.popHongbao : '',
    amount: parseFiniteNumber(stats.amount),
    cashValue: sanitizeOptionalString(stats.cashValue),
    cashValueUnit: typeof stats.cashValueUnit === 'string' && stats.cashValueUnit ? stats.cashValueUnit : '元',
    hongbaoValue: sanitizeOptionalString(stats.hongbaoValue),
    hongbaoValueUnit: typeof stats.hongbaoValueUnit === 'string' && stats.hongbaoValueUnit ? stats.hongbaoValueUnit : '元',
    progressPercent: sanitizeOptionalString(stats.progressPercent),
    targetValue: sanitizeOptionalString(stats.targetValue),
    leftTarget: sanitizeOptionalString(stats.leftTarget),
    leftTargetUnit: typeof stats.leftTargetUnit === 'string' && stats.leftTargetUnit ? stats.leftTargetUnit : '个',
    coinStatus: typeof stats.coinStatus === 'string' ? stats.coinStatus : '',
    coinAmount: parseFiniteNumber(stats.coinAmount),
    coinSaving: sanitizeOptionalString(stats.coinSaving),
    coinSignDesc: typeof stats.coinSignDesc === 'string' ? stats.coinSignDesc.slice(0, 40) : '',
    coinTaskDone: parseFiniteNumber(stats.coinTaskDone),
    coinTaskTotal: parseFiniteNumber(stats.coinTaskTotal),
    coinTaskReward: parseFiniteNumber(stats.coinTaskReward),
  };
}

function buildSyncPayload({
  lastSuccess = null,
  lastStats = null,
  pageParams = null,
  cookies = null,
  cookiesUpdatedAt = null,
  nowMs = Date.now(),
  secret = '',
}) {
  const cleanSuccess = sanitizeSyncSuccessRecord(lastSuccess, secret);
  const cleanStats = sanitizeSyncStatsRecord(lastStats);
  const cleanPageParams = sanitizeSyncPageParams(pageParams);
  const cleanCookies = sanitizeSyncCookies(cookies);
  if (!cleanSuccess && !cleanCookies && !cleanPageParams) return null;

  const cookieCount = cleanCookies ? Object.keys(cleanCookies).length : 0;
  const hasAuth = Boolean(cleanCookies && cleanCookies.cookie2);
  const updatedAt = new Date(nowMs).toISOString();
  const cookiesAtMs = typeof cookiesUpdatedAt === 'string' ? Date.parse(cookiesUpdatedAt) : NaN;
  const cleanCookiesUpdatedAt = cleanCookies
    ? (Number.isFinite(cookiesAtMs) ? new Date(cookiesAtMs).toISOString() : updatedAt)
    : null;
  const date = cleanSuccess?.date || null;
  const summary = cleanSuccess?.message || (hasAuth ? `已同步登录态（${cookieCount} 项 Cookie）` : null);

  return {
    meta: {
      date,
      summary,
      checkedIn: Boolean(cleanSuccess),
      hasAuth,
      cookieCount,
    },
    data: {
      version: SYNC_SCHEMA_VERSION,
      updatedAt,
      date,
      lastSuccess: cleanSuccess,
      lastStats: cleanStats,
      pageParams: cleanPageParams,
      cookies: cleanCookies,
      cookiesUpdatedAt: cleanCookiesUpdatedAt,
    },
  };
}

function parseRemoteSyncSnapshot(rawText, secret = '') {
  if (typeof rawText !== 'string' || !rawText.trim()) return null;
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;

  const payload = (parsed.ok === true && parsed.data && typeof parsed.data === 'object')
    ? parsed.data
    : parsed;
  if (!payload || typeof payload !== 'object' || payload.version !== SYNC_SCHEMA_VERSION) {
    return null;
  }

  const lastSuccess = sanitizeSyncSuccessRecord(payload.lastSuccess, secret);
  const lastStats = sanitizeSyncStatsRecord(payload.lastStats);
  const pageParams = sanitizeSyncPageParams(payload.pageParams);
  const cookies = sanitizeSyncCookies(payload.cookies);
  if (!lastSuccess && !cookies && !pageParams) return null;

  const updatedAtMs = typeof payload.updatedAt === 'string' ? Date.parse(payload.updatedAt) : NaN;
  const updatedAt = Number.isFinite(updatedAtMs)
    ? new Date(updatedAtMs).toISOString()
    : (lastSuccess?.at || new Date().toISOString());
  const cookiesAtMs = typeof payload.cookiesUpdatedAt === 'string' ? Date.parse(payload.cookiesUpdatedAt) : NaN;
  const cookiesUpdatedAt = cookies
    ? (Number.isFinite(cookiesAtMs) ? new Date(cookiesAtMs).toISOString() : updatedAt)
    : null;

  return { lastSuccess, lastStats, pageParams, cookies, cookiesUpdatedAt, updatedAt };
}

function getSuccessTimestampMs(record) {
  const valid = normalizeUsableSuccessRecord(record);
  if (!valid) return -Infinity;
  const atMs = typeof valid.at === 'string' ? Date.parse(valid.at) : NaN;
  if (Number.isFinite(atMs)) return atMs;
  const dayMs = typeof valid.date === 'string' ? Date.parse(`${valid.date}T00:00:00+08:00`) : NaN;
  return Number.isFinite(dayMs) ? dayMs : -Infinity;
}

function parseTimestampMs(iso) {
  if (typeof iso !== 'string' || !iso) return -Infinity;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : -Infinity;
}

/**
 * 从可选的 Davflare 授权同步接口拉取模块数据（含签到结果、统计、页面参数与登录态），按时间戳增量回填本地。
 */
export async function pullRemoteCache(ctx, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.get !== 'function') {
    return { used: false, updatedLocal: false, unauthorized: false, reason: 'unconfigured' };
  }
  try {
    const url = `${config.baseUrl}/api/egern/sync?module=${encodeURIComponent(config.moduleId)}`;
    const resp = await ctx.http.get(url, {
      headers: {
        Authorization: `Bearer ${config.code}`,
        'X-Egern-Code': config.code,
        Accept: 'application/json',
      },
      timeout: SYNC_HTTP_TIMEOUT_MS,
    });
    const status = Number(resp?.status);
    if (status === 401 || status === 403) {
      await storageSet(ctx, KEYS.syncStatus, 'unauthorized');
      return { used: false, updatedLocal: false, unauthorized: true, reason: 'unauthorized' };
    }
    if (!isHttpSuccess(resp)) {
      return {
        used: false,
        updatedLocal: false,
        unauthorized: false,
        reason: status === 404 ? 'not_found' : `http_${status || 'error'}`,
      };
    }
    const rawText = await readBodyTextSafe(resp);
    const snapshot = parseRemoteSyncSnapshot(rawText, config.code);
    if (!snapshot) {
      return { used: false, updatedLocal: false, unauthorized: false, reason: 'invalid_snapshot' };
    }

    let updatedLocal = false;
    let validToday = false;

    if (snapshot.lastSuccess) {
      const localSuccess = normalizeUsableSuccessRecord(await readJSON(ctx, KEYS.lastSuccess, null));
      const remoteTs = getSuccessTimestampMs(snapshot.lastSuccess);
      const localTs = getSuccessTimestampMs(localSuccess);
      const remoteValidity = inspectDailyCacheValidity(snapshot.lastSuccess, null, nowMs);
      validToday = remoteValidity.isValid;
      if (!localSuccess || remoteTs > localTs) {
        await writeJSON(ctx, KEYS.lastSuccess, snapshot.lastSuccess);
        if (snapshot.lastStats) {
          await writeJSON(ctx, KEYS.lastStats, snapshot.lastStats);
        }
        if (remoteValidity.isValid) {
          await writeJSON(ctx, KEYS.lastResult, snapshot.lastSuccess);
        }
        updatedLocal = true;
      }
    }

    if (snapshot.cookies && snapshot.cookies.cookie2) {
      const localCookies = await readJSON(ctx, KEYS.cookies, null);
      const localHasCookie2 = Boolean(localCookies && typeof localCookies === 'object' && localCookies.cookie2);
      const localCookiesTs = parseTimestampMs(await storageGet(ctx, KEYS.cookiesUpdatedAt, ''));
      const remoteCookiesTs = parseTimestampMs(snapshot.cookiesUpdatedAt);
      if (!localHasCookie2 || remoteCookiesTs > localCookiesTs) {
        await writeJSON(ctx, KEYS.cookies, snapshot.cookies);
        await storageSet(ctx, KEYS.cookiesUpdatedAt, snapshot.cookiesUpdatedAt || snapshot.updatedAt);
        updatedLocal = true;
      }
    }

    if (snapshot.pageParams) {
      const localParams = await readJSON(ctx, KEYS.pageParams, null);
      const hasLocalParams = Boolean(localParams && typeof localParams === 'object' && Object.keys(localParams).length > 0);
      if (!hasLocalParams || updatedLocal) {
        await writeJSON(ctx, KEYS.pageParams, { ...DEFAULT_PAGE_PARAMS, ...snapshot.pageParams });
        updatedLocal = true;
      }
    }

    await storageSet(ctx, KEYS.syncStatus, 'synced');
    if (updatedLocal || validToday) {
      const effectiveLocalSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
      const effectiveLocalAuthAt = await storageGet(ctx, KEYS.cookiesUpdatedAt, '');
      const syncedSig = computeLocalSyncSignature(effectiveLocalSuccess, effectiveLocalAuthAt);
      if (syncedSig) await storageSet(ctx, KEYS.lastSyncedSig, syncedSig);
    }
    return { used: true, updatedLocal, unauthorized: false, validToday, snapshot };
  } catch {
    return { used: false, updatedLocal: false, unauthorized: false, reason: 'network_error' };
  }
}

function computeLocalSyncSignature(lastSuccess, authUpdatedAt = '') {
  const cleanSuccess = normalizeUsableSuccessRecord(lastSuccess);
  let successStamp = '';
  if (cleanSuccess) {
    const atMs = typeof cleanSuccess.at === 'string' ? Date.parse(cleanSuccess.at) : NaN;
    successStamp = Number.isFinite(atMs)
      ? new Date(atMs).toISOString()
      : (typeof cleanSuccess.date === 'string' ? cleanSuccess.date : '');
  }
  const authMs = parseTimestampMs(authUpdatedAt);
  const authStamp = Number.isFinite(authMs) ? new Date(authMs).toISOString() : '';
  if (!successStamp && !authStamp) return '';
  return `${successStamp}|${authStamp}`;
}

async function backfillRemoteIfNeeded(ctx, lastSuccess, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.post !== 'function') {
    return { uploaded: false, reason: 'unconfigured' };
  }
  if (!inspectDailyCacheValidity(lastSuccess, null, nowMs).isValid) {
    return { uploaded: false, reason: 'not_valid_today' };
  }
  const cookiesUpdatedAt = await storageGet(ctx, KEYS.cookiesUpdatedAt, '');
  const sig = computeLocalSyncSignature(lastSuccess, cookiesUpdatedAt);
  if (!sig) return { uploaded: false, reason: 'empty_signature' };
  const lastSyncedSig = await storageGet(ctx, KEYS.lastSyncedSig, '');
  if (lastSyncedSig === sig) {
    return { uploaded: false, reason: 'already_synced' };
  }
  const lastStats = await readJSON(ctx, KEYS.lastStats, null);
  return pushRemoteCache(ctx, lastSuccess, lastStats, nowMs);
}

/**
 * 通过授权码将模块所需数据（签到结果、统计、页面参数、登录态 Cookie）上传至 Davflare；绝不包含授权码本身。
 */
export async function pushRemoteCache(ctx, lastSuccess = null, lastStats = null, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.post !== 'function') {
    return { uploaded: false, reason: 'unconfigured' };
  }
  const cookies = await readJSON(ctx, KEYS.cookies, null);
  const cookiesUpdatedAt = await storageGet(ctx, KEYS.cookiesUpdatedAt, '');
  const pageParams = await readJSON(ctx, KEYS.pageParams, null);
  const payload = buildSyncPayload({
    lastSuccess,
    lastStats,
    pageParams,
    cookies,
    cookiesUpdatedAt,
    nowMs,
    secret: config.code,
  });
  if (!payload) {
    return { uploaded: false, reason: 'empty_payload' };
  }
  try {
    const url = `${config.baseUrl}/api/egern/sync?module=${encodeURIComponent(config.moduleId)}`;
    const resp = await ctx.http.post(url, {
      headers: {
        Authorization: `Bearer ${config.code}`,
        'X-Egern-Code': config.code,
        'Content-Type': 'application/json; charset=utf-8',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      timeout: SYNC_HTTP_TIMEOUT_MS,
    });
    const status = Number(resp?.status);
    if (status === 401 || status === 403) {
      await storageSet(ctx, KEYS.syncStatus, 'unauthorized');
      return { uploaded: false, unauthorized: true, reason: 'unauthorized' };
    }
    if (!isHttpSuccess(resp)) {
      return { uploaded: false, reason: `http_${status || 'error'}` };
    }
    await storageSet(ctx, KEYS.syncStatus, 'synced');
    const syncedSig = computeLocalSyncSignature(lastSuccess, cookiesUpdatedAt);
    if (syncedSig) await storageSet(ctx, KEYS.lastSyncedSig, syncedSig);
    return { uploaded: true, status };
  } catch {
    return { uploaded: false, reason: 'network_error' };
  }
}

/**
 * 统一判定每日签到缓存有效期（按 UTC+8 自然日计，次日 00:00 过期）。
 */
export function inspectDailyCacheValidity(lastSuccess, lastResult, nowMs = Date.now()) {
  const todayDate = formatUtc8(nowMs).slice(0, 10);
  const dayStartMs = getUtc8DayStartMs(nowMs);
  const effectiveSuccess = normalizeUsableSuccessRecord(lastSuccess) || normalizeUsableSuccessRecord(lastResult);
  const successAtMs = effectiveSuccess?.at ? Date.parse(effectiveSuccess.at) : NaN;
  const hasValidSuccessDate = typeof effectiveSuccess?.date === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(effectiveSuccess.date)
    && Number.isFinite(Date.parse(`${effectiveSuccess.date}T00:00:00+08:00`));
  const successDate = hasValidSuccessDate
    ? effectiveSuccess.date
    : (Number.isFinite(successAtMs) ? formatUtc8(successAtMs).slice(0, 10) : '');
  const lastAtMs = lastResult?.at ? Date.parse(lastResult.at) : NaN;
  const lastDate = lastResult?.date || (Number.isFinite(lastAtMs) ? formatUtc8(lastAtMs).slice(0, 10) : '');

  const isValid = Boolean(effectiveSuccess && successDate === todayDate);
  const isExpired = Boolean(effectiveSuccess && successDate !== todayDate);
  const isMissing = !effectiveSuccess;
  const todayFailed = Boolean(lastResult && lastResult.ok === false && lastDate === todayDate);
  const refetchFailed = Boolean(isExpired && todayFailed);

  let expiresAt = null;
  if (isValid) {
    expiresAt = new Date(dayStartMs + 24 * 3600 * 1000).toISOString();
  } else if (isExpired && successDate) {
    const successDayStart = Date.parse(`${successDate}T00:00:00+08:00`);
    if (Number.isFinite(successDayStart)) {
      expiresAt = new Date(successDayStart + 24 * 3600 * 1000).toISOString();
    }
  }

  const validityStatus = isValid
    ? 'valid'
    : refetchFailed
      ? 'expired_refetch_failed'
      : isExpired
        ? 'expired'
        : 'missing';

  const validityLabel = validityStatus === 'valid'
    ? '有效（今日已签）'
    : validityStatus === 'expired_refetch_failed'
      ? '数据已过期 · 重新抓取失败（保留上次成功数据）'
      : validityStatus === 'expired'
        ? '昨日数据 · 今日待签'
        : '暂无有效数据 · 待抓取';

  const refetchHint = validityStatus === 'valid'
    ? ''
    : validityStatus === 'expired_refetch_failed'
      ? '重新抓取失败，当前保留上次成功数据且仍已过期，请点击重新抓取'
      : validityStatus === 'expired'
        ? '当前展示的是昨日数据，等待今日自动签到或点击立即签到更新'
        : '暂无签到数据，请点击立即签到抓取';

  return {
    todayDate,
    isValid,
    checkedInToday: isValid,
    isExpired,
    isMissing,
    todayFailed,
    refetchFailed,
    validityStatus,
    validityLabel,
    refetchHint,
    expiresAt,
    lastSuccess: effectiveSuccess,
    successAtMs,
    successDate,
    lastAtMs,
    lastDate,
  };
}

/**
 * 定时签到入口：支持时间窗口内每日随机目标时间与秒级微抖动，已签或未到点毫秒级跳过。
 */
export async function runScheduledCheckin(ctx, options = {}) {
  const { nowMs = Date.now(), randomFn = Math.random, sleepFn = sleepMs } = options;
  if (!settingEnabled(ctx, SETTINGS.checkinEnabled)) {
    return { skipped: true, reason: 'disabled' };
  }

  let lastSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
  let lastResult = await readJSON(ctx, KEYS.lastResult, null);
  let validity = inspectDailyCacheValidity(lastSuccess, lastResult, nowMs);
  if (validity.isValid) {
    await backfillRemoteIfNeeded(ctx, validity.lastSuccess, nowMs);
    return { skipped: true, reason: 'already_checked_in', date: validity.todayDate };
  }

  const remote = await pullRemoteCache(ctx, nowMs);
  if (remote.updatedLocal) {
    lastSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
    lastResult = await readJSON(ctx, KEYS.lastResult, null);
    validity = inspectDailyCacheValidity(lastSuccess, lastResult, nowMs);
    if (validity.isValid) {
      return { skipped: true, reason: 'already_checked_in', date: validity.todayDate, fromRemoteCache: true };
    }
  }
  const todayDate = validity.todayDate;

  if (settingEnabled(ctx, SETTINGS.randomSchedule, true)) {
    const plan = await getOrCreateDailyPlan(ctx, nowMs, randomFn);
    if (nowMs < plan.targetAtMs) {
      return {
        skipped: true,
        reason: 'before_random_target',
        date: todayDate,
        targetTime: plan.targetTime,
        targetAtMs: plan.targetAtMs,
      };
    }
    if (plan.jitterSec > 0) {
      await sleepFn(Math.min(plan.jitterSec, MAX_JITTER_SEC) * 1000);
    }
  }

  return checkin(ctx, { manual: false, nowMs, sleepFn });
}

const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const MD5_K = [
  0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
  0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
  0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
  0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
  0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
  0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
  0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
  0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391,
];

function utf8ToBytes(str) {
  const input = String(str ?? '');
  const bytes = [];
  for (let i = 0; i < input.length; i += 1) {
    let code = input.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
      const next = input.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        const cp = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        bytes.push(
          0xf0 | (cp >> 18),
          0x80 | ((cp >> 12) & 0x3f),
          0x80 | ((cp >> 6) & 0x3f),
          0x80 | (cp & 0x3f),
        );
        i += 1;
      } else {
        bytes.push(0xef, 0xbf, 0xbd);
      }
    } else if (code >= 0xd800 && code <= 0xdfff) {
      bytes.push(0xef, 0xbf, 0xbd);
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return bytes;
}

function toLittleEndianHex(word) {
  let out = '';
  for (let i = 0; i < 4; i += 1) {
    out += ((word >>> (i * 8)) & 0xff).toString(16).padStart(2, '0');
  }
  return out;
}

/**
 * 纯 JS RFC 1321 MD5（支持完整 UTF-8 编码，零 Node 依赖）。
 */
export function md5Hex(input) {
  const bytes = utf8ToBytes(input);
  const origLen = bytes.length;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) {
    bytes.push(0x00);
  }

  const bitLenLow = (origLen * 8) >>> 0;
  const bitLenHigh = Math.floor(origLen / 0x20000000) >>> 0;
  for (let i = 0; i < 4; i += 1) bytes.push((bitLenLow >>> (i * 8)) & 0xff);
  for (let i = 0; i < 4; i += 1) bytes.push((bitLenHigh >>> (i * 8)) & 0xff);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;
  const m = new Uint32Array(16);

  for (let offset = 0; offset < bytes.length; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      const idx = offset + i * 4;
      m[i] = (bytes[idx] | (bytes[idx + 1] << 8) | (bytes[idx + 2] << 16) | (bytes[idx + 3] << 24)) >>> 0;
    }

    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;

    for (let i = 0; i < 64; i += 1) {
      let f = 0;
      let g = 0;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }

      const sum = (a + (f >>> 0) + MD5_K[i] + m[g]) >>> 0;
      const shift = MD5_S[i];
      const rotated = ((sum << shift) | (sum >>> (32 - shift))) >>> 0;
      a = d;
      d = c;
      c = b;
      b = (b + rotated) >>> 0;
    }

    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }

  return toLittleEndianHex(a0) + toLittleEndianHex(b0) + toLittleEndianHex(c0) + toLittleEndianHex(d0);
}

/**
 * 计算 H5 MTOP 签名：md5(`${token}&${timestamp}&${appKey}&${data}`)
 */
export function buildMtopSign(token, timestamp, appKey, dataStr) {
  return md5Hex(`${token || ''}&${String(timestamp)}&${String(appKey)}&${String(dataStr)}`);
}

function settingEnabled(ctx, name, fallback = true) {
  const value = ctx?.env?.[name];
  if (value == null || String(value).trim() === '') return fallback;
  return !['false', '0', 'no', 'off'].includes(String(value).trim().toLowerCase());
}

function getEnvString(ctx, name) {
  const value = ctx?.env?.[name];
  return typeof value === 'string' ? value.trim() : String(value ?? '').trim();
}

function getHeader(headers, name) {
  if (!headers) return null;
  try {
    const lower = name.toLowerCase();
    if (lower === 'set-cookie' && typeof headers.getSetCookie === 'function') {
      const setCookies = headers.getSetCookie();
      if (Array.isArray(setCookies) && setCookies.length > 0) return setCookies;
    }
    if (typeof headers.getAll === 'function') {
      const values = headers.getAll(name);
      if (Array.isArray(values) && values.length > 0) return values;
    }
    if (typeof headers.get === 'function') {
      const value = headers.get(name);
      if (value) return [value];
    }
    const matchedKey = Object.keys(headers).find((k) => k.toLowerCase() === lower);
    const value = matchedKey ? headers[matchedKey] : undefined;
    return value == null ? null : Array.isArray(value) ? value : [String(value)];
  } catch {
    return null;
  }
}

function firstHeader(headers, name) {
  const values = getHeader(headers, name);
  return values && values.length ? String(values[0]) : '';
}

function splitSetCookieHeaders(rawHeaders) {
  if (!Array.isArray(rawHeaders) || rawHeaders.length === 0) return [];
  const out = [];
  for (const item of rawHeaders) {
    if (item == null) continue;
    const text = String(item).trim();
    if (!text) continue;
    // 兼容单个响应头用逗号拼接多条 Set-Cookie，同时避开 Expires 日期中的逗号
    const parts = text.split(/,(?=\s*[^;=,\s]+=)/);
    for (const part of parts) {
      const trimmed = part.trim();
      if (trimmed) out.push(trimmed);
    }
  }
  return out;
}

async function storageGet(ctx, key, fallback = '') {
  if (!ctx?.storage || typeof ctx.storage.get !== 'function') return fallback;
  try {
    const value = await Promise.resolve(ctx.storage.get(key));
    return value == null ? fallback : String(value);
  } catch {
    return fallback;
  }
}

async function storageSet(ctx, key, value) {
  if (!ctx?.storage || typeof ctx.storage.set !== 'function') return;
  try {
    await Promise.resolve(ctx.storage.set(key, String(value ?? '')));
  } catch {
    // 忽略存储写入异常，避免阻断主流程
  }
}

async function readJSON(ctx, key, fallback) {
  if (!ctx?.storage) return fallback;
  try {
    if (typeof ctx.storage.getJSON === 'function') {
      const value = await Promise.resolve(ctx.storage.getJSON(key));
      return value == null ? fallback : value;
    }
    const raw = await storageGet(ctx, key, '');
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

async function writeJSON(ctx, key, value) {
  if (!ctx?.storage) return;
  try {
    if (typeof ctx.storage.setJSON === 'function') {
      await Promise.resolve(ctx.storage.setJSON(key, value));
      return;
    }
    await storageSet(ctx, key, JSON.stringify(value));
  } catch {
    // 忽略存储写入异常
  }
}

function isTaobaoHbqdURL(url) {
  return /^https:\/\/(?:(?:guide-)?acs|h5api)\.m\.taobao\.com\/(?:gw|h5)\/mtop\./i.test(String(url || ''));
}

const H5_TOKEN_COOKIE_KEYS = new Set(['_m_h5_tk', '_m_h5_tk_enc']);

function hasUsefulCaptureCookie(cookieHeaders) {
  if (!Array.isArray(cookieHeaders) || cookieHeaders.length === 0) return false;
  for (const headerStr of cookieHeaders) {
    for (const item of String(headerStr || '').split(';')) {
      const pair = parseCookiePair(item);
      if (
        pair &&
        pair.value !== '' &&
        (CORE_SESSION_COOKIE_KEYS.has(pair.name) || H5_TOKEN_COOKIE_KEYS.has(pair.name))
      ) {
        return true;
      }
    }
  }
  return false;
}

function parseCookiePair(value) {
  const pair = String(value || '').split(';', 1)[0].trim();
  const separator = pair.indexOf('=');
  if (separator <= 0) return null;
  const name = pair.slice(0, separator).trim();
  const val = pair.slice(separator + 1).trim();
  if (!name) return null;
  return { name, value: val };
}

function parseCookieStringIntoJar(cookieHeaderStr, jar) {
  if (!cookieHeaderStr) return false;
  let updated = false;
  for (const item of String(cookieHeaderStr).split(';')) {
    const pair = parseCookiePair(item);
    if (!pair) continue;
    if (CORE_SESSION_COOKIE_KEYS.has(pair.name) && pair.value === '') {
      continue;
    }
    if (jar[pair.name] !== pair.value) {
      jar[pair.name] = pair.value;
      updated = true;
    }
  }
  return updated;
}

function applySetCookiesToJar(setCookieHeaders, jar) {
  const items = splitSetCookieHeaders(setCookieHeaders);
  if (items.length === 0) return false;
  let changed = false;
  for (const raw of items) {
    const pair = parseCookiePair(raw);
    if (!pair) continue;
    const isCore = CORE_SESSION_COOKIE_KEYS.has(pair.name);
    const maxAge = raw.match(/;\s*max-age\s*=\s*(-?\d+)/i);
    const expires = raw.match(/;\s*expires\s*=\s*([^;]+)/i);
    const isExpired =
      (maxAge && Number(maxAge[1]) <= 0) ||
      (expires && Number.isFinite(Date.parse(expires[1])) && Date.parse(expires[1]) <= Date.now());
    if (isCore && (isExpired || pair.value === '')) {
      continue;
    }
    if (isExpired) {
      if (Object.prototype.hasOwnProperty.call(jar, pair.name)) {
        delete jar[pair.name];
        changed = true;
      }
    } else if (jar[pair.name] !== pair.value) {
      jar[pair.name] = pair.value;
      changed = true;
    }
  }
  return changed;
}

async function mergeCookieHeaders(ctx, cookieHeaders) {
  if (!Array.isArray(cookieHeaders) || cookieHeaders.length === 0) return false;
  const stored = await readJSON(ctx, KEYS.cookies, {});
  const prevJar = stored && typeof stored === 'object' ? stored : {};
  const jar = { ...prevJar };
  let changed = false;
  for (const headerStr of cookieHeaders) {
    if (parseCookieStringIntoJar(headerStr, jar)) {
      changed = true;
    }
  }
  if (changed) {
    let coreChanged = false;
    for (const key of CORE_SESSION_COOKIE_KEYS) {
      if (prevJar[key] !== jar[key]) {
        coreChanged = true;
        break;
      }
    }
    await writeJSON(ctx, KEYS.cookies, jar);
    if (coreChanged || !(await storageGet(ctx, KEYS.cookiesUpdatedAt, ''))) {
      await storageSet(ctx, KEYS.cookiesUpdatedAt, new Date().toISOString());
    }
  }
  return changed;
}

async function mergeSetCookies(ctx, setCookieHeaders) {
  const stored = await readJSON(ctx, KEYS.cookies, {});
  const jar = stored && typeof stored === 'object' ? { ...stored } : {};
  const changed = applySetCookiesToJar(setCookieHeaders, jar);
  if (changed) {
    await writeJSON(ctx, KEYS.cookies, jar);
    await storageSet(ctx, KEYS.cookiesUpdatedAt, new Date().toISOString());
  }
  return jar;
}

function safeNotify(ctx, options) {
  if (!ctx || typeof ctx.notify !== 'function') return;
  try {
    ctx.notify(options);
  } catch {
    // 忽略通知接口异常
  }
}

function evaluateJarAuth(jar) {
  const safeJar = jar && typeof jar === 'object' ? jar : {};
  const hasCookie2 = typeof safeJar.cookie2 === 'string' && safeJar.cookie2.trim().length > 0;
  const hasCompanion = COMPANION_COOKIE_KEYS.some(
    (key) => typeof safeJar[key] === 'string' && safeJar[key].trim().length > 0,
  );
  const cookieCount = Object.keys(safeJar).filter(
    (k) => k && safeJar[k] != null && String(safeJar[k]) !== '',
  ).length;
  const hasAnyCookie = cookieCount > 0;
  const hasH5Token = typeof safeJar._m_h5_tk === 'string' && safeJar._m_h5_tk.trim().length > 0;
  const isComplete = hasCookie2 && hasCompanion;
  return {
    hasCookie2,
    hasCompanion,
    hasAnyCookie,
    hasH5Token,
    isComplete,
    cookieCount,
  };
}

function serializeCookieJar(jar) {
  return Object.entries(jar || {})
    .filter(([name, value]) => name && value != null && String(value) !== '')
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
}

async function buildEffectiveAuth(ctx) {
  const storedJar = await readJSON(ctx, KEYS.cookies, {});
  const jar = storedJar && typeof storedJar === 'object' ? { ...storedJar } : {};

  const envCookie = getEnvString(ctx, SETTINGS.cookieEnv);
  if (envCookie) {
    const envJar = {};
    parseCookieStringIntoJar(envCookie, envJar);
    Object.assign(jar, envJar);
  }

  const meta = evaluateJarAuth(jar);
  return {
    ...meta,
    jar,
    cookieHeader: serializeCookieJar(jar),
  };
}

function stableStringify(value) {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'object') return JSON.stringify(String(value).trim());
  if (Array.isArray(value)) return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  const keys = Object.keys(value).sort();
  const parts = [];
  for (const k of keys) {
    const v = value[k];
    if (v === undefined || v === null || v === '') continue;
    const s = stableStringify(v);
    if (s && s !== '""' && s !== '{}') parts.push(`${JSON.stringify(k)}:${s}`);
  }
  return `{${parts.join(',')}}`;
}

function captureFingerprint(meaningful) {
  const text = stableStringify(meaningful);
  if (!text || text === '{}') return '';
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ((c + i) & 0xff), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function parseCaptureNoticeRecord(raw) {
  if (!raw) return { state: '', fp: '', at: 0 };
  if (typeof raw === 'object') {
    return { state: String(raw.state || ''), fp: String(raw.fp || ''), at: Number(raw.at || 0) };
  }
  const text = String(raw).trim();
  if (text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object') {
        return { state: String(parsed.state || ''), fp: String(parsed.fp || ''), at: Number(parsed.at || 0) };
      }
    } catch {}
  }
  return { state: text, fp: '', at: 0 };
}

function taobaoCaptureSnapshot(jar, pageParams) {
  const safeJar = jar && typeof jar === 'object' ? jar : {};
  const meta = evaluateJarAuth(safeJar);
  const meaningful = {};
  if (typeof safeJar.cookie2 === 'string' && safeJar.cookie2.trim()) {
    meaningful.cookie2 = safeJar.cookie2.trim();
  }
  for (const key of COMPANION_COOKIE_KEYS) {
    if (typeof safeJar[key] === 'string' && safeJar[key].trim()) {
      meaningful[key] = safeJar[key].trim();
    }
  }
  const safeParams = pageParams && typeof pageParams === 'object' ? pageParams : {};
  const cleanParams = {};
  for (const key of Object.keys(DEFAULT_PAGE_PARAMS)) {
    const val = safeParams[key];
    if (typeof val === 'string' && val.trim()) cleanParams[key] = val.trim();
  }
  const hasCoreCookie = Object.keys(meaningful).length > 0;
  const state = meta.isComplete ? 'complete' : (hasCoreCookie ? 'partial' : 'none');
  if (state !== 'none' && Object.keys(cleanParams).length > 0) {
    meaningful.pageParams = cleanParams;
  }
  const fp = state === 'none' ? '' : captureFingerprint(meaningful);
  return { state, fp, cookieCount: meta.cookieCount };
}

const CAPTURE_NOTICE_RECENT = new WeakMap();

async function emitUnifiedCaptureNotice(ctx, prevSnap, nextSnap, messages) {
  if (nextSnap.state === 'none' || !nextSnap.fp) return;
  const lastNotice = parseCaptureNoticeRecord(await storageGet(ctx, KEYS.captureNoticeState, ''));
  if (prevSnap.state === nextSnap.state && prevSnap.fp === nextSnap.fp) {
    if (lastNotice.state !== nextSnap.state || lastNotice.fp !== nextSnap.fp) {
      await storageSet(ctx, KEYS.captureNoticeState, JSON.stringify({ state: nextSnap.state, fp: nextSnap.fp, at: Date.now() }));
    }
    return;
  }
  if (lastNotice.state === nextSnap.state && lastNotice.fp === nextSnap.fp) return;
  const nowMs = Date.now();
  const noticeKey = `${nextSnap.state}:${nextSnap.fp}`;
  const storeRef = ctx && typeof ctx.storage === 'object' && ctx.storage ? ctx.storage : null;
  if (storeRef) {
    const recent = CAPTURE_NOTICE_RECENT.get(storeRef);
    if (recent && recent.key === noticeKey && nowMs - recent.at < 2000) return;
    CAPTURE_NOTICE_RECENT.set(storeRef, { key: noticeKey, at: nowMs });
  }
  await storageSet(ctx, KEYS.captureNoticeState, JSON.stringify({ state: nextSnap.state, fp: nextSnap.fp, at: nowMs }));
  if (!settingEnabled(ctx, SETTINGS.captureNotify)) return;
  if (prevSnap.state === 'none' && nextSnap.state === 'partial') {
    safeNotify(ctx, messages.partial);
  } else if (nextSnap.state === 'complete' && (prevSnap.state === 'none' || prevSnap.state === 'partial')) {
    safeNotify(ctx, messages.complete);
  } else if (prevSnap.state !== 'none' && prevSnap.state === nextSnap.state && prevSnap.fp !== nextSnap.fp) {
    safeNotify(ctx, messages.updated);
  }
}

async function notifyCaptureState(ctx, prevSnap) {
  const storedJar = await readJSON(ctx, KEYS.cookies, {});
  const storedPageParams = await readJSON(ctx, KEYS.pageParams, {});
  const nextSnap = taobaoCaptureSnapshot(storedJar, storedPageParams);
  if (nextSnap.state === 'none') return nextSnap;

  await storageSet(ctx, KEYS.captureCompleteness, nextSnap.state);
  const safePrev = prevSnap || { state: 'none', fp: '' };
  await emitUnifiedCaptureNotice(ctx, safePrev, nextSnap, {
    partial: {
      title: '淘宝红包登录态抓取进行中',
      body: `已捕获 ${nextSnap.cookieCount} 项 Cookie，但尚未凑齐完整会话字段（需要 cookie2 及辅助会话项），请完整进入一次淘宝红包签到页。`,
      sound: false,
      duration: 10,
    },
    complete: {
      title: '淘宝红包登录态抓取完成',
      body: `已捕获完整会话 Cookie（共 ${nextSnap.cookieCount} 项），可自动执行每日签到。`,
      sound: false,
      duration: 8,
    },
    updated: {
      title: '淘宝红包登录态已更新',
      body: '检测到核心会话 Cookie 或页面参数变化，已自动更新本地存储。',
      sound: false,
      duration: 6,
    },
  });
  return nextSnap;
}

function parseJsonSafe(rawText) {
  if (typeof rawText !== 'string') return null;
  const trimmed = rawText.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    const jsonpMatch = trimmed.match(/^[a-zA-Z_$][\w$]*\s*\(([\s\S]*)\)\s*;?$/);
    if (jsonpMatch) {
      try {
        return JSON.parse(jsonpMatch[1]);
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function readBodyTextSafe(msg) {
  if (!msg) return '';
  if (typeof msg.text === 'function') {
    try {
      return await msg.text();
    } catch {
      // fall through
    }
  }
  if (typeof msg.json === 'function') {
    try {
      const parsed = await msg.json();
      return parsed == null ? '' : JSON.stringify(parsed);
    } catch {
      return '';
    }
  }
  if (typeof msg.body === 'string') return msg.body;
  return '';
}

function extractPageParamsFromUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    if (!/mtop\.taobao\.irises\.hbqd\.majorpage/i.test(parsed.pathname)) return null;
    const rawData = parsed.searchParams.get('data');
    if (!rawData) return null;
    const dataObj = parseJsonSafe(rawData);
    if (!dataObj || typeof dataObj !== 'object') return null;
    const result = {};
    if (typeof dataObj.pageType === 'string' && dataObj.pageType.trim()) {
      result.pageType = dataObj.pageType.trim();
    }
    if (typeof dataObj.spmb === 'string' && dataObj.spmb.trim()) {
      result.spmb = dataObj.spmb.trim();
    }
    return Object.keys(result).length > 0 ? result : null;
  } catch {
    return null;
  }
}

/**
 * 捕获 acs/h5api.m.taobao.com 上 hbqd 请求中的完整 Cookie（支持 HTTP/2 多段 Cookie 头）与页面参数。
 */
export async function captureRequest(ctx) {
  if (!settingEnabled(ctx, SETTINGS.captureEnabled)) return;
  const request = ctx?.request;
  if (!request || !isTaobaoHbqdURL(request.url)) return;

  const cookieHeaders = getHeader(request.headers, 'cookie') || [];
  const pageParams = extractPageParamsFromUrl(request.url);
  const hasUsefulCookie = hasUsefulCaptureCookie(cookieHeaders);
  if (!hasUsefulCookie && !pageParams) {
    return;
  }

  const prevJar = await readJSON(ctx, KEYS.cookies, {});
  const prevPageParams = await readJSON(ctx, KEYS.pageParams, {});
  const prevSnap = taobaoCaptureSnapshot(prevJar, prevPageParams);

  const cookieChanged = hasUsefulCookie
    ? await mergeCookieHeaders(ctx, cookieHeaders)
    : false;

  if (pageParams) {
    const prev = prevPageParams && typeof prevPageParams === 'object' ? prevPageParams : {};
    await writeJSON(ctx, KEYS.pageParams, {
      ...DEFAULT_PAGE_PARAMS,
      ...prev,
      ...pageParams,
    });
  }

  const nextSnap = await notifyCaptureState(ctx, prevSnap);
  const meaningfulChanged = prevSnap.state !== nextSnap.state || prevSnap.fp !== nextSnap.fp;
  if ((cookieChanged || pageParams) && meaningfulChanged && nextSnap.state === 'complete') {
    await pushRemoteCache(
      ctx,
      await readJSON(ctx, KEYS.lastSuccess, null),
      await readJSON(ctx, KEYS.lastStats, null),
    );
  }
}

/**
 * 合并响应 Set-Cookie（含过期移除），确保会话 Cookie 与 _m_h5_tk 保持最新。
 */
export async function captureResponseCookie(ctx) {
  if (!settingEnabled(ctx, SETTINGS.captureEnabled)) return;
  const response = ctx?.response;
  if (!response) return;
  const prevJar = await readJSON(ctx, KEYS.cookies, {});
  const prevPageParams = await readJSON(ctx, KEYS.pageParams, {});
  const prevSnap = taobaoCaptureSnapshot(prevJar, prevPageParams);

  const prevUpdatedAt = await storageGet(ctx, KEYS.cookiesUpdatedAt, '');
  await mergeSetCookies(ctx, getHeader(response.headers, 'set-cookie'));
  const nextUpdatedAt = await storageGet(ctx, KEYS.cookiesUpdatedAt, '');
  const nextSnap = await notifyCaptureState(ctx, prevSnap);
  const meaningfulChanged = prevSnap.state !== nextSnap.state || prevSnap.fp !== nextSnap.fp;
  if (nextUpdatedAt && nextUpdatedAt !== prevUpdatedAt && meaningfulChanged && nextSnap.state === 'complete') {
    await pushRemoteCache(
      ctx,
      await readJSON(ctx, KEYS.lastSuccess, null),
      await readJSON(ctx, KEYS.lastStats, null),
    );
  }
}

function isHttpSuccess(response) {
  const status = Number(response?.status);
  return Number.isFinite(status) && status >= 200 && status < 300;
}

function sanitizeMessage(rawMsg, fallback = '未知错误') {
  const text = String(rawMsg || '').trim();
  if (!text) return fallback;
  return text
    .replace(/(cookie2|sgcookie|unb|cookie17|skt|_m_h5_tk|_m_h5_tk_enc|_tb_token_)\s*=\s*[^;\s]+/gi, '$1=***')
    .slice(0, 140);
}

function formatUtc8(ms) {
  if (!Number.isFinite(ms)) return '--';
  const d = new Date(ms + 8 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

function extractRetString(payload) {
  if (!payload || !Array.isArray(payload.ret)) return '';
  return payload.ret.map((r) => String(r || '')).join(' | ');
}

function isSuccessRetPayload(payload) {
  if (!payload || !Array.isArray(payload.ret)) return false;
  return payload.ret.some((r) => /^SUCCESS(?::|$)/i.test(String(r || '').trim()));
}

function isTokenRefreshRet(retStr) {
  return /FAIL_SYS_TOKEN_(?:EMPTY|EXOIRED|EXPIRED)|TOKEN_EMPTY|TOKEN_EXOIRED|TOKEN_EXPIRED/i.test(retStr);
}

function isSessionExpiredRet(status, retStr) {
  if (status === 401 || status === 403) return true;
  return /FAIL_SYS_SESSION_EXPIRED|SESSION_EXPIRED|USER_NOT_LOGIN|FAIL_SYS_LOGIN/i.test(retStr);
}

function isRiskControlRet(retStr) {
  return /RGV587_ERROR|FAIL_SYS_USER_VALIDATE|FAIL_SYS_BIZPARAM_MISSED_VERIFY/i.test(retStr);
}

function buildH5MtopUrl(api, version, dataStr, timestampMs, token, method = 'GET', extraQuery = null) {
  const sign = buildMtopSign(token, timestampMs, H5_APP_KEY, dataStr);
  const query = [
    ['jsv', H5_JSV],
    ['appKey', H5_APP_KEY],
    ['t', String(timestampMs)],
    ['sign', sign],
    ['api', api],
    ['v', version],
    ['type', 'originaljson'],
    ['dataType', 'json'],
  ];
  if (extraQuery && typeof extraQuery === 'object') {
    for (const [k, v] of Object.entries(extraQuery)) {
      if (v != null && v !== '') {
        query.push([k, String(v)]);
      }
    }
  }
  if (method !== 'POST') {
    query.push(['data', dataStr]);
  }
  const encoded = query
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  return `${H5_MTOP_BASE}/h5/${api}/${version}/?${encoded}`;
}

function buildH5MajorpageUrl(dataStr, timestampMs, token) {
  return buildH5MtopUrl(MAJORPAGE_API, MAJORPAGE_VERSION, dataStr, timestampMs, token, 'GET');
}

function buildHttpOptions(ctx, cookieHeader, extra = {}) {
  const { origin = DEFAULT_ORIGIN, referer = DEFAULT_REFERER, body = undefined, contentType = '' } = extra;
  const headers = {
    Accept: 'application/json',
    'Accept-Language': 'zh-CN,zh-Hans;q=0.9',
    Origin: origin,
    Referer: referer,
    'User-Agent': DEFAULT_USER_AGENT,
  };
  if (contentType) {
    headers['Content-Type'] = contentType;
  }
  if (cookieHeader) {
    headers.Cookie = cookieHeader;
  }
  const options = {
    headers,
    timeout: HTTP_TIMEOUT_MS,
  };
  if (body !== undefined) {
    options.body = body;
  }
  const policy = getEnvString(ctx, SETTINGS.policy);
  if (policy) options.policy = policy;
  return options;
}

async function callH5Mtop(ctx, workingJar, {
  api,
  version = TAOCOIN_API_VERSION,
  method = 'GET',
  dataObj = {},
  nowMs = Date.now(),
  origin = TAOCOIN_ORIGIN,
  referer = TAOCOIN_REFERER,
  extraQuery = null,
}) {
  const dataStr = JSON.stringify(dataObj || {});
  const isPost = method.toUpperCase() === 'POST';
  let resp = null;
  let status = 0;
  let json = null;
  let ret = '';

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const prevH5Tk = typeof workingJar._m_h5_tk === 'string' ? workingJar._m_h5_tk : '';
    const token = prevH5Tk ? prevH5Tk.split('_')[0] : '';
    const requestTs = nowMs + attempt;
    const url = buildH5MtopUrl(api, version, dataStr, requestTs, token, isPost ? 'POST' : 'GET', extraQuery);
    const cookieHeader = serializeCookieJar(workingJar);
    const options = buildHttpOptions(ctx, cookieHeader, {
      origin,
      referer,
      body: isPost ? `data=${encodeURIComponent(dataStr)}` : undefined,
      contentType: isPost ? 'application/x-www-form-urlencoded' : '',
    });

    resp = isPost ? await ctx.http.post(url, options) : await ctx.http.get(url, options);
    const setCookies = getHeader(resp?.headers, 'set-cookie');
    if (setCookies && setCookies.length > 0) {
      applySetCookiesToJar(setCookies, workingJar);
      await mergeSetCookies(ctx, setCookies);
    }

    status = Number(resp?.status);
    json = parseJsonSafe(await readBodyTextSafe(resp));
    ret = extractRetString(json);

    const nextH5Tk = typeof workingJar._m_h5_tk === 'string' ? workingJar._m_h5_tk : '';
    if (attempt === 0 && isTokenRefreshRet(ret) && nextH5Tk && nextH5Tk !== prevH5Tk) {
      continue;
    }
    break;
  }

  return { resp, status, json, ret };
}

function formatCoinSummary(stats) {
  if (!stats || typeof stats !== 'object') return '暂无淘金币统计';
  const coinAmount = parseFiniteNumber(stats.coinAmount);
  const taskDone = parseFiniteNumber(stats.coinTaskDone);
  const taskTotal = parseFiniteNumber(stats.coinTaskTotal);
  const parts = [];
  if (coinAmount !== null) {
    let head = `${coinAmount} 淘金币`;
    if (stats.coinSaving) head += `（约抵¥${stats.coinSaving}）`;
    parts.push(head);
  }
  if (stats.coinSignDesc) parts.push(stats.coinSignDesc);
  if (taskDone !== null && taskTotal !== null && taskTotal > 0) {
    parts.push(`任务 ${taskDone}/${taskTotal}`);
  }
  return parts.length > 0 ? parts.join(' · ') : '暂无淘金币统计';
}

function extractCoinTaskList(json) {
  return Array.isArray(json?.data?.model) ? json.data.model : [];
}

function extractCoinTaskParams(item) {
  let p = item?.taskParams || {};
  if (typeof p === 'string') p = parseJsonSafe(p) || {};
  if (p && p.deliveryId && p.implId) return p;
  const subs = Array.isArray(item?.subList) ? item.subList : [];
  for (const sub of subs) {
    let sp = sub?.taskParams || {};
    if (typeof sp === 'string') sp = parseJsonSafe(sp) || {};
    if (sp && sp.deliveryId && sp.implId) return sp;
  }
  return p && typeof p === 'object' ? p : {};
}

function extractCoinTaskUrl(item) {
  const a = item?.assets || {};
  return String(a.actionUrl || a.url || a.link?.url || '');
}

function getCoinTaskProgressStatus(item) {
  return String(item?.progress?.status || item?.status || '');
}

function isCoinTaskDone(item) {
  if (String(item?.complete).toLowerCase() === 'true') return true;
  const st = getCoinTaskProgressStatus(item);
  return st === 'COMPLETE' || st === 'COMPLETED' || st === 'DONE' || st === 'FINISH';
}

function isCoinTaskClaimable(item) {
  if (String(item?.complete).toLowerCase() === 'true') return false;
  const st = getCoinTaskProgressStatus(item);
  if (st === 'AWARDING' || st === 'AWARD' || st === 'COMPLETE' || st === 'COMPLETED') return true;
  return String(item?.assets?.acceptBtn || '').includes('领');
}

function isCoinTaskPending(item) {
  if (isCoinTaskDone(item)) return false;
  const st = getCoinTaskProgressStatus(item);
  return st === 'ACCEPTED' || st === 'INIT' || st === '';
}

function extractCoinTaskTitle(item) {
  const a = item?.assets || {};
  if (a.title) return String(a.title);
  const c = item?.theme?.center || {};
  if (c.processTitle) return String(c.processTitle);
  const subs = Array.isArray(item?.subList) ? item.subList : [];
  for (const sub of subs) {
    const t = extractCoinTaskTitle(sub);
    if (t && !t.startsWith('任务')) return t;
  }
  return `任务${item?.id || '?'}`;
}

function isClickGoodsTask(item) {
  let desc = item?.processDesc || item?.theme?.center?.processDesc || '';
  if (typeof desc === 'string' && desc.startsWith('{')) {
    desc = parseJsonSafe(desc) || {};
  }
  if (desc && typeof desc === 'object' && String(desc.type || '').toLowerCase() === 'click') return true;
  if (extractCoinTaskUrl(item).includes('product-task')) return true;
  const title = extractCoinTaskTitle(item);
  return /商品.*(?:逛|心仪|点击)|(?:逛|心仪|点击).*商品/.test(title);
}

function extractAwardCoinAmount(json) {
  const root = json?.data?.model;
  let best = 0;
  const seen = new Set();
  const walk = (node) => {
    if (!node || typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    for (const [k, v] of Object.entries(node)) {
      if (/coin|amount|value/i.test(k)) {
        const n = Number(v);
        if (Number.isFinite(n) && n > 0 && n < 10000) {
          best = Math.max(best, n);
        }
      }
      if (v && typeof v === 'object') walk(v);
    }
  };
  walk(root);
  return best;
}

async function runTaocoinDailyTasks(ctx, workingJar, nowMs, options = {}) {
  const { sleepFn = sleepMs, clockFn = Date.now } = options;
  const startedAt = clockFn();
  const hasBudget = (steps) => steps < MAX_COIN_TASK_STEPS && (clockFn() - startedAt) < MAX_COIN_TASK_BUDGET_MS;
  const taskExtraQuery = {
    isSec: '1',
    secType: '2',
    pageUrl: TAOCOIN_PAGE_URL,
    preventFallback: 'true',
  };
  const queryScene = (offsetMs) => callH5Mtop(ctx, workingJar, {
    api: TAOCOIN_SCENE_QUERY_API,
    version: TAOCOIN_API_VERSION,
    method: 'GET',
    dataObj: { sceneId: TAOCOIN_SCENE_ID, asac: TAOCOIN_ASAC_COIN },
    nowMs: nowMs + offsetMs,
    origin: TAOCOIN_TASK_ORIGIN,
    referer: TAOCOIN_TASK_REFERER,
    extraQuery: taskExtraQuery,
  });

  let steps = 0;
  let taskExecuted = 0;
  let taskClaimed = 0;
  let taskRewardCoins = 0;
  let taskDone = null;
  let taskTotal = null;
  let seq = 10;

  try {
    const q1 = await queryScene(seq++);
    if (isSessionExpiredRet(q1.status, q1.ret)) {
      return { taskStatus: 'auth_expired', taskDone, taskTotal, taskExecuted, taskClaimed, taskRewardCoins };
    }
    if (isRiskControlRet(q1.ret)) {
      return { taskStatus: 'risk_control', taskDone, taskTotal, taskExecuted, taskClaimed, taskRewardCoins };
    }
    if (!isHttpSuccess(q1.resp) || !isSuccessRetPayload(q1.json)) {
      return { taskStatus: 'error', taskDone, taskTotal, taskExecuted, taskClaimed, taskRewardCoins };
    }

    const model1 = extractCoinTaskList(q1.json);
    taskDone = parseFiniteNumber(q1.json?.data?.finishCount);
    taskTotal = parseFiniteNumber(q1.json?.data?.totalCount) ?? model1.length;

    // 1) 逛商品类任务
    for (const item of model1) {
      if (!hasBudget(steps)) break;
      if (!isCoinTaskPending(item) || !isClickGoodsTask(item)) continue;
      const pr = item?.progress || {};
      const need = Number(pr.needTimes || 1);
      const done = Number(pr.times || 0);
      const remain = Math.min(3, Math.max(1, need - done));
      const p = extractCoinTaskParams(item);
      for (let i = 0; i < remain && hasBudget(steps); i += 1) {
        steps += 1;
        const clickRes = await callH5Mtop(ctx, workingJar, {
          api: TAOCOIN_CLICK_GOODS_API,
          version: TAOCOIN_API_VERSION,
          method: 'GET',
          dataObj: {
            sceneId: String(p.sceneId || TAOCOIN_SCENE_ID),
            deliveryId: String(p.deliveryId || item?.id || ''),
            implId: String(p.implId || ''),
            asac: String(p.asac || TAOCOIN_ASAC_CLICK),
          },
          nowMs: nowMs + seq++,
          origin: TAOCOIN_TASK_ORIGIN,
          referer: TAOCOIN_TASK_REFERER,
          extraQuery: {
            isSec: '1',
            secType: '2',
            pageUrl: TAOCOIN_PRODUCT_TASK_URL,
            preventFallback: 'true',
          },
        });
        if (isRiskControlRet(clickRes.ret)) {
          return { taskStatus: 'risk_control', taskDone, taskTotal, taskExecuted, taskClaimed, taskRewardCoins };
        }
        if (isSessionExpiredRet(clickRes.status, clickRes.ret)) {
          return { taskStatus: 'auth_expired', taskDone, taskTotal, taskExecuted, taskClaimed, taskRewardCoins };
        }
        if (!isHttpSuccess(clickRes.resp) || !isSuccessRetPayload(clickRes.json)) break;
        taskExecuted += 1;
        if (hasBudget(steps)) await sleepFn(800);
      }
    }

    // 2) 浏览 / 跳转类任务
    for (const item of model1) {
      if (!hasBudget(steps)) break;
      if (!isCoinTaskPending(item) || isClickGoodsTask(item)) continue;
      const p = extractCoinTaskParams(item);
      const actionUrl = extractCoinTaskUrl(item);
      if (actionUrl && /^https:\/\//i.test(actionUrl)) {
        try {
          await ctx.http.get(actionUrl, buildHttpOptions(ctx, serializeCookieJar(workingJar), {
            origin: TAOCOIN_TASK_ORIGIN,
            referer: TAOCOIN_TASK_REFERER,
          }));
        } catch {
          // 页面预访问失败不影响 trigger
        }
        if (hasBudget(steps)) await sleepFn(1000);
      }
      if (!hasBudget(steps)) break;
      steps += 1;
      const trigRes = await callH5Mtop(ctx, workingJar, {
        api: TAOCOIN_SCENE_TRIGGER_API,
        version: TAOCOIN_API_VERSION,
        method: 'GET',
        dataObj: {
          sceneId: String(p.sceneId || TAOCOIN_SCENE_ID),
          deliveryId: String(p.deliveryId || item?.id || ''),
          implId: String(p.implId || ''),
          asac: String(p.asac || TAOCOIN_ASAC_COIN),
        },
        nowMs: nowMs + seq++,
        origin: TAOCOIN_TASK_ORIGIN,
        referer: TAOCOIN_TASK_REFERER,
        extraQuery: taskExtraQuery,
      });
      if (isRiskControlRet(trigRes.ret)) {
        return { taskStatus: 'risk_control', taskDone, taskTotal, taskExecuted, taskClaimed, taskRewardCoins };
      }
      if (isSessionExpiredRet(trigRes.status, trigRes.ret)) {
        return { taskStatus: 'auth_expired', taskDone, taskTotal, taskExecuted, taskClaimed, taskRewardCoins };
      }
      if (isHttpSuccess(trigRes.resp) && isSuccessRetPayload(trigRes.json)) {
        taskExecuted += 1;
      }
      if (hasBudget(steps)) await sleepFn(800);
    }

    // 3) 刷新任务面板并领取奖励
    const hadClaimable = model1.some(isCoinTaskClaimable);
    if ((taskExecuted > 0 || hadClaimable) && hasBudget(steps)) {
      const q2 = await queryScene(seq++);
      if (isHttpSuccess(q2.resp) && isSuccessRetPayload(q2.json)) {
        const model2 = extractCoinTaskList(q2.json);
        taskDone = parseFiniteNumber(q2.json?.data?.finishCount) ?? taskDone;
        taskTotal = parseFiniteNumber(q2.json?.data?.totalCount) ?? model2.length ?? taskTotal;

        for (const item of model2) {
          if (!hasBudget(steps)) break;
          if (!isCoinTaskClaimable(item)) continue;
          const p = extractCoinTaskParams(item);
          steps += 1;
          const awardRes = await callH5Mtop(ctx, workingJar, {
            api: TAOCOIN_SCENE_AWARD_API,
            version: TAOCOIN_API_VERSION,
            method: 'GET',
            dataObj: {
              activityId: String(p.activityId || ''),
              asac: String(p.asac || TAOCOIN_ASAC_COIN),
              awardIndex: String(p.awardIndex || '1'),
              deliveryId: String(p.deliveryId || item?.id || ''),
              fromToken: String(p.fromToken || ''),
              implId: String(p.implId || ''),
              samplingRate: String(p.samplingRate || '0'),
              sceneId: String(p.sceneId || TAOCOIN_SCENE_ID),
            },
            nowMs: nowMs + seq++,
            origin: TAOCOIN_TASK_ORIGIN,
            referer: TAOCOIN_TASK_REFERER,
            extraQuery: taskExtraQuery,
          });
          if (isRiskControlRet(awardRes.ret)) {
            return { taskStatus: 'risk_control', taskDone, taskTotal, taskExecuted, taskClaimed, taskRewardCoins };
          }
          if (isSessionExpiredRet(awardRes.status, awardRes.ret)) {
            return { taskStatus: 'auth_expired', taskDone, taskTotal, taskExecuted, taskClaimed, taskRewardCoins };
          }
          if (isHttpSuccess(awardRes.resp) && isSuccessRetPayload(awardRes.json)) {
            taskClaimed += 1;
            taskRewardCoins += extractAwardCoinAmount(awardRes.json);
            if (taskDone !== null) taskDone += 1;
          }
          if (hasBudget(steps)) await sleepFn(800);
        }
      }
    }

    return {
      taskStatus: 'success',
      taskDone,
      taskTotal,
      taskExecuted,
      taskClaimed,
      taskRewardCoins,
    };
  } catch {
    return { taskStatus: 'error', taskDone, taskTotal, taskExecuted, taskClaimed, taskRewardCoins };
  }
}

async function runTaocoinTask(ctx, workingJar, nowMs, options = {}) {
  let coinStatus = 'skipped';
  let coinAmount = null;
  let coinSaving = null;
  let coinSignDesc = '';
  let taskResult = {
    taskStatus: 'skipped',
    taskDone: null,
    taskTotal: null,
    taskExecuted: 0,
    taskClaimed: 0,
    taskRewardCoins: 0,
  };

  if (typeof ctx?.http?.post === 'function') {
    try {
      const signRes = await callH5Mtop(ctx, workingJar, {
        api: TAOCOIN_SIGN_API,
        version: TAOCOIN_API_VERSION,
        method: 'POST',
        dataObj: {},
        nowMs,
      });
      if (isSessionExpiredRet(signRes.status, signRes.ret)) {
        coinStatus = 'auth_expired';
      } else if (isRiskControlRet(signRes.ret)) {
        coinStatus = 'risk_control';
      } else if (
        isHttpSuccess(signRes.resp)
        && isSuccessRetPayload(signRes.json)
        && (Number(signRes.json?.data?.code) === 200 || signRes.json?.data?.data === true)
      ) {
        coinStatus = 'success';
      } else {
        coinStatus = 'error';
      }
    } catch {
      coinStatus = 'error';
    }
  }

  if (
    coinStatus !== 'auth_expired'
    && coinStatus !== 'risk_control'
    && settingEnabled(ctx, SETTINGS.coinTasksEnabled, true)
    && typeof ctx?.http?.get === 'function'
  ) {
    taskResult = await runTaocoinDailyTasks(ctx, workingJar, nowMs + 100, options);
  }

  if (coinStatus !== 'auth_expired' && typeof ctx?.http?.get === 'function') {
    try {
      const idxRes = await callH5Mtop(ctx, workingJar, {
        api: TAOCOIN_INDEX_API,
        version: TAOCOIN_API_VERSION,
        method: 'GET',
        dataObj: { bizCode: 'taoCoin', subBizCode: 'coinTown' },
        nowMs: nowMs + 500,
      });
      if (isHttpSuccess(idxRes.resp) && isSuccessRetPayload(idxRes.json)) {
        const model = idxRes.json?.data?.model || {};
        coinAmount = parseFiniteNumber(model?.userInfo?.coinAmount);
        coinSaving = sanitizeOptionalString(model?.userInfo?.coinSaving);
        coinSignDesc = sanitizeMessage(model?.signActivityInfo?.signProgressDesc || '', '').slice(0, 40);
      }
    } catch {
      // 余额查询失败不影响主签到流程
    }
  }

  const parts = [];
  if (coinStatus === 'success') {
    parts.push(coinAmount !== null ? `淘金币已签（${coinAmount}金币）` : '淘金币已签');
  } else if (coinStatus === 'risk_control') {
    parts.push(coinAmount !== null ? `淘金币风控跳过（${coinAmount}金币）` : '淘金币风控跳过');
  } else if (coinStatus === 'auth_expired') {
    parts.push('淘金币登录失效');
  } else if (coinAmount !== null) {
    parts.push(`淘金币 ${coinAmount}`);
  }

  if (taskResult.taskStatus === 'risk_control') {
    parts.push('任务风控跳过');
  } else if (taskResult.taskStatus === 'success') {
    const progressSuffix = taskResult.taskDone !== null && taskResult.taskTotal !== null && taskResult.taskTotal > 0
      ? `（${taskResult.taskDone}/${taskResult.taskTotal}）`
      : '';
    if (taskResult.taskRewardCoins > 0) {
      parts.push(`任务 +${taskResult.taskRewardCoins}金币${progressSuffix}`);
    } else if (taskResult.taskClaimed > 0) {
      parts.push(`任务领奖 ${taskResult.taskClaimed}项${progressSuffix}`);
    } else if (progressSuffix) {
      parts.push(`任务${progressSuffix}`);
    }
  }

  return {
    coinStatus,
    coinAmount,
    coinSaving,
    coinSignDesc,
    coinTaskStatus: taskResult.taskStatus,
    coinTaskDone: taskResult.taskDone,
    coinTaskTotal: taskResult.taskTotal,
    coinTaskReward: taskResult.taskRewardCoins > 0 ? taskResult.taskRewardCoins : null,
    messagePart: parts.join(' · '),
  };
}

function parseFiniteNumber(value) {
  if (value === null || value === undefined || typeof value === 'boolean') return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function extractTodayRewardText(signTask) {
  if (!signTask || !Array.isArray(signTask.progressList)) return '';
  const current = parseFiniteNumber(signTask.currentProgress);
  const match = (current !== null
    ? signTask.progressList.find((item) => parseFiniteNumber(item?.progress) === current)
    : null)
    || signTask.progressList.find((item) => item?.status === 'REACH' && Array.isArray(item?.rewards) && item.rewards.length > 0);
  if (!match || !Array.isArray(match.rewards) || match.rewards.length === 0) return '';
  const parts = [];
  for (const r of match.rewards) {
    if (!r || !r.amount) continue;
    if (r.type === 'YUANBAO') {
      parts.push(`+${r.amount}元宝`);
    } else if (r.type === 'WITHDRAW_CHANCE') {
      parts.push(`+${r.amount}${r.amountUnit || '元'}提现机会`);
    } else {
      parts.push(`+${r.amount}${r.amountUnit || ''}`);
    }
  }
  return parts.join('、');
}

function extractHongbaoPopAmount(pops) {
  const list = pops?.popList;
  if (!Array.isArray(list)) return '';
  const hit = list.find((p) => p?.type === 'MAJOR_HONGBAO_SEND_POP' && p?.materials?.amount);
  return hit ? String(hit.materials.amount) : '';
}

function extractStats(pageData) {
  const signTask = pageData?.signTask || {};
  const yuanbao = pageData?.yuanbaoAccount || {};
  const currentProgress = parseFiniteNumber(signTask.currentProgress);
  const totalProgress = parseFiniteNumber(signTask.totalProgress);
  const rewardText = extractTodayRewardText(signTask);
  const popHongbao = extractHongbaoPopAmount(pageData?.pops);
  const amount = parseFiniteNumber(yuanbao.amount);
  const cashValue = yuanbao.cashValue != null && yuanbao.cashValue !== '' ? String(yuanbao.cashValue) : null;
  const cashValueUnit = yuanbao.cashValueUnit || '元';
  const hongbaoValue = yuanbao.hongbaoValue != null && yuanbao.hongbaoValue !== '' ? String(yuanbao.hongbaoValue) : null;
  const hongbaoValueUnit = yuanbao.hongbaoValueUnit || '元';
  const progressPercent = yuanbao.progressPercent != null && yuanbao.progressPercent !== '' ? String(yuanbao.progressPercent) : null;
  const targetValue = yuanbao.targetValue != null && yuanbao.targetValue !== '' ? String(yuanbao.targetValue) : null;
  const leftTarget = yuanbao.leftTarget != null && yuanbao.leftTarget !== '' ? String(yuanbao.leftTarget) : null;
  const leftTargetUnit = yuanbao.leftTargetUnit || '个';
  return {
    autoSign: Boolean(pageData?.autoSign),
    signStatus: signTask.status || '',
    currentProgress,
    totalProgress,
    rewardText,
    popHongbao,
    amount,
    cashValue,
    cashValueUnit,
    hongbaoValue,
    hongbaoValueUnit,
    progressPercent,
    targetValue,
    leftTarget,
    leftTargetUnit,
  };
}

function formatBalanceSummary(stats) {
  if (!stats || typeof stats !== 'object') return '暂无余额统计';
  const parts = [];
  if (Number.isFinite(stats.amount)) parts.push(`${stats.amount} 元宝`);
  const moneyParts = [];
  if (stats.cashValue) moneyParts.push(`${stats.cashValue}${stats.cashValueUnit || '元'}现金`);
  if (stats.hongbaoValue) moneyParts.push(`${stats.hongbaoValue}${stats.hongbaoValueUnit || '元'}红包`);
  if (moneyParts.length) parts.push(moneyParts.join(' / '));
  return parts.length ? parts.join(' · ') : '暂无余额统计';
}

function formatProgressText(stats) {
  if (Number.isFinite(stats?.currentProgress) && Number.isFinite(stats?.totalProgress)) {
    return `第 ${stats.currentProgress}/${stats.totalProgress} 天`;
  }
  if (Number.isFinite(stats?.currentProgress)) {
    return `第 ${stats.currentProgress} 天`;
  }
  return '--';
}

async function recordAndNotify(ctx, record, { manual, notifyTitle }) {
  await writeJSON(ctx, KEYS.lastResult, record);
  if (record?.ok === true) {
    await writeJSON(ctx, KEYS.lastSuccess, record);
  }
  if (manual || settingEnabled(ctx, SETTINGS.checkinNotify)) {
    safeNotify(ctx, {
      title: notifyTitle || '淘宝红包每日签到',
      body: record.message,
      sound: record.ok === false,
      duration: record.ok === false ? 8 : 5,
    });
  }
  return record;
}

/**
 * 执行淘宝红包签到（H5 MTOP 自动签到）：支持 _m_h5_tk 自动刷新与同日幂等状态标记。
 */
export async function checkin(ctx, options = {}) {
  const { manual = false, nowMs = Date.now(), sleepFn = sleepMs } = options;
  if (!manual && !settingEnabled(ctx, SETTINGS.checkinEnabled)) {
    return { skipped: true, reason: 'disabled' };
  }

  const dateStr = formatUtc8(nowMs).slice(0, 10);
  const atIso = new Date(nowMs).toISOString();

  let auth = await buildEffectiveAuth(ctx);
  if (!auth.hasCookie2 && getSyncConfig(ctx)) {
    const pulled = await pullRemoteCache(ctx, nowMs);
    if (pulled.updatedLocal) {
      auth = await buildEffectiveAuth(ctx);
    }
  }
  if (!auth.hasCookie2) {
    return recordAndNotify(
      ctx,
      {
        at: atIso,
        date: dateStr,
        ok: false,
        status: 'missing_auth',
        message: '未捕获到淘宝登录态 Cookie，请开启 MITM 后打开淘宝「红包签到」页面一次',
      },
      { manual, notifyTitle: '淘宝红包每日签到 · 缺少登录态' },
    );
  }

  if (!ctx?.http || typeof ctx.http.get !== 'function') {
    throw new Error('缺少 ctx.http.get 运行环境');
  }

  const savedPageParams = await readJSON(ctx, KEYS.pageParams, {});
  const dataObj = {
    ...DEFAULT_PAGE_PARAMS,
    ...(savedPageParams && typeof savedPageParams === 'object' ? savedPageParams : {}),
  };
  const dataStr = JSON.stringify(dataObj);

  const workingJar = { ...auth.jar };
  let lastResp = null;
  let lastStatus = 0;
  let lastJson = null;
  let lastRet = '';

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const prevH5Tk = typeof workingJar._m_h5_tk === 'string' ? workingJar._m_h5_tk : '';
    const token = prevH5Tk ? prevH5Tk.split('_')[0] : '';
    const requestTs = nowMs + attempt;
    const url = buildH5MajorpageUrl(dataStr, requestTs, token);
    const cookieHeader = serializeCookieJar(workingJar);

    lastResp = await ctx.http.get(url, buildHttpOptions(ctx, cookieHeader));
    const setCookies = getHeader(lastResp?.headers, 'set-cookie');
    if (setCookies && setCookies.length > 0) {
      applySetCookiesToJar(setCookies, workingJar);
      await mergeSetCookies(ctx, setCookies);
    }

    lastStatus = Number(lastResp?.status);
    const rawText = await readBodyTextSafe(lastResp);
    lastJson = parseJsonSafe(rawText);
    lastRet = extractRetString(lastJson);

    const nextH5Tk = typeof workingJar._m_h5_tk === 'string' ? workingJar._m_h5_tk : '';
    if (attempt === 0 && isTokenRefreshRet(lastRet) && nextH5Tk && nextH5Tk !== prevH5Tk) {
      continue;
    }
    break;
  }

  if (isSessionExpiredRet(lastStatus, lastRet)) {
    return recordAndNotify(
      ctx,
      {
        at: atIso,
        date: dateStr,
        ok: false,
        status: 'auth_expired',
        message: '淘宝登录态已过期，请重新打开淘宝「红包签到」页面刷新 Cookie',
      },
      { manual, notifyTitle: '淘宝红包每日签到 · 登录态已过期' },
    );
  }

  if (isRiskControlRet(lastRet)) {
    return recordAndNotify(
      ctx,
      {
        at: atIso,
        date: dateStr,
        ok: false,
        status: 'risk_control',
        message: '淘宝红包签到触发风控验证，请打开淘宝 App 进入「红包签到」页面手动完成一次',
      },
      { manual, notifyTitle: '淘宝红包每日签到 · 风控提示' },
    );
  }

  if (!isHttpSuccess(lastResp)) {
    const errMsg = sanitizeMessage(lastRet || `HTTP ${lastStatus || '异常'}`);
    return recordAndNotify(
      ctx,
      {
        at: atIso,
        date: dateStr,
        ok: false,
        status: 'error',
        message: `签到请求失败：${errMsg}`,
      },
      { manual, notifyTitle: '淘宝红包每日签到失败' },
    );
  }

  if (!lastJson || typeof lastJson !== 'object') {
    return recordAndNotify(
      ctx,
      {
        at: atIso,
        date: dateStr,
        ok: false,
        status: 'error',
        message: '淘宝红包签到接口返回非 JSON 数据',
      },
      { manual, notifyTitle: '淘宝红包每日签到失败' },
    );
  }

  const outerData = lastJson.data;
  const pageData = outerData?.data;
  const isSuccessRet = isSuccessRetPayload(lastJson);
  const isBizOk = outerData?.bizSuccess === true;
  const isSigned = pageData?.signTask?.status === 'SIGN';

  if (isSuccessRet && isBizOk && isSigned) {
    const prevSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
    const prevResult = await readJSON(ctx, KEYS.lastResult, null);
    const alreadyDoneToday = Boolean(
      (prevSuccess?.ok && prevSuccess?.date === dateStr) ||
      (prevResult?.ok && prevResult?.date === dateStr),
    );
    const stats = extractStats(pageData);
    const prevStats = await readJSON(ctx, KEYS.lastStats, null);
    let coinResult = null;
    if (settingEnabled(ctx, SETTINGS.coinEnabled, true)) {
      coinResult = await runTaocoinTask(ctx, workingJar, nowMs + 10, { sleepFn });
      stats.coinStatus = coinResult.coinStatus;
      stats.coinAmount = coinResult.coinAmount !== null ? coinResult.coinAmount : parseFiniteNumber(prevStats?.coinAmount);
      stats.coinSaving = coinResult.coinSaving || sanitizeOptionalString(prevStats?.coinSaving);
      stats.coinSignDesc = coinResult.coinSignDesc || (typeof prevStats?.coinSignDesc === 'string' ? prevStats.coinSignDesc : '');
      stats.coinTaskDone = coinResult.coinTaskDone !== null ? coinResult.coinTaskDone : parseFiniteNumber(prevStats?.coinTaskDone);
      stats.coinTaskTotal = coinResult.coinTaskTotal !== null ? coinResult.coinTaskTotal : parseFiniteNumber(prevStats?.coinTaskTotal);
      stats.coinTaskReward = coinResult.coinTaskReward !== null ? coinResult.coinTaskReward : parseFiniteNumber(prevStats?.coinTaskReward);
    } else if (prevStats && typeof prevStats === 'object') {
      stats.coinStatus = typeof prevStats.coinStatus === 'string' ? prevStats.coinStatus : '';
      stats.coinAmount = parseFiniteNumber(prevStats.coinAmount);
      stats.coinSaving = sanitizeOptionalString(prevStats.coinSaving);
      stats.coinSignDesc = typeof prevStats.coinSignDesc === 'string' ? prevStats.coinSignDesc : '';
      stats.coinTaskDone = parseFiniteNumber(prevStats.coinTaskDone);
      stats.coinTaskTotal = parseFiniteNumber(prevStats.coinTaskTotal);
      stats.coinTaskReward = parseFiniteNumber(prevStats.coinTaskReward);
    }
    await writeJSON(ctx, KEYS.lastStats, stats);

    const progressText = formatProgressText(stats);
    const balanceSummary = formatBalanceSummary(stats);
    const detailParts = [];
    if (progressText !== '--') detailParts.push(progressText);
    if (stats.rewardText) detailParts.push(stats.rewardText);
    const head = alreadyDoneToday ? '今日已签到' : '今日签到成功';
    const progressPart = detailParts.length ? `（${detailParts.join('，')}）` : '';
    const coinPart = coinResult?.messagePart ? ` · ${coinResult.messagePart}` : '';
    const message = `${head}${progressPart} · ${balanceSummary}${coinPart}`;

    const saved = await recordAndNotify(
      ctx,
      {
        at: atIso,
        date: dateStr,
        ok: true,
        status: alreadyDoneToday ? 'already' : 'success',
        alreadySignedIn: alreadyDoneToday,
        currentProgress: stats.currentProgress,
        totalProgress: stats.totalProgress,
        rewardText: stats.rewardText,
        amount: stats.amount,
        cashValue: stats.cashValue,
        hongbaoValue: stats.hongbaoValue,
        coinStatus: stats.coinStatus || '',
        coinAmount: parseFiniteNumber(stats.coinAmount),
        coinSaving: stats.coinSaving || null,
        coinSignDesc: stats.coinSignDesc || '',
        coinTaskDone: parseFiniteNumber(stats.coinTaskDone),
        coinTaskTotal: parseFiniteNumber(stats.coinTaskTotal),
        coinTaskReward: parseFiniteNumber(stats.coinTaskReward),
        message,
      },
      { manual, notifyTitle: '淘宝红包每日签到' },
    );
    await pushRemoteCache(ctx, saved, stats, nowMs);
    return saved;
  }

  const fallbackErr = sanitizeMessage(
    isSuccessRet
      ? (
        outerData?.errorMsg
        || outerData?.msg
        || outerData?.message
        || (pageData?.signTask?.status ? `签到状态为 ${pageData.signTask.status}` : '签到未成功（未返回有效签到状态）')
      )
      : (lastRet || outerData?.errorMsg || outerData?.msg || outerData?.message || '签到未成功（未返回有效签到状态）'),
  );
  return recordAndNotify(
    ctx,
    {
      at: atIso,
      date: dateStr,
      ok: false,
      status: 'error',
      message: `签到失败：${fallbackErr}`,
    },
    { manual, notifyTitle: '淘宝红包每日签到失败' },
  );
}

async function getStatusSnapshot(ctx, nowMs = Date.now(), overrideResult = null) {
  let auth = await buildEffectiveAuth(ctx);
  let storedSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
  let lastResult = overrideResult || (await readJSON(ctx, KEYS.lastResult, null));
  let stats = await readJSON(ctx, KEYS.lastStats, {});
  const dailyPlan = await readJSON(ctx, KEYS.dailyPlan, null);
  const randomEnabled = settingEnabled(ctx, SETTINGS.randomSchedule, true);
  const randomWindow = parseRandomWindow(getEnvString(ctx, SETTINGS.randomWindow)).key;

  const effectiveLastSuccessArg = overrideResult?.ok === true ? overrideResult : storedSuccess;
  let validity = inspectDailyCacheValidity(effectiveLastSuccessArg, lastResult, nowMs);
  if (!overrideResult && (!validity.isValid || !auth.hasCookie2)) {
    const remote = await pullRemoteCache(ctx, nowMs);
    if (remote.updatedLocal) {
      auth = await buildEffectiveAuth(ctx);
      storedSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
      lastResult = await readJSON(ctx, KEYS.lastResult, null);
      stats = await readJSON(ctx, KEYS.lastStats, {});
      validity = inspectDailyCacheValidity(storedSuccess, lastResult, nowMs);
    }
  } else if (!overrideResult && validity.isValid) {
    await backfillRemoteIfNeeded(ctx, validity.lastSuccess, nowMs);
  }
  const {
    todayDate,
    checkedInToday,
    isExpired,
    todayFailed,
    refetchFailed,
    validityStatus,
    validityLabel,
    refetchHint,
    expiresAt: cacheExpiresAt,
    lastSuccess,
    successAtMs,
    successDate,
    lastAtMs,
    lastDate,
  } = validity;
  const plannedTime = !checkedInToday && randomEnabled && dailyPlan?.date === todayDate && dailyPlan?.targetTime
    ? dailyPlan.targetTime
    : null;

  let badgeLabel = '待签到';
  let badgeTone = 'warn';
  if (checkedInToday) {
    badgeLabel = '今日已签';
    badgeTone = 'ok';
  } else if (refetchFailed) {
    if (lastResult?.status === 'auth_expired') badgeLabel = '已过期·失效';
    else if (lastResult?.status === 'risk_control') badgeLabel = '已过期·风控';
    else if (lastResult?.status === 'missing_auth') badgeLabel = '未登录';
    else badgeLabel = '已过期·失败';
    badgeTone = 'error';
  } else if (todayFailed) {
    if (lastResult?.status === 'auth_expired') badgeLabel = '登录失效';
    else if (lastResult?.status === 'risk_control') badgeLabel = '风控拦截';
    else if (lastResult?.status === 'missing_auth') badgeLabel = '未登录';
    else badgeLabel = '签到异常';
    badgeTone = 'error';
  } else if (!auth.hasCookie2) {
    badgeLabel = '未登录';
    badgeTone = 'error';
  } else if (isExpired) {
    badgeLabel = '待签到';
    badgeTone = 'warn';
  }

  const authUpdatedAtRaw = await storageGet(ctx, KEYS.cookiesUpdatedAt, '');
  const authUpdatedAtMs = authUpdatedAtRaw ? Date.parse(authUpdatedAtRaw) : NaN;
  const authFailLooksExpired = Boolean(
    lastResult &&
    lastResult.ok === false &&
    (
      lastResult.status === 'auth_expired' ||
      lastResult.status === 'expired' ||
      /登录.*过期|登录.*失效|Cookie.*失效|请重新.*登录|令牌.*过期/i.test(String(lastResult.message || ''))
    )
  );
  const latestGoodAuthMs = Math.max(
    Number.isFinite(successAtMs) ? successAtMs : 0,
    Number.isFinite(authUpdatedAtMs) ? authUpdatedAtMs : 0,
  );
  const authExpired = Boolean(
    auth.hasCookie2 &&
    authFailLooksExpired &&
    (!Number.isFinite(lastAtMs) || latestGoodAuthMs === 0 || lastAtMs >= latestGoodAuthMs)
  );
  if (authExpired && !checkedInToday) {
    badgeLabel = '登录失效';
    badgeTone = 'error';
  }

  const authStatus = authExpired
    ? '已失效（请重新捕获登录态）'
    : auth.isComplete
      ? `完整（${auth.cookieCount} 项 Cookie）`
      : auth.hasCookie2
        ? `已捕获 cookie2（缺辅助会话项，共 ${auth.cookieCount} 项）`
        : auth.hasAnyCookie
          ? `不完整（缺 cookie2，共 ${auth.cookieCount} 项）`
          : '未捕获';

  const authShortStatus = authExpired
    ? '已失效'
    : auth.isComplete
      ? `完整（${auth.cookieCount} 项）`
      : auth.hasCookie2
        ? '部分捕获'
        : '未捕获';

  const authTone = authExpired ? 'error' : auth.isComplete ? 'ok' : auth.hasCookie2 ? 'warn' : 'error';

  const lastTimeShort = Number.isFinite(lastAtMs)
    ? (lastDate === todayDate ? formatUtc8(lastAtMs).slice(11) : formatUtc8(lastAtMs).slice(5))
    : '--';

  const lastSuccessTimeShort = Number.isFinite(successAtMs)
    ? (successDate === todayDate ? formatUtc8(successAtMs).slice(11) : formatUtc8(successAtMs).slice(5))
    : '--';

  const lastSuccessSummary = lastSuccess?.message
    ? `${lastSuccess.message} (${formatUtc8(successAtMs)})`
    : '暂无成功记录';

  const todayStatusText = checkedInToday
    ? (lastSuccess?.message || '今日已签到')
    : refetchFailed
      ? `数据已过期 · 重新抓取失败（${lastResult?.message || '请求异常'}）`
      : todayFailed
        ? (lastResult?.message || '今日签到异常')
        : isExpired
          ? (plannedTime ? `今日计划 ${plannedTime} 签到（昨日数据）` : '今日待签到（展示昨日数据）')
          : plannedTime
            ? `今日计划 ${plannedTime} 签到`
            : '今日尚未签到';

  const lastSummary = refetchFailed
    ? `上次成功：${lastSuccessSummary}｜本次失败：${lastResult.message}`
    : lastResult?.message
      ? `${lastResult.message} (${formatUtc8(lastAtMs || nowMs)})`
      : '暂无签到记录';

  const progressText = formatProgressText(stats);
  const balanceSummary = formatBalanceSummary(stats);
  const coinSummary = formatCoinSummary(stats);
  const coinAmount = parseFiniteNumber(stats?.coinAmount);

  const syncConfigured = Boolean(getSyncConfig(ctx));
  const storedSyncStatus = syncConfigured ? await storageGet(ctx, KEYS.syncStatus, '') : '';
  const syncStatus = !syncConfigured ? 'disabled' : (storedSyncStatus || 'ready');

  return {
    hasCookie2: auth.hasCookie2,
    hasCompanion: auth.hasCompanion,
    isComplete: auth.isComplete,
    hasH5Token: auth.hasH5Token,
    cookieCount: auth.cookieCount,
    checkedInToday,
    todayFailed,
    isExpired,
    refetchFailed,
    validityStatus,
    validityLabel,
    refetchHint,
    expiresAt: cacheExpiresAt,
    lastSuccess: lastSuccess || null,
    lastSuccessAt: lastSuccess?.at || null,
    lastSuccessTimeShort,
    lastSuccessSummary,
    badgeLabel,
    badgeTone,
    authStatus,
    authShortStatus,
    authTone,
    authExpired,
    progressText,
    balanceSummary,
    coinSummary,
    coinStatus: typeof stats?.coinStatus === 'string' ? stats.coinStatus : '',
    coinAmount,
    coinSaving: stats?.coinSaving || null,
    coinSignDesc: typeof stats?.coinSignDesc === 'string' ? stats.coinSignDesc : '',
    amount: Number.isFinite(stats?.amount) ? stats.amount : null,
    cashValue: stats?.cashValue || null,
    hongbaoValue: stats?.hongbaoValue || null,
    lastResult: lastResult || null,
    lastTimeShort,
    todayStatusText,
    lastSummary,
    plannedTime,
    randomScheduleEnabled: randomEnabled,
    randomWindow,
    syncConfigured,
    syncStatus,
  };
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatUtc8Seconds(ms) {
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms + 8 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

function renderHtmlPage(title, statusData, actionResult = null) {
  let banner = '';
  if (actionResult) {
    if (actionResult.reusedCache) {
      banner = `<div class="banner ok">${escapeHtml(actionResult.bannerMessage || `今日数据仍在有效期内（复用缓存，未重复抓取）：${actionResult.message}`)}</div>`;
    } else if (actionResult.ok) {
      banner = `<div class="banner ok">${escapeHtml(actionResult.message)}</div>`;
    } else if (statusData.refetchFailed) {
      banner = `<div class="banner error">重新抓取失败：${escapeHtml(actionResult.message)}（已保留上次成功数据，数据仍已过期）</div>`;
    } else {
      banner = `<div class="banner error">${escapeHtml(actionResult.message)}</div>`;
    }
  } else if (statusData.authExpired) {
    banner = '<div class="banner error">登录态已失效，请重新抓取或登录。</div>';
  } else if (statusData.refetchFailed) {
    banner = `<div class="banner error">数据已过期 · 最近一次重新抓取失败（${escapeHtml(statusData.lastResult?.message || '未知错误')}），当前保留上次成功数据，请重新抓取。</div>`;
  } else if (statusData.isExpired) {
    banner = `<div class="banner warn">跨日待签：当前展示的是 ${escapeHtml(statusData.lastSuccess?.date || '')} 的昨日数据，今日尚未签到，等待自动签到或点击「立即签到」更新。</div>`;
  }
  const toneClass = statusData.authTone;
  const planText = !statusData.randomScheduleEnabled
    ? '固定 Cron 定时'
    : statusData.checkedInToday
      ? '今日已完成'
      : statusData.plannedTime
        ? `${statusData.plannedTime}（随机窗口 ${statusData.randomWindow}）`
        : `随机窗口 ${statusData.randomWindow}（待生成）`;
  const primaryAction = statusData.refetchFailed
    ? `<a class="btn" href="${VIRTUAL_CHECKIN_URL}">重新抓取（立即签到）</a>`
    : statusData.isExpired
      ? `<a class="btn" href="${VIRTUAL_CHECKIN_URL}">立即签到（更新今日数据）</a>`
      : statusData.checkedInToday
        ? `<a class="btn" href="${VIRTUAL_CHECKIN_URL}">立即签到（复用缓存）</a><a class="btn sec" href="${VIRTUAL_CHECKIN_URL}?force=1">强制重新抓取</a>`
        : `<a class="btn" href="${VIRTUAL_CHECKIN_URL}">立即签到</a>`;
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: light dark; --bg:#f6f7fb; --card:#ffffff; --fg:#111827; --muted:#6b7280; --bd:#e5e7eb; --accent:#ff5000; }
  @media (prefers-color-scheme: dark) { :root { --bg:#111318; --card:#1b1f27; --fg:#f3f4f6; --muted:#9ca3af; --bd:#2b313d; --accent:#fb923c; } }
  body { margin:0; padding:20px 16px; font-family:-apple-system,BlinkMacSystemFont,sans-serif; background:var(--bg); color:var(--fg); }
  .wrap { max-width:480px; margin:0 auto; }
  .card { background:var(--card); border:1px solid var(--bd); border-radius:14px; padding:18px; }
  h1 { font-size:18px; margin:0 0 12px; }
  .banner { padding:10px 12px; border-radius:10px; font-size:14px; font-weight:600; margin-bottom:14px; }
  .banner.ok, .ok { color:#15803d; }
  .banner.ok { background:rgba(21,128,61,.12); }
  .warn { color:#b45309; }
  .banner.warn { background:rgba(180,83,9,.12); }
  .banner.error, .error { color:#b91c1c; }
  .banner.error { background:rgba(185,28,28,.12); }
  .row { display:flex; justify-content:space-between; gap:12px; padding:8px 0; border-bottom:1px solid var(--bd); font-size:14px; }
  .row:last-of-type { border-bottom:none; }
  .k { color:var(--muted); flex-shrink:0; }
  .v { text-align:right; font-weight:500; word-break:break-word; }
  .actions { display:flex; gap:10px; flex-wrap:wrap; margin-top:16px; }
  a.btn { flex:1; min-width:110px; text-align:center; padding:10px 12px; border-radius:10px; text-decoration:none; font-size:14px; font-weight:600; background:var(--accent); color:#fff; }
  a.btn.sec { background:transparent; color:var(--fg); border:1px solid var(--bd); }
</style>
</head>
<body>
<div class="wrap">
  <div class="card">
    <h1>${escapeHtml(title)}</h1>
    ${banner}
    <div class="row"><span class="k">签到状态</span><span class="v ${statusData.badgeTone}">${escapeHtml(statusData.validityLabel)}</span></div>
    <div class="row"><span class="k">数据日期</span><span class="v">${escapeHtml(formatUtc8Seconds(statusData.lastSuccess?.at ? Date.parse(statusData.lastSuccess.at) : NaN) || statusData.lastSuccess?.date || '暂无')}</span></div>
    <div class="row"><span class="k">登录态</span><span class="v ${toneClass}">${escapeHtml(statusData.authStatus)}</span></div>
    <div class="row"><span class="k">签到进度</span><span class="v">${escapeHtml(statusData.progressText)}</span></div>
    <div class="row"><span class="k">账户余额</span><span class="v">${escapeHtml(statusData.balanceSummary)}</span></div>
    <div class="row"><span class="k">淘金币</span><span class="v">${escapeHtml(statusData.coinSummary)}</span></div>
    <div class="row"><span class="k">H5 令牌</span><span class="v">${statusData.hasH5Token ? '已缓存' : '首次请求自动获取'}</span></div>
    <div class="row"><span class="k">签到计划</span><span class="v">${escapeHtml(planText)}</span></div>
    <div class="row"><span class="k">上次成功</span><span class="v">${escapeHtml(statusData.lastSuccessSummary)}</span></div>
    <div class="row"><span class="k">最近结果</span><span class="v">${escapeHtml(statusData.lastSummary)}</span></div>
    <div class="actions">
      ${primaryAction}
      <a class="btn sec" href="${VIRTUAL_STATUS_URL}">刷新状态</a>
    </div>
  </div>
</div>
</body>
</html>`;
}

function wantsJsonResponse(ctx) {
  const url = String(ctx?.request?.url || '');
  if (/[?&]format=json(?:&|$)/i.test(url)) return true;
  const accept = firstHeader(ctx?.request?.headers, 'accept');
  return /application\/json/i.test(accept) && !/text\/html/i.test(accept);
}

function sendSyntheticResponse(ctx, { status = 200, headers = {}, body = '' }) {
  const payload = { status, headers, body };
  if (ctx && typeof ctx.respond === 'function') {
    return ctx.respond(payload);
  }
  return { response: payload };
}

const WIDGET_TONES = {
  ok: {
    bg: { light: '#E7F6EC', dark: '#163522' },
    fg: { light: '#15803D', dark: '#4ADE80' },
  },
  warn: {
    bg: { light: '#FEF3C7', dark: '#3D2B10' },
    fg: { light: '#B45309', dark: '#FBBF24' },
  },
  error: {
    bg: { light: '#FEE2E2', dark: '#451A1A' },
    fg: { light: '#B91C1C', dark: '#F87171' },
  },
};

function makeWidgetText(text, font, textColor, extra = {}) {
  return {
    type: 'text',
    text: String(text),
    font,
    textColor,
    maxLines: 1,
    minScale: 0.72,
    ...extra,
  };
}

function makeWidgetRow(label, value, valueColor, valueFont = { size: 12, weight: 'medium' }) {
  return {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    gap: 8,
    children: [
      makeWidgetText(label, { size: 12 }, { light: '#6B7280', dark: '#9CA3AF' }),
      { type: 'spacer' },
      makeWidgetText(value, valueFont, valueColor, { textAlign: 'right' }),
    ],
  };
}

function computeWidgetRefreshAfter(nowMs, snap) {
  const dayStartMs = getUtc8DayStartMs(nowMs);
  if (snap.checkedInToday) {
    // 今日已签：当天不再刷新，次日 UTC+8 00:05 自动刷新恢复待签到状态
    return new Date(dayStartMs + 24 * 3600 * 1000 + 5 * 60 * 1000).toISOString();
  }
  const win = parseRandomWindow(snap.randomWindow);
  const windowStartMs = dayStartMs + win.startHour * 3600 * 1000;
  const windowEndMs = dayStartMs + win.endHour * 3600 * 1000;
  if (snap.randomScheduleEnabled && nowMs < windowStartMs) {
    // 窗口开始前（如凌晨）避免空刷，等到窗口开始后 5 分钟首次刷新
    return new Date(windowStartMs + 5 * 60 * 1000).toISOString();
  }
  if (nowMs >= windowStartMs && nowMs < windowEndMs) {
    // 签到窗口内每 10 分钟刷新一次，及时同步状态
    return new Date(nowMs + 10 * 60 * 1000).toISOString();
  }
  // 窗口结束后仍未签或异常：每 30 分钟刷新一次
  return new Date(nowMs + 30 * 60 * 1000).toISOString();
}

export async function buildStatusWidget(ctx, nowMs = Date.now(), overrideResult = null) {
  const family = ctx?.widgetFamily || 'systemMedium';
  const snap = await getStatusSnapshot(ctx, nowMs, overrideResult);
  const badgeTone = WIDGET_TONES[snap.badgeTone] || WIDGET_TONES.warn;
  const authTone = WIDGET_TONES[snap.authTone] || WIDGET_TONES.error;
  const refreshAfter = computeWidgetRefreshAfter(nowMs, snap);
  const primaryFg = { light: '#111827', dark: '#F3F4F6' };
  const secondaryFg = { light: '#6B7280', dark: '#9CA3AF' };
  const mutedFg = { light: '#9CA3AF', dark: '#6B7280' };
  const accentFg = { light: '#FF5000', dark: '#FB923C' };

  if (family === 'accessoryInline') {
    return {
      type: 'widget',
      refreshAfter,
      children: [
        makeWidgetText(`淘宝红包 · ${snap.badgeLabel}`, { size: 'caption1', weight: 'medium' }, primaryFg),
      ],
    };
  }

  if (family === 'accessoryCircular') {
    return {
      type: 'widget',
      refreshAfter,
      padding: 4,
      children: [
        {
          type: 'stack',
          direction: 'column',
          alignItems: 'center',
          gap: 1,
          children: [
            makeWidgetText('红包签到', { size: 10, weight: 'bold' }, accentFg),
            makeWidgetText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg, { minScale: 0.6 }),
          ],
        },
      ],
    };
  }

  if (family === 'accessoryRectangular') {
    return {
      type: 'widget',
      refreshAfter,
      padding: 6,
      gap: 3,
      children: [
        {
          type: 'stack',
          direction: 'row',
          alignItems: 'center',
          gap: 4,
          children: [
            makeWidgetText('淘宝红包每日签到', { size: 11, weight: 'bold' }, primaryFg),
            { type: 'spacer' },
            makeWidgetText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg),
          ],
        },
        makeWidgetText(`状态：${snap.todayStatusText}`, { size: 10 }, primaryFg),
        makeWidgetText(`凭证：${snap.authShortStatus}`, { size: 10 }, secondaryFg),
      ],
    };
  }

  const isSmall = family === 'systemSmall';
  const isLarge = family === 'systemLarge' || family === 'systemExtraLarge';
  const cardBg = { light: '#FFFFFF', dark: '#1E2229' };
  const widgetBg = { light: '#F6F7FB', dark: '#14161A' };

  const header = {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    gap: isSmall ? 5 : 6,
    children: [
      {
        type: 'image',
        src: 'sf-symbol:gift.circle.fill',
        color: accentFg,
        width: isSmall ? 13 : (isLarge ? 16 : 14),
        height: isSmall ? 13 : (isLarge ? 16 : 14),
      },
      makeWidgetText(
        isSmall ? '淘宝红包' : '淘宝红包每日签到',
        { size: isSmall ? 12 : (isLarge ? 15 : 13.5), weight: 'bold' },
        primaryFg,
      ),
      { type: 'spacer' },
      {
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        padding: isLarge ? [3, 8, 3, 8] : [2, 6, 2, 6],
        borderRadius: 999,
        backgroundColor: badgeTone.bg,
        children: [
          makeWidgetText(snap.badgeLabel, { size: isLarge ? 11 : 10, weight: 'semibold' }, badgeTone.fg),
        ],
      },
    ],
  };

  let body;
  if (isSmall) {
    body = {
      type: 'stack',
      direction: 'column',
      gap: 6,
      padding: [8, 9, 8, 9],
      borderRadius: 10,
      backgroundColor: cardBg,
      children: [
        makeWidgetText(snap.todayStatusText, { size: 11.5, weight: 'semibold' }, badgeTone.fg, { maxLines: 2 }),
        makeWidgetText(`凭证：${snap.authShortStatus}`, { size: 10.5 }, authTone.fg),
        makeWidgetText(snap.balanceSummary, { size: 9.5, family: 'Menlo' }, secondaryFg),
      ],
    };
  } else {
    const balanceLine = `${snap.progressText} · ${snap.balanceSummary}${!isLarge && snap.coinAmount !== null ? ` · ${snap.coinAmount}金币` : ''}`;
    const rows = [
      makeWidgetRow('今日状态', snap.todayStatusText, (snap.checkedInToday || snap.isExpired || snap.todayFailed) ? badgeTone.fg : primaryFg, { size: isLarge ? 13 : 12, weight: 'semibold' }),
      makeWidgetRow('登录凭证', snap.authShortStatus, authTone.fg, { size: isLarge ? 13 : 12, weight: 'semibold' }),
      makeWidgetRow('进度与余额', balanceLine, primaryFg, { size: isLarge ? 12 : 11, weight: 'medium', family: 'Menlo' }),
    ];
    if (isLarge) {
      rows.push(makeWidgetRow('淘金币', snap.coinSummary, primaryFg, { size: 12, weight: 'medium', family: 'Menlo' }));
      rows.push(makeWidgetRow('最近执行', snap.lastSummary, secondaryFg, { size: 12, weight: 'regular' }));
    }
    body = {
      type: 'stack',
      direction: 'column',
      gap: isLarge ? 10 : 7,
      padding: isLarge ? [12, 14, 12, 14] : [8, 12, 8, 12],
      borderRadius: 12,
      backgroundColor: cardBg,
      children: rows,
    };
  }

  const syncBadge = snap.syncConfigured
    ? (snap.syncStatus === 'synced' ? 'Davflare 已同步' : snap.syncStatus === 'unauthorized' ? 'Davflare 未授权' : 'Davflare 同步')
    : '';
  const syncBadgeCompact = snap.syncConfigured
    ? (snap.syncStatus === 'synced' ? 'Davflare 已同步' : snap.syncStatus === 'unauthorized' ? 'Davflare 未授权' : 'Davflare')
    : '';
  const footerLeft = snap.isExpired
    ? (isSmall
      ? (snap.refetchFailed ? '已过期 · 抓取失败' : (syncBadgeCompact ? `昨日数据 · ${syncBadgeCompact}` : '昨日数据 · 待签'))
      : `${snap.refetchFailed ? '数据已过期 · 保留上次成功数据 · 请在状态页重抓' : '昨日数据 · 今日待签到'}${syncBadge ? ` · ${syncBadge}` : ''}`)
    : (isSmall
      ? (syncBadgeCompact || '每日自动签到')
      : (syncBadge ? `每日自动签到 · ${syncBadge}` : 'H5 MTOP 自动签到 · MITM 捕获'));
  const footerRight = snap.isExpired
    ? `上次 ${snap.lastSuccessTimeShort}`
    : (isSmall ? snap.lastTimeShort : `刷新 ${formatUtc8(nowMs).slice(11)}`);
  const footer = isSmall
    ? {
      type: 'stack',
      direction: 'row',
      alignItems: 'center',
      children: [
        makeWidgetText(footerLeft, { size: 10 }, mutedFg),
        { type: 'spacer' },
        makeWidgetText(footerRight, { size: 10, family: 'Menlo' }, mutedFg),
      ],
    }
    : {
      type: 'stack',
      direction: 'row',
      alignItems: 'center',
      children: [
        makeWidgetText(footerLeft, { size: isLarge ? 11 : 10 }, mutedFg),
        { type: 'spacer' },
        makeWidgetText(footerRight, { size: isLarge ? 11 : 10, family: 'Menlo' }, mutedFg, { textAlign: 'right' }),
      ],
    };

  return {
    type: 'widget',
    refreshAfter,
    padding: isSmall ? [10, 11, 10, 11] : (isLarge ? 14 : [10, 14, 10, 14]),
    gap: isSmall ? 5 : (isLarge ? 10 : 6),
    backgroundColor: widgetBg,
    children: [header, body, { type: 'spacer' }, footer],
  };
}

export default async function (ctx = {}) {
  const mode = ctx?.env?.MODE;
  if (mode === 'notification-test') {
    safeNotify(ctx, {
      title: '淘宝红包通知测试',
      body: 'Egern 通知脚本已成功运行。',
      sound: false,
      duration: 8,
    });
    return {
      type: 'widget',
      children: [
        {
          type: 'text',
          text: '通知测试已发送',
          font: { size: 'body', weight: 'semibold' },
          textColor: '#24352A',
        },
      ],
      backgroundColor: '#E8F3EC',
      padding: 16,
    };
  }

  if (mode === 'http-status') {
    const snap = await getStatusSnapshot(ctx);
    if (wantsJsonResponse(ctx)) {
      return sendSyntheticResponse(ctx, {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
        body: JSON.stringify({ ok: true, ...snap }),
      });
    }
    return sendSyntheticResponse(ctx, {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      body: renderHtmlPage('淘宝红包每日签到 · 状态', snap),
    });
  }

  if (mode === 'http-checkin') {
    const nowMs = Date.now();
    const force = /[?&]force=(?:1|true)(?:&|$)/i.test(String(ctx?.request?.url || ''));
    let storedSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
    let storedResult = await readJSON(ctx, KEYS.lastResult, null);
    let preValidity = inspectDailyCacheValidity(storedSuccess, storedResult, nowMs);
    let fromRemoteCache = false;
    if (!preValidity.isValid && !force) {
      const remote = await pullRemoteCache(ctx, nowMs);
      if (remote.updatedLocal) {
        storedSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
        storedResult = await readJSON(ctx, KEYS.lastResult, null);
        preValidity = inspectDailyCacheValidity(storedSuccess, storedResult, nowMs);
        if (preValidity.isValid) fromRemoteCache = true;
      }
    }
    let actionResult;
    if (preValidity.isValid && !force) {
      if (!fromRemoteCache) {
        await backfillRemoteIfNeeded(ctx, preValidity.lastSuccess, nowMs);
      }
      actionResult = {
        ...preValidity.lastSuccess,
        reusedCache: true,
        cached: true,
        fromRemoteCache,
        bannerMessage: fromRemoteCache
          ? `已从跨设备同步缓存复用今日数据（未重复抓取）：${preValidity.lastSuccess.message}`
          : `今日数据仍在有效期内，已复用缓存（未重复抓取）：${preValidity.lastSuccess.message}`,
      };
    } else {
      try {
        actionResult = await checkin(ctx, { manual: true, nowMs });
      } catch (error) {
        const message = sanitizeMessage(error instanceof Error ? error.message : String(error));
        actionResult = {
          at: new Date(nowMs).toISOString(),
          date: formatUtc8(nowMs).slice(0, 10),
          ok: false,
          status: 'error',
          message,
        };
        await writeJSON(ctx, KEYS.lastResult, actionResult);
        safeNotify(ctx, {
          title: '淘宝红包每日签到失败',
          body: message,
          sound: true,
          duration: 8,
        });
      }
    }
    const snap = await getStatusSnapshot(ctx, nowMs, actionResult);
    if (wantsJsonResponse(ctx)) {
      return sendSyntheticResponse(ctx, {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
        body: JSON.stringify({ ok: Boolean(actionResult.ok), result: actionResult, status: snap }),
      });
    }
    return sendSyntheticResponse(ctx, {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      body: renderHtmlPage('淘宝红包每日签到 · 结果', snap, actionResult),
    });
  }

  if (mode === 'status') {
    return buildStatusWidget(ctx);
  }

  try {
    switch (mode) {
      case 'capture-request':
        await captureRequest(ctx);
        return;
      case 'capture-response-cookie':
        await captureResponseCookie(ctx);
        return;
      case 'checkin-manual': {
        const res = await checkin(ctx, { manual: true });
        return buildStatusWidget(ctx, Date.now(), res);
      }
      case 'checkin':
      default:
        return await runScheduledCheckin(ctx);
    }
  } catch (error) {
    const message = sanitizeMessage(error instanceof Error ? error.message : String(error));
    const isCheckin = !mode || mode === 'checkin' || mode === 'checkin-manual';
    if (isCheckin) {
      const errRecord = {
        at: new Date().toISOString(),
        date: formatUtc8(Date.now()).slice(0, 10),
        ok: false,
        status: 'error',
        message,
      };
      await writeJSON(ctx, KEYS.lastResult, errRecord);
      if (mode === 'checkin-manual' || settingEnabled(ctx, SETTINGS.checkinNotify)) {
        safeNotify(ctx, {
          title: '淘宝红包每日签到失败',
          body: message,
          sound: true,
          duration: 8,
        });
      }
      if (mode === 'checkin-manual') {
        return buildStatusWidget(ctx, Date.now(), errRecord);
      }
    }
    throw error;
  }
}
