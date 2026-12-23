const DEFAULT_BASE = 'https://app-api.yangjibao.com';
const DEFAULT_SIGNING_SECRET = 'Zk0w9mX7IKFGo5qp5jyDwJKnU7ZJZZJwGhs5myg4vlv4lKEHFKxGe6jlb84KOLkx';
const CACHE_KEY = 'yjb-fund-widget-cache-v2';
const AUTH_STORAGE_KEY = 'yjb-fund-auth-v1';
const CAPTURE_NOTICE_KEY = 'yjb-fund-capture-notice-v1';
const SYNC_STATUS_KEY = 'yjb-fund-sync-status-v1';
const SYNC_MODULE_ID = 'yjb-fund';
const DEFAULT_SYNC_URL = 'https://davflare.anixuan.org';
const SYNC_SCHEMA_VERSION = 1;
const SYNC_HTTP_TIMEOUT_MS = 8000;
const CACHE_TTL_SECONDS = 60 * 60 * 24;
const OPEN_REFRESH_SECONDS = 60;
const FAST_RECOVERY_REFRESH_SECONDS = 30;
const POST_MARKET_SETTLE_REFRESH_SECONDS = 5 * 60;
const CLOSED_REFRESH_SECONDS = 15 * 60;
const ERROR_REFRESH_SECONDS = 5 * 60;
const MIN_REFRESH_SECONDS = 15;
const MAX_REFRESH_SECONDS = 3600;
const QUOTE_CONCURRENCY = 3;
const QUOTE_ATTEMPTS = 2;
const QUOTE_RETRY_DELAY_MS = 180;
const HTTP_TIMEOUT_MS = 12000;
const FETCH_DEADLINE_MS = 55000;
const QUOTE_STALE_AFTER_SECONDS = 10 * 60;

const THEME = {
  bgGradient: {
    type: 'linear',
    colors: ['#141926', '#0E131E', '#0A0D16'],
    stops: [0, 0.55, 1],
    startPoint: { x: 0, y: 0 },
    endPoint: { x: 1, y: 1 },
  },
  primary: '#F8FAFC',
  secondary: '#94A3B8',
  tertiary: '#64748B',
  positive: '#FF6B6B',
  negative: '#3DD68C',
  neutral: '#CBD5E1',
  accent: '#60A5FA',
  warning: '#FBBF24',
  disabledText: '#7C879B',
  cardBg: '#FFFFFF0D',
  cardBgAlt: '#FFFFFF12',
  cardBorder: '#FFFFFF18',
  divider: '#FFFFFF14',
  heroBgPositive: '#FF6B6B16',
  heroBorderPositive: '#FF6B6B38',
  heroBgNegative: '#3DD68C16',
  heroBorderNegative: '#3DD68C38',
  heroBgNeutral: '#FFFFFF0E',
  heroBorderNeutral: '#FFFFFF1A',
  pillPositiveBg: '#FF6B6B1E',
  pillNegativeBg: '#3DD68C1E',
  pillNeutralBg: '#FFFFFF12',
  disabledBg: '#FFFFFF0A',
  disabledBorder: '#FFFFFF16',
  noticeBg: '#FBBF2416',
  noticeBorder: '#FBBF2438',
};

function text(value, size, weight, color, maxLines = 1, minScale = 0.7, extra = null) {
  const font = { size, weight };
  const node = {
    type: 'text',
    text: String(value),
    font,
    textColor: color,
    maxLines,
    minScale,
  };
  if (extra && typeof extra === 'object') {
    const rest = { ...extra };
    if (rest.fontFamily) {
      font.family = rest.fontFamily;
      delete rest.fontFamily;
    }
    Object.assign(node, rest);
  }
  return node;
}

function symbol(name, size, color) {
  return {
    type: 'image',
    src: `sf-symbol:${name}`,
    width: size,
    height: size,
    color,
  };
}

function round2(value) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  const sign = number < 0 ? -1 : 1;
  const rounded = sign * (Math.round((Math.abs(number) + Number.EPSILON) * 100) / 100);
  return Object.is(rounded, -0) || Math.abs(rounded) < 1e-9 ? 0 : rounded;
}

function metricTone(value) {
  const rounded = round2(value);
  if (rounded === null || rounded === 0) return 'neutral';
  return rounded > 0 ? 'positive' : 'negative';
}

function effectiveRowMetric(row) {
  if (!row || typeof row !== 'object') return null;
  const amount = round2(row.dailyChangeAmount);
  const pct = round2(row.dailyChangePct);
  if (amount !== null && amount !== 0) return amount;
  if (pct !== null && pct !== 0) return pct;
  return amount ?? pct;
}

function pillBgFor(value) {
  const tone = metricTone(value);
  if (tone === 'positive') return THEME.pillPositiveBg;
  if (tone === 'negative') return THEME.pillNegativeBg;
  return THEME.pillNeutralBg;
}

function statusStyleFor(dataStatus) {
  if (dataStatus === 'live') {
    return {
      color: '#3DD68C',
      bg: '#3DD68C1A',
      border: '#3DD68C40',
      icon: 'bolt.fill',
    };
  }
  if (dataStatus === 'partial') {
    return {
      color: '#FBBF24',
      bg: '#FBBF241A',
      border: '#FBBF2440',
      icon: 'clock.fill',
    };
  }
  if (dataStatus === 'delayed') {
    return {
      color: '#F59E0B',
      bg: '#F59E0B1A',
      border: '#F59E0B3D',
      icon: 'clock.arrow.circlepath',
    };
  }
  if (dataStatus === 'expired') {
    return {
      color: '#FBBF24',
      bg: '#FBBF241A',
      border: '#FBBF2440',
      icon: 'clock.badge.exclamationmark',
    };
  }
  if (dataStatus === 'error' || dataStatus === 'quote-error') {
    return {
      color: '#FF6B6B',
      bg: '#FF6B6B1A',
      border: '#FF6B6B40',
      icon: 'exclamationmark.triangle.fill',
    };
  }
  if (dataStatus === 'loading') {
    return {
      color: '#60A5FA',
      bg: '#60A5FA1A',
      border: '#60A5FA40',
      icon: 'arrow.triangle.2.circlepath',
    };
  }
  if (dataStatus === 'closed') {
    return {
      color: '#94A3B8',
      bg: '#FFFFFF10',
      border: '#FFFFFF1C',
      icon: 'moon.fill',
    };
  }
  return {
    color: '#94A3B8',
    bg: '#FFFFFF10',
    border: '#FFFFFF1C',
    icon: 'tray',
  };
}

function tokenStyleFor(tokenState) {
  const status = tokenState && tokenState.status;
  if (status === 'success') return { color: '#3DD68C', icon: 'checkmark.shield.fill' };
  if (status === 'missing') return { color: '#FBBF24', icon: 'key.fill' };
  if (status === 'invalid') return { color: '#FF6B6B', icon: 'exclamationmark.shield.fill' };
  if (status === 'error') return { color: '#FF6B6B', icon: 'wifi.exclamationmark' };
  if (status === 'pending') return { color: '#60A5FA', icon: 'arrow.triangle.2.circlepath' };
  return { color: THEME.tertiary, icon: 'questionmark.circle' };
}

function formatNumber(value, suffix = '') {
  const rounded = round2(value);
  if (rounded === null) return '--';
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(2)}${suffix}`;
}

function pickNumber(...values) {
  for (const value of values) {
    if (value === undefined || value === null || value === '' || typeof value === 'boolean') continue;
    const normalized = typeof value === 'string'
      ? value.trim().replace(/,/g, '').replace(/[％%]/g, '').replace(/[¥￥]/g, '').trim()
      : value;
    if (normalized === '' || normalized === '--' || normalized === '-' || normalized === '+') continue;
    const number = Number(normalized);
    if (Number.isFinite(number)) return number;
  }
  return null;
}

function pickText(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && String(value).trim() !== '') return String(value);
  }
  return '';
}

function unwrap(value) {
  let current = value;
  for (let i = 0; i < 3; i += 1) {
    if (!current || typeof current !== 'object' || Array.isArray(current)) break;
    const apiEnvelope = current.data !== undefined || current.message !== undefined || current.msg !== undefined;
    if (apiEnvelope && current.code !== undefined && Number(current.code) !== 200) {
      const error = new Error(current.message || `API 返回错误 (${current.code})`);
      error.code = Number(current.code);
      throw error;
    }
    if (current.data !== undefined) current = current.data;
    else break;
  }
  return current;
}

function readList(value) {
  const data = unwrap(value);
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.list)) return data.list;
  if (data && Array.isArray(data.funds)) return data.funds;
  if (data && Array.isArray(data.items)) return data.items;
  if (data && Array.isArray(data.rows)) return data.rows;
  if (data && Array.isArray(data.fund_list)) return data.fund_list;
  if (data && data.result && (Array.isArray(data.result) || typeof data.result === 'object')) {
    const result = readList(data.result);
    if (result.length) return result;
  }
  if (data && typeof data === 'object') {
    const values = Object.values(data);
    const objectValues = values.filter((item) => item && typeof item === 'object' && !Array.isArray(item));
    if (objectValues.length && objectValues.some((item) => fundIdOf(item) !== null)) {
      return objectValues;
    }
  }
  return [];
}

function readObject(value) {
  const data = unwrap(value);
  if (Array.isArray(data)) return data[0] && typeof data[0] === 'object' ? data[0] : {};
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  for (const key of ['list', 'items', 'rows', 'funds', 'fund_list']) {
    if (Array.isArray(data[key])) return data[key][0] && typeof data[key][0] === 'object' ? data[key][0] : {};
  }
  for (const key of ['quote', 'fund', 'result', 'quote_data', 'fund_data', 'gz_data', 'nv_info']) {
    if (data[key] && typeof data[key] === 'object') return { ...data, ...readObject(data[key]) };
  }
  return data;
}

function fundIdOf(value) {
  if (!value || typeof value !== 'object') return null;
  return value.fund_id ?? value.fundId ?? value.fund_code ?? value.fundCode
    ?? value.id ?? value.code ?? null;
}

function parseTimestamp(value, now = new Date()) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'number' || /^\d+(\.\d+)?$/.test(String(value))) {
    const number = Number(value);
    const milliseconds = number < 10000000000 ? number * 1000 : number;
    const date = new Date(milliseconds);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const raw = String(value).trim();
  const timeOnly = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(raw);
  if (timeOnly) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(now);
    const dateParts = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return new Date(`${dateParts.year}-${dateParts.month}-${dateParts.day}T${timeOnly[1].padStart(2, '0')}:${timeOnly[2]}:${timeOnly[3] || '00'}+08:00`);
  }
  const normalized = raw.replace(/年|\//g, '-').replace(/月/g, '-').replace(/日/g, '').replace(/时/g, ':').replace(/分/g, '');
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/.test(normalized);
  const dateText = normalized.includes('T') || normalized.includes(' ') ? normalized.replace(' ', 'T') : `${normalized}T00:00:00`;
  const date = new Date(hasZone ? dateText : `${dateText}+08:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function localTime(date) {
  if (!date || Number.isNaN(new Date(date).getTime())) return '--';
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', month: '2-digit', day: '2-digit',
  }).format(new Date(date));
}

function createTokenState(token) {
  return {
    status: token ? 'pending' : 'missing',
    attemptedAt: null,
    verifiedAt: null,
    reason: token ? '' : '未配置',
  };
}

function markTokenAttempt(tokenState) {
  if (!tokenState || tokenState.status === 'success') return;
  tokenState.attemptedAt = Date.now();
}

function markTokenSuccess(tokenState) {
  if (!tokenState) return;
  tokenState.status = 'success';
  tokenState.verifiedAt = tokenState.verifiedAt || Date.now();
  tokenState.reason = '';
}

function markTokenFailure(tokenState, reason = '请求失败', invalid = false) {
  if (!tokenState || tokenState.status === 'success') return;
  tokenState.status = invalid ? 'invalid' : 'error';
  tokenState.attemptedAt = tokenState.attemptedAt || Date.now();
  tokenState.reason = reason;
}

function tokenStatusText(tokenState) {
  const state = tokenState || { status: 'unknown' };
  const time = localTime(state.verifiedAt || state.attemptedAt);
  if (state.status === 'success') return `Token 验证成功 · ${time}`;
  if (state.status === 'missing') return 'Token 验证失败 · 未配置';
  if (state.status === 'invalid') return `Token 验证失败 · 令牌无效 · ${time}`;
  if (state.status === 'error') return `Token 验证失败 · ${state.reason || '请求失败'} · ${time}`;
  if (state.status === 'pending') return `Token 验证中 · ${time}`;
  return 'Token 未验证 · 暂无时间';
}

const CHINA_MARKET_HOLIDAYS = new Set([
  // 2025
  '2025-01-01',
  '2025-01-28', '2025-01-29', '2025-01-30', '2025-01-31',
  '2025-02-03', '2025-02-04',
  '2025-04-04',
  '2025-05-01', '2025-05-02', '2025-05-05',
  '2025-06-02',
  '2025-10-01', '2025-10-02', '2025-10-03', '2025-10-06', '2025-10-07', '2025-10-08',
  // 2026
  '2026-01-01', '2026-01-02',
  '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19', '2026-02-20', '2026-02-23',
  '2026-04-06',
  '2026-05-01', '2026-05-04', '2026-05-05',
  '2026-06-19',
  '2026-09-25',
  '2026-10-01', '2026-10-02', '2026-10-05', '2026-10-06', '2026-10-07',
  // 2027
  '2027-01-01',
  '2027-02-05', '2027-02-08', '2027-02-09', '2027-02-10', '2027-02-11', '2027-02-12',
  '2027-04-05',
  '2027-05-03', '2027-05-04', '2027-05-05',
  '2027-06-09',
  '2027-09-15',
  '2027-10-01', '2027-10-04', '2027-10-05', '2027-10-06', '2027-10-07',
]);

function chinaTimeParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai', weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

function chinaDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

function parseClosedDateRanges(raw) {
  const textValue = pickText(raw).trim();
  if (!textValue) return [];
  return textValue
    .split(/[,;\s]+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const range = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(item);
      if (range) return range[1] <= range[2] ? [range[1], range[2]] : [range[2], range[1]];
      if (/^\d{4}-\d{2}-\d{2}$/.test(item)) return [item, item];
      return null;
    })
    .filter(Boolean);
}

function isClosedMarketDay(date = new Date(), env = {}) {
  const clock = chinaClockParts(date);
  if (clock.isWeekend) return true;
  if (readToggle(env, 'YJB_FORCE_CLOSED', false)) return true;
  const dateKey = chinaDateKey(date);
  if (CHINA_MARKET_HOLIDAYS.has(dateKey)) return true;
  const customRanges = parseClosedDateRanges(env.YJB_CLOSED_DATES);
  return customRanges.some(([start, end]) => dateKey >= start && dateKey <= end);
}

function chinaClockParts(date = new Date()) {
  const parts = chinaTimeParts(date);
  const hour = Number(parts.hour);
  const minute = Number(parts.minute);
  const second = Number(parts.second || 0);
  const weekday = parts.weekday;
  return {
    weekday,
    isWeekend: weekday === 'Sat' || weekday === 'Sun',
    minutes: hour * 60 + minute,
    secondsIntoDay: hour * 3600 + minute * 60 + second,
  };
}

function isTradingWindow(date = new Date(), env = {}) {
  if (isClosedMarketDay(date, env)) return false;
  const clock = chinaClockParts(date);
  return (clock.minutes >= 570 && clock.minutes < 690) || (clock.minutes >= 780 && clock.minutes < 900);
}

function fallbackMarketStatus(env = {}, now = new Date()) {
  return isTradingWindow(now, env) ? '开市' : '休市';
}

function secondsUntilNextSessionOpen(date = new Date(), env = {}) {
  if (isClosedMarketDay(date, env)) return null;
  const clock = chinaClockParts(date);
  const morningOpen = 9 * 3600 + 30 * 60;
  const morningClose = 11 * 3600 + 30 * 60;
  const afternoonOpen = 13 * 3600;
  if (clock.secondsIntoDay < morningOpen) return morningOpen - clock.secondsIntoDay;
  if (clock.secondsIntoDay >= morningClose && clock.secondsIntoDay < afternoonOpen) {
    return afternoonOpen - clock.secondsIntoDay;
  }
  return null;
}

function isPostMarketSettlementWindow(date = new Date(), env = {}) {
  if (isClosedMarketDay(date, env)) return false;
  const clock = chinaClockParts(date);
  return clock.minutes >= 900 && clock.minutes < 1290;
}

function readRefreshInterval(env = {}, fallback = OPEN_REFRESH_SECONDS) {
  const raw = pickNumber(env.YJB_REFRESH_SECONDS, env.YJB_OPEN_REFRESH_SECONDS);
  if (raw === null || raw <= 0) return fallback;
  return Math.max(MIN_REFRESH_SECONDS, Math.min(MAX_REFRESH_SECONDS, Math.round(raw)));
}

function computeRefreshSeconds({ marketStatus, dataStatus, rows = [], env = {}, tokenState = null, now = new Date() }) {
  if (tokenState && (tokenState.status === 'missing' || tokenState.status === 'invalid')) {
    return CLOSED_REFRESH_SECONDS;
  }
  if (marketStatus === '开市') {
    if (dataStatus === 'empty') return ERROR_REFRESH_SECONDS;
    const baseOpen = readRefreshInterval(env, OPEN_REFRESH_SECONDS);
    if (['partial', 'delayed', 'expired', 'quote-error', 'error', 'loading'].includes(dataStatus)) {
      return Math.max(MIN_REFRESH_SECONDS, Math.min(baseOpen, FAST_RECOVERY_REFRESH_SECONDS));
    }
    return baseOpen;
  }
  const untilOpen = secondsUntilNextSessionOpen(now, env);
  let base = CLOSED_REFRESH_SECONDS;
  if (dataStatus === 'error' || dataStatus === 'expired' || dataStatus === 'loading') {
    base = ERROR_REFRESH_SECONDS;
  } else if (rows.length > 0 && rows.some((row) => !row.latestNavFetched) && isPostMarketSettlementWindow(now, env)) {
    base = POST_MARKET_SETTLE_REFRESH_SECONDS;
  }
  if (untilOpen !== null && untilOpen > 0) {
    return Math.max(MIN_REFRESH_SECONDS, Math.min(base, untilOpen));
  }
  return base;
}

