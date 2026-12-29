const DEFAULT_BASE_CURRENCY = 'CNY';
const DEFAULT_DISPLAY_CURRENCIES = ['USD', 'HKD', 'EUR', 'JPY', 'GBP'];
const DEFAULT_REFRESH_MINUTES = 60;
const SYNC_MODULE_ID = 'exchange-rate';
const DEFAULT_SYNC_URL = 'https://davflare.anixuan.org';
const SYNC_SCHEMA_VERSION = 1;
const SYNC_HTTP_TIMEOUT_MS = 8000;
const SYNC_STATUS_KEY = 'egern_fx_sync_status_v1';
const MIN_REFRESH_MINUTES = 5;
const MAX_REFRESH_MINUTES = 1440;
const FALLBACK_RETRY_MINUTES = 5;
const HTTP_TIMEOUT_MS = 6000;
const CACHE_KEY_PREFIX = 'egern_fx_cache_v1_';
const HISTORY_KEY_PREFIX = 'egern_fx_history_v1_';
const EXTREME_CACHE_KEY_PREFIX = 'egern_fx_extreme_cache_v2_';
const EXTREME_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const ALERT_STATE_KEY = 'egern_fx_alert_state_v1';
const DEFAULT_ALERT_LOOKBACK_DAYS = 30;
const MIN_ALERT_LOOKBACK_DAYS = 2;
const MAX_ALERT_LOOKBACK_DAYS = 365;
const HISTORY_MAX_DAYS = 400;
const ALERT_STATE_MAX_ENTRIES = 200;
const EXTREME_EPSILON = 1e-12;
const DAY_MS = 24 * 60 * 60 * 1000;
const FRANKFURTER_SERIES_BASE_URL = 'https://api.frankfurter.dev/v1';

export const CURRENCY_META = {
  CNY: { name: '人民币', symbol: '¥' },
  USD: { name: '美元', symbol: '$' },
  HKD: { name: '港币', symbol: 'HK$' },
  EUR: { name: '欧元', symbol: '€' },
  JPY: { name: '日元', symbol: '¥' },
  GBP: { name: '英镑', symbol: '£' },
  AUD: { name: '澳元', symbol: 'A$' },
  CAD: { name: '加元', symbol: 'C$' },
  CHF: { name: '瑞士法郎', symbol: 'CHF' },
  SGD: { name: '新加坡元', symbol: 'S$' },
  KRW: { name: '韩元', symbol: '₩' },
  TWD: { name: '新台币', symbol: 'NT$' },
  MOP: { name: '澳门元', symbol: 'MOP$' },
  NZD: { name: '新西兰元', symbol: 'NZ$' },
  THB: { name: '泰铢', symbol: '฿' },
  MYR: { name: '马来西亚林吉特', symbol: 'RM' },
  RUB: { name: '俄罗斯卢布', symbol: '₽' },
  INR: { name: '印度卢比', symbol: '₹' },
  VND: { name: '越南盾', symbol: '₫' },
  PHP: { name: '菲律宾比索', symbol: '₱' },
  IDR: { name: '印尼盾', symbol: 'Rp' },
  BRL: { name: '巴西雷亚尔', symbol: 'R$' },
  MXN: { name: '墨西哥比索', symbol: 'MX$' },
  SEK: { name: '瑞典克朗', symbol: 'kr' },
  NOK: { name: '挪威克朗', symbol: 'kr' },
  TRY: { name: '土耳其里拉', symbol: '₺' },
  AED: { name: '阿联酋迪拉姆', symbol: 'AED' },
  SAR: { name: '沙特里亚尔', symbol: 'SAR' },
};

const PALETTE = {
  widgetBg: { light: '#F6F7FB', dark: '#14161A' },
  cardBg: { light: '#FFFFFF', dark: '#1E2229' },
  rowBorder: { light: '#E9ECF2', dark: '#2A2F3A' },
  primary: { light: '#111827', dark: '#F3F4F6' },
  secondary: { light: '#6B7280', dark: '#9CA3AF' },
  muted: { light: '#9CA3AF', dark: '#6B7280' },
  accent: { light: '#2563EB', dark: '#60A5FA' },
  status: {
    live: {
      bg: { light: '#E7F6EC', dark: '#163522' },
      fg: { light: '#15803D', dark: '#4ADE80' },
    },
    live_fallback: {
      bg: { light: '#E8F1FD', dark: '#182D4A' },
      fg: { light: '#1D4ED8', dark: '#60A5FA' },
    },
    cache_fresh: {
      bg: { light: '#E6F5F4', dark: '#143534' },
      fg: { light: '#0F766E', dark: '#2DD4BF' },
    },
    cache_stale: {
      bg: { light: '#FEF3C7', dark: '#3D2B10' },
      fg: { light: '#B45309', dark: '#FBBF24' },
    },
    error: {
      bg: { light: '#FEE2E2', dark: '#451A1A' },
      fg: { light: '#B91C1C', dark: '#F87171' },
    },
  },
  extreme: {
    high: {
      bg: { light: '#FEE2E2', dark: '#451A1A' },
      fg: { light: '#DC2626', dark: '#F87171' },
    },
    low: {
      bg: { light: '#E7F6EC', dark: '#163522' },
      fg: { light: '#15803D', dark: '#4ADE80' },
    },
    normal: {
      bg: { light: '#EEF2F7', dark: '#252B36' },
      fg: { light: '#4B5563', dark: '#9CA3AF' },
    },
    unknown: {
      bg: { light: '#F3F4F6', dark: '#232730' },
      fg: { light: '#9CA3AF', dark: '#6B7280' },
    },
  },
};

export const PROVIDERS = [
  {
    id: 'open-er-api',
    name: 'ExchangeRate-API',
    shortName: 'ER-API',
    buildUrl(baseCurrency) {
      return `https://open.er-api.com/v6/latest/${encodeURIComponent(baseCurrency)}`;
    },
  },
  {
    id: 'fawaz-jsdelivr',
    name: 'Currency-API (jsDelivr)',
    shortName: 'jsDelivr',
    buildUrl(baseCurrency) {
      return `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${encodeURIComponent(baseCurrency.toLowerCase())}.json`;
    },
  },
  {
    id: 'frankfurter',
    name: 'Frankfurter (ECB)',
    shortName: 'Frankfurter',
    buildUrl(baseCurrency, currencies) {
      const base = encodeURIComponent(baseCurrency);
      const symbols = Array.isArray(currencies) && currencies.length > 0
        ? `&symbols=${encodeURIComponent(currencies.join(','))}`
        : '';
      return `https://api.frankfurter.dev/v1/latest?base=${base}${symbols}`;
    },
  },
  {
    id: 'fawaz-pages',
    name: 'Currency-API (Cloudflare Pages)',
    shortName: 'CF Pages',
    buildUrl(baseCurrency) {
      return `https://latest.currency-api.pages.dev/v1/currencies/${encodeURIComponent(baseCurrency.toLowerCase())}.json`;
    },
  },
];

function getCurrencyMeta(code) {
  return CURRENCY_META[code] || { name: code, symbol: '' };
}

function isValidCurrencyCode(code) {
  return typeof code === 'string' && /^[A-Z]{3}$/.test(code);
}

function clampInt(value, min, max, fallback) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function normalizeRateMap(rawRates) {
  if (!rawRates || typeof rawRates !== 'object' || Array.isArray(rawRates)) {
    return null;
  }
  const normalized = {};
  for (const [rawCode, rawValue] of Object.entries(rawRates)) {
    const code = String(rawCode).trim().toUpperCase();
    const num = Number(rawValue);
    if (isValidCurrencyCode(code) && Number.isFinite(num) && num > 0) {
      normalized[code] = num;
    }
  }
  return Object.keys(normalized).length > 0 ? normalized : null;
}

function parseTimestampMs(rawDate) {
  if (typeof rawDate === 'number' && Number.isFinite(rawDate)) {
    return rawDate > 1e12 ? rawDate : rawDate * 1000;
  }
  if (typeof rawDate === 'string' && rawDate.trim()) {
    const ms = Date.parse(rawDate.trim());
    if (Number.isFinite(ms)) return ms;
  }
  return null;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function formatUtc8DateTime(ms, includeYear = false) {
  if (!Number.isFinite(ms)) return '--';
  const shifted = new Date(ms + 8 * 3600 * 1000);
  const year = shifted.getUTCFullYear();
  const month = pad2(shifted.getUTCMonth() + 1);
  const day = pad2(shifted.getUTCDate());
  const hour = pad2(shifted.getUTCHours());
  const minute = pad2(shifted.getUTCMinutes());
  return includeYear
    ? `${year}-${month}-${day} ${hour}:${minute}`
    : `${month}-${day} ${hour}:${minute}`;
}

/**
 * 解析并规范化环境变量配置。
 */
export function parseConfig(env = {}) {
  const safeEnv = env && typeof env === 'object' ? env : {};
  const rawBase = String(safeEnv.BASE_CURRENCY ?? '').trim().toUpperCase();
  const baseCurrency = isValidCurrencyCode(rawBase) ? rawBase : DEFAULT_BASE_CURRENCY;

  const rawCurrencies = String(safeEnv.CURRENCIES ?? '').trim();
  const parsedCurrencies = [];
  const seen = new Set([baseCurrency]);

  if (rawCurrencies) {
    const tokens = rawCurrencies.split(/[\s,，;/|]+/);
    for (const token of tokens) {
      const code = token.trim().toUpperCase();
      if (isValidCurrencyCode(code) && !seen.has(code)) {
        seen.add(code);
        parsedCurrencies.push(code);
      }
    }
  }

  if (parsedCurrencies.length === 0) {
    const defaults = baseCurrency === DEFAULT_BASE_CURRENCY
      ? DEFAULT_DISPLAY_CURRENCIES
      : [DEFAULT_BASE_CURRENCY, ...DEFAULT_DISPLAY_CURRENCIES];
    for (const code of defaults) {
      if (!seen.has(code)) {
        seen.add(code);
        parsedCurrencies.push(code);
      }
    }
  }

  const rawMode = String(safeEnv.DISPLAY_MODE ?? '').trim().toLowerCase();
  const displayMode = rawMode === 'from_base' ? 'from_base' : 'to_base';

  const refreshMinutes = clampInt(
    safeEnv.REFRESH_MINUTES,
    MIN_REFRESH_MINUTES,
    MAX_REFRESH_MINUTES,
    DEFAULT_REFRESH_MINUTES,
  );

  const widgetTitle = String(safeEnv.WIDGET_TITLE ?? '').trim() || '实时汇率';
  const policy = String(safeEnv.POLICY ?? '').trim();

  const rawAlertEnabled = String(safeEnv.ALERT_ENABLED ?? '').trim().toLowerCase();
  const alertEnabled = !['false', '0', 'no', 'off'].includes(rawAlertEnabled);

  const alertLookbackDays = clampInt(
    safeEnv.ALERT_LOOKBACK_DAYS,
    MIN_ALERT_LOOKBACK_DAYS,
    MAX_ALERT_LOOKBACK_DAYS,
    DEFAULT_ALERT_LOOKBACK_DAYS,
  );

  const rawAlertCurrencies = String(safeEnv.ALERT_CURRENCIES ?? '').trim();
  let alertCurrencies = [];
  if (rawAlertCurrencies) {
    const alertSeen = new Set([baseCurrency]);
    for (const token of rawAlertCurrencies.split(/[\s,，;/|]+/)) {
      const code = token.trim().toUpperCase();
      if (isValidCurrencyCode(code) && !alertSeen.has(code)) {
        alertSeen.add(code);
        alertCurrencies.push(code);
      }
    }
  }
  if (alertCurrencies.length === 0) {
    alertCurrencies = [...parsedCurrencies];
  }

  const rawAlertTypes = String(safeEnv.ALERT_TYPES ?? '').trim().toLowerCase();
  const alertTypes = rawAlertTypes === 'high' || rawAlertTypes === 'low' ? rawAlertTypes : 'both';

  return {
    baseCurrency,
    currencies: parsedCurrencies,
    displayMode,
    refreshMinutes,
    widgetTitle,
    policy,
    alertEnabled,
    alertLookbackDays,
    alertCurrencies,
    alertTypes,
  };
}

/**
 * 计算展示汇率：
 * rawRate 表示 1 baseCurrency = rawRate targetCurrency。
 */
export function computeDisplayRate(rawRate, displayMode = 'to_base') {
  const num = Number(rawRate);
  if (!Number.isFinite(num) || num <= 0) return null;
  const value = displayMode === 'from_base' ? num : 1 / num;
  return Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * 按汇率数值大小自适应保留小数位。
 */
export function formatRate(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return '--';
  if (num >= 100) return num.toFixed(2);
  if (num >= 0.01) return num.toFixed(4);
  return num.toFixed(6);
}

/**
 * 解析各免费数据源返回的 JSON 载荷。
 */
export function parseProviderPayload(providerId, payload, baseCurrency) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('响应数据为空或格式错误');
  }
  const base = String(baseCurrency || DEFAULT_BASE_CURRENCY).toUpperCase();
  const baseLower = base.toLowerCase();

  if (providerId === 'open-er-api') {
    if (payload.result !== 'success') {
      throw new Error(`ExchangeRate-API 返回异常: ${payload['error-type'] || payload.result || 'unknown'}`);
    }
    const rates = normalizeRateMap(payload.rates);
    if (!rates) throw new Error('ExchangeRate-API 缺少有效汇率映射');
    const rateUpdatedAt = parseTimestampMs(payload.time_last_update_unix)
      ?? parseTimestampMs(payload.time_last_update_utc);
    const rateDate = rateUpdatedAt ? formatUtc8DateTime(rateUpdatedAt, true).slice(0, 10) : '';
    return { base, rates, rateUpdatedAt, rateDate };
  }

  if (providerId === 'fawaz-jsdelivr' || providerId === 'fawaz-pages') {
    const rawMap = payload[baseLower] || payload[base];
    const rates = normalizeRateMap(rawMap);
    if (!rates) throw new Error(`${providerId} 缺少 ${base} 汇率映射`);
    const rateDate = typeof payload.date === 'string' ? payload.date.trim() : '';
    const rateUpdatedAt = parseTimestampMs(rateDate);
    return { base, rates, rateUpdatedAt, rateDate };
  }

  if (providerId === 'frankfurter') {
    const rates = normalizeRateMap(payload.rates);
    if (!rates) throw new Error('Frankfurter 缺少有效汇率映射');
    const rateDate = typeof payload.date === 'string' ? payload.date.trim() : '';
    const rateUpdatedAt = parseTimestampMs(rateDate);
    return { base, rates, rateUpdatedAt, rateDate };
  }

  throw new Error(`未知数据源: ${providerId}`);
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

async function fetchFromProvider(ctx, provider, config) {
  if (!ctx || !ctx.http || typeof ctx.http.get !== 'function') {
    throw new Error('缺少 ctx.http.get 运行环境');
  }
  const url = provider.buildUrl(config.baseCurrency, config.currencies);
  const options = {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Egern-ExchangeRate-Widget/1.0',
    },
    timeout: HTTP_TIMEOUT_MS,
  };
  if (config.policy) {
    options.policy = config.policy;
  }

  const response = await withTimeout(
    ctx.http.get(url, options),
    HTTP_TIMEOUT_MS,
    provider.shortName,
  );
  if (!response || typeof response.status !== 'number') {
    throw new Error('无效 HTTP 响应对象');
  }
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`HTTP ${response.status}`);
  }
  const payload = await withTimeout(
    response.json(),
    HTTP_TIMEOUT_MS,
    `${provider.shortName} JSON`,
  );
  return parseProviderPayload(provider.id, payload, config.baseCurrency);
}

