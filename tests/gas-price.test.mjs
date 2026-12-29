import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  normalizeProvince,
  resolveRegionConfig,
  resolvePriceZone,
  parseConfig,
  resolveAreaIndex,
  extractItems,
  parsePredictionHtml,
  getNextAdjust,
  buildSparklineSvg,
  parseSetCookie,
  loadGasPrice,
  renderWidget,
  TARGET_FUELS,
} from '../modules/gas-price/gas-price.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function createMemoryStorage() {
  const map = new Map();
  return {
    _map: map,
    async getJSON(key) {
      return map.has(key) ? structuredClone(map.get(key)) : null;
    },
    async setJSON(key, value) {
      map.set(key, structuredClone(value));
    },
    async get(key) {
      return map.has(key) ? JSON.stringify(map.get(key)) : null;
    },
    async set(key, value) {
      map.set(key, JSON.parse(value));
    },
  };
}

function makeUnifiedZhejiang() {
  return {
    current: {
      data: {
        provinceCheck: {
          AREA_ID: 33000,
          PROVINCE_ID: 33,
          PROVINCE_NAME: '浙江',
          AREA_NAME: '',
          AREA_DESC: '',
          GAS_92: 'Y',
          GAS_95: 'Y',
          GAS_98: 'N',
          AIPAO98: 'Y',
          CHAI_0: 'Y',
        },
        provinceData: {
          AREA_ID: 33000,
          START_DATE: '2026-12-24 00:12:00',
          GAS_92: 7.77,
          GAS_92_STATUS: -0.22,
          GAS_95: 8.26,
          GAS_95_STATUS: -0.23,
          AIPAO_GAS_98: 10.26,
          AIPAO_GAS_98_STATUS: -0.23,
          CHECHAI_0: 7.44,
          CHECHAI_0_STATUS: -0.23,
        },
        area: [],
      },
    },
    history: {
      data: {
        provinceData: [
          { GAS_92: 7.77, GAS_95: 8.26, AIPAO_GAS_98: 10.26, CHECHAI_0: 7.44 },
          { GAS_92: 7.99, GAS_95: 8.49, AIPAO_GAS_98: 10.49, CHECHAI_0: 7.67 },
        ],
      },
    },
  };
}

function makeSampleSichuan() {
  return {
    current: {
      data: {
        provinceCheck: { PROVINCE_ID: 51, PROVINCE_NAME: '四川', GAS_92: 'N' },
        provinceData: null,
        area: [
          {
            areaCheck: {
              AREA_ID: 51003,
              PROVINCE_ID: 51,
              AREA_NAME: '一价区',
              AREA_DESC: '',
              PROVINCE_NAME: '四川',
              GAS_92: 'Y',
              GAS_95: 'Y',
              GAS_98: 'N',
              AIPAO98: 'Y',
              CHAI_0: 'Y',
            },
            areaData: {
              START_DATE: '2026-12-24 00:12:00',
              GAS_92: 7.89,
              GAS_92_STATUS: -0.22,
              GAS_95: 8.43,
              GAS_95_STATUS: -0.24,
              AIPAO_GAS_98: 9.63,
              AIPAO_GAS_98_STATUS: -0.26,
              CHECHAI_0: 7.50,
              CHECHAI_0_STATUS: -0.23,
            },
          },
          {
            areaCheck: {
              AREA_ID: 51002,
              PROVINCE_ID: 51,
              AREA_NAME: '二价区',
              AREA_DESC: '含凉山州、攀枝花',
              PROVINCE_NAME: '四川',
              GAS_92: 'Y',
              GAS_95: 'Y',
              GAS_98: 'N',
              AIPAO98: 'Y',
              CHAI_0: 'Y',
            },
            areaData: {
              START_DATE: '2026-12-24 00:12:00',
              GAS_92: 7.97,
              GAS_92_STATUS: -0.22,
              GAS_95: 8.51,
              GAS_95_STATUS: -0.23,
              AIPAO_GAS_98: 9.70,
              AIPAO_GAS_98_STATUS: -0.27,
              CHECHAI_0: 7.59,
              CHECHAI_0_STATUS: -0.23,
            },
          },
        ],
      },
    },
    history: {
      data: {
        area: [
          {
            areaData: [
              { GAS_92: 7.89, GAS_95: 8.43, AIPAO_GAS_98: 9.63, CHECHAI_0: 7.50 },
              { GAS_92: 8.11, GAS_95: 8.67, AIPAO_GAS_98: 9.89, CHECHAI_0: 7.73 },
            ],
          },
          {
            areaData: [
              { GAS_92: 7.97, GAS_95: 8.51, AIPAO_GAS_98: 9.70, CHECHAI_0: 7.59 },
              { GAS_92: 8.19, GAS_95: 8.74, AIPAO_GAS_98: 9.97, CHECHAI_0: 7.82 },
            ],
          },
        ],
      },
    },
  };
}

