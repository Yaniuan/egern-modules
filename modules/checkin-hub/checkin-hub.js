const DEFAULT_SYNC_URL = 'https://davflare.anixuan.org';
const SYNC_SCHEMA_VERSION = 1;
const SYNC_HTTP_TIMEOUT_MS = 8000;
const REMOTE_CACHE_KEY = 'checkin_hub.remote_cache';
const DEFAULT_RANDOM_WINDOW = '08-11';
const DEFAULT_TITLE = '综合任务总览';
const VIRTUAL_STATUS_URL = 'http://checkin-hub.egern/status';
const VIRTUAL_REFRESH_URL = 'http://checkin-hub.egern/refresh';

const SETTINGS = {
  modules: 'CHECKIN_HUB_MODULES',
  utilityModules: 'CHECKIN_HUB_UTILITY_MODULES',
  marketModules: 'CHECKIN_HUB_MARKET_MODULES',
  title: 'CHECKIN_HUB_TITLE',
  syncCode: 'CHECKIN_HUB_SYNC_CODE',
  syncUrl: 'CHECKIN_HUB_SYNC_URL',
  randomWindow: 'CHECKIN_HUB_RANDOM_WINDOW',
};

const DEFAULT_MODULES = [
  'hetune-checkin',
  'huazhu-checkin',
  'jd-checkin',
  'pdd-checkin',
  'taobao-hbqd-checkin',
  'bili-checkin',
  'tieba-checkin',
  'v2ex-checkin',
  'weibo-checkin',
  'cloud189-checkin',
  'netease-checkin',
  'laoniangjiu-checkin',
  'teld',
  'alittle',
  'cmcc-sign',
  'unicom',
  'wetalk',
  't3cx',
  'pingme',
  'midea',
  'ymxk',
  'qqmusic',
  'wxnwhchd',
  'wytc',
  'guoquan',
  'xxcd',
  'laichong',
  'nio',
  'hongze',
  'calshot',
  'mixc',
  'nodeseek',
  'lbx',
  'suileyoo',
  'ncxs',
  'mlnb',
  'pdddk',
  'weigang',
  'chenguang',
  'baidi',
  'hlyl',
  'wuyouxing',
  'txbbs-checkin',
  'workbuddy-checkin',
];

const DEFAULT_UTILITY_MODULES = [
  'dnshe-renew',
  'leigod-pause',
  'ezviz-capture',
];

const DEFAULT_MARKET_MODULES = [
  'yjb-fund',
  'exchange-rate',
];