function countMatchedCurrencies(rates, currencies) {
  let matched = 0;
  for (const code of currencies) {
    if (Number.isFinite(rates?.[code]) && rates[code] > 0) {
      matched += 1;
    }
  }
  return matched;
}

/**
 * 按优先级请求多个免费数据源；若备用源仅覆盖部分币种则继续尝试完整源，
 * 全部尝试后若无完整源则返回匹配数最多的可用结果。
 */
export async function fetchRatesWithFallback(ctx, config, providers = PROVIDERS) {
  const errors = [];
  let bestPartial = null;

  for (let index = 0; index < providers.length; index += 1) {
    const provider = providers[index];
    try {
      const parsed = await fetchFromProvider(ctx, provider, config);
      const matched = countMatchedCurrencies(parsed.rates, config.currencies);
      if (matched === 0) {
        throw new Error('返回数据不包含任何目标货币');
      }
      const candidate = {
        ...parsed,
        sourceId: provider.id,
        sourceName: provider.name,
        sourceShortName: provider.shortName,
        providerIndex: index,
        isFallback: index > 0,
        matchedCount: matched,
        errors,
      };
      if (matched === config.currencies.length) {
        return candidate;
      }
      if (!bestPartial || matched > bestPartial.matchedCount) {
        bestPartial = candidate;
      }
      errors.push(`${provider.shortName}: 仅覆盖 ${matched}/${config.currencies.length} 个币种`);
    } catch (error) {
      errors.push(`${provider.shortName}: ${error?.message || String(error)}`);
    }
  }

  if (bestPartial) {
    return bestPartial;
  }
  const aggregateError = new Error(`所有数据源均不可用（${errors.join('；')}）`);
  aggregateError.errors = errors;
  throw aggregateError;
}

async function readCache(ctx, cacheKey) {
  if (!ctx?.storage || typeof ctx.storage.getJSON !== 'function') return null;
  try {
    const cached = await ctx.storage.getJSON(cacheKey);
    if (!cached || typeof cached !== 'object') return null;
    const rates = normalizeRateMap(cached.rates);
    if (!rates || !Number.isFinite(cached.fetchedAt)) return null;
    return { ...cached, rates };
  } catch {
    return null;
  }
}

async function writeCache(ctx, cacheKey, record) {
  if (!ctx?.storage || typeof ctx.storage.setJSON !== 'function') return;
  try {
    await ctx.storage.setJSON(cacheKey, record);
  } catch {
    // 忽略存储写入异常，避免阻断小组件正常渲染
  }
}

function hasAllCurrencies(rates, currencies) {
  return countMatchedCurrencies(rates, currencies) === currencies.length;
}

export function isValidIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y
    && dt.getUTCMonth() === m - 1
    && dt.getUTCDate() === d
  );
}

export function shiftIsoDate(isoDate, deltaDays) {
  if (!isValidIsoDate(isoDate) || !Number.isFinite(deltaDays)) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + Math.trunc(deltaDays)));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function diffIsoDays(dateA, dateB) {
  if (!isValidIsoDate(dateA) || !isValidIsoDate(dateB)) return NaN;
  const [ay, am, ad] = dateA.split('-').map(Number);
  const [by, bm, bd] = dateB.split('-').map(Number);
  return Math.round((Date.UTC(ay, am - 1, ad) - Date.UTC(by, bm - 1, bd)) / DAY_MS);
}

/**
 * 解析 Frankfurter 时间序列接口响应（按日期升序返回有效条目）。
 */
export function parseFrankfurterSeries(payload, baseCurrency) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Frankfurter 时间序列响应格式错误');
  }
  const expectedBase = String(baseCurrency || DEFAULT_BASE_CURRENCY).trim().toUpperCase();
  if (payload.base && String(payload.base).trim().toUpperCase() !== expectedBase) {
    throw new Error(`Frankfurter 基准货币不匹配: 期望 ${expectedBase}，实际 ${payload.base}`);
  }
  const rawRatesByDate = payload.rates;
  if (!rawRatesByDate || typeof rawRatesByDate !== 'object' || Array.isArray(rawRatesByDate)) {
    throw new Error('Frankfurter 时间序列缺少 rates 对象');
  }
  const entries = [];
  for (const [rawDate, rawMap] of Object.entries(rawRatesByDate)) {
    const date = String(rawDate).trim();
    if (!isValidIsoDate(date)) continue;
    const rates = normalizeRateMap(rawMap);
    if (!rates) continue;
    entries.push({ date, rates });
  }
  entries.sort((a, b) => a.date.localeCompare(b.date));
  return entries;
}

export async function fetchFrankfurterHistory(ctx, config, startDate, endDate, currencies) {
  if (!ctx || !ctx.http || typeof ctx.http.get !== 'function') {
    return null;
  }
  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate) || !Array.isArray(currencies) || currencies.length === 0) {
    return null;
  }
  const base = encodeURIComponent(config.baseCurrency);
  const symbols = encodeURIComponent(currencies.join(','));
  const url = `${FRANKFURTER_SERIES_BASE_URL}/${startDate}..${endDate}?base=${base}&symbols=${symbols}`;
  const options = {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Egern-ExchangeRate-Widget/1.0',
    },
    timeout: HTTP_TIMEOUT_MS,
  };
  if (config.policy) {
    options.policy = config.policy;
  }

  try {
    const response = await withTimeout(
      ctx.http.get(url, options),
      HTTP_TIMEOUT_MS,
      'Frankfurter History',
    );
    if (!response || typeof response.status !== 'number' || response.status < 200 || response.status >= 300) {
      return null;
    }
    const payload = await withTimeout(
      response.json(),
      HTTP_TIMEOUT_MS,
      'Frankfurter History JSON',
    );
    const series = parseFrankfurterSeries(payload, config.baseCurrency);
    if (series.length === 0) return null;
    return {
      sourceId: 'frankfurter',
      sourceName: 'Frankfurter (ECB)',
      sourceShortName: 'Frankfurter',
      series,
    };
  } catch {
    return null;
  }
}

export async function readLocalHistory(ctx, baseCurrency) {
  if (!ctx?.storage || typeof ctx.storage.getJSON !== 'function') return [];
  const key = `${HISTORY_KEY_PREFIX}${String(baseCurrency || DEFAULT_BASE_CURRENCY).toUpperCase()}`;
  try {
    const raw = await ctx.storage.getJSON(key);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
    const entries = [];
    for (const [rawDate, rawMap] of Object.entries(raw)) {
      const date = String(rawDate).trim();
      if (!isValidIsoDate(date)) continue;
      const rates = normalizeRateMap(rawMap);
      if (!rates) continue;
      entries.push({ date, rates });
    }
    entries.sort((a, b) => a.date.localeCompare(b.date));
    return entries;
  } catch {
    return [];
  }
}

export async function recordLocalHistory(ctx, baseCurrency, dateStr, rates) {
  if (!ctx?.storage || typeof ctx.storage.getJSON !== 'function' || typeof ctx.storage.setJSON !== 'function') {
    return;
  }
  const date = String(dateStr || '').trim();
  const normalizedRates = normalizeRateMap(rates);
  if (!isValidIsoDate(date) || !normalizedRates) return;

  const key = `${HISTORY_KEY_PREFIX}${String(baseCurrency || DEFAULT_BASE_CURRENCY).toUpperCase()}`;
  try {
    const existing = await ctx.storage.getJSON(key);
    const history = existing && typeof existing === 'object' && !Array.isArray(existing) ? { ...existing } : {};
    const prevDay = normalizeRateMap(history[date]) || {};
    history[date] = { ...prevDay, ...normalizedRates };

    const validDates = Object.keys(history).filter(isValidIsoDate).sort();
    const latestDate = validDates[validDates.length - 1];
    const cutoffDate = latestDate ? shiftIsoDate(latestDate, -(HISTORY_MAX_DAYS - 1)) : '';
    const keptDates = validDates
      .filter((d) => !cutoffDate || d >= cutoffDate)
      .slice(-HISTORY_MAX_DAYS);

    const pruned = {};
    for (const d of keptDates) {
      const cleanMap = normalizeRateMap(history[d]);
      if (cleanMap) pruned[d] = cleanMap;
    }
    await ctx.storage.setJSON(key, pruned);
  } catch {
    // 忽略历史写入异常，避免影响主流程
  }
}