function makeHttpMock({ current, history, predictionHtml = '', davflareStatus = 200, failSinopec = false } = {}) {
  const calls = [];
  const makeResp = (status, body, headersMap = {}) => ({
    status,
    headers: {
      get: (name) => headersMap[name.toLowerCase()] ?? null,
      getAll: (name) => {
        const val = headersMap[name.toLowerCase()];
        return val ? (Array.isArray(val) ? val : [val]) : [];
      },
    },
    async text() {
      return typeof body === 'string' ? body : JSON.stringify(body);
    },
    async json() {
      return typeof body === 'string' ? JSON.parse(body) : body;
    },
  });

  return {
    calls,
    http: {
      async get(url, opts = {}) {
        calls.push({ method: 'GET', url, opts });
        if (url.includes('davflare') || url.includes('/api/egern/sync')) {
          return makeResp(davflareStatus, { ok: false });
        }
        if (url.includes('qiyoujiage.com')) {
          return makeResp(200, predictionHtml);
        }
        if (failSinopec) throw new Error('sinopec network failure');
        if (url.endsWith('/data/initMainData')) {
          return makeResp(200, { data: { customized: {}, toDay: '2026-12-30' } }, {
            'set-cookie': ['JSESSIONID=abc123; Path=/; HttpOnly', 'prov=33; Path=/'],
          });
        }
        if (url.endsWith('/data/initOilPrice')) {
          return makeResp(200, history);
        }
        throw new Error(`Unexpected GET ${url}`);
      },
      async post(url, opts = {}) {
        calls.push({ method: 'POST', url, opts });
        if (url.includes('/api/egern/sync')) {
          return makeResp(davflareStatus, { ok: davflareStatus >= 200 && davflareStatus < 300 });
        }
        if (failSinopec) throw new Error('sinopec network failure');
        if (url.endsWith('/data/switchProvince')) {
          return makeResp(200, current);
        }
        throw new Error(`Unexpected POST ${url}`);
      },
    },
  };
}

function collectNodes(node, list = []) {
  if (!node || typeof node !== 'object') return list;
  list.push(node);
  if (Array.isArray(node.children)) {
    for (const child of node.children) collectNodes(child, list);
  }
  return list;
}

test('YAML is zero-MITM, zero-schedule, no forced default province/city and versionless README URL', () => {
  const yaml = fs.readFileSync(path.join(ROOT, 'modules/gas-price/gas-price.yaml'), 'utf8');
  const readme = fs.readFileSync(path.join(ROOT, 'modules/gas-price/README.md'), 'utf8');

  assert.doesNotMatch(yaml, /^mitm:/m);
  assert.doesNotMatch(yaml, /-\s+schedule:/m);
  assert.match(yaml, /script_url:.*gas-price\.js\?v=\d{8}-\d+/);
  assert.match(yaml, /script_name:\s*gas-price/);
  assert.doesNotMatch(yaml, /default_value:\s*"51"/);
  assert.doesNotMatch(yaml, /default_value:\s*"成都"/);

  assert.match(
    readme,
    /https:\/\/raw\.githubusercontent\.com\/Yaniuan\/egern-modules\/main\/modules\/gas-price\/gas-price\.yaml(?![\?])/,
  );
  assert.doesNotMatch(readme, /\.yaml\?v=/);
});

