/**
 * 订阅流量监控 (Sub Traffic) Egern 小组件
 * 参考思路与原始脚本来源: https://github.com/Harley0214/Egern-widgest-SUBTraffic-monitor
 *
 * - 免 MITM、无需 Cron，仅通过模块环境变量填写订阅 URL（支持最多 3 条订阅）
 * - 解析响应头 subscription-userinfo（upload / download / total / expire），精准区分失效、缺头与网络异常
 * - 单键 KV 存储（sub_traffic.state），仅保存 urlHash（绝不落盘原始订阅 URL/Token），支持今日已用与 24h 用量柱状图
 * - 全 7 档零 flex 布局，内联 base64 SVG 柱状图与进度条，遵循 egern-widget-kit 真机防崩与锁屏单色规范
 */

const STATE_KEY = 'sub_traffic.state';
const STATE_SCHEMA_VERSION = 1;
const MAX_STATE_ENTRIES = 6;

const DEFAULT_REFRESH_MINUTES = 15;
const MIN_REFRESH_MINUTES = 5;
const MAX_REFRESH_MINUTES = 1440;
const HTTP_TIMEOUT_MS = 6000;
const MAX_ACCOUNTS = 3;
const UTC8_OFFSET_MS = 8 * 60 * 60 * 1000;

const DEFAULT_ACCENTS = ['#46D66B', '#7A84E8', '#58A6FF'];
const DEFAULT_SYMBOLS = [
  'sf-symbol:server.rack',
  'sf-symbol:point.3.connected.trianglepath.dotted',
  'sf-symbol:network',
];

const UA_CANDIDATES = [
  { 'User-Agent': 'Quantumult%20X/1.5.2' },
  { 'User-Agent': 'clash-verge-rev/2.3.1', Accept: 'application/x-yaml,text/plain,*/*' },
  { 'User-Agent': 'mihomo/1.19.3', Accept: 'application/x-yaml,text/plain,*/*' },
];

const PALETTE = {
  text: '#F3F6FB',
  dim: '#8C95A8',
  muted: '#6E778B',
  divider: '#2C34438A',
  track: '#2B3440C2',
  barIdle: '#3B445661',
  warning: '#FF6B6B',
  stale: '#FBBF24',
  bgColors: ['#090D15', '#0D121D', '#111725'],
  bgStops: [0, 0.55, 1],
};

function envValue(env, keys) {
  if (!env || typeof env !== 'object') return '';
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(env, key)) {
      const val = env[key];
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        return String(val).trim();
      }
    }
  }
  return '';
}

function clampInt(value, min, max, fallback) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function parseResetDay(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  const day = Number.parseInt(raw, 10);
  return Number.isInteger(day) && day >= 1 && day <= 31 ? day : null;
}

