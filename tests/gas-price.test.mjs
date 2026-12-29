import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  normalizeProvince,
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

function makeSampleSinopec(overrides = {}) {
  const current = overrides.current || {
    data: {
      area: [
        {
          areaCheck: {
            AREA_NAME: '成都市',
            PROVINCE_NAME: '四川',
            GAS_92: 'Y',
            GAS_95: 'Y',
            GAS_98: 'N',
            AIPAO98: 'Y',
            CHAI_0: 'Y',
          },
          areaData: {
            GAS_92: '7.85',
            GAS_92_STATUS: '0.12',
            GAS_95: '8.39',
            GAS_95_STATUS: '0.13',
            AIPAO_GAS_98: '9.12',
            AIPAO_GAS_98_STATUS: '0.15',
            CHECHAI_0: '7.46',
            CHECHAI_0_STATUS: '0.11',
          },
        },
        {
          areaCheck: {
            AREA_NAME: '绵阳市',
            PROVINCE_NAME: '四川',
            GAS_92: 'Y',
            GAS_95: 'Y',
            GAS_98: 'Y',
            CHAI_0: 'Y',
          },
          areaData: {
            GAS_92: '7.80',
            GAS_92_STATUS: '-0.08',
            GAS_95: '8.34',
            GAS_95_STATUS: '-0.09',
            GAS_98: '9.05',
            GAS_98_STATUS: '-0.10',
            CHECHAI_0: '7.41',
            CHECHAI_0_STATUS: '-0.07',
          },
        },
      ],
    },
  };
  // Newest first (matches real Sinopec initOilPrice response)
  const history = overrides.history || {
    data: {
      area: [
        {
          areaData: [
            { GAS_92: '7.85', GAS_95: '8.39', AIPAO_GAS_98: '9.12', CHECHAI_0: '7.46' },
            { GAS_92: '7.73', GAS_95: '8.26', AIPAO_GAS_98: '8.97', CHECHAI_0: '7.35' },
            { GAS_92: '7.61', GAS_95: '8.15', AIPAO_GAS_98: '8.85', CHECHAI_0: '7.22' },
          ],
        },
        {
          areaData: [
            { GAS_92: '7.80', GAS_95: '8.34', GAS_98: '9.05', CHECHAI_0: '7.41' },
            { GAS_92: '7.88', GAS_95: '8.43', GAS_98: '9.15', CHECHAI_0: '7.48' },
          ],
        },
      ],
    },
  };
  return { current, history };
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
          return makeResp(200, current, { 'set-cookie': ['JSESSIONID=abc123; Path=/; HttpOnly', 'prov=51; Path=/'] });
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

test('YAML is zero-MITM, zero-schedule and README URL is versionless', () => {
  const yaml = fs.readFileSync(path.join(ROOT, 'modules/gas-price/gas-price.yaml'), 'utf8');
  const readme = fs.readFileSync(path.join(ROOT, 'modules/gas-price/README.md'), 'utf8');

  assert.doesNotMatch(yaml, /^mitm:/m);
  assert.doesNotMatch(yaml, /-\s+schedule:/m);
  assert.match(yaml, /script_url:.*gas-price\.js\?v=\d{8}-\d+/);
  assert.match(yaml, /script_name:\s*gas-price/);

  assert.match(
    readme,
    /https:\/\/raw\.githubusercontent\.com\/Yaniuan\/egern-modules\/main\/modules\/gas-price\/gas-price\.yaml(?![\?])/,
  );
  assert.doesNotMatch(readme, /\.yaml\?v=/);
});

test('normalizeProvince and parseConfig handle codes, names and bounds', () => {
  assert.equal(normalizeProvince(''), '51');
  assert.equal(normalizeProvince('11'), '11');
  assert.equal(normalizeProvince('四川省'), '51');
  assert.equal(normalizeProvince('北京市'), '11');
  assert.equal(normalizeProvince('陕西'), '61');
  assert.equal(normalizeProvince('广西壮族自治区'), '45');

  const defaults = parseConfig({});
  assert.equal(defaults.provinceCode, '51');
  assert.equal(defaults.cityName, '成都');
  assert.equal(defaults.areaIndex, null);
  assert.equal(defaults.offsetScale, 1);
  assert.equal(defaults.refreshMinutes, 360);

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

test('resolveAreaIndex and extractItems match city, AIPAO98 fallback and reverse series', () => {
  const { current, history } = makeSampleSinopec();
  assert.equal(resolveAreaIndex(current, '成都', null), 0);
  assert.equal(resolveAreaIndex(current, '绵阳', null), 1);
  assert.equal(resolveAreaIndex(current, '成都', 1), 1);

  const payload = extractItems(current, history, '51', 0, TARGET_FUELS, 1);
  assert.equal(payload.provinceName, '四川');
  assert.equal(payload.areaName, '成都市');

  const byKey = Object.fromEntries(payload.items.map((it) => [it.rawKey, it]));
  assert.equal(byKey.GAS_92.price, 7.85);
  assert.equal(byKey.GAS_92.offset, 0.12);
  assert.deepEqual(byKey.GAS_92.series, [7.61, 7.73, 7.85]); // chronological
  assert.equal(byKey.AIPAO98.price, 9.12);
  assert.equal(byKey.CHAI_0.price, 7.46);

  const scaled = extractItems(current, history, '51', 1, TARGET_FUELS, 2);
  const byKeyScaled = Object.fromEntries(scaled.items.map((it) => [it.rawKey, it]));
  assert.equal(byKeyScaled.GAS_92.offset, -0.16);
  assert.equal(byKeyScaled.GAS_98.price, 9.05);
});

test('parsePredictionHtml handles up range, down single, flat, dateOnly and unrecognized', () => {
  const now2026 = Date.UTC(2026, 11, 20, 10, 0, 0);
  const up = parsePredictionHtml('下次油价调整时间：12月23日24时 目前预计上调油价180元/吨(0.14元/升-0.17元/升)', now2026);
  assert.equal(up.up, true);
  assert.equal(up.minV, 0.14);
  assert.equal(up.maxV, 0.17);
  assert.equal(up.adjustDate.month, 12);
  assert.equal(up.adjustDate.day, 23);

  const down = parsePredictionHtml('油价下调0.08元/升', now2026);
  assert.equal(down.up, false);
  assert.equal(down.minV, 0.08);
  assert.equal(down.maxV, 0.08);

  const flat = parsePredictionHtml('本轮预计油价搁浅，暂不调整。', now2026);
  assert.equal(flat.flat, true);

  const dateOnly = parsePredictionHtml('下次油价调整时间：1月6日24时，详情待更新', Date.UTC(2026, 11, 28, 10, 0, 0));
  assert.equal(dateOnly.dateOnly, true);
  assert.equal(dateOnly.adjustDate.month, 1);
  assert.equal(dateOnly.adjustDate.day, 6);

  assert.equal(parsePredictionHtml('<html>无关页面</html>', now2026), null);
});

test('getNextAdjust supports 2026 calendar, urgent <72h, sub-day and 2027 fallback', () => {
  // 2026-12-23 12:00 UTC+8 -> ~12h before 23:59:59 UTC+8
  const urgentNow = Date.UTC(2026, 11, 23, 4, 0, 0);
  const urgent = getNextAdjust(urgentNow);
  assert.equal(urgent.hasDate, true);
  assert.equal(urgent.isUrgent, true);
  assert.equal(urgent.dateStr, '12.23 24:00');
  assert.match(urgent.countdown, /^\(11h59m后\)$/);

  // 2027-01-02 without HTML date -> 待更新 (no fabricated 2027 dates)
  const y2027 = Date.UTC(2027, 0, 2, 4, 0, 0);
  const none = getNextAdjust(y2027);
  assert.equal(none.hasDate, false);
  assert.equal(none.dateStr, '待更新');

  // 2027-01-02 with parsed HTML date -> uses real date
  const parsed = { targetMs: Date.UTC(2027, 0, 6, 15, 59, 59) };
  const fromHtml = getNextAdjust(y2027, parsed);
  assert.equal(fromHtml.hasDate, true);
  assert.equal(fromHtml.dateStr, '01.06 24:00');
  assert.equal(fromHtml.source, 'qiyoujiage');
});

test('buildSparklineSvg emits clean base64 SVG without pattern or mask', () => {
  assert.equal(buildSparklineSvg([7.5]), null);
  const uri = buildSparklineSvg([7.5, 7.6, 7.85], { color: '#FF453A', width: 112, height: 28 });
  assert.ok(uri.startsWith('data:image/svg+xml;base64,'));
  const svg = Buffer.from(uri.split(',')[1], 'base64').toString('utf8');
  assert.doesNotMatch(svg, /<pattern|<mask/i);
  assert.match(svg, /<polyline/);
});

test('parseSetCookie extracts cookie pairs cleanly', () => {
  const cookie = parseSetCookie({
    getAll: () => ['JSESSIONID=test1; Path=/; HttpOnly', 'prov=51; Max-Age=3600'],
  });
  assert.equal(cookie, 'JSESSIONID=test1; prov=51');
});

test('loadGasPrice handles 3-step fetch, TTL cache, stale fallback, cold error and Davflare', async () => {
  const sample = makeSampleSinopec();
  const storage = createMemoryStorage();
  const mock = makeHttpMock({
    ...sample,
    predictionHtml: '预计上调油价200元/吨(0.15元/升-0.18元/升)',
  });
  const ctx = {
    http: mock.http,
    storage,
    env: { GAS_SYNC_CODE: 'demo_code', GAS_POLICY: 'Direct' },
  };
  const cfg = parseConfig(ctx.env);
  const t0 = Date.UTC(2026, 11, 22, 4, 0, 0); // urgent (< 72h to 12.23)

  // 1. Live fetch with Cookie propagation + prediction + Davflare push
  const live = await loadGasPrice(ctx, cfg, t0);
  assert.equal(live.status, 'live');
  assert.equal(live.stale, false);
  assert.equal(live.syncStatus, 'synced');
  assert.equal(live.data.fuels.p92.price, 7.85);
  assert.equal(live.data.prediction.up, true);

  const postSwitch = mock.calls.find((c) => c.url.endsWith('/data/switchProvince'));
  assert.ok(postSwitch);
  assert.equal(postSwitch.opts.headers.Cookie, 'JSESSIONID=test1; prov=51'.replace('test1', 'abc123'));
  assert.equal(postSwitch.opts.body, JSON.stringify({ provinceId: '51' }));
  assert.equal(postSwitch.opts.policy, 'Direct');

  const davPush = mock.calls.find((c) => c.url.includes('/api/egern/sync'));
  assert.ok(davPush);
  const davBody = JSON.parse(davPush.opts.body);
  assert.equal(davBody.meta.hasAuth, false);
  assert.equal(davBody.meta.cookieCount, 0);

  // 2. Fresh TTL cache hit makes 0 HTTP requests
  const callCountAfterLive = mock.calls.length;
  const cached = await loadGasPrice(ctx, cfg, t0 + 60 * 60 * 1000);
  assert.equal(cached.status, 'cache_fresh');
  assert.equal(mock.calls.length, callCountAfterLive);

  // 3. Stale fallback after TTL expiry when Sinopec fails
  const failMock = makeHttpMock({ failSinopec: true, davflareStatus: 401 });
  const stale = await loadGasPrice({ http: failMock.http, storage, env: ctx.env }, cfg, t0 + 10 * 60 * 60 * 1000);
  assert.equal(stale.status, 'cache_stale');
  assert.equal(stale.stale, true);
  assert.equal(stale.data.fuels.p92.price, 7.85);

  // 4. Davflare 401 sets unauthorized without failing live fetch
  const unauthMock = makeHttpMock({ ...sample, davflareStatus: 401 });
  const unauthStorage = createMemoryStorage();
  const unauth = await loadGasPrice(
    { http: unauthMock.http, storage: unauthStorage, env: { GAS_SYNC_CODE: 'bad' } },
    parseConfig({}),
    t0,
  );
  assert.equal(unauth.status, 'live');
  assert.equal(unauth.syncStatus, 'unauthorized');

  // 5. Cold start error when no cache exists
  const coldStorage = createMemoryStorage();
  const coldErr = await loadGasPrice({ http: failMock.http, storage: coldStorage, env: {} }, parseConfig({}), t0);
  assert.equal(coldErr.status, 'error');
  assert.equal(coldErr.data, null);
  assert.match(coldErr.error, /sinopec network failure/);
});

test('GAS_CITY takes priority over generic Sinopec zone names like 一价区', async () => {
  // Province changed to 浙江 with empty GAS_CITY -> must NOT fall back to 成都
  const zjNoCity = parseConfig({ GAS_PROVINCE: '浙江' });
  assert.equal(zjNoCity.provinceCode, '33');
  assert.equal(zjNoCity.cityName, '');

  const zoneCurrent = {
    data: {
      area: [
        {
          areaCheck: {
            AREA_NAME: '一价区',
            PROVINCE_NAME: '浙江',
            GAS_92: 'Y',
            GAS_95: 'Y',
            GAS_98: 'Y',
            CHAI_0: 'Y',
          },
          areaData: {
            GAS_92: '7.89',
            GAS_92_STATUS: '-0.22',
            GAS_95: '8.43',
            GAS_95_STATUS: '-0.24',
            GAS_98: '9.63',
            GAS_98_STATUS: '-0.26',
            CHECHAI_0: '7.50',
            CHECHAI_0_STATUS: '-0.23',
          },
        },
      ],
    },
  };
  const zoneHistory = { data: { area: [{ areaData: [] }] } };
  const mock = makeHttpMock({ current: zoneCurrent, history: zoneHistory });
  const storage = createMemoryStorage();
  const cfg = parseConfig({ GAS_PROVINCE: '浙江', GAS_CITY: '金华' });
  const t0 = Date.UTC(2026, 11, 29, 20, 22, 0);

  const live = await loadGasPrice({ http: mock.http, storage, env: { GAS_PROVINCE: '浙江', GAS_CITY: '金华' } }, cfg, t0);
  assert.equal(live.data.regionLabel, '金华');

  const medTree = renderWidget(live, 'systemMedium', cfg, t0);
  const medTexts = collectNodes(medTree).filter((n) => n.type === 'text').map((n) => n.text);
  assert.ok(medTexts.includes('金华油价'), `expected 金华油价, got ${medTexts.join(' | ')}`);

  // Older cached snapshot with regionLabel: '一价区' must still show 金华油价
  const oldCacheState = {
    ...live,
    data: { ...live.data, regionLabel: '一价区' },
  };
  const oldCacheMed = renderWidget(oldCacheState, 'systemMedium', cfg, t0);
  const oldCacheTexts = collectNodes(oldCacheMed).filter((n) => n.type === 'text').map((n) => n.text);
  assert.ok(oldCacheTexts.includes('金华油价'));

  const oldCacheInline = renderWidget(oldCacheState, 'accessoryInline', cfg, t0);
  const inlineText = collectNodes(oldCacheInline).filter((n) => n.type === 'text').map((n) => n.text).join('');
  assert.ok(inlineText.startsWith('金华 '));

  // Empty GAS_CITY with 浙江 renders 浙江油价 (not 成都油价)
  const noCityTree = renderWidget(oldCacheState, 'systemMedium', zjNoCity, t0);
  const noCityTexts = collectNodes(noCityTree).filter((n) => n.type === 'text').map((n) => n.text);
  assert.ok(noCityTexts.includes('浙江油价'));
});

test('renderWidget satisfies all 7 families and egern-widget-kit constraints', () => {
  const sampleData = {
    regionKey: '51:成都',
    provinceCode: '51',
    provinceName: '四川',
    areaName: '成都市',
    regionLabel: '成都市',
    fuels: {
      p92: { price: 7.85, offset: 0.12, series: [7.61, 7.73, 7.85] },
      p95: { price: 8.39, offset: 0.13, series: [8.15, 8.26, 8.39] },
      p98: { price: 9.12, offset: -0.05, series: [9.17, 9.15, 9.12] },
      diesel: { price: 7.46, offset: 0, series: [7.22, 7.35, 7.46] },
    },
    prediction: { up: true, minV: 0.14, maxV: 0.17 },
    adjustDateInfo: null,
    fetchedAt: Date.UTC(2026, 11, 22, 4, 0, 0),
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
    { status: 'live', stale: false, error: null, data: sampleData, refreshAfterMs: Date.UTC(2026, 11, 22, 10, 0, 0), syncConfigured: true, syncStatus: 'synced' },
    { status: 'cache_stale', stale: true, error: 'timeout', data: sampleData, refreshAfterMs: Date.UTC(2026, 11, 22, 4, 15, 0), syncConfigured: false, syncStatus: 'disabled' },
    { status: 'error', stale: false, error: 'HTTP 502', data: null, refreshAfterMs: Date.UTC(2026, 11, 22, 4, 15, 0), syncConfigured: false, syncStatus: 'disabled' },
  ];

  for (const family of families) {
    for (const state of states) {
      const tree = renderWidget(state, family, parseConfig({}), Date.UTC(2026, 11, 22, 4, 0, 0));
      assert.equal(tree.type, 'widget', `${family} ${state.status}`);
      assert.ok(tree.refreshAfter, `${family} should include refreshAfter`);

      const nodes = collectNodes(tree);
      for (const n of nodes) {
        assert.equal(n.flex, undefined, `${family}: flex is forbidden`);
        assert.equal(n.justifyContent, undefined, `${family}: justifyContent is forbidden`);
        if (n.type === 'stack') {
          assert.ok(n.direction === 'row' || n.direction === 'column', `${family}: stack missing direction`);
          assert.notEqual(n.alignItems, 'baseline', `${family}: baseline alignItems is forbidden`);
        }
        if (n.type === 'image') {
          assert.equal(n.resizable, undefined, `${family}: resizable is forbidden`);
          assert.notEqual(n.resizeMode, 'fill', `${family}: fill resizeMode is forbidden`);
          assert.ok(Number.isFinite(n.width) && Number.isFinite(n.height), `${family}: image needs width/height`);
        }
      }

      if (family.startsWith('accessory')) {
        assert.equal(tree.backgroundColor, undefined, `${family}: lock-screen forbids backgroundColor`);
        assert.equal(tree.backgroundGradient, undefined, `${family}: lock-screen forbids backgroundGradient`);
        for (const n of nodes) {
          assert.equal(n.backgroundColor, undefined, `${family}: lock-screen child forbids backgroundColor`);
          assert.equal(n.borderRadius, undefined, `${family}: lock-screen child forbids borderRadius`);
          assert.equal(n.borderWidth, undefined, `${family}: lock-screen child forbids borderWidth`);
        }
      } else {
        assert.equal(tree.borderRadius, undefined, `${family}: root borderRadius is ignored`);
        assert.equal(tree.borderWidth, undefined, `${family}: root borderWidth is ignored`);
      }
    }
  }
});