test('normalizeProvince and resolveRegionConfig handle auto-province, conflicts and unknown cities', () => {
  assert.equal(normalizeProvince(''), '51');
  assert.equal(normalizeProvince('11'), '11');
  assert.equal(normalizeProvince('四川省'), '51');
  assert.equal(normalizeProvince('北京市'), '11');
  assert.equal(normalizeProvince('陕西'), '61');

  // Both blank -> default 四川·成都
  const defaults = parseConfig({});
  assert.equal(defaults.provinceCode, '51');
  assert.equal(defaults.cityName, '成都');
  assert.equal(defaults.configError, null);

  // Only GAS_CITY: 金华 -> auto-resolves to 浙江 (33), NOT 四川 (51)
  const jinhuaOnly = resolveRegionConfig({ GAS_CITY: '金华' });
  assert.equal(jinhuaOnly.provinceCode, '33');
  assert.equal(jinhuaOnly.provinceName, '浙江');
  assert.equal(jinhuaOnly.cityName, '金华');
  assert.equal(jinhuaOnly.configError, null);

  // Only GAS_CITY: 金华市 -> also resolves to 浙江 (33)
  assert.equal(resolveRegionConfig({ GAS_CITY: '金华市' }).provinceCode, '33');

  // Only GAS_CITY: 未知城市 -> explicit error, NEVER defaults to 51
  const unknown = resolveRegionConfig({ GAS_CITY: '不存在市' });
  assert.equal(unknown.provinceCode, '');
  assert.equal(unknown.configErrorCode, 'unknown_city');

  // Province / city conflict: 51 (四川) + 金华 (浙江) -> explicit conflict error
  const conflict = resolveRegionConfig({ GAS_PROVINCE: '51', GAS_CITY: '金华' });
  assert.equal(conflict.provinceCode, '');
  assert.equal(conflict.configErrorCode, 'province_city_conflict');
  assert.match(conflict.configError, /浙江/);
  assert.match(conflict.configError, /四川/);

  // Invalid province
  const badProv = resolveRegionConfig({ GAS_PROVINCE: '99' });
  assert.equal(badProv.configErrorCode, 'invalid_province');

  // Province only -> empty cityName (except municipalities)
  const zjOnly = parseConfig({ GAS_PROVINCE: '浙江' });
  assert.equal(zjOnly.provinceCode, '33');
  assert.equal(zjOnly.cityName, '');

  const bjOnly = parseConfig({ GAS_PROVINCE: '北京' });
  assert.equal(bjOnly.provinceCode, '11');
  assert.equal(bjOnly.cityName, '北京');

  // Bounds check
  const custom = parseConfig({
    GAS_PROVINCE: '广东',
    GAS_CITY: '深圳',
    GAS_AREA_INDEX: '2',
    GAS_OFFSET_SCALE: '2',
    GAS_REFRESH_MINUTES: '3',
    GAS_WIDGET_TITLE: '深圳油价',
    GAS_POLICY: 'Direct',
  });
  assert.equal(custom.provinceCode, '44');
  assert.equal(custom.areaIndex, 2);
  assert.equal(custom.offsetScale, 2);
  assert.equal(custom.refreshMinutes, 15);
  assert.equal(custom.widgetTitle, '深圳油价');
  assert.equal(custom.policy, 'Direct');
});

