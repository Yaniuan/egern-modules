/**
 * 全国油价 (Gas Price) Egern 小组件
 * 参考思路与接口来源: https://raw.githubusercontent.com/jnlaoshu/MySelf/master/Egern/Widget/GasPrice.js
 *
 * - 零 MITM、免密钥，直连中石化油价接口（含历史走势）并在调价临近时参考汽油价格网预测
 * - 严格地区识别与价区匹配：仅填城市自动反查唯一省份；省市冲突、歧义或价区未确认时明确报错，绝不静默回退错误地区
 * - 内置 2026 年发改委调价日历，支持 2027+ 自动从预测页提取日期或优雅回退「待更新」
 * - 单键 KV 缓存（gas_price.cache v2，按省+地区严格隔离，最多保留 8 个地区）+ 同地区离线回退 + Davflare 脱敏同步
 * - 全 7 档小组件零 flex 布局，遵循 egern-widget-kit 真机防崩与锁屏单色规范
 */

const BASE = 'https://cx.sinopecsales.com/yjkqiantai';
const QYJ_BASE = 'http://m.qiyoujiage.com';

const CACHE_KEY = 'gas_price.cache';
const CACHE_SCHEMA_VERSION = 2;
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

const MUNICIPALITIES = new Set(['11', '12', '31', '50']);

export const PROVINCES = {
  '11': '北京', '12': '天津', '13': '河北', '14': '山西', '15': '内蒙古',
  '21': '辽宁', '22': '吉林', '23': '黑龙江',
  '31': '上海', '32': '江苏', '33': '浙江', '34': '安徽', '35': '福建', '36': '江西', '37': '山东',
  '41': '河南', '42': '湖北', '43': '湖南', '44': '广东', '45': '广西', '46': '海南',
  '50': '重庆', '51': '四川', '52': '贵州', '53': '云南', '54': '西藏',
  '61': '陕西', '62': '甘肃', '63': '青海', '64': '宁夏', '65': '新疆',
};