function explicitMarketStatus(...values) {
  for (const value of values) {
    if (typeof value === 'boolean') return value ? '开市' : '休市';
    if (value === undefined || value === null) continue;
    const normalized = String(value).trim().toLowerCase();
    if (['开市', '交易中', 'trading', 'open', 'true', '1'].includes(normalized)
      || /^(开市|交易中|trading|open)(?:[ _-]|$)/.test(normalized)) return '开市';
    if (['休市', '收市', 'closed', 'close', 'false', '0'].includes(normalized)
      || /^(休市|收市|closed|close)(?:[ _-]|$)/.test(normalized)) return '休市';
  }
  return null;
}

function normalizeMarketStatus(...values) {
  return explicitMarketStatus(...values) || (isTradingWindow() ? '开市' : '休市');
}

function quoteIsFresh(quoteAt, now = Date.now(), env = {}) {
  if (!quoteAt) return true;
  // Outside the configured mainland trading windows, a quote from the same
  // session is a valid last market value rather than a live quote that should
  // be aged out. The closed-state renderer marks it red separately.
  if (!isTradingWindow(new Date(now), env)) return true;
  const timestamp = new Date(quoteAt).getTime();
  if (!Number.isFinite(timestamp)) return true;
  const age = now - timestamp;
  return age < 0 || age <= QUOTE_STALE_AFTER_SECONDS * 1000;
}

function valuationIsCurrent(quote, now = new Date()) {
  const valuationDate = pickText(quote.true_valuation_date, quote.trueValuationDate);
  if (!valuationDate) return true;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const today = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return valuationDate.slice(0, 10) === `${today.year}-${today.month}-${today.day}`;
}

function colorFor(value, colors) {
  const rounded = round2(value);
  if (rounded === null) return colors.secondary;
  return rounded > 0 ? colors.positive : rounded < 0 ? colors.negative : colors.neutral;
}

function readToggle(env, key, defaultValue = true) {
  const raw = String(env[key] ?? '').trim().toLowerCase();
  if (raw === '0' || raw === 'false') return false;
  if (raw === '1' || raw === 'true') return true;
  return defaultValue;
}

function readMaxFields(env) {
  const value = Number.parseInt(String(env.YJB_MAX_FIELDS ?? '2'), 10);
  return Number.isFinite(value) ? Math.max(0, Math.min(2, value)) : 2;
}

function displayOptions(env = {}) {
  return {
    showDailyAmount: readToggle(env, 'YJB_SHOW_DAILY_CHANGE_AMOUNT', true),
    showDailyPct: readToggle(env, 'YJB_SHOW_DAILY_CHANGE_PCT', true),
    maxFields: readMaxFields(env),
  };
}

function normalizeRows(holdings, fundInfo, quoteById = new Map(), env = {}, now = new Date()) {
  const infoById = new Map();
  for (const info of fundInfo) {
    const id = fundIdOf(info);
    if (id !== null && id !== undefined) infoById.set(String(id), info);
  }
  return holdings.map((holding) => {
    const id = fundIdOf(holding);
    const info = infoById.get(String(id)) || {};
    const quote = quoteById.get(String(id)) || {};
    const quoteSource = quote._quoteSource || 'unknown';
    const liveDailyPct = pickNumber(
      quote.gszzl, quote.vgszzl, quote.zsgzzl, quote.increase_rate, quote.increaseRate,
      quote.day_growth_rate, quote.dayGrowthRate, quote.change_percent, quote.changePercent,
      quote.change_rate, quote.changeRate, quote.rate, quote.growth_rate, quote.growthRate,
      quote.rise_rate, quote.riseRate, quote.weighted_increase_rate, quote.average_increase_rate,
      quote.weightedIncreaseRate, quote.averageIncreaseRate, quote.increase, quote.change,
    );
    const publishedDailyPct = pickNumber(
      info.gszzl, info.vgszzl, info.zsgzzl, info.day_growth_rate, info.dayGrowthRate,
      info.increase_rate, info.increaseRate, info.rate, info.change_percent, info.changePercent,
      info.growth_rate, info.growthRate, info.rise_rate, info.riseRate,
      info.change_rate, info.changeRate, info.increase, info.change,
      info.weighted_increase_rate, info.average_increase_rate,
      info.weightedIncreaseRate, info.averageIncreaseRate,
      holding.day_growth_rate, holding.dayGrowthRate, holding.increase_rate, holding.increaseRate,
      holding.gszzl, holding.vgszzl, holding.zsgzzl, holding.change_rate, holding.changeRate,
      holding.rate, holding.growth_rate, holding.growthRate, holding.weighted_increase_rate,
      holding.average_increase_rate, holding.weightedIncreaseRate, holding.averageIncreaseRate,
    );
    const quoteNav = pickNumber(
      quote.gsz, quote.vgsz, quote.zsgz, quote.estimate_nav, quote.estimated_nav,
      quote.estimateNav, quote.estimatedNav, quote.nav,
      quote.latest_nav, quote.latestNav, quote.unit_nav, quote.unitNetValue,
    );
    const infoNav = pickNumber(
      info.gsz, info.vgsz, info.zsgz, info.estimate_nav, info.estimated_nav,
      info.estimateNav, info.estimatedNav, info.nav, info.latest_nav, info.latestNav,
      info.unit_nav, info.unitNetValue, info.dwjz,
    );
    const estimateNav = quoteNav ?? infoNav;
    const lastNav = pickNumber(
      quote.last_net, quote.last_nav, quote.lastNet, quote.previous_nav, quote.previousNav,
      holding.last_net, holding.last_nav, holding.lastNet, holding.net_value, holding.unit_nav,
      holding.nav, holding.netValue,
      info.last_net, info.last_nav, info.lastNet, info.net_value, info.unit_nav,
      info.nav, info.netValue, info.dwjz, info.unitNetValue, info.latest_nav,
    );
    const holdingLatestNav = pickNumber(
      holding.last_net, holding.last_nav, holding.lastNet, holding.net_value,
      holding.unit_nav, holding.nav, holding.netValue,
    );
    const quoteDerivedPct = liveDailyPct === null && quoteNav !== null && lastNav !== null && lastNav > 0
      ? (quoteNav - lastNav) / lastNav * 100
      : null;
    const derivedPct = publishedDailyPct === null && estimateNav !== null && lastNav !== null && lastNav !== 0
      ? (estimateNav - lastNav) / lastNav * 100
      : null;
    const dailyChangePct = liveDailyPct ?? quoteDerivedPct ?? publishedDailyPct ?? derivedPct;
    const shares = pickNumber(holding.hold_share, holding.shares, holding.share, holding.amount_share);
    const explicitMarketValue = pickNumber(
      holding.money, holding.market_value, holding.current_value, holding.total_value,
      holding.marketValue, holding.assets, holding.asset_value,
    );
    const baselineMarketValue = explicitMarketValue
      ?? (shares !== null && lastNav !== null && lastNav > 0 ? shares * lastNav : null);
    const marketValue = explicitMarketValue
      ?? (shares !== null && (estimateNav ?? lastNav) !== null ? shares * (estimateNav ?? lastNav) : null);
    const quoteDailyChangeAmount = pickNumber(
      quote.estimate_amount, quote.estimated_amount, quote.gsz_change_amount, quote.vgsz_change_amount,
      quote.estimate_profit, quote.estimated_profit, quote.estimateProfit, quote.estimatedProfit,
      quote.increase_amount, quote.increaseAmount, quote.change_amount, quote.changeAmount,
      quote.daily_change_amount, quote.dailyChangeAmount, quote.day_earn, quote.today_earn,
      quote.daily_profit, quote.dailyProfit, quote.today_profit, quote.todayProfit,
      quote.day_income, quote.dayIncome, quote.profit_today, quote.profitToday,
      quote.profit, quote.income, quote.change, quote.today_change, quote.todayChange,
    );
    const supplementalDailyChangeAmount = pickNumber(
      info.estimate_amount, info.estimated_amount, info.increase_amount, info.increaseAmount,
      info.daily_change_amount, info.dailyChangeAmount, info.day_earn, info.today_earn, info.daily_profit,
      holding.estimate_amount, holding.estimated_amount, holding.daily_change_amount,
      holding.dailyChangeAmount, holding.day_earn, holding.today_earn, holding.daily_profit,
      holding.dailyProfit, holding.today_profit, holding.todayProfit, holding.day_income, holding.dayIncome,
      holding.today_change, holding.todayChange,
    );
    const directDailyChangeAmount = quoteDailyChangeAmount ?? supplementalDailyChangeAmount;
    const dailyChangeAmount = directDailyChangeAmount !== null
      ? directDailyChangeAmount
      : explicitMarketValue !== null && dailyChangePct !== null
        ? explicitMarketValue * dailyChangePct / 100
        : shares !== null && estimateNav !== null && lastNav !== null
          ? shares * (estimateNav - lastNav)
          : baselineMarketValue !== null && dailyChangePct !== null
            ? baselineMarketValue * dailyChangePct / 100
            : null;
    const quoteTime = pickText(
      quote.time, quote.estimate_time, quote.quote_time, quote.update_time, quote.updated_at,
      quote.timestamp, quote.server_time, quote.serverTime, quote.last_update,
      quote.vgsztime, quote.zsgztime, quote.gztime,
    );
    const quoteAt = parseTimestamp(quoteTime || pickText(
      info.update_time, info.updated_at, info.timestamp, info.server_time, info.gztime,
    ), now);
    const sourceIsLive = (quoteSource === 'realtime' || quoteSource === 'estimate'
      || (quoteSource === 'overview' && !!quoteTime))
      && (liveDailyPct !== null || quoteDerivedPct !== null || quoteDailyChangeAmount !== null);
    const fresh = quoteIsFresh(quoteAt, now.getTime(), env);
    const currentValuation = valuationIsCurrent(quote, now);
    const explicitRowStatus = explicitMarketStatus(
      quote.market_status, quote.marketStatus, quote.status, quote.is_open,
      info.market_status, info.marketStatus, info.status, info.is_open,
      holding.market_status, holding.marketStatus, holding.status, holding.is_open,
    );
    return {
      name: String(info.short_name || info.name || info.fund_name || info.fundName
        || holding.short_name || holding.name || holding.fund_name || holding.fundName || id || '基金'),
      id: String(id || ''),
      marketValue,
      estimateNav,
      lastNav,
      latestNavFetched: [quoteNav, infoNav, holdingLatestNav].some((value) => value !== null && value > 0),
      dailyChangeAmount,
      dailyChangePct,
      dailyChangeIsLive: sourceIsLive && fresh && currentValuation,
      dailyChangeSource: sourceIsLive && (!fresh || !currentValuation) ? 'stale' : quoteSource,
      marketStatus: explicitRowStatus || fallbackMarketStatus(env, now),
      marketStatusExplicit: explicitRowStatus !== null,
      quoteAt: quoteAt ? quoteAt.toISOString() : null,
      quoteAvailable: dailyChangeAmount !== null || dailyChangePct !== null || estimateNav !== null,
    };
  });
}

function dailyChangeValue(row, compact, colors, options) {
  const candidates = [];
  if (options.showDailyAmount) {
    candidates.push({
      key: 'amount',
      text: `当日涨幅金额 ${row.dailyChangeAmount === null ? '--' : formatNumber(row.dailyChangeAmount)}`,
    });
  }
  if (options.showDailyPct) {
    candidates.push({
      key: 'pct',
      text: `当日涨幅 ${row.dailyChangePct === null ? '--' : formatNumber(row.dailyChangePct, '%')}`,
    });
  }
  const fields = candidates.slice(0, options.maxFields);
  return {
    fields,
    dailyChange: fields.length ? fields.map((field) => field.text).join(compact ? ' / ' : '\n') : '当日涨幅字段已关闭',
    dailyChangeColor: colorFor(effectiveRowMetric(row), colors),
    fontSize: compact ? 'caption2' : 'caption1',
  };
}

function latestQuoteTime(rows) {
  return rows.reduce((latest, row) => {
    const time = row.quoteAt ? new Date(row.quoteAt) : null;
    return time && !Number.isNaN(time.getTime()) && (!latest || time > latest) ? time : latest;
  }, null);
}

function displayUpdateTime(updatedAt, rows, dataStatus) {
  if (dataStatus === 'live' || dataStatus === 'partial') {
    const quoteTime = latestQuoteTime(rows);
    if (quoteTime) return localTime(quoteTime);
  }
  return updatedAt;
}

function normalizeCachedRows(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => ({
    ...row,
    latestNavFetched: false,
    dailyChangeAmount: row.dailyChangeAmount ?? row.estimateAmount ?? null,
    dailyChangePct: row.dailyChangePct ?? row.estimatePct ?? null,
    dailyChangeIsLive: row.dailyChangeIsLive ?? row.estimateIsLive ?? false,
    dailyChangeSource: row.dailyChangeSource || (row.dailyChangeIsLive ? 'realtime' : 'cache'),
  }));
}

function mergeCachedRows(rows, cachedRows) {
  const normalizedCache = normalizeCachedRows(cachedRows);
  if (!normalizedCache.length) return rows;
  const cachedById = new Map(normalizedCache.filter((row) => row.id).map((row) => [String(row.id), row]));
  const cachedByName = new Map(normalizedCache.map((row) => [String(row.name), row]));
  return rows.map((row) => {
    if (row.dailyChangeIsLive) return row;
    const cached = cachedById.get(String(row.id)) || cachedByName.get(String(row.name));
    if (!cached) return row;
    const cachedDailyChangeAmount = cached.dailyChangeAmount ?? cached.estimateAmount ?? null;
    const cachedDailyChangePct = cached.dailyChangePct ?? cached.estimatePct ?? null;
    const cachedEstimateNav = cached.estimateNav ?? null;
    const cachedLastNav = cached.lastNav ?? null;
    const hasCachedValuation = [cachedDailyChangePct, cachedDailyChangeAmount, cachedEstimateNav, cachedLastNav]
      .some((value) => value !== null && value !== undefined && value !== '');
    if (!hasCachedValuation) return row;
    const mergedAmount = row.dailyChangeAmount ?? cachedDailyChangeAmount;
    const mergedPct = row.dailyChangePct ?? cachedDailyChangePct;
    const mergedEstimateNav = row.estimateNav ?? cachedEstimateNav;
    const mergedLastNav = row.lastNav ?? cachedLastNav;
    const usedCache = (row.dailyChangeAmount === null && cachedDailyChangeAmount !== null)
      || (row.dailyChangePct === null && cachedDailyChangePct !== null)
      || (row.estimateNav === null && cachedEstimateNav !== null);
    if (!usedCache) return row;
    return {
      ...row,
      dailyChangeAmount: mergedAmount,
      dailyChangePct: mergedPct,
      dailyChangeIsLive: false,
      dailyChangeSource: row.quoteAvailable ? row.dailyChangeSource : (cached.dailyChangeSource || 'cache'),
      estimateNav: mergedEstimateNav,
      lastNav: mergedLastNav,
      quoteAt: row.quoteAt || cached.quoteAt,
      quoteAvailable: mergedAmount !== null || mergedPct !== null || mergedEstimateNav !== null,
    };
  });
}

function resolveMarketStatus(rows, env = {}, now = new Date()) {
  const explicit = rows.filter((row) => row.marketStatusExplicit).map((row) => row.marketStatus);
  if (explicit.includes('开市')) return '开市';
  if (explicit.includes('休市')) return '休市';
  return fallbackMarketStatus(env, now);
}

function explicitStatusFromRecords(records) {
  const statuses = records
    .flatMap((record) => {
      if (!record || typeof record !== 'object') return [];
      return [explicitMarketStatus(
        record.market_status,
        record.marketStatus,
        record.status,
        record.is_open,
        record.isOpen,
      )];
    })
    .filter(Boolean);
  if (statuses.includes('开市')) return '开市';
  if (statuses.includes('休市')) return '休市';
  return null;
}

function liveRowCount(rows) {
  return rows.filter((row) => row.dailyChangeIsLive === true).length;
}

function resolveDataStatus(rows, marketStatus, requestState) {
  if (requestState === 'loading') return 'loading';
  if (requestState === 'error') return 'error';
  if (requestState === 'quote-error') return 'quote-error';
  if (!rows.length) return 'empty';
  if (marketStatus !== '开市') return 'closed';
  const liveCount = liveRowCount(rows);
  if (liveCount === rows.length) return 'live';
  if (liveCount > 0) return 'partial';
  return 'delayed';
}

function statusLabelFor(marketStatus, dataStatus) {
  if (dataStatus === 'loading') return '加载中';
  if (dataStatus === 'error') return marketStatus === '开市' ? '开市 · 更新失败' : '休市 · 更新失败';
  if (dataStatus === 'expired') return `${marketStatus} · 数据已过期`;
  if (dataStatus === 'quote-error') return '开市 · 行情源请求失败';
  if (dataStatus === 'live') return '开市 · 实时';
  if (dataStatus === 'partial') return '开市 · 部分实时';
  if (dataStatus === 'delayed') return '开市 · 数据延迟';
  if (dataStatus === 'empty') return marketStatus === '开市' ? '开市 · 无持仓' : '休市 · 无持仓';
  if (dataStatus === 'closed') return '休市 · 最后成功';
  return marketStatus === '开市' ? '开市 · 未更新' : '休市 · 未更新';
}

function freshnessText(marketStatus, dataStatus, updatedAt, rows) {
  const time = updatedAt && updatedAt !== '--' ? updatedAt : '暂无';
  const liveCount = liveRowCount(rows);
  if (dataStatus === 'live') return `实时 · 更新于 ${time}`;
  if (dataStatus === 'partial') return `部分实时 ${liveCount}/${rows.length} · 最后成功 ${time}`;
  if (dataStatus === 'delayed') return `数据延迟 · 最后成功 ${time}`;
  if (dataStatus === 'error') return `更新失败 · 最后成功 ${time}`;
  if (dataStatus === 'expired') return `数据已过期 · 上次成功 ${time} · 请重新抓取`;
  if (dataStatus === 'loading') return '加载中 · 等待首次成功更新';
  if (dataStatus === 'closed') return `休市 · 最后成功 ${time}`;
  if (dataStatus === 'empty') return `无持仓 · 最近请求 ${time}`;
  return `${marketStatus} · 最后成功 ${time}`;
}