test('resolvePriceZone strictly matches multi-zone provinces and refuses blind area[0] fallback', () => {
  // 1. 浙江 unified
  const zj = makeUnifiedZhejiang();
  const zjZone = resolvePriceZone(zj.current, parseConfig({ GAS_CITY: '金华' }));
  assert.equal(zjZone.unified, true);
  assert.equal(zjZone.areaIndex, -1);
  assert.equal(zjZone.zoneName, '全省统一价');

  // 2. 四川 成都 -> 一价区(0), 攀枝花 -> 二价区(1)
  const sc = makeSampleSichuan();
  assert.equal(resolvePriceZone(sc.current, parseConfig({ GAS_CITY: '成都' })).areaIndex, 0);
  assert.equal(resolvePriceZone(sc.current, parseConfig({ GAS_CITY: '攀枝花' })).areaIndex, 1);
  assert.equal(resolvePriceZone(sc.current, parseConfig({ GAS_CITY: '凉山' })).areaIndex, 1);
  assert.equal(resolveAreaIndex(sc.current, '攀枝花', null), 1);

  // 3. 云南 5价区（含 版纳 <-> 西双版纳 别名）
  const yn = {
    data: {
      provinceCheck: { PROVINCE_ID: 53, PROVINCE_NAME: '云南' },
      area: [
        { areaCheck: { PROVINCE_ID: 53, AREA_NAME: '一价区', AREA_DESC: '适用于：昆明' } },
        { areaCheck: { PROVINCE_ID: 53, AREA_NAME: '二价区', AREA_DESC: '适用于：曲靖、楚雄、玉溪' } },
        { areaCheck: { PROVINCE_ID: 53, AREA_NAME: '三价区', AREA_DESC: '适用于：昭通、红河、文山、大理' } },
        { areaCheck: { PROVINCE_ID: 53, AREA_NAME: '四价区', AREA_DESC: '适用于：普洱、保山、丽江' } },
        { areaCheck: { PROVINCE_ID: 53, AREA_NAME: '五价区', AREA_DESC: '适用于：版纳、德宏、迪庆、怒江、临沧' } },
      ],
    },
  };
  assert.equal(resolvePriceZone(yn, parseConfig({ GAS_CITY: '大理' })).areaIndex, 2);
  assert.equal(resolvePriceZone(yn, parseConfig({ GAS_CITY: '西双版纳' })).areaIndex, 4);

  // 4. 内蒙古 东西区
  const nm = {
    data: {
      provinceCheck: { PROVINCE_ID: 15, PROVINCE_NAME: '内蒙古' },
      area: [
        { areaCheck: { PROVINCE_ID: 15, AREA_NAME: '西部区', AREA_DESC: '呼和浩特、包头、鄂尔多斯' } },
        { areaCheck: { PROVINCE_ID: 15, AREA_NAME: '东部区', AREA_DESC: '赤峰、锡林郭勒、通辽' } },
      ],
    },
  };
  assert.equal(resolvePriceZone(nm, parseConfig({ GAS_CITY: '赤峰' })).areaIndex, 1);

  // 5. 黑龙江：哈尔滨命中南区；未列明地市 伊春 必须报错，不能盲取南区
  const hlj = {
    data: {
      provinceCheck: { PROVINCE_ID: 23, PROVINCE_NAME: '黑龙江' },
      area: [
        { areaCheck: { PROVINCE_ID: 23, AREA_NAME: '南区', AREA_DESC: '哈尔滨、牡丹江、大庆' } },
        { areaCheck: { PROVINCE_ID: 23, AREA_NAME: '北区', AREA_DESC: '齐齐哈尔、佳木斯、绥化' } },
      ],
    },
  };
  assert.equal(resolvePriceZone(hlj, parseConfig({ GAS_CITY: '哈尔滨' })).areaIndex, 0);
  assert.throws(
    () => resolvePriceZone(hlj, parseConfig({ GAS_CITY: '伊春' })),
    (err) => err.code === 'unmatched_zone',
  );

  // 6. 青海：三个价区 AREA_DESC 全空，未填 GAS_AREA_INDEX 必须报错
  const qh = {
    data: {
      provinceCheck: { PROVINCE_ID: 63, PROVINCE_NAME: '青海' },
      area: [
        { areaCheck: { PROVINCE_ID: 63, AREA_NAME: '一价区', AREA_DESC: '' } },
        { areaCheck: { PROVINCE_ID: 63, AREA_NAME: '二价区', AREA_DESC: '' } },
        { areaCheck: { PROVINCE_ID: 63, AREA_NAME: '三价区', AREA_DESC: '' } },
      ],
    },
  };
  assert.throws(
    () => resolvePriceZone(qh, parseConfig({ GAS_CITY: '西宁' })),
    (err) => err.code === 'unmatched_zone',
  );
  assert.equal(resolvePriceZone(qh, parseConfig({ GAS_CITY: '西宁', GAS_AREA_INDEX: '1' })).areaIndex, 1);
  assert.throws(
    () => resolvePriceZone(qh, parseConfig({ GAS_CITY: '西宁', GAS_AREA_INDEX: '9' })),
    (err) => err.code === 'invalid_area_index',
  );

  // 7. 贵州：泛指 贵阳 命中一/二价区 -> ambiguous_zone；指定区县 云岩 -> 0
  const gz = {
    data: {
      provinceCheck: { PROVINCE_ID: 52, PROVINCE_NAME: '贵州' },
      area: [
        { areaCheck: { PROVINCE_ID: 52, AREA_NAME: '一价区', AREA_DESC: '油价适用于贵阳市云岩、南明、观山湖区' } },
        { areaCheck: { PROVINCE_ID: 52, AREA_NAME: '二价区', AREA_DESC: '油价适用于安顺、黔南、贵阳市所属三县一市' } },
        { areaCheck: { PROVINCE_ID: 52, AREA_NAME: '三价区', AREA_DESC: '油价适用于遵义、铜仁、毕节' } },
      ],
    },
  };
  assert.throws(
    () => resolvePriceZone(gz, parseConfig({ GAS_CITY: '贵阳' })),
    (err) => err.code === 'ambiguous_zone',
  );
  assert.equal(resolvePriceZone(gz, parseConfig({ GAS_CITY: '贵阳市云岩区' })).areaIndex, 0);
  assert.equal(resolvePriceZone(gz, parseConfig({ GAS_CITY: '遵义' })).areaIndex, 2);

  // 8. 陕西：汽油/柴油分表合并
  const sx = {
    data: {
      provinceCheck: { PROVINCE_ID: 61, PROVINCE_NAME: '陕西' },
      area: [
        { areaCheck: { PROVINCE_ID: 61, AREA_NAME: '汽油价格：中北部地区', GAS_92: 'Y', GAS_95: 'Y' }, areaData: { GAS_92: 7.68, GAS_95: 8.11 } },
        { areaCheck: { PROVINCE_ID: 61, AREA_NAME: '汽油价格：陕南地区', GAS_92: 'Y', GAS_95: 'Y' }, areaData: { GAS_92: 7.76, GAS_95: 8.19 } },
        { areaCheck: { PROVINCE_ID: 61, AREA_NAME: '柴油价格：西安绕城内', CHAI_0: 'Y' }, areaData: { CHECHAI_0: 7.34 } },
        { areaCheck: { PROVINCE_ID: 61, AREA_NAME: '柴油价格：其他地区', CHAI_0: 'Y' }, areaData: { CHECHAI_0: 7.32 } },
      ],
    },
  };
  const xaZone = resolvePriceZone(sx, parseConfig({ GAS_CITY: '西安' }));
  assert.equal(xaZone.areaIndex, 0);
  assert.equal(xaZone.dieselAreaIndex, 2);
  const xaPayload = extractItems(sx, { data: {} }, '61', xaZone, TARGET_FUELS, 1);
  const xaMap = Object.fromEntries(xaPayload.items.map((it) => [it.rawKey, it.price]));
  assert.equal(xaMap.GAS_92, 7.68);
  assert.equal(xaMap.CHAI_0, 7.34);

  const hzZone = resolvePriceZone(sx, parseConfig({ GAS_CITY: '汉中' }));
  assert.equal(hzZone.areaIndex, 1);
  assert.equal(hzZone.dieselAreaIndex, 3);
  const hzPayload = extractItems(sx, { data: {} }, '61', hzZone, TARGET_FUELS, 1);
  const hzMap = Object.fromEntries(hzPayload.items.map((it) => [it.rawKey, it.price]));
  assert.equal(hzMap.GAS_92, 7.76);
  assert.equal(hzMap.CHAI_0, 7.32);

  // 9. PROVINCE_ID mismatch
  assert.throws(
    () => resolvePriceZone(sc.current, parseConfig({ GAS_CITY: '金华' })),
    (err) => err.code === 'province_mismatch',
  );
});