// 全国 31 省/直辖市/自治区地级行政区清单（用于仅填城市时唯一反查省份及省市冲突校验）
export const PROVINCE_CITIES = {
  '11': ['北京'],
  '12': ['天津'],
  '13': ['石家庄', '唐山', '秦皇岛', '邯郸', '邢台', '保定', '张家口', '承德', '沧州', '廊坊', '衡水'],
  '14': ['太原', '大同', '阳泉', '长治', '晋城', '朔州', '晋中', '运城', '忻州', '临汾', '吕梁'],
  '15': ['呼和浩特', '包头', '乌海', '赤峰', '通辽', '鄂尔多斯', '呼伦贝尔', '巴彦淖尔', '乌兰察布', '兴安盟', '锡林郭勒', '阿拉善'],
  '21': ['沈阳', '大连', '鞍山', '抚顺', '本溪', '丹东', '锦州', '营口', '阜新', '辽阳', '盘锦', '铁岭', '朝阳', '葫芦岛'],
  '22': ['长春', '吉林', '四平', '辽源', '通化', '白山', '松原', '白城', '延边'],
  '23': ['哈尔滨', '齐齐哈尔', '鸡西', '鹤岗', '双鸭山', '大庆', '伊春', '佳木斯', '七台河', '牡丹江', '黑河', '绥化', '大兴安岭'],
  '31': ['上海'],
  '32': ['南京', '无锡', '徐州', '常州', '苏州', '南通', '连云港', '淮安', '盐城', '扬州', '镇江', '泰州', '宿迁'],
  '33': ['杭州', '宁波', '温州', '嘉兴', '湖州', '绍兴', '金华', '衢州', '舟山', '台州', '丽水'],
  '34': ['合肥', '芜湖', '蚌埠', '淮南', '马鞍山', '淮北', '铜陵', '安庆', '黄山', '滁州', '阜阳', '宿州', '六安', '亳州', '池州', '宣城'],
  '35': ['福州', '厦门', '莆田', '三明', '泉州', '漳州', '南平', '龙岩', '宁德'],
  '36': ['南昌', '景德镇', '萍乡', '九江', '新余', '鹰潭', '赣州', '吉安', '宜春', '抚州', '上饶'],
  '37': ['济南', '青岛', '淄博', '枣庄', '东营', '烟台', '潍坊', '济宁', '泰安', '威海', '日照', '临沂', '德州', '聊城', '滨州', '菏泽'],
  '41': ['郑州', '开封', '洛阳', '平顶山', '安阳', '鹤壁', '新乡', '焦作', '濮阳', '许昌', '漯河', '三门峡', '南阳', '商丘', '信阳', '周口', '驻马店', '济源'],
  '42': ['武汉', '黄石', '十堰', '宜昌', '襄阳', '鄂州', '荆门', '孝感', '荆州', '黄冈', '咸宁', '随州', '恩施', '仙桃', '潜江', '天门', '神农架'],
  '43': ['长沙', '株洲', '湘潭', '衡阳', '邵阳', '岳阳', '常德', '张家界', '益阳', '郴州', '永州', '怀化', '娄底', '湘西'],
  '44': ['广州', '韶关', '深圳', '珠海', '汕头', '佛山', '江门', '湛江', '茂名', '肇庆', '惠州', '梅州', '汕尾', '河源', '阳江', '清远', '东莞', '中山', '潮州', '揭阳', '云浮'],
  '45': ['南宁', '柳州', '桂林', '梧州', '北海', '防城港', '钦州', '贵港', '玉林', '百色', '贺州', '河池', '来宾', '崇左'],
  '46': ['海口', '三亚', '三沙', '儋州', '五指山', '琼海', '文昌', '万宁', '东方', '定安', '屯昌', '澄迈', '临高', '白沙', '昌江', '乐东', '陵水', '保亭', '琼中'],
  '50': ['重庆'],
  '51': ['成都', '自贡', '攀枝花', '泸州', '德阳', '绵阳', '广元', '遂宁', '内江', '乐山', '南充', '眉山', '宜宾', '广安', '达州', '雅安', '巴中', '资阳', '阿坝', '甘孜', '凉山'],
  '52': ['贵阳', '六盘水', '遵义', '安顺', '毕节', '铜仁', '黔西南', '黔东南', '黔南'],
  '53': ['昆明', '曲靖', '玉溪', '保山', '昭通', '丽江', '普洱', '临沧', '楚雄', '红河', '文山', '西双版纳', '大理', '德宏', '怒江', '迪庆'],
  '54': ['拉萨', '日喀则', '昌都', '林芝', '山南', '那曲', '阿里'],
  '61': ['西安', '铜川', '宝鸡', '咸阳', '渭南', '延安', '汉中', '榆林', '安康', '商洛'],
  '62': ['兰州', '嘉峪关', '金昌', '白银', '天水', '武威', '张掖', '平凉', '酒泉', '庆阳', '定西', '陇南', '临夏', '甘南'],
  '63': ['西宁', '海东', '海北', '黄南', '海南州', '果洛', '玉树', '海西'],
  '64': ['银川', '石嘴山', '吴忠', '固原', '中卫'],
  '65': ['乌鲁木齐', '克拉玛依', '吐鲁番', '哈密', '昌吉', '博尔塔拉', '巴音郭楞', '阿克苏', '克孜勒苏', '喀什', '和田', '伊犁', '塔城', '阿勒泰', '石河子', '阿拉尔', '图木舒克', '五家渠'],
};

const CITY_ALIASES = {
  版纳: '西双版纳',
  巴州: '巴音郭楞',
  博州: '博尔塔拉',
  克州: '克孜勒苏',
  兴安: '兴安盟',
  锡盟: '锡林郭勒',
  阿盟: '阿拉善',
};

const SHAANXI_GAS_NORTH = ['西安', '铜川', '宝鸡', '咸阳', '渭南', '延安', '榆林'];
const SHAANXI_GAS_SOUTH = ['汉中', '安康', '商洛'];

const NON_TRANSIENT_ERROR_CODES = new Set([
  'invalid_province',
  'unknown_city',
  'ambiguous_city',
  'province_city_conflict',
  'province_mismatch',
  'invalid_area_index',
  'zone_city_required',
  'ambiguous_zone',
  'unmatched_zone',
]);

function normalizeCityKey(raw) {
  let s = String(raw ?? '').trim().replace(/\s+/g, '');
  if (!s) return '';
  if (CITY_ALIASES[s]) return CITY_ALIASES[s];
  s = s.replace(
    /(特别行政区|壮族自治区|回族自治区|维吾尔自治区|自治区|藏族羌族自治州|哈萨克自治州|朝鲜族自治州|苗族侗族自治州|布依族苗族自治州|彝族自治州|白族自治州|傣族自治州|景颇族自治州|藏族自治州|蒙古族藏族自治州|蒙古自治州|柯尔克孜自治州|哈尼族彝族自治州|壮族苗族自治州|傈僳族自治州|土家族苗族自治州|自治州|地区|市)$/g,
    '',
  );
  if (s === '海南州') return s;
  if (s.endsWith('州') && s.length >= 3) {
    s = s.slice(0, -1);
  }
  if (CITY_ALIASES[s]) return CITY_ALIASES[s];
  return s;
}

