/**
 * 全国油价 (Gas Price) Egern 小组件
 * 参考思路与接口来源: https://raw.githubusercontent.com/jnlaoshu/MySelf/master/Egern/Widget/GasPrice.js
 *
 * - 零 MITM、免密钥，直连中石化油价接口（含历史走势）并在调价临近时参考汽油价格网预测
 * - 内置 2026 年发改委调价日历，支持 2027+ 自动从预测页提取日期或优雅回退「待更新」
 * - 单键 KV 缓存（gas_price.cache，最多保留 8 个地区）+ 离线回退 + Davflare 脱敏同步
 * - 全 7 档小组件零 flex 布局，遵循 egern-widget-kit 真机防崩与锁屏单色规范
 */

const BASE = 'https://cx.sinopecsales.com/yjkqiantai';
const QYJ_BASE = 'http://m.qiyoujiage.com';

const CACHE_KEY = 'gas_price.cache';
const CACHE_SCHEMA_VERSION = 1;
const MAX_CACHE_REGIONS = 8;

const SYNC_MODULE_ID = 'gas-price';
const DEFAULT_SYNC_URL = 'https://davflare.anixuan.org';
const SYNC_SCHEMA_VERSION = 1;
const SYNC_HTTP_TIMEOUT_MS = 8000;
const SYNC_STATUS_KEY = 'gas_price.sync_status';

const HTTP_TIMEOUT_MS = 12000;
const PREDICTION_TIMEOUT_MS = 8000;

const DEFAULT_PROVINCE = '51';
const DEFAULT_CITY = '成都';
const DEFAULT_REFRESH_MINUTES = 360;
const MIN_REFRESH_MINUTES = 15;
const MAX_REFRESH_MINUTES = 1440;
const FALLBACK_RETRY_MINUTES = 15;
const URGENT_WINDOW_MINUTES = 72 * 60;
const UTC8_OFFSET_MS = 8 * 60 * 60 * 1000;

export const PROVINCES = {
  '11': '北京', '12': '天津', '13': '河北', '14': '山西', '15': '内蒙古',
  '21': '辽宁', '22': '吉林', '23': '黑龙江',
  '31': '上海', '32': '江苏', '33': '浙江', '34': '安徽', '35': '福建', '36': '江西', '37': '山东',
  '41': '河南', '42': '湖北', '43': '湖南', '44': '广东', '45': '广西', '46': '海南',
  '50': '重庆', '51': '四川', '52': '贵州', '53': '云南', '54': '西藏',
  '61': '陕西', '62': '甘肃', '63': '青海', '64': '宁夏', '65': '新疆',
};

export const QYJ_SLUGS = {
  '11': 'beijing', '12': 'tianjin', '13': 'hebei', '14': 'shanxi', '15': 'neimenggu',
  '21': 'liaoning', '22': 'jilin', '23': 'heilongjiang',
  '31': 'shanghai', '32': 'jiangsu', '33': 'zhejiang', '34': 'anhui', '35': 'fujian', '36': 'jiangxi', '37': 'shandong',
  '41': 'henan', '42': 'hubei', '43': 'hunan', '44': 'guangdong', '45': 'guangxi', '46': 'hainan',
  '50': 'chongqing', '51': 'sichuan', '52': 'guizhou', '53': 'yunnan', '54': 'xizang',
  '61': 'shanxi-3', '62': 'gansu', '63': 'qinghai', '64': 'ningxia', '65': 'xinjiang',
};

const NAMES = [
  ['GAS_92', '92#'], ['GAS_95', '95#'], ['GAS_98', '98#'],
  ['E92', 'E92#'], ['E95', 'E95#'],
  ['AIPAO95', '爱跑95#'], ['AIPAO98', '爱跑98#'],
  ['AIPAOE92', '爱跑E92#'], ['AIPAOE95', '爱跑E95#'], ['AIPAOE98', '爱跑E98#'],
  ['CHAI_0', '0#'], ['CHAI_10', '-10#'], ['CHAI_20', '-20#'], ['CHAI_35', '-35#'],
];

const KEY_MAP = {
  CHAI_0: 'CHECHAI_0',
  CHAI_10: 'CHECHAI_10',
  AIPAO95: 'AIPAO_GAS_95',
  AIPAO98: 'AIPAO_GAS_98',
  AIPAOE92: 'AIPAO_GAS_E92',
  AIPAOE95: 'AIPAO_GAS_E95',
  AIPAOE98: 'AIPAO_GAS_E98',
};

export const TARGET_FUELS = ['GAS_92', 'GAS_95', 'GAS_98', 'AIPAO98', 'CHAI_0'];

export const CALENDAR_2026 = [
  [1, 12], [1, 23], [2, 9], [2, 23], [3, 9], [3, 23], [4, 7], [4, 21],
  [5, 8], [5, 22], [6, 5], [6, 19], [7, 3], [7, 17], [7, 31],
  [8, 14], [8, 28], [9, 11], [9, 24], [10, 14], [10, 28],
  [11, 11], [11, 25], [12, 9], [12, 23],
];

const COMMON_HEADERS = {
  Accept: 'application/json, text/plain, */*',
  'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  Referer: `${BASE}/index.html`,
  Origin: 'https://cx.sinopecsales.com',
};

const PALETTE = {
  widgetBg: { light: '#F6F7FB', dark: '#14161A' },
  cardBg: { light: '#FFFFFF', dark: '#1E2229' },
  main: { light: '#111827', dark: '#F3F4F6' },
  secondary: { light: '#6B7280', dark: '#9CA3AF' },
  muted: { light: '#9CA3AF', dark: '#6B7280' },
  divider: { light: '#E5E7EB', dark: '#2D3340' },
  gold: { light: '#B07C1A', dark: '#E2B33C' },
  red: { light: '#C0392B', dark: '#FF5A52' },
  teal: { light: '#1E7E44', dark: '#30D158' },
  blue: { light: '#2563EB', dark: '#60A5FA' },
  staleBg: { light: '#FEF3C7', dark: '#3D2B10' },
  staleFg: { light: '#B45309', dark: '#FBBF24' },
  errBg: { light: '#FEE2E2', dark: '#451A1A' },
  errFg: { light: '#B91C1C', dark: '#F87171' },
};