test('extractItems handles ethanol fuels (Henan E92/E95/AIPAOE98) and reverses history', () => {
  const henan = {
    data: {
      provinceCheck: { PROVINCE_ID: 41, PROVINCE_NAME: '河南', E92: 'Y', E95: 'Y', AIPAOE98: 'Y', CHAI_0: 'Y' },
      provinceData: { E92: 7.80, E92_STATUS: -0.22, E95: 8.33, E95_STATUS: -0.24, AIPAO_GAS_E98: 9.58, AIPAO_GAS_E98_STATUS: -0.24, CHECHAI_0: 7.44, CHECHAI_0_STATUS: -0.23 },
      area: [],
    },
  };
  const payload = extractItems(henan, { data: { provinceData: [] } }, '41', { unified: true, areaIndex: -1 }, TARGET_FUELS, 1);
  const byKey = Object.fromEntries(payload.items.map((it) => [it.rawKey, it]));
  assert.equal(byKey.E92.price, 7.80);
  assert.equal(byKey.E95.price, 8.33);
  assert.equal(byKey.AIPAOE98.price, 9.58);

  const sc = makeSampleSichuan();
  const scPayload = extractItems(sc.current, sc.history, '51', { unified: false, areaIndex: 0 }, TARGET_FUELS, 2);
  const sc92 = scPayload.items.find((it) => it.rawKey === 'GAS_92');
  assert.deepEqual(sc92.series, [8.11, 7.89]);
  assert.equal(sc92.offset, -0.44);
});