/**
 * 评估单个币种在当前展示方向下是否创近 N 天新高或新低。
 * 历史数据缺失、无效或覆盖窗口不足时严格返回 status: 'unknown'，绝不臆造极值。
 */
export function evaluateCurrencyExtreme({
  code,
  displayMode = 'to_base',
  lookbackDays = DEFAULT_ALERT_LOOKBACK_DAYS,
  series = [],
  source = 'local',
}) {
  const safeCode = String(code || '').trim().toUpperCase();
  const safeDays = clampInt(lookbackDays, MIN_ALERT_LOOKBACK_DAYS, MAX_ALERT_LOOKBACK_DAYS, DEFAULT_ALERT_LOOKBACK_DAYS);
  const baseResult = {
    code: safeCode,
    status: 'unknown',
    reason: '',
    source,
    displayMode: displayMode === 'from_base' ? 'from_base' : 'to_base',
    lookbackDays: safeDays,
    currentDate: '',
    currentValue: null,
    prevMax: null,
    prevMaxDate: '',
    prevMin: null,
    prevMinDate: '',
    windowMax: null,
    windowMaxDate: '',
    windowMin: null,
    windowMinDate: '',
    windowAverage: null,
    windowStartDate: '',
    earliestDate: '',
    sampleCount: 0,
  };

  if (!isValidCurrencyCode(safeCode) || !Array.isArray(series) || series.length === 0) {
    return { ...baseResult, reason: 'no_data' };
  }

  // 按日期去重（同日保留最后一条有效记录）并升序排列
  const byDate = new Map();
  for (const item of series) {
    if (!item || typeof item !== 'object' || !isValidIsoDate(item.date)) continue;
    const rawRate = item.rates ? item.rates[safeCode] : null;
    const displayRate = computeDisplayRate(rawRate, baseResult.displayMode);
    if (!Number.isFinite(displayRate) || displayRate <= 0) continue;
    byDate.set(item.date, displayRate);
  }

  const points = [...byDate.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, value]) => ({ date, value }));

  if (points.length === 0) {
    return { ...baseResult, reason: 'no_data' };
  }

  const current = points[points.length - 1];
  const windowStartDate = shiftIsoDate(current.date, -(safeDays - 1));
  const baselinePoints = points.filter((p) => p.date >= windowStartDate && p.date < current.date);

  const minPriorCount = source === 'frankfurter'
    ? (safeDays >= 7 ? 2 : 1)
    : Math.min(safeDays - 1, 2);
  const maxStartLagDays = source === 'frankfurter' ? 4 : 1;
  const maxAllowedEarliest = shiftIsoDate(windowStartDate, maxStartLagDays);

  if (baselinePoints.length < minPriorCount) {
    return {
      ...baseResult,
      reason: 'insufficient_points',
      currentDate: current.date,
      currentValue: current.value,
      windowStartDate,
      earliestDate: baselinePoints[0]?.date || current.date,
      sampleCount: baselinePoints.length + 1,
    };
  }

  if (baselinePoints[0].date > maxAllowedEarliest) {
    return {
      ...baseResult,
      reason: 'insufficient_coverage',
      currentDate: current.date,
      currentValue: current.value,
      windowStartDate,
      earliestDate: baselinePoints[0].date,
      sampleCount: baselinePoints.length + 1,
    };
  }

  let prevMax = baselinePoints[0];
  let prevMin = baselinePoints[0];
  for (let i = 1; i < baselinePoints.length; i += 1) {
    const pt = baselinePoints[i];
    if (pt.value > prevMax.value) prevMax = pt;
    if (pt.value < prevMin.value) prevMin = pt;
  }

  let status = 'normal';
  if (current.value > prevMax.value + EXTREME_EPSILON) {
    status = 'high';
  } else if (current.value < prevMin.value - EXTREME_EPSILON) {
    status = 'low';
  }

  const windowPoints = [...baselinePoints, current];
  let windowMax = prevMax;
  let windowMin = prevMin;
  if (current.value > windowMax.value) windowMax = current;
  if (current.value < windowMin.value) windowMin = current;
  const windowAverage = windowPoints.reduce((sum, pt) => sum + pt.value, 0) / windowPoints.length;

  return {
    ...baseResult,
    status,
    reason: '',
    currentDate: current.date,
    currentValue: current.value,
    prevMax: prevMax.value,
    prevMaxDate: prevMax.date,
    prevMin: prevMin.value,
    prevMinDate: prevMin.date,
    windowMax: windowMax.value,
    windowMaxDate: windowMax.date,
    windowMin: windowMin.value,
    windowMinDate: windowMin.date,
    windowAverage: Number.isFinite(windowAverage) && windowAverage > 0 ? windowAverage : null,
    windowStartDate,
    earliestDate: baselinePoints[0].date,
    sampleCount: windowPoints.length,
  };
}

async function readAlertState(ctx) {
  if (!ctx?.storage || typeof ctx.storage.getJSON !== 'function') return { keys: [] };
  try {
    const state = await ctx.storage.getJSON(ALERT_STATE_KEY);
    if (!state || !Array.isArray(state.keys)) return { keys: [] };
    return { keys: state.keys.filter((k) => typeof k === 'string') };
  } catch {
    return { keys: [] };
  }
}

function getExtremeCacheKey(config) {
  return `${EXTREME_CACHE_KEY_PREFIX}${config.baseCurrency}_${config.displayMode}_${config.alertLookbackDays}`;
}

async function readExtremeCache(ctx, config) {
  if (!ctx?.storage || typeof ctx.storage.getJSON !== 'function') return null;
  try {
    const cached = await ctx.storage.getJSON(getExtremeCacheKey(config));
    if (!cached || typeof cached !== 'object' || !Number.isFinite(cached.checkedAt)) return null;
    if (!cached.map || typeof cached.map !== 'object' || Array.isArray(cached.map)) return null;
    return cached;
  } catch {
    return null;
  }
}

async function writeExtremeCache(ctx, config, map, checkedAt) {
  if (!ctx?.storage || typeof ctx.storage.setJSON !== 'function') return;
  try {
    await ctx.storage.setJSON(getExtremeCacheKey(config), {
      checkedAt,
      map,
    });
  } catch {
    // 忽略极值缓存写入异常
  }
}

/**
 * 为小组件加载各币种近 N 天极值状态（优先命中 6 小时缓存，不额外触发实时源请求，异常时静默回退）。
 */
export async function loadExtremeMap(ctx = {}, config = parseConfig({}), nowMs = Date.now()) {
  const cached = await readExtremeCache(ctx, config);
  const currencies = Array.isArray(config.currencies) ? config.currencies : [];
  if (
    cached
    && nowMs - cached.checkedAt >= 0
    && nowMs - cached.checkedAt < EXTREME_CACHE_TTL_MS
    && currencies.every((code) => Object.prototype.hasOwnProperty.call(cached.map, code))
  ) {
    return cached.map;
  }

  try {
    const todayDate = formatUtc8DateTime(nowMs, true).slice(0, 10);
    const startDate = shiftIsoDate(todayDate, -(config.alertLookbackDays + 5));
    const frankHistory = await fetchFrankfurterHistory(ctx, config, startDate, todayDate, currencies);
    const localSeries = await readLocalHistory(ctx, config.baseCurrency);

    const map = {};
    for (const code of currencies) {
      const hasFrankPoints = Boolean(
        frankHistory?.series?.some((entry) => Number.isFinite(entry.rates?.[code]) && entry.rates[code] > 0),
      );
      if (hasFrankPoints) {
        map[code] = evaluateCurrencyExtreme({
          code,
          displayMode: config.displayMode,
          lookbackDays: config.alertLookbackDays,
          series: frankHistory.series,
          source: 'frankfurter',
        });
      } else {
        map[code] = evaluateCurrencyExtreme({
          code,
          displayMode: config.displayMode,
          lookbackDays: config.alertLookbackDays,
          series: localSeries,
          source: 'local',
        });
      }
    }

    await writeExtremeCache(ctx, config, map, nowMs);
    return map;
  } catch {
    return cached?.map || {};
  }
}

async function writeAlertState(ctx, keys) {
  if (!ctx?.storage || typeof ctx.storage.setJSON !== 'function') return;
  try {
    await ctx.storage.setJSON(ALERT_STATE_KEY, {
      keys: keys.slice(-ALERT_STATE_MAX_ENTRIES),
    });
  } catch {
    // 忽略去重状态写入异常
  }
}

function safeNotify(ctx, options) {
  if (!ctx || typeof ctx.notify !== 'function') return false;
  try {
    ctx.notify(options);
    return true;
  } catch {
    return false;
  }
}

function formatExtremeLine(result, baseCurrency) {
  const pairText = result.displayMode === 'from_base'
    ? `1 ${baseCurrency} = ${formatRate(result.currentValue)} ${result.code}`
    : `1 ${result.code} = ${formatRate(result.currentValue)} ${baseCurrency}`;
  const label = result.status === 'high'
    ? `近${result.lookbackDays}天新高`
    : `近${result.lookbackDays}天新低`;
  const refText = result.status === 'high'
    ? `前高 ${formatRate(result.prevMax)} (${result.prevMaxDate})`
    : `前低 ${formatRate(result.prevMin)} (${result.prevMinDate})`;
  const sourceLabel = result.source === 'frankfurter' ? 'ECB' : '本地积累';
  return `${result.code} ${label}：${pairText} | ${refText} | ${sourceLabel} ${result.earliestDate}~${result.currentDate}`;
}

/**
 * 执行近 N 天汇率新高/新低检查并发送去重通知。
 */