const CITY_TO_PROVINCES = (() => {
  const map = new Map();
  const add = (key, pid) => {
    if (!key) return;
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(pid);
  };
  for (const [pid, cities] of Object.entries(PROVINCE_CITIES)) {
    for (const city of cities) {
      add(city, pid);
      add(normalizeCityKey(city), pid);
      if (city.endsWith('盟') && city.length >= 3) {
        add(city.slice(0, -1), pid);
      }
    }
  }
  for (const [alias, canonical] of Object.entries(CITY_ALIASES)) {
    const pids = map.get(canonical);
    if (pids) {
      for (const pid of pids) add(alias, pid);
    }
  }
  return map;
})();

const QYJ_SLUGS = {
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

export const TARGET_FUELS = ['GAS_92', 'GAS_95', 'GAS_98', 'E92', 'E95', 'AIPAO98', 'AIPAOE98', 'CHAI_0'];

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
  errFg: { light: '#B91C1C', dark: '#F87171' },
};

const FUEL_STYLES = [
  { key: 'p92', label: '92号', short: '92#', color: PALETTE.gold, hex: '#D4A02A' },
  { key: 'p95', label: '95号', short: '95#', color: PALETTE.red, hex: '#FF453A' },
  { key: 'p98', label: '98号', short: '98#', color: PALETTE.blue, hex: '#3B82F6' },
  { key: 'diesel', label: '柴油', short: '0#', color: PALETTE.teal, hex: '#30D158' },
];

function makeTaggedError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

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
  if (!cleaned) return '';
  const exact = Object.entries(PROVINCES).find(([, name]) => name === cleaned);
  if (exact) return exact[0];
  const partial = Object.entries(PROVINCES).find(
    ([, name]) => name.includes(cleaned) || cleaned.includes(name),
  );
  return partial ? partial[0] : raw;
}

function lookupStrictProvinceCode(rawProvince) {
  const raw = String(rawProvince ?? '').trim();
  if (!raw) return '';
  if (PROVINCES[raw]) return raw;
  const cleaned = raw.replace(/省|市|自治区|壮族|回族|维吾尔/g, '');
  if (!cleaned) return '';
  const exact = Object.entries(PROVINCES).find(([, name]) => name === cleaned);
  return exact ? exact[0] : '';
}

function extractCityDistrict(rawCity) {
  const s = String(rawCity ?? '').trim().replace(/\s+/g, '');
  if (!s) return { city: '', district: '' };
  const m = s.match(/^(.{2,6}?)(?:市|州|地区|盟)(.{1,6}?)(?:区|县|市)?$/);
  if (m && m[2]) {
    return { city: normalizeCityKey(m[1]), district: m[2] };
  }
  return { city: normalizeCityKey(s), district: '' };
}

/**
 * 严格解析 GAS_PROVINCE / GAS_CITY，防止省市冲突或仅填城市时错落到默认四川。
 */