test('parsePredictionHtml, getNextAdjust, buildSparklineSvg and parseSetCookie work accurately', () => {
  const now2026 = Date.UTC(2026, 11, 20, 10, 0, 0);
  const up = parsePredictionHtml('下次油价调整时间：12月23日24时 目前预计上调油价180元/吨(0.14元/升-0.17元/升)', now2026);
  assert.equal(up.up, true);
  assert.equal(up.minV, 0.14);
  assert.equal(up.maxV, 0.17);
  assert.equal(parsePredictionHtml('油价下调0.08元/升', now2026).up, false);
  assert.equal(parsePredictionHtml('本轮预计油价搁浅，暂不调整。', now2026).flat, true);
  assert.equal(parsePredictionHtml('<html>无关页面</html>', now2026), null);

  const urgent = getNextAdjust(Date.UTC(2026, 11, 23, 4, 0, 0));
  assert.equal(urgent.isUrgent, true);
  assert.match(urgent.countdown, /^\(11h59m后\)$/);
  assert.equal(getNextAdjust(Date.UTC(2027, 0, 2, 4, 0, 0)).dateStr, '待更新');

  assert.equal(buildSparklineSvg([7.5]), null);
  const uri = buildSparklineSvg([7.5, 7.6, 7.85], { color: '#FF453A', width: 112, height: 28 });
  assert.ok(uri.startsWith('data:image/svg+xml;base64,'));
  assert.doesNotMatch(Buffer.from(uri.split(',')[1], 'base64').toString('utf8'), /<pattern|<mask/i);

  assert.equal(
    parseSetCookie({ getAll: () => ['JSESSIONID=test1; Path=/; HttpOnly', 'prov=33; Max-Age=3600'] }),
    'JSESSIONID=test1; prov=33',
  );
});