function statusDotColor(row, liveWindow = true, marketStatus = '开市') {
  if (liveWindow && row.dailyChangeIsLive === true) return '#43C89A';
  if (marketStatus === '休市' && row.latestNavFetched === true) return '#43C89A';
  const hasValue = [row.dailyChangeAmount, row.dailyChangePct, row.estimateNav, row.lastNav]
    .some((value) => value !== null && value !== undefined && value !== '');
  return hasValue ? '#FF5B5B' : '#A9AAB5';
}

function rowsByDotColorAndIncome(rows, marketStatus, liveWindow) {
  return rows
    .map((row, index) => {
      const dotColor = statusDotColor(row, liveWindow, marketStatus);
      const amount = round2(row.dailyChangeAmount);
      const percent = round2(row.dailyChangePct);
      return {
        row,
        index,
        rank: dotColor === '#43C89A' ? 0 : dotColor === '#FF5B5B' ? 1 : 2,
        amount,
        percent,
      };
    })
    .sort((left, right) => {
      if (left.rank !== right.rank) return left.rank - right.rank;
      if (left.amount === null && right.amount !== null) return 1;
      if (left.amount !== null && right.amount === null) return -1;
      if (left.amount !== null && right.amount !== null && left.amount !== right.amount) {
        return right.amount - left.amount;
      }
      if (left.percent === null && right.percent !== null) return 1;
      if (left.percent !== null && right.percent === null) return -1;
      if (left.percent !== null && right.percent !== null && left.percent !== right.percent) {
        return right.percent - left.percent;
      }
      return left.index - right.index;
    })
    .map(({ row }) => row);
}

function fundNameNode(row, size, weight, colors, maxLines = 1, minScale = 0.6, liveWindow = true, marketStatus = '开市') {
  const name = text(row.name, size, weight, colors.primary, maxLines, minScale);
  const dotSize = typeof size === 'number' && size <= 10 ? 8 : 9;
  return {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    gap: 4,
    children: [
      text('●', dotSize, 'bold', statusDotColor(row, liveWindow, marketStatus), 1, 1),
      name,
    ],
  };
}

function aggregateDailyAmount(rows) {
  const values = rows
    .map((row) => Number(row.dailyChangeAmount))
    .filter((value) => Number.isFinite(value));
  return values.length ? values.reduce((sum, value) => sum + value, 0) : null;
}

function summaryCardNode(rows, dataStatus, family, denseLayout, colors) {
  if (family === 'systemSmall' || family.startsWith('accessory')) return null;
  const sourceRows = dataStatus === 'partial'
    ? rows.filter((row) => row.dailyChangeIsLive === true)
    : rows;
  const amount = aggregateDailyAmount(sourceRows);
  if (amount === null) return null;
  const live = dataStatus === 'live';
  const partial = dataStatus === 'partial';
  const label = live ? '当日涨幅金额' : partial ? '实时涨幅金额' : '最后有效涨幅金额';
  const amountColor = live || partial ? colorFor(amount, colors) : colors.secondary;
  const tone = live || partial ? metricTone(amount) : 'neutral';
  const backgroundColor = tone === 'positive'
    ? THEME.heroBgPositive
    : tone === 'negative'
      ? THEME.heroBgNegative
      : THEME.heroBgNeutral;
  const borderColor = tone === 'positive'
    ? THEME.heroBorderPositive
    : tone === 'negative'
      ? THEME.heroBorderNegative
      : THEME.heroBorderNeutral;

  if (family === 'systemMedium') {
    const padding = denseLayout ? [2, 8] : [5, 10];
    const borderRadius = denseLayout ? 8 : 10;
    const labelSize = denseLayout ? 9.5 : 10.5;
    const valueSize = denseLayout ? 11.5 : 14;
    return {
      type: 'stack',
      direction: 'row',
      alignItems: 'center',
      gap: 6,
      padding,
      borderRadius,
      backgroundColor,
      borderWidth: 0.5,
      borderColor,
      children: [
        text(label, labelSize, 'medium', THEME.secondary, 1, 0.7),
        { type: 'spacer' },
        text(formatNumber(amount), valueSize, 'bold', amountColor, 1, 0.7, { textAlign: 'right', fontFamily: 'Menlo' }),
      ],
    };
  }

  const compactHero = rows.length > 8;
  const leftChildren = [
    text(label, compactHero ? 10 : 10.5, 'medium', THEME.secondary, 1, 0.7),
  ];
  if (partial) {
    leftChildren.push(text(`实时 ${liveRowCount(rows)}/${rows.length} 只`, 9, 'medium', THEME.warning, 1, 0.7));
  }
  return {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    gap: 8,
    padding: compactHero ? [5, 10] : [8, 12],
    borderRadius: compactHero ? 9 : 11,
    backgroundColor,
    borderWidth: 0.5,
    borderColor,
    children: [
      {
        type: 'stack',
        direction: 'column',
        alignItems: 'start',
        gap: 1,
        children: leftChildren,
      },
      { type: 'spacer' },
      text(formatNumber(amount), compactHero ? 14 : 18, 'bold', amountColor, 1, 0.65, { textAlign: 'right', fontFamily: 'Menlo' }),
    ],
  };
}

function headerNode(statusLabel, dataStatus, family) {
  const lockScreen = family.startsWith('accessory');
  const compact = family === 'systemSmall' || lockScreen;
  const style = statusStyleFor(dataStatus);
  if (lockScreen) {
    return {
      type: 'stack',
      direction: 'row',
      alignItems: 'center',
      gap: 4,
      children: [
        text('养基宝', 11, 'bold', THEME.primary, 1, 0.8),
        { type: 'spacer' },
        text(statusLabel, 9.5, 'semibold', style.color, 1, 0.65),
      ],
    };
  }
  const brandIcon = compact
    ? symbol('chart.line.uptrend.xyaxis', 11, THEME.accent)
    : {
      type: 'stack',
      direction: 'row',
      alignItems: 'center',
      width: 20,
      height: 20,
      borderRadius: 6,
      backgroundColor: '#60A5FA1F',
      borderWidth: 0.5,
      borderColor: '#60A5FA3D',
      padding: [4.5, 4.5],
      children: [symbol('chart.line.uptrend.xyaxis', 11, THEME.accent)],
    };
  return {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    gap: 6,
    children: [
      {
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        gap: compact ? 4 : 6,
        children: [
          brandIcon,
          text('养基宝', compact ? 13 : 15, 'bold', THEME.primary, 1, 0.8),
        ],
      },
      { type: 'spacer' },
      {
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        gap: 3,
        padding: compact ? [2, 6] : [3, 8],
        borderRadius: 99,
        backgroundColor: style.bg,
        borderWidth: 0.5,
        borderColor: style.border,
        children: [
          symbol(style.icon, compact ? 8 : 9, style.color),
          text(statusLabel, compact ? 9 : 10, 'semibold', style.color, 1, 0.65),
        ],
      },
    ],
  };
}

function disabledFieldPill(compact) {
  return {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    gap: 3,
    padding: compact ? [2, 5] : [3, 7],
    borderRadius: 6,
    backgroundColor: THEME.disabledBg,
    borderWidth: 0.5,
    borderColor: THEME.disabledBorder,
    children: [
      symbol('eye.slash', compact ? 8 : 9, THEME.disabledText),
      text('当日涨幅字段已关闭', compact ? 9 : 10, 'medium', THEME.disabledText, 1, 0.65),
    ],
  };
}

function measureMetricWidth(textStr, fontSize) {
  let width = 0;
  for (const ch of String(textStr || '')) {
    if (/[\u3000-\u9FFF\uFF00-\uFFEF]/.test(ch)) {
      width += fontSize;
    } else {
      width += fontSize * 0.62;
    }
  }
  return width;
}