export function resolveRegionConfig(env = {}) {
  const safeEnv = env && typeof env === 'object' ? env : {};
  const rawProvince = String(safeEnv.GAS_PROVINCE ?? '').trim();
  const rawCity = String(safeEnv.GAS_CITY ?? '').trim();

  // 两者皆空：默认四川·成都
  if (!rawProvince && !rawCity) {
    return {
      provinceCode: DEFAULT_PROVINCE,
      provinceName: PROVINCES[DEFAULT_PROVINCE],
      cityName: DEFAULT_CITY,
      normalizedCity: DEFAULT_CITY,
      configError: null,
      configErrorCode: null,
    };
  }

  // 仅填写 GAS_CITY：自动反查所属省份，禁止落回默认 51
  if (!rawProvince && rawCity) {
    const directProv = lookupStrictProvinceCode(rawCity);
    if (directProv) {
      return {
        provinceCode: directProv,
        provinceName: PROVINCES[directProv],
        cityName: MUNICIPALITIES.has(directProv) ? PROVINCES[directProv] : '',
        normalizedCity: MUNICIPALITIES.has(directProv) ? PROVINCES[directProv] : '',
        configError: null,
        configErrorCode: null,
      };
    }

    const { city: parsedCity } = extractCityDistrict(rawCity);
    const matches = Array.from(CITY_TO_PROVINCES.get(parsedCity) || []);
    if (matches.length === 1) {
      const code = matches[0];
      return {
        provinceCode: code,
        provinceName: PROVINCES[code],
        cityName: rawCity,
        normalizedCity: parsedCity,
        configError: null,
        configErrorCode: null,
      };
    }
    if (matches.length > 1) {
      const names = matches.map((c) => PROVINCES[c] || c).join('、');
      return {
        provinceCode: '',
        provinceName: '',
        cityName: rawCity,
        normalizedCity: parsedCity,
        configErrorCode: 'ambiguous_city',
        configError: `地区存在歧义：「${rawCity}」可能属于 ${names}，请同时填写 GAS_PROVINCE 明确省份。`,
      };
    }
    return {
      provinceCode: '',
      provinceName: '',
      cityName: rawCity,
      normalizedCity: parsedCity,
      configErrorCode: 'unknown_city',
      configError: `未匹配到当地油价：无法识别城市「${rawCity}」所属省份，请同时填写 GAS_PROVINCE（如「浙江」或「33」）。`,
    };
  }

  // 填写了 GAS_PROVINCE：必须有效，若同时填写 GAS_CITY 则校验省市是否冲突
  const provCode = lookupStrictProvinceCode(rawProvince);
  if (!provCode) {
    return {
      provinceCode: '',
      provinceName: '',
      cityName: rawCity,
      normalizedCity: normalizeCityKey(rawCity),
      configErrorCode: 'invalid_province',
      configError: `省份配置无效：无法识别 GAS_PROVINCE「${rawProvince}」，请填写有效省份名或两位编码（如「浙江」或「33」）。`,
    };
  }

  const provName = PROVINCES[provCode];
  if (!rawCity) {
    return {
      provinceCode: provCode,
      provinceName: provName,
      cityName: MUNICIPALITIES.has(provCode) ? provName : '',
      normalizedCity: MUNICIPALITIES.has(provCode) ? provName : '',
      configError: null,
      configErrorCode: null,
    };
  }

  // 允许把 GAS_CITY 写成同省名本身
  if (lookupStrictProvinceCode(rawCity) === provCode) {
    return {
      provinceCode: provCode,
      provinceName: provName,
      cityName: MUNICIPALITIES.has(provCode) ? provName : '',
      normalizedCity: MUNICIPALITIES.has(provCode) ? provName : '',
      configError: null,
      configErrorCode: null,
    };
  }

  const { city: parsedCity } = extractCityDistrict(rawCity);
  const cityMatches = Array.from(CITY_TO_PROVINCES.get(parsedCity) || []);
  if (cityMatches.length > 0 && !cityMatches.includes(provCode)) {
    const belongNames = cityMatches.map((c) => PROVINCES[c] || c).join('、');
    return {
      provinceCode: '',
      provinceName: provName,
      cityName: rawCity,
      normalizedCity: parsedCity,
      configErrorCode: 'province_city_conflict',
      configError: `省市冲突：「${rawCity}」属于${belongNames}，与 GAS_PROVINCE（${provName}）不一致，请修正配置。`,
    };
  }

  return {
    provinceCode: provCode,
    provinceName: provName,
    cityName: rawCity,
    normalizedCity: parsedCity,
    configError: null,
    configErrorCode: null,
  };
}

export function parseConfig(env = {}) {
  const safeEnv = env && typeof env === 'object' ? env : {};
  const region = resolveRegionConfig(safeEnv);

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
    ...region,
    areaIndex,
    offsetScale,
    refreshMinutes,
    widgetTitle,
    policy,
  };
}