const FUEL_STYLES = [
  { key: 'p92', label: '92号', short: '92#', color: PALETTE.gold, hex: '#D4A02A' },
  { key: 'p95', label: '95号', short: '95#', color: PALETTE.red, hex: '#FF453A' },
  { key: 'p98', label: '98号', short: '98#', color: PALETTE.blue, hex: '#3B82F6' },
  { key: 'diesel', label: '柴油', short: '0#', color: PALETTE.teal, hex: '#30D158' },
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function clampInt(value, min, max, fallback) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function toFiniteNumber(value, fallback = null) {
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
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

function utc8ToMs(year, month, day, hour = 23, minute = 59, second = 59) {
  return Date.UTC(year, month - 1, day, hour, minute, second) - UTC8_OFFSET_MS;
}

export function formatUtc8DateTime(ms, includeYear = false) {
  if (!Number.isFinite(ms)) return '--';
  const { year, month, day, hour, minute } = getUtc8Parts(ms);
  const core = `${pad2(month)}.${pad2(day)} ${pad2(hour)}:${pad2(minute)}`;
  return includeYear ? `${year}-${pad2(month)}-${pad2(day)} ${pad2(hour)}:${pad2(minute)}` : core;
}

function formatUtc8IsoDate(ms) {
  if (!Number.isFinite(ms)) return '';
  const { year, month, day } = getUtc8Parts(ms);
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function normalizeProvince(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return DEFAULT_PROVINCE;
  if (PROVINCES[raw]) return raw;
  const cleaned = raw.replace(/省|市|自治区|壮族|回族|维吾尔/g, '');
  if (!cleaned) return DEFAULT_PROVINCE;
  const exact = Object.entries(PROVINCES).find(([, name]) => name === cleaned);
  if (exact) return exact[0];
  const partial = Object.entries(PROVINCES).find(
    ([, name]) => name.includes(cleaned) || cleaned.includes(name),
  );
  return partial ? partial[0] : raw;
}

export function parseConfig(env = {}) {
  const safeEnv = env && typeof env === 'object' ? env : {};
  const rawProvince = String(safeEnv.GAS_PROVINCE ?? '').trim();
  const provinceCode = normalizeProvince(rawProvince || DEFAULT_PROVINCE);
  const rawCity = String(safeEnv.GAS_CITY ?? '').trim();
  const cityName = rawCity || (provinceCode === DEFAULT_PROVINCE ? DEFAULT_CITY : '');

  const rawArea = String(safeEnv.GAS_AREA_INDEX ?? '').trim();
  let areaIndex = null;
  if (rawArea !== '') {
    const parsed = Number.parseInt(rawArea, 10);
    if (Number.isFinite(parsed) && parsed >= 0) {
      areaIndex = parsed;
    }
  }

  const rawScale = toFiniteNumber(safeEnv.GAS_OFFSET_SCALE, 1);
  const offsetScale = rawScale !== null && rawScale > 0 ? rawScale : 1;

  const refreshMinutes = clampInt(
    safeEnv.GAS_REFRESH_MINUTES,
    MIN_REFRESH_MINUTES,
    MAX_REFRESH_MINUTES,
    DEFAULT_REFRESH_MINUTES,
  );

  const widgetTitle = String(safeEnv.GAS_WIDGET_TITLE ?? '').trim();
  const policy = String(safeEnv.GAS_POLICY ?? '').trim();

  return {
    provinceCode,
    cityName,
    areaIndex,
    offsetScale,
    refreshMinutes,
    widgetTitle,
    policy,
  };
}

export function getRegionKey(config) {
  const areaPart = config.areaIndex !== null ? `idx${config.areaIndex}` : (config.cityName || 'default');
  return `${config.provinceCode}:${areaPart}`;
}

function getSyncConfig(ctx) {
  const env = (ctx && ctx.env) || {};
  const code = String(env.GAS_SYNC_CODE ?? '').trim();
  if (!code) return null;
  const rawUrl = String(env.GAS_SYNC_URL ?? '').trim() || DEFAULT_SYNC_URL;
  if (!/^https?:\/\//i.test(rawUrl)) return null;
  return {
    baseUrl: rawUrl.replace(/\/+$/, ''),
    code,
    moduleId: SYNC_MODULE_ID,
  };
}

export function parseSetCookie(headers) {
  let values = [];
  if (headers?.getAll) {
    try {
      const v = headers.getAll('set-cookie');
      if (v) values = values.concat(v);
    } catch {
      // ignore
    }
  }
  if (!values.length && headers?.get) {
    try {
      const v = headers.get('set-cookie');
      if (v) values = values.concat(Array.isArray(v) ? v : [v]);
    } catch {
      // ignore
    }
  }
  return values
    .flatMap((v) => (Array.isArray(v) ? v : String(v).split(/,\s*(?=[A-Za-z0-9_]+=)/)))
    .map((v) => String(v).split(';')[0].trim())
    .filter(Boolean)
    .join('; ');
}

function stringToBase64(str) {
  if (typeof Buffer !== 'undefined') return Buffer.from(str, 'utf8').toString('base64');
  const encoded = encodeURIComponent(str).replace(
    /%([0-9A-F]{2})/g,
    (_, hex) => String.fromCharCode(parseInt(hex, 16)),
  );
  return btoa(encoded);
}

/**
 * 构建内联 SVG 折线走势图（base64，不含 <pattern>/<mask>）。
 */
export function buildSparklineSvg(
  arr,
  { color = '#30D158', width = 112, height = 28, lineWidth = 1.8 } = {},
) {
  const nums = (Array.isArray(arr) ? arr : [])
    .map(Number)
    .filter(Number.isFinite)
    .slice(-12);
  if (nums.length < 2) return null;

  const pad = Math.max(3, Math.ceil(lineWidth));
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const range = max - min || 1;
  const points = nums.map((n, i) => {
    const x = pad + (width - pad * 2) * (i / (nums.length - 1));
    const y = pad + (height - pad * 2) * (1 - ((n - min) / range));
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });
  const bottom = height - pad;
  const area = `${points[0]} ${points.slice(1).join(' ')} ${width - pad},${bottom} ${pad},${bottom}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="0.26"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs><polygon points="${area}" fill="url(#fill)"/><polyline points="${points.join(' ')}" fill="none" stroke="${color}" stroke-width="${lineWidth}" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
  return `data:image/svg+xml;base64,${stringToBase64(svg)}`;
}

function buildAdjustResult(targetMs, nowMs, source) {
  const totalMinutes = Math.max(0, Math.floor((targetMs - nowMs) / 60000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  const parts = getUtc8Parts(targetMs);
  const countdownBody = days > 0 ? `${days}d${hours}h后` : `${hours}h${minutes}m后`;
  const shortCountdown = days > 0 ? `${days}天后` : `${hours}h${minutes}m`;
  return {
    dateStr: `${pad2(parts.month)}.${pad2(parts.day)} 24:00`,
    shortDateStr: `${pad2(parts.month)}.${pad2(parts.day)}`,
    countdown: `(${countdownBody})`,
    shortCountdown,
    targetMs,
    isUrgent: totalMinutes < URGENT_WINDOW_MINUTES,
    hasDate: true,
    source,
  };
}

/**
 * 计算下一轮调价时间（UTC+8）。
 * 优先使用 2026 年发改委法定日历；若无未来条目（如进入 2027 年）且传入了 HTML 提取的真实日期，则使用之，否则返回「待更新」。
 */
export function getNextAdjust(nowMs = Date.now(), parsedDateInfo = null) {
  const { year } = getUtc8Parts(nowMs);
  if (year === 2026) {
    for (const [m, d] of CALENDAR_2026) {
      const targetMs = utc8ToMs(2026, m, d, 23, 59, 59);
      if (targetMs > nowMs) {
        return buildAdjustResult(targetMs, nowMs, 'calendar_2026');
      }
    }
  }

  if (parsedDateInfo && Number.isFinite(parsedDateInfo.targetMs) && parsedDateInfo.targetMs > nowMs) {
    return buildAdjustResult(parsedDateInfo.targetMs, nowMs, 'qiyoujiage');
  }

  return {
    dateStr: '待更新',
    shortDateStr: '待更新',
    countdown: '',
    shortCountdown: '',
    targetMs: null,
    isUrgent: false,
    hasDate: false,
    source: 'none',
  };
}

function parseAdjustDateFromHtml(html, nowMs) {
  if (typeof html !== 'string' || !html) return null;
  let match = html.match(/下次油价调整时间[^<\d]{0,20}(\d{1,2})月(\d{1,2})日(?:\s*(\d{1,2})[:时](\d{1,2})?)?/);
  if (!match) {
    match = html.match(/(\d{1,2})月(\d{1,2})日\s*(24)[:时]/);
  }
  if (!match) return null;
  const month = Number.parseInt(match[1], 10);
  const day = Number.parseInt(match[2], 10);
  if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) return null;

  const { year } = getUtc8Parts(nowMs);
  let targetMs = utc8ToMs(year, month, day, 23, 59, 59);
  if (targetMs < nowMs - 180 * 24 * 60 * 60 * 1000) {
    targetMs = utc8ToMs(year + 1, month, day, 23, 59, 59);
  }
  return { month, day, targetMs };
}

/**
 * 解析汽油价格网 (qiyoujiage.com) 预测 HTML，提取调价方向/区间与可选日期。
 */
export function parsePredictionHtml(html, nowMs = Date.now()) {
  if (typeof html !== 'string' || !html.trim()) return null;
  const adjustDate = parseAdjustDateFromHtml(html, nowMs);

  if (/预计(?:油价)?(?:搁浅|不作?调整|停滞)/.test(html)) {
    return { flat: true, adjustDate };
  }

  let m = html.match(
    /预计(上调|下调|上涨|下跌)(?:油价)?[\d.]+元\/吨\((\d+(?:\.\d+)?)元\/升(?:[-~至](\d+(?:\.\d+)?)元\/升)?\)/,
  );
  if (!m) {
    m = html.match(
      /(上涨|上调|下调|下跌)(?:油价)?(\d+(?:\.\d+)?)元\/升(?:[-~至](\d+(?:\.\d+)?)元\/升)?/,
    );
  }

  if (m) {
    const up = m[1] === '上调' || m[1] === '上涨';
    const minV = Number.parseFloat(m[2]);
    const maxV = m[3] ? Number.parseFloat(m[3]) : minV;
    if (Number.isFinite(minV) && Number.isFinite(maxV)) {
      return { up, minV, maxV, adjustDate };
    }
  }

  if (adjustDate) {
    return { dateOnly: true, adjustDate };
  }
  return null;
}

export function resolveAreaIndex(current, cityName, explicitIndex = null) {
  if (explicitIndex !== null && Number.isFinite(explicitIndex) && explicitIndex >= 0) {
    return explicitIndex;
  }
  const area = (current?.data || current)?.area || [];
  if (!area.length || !cityName) return 0;
  const target = String(cityName).trim();
  const idx = area.findIndex((a) => {
    const name = a?.areaCheck?.AREA_NAME
      || a?.areaCheck?.CITY_NAME
      || a?.areaCheck?.PROVINCE_NAME
      || a?.areaName
      || '';
    return name && (name.includes(target) || target.includes(name));
  });
  return idx >= 0 ? idx : 0;
}

export function extractItems(current, history, provinceCode, areaIndex = 0, targetKeys = TARGET_FUELS, offsetScale = 1) {
  const root = current?.data || current || {};
  let provinceCheck = root.provinceCheck || {};
  let provinceData = root.provinceData || {};
  const area = Array.isArray(root.area) ? root.area : [];
  let areaName = '';

  if (area.length > 0) {
    const idx = Math.max(0, Math.min(area.length - 1, areaIndex));
    provinceCheck = area[idx]?.areaCheck || {};
    provinceData = area[idx]?.areaData || {};
    areaName = provinceCheck.AREA_NAME || provinceCheck.CITY_NAME || area[idx]?.areaName || '';
  }

  const histRoot = history?.data || {};
  const histArea = Array.isArray(histRoot.area) ? histRoot.area : [];
  const rawHistory = (histArea.length > 0
    ? histArea[Math.max(0, Math.min(histArea.length - 1, areaIndex))]?.areaData
    : histRoot.provinceData) || [];
  const historyData = Array.isArray(rawHistory) ? rawHistory.slice().reverse() : [];

  const items = [];
  for (const [rawKey, name] of NAMES) {
    if (!targetKeys.includes(rawKey)) continue;
    if (provinceCheck?.[rawKey] === 'Y') {
      const key = KEY_MAP[rawKey] || rawKey;
      const rawPrice = provinceData?.[key];
      const price = toFiniteNumber(rawPrice, null);
      const rawOffset = Number(provinceData?.[`${key}_STATUS`] ?? 0);
      const offset = Number.isFinite(rawOffset) ? rawOffset * offsetScale : 0;
      const series = historyData
        .map((it) => Number(it?.[key]))
        .filter(Number.isFinite)
        .slice(-12);
      items.push({
        rawKey,
        key,
        name,
        price,
        offset,
        series,
        up: offset > 0,
      });
    }
  }

  return {
    provinceName: provinceCheck?.PROVINCE_NAME || PROVINCES[provinceCode] || String(provinceCode),
    areaName,
    items,
  };
}

function summarizeFuels(payload) {
  const byKey = {};
  for (const it of payload?.items || []) {
    byKey[it.rawKey] = it;
  }
  const pick = (item) => {
    if (!item) return null;
    return {
      price: item.price !== null && Number.isFinite(Number(item.price)) ? Number(item.price) : null,
      offset: Number.isFinite(Number(item.offset)) ? Number(item.offset) : 0,
      series: Array.isArray(item.series) ? item.series.map(Number).filter(Number.isFinite).slice(-12) : [],
    };
  };
  return {
    p92: pick(byKey.GAS_92),
    p95: pick(byKey.GAS_95),
    p98: pick(byKey.GAS_98 || byKey.AIPAO98),
    diesel: pick(byKey.CHAI_0),
  };
}

function hasAnyPrice(fuels) {
  if (!fuels || typeof fuels !== 'object') return false;
  return ['p92', 'p95', 'p98', 'diesel'].some(
    (k) => fuels[k] && Number.isFinite(fuels[k].price) && fuels[k].price > 0,
  );
}

function buildTrendFromFuels(fuels) {
  const offsets = ['p92', 'p95', 'p98', 'diesel']
    .map((k) => fuels?.[k]?.offset)
    .filter((v) => typeof v === 'number' && Number.isFinite(v) && v !== 0);
  if (!offsets.length) return null;
  const sum = offsets.reduce((a, b) => a + b, 0);
  const up = sum >= 0;
  const absVals = offsets.map((v) => Math.abs(v));
  const minAbs = Math.min(...absVals).toFixed(2);
  const maxAbs = Math.max(...absVals).toFixed(2);
  return {
    kind: 'last',
    label: '较上次调整',
    up,
    flat: false,
    text: `${up ? '↑' : '↓'} ${minAbs === maxAbs ? `${minAbs}元/L` : `${minAbs}-${maxAbs}元/L`}`,
  };
}

function buildTrendFromPrediction(prediction) {
  if (!prediction || prediction.dateOnly) return null;
  if (prediction.flat) {
    return {
      kind: 'prediction',
      label: '下轮预测',
      up: false,
      flat: true,
      text: '搁浅/暂不调整',
    };
  }
  const minV = Number(prediction.minV);
  const maxV = Number(prediction.maxV);
  if (!Number.isFinite(minV) || !Number.isFinite(maxV)) return null;
  const range = Math.abs(maxV - minV) < 1e-9
    ? `${minV.toFixed(2)}元/L`
    : `${minV.toFixed(2)}-${maxV.toFixed(2)}元/L`;
  return {
    kind: 'prediction',
    label: '下轮预测',
    up: Boolean(prediction.up),
    flat: false,
    text: `${prediction.up ? '↑' : '↓'} ${range}`,
  };
}

function withTimeout(promise, timeoutMs, label) {
  let timerId;
  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      const err = new Error(`${label} 请求超时 (${timeoutMs}ms)`);
      err.timeout = true;
      reject(err);
    }, timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timerId);
  });
}

async function readJsonResponse(resp, label) {
  const status = Number(resp?.status);
  if (Number.isFinite(status) && (status < 200 || status >= 300)) {
    throw new Error(`${label} HTTP ${status}`);
  }
  const textBody = typeof resp?.text === 'function'
    ? await resp.text()
    : JSON.stringify(await resp.json());
  try {
    return JSON.parse(textBody);
  } catch {
    throw new Error(`${label} 响应非 JSON（HTTP ${status || '未知'}）`);
  }
}

async function fetchSinopecData(ctx, config) {
  if (!ctx?.http || typeof ctx.http.get !== 'function' || typeof ctx.http.post !== 'function') {
    throw new Error('缺少 ctx.http 运行环境');
  }
  const baseOpts = (headers) => {
    const opts = { headers, credentials: 'include', timeout: HTTP_TIMEOUT_MS };
    if (config.policy) opts.policy = config.policy;
    return opts;
  };

  const initResp = await withTimeout(
    ctx.http.get(`${BASE}/data/initMainData`, baseOpts(COMMON_HEADERS)),
    HTTP_TIMEOUT_MS,
    'initMainData',
  );
  const initJson = await readJsonResponse(initResp, 'initMainData');
  const cookie = parseSetCookie(initResp.headers);

  let current = initJson;
  const postHeaders = {
    ...COMMON_HEADERS,
    'Content-Type': 'application/json;charset=UTF-8',
  };
  if (cookie) postHeaders.Cookie = cookie;
  const switchResp = await withTimeout(
    ctx.http.post(`${BASE}/data/switchProvince`, {
      ...baseOpts(postHeaders),
      body: JSON.stringify({ provinceId: String(config.provinceCode) }),
    }),
    HTTP_TIMEOUT_MS,
    'switchProvince',
  );
  const switched = await readJsonResponse(switchResp, 'switchProvince');
  if (switched?.data?.provinceCheck || switched?.data?.area?.length) {
    current = switched;
  }

  const histHeaders = cookie ? { ...COMMON_HEADERS, Cookie: cookie } : COMMON_HEADERS;
  const histResp = await withTimeout(
    ctx.http.get(`${BASE}/data/initOilPrice`, baseOpts(histHeaders)),
    HTTP_TIMEOUT_MS,
    'initOilPrice',
  );
  const history = await readJsonResponse(histResp, 'initOilPrice');
  return { current, history };
}

async function fetchPrediction(ctx, provinceCode, policy, nowMs) {
  const slug = QYJ_SLUGS[provinceCode];
  if (!slug || !ctx?.http || typeof ctx.http.get !== 'function') return null;
  const opts = {
    headers: {
      Accept: 'text/html,application/xhtml+xml,*/*',
      'User-Agent': COMMON_HEADERS['User-Agent'],
    },
    timeout: PREDICTION_TIMEOUT_MS,
  };
  if (policy) opts.policy = policy;
  const resp = await withTimeout(
    ctx.http.get(`${QYJ_BASE}/${slug}.shtml`, opts),
    PREDICTION_TIMEOUT_MS,
    'qiyoujiage',
  );
  const html = typeof resp?.text === 'function' ? await resp.text() : '';
  return parsePredictionHtml(html, nowMs);
}

async function readStorageJson(ctx, key) {
  if (!ctx?.storage) return null;
  try {
    if (typeof ctx.storage.getJSON === 'function') {
      return await Promise.resolve(ctx.storage.getJSON(key));
    }
    if (typeof ctx.storage.get === 'function') {
      const raw = await Promise.resolve(ctx.storage.get(key));
      return raw ? JSON.parse(String(raw)) : null;
    }
  } catch {
    return null;
  }
  return null;
}

async function writeStorageJson(ctx, key, value) {
  if (!ctx?.storage) return;
  try {
    if (typeof ctx.storage.setJSON === 'function') {
      await Promise.resolve(ctx.storage.setJSON(key, value));
    } else if (typeof ctx.storage.set === 'function') {
      await Promise.resolve(ctx.storage.set(key, JSON.stringify(value)));
    }
  } catch {
    // 忽略存储写入异常，不阻塞渲染
  }
}

function sanitizeSnapshot(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!Number.isFinite(raw.fetchedAt) || !hasAnyPrice(raw.fuels)) return null;
  return {
    regionKey: String(raw.regionKey || ''),
    provinceCode: String(raw.provinceCode || ''),
    provinceName: String(raw.provinceName || ''),
    areaName: String(raw.areaName || ''),
    regionLabel: String(raw.regionLabel || ''),
    fuels: raw.fuels,
    prediction: raw.prediction || null,
    adjustDateInfo: raw.adjustDateInfo || null,
    fetchedAt: Number(raw.fetchedAt),
  };
}

async function readCacheEntry(ctx, regionKey) {
  const store = await readStorageJson(ctx, CACHE_KEY);
  if (!store || typeof store !== 'object' || store.v !== CACHE_SCHEMA_VERSION || !store.m) {
    return null;
  }
  return sanitizeSnapshot(store.m[regionKey]);
}

async function writeCacheEntry(ctx, regionKey, snapshot) {
  const clean = sanitizeSnapshot(snapshot);
  if (!clean) return;
  const existing = await readStorageJson(ctx, CACHE_KEY);
  const map = (existing && typeof existing === 'object' && existing.v === CACHE_SCHEMA_VERSION && existing.m && typeof existing.m === 'object')
    ? { ...existing.m }
    : {};
  map[regionKey] = clean;

  const sorted = Object.entries(map)
    .map(([k, v]) => [k, sanitizeSnapshot(v)])
    .filter(([, v]) => v !== null)
    .sort((a, b) => b[1].fetchedAt - a[1].fetchedAt)
    .slice(0, MAX_CACHE_REGIONS);

  const pruned = {};
  for (const [k, v] of sorted) pruned[k] = v;
  await writeStorageJson(ctx, CACHE_KEY, { v: CACHE_SCHEMA_VERSION, m: pruned });
}

async function readSyncStatus(ctx) {
  const raw = await readStorageJson(ctx, SYNC_STATUS_KEY);
  return raw && typeof raw.status === 'string' ? raw.status : '';
}

async function writeSyncStatus(ctx, status) {
  await writeStorageJson(ctx, SYNC_STATUS_KEY, { status, at: Date.now() });
}

export async function pushRemoteCache(ctx, snapshot, nowMs = Date.now()) {
  const syncCfg = getSyncConfig(ctx);
  if (!syncCfg || !ctx?.http || typeof ctx.http.post !== 'function') {
    return { uploaded: false, reason: 'unconfigured' };
  }
  const clean = sanitizeSnapshot(snapshot);
  if (!clean) return { uploaded: false, reason: 'empty_payload' };

  const p92 = clean.fuels?.p92?.price;
  const p95 = clean.fuels?.p95?.price;
  const summaryParts = [clean.regionLabel || clean.provinceName || '全国'];
  if (Number.isFinite(p92)) summaryParts.push(`92#${p92.toFixed(2)}`);
  if (Number.isFinite(p95)) summaryParts.push(`95#${p95.toFixed(2)}`);

  const body = {
    meta: {
      date: formatUtc8IsoDate(clean.fetchedAt || nowMs),
      summary: summaryParts.join(' · '),
      checkedIn: true,
      hasAuth: false,
      cookieCount: 0,
    },
    data: {
      version: SYNC_SCHEMA_VERSION,
      updatedAt: new Date(nowMs).toISOString(),
      regions: {
        [clean.regionKey]: clean,
      },
    },
  };

  try {
    const url = `${syncCfg.baseUrl}/api/egern/sync?module=${encodeURIComponent(syncCfg.moduleId)}`;
    const resp = await withTimeout(
      ctx.http.post(url, {
        headers: {
          Authorization: `Bearer ${syncCfg.code}`,
          'X-Egern-Code': syncCfg.code,
          'Content-Type': 'application/json; charset=utf-8',
          Accept: 'application/json',
        },
        body: JSON.stringify(body),
        timeout: SYNC_HTTP_TIMEOUT_MS,
      }),
      SYNC_HTTP_TIMEOUT_MS,
      'davflare push',
    );
    const status = Number(resp?.status);
    if (status === 401 || status === 403) {
      await writeSyncStatus(ctx, 'unauthorized');
      return { uploaded: false, unauthorized: true, reason: 'unauthorized' };
    }
    if (!(status >= 200 && status < 300)) {
      return { uploaded: false, reason: `http_${status || 'error'}` };
    }
    await writeSyncStatus(ctx, 'synced');
    return { uploaded: true, status };
  } catch {
    return { uploaded: false, reason: 'network_error' };
  }
}

export async function pullRemoteCache(ctx, regionKey) {
  const syncCfg = getSyncConfig(ctx);
  if (!syncCfg || !ctx?.http || typeof ctx.http.get !== 'function') {
    return { used: false, unauthorized: false, reason: 'unconfigured' };
  }
  try {
    const url = `${syncCfg.baseUrl}/api/egern/sync?module=${encodeURIComponent(syncCfg.moduleId)}`;
    const resp = await withTimeout(
      ctx.http.get(url, {
        headers: {
          Authorization: `Bearer ${syncCfg.code}`,
          'X-Egern-Code': syncCfg.code,
          Accept: 'application/json',
        },
        timeout: SYNC_HTTP_TIMEOUT_MS,
      }),
      SYNC_HTTP_TIMEOUT_MS,
      'davflare pull',
    );
    const status = Number(resp?.status);
    if (status === 401 || status === 403) {
      await writeSyncStatus(ctx, 'unauthorized');
      return { used: false, unauthorized: true, reason: 'unauthorized' };
    }
    if (!(status >= 200 && status < 300)) {
      return { used: false, unauthorized: false, reason: `http_${status || 'error'}` };
    }
    const rawText = typeof resp.text === 'function' ? await resp.text() : JSON.stringify(await resp.json());
    const parsed = JSON.parse(rawText);
    const payload = (parsed?.ok === true && parsed?.data && typeof parsed.data === 'object') ? parsed.data : parsed;
    if (!payload || payload.version !== SYNC_SCHEMA_VERSION) {
      return { used: false, unauthorized: false, reason: 'invalid_snapshot' };
    }
    const remoteEntry = sanitizeSnapshot(payload.regions?.[regionKey]);
    if (!remoteEntry) {
      return { used: false, unauthorized: false, reason: 'region_not_found' };
    }
    await writeCacheEntry(ctx, regionKey, remoteEntry);
    await writeSyncStatus(ctx, 'synced');
    return { used: true, unauthorized: false, data: remoteEntry };
  } catch {
    return { used: false, unauthorized: false, reason: 'network_error' };
  }
}

export async function loadGasPrice(ctx, config = parseConfig(), nowMs = Date.now()) {
  const regionKey = getRegionKey(config);
  const syncConfigured = Boolean(getSyncConfig(ctx));
  const ttlMs = config.refreshMinutes * 60 * 1000;

  const attachSync = async (result) => ({
    ...result,
    syncConfigured,
    syncStatus: syncConfigured ? ((await readSyncStatus(ctx)) || 'ready') : 'disabled',
  });

  const cached = await readCacheEntry(ctx, regionKey);
  if (cached && nowMs - cached.fetchedAt < ttlMs && cached.fetchedAt <= nowMs + 5 * 60 * 1000) {
    return attachSync({
      status: 'cache_fresh',
      stale: false,
      error: null,
      data: cached,
      refreshAfterMs: cached.fetchedAt + ttlMs,
    });
  }

  try {
    const { current, history } = await fetchSinopecData(ctx, config);
    const areaIndex = resolveAreaIndex(current, config.cityName, config.areaIndex);
    const payload = extractItems(
      current,
      history,
      config.provinceCode,
      areaIndex,
      TARGET_FUELS,
      config.offsetScale,
    );
    const fuels = summarizeFuels(payload);
    if (!hasAnyPrice(fuels)) {
      throw new Error('接口未返回有效油价数据');
    }

    const regionLabel = config.widgetTitle
      || config.cityName
      || payload.provinceName
      || payload.areaName
      || '全国';

    let prediction = null;
    let adjustDateInfo = null;
    const baseAdjust = getNextAdjust(nowMs);
    if (baseAdjust.isUrgent || !baseAdjust.hasDate) {
      try {
        const pred = await fetchPrediction(ctx, config.provinceCode, config.policy, nowMs);
        if (pred) {
          adjustDateInfo = pred.adjustDate || null;
          if (baseAdjust.isUrgent && !pred.dateOnly) {
            prediction = pred;
          }
        }
      } catch {
        // 预测抓取失败不影响主油价展示
      }
    }

    const snapshot = {
      regionKey,
      provinceCode: config.provinceCode,
      provinceName: payload.provinceName,
      areaName: payload.areaName,
      regionLabel,
      fuels,
      prediction,
      adjustDateInfo,
      fetchedAt: nowMs,
    };

    await writeCacheEntry(ctx, regionKey, snapshot);
    if (syncConfigured) {
      await pushRemoteCache(ctx, snapshot, nowMs);
    }

    return attachSync({
      status: 'live',
      stale: false,
      error: null,
      data: snapshot,
      refreshAfterMs: nowMs + ttlMs,
    });
  } catch (error) {
    const message = error?.message || String(error);
    if (cached) {
      return attachSync({
        status: 'cache_stale',
        stale: true,
        error: message,
        data: cached,
        refreshAfterMs: nowMs + FALLBACK_RETRY_MINUTES * 60 * 1000,
      });
    }
    return attachSync({
      status: 'error',
      stale: false,
      error: message,
      data: null,
      refreshAfterMs: nowMs + FALLBACK_RETRY_MINUTES * 60 * 1000,
    });
  }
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

function mkIcon(symbol, color, size = 12) {
  return {
    type: 'image',
    src: `sf-symbol:${symbol}`,
    color,
    width: size,
    height: size,
  };
}

function formatPrice(value) {
  return Number.isFinite(value) && value > 0 ? value.toFixed(2) : '--';
}

function formatDelta(fuel) {
  const off = fuel?.offset;
  if (typeof off !== 'number' || !Number.isFinite(off) || off === 0) return null;
  return {
    text: `${off > 0 ? '+' : ''}${off.toFixed(2)}`,
    color: off > 0 ? PALETTE.red : PALETTE.teal,
  };
}

function buildDisplayTitle(data, config) {
  if (config.widgetTitle) return config.widgetTitle;
  const region = config.cityName || data?.provinceName || data?.regionLabel || PROVINCES[config.provinceCode] || '全国';
  return region.endsWith('油价') ? region : `${region}油价`;
}

function buildCardItems(data) {
  return FUEL_STYLES.map((style) => {
    const fuel = data?.fuels?.[style.key] || null;
    return {
      ...style,
      fuel,
      priceText: formatPrice(fuel?.price),
      delta: formatDelta(fuel),
    };
  });
}

function buildPriceCard(item, cfg) {
  const svgUrl = cfg.showCurve && item.fuel?.series?.length >= 2
    ? buildSparklineSvg(item.fuel.series, {
      color: item.hex,
      width: cfg.curveWidth,
      height: cfg.curveHeight,
      lineWidth: 1.8,
    })
    : null;

  const children = [
    mkText(cfg.compactLabel ? item.short : item.label, cfg.labelFz, cfg.labelWeight, item.color, {
      maxLines: 1,
      minScale: 0.9,
    }),
    mkText(item.priceText, cfg.valFz, 'heavy', PALETTE.main, {
      family: 'Menlo',
      maxLines: 1,
      minScale: 0.8,
    }),
    item.delta
      ? mkText(item.delta.text, cfg.deltaFz, 'bold', item.delta.color, {
        family: 'Menlo',
        maxLines: 1,
      })
      : mkText('持平', cfg.deltaFz, 'medium', PALETTE.muted, {
        maxLines: 1,
        opacity: 0.72,
      }),
  ];

  if (svgUrl) {
    children.push({
      type: 'image',
      src: svgUrl,
      width: cfg.curveWidth,
      height: cfg.curveHeight,
      resizeMode: 'contain',
    });
  }

  return mkCol(children, cfg.innerGap, {
    width: cfg.cardWidth,
    alignItems: 'center',
    padding: cfg.padding,
    borderRadius: cfg.radius,
    backgroundColor: PALETTE.cardBg,
  });
}

function buildSyncLabel(result, compact = false) {
  if (!result.syncConfigured) return '';
  if (result.syncStatus === 'unauthorized') return compact ? '未授权' : 'Davflare 未授权';
  if (result.syncStatus === 'synced') return compact ? '已同步' : 'Davflare 已同步';
  return compact ? '同步' : 'Davflare';
}

function renderAccessoryInline(result, config) {
  if (result.status === 'error' || !result.data) {
    return {
      type: 'widget',
      refreshAfter: new Date(result.refreshAfterMs).toISOString(),
      children: [mkText('油价加载失败', 12, 'medium', PALETTE.main, { maxLines: 1 })],
    };
  }
  const region = config.widgetTitle || config.cityName || result.data.provinceName || result.data.regionLabel || PROVINCES[config.provinceCode] || '油价';
  const p92 = formatPrice(result.data.fuels?.p92?.price);
  const p95 = formatPrice(result.data.fuels?.p95?.price);
  const prefix = result.stale ? '[缓存]' : '';
  return {
    type: 'widget',
    refreshAfter: new Date(result.refreshAfterMs).toISOString(),
    children: [
      mkText(`${prefix}${region} 92#${p92} 95#${p95}`, 12, 'medium', PALETTE.main, {
        family: 'Menlo',
        maxLines: 1,
        minScale: 0.8,
      }),
    ],
  };
}

function renderAccessoryCircular(result) {
  const p92 = result.data ? formatPrice(result.data.fuels?.p92?.price) : '--';
  return {
    type: 'widget',
    refreshAfter: new Date(result.refreshAfterMs).toISOString(),
    children: [
      mkCol([
        mkIcon('fuelpump.fill', PALETTE.main, 12),
        mkText('92#', 8, 'medium', PALETTE.main, { opacity: 0.72, maxLines: 1 }),
        mkText(p92, 11, 'bold', PALETTE.main, { family: 'Menlo', maxLines: 1, minScale: 0.75 }),
      ], 0, { alignItems: 'center' }),
    ],
  };
}

function renderAccessoryRectangular(result, config, nextAdjust) {
  if (result.status === 'error' || !result.data) {
    return {
      type: 'widget',
      refreshAfter: new Date(result.refreshAfterMs).toISOString(),
      children: [
        mkCol([
          mkRow([mkIcon('fuelpump.fill', PALETTE.main, 12), mkText('全国油价', 12, 'bold', PALETTE.main, { maxLines: 1 })], 4),
          mkText('数据暂不可用', 11, 'medium', PALETTE.main, { opacity: 0.72, maxLines: 1 }),
          mkText('稍后自动重试', 10, 'medium', PALETTE.main, { opacity: 0.5, maxLines: 1 }),
        ], 2, { alignItems: 'start' }),
      ],
    };
  }

  const title = buildDisplayTitle(result.data, config);
  const f = result.data.fuels || {};
  const tag = result.stale ? '离线缓存' : (nextAdjust.hasDate ? `调价${nextAdjust.shortDateStr}` : '待更新');

  return {
    type: 'widget',
    refreshAfter: new Date(result.refreshAfterMs).toISOString(),
    children: [
      mkCol([
        mkRow([
          mkText(title, 11, 'bold', PALETTE.main, { maxLines: 1, minScale: 0.85 }),
          { type: 'spacer' },
          mkText(tag, 9, 'medium', PALETTE.main, { opacity: 0.72, maxLines: 1 }),
        ], 4),
        mkRow([
          mkText(`92# ${formatPrice(f.p92?.price)}`, 11, 'semibold', PALETTE.main, { family: 'Menlo', maxLines: 1 }),
          { type: 'spacer' },
          mkText(`95# ${formatPrice(f.p95?.price)}`, 11, 'semibold', PALETTE.main, { family: 'Menlo', maxLines: 1 }),
        ], 4),
        mkRow([
          mkText(`98# ${formatPrice(f.p98?.price)}`, 10, 'medium', PALETTE.main, { family: 'Menlo', opacity: 0.72, maxLines: 1 }),
          { type: 'spacer' },
          mkText(`0# ${formatPrice(f.diesel?.price)}`, 10, 'medium', PALETTE.main, { family: 'Menlo', opacity: 0.72, maxLines: 1 }),
        ], 4),
      ], 2, { alignItems: 'start' }),
    ],
  };
}

function renderErrorWidget(result, config) {
  const title = config.widgetTitle || `${config.cityName || PROVINCES[config.provinceCode] || '全国'}油价`;
  return {
    type: 'widget',
    padding: 16,
    gap: 8,
    backgroundColor: PALETTE.widgetBg,
    refreshAfter: new Date(result.refreshAfterMs).toISOString(),
    children: [
      mkRow([
        mkIcon('fuelpump.circle.fill', PALETTE.errFg, 16),
        mkText(`${title}加载失败`, 14, 'heavy', PALETTE.main, { maxLines: 1 }),
      ], 6),
      mkText(result.error || '网络连接异常，请稍后重试', 11, 'medium', PALETTE.secondary, { maxLines: 3 }),
      { type: 'spacer' },
      mkText(`将于 ${FALLBACK_RETRY_MINUTES} 分钟后自动重试`, 10, 'medium', PALETTE.muted, { maxLines: 1 }),
    ],
  };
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

/**
 * 渲染全 7 档 Egern 小组件（零 flex）。
 */
export function renderWidget(result, rawFamily = 'systemMedium', config = parseConfig(), nowMs = Date.now()) {
  const family = normalizeFamily(rawFamily);
  const nextAdjust = getNextAdjust(nowMs, result?.data?.adjustDateInfo || null);

  if (family === 'accessoryInline') return renderAccessoryInline(result, config);
  if (family === 'accessoryCircular') return renderAccessoryCircular(result);
  if (family === 'accessoryRectangular') return renderAccessoryRectangular(result, config, nextAdjust);
  if (result.status === 'error' || !result.data) return renderErrorWidget(result, config);

  const data = result.data;
  const title = buildDisplayTitle(data, config);
  const cards = buildCardItems(data);
  const updateStr = formatUtc8DateTime(data.fetchedAt, false);
  const infoColor = nextAdjust.isUrgent ? PALETTE.red : PALETTE.gold;
  const trend = (nextAdjust.isUrgent && data.prediction
    ? buildTrendFromPrediction(data.prediction)
    : null) || buildTrendFromFuels(data.fuels);
  const syncLabel = buildSyncLabel(result, family === 'systemSmall');

  if (family === 'systemSmall') {
    const cardCfg = {
      cardWidth: 62,
      radius: 8,
      padding: [4, 4, 4, 4],
      labelFz: 10,
      labelWeight: 'bold',
      compactLabel: true,
      valFz: 13,
      innerGap: 0,
      deltaFz: 8,
    };
    return {
      type: 'widget',
      padding: [10, 10, 10, 10],
      gap: 6,
      backgroundColor: PALETTE.widgetBg,
      refreshAfter: new Date(result.refreshAfterMs).toISOString(),
      children: [
        mkRow([
          mkIcon('fuelpump.circle.fill', PALETTE.main, 12),
          mkText(title, 12, 'heavy', PALETTE.main, { maxLines: 1, minScale: 0.8 }),
          { type: 'spacer' },
          result.stale
            ? mkText('缓存', 8, 'bold', PALETTE.staleFg, { maxLines: 1 })
            : mkText(formatUtc8DateTime(data.fetchedAt, false).slice(0, 5), 8, 'medium', PALETTE.muted, { family: 'Menlo', maxLines: 1 }),
        ], 4),
        mkCol([
          mkRow([
            { type: 'spacer' },
            buildPriceCard(cards[0], cardCfg),
            buildPriceCard(cards[1], cardCfg),
            { type: 'spacer' },
          ], 6),
          mkRow([
            { type: 'spacer' },
            buildPriceCard(cards[2], cardCfg),
            buildPriceCard(cards[3], cardCfg),
            { type: 'spacer' },
          ], 6),
        ], 6, { alignItems: 'center' }),
        { type: 'spacer' },
        mkRow([
          mkIcon('clock.fill', nextAdjust.isUrgent ? PALETTE.red : PALETTE.muted, 9),
          mkText(nextAdjust.hasDate ? `调价 ${nextAdjust.shortDateStr}` : '调价 待更新', 9, 'semibold', nextAdjust.isUrgent ? PALETTE.red : PALETTE.muted, { maxLines: 1 }),
          { type: 'spacer' },
          ...(syncLabel ? [mkText(syncLabel, 8, 'medium', result.syncStatus === 'unauthorized' ? PALETTE.errFg : PALETTE.muted, { maxLines: 1 })] : []),
        ], 4),
      ],
    };
  }

  const buildFooter = (fontSize) => mkRow([
    ...(result.stale
      ? [mkText(`离线缓存 · 原更新 ${updateStr}`, fontSize, 'semibold', PALETTE.staleFg, { maxLines: 1, minScale: 0.85 })]
      : trend
        ? [
          mkText(`${trend.label}: `, fontSize, 'medium', PALETTE.muted, { maxLines: 1 }),
          mkText(trend.text, fontSize, 'bold', trend.flat ? PALETTE.muted : (trend.up ? PALETTE.red : PALETTE.teal), { maxLines: 1, minScale: 0.85 }),
        ]
        : [mkText(`更新: ${updateStr}`, fontSize, 'medium', PALETTE.muted, { family: 'Menlo', maxLines: 1 })]),
    { type: 'spacer' },
    ...(syncLabel ? [mkText(syncLabel, fontSize, 'medium', result.syncStatus === 'unauthorized' ? PALETTE.errFg : PALETTE.muted, { maxLines: 1 })] : []),
    ...(!result.stale && trend ? [mkText(updateStr, fontSize, 'medium', PALETTE.muted, { family: 'Menlo', maxLines: 1 })] : []),
  ], 6);

  if (family === 'systemMedium') {
    const cardCfg = {
      cardWidth: 74,
      radius: 12,
      padding: [10, 4, 10, 4],
      labelFz: 11,
      labelWeight: 'bold',
      compactLabel: false,
      valFz: 18,
      innerGap: 2,
      deltaFz: 10,
    };
    return {
      type: 'widget',
      padding: [12, 12, 10, 12],
      gap: 8,
      backgroundColor: PALETTE.widgetBg,
      refreshAfter: new Date(result.refreshAfterMs).toISOString(),
      children: [
        mkRow([
          mkIcon('fuelpump.circle.fill', PALETTE.main, 14),
          mkText(title, 14, 'heavy', PALETTE.main, { maxLines: 1, minScale: 0.85 }),
          ...(result.stale ? [mkText('离线缓存', 9, 'bold', PALETTE.staleFg, {
            padding: [2, 6, 2, 6],
            borderRadius: 6,
            backgroundColor: PALETTE.staleBg,
            maxLines: 1,
          })] : []),
          { type: 'spacer' },
          mkText(
            nextAdjust.hasDate ? `下轮: ${nextAdjust.dateStr} ${nextAdjust.countdown}` : '下轮调价: 待更新',
            10,
            'semibold',
            infoColor,
            { maxLines: 1, minScale: 0.85 },
          ),
        ], 4),
        mkRow([
          { type: 'spacer' },
          ...cards.map((item) => buildPriceCard(item, cardCfg)),
          { type: 'spacer' },
        ], 6),
        { type: 'spacer' },
        { type: 'stack', direction: 'row', height: 1, backgroundColor: PALETTE.divider, children: [] },
        buildFooter(10),
      ],
    };
  }

  if (family === 'systemLarge') {
    const cardCfg = {
      cardWidth: 152,
      radius: 14,
      padding: [10, 8, 10, 8],
      labelFz: 13,
      labelWeight: 'heavy',
      compactLabel: false,
      valFz: 24,
      innerGap: 4,
      deltaFz: 11,
      showCurve: true,
      curveWidth: 112,
      curveHeight: 28,
    };
    return {
      type: 'widget',
      padding: [16, 12, 12, 12],
      gap: 10,
      backgroundColor: PALETTE.widgetBg,
      refreshAfter: new Date(result.refreshAfterMs).toISOString(),
      children: [
        mkRow([
          mkIcon('fuelpump.circle.fill', PALETTE.main, 16),
          mkText(title, 16, 'heavy', PALETTE.main, { maxLines: 1, minScale: 0.85 }),
          ...(result.stale ? [mkText('离线缓存', 10, 'bold', PALETTE.staleFg, {
            padding: [2, 6, 2, 6],
            borderRadius: 6,
            backgroundColor: PALETTE.staleBg,
            maxLines: 1,
          })] : []),
          { type: 'spacer' },
          mkText(
            nextAdjust.hasDate ? `下轮: ${nextAdjust.dateStr} ${nextAdjust.countdown}` : '下轮调价: 待更新',
            11,
            'bold',
            infoColor,
            { maxLines: 1, minScale: 0.85 },
          ),
        ], 6),
        mkCol([
          mkRow([
            { type: 'spacer' },
            buildPriceCard(cards[0], cardCfg),
            buildPriceCard(cards[1], cardCfg),
            { type: 'spacer' },
          ], 10),
          mkRow([
            { type: 'spacer' },
            buildPriceCard(cards[2], cardCfg),
            buildPriceCard(cards[3], cardCfg),
            { type: 'spacer' },
          ], 10),
        ], 10, { alignItems: 'center' }),
        { type: 'spacer' },
        { type: 'stack', direction: 'row', height: 1, backgroundColor: PALETTE.divider, children: [] },
        buildFooter(11),
      ],
    };
  }

  // systemExtraLarge (iPad 横向宽画布：1×4 大卡片 + 折线图)
  const cardCfgXL = {
    cardWidth: 162,
    radius: 16,
    padding: [16, 12, 16, 12],
    labelFz: 15,
    labelWeight: 'heavy',
    compactLabel: false,
    valFz: 28,
    innerGap: 6,
    deltaFz: 12,
    showCurve: true,
    curveWidth: 128,
    curveHeight: 56,
  };
  return {
    type: 'widget',
    padding: [20, 20, 16, 20],
    gap: 14,
    backgroundColor: PALETTE.widgetBg,
    refreshAfter: new Date(result.refreshAfterMs).toISOString(),
    children: [
      mkRow([
        mkIcon('fuelpump.circle.fill', PALETTE.main, 20),
        mkText(title, 18, 'heavy', PALETTE.main, { maxLines: 1 }),
        ...(result.stale ? [mkText('离线缓存', 10, 'bold', PALETTE.staleFg, {
          padding: [2, 8, 2, 8],
          borderRadius: 6,
          backgroundColor: PALETTE.staleBg,
          maxLines: 1,
        })] : []),
        { type: 'spacer' },
        mkText(
          nextAdjust.hasDate ? `下轮调价: ${nextAdjust.dateStr} ${nextAdjust.countdown}` : '下轮调价: 待更新',
          13,
          'bold',
          infoColor,
          { maxLines: 1 },
        ),
      ], 8),
      mkRow([
        { type: 'spacer' },
        ...cards.map((item) => buildPriceCard(item, cardCfgXL)),
        { type: 'spacer' },
      ], 12),
      { type: 'spacer' },
      { type: 'stack', direction: 'row', height: 1, backgroundColor: PALETTE.divider, children: [] },
      buildFooter(12),
    ],
  };
}

export default async function (ctx = {}) {
  const config = parseConfig(ctx.env || {});
  const nowMs = Number.isFinite(ctx._nowMs) ? ctx._nowMs : Date.now();
  const result = await loadGasPrice(ctx, config, nowMs);
  const family = ctx.widgetFamily || 'systemMedium';
  return renderWidget(result, family, config, nowMs);
}