function clampNum(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function computeDenseMetricColumns(visibleRows, options) {
  let maxAmountLen = 1;
  let maxPctLen = 1;
  for (const row of visibleRows || []) {
    if (options.showDailyAmount) {
      const amtStr = row.dailyChangeAmount === null ? '--' : formatNumber(row.dailyChangeAmount);
      maxAmountLen = Math.max(maxAmountLen, amtStr.length);
    }
    if (options.showDailyPct) {
      const pctStr = row.dailyChangePct === null ? '--' : formatNumber(row.dailyChangePct, '%');
      maxPctLen = Math.max(maxPctLen, pctStr.length);
    }
  }
  return { maxAmountLen, maxPctLen };
}

function formatDenseMetricText(row, options, cols) {
  const candidates = [];
  if (options.showDailyAmount) {
    const raw = row.dailyChangeAmount === null ? '--' : formatNumber(row.dailyChangeAmount);
    const padded = cols ? raw.padStart(cols.maxAmountLen, ' ') : raw;
    candidates.push(`当日涨幅金额 ${padded}`);
  }
  if (options.showDailyPct) {
    const raw = row.dailyChangePct === null ? '--' : formatNumber(row.dailyChangePct, '%');
    const padded = cols ? raw.padStart(cols.maxPctLen, ' ') : raw;
    candidates.push(`当日涨幅 ${padded}`);
  }
  const fields = candidates.slice(0, options.maxFields);
  return fields.join(' · ');
}

function computeDensePillWidth(visibleRows, options, metrics, family, cols = null) {
  const padH = Array.isArray(metrics?.pillPadding) ? Number(metrics.pillPadding[1]) || 0 : Number(metrics?.pillPadding) || 0;
  const maxWidthByFamily = family === 'systemExtraLarge'
    ? 236
    : family === 'systemLarge'
      ? 184
      : 172;
  let maxTextWidth = 0;
  for (const row of visibleRows || []) {
    const str = formatDenseMetricText(row, options, cols);
    if (!str) continue;
    maxTextWidth = Math.max(maxTextWidth, measureMetricWidth(str, metrics.metricSize));
  }
  if (maxTextWidth <= 0) return null;
  return Math.min(maxWidthByFamily, Math.ceil(maxTextWidth + padH * 2 + 6));
}

function resolveDenseMetrics(family, rowCount, hasOverflowNote = false) {
  const count = Math.max(1, Number(rowCount) || 1);
  const overflowH = hasOverflowNote ? 13 : 0;
  if (family === 'systemMedium') {
    const availH = Math.max(48, 156 - 73 - overflowH);
    const rowGap = clampNum(round1(availH / (count * 12)), 1.5, 4);
    const targetRowH = (availH - rowGap * (count + 2)) / count;
    const nameSize = clampNum(round1(targetRowH * 0.52), 9.5, 11.5);
    const metricSize = 7.5;
    const pillPadY = targetRowH >= 20 ? 2 : 1;
    const rowPadY = clampNum(round1((targetRowH - Math.max(nameSize, metricSize + pillPadY * 2) - 2) / 2), 1.5, 6);
    const rowRadius = targetRowH >= 22 ? 8 : 6;
    return {
      rowPadding: [rowPadY, 7],
      rowRadius,
      rowGap,
      nameSize,
      metricSize,
      pillPadding: [pillPadY, 4],
    };
  }
  const compactHero = count > 8;
  const chromeH = 20 + (compactHero ? 26 : 36) + 15 + 1 + (compactHero ? 22 : 28) + overflowH;
  const availH = Math.max(120, 352 - chromeH);
  const rowGap = clampNum(round1(availH / (count * 9.5)), 2.5, 7);
  const targetRowH = (availH - rowGap * (count + 2)) / count;
  const isXL = family === 'systemExtraLarge';
  const nameSize = clampNum(round1(9.5 + (targetRowH - 18) * 0.16), 10, isXL ? 14 : 13);
  const metricSize = isXL
    ? clampNum(round1(8.8 + (targetRowH - 18) * 0.09), 9, 11)
    : clampNum(round1(7.4 + (targetRowH - 18) * 0.06), 7.5, 9);
  const pillPadY = targetRowH >= 26 ? 3 : targetRowH >= 20 ? 2 : 1.5;
  const pillPadH = isXL ? 6 : 5;
  const lineH = Math.max(nameSize * 1.2, metricSize * 1.2 + pillPadY * 2);
  const rowPadY = clampNum(round1((targetRowH - lineH) / 2), 3.5, 18);
  const rowRadius = targetRowH >= 30 ? 11 : targetRowH >= 22 ? 8 : 7;
  return {
    rowPadding: [rowPadY, isXL ? 10 : 8],
    rowRadius,
    rowGap,
    nameSize,
    metricSize,
    pillPadding: [pillPadY, pillPadH],
  };
}

function holdingRow(row, family, colors, options, liveWindow = true, marketStatus = '开市') {
  const narrow = family === 'systemSmall' || family === 'accessoryRectangular';
  const lockScreen = family.startsWith('accessory');
  const result = dailyChangeValue(row, narrow || lockScreen, colors, options);

  if (family === 'accessoryInline') {
    return text(`● ${row.name} ${result.fields.length ? result.fields.map((field) => field.text).join(' / ') : result.dailyChange}`, 'caption2', 'medium', statusDotColor(row, liveWindow, marketStatus), 1, 0.7);
  }
  if (family === 'accessoryCircular') {
    return text(
      result.fields.length ? result.fields.map((field) => field.text).join('\n') : result.dailyChange,
      9.5,
      'semibold',
      result.dailyChangeColor,
      2,
      0.6,
      { textAlign: 'center', fontFamily: 'Menlo' },
    );
  }
  if (family === 'accessoryRectangular') {
    const lineText = result.fields.length
      ? result.fields.map((field) => field.text).join(' · ')
      : result.dailyChange;
    return {
      type: 'stack',
      direction: 'column',
      alignItems: 'start',
      gap: 2,
      children: [
        fundNameNode(row, 11, 'semibold', colors, 1, 0.6, liveWindow, marketStatus),
        text(lineText, 9.5, 'semibold', result.dailyChangeColor, 1, 0.7, { fontFamily: 'Menlo' }),
      ],
    };
  }

  const toneBg = pillBgFor(effectiveRowMetric(row));
  if (family === 'systemSmall') {
    const cardChildren = [
      fundNameNode(row, 11.5, 'semibold', colors, 1, 0.6, liveWindow, marketStatus),
    ];
    if (!result.fields.length) {
      cardChildren.push(disabledFieldPill(true));
    } else {
      cardChildren.push(text(result.fields[0].text, 11, 'bold', result.dailyChangeColor, 1, 0.7, { fontFamily: 'Menlo' }));
      if (result.fields[1]) {
        cardChildren.push({
          type: 'stack',
          direction: 'row',
          alignItems: 'center',
          padding: [2, 6],
          borderRadius: 6,
          backgroundColor: toneBg,
          children: [
            text(result.fields[1].text, 9.5, 'semibold', result.dailyChangeColor, 1, 0.7, { fontFamily: 'Menlo' }),
          ],
        });
      }
    }
    return {
      type: 'stack',
      direction: 'column',
      alignItems: 'start',
      gap: 4,
      padding: [7, 9],
      borderRadius: 11,
      backgroundColor: THEME.cardBg,
      borderWidth: 0.5,
      borderColor: THEME.cardBorder,
      children: cardChildren,
    };
  }

  const rightNode = !result.fields.length
    ? disabledFieldPill(true)
    : {
      type: 'stack',
      direction: 'column',
      alignItems: 'end',
      gap: 2,
      children: [
        text(result.fields[0].text, 10.5, 'bold', result.dailyChangeColor, 1, 0.8, { textAlign: 'right', fontFamily: 'Menlo' }),
        ...(result.fields[1] ? [{
          type: 'stack',
          direction: 'row',
          alignItems: 'center',
          padding: [1.5, 5],
          borderRadius: 5,
          backgroundColor: toneBg,
          children: [
            text(result.fields[1].text, 9.5, 'semibold', result.dailyChangeColor, 1, 0.8, { textAlign: 'right', fontFamily: 'Menlo' }),
          ],
        }] : []),
      ],
    };

  const mediumName = fundNameNode(row, 12.5, 'semibold', colors, 1, 0.6, liveWindow, marketStatus);
  return {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    gap: 8,
    padding: [6, 10],
    borderRadius: 10,
    backgroundColor: THEME.cardBg,
    borderWidth: 0.5,
    borderColor: THEME.cardBorder,
    children: [
      mediumName,
      { type: 'spacer' },
      rightNode,
    ],
  };
}

function denseHoldingRow(row, colors, options, liveWindow = true, marketStatus = '开市', index = 0, metrics = null, pillWidth = null, cols = null) {
  const m = metrics || resolveDenseMetrics('systemLarge', 6);
  const result = dailyChangeValue(row, true, colors, options);
  const name = fundNameNode(row, m.nameSize, 'medium', colors, 1, 0.8, liveWindow, marketStatus);
  const metricText = cols ? formatDenseMetricText(row, options, cols) : result.fields.map((field) => field.text).join(' · ');
  const rightNode = !result.fields.length
    ? disabledFieldPill(true)
    : {
      type: 'stack',
      direction: 'row',
      alignItems: 'center',
      ...(Number.isFinite(pillWidth) && pillWidth > 0 ? { width: pillWidth } : {}),
      padding: m.pillPadding,
      borderRadius: 6,
      backgroundColor: pillBgFor(effectiveRowMetric(row)),
      children: [
        { type: 'spacer' },
        text(
          metricText,
          m.metricSize,
          'semibold',
          result.dailyChangeColor,
          1,
          0.8,
          { textAlign: 'right', fontFamily: 'Menlo' },
        ),
      ],
    };
  return {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    gap: 6,
    padding: m.rowPadding,
    borderRadius: m.rowRadius,
    backgroundColor: index % 2 === 0 ? THEME.cardBg : THEME.cardBgAlt,
    borderWidth: 0.5,
    borderColor: THEME.cardBorder,
    children: [
      name,
      { type: 'spacer' },
      rightNode,
    ],
  };
}

function stateVariantFor(state, resolvedDataStatus, tokenState) {
  if (state === '加载中' || resolvedDataStatus === 'loading') {
    return {
      icon: 'arrow.triangle.2.circlepath',
      color: THEME.accent,
      bg: '#60A5FA1E',
      border: '#60A5FA40',
      title: '正在读取持仓…',
      subtitle: '等待首次行情同步完成',
    };
  }
  if (state === '实时' || resolvedDataStatus === 'empty') {
    return {
      icon: 'tray',
      color: THEME.secondary,
      bg: '#94A3B81A',
      border: '#94A3B838',
      title: '暂无基金持仓',
      subtitle: '当前基金账户暂无持仓记录',
    };
  }
  if (tokenState && tokenState.status === 'missing') {
    return {
      icon: 'key.fill',
      color: THEME.warning,
      bg: '#FBBF241E',
      border: '#FBBF2440',
      title: '未配置登录令牌',
      subtitle: '打开养基宝 App 自动获取，或在 Env 填写 YJB_TOKEN',
    };
  }
  if (tokenState && tokenState.status === 'invalid') {
    return {
      icon: 'exclamationmark.shield.fill',
      color: THEME.positive,
      bg: '#FF6B6B1E',
      border: '#FF6B6B40',
      title: '登录令牌已失效',
      subtitle: '请重新登录养基宝 App 自动更新，或修改 YJB_TOKEN',
    };
  }
  return {
    icon: 'wifi.exclamationmark',
    color: THEME.positive,
    bg: '#FF6B6B1E',
    border: '#FF6B6B40',
    title: state || '请求失败',
    subtitle: '请检查网络或配置，稍后自动重试',
  };
}

function stateCardNode(state, resolvedDataStatus, tokenState, family) {
  const variant = stateVariantFor(state, resolvedDataStatus, tokenState);
  if (family === 'accessoryCircular') {
    return text(variant.title, 9.5, 'medium', variant.color, 2, 0.55, { textAlign: 'center' });
  }
  if (family === 'accessoryRectangular') {
    return text(variant.title, 10.5, 'medium', variant.color, 2, 0.65);
  }
  if (family === 'systemMedium') {
    return {
      type: 'stack',
      direction: 'row',
      alignItems: 'center',
      gap: 10,
      padding: [10, 14],
      borderRadius: 12,
      backgroundColor: THEME.cardBg,
      borderWidth: 0.5,
      borderColor: THEME.cardBorder,
      children: [
        {
          type: 'stack',
          direction: 'row',
          alignItems: 'center',
          width: 32,
          height: 32,
          borderRadius: 16,
          backgroundColor: variant.bg,
          borderWidth: 0.5,
          borderColor: variant.border,
          padding: [9, 9],
          children: [symbol(variant.icon, 14, variant.color)],
        },
        {
          type: 'stack',
          direction: 'column',
          alignItems: 'start',
          gap: 2,
          children: [
            text(variant.title, 13, 'semibold', THEME.primary, 1, 0.7),
            text(variant.subtitle, 10.5, 'regular', THEME.secondary, 1, 0.7),
          ],
        },
        { type: 'spacer' },
      ],
    };
  }
  const small = family === 'systemSmall';
  const badgeSize = small ? 24 : 36;
  const iconSize = small ? 12 : 16;
  const badgePad = (badgeSize - iconSize) / 2;
  return {
    type: 'stack',
    direction: 'column',
    alignItems: 'center',
    gap: small ? 4 : 6,
    padding: small ? [8, 10] : [16, 18],
    borderRadius: small ? 11 : 14,
    backgroundColor: THEME.cardBg,
    borderWidth: 0.5,
    borderColor: THEME.cardBorder,
    children: [
      {
        type: 'stack',
        direction: 'row',
        alignItems: 'center',
        width: badgeSize,
        height: badgeSize,
        borderRadius: badgeSize / 2,
        backgroundColor: variant.bg,
        borderWidth: 0.5,
        borderColor: variant.border,
        padding: [badgePad, badgePad],
        children: [symbol(variant.icon, iconSize, variant.color)],
      },
      text(variant.title, small ? 11.5 : 14, 'semibold', THEME.primary, 1, 0.65, { textAlign: 'center' }),
      text(variant.subtitle, small ? 9.5 : 11, 'regular', THEME.secondary, 2, 0.7, { textAlign: 'center' }),
    ],
  };
}

function cacheNoticeNode(resolvedDataStatus, updatedAt = '--') {
  const hasTime = updatedAt && updatedAt !== '--';
  const noticeText = resolvedDataStatus === 'expired'
    ? (hasTime ? `数据已过期（上次成功 ${updatedAt}），请打开 /__egern/refresh 重新抓取` : '数据已过期，请打开 /__egern/refresh 重新抓取')
    : resolvedDataStatus === 'quote-error'
      ? (hasTime ? `行情源请求失败，展示 ${updatedAt} 可用数据或缓存` : '行情源请求失败，当前展示可用数据或缓存')
      : (hasTime ? `当前显示 ${updatedAt} 缓存，稍后自动重试` : '当前显示缓存数据，稍后将自动重试');
  return {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    gap: 5,
    padding: [4, 8],
    borderRadius: 7,
    backgroundColor: THEME.noticeBg,
    borderWidth: 0.5,
    borderColor: THEME.noticeBorder,
    children: [
      symbol('exclamationmark.circle.fill', 10, THEME.warning),
      text(noticeText, 9.5, 'medium', THEME.warning, 1, 0.65),
    ],
  };
}

function footerNode(tokenState, compact, syncState = null) {
  const style = tokenStyleFor(tokenState);
  const children = [
    symbol(style.icon, compact ? 9 : 10, style.color),
    text(tokenStatusText(tokenState), compact ? 9 : 10, 'medium', style.color, 1, 0.65),
  ];
  if (syncState && syncState.configured) {
    const syncLabel = syncState.status === 'synced'
      ? (compact ? 'Davflare' : 'Davflare 已同步')
      : syncState.status === 'unauthorized'
        ? (compact ? '未授权' : 'Davflare 未授权')
        : (compact ? 'Davflare' : 'Davflare 同步');
    const syncColor = syncState.status === 'unauthorized' ? THEME.warning : THEME.tertiary;
    children.push({ type: 'spacer' });
    children.push(text(syncLabel, compact ? 9 : 10, 'medium', syncColor, 1, 0.7));
  }
  return {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    gap: 4,
    children,
  };
}

function makeWidget(rows, updatedAt, state, marketStatus, refreshSeconds, family, options, dataStatus = null, tokenState = null, widgetUrl = '', now = new Date(), syncState = null) {
  const compact = family === 'systemSmall' || family.startsWith('accessory');
  const lockScreen = family.startsWith('accessory');
  const resolvedDataStatus = dataStatus || resolveDataStatus(rows, marketStatus, state === '加载中' ? 'loading' : state === '实时' ? 'success' : 'error');
  const liveWindow = marketStatus === '开市' && (resolvedDataStatus === 'live' || resolvedDataStatus === 'partial');
  const displayRows = rowsByDotColorAndIncome(rows, marketStatus, liveWindow);
  const statusLabel = statusLabelFor(marketStatus, resolvedDataStatus);
  const denseLayout = !lockScreen && (
    family === 'systemLarge'
    || family === 'systemExtraLarge'
    || (family === 'systemMedium' && rows.length > 2)
  );
  const colors = {
    primary: THEME.primary,
    secondary: THEME.secondary,
    positive: THEME.positive,
    negative: THEME.negative,
    neutral: THEME.neutral,
  };
  const baseTime = now instanceof Date && !Number.isNaN(now.getTime()) ? now.getTime() : Date.now();
  const refreshAfter = new Date(baseTime + refreshSeconds * 1000).toISOString();
  const cleanUrl = widgetUrl ? String(widgetUrl).trim() : '';

  if (family === 'accessoryInline') {
    const row = displayRows[0];
    const value = row ? holdingRow(row, family, colors, options, liveWindow, marketStatus).text : state;
    const inlineWidget = {
      type: 'widget',
      refreshAfter,
      children: [text(`养基宝 · ${statusLabel} · ${value}`, 'caption2', 'medium', colors.primary, 1, 0.7)],
    };
    if (cleanUrl) inlineWidget.url = cleanUrl;
    return inlineWidget;
  }

  if (family === 'accessoryCircular') {
    const circularChildren = [
      text(statusLabel, 8.5, 'semibold', statusStyleFor(resolvedDataStatus).color, 1, 0.55, { textAlign: 'center' }),
    ];
    if (displayRows.length) {
      circularChildren.push(text(displayRows[0].name, 8, 'medium', colors.primary, 1, 0.5, { textAlign: 'center' }));
      circularChildren.push(holdingRow(displayRows[0], family, colors, options, liveWindow, marketStatus));
    } else {
      circularChildren.push(stateCardNode(state, resolvedDataStatus, tokenState, family));
    }
    const circularWidget = {
      type: 'widget',
      refreshAfter,
      padding: 4,
      gap: 1,
      children: [
        {
          type: 'stack',
          direction: 'column',
          alignItems: 'center',
          gap: 1,
          children: circularChildren,
        },
      ],
    };
    if (cleanUrl) circularWidget.url = cleanUrl;
    return circularWidget;
  }

  const children = [
    headerNode(statusLabel, resolvedDataStatus, family),
  ];

  let visibleCount = 0;
  let denseMetrics = null;
  if (!rows.length) {
    children.push({ type: 'spacer' });
    children.push(stateCardNode(state, resolvedDataStatus, tokenState, family));
  } else {
    const summaryCard = summaryCardNode(rows, resolvedDataStatus, family, denseLayout, colors);
    if (summaryCard) children.push(summaryCard);

    if (denseLayout) {
      const maxDenseRows = family === 'systemMedium'
        ? (displayRows.length > 5 ? 4 : displayRows.length)
        : (displayRows.length > 11 ? 10 : displayRows.length);
      const visible = displayRows.slice(0, maxDenseRows);
      visibleCount = visible.length;
      const hasOverflowNote = displayRows.length > visible.length;
      denseMetrics = resolveDenseMetrics(family, visible.length, hasOverflowNote);
      const metricCols = computeDenseMetricColumns(visible, options);
      const pillWidth = computeDensePillWidth(visible, options, denseMetrics, family, metricCols);
      visible.forEach((row, index) => {
        children.push(denseHoldingRow(row, colors, options, liveWindow, marketStatus, index, denseMetrics, pillWidth, metricCols));
      });
      if (displayRows.length > visible.length) {
        children.push(text(
          `另有 ${displayRows.length - visible.length} 只`,
          family === 'systemMedium' ? 8.5 : 9.5,
          'medium',
          colors.secondary,
          1,
          0.7,
        ));
      }
    } else {
      const visible = displayRows.slice(0, family === 'systemSmall' ? 1 : lockScreen ? 1 : 2);
      visibleCount = visible.length;
      for (const row of visible) {
        children.push(holdingRow(row, family, colors, options, liveWindow, marketStatus));
      }
      if (displayRows.length > visible.length) {
        children.push(text(
          `另有 ${displayRows.length - visible.length} 只`,
          lockScreen ? 8.5 : 9.5,
          'medium',
          colors.secondary,
          1,
          0.7,
        ));
      }
    }

    if (
      (resolvedDataStatus === 'error' || resolvedDataStatus === 'quote-error' || resolvedDataStatus === 'expired')
      && (family === 'systemLarge' || family === 'systemExtraLarge' || (!denseLayout && family === 'systemMedium'))
      && displayRows.length <= 8
    ) {
      children.push(cacheNoticeNode(resolvedDataStatus, updatedAt));
    }
  }

  if (!lockScreen) {
    children.push({ type: 'spacer' });
    if (!compact) {
      children.push({
        type: 'stack',
        direction: 'row',
        height: 1,
        backgroundColor: THEME.divider,
        children: [{ type: 'spacer' }],
      });
    }
    children.push(footerNode(tokenState, compact, syncState));
  }

  const padding = lockScreen
    ? 4
    : family === 'systemSmall'
      ? 11
      : family === 'systemMedium'
        ? (denseLayout ? [8, 12] : [10, 12])
        : (denseLayout && visibleCount > 8 ? [11, 13] : 14);
  const gap = lockScreen
    ? 2
    : family === 'systemSmall'
      ? 5
      : family === 'systemMedium'
        ? (denseLayout ? (visibleCount > 4 ? 1.5 : 2) : 5)
        : (denseMetrics ? denseMetrics.rowGap : 8);

  const root = {
    type: 'widget',
    refreshAfter,
    padding,
    gap,
    children,
  };
  if (!lockScreen) root.backgroundGradient = THEME.bgGradient;
  if (cleanUrl) root.url = cleanUrl;
  return root;
}

function md5(input) {
  const bytes = unescape(encodeURIComponent(input));
  const words = [];
  for (let i = 0; i < bytes.length; i += 1) {
    words[i >> 2] = (words[i >> 2] || 0) | (bytes.charCodeAt(i) << ((i % 4) * 8));
  }
  const bitLength = bytes.length * 8;
  words[bitLength >> 5] = (words[bitLength >> 5] || 0) | (0x80 << (bitLength % 32));
  words[(((bitLength + 64) >>> 9) << 4) + 14] = bitLength;
  const add = (a, b) => (a + b) | 0;
  const rol = (value, shift) => (value << shift) | (value >>> (32 - shift));
  const ff = (a, b, c, d, x, s, t) => add(rol(add(add(a, (b & c) | (~b & d)), add(x, t)), s), b);
  const gg = (a, b, c, d, x, s, t) => add(rol(add(add(a, (b & d) | (c & ~d)), add(x, t)), s), b);
  const hh = (a, b, c, d, x, s, t) => add(rol(add(add(a, b ^ c ^ d), add(x, t)), s), b);
  const ii = (a, b, c, d, x, s, t) => add(rol(add(add(a, c ^ (b | ~d)), add(x, t)), s), b);
  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;
  for (let offset = 0; offset < words.length; offset += 16) {
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;
    a = ff(a,b,c,d,words[offset+0]||0,7,-680876936); d = ff(d,a,b,c,words[offset+1]||0,12,-389564586); c = ff(c,d,a,b,words[offset+2]||0,17,606105819); b = ff(b,c,d,a,words[offset+3]||0,22,-1044525330);
    a = ff(a,b,c,d,words[offset+4]||0,7,-176418897); d = ff(d,a,b,c,words[offset+5]||0,12,1200080426); c = ff(c,d,a,b,words[offset+6]||0,17,-1473231341); b = ff(b,c,d,a,words[offset+7]||0,22,-45705983);
    a = ff(a,b,c,d,words[offset+8]||0,7,1770035416); d = ff(d,a,b,c,words[offset+9]||0,12,-1958414417); c = ff(c,d,a,b,words[offset+10]||0,17,-42063); b = ff(b,c,d,a,words[offset+11]||0,22,-1990404162);
    a = ff(a,b,c,d,words[offset+12]||0,7,1804603682); d = ff(d,a,b,c,words[offset+13]||0,12,-40341101); c = ff(c,d,a,b,words[offset+14]||0,17,-1502002290); b = ff(b,c,d,a,words[offset+15]||0,22,1236535329);
    a = gg(a,b,c,d,words[offset+1]||0,5,-165796510); d = gg(d,a,b,c,words[offset+6]||0,9,-1069501632); c = gg(c,d,a,b,words[offset+11]||0,14,643717713); b = gg(b,c,d,a,words[offset+0]||0,20,-373897302);
    a = gg(a,b,c,d,words[offset+5]||0,5,-701558691); d = gg(d,a,b,c,words[offset+10]||0,9,38016083); c = gg(c,d,a,b,words[offset+15]||0,14,-660478335); b = gg(b,c,d,a,words[offset+4]||0,20,-405537848);
    a = gg(a,b,c,d,words[offset+9]||0,5,568446438); d = gg(d,a,b,c,words[offset+14]||0,9,-1019803690); c = gg(c,d,a,b,words[offset+3]||0,14,-187363961); b = gg(b,c,d,a,words[offset+8]||0,20,1163531501);
    a = gg(a,b,c,d,words[offset+13]||0,5,-1444681467); d = gg(d,a,b,c,words[offset+2]||0,9,-51403784); c = gg(c,d,a,b,words[offset+7]||0,14,1735328473); b = gg(b,c,d,a,words[offset+12]||0,20,-1926607734);
    a = hh(a,b,c,d,words[offset+5]||0,4,-378558); d = hh(d,a,b,c,words[offset+8]||0,11,-2022574463); c = hh(c,d,a,b,words[offset+11]||0,16,1839030562); b = hh(b,c,d,a,words[offset+14]||0,23,-35309556);
    a = hh(a,b,c,d,words[offset+1]||0,4,-1530992060); d = hh(d,a,b,c,words[offset+4]||0,11,1272893353); c = hh(c,d,a,b,words[offset+7]||0,16,-155497632); b = hh(b,c,d,a,words[offset+10]||0,23,-1094730640);
    a = hh(a,b,c,d,words[offset+13]||0,4,681279174); d = hh(d,a,b,c,words[offset+0]||0,11,-358537222); c = hh(c,d,a,b,words[offset+3]||0,16,-722521979); b = hh(b,c,d,a,words[offset+6]||0,23,76029189);
    a = hh(a,b,c,d,words[offset+9]||0,4,-640364487); d = hh(d,a,b,c,words[offset+12]||0,11,-421815835); c = hh(c,d,a,b,words[offset+15]||0,16,530742520); b = hh(b,c,d,a,words[offset+2]||0,23,-995338651);
    a = ii(a,b,c,d,words[offset+0]||0,6,-198630844); d = ii(d,a,b,c,words[offset+7]||0,10,1126891415); c = ii(c,d,a,b,words[offset+14]||0,15,-1416354905); b = ii(b,c,d,a,words[offset+5]||0,21,-57434055);
    a = ii(a,b,c,d,words[offset+12]||0,6,1700485571); d = ii(d,a,b,c,words[offset+3]||0,10,-1894986606); c = ii(c,d,a,b,words[offset+10]||0,15,-1051523); b = ii(b,c,d,a,words[offset+1]||0,21,-2054922799);
    a = ii(a,b,c,d,words[offset+8]||0,6,1873313359); d = ii(d,a,b,c,words[offset+15]||0,10,-30611744); c = ii(c,d,a,b,words[offset+6]||0,15,-1560198380); b = ii(b,c,d,a,words[offset+13]||0,21,1309151649);
    a = ii(a,b,c,d,words[offset+4]||0,6,-145523070); d = ii(d,a,b,c,words[offset+11]||0,10,-1120210379); c = ii(c,d,a,b,words[offset+2]||0,15,718787259); b = ii(b,c,d,a,words[offset+9]||0,21,-343485551);
    a0 = add(a0, a); b0 = add(b0, b); c0 = add(c0, c); d0 = add(d0, d);
  }
  const hex = (value) => {
    let output = '';
    for (let i = 0; i < 4; i += 1) {
      output += (`0${((value >> (i * 8)) & 0xff).toString(16)}`).slice(-2);
    }
    return output;
  };
  return `${hex(a0)}${hex(b0)}${hex(c0)}${hex(d0)}`;
}

function buildSignature(base, path, token, secret, timestamp, api) {
  const pathOnly = path.split('?')[0];
  const source = api === 'old'
    ? `${pathOnly}${token}${timestamp}${secret}`
    : `${base}${pathOnly}${token}${secret}${timestamp}`;
  return md5(source);
}

function createRunScope(deadlineMs = FETCH_DEADLINE_MS) {
  const timers = new Set();
  const inFlight = new Map();
  const scope = {
    active: true,
    deadlineAt: Date.now() + deadlineMs,
    timers,
    inFlight,
    remainingMs() {
      return Math.max(0, scope.deadlineAt - Date.now());
    },
    sleep(ms) {
      if (!scope.active) return Promise.resolve(false);
      const waitMs = Math.min(ms, scope.remainingMs());
      if (waitMs <= 0) return Promise.resolve(false);
      return new Promise((resolve) => {
        const id = setTimeout(() => {
          timers.delete(id);
          resolve(scope.active);
        }, waitMs);
        timers.add(id);
      });
    },
    dispose() {
      if (!scope.active) return;
      scope.active = false;
      for (const id of timers) clearTimeout(id);
      timers.clear();
      inFlight.clear();
    },
  };
  return scope;
}

function createAbortedError() {
  const error = new Error('请求已取消');
  error.aborted = true;
  return error;
}

function withScopeTimeout(scope, timeoutMs, promise) {
  if (!scope || !scope.active) return promise;
  let timerId = null;
  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      if (scope.timers) scope.timers.delete(timerId);
      const err = new Error('请求超时');
      err.timeout = true;
      reject(err);
    }, timeoutMs);
    if (scope.timers) scope.timers.add(timerId);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timerId !== null) {
      clearTimeout(timerId);
      if (scope.timers) scope.timers.delete(timerId);
    }
  });
}