export function getRegionKey(config) {
  const prov = config.provinceCode || 'invalid';
  const areaPart = config.areaIndex !== null
    ? `idx${config.areaIndex}`
    : (config.normalizedCity || 'province');
  return `${prov}:${areaPart}`;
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

function getZoneSearchTokens(normalizedCity) {
  const tokens = new Set();
  if (!normalizedCity) return [];
  tokens.add(normalizedCity);
  for (const [alias, canonical] of Object.entries(CITY_ALIASES)) {
    if (canonical === normalizedCity) tokens.add(alias);
    if (alias === normalizedCity) tokens.add(canonical);
  }
  return Array.from(tokens).filter(Boolean);
}

function areaTextMatchesToken(areaItem, token) {
  if (!token) return false;
  const check = areaItem?.areaCheck || {};
  const haystack = [
    check.AREA_NAME || '',
    check.CITY_NAME || '',
    check.AREA_DESC || '',
    areaItem?.areaName || '',
  ].join(' ');
  return haystack.includes(token);
}

/**
 * 严格校验中石化返回省份与多价区匹配结果。
 * 绝不静默取 area[0]；无法唯一确认目标城市所属价区时抛出带 code 的明确错误。
 */
export function resolvePriceZone(current, config) {
  const root = current?.data || current || {};
  const area = Array.isArray(root.area) ? root.area : [];
  const provName = config.provinceName || PROVINCES[config.provinceCode] || String(config.provinceCode);

  const returnedProvinceId = root.provinceCheck?.PROVINCE_ID ?? area[0]?.areaCheck?.PROVINCE_ID;
  if (returnedProvinceId !== undefined && returnedProvinceId !== null && String(returnedProvinceId).trim() !== '') {
    if (Number(returnedProvinceId) !== Number(config.provinceCode)) {
      throw makeTaggedError(
        'province_mismatch',
        `未匹配到当地油价：接口返回省份 ID(${returnedProvinceId}) 与目标省份 ${provName}(${config.provinceCode}) 不一致。`,
      );
    }
  }

  // 全省/全市统一油价
  if (area.length === 0) {
    if (!root.provinceData || typeof root.provinceData !== 'object') {
      throw makeTaggedError(
        'unmatched_zone',
        `未匹配到当地油价：${provName}接口未返回有效的省级统一油价数据。`,
      );
    }
    return {
      matched: true,
      unified: true,
      areaIndex: -1,
      dieselAreaIndex: -1,
      zoneName: MUNICIPALITIES.has(String(config.provinceCode)) ? '全市统一价' : '全省统一价',
      zoneDesc: String(root.provinceCheck?.AREA_DESC || ''),
      areaId: root.provinceCheck?.AREA_ID ?? null,
    };
  }

  // 显式指定 GAS_AREA_INDEX
  if (config.areaIndex !== null && Number.isFinite(config.areaIndex)) {
    if (config.areaIndex < 0 || config.areaIndex >= area.length) {
      throw makeTaggedError(
        'invalid_area_index',
        `未匹配到当地油价：GAS_AREA_INDEX(${config.areaIndex}) 超出${provName}价区范围（0-${area.length - 1}）。`,
      );
    }
    const check = area[config.areaIndex]?.areaCheck || {};
    return {
      matched: true,
      unified: false,
      areaIndex: config.areaIndex,
      dieselAreaIndex: config.areaIndex,
      zoneName: check.AREA_NAME || `价区${config.areaIndex}`,
      zoneDesc: String(check.AREA_DESC || ''),
      areaId: check.AREA_ID ?? null,
    };
  }

  // 多价区必须提供 GAS_CITY 或 GAS_AREA_INDEX
  if (!config.cityName) {
    const zoneList = area.map((a, i) => `${i}:${a?.areaCheck?.AREA_NAME || '未命名'}`).join('、');
    throw makeTaggedError(
      'zone_city_required',
      `未匹配到当地油价：${provName}存在多个价区（${zoneList}），请填写 GAS_CITY 或 GAS_AREA_INDEX。`,
    );
  }

  const { city: parsedCity, district } = extractCityDistrict(config.cityName);
  const cityKey = parsedCity || config.normalizedCity || normalizeCityKey(config.cityName);

  // 陕西（61）：汽油与柴油分表（4 条记录）
  if (String(config.provinceCode) === '61') {
    const isNorth = SHAANXI_GAS_NORTH.includes(cityKey);
    const isSouth = SHAANXI_GAS_SOUTH.includes(cityKey);
    if (!isNorth && !isSouth) {
      throw makeTaggedError(
        'unmatched_zone',
        `未匹配到当地油价：无法确认陕西「${config.cityName}」所属汽油价区，请填写正确地市名或 GAS_AREA_INDEX。`,
      );
    }
    const gasIdx = area.findIndex((a) => {
      const name = String(a?.areaCheck?.AREA_NAME || '');
      return isNorth ? name.includes('中北部') : name.includes('陕南');
    });
    const dieselIdx = area.findIndex((a) => {
      const name = String(a?.areaCheck?.AREA_NAME || '');
      return cityKey === '西安' ? name.includes('西安绕城') : name.includes('其他地区');
    });
    if (gasIdx < 0) {
      throw makeTaggedError(
        'unmatched_zone',
        `未匹配到当地油价：陕西接口结构变化，未找到「${config.cityName}」对应汽油价区。`,
      );
    }
    const gasName = area[gasIdx]?.areaCheck?.AREA_NAME || '';
    const dieselName = dieselIdx >= 0 ? (area[dieselIdx]?.areaCheck?.AREA_NAME || '') : '';
    return {
      matched: true,
      unified: false,
      areaIndex: gasIdx,
      dieselAreaIndex: dieselIdx >= 0 ? dieselIdx : gasIdx,
      zoneName: dieselName ? `${gasName} / ${dieselName}` : gasName,
      zoneDesc: '',
      areaId: area[gasIdx]?.areaCheck?.AREA_ID ?? null,
    };
  }

  // 若用户传入了更具体的区县（如「贵阳市云岩区」），优先用区县匹配
  if (district) {
    const districtMatches = area
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => areaTextMatchesToken(item, district));
    if (districtMatches.length === 1) {
      const m = districtMatches[0];
      const check = m.item?.areaCheck || {};
      return {
        matched: true,
        unified: false,
        areaIndex: m.idx,
        dieselAreaIndex: m.idx,
        zoneName: check.AREA_NAME || `价区${m.idx}`,
        zoneDesc: String(check.AREA_DESC || ''),
        areaId: check.AREA_ID ?? null,
      };
    }
  }

  // 通用多价区检索 AREA_NAME / CITY_NAME / AREA_DESC
  const tokens = getZoneSearchTokens(cityKey);
  const matches = area
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => tokens.some((tok) => areaTextMatchesToken(item, tok)));

  if (matches.length === 1) {
    const m = matches[0];
    const check = m.item?.areaCheck || {};
    return {
      matched: true,
      unified: false,
      areaIndex: m.idx,
      dieselAreaIndex: m.idx,
      zoneName: check.AREA_NAME || `价区${m.idx}`,
      zoneDesc: String(check.AREA_DESC || ''),
      areaId: check.AREA_ID ?? null,
    };
  }

  if (matches.length > 1) {
    const names = matches.map((m) => `${m.idx}:${m.item?.areaCheck?.AREA_NAME || '未命名'}`).join('、');
    throw makeTaggedError(
      'ambiguous_zone',
      `未匹配到当地油价：${provName}「${config.cityName}」同时命中多个价区（${names}），请填写具体区县或设置 GAS_AREA_INDEX。`,
    );
  }

  // 四川（51）特例：中石化仅在二价区 AREA_DESC 写明「含凉山州、攀枝花」，一价区 AREA_DESC 为空；
  // 仅当目标确属四川地市且未命中二价区时，才确认归属一价区。
  if (String(config.provinceCode) === '51' && area.length >= 2) {
    const zone1 = area[0]?.areaCheck || {};
    const zone2 = area[1]?.areaCheck || {};
    const isSichuanCity = (PROVINCE_CITIES['51'] || []).includes(cityKey);
    if (
      isSichuanCity
      && String(zone1.AREA_NAME || '').includes('一价区')
      && !String(zone1.AREA_DESC || '').trim()
      && /凉山|攀枝花/.test(String(zone2.AREA_DESC || ''))
      && cityKey !== '凉山'
      && cityKey !== '攀枝花'
    ) {
      return {
        matched: true,
        unified: false,
        areaIndex: 0,
        dieselAreaIndex: 0,
        zoneName: zone1.AREA_NAME || '一价区',
        zoneDesc: '除凉山州、攀枝花外四川地市',
        areaId: zone1.AREA_ID ?? null,
      };
    }
  }

  const available = area.map((a, i) => `${i}:${a?.areaCheck?.AREA_NAME || '未命名'}`).join('、');
  throw makeTaggedError(
    'unmatched_zone',
    `未匹配到当地油价：${provName}多价区（${available}）中无法确认「${config.cityName}」所属价区，请核对地区或手动设置 GAS_AREA_INDEX。`,
  );
}