function normalizeAccent(value, fallback) {
  const raw = String(value ?? '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
    return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`.toUpperCase();
  }
  return fallback;
}

function isHttpUrl(url) {
  return typeof url === 'string' && /^https?:\/\/\S+$/i.test(url.trim());
}

/**
 * 生成短哈希（FNV-1a 32 位），用于在本地存储中隔离不同订阅链接而不落盘原始 URL/Token。
 */
export function hashUrl(url) {
  const str = String(url ?? '');
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * 脱敏错误信息，避免在日志或小组件中暴露订阅链接、查询参数或 Token。
 */
export function sanitizeError(error) {
  let msg = String(error && error.message ? error.message : (error ?? '请求失败'));
  msg = msg.replace(/https?:\/\/[^\s"'<>]+/gi, '[URL]');
  msg = msg.replace(/(token|key|secret|auth|password|pass|pwd|sign)=[^&\s]+/gi, '$1=[REDACTED]');
  msg = msg.replace(/\s+/g, ' ').trim();
  if (msg.length > 48) msg = `${msg.slice(0, 48)}...`;
  return msg || '请求失败';
}

function findAccountBySelector(list, token) {
  const raw = String(token ?? '').trim();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) {
    const n = Number(raw);
    const bySlot = list.find((item) => item.slot === n);
    if (bySlot) return bySlot;
    if (n >= 0 && n < list.length) return list[n];
  }
  return list.find((item) => item.name === raw) || null;
}

/**
 * 解析模块环境变量（优先使用 SUB_*，兼容原脚本 url1/URL1/SUB1_URL 等别名）。
 */
export function parseConfig(env = {}) {
  const safeEnv = env && typeof env === 'object' ? env : {};
  const accounts = [];

  for (let i = 1; i <= MAX_ACCOUNTS; i += 1) {
    const url = envValue(safeEnv, [`SUB_URL_${i}`, `url${i}`, `URL${i}`, `SUB${i}_URL`]);
    if (!url) continue;
    const validUrl = isHttpUrl(url);
    accounts.push({
      slot: i,
      slotKey: `slot${i}`,
      name: envValue(safeEnv, [`SUB_NAME_${i}`, `name${i}`, `NAME${i}`]) || `订阅 ${i}`,
      url: validUrl ? url : '',
      urlHash: validUrl ? hashUrl(url) : '',
      invalidUrl: !validUrl,
      protocol: envValue(safeEnv, [`SUB_PROTOCOL_${i}`, `protocol${i}`, `PROTOCOL${i}`]) || 'Mixed',
      resetDay: parseResetDay(envValue(safeEnv, [`SUB_RESET_${i}`, `reset${i}`, `RESET${i}`])),
      accent: normalizeAccent(
        envValue(safeEnv, [`SUB_ACCENT_${i}`, `accent${i}`, `ACCENT${i}`]),
        DEFAULT_ACCENTS[i - 1] || DEFAULT_ACCENTS[0],
      ),
      symbol: DEFAULT_SYMBOLS[i - 1] || DEFAULT_SYMBOLS[2],
    });
  }

  const showRaw = envValue(safeEnv, ['SUB_SHOW', 'show', 'SHOW']);
  let visibleAccounts = accounts;
  if (showRaw) {
    const picked = [];
    const seen = new Set();
    for (const part of showRaw.split(/[,，]/)) {
      const found = findAccountBySelector(accounts, part);
      if (found && !seen.has(found.slot)) {
        seen.add(found.slot);
        picked.push(found);
      }
    }
    if (picked.length > 0) {
      visibleAccounts = picked.slice(0, MAX_ACCOUNTS);
    }
  }

  const refreshMinutes = clampInt(
    envValue(safeEnv, ['SUB_REFRESH_MINUTES', 'refreshMinutes', 'REFRESH_MINUTES', 'refresh']),
    MIN_REFRESH_MINUTES,
    MAX_REFRESH_MINUTES,
    DEFAULT_REFRESH_MINUTES,
  );

  const widgetTitle = envValue(safeEnv, ['SUB_WIDGET_TITLE', 'WIDGET_TITLE']) || '流量监控';
  const policy = envValue(safeEnv, ['SUB_POLICY', 'POLICY']);

  return {
    accounts: visibleAccounts,
    refreshMinutes,
    widgetTitle,
    policy,
  };
}

function limitForFamily(family) {
  if (family === 'systemSmall' || family.startsWith('accessory')) return 1;
  if (family === 'systemMedium') return 2;
  return 3;
}

function normalizeFamily(rawFamily) {
  const value = String(rawFamily || 'systemMedium').trim();
  const allowed = new Set([
    'systemSmall',
    'systemMedium',
    'systemLarge',
    'systemExtraLarge',
    'accessoryInline',
    'accessoryCircular',
    'accessoryRectangular',
  ]);
  return allowed.has(value) ? value : 'systemMedium';
}

function getUtc8Parts(ms) {
  const shifted = new Date(ms + UTC8_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function utc8DateKey(ms) {
  const { year, month, day } = getUtc8Parts(ms);
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function utc8HourKey(ms) {
  const { year, month, day, hour } = getUtc8Parts(ms);
  return `${year}-${pad2(month)}-${pad2(day)}-${pad2(hour)}`;
}

function lastHourKeys(nowMs, count = 24) {
  const shifted = new Date(nowMs + UTC8_OFFSET_MS);
  shifted.setUTCMinutes(0, 0, 0);
  const baseMs = shifted.getTime() - UTC8_OFFSET_MS;
  const keys = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    keys.push(utc8HourKey(baseMs - i * 3600 * 1000));
  }
  return keys;
}

export function formatTimeText(ms) {
  if (!Number.isFinite(ms)) return '--:--';
  const { hour, minute } = getUtc8Parts(ms);
  return `${pad2(hour)}:${pad2(minute)}`;
}

export function formatExpireDate(expire) {
  const num = Number(expire);
  if (!Number.isFinite(num) || num <= 0) return '长期有效';
  const ms = num > 1e12 ? num : num * 1000;
  const { year, month, day } = getUtc8Parts(ms);
  return `${year}.${pad2(month)}.${pad2(day)}`;
}

/**
 * 计算距下次每月重置日的天数（UTC+8，0 表示今天重置）。
 */
export function calcDaysUntilReset(resetDay, nowMs = Date.now()) {
  if (!Number.isInteger(resetDay) || resetDay < 1 || resetDay > 31) return null;
  const { year, month, day } = getUtc8Parts(nowMs);
  const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const thisMonthTarget = Math.min(resetDay, daysInMonth(year, month));
  if (day <= thisMonthTarget) {
    return thisMonthTarget - day;
  }
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextTarget = Math.min(resetDay, daysInMonth(nextYear, nextMonth));
  const todayUtc = Date.UTC(year, month - 1, day);
  const nextUtc = Date.UTC(nextYear, nextMonth - 1, nextTarget);
  return Math.max(0, Math.round((nextUtc - todayUtc) / (24 * 3600 * 1000)));
}

export function formatBytes(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return '0B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let n = value;
  let index = 0;
  while (n >= 1024 && index < units.length - 1) {
    n /= 1024;
    index += 1;
  }
  const digits = n >= 100 || index === 0 ? 0 : (n >= 10 ? 1 : 2);
  return `${n.toFixed(digits)}${units[index]}`;
}

export function calcRatio(a, b) {
  const num = Number(a);
  const den = Number(b);
  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) return 0;
  return Math.min(Math.max(num / den, 0), 1);
}

export function formatPercent(a, b) {
  return `${Math.round(calcRatio(a, b) * 100)}%`;
}

/**
 * 严格解析 subscription-userinfo 响应头。
 * 要求 total 为有限正数；拒绝负值与 NaN。
 */
export function parseSubscriptionHeader(header) {
  if (!header) return null;
  const pairs = String(header).match(/[a-zA-Z_]+=\s*[\d.eE+-]+/g) || [];
  if (!pairs.length) return null;
  const raw = {};
  for (const pair of pairs) {
    const eq = pair.indexOf('=');
    const key = pair.slice(0, eq).trim().toLowerCase();
    const val = Number(pair.slice(eq + 1).trim());
    if (Number.isFinite(val)) {
      raw[key] = val;
    }
  }
  if (!Number.isFinite(raw.total) || raw.total <= 0) return null;
  const upload = Number.isFinite(raw.upload) && raw.upload >= 0 ? raw.upload : 0;
  const download = Number.isFinite(raw.download) && raw.download >= 0 ? raw.download : 0;
  const expire = Number.isFinite(raw.expire) && raw.expire > 0 ? raw.expire : 0;
  return {
    upload,
    download,
    total: raw.total,
    expire,
  };
}

function headerValue(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') {
    return headers.get(name) || headers.get(name.toLowerCase()) || headers.get(name.toUpperCase()) || '';
  }
  const target = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === target) {
      const v = headers[key];
      return Array.isArray(v) ? String(v[0] || '') : String(v || '');
    }
  }
  return '';
}

function withParam(url, key, value) {
  return `${url}${url.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(value)}`;
}

export function buildUrlVariants(url) {
  const seen = new Set();
  const variants = [];
  const add = (item) => {
    if (item && !seen.has(item)) {
      seen.add(item);
      variants.push(item);
    }
  };
  add(url);
  add(withParam(url, 'flag', 'clash'));
  add(withParam(url, 'flag', 'meta'));
  add(withParam(url, 'target', 'clash'));
  return variants;
}

function withTimeout(promise, timeoutMs, label) {
  let timerId;
  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      const err = new Error(`${label} 请求超时`);
      err.timeout = true;
      reject(err);
    }, timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timerId);
  });
}

async function httpRequest(ctx, method, url, headers, policy) {
  if (!ctx?.http) throw new Error('缺少 ctx.http 运行环境');
  const fn = ctx.http[method] || ctx.http.get;
  if (typeof fn !== 'function') throw new Error(`缺少 ctx.http.${method}`);
  const opts = { headers, timeout: HTTP_TIMEOUT_MS };
  if (policy) opts.policy = policy;
  return withTimeout(fn.call(ctx.http, url, opts), HTTP_TIMEOUT_MS, '订阅请求');
}

export async function fetchSubscriptionInfo(ctx, url, policy = '') {
  const variants = buildUrlVariants(url);
  let lastError = null;
  let sawInvalidStatus = 0;

  for (const method of ['head', 'get']) {
    for (const target of variants) {
      for (const headers of UA_CANDIDATES) {
        try {
          const resp = await httpRequest(ctx, method, target, headers, policy);
          const status = Number(resp?.status);
          if (status === 401 || status === 403 || status === 404 || status === 410) {
            sawInvalidStatus = status;
            continue;
          }
          if (Number.isFinite(status) && (status < 200 || status >= 300)) {
            lastError = new Error(`HTTP ${status}`);
            continue;
          }
          const raw = headerValue(resp?.headers, 'subscription-userinfo');
          const info = parseSubscriptionHeader(raw);
          if (info && info.total > 0) return info;
          lastError = new Error('缺少流量响应头');
        } catch (err) {
          lastError = err;
        }
      }
      // HEAD 明确返回 401/403/410 时无需再用不同参数重试 GET 浪费时间
      if (method === 'head' && (sawInvalidStatus === 401 || sawInvalidStatus === 403 || sawInvalidStatus === 410)) {
        const err = new Error(`订阅失效 (HTTP ${sawInvalidStatus})`);
        err.code = 'sub_invalid';
        throw err;
      }
    }
  }

  if (sawInvalidStatus && !lastError) {
    const err = new Error(`订阅失效 (HTTP ${sawInvalidStatus})`);
    err.code = 'sub_invalid';
    throw err;
  }
  if (sawInvalidStatus === 404 && (!lastError || lastError.message === '缺少流量响应头')) {
    const err = new Error('订阅失效 (HTTP 404)');
    err.code = 'sub_invalid';
    throw err;
  }
  if (lastError) {
    const err = new Error(sanitizeError(lastError));
    if (lastError.message === '缺少流量响应头') err.code = 'missing_header';
    throw err;
  }
  const err = new Error('缺少流量响应头');
  err.code = 'missing_header';
  throw err;
}

async function readStateMap(ctx) {
  if (!ctx?.storage) return {};
  try {
    let raw = null;
    if (typeof ctx.storage.getJSON === 'function') {
      raw = await Promise.resolve(ctx.storage.getJSON(STATE_KEY));
    } else if (typeof ctx.storage.get === 'function') {
      const text = await Promise.resolve(ctx.storage.get(STATE_KEY));
      raw = text ? JSON.parse(String(text)) : null;
    }
    if (raw && typeof raw === 'object' && raw.v === STATE_SCHEMA_VERSION && raw.m && typeof raw.m === 'object') {
      return { ...raw.m };
    }
  } catch {
    // ignore corrupt storage
  }
  return {};
}

async function writeStateMap(ctx, map) {
  if (!ctx?.storage) return;
  try {
    const entries = Object.entries(map || {})
      .filter(([, v]) => v && typeof v === 'object')
      .sort((a, b) => Number(b[1].updatedAt || 0) - Number(a[1].updatedAt || 0))
      .slice(0, MAX_STATE_ENTRIES);
    const pruned = {};
    for (const [k, v] of entries) pruned[k] = v;
    const payload = { v: STATE_SCHEMA_VERSION, m: pruned };
    if (typeof ctx.storage.setJSON === 'function') {
      await Promise.resolve(ctx.storage.setJSON(STATE_KEY, payload));
    } else if (typeof ctx.storage.set === 'function') {
      await Promise.resolve(ctx.storage.set(STATE_KEY, JSON.stringify(payload)));
    }
  } catch {
    // ignore storage write failures
  }
}

function computeNextHistory(prevSlotState, used, nowMs) {
  const today = utc8DateKey(nowMs);
  const hour = utc8HourKey(nowMs);

  const prevDaily = prevSlotState?.daily;
  const daily = (!prevDaily || prevDaily.date !== today || Number(prevDaily.baselineUsed || 0) > used)
    ? { date: today, baselineUsed: used, lastUsed: used, updatedAt: nowMs }
    : { ...prevDaily, lastUsed: used, updatedAt: nowMs };
  const todayUsed = Math.max(used - Number(daily.baselineUsed || 0), 0);

  let hours = Array.isArray(prevSlotState?.hourly?.hours)
    ? prevSlotState.hourly.hours.filter((it) => it && it.key)
    : [];
  const last = hours[hours.length - 1];
  if (last && Number(last.lastUsed || 0) > used) {
    hours = [];
  }

  let current = hours.find((it) => it.key === hour);
  if (!current) {
    const prev = hours[hours.length - 1];
    const startUsed = prev ? Number(prev.lastUsed || used) : used;
    current = {
      key: hour,
      startUsed,
      lastUsed: used,
      delta: Math.max(used - startUsed, 0),
    };
    hours = [...hours, current];
  } else {
    current = {
      ...current,
      lastUsed: used,
      delta: Math.max(used - Number(current.startUsed || used), 0),
    };
    hours = hours.map((it) => (it.key === hour ? current : it));
  }

  hours = hours.slice(-48);
  const byHour = {};
  for (const item of hours) byHour[item.key] = Number(item.delta || 0);

  return {
    daily,
    hourly: { hours, updatedAt: nowMs },
    todayUsed,
    hourlyUsage: lastHourKeys(nowMs, 24).map((k) => byHour[k] || 0),
  };
}

/**
 * 读取单条订阅流量，维护本地今日/24 小时统计与同 urlHash 缓存回退。
 */
export async function loadAccountTraffic(ctx, account, options = {}) {
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const policy = options.policy || '';
  const base = {
    slot: account.slot,
    slotKey: account.slotKey,
    name: account.name,
    protocol: account.protocol,
    resetDay: account.resetDay,
    resetInDays: calcDaysUntilReset(account.resetDay, nowMs),
    accent: account.accent,
    symbol: account.symbol,
    upload: 0,
    download: 0,
    used: 0,
    total: 0,
    remain: 0,
    todayUsed: 0,
    hourlyUsage: new Array(24).fill(0),
    expire: 0,
    isExpired: false,
    ok: false,
    cached: false,
    errorCode: '',
    error: '',
    fetchedAt: nowMs,
  };

  if (account.invalidUrl || !account.url) {
    return {
      ...base,
      errorCode: 'invalid_url',
      error: '订阅链接格式无效',
    };
  }

  const stateMap = await readStateMap(ctx);
  const prevState = stateMap[account.slotKey] && stateMap[account.slotKey].urlHash === account.urlHash
    ? stateMap[account.slotKey]
    : null;

  try {
    const info = await fetchSubscriptionInfo(ctx, account.url, policy);
    const upload = info.upload;
    const download = info.download;
    const total = info.total;
    const used = upload + download;
    const remain = Math.max(total - used, 0);
    const expire = info.expire || 0;
    const expireMs = expire > 0 ? (expire > 1e12 ? expire : expire * 1000) : 0;
    const isExpired = expireMs > 0 && expireMs < nowMs;
    const history = computeNextHistory(prevState, used, nowMs);

    const data = {
      ...base,
      upload,
      download,
      used,
      total,
      remain,
      todayUsed: history.todayUsed,
      hourlyUsage: history.hourlyUsage,
      expire,
      isExpired,
      ok: total > 0,
      cached: false,
      errorCode: isExpired ? 'expired' : '',
      error: isExpired ? '订阅已过期' : '',
      fetchedAt: nowMs,
    };

    // 仅保存脱敏字段与 urlHash，绝不落盘原始订阅链接
    stateMap[account.slotKey] = {
      urlHash: account.urlHash,
      daily: history.daily,
      hourly: history.hourly,
      cache: {
        upload: data.upload,
        download: data.download,
        used: data.used,
        total: data.total,
        remain: data.remain,
        todayUsed: data.todayUsed,
        hourlyUsage: data.hourlyUsage,
        expire: data.expire,
        isExpired: data.isExpired,
        ok: data.ok,
        fetchedAt: data.fetchedAt,
      },
      updatedAt: nowMs,
    };
    await writeStateMap(ctx, stateMap);
    return data;
  } catch (error) {
    const errCode = error?.code || 'fetch_error';
    const errMsg = sanitizeError(error);
    // 明确订阅失效（401/403/404/410）时仍标明失效；瞬时异常可回退同 urlHash 缓存并标 cached
    if (prevState?.cache && errCode !== 'sub_invalid') {
      const c = prevState.cache;
      const expireMs = c.expire > 0 ? (c.expire > 1e12 ? c.expire : c.expire * 1000) : 0;
      const isExpired = expireMs > 0 && expireMs < nowMs;
      return {
        ...base,
        upload: Number(c.upload || 0),
        download: Number(c.download || 0),
        used: Number(c.used || 0),
        total: Number(c.total || 0),
        remain: Number(c.remain || 0),
        todayUsed: Number(c.todayUsed || 0),
        hourlyUsage: Array.isArray(c.hourlyUsage) ? c.hourlyUsage.slice(-24) : new Array(24).fill(0),
        expire: Number(c.expire || 0),
        isExpired,
        ok: Boolean(c.ok),
        cached: true,
        errorCode: errCode,
        error: errMsg,
        fetchedAt: Number(c.fetchedAt || nowMs),
      };
    }

    return {
      ...base,
      errorCode: errCode,
      error: errMsg,
    };
  }
}

function stringToBase64(str) {
  if (typeof Buffer !== 'undefined') return Buffer.from(str, 'utf8').toString('base64');
  const encoded = encodeURIComponent(str).replace(
    /%([0-9A-F]{2})/g,
    (_, hex) => String.fromCharCode(parseInt(hex, 16)),
  );
  return btoa(encoded);
}

function normalizeBars(values, count = 24) {
  const arr = Array.isArray(values) ? values.slice(-count).map((v) => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0)) : [];
  while (arr.length < count) arr.unshift(0);
  return arr;
}

/**
 * 构建 24 小时流量柱状图（base64 SVG，零 flex，不含 <pattern>/<mask>）。
 */
export function buildHourlyBarsSvg(values, accent = '#46D66B', width = 304, height = 14) {
  const count = 24;
  const bars = normalizeBars(values, count);
  const max = Math.max(...bars, 1);
  const gap = 3;
  const barW = Math.max(2, (width - gap * (count - 1)) / count);
  const rects = bars.map((val, i) => {
    const active = val > 0;
    const h = active ? Math.max(4, Math.round(4 + (val / max) * (height - 4))) : 3;
    const x = i * (barW + gap);
    const y = height - h;
    const fill = active ? accent : '#3B4456';
    const opacity = active ? '1' : '0.45';
    return `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${barW.toFixed(2)}" height="${h.toFixed(2)}" rx="1.5" fill="${fill}" fill-opacity="${opacity}"/>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${rects}</svg>`;
  return `data:image/svg+xml;base64,${stringToBase64(svg)}`;
}

/**
 * 构建剩余流量进度条（base64 SVG，零 flex，不含 <pattern>/<mask>）。
 */
export function buildProgressBarSvg(remainRatio, accent = '#46D66B', width = 304, height = 5) {
  const clamped = Math.min(Math.max(Number(remainRatio || 0), 0), 1);
  const r = height / 2;
  const fillW = clamped > 0 ? Math.max(height, width * clamped) : 0;
  const fillRect = fillW > 0
    ? `<rect x="0" y="0" width="${Math.min(width, fillW).toFixed(2)}" height="${height}" rx="${r.toFixed(2)}" fill="${accent}"/>`
    : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect x="0" y="0" width="${width}" height="${height}" rx="${r.toFixed(2)}" fill="#2B3440" fill-opacity="0.78"/>${fillRect}</svg>`;
  return `data:image/svg+xml;base64,${stringToBase64(svg)}`;
}

function mkText(text, size, weight, color, opts = {}) {
  const { family, ...rest } = opts;
  const font = { size, weight };
  if (family) font.family = family;
  return {
    type: 'text',
    text: String(text ?? ''),
    font,
    textColor: color,
    ...rest,
  };
}

function mkRow(children, gap = 4, opts = {}) {
  return {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    gap,
    children,
    ...opts,
  };
}

function mkCol(children, gap = 4, opts = {}) {
  return {
    type: 'stack',
    direction: 'column',
    gap,
    children,
    ...opts,
  };
}

function mkIcon(src, color, size = 14) {
  return {
    type: 'image',
    src,
    color,
    width: size,
    height: size,
  };
}

function mkDivider() {
  return {
    type: 'stack',
    direction: 'row',
    height: 1,
    backgroundColor: PALETTE.divider,
    children: [],
  };
}

function newestTimestamp(results, fallbackMs) {
  const list = Array.isArray(results) ? results.filter(Boolean) : [];
  if (!list.length) return fallbackMs;
  return list.reduce((max, item) => Math.max(max, Number(item.fetchedAt || 0)), 0) || fallbackMs;
}

function buildStatusLabel(data, compact = false) {
  if (data.cached) return compact ? '缓存' : `缓存 · ${data.error || '网络异常'}`;
  if (data.errorCode === 'expired') return '已过期';
  if (!data.ok && data.error) return data.error;
  if (data.expire > 0) {
    const expStr = formatExpireDate(data.expire);
    if (data.resetInDays !== null) {
      return compact ? `${expStr} · ${data.resetInDays}天重置` : `到期 ${expStr} · ${data.resetInDays}天后重置`;
    }
    return compact ? `到期 ${expStr}` : `到期 ${expStr}`;
  }
  if (data.resetInDays !== null) {
    return `${data.resetInDays}天后重置`;
  }
  return '正常';
}

function renderHeader(results, config, nowMs, opts = {}) {
  const compact = Boolean(opts.compact);
  const accent = (results[0] && results[0].accent) || DEFAULT_ACCENTS[1];
  return mkRow([
    mkIcon('sf-symbol:waveform.path.ecg', accent, compact ? 13 : 15),
    mkText(config.widgetTitle || '流量监控', compact ? 13 : 15, 'semibold', PALETTE.text, {
      maxLines: 1,
      minScale: 0.85,
    }),
    { type: 'spacer' },
    mkText(formatTimeText(newestTimestamp(results, nowMs)), compact ? 10 : 11, 'medium', PALETTE.dim, {
      family: 'Menlo',
      maxLines: 1,
    }),
  ], compact ? 6 : 8);
}

function sectionProfile(family, count) {
  if (family === 'systemSmall') {
    return {
      icon: 14,
      nameSize: 13,
      percentSize: 13,
      valueSize: 10,
      metaSize: 9,
      chartWidth: 126,
      meterHeight: 16,
      progressHeight: 5,
      gap: 4,
    };
  }
  if (family === 'systemMedium') {
    return {
      icon: 14,
      nameSize: 13,
      percentSize: 13,
      valueSize: 10,
      metaSize: 9,
      chartWidth: 304,
      meterHeight: 10,
      progressHeight: 4,
      gap: 2,
    };
  }
  if (family === 'systemExtraLarge') {
    return {
      icon: 18,
      nameSize: 17,
      percentSize: 17,
      valueSize: 13,
      metaSize: 12,
      chartWidth: 640,
      meterHeight: 22,
      progressHeight: 6,
      gap: 6,
    };
  }
  const dense = count >= 3;
  return {
    icon: dense ? 16 : 18,
    nameSize: dense ? 15 : 17,
    percentSize: dense ? 15 : 17,
    valueSize: dense ? 11 : 12,
    metaSize: dense ? 10 : 11,
    chartWidth: 300,
    meterHeight: dense ? 14 : 18,
    progressHeight: 5,
    gap: dense ? 4 : 6,
  };
}

function renderTrafficSection(data, family, count) {
  const p = sectionProfile(family, count);
  const small = family === 'systemSmall';
  const compact = family === 'systemMedium';
  const isHealthy = data.ok && !data.isExpired;
  const accent = !isHealthy ? PALETTE.warning : (data.cached ? PALETTE.stale : (data.accent || DEFAULT_ACCENTS[0]));
  const rightValue = !data.ok && !data.total
    ? (data.error || '暂无数据')
    : (small ? formatBytes(data.total) : `${formatBytes(data.used)} / ${formatBytes(data.total)}`);
  const statusStr = buildStatusLabel(data, small || compact);
  const metaRight = small
    ? (data.cached ? '缓存' : (data.isExpired ? '已过期' : data.protocol))
    : `${data.protocol} · ${statusStr}`;
  const remainRatio = calcRatio(data.remain, data.total);

  return mkCol([
    mkRow([
      mkIcon(data.symbol || 'sf-symbol:network', accent, p.icon),
      mkText(data.name || '订阅', p.nameSize, 'semibold', PALETTE.text, { maxLines: 1, minScale: 0.78 }),
      mkText(data.total > 0 ? formatPercent(data.used, data.total) : '--', p.percentSize, 'bold', accent, {
        family: 'Menlo',
        maxLines: 1,
      }),
      { type: 'spacer' },
      mkText(rightValue, p.valueSize, 'medium', data.ok ? PALETTE.dim : PALETTE.warning, {
        family: 'Menlo',
        maxLines: 1,
        minScale: 0.72,
      }),
    ], 6),
    {
      type: 'image',
      src: buildHourlyBarsSvg(data.hourlyUsage, accent, p.chartWidth, p.meterHeight),
      width: p.chartWidth,
      height: p.meterHeight,
      resizeMode: 'contain',
    },
    {
      type: 'image',
      src: buildProgressBarSvg(remainRatio, accent, p.chartWidth, p.progressHeight),
      width: p.chartWidth,
      height: p.progressHeight,
      resizeMode: 'contain',
    },
    mkRow([
      mkText(
        data.total > 0 ? (small ? `余 ${formatBytes(data.remain)}` : `今日 ${formatBytes(data.todayUsed)} · 余 ${formatBytes(data.remain)}`) : '今日 --',
        p.metaSize,
        'medium',
        accent,
        { family: 'Menlo', maxLines: 1, minScale: 0.78 },
      ),
      { type: 'spacer' },
      mkText(metaRight, p.metaSize, 'medium', isHealthy ? PALETTE.dim : accent, {
        family: 'Menlo',
        maxLines: 1,
        minScale: 0.72,
      }),
    ], 6),
  ], p.gap);
}

function renderFooter(results, compact = false) {
  const sum = results.reduce((acc, item) => ({
    used: acc.used + (Number.isFinite(item.used) ? item.used : 0),
    total: acc.total + (Number.isFinite(item.total) ? item.total : 0),
  }), { used: 0, total: 0 });
  return mkRow([
    mkText(`${results.length} 条订阅`, compact ? 9 : 11, 'semibold', PALETTE.dim, { maxLines: 1 }),
    { type: 'spacer' },
    mkText(`合计 ${formatBytes(sum.used)} / ${formatBytes(sum.total)}`, compact ? 9 : 11, 'medium', PALETTE.dim, {
      family: 'Menlo',
      maxLines: 1,
      minScale: 0.75,
    }),
  ], 6);
}

function renderEmptyWidget(family, config, refreshAfter, nowMs) {
  if (family === 'accessoryInline') {
    return {
      type: 'widget',
      refreshAfter,
      children: [mkText('请配置 SUB_URL_1', 12, 'medium', PALETTE.text, { maxLines: 1 })],
    };
  }
  if (family === 'accessoryCircular') {
    return {
      type: 'widget',
      refreshAfter,
      children: [
        mkCol([
          mkIcon('sf-symbol:waveform.path.ecg', PALETTE.text, 12),
          mkText('--', 11, 'bold', PALETTE.text, { maxLines: 1 }),
          mkText('待配置', 8, 'medium', PALETTE.text, { opacity: 0.72, maxLines: 1 }),
        ], 0, { alignItems: 'center' }),
      ],
    };
  }
  if (family === 'accessoryRectangular') {
    return {
      type: 'widget',
      refreshAfter,
      children: [
        mkCol([
          mkText(config.widgetTitle || '流量监控', 11, 'bold', PALETTE.text, { maxLines: 1 }),
          mkText('请在模块变量填写 SUB_URL_1', 10, 'medium', PALETTE.text, { opacity: 0.72, maxLines: 2 }),
        ], 2, { alignItems: 'start' }),
      ],
    };
  }
  return {
    type: 'widget',
    padding: 16,
    gap: 10,
    backgroundGradient: {
      type: 'linear',
      colors: PALETTE.bgColors,
      stops: PALETTE.bgStops,
      startPoint: { x: 0, y: 0 },
      endPoint: { x: 1, y: 1 },
    },
    refreshAfter,
    children: [
      renderHeader([], config, nowMs, { compact: family === 'systemMedium' || family === 'systemSmall' }),
      mkDivider(),
      { type: 'spacer' },
      mkText('请在模块变量中填写 SUB_URL_1', 12, 'semibold', PALETTE.warning, { textAlign: 'center', maxLines: 2 }),
      mkText('支持最多 3 条订阅，无需修改源码', 10, 'medium', PALETTE.dim, { textAlign: 'center', maxLines: 1 }),
      { type: 'spacer' },
    ],
  };
}

function renderAccessoryInline(results, refreshAfter) {
  const item = results[0];
  const text = !item || (!item.ok && !item.total)
    ? `${item?.name || '订阅'} ${item?.error || '无数据'}`
    : `${item.cached ? '[缓]' : ''}${item.name} ${formatPercent(item.used, item.total)} ${formatBytes(item.used)}/${formatBytes(item.total)}`;
  return {
    type: 'widget',
    refreshAfter,
    children: [mkText(text, 12, 'medium', PALETTE.text, { family: 'Menlo', maxLines: 1, minScale: 0.75 })],
  };
}

function renderAccessoryCircular(results, refreshAfter) {
  const item = results[0];
  const pct = item && item.total > 0 ? formatPercent(item.used, item.total) : '--';
  return {
    type: 'widget',
    refreshAfter,
    children: [
      mkCol([
        mkText(pct, 14, 'bold', PALETTE.text, { family: 'Menlo', maxLines: 1, minScale: 0.75 }),
        mkText(item?.name || '流量', 9, 'medium', PALETTE.text, { opacity: 0.72, maxLines: 1, minScale: 0.8 }),
      ], 0, { alignItems: 'center' }),
    ],
  };
}

function renderAccessoryRectangular(results, refreshAfter) {
  const item = results[0];
  const row1 = mkRow([
    mkIcon(item?.symbol || 'sf-symbol:network', PALETTE.text, 11),
    mkText(item?.name || '流量监控', 11, 'bold', PALETTE.text, { maxLines: 1, minScale: 0.85 }),
    { type: 'spacer' },
    mkText(item?.total > 0 ? formatPercent(item.used, item.total) : '--', 10, 'semibold', PALETTE.text, { family: 'Menlo', maxLines: 1 }),
  ], 4);
  const row2Text = item && item.total > 0
    ? `${formatBytes(item.used)} / ${formatBytes(item.total)} (余 ${formatBytes(item.remain)})`
    : (item?.error || '暂无数据');
  const row3Text = item && item.total > 0
    ? `今日 ${formatBytes(item.todayUsed)} · ${item.cached ? '缓存' : (item.expire > 0 ? formatExpireDate(item.expire) : '长期有效')}`
    : '请检查订阅链接';

  return {
    type: 'widget',
    refreshAfter,
    children: [
      mkCol([
        row1,
        mkText(row2Text, 10, 'medium', PALETTE.text, { family: 'Menlo', opacity: 0.9, maxLines: 1, minScale: 0.75 }),
        mkText(row3Text, 10, 'medium', PALETTE.text, { family: 'Menlo', opacity: 0.72, maxLines: 1, minScale: 0.75 }),
      ], 2, { alignItems: 'start' }),
    ],
  };
}

/**
 * 渲染全 7 档订阅流量监控小组件（零 flex）。
 */
export function renderWidget(results, rawFamily = 'systemMedium', config = parseConfig(), nowMs = Date.now()) {
  const family = normalizeFamily(rawFamily);
  const refreshAfter = new Date(nowMs + (config.refreshMinutes || DEFAULT_REFRESH_MINUTES) * 60 * 1000).toISOString();
  const list = Array.isArray(results) ? results.slice(0, limitForFamily(family)) : [];

  if (!list.length) {
    return renderEmptyWidget(family, config, refreshAfter, nowMs);
  }
  if (family === 'accessoryInline') return renderAccessoryInline(list, refreshAfter);
  if (family === 'accessoryCircular') return renderAccessoryCircular(list, refreshAfter);
  if (family === 'accessoryRectangular') return renderAccessoryRectangular(list, refreshAfter);

  const backgroundGradient = {
    type: 'linear',
    colors: PALETTE.bgColors,
    stops: PALETTE.bgStops,
    startPoint: { x: 0, y: 0 },
    endPoint: { x: 1, y: 1 },
  };

  if (family === 'systemSmall') {
    return {
      type: 'widget',
      padding: [12, 12, 10, 12],
      gap: 6,
      backgroundGradient,
      refreshAfter,
      children: [
        renderHeader(list, config, nowMs, { compact: true }),
        mkDivider(),
        renderTrafficSection(list[0], family, 1),
        { type: 'spacer' },
        renderFooter(list, true),
      ],
    };
  }

  const compact = family === 'systemMedium';
  const sections = [];
  list.forEach((item, idx) => {
    sections.push(renderTrafficSection(item, family, list.length));
    if (idx < list.length - 1) {
      sections.push(mkDivider());
    }
  });

  const children = [
    renderHeader(list, config, nowMs, { compact }),
    mkDivider(),
    ...sections,
  ];
  if (family === 'systemLarge' || family === 'systemExtraLarge') {
    children.push({ type: 'spacer' });
    children.push(renderFooter(list, false));
  }

  return {
    type: 'widget',
    padding: compact ? [12, 14, 10, 14] : (family === 'systemExtraLarge' ? [18, 20, 16, 20] : [16, 16, 14, 16]),
    gap: compact ? 4 : (list.length >= 3 ? 8 : 10),
    backgroundGradient,
    refreshAfter,
    children,
  };
}

export default async function (ctx = {}) {
  const family = normalizeFamily(ctx.widgetFamily);
  const config = parseConfig(ctx.env || {});
  const nowMs = Number.isFinite(ctx._nowMs) ? ctx._nowMs : Date.now();
  const targets = config.accounts.slice(0, limitForFamily(family));
  if (!targets.length) {
    return renderWidget([], family, config, nowMs);
  }
  const results = await Promise.all(
    targets.map((account) => loadAccountTraffic(ctx, account, { nowMs, policy: config.policy })),
  );
  return renderWidget(results, family, config, nowMs);
}