async function request(ctx, { base, path, token, secret, api, method = 'GET', body, policy, tokenState, scope }) {
  if (scope && !scope.active) throw createAbortedError();
  const dedupeKey = scope ? `${method}:${base}${path}:${body ? JSON.stringify(body) : ''}` : '';
  if (scope && dedupeKey && scope.inFlight.has(dedupeKey)) {
    return scope.inFlight.get(dedupeKey);
  }
  const runRequest = async () => {
    if (scope && !scope.active) throw createAbortedError();
    markTokenAttempt(tokenState);
    const timestamp = Math.floor(Date.now() / 1000);
    const headers = {
      'Request-Time': String(timestamp),
      'Request-Sign': buildSignature(base, path, token, secret, timestamp, api),
      Authorization: api === 'new' ? `ios:${token}` : token,
      'Content-Type': 'application/json',
      Accept: api === 'new' ? '*/*' : 'application/json',
    };
    if (api === 'new') {
      headers['Accept-Language'] = 'zh-Hans-CN;q=1.0, en-CN;q=0.9';
      headers['Accept-Encoding'] = 'gzip, deflate';
      headers['User-Agent'] = 'YJB/2.0.13 (com.xiaoduotou.yjb; build:975; iOS 26.5.0) Alamofire/5.10.2 iPad8,6';
      headers.Cookie = 'cna=1c1bb34ac9014f8ab07e6e9943d98cb9';
    }
    const timeoutMs = scope ? Math.max(1000, Math.min(HTTP_TIMEOUT_MS, scope.remainingMs() || 1000)) : HTTP_TIMEOUT_MS;
    const options = { headers, timeout: timeoutMs };
    if (policy) options.policy = policy;
    if (body) options.body = body;
    let response;
    try {
      const httpCall = method === 'POST'
        ? ctx.http.post(`${base}${path}`, options)
        : ctx.http.get(`${base}${path}`, options);
      response = await withScopeTimeout(scope, timeoutMs, httpCall);
    } catch (error) {
      if (scope && !scope.active) throw createAbortedError();
      const timedOut = Boolean(error && error.timeout)
        || /timeout|timed out|超时/i.test(String(error && error.message || ''));
      markTokenFailure(tokenState, timedOut ? '请求超时' : '网络错误');
      throw error;
    }
    if (scope && !scope.active) throw createAbortedError();
    if (response.status < 200 || response.status >= 300) {
      const invalid = response.status === 401 || response.status === 403;
      markTokenFailure(tokenState, invalid ? '令牌无效' : `HTTP ${response.status}`, invalid);
      const httpError = new Error(invalid ? '登录令牌已失效，请重新登录' : `HTTP ${response.status}`);
      httpError.code = response.status;
      httpError.status = response.status;
      throw httpError;
    }
    let payload;
    try {
      const jsonTimeoutMs = scope ? Math.max(1000, Math.min(timeoutMs, scope.remainingMs() || 1000)) : timeoutMs;
      payload = await withScopeTimeout(scope, jsonTimeoutMs, response.json());
    } catch (error) {
      if (scope && !scope.active) throw createAbortedError();
      const timedOut = Boolean(error && error.timeout)
        || /timeout|timed out|超时/i.test(String(error && error.message || ''));
      markTokenFailure(tokenState, timedOut ? '请求超时' : '响应解析失败');
      throw new Error(timedOut ? '响应读取超时' : '服务返回的内容无法解析');
    }
    if (scope && !scope.active) throw createAbortedError();
    try {
      const result = unwrap(payload);
      markTokenSuccess(tokenState);
      return result;
    } catch (error) {
      if (scope && !scope.active) throw createAbortedError();
      if (Number(error && error.code) === 1001) {
        markTokenSuccess(tokenState);
        throw error;
      }
      const invalid = Number(error && error.code) === 401 || Number(error && error.code) === 403;
      markTokenFailure(tokenState, invalid ? '令牌无效' : '请求失败', invalid);
      throw error;
    }
  };

  const promise = runRequest();
  if (scope && dedupeKey) {
    scope.inFlight.set(dedupeKey, promise);
    promise.finally(() => {
      if (scope.inFlight.get(dedupeKey) === promise) scope.inFlight.delete(dedupeKey);
    }).catch(() => {});
  }
  return promise;
}

async function requestQuote(ctx, options) {
  const diagnostics = options.quoteDiagnostics;
  if (options.scope && !options.scope.active) return { _noRetry: true };
  if (diagnostics) diagnostics.attempted += 1;
  try {
    const quote = readObject(await request(ctx, options));
    if (diagnostics) {
      if (hasUsableQuote(quote)) diagnostics.usable += 1;
      else diagnostics.empty += 1;
    }
    return quote;
  } catch (error) {
    if (error && error.aborted) return { _noRetry: true };
    if (Number(error && error.code) === 401 || Number(error && error.code) === 403) {
      if (diagnostics) diagnostics.failed += 1;
      return { _noRetry: true, _authFailed: true };
    }
    if (Number(error && error.code) === 1001) {
      if (diagnostics) diagnostics.empty += 1;
      return { _noRetry: true, _businessUnsupported: true };
    }
    if (diagnostics) diagnostics.failed += 1;
    return {};
  }
}

function hasDailyRate(quote = {}) {
  return pickNumber(
    quote.gszzl, quote.vgszzl, quote.zsgzzl, quote.increase_rate, quote.increaseRate,
    quote.day_growth_rate, quote.dayGrowthRate, quote.change_percent, quote.changePercent,
    quote.change_rate, quote.changeRate, quote.rate, quote.growth_rate, quote.growthRate,
    quote.rise_rate, quote.riseRate, quote.weighted_increase_rate, quote.average_increase_rate,
    quote.weightedIncreaseRate, quote.averageIncreaseRate, quote.increase, quote.change,
  ) !== null;
}

function hasDailyAmount(quote = {}) {
  return pickNumber(
    quote.estimate_amount, quote.estimated_amount, quote.gsz_change_amount,
    quote.vgsz_change_amount, quote.estimate_profit, quote.estimated_profit,
    quote.estimateProfit, quote.estimatedProfit, quote.increase_amount,
    quote.increaseAmount, quote.change_amount, quote.changeAmount,
    quote.daily_change_amount, quote.dailyChangeAmount, quote.day_earn,
    quote.today_earn, quote.daily_profit, quote.dailyProfit, quote.today_profit,
    quote.todayProfit, quote.day_income, quote.dayIncome, quote.profit_today,
    quote.profitToday, quote.profit, quote.income, quote.today_change, quote.todayChange,
  ) !== null;
}

function hasNavPair(quote = {}) {
  const quoteNav = pickNumber(
    quote.gsz, quote.vgsz, quote.zsgz, quote.estimate_nav, quote.estimated_nav,
    quote.estimateNav, quote.estimatedNav, quote.nav,
    quote.latest_nav, quote.latestNav, quote.unit_nav, quote.unitNetValue,
  );
  const lastNav = pickNumber(
    quote.last_net, quote.last_nav, quote.lastNet, quote.previous_nav, quote.previousNav, quote.dwjz,
  );
  return quoteNav !== null && lastNav !== null && lastNav > 0;
}

function hasUsableQuote(quote = {}) {
  return hasDailyRate(quote) || hasDailyAmount(quote) || hasNavPair(quote);
}

async function requestQuoteWithRetry(ctx, options, attempts = QUOTE_ATTEMPTS, requireRate = false) {
  let result = {};
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (options.scope && !options.scope.active) return { _noRetry: true };
    result = await requestQuote(ctx, options);
    if (result._noRetry) return result;
    const complete = requireRate ? hasDailyRate(result) : hasUsableQuote(result);
    const usableAmount = requireRate && hasDailyAmount(result);
    if (complete || usableAmount) return result;
    if (attempt + 1 < attempts) {
      const delay = QUOTE_RETRY_DELAY_MS * (attempt + 1);
      const keepGoing = options.scope
        ? await options.scope.sleep(delay)
        : await new Promise((resolve) => setTimeout(() => resolve(true), delay));
      if (!keepGoing) return { _noRetry: true };
    }
  }
  return result;
}

function historyTimestamp(item) {
  return parseTimestamp(pickText(
    item.date, item.nav_date, item.navDate, item.trade_date, item.tradeDate,
    item.gztime, item.update_time, item.updated_at, item.timestamp, item.sjrq,
  ));
}

function historyNav(item) {
  return pickNumber(
    item.nav, item.unit_nav, item.unit_net, item.unitNetValue, item.net_value,
    item.netValue, item.dwjz, item.latest_nav, item.latestNav, item.value,
  );
}

async function fetchHistoryQuote(ctx, { base, token, secret, policy, fundId, tokenState, quoteDiagnostics, scope }) {
  if (scope && !scope.active) return { _noRetry: true };
  if (quoteDiagnostics) quoteDiagnostics.attempted += 1;
  try {
    const data = await request(ctx, {
      base,
      path: `/market/v1/fund-nav/fund-history-nav?fund_id=${encodeURIComponent(fundId)}`,
      token, secret, api: 'new', policy, tokenState, scope,
    });
    const history = readList(data)
      .filter((item) => item && typeof item === 'object')
      .sort((a, b) => {
        const at = historyTimestamp(a)?.getTime() || 0;
        const bt = historyTimestamp(b)?.getTime() || 0;
        return bt - at;
      });
    if (!history.length) return {};
    const current = history[0];
    const previous = history.slice(1).find((item) => historyNav(item) !== null);
    const currentNav = historyNav(current);
    const previousNav = previous ? historyNav(previous) : null;
    const dailyRate = hasDailyRate(current)
      ? current
      : currentNav !== null && previousNav !== null && previousNav !== 0
        ? { ...current, day_growth_rate: (currentNav - previousNav) / previousNav * 100 }
        : current;
    if (quoteDiagnostics) {
      if (hasUsableQuote(dailyRate)) quoteDiagnostics.usable += 1;
      else quoteDiagnostics.empty += 1;
    }
    return {
      ...dailyRate,
      nav: currentNav,
      last_nav: previousNav,
      update_time: pickText(
        current.update_time, current.updated_at, current.timestamp,
        current.date, current.nav_date, current.trade_date,
      ),
    };
  } catch (error) {
    if (error && error.aborted) return { _noRetry: true };
    if (Number(error && error.code) === 401 || Number(error && error.code) === 403) {
      if (quoteDiagnostics) quoteDiagnostics.failed += 1;
      return { _noRetry: true, _authFailed: true };
    }
    if (quoteDiagnostics) quoteDiagnostics.failed += 1;
    return {};
  }
}