test('loadGasPrice enforces Jinhua->Zhejiang, conflict blocking, zone errors and strict cache isolation', async () => {
  const zj = makeUnifiedZhejiang();
  const sc = makeSampleSichuan();
  const storage = createMemoryStorage();
  const t0 = Date.UTC(2026, 11, 29, 20, 22, 0);

  // 1. Seed legacy v1 cache for Sichuan — must be ignored by v2
  await storage.setJSON('gas_price.cache', {
    v: 1,
    m: {
      '51:成都': { regionKey: '51:成都', provinceCode: '51', fuels: { p92: { price: 7.89 } }, fetchedAt: t0 },
      '33:金华': { regionKey: '33:金华', provinceCode: '51', fuels: { p92: { price: 7.89 } }, fetchedAt: t0 },
    },
  });

  // 2. Only GAS_CITY=金华 -> requests provinceId "33", returns Zhejiang unified prices
  const zjMock = makeHttpMock({ ...zj, predictionHtml: '预计上调油价90元/吨(0.07元/升-0.08元/升)' });
  const jhCfg = parseConfig({ GAS_CITY: '金华', GAS_SYNC_CODE: 'demo_code' });
  const jhLive = await loadGasPrice({ http: zjMock.http, storage, env: { GAS_CITY: '金华', GAS_SYNC_CODE: 'demo_code' } }, jhCfg, t0);
  assert.equal(jhLive.status, 'live');
  assert.equal(jhLive.data.provinceCode, '33');
  assert.equal(jhLive.data.provinceName, '浙江');
  assert.equal(jhLive.data.zoneName, '全省统一价');
  assert.equal(jhLive.data.fuels.p92.price, 7.77);
  assert.equal(jhLive.data.fuels.p95.price, 8.26);
  assert.equal(jhLive.data.fuels.p98.price, 10.26);
  assert.equal(jhLive.data.fuels.diesel.price, 7.44);
  const swCall = zjMock.calls.find((c) => c.url.endsWith('/data/switchProvince'));
  assert.equal(swCall.opts.body, JSON.stringify({ provinceId: '33' }));

  // 3. Conflict GAS_PROVINCE=51 + GAS_CITY=金华 -> 0 HTTP calls, never returns cached data
  const conflictMock = makeHttpMock({ ...sc });
  const conflictCfg = parseConfig({ GAS_PROVINCE: '51', GAS_CITY: '金华' });
  const conflictRes = await loadGasPrice({ http: conflictMock.http, storage, env: {} }, conflictCfg, t0);
  assert.equal(conflictRes.status, 'error');
  assert.equal(conflictRes.errorCode, 'province_city_conflict');
  assert.equal(conflictRes.data, null);
  assert.equal(conflictMock.calls.length, 0);

  // 4. Cross-region cache isolation: Sichuan fails on network outage even though Zhejiang cache exists
  const outageMock = makeHttpMock({ failSinopec: true });
  const scCfg = parseConfig({ GAS_PROVINCE: '51', GAS_CITY: '成都' });
  const scOutage = await loadGasPrice({ http: outageMock.http, storage, env: {} }, scCfg, t0 + 1000);
  assert.equal(scOutage.status, 'error');
  assert.equal(scOutage.data, null);

  // 5. Same-region stale fallback still works for transient outage
  const jhStale = await loadGasPrice({ http: outageMock.http, storage, env: {} }, jhCfg, t0 + 10 * 60 * 60 * 1000);
  assert.equal(jhStale.status, 'cache_stale');
  assert.equal(jhStale.data.fuels.p92.price, 7.77);

  // 6. Non-transient province mismatch NEVER falls back to cached Zhejiang data
  const mismatchMock = makeHttpMock({ ...sc }); // returns provinceId 51 when 33 requested
  const mismatchRes = await loadGasPrice({ http: mismatchMock.http, storage, env: {} }, jhCfg, t0 + 10 * 60 * 60 * 1000);
  assert.equal(mismatchRes.status, 'error');
  assert.equal(mismatchRes.errorCode, 'province_mismatch');
  assert.equal(mismatchRes.data, null);
});