/**
 * 保留向后兼容的索引解析函数（严格模式优先走 resolvePriceZone）。
 */
export function resolveAreaIndex(current, cityName, explicitIndex = null) {
  if (explicitIndex !== null && Number.isFinite(explicitIndex) && explicitIndex >= 0) {
    return explicitIndex;
  }
  const area = (current?.data || current)?.area || [];
  if (!area.length || !cityName) return 0;
  const provId = (current?.data || current)?.provinceCheck?.PROVINCE_ID ?? area[0]?.areaCheck?.PROVINCE_ID;
  const zone = resolvePriceZone(current, {
    provinceCode: provId != null ? String(provId) : '',
    provinceName: area[0]?.areaCheck?.PROVINCE_NAME || '',
    cityName,
    normalizedCity: normalizeCityKey(cityName),
    areaIndex: explicitIndex,
  });
  return zone.areaIndex >= 0 ? zone.areaIndex : 0;
}

function readFuelsFromSource(sourceCheck, sourceData, historyData, targetKeys, offsetScale) {
  const items = [];
  for (const [rawKey, name] of NAMES) {
    if (!targetKeys.includes(rawKey)) continue;
    if (sourceCheck?.[rawKey] === 'Y') {
      const key = KEY_MAP[rawKey] || rawKey;
      const rawPrice = sourceData?.[key];
      const price = toFiniteNumber(rawPrice, null);
      const rawOffset = Number(sourceData?.[`${key}_STATUS`] ?? 0);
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
  return items;
}

export function extractItems(current, history, provinceCode, zoneOrIndex = 0, targetKeys = TARGET_FUELS, offsetScale = 1) {
  const root = current?.data || current || {};
  const area = Array.isArray(root.area) ? root.area : [];
  const histRoot = history?.data || {};
  const histArea = Array.isArray(histRoot.area) ? histRoot.area : [];

  const isZoneObj = zoneOrIndex && typeof zoneOrIndex === 'object';
  const unified = isZoneObj ? Boolean(zoneOrIndex.unified) : area.length === 0;
  const areaIndex = isZoneObj ? zoneOrIndex.areaIndex : zoneOrIndex;
  const dieselAreaIndex = isZoneObj && Number.isFinite(zoneOrIndex.dieselAreaIndex)
    ? zoneOrIndex.dieselAreaIndex
    : areaIndex;

  let provinceCheck = root.provinceCheck || {};
  let provinceData = root.provinceData || {};
  let areaName = '';
  let startDate = '';

  if (!unified && area.length > 0) {
    const idx = Math.max(0, Math.min(area.length - 1, areaIndex));
    provinceCheck = area[idx]?.areaCheck || {};
    provinceData = area[idx]?.areaData || {};
    areaName = provinceCheck.AREA_NAME || provinceCheck.CITY_NAME || area[idx]?.areaName || '';
  }
  startDate = String(provinceData?.START_DATE || '');

  const rawHistory = (!unified && histArea.length > 0
    ? histArea[Math.max(0, Math.min(histArea.length - 1, areaIndex))]?.areaData
    : histRoot.provinceData) || [];
  const historyData = Array.isArray(rawHistory) ? rawHistory.slice().reverse() : [];

  let items = readFuelsFromSource(provinceCheck, provinceData, historyData, targetKeys, offsetScale);

  // 陕西等汽油/柴油分价区省份：从匹配到的柴油价区补充柴油数据
  if (!unified && dieselAreaIndex !== areaIndex && area[dieselAreaIndex]) {
    const dCheck = area[dieselAreaIndex]?.areaCheck || {};
    const dData = area[dieselAreaIndex]?.areaData || {};
    const rawDieselHist = histArea[dieselAreaIndex]?.areaData || [];
    const dieselHistoryData = Array.isArray(rawDieselHist) ? rawDieselHist.slice().reverse() : [];
    const dieselKeys = targetKeys.filter((k) => k.startsWith('CHAI_'));
    const dieselItems = readFuelsFromSource(dCheck, dData, dieselHistoryData, dieselKeys, offsetScale);
    if (dieselItems.length > 0) {
      items = items.filter((it) => !it.rawKey.startsWith('CHAI_')).concat(dieselItems);
    }
  }

  return {
    provinceName: provinceCheck?.PROVINCE_NAME || PROVINCES[provinceCode] || String(provinceCode),
    areaName,
    startDate,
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
      rawKey: item.rawKey,
      name: item.name,
      price: item.price !== null && Number.isFinite(Number(item.price)) ? Number(item.price) : null,
      offset: Number.isFinite(Number(item.offset)) ? Number(item.offset) : 0,
      series: Array.isArray(item.series) ? item.series.map(Number).filter(Number.isFinite).slice(-12) : [],
    };
  };
  return {
    p92: pick(byKey.GAS_92 || byKey.E92),
    p95: pick(byKey.GAS_95 || byKey.E95),
    p98: pick(byKey.GAS_98 || byKey.AIPAO98 || byKey.AIPAOE98),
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
    zoneName: String(raw.zoneName || ''),
    zoneDesc: String(raw.zoneDesc || ''),
    unified: Boolean(raw.unified),
    areaId: raw.areaId ?? null,
    regionLabel: String(raw.regionLabel || ''),
    startDate: String(raw.startDate || ''),
    source: String(raw.source || 'sinopec'),
    fuels: raw.fuels,
    prediction: raw.prediction || null,
    adjustDateInfo: raw.adjustDateInfo || null,
    fetchedAt: Number(raw.fetchedAt),
  };
}

async function readCacheEntry(ctx, regionKey, expectedProvinceCode) {
  const store = await readStorageJson(ctx, CACHE_KEY);
  if (!store || typeof store !== 'object' || store.v !== CACHE_SCHEMA_VERSION || !store.m) {
    return null;
  }
  const entry = sanitizeSnapshot(store.m[regionKey]);
  if (!entry) return null;
  if (entry.regionKey !== regionKey || String(entry.provinceCode) !== String(expectedProvinceCode)) {
    return null;
  }
  return entry;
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

export async function pullRemoteCache(ctx, regionKey, expectedProvinceCode = '') {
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
    if (!remoteEntry || remoteEntry.regionKey !== regionKey) {
      return { used: false, unauthorized: false, reason: 'region_not_found' };
    }
    if (expectedProvinceCode && String(remoteEntry.provinceCode) !== String(expectedProvinceCode)) {
      return { used: false, unauthorized: false, reason: 'province_mismatch' };
    }
    await writeCacheEntry(ctx, regionKey, remoteEntry);
    await writeSyncStatus(ctx, 'synced');
    return { used: true, unauthorized: false, data: remoteEntry };
  } catch {
    return { used: false, unauthorized: false, reason: 'network_error' };
  }
}

export async function loadGasPrice(ctx, config = parseConfig(), nowMs = Date.now()) {
  const syncConfigured = Boolean(getSyncConfig(ctx));
  const attachSync = async (result) => ({
    ...result,
    syncConfigured,
    syncStatus: syncConfigured ? ((await readSyncStatus(ctx)) || 'ready') : 'disabled',
  });

  // 配置错误（省市冲突 / 未知城市 / 歧义 / 无效省份）直接报错，绝不发起错误请求或读旧缓存
  if (config.configError) {
    return attachSync({
      status: 'error',
      errorCode: config.configErrorCode || 'invalid_config',
      stale: false,
      error: config.configError,
      data: null,
      refreshAfterMs: nowMs + FALLBACK_RETRY_MINUTES * 60 * 1000,
    });
  }

  const regionKey = getRegionKey(config);
  const ttlMs = config.refreshMinutes * 60 * 1000;
  const cached = await readCacheEntry(ctx, regionKey, config.provinceCode);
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
    const zone = resolvePriceZone(current, config);
    const payload = extractItems(
      current,
      history,
      config.provinceCode,
      zone,
      TARGET_FUELS,
      config.offsetScale,
    );
    const fuels = summarizeFuels(payload);
    if (!hasAnyPrice(fuels)) {
      throw makeTaggedError('unmatched_zone', '未匹配到当地油价：目标价区未返回有效油品价格。');
    }

    const regionLabel = config.widgetTitle
      || config.cityName
      || payload.provinceName
      || zone.zoneName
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
      provinceCode: String(config.provinceCode),
      provinceName: payload.provinceName,
      areaName: payload.areaName,
      zoneName: zone.zoneName,
      zoneDesc: zone.zoneDesc,
      unified: zone.unified,
      areaId: zone.areaId,
      regionLabel,
      startDate: payload.startDate,
      source: 'sinopec',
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
    const code = error?.code || '';
    const message = error?.message || String(error);
    // 地区/价区不匹配属于确定性错误：禁止回退到任何缓存数据
    if (NON_TRANSIENT_ERROR_CODES.has(code)) {
      return attachSync({
        status: 'error',
        errorCode: code,
        stale: false,
        error: message,
        data: null,
        refreshAfterMs: nowMs + FALLBACK_RETRY_MINUTES * 60 * 1000,
      });
    }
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
      errorCode: code || 'fetch_error',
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

function buildErrorTitle(result, config) {
  if (result.errorCode === 'province_city_conflict') return '地区配置冲突';
  if (result.errorCode === 'invalid_province' || result.errorCode === 'ambiguous_city') return '地区配置有误';
  if (NON_TRANSIENT_ERROR_CODES.has(result.errorCode)) return '未匹配到当地油价';
  const region = config.widgetTitle || config.cityName || PROVINCES[config.provinceCode] || '全国';
  return `${region.endsWith('油价') ? region : `${region}油价`}加载失败`;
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
      children: [mkText(buildErrorTitle(result, config), 12, 'medium', PALETTE.main, { maxLines: 1 })],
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
          mkRow([mkIcon('fuelpump.fill', PALETTE.main, 12), mkText(buildErrorTitle(result, config), 11, 'bold', PALETTE.main, { maxLines: 1 })], 4),
          mkText(result.error || '数据暂不可用', 10, 'medium', PALETTE.main, { opacity: 0.72, maxLines: 2 }),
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
  return {
    type: 'widget',
    padding: 16,
    gap: 8,
    backgroundColor: PALETTE.widgetBg,
    refreshAfter: new Date(result.refreshAfterMs).toISOString(),
    children: [
      mkRow([
        mkIcon('fuelpump.circle.fill', PALETTE.errFg, 16),
        mkText(buildErrorTitle(result, config), 14, 'heavy', PALETTE.main, { maxLines: 1 }),
      ], 6),
      mkText(result.error || '网络连接异常，请稍后重试', 11, 'medium', PALETTE.secondary, { maxLines: 3 }),
      { type: 'spacer' },
      mkText(
        NON_TRANSIENT_ERROR_CODES.has(result.errorCode)
          ? '请检查 GAS_PROVINCE / GAS_CITY / GAS_AREA_INDEX 配置'
          : `将于 ${FALLBACK_RETRY_MINUTES} 分钟后自动重试`,
        10,
        'medium',
        PALETTE.muted,
        { maxLines: 1, minScale: 0.85 },
      ),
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