function formatUtc8(ms) {
  if (!Number.isFinite(ms)) return '--';
  const d = new Date(ms + 8 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

function formatUtc8Seconds(ms) {
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms + 8 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getUtc8DayStartMs(nowMs) {
  const dateStr = formatUtc8(nowMs).slice(0, 10);
  return Date.parse(`${dateStr}T00:00:00+08:00`);
}

function parseRandomWindow(raw) {
  const text = String(raw || '').trim();
  const match = text.match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
  if (match) {
    const startHour = Number(match[1]);
    const endHour = Number(match[2]);
    if (
      Number.isInteger(startHour)
      && Number.isInteger(endHour)
      && startHour >= 0
      && endHour <= 24
      && startHour < endHour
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

function getEnvString(ctx, name) {
  const value = ctx?.env?.[name];
  return typeof value === 'string' ? value.trim() : String(value ?? '').trim();
}

function getSyncConfig(ctx) {
  const code = getEnvString(ctx, SETTINGS.syncCode);
  if (!code) return null;
  const rawUrl = getEnvString(ctx, SETTINGS.syncUrl) || DEFAULT_SYNC_URL;
  if (!/^https?:\/\//i.test(rawUrl)) return null;
  return {
    baseUrl: rawUrl.replace(/\/+$/, ''),
    code,
  };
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

async function readJSON(ctx, key, fallback = null) {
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
    if (typeof ctx.storage.set === 'function') {
      await Promise.resolve(ctx.storage.set(key, JSON.stringify(value)));
    }
  } catch {
    // 忽略可选缓存写入异常
  }
}

function sanitizeText(raw, fallback = '') {
  const text = String(raw ?? '').trim();
  if (!text) return fallback;
  return text
    .replace(/(cookie2|sgcookie|unb|cookie17|skt|_m_h5_tk|_m_h5_tk_enc|_tb_token_|pt_key|pt_pin|userToken|access_token|refresh_token|SESSDATA|bili_jct|BDUSS|gsid|MUSIC_U|__csrf|accessToken|refreshToken|sessionKey|A2|PDDAccessToken|account_token)\s*=\s*[^;\s]+/gi, '$1=***')
    .slice(0, 80);
}

function normalizeUsableSuccessRecord(record) {
  if (!record || typeof record !== 'object' || record.ok !== true) return null;
  const hasValidDate = typeof record.date === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(record.date)
    && Number.isFinite(Date.parse(`${record.date}T00:00:00+08:00`));
  const hasValidAt = typeof record.at === 'string' && Number.isFinite(Date.parse(record.at));
  return hasValidDate || hasValidAt ? record : null;
}

function getRecordTimestampMs(record) {
  const valid = normalizeUsableSuccessRecord(record);
  if (!valid) return -Infinity;
  const atMs = typeof valid.at === 'string' ? Date.parse(valid.at) : NaN;
  if (Number.isFinite(atMs)) return atMs;
  const dayMs = typeof valid.date === 'string' ? Date.parse(`${valid.date}T00:00:00+08:00`) : NaN;
  return Number.isFinite(dayMs) ? dayMs : -Infinity;
}

export function inspectDailyCacheValidity(lastSuccess, lastResult, nowMs = Date.now()) {
  const todayDate = formatUtc8(nowMs).slice(0, 10);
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
  const todayFailed = Boolean(lastResult && lastResult.ok === false && lastDate === todayDate);
  const refetchFailed = Boolean(isExpired && todayFailed);

  return {
    todayDate,
    isValid,
    checkedInToday: isValid,
    isExpired,
    isMissing: !effectiveSuccess,
    todayFailed,
    refetchFailed,
    lastSuccess: effectiveSuccess,
    successAtMs,
    successDate,
    lastAtMs,
    lastDate,
  };
}

function shortenMessage(msg) {
  const clean = sanitizeText(msg, '');
  if (!clean) return '--';
  const amountMatch = clean.match(/到账\s*\$?[\d.]+/);
  if (amountMatch) return amountMatch[0];
  return clean.length > 20 ? `${clean.slice(0, 20)}…` : clean;
}

function toFiniteNumber(value) {
  return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))
    ? Number(value)
    : null;
}

const MODULE_REGISTRY = {
  'hetune-checkin': {
    id: 'hetune-checkin',
    name: '河图',
    statusUrl: 'https://hetune.top/__egern/status',
    checkinUrl: 'https://hetune.top/__egern/checkin',
    keys: {
      lastSuccess: 'hetune.last_success',
      lastResult: 'hetune.last_result',
      lastStats: null,
      dailyPlan: 'hetune.daily_plan',
      authUpdatedAt: 'hetune.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      const access = await storageGet(ctx, 'hetune.access_token', '');
      const refresh = await storageGet(ctx, 'hetune.refresh_token', '');
      return Boolean(access || refresh);
    },
    async isLocalAuthExpired(ctx, nowMs) {
      const [access, refresh, expiresRaw] = await Promise.all([
        storageGet(ctx, 'hetune.access_token', ''),
        storageGet(ctx, 'hetune.refresh_token', ''),
        storageGet(ctx, 'hetune.token_expires_at', ''),
      ]);
      const expiresAt = Number(expiresRaw);
      return Boolean(!refresh && access && Number.isFinite(expiresAt) && expiresAt > 0 && nowMs >= expiresAt);
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'huazhu-checkin': {
    id: 'huazhu-checkin',
    name: '华住会',
    statusUrl: 'https://appgw.huazhu.com/__egern/status',
    checkinUrl: 'https://appgw.huazhu.com/__egern/checkin',
    keys: {
      lastSuccess: 'huazhu.last_success',
      lastResult: 'huazhu.last_result',
      lastStats: 'huazhu.last_stats',
      dailyPlan: 'huazhu.daily_plan',
      authUpdatedAt: 'huazhu.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      const jar = await readJSON(ctx, 'huazhu.cookies', {});
      return Boolean(jar && jar.userToken);
    },
    formatSummary(stats, lastSuccess) {
      const memberPoint = toFiniteNumber(stats?.memberPoint);
      if (memberPoint !== null) {
        const yearSignInCount = toFiniteNumber(stats?.yearSignInCount);
        const yearPart = yearSignInCount !== null ? ` · 年签${yearSignInCount}天` : '';
        return `${memberPoint}积分${yearPart}`;
      }
      return shortenMessage(lastSuccess?.message);
    },
  },
  'jd-checkin': {
    id: 'jd-checkin',
    name: '京东',
    statusUrl: 'https://api.m.jd.com/__egern/status',
    checkinUrl: 'https://api.m.jd.com/__egern/checkin',
    keys: {
      lastSuccess: 'jd.last_success',
      lastResult: 'jd.last_result',
      lastStats: 'jd.last_stats',
      dailyPlan: 'jd.daily_plan',
      authUpdatedAt: 'jd.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      const jar = await readJSON(ctx, 'jd.cookies', {});
      return Boolean(jar && jar.pt_key && jar.pt_pin);
    },
    formatSummary(stats, lastSuccess) {
      const jingBeans = toFiniteNumber(stats?.jingBeans);
      if (jingBeans !== null) {
        return `${jingBeans}京豆`;
      }
      return shortenMessage(lastSuccess?.message);
    },
  },
  'pdd-checkin': {
    id: 'pdd-checkin',
    name: '拼多多',
    statusUrl: 'https://m.pinduoduo.net/__egern/status',
    checkinUrl: 'https://m.pinduoduo.net/__egern/checkin',
    keys: {
      lastSuccess: 'pdd.last_success',
      lastResult: 'pdd.last_result',
      lastStats: 'pdd.last_stats',
      dailyPlan: 'pdd.daily_plan',
      authUpdatedAt: 'pdd.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      const token = await storageGet(ctx, 'pdd.token', '');
      const uid = await storageGet(ctx, 'pdd.uid', '');
      return Boolean(token && uid && uid !== '0');
    },
    formatSummary(stats, lastSuccess) {
      const point = toFiniteNumber(stats?.point);
      const days = toFiniteNumber(stats?.days);
      const cur = toFiniteNumber(stats?.lightCur);
      const target = toFiniteNumber(stats?.lightTarget);
      if (point !== null) {
        const daysPart = days !== null ? ` · ${days}天` : '';
        return `${point}积分${daysPart}`;
      }
      if (cur !== null && target !== null && target > 0) {
        return `点亮${cur}/${target}`;
      }
      return shortenMessage(lastSuccess?.message);
    },
  },
  'taobao-hbqd-checkin': {
    id: 'taobao-hbqd-checkin',
    name: '淘宝红包',
    statusUrl: 'https://h5api.m.taobao.com/__egern/status',
    checkinUrl: 'https://h5api.m.taobao.com/__egern/checkin',
    keys: {
      lastSuccess: 'taobao.hbqd.last_success',
      lastResult: 'taobao.hbqd.last_result',
      lastStats: 'taobao.hbqd.last_stats',
      dailyPlan: 'taobao.hbqd.daily_plan',
      authUpdatedAt: 'taobao.hbqd.cookies_updated_at',
    },
    async hasLocalAuth(ctx) {
      const jar = await readJSON(ctx, 'taobao.hbqd.cookies', {});
      return Boolean(jar && jar.cookie2);
    },
    formatSummary(stats, lastSuccess) {
      const amount = toFiniteNumber(stats?.amount);
      if (amount !== null) {
        const cashPart = stats.cashValue ? ` / ¥${stats.cashValue}` : '';
        return `${amount}元宝${cashPart}`;
      }
      return shortenMessage(lastSuccess?.message);
    },
  },
  'bili-checkin': {
    id: 'bili-checkin',
    name: 'B站',
    statusUrl: 'https://api.bilibili.com/__egern/status',
    checkinUrl: 'https://api.bilibili.com/__egern/checkin',
    keys: {
      lastSuccess: 'bili.last_success',
      lastResult: 'bili.last_result',
      lastStats: 'bili.last_stats',
      dailyPlan: 'bili.daily_plan',
      authUpdatedAt: 'bili.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      const jar = await readJSON(ctx, 'bili.cookies', {});
      return Boolean(jar && jar.SESSDATA && jar.bili_jct);
    },
    formatSummary(stats, lastSuccess) {
      const level = toFiniteNumber(stats?.level);
      const money = toFiniteNumber(stats?.money);
      if (level !== null || money !== null) {
        return [level !== null ? `Lv${level}` : '', money !== null ? `${money}币` : ''].filter(Boolean).join('·');
      }
      return shortenMessage(lastSuccess?.message);
    },
  },
  'tieba-checkin': {
    id: 'tieba-checkin',
    name: '贴吧',
    statusUrl: 'https://tieba.baidu.com/__egern/status',
    checkinUrl: 'https://tieba.baidu.com/__egern/checkin',
    keys: {
      lastSuccess: 'tieba.last_success',
      lastResult: 'tieba.last_result',
      lastStats: 'tieba.last_stats',
      dailyPlan: 'tieba.daily_plan',
      authUpdatedAt: 'tieba.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      const bduss = await storageGet(ctx, 'tieba.bduss', '');
      return Boolean(bduss);
    },
    formatSummary(stats, lastSuccess) {
      const total = toFiniteNumber(stats?.total);
      if (total !== null) {
        const done = (toFiniteNumber(stats?.signed) || 0) + (toFiniteNumber(stats?.already) || 0);
        return `${done}/${total}吧`;
      }
      return shortenMessage(lastSuccess?.message);
    },
  },
  'v2ex-checkin': {
    id: 'v2ex-checkin',
    name: 'V2EX',
    statusUrl: 'https://www.v2ex.com/__egern/status',
    checkinUrl: 'https://www.v2ex.com/__egern/checkin',
    keys: {
      lastSuccess: 'v2ex.last_success',
      lastResult: 'v2ex.last_result',
      lastStats: 'v2ex.last_stats',
      dailyPlan: 'v2ex.daily_plan',
      authUpdatedAt: 'v2ex.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      const jar = await readJSON(ctx, 'v2ex.cookies', {});
      return Boolean(jar && jar.A2);
    },
    formatSummary(stats, lastSuccess) {
      const days = toFiniteNumber(stats?.days);
      if (days !== null) return `连签${days}天`;
      return shortenMessage(lastSuccess?.message);
    },
  },
  'weibo-checkin': {
    id: 'weibo-checkin',
    name: '微博超话',
    statusUrl: 'https://api.weibo.cn/__egern/status',
    checkinUrl: 'https://api.weibo.cn/__egern/checkin',
    keys: {
      lastSuccess: 'weibo.last_success',
      lastResult: 'weibo.last_result',
      lastStats: 'weibo.last_stats',
      dailyPlan: 'weibo.daily_plan',
      authUpdatedAt: 'weibo.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      const params = await readJSON(ctx, 'weibo.params', {});
      return Boolean(params && params.gsid);
    },
    formatSummary(stats, lastSuccess) {
      const total = toFiniteNumber(stats?.total);
      if (total !== null) {
        const done = (toFiniteNumber(stats?.signed) || 0) + (toFiniteNumber(stats?.already) || 0);
        return `${done}/${total}超话`;
      }
      return shortenMessage(lastSuccess?.message);
    },
  },
  'cloud189-checkin': {
    id: 'cloud189-checkin',
    name: '天翼云盘',
    statusUrl: 'https://cloud.189.cn/__egern/status',
    checkinUrl: 'https://cloud.189.cn/__egern/checkin',
    keys: {
      lastSuccess: 'cloud189.last_success',
      lastResult: 'cloud189.last_result',
      lastStats: 'cloud189.last_stats',
      dailyPlan: 'cloud189.daily_plan',
      authUpdatedAt: 'cloud189.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      const [accessToken, refreshToken, sessionKey] = await Promise.all([
        storageGet(ctx, 'cloud189.access_token', ''),
        storageGet(ctx, 'cloud189.refresh_token', ''),
        storageGet(ctx, 'cloud189.session_key', ''),
      ]);
      return Boolean(accessToken || refreshToken || sessionKey);
    },
    formatSummary(stats, lastSuccess) {
      const bonusMb = toFiniteNumber(stats?.bonusMb);
      if (bonusMb !== null && bonusMb > 0) {
        return `+${bonusMb}M`;
      }
      const totalBytes = toFiniteNumber(stats?.totalBytes);
      if (totalBytes !== null && totalBytes > 0) {
        const gb = totalBytes / 1024 / 1024 / 1024;
        return gb >= 1024 ? `${(gb / 1024).toFixed(1)}TB` : `${gb.toFixed(0)}GB`;
      }
      return shortenMessage(lastSuccess?.message);
    },
  },
  'netease-checkin': {
    id: 'netease-checkin',
    name: '网易云音乐',
    statusUrl: 'https://music.163.com/__egern/status',
    checkinUrl: 'https://music.163.com/__egern/checkin',
    keys: {
      lastSuccess: 'netease.last_success',
      lastResult: 'netease.last_result',
      lastStats: 'netease.last_stats',
      dailyPlan: 'netease.daily_plan',
      authUpdatedAt: 'netease.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      const jar = await readJSON(ctx, 'netease.cookies', {});
      return Boolean(jar && jar.musicU);
    },
    formatSummary(stats, lastSuccess) {
      const yunbeiNum = toFiniteNumber(stats?.yunbeiNum);
      if (yunbeiNum !== null && yunbeiNum > 0) {
        return `+${yunbeiNum}云贝`;
      }
      if (stats?.yunbeiDone) {
        return '云贝已签';
      }
      return shortenMessage(lastSuccess?.message);
    },
  },
  'laoniangjiu-checkin': {
    id: 'laoniangjiu-checkin',
    name: '老娘舅',
    statusUrl: 'https://webapi.qmai.cn/__egern/status',
    checkinUrl: 'https://webapi.qmai.cn/__egern/checkin',
    keys: {
      lastSuccess: 'laoniangjiu.last_success',
      lastResult: 'laoniangjiu.last_result',
      lastStats: 'laoniangjiu.last_stats',
      dailyPlan: 'laoniangjiu.daily_plan',
      authUpdatedAt: 'laoniangjiu.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      const auth = await readJSON(ctx, 'laoniangjiu.auth', {});
      return Boolean(auth && auth.token);
    },
    formatSummary(stats, lastSuccess) {
      const points = toFiniteNumber(stats?.points);
      const signDays = toFiniteNumber(stats?.signDays);
      if (points !== null && signDays !== null && signDays > 0) {
        return `${points}积分 · 连签${signDays}天`;
      }
      if (points !== null) return `${points}积分`;
      if (signDays !== null && signDays > 0) return `连签${signDays}天`;
      return shortenMessage(lastSuccess?.message);
    },
  },
  'teld': {
    id: 'teld',
    name: '特来电签到',
    statusUrl: 'https://sgi.teld.cn/__egern/status',
    checkinUrl: 'https://sgi.teld.cn/__egern/checkin',
    keys: {
      lastSuccess: 'teld.last_success',
      lastResult: 'teld.legacy.last_result',
      lastStats: null,
      dailyPlan: 'teld.daily_plan',
      authUpdatedAt: 'teld.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'teld.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'alittle': {
    id: 'alittle',
    name: '一点点奶茶签到',
    statusUrl: 'https://crmapi.alittle-group.cn/__egern/status',
    checkinUrl: 'https://crmapi.alittle-group.cn/__egern/checkin',
    keys: {
      lastSuccess: 'alittle.last_success',
      lastResult: 'alittle.legacy.last_result',
      lastStats: null,
      dailyPlan: 'alittle.daily_plan',
      authUpdatedAt: 'alittle.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'alittle.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'cmcc-sign': {
    id: 'cmcc-sign',
    name: '中国移动净化与签到',
    statusUrl: 'https://wx.10086.cn/__egern/status',
    checkinUrl: 'https://wx.10086.cn/__egern/checkin',
    keys: {
      lastSuccess: 'cmcc-sign.last_success',
      lastResult: 'cmcc-sign.legacy.last_result',
      lastStats: null,
      dailyPlan: 'cmcc-sign.daily_plan',
      authUpdatedAt: 'cmcc-sign.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'cmcc-sign.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'unicom': {
    id: 'unicom',
    name: '中国联通净化与签到',
    statusUrl: 'https://act.10010.com/__egern/status',
    checkinUrl: 'https://act.10010.com/__egern/checkin',
    keys: {
      lastSuccess: 'unicom.last_success',
      lastResult: 'unicom.legacy.last_result',
      lastStats: null,
      dailyPlan: 'unicom.daily_plan',
      authUpdatedAt: 'unicom.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'unicom.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'wetalk': {
    id: 'wetalk',
    name: 'WeTalk 签到与视频奖励',
    statusUrl: 'https://api.wetalkapp.com/__egern/status',
    checkinUrl: 'https://api.wetalkapp.com/__egern/checkin',
    keys: {
      lastSuccess: 'wetalk.last_success',
      lastResult: 'wetalk.legacy.last_result',
      lastStats: null,
      dailyPlan: 'wetalk.daily_plan',
      authUpdatedAt: 'wetalk.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'wetalk.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  't3cx': {
    id: 't3cx',
    name: 'T3打车 签到与福气任务',
    statusUrl: 'https://passenger.t3go.cn/__egern/status',
    checkinUrl: 'https://passenger.t3go.cn/__egern/checkin',
    keys: {
      lastSuccess: 't3cx.last_success',
      lastResult: 't3cx.legacy.last_result',
      lastStats: null,
      dailyPlan: 't3cx.daily_plan',
      authUpdatedAt: 't3cx.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 't3cx.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'pingme': {
    id: 'pingme',
    name: 'PingMe 签到+视频奖励',
    statusUrl: 'https://api.pingmeapp.net/__egern/status',
    checkinUrl: 'https://api.pingmeapp.net/__egern/checkin',
    keys: {
      lastSuccess: 'pingme.last_success',
      lastResult: 'pingme.legacy.last_result',
      lastStats: null,
      dailyPlan: 'pingme.daily_plan',
      authUpdatedAt: 'pingme.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'pingme.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'midea': {
    id: 'midea',
    name: '美的服务签到',
    statusUrl: 'https://mcsp.midea.com/__egern/status',
    checkinUrl: 'https://mcsp.midea.com/__egern/checkin',
    keys: {
      lastSuccess: 'midea.last_success',
      lastResult: 'midea.legacy.last_result',
      lastStats: null,
      dailyPlan: 'midea.daily_plan',
      authUpdatedAt: 'midea.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'midea.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'ymxk': {
    id: 'ymxk',
    name: '悦马星空 签到',
    statusUrl: 'https://appapi.changan-mazda.com.cn/__egern/status',
    checkinUrl: 'https://appapi.changan-mazda.com.cn/__egern/checkin',
    keys: {
      lastSuccess: 'ymxk.last_success',
      lastResult: 'ymxk.legacy.last_result',
      lastStats: null,
      dailyPlan: 'ymxk.daily_plan',
      authUpdatedAt: 'ymxk.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'ymxk.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'qqmusic': {
    id: 'qqmusic',
    name: 'QQ音乐 签到与金币领奖',
    statusUrl: 'https://u6.y.qq.com/__egern/status',
    checkinUrl: 'https://u6.y.qq.com/__egern/checkin',
    keys: {
      lastSuccess: 'qqmusic.last_success',
      lastResult: 'qqmusic.legacy.last_result',
      lastStats: null,
      dailyPlan: 'qqmusic.daily_plan',
      authUpdatedAt: 'qqmusic.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'qqmusic.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'wxnwhchd': {
    id: 'wxnwhchd',
    name: '皖小能/芜湖充换电 签到',
    statusUrl: 'https://ahzhyy-xcx.ahcce.com/__egern/status',
    checkinUrl: 'https://ahzhyy-xcx.ahcce.com/__egern/checkin',
    keys: {
      lastSuccess: 'wxnwhchd.last_success',
      lastResult: 'wxnwhchd.legacy.last_result',
      lastStats: null,
      dailyPlan: 'wxnwhchd.daily_plan',
      authUpdatedAt: 'wxnwhchd.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'wxnwhchd.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'wytc': {
    id: 'wytc',
    name: '芜优停车 签到与积分任务',
    statusUrl: 'https://parking.whcsbc.com/__egern/status',
    checkinUrl: 'https://parking.whcsbc.com/__egern/checkin',
    keys: {
      lastSuccess: 'wytc.last_success',
      lastResult: 'wytc.legacy.last_result',
      lastStats: null,
      dailyPlan: 'wytc.daily_plan',
      authUpdatedAt: 'wytc.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'wytc.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'guoquan': {
    id: 'guoquan',
    name: '锅圈食汇 签到与积分任务',
    statusUrl: 'https://apigw.zzgqsh.com/__egern/status',
    checkinUrl: 'https://apigw.zzgqsh.com/__egern/checkin',
    keys: {
      lastSuccess: 'guoquan.last_success',
      lastResult: 'guoquan.legacy.last_result',
      lastStats: null,
      dailyPlan: 'guoquan.daily_plan',
      authUpdatedAt: 'guoquan.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'guoquan.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'xxcd': {
    id: 'xxcd',
    name: '星星充电 签到与任务',
    statusUrl: 'https://gateway.starcharge.com/__egern/status',
    checkinUrl: 'https://gateway.starcharge.com/__egern/checkin',
    keys: {
      lastSuccess: 'xxcd.last_success',
      lastResult: 'xxcd.legacy.last_result',
      lastStats: null,
      dailyPlan: 'xxcd.daily_plan',
      authUpdatedAt: 'xxcd.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'xxcd.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'laichong': {
    id: 'laichong',
    name: '莱充 签到与视频任务',
    statusUrl: 'https://saas.laichon.com/__egern/status',
    checkinUrl: 'https://saas.laichon.com/__egern/checkin',
    keys: {
      lastSuccess: 'laichong.last_success',
      lastResult: 'laichong.legacy.last_result',
      lastStats: null,
      dailyPlan: 'laichong.daily_plan',
      authUpdatedAt: 'laichong.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'laichong.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'nio': {
    id: 'nio',
    name: '蔚来 签到与惊喜商城',
    statusUrl: 'https://gateway-front-external.nio.com/__egern/status',
    checkinUrl: 'https://gateway-front-external.nio.com/__egern/checkin',
    keys: {
      lastSuccess: 'nio.last_success',
      lastResult: 'nio.legacy.last_result',
      lastStats: null,
      dailyPlan: 'nio.daily_plan',
      authUpdatedAt: 'nio.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'nio.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'hongze': {
    id: 'hongze',
    name: '洪泽论坛 签到（多账号）',
    statusUrl: 'https://app.hongze.net/__egern/status',
    checkinUrl: 'https://app.hongze.net/__egern/checkin',
    keys: {
      lastSuccess: 'hongze.last_success',
      lastResult: 'hongze.legacy.last_result',
      lastStats: null,
      dailyPlan: 'hongze.daily_plan',
      authUpdatedAt: 'hongze.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'hongze.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'calshot': {
    id: 'calshot',
    name: 'CalShot 每日打卡',
    statusUrl: 'https://calshotapi.sdtsdt.net/__egern/status',
    checkinUrl: 'https://calshotapi.sdtsdt.net/__egern/checkin',
    keys: {
      lastSuccess: 'calshot.last_success',
      lastResult: 'calshot.legacy.last_result',
      lastStats: null,
      dailyPlan: 'calshot.daily_plan',
      authUpdatedAt: 'calshot.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'calshot.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'mixc': {
    id: 'mixc',
    name: '一点万象 签到',
    statusUrl: 'https://app.mixcapp.com/__egern/status',
    checkinUrl: 'https://app.mixcapp.com/__egern/checkin',
    keys: {
      lastSuccess: 'mixc.last_success',
      lastResult: 'mixc.legacy.last_result',
      lastStats: null,
      dailyPlan: 'mixc.daily_plan',
      authUpdatedAt: 'mixc.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'mixc.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'nodeseek': {
    id: 'nodeseek',
    name: 'NS论坛 签到',
    statusUrl: 'https://www.nodeseek.com/__egern/status',
    checkinUrl: 'https://www.nodeseek.com/__egern/checkin',
    keys: {
      lastSuccess: 'nodeseek.last_success',
      lastResult: 'nodeseek.legacy.last_result',
      lastStats: null,
      dailyPlan: 'nodeseek.daily_plan',
      authUpdatedAt: 'nodeseek.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'nodeseek.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'lbx': {
    id: 'lbx',
    name: '老百姓大药房 签到',
    statusUrl: 'https://mall.lbxcn.com/__egern/status',
    checkinUrl: 'https://mall.lbxcn.com/__egern/checkin',
    keys: {
      lastSuccess: 'lbx.last_success',
      lastResult: 'lbx.legacy.last_result',
      lastStats: null,
      dailyPlan: 'lbx.daily_plan',
      authUpdatedAt: 'lbx.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'lbx.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'suileyoo': {
    id: 'suileyoo',
    name: '随乐游 签到',
    statusUrl: 'https://m.suileyoo.com/__egern/status',
    checkinUrl: 'https://m.suileyoo.com/__egern/checkin',
    keys: {
      lastSuccess: 'suileyoo.last_success',
      lastResult: 'suileyoo.legacy.last_result',
      lastStats: null,
      dailyPlan: 'suileyoo.daily_plan',
      authUpdatedAt: 'suileyoo.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'suileyoo.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'ncxs': {
    id: 'ncxs',
    name: '奶茶先生',
    statusUrl: 'https://pos.meituan.com/__egern/status',
    checkinUrl: 'https://pos.meituan.com/__egern/checkin',
    keys: {
      lastSuccess: 'ncxs.last_success',
      lastResult: 'ncxs.legacy.last_result',
      lastStats: null,
      dailyPlan: 'ncxs.daily_plan',
      authUpdatedAt: 'ncxs.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'ncxs.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'mlnb': {
    id: 'mlnb',
    name: '茉莉奶白',
    statusUrl: 'https://webapi.qmai.cn/__egern/mlnb/status',
    checkinUrl: 'https://webapi.qmai.cn/__egern/mlnb/checkin',
    keys: {
      lastSuccess: 'mlnb.last_success',
      lastResult: 'mlnb.legacy.last_result',
      lastStats: null,
      dailyPlan: 'mlnb.daily_plan',
      authUpdatedAt: 'mlnb.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'mlnb.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'pdddk': {
    id: 'pdddk',
    name: '拼多多打卡',
    statusUrl: 'https://api.pinduoduo.com/__egern/pdddk/status',
    checkinUrl: 'https://api.pinduoduo.com/__egern/pdddk/checkin',
    keys: {
      lastSuccess: 'pdddk.last_success',
      lastResult: 'pdddk.legacy.last_result',
      lastStats: null,
      dailyPlan: 'pdddk.daily_plan',
      authUpdatedAt: 'pdddk.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'pdddk.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'weigang': {
    id: 'weigang',
    name: '卫岗牛奶',
    statusUrl: 'https://h5.youzan.com/__egern/weigang/status',
    checkinUrl: 'https://h5.youzan.com/__egern/weigang/checkin',
    keys: {
      lastSuccess: 'weigang.last_success',
      lastResult: 'weigang.legacy.last_result',
      lastStats: null,
      dailyPlan: 'weigang.daily_plan',
      authUpdatedAt: 'weigang.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'weigang.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'chenguang': {
    id: 'chenguang',
    name: '晨光牛奶',
    statusUrl: 'https://www.tianshangding.net/__egern/chenguang/status',
    checkinUrl: 'https://www.tianshangding.net/__egern/chenguang/checkin',
    keys: {
      lastSuccess: 'chenguang.last_success',
      lastResult: 'chenguang.legacy.last_result',
      lastStats: null,
      dailyPlan: 'chenguang.daily_plan',
      authUpdatedAt: 'chenguang.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'chenguang.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'baidi': {
    id: 'baidi',
    name: '白帝订奶',
    statusUrl: 'https://h5.youzan.com/__egern/baidi/status',
    checkinUrl: 'https://h5.youzan.com/__egern/baidi/checkin',
    keys: {
      lastSuccess: 'baidi.last_success',
      lastResult: 'baidi.legacy.last_result',
      lastStats: null,
      dailyPlan: 'baidi.daily_plan',
      authUpdatedAt: 'baidi.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'baidi.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'hlyl': {
    id: 'hlyl',
    name: '活力伊利',
    statusUrl: 'https://msmarket.msx.digitalyili.com/__egern/hlyl/status',
    checkinUrl: 'https://msmarket.msx.digitalyili.com/__egern/hlyl/checkin',
    keys: {
      lastSuccess: 'hlyl.last_success',
      lastResult: 'hlyl.legacy.last_result',
      lastStats: null,
      dailyPlan: 'hlyl.daily_plan',
      authUpdatedAt: 'hlyl.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'hlyl.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'wuyouxing': {
    id: 'wuyouxing',
    name: '无忧行',
    statusUrl: 'https://app3.jegotrip.com.cn/__egern/wuyouxing/status',
    checkinUrl: 'https://app3.jegotrip.com.cn/__egern/wuyouxing/checkin',
    keys: {
      lastSuccess: 'wuyouxing.last_success',
      lastResult: 'wuyouxing.legacy.last_result',
      lastStats: null,
      dailyPlan: 'wuyouxing.daily_plan',
      authUpdatedAt: 'wuyouxing.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return (await storageGet(ctx, 'wuyouxing.auth_captured', '')) === 'true';
    },
    formatSummary(_stats, lastSuccess) {
      return shortenMessage(lastSuccess?.message);
    },
  },
  'txbbs-checkin': {
    id: 'txbbs-checkin',
    name: '提现笔笔省',
    statusUrl: 'https://discount.wxpapp.wechatpay.cn/__egern/status',
    checkinUrl: 'https://discount.wxpapp.wechatpay.cn/__egern/checkin',
    keys: {
      lastSuccess: 'txbbs.last_success',
      lastResult: 'txbbs.last_result',
      lastStats: 'txbbs.last_stats',
      dailyPlan: 'txbbs.daily_plan',
      authUpdatedAt: 'txbbs.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      const token = await storageGet(ctx, 'txbbs.session_token', '');
      return Boolean(token);
    },
    formatSummary(stats, lastSuccess) {
      if (stats?.faceValueYuan && stats?.balanceYuan) {
        return `领${stats.faceValueYuan}元 · 额${stats.balanceYuan}元`;
      }
      if (stats?.faceValueYuan) return `领${stats.faceValueYuan}元`;
      if (stats?.balanceYuan) return `额${stats.balanceYuan}元`;
      return shortenMessage(lastSuccess?.message);
    },
  },
  'workbuddy-checkin': {
    id: 'workbuddy-checkin',
    name: 'WorkBuddy',
    statusUrl: 'http://workbuddy-checkin.egern/status',
    checkinUrl: 'http://workbuddy-checkin.egern/checkin',
    keys: {
      lastSuccess: 'workbuddy.last_success',
      lastResult: 'workbuddy.last_result',
      lastStats: 'workbuddy.last_stats',
      dailyPlan: 'workbuddy.daily_plan',
      authUpdatedAt: 'workbuddy.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      const access = await storageGet(ctx, 'workbuddy.access_token', '');
      const refresh = await storageGet(ctx, 'workbuddy.refresh_token', '');
      return Boolean(access || refresh);
    },
    formatSummary(stats, lastSuccess) {
      const totalLeft = toFiniteNumber(stats?.totalLeft);
      const streakDays = toFiniteNumber(stats?.streakDays);
      if (totalLeft !== null || streakDays !== null) {
        return [totalLeft !== null ? `余${totalLeft}` : '', streakDays !== null ? `连${streakDays}天` : ''].filter(Boolean).join(' · ');
      }
      return shortenMessage(lastSuccess?.message);
    },
  },
};

const UTILITY_REGISTRY = {
  'dnshe-renew': {
    id: 'dnshe-renew',
    category: 'utility',
    name: 'DNSHE 续期',
    statusUrl: 'http://dnshe-renew.egern/status',
    actionUrl: 'http://dnshe-renew.egern/renew',
    actionLabel: '检查续期',
    keys: {
      lastSuccess: 'dnshe.last_success',
      lastResult: 'dnshe.last_result',
      lastStats: 'dnshe.last_stats',
      dailyPlan: 'dnshe.daily_plan',
    },
    evaluate(stats, lastSuccess, lastResult, _hasAuth, timeShort) {
      const total = toFiniteNumber(stats?.total);
      const renewed = toFiniteNumber(stats?.renewed);
      const minDaysLeft = toFiniteNumber(stats?.minDaysLeft);
      let summary = '--';
      if (total !== null && minDaysLeft !== null) {
        summary = `${total}域名·最短${minDaysLeft}天`;
      } else if (total !== null && renewed !== null && renewed > 0) {
        summary = `${total}域名·续期${renewed}`;
      } else if (total !== null) {
        summary = `${total}域名`;
      } else if (lastSuccess?.message) {
        summary = shortenMessage(lastSuccess.message);
      } else if (timeShort !== '--') {
        summary = timeShort;
      }

      if (lastResult && lastResult.ok === false) {
        if (lastResult.status === 'missing_auth') return { tone: 'error', shortStatus: '未配置', statusLabel: '未配置', summary };
        if (lastResult.status === 'auth_expired') return { tone: 'error', shortStatus: '凭据失效', statusLabel: '凭据失效', summary };
        return { tone: 'error', shortStatus: '失败', statusLabel: '失败', summary };
      }
      if (!lastSuccess) return { tone: 'warn', shortStatus: '未运行', statusLabel: '未运行', summary: '--' };
      if (minDaysLeft !== null && minDaysLeft <= 7) return { tone: 'warn', shortStatus: '临期', statusLabel: '临期', summary };
      if (renewed !== null && renewed > 0) return { tone: 'ok', shortStatus: '已续期', statusLabel: '已续期', summary };
      return { tone: 'ok', shortStatus: '正常', statusLabel: '正常', summary };
    },
  },
  'leigod-pause': {
    id: 'leigod-pause',
    category: 'utility',
    name: '雷神暂停',
    statusUrl: 'https://webapi.leigod.com/__egern/status',
    actionUrl: 'https://webapi.leigod.com/__egern/pause',
    actionLabel: '立即暂停',
    keys: {
      lastSuccess: 'leigod.last_success',
      lastResult: 'leigod.last_result',
      lastStats: 'leigod.last_stats',
      authUpdatedAt: 'leigod.auth_updated_at',
    },
    async hasLocalAuth(ctx) {
      return Boolean(await storageGet(ctx, 'leigod.account_token', ''));
    },
    evaluate(stats, lastSuccess, lastResult, hasAuth, timeShort) {
      let summary = '--';
      if (stats?.paused === true) {
        summary = timeShort !== '--' ? `已暂停 · ${timeShort}` : '已暂停';
      } else if (stats?.paused === false) {
        summary = timeShort !== '--' ? `待确认 · ${timeShort}` : '待确认';
      } else if (lastSuccess?.message) {
        summary = shortenMessage(lastSuccess.message);
      }

      if (lastResult && lastResult.ok === false) {
        if (lastResult.status === 'missing_auth') return { tone: 'error', shortStatus: '未配置', statusLabel: '未配置', summary };
        if (lastResult.status === 'auth_expired') return { tone: 'error', shortStatus: '凭据失效', statusLabel: '凭据失效', summary };
        return { tone: 'error', shortStatus: '失败', statusLabel: '失败', summary };
      }
      if (!lastSuccess) {
        if (!hasAuth) return { tone: 'error', shortStatus: '未配置', statusLabel: '未配置', summary: '--' };
        return { tone: 'warn', shortStatus: '未运行', statusLabel: '未运行', summary: '--' };
      }
      if (stats?.paused === false || lastSuccess.status === 'pause_requested') {
        return { tone: 'warn', shortStatus: '待确认', statusLabel: '待确认', summary };
      }
      return { tone: 'ok', shortStatus: '已暂停', statusLabel: '已暂停', summary };
    },
  },
  'ezviz-capture': {
    id: 'ezviz-capture',
    category: 'utility',
    name: '萤石抓拍',
    statusUrl: 'http://ezviz-capture.egern/status',
    actionUrl: 'http://ezviz-capture.egern/capture',
    actionLabel: '立即抓拍',
    keys: {
      lastSuccess: 'ezviz.last_success',
      lastResult: 'ezviz.last_result',
      lastStats: 'ezviz.last_stats',
    },
    evaluate(stats, lastSuccess, lastResult, _hasAuth, timeShort) {
      const serial = typeof stats?.serial === 'string' && stats.serial.trim() ? stats.serial.trim() : '';
      const summary = lastSuccess
        ? `${serial || '摄像头'} · ${timeShort !== '--' ? timeShort : '已抓拍'}`
        : '--';

      if (lastResult && lastResult.ok === false) {
        if (lastResult.status === 'missing_auth') return { tone: 'error', shortStatus: '未配置', statusLabel: '未配置', summary };
        if (lastResult.status === 'auth_expired') return { tone: 'error', shortStatus: '凭据失效', statusLabel: '凭据失效', summary };
        if (lastResult.status === 'no_online_device') return { tone: 'warn', shortStatus: '离线', statusLabel: '离线', summary };
        return { tone: 'error', shortStatus: '失败', statusLabel: '失败', summary };
      }
      if (!lastSuccess) return { tone: 'warn', shortStatus: '未运行', statusLabel: '未运行', summary: '--' };
      return { tone: 'ok', shortStatus: '已抓拍', statusLabel: '已抓拍', summary };
    },
  },
};

const MARKET_REGISTRY = {
  'yjb-fund': {
    id: 'yjb-fund',
    category: 'market',
    name: '养基宝持仓',
    statusUrl: 'https://app-api.yangjibao.com/__egern/status',
    actionUrl: 'https://app-api.yangjibao.com/__egern/refresh',
    actionLabel: '刷新持仓',
    async readLocal(ctx) {
      const [cache, auth] = await Promise.all([
        readJSON(ctx, 'yjb-fund-widget-cache-v2', null),
        readJSON(ctx, 'yjb-fund-auth-v1', null),
      ]);
      const hasAuth = Boolean(auth && auth.token);
      const authStatus = auth && typeof auth.status === 'string' ? auth.status : '';
      const marketData = extractYjbMarketData(cache, null);
      return {
        hasData: Boolean(marketData || hasAuth || authStatus === 'invalid'),
        hasAuth,
        authStatus,
        marketData,
      };
    },
    evaluate(marketData, localMeta) {
      const fundCount = toFiniteNumber(marketData?.fundCount);
      const dailyProfit = toFiniteNumber(marketData?.dailyProfit);
      const marketStatus = String(marketData?.marketStatus || '');
      const dataStatus = String(marketData?.dataStatus || '');
      let summary = '--';
      if (fundCount !== null) {
        if (dailyProfit !== null) {
          const sign = dailyProfit > 0 ? '+' : '';
          summary = `${fundCount}只·${sign}${dailyProfit.toFixed(2)}`;
        } else {
          summary = `${fundCount}只基金`;
        }
      } else if (marketData?.summary) {
        summary = shortenMessage(marketData.summary);
      }

      if (localMeta?.authStatus === 'invalid') {
        return { tone: 'error', shortStatus: '凭据失效', statusLabel: '凭据失效', summary };
      }
      if (!marketData) {
        if (localMeta?.hasAuth) return { tone: 'warn', shortStatus: '未运行', statusLabel: '未运行', summary: '--' };
        return { tone: 'error', shortStatus: '未配置', statusLabel: '未配置', summary: '--' };
      }
      if (/closed|休市/i.test(marketStatus)) {
        return { tone: 'ok', shortStatus: '休市', statusLabel: '休市', summary };
      }
      if (/error|quote-error/i.test(dataStatus)) {
        return { tone: 'warn', shortStatus: '延迟', statusLabel: '数据延迟', summary };
      }
      return { tone: 'ok', shortStatus: '正常', statusLabel: '正常', summary };
    },
  },
  'exchange-rate': {
    id: 'exchange-rate',
    category: 'market',
    name: '实时汇率',
    statusUrl: '',
    actionUrl: '',
    actionLabel: '',
    async readLocal(ctx) {
      for (const base of ['CNY', 'USD', 'HKD']) {
        const cache = await readJSON(ctx, `egern_fx_cache_v1_${base}`, null);
        const marketData = extractFxMarketData({ [base]: cache }, null);
        if (marketData) {
          return { hasData: true, hasAuth: false, authStatus: '', marketData };
        }
      }
      return { hasData: false, hasAuth: false, authStatus: '', marketData: null };
    },
    evaluate(marketData) {
      if (!marketData) {
        return { tone: 'warn', shortStatus: '未运行', statusLabel: '未运行', summary: '--' };
      }
      const base = String(marketData.base || 'CNY').toUpperCase();
      const count = toFiniteNumber(marketData.currencyCount);
      const summary = (base && count !== null)
        ? `${base}·${count}币种${marketData.sourceShortName ? `·${marketData.sourceShortName}` : ''}`
        : (shortenMessage(marketData.summary) || '--');
      return { tone: 'ok', shortStatus: '正常', statusLabel: '正常', summary };
    },
  },
};

export function parseEnabledModules(raw) {
  const input = String(raw || '').trim();
  const list = input ? input.split(/[,，\s]+/) : DEFAULT_MODULES;
  const out = [];
  const seen = new Set();
  for (const item of list) {
    const id = item.trim().toLowerCase();
    if (!id || seen.has(id) || !MODULE_REGISTRY[id]) continue;
    seen.add(id);
    out.push(id);
  }
  return out.length > 0 ? out : [...DEFAULT_MODULES];
}

export function parseUtilityModules(raw) {
  const input = String(raw ?? '').trim();
  if (!input) return [...DEFAULT_UTILITY_MODULES];
  if (/^(?:none|off|false|0|-)$/i.test(input)) return [];
  const out = [];
  const seen = new Set();
  for (const item of input.split(/[,，\s]+/)) {
    const id = item.trim().toLowerCase();
    if (!id || seen.has(id) || !UTILITY_REGISTRY[id]) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export function parseMarketModules(raw) {
  const input = String(raw ?? '').trim();
  if (!input) return [...DEFAULT_MARKET_MODULES];
  if (/^(?:none|off|false|0|-)$/i.test(input)) return [];
  const out = [];
  const seen = new Set();
  for (const item of input.split(/[,，\s]+/)) {
    const id = item.trim().toLowerCase();
    if (!id || seen.has(id) || !MARKET_REGISTRY[id]) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function isRemoteCacheEntryPresent(entry) {
  return Boolean(
    entry
    && typeof entry === 'object'
    && (entry.synced === true || entry.lastSuccess || entry.lastResult || entry.marketData || entry.hasAuth || entry.updatedAt),
  );
}

function hasLocalCheckinData(local) {
  return Boolean(local && (local.hasAuth || local.lastSuccess || local.lastResult || local.dailyPlan));
}

function hasLocalUtilityData(local) {
  return Boolean(local && (local.hasAuth || local.lastSuccess || local.lastResult));
}

function sanitizeResultSummary(record, secret = '') {
  if (!record || typeof record !== 'object') return null;
  const atMs = typeof record.at === 'string' ? Date.parse(record.at) : NaN;
  const hasValidDate = typeof record.date === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(record.date)
    && Number.isFinite(Date.parse(`${record.date}T00:00:00+08:00`));
  if (!hasValidDate && !Number.isFinite(atMs)) return null;
  const date = hasValidDate ? record.date : formatUtc8(atMs).slice(0, 10);
  const at = Number.isFinite(atMs) ? new Date(atMs).toISOString() : new Date(`${date}T00:00:00+08:00`).toISOString();
  return {
    at,
    date,
    ok: record.ok === true,
    status: typeof record.status === 'string' ? record.status : (record.ok === true ? 'success' : 'error'),
    message: redactSecret(sanitizeText(record.message, ''), secret),
  };
}

function extractYjbMarketData(cache, meta, secret = '') {
  const validCache = cache && typeof cache === 'object' && Array.isArray(cache.rows) ? cache : null;
  const summary = meta && typeof meta.summary === 'string' ? redactSecret(sanitizeText(meta.summary, ''), secret) : '';
  if (!validCache && !summary) return null;
  let dailyProfit = null;
  if (validCache) {
    let sum = 0;
    let hasProfit = false;
    for (const row of validCache.rows) {
      const val = toFiniteNumber(row?.dailyChangeAmount);
      if (val !== null) {
        sum += val;
        hasProfit = true;
      }
    }
    if (hasProfit) dailyProfit = Math.round(sum * 100) / 100;
  }
  const savedAt = validCache && Number.isFinite(validCache.savedAt) ? Number(validCache.savedAt) : null;
  return {
    fundCount: validCache ? validCache.rows.length : null,
    dailyProfit,
    marketStatus: validCache && typeof validCache.marketStatus === 'string' ? validCache.marketStatus : '',
    dataStatus: validCache && typeof validCache.dataStatus === 'string' ? validCache.dataStatus : '',
    savedAt,
    updatedAt: savedAt !== null ? new Date(savedAt).toISOString() : null,
    summary,
  };
}

function extractFxMarketData(caches, meta, secret = '') {
  const summary = meta && typeof meta.summary === 'string' ? redactSecret(sanitizeText(meta.summary, ''), secret) : '';
  if (caches && typeof caches === 'object' && !Array.isArray(caches)) {
    const baseKey = caches.CNY ? 'CNY' : Object.keys(caches).find((k) => caches[k] && typeof caches[k] === 'object' && caches[k].rates);
    const rec = baseKey ? caches[baseKey] : null;
    if (rec && rec.rates && typeof rec.rates === 'object') {
      const fetchedAt = Number.isFinite(rec.fetchedAt) ? Number(rec.fetchedAt) : null;
      return {
        base: String(rec.base || baseKey || 'CNY').toUpperCase(),
        currencyCount: Object.keys(rec.rates).length,
        rateDate: typeof rec.rateDate === 'string' ? rec.rateDate : '',
        sourceShortName: typeof rec.sourceShortName === 'string' ? rec.sourceShortName : '',
        fetchedAt,
        updatedAt: fetchedAt !== null ? new Date(fetchedAt).toISOString() : null,
        summary,
      };
    }
  }
  return summary ? { base: 'CNY', currencyCount: null, rateDate: '', sourceShortName: '', fetchedAt: null, updatedAt: null, summary } : null;
}

function extractMarketData(moduleId, payload, meta, secret = '') {
  if (moduleId === 'yjb-fund') {
    return extractYjbMarketData(payload?.cache, meta, secret);
  }
  if (moduleId === 'exchange-rate') {
    return extractFxMarketData(payload?.caches, meta, secret);
  }
  return null;
}

function sanitizeCachedStats(stats) {
  if (!stats || typeof stats !== 'object' || Array.isArray(stats)) return null;
  const out = {};
  for (const key of ['memberPoint', 'yearSignInCount', 'jingBeans', 'jingBeanValue', 'point', 'days', 'lightCur', 'lightTarget', 'amount', 'cashValue', 'hongbaoValue', 'coinAmount', 'level', 'money', 'total', 'signed', 'already', 'bonusMb', 'usedBytes', 'totalBytes', 'yunbeiNum', 'yunbeiDone', 'renewed', 'skipped', 'failed', 'minDaysLeft', 'paused', 'pauseStatusId', 'lastPauseTime', 'serial', 'channelNo']) {
    if (stats[key] !== undefined && stats[key] !== null && stats[key] !== '') {
      out[key] = stats[key];
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

function redactSecret(text, secret) {
  const out = String(text ?? '');
  if (!secret || !out.includes(secret)) return out;
  return out.split(secret).join('***');
}

function sanitizeSuccessSummary(record, secret = '') {
  const valid = normalizeUsableSuccessRecord(record);
  if (!valid) return null;
  const atMs = typeof valid.at === 'string' ? Date.parse(valid.at) : NaN;
  const hasValidDate = typeof valid.date === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(valid.date)
    && Number.isFinite(Date.parse(`${valid.date}T00:00:00+08:00`));
  const date = hasValidDate ? valid.date : (Number.isFinite(atMs) ? formatUtc8(atMs).slice(0, 10) : '');
  const at = Number.isFinite(atMs) ? new Date(atMs).toISOString() : new Date(`${date}T00:00:00+08:00`).toISOString();
  return {
    at,
    date,
    ok: true,
    status: typeof valid.status === 'string' ? valid.status : 'success',
    message: redactSecret(sanitizeText(valid.message, ''), secret),
  };
}

async function fetchRemoteModuleSummary(ctx, syncConfig, moduleId) {
  try {
    const url = `${syncConfig.baseUrl}/api/egern/sync?module=${encodeURIComponent(moduleId)}`;
    const resp = await ctx.http.get(url, {
      headers: {
        Authorization: `Bearer ${syncConfig.code}`,
        'X-Egern-Code': syncConfig.code,
        Accept: 'application/json',
      },
      timeout: SYNC_HTTP_TIMEOUT_MS,
    });
    const status = Number(resp?.status);
    if (status === 401) {
      return { ok: false, unauthorized: true, reason: 'unauthorized' };
    }
    if (status === 403) {
      return { ok: false, unauthorized: false, forbidden: true, reason: 'forbidden' };
    }
    if (!(status >= 200 && status < 300)) {
      return { ok: false, unauthorized: false, reason: status === 404 ? 'not_found' : `http_${status || 'error'}` };
    }
    const rawText = typeof resp.text === 'function' ? await resp.text() : JSON.stringify(await resp.json());
    const parsed = JSON.parse(rawText);
    const payload = (parsed?.ok === true && parsed?.data && typeof parsed.data === 'object') ? parsed.data : parsed;
    if (!payload || typeof payload !== 'object' || payload.version !== SYNC_SCHEMA_VERSION) {
      return { ok: false, unauthorized: false, reason: 'invalid_snapshot' };
    }
    const lastSuccess = sanitizeSuccessSummary(payload.lastSuccess, syncConfig.code);
    const lastResult = sanitizeResultSummary(payload.lastResult, syncConfig.code);
    const lastStats = sanitizeCachedStats(payload.lastStats);
    const marketData = extractMarketData(moduleId, payload, parsed?.meta, syncConfig.code);
    const hasAuth = Boolean(parsed?.meta?.hasAuth);
    return {
      ok: true,
      unauthorized: false,
      lastSuccess,
      lastResult,
      lastStats,
      marketData,
      hasAuth,
      updatedAt: typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : (payload.updatedAt || null),
    };
  } catch {
    return { ok: false, unauthorized: false, reason: 'network_error' };
  }
}

function isCredentialExpired(lastResult, effectiveSuccess, authUpdatedAtMs, localAuthExpired = false) {
  if (localAuthExpired) return true;
  if (!lastResult || lastResult.ok !== false) return false;
  const status = String(lastResult.status || '').trim();
  const msg = String(lastResult.message || '');
  const looksAuthError =
    status === 'auth_expired' ||
    status === 'expired' ||
    /登录.*过期|登录.*失效|Cookie.*失效|请重新.*登录|令牌.*过期/i.test(msg);
  if (!looksAuthError) return false;
  const failAtMs = Date.parse(lastResult.at || '');
  if (!Number.isFinite(failAtMs)) return true;
  const successMs = getRecordTimestampMs(effectiveSuccess) || 0;
  const authMs = Number.isFinite(authUpdatedAtMs) ? authUpdatedAtMs : 0;
  const latestGoodMs = Math.max(successMs, authMs);
  return latestGoodMs === 0 || failAtMs >= latestGoodMs;
}

function mergeItemState(spec, local, remoteCached, nowMs) {
  const localSuccess = normalizeUsableSuccessRecord(local.lastSuccess);
  const remoteSuccess = normalizeUsableSuccessRecord(remoteCached?.lastSuccess);
  const useRemote = Boolean(remoteSuccess && (!localSuccess || getRecordTimestampMs(remoteSuccess) > getRecordTimestampMs(localSuccess)));

  const effectiveSuccess = useRemote ? remoteSuccess : localSuccess;
  const effectiveStats = useRemote
    ? (remoteCached?.lastStats || local.lastStats)
    : (local.lastStats || remoteCached?.lastStats || null);
  const effectiveHasAuth = Boolean(local.hasAuth || remoteCached?.hasAuth);
  const authExpired = effectiveHasAuth && isCredentialExpired(
    local.lastResult,
    effectiveSuccess,
    local.authUpdatedAtMs,
    local.localAuthExpired,
  );
  const validity = inspectDailyCacheValidity(effectiveSuccess, local.lastResult, nowMs);
  const todayDate = validity.todayDate;
  const plannedTime = !validity.checkedInToday && local.dailyPlan?.date === todayDate && local.dailyPlan?.targetTime
    ? local.dailyPlan.targetTime
    : null;

  let dataStatus = 'missing';
  let dataStatusLabel = '未捕获';
  let dataStatusCompact = '未抓';
  let dataStatusTone = 'error';
  if (!effectiveHasAuth) {
    dataStatus = 'missing';
    dataStatusLabel = '未捕获';
    dataStatusCompact = '未抓';
    dataStatusTone = 'error';
  } else if (authExpired) {
    dataStatus = 'expired';
    dataStatusLabel = '已失效';
    dataStatusCompact = '失效';
    dataStatusTone = 'error';
  } else {
    dataStatus = 'valid';
    dataStatusLabel = '有效';
    dataStatusCompact = '有效';
    dataStatusTone = 'ok';
  }

  let tone = 'warn';
  let shortStatus = plannedTime || '待签';
  if (validity.checkedInToday) {
    tone = 'ok';
    shortStatus = '已签';
  } else if (authExpired) {
    tone = 'error';
    shortStatus = '已失效';
  } else if (!effectiveHasAuth) {
    tone = 'error';
    shortStatus = '未登录';
  } else if (validity.refetchFailed) {
    tone = 'error';
    shortStatus = '失败';
  } else if (validity.todayFailed) {
    tone = 'error';
    shortStatus = '异常';
  }

  const timeShort = Number.isFinite(validity.successAtMs)
    ? (validity.successDate === todayDate ? formatUtc8(validity.successAtMs).slice(11) : formatUtc8(validity.successAtMs).slice(5))
    : '--';

  const summary = spec.formatSummary(effectiveStats, validity.lastSuccess);

  return {
    id: spec.id,
    name: spec.name,
    tone,
    checkedInToday: validity.checkedInToday,
    isExpired: validity.isExpired,
    authExpired,
    todayFailed: validity.todayFailed || validity.refetchFailed,
    hasAuth: effectiveHasAuth,
    dataStatus,
    dataStatusLabel,
    dataStatusCompact,
    dataStatusTone,
    shortStatus,
    summary,
    timeShort,
    dataTimeSeconds: formatUtc8Seconds(validity.successAtMs) || validity.successDate || '--',
    statusUrl: spec.statusUrl || '',
    checkinUrl: spec.checkinUrl || '',
    plannedTime,
    source: useRemote ? 'remote' : (localSuccess ? 'local' : 'none'),
  };
}

function mergeUtilityItemState(spec, local, remoteCached, nowMs) {
  const todayDate = formatUtc8(nowMs).slice(0, 10);
  const localSuccess = normalizeUsableSuccessRecord(local.lastSuccess);
  const remoteSuccess = normalizeUsableSuccessRecord(remoteCached?.lastSuccess);
  const useRemote = Boolean(remoteSuccess && (!localSuccess || getRecordTimestampMs(remoteSuccess) > getRecordTimestampMs(localSuccess)));

  const effectiveSuccess = useRemote ? remoteSuccess : localSuccess;
  const effectiveStats = useRemote
    ? (remoteCached?.lastStats || local.lastStats)
    : (local.lastStats || remoteCached?.lastStats || null);
  const successAtMs = getRecordTimestampMs(effectiveSuccess);
  const successDate = Number.isFinite(successAtMs) ? formatUtc8(successAtMs).slice(0, 10) : '';
  const timeShort = Number.isFinite(successAtMs)
    ? (successDate === todayDate ? formatUtc8(successAtMs).slice(11) : formatUtc8(successAtMs).slice(5))
    : '--';

  const localRes = local.lastResult && typeof local.lastResult === 'object' ? local.lastResult : null;
  const remoteRes = remoteCached?.lastResult && typeof remoteCached.lastResult === 'object' ? remoteCached.lastResult : null;
  const localResTs = localRes?.at ? (Date.parse(localRes.at) || 0) : 0;
  const remoteResTs = remoteRes?.at ? (Date.parse(remoteRes.at) || 0) : 0;
  const chosenResult = remoteRes && (!localRes || remoteResTs >= localResTs) ? remoteRes : localRes;
  const effectiveLastResult = chosenResult && chosenResult.ok === false
    ? (!effectiveSuccess || (Date.parse(chosenResult.at || '') || 0) >= successAtMs ? chosenResult : null)
    : chosenResult;

  const evalRes = spec.evaluate(effectiveStats, effectiveSuccess, effectiveLastResult, Boolean(local.hasAuth || remoteCached?.hasAuth), timeShort);
  const resAtMs = effectiveLastResult?.at ? Date.parse(effectiveLastResult.at) : NaN;
  const displayTsMs = Number.isFinite(successAtMs) && successAtMs > 0
    ? successAtMs
    : (Number.isFinite(resAtMs) ? resAtMs : NaN);
  return {
    id: spec.id,
    category: 'utility',
    name: spec.name,
    tone: evalRes.tone,
    shortStatus: evalRes.shortStatus,
    statusLabel: evalRes.statusLabel,
    summary: evalRes.summary,
    timeShort: Number.isFinite(displayTsMs)
      ? (formatUtc8(displayTsMs).slice(0, 10) === todayDate ? formatUtc8(displayTsMs).slice(11) : formatUtc8(displayTsMs).slice(5))
      : timeShort,
    dataTimeSeconds: formatUtc8Seconds(displayTsMs) || successDate || (effectiveLastResult?.date || '--'),
    statusUrl: spec.statusUrl || '',
    actionUrl: spec.actionUrl || '',
    actionLabel: spec.actionLabel || '立即执行',
    source: useRemote || (remoteRes && chosenResult === remoteRes) ? 'remote' : (localSuccess || localRes ? 'local' : 'none'),
  };
}

function mergeMarketItemState(spec, local, remoteCached, nowMs) {
  const todayDate = formatUtc8(nowMs).slice(0, 10);
  const localData = local.marketData || null;
  const remoteData = remoteCached?.marketData || null;
  const localTs = localData?.updatedAt ? Date.parse(localData.updatedAt) : -Infinity;
  const remoteTs = remoteData?.updatedAt ? Date.parse(remoteData.updatedAt) : (remoteCached?.updatedAt ? Date.parse(remoteCached.updatedAt) : -Infinity);
  const useRemote = Boolean(remoteData && (!localData || remoteTs > localTs));
  const effectiveData = useRemote ? remoteData : localData;
  const displayTsMs = Number.isFinite(useRemote ? remoteTs : localTs) && (useRemote ? remoteTs : localTs) > 0
    ? (useRemote ? remoteTs : localTs)
    : NaN;
  const evalRes = spec.evaluate(effectiveData, {
    hasAuth: Boolean(local.hasAuth || remoteCached?.hasAuth),
    authStatus: local.authStatus || '',
  });
  return {
    id: spec.id,
    category: 'market',
    name: spec.name,
    tone: evalRes.tone,
    shortStatus: evalRes.shortStatus,
    statusLabel: evalRes.statusLabel,
    summary: evalRes.summary,
    timeShort: Number.isFinite(displayTsMs)
      ? (formatUtc8(displayTsMs).slice(0, 10) === todayDate ? formatUtc8(displayTsMs).slice(11) : formatUtc8(displayTsMs).slice(5))
      : '--',
    dataTimeSeconds: formatUtc8Seconds(displayTsMs) || (effectiveData?.rateDate || '--'),
    statusUrl: spec.statusUrl || '',
    actionUrl: spec.actionUrl || '',
    actionLabel: spec.actionLabel || '',
    source: useRemote ? 'remote' : (localData ? 'local' : 'none'),
  };
}

export async function loadHubSnapshot(ctx = {}, nowMs = Date.now(), options = {}) {
  const forceRefresh = Boolean(options?.forceRefresh);
  const title = getEnvString(ctx, SETTINGS.title) || DEFAULT_TITLE;
  const randomWindow = parseRandomWindow(getEnvString(ctx, SETTINGS.randomWindow)).key;
  const enabledIds = parseEnabledModules(getEnvString(ctx, SETTINGS.modules));
  const utilityIds = parseUtilityModules(ctx?.env?.[SETTINGS.utilityModules]);
  const marketIds = parseMarketModules(ctx?.env?.[SETTINGS.marketModules]);
  const syncConfig = getSyncConfig(ctx);
  const remoteCache = await readJSON(ctx, REMOTE_CACHE_KEY, {}) || {};
  const nextRemoteCache = { ...remoteCache };

  const localStates = await Promise.all(enabledIds.map(async (id) => {
    const spec = MODULE_REGISTRY[id];
    const [lastSuccess, lastResult, lastStats, dailyPlan, hasAuth, authUpdatedAtRaw, localAuthExpired] = await Promise.all([
      readJSON(ctx, spec.keys.lastSuccess, null),
      readJSON(ctx, spec.keys.lastResult, null),
      spec.keys.lastStats ? readJSON(ctx, spec.keys.lastStats, null) : Promise.resolve(null),
      readJSON(ctx, spec.keys.dailyPlan, null),
      spec.hasLocalAuth(ctx),
      spec.keys.authUpdatedAt ? storageGet(ctx, spec.keys.authUpdatedAt, '') : Promise.resolve(''),
      typeof spec.isLocalAuthExpired === 'function' ? spec.isLocalAuthExpired(ctx, nowMs) : Promise.resolve(false),
    ]);
    const authUpdatedAtMs = authUpdatedAtRaw ? Date.parse(authUpdatedAtRaw) : NaN;
    const localValidity = inspectDailyCacheValidity(lastSuccess, lastResult, nowMs);
    const hasRemoteRecord = isRemoteCacheEntryPresent(remoteCache[id]);
    const remoteValidToday = inspectDailyCacheValidity(remoteCache[id]?.lastSuccess, null, nowMs).isValid;
    return {
      id,
      spec,
      hasRemoteRecord,
      remoteValidToday,
      local: { lastSuccess, lastResult, lastStats, dailyPlan, hasAuth, authUpdatedAtMs, localAuthExpired, localValidity },
    };
  }));

  const utilityStates = await Promise.all(utilityIds.map(async (id) => {
    const spec = UTILITY_REGISTRY[id];
    const [lastSuccess, lastResult, lastStats, hasAuth] = await Promise.all([
      readJSON(ctx, spec.keys.lastSuccess, null),
      readJSON(ctx, spec.keys.lastResult, null),
      spec.keys.lastStats ? readJSON(ctx, spec.keys.lastStats, null) : Promise.resolve(null),
      typeof spec.hasLocalAuth === 'function' ? spec.hasLocalAuth(ctx) : Promise.resolve(false),
    ]);
    const hasRemoteRecord = isRemoteCacheEntryPresent(remoteCache[id]);
    const hasLocalSuccess = Boolean(normalizeUsableSuccessRecord(lastSuccess));
    const hasRemoteSuccess = Boolean(normalizeUsableSuccessRecord(remoteCache[id]?.lastSuccess));
    return {
      id,
      spec,
      hasRemoteRecord,
      hasLocalSuccess,
      hasRemoteSuccess,
      local: { lastSuccess, lastResult, lastStats, hasAuth },
    };
  }));

  const marketStates = await Promise.all(marketIds.map(async (id) => {
    const spec = MARKET_REGISTRY[id];
    const local = await spec.readLocal(ctx);
    const hasRemoteRecord = isRemoteCacheEntryPresent(remoteCache[id]);
    const hasRemoteMarket = Boolean(remoteCache[id]?.marketData);
    return {
      id,
      spec,
      hasRemoteRecord,
      hasRemoteMarket,
      local,
    };
  }));

  let syncStatus = syncConfig ? 'empty' : 'disabled';
  let remoteCacheDirty = false;
  if (syncConfig && ctx?.http && typeof ctx.http.get === 'function') {
    const checkinTargets = forceRefresh
      ? localStates
      : localStates.filter((entry) => !entry.hasRemoteRecord || (!entry.local.localValidity.isValid && !entry.remoteValidToday));
    const utilityTargets = forceRefresh
      ? utilityStates
      : utilityStates.filter((entry) => !entry.hasRemoteRecord || (!entry.hasLocalSuccess && !entry.hasRemoteSuccess));
    const marketTargets = forceRefresh
      ? marketStates
      : marketStates.filter((entry) => !entry.hasRemoteRecord || (!entry.local.marketData && !entry.hasRemoteMarket));
    const targets = [...checkinTargets, ...utilityTargets, ...marketTargets];
    if (targets.length === 0) {
      syncStatus = 'synced';
    } else {
      const results = await Promise.all(targets.map(async (entry) => ({
        id: entry.id,
        res: await fetchRemoteModuleSummary(ctx, syncConfig, entry.id),
      })));
      let anyUnauthorized = false;
      let anySuccess = false;
      let anyError = false;
      let anyNotFound = false;
      for (const { id, res } of results) {
        if (res.unauthorized) {
          anyUnauthorized = true;
        } else if (res.ok) {
          anySuccess = true;
          nextRemoteCache[id] = {
            synced: true,
            lastSuccess: res.lastSuccess,
            lastResult: res.lastResult,
            lastStats: res.lastStats,
            marketData: res.marketData,
            hasAuth: res.hasAuth,
            updatedAt: res.updatedAt,
          };
          remoteCacheDirty = true;
        } else if (res.reason === 'not_found' || res.forbidden) {
          if (Object.prototype.hasOwnProperty.call(nextRemoteCache, id)) {
            delete nextRemoteCache[id];
            remoteCacheDirty = true;
          }
          anyNotFound = true;
        } else {
          anyError = true;
        }
      }
      if (remoteCacheDirty) {
        await writeJSON(ctx, REMOTE_CACHE_KEY, nextRemoteCache);
      }
      const anyRemoteCached = localStates.some((entry) => isRemoteCacheEntryPresent(nextRemoteCache[entry.id]))
        || utilityStates.some((entry) => isRemoteCacheEntryPresent(nextRemoteCache[entry.id]))
        || marketStates.some((entry) => isRemoteCacheEntryPresent(nextRemoteCache[entry.id]));
      if (anyUnauthorized) {
        syncStatus = 'unauthorized';
      } else if (anySuccess) {
        syncStatus = 'synced';
      } else if (anyError) {
        syncStatus = 'error';
      } else if (anyNotFound) {
        syncStatus = anyRemoteCached ? 'synced' : 'empty';
      } else {
        syncStatus = anyRemoteCached ? 'synced' : 'disabled';
      }
    }
  }

  const visibleLocalStates = syncConfig
    ? localStates.filter((entry) => isRemoteCacheEntryPresent(nextRemoteCache[entry.id]))
    : localStates.filter((entry) => hasLocalCheckinData(entry.local));
  const visibleUtilityStates = syncConfig
    ? utilityStates.filter((entry) => isRemoteCacheEntryPresent(nextRemoteCache[entry.id]))
    : utilityStates.filter((entry) => hasLocalUtilityData(entry.local));
  const visibleMarketStates = syncConfig
    ? marketStates.filter((entry) => isRemoteCacheEntryPresent(nextRemoteCache[entry.id]))
    : marketStates.filter((entry) => entry.local.hasData);

  const items = visibleLocalStates.map((entry) => mergeItemState(entry.spec, entry.local, nextRemoteCache[entry.id], nowMs));
  const totalCount = items.length;
  const checkedInCount = items.filter((item) => item.checkedInToday).length;
  const failedCount = items.filter((item) => item.tone === 'error').length;
  const pendingCount = totalCount - checkedInCount;
  const allDone = totalCount > 0 && checkedInCount === totalCount;
  const validDataCount = items.filter((item) => item.dataStatus === 'valid').length;
  const expiredDataCount = items.filter((item) => item.dataStatus === 'expired').length;
  const missingDataCount = items.filter((item) => item.dataStatus === 'missing').length;

  let dataStatusLabel = '未捕获';
  let dataStatusTone = 'error';
  if (totalCount === 0) {
    dataStatusLabel = '暂无模块';
    dataStatusTone = 'warn';
  } else if (validDataCount === totalCount) {
    dataStatusLabel = '凭据有效';
    dataStatusTone = 'ok';
  } else if (expiredDataCount > 0) {
    dataStatusLabel = validDataCount > 0 ? '部分失效' : '凭据失效';
    dataStatusTone = 'error';
  } else if (missingDataCount > 0) {
    dataStatusLabel = validDataCount > 0 ? '部分未捕获' : '未捕获';
    dataStatusTone = 'error';
  }

  let badgeLabel = `${checkedInCount}/${totalCount} 已签`;
  let badgeTone = 'warn';
  if (totalCount === 0) {
    badgeLabel = '暂无模块';
    badgeTone = (syncStatus === 'unauthorized' || syncStatus === 'error') ? 'error' : 'warn';
  } else if (allDone) {
    badgeTone = 'ok';
  } else if (failedCount > 0) {
    badgeTone = 'error';
    badgeLabel = `${checkedInCount}/${totalCount} · ${failedCount}异常`;
  }

  const utilityItems = visibleUtilityStates.map((entry) => mergeUtilityItemState(entry.spec, entry.local, nextRemoteCache[entry.id], nowMs));
  const utilityTotalCount = utilityItems.length;
  const utilityOkCount = utilityItems.filter((item) => item.tone === 'ok').length;
  const utilityErrorCount = utilityItems.filter((item) => item.tone === 'error').length;
  const utilityWarnCount = utilityItems.filter((item) => item.tone === 'warn').length;
  let utilityBadgeLabel = `${utilityOkCount}/${utilityTotalCount} 正常`;
  let utilityBadgeTone = 'warn';
  if (utilityTotalCount > 0 && utilityOkCount === utilityTotalCount) {
    utilityBadgeTone = 'ok';
  } else if (utilityErrorCount > 0) {
    utilityBadgeTone = 'error';
    utilityBadgeLabel = `${utilityOkCount}/${utilityTotalCount} · ${utilityErrorCount}异常`;
  }

  const marketItems = visibleMarketStates.map((entry) => mergeMarketItemState(entry.spec, entry.local, nextRemoteCache[entry.id], nowMs));
  const marketTotalCount = marketItems.length;
  const marketOkCount = marketItems.filter((item) => item.tone === 'ok').length;
  const marketErrorCount = marketItems.filter((item) => item.tone === 'error').length;
  const marketWarnCount = marketItems.filter((item) => item.tone === 'warn').length;
  let marketBadgeLabel = `${marketOkCount}/${marketTotalCount} 正常`;
  let marketBadgeTone = 'warn';
  if (marketTotalCount > 0 && marketOkCount === marketTotalCount) {
    marketBadgeTone = 'ok';
  } else if (marketErrorCount > 0) {
    marketBadgeTone = 'error';
    marketBadgeLabel = `${marketOkCount}/${marketTotalCount} · ${marketErrorCount}异常`;
  }

  return {
    title,
    date: formatUtc8(nowMs).slice(0, 10),
    updatedTime: formatUtc8(nowMs).slice(11),
    updatedDateTimeSeconds: formatUtc8Seconds(nowMs) || '--',
    randomWindow,
    syncConfigured: Boolean(syncConfig),
    syncStatus,
    totalCount,
    checkedInCount,
    failedCount,
    pendingCount,
    validDataCount,
    expiredDataCount,
    missingDataCount,
    dataStatusLabel,
    dataStatusTone,
    allDone,
    badgeLabel,
    badgeTone,
    items,
    utilityItems,
    utilityTotalCount,
    utilityOkCount,
    utilityErrorCount,
    utilityWarnCount,
    utilityBadgeLabel,
    utilityBadgeTone,
    marketItems,
    marketTotalCount,
    marketOkCount,
    marketErrorCount,
    marketWarnCount,
    marketBadgeLabel,
    marketBadgeTone,
  };
}

export function computeHubRefreshAfter(nowMs, snap) {
  const dayStartMs = getUtc8DayStartMs(nowMs);
  if (snap.allDone) {
    return new Date(dayStartMs + 24 * 3600 * 1000 + 5 * 60 * 1000).toISOString();
  }
  const win = parseRandomWindow(snap.randomWindow);
  const windowStartMs = dayStartMs + win.startHour * 3600 * 1000;
  const windowEndMs = dayStartMs + win.endHour * 3600 * 1000;
  if (nowMs < windowStartMs) {
    return new Date(windowStartMs + 5 * 60 * 1000).toISOString();
  }
  if (nowMs >= windowStartMs && nowMs < windowEndMs) {
    return new Date(nowMs + 10 * 60 * 1000).toISOString();
  }
  return new Date(nowMs + 30 * 60 * 1000).toISOString();
}

const TONES = {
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

function makeText(text, font, textColor, extra = {}) {
  return {
    type: 'text',
    text: String(text),
    font,
    textColor,
    maxLines: 1,
    minScale: 0.8,
    ...extra,
  };
}

function makeFixedTextCell(text, width, font, textColor, textAlign = 'left') {
  const textNode = makeText(text, font, textColor, { textAlign });
  const children = textAlign === 'right'
    ? [{ type: 'spacer' }, textNode]
    : (textAlign === 'center'
        ? [{ type: 'spacer' }, textNode, { type: 'spacer' }]
        : [textNode, { type: 'spacer' }]);
  return {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    width,
    children,
  };
}

function makeFixedPill(text, width, font, tone, padding) {
  return {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    width,
    padding,
    borderRadius: 6,
    backgroundColor: tone.bg,
    children: [{ type: 'spacer' }, makeText(text, font, tone.fg, { textAlign: 'center' }), { type: 'spacer' }],
  };
}

function makeDot(color, size = 7) {
  return {
    type: 'stack',
    width: size,
    height: size,
    borderRadius: 999,
    backgroundColor: color,
    children: [],
  };
}

function computeHomeWidgetMetrics(family, totalRows, extraSectionCount) {
  const isSmall = family === 'systemSmall';
  const isLarge = family === 'systemLarge' || family === 'systemExtraLarge';
  if (isSmall) {
    const tight = totalRows > 4 || extraSectionCount > 0;
    return {
      density: tight ? 'compact' : 'comfortable',
      widgetPadding: tight ? [7, 8, 7, 8] : [9, 10, 9, 10],
      widgetGap: tight ? 3 : 5,
      headerIconSize: 12,
      headerTitleSize: 11.5,
      headerBadgeFontSize: 10,
      headerBadgePadding: [2, 6, 2, 6],
      cardPadding: tight ? [5, 7, 5, 7] : [7, 8, 7, 8],
      cardGap: tight ? 3 : 5,
      cardRadius: 12,
      rowGap: 4,
      dotSize: 6,
      nameWidth: 46,
      nameFontSize: 10,
      summaryFontSize: 9.5,
      dataPillWidth: 30,
      statusPillWidth: 36,
      pillFontSize: 9.5,
      pillPadding: [1.5, 3, 1.5, 3],
      sectionTitleSize: 9.5,
      sectionBadgeSize: 9.5,
      footerFontSize: 9.5,
    };
  }
  if (isLarge) {
    if (totalRows <= 6 && extraSectionCount <= 1) {
      return {
        density: 'comfortable',
        widgetPadding: [12, 14, 12, 14],
        widgetGap: 7,
        headerIconSize: 15,
        headerTitleSize: 14.5,
        headerBadgeFontSize: 10.5,
        headerBadgePadding: [2.5, 8, 2.5, 8],
        cardPadding: [9, 12, 9, 12],
        cardGap: 7,
        cardRadius: 12,
        rowGap: 6,
        dotSize: 7.5,
        nameWidth: 68,
        nameFontSize: 12.5,
        summaryFontSize: 11.5,
        dataPillWidth: 44,
        statusPillWidth: 48,
        pillFontSize: 10.5,
        pillPadding: [2, 4, 2, 4],
        sectionTitleSize: 11,
        sectionBadgeSize: 10.5,
        footerFontSize: 10.5,
      };
    }
    if (totalRows <= 11) {
      return {
        density: 'compact',
        widgetPadding: [10, 12, 10, 12],
        widgetGap: 4,
        headerIconSize: 13.5,
        headerTitleSize: 13,
        headerBadgeFontSize: 10,
        headerBadgePadding: [2, 7, 2, 7],
        cardPadding: [6, 10, 6, 10],
        cardGap: 4,
        cardRadius: 10,
        rowGap: 5,
        dotSize: 6.5,
        nameWidth: 66,
        nameFontSize: 11.5,
        summaryFontSize: 10.5,
        dataPillWidth: 42,
        statusPillWidth: 46,
        pillFontSize: 10,
        pillPadding: [1.5, 3, 1.5, 3],
        sectionTitleSize: 10,
        sectionBadgeSize: 9.5,
        footerFontSize: 10,
      };
    }
    return {
      density: 'dense',
      widgetPadding: [8, 10, 8, 10],
      widgetGap: 2.5,
      headerIconSize: 12,
      headerTitleSize: 12,
      headerBadgeFontSize: 9.5,
      headerBadgePadding: [1.5, 6, 1.5, 6],
      cardPadding: [4, 9, 4, 9],
      cardGap: 2.5,
      cardRadius: 9,
      rowGap: 4,
      dotSize: 5.5,
      nameWidth: 62,
      nameFontSize: 10.5,
      summaryFontSize: 9.5,
      dataPillWidth: 38,
      statusPillWidth: 42,
      pillFontSize: 9,
      pillPadding: [1, 3, 1, 3],
      sectionTitleSize: 9.5,
      sectionBadgeSize: 9,
      footerFontSize: 9,
    };
  }
  const tight = totalRows > 4 || extraSectionCount > 0;
  return {
    density: tight ? 'compact' : 'comfortable',
    widgetPadding: tight ? [7, 10, 7, 10] : [10, 14, 10, 14],
    widgetGap: tight ? 3 : 5,
    headerIconSize: 14,
    headerTitleSize: 13.5,
    headerBadgeFontSize: 10,
    headerBadgePadding: [2, 6, 2, 6],
    cardPadding: tight ? [5, 9, 5, 9] : [7, 11, 7, 11],
    cardGap: tight ? 3 : 6,
    cardRadius: 12,
    rowGap: 6,
    dotSize: 7,
    nameWidth: 54,
    nameFontSize: 12,
    summaryFontSize: 10.5,
    dataPillWidth: 42,
    statusPillWidth: 48,
    pillFontSize: 9.5,
    pillPadding: [1.5, 3, 1.5, 3],
    sectionTitleSize: 10,
    sectionBadgeSize: 9.5,
    footerFontSize: 9.5,
  };
}

export async function buildHubWidget(ctx = {}, nowMs = Date.now()) {
  const family = ctx?.widgetFamily || 'systemMedium';
  const snap = await loadHubSnapshot(ctx, nowMs);
  const refreshAfter = computeHubRefreshAfter(nowMs, snap);
  const badgeTone = TONES[snap.badgeTone] || TONES.warn;
  const primaryFg = { light: '#111827', dark: '#F3F4F6' };
  const secondaryFg = { light: '#6B7280', dark: '#9CA3AF' };
  const mutedFg = { light: '#9CA3AF', dark: '#6B7280' };
  const accentFg = { light: '#2563EB', dark: '#60A5FA' };

  const hasItems = Array.isArray(snap.items) && snap.items.length > 0;
  const hasUtils = Array.isArray(snap.utilityItems) && snap.utilityItems.length > 0;
  const hasMarkets = Array.isArray(snap.marketItems) && snap.marketItems.length > 0;
  const utilBadgeTone = TONES[snap.utilityBadgeTone] || TONES.warn;
  const marketBadgeTone = TONES[snap.marketBadgeTone] || TONES.warn;
  const emptyHintMap = {
    unauthorized: 'Davflare 授权未通过',
    error: 'Davflare 同步请求失败',
    disabled: '未配置同步，暂无本地模块',
  };
  const emptyHint = emptyHintMap[snap.syncStatus] || '暂无已接入 Davflare 的模块';

  if (family === 'accessoryInline') {
    if (!hasItems && hasUtils) {
      return {
        type: 'widget',
        refreshAfter,
        children: [makeText(`工具 ${snap.utilityBadgeLabel}`, { size: 'caption1', weight: 'medium' }, primaryFg)],
      };
    }
    if (!hasItems && hasMarkets) {
      return {
        type: 'widget',
        refreshAfter,
        children: [makeText(`行情 ${snap.marketBadgeLabel}`, { size: 'caption1', weight: 'medium' }, primaryFg)],
      };
    }
    if (!hasItems) {
      return {
        type: 'widget',
        refreshAfter,
        children: [makeText('暂无模块', { size: 'caption1', weight: 'medium' }, primaryFg)],
      };
    }
    const extraParts = [];
    if (snap.utilityTotalCount > 0) extraParts.push(`工具${snap.utilityOkCount}/${snap.utilityTotalCount}`);
    if (snap.marketTotalCount > 0) extraParts.push(`行情${snap.marketOkCount}/${snap.marketTotalCount}`);
    const suffix = extraParts.length > 0 ? ` · ${extraParts.join('·')}` : '';
    return {
      type: 'widget',
      refreshAfter,
      children: [makeText(`签到 ${snap.badgeLabel}${suffix}`, { size: 'caption1', weight: 'medium' }, primaryFg)],
    };
  }

  if (family === 'accessoryCircular') {
    if (!hasItems && hasUtils) {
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
              makeText('工具', { size: 10, weight: 'bold' }, accentFg),
              makeText(`${snap.utilityOkCount}/${snap.utilityTotalCount}`, { size: 13, weight: 'bold', family: 'Menlo' }, utilBadgeTone.fg),
            ],
          },
        ],
      };
    }
    if (!hasItems && hasMarkets) {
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
              makeText('行情', { size: 10, weight: 'bold' }, accentFg),
              makeText(`${snap.marketOkCount}/${snap.marketTotalCount}`, { size: 13, weight: 'bold', family: 'Menlo' }, marketBadgeTone.fg),
            ],
          },
        ],
      };
    }
    if (!hasItems) {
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
              makeText('总览', { size: 10, weight: 'bold' }, accentFg),
              makeText('0', { size: 13, weight: 'bold', family: 'Menlo' }, badgeTone.fg),
            ],
          },
        ],
      };
    }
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
            makeText('签到', { size: 10, weight: 'bold' }, accentFg),
            makeText(`${snap.checkedInCount}/${snap.totalCount}`, { size: 13, weight: 'bold', family: 'Menlo' }, badgeTone.fg),
          ],
        },
      ],
    };
  }

  if (family === 'accessoryRectangular') {
    if (!hasItems && hasUtils) {
      const utilRows = snap.utilityItems.slice(0, 4).map((item) => {
        const tone = TONES[item.tone] || TONES.warn;
        return {
          type: 'stack',
          direction: 'row',
          alignItems: 'center',
          gap: 3,
          children: [
            makeDot(tone.fg, 5),
            makeFixedTextCell(item.name, 54, { size: 9.5, weight: 'medium' }, primaryFg, 'left'),
            { type: 'spacer' },
            makeFixedTextCell(item.shortStatus, 38, { size: 9.5, weight: 'semibold', family: 'Menlo' }, tone.fg, 'right'),
          ],
        };
      });
      return {
        type: 'widget',
        refreshAfter,
        padding: 5,
        gap: 2,
        children: [
          {
            type: 'stack',
            direction: 'row',
            alignItems: 'center',
            gap: 4,
            children: [
              makeText(snap.title, { size: 10.5, weight: 'bold' }, primaryFg),
              { type: 'spacer' },
              makeText(snap.utilityBadgeLabel, { size: 9.5, weight: 'semibold' }, utilBadgeTone.fg),
            ],
          },
          ...utilRows,
        ],
      };
    }
    if (!hasItems && !hasUtils && hasMarkets) {
      const mRows = snap.marketItems.slice(0, 4).map((item) => {
        const tone = TONES[item.tone] || TONES.warn;
        return {
          type: 'stack',
          direction: 'row',
          alignItems: 'center',
          gap: 3,
          children: [
            makeDot(tone.fg, 5),
            makeFixedTextCell(item.name, 54, { size: 9.5, weight: 'medium' }, primaryFg, 'left'),
            { type: 'spacer' },
            makeFixedTextCell(item.shortStatus, 38, { size: 9.5, weight: 'semibold', family: 'Menlo' }, tone.fg, 'right'),
          ],
        };
      });
      return {
        type: 'widget',
        refreshAfter,
        padding: 5,
        gap: 2,
        children: [
          {
            type: 'stack',
            direction: 'row',
            alignItems: 'center',
            gap: 4,
            children: [
              makeText(snap.title, { size: 10.5, weight: 'bold' }, primaryFg),
              { type: 'spacer' },
              makeText(snap.marketBadgeLabel, { size: 9.5, weight: 'semibold' }, marketBadgeTone.fg),
            ],
          },
          ...mRows,
        ],
      };
    }
    if (!hasItems) {
      return {
        type: 'widget',
        refreshAfter,
        padding: 5,
        gap: 2,
        children: [
          {
            type: 'stack',
            direction: 'row',
            alignItems: 'center',
            gap: 4,
            children: [
              makeText(snap.title, { size: 10.5, weight: 'bold' }, primaryFg),
              { type: 'spacer' },
              makeText(snap.badgeLabel, { size: 9.5, weight: 'semibold' }, badgeTone.fg),
            ],
          },
          {
            type: 'stack',
            direction: 'row',
            alignItems: 'center',
            children: [makeText(emptyHint, { size: 9.5 }, secondaryFg)],
          },
        ],
      };
    }
    const compactRows = snap.items.slice(0, hasUtils ? 3 : 4).map((item) => {
      const tone = TONES[item.tone] || TONES.warn;
      const dataTone = TONES[item.dataStatusTone] || TONES.warn;
      return {
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        gap: 3,
        children: [
          makeDot(tone.fg, 5),
          makeFixedTextCell(item.name, 42, { size: 9.5, weight: 'medium' }, primaryFg, 'left'),
          { type: 'spacer' },
          makeFixedTextCell(item.dataStatusCompact, 28, { size: 9, weight: 'medium' }, dataTone.fg, 'right'),
          makeFixedTextCell(item.shortStatus, 34, { size: 9.5, weight: 'semibold', family: 'Menlo' }, tone.fg, 'right'),
        ],
      };
    });
    const utilSummaryRow = hasUtils
      ? [{
          type: 'stack',
          direction: 'row',
          alignItems: 'center',
          gap: 3,
          children: [
            makeDot(utilBadgeTone.fg, 5),
            makeFixedTextCell('工具任务', 42, { size: 9.5, weight: 'medium' }, secondaryFg, 'left'),
            { type: 'spacer' },
            makeText(snap.utilityBadgeLabel, { size: 9.5, weight: 'semibold', family: 'Menlo' }, utilBadgeTone.fg, { textAlign: 'right' }),
          ],
        }]
      : [];
    return {
      type: 'widget',
      refreshAfter,
      padding: 5,
      gap: 2,
      children: [
        {
          type: 'stack',
          direction: 'row',
          alignItems: 'center',
          gap: 4,
          children: [
            makeText(snap.title, { size: 10.5, weight: 'bold' }, primaryFg),
            { type: 'spacer' },
            makeText(snap.badgeLabel, { size: 9.5, weight: 'semibold' }, badgeTone.fg),
          ],
        },
        ...compactRows,
        ...utilSummaryRow,
      ],
    };
  }

  const isSmall = family === 'systemSmall';
  const isLarge = family === 'systemLarge' || family === 'systemExtraLarge';
  const totalRows = (hasItems ? snap.items.length : 0)
    + (isSmall ? 0 : ((hasUtils ? snap.utilityItems.length : 0) + (hasMarkets ? snap.marketItems.length : 0)));
  const extraSectionCount = (hasUtils ? 1 : 0) + (hasMarkets ? 1 : 0);
  const metrics = computeHomeWidgetMetrics(family, totalRows, extraSectionCount);
  const widgetBg = { light: '#F6F7FB', dark: '#14161A' };
  const cardBg = { light: '#FFFFFF', dark: '#1E2229' };
  const headerBadgeLabel = (!hasItems && hasUtils)
    ? snap.utilityBadgeLabel
    : ((!hasItems && hasMarkets) ? snap.marketBadgeLabel : snap.badgeLabel);
  const headerBadgeTone = (!hasItems && hasUtils)
    ? utilBadgeTone
    : ((!hasItems && hasMarkets) ? marketBadgeTone : badgeTone);

  const header = {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    gap: isSmall ? 4 : 6,
    children: [
      {
        type: 'image',
        src: 'sf-symbol:checklist.checked',
        color: accentFg,
        width: metrics.headerIconSize,
        height: metrics.headerIconSize,
      },
      makeText(
        isSmall ? '任务总览' : snap.title,
        { size: metrics.headerTitleSize, weight: 'bold' },
        primaryFg,
      ),
      { type: 'spacer' },
      {
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        padding: metrics.headerBadgePadding,
        borderRadius: 999,
        backgroundColor: headerBadgeTone.bg,
        children: [
          makeText(headerBadgeLabel, { size: metrics.headerBadgeFontSize, weight: 'semibold' }, headerBadgeTone.fg),
        ],
      },
    ],
  };

  const rows = snap.items.map((item) => {
    const tone = TONES[item.tone] || TONES.warn;
    const dataTone = TONES[item.dataStatusTone] || TONES.warn;
    if (isSmall) {
      return {
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        gap: metrics.rowGap,
        children: [
          makeDot(tone.fg, metrics.dotSize),
          makeFixedTextCell(item.name, metrics.nameWidth, { size: metrics.nameFontSize, weight: 'medium' }, primaryFg, 'left'),
          { type: 'spacer' },
          makeFixedTextCell(item.dataStatusCompact, metrics.dataPillWidth, { size: metrics.pillFontSize, weight: 'medium' }, dataTone.fg, 'right'),
          makeFixedTextCell(item.shortStatus, metrics.statusPillWidth, { size: metrics.pillFontSize, weight: 'semibold', family: 'Menlo' }, tone.fg, 'right'),
        ],
      };
    }
    return {
      type: 'stack',
      direction: 'row',
      alignItems: 'center',
      gap: metrics.rowGap,
      children: [
        makeDot(tone.fg, metrics.dotSize),
        makeFixedTextCell(item.name, metrics.nameWidth, { size: metrics.nameFontSize, weight: 'semibold' }, primaryFg, 'left'),
        { type: 'spacer' },
        makeText(item.summary, { size: metrics.summaryFontSize, family: 'Menlo' }, secondaryFg, { textAlign: 'right', minScale: 0.68 }),
        makeFixedPill(
          item.dataStatusLabel,
          metrics.dataPillWidth,
          { size: metrics.pillFontSize, weight: 'semibold' },
          dataTone,
          metrics.pillPadding,
        ),
        makeFixedPill(
          item.shortStatus,
          metrics.statusPillWidth,
          { size: metrics.pillFontSize, weight: 'semibold', family: 'Menlo' },
          tone,
          metrics.pillPadding,
        ),
      ],
    };
  });

  const bodyChildren = [];
  if (hasItems) {
    bodyChildren.push({
      type: 'stack',
      direction: 'column',
      gap: metrics.cardGap,
      padding: metrics.cardPadding,
      borderRadius: metrics.cardRadius,
      backgroundColor: cardBg,
      children: rows,
    });
  } else if (!hasUtils && !hasMarkets) {
    bodyChildren.push({
      type: 'stack',
      direction: 'row',
      alignItems: 'center',
      padding: isSmall ? [10, 8, 10, 8] : (isLarge ? [18, 14, 18, 14] : [14, 11, 14, 11]),
      borderRadius: metrics.cardRadius,
      backgroundColor: cardBg,
      children: [{ type: 'spacer' }, makeText(emptyHint, { size: isSmall ? 10 : (isLarge ? 12.5 : 11.5), weight: 'medium' }, secondaryFg, { textAlign: 'center', maxLines: 2 }), { type: 'spacer' }],
    });
  }

  const utilitySectionChildren = [];
  if (hasUtils) {
    if (isSmall) {
      utilitySectionChildren.push({
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        padding: [5, 8, 5, 8],
        borderRadius: 10,
        backgroundColor: cardBg,
        children: [
          makeDot(utilBadgeTone.fg, metrics.dotSize),
          makeFixedTextCell('工具', 30, { size: 9.5, weight: 'semibold' }, secondaryFg, 'left'),
          { type: 'spacer' },
          makeText(snap.utilityBadgeLabel, { size: 9.5, weight: 'semibold', family: 'Menlo' }, utilBadgeTone.fg, { textAlign: 'right' }),
        ],
      });
    } else {
      const utilityRows = snap.utilityItems.map((item) => {
        const tone = TONES[item.tone] || TONES.warn;
        return {
          type: 'stack',
          direction: 'row',
          alignItems: 'center',
          gap: metrics.rowGap,
          children: [
            makeDot(tone.fg, metrics.dotSize),
            makeFixedTextCell(item.name, metrics.nameWidth, { size: metrics.nameFontSize, weight: 'semibold' }, primaryFg, 'left'),
            { type: 'spacer' },
            makeText(item.summary, { size: metrics.summaryFontSize, family: 'Menlo' }, secondaryFg, { textAlign: 'right', minScale: 0.68 }),
            makeFixedPill(
              item.shortStatus,
              metrics.statusPillWidth,
              { size: metrics.pillFontSize, weight: 'semibold', family: 'Menlo' },
              tone,
              metrics.pillPadding,
            ),
          ],
        };
      });
      utilitySectionChildren.push({
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        padding: [0, 4, 0, 4],
        children: [
          makeText('工具与自动化', { size: metrics.sectionTitleSize, weight: 'semibold' }, secondaryFg),
          { type: 'spacer' },
          makeText(snap.utilityBadgeLabel, { size: metrics.sectionBadgeSize, weight: 'semibold', family: 'Menlo' }, utilBadgeTone.fg, { textAlign: 'right' }),
        ],
      });
      utilitySectionChildren.push({
        type: 'stack',
        direction: 'column',
        gap: metrics.cardGap,
        padding: metrics.cardPadding,
        borderRadius: metrics.cardRadius,
        backgroundColor: cardBg,
        children: utilityRows,
      });
    }
  }

  const marketSectionChildren = [];
  if (hasMarkets) {
    if (isSmall) {
      marketSectionChildren.push({
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        padding: [5, 8, 5, 8],
        borderRadius: 10,
        backgroundColor: cardBg,
        children: [
          makeDot(marketBadgeTone.fg, metrics.dotSize),
          makeFixedTextCell('行情', 30, { size: 9.5, weight: 'semibold' }, secondaryFg, 'left'),
          { type: 'spacer' },
          makeText(snap.marketBadgeLabel, { size: 9.5, weight: 'semibold', family: 'Menlo' }, marketBadgeTone.fg, { textAlign: 'right' }),
        ],
      });
    } else {
      const marketRows = snap.marketItems.map((item) => {
        const tone = TONES[item.tone] || TONES.warn;
        return {
          type: 'stack',
          direction: 'row',
          alignItems: 'center',
          gap: metrics.rowGap,
          children: [
            makeDot(tone.fg, metrics.dotSize),
            makeFixedTextCell(item.name, metrics.nameWidth, { size: metrics.nameFontSize, weight: 'semibold' }, primaryFg, 'left'),
            { type: 'spacer' },
            makeText(item.summary, { size: metrics.summaryFontSize, family: 'Menlo' }, secondaryFg, { textAlign: 'right', minScale: 0.68 }),
            makeFixedPill(
              item.shortStatus,
              metrics.statusPillWidth,
              { size: metrics.pillFontSize, weight: 'semibold', family: 'Menlo' },
              tone,
              metrics.pillPadding,
            ),
          ],
        };
      });
      marketSectionChildren.push({
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        padding: [0, 4, 0, 4],
        children: [
          makeText('行情与资产', { size: metrics.sectionTitleSize, weight: 'semibold' }, secondaryFg),
          { type: 'spacer' },
          makeText(snap.marketBadgeLabel, { size: metrics.sectionBadgeSize, weight: 'semibold', family: 'Menlo' }, marketBadgeTone.fg, { textAlign: 'right' }),
        ],
      });
      marketSectionChildren.push({
        type: 'stack',
        direction: 'column',
        gap: metrics.cardGap,
        padding: metrics.cardPadding,
        borderRadius: metrics.cardRadius,
        backgroundColor: cardBg,
        children: marketRows,
      });
    }
  }

  const syncHintMap = {
    synced: { full: 'Davflare 已同步', compact: '已同步' },
    unauthorized: { full: '授权未通过·仅本地', compact: '未授权' },
    empty: { full: '云端暂无数据', compact: '云端无数据' },
    error: { full: '同步请求失败', compact: '同步失败' },
    disabled: { full: '未配置同步', compact: '本地' },
  };
  const syncLabels = syncHintMap[snap.syncStatus] || syncHintMap.disabled;

  const footer = {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    children: [
      makeText(
        isSmall ? `${snap.dataStatusLabel} · ${syncLabels.compact}` : `${snap.dataStatusLabel} · ${syncLabels.full}`,
        { size: metrics.footerFontSize },
        mutedFg,
      ),
      { type: 'spacer' },
      makeText(isSmall ? snap.updatedTime : `刷新 ${snap.updatedTime}`, { size: metrics.footerFontSize, family: 'Menlo' }, mutedFg, { textAlign: 'right' }),
    ],
  };

  return {
    type: 'widget',
    refreshAfter,
    padding: metrics.widgetPadding,
    gap: metrics.widgetGap,
    backgroundColor: widgetBg,
    children: [header, ...bodyChildren, ...utilitySectionChildren, ...marketSectionChildren, { type: 'spacer' }, footer],
  };
}

function firstHeader(headers, name) {
  if (!headers) return '';
  try {
    if (typeof headers.get === 'function') {
      const value = headers.get(name);
      if (value) return String(value);
    }
    const lower = name.toLowerCase();
    const matchedKey = Object.keys(headers).find((k) => k.toLowerCase() === lower);
    const value = matchedKey ? headers[matchedKey] : '';
    return Array.isArray(value) ? String(value[0] ?? '') : String(value ?? '');
  } catch {
    return '';
  }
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

const SYNC_HINT_MAP = {
  synced: 'Davflare 已同步',
  unauthorized: '授权未通过·仅本地',
  empty: '云端暂无数据',
  error: '同步请求失败',
  disabled: '未配置同步',
};

function renderHubHtmlPage(snap) {
  const syncText = SYNC_HINT_MAP[snap.syncStatus] || SYNC_HINT_MAP.disabled;
  const cardsHtml = snap.items.map((item) => {
    const sourceLabel = item.source === 'remote' ? 'Davflare' : (item.source === 'local' ? '本机' : '无数据');
    const actionLabel = item.checkedInToday ? '查看/强刷' : '签到/重抓';
    const links = [
      item.statusUrl ? `<a class="mini" href="${escapeHtml(item.statusUrl)}">状态页</a>` : '',
      item.checkinUrl ? `<a class="mini pri" href="${escapeHtml(item.checkinUrl)}">${actionLabel}</a>` : '',
    ].filter(Boolean).join('');
    return `<div class="item">
      <div class="item-top">
        <span class="name">${escapeHtml(item.name)}</span>
        <span class="pills">
          <span class="pill ${escapeHtml(item.dataStatusTone)}">${escapeHtml(item.dataStatusLabel)}</span>
          ${item.shortStatus && item.shortStatus !== item.dataStatusLabel
            ? `<span class="pill ${escapeHtml(item.tone)}">${escapeHtml(item.shortStatus)}</span>`
            : ''}
        </span>
      </div>
      <div class="meta"><span>摘要</span><span class="mono">${escapeHtml(item.summary)}</span></div>
      <div class="meta"><span>数据日期</span><span class="mono">${escapeHtml(item.dataTimeSeconds || '--')}</span></div>
      <div class="meta"><span>数据来源</span><span>${escapeHtml(sourceLabel)}</span></div>
      ${links ? `<div class="item-actions">${links}</div>` : ''}
    </div>`;
  }).join('');

  const utilityCardsHtml = (snap.utilityItems || []).map((item) => {
    const sourceLabel = item.source === 'remote' ? 'Davflare' : (item.source === 'local' ? '本机' : '无数据');
    const links = [
      item.statusUrl ? `<a class="mini" href="${escapeHtml(item.statusUrl)}">状态页</a>` : '',
      item.actionUrl ? `<a class="mini pri" href="${escapeHtml(item.actionUrl)}">${escapeHtml(item.actionLabel || '立即执行')}</a>` : '',
    ].filter(Boolean).join('');
    return `<div class="item">
      <div class="item-top">
        <span class="name">${escapeHtml(item.name)}</span>
        <span class="pills">
          <span class="pill ${escapeHtml(item.tone)}">${escapeHtml(item.statusLabel)}</span>
        </span>
      </div>
      <div class="meta"><span>摘要</span><span class="mono">${escapeHtml(item.summary)}</span></div>
      <div class="meta"><span>最近成功</span><span class="mono">${escapeHtml(item.dataTimeSeconds || '--')}</span></div>
      <div class="meta"><span>数据来源</span><span>${escapeHtml(sourceLabel)}</span></div>
      ${links ? `<div class="item-actions">${links}</div>` : ''}
    </div>`;
  }).join('');

  const marketCardsHtml = (snap.marketItems || []).map((item) => {
    const sourceLabel = item.source === 'remote' ? 'Davflare' : (item.source === 'local' ? '本机' : '无数据');
    const links = [
      item.statusUrl ? `<a class="mini" href="${escapeHtml(item.statusUrl)}">状态页</a>` : '',
      item.actionUrl ? `<a class="mini pri" href="${escapeHtml(item.actionUrl)}">${escapeHtml(item.actionLabel || '刷新')}</a>` : '',
    ].filter(Boolean).join('');
    return `<div class="item">
      <div class="item-top">
        <span class="name">${escapeHtml(item.name)}</span>
        <span class="pills">
          <span class="pill ${escapeHtml(item.tone)}">${escapeHtml(item.statusLabel)}</span>
        </span>
      </div>
      <div class="meta"><span>摘要</span><span class="mono">${escapeHtml(item.summary)}</span></div>
      <div class="meta"><span>数据日期</span><span class="mono">${escapeHtml(item.dataTimeSeconds || '--')}</span></div>
      <div class="meta"><span>数据来源</span><span>${escapeHtml(sourceLabel)}</span></div>
      ${links ? `<div class="item-actions">${links}</div>` : ''}
    </div>`;
  }).join('');

  const hasItems = snap.totalCount > 0;
  const hasUtils = snap.utilityTotalCount > 0;
  const hasMarkets = snap.marketTotalCount > 0;
  const headerBadgeTone = (!hasItems && hasUtils)
    ? snap.utilityBadgeTone
    : ((!hasItems && hasMarkets) ? snap.marketBadgeTone : snap.badgeTone);
  const headerBadgeLabel = (!hasItems && hasUtils)
    ? snap.utilityBadgeLabel
    : ((!hasItems && hasMarkets) ? snap.marketBadgeLabel : snap.badgeLabel);
  const emptyHintMap = {
    unauthorized: 'Davflare 授权未通过',
    error: 'Davflare 同步请求失败',
    disabled: '未配置同步，暂无本地模块',
  };
  const emptyHint = emptyHintMap[snap.syncStatus] || '暂无已接入 Davflare 的模块';

  const checkinSummaryRow = hasItems
    ? `<div class="summary-row"><span>每日签到</span><span class="pill ${escapeHtml(snap.badgeTone)}">${escapeHtml(snap.badgeLabel)}</span></div>
    <div class="summary-row"><span>凭据状态</span><span class="pill ${escapeHtml(snap.dataStatusTone)}">${escapeHtml(snap.dataStatusLabel)}</span></div>`
    : '';
  const checkinSection = hasItems
    ? `<div class="sec-head"><span>每日签到</span><span class="pill ${escapeHtml(snap.badgeTone)}">${escapeHtml(snap.badgeLabel)}</span></div>
    <div class="items">${cardsHtml}</div>`
    : '';
  const utilitySummaryRow = hasUtils
    ? `<div class="summary-row"><span>工具与自动化</span><span class="pill ${escapeHtml(snap.utilityBadgeTone)}">${escapeHtml(snap.utilityBadgeLabel)}</span></div>`
    : '';
  const utilitySection = hasUtils
    ? `<div class="sec-head"><span>工具与自动化</span><span class="pill ${escapeHtml(snap.utilityBadgeTone)}">${escapeHtml(snap.utilityBadgeLabel)}</span></div>
    <div class="items">${utilityCardsHtml}</div>`
    : '';
  const marketSummaryRow = hasMarkets
    ? `<div class="summary-row"><span>行情与资产</span><span class="pill ${escapeHtml(snap.marketBadgeTone)}">${escapeHtml(snap.marketBadgeLabel)}</span></div>`
    : '';
  const marketSection = hasMarkets
    ? `<div class="sec-head"><span>行情与资产</span><span class="pill ${escapeHtml(snap.marketBadgeTone)}">${escapeHtml(snap.marketBadgeLabel)}</span></div>
    <div class="items">${marketCardsHtml}</div>`
    : '';
  const emptySection = (!hasItems && !hasUtils && !hasMarkets)
    ? `<div class="item" style="margin-top:14px;text-align:center;color:var(--muted);font-size:13.5px;">${escapeHtml(emptyHint)}</div>`
    : '';

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(snap.title)} · 状态</title>
<style>
  :root { color-scheme: light dark; --bg:#f6f7fb; --card:#ffffff; --sub:#f9fafb; --fg:#111827; --muted:#6b7280; --bd:#e5e7eb; --accent:#2563eb; }
  @media (prefers-color-scheme: dark) { :root { --bg:#111318; --card:#1b1f27; --sub:#232833; --fg:#f3f4f6; --muted:#9ca3af; --bd:#2b313d; --accent:#60a5fa; } }
  body { margin:0; padding:20px 16px; font-family:-apple-system,BlinkMacSystemFont,sans-serif; background:var(--bg); color:var(--fg); }
  .wrap { max-width:560px; margin:0 auto; }
  .card { background:var(--card); border:1px solid var(--bd); border-radius:14px; padding:18px; }
  .head { display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:12px; }
  h1 { font-size:18px; margin:0; }
  .sec-head { display:flex; align-items:center; justify-content:space-between; margin:16px 0 8px; font-size:13.5px; font-weight:700; color:var(--muted); }
  .summary-row { display:flex; justify-content:space-between; gap:12px; padding:7px 0; border-bottom:1px solid var(--bd); font-size:13.5px; }
  .summary-row span:first-child { color:var(--muted); }
  .mono { font-family:Menlo,ui-monospace,monospace; }
  .pill { display:inline-block; padding:2px 7px; border-radius:999px; font-size:11.5px; font-weight:600; }
  .pill.ok { color:#15803d; background:rgba(21,128,61,.14); }
  .pill.warn { color:#b45309; background:rgba(180,83,9,.14); }
  .pill.error { color:#b91c1c; background:rgba(185,28,28,.14); }
  .items { display:flex; flex-direction:column; gap:10px; margin-top:6px; }
  .item { background:var(--sub); border:1px solid var(--bd); border-radius:12px; padding:12px; }
  .item-top { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:6px; }
  .name { font-size:15px; font-weight:700; }
  .pills { display:flex; gap:6px; flex-wrap:wrap; }
  .meta { display:flex; justify-content:space-between; gap:10px; font-size:12.5px; padding:3px 0; }
  .meta span:first-child { color:var(--muted); }
  .item-actions { display:flex; gap:8px; margin-top:8px; }
  a.mini { font-size:12px; text-decoration:none; padding:4px 10px; border-radius:8px; border:1px solid var(--bd); color:var(--fg); }
  a.mini.pri { background:var(--accent); color:#fff; border-color:transparent; }
  .actions { display:flex; gap:10px; flex-wrap:wrap; margin-top:16px; }
  a.btn { flex:1; min-width:110px; text-align:center; padding:10px 12px; border-radius:10px; text-decoration:none; font-size:14px; font-weight:600; background:var(--accent); color:#fff; }
  a.btn.sec { background:transparent; color:var(--fg); border:1px solid var(--bd); }
</style>
</head>
<body>
<div class="wrap">
  <div class="card">
    <div class="head">
      <h1>${escapeHtml(snap.title)}</h1>
      <span class="pill ${escapeHtml(headerBadgeTone)}">${escapeHtml(headerBadgeLabel)}</span>
    </div>
    ${checkinSummaryRow}
    ${utilitySummaryRow}
    ${marketSummaryRow}
    <div class="summary-row"><span>同步状态</span><span>${escapeHtml(syncText)}</span></div>
    <div class="summary-row"><span>页面刷新</span><span class="mono">${escapeHtml(snap.updatedDateTimeSeconds || '--')}</span></div>
    ${checkinSection}
    ${utilitySection}
    ${marketSection}
    ${emptySection}
    <div class="actions">
      <a class="btn" href="${VIRTUAL_REFRESH_URL}">刷新云端缓存</a>
      <a class="btn sec" href="${VIRTUAL_STATUS_URL}">刷新状态</a>
      <a class="btn sec" href="${VIRTUAL_STATUS_URL}?format=json">JSON</a>
    </div>
  </div>
</div>
</body>
</html>`;
}

export async function handleHttpStatus(ctx = {}, nowMs = Date.now()) {
  const url = String(ctx?.request?.url || '');
  const forceRefresh = /\/refresh(?:[/?#]|$)|[?&]force=(?:1|true)(?:&|$)/i.test(url);
  const snap = await loadHubSnapshot(ctx, nowMs, { forceRefresh });
  if (wantsJsonResponse(ctx)) {
    return sendSyntheticResponse(ctx, {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      body: JSON.stringify(snap),
    });
  }
  return sendSyntheticResponse(ctx, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    body: renderHubHtmlPage(snap),
  });
}

export default async function (ctx = {}) {
  if (ctx?.env?.MODE === 'http-status') {
    return handleHttpStatus(ctx);
  }
  return buildHubWidget(ctx);
}