test('renderWidget satisfies all 7 families for live, stale, conflict and unmatched errors', () => {
  const sampleData = {
    regionKey: '33:金华',
    provinceCode: '33',
    provinceName: '浙江',
    areaName: '',
    zoneName: '全省统一价',
    unified: true,
    regionLabel: '金华',
    fuels: {
      p92: { price: 7.77, offset: -0.22, series: [7.99, 7.77] },
      p95: { price: 8.26, offset: -0.23, series: [8.49, 8.26] },
      p98: { price: 10.26, offset: -0.23, series: [10.49, 10.26] },
      diesel: { price: 7.44, offset: -0.23, series: [7.67, 7.44] },
    },
    prediction: null,
    adjustDateInfo: null,
    fetchedAt: Date.UTC(2026, 11, 29, 20, 22, 0),
  };

  const families = [
    'systemSmall',
    'systemMedium',
    'systemLarge',
    'systemExtraLarge',
    'accessoryInline',
    'accessoryCircular',
    'accessoryRectangular',
  ];

  const states = [
    { status: 'live', stale: false, error: null, data: sampleData, refreshAfterMs: Date.UTC(2026, 11, 30, 2, 22, 0), syncConfigured: true, syncStatus: 'synced' },
    { status: 'cache_stale', stale: true, error: 'timeout', data: sampleData, refreshAfterMs: Date.UTC(2026, 11, 29, 20, 37, 0), syncConfigured: false, syncStatus: 'disabled' },
    { status: 'error', errorCode: 'province_city_conflict', stale: false, error: '省市冲突：「金华」属于浙江，与 GAS_PROVINCE（四川）不一致', data: null, refreshAfterMs: Date.UTC(2026, 11, 29, 20, 37, 0), syncConfigured: false, syncStatus: 'disabled' },
    { status: 'error', errorCode: 'unmatched_zone', stale: false, error: '未匹配到当地油价：青海多价区中无法确认「西宁」所属价区', data: null, refreshAfterMs: Date.UTC(2026, 11, 29, 20, 37, 0), syncConfigured: false, syncStatus: 'disabled' },
  ];

  for (const family of families) {
    for (const state of states) {
      const tree = renderWidget(state, family, parseConfig({ GAS_CITY: '金华' }), Date.UTC(2026, 11, 29, 20, 22, 0));
      assert.equal(tree.type, 'widget', `${family} ${state.status}`);
      assert.ok(tree.refreshAfter);

      const nodes = collectNodes(tree);
      for (const n of nodes) {
        assert.equal(n.flex, undefined);
        assert.equal(n.justifyContent, undefined);
        if (n.type === 'stack') {
          assert.ok(n.direction === 'row' || n.direction === 'column');
          assert.notEqual(n.alignItems, 'baseline');
        }
        if (n.type === 'image') {
          assert.equal(n.resizable, undefined);
          assert.notEqual(n.resizeMode, 'fill');
          assert.ok(Number.isFinite(n.width) && Number.isFinite(n.height));
        }
      }

      if (family.startsWith('accessory')) {
        assert.equal(tree.backgroundColor, undefined);
        assert.equal(tree.backgroundGradient, undefined);
        for (const n of nodes) {
          assert.equal(n.backgroundColor, undefined);
          assert.equal(n.borderRadius, undefined);
          assert.equal(n.borderWidth, undefined);
        }
      }
    }
  }
});