export async function runAlertCheck(ctx = {}, options = {}) {
  const { manual = false, nowMs = Date.now(), providers = PROVIDERS } = options;
  const config = parseConfig(ctx.env || {});
  if (!manual && !config.alertEnabled) {
    return { skipped: true, reason: 'disabled', config, results: [], triggered: [], notified: false };
  }

  const todayDate = formatUtc8DateTime(nowMs, true).slice(0, 10);
  const startDate = shiftIsoDate(todayDate, -(config.alertLookbackDays + 5));
  const frankHistory = await fetchFrankfurterHistory(
    ctx,
    config,
    startDate,
    todayDate,
    config.alertCurrencies,
  );

  const results = [];
  const fallbackCurrencies = [];

  for (const code of config.alertCurrencies) {
    const hasFrankPoints = Boolean(
      frankHistory?.series?.some((entry) => Number.isFinite(entry.rates?.[code]) && entry.rates[code] > 0),
    );
    if (hasFrankPoints) {
      results.push(
        evaluateCurrencyExtreme({
          code,
          displayMode: config.displayMode,
          lookbackDays: config.alertLookbackDays,
          series: frankHistory.series,
          source: 'frankfurter',
        }),
      );
    } else {
      fallbackCurrencies.push(code);
    }
  }

  if (fallbackCurrencies.length > 0) {
    // 为非 ECB 覆盖或 Frankfurter 不可用的币种拉取实时汇率并记录本地日快照
    await loadRates(ctx, { ...config, currencies: fallbackCurrencies }, nowMs, providers);
    const localSeries = await readLocalHistory(ctx, config.baseCurrency);
    for (const code of fallbackCurrencies) {
      results.push(
        evaluateCurrencyExtreme({
          code,
          displayMode: config.displayMode,
          lookbackDays: config.alertLookbackDays,
          series: localSeries,
          source: 'local',
        }),
      );
    }
  }

  const extremeMap = {};
  for (const item of results) {
    extremeMap[item.code] = item;
  }
  const existingExtremeCache = await readExtremeCache(ctx, config);
  await writeExtremeCache(ctx, config, { ...(existingExtremeCache?.map || {}), ...extremeMap }, nowMs);

  const triggered = results.filter((r) => {
    if (r.status !== 'high' && r.status !== 'low') return false;
    if (config.alertTypes === 'high') return r.status === 'high';
    if (config.alertTypes === 'low') return r.status === 'low';
    return true;
  });

  const alertState = await readAlertState(ctx);
  const seenKeys = new Set(alertState.keys);
  const newAlerts = [];
  const nextKeys = [...alertState.keys];

  for (const item of triggered) {
    const key = `${config.baseCurrency}|${config.displayMode}|${config.alertLookbackDays}|${item.code}|${item.currentDate}|${item.status}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      nextKeys.push(key);
      newAlerts.push(item);
    }
  }

  let notified = false;
  if (newAlerts.length > 0) {
    const body = newAlerts.map((item) => formatExtremeLine(item, config.baseCurrency)).join('\n');
    notified = safeNotify(ctx, {
      title: `汇率极值提醒（近${config.alertLookbackDays}天）`,
      body,
      sound: true,
      duration: 8,
    });
    await writeAlertState(ctx, nextKeys);
  }

  return {
    skipped: false,
    reason: '',
    checkedAt: new Date(nowMs).toISOString(),
    config,
    results,
    triggered,
    newAlerts,
    notified,
  };
}

function renderAlertSummaryWidget(report, nowMs = Date.now()) {
  const config = report.config || parseConfig({});
  const triggeredCount = report.triggered?.length || 0;
  const normalCount = report.results.filter((r) => r.status === 'normal').length;
  const unknownCount = report.results.filter((r) => r.status === 'unknown').length;
  const badgeLabel = report.skipped
    ? '已关闭'
    : triggeredCount > 0
      ? `触发 ${triggeredCount} 项`
      : unknownCount === report.results.length
        ? '历史不足'
        : '无极值';
  const badgeTone = report.skipped
    ? PALETTE.status.cache_stale
    : triggeredCount > 0
      ? PALETTE.status.live
      : unknownCount > 0
        ? PALETTE.status.cache_stale
        : PALETTE.status.cache_fresh;

  const lines = report.skipped
    ? [makeText('已关闭定时提醒检查', { size: 12 }, PALETTE.secondary)]
    : report.triggered.length > 0
      ? report.triggered.slice(0, 4).map((r) => (
        makeText(
          `${r.code} ${r.status === 'high' ? '新高' : '新低'} · ${formatRate(r.currentValue)} (${r.currentDate})`,
          { size: 11.5, family: 'Menlo', weight: 'semibold' },
          PALETTE.primary,
        )
      ))
      : [
        makeText(
          `正常 ${normalCount} · 覆盖不足/未知 ${unknownCount}`,
          { size: 12, weight: 'medium' },
          PALETTE.secondary,
        ),
      ];

  return {
    type: 'widget',
    padding: [10, 14, 10, 14],
    gap: 6,
    backgroundColor: PALETTE.widgetBg,
    refreshAfter: new Date(nowMs + 60 * 60 * 1000).toISOString(),
    children: [
      {
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        gap: 6,
        children: [
          makeText(`汇率极值检查 · 近${config.alertLookbackDays}天`, { size: 13, weight: 'bold' }, PALETTE.primary),
          { type: 'spacer' },
          {
            type: 'stack',
            direction: 'row',
            alignItems: 'center',
            padding: [2, 6, 2, 6],
            borderRadius: 999,
            backgroundColor: badgeTone.bg,
            children: [
              makeText(badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg),
            ],
          },
        ],
      },
      {
        type: 'stack',
        direction: 'column',
        gap: 4,
        padding: [8, 12, 8, 12],
        borderRadius: 10,
        backgroundColor: PALETTE.cardBg,
        children: lines,
      },
      { type: 'spacer' },
      {
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        children: [
          makeText(
            report.notified ? '已发送极值通知' : (triggeredCount > 0 ? '今日已提醒（已去重）' : '未触发通知'),
            { size: 10 },
            PALETTE.muted,
          ),
          { type: 'spacer' },
          makeText(formatUtc8DateTime(nowMs, false), { size: 10, family: 'Menlo' }, PALETTE.muted),
        ],
      },
    ],
  };
}

/**
 * 结合 TTL 缓存与多源回退加载汇率数据。
 */
function getSyncConfig(ctx) {
  const env = (ctx && ctx.env) || {};
  const code = String(env.SYNC_CODE ?? '').trim();
  if (!code) return null;
  const rawUrl = String(env.SYNC_URL ?? '').trim() || DEFAULT_SYNC_URL;
  if (!/^https?:\/\//i.test(rawUrl)) return null;
  return {
    baseUrl: rawUrl.replace(/\/+$/, ''),
    code,
    moduleId: SYNC_MODULE_ID,
  };
}

async function readSyncStatus(ctx) {
  if (!ctx?.storage) return '';
  try {
    let raw = null;
    if (typeof ctx.storage.getJSON === 'function') {
      raw = await Promise.resolve(ctx.storage.getJSON(SYNC_STATUS_KEY));
    } else if (typeof ctx.storage.get === 'function') {
      const text = await Promise.resolve(ctx.storage.get(SYNC_STATUS_KEY));
      raw = text ? JSON.parse(String(text)) : null;
    }
    return raw && typeof raw.status === 'string' ? raw.status : '';
  } catch {
    return '';
  }
}

async function writeSyncStatus(ctx, status) {
  if (!ctx?.storage || typeof ctx.storage.setJSON !== 'function') return;
  try {
    await ctx.storage.setJSON(SYNC_STATUS_KEY, { status, at: Date.now() });
  } catch {
    // ignore telemetry errors
  }
}

function sanitizeSyncCacheRecord(raw, baseCurrency) {
  if (!raw || typeof raw !== 'object') return null;
  const rates = normalizeRateMap(raw.rates);
  if (!rates || !Number.isFinite(raw.fetchedAt)) return null;
  return {
    base: String(raw.base || baseCurrency || DEFAULT_BASE_CURRENCY).toUpperCase(),
    rates,
    sourceId: typeof raw.sourceId === 'string' ? raw.sourceId : '',
    sourceName: typeof raw.sourceName === 'string' ? raw.sourceName : '',
    sourceShortName: typeof raw.sourceShortName === 'string' ? raw.sourceShortName : '',
    rateUpdatedAt: raw.rateUpdatedAt ?? null,
    rateDate: typeof raw.rateDate === 'string' ? raw.rateDate : '',
    fetchedAt: Number(raw.fetchedAt),
  };
}

function sanitizeSyncHistoryMap(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const clean = {};
  for (const [dateKey, rateMap] of Object.entries(raw)) {
    const date = String(dateKey || '').trim();
    if (!isValidIsoDate(date)) continue;
    const normalized = normalizeRateMap(rateMap);
    if (normalized) clean[date] = normalized;
  }
  return Object.keys(clean).length > 0 ? clean : null;
}

async function mergeHistoryIntoStorage(ctx, baseCurrency, remoteHistory) {
  const clean = sanitizeSyncHistoryMap(remoteHistory);
  if (!clean || !ctx?.storage || typeof ctx.storage.getJSON !== 'function' || typeof ctx.storage.setJSON !== 'function') {
    return false;
  }
  const key = `${HISTORY_KEY_PREFIX}${String(baseCurrency || DEFAULT_BASE_CURRENCY).toUpperCase()}`;
  try {
    const existing = await ctx.storage.getJSON(key);
    const merged = existing && typeof existing === 'object' && !Array.isArray(existing) ? { ...existing } : {};
    let changed = false;
    for (const [date, rates] of Object.entries(clean)) {
      if (!merged[date]) {
        merged[date] = rates;
        changed = true;
      } else {
        const nextDay = { ...merged[date], ...rates };
        if (JSON.stringify(nextDay) !== JSON.stringify(merged[date])) {
          merged[date] = nextDay;
          changed = true;
        }
      }
    }
    if (!changed) return false;
    const validDates = Object.keys(merged).filter(isValidIsoDate).sort();
    const latestDate = validDates[validDates.length - 1];
    const cutoffDate = latestDate ? shiftIsoDate(latestDate, -(HISTORY_MAX_DAYS - 1)) : '';
    const kept = validDates.filter((d) => !cutoffDate || d >= cutoffDate).slice(-HISTORY_MAX_DAYS);
    const pruned = {};
    for (const d of kept) pruned[d] = merged[d];
    await ctx.storage.setJSON(key, pruned);
    return true;
  } catch {
    return false;
  }
}

export async function pullRemoteCache(ctx, config, nowMs = Date.now()) {
  const syncCfg = getSyncConfig(ctx);
  if (!syncCfg || !ctx?.http || typeof ctx.http.get !== 'function') {
    return { used: false, updatedLocal: false, unauthorized: false, reason: 'unconfigured' };
  }
  const base = String(config?.baseCurrency || DEFAULT_BASE_CURRENCY).toUpperCase();
  try {
    const url = `${syncCfg.baseUrl}/api/egern/sync?module=${encodeURIComponent(syncCfg.moduleId)}`;
    const resp = await ctx.http.get(url, {
      headers: {
        Authorization: `Bearer ${syncCfg.code}`,
        'X-Egern-Code': syncCfg.code,
        Accept: 'application/json',
      },
      timeout: SYNC_HTTP_TIMEOUT_MS,
    });
    const status = Number(resp?.status);
    if (status === 401 || status === 403) {
      await writeSyncStatus(ctx, 'unauthorized');
      return { used: false, updatedLocal: false, unauthorized: true, reason: 'unauthorized' };
    }
    if (!(status >= 200 && status < 300)) {
      return { used: false, updatedLocal: false, unauthorized: false, reason: status === 404 ? 'not_found' : `http_${status || 'error'}` };
    }
    const rawText = typeof resp.text === 'function' ? await resp.text() : JSON.stringify(await resp.json());
    let parsed;
    try { parsed = JSON.parse(rawText); } catch { return { used: false, updatedLocal: false, unauthorized: false, reason: 'invalid_snapshot' }; }
    const payload = (parsed?.ok === true && parsed?.data && typeof parsed.data === 'object') ? parsed.data : parsed;
    if (!payload || typeof payload !== 'object' || payload.version !== SYNC_SCHEMA_VERSION) {
      return { used: false, updatedLocal: false, unauthorized: false, reason: 'invalid_snapshot' };
    }

    let updatedLocal = false;
    const remoteCaches = payload.caches && typeof payload.caches === 'object' ? payload.caches : {};
    const remoteRecord = sanitizeSyncCacheRecord(remoteCaches[base], base);
    if (remoteRecord) {
      const cacheKey = `${CACHE_KEY_PREFIX}${base}`;
      const localCached = await readCache(ctx, cacheKey);
      if (!localCached || remoteRecord.fetchedAt > localCached.fetchedAt) {
        await writeCache(ctx, cacheKey, remoteRecord);
        updatedLocal = true;
      }
    }

    const remoteHistories = payload.histories && typeof payload.histories === 'object' ? payload.histories : {};
    if (remoteHistories[base]) {
      if (await mergeHistoryIntoStorage(ctx, base, remoteHistories[base])) {
        updatedLocal = true;
      }
    }

    await writeSyncStatus(ctx, 'synced');
    return { used: true, updatedLocal, unauthorized: false, record: remoteRecord || null, fetchedAt: nowMs };
  } catch {
    return { used: false, updatedLocal: false, unauthorized: false, reason: 'network_error' };
  }
}

export async function pushRemoteCache(ctx, config, record, historyEntries = null, nowMs = Date.now()) {
  const syncCfg = getSyncConfig(ctx);
  if (!syncCfg || !ctx?.http || typeof ctx.http.post !== 'function') {
    return { uploaded: false, reason: 'unconfigured' };
  }
  const base = String(config?.baseCurrency || DEFAULT_BASE_CURRENCY).toUpperCase();
  const cleanRecord = sanitizeSyncCacheRecord(record, base);
  if (!cleanRecord) return { uploaded: false, reason: 'empty_payload' };

  const historyMap = {};
  if (Array.isArray(historyEntries)) {
    for (const item of historyEntries) {
      if (item && isValidIsoDate(item.date)) {
        const rates = normalizeRateMap(item.rates);
        if (rates) historyMap[item.date] = rates;
      }
    }
  } else {
    const localEntries = await readLocalHistory(ctx, base);
    for (const item of localEntries) {
      historyMap[item.date] = item.rates;
    }
  }

  const body = {
    meta: {
      date: cleanRecord.rateDate || formatUtc8DateTime(nowMs, true).slice(0, 10),
      summary: `${base} · ${Object.keys(cleanRecord.rates).length} 币种 · ${cleanRecord.sourceShortName || '汇率'}`,
      checkedIn: true,
      hasAuth: false,
      cookieCount: 0,
    },
    data: {
      version: SYNC_SCHEMA_VERSION,
      updatedAt: new Date(nowMs).toISOString(),
      caches: { [base]: cleanRecord },
      histories: Object.keys(historyMap).length > 0 ? { [base]: historyMap } : {},
    },
  };
  try {
    const url = `${syncCfg.baseUrl}/api/egern/sync?module=${encodeURIComponent(syncCfg.moduleId)}`;
    const resp = await ctx.http.post(url, {
      headers: {
        Authorization: `Bearer ${syncCfg.code}`,
        'X-Egern-Code': syncCfg.code,
        'Content-Type': 'application/json; charset=utf-8',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
      timeout: SYNC_HTTP_TIMEOUT_MS,
    });
    const status = Number(resp?.status);
    if (status === 401 || status === 403) {
      await writeSyncStatus(ctx, 'unauthorized');
      return { uploaded: false, unauthorized: true, reason: 'unauthorized' };
    }
    if (!(status >= 200 && status < 300)) return { uploaded: false, reason: `http_${status || 'error'}` };
    await writeSyncStatus(ctx, 'synced');
    return { uploaded: true, status };
  } catch {
    return { uploaded: false, reason: 'network_error' };
  }
}

export async function loadRates(ctx, config, nowMs = Date.now(), providers = PROVIDERS) {
  const syncConfigured = Boolean(getSyncConfig(ctx));
  const withSyncMeta = async (result) => ({
    ...result,
    syncConfigured,
    syncStatus: syncConfigured ? ((await readSyncStatus(ctx)) || 'ready') : 'disabled',
  });
  const cacheKey = `${CACHE_KEY_PREFIX}${config.baseCurrency}`;
  let cached = await readCache(ctx, cacheKey);
  const ttlMs = config.refreshMinutes * 60 * 1000;

  const isFreshCache = (entry) => (
    entry
    && nowMs - entry.fetchedAt >= 0
    && nowMs - entry.fetchedAt < ttlMs
    && hasAllCurrencies(entry.rates, config.currencies)
  );

  if (!isFreshCache(cached) && syncConfigured) {
    const pulled = await pullRemoteCache(ctx, config, nowMs);
    if (pulled.updatedLocal) {
      cached = await readCache(ctx, cacheKey);
      if (isFreshCache(cached)) {
        return withSyncMeta({
          status: 'cache_fresh',
          cacheLabel: '同步缓存',
          isCached: true,
          isStale: false,
          fromRemoteCache: true,
          base: config.baseCurrency,
          rates: cached.rates,
          sourceId: cached.sourceId || '',
          sourceName: cached.sourceName || '同步缓存',
          sourceShortName: cached.sourceShortName || '同步',
          rateUpdatedAt: cached.rateUpdatedAt ?? null,
          rateDate: cached.rateDate || '',
          fetchedAt: cached.fetchedAt,
          refreshAfterMs: cached.fetchedAt + ttlMs,
          errorSummary: '',
        });
      }
    }
  }

  if (isFreshCache(cached)) {
    return withSyncMeta({
      status: 'cache_fresh',
      cacheLabel: '本地缓存',
      isCached: true,
      isStale: false,
      base: config.baseCurrency,
      rates: cached.rates,
      sourceId: cached.sourceId || '',
      sourceName: cached.sourceName || '本地缓存',
      sourceShortName: cached.sourceShortName || '缓存',
      rateUpdatedAt: cached.rateUpdatedAt ?? null,
      rateDate: cached.rateDate || '',
      fetchedAt: cached.fetchedAt,
      refreshAfterMs: cached.fetchedAt + ttlMs,
      errorSummary: '',
    });
  }

  try {
    const live = await fetchRatesWithFallback(ctx, config, providers);
    const record = {
      base: config.baseCurrency,
      rates: live.rates,
      sourceId: live.sourceId,
      sourceName: live.sourceName,
      sourceShortName: live.sourceShortName,
      rateUpdatedAt: live.rateUpdatedAt,
      rateDate: live.rateDate,
      fetchedAt: nowMs,
    };
    await writeCache(ctx, cacheKey, record);
    const snapshotDate = isValidIsoDate(live.rateDate)
      ? live.rateDate
      : formatUtc8DateTime(nowMs, true).slice(0, 10);
    await recordLocalHistory(ctx, config.baseCurrency, snapshotDate, live.rates);
    await pushRemoteCache(ctx, config, record, null, nowMs);

    return withSyncMeta({
      status: live.isFallback ? 'live_fallback' : 'live',
      cacheLabel: live.isFallback ? '备用源' : '实时',
      isCached: false,
      isStale: false,
      ...record,
      refreshAfterMs: nowMs + ttlMs,
      errorSummary: '',
    });
  } catch (error) {
    const errorSummary = error?.message || '网络异常';
    if (cached && countMatchedCurrencies(cached.rates, config.currencies) > 0) {
      return withSyncMeta({
        status: 'cache_stale',
        cacheLabel: '离线缓存',
        isCached: true,
        isStale: true,
        base: config.baseCurrency,
        rates: cached.rates,
        sourceId: cached.sourceId || '',
        sourceName: cached.sourceName || '历史缓存',
        sourceShortName: cached.sourceShortName || '缓存',
        rateUpdatedAt: cached.rateUpdatedAt ?? null,
        rateDate: cached.rateDate || '',
        fetchedAt: cached.fetchedAt,
        refreshAfterMs: nowMs + FALLBACK_RETRY_MINUTES * 60 * 1000,
        errorSummary,
      });
    }

    return withSyncMeta({
      status: 'error',
      cacheLabel: '请求失败',
      isCached: false,
      isStale: false,
      base: config.baseCurrency,
      rates: null,
      sourceId: '',
      sourceName: '',
      sourceShortName: '',
      rateUpdatedAt: null,
      rateDate: '',
      fetchedAt: null,
      refreshAfterMs: nowMs + FALLBACK_RETRY_MINUTES * 60 * 1000,
      errorSummary,
    });
  }
}

function normalizeHistoryBadge(raw, fallbackLookbackDays = DEFAULT_ALERT_LOOKBACK_DAYS) {
  if (!raw || typeof raw !== 'object') return null;
  const lookbackDays = clampInt(
    raw.lookbackDays,
    MIN_ALERT_LOOKBACK_DAYS,
    MAX_ALERT_LOOKBACK_DAYS,
    fallbackLookbackDays,
  );
  const rawStatus = raw.status;
  const validAvg = rawStatus !== 'unknown' && Number.isFinite(raw.windowAverage) && raw.windowAverage > 0
    ? raw.windowAverage
    : null;
  const validCurrent = Number.isFinite(raw.currentValue) && raw.currentValue > 0 ? raw.currentValue : null;
  const validPrevMin = Number.isFinite(raw.prevMin) && raw.prevMin > 0 ? raw.prevMin : null;
  const validPrevMax = Number.isFinite(raw.prevMax) && raw.prevMax > 0 ? raw.prevMax : null;
  const validMin = rawStatus !== 'unknown'
    ? (Number.isFinite(raw.windowMin) && raw.windowMin > 0
      ? raw.windowMin
      : (validPrevMin !== null && validCurrent !== null ? Math.min(validPrevMin, validCurrent) : (validPrevMin ?? validCurrent)))
    : null;
  const validMax = rawStatus !== 'unknown'
    ? (Number.isFinite(raw.windowMax) && raw.windowMax > 0
      ? raw.windowMax
      : (validPrevMax !== null && validCurrent !== null ? Math.max(validPrevMax, validCurrent) : (validPrevMax ?? validCurrent)))
    : null;
  let status = 'unknown';
  if (rawStatus === 'high' || rawStatus === 'low') {
    status = rawStatus;
  } else if (rawStatus === 'normal' && validAvg !== null) {
    status = 'normal';
  }
  return {
    status,
    lookbackDays,
    windowAverage: validAvg,
    windowMin: validMin,
    windowMax: validMax,
    windowMinDate: raw.windowMinDate || '',
    windowMaxDate: raw.windowMaxDate || '',
    currentDate: raw.currentDate || '',
    prevMax: raw.prevMax ?? null,
    prevMin: raw.prevMin ?? null,
    source: raw.source || '',
  };
}

function buildRows(result, config, extremeMap = null) {
  const baseMeta = getCurrencyMeta(config.baseCurrency);
  return config.currencies.map((code) => {
    const meta = getCurrencyMeta(code);
    const rawRate = result.rates ? result.rates[code] : null;
    const displayRate = computeDisplayRate(rawRate, config.displayMode);
    const formattedRate = formatRate(displayRate);
    const ratioText = config.displayMode === 'from_base'
      ? `1 ${config.baseCurrency} = ${formattedRate} ${code}`
      : `1 ${code} = ${formattedRate} ${config.baseCurrency}`;
    const compactRateText = config.displayMode === 'from_base'
      ? `${formattedRate} ${code}`
      : `${formattedRate} ${baseMeta.symbol || config.baseCurrency}`;
    const extreme = extremeMap && typeof extremeMap === 'object'
      ? normalizeHistoryBadge(extremeMap[code], config.alertLookbackDays)
      : null;
    return {
      code,
      name: meta.name,
      symbol: meta.symbol,
      displayRate,
      formattedRate,
      ratioText,
      compactRateText,
      extreme,
    };
  });
}

function hasValidRowAverage(info) {
  return Boolean(
    info
    && info.status !== 'unknown'
    && Number.isFinite(info.windowAverage)
    && info.windowAverage > 0,
  );
}

function computeMaxAvgWidth(rows) {
  let maxLen = 2; // '--'
  for (const row of rows) {
    if (!row?.extreme) continue;
    if (hasValidRowAverage(row.extreme)) {
      maxLen = Math.max(maxLen, formatRate(row.extreme.windowAverage).length);
    }
  }
  return maxLen;
}

function hasValidRowRange(info) {
  return Boolean(
    info
    && info.status !== 'unknown'
    && Number.isFinite(info.windowMin)
    && info.windowMin > 0
    && Number.isFinite(info.windowMax)
    && info.windowMax > 0,
  );
}

function computeMaxRangeWidths(rows) {
  let maxMinWidth = 2;
  let maxAvgWidth = 2;
  let maxMaxWidth = 2;
  for (const row of rows) {
    const info = row?.extreme;
    if (!info) continue;
    if (hasValidRowAverage(info)) {
      maxAvgWidth = Math.max(maxAvgWidth, formatRate(info.windowAverage).length);
    }
    if (hasValidRowRange(info)) {
      maxMinWidth = Math.max(maxMinWidth, formatRate(info.windowMin).length);
      maxMaxWidth = Math.max(maxMaxWidth, formatRate(info.windowMax).length);
    }
  }
  return { maxMinWidth, maxAvgWidth, maxMaxWidth };
}

function makeExtremeOnlyBadge(info) {
  if (!info || (info.status !== 'high' && info.status !== 'low')) return null;
  const isHigh = info.status === 'high';
  const tone = PALETTE.extreme[info.status];
  return {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    padding: [2, 6, 2, 6],
    borderRadius: 999,
    backgroundColor: tone.bg,
    children: [
      makeText(
        `近${info.lookbackDays}日${isHigh ? '新高' : '新低'}`,
        { size: 8, weight: 'semibold' },
        tone.fg,
        { minScale: 0.78 },
      ),
    ],
  };
}

function makeLargeRangeLine(row, metrics, lookbackDays, widths) {
  const info = row?.extreme;
  const n = info?.lookbackDays || lookbackDays;
  const hasRange = hasValidRowRange(info);
  const hasAvg = hasValidRowAverage(info);
  const minStr = (hasRange ? formatRate(info.windowMin) : '--').padStart(widths.maxMinWidth, ' ');
  const avgStr = (hasAvg ? formatRate(info.windowAverage) : '--').padStart(widths.maxAvgWidth, ' ');
  const maxStr = (hasRange ? formatRate(info.windowMax) : '--').padStart(widths.maxMaxWidth, ' ');
  const rangeSize = metrics.rangeSize || 10;
  return {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    gap: 6,
    children: [
      makeText(
        `近${n}日`,
        { size: rangeSize, weight: 'medium' },
        PALETTE.muted,
        { minScale: 0.85 },
      ),
      { type: 'spacer' },
      makeText(
        `低 ${minStr} · 均 ${avgStr} · 高 ${maxStr}`,
        { size: rangeSize, weight: 'medium', family: 'Menlo' },
        (hasRange || hasAvg) ? PALETTE.secondary : PALETTE.extreme.unknown.fg,
        { textAlign: 'right', minScale: 0.76 },
      ),
    ],
  };
}

function makeHistoryBadgeGroup(info, variant = 'pill', maxAvgWidth = 2) {
  if (!info) return null;
  const isFull = variant === 'full';
  const isCompact = variant === 'compact';
  const n = info.lookbackDays;
  const hasValidAvg = hasValidRowAverage(info);
  const meanTone = hasValidAvg ? PALETTE.extreme.normal : PALETTE.extreme.unknown;
  const rawAvg = hasValidAvg ? formatRate(info.windowAverage) : '--';
  const paddedAvg = rawAvg.padStart(maxAvgWidth, ' ');

  const badgeSize = isFull ? 8.5 : (isCompact ? 7.5 : 8);
  const badgePadding = isFull ? [1.5, 4, 1.5, 4] : (isCompact ? [1, 3, 1, 3] : [1, 3.5, 1, 3.5]);
  const badgeMinScale = isCompact ? 0.7 : 0.75;
  const meanLabel = isCompact ? `均${paddedAvg}` : `均 ${paddedAvg}`;

  const badges = [
    {
      type: 'stack',
      direction: 'row',
      alignItems: 'center',
      padding: badgePadding,
      borderRadius: 999,
      backgroundColor: meanTone.bg,
      children: [
        makeText(
          meanLabel,
          { size: badgeSize, weight: 'medium', family: 'Menlo' },
          meanTone.fg,
          { minScale: badgeMinScale },
        ),
      ],
    },
  ];

  if (info.status === 'high' || info.status === 'low') {
    const isHigh = info.status === 'high';
    const tone = PALETTE.extreme[info.status];
    const extLabel = isCompact
      ? `${n}日${isHigh ? '高' : '低'}`
      : `近${n}日${isHigh ? '新高' : '新低'}`;

    badges.push({
      type: 'stack',
      direction: 'row',
      alignItems: 'center',
      padding: badgePadding,
      borderRadius: 999,
      backgroundColor: tone.bg,
      children: [
        makeText(
          extLabel,
          { size: badgeSize, weight: 'semibold' },
          tone.fg,
          { minScale: badgeMinScale },
        ),
      ],
    });
  }

  return {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    gap: 3,
    children: badges,
  };
}

function makeText(text, font, textColor, extra = {}) {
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

function makeStatusBadge(result, compact = false) {
  const tone = PALETTE.status[result.status] || PALETTE.status.error;
  return {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    padding: compact ? [2, 6, 2, 6] : [3, 7, 3, 7],
    borderRadius: 999,
    backgroundColor: tone.bg,
    children: [
      makeText(
        result.cacheLabel,
        { size: compact ? 10 : 'caption2', weight: 'semibold' },
        tone.fg,
      ),
    ],
  };
}

function formatFooterTime(result) {
  if (result.fetchedAt) {
    return formatUtc8DateTime(result.fetchedAt, false);
  }
  if (result.rateUpdatedAt) {
    return formatUtc8DateTime(result.rateUpdatedAt, false);
  }
  if (result.rateDate) {
    return result.rateDate;
  }
  return '--';
}

function buildSubtitle(config) {
  const baseMeta = getCurrencyMeta(config.baseCurrency);
  return config.displayMode === 'from_base'
    ? `1 ${baseMeta.name}(${config.baseCurrency}) 兑换`
    : `兑${baseMeta.name}(${config.baseCurrency})`;
}

function renderAccessoryInline(result, config, rows) {
  const first = rows[0];
  let text = `${config.widgetTitle}: 暂无数据`;
  if (result.status === 'error' || !first) {
    text = `${config.widgetTitle}: 接口异常`;
  } else if (result.isStale) {
    text = `${first.code} ${first.formattedRate} ${config.baseCurrency} (离线缓存)`;
  } else {
    let extSuffix = '';
    if (first.extreme) {
      const hasValidAvg = first.extreme.status !== 'unknown'
        && Number.isFinite(first.extreme.windowAverage)
        && first.extreme.windowAverage > 0;
      const avgPart = hasValidAvg ? `均${formatRate(first.extreme.windowAverage)}` : '均--';
      if (first.extreme.status === 'high' || first.extreme.status === 'low') {
        const extPart = `近${first.extreme.lookbackDays}日${first.extreme.status === 'high' ? '新高' : '新低'}`;
        extSuffix = hasValidAvg ? ` (${extPart}·${avgPart})` : ` (${extPart})`;
      } else {
        extSuffix = ` (${avgPart})`;
      }
    }
    text = `${first.ratioText}${extSuffix}`;
  }
  return {
    type: 'widget',
    refreshAfter: new Date(result.refreshAfterMs).toISOString(),
    children: [
      makeText(text, { size: 'caption1', weight: 'medium' }, PALETTE.primary),
    ],
  };
}

function renderAccessoryCircular(result, config, rows) {
  const first = rows[0];
  const topText = first ? first.code : 'FX';
  const bottomText = result.status === 'error' || !first ? '异常' : first.formattedRate;
  return {
    type: 'widget',
    padding: 4,
    refreshAfter: new Date(result.refreshAfterMs).toISOString(),
    children: [
      {
        type: 'stack',
        direction: 'column',
        alignItems: 'center',
        gap: 1,
        children: [
          makeText(topText, { size: 'caption2', weight: 'bold' }, PALETTE.accent),
          makeText(bottomText, { size: 'caption2', weight: 'semibold' }, PALETTE.primary, { minScale: 0.6 }),
        ],
      },
    ],
  };
}

function renderAccessoryRectangular(result, config, rows) {
  const visible = rows.slice(0, 2);
  const maxRateWidth = Math.max(1, ...visible.map((r) => r.formattedRate.length));
  const maxAvgWidth = computeMaxAvgWidth(visible);
  const children = [
    {
      type: 'stack',
      direction: 'row',
      alignItems: 'center',
      gap: 4,
      children: [
        makeText(`${config.widgetTitle}·${config.baseCurrency}`, { size: 'caption2', weight: 'bold' }, PALETTE.primary),
        { type: 'spacer' },
        makeText(result.cacheLabel, { size: 'caption2', weight: 'semibold' }, (PALETTE.status[result.status] || PALETTE.status.error).fg),
      ],
    },
  ];

  if (result.status === 'error') {
    children.push(makeText('接口异常且无缓存，稍后自动重试', { size: 'caption2' }, PALETTE.secondary, { maxLines: 2 }));
  } else {
    for (const row of visible) {
      children.push({
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        gap: 3,
        children: [
          makeText(row.name, { size: 'caption2', weight: 'medium' }, PALETTE.secondary),
          makeText(row.code, { size: 10, weight: 'medium', family: 'Menlo' }, PALETTE.secondary, { minScale: 1 }),
          ...(row.extreme
            ? (() => {
              const hasValidAvg = hasValidRowAverage(row.extreme);
              const avgStr = (hasValidAvg ? formatRate(row.extreme.windowAverage) : '--').padStart(maxAvgWidth, ' ');
              const nodes = [
                makeText(
                  `均${avgStr}`,
                  { size: 8, weight: 'medium', family: 'Menlo' },
                  (hasValidAvg ? PALETTE.extreme.normal : PALETTE.extreme.unknown).fg,
                  { minScale: 0.7 },
                ),
              ];
              if (row.extreme.status === 'high' || row.extreme.status === 'low') {
                nodes.push(
                  makeText(
                    `${row.extreme.lookbackDays}日${row.extreme.status === 'high' ? '高' : '低'}`,
                    { size: 8, weight: 'semibold' },
                    PALETTE.extreme[row.extreme.status].fg,
                    { minScale: 0.7 },
                  ),
                );
              }
              return nodes;
            })()
            : []),
          { type: 'spacer' },
          makeText(
            row.formattedRate.padStart(maxRateWidth, ' '),
            { size: 11, weight: 'semibold', family: 'Menlo' },
            PALETTE.primary,
            { textAlign: 'right', minScale: 0.85 },
          ),
        ],
      });
    }
  }

  return {
    type: 'widget',
    padding: 6,
    gap: 3,
    refreshAfter: new Date(result.refreshAfterMs).toISOString(),
    children,
  };
}

function measureTextUnits(text) {
  let units = 0;
  for (const ch of String(text || '')) {
    units += /[\u3000-\u9FFF\uFF00-\uFFEF]/.test(ch) ? 1 : 0.6;
  }
  return units;
}

function computeNameColumnWidth(rows, fontSize, maxUnits = 4.5) {
  const maxLen = rows.reduce((best, r) => Math.max(best, measureTextUnits(r.name)), 2);
  const clamped = Math.min(maxUnits, Math.max(2, maxLen));
  return Math.ceil(clamped * fontSize + 4);
}

export function buildAlignedRatioText(row, config, maxRateWidth) {
  const paddedRate = String(row.formattedRate).padStart(maxRateWidth, ' ');
  return config.displayMode === 'from_base'
    ? `1 ${config.baseCurrency} = ${paddedRate} ${row.code}`
    : `1 ${row.code} = ${paddedRate} ${config.baseCurrency}`;
}

function makeFixedNameCell(name, fontSize, width, weight = 'semibold', color = PALETTE.primary) {
  return {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    width,
    children: [
      makeText(name, { size: fontSize, weight }, color),
      { type: 'spacer' },
    ],
  };
}

/**
 * 根据小组件尺寸与货币数量动态计算自适应排版参数。
 */
export function resolveLayoutMetrics(family, rowCount) {
  const count = Math.max(1, Number(rowCount) || 1);

  if (family === 'systemSmall') {
    const visibleCount = Math.min(count, 6);
    const presets = {
      1: { codeSize: 15, nameSize: 12, rateSize: 15, rowGap: 0, cardPadV: 24, cardPadH: 10, widgetPad: [10, 12, 10, 12], widgetGap: 5, headerTitleSize: 12.5, iconSize: 13, footerSize: 10 },
      2: { codeSize: 13.5, nameSize: 11.5, rateSize: 13.5, rowGap: 10, cardPadV: 14, cardPadH: 10, widgetPad: [10, 12, 10, 12], widgetGap: 5, headerTitleSize: 12.5, iconSize: 13, footerSize: 10 },
      3: { codeSize: 12.5, nameSize: 11, rateSize: 12.5, rowGap: 6, cardPadV: 9, cardPadH: 9, widgetPad: [10, 12, 10, 12], widgetGap: 4, headerTitleSize: 12, iconSize: 13, footerSize: 10 },
      4: { codeSize: 11.5, nameSize: 10.5, rateSize: 11.5, rowGap: 4, cardPadV: 6, cardPadH: 8, widgetPad: [10, 12, 10, 12], widgetGap: 4, headerTitleSize: 12, iconSize: 13, footerSize: 10 },
      5: { codeSize: 10.5, nameSize: 9.5, rateSize: 10.5, rowGap: 2.5, cardPadV: 4.5, cardPadH: 8, widgetPad: [9, 11, 9, 11], widgetGap: 3.5, headerTitleSize: 11.5, iconSize: 12, footerSize: 9.5 },
      6: { codeSize: 9.5, nameSize: 9, rateSize: 9.5, rowGap: 1.5, cardPadV: 3.5, cardPadH: 8, widgetPad: [8, 10, 8, 10], widgetGap: 3, headerTitleSize: 11, iconSize: 12, footerSize: 9 },
    };
    return {
      maxRows: 6,
      columns: 1,
      separateCards: false,
      ...presets[visibleCount],
    };
  }

  if (family === 'systemLarge' || family === 'systemExtraLarge') {
    const visibleCount = Math.min(count, 14);
    if (visibleCount <= 4) {
      return {
        maxRows: 14,
        columns: 1,
        separateCards: true,
        nameSize: 14,
        codeSize: 12,
        rateSize: 14,
        rangeSize: 10,
        innerGap: 4,
        rowGap: 8,
        cardPadV: 8,
        cardPadH: 12,
        widgetPad: 12,
        widgetGap: 6,
        headerTitleSize: 15,
        iconSize: 16,
        footerSize: 10,
      };
    }
    if (visibleCount === 5) {
      return {
        maxRows: 14,
        columns: 1,
        separateCards: true,
        nameSize: 14,
        codeSize: 12,
        rateSize: 14,
        rangeSize: 10,
        innerGap: 4,
        rowGap: 6,
        cardPadV: 6,
        cardPadH: 12,
        widgetPad: 12,
        widgetGap: 6,
        headerTitleSize: 15,
        iconSize: 16,
        footerSize: 10,
      };
    }
    if (visibleCount === 6) {
      return {
        maxRows: 14,
        columns: 1,
        separateCards: true,
        nameSize: 14,
        codeSize: 12,
        rateSize: 14,
        rangeSize: 10,
        innerGap: 2,
        rowGap: 4,
        cardPadV: 4,
        cardPadH: 12,
        widgetPad: 12,
        widgetGap: 6,
        headerTitleSize: 15,
        iconSize: 16,
        footerSize: 10,
      };
    }
    if (visibleCount <= 8) {
      return {
        maxRows: 14,
        columns: 1,
        separateCards: false,
        nameSize: 12,
        codeSize: 10,
        rateSize: 12,
        rangeSize: 10,
        innerGap: 2,
        rowGap: 4,
        cardPadV: 6,
        cardPadH: 12,
        widgetPad: 12,
        widgetGap: 6,
        headerTitleSize: 14,
        iconSize: 16,
        footerSize: 10,
      };
    }
    if (visibleCount <= 10) {
      return {
        maxRows: 14,
        columns: 1,
        separateCards: false,
        nameSize: 12,
        codeSize: 10,
        rateSize: 12,
        rangeSize: 8,
        innerGap: 0,
        rowGap: 2,
        cardPadV: 4,
        cardPadH: 12,
        widgetPad: 12,
        widgetGap: 6,
        headerTitleSize: 14,
        iconSize: 16,
        footerSize: 10,
      };
    }
    return {
      maxRows: 14,
      columns: 1,
      separateCards: false,
      nameSize: 11,
      codeSize: 10,
      rateSize: 11,
      rangeSize: 8,
      innerGap: 0,
      rowGap: 3,
      cardPadV: 6,
      cardPadH: 10,
      widgetPad: 12,
      widgetGap: 6,
      headerTitleSize: 14,
      iconSize: 15,
      footerSize: 10,
    };
  }

  // systemMedium：1-6 种单列自适应铺满，7-10 种自动切换为双列网格
  const visibleCount = Math.min(count, 10);
  if (visibleCount <= 6) {
    const presets = {
      1: { nameSize: 17, codeSize: 13, rateSize: 17, rowGap: 0, cardPadV: 28, cardPadH: 12, widgetPad: [10, 14, 10, 14], widgetGap: 6, headerTitleSize: 13.5, iconSize: 14, footerSize: 10 },
      2: { nameSize: 15, codeSize: 12, rateSize: 15, rowGap: 14, cardPadV: 18, cardPadH: 12, widgetPad: [10, 14, 10, 14], widgetGap: 6, headerTitleSize: 13.5, iconSize: 14, footerSize: 10 },
      3: { nameSize: 14, codeSize: 11.5, rateSize: 14, rowGap: 9, cardPadV: 12, cardPadH: 11, widgetPad: [10, 14, 10, 14], widgetGap: 5, headerTitleSize: 13, iconSize: 14, footerSize: 10 },
      4: { nameSize: 13, codeSize: 10.5, rateSize: 12.5, rowGap: 6, cardPadV: 9, cardPadH: 11, widgetPad: [10, 14, 10, 14], widgetGap: 5, headerTitleSize: 13, iconSize: 14, footerSize: 10 },
      5: { nameSize: 12.5, codeSize: 10.5, rateSize: 12, rowGap: 4, cardPadV: 6, cardPadH: 10, widgetPad: [10, 14, 10, 14], widgetGap: 5, headerTitleSize: 13, iconSize: 14, footerSize: 10 },
      6: { nameSize: 11, codeSize: 9.5, rateSize: 10.5, rowGap: 2, cardPadV: 4, cardPadH: 10, widgetPad: [8, 13, 8, 13], widgetGap: 4, headerTitleSize: 12.5, iconSize: 13, footerSize: 9.5 },
    };
    return {
      maxRows: 10,
      columns: 1,
      separateCards: false,
      ...presets[visibleCount],
    };
  }

  if (visibleCount <= 8) {
    return {
      maxRows: 10,
      columns: 2,
      separateCards: false,
      nameSize: 11.5,
      codeSize: 9.5,
      rateSize: 11,
      rowGap: 5,
      colGap: 10,
      cardPadV: 6,
      cardPadH: 10,
      widgetPad: [9, 13, 9, 13],
      widgetGap: 4,
      headerTitleSize: 13,
      iconSize: 14,
      footerSize: 10,
    };
  }

  return {
    maxRows: 10,
    columns: 2,
    separateCards: false,
    nameSize: 10.5,
    codeSize: 9,
    rateSize: 10,
    rowGap: 3,
    colGap: 10,
    cardPadV: 4.5,
    cardPadH: 10,
    widgetPad: [8, 13, 8, 13],
    widgetGap: 4,
    headerTitleSize: 12.5,
    iconSize: 13,
    footerSize: 9.5,
  };
}

function makeGridCell(row, metrics, nameWidth, maxRateWidth, maxAvgWidth, stackedHistory = false) {
  if (!row) {
    return {
      type: 'stack',
      direction: 'row',
      alignItems: 'center',
      children: [{ type: 'spacer' }],
    };
  }
  const topRow = {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    gap: 4,
    children: [
      makeFixedNameCell(row.name, metrics.nameSize, nameWidth),
      makeText(row.code, { size: metrics.codeSize, weight: 'medium', family: 'Menlo' }, PALETTE.secondary, { minScale: 1 }),
      { type: 'spacer' },
      makeText(
        row.formattedRate.padStart(maxRateWidth, ' '),
        { size: metrics.rateSize, weight: 'semibold', family: 'Menlo' },
        PALETTE.accent,
        { textAlign: 'right', minScale: 0.9 },
      ),
    ],
  };
  if (!stackedHistory) {
    return topRow;
  }
  const badgeGroup = makeHistoryBadgeGroup(row.extreme, 'compact', maxAvgWidth);
  if (!badgeGroup) {
    return topRow;
  }
  return {
    type: 'stack',
    direction: 'column',
    gap: 1.5,
    children: [
      topRow,
      {
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        children: [badgeGroup, { type: 'spacer' }],
      },
    ],
  };
}

function renderStandardWidget(result, config, rows, family) {
  const isSmall = family === 'systemSmall';
  const isLarge = family === 'systemLarge' || family === 'systemExtraLarge';
  const isExtraLarge = family === 'systemExtraLarge';
  const baseMetrics = resolveLayoutMetrics(family, rows.length);
  const hasAnyHistory = rows.some((r) => Boolean(r.extreme));

  // 小尺寸或双列模式在展示历史均值/极值时使用双行单元，控制最大行数防止纵向裁切
  const effectiveMaxRows = hasAnyHistory
    ? (isSmall ? Math.min(baseMetrics.maxRows, 4) : (baseMetrics.columns === 2 ? Math.min(baseMetrics.maxRows, 8) : baseMetrics.maxRows))
    : baseMetrics.maxRows;
  const visibleRows = rows.slice(0, effectiveMaxRows);
  const metrics = resolveLayoutMetrics(family, visibleRows.length);
  const hasVisibleHistory = visibleRows.some((r) => Boolean(r.extreme));
  const hasVisibleExtreme = visibleRows.some((r) => r.extreme && (r.extreme.status === 'high' || r.extreme.status === 'low'));

  const useLargeRangeLines = isLarge && hasVisibleHistory && visibleRows.length <= 10;

  // 同卡片内所有行使用统一字号与间距，避免仅极值行因宽度不足单独缩小造成右侧汇率列漂移
  const rowGapH = hasVisibleHistory ? 4 : 6;
  const effectiveRateSize = (!hasVisibleExtreme || useLargeRangeLines)
    ? metrics.rateSize
    : family === 'systemMedium' && metrics.columns === 1
      ? Math.min(metrics.rateSize, 11)
      : family === 'systemLarge' && !isExtraLarge
        ? Math.min(metrics.rateSize, 11.5)
        : metrics.rateSize;
  const effectiveWidgetPad = family === 'systemMedium' && hasVisibleHistory && Array.isArray(metrics.widgetPad)
    ? [metrics.widgetPad[0], Math.min(metrics.widgetPad[1], 12), metrics.widgetPad[2], Math.min(metrics.widgetPad[3], 12)]
    : metrics.widgetPad;
  const subtitle = buildSubtitle(config);
  const footerTime = formatFooterTime(result);

  const header = {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    gap: isSmall ? 5 : 6,
    children: [
      {
        type: 'image',
        src: 'sf-symbol:dollarsign.arrow.circlepath',
        color: PALETTE.accent,
        width: metrics.iconSize,
        height: metrics.iconSize,
      },
      makeText(
        isSmall ? config.widgetTitle : `${config.widgetTitle} · ${subtitle}`,
        { size: metrics.headerTitleSize, weight: 'bold' },
        PALETTE.primary,
      ),
      { type: 'spacer' },
      makeStatusBadge(result, !isLarge),
    ],
  };

  const maxRateWidth = Math.max(1, ...visibleRows.map((r) => r.formattedRate.length));
  const maxAvgWidth = computeMaxAvgWidth(visibleRows);
  const rangeWidths = computeMaxRangeWidths(visibleRows);
  const nameWidth = computeNameColumnWidth(
    visibleRows,
    metrics.nameSize,
    metrics.columns === 2 ? 3.2 : (isSmall ? 3.5 : 4.5),
  );

  let body;
  if (result.status === 'error') {
    body = {
      type: 'stack',
      direction: 'column',
      gap: 6,
      padding: [10, 12, 10, 12],
      borderRadius: 12,
      backgroundColor: PALETTE.cardBg,
      children: [
        makeText('汇率获取失败，暂无可用缓存', { size: isSmall ? 12 : 13, weight: 'semibold' }, PALETTE.status.error.fg),
        makeText(
          result.errorSummary || '请检查网络连接或策略组设置后重试',
          { size: isSmall ? 11 : 12 },
          PALETTE.secondary,
          { maxLines: isSmall ? 3 : 2 },
        ),
      ],
    };
  } else if (isSmall) {
    const codeWidth = Math.ceil(3 * metrics.codeSize * 0.65 + 4);
    const rowNodes = visibleRows.map((row) => {
      const topLine = {
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        gap: 4,
        children: [
          {
            type: 'stack',
            direction: 'row',
            alignItems: 'center',
            width: codeWidth,
            children: [
              makeText(row.code, { size: metrics.codeSize, weight: 'bold', family: 'Menlo' }, PALETTE.primary, { minScale: 1 }),
              { type: 'spacer' },
            ],
          },
          makeText(row.name, { size: metrics.nameSize, weight: 'regular' }, PALETTE.secondary),
          { type: 'spacer' },
          makeText(
            row.formattedRate.padStart(maxRateWidth, ' '),
            { size: metrics.rateSize, weight: 'semibold', family: 'Menlo' },
            PALETTE.accent,
            { textAlign: 'right', minScale: 0.9 },
          ),
        ],
      };
      if (!hasVisibleHistory) return topLine;
      const badgeGroup = makeHistoryBadgeGroup(row.extreme, 'compact', maxAvgWidth);
      if (!badgeGroup) return topLine;
      return {
        type: 'stack',
        direction: 'column',
        gap: 1.5,
        children: [
          topLine,
          {
            type: 'stack',
            direction: 'row',
            alignItems: 'center',
            children: [badgeGroup, { type: 'spacer' }],
          },
        ],
      };
    });

    body = {
      type: 'stack',
      direction: 'column',
      gap: hasVisibleHistory ? Math.max(2, metrics.rowGap - 1.5) : metrics.rowGap,
      padding: [
        hasVisibleHistory ? Math.max(4, metrics.cardPadV - 1.5) : metrics.cardPadV,
        metrics.cardPadH,
        hasVisibleHistory ? Math.max(4, metrics.cardPadV - 1.5) : metrics.cardPadV,
        metrics.cardPadH,
      ],
      borderRadius: 10,
      backgroundColor: PALETTE.cardBg,
      children: rowNodes,
    };
  } else if (metrics.columns === 2) {
    const gridRows = [];
    for (let i = 0; i < visibleRows.length; i += 2) {
      gridRows.push({
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        gap: metrics.colGap,
        children: [
          makeGridCell(visibleRows[i], metrics, nameWidth, maxRateWidth, maxAvgWidth, hasVisibleHistory),
          makeGridCell(visibleRows[i + 1] || null, metrics, nameWidth, maxRateWidth, maxAvgWidth, hasVisibleHistory),
        ],
      });
    }

    body = {
      type: 'stack',
      direction: 'column',
      gap: hasVisibleHistory ? Math.max(2.5, metrics.rowGap - 1) : metrics.rowGap,
      padding: [
        hasVisibleHistory ? Math.max(4, metrics.cardPadV - 1) : metrics.cardPadV,
        metrics.cardPadH,
        hasVisibleHistory ? Math.max(4, metrics.cardPadV - 1) : metrics.cardPadV,
        metrics.cardPadH,
      ],
      borderRadius: 10,
      backgroundColor: PALETTE.cardBg,
      children: gridRows,
    };
  } else if (useLargeRangeLines) {
    const rowBlocks = visibleRows.map((row) => {
      const extBadge = makeExtremeOnlyBadge(row.extreme);
      const topLine = {
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        gap: 6,
        children: [
          makeFixedNameCell(row.name, metrics.nameSize, nameWidth),
          makeText(row.code, { size: metrics.codeSize, weight: 'medium', family: 'Menlo' }, PALETTE.secondary, { minScale: 1 }),
          ...(extBadge ? [extBadge] : []),
          { type: 'spacer' },
          makeText(
            buildAlignedRatioText(row, config, maxRateWidth),
            { size: effectiveRateSize, weight: 'semibold', family: 'Menlo' },
            PALETTE.accent,
            { textAlign: 'right', minScale: 0.88 },
          ),
        ],
      };
      const rangeLine = makeLargeRangeLine(row, metrics, config.alertLookbackDays, rangeWidths);
      if (metrics.separateCards) {
        return {
          type: 'stack',
          direction: 'column',
          gap: metrics.innerGap ?? 2,
          padding: [metrics.cardPadV, metrics.cardPadH, metrics.cardPadV, metrics.cardPadH],
          borderRadius: 10,
          backgroundColor: PALETTE.cardBg,
          children: [topLine, rangeLine],
        };
      }
      return {
        type: 'stack',
        direction: 'column',
        gap: metrics.innerGap ?? 2,
        children: [topLine, rangeLine],
      };
    });

    body = metrics.separateCards
      ? {
        type: 'stack',
        direction: 'column',
        gap: metrics.rowGap,
        children: rowBlocks,
      }
      : {
        type: 'stack',
        direction: 'column',
        gap: metrics.rowGap,
        padding: [metrics.cardPadV, metrics.cardPadH, metrics.cardPadV, metrics.cardPadH],
        borderRadius: 10,
        backgroundColor: PALETTE.cardBg,
        children: rowBlocks,
      };
  } else if (metrics.separateCards) {
    const rowNodes = visibleRows.map((row) => {
      const badgeGroup = makeHistoryBadgeGroup(row.extreme, 'full', maxAvgWidth);
      return {
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        gap: rowGapH,
        padding: [metrics.cardPadV, metrics.cardPadH, metrics.cardPadV, metrics.cardPadH],
        borderRadius: 10,
        backgroundColor: PALETTE.cardBg,
        children: [
          makeFixedNameCell(row.name, metrics.nameSize, nameWidth),
          makeText(row.code, { size: metrics.codeSize, weight: 'medium', family: 'Menlo' }, PALETTE.secondary, { minScale: 1 }),
          ...(badgeGroup ? [badgeGroup] : []),
          { type: 'spacer' },
          makeText(
            buildAlignedRatioText(row, config, maxRateWidth),
            { size: effectiveRateSize, weight: 'semibold', family: 'Menlo' },
            PALETTE.accent,
            { textAlign: 'right', minScale: 0.9 },
          ),
        ],
      };
    });

    body = {
      type: 'stack',
      direction: 'column',
      gap: metrics.rowGap,
      children: rowNodes,
    };
  } else {
    const rowNodes = visibleRows.map((row) => {
      const badgeGroup = makeHistoryBadgeGroup(row.extreme, isLarge ? 'full' : 'pill', maxAvgWidth);
      return {
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        gap: rowGapH,
        children: [
          makeFixedNameCell(row.name, metrics.nameSize, nameWidth),
          makeText(row.code, { size: metrics.codeSize, weight: 'medium', family: 'Menlo' }, PALETTE.secondary, { minScale: 1 }),
          ...(badgeGroup ? [badgeGroup] : []),
          { type: 'spacer' },
          makeText(
            buildAlignedRatioText(row, config, maxRateWidth),
            { size: effectiveRateSize, weight: 'semibold', family: 'Menlo' },
            PALETTE.accent,
            { textAlign: 'right', minScale: 0.9 },
          ),
        ],
      };
    });

    body = {
      type: 'stack',
      direction: 'column',
      gap: metrics.rowGap,
      padding: [metrics.cardPadV, metrics.cardPadH, metrics.cardPadV, metrics.cardPadH],
      borderRadius: 10,
      backgroundColor: PALETTE.cardBg,
      children: rowNodes,
    };
  }

  const truncationSuffix = rows.length > visibleRows.length
    ? ` · 显示 ${visibleRows.length}/${rows.length} 种`
    : '';
  const allUnknownHistory = hasVisibleHistory && visibleRows.every((r) => !r.extreme || r.extreme.status === 'unknown');
  const extremePrefix = !hasVisibleHistory
    ? ''
    : allUnknownHistory
      ? `近${config.alertLookbackDays}日历史不足 · `
      : (useLargeRangeLines
        ? `近${config.alertLookbackDays}日区间 · `
        : `近${config.alertLookbackDays}日极值/均值 · `);

  const footerText = result.isStale
    ? `离线缓存 · 原更新 ${footerTime} · 网络异常已回退`
    : result.status === 'error'
      ? `将于 ${FALLBACK_RETRY_MINUTES} 分钟后自动重试`
      : isSmall
        ? `${config.baseCurrency} · ${footerTime}${truncationSuffix}`
        : (result.syncConfigured && useLargeRangeLines
          ? `${extremePrefix}${result.sourceShortName || '未知'} · ${footerTime}${truncationSuffix}`
          : `${extremePrefix}数据源: ${result.sourceShortName || '未知'} · 更新: ${footerTime} · 每${config.refreshMinutes}分钟${truncationSuffix}`);

  const syncLabel = result.syncConfigured
    ? (result.syncStatus === 'synced'
      ? (isSmall ? 'Davflare' : 'Davflare 已同步')
      : result.syncStatus === 'unauthorized'
        ? (isSmall ? '未授权' : 'Davflare 未授权')
        : (isSmall ? 'Davflare' : 'Davflare 同步'))
    : '';
  const footer = {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    children: [
      makeText(
        footerText,
        { size: metrics.footerSize },
        result.isStale ? PALETTE.status.cache_stale.fg : PALETTE.muted,
      ),
      { type: 'spacer' },
      ...(syncLabel ? [makeText(
        syncLabel,
        { size: metrics.footerSize },
        result.syncStatus === 'unauthorized' ? PALETTE.status.error.fg : PALETTE.muted,
        { textAlign: 'right' },
      )] : []),
    ],
  };

  return {
    type: 'widget',
    padding: effectiveWidgetPad,
    gap: metrics.widgetGap,
    backgroundColor: PALETTE.widgetBg,
    refreshAfter: new Date(result.refreshAfterMs).toISOString(),
    children: [header, body, { type: 'spacer' }, footer],
  };
}

/**
 * 根据查询结果与 Egern 小组件尺寸渲染 Widget DSL。
 */
export function renderWidget(result, config, widgetFamily = 'systemMedium', extremeMap = null) {
  const rows = buildRows(result, config, extremeMap);
  if (widgetFamily === 'accessoryInline') {
    return renderAccessoryInline(result, config, rows);
  }
  if (widgetFamily === 'accessoryCircular') {
    return renderAccessoryCircular(result, config, rows);
  }
  if (widgetFamily === 'accessoryRectangular') {
    return renderAccessoryRectangular(result, config, rows);
  }
  return renderStandardWidget(result, config, rows, widgetFamily);
}

export default async function (ctx = {}) {
  const mode = ctx?.env?.MODE;
  const nowMs = Date.now();
  if (mode === 'alert-check') {
    return runAlertCheck(ctx, { manual: false, nowMs });
  }
  if (mode === 'alert-manual') {
    const report = await runAlertCheck(ctx, { manual: true, nowMs });
    return renderAlertSummaryWidget(report, nowMs);
  }
  const config = parseConfig(ctx.env || {});
  const result = await loadRates(ctx, config, nowMs);
  const extremeMap = await loadExtremeMap(ctx, config, nowMs);
  const family = ctx.widgetFamily || 'systemMedium';
  return renderWidget(result, config, family, extremeMap);
}