async function mapWithConcurrency(items, limit, worker, scope = null) {
  const results = new Array(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(Math.max(1, limit), items.length);
  const runners = Array.from({ length: workerCount }, async () => {
    while (true) {
      if (scope && !scope.active) return;
      const index = nextIndex;
      nextIndex += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

function createQuoteSourceHealth() {
  return {
    misses: new Map(),
    pending: new Map(),
    disabled: new Set(),
  };
}

async function requestQuoteSource(health, sourceKey, runner) {
  if (health.disabled.has(sourceKey)) return {};
  const misses = health.misses.get(sourceKey) || 0;
  const pending = health.pending.get(sourceKey) || 0;
  if (misses + pending >= 3) {
    health.disabled.add(sourceKey);
    return {};
  }
  health.pending.set(sourceKey, pending + 1);
  let result = {};
  try {
    result = await runner();
  } finally {
    const remaining = (health.pending.get(sourceKey) || 1) - 1;
    if (remaining > 0) health.pending.set(sourceKey, remaining);
    else health.pending.delete(sourceKey);
  }
  if (result && result._authFailed) return result;
  if (result && result._businessUnsupported) {
    // Code 1001 indicates this fund lacks heavy-stock valuation on the endpoint,
    // not an outage of the source itself; avoid tripping the circuit breaker.
    return {};
  }
  if (result && result._noRetry) return {};
  if (hasUsableQuote(result)) {
    health.misses.delete(sourceKey);
    health.disabled.delete(sourceKey);
    return result;
  }
  const totalMisses = (health.misses.get(sourceKey) || 0) + 1;
  health.misses.set(sourceKey, totalMisses);
  // A source that misses several consecutive funds is probably unavailable.
  // Stop probing it for the rest of this refresh and move to the next source.
  if (totalMisses >= 3) health.disabled.add(sourceKey);
  return {};
}

function hasFreshBatchQuote(_holding = {}, info = {}, env = {}, now = new Date()) {
  if (!info || typeof info !== 'object') return false;
  const quoteTime = pickText(
    info.gztime, info.vgsztime, info.zsgztime, info.estimate_time, info.quote_time, info.time,
  );
  if (!quoteTime) return false;
  const quoteAt = parseTimestamp(quoteTime, now);
  if (!quoteAt || !quoteIsFresh(quoteAt, now.getTime(), env) || !valuationIsCurrent(info, now)) return false;
  const hasLiveValuationField = pickNumber(
    info.gszzl, info.vgszzl, info.zsgzzl,
    info.weighted_increase_rate, info.average_increase_rate,
    info.weightedIncreaseRate, info.averageIncreaseRate,
    info.estimate_amount, info.estimated_amount,
  ) !== null;
  return hasLiveValuationField;
}

async function fetchNewQuotes(ctx, { base, token, secret, policy, fundIds, tokenState, quoteDiagnostics, scope }) {
  const uniqueFundIds = [...new Set(fundIds.map((id) => String(id)))];
  const sourceHealth = createQuoteSourceHealth();
  let authFailed = false;
  const pairs = await mapWithConcurrency(uniqueFundIds, QUOTE_CONCURRENCY, async (fundId) => {
    if (authFailed || (scope && !scope.active)) return [fundId, {}];
    // The rate endpoint is the lightest endpoint and contains the fields needed by
    // the widget. Query it first so a slow valuation endpoint cannot starve later funds.
    const rate = await requestQuoteSource(sourceHealth, 'increase-rate', () => requestQuoteWithRetry(ctx, {
      base,
      path: `/market/v1/fund/increase-rate?fund_id=${encodeURIComponent(fundId)}`,
      token, secret, api: 'new', policy, tokenState, quoteDiagnostics, scope,
    }, QUOTE_ATTEMPTS, true));
    if (rate._authFailed) {
      authFailed = true;
      return [fundId, {}];
    }
    if (hasUsableQuote(rate)) return [fundId, { ...rate, _quoteSource: 'realtime' }];
    if (authFailed) return [fundId, {}];

    const estimate = await requestQuoteSource(sourceHealth, 'gz-data', () => requestQuoteWithRetry(ctx, {
      base,
      path: `/market/v1/fund/gz-data?fund_id=${encodeURIComponent(fundId)}&source=1`,
      token, secret, api: 'new', policy, tokenState, quoteDiagnostics, scope,
    }, 1));
    if (estimate._authFailed) {
      authFailed = true;
      return [fundId, {}];
    }
    let merged = { ...estimate, ...rate };
    if (!hasUsableQuote(merged) && !authFailed) {
      const overview = await requestQuoteSource(sourceHealth, 'overview', () => requestQuote(ctx, {
        base,
        path: `/market/v1/fund/overview?data_source=1&fund_id=${encodeURIComponent(fundId)}`,
        token, secret, api: 'new', policy, tokenState, quoteDiagnostics, scope,
      }));
      if (overview._authFailed) {
        authFailed = true;
        return [fundId, {}];
      }
      merged = { ...overview, ...merged, _quoteSource: 'overview' };
    }
    if (!hasUsableQuote(merged) && !authFailed) {
      const history = await requestQuoteSource(sourceHealth, 'history', () => fetchHistoryQuote(ctx, {
        base, token, secret, policy, fundId, tokenState, quoteDiagnostics, scope,
      }));
      if (history._authFailed) {
        authFailed = true;
        return [fundId, {}];
      }
      merged = { ...history, ...merged, _quoteSource: 'history' };
    }
    if (!merged._quoteSource && hasUsableQuote(merged)) merged._quoteSource = 'estimate';
    return [fundId, merged];
  }, scope);
  return new Map(pairs.filter(Boolean));
}

async function discoverFirstAccountId(ctx, { base, token, secret, policy, tokenState, scope }) {
  const accountData = await request(ctx, {
    base, path: '/users/v1/user-account', token, secret, api: 'new', policy, tokenState, scope,
  });
  const accounts = readList(accountData);
  return accounts[0] && accounts[0].id ? String(accounts[0].id) : '';
}

async function fetchNew(ctx, env, tokenState, cache = null, scope = null, now = new Date()) {
  const token = pickText(env.YJB_TOKEN).trim();
  const secret = pickText(env.YJB_SIGNING_SECRET).trim() || DEFAULT_SIGNING_SECRET;
  const base = (pickText(env.YJB_API_BASE).trim() || DEFAULT_BASE).replace(/\/+$/, '');
  const policy = pickText(env.YJB_POLICY).trim();
  if (!token || !secret) {
    if (!token && tokenState.status !== 'invalid') tokenState.status = 'missing';
    else if (token) markTokenFailure(tokenState, '签名密钥未配置');
    throw new Error('请在小组件配置中填写 YJB_TOKEN 和 YJB_SIGNING_SECRET');
  }
  const tokenKey = md5(`${base}:${token}`);
  let accountId = pickText(env.YJB_ACCOUNT_ID).trim();
  let usedCachedAccount = false;
  if (!accountId && cache && cache.accountId && cache.tokenKey === tokenKey
    && cache.savedAt && Date.now() - cache.savedAt < CACHE_TTL_SECONDS * 1000) {
    accountId = String(cache.accountId);
    usedCachedAccount = true;
  }
  if (!accountId) {
    accountId = await discoverFirstAccountId(ctx, { base, token, secret, policy, tokenState, scope });
    if (!accountId) return { rows: [], marketStatus: fallbackMarketStatus(env, now), accountId: '', tokenKey };
  }
  let holdingsData;
  try {
    holdingsData = await request(ctx, {
      base,
      path: `/position/v1/static/fund-accounts/${encodeURIComponent(accountId)}/funds`,
      token, secret, api: 'new', policy,
      tokenState, scope,
    });
  } catch (error) {
    const authError = Number(error && error.code) === 401 || Number(error && error.code) === 403 || (error && error.aborted);
    if (!usedCachedAccount || authError) throw error;
    accountId = await discoverFirstAccountId(ctx, { base, token, secret, policy, tokenState, scope });
    if (!accountId) return { rows: [], marketStatus: fallbackMarketStatus(env, now), accountId: '', tokenKey };
    holdingsData = await request(ctx, {
      base,
      path: `/position/v1/static/fund-accounts/${encodeURIComponent(accountId)}/funds`,
      token, secret, api: 'new', policy,
      tokenState, scope,
    });
  }
  let holdings = readList(holdingsData);
  if (!holdings.length && usedCachedAccount) {
    const refreshedAccountId = await discoverFirstAccountId(ctx, { base, token, secret, policy, tokenState, scope });
    if (refreshedAccountId && refreshedAccountId !== accountId) {
      accountId = refreshedAccountId;
      holdings = readList(await request(ctx, {
        base,
        path: `/position/v1/static/fund-accounts/${encodeURIComponent(accountId)}/funds`,
        token, secret, api: 'new', policy,
        tokenState, scope,
      }));
    }
  }
  if (!holdings.length) return { rows: [], marketStatus: fallbackMarketStatus(env, now), accountId, tokenKey };
  const fundIds = [...new Set(holdings
    .map(fundIdOf)
    .filter((id) => id !== undefined && id !== null)
    .map((id) => String(id)))];
  let fundInfo = [];
  if (fundIds.length) {
    try {
      fundInfo = readList(await request(ctx, {
        base,
        path: '/market/v1/fund/batch',
        token,
        secret,
        api: 'new',
        policy,
        tokenState,
        scope,
        method: 'POST',
        body: { funds: fundIds.map((fund_id) => ({ fund_id, data_source: '1' })) },
      }));
    } catch (error) {
      if (error && error.aborted) throw error;
      // Fund metadata is supplemental. Keep holdings and let quote fallbacks
      // populate the values when the batch endpoint is unavailable.
      fundInfo = [];
    }
  }
  const explicitStatus = explicitStatusFromRecords([...holdings, ...fundInfo]);
  const quoteDiagnostics = { attempted: 0, usable: 0, empty: 0, failed: 0 };
  const infoById = new Map();
  for (const info of fundInfo) {
    const id = fundIdOf(info);
    if (id !== null && id !== undefined) infoById.set(String(id), info);
  }
  const holdingById = new Map();
  for (const holding of holdings) {
    const id = fundIdOf(holding);
    if (id !== null && id !== undefined && !holdingById.has(String(id))) holdingById.set(String(id), holding);
  }
  const quoteById = new Map();
  const idsToQuery = [];
  if (fundIds.length && explicitStatus !== '休市') {
    for (const fundId of fundIds) {
      const holding = holdingById.get(fundId) || {};
      const info = infoById.get(fundId) || {};
      if (hasFreshBatchQuote(holding, info, env, now)) {
        quoteById.set(fundId, { ...holding, ...info, _quoteSource: 'realtime' });
        quoteDiagnostics.attempted += 1;
        quoteDiagnostics.usable += 1;
      } else {
        idsToQuery.push(fundId);
      }
    }
    if (idsToQuery.length) {
      const fetchedQuotes = await fetchNewQuotes(ctx, {
        base, token, secret, policy, fundIds: idsToQuery, tokenState, quoteDiagnostics, scope,
      });
      for (const [fundId, quote] of fetchedQuotes.entries()) {
        quoteById.set(fundId, quote);
      }
    }
  }
  const rows = normalizeRows(holdings, fundInfo, quoteById, env, now);
  return { rows, marketStatus: resolveMarketStatus(rows, env, now), quoteDiagnostics, accountId, tokenKey };
}

async function fetchOld(ctx, env, tokenState, scope = null, now = new Date()) {
  const token = pickText(env.YJB_TOKEN).trim();
  const secret = pickText(env.YJB_SIGNING_SECRET).trim();
  const accountId = pickText(env.YJB_ACCOUNT_ID).trim();
  if (!token || !secret || !accountId) {
    if (!token && tokenState.status !== 'invalid') tokenState.status = 'missing';
    else if (token && (!secret || !accountId)) markTokenFailure(tokenState, '旧接口配置不完整');
    throw new Error('旧接口需要配置 YJB_TOKEN、YJB_SIGNING_SECRET 和 YJB_ACCOUNT_ID');
  }
  const base = (pickText(env.YJB_API_BASE).trim() || 'http://browser-plug-api.yangjibao.com').replace(/\/+$/, '');
  const policy = pickText(env.YJB_POLICY).trim();
  const data = await request(ctx, {
    base,
    path: `/fund_hold?account_id=${encodeURIComponent(accountId)}`,
    token,
    secret,
    api: 'old',
    policy,
    tokenState,
    scope,
  });
  const rows = readList(data).map((holding) => {
    const nav = holding.nv_info || {};
    const dailyChangePct = pickNumber(nav.gszzl, nav.vgszzl, nav.zsgzzl, holding.day_growth_rate);
    const estimateNav = pickNumber(nav.gsz, nav.vgsz, nav.zsgz);
    const lastNav = pickNumber(holding.last_net, holding.last_nav);
    const shares = pickNumber(holding.hold_share, holding.shares);
    const explicitMarketValue = pickNumber(holding.money, holding.market_value);
    const baselineMarketValue = explicitMarketValue
      ?? (shares !== null && lastNav !== null && lastNav > 0 ? shares * lastNav : null);
    const dailyChangeAmount = explicitMarketValue !== null && dailyChangePct !== null
      ? explicitMarketValue * dailyChangePct / 100
      : shares !== null && estimateNav !== null && lastNav !== null
        ? shares * (estimateNav - lastNav)
        : baselineMarketValue !== null && dailyChangePct !== null
          ? baselineMarketValue * dailyChangePct / 100
          : null;
    const explicitStatus = explicitMarketStatus(nav.market_status, nav.marketStatus, nav.status, nav.is_open);
    const quoteAt = parseTimestamp(pickText(nav.gztime, nav.vgsztime, nav.zsgztime, nav.update_time, nav.updated_at), now);
    const sourceIsLive = dailyChangePct !== null || dailyChangeAmount !== null;
    const fresh = quoteIsFresh(quoteAt, now.getTime(), env);
    return {
      name: String(holding.short_name || holding.name || holding.code || '基金'),
      dailyChangeAmount,
      dailyChangePct,
      latestNavFetched: [estimateNav, lastNav].some((value) => value !== null && value > 0),
      dailyChangeIsLive: sourceIsLive && fresh,
      dailyChangeSource: sourceIsLive && !fresh ? 'stale' : 'realtime',
      marketStatus: explicitStatus || fallbackMarketStatus(env, now),
      marketStatusExplicit: explicitStatus !== null,
      quoteAt: quoteAt ? quoteAt.toISOString() : null,
    };
  });
  return { rows, marketStatus: resolveMarketStatus(rows, env, now) };
}

function settingEnabled(env, name, fallback = true) {
  const value = env && env[name];
  if (value == null || String(value).trim() === '') return fallback;
  return !['false', '0', 'no', 'off'].includes(String(value).trim().toLowerCase());
}

function getHeader(headers, name) {
  if (!headers) return null;
  try {
    if (typeof headers.get === 'function') {
      const value = headers.get(name);
      if (value != null && value !== '') return String(value);
    }
    const lower = name.toLowerCase();
    const matchedKey = Object.keys(headers).find((key) => key.toLowerCase() === lower);
    const value = matchedKey ? headers[matchedKey] : undefined;
    if (value == null) return null;
    return Array.isArray(value) ? String(value[0] ?? '') : String(value);
  } catch (_) {
    return null;
  }
}

export function parseCapturedToken(raw) {
  if (typeof raw !== 'string') return '';
  const stripped = raw.trim().replace(/^(?:ios:|bearer\s+)/i, '').trim();
  if (!stripped || stripped.length < 16) return '';
  if (/\s/.test(stripped) || /^<.*>$/.test(stripped)) return '';
  return stripped;
}

function extractAccountIdFromUrl(url) {
  const match = String(url || '').match(/\/fund-accounts\/([A-Za-z0-9_-]+)\/funds(?:[/?#]|$)/);
  return match ? match[1] : '';
}

function isTargetApiUrl(url, env = {}) {
  const configured = pickText(env.YJB_API_BASE).trim().replace(/\/+$/, '');
  const expectedBase = configured || DEFAULT_BASE;
  const normalizedUrl = String(url || '');
  return normalizedUrl.startsWith(`${expectedBase}/`) || normalizedUrl === expectedBase;
}

async function readStorageJson(ctx, key) {
  if (!ctx || !ctx.storage) return null;
  try {
    if (typeof ctx.storage.getJSON === 'function') {
      const value = await Promise.resolve(ctx.storage.getJSON(key));
      return value && typeof value === 'object' ? value : null;
    }
    if (typeof ctx.storage.get === 'function') {
      const raw = await Promise.resolve(ctx.storage.get(key));
      return raw ? JSON.parse(raw) : null;
    }
    return null;
  } catch (_) {
    return null;
  }
}

async function writeStorageJsonStrict(ctx, key, value) {
  if (!ctx || !ctx.storage) {
    throw new Error('storage unavailable');
  }
  if (typeof ctx.storage.setJSON === 'function') {
    await Promise.resolve(ctx.storage.setJSON(key, value));
    return;
  }
  if (typeof ctx.storage.set === 'function') {
    await Promise.resolve(ctx.storage.set(key, JSON.stringify(value)));
    return;
  }
  throw new Error('storage unavailable');
}

function safeNotify(ctx, options) {
  if (!ctx || typeof ctx.notify !== 'function') return;
  try {
    ctx.notify(options);
  } catch (_) {
    // Notification failure must not break capture or widget execution.
  }
}

const CAPTURE_NOTICE_RECENT = new WeakMap();

async function emitCaptureNotice(ctx, env, dedupeKey, title, body, sound = false) {
  if (!settingEnabled(env, 'YJB_CAPTURE_NOTIFY', true)) return;
  const prev = await readStorageJson(ctx, CAPTURE_NOTICE_KEY);
  if (prev && prev.key === dedupeKey) return;
  const nowMs = Date.now();
  const storeRef = ctx && typeof ctx.storage === 'object' && ctx.storage ? ctx.storage : null;
  if (storeRef) {
    const recent = CAPTURE_NOTICE_RECENT.get(storeRef);
    if (recent && recent.key === dedupeKey && nowMs - recent.at < 2000) return;
    CAPTURE_NOTICE_RECENT.set(storeRef, { key: dedupeKey, at: nowMs });
  }
  try {
    await writeStorageJsonStrict(ctx, CAPTURE_NOTICE_KEY, { key: dedupeKey, at: nowMs });
  } catch (_) {
    // Even if dedupe persistence fails, avoid blocking notification.
  }
  safeNotify(ctx, {
    title,
    body,
    sound,
    duration: sound ? 8 : 6,
  });
}

async function readBodyTextSafe(msg) {
  if (!msg) return '';
  if (typeof msg.text === 'function') {
    try {
      return await msg.text();
    } catch (_) {
      // fall through
    }
  }
  if (typeof msg.json === 'function') {
    try {
      const parsed = await msg.json();
      return parsed == null ? '' : JSON.stringify(parsed);
    } catch (_) {
      return '';
    }
  }
  if (typeof msg.body === 'string') return msg.body;
  return '';
}

function extractTokenFromAuthPayload(payload) {
  if (!payload || typeof payload !== 'object') return '';
  const inner = payload.data && typeof payload.data === 'object' ? payload.data : payload;
  const candidates = [
    inner && inner.token,
    inner && inner.access_token,
    inner && inner.auth_token,
    payload.token,
    payload.access_token,
  ];
  for (const candidate of candidates) {
    const token = parseCapturedToken(typeof candidate === 'string' ? candidate : '');
    if (token) return token;
  }
  return '';
}

function extractAccountIdFromAuthPayload(payload) {
  if (!payload || typeof payload !== 'object') return '';
  const inner = payload.data && typeof payload.data === 'object' ? payload.data : payload;
  const raw = (inner && (inner.account_id || inner.fund_account_id)) || '';
  return raw ? String(raw).trim() : '';
}

function getSyncConfig(ctx) {
  const env = (ctx && ctx.env) || {};
  const code = pickText(env.YJB_SYNC_CODE).trim();
  if (!code) return null;
  const rawUrl = pickText(env.YJB_SYNC_URL).trim() || DEFAULT_SYNC_URL;
  if (!/^https?:\/\//i.test(rawUrl)) return null;
  return {
    baseUrl: rawUrl.replace(/\/+$/, ''),
    code,
    moduleId: SYNC_MODULE_ID,
  };
}

async function readSyncState(ctx) {
  if (!getSyncConfig(ctx)) {
    return { configured: false, status: 'disabled' };
  }
  const rec = await readStorageJson(ctx, SYNC_STATUS_KEY);
  return {
    configured: true,
    status: rec && typeof rec.status === 'string' && rec.status ? rec.status : 'ready',
  };
}

async function writeSyncStatus(ctx, status) {
  try {
    await writeStorageJsonStrict(ctx, SYNC_STATUS_KEY, { status, at: Date.now() });
  } catch (_) {
    // Sync status telemetry is best-effort.
  }
}

function buildSyncPayload({ cache = null, auth = null, nowMs = Date.now(), secret = '' }) {
  const validCache = cache && Array.isArray(cache.rows) && Number.isFinite(cache.savedAt) ? cache : null;
  const validAuth = auth && typeof auth === 'object' && auth.status !== 'invalid' && pickText(auth.token).trim() ? auth : null;
  if (!validCache && !validAuth) return null;

  const updatedAt = new Date(nowMs).toISOString();
  const cleanSummary = validCache
    ? `${validCache.rows.length} 只基金 · ${validCache.updatedAt || ''}`.trim()
    : (validAuth ? '已同步养基宝登录令牌' : '');
  const safeSummary = secret && cleanSummary.includes(secret)
    ? cleanSummary.split(secret).join('***')
    : cleanSummary;
  const dateStr = validCache && Number.isFinite(validCache.savedAt)
    ? new Date(validCache.savedAt + 8 * 3600 * 1000).toISOString().slice(0, 10)
    : null;

  return {
    meta: {
      date: dateStr,
      summary: safeSummary || null,
      checkedIn: Boolean(validCache),
      hasAuth: Boolean(validAuth),
      cookieCount: validAuth ? 1 : 0,
    },
    data: {
      version: SYNC_SCHEMA_VERSION,
      updatedAt,
      auth: validAuth
        ? {
            token: pickText(validAuth.token).trim(),
            tokenHash: validAuth.tokenHash || md5(pickText(validAuth.token).trim()),
            accountId: pickText(validAuth.accountId).trim(),
            source: validAuth.source || 'sync',
            status: validAuth.status || 'valid',
            capturedAt: Number.isFinite(validAuth.capturedAt) ? validAuth.capturedAt : nowMs,
          }
        : null,
      cache: validCache,
    },
  };
}

function parseRemoteSyncSnapshot(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) return null;
  let parsed;
  try { parsed = JSON.parse(rawText); } catch (_) { return null; }
  if (!parsed || typeof parsed !== 'object') return null;
  const payload = (parsed.ok === true && parsed.data && typeof parsed.data === 'object') ? parsed.data : parsed;
  if (!payload || typeof payload !== 'object' || payload.version !== SYNC_SCHEMA_VERSION) return null;
  const auth = payload.auth && typeof payload.auth === 'object' && pickText(payload.auth.token).trim()
    ? payload.auth
    : null;
  const cache = payload.cache && typeof payload.cache === 'object' && Array.isArray(payload.cache.rows) && Number.isFinite(payload.cache.savedAt)
    ? payload.cache
    : null;
  if (!auth && !cache) return null;
  return { auth, cache, updatedAt: payload.updatedAt || null };
}

export async function pullRemoteCache(ctx, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx || !ctx.http || typeof ctx.http.get !== 'function') {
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
    const status = Number(resp && resp.status);
    if (status === 401 || status === 403) {
      await writeSyncStatus(ctx, 'unauthorized');
      return { used: false, updatedLocal: false, unauthorized: true, reason: 'unauthorized' };
    }
    if (!(status >= 200 && status < 300)) {
      return { used: false, updatedLocal: false, unauthorized: false, reason: status === 404 ? 'not_found' : `http_${status || 'error'}` };
    }
    const rawText = await readBodyTextSafe(resp);
    const snapshot = parseRemoteSyncSnapshot(rawText);
    if (!snapshot) {
      return { used: false, updatedLocal: false, unauthorized: false, reason: 'invalid_snapshot' };
    }

    let updatedLocal = false;
    if (snapshot.auth) {
      const localAuth = await readStorageJson(ctx, AUTH_STORAGE_KEY);
      const localHasToken = Boolean(localAuth && localAuth.status !== 'invalid' && pickText(localAuth.token).trim());
      const localAt = localAuth && Number.isFinite(localAuth.capturedAt) ? localAuth.capturedAt : -Infinity;
      const remoteAt = Number.isFinite(snapshot.auth.capturedAt) ? snapshot.auth.capturedAt : nowMs;
      if (!localHasToken || remoteAt > localAt) {
        try {
          await writeStorageJsonStrict(ctx, AUTH_STORAGE_KEY, {
            token: pickText(snapshot.auth.token).trim(),
            tokenHash: snapshot.auth.tokenHash || md5(pickText(snapshot.auth.token).trim()),
            accountId: pickText(snapshot.auth.accountId).trim(),
            source: snapshot.auth.source || 'sync',
            status: 'valid',
            capturedAt: remoteAt,
          });
          updatedLocal = true;
        } catch (_) {
          // ignore local storage write failure
        }
      }
    }

    if (snapshot.cache) {
      const localCache = await readCache(ctx);
      const localSavedAt = localCache && Number.isFinite(localCache.savedAt) ? localCache.savedAt : -Infinity;
      if (snapshot.cache.savedAt > localSavedAt) {
        await writeCache(ctx, snapshot.cache);
        updatedLocal = true;
      }
    }

    await writeSyncStatus(ctx, 'synced');
    return { used: true, updatedLocal, unauthorized: false, snapshot };
  } catch (_) {
    return { used: false, updatedLocal: false, unauthorized: false, reason: 'network_error' };
  }
}

export async function pushRemoteCache(ctx, cacheOverride = null, authOverride = null, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx || !ctx.http || typeof ctx.http.post !== 'function') {
    return { uploaded: false, reason: 'unconfigured' };
  }
  const cache = cacheOverride || (await readCache(ctx));
  const auth = authOverride || (await readStorageJson(ctx, AUTH_STORAGE_KEY));
  const payload = buildSyncPayload({ cache, auth, nowMs, secret: config.code });
  if (!payload) return { uploaded: false, reason: 'empty_payload' };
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
    const status = Number(resp && resp.status);
    if (status === 401 || status === 403) {
      await writeSyncStatus(ctx, 'unauthorized');
      return { uploaded: false, unauthorized: true, reason: 'unauthorized' };
    }
    if (!(status >= 200 && status < 300)) {
      return { uploaded: false, reason: `http_${status || 'error'}` };
    }
    await writeSyncStatus(ctx, 'synced');
    return { uploaded: true, status };
  } catch (_) {
    return { uploaded: false, reason: 'network_error' };
  }
}

export async function captureRequest(ctx = {}) {
  const env = ctx.env || {};
  if (!settingEnabled(env, 'YJB_AUTO_CAPTURE', true)) return;
  const request = ctx.request;
  if (!request || !isTargetApiUrl(request.url, env)) return;

  const authHeader = getHeader(request.headers, 'authorization');
  const capturedAccountId = extractAccountIdFromUrl(request.url);

  if (authHeader == null) {
    return;
  }

  const token = parseCapturedToken(authHeader);
  if (!token) {
    await emitCaptureNotice(
      ctx,
      env,
      'fail:invalid-auth-header',
      '养基宝登录态捕获失败',
      '请求头未包含有效登录令牌，未保存凭证，请确认已登录养基宝 App 后重试。',
      true,
    );
    return;
  }

  const existing = await readStorageJson(ctx, AUTH_STORAGE_KEY);
  const tokenHash = md5(token);
  const nextAccountId = capturedAccountId || (existing && existing.accountId) || '';
  const hasValidExisting = Boolean(existing && existing.status === 'valid');
  const isSameMeaningful = hasValidExisting
    && existing.tokenHash === tokenHash
    && String(existing.accountId || '') === String(nextAccountId || '');
  const isUpdated = hasValidExisting && !isSameMeaningful;

  if (isSameMeaningful) {
    return;
  }

  const nextAuth = {
    token,
    tokenHash,
    accountId: nextAccountId,
    source: 'request',
    status: 'valid',
    capturedAt: Date.now(),
  };
  try {
    await writeStorageJsonStrict(ctx, AUTH_STORAGE_KEY, nextAuth);
  } catch (_) {
    await emitCaptureNotice(
      ctx,
      env,
      `fail:storage-write:${tokenHash}`,
      '养基宝登录态保存失败',
      '本地存储写入失败，请检查 Egern 存储状态或在模块 Env 手动填写 YJB_TOKEN。',
      true,
    );
    return;
  }

  await emitCaptureNotice(
    ctx,
    env,
    `ok:${tokenHash}:${nextAccountId}`,
    isUpdated ? '养基宝登录态已更新' : '养基宝登录态自动获取成功',
    isUpdated
      ? '检测到登录令牌或账户信息变化，已自动更新本地存储（仅存本机）。'
      : '已安全保存登录令牌（仅存本机），桌面小组件将自动读取持仓数据。',
    false,
  );
  await pushRemoteCache(ctx, await readCache(ctx), nextAuth);
}

export async function captureAuthResponse(ctx = {}) {
  const env = ctx.env || {};
  const response = ctx.response;
  if (!response) return;

  const rawText = await readBodyTextSafe(response);
  const passthrough = rawText ? { body: rawText } : undefined;
  if (!settingEnabled(env, 'YJB_AUTO_CAPTURE', true)) return passthrough;
  if (ctx.request && !isTargetApiUrl(ctx.request.url, env)) return passthrough;

  const status = Number(response.status);
  let parsed = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch (_) {
      parsed = null;
    }
  }

  const businessCode = parsed && typeof parsed.code === 'number' ? parsed.code : null;
  const businessOk = businessCode === null || businessCode === 200 || businessCode === 0;
  const token = parsed && businessOk ? extractTokenFromAuthPayload(parsed) : '';

  if (!(status >= 200 && status < 300) || !parsed || !businessOk || !token) {
    await emitCaptureNotice(
      ctx,
      env,
      `fail:auth-response:${status || 'unknown'}:${businessCode ?? 'none'}`,
      '养基宝登录态自动获取失败',
      '登录响应未包含有效令牌或接口返回异常，未保存凭证，请确认登录后重试。',
      true,
    );
    return passthrough;
  }

  const existing = await readStorageJson(ctx, AUTH_STORAGE_KEY);
  const tokenHash = md5(token);
  const accountId = extractAccountIdFromAuthPayload(parsed) || (existing && existing.accountId) || '';
  const hasValidExisting = Boolean(existing && existing.status === 'valid');
  const isSameMeaningful = hasValidExisting
    && existing.tokenHash === tokenHash
    && String(existing.accountId || '') === String(accountId || '');
  const isUpdated = hasValidExisting && !isSameMeaningful;

  if (isSameMeaningful) {
    return passthrough;
  }

  const nextAuth = {
    token,
    tokenHash,
    accountId,
    source: 'auth-response',
    status: 'valid',
    capturedAt: Date.now(),
  };
  try {
    await writeStorageJsonStrict(ctx, AUTH_STORAGE_KEY, nextAuth);
  } catch (_) {
    await emitCaptureNotice(
      ctx,
      env,
      `fail:storage-write:${tokenHash}`,
      '养基宝登录态保存失败',
      '本地存储写入失败，请检查 Egern 存储状态或在模块 Env 手动填写 YJB_TOKEN。',
      true,
    );
    return passthrough;
  }

  await emitCaptureNotice(
    ctx,
    env,
    `ok:${tokenHash}:${accountId}`,
    isUpdated ? '养基宝登录态已更新' : '养基宝登录态自动获取成功',
    isUpdated
      ? '检测到登录响应中的令牌或账户信息变化，已自动更新本地存储（仅存本机）。'
      : '已从登录响应安全保存令牌（仅存本机），桌面小组件将自动读取持仓数据。',
    false,
  );
  await pushRemoteCache(ctx, await readCache(ctx), nextAuth);
  return passthrough;
}

async function readCache(ctx) {
  try {
    const value = await ctx.storage.getJSON(CACHE_KEY);
    return value && typeof value === 'object' ? value : null;
  } catch (_) {
    return null;
  }
}

async function writeCache(ctx, value) {
  try {
    await ctx.storage.setJSON(CACHE_KEY, value);
  } catch (_) {
    // Storage is an optional optimization. A write failure must not turn a
    // successful API response into an error state.
  }
}

const VIRTUAL_STATUS_URL = `${DEFAULT_BASE}/__egern/status`;
const VIRTUAL_REFRESH_URL = `${DEFAULT_BASE}/__egern/refresh`;
const FRESH_CACHE_STATUSES = new Set(['live', 'partial', 'closed', 'empty']);

function isSameAccountCache(cache, { token, base, configuredAccountId }) {
  if (!cache || !Array.isArray(cache.rows) || !Number.isFinite(cache.savedAt)) return false;
  if (!token) return false;
  const currentTokenKey = md5(`${base}:${token}`);
  if (cache.tokenKey && cache.tokenKey !== currentTokenKey) return false;
  if (configuredAccountId && cache.accountId && String(cache.accountId) !== configuredAccountId) return false;
  return true;
}

export function inspectCacheValidity(cache, { token, base, configuredAccountId, nowMs = Date.now() }) {
  if (!isSameAccountCache(cache, { token, base, configuredAccountId })) {
    return {
      sameAccountCache: null,
      isFresh: false,
      isExpired: false,
      expiresAt: null,
      ttlSeconds: null,
    };
  }
  const expiresAt = Number.isFinite(cache.expiresAt) ? cache.expiresAt : null;
  const ttlSeconds = Number.isFinite(cache.ttlSeconds) && cache.ttlSeconds > 0 ? cache.ttlSeconds : null;
  const maxAgeExpired = nowMs - cache.savedAt >= CACHE_TTL_SECONDS * 1000;
  const isExpired = (expiresAt !== null && nowMs >= expiresAt) || maxAgeExpired;
  const isFresh = expiresAt !== null && !isExpired && FRESH_CACHE_STATUSES.has(cache.dataStatus);
  return {
    sameAccountCache: cache,
    isFresh,
    isExpired,
    expiresAt,
    ttlSeconds,
  };
}

function resolveCachedUpdatedAt(cache) {
  if (!cache) return '--';
  return cache.updatedAt || (cache.lastSuccessAt ? localTime(new Date(cache.lastSuccessAt)) : '--');
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sanitizePublicMessage(rawMsg, secretToken = '') {
  let msg = String(rawMsg || '').trim();
  if (secretToken) {
    msg = msg.split(secretToken).join('***');
  }
  return msg.replace(/(?:ios|Bearer)\s*[: ]\s*[A-Za-z0-9._-]{8,}/gi, '***').slice(0, 140);
}

function wantsJsonResponse(ctx) {
  const url = String(ctx?.request?.url || '');
  if (/[?&]format=json(?:&|$)/i.test(url)) return true;
  const accept = getHeader(ctx?.request?.headers, 'accept');
  return /application\/json/i.test(accept) && !/text\/html/i.test(accept);
}

function sendSyntheticResponse(ctx, { status = 200, headers = {}, body = '' }) {
  const payload = { status, headers, body };
  if (ctx && typeof ctx.respond === 'function') {
    return ctx.respond(payload);
  }
  return { response: payload };
}

function buildPublicSnapshot(data) {
  const statusLabel = statusLabelFor(data.marketStatus, data.dataStatus);
  const summaryAmount = aggregateDailyAmount(
    data.dataStatus === 'partial' ? data.rows.filter((r) => r.dailyChangeIsLive === true) : data.rows,
  );
  const authExpired = data.tokenState?.status === 'invalid';
  const authStatusLabel = authExpired
    ? '已失效（请重新登录养基宝 App 或更新 YJB_TOKEN）'
    : data.tokenState?.status === 'missing'
      ? '未配置'
      : '有效';
  return {
    ok: !data.isExpired && !authExpired && data.dataStatus !== 'error' && data.dataStatus !== 'quote-error',
    authExpired,
    authStatusLabel,
    dataStatus: data.dataStatus,
    statusLabel,
    marketStatus: data.marketStatus,
    fromCache: Boolean(data.fromCache),
    isExpired: Boolean(data.isExpired),
    refetchFailed: Boolean(data.refetchFailed),
    hasCache: Boolean(data.hasCache),
    dataDate: Number.isFinite(data.lastSuccessAt)
      ? new Date(data.lastSuccessAt + 8 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19)
      : '--',
    updatedAt: data.updatedAt || '--',
    lastSuccessAt: Number.isFinite(data.lastSuccessAt) ? data.lastSuccessAt : null,
    expiresAt: Number.isFinite(data.expiresAt) ? data.expiresAt : null,
    expiresAtText: Number.isFinite(data.expiresAt) ? localTime(new Date(data.expiresAt)) : '--',
    ttlSeconds: Number.isFinite(data.ttlSeconds) ? data.ttlSeconds : null,
    refreshUrl: VIRTUAL_REFRESH_URL,
    statusUrl: VIRTUAL_STATUS_URL,
    summaryAmount: summaryAmount === null ? null : formatNumber(summaryAmount),
    errorMessage: data.errorMessage || '',
    rows: (data.rows || []).map((row) => ({
      id: row.id || '',
      name: row.name || '',
      dailyChangeAmount: row.dailyChangeAmount === null || row.dailyChangeAmount === undefined ? null : formatNumber(row.dailyChangeAmount),
      dailyChangePct: row.dailyChangePct === null || row.dailyChangePct === undefined ? null : formatNumber(row.dailyChangePct, '%'),
      dailyChangeIsLive: Boolean(row.dailyChangeIsLive),
    })),
  };
}

function renderWebPage(title, snapshot, actionMode = 'status') {
  const isExpired = snapshot.isExpired;
  const isError = snapshot.refetchFailed || snapshot.dataStatus === 'error' || snapshot.dataStatus === 'quote-error';
  let banner = '';
  if (actionMode === 'refresh') {
    if (snapshot.refetchFailed || isExpired) {
      const reason = snapshot.errorMessage ? `（${escapeHtml(snapshot.errorMessage)}）` : '';
      banner = `<div class="banner warn">重新抓取失败${reason}，已保留上次成功数据，但<strong>数据仍已过期</strong>，请稍后重试。</div>`;
    } else if (isError) {
      const reason = snapshot.errorMessage ? `（${escapeHtml(snapshot.errorMessage)}）` : '';
      banner = `<div class="banner error">重新抓取失败${reason}。</div>`;
    } else {
      banner = '<div class="banner ok">已重新抓取并更新缓存，当前数据有效（与小组件同步）。</div>';
    }
  } else if (snapshot.authExpired) {
    banner = '<div class="banner error">登录令牌已失效，请重新打开养基宝 App 登录以重新抓取，或更新 YJB_TOKEN。</div>';
  } else if (isExpired) {
    banner = '<div class="banner warn">当前缓存数据已过期，未自动发起抓取。请点击下方「重新抓取」更新数据。</div>';
  } else if (snapshot.fromCache && snapshot.hasCache) {
    banner = '<div class="banner ok">当前复用有效缓存，未重复发起抓取。</div>';
  } else if (!snapshot.hasCache) {
    banner = '<div class="banner neutral">暂无可用缓存数据，请点击「重新抓取」获取最新持仓。</div>';
  }

  const rowsHtml = snapshot.rows.length
    ? snapshot.rows.map((r) => (
      `<div class="row"><span class="k">${escapeHtml(r.name)}</span><span class="v mono">${escapeHtml(r.dailyChangeAmount ?? '--')} · ${escapeHtml(r.dailyChangePct ?? '--')}</span></div>`
    )).join('')
    : '<div class="empty">暂无持仓数据</div>';

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: light dark; --bg:#f6f7fb; --card:#ffffff; --fg:#111827; --muted:#6b7280; --bd:#e5e7eb; --accent:#2563eb; }
  @media (prefers-color-scheme: dark) { :root { --bg:#111318; --card:#1b1f27; --fg:#f3f4f6; --muted:#9ca3af; --bd:#2b313d; --accent:#60a5fa; } }
  body { margin:0; padding:20px 16px; font-family:-apple-system,BlinkMacSystemFont,sans-serif; background:var(--bg); color:var(--fg); }
  .wrap { max-width:520px; margin:0 auto; }
  .card { background:var(--card); border:1px solid var(--bd); border-radius:14px; padding:18px; }
  h1 { font-size:18px; margin:0 0 12px; }
  .banner { padding:10px 12px; border-radius:10px; font-size:13px; line-height:1.5; margin-bottom:14px; }
  .banner.ok { color:#15803d; background:rgba(21,128,61,.12); }
  .banner.warn { color:#b45309; background:rgba(180,83,9,.14); }
  .banner.error { color:#b91c1c; background:rgba(185,28,28,.12); }
  .banner.neutral { color:var(--muted); background:rgba(107,114,128,.12); }
  .row { display:flex; justify-content:space-between; gap:12px; padding:8px 0; border-bottom:1px solid var(--bd); font-size:13.5px; }
  .row:last-of-type { border-bottom:none; }
  .k { color:var(--muted); flex-shrink:0; max-width:58%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .v { text-align:right; font-weight:500; }
  .mono { font-family:Menlo,ui-monospace,monospace; }
  .empty { color:var(--muted); text-align:center; padding:14px 0; font-size:13px; }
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
    <div class="row"><span class="k">状态</span><span class="v">${escapeHtml(snapshot.statusLabel)}${isExpired ? '（已过期）' : ''}</span></div>
    <div class="row"><span class="k">登录态</span><span class="v">${escapeHtml(snapshot.authStatusLabel || '--')}</span></div>
    <div class="row"><span class="k">数据来源</span><span class="v">${snapshot.fromCache ? '本地缓存' : (snapshot.hasCache ? '本次抓取' : '无数据')}</span></div>
    <div class="row"><span class="k">数据日期</span><span class="v mono">${escapeHtml(snapshot.dataDate || '--')}</span></div>
    <div class="row"><span class="k">上次更新时间</span><span class="v mono">${escapeHtml(snapshot.updatedAt)}</span></div>
    <div class="row"><span class="k">有效期至</span><span class="v mono">${escapeHtml(snapshot.expiresAtText)}</span></div>
    <div class="row"><span class="k">当日汇总</span><span class="v mono">${escapeHtml(snapshot.summaryAmount ?? '--')}</span></div>
    <div style="margin-top:10px;border-top:1px solid var(--bd);padding-top:4px;">${rowsHtml}</div>
    <div class="actions">
      <a class="btn" href="${VIRTUAL_REFRESH_URL}">重新抓取</a>
      <a class="btn sec" href="${VIRTUAL_STATUS_URL}">刷新状态</a>
    </div>
  </div>
</div>
</body>
</html>`;
}

/**
 * 统一的数据有效期检查、缓存复用与重新抓取入口（小组件与网页视图共用）。
 */
export async function loadFundData(ctx = {}, { forceRefresh = false, allowNetwork = true } = {}) {
  const env = ctx.env || {};
  const api = env.YJB_API === 'old' ? 'old' : 'new';
  const options = displayOptions(env);
  const widgetUrl = pickText(env.YJB_WIDGET_URL).trim();
  const manualToken = pickText(env.YJB_TOKEN).trim();
  let authRecord = manualToken ? null : await readStorageJson(ctx, AUTH_STORAGE_KEY);
  let capturedInvalid = !manualToken && Boolean(authRecord && authRecord.status === 'invalid');
  let capturedToken = authRecord && authRecord.status !== 'invalid' ? pickText(authRecord.token).trim() : '';
  let token = manualToken || capturedToken;
  let usedCapturedToken = !manualToken && Boolean(capturedToken);
  const base = (pickText(env.YJB_API_BASE).trim() || (api === 'old' ? 'http://browser-plug-api.yangjibao.com' : DEFAULT_BASE)).replace(/\/+$/, '');
  let configuredAccountId = pickText(env.YJB_ACCOUNT_ID).trim() || (usedCapturedToken ? pickText(authRecord && authRecord.accountId).trim() : '');
  let effectiveEnv = {
    ...env,
    YJB_TOKEN: token,
    YJB_ACCOUNT_ID: configuredAccountId,
  };
  const parsedNow = ctx && ctx.now ? new Date(ctx.now) : new Date();
  const now = !Number.isNaN(parsedNow.getTime()) ? parsedNow : new Date();
  const nowMs = now.getTime();
  let tokenState = capturedInvalid
    ? { status: 'invalid', reason: '登录令牌已失效，请重新登录养基宝 App 或更新 YJB_TOKEN', verifiedAt: authRecord.invalidatedAt || null }
    : createTokenState(token);
  let rawCache = await readCache(ctx);
  let cacheState = inspectCacheValidity(rawCache, { token, base, configuredAccountId, nowMs });
  let sameAccountCache = cacheState.sameAccountCache;

  if (!forceRefresh && (!cacheState.isFresh || !token) && getSyncConfig(ctx)) {
    const pulled = await pullRemoteCache(ctx, nowMs);
    if (pulled.updatedLocal) {
      authRecord = manualToken ? null : await readStorageJson(ctx, AUTH_STORAGE_KEY);
      capturedInvalid = !manualToken && Boolean(authRecord && authRecord.status === 'invalid');
      capturedToken = authRecord && authRecord.status !== 'invalid' ? pickText(authRecord.token).trim() : '';
      token = manualToken || capturedToken;
      usedCapturedToken = !manualToken && Boolean(capturedToken);
      configuredAccountId = pickText(env.YJB_ACCOUNT_ID).trim() || (usedCapturedToken ? pickText(authRecord && authRecord.accountId).trim() : '');
      effectiveEnv = {
        ...env,
        YJB_TOKEN: token,
        YJB_ACCOUNT_ID: configuredAccountId,
      };
      tokenState = capturedInvalid
        ? { status: 'invalid', reason: '登录令牌已失效，请重新登录养基宝 App 或更新 YJB_TOKEN', verifiedAt: authRecord.invalidatedAt || null }
        : createTokenState(token);
      rawCache = await readCache(ctx);
      cacheState = inspectCacheValidity(rawCache, { token, base, configuredAccountId, nowMs });
      sameAccountCache = cacheState.sameAccountCache;
    }
  }

  // 1) 未过期缓存：小组件和网页均直接复用，不重复发起抓取
  if (!forceRefresh && cacheState.isFresh && !capturedInvalid) {
    const cachedRows = sameAccountCache.rows.map((r) => ({ ...r }));
    const cachedMarketStatus = sameAccountCache.marketStatus || resolveMarketStatus(cachedRows, effectiveEnv, now);
    const cachedUpdatedAt = resolveCachedUpdatedAt(sameAccountCache);
    const cachedDataStatus = sameAccountCache.dataStatus;
    const remainingSeconds = Math.max(
      MIN_REFRESH_SECONDS,
      Math.ceil((cacheState.expiresAt - nowMs) / 1000),
    );
    if (token) {
      tokenState.status = 'success';
      tokenState.verifiedAt = sameAccountCache.lastSuccessAt || sameAccountCache.savedAt || nowMs;
      tokenState.reason = '';
    }
    return {
      rows: cachedRows,
      state: '缓存有效',
      updatedAt: cachedUpdatedAt,
      lastSuccessAt: sameAccountCache.lastSuccessAt ?? null,
      expiresAt: cacheState.expiresAt,
      ttlSeconds: cacheState.ttlSeconds,
      marketStatus: cachedMarketStatus,
      dataStatus: cachedDataStatus,
      refreshSeconds: remainingSeconds,
      tokenState,
      syncState: await readSyncState(ctx),
      options,
      widgetUrl,
      now,
      fromCache: true,
      isExpired: false,
      refetchFailed: false,
      errorMessage: '',
      hasCache: true,
    };
  }

  // 2) 被动视图（网页 status）或已确认失效的捕获令牌：不自动抓取，如实展示过期/失效或无缓存状态
  if (!allowNetwork || (capturedInvalid && !token)) {
    if (sameAccountCache) {
      const cachedRows = normalizeCachedRows(sameAccountCache.rows);
      const cachedMarketStatus = sameAccountCache.marketStatus || resolveMarketStatus(cachedRows, effectiveEnv, now);
      const cachedUpdatedAt = resolveCachedUpdatedAt(sameAccountCache);
      return {
        rows: cachedRows,
        state: capturedInvalid ? '登录令牌已失效，请重新抓取或登录' : '数据已过期',
        updatedAt: cachedUpdatedAt,
        lastSuccessAt: sameAccountCache.lastSuccessAt ?? null,
        expiresAt: cacheState.expiresAt,
        ttlSeconds: cacheState.ttlSeconds,
        marketStatus: cachedMarketStatus,
        dataStatus: 'expired',
        refreshSeconds: computeRefreshSeconds({ marketStatus: cachedMarketStatus, dataStatus: 'expired', rows: cachedRows, env: effectiveEnv, tokenState, now }),
        tokenState,
        syncState: await readSyncState(ctx),
        options,
        widgetUrl,
        now,
        fromCache: true,
        isExpired: true,
        refetchFailed: false,
        errorMessage: '',
        hasCache: true,
      };
    }
    return {
      rows: [],
      state: capturedInvalid ? '登录令牌已失效，请重新抓取或登录' : (token ? '暂无缓存' : '未配置登录令牌'),
      updatedAt: '--',
      lastSuccessAt: null,
      expiresAt: null,
      ttlSeconds: null,
      marketStatus: fallbackMarketStatus(effectiveEnv, now),
      dataStatus: capturedInvalid ? 'error' : 'empty',
      refreshSeconds: computeRefreshSeconds({ marketStatus: fallbackMarketStatus(effectiveEnv, now), dataStatus: capturedInvalid ? 'error' : 'empty', rows: [], env: effectiveEnv, tokenState, now }),
      tokenState,
      syncState: await readSyncState(ctx),
      options,
      widgetUrl,
      now,
      fromCache: false,
      isExpired: false,
      refetchFailed: false,
      errorMessage: '',
      hasCache: false,
    };
  }

  // 3) 需要重新抓取
  const scope = createRunScope(FETCH_DEADLINE_MS);
  const marketFallback = fallbackMarketStatus(effectiveEnv, now);

  try {
    const fetchPromise = (api === 'old'
      ? fetchOld(ctx, effectiveEnv, tokenState, scope, now)
      : fetchNew(ctx, effectiveEnv, tokenState, sameAccountCache, scope, now))
      .then((value) => ({ ok: true, value }))
      .catch((error) => ({ ok: false, error }));
    let timeoutId;
    const timeoutPromise = new Promise((resolve) => {
      timeoutId = setTimeout(() => resolve({ pending: true }), FETCH_DEADLINE_MS);
    });
    const outcome = await Promise.race([fetchPromise, timeoutPromise]);
    clearTimeout(timeoutId);

    if (outcome.pending) {
      scope.dispose();
      if (sameAccountCache) {
        const cachedRows = normalizeCachedRows(sameAccountCache.rows);
        const cachedStatus = sameAccountCache.marketStatus || resolveMarketStatus(cachedRows, effectiveEnv, now);
        const cachedUpdatedAt = resolveCachedUpdatedAt(sameAccountCache);
        const nextStatus = cacheState.isExpired ? 'expired' : resolveDataStatus(cachedRows, cachedStatus, 'error');
        return {
          rows: cachedRows,
          state: cacheState.isExpired ? '数据已过期 · 抓取超时' : '缓存',
          updatedAt: cachedUpdatedAt,
          lastSuccessAt: sameAccountCache.lastSuccessAt ?? null,
          expiresAt: cacheState.expiresAt,
          ttlSeconds: cacheState.ttlSeconds,
          marketStatus: cachedStatus,
          dataStatus: nextStatus,
          refreshSeconds: computeRefreshSeconds({ marketStatus: cachedStatus, dataStatus: nextStatus, rows: cachedRows, env: effectiveEnv, tokenState, now }),
          tokenState,
          syncState: await readSyncState(ctx),
          options,
          widgetUrl,
          now,
          fromCache: true,
          isExpired: cacheState.isExpired,
          refetchFailed: true,
          errorMessage: '请求超时',
          hasCache: true,
        };
      }
      return {
        rows: [],
        state: '加载中',
        updatedAt: '--',
        lastSuccessAt: null,
        expiresAt: null,
        ttlSeconds: null,
        marketStatus: marketFallback,
        dataStatus: 'loading',
        refreshSeconds: computeRefreshSeconds({ marketStatus: marketFallback, dataStatus: 'loading', rows: [], env: effectiveEnv, tokenState, now }),
        tokenState,
        syncState: await readSyncState(ctx),
        options,
        widgetUrl,
        now,
        fromCache: false,
        isExpired: false,
        refetchFailed: true,
        errorMessage: '请求超时',
        hasCache: false,
      };
    }

    if (!outcome.ok) throw outcome.error;
    const fetched = outcome.value;
    const fetchedRows = Array.isArray(fetched) ? fetched : fetched.rows || [];
    const rows = mergeCachedRows(fetchedRows, sameAccountCache && sameAccountCache.rows);
    const marketStatus = Array.isArray(fetched)
      ? resolveMarketStatus(rows, effectiveEnv, now)
      : fetched.marketStatus || resolveMarketStatus(rows, effectiveEnv, now);
    const lastSuccessAt = Date.now();
    const updatedAt = localTime(new Date(lastSuccessAt));
    const quoteDiagnostics = fetched.quoteDiagnostics;
    const quoteRequestState = quoteDiagnostics
      && quoteDiagnostics.usable === 0
      && quoteDiagnostics.failed > 0
      && quoteDiagnostics.empty === 0
      ? 'quote-error'
      : 'success';
    const dataStatus = resolveDataStatus(rows, marketStatus, quoteRequestState);
    const refreshSeconds = computeRefreshSeconds({ marketStatus, dataStatus, rows, env: effectiveEnv, tokenState, now });
    const ttlSeconds = Math.min(CACHE_TTL_SECONDS, Math.max(MIN_REFRESH_SECONDS, refreshSeconds));
    const expiresAt = lastSuccessAt + ttlSeconds * 1000;

    const cacheRecord = {
      rows,
      marketStatus,
      updatedAt,
      lastSuccessAt,
      savedAt: lastSuccessAt,
      expiresAt,
      ttlSeconds,
      dataStatus,
      accountId: fetched.accountId || (sameAccountCache && sameAccountCache.accountId) || '',
      tokenKey: fetched.tokenKey || (sameAccountCache && sameAccountCache.tokenKey) || '',
    };
    await writeCache(ctx, cacheRecord);
    await pushRemoteCache(ctx, cacheRecord, authRecord, lastSuccessAt);

    return {
      rows,
      state: '实时',
      updatedAt,
      lastSuccessAt,
      expiresAt,
      ttlSeconds,
      marketStatus,
      dataStatus,
      refreshSeconds,
      tokenState,
      syncState: await readSyncState(ctx),
      options,
      widgetUrl,
      now,
      fromCache: false,
      isExpired: false,
      refetchFailed: false,
      errorMessage: '',
      hasCache: true,
    };
  } catch (error) {
    if (usedCapturedToken && tokenState.status === 'invalid' && authRecord) {
      try {
        await writeStorageJsonStrict(ctx, AUTH_STORAGE_KEY, {
          ...authRecord,
          status: 'invalid',
          invalidatedAt: Date.now(),
        });
      } catch (_) {
        // Ignore storage write errors while surfacing the invalid token state.
      }
    }
    const cleanErr = sanitizePublicMessage(error && error.message ? error.message : '请求失败', token);
    if (sameAccountCache) {
      const cachedRows = normalizeCachedRows(sameAccountCache.rows);
      const cachedUpdatedAt = resolveCachedUpdatedAt(sameAccountCache);
      const cachedMarketStatus = sameAccountCache.marketStatus || resolveMarketStatus(cachedRows, effectiveEnv, now);
      const nextStatus = cacheState.isExpired ? 'expired' : resolveDataStatus(cachedRows, cachedMarketStatus, 'error');
      return {
        rows: cachedRows,
        state: cacheState.isExpired ? '数据已过期 · 重新抓取失败' : `缓存 · ${cleanErr.slice(0, 22)}`,
        updatedAt: cachedUpdatedAt,
        lastSuccessAt: sameAccountCache.lastSuccessAt ?? null,
        expiresAt: cacheState.expiresAt,
        ttlSeconds: cacheState.ttlSeconds,
        marketStatus: cachedMarketStatus,
        dataStatus: nextStatus,
        refreshSeconds: computeRefreshSeconds({ marketStatus: cachedMarketStatus, dataStatus: nextStatus, rows: cachedRows, env: effectiveEnv, tokenState, now }),
        tokenState,
        syncState: await readSyncState(ctx),
        options,
        widgetUrl,
        now,
        fromCache: true,
        isExpired: cacheState.isExpired,
        refetchFailed: true,
        errorMessage: cleanErr,
        hasCache: true,
      };
    }
    const errStatus = resolveDataStatus([], marketFallback, 'error');
    return {
      rows: [],
      state: cleanErr.slice(0, 28),
      updatedAt: '--',
      lastSuccessAt: null,
      expiresAt: null,
      ttlSeconds: null,
      marketStatus: marketFallback,
      dataStatus: errStatus,
      refreshSeconds: computeRefreshSeconds({ marketStatus: marketFallback, dataStatus: errStatus, rows: [], env: effectiveEnv, tokenState, now }),
      tokenState,
      syncState: await readSyncState(ctx),
      options,
      widgetUrl,
      now,
      fromCache: false,
      isExpired: false,
      refetchFailed: true,
      errorMessage: cleanErr,
      hasCache: false,
    };
  } finally {
    scope.dispose();
  }
}

export async function handleHttpStatus(ctx = {}) {
  const data = await loadFundData(ctx, { forceRefresh: false, allowNetwork: false });
  const snapshot = buildPublicSnapshot(data);
  if (wantsJsonResponse(ctx)) {
    return sendSyntheticResponse(ctx, {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      body: JSON.stringify(snapshot),
    });
  }
  return sendSyntheticResponse(ctx, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    body: renderWebPage('养基宝持仓 · 数据状态', snapshot, 'status'),
  });
}

export async function handleHttpRefresh(ctx = {}) {
  const data = await loadFundData(ctx, { forceRefresh: true, allowNetwork: true });
  const snapshot = buildPublicSnapshot(data);
  if (wantsJsonResponse(ctx)) {
    return sendSyntheticResponse(ctx, {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      body: JSON.stringify(snapshot),
    });
  }
  return sendSyntheticResponse(ctx, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    body: renderWebPage('养基宝持仓 · 重新抓取结果', snapshot, 'refresh'),
  });
}

export default async function (ctx) {
  const env = ctx.env || {};
  if (env.MODE === 'capture-request') {
    return captureRequest(ctx);
  }
  if (env.MODE === 'capture-auth-response') {
    return captureAuthResponse(ctx);
  }
  if (env.MODE === 'http-status') {
    return handleHttpStatus(ctx);
  }
  if (env.MODE === 'http-refresh') {
    return handleHttpRefresh(ctx);
  }

  const family = ctx.widgetFamily || 'systemMedium';
  const data = await loadFundData(ctx, { forceRefresh: false, allowNetwork: true });
  return makeWidget(
    data.rows,
    data.updatedAt,
    data.state,
    data.marketStatus,
    data.refreshSeconds,
    family,
    data.options,
    data.dataStatus,
    data.tokenState,
    data.widgetUrl,
    data.now,
    data.syncState,
  );
}
