import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  parseConfig,
  parseSubscriptionHeader,
  buildUrlVariants,
  formatBytes,
  formatExpireDate,
  calcDaysUntilReset,
  sanitizeError,
  hashUrl,
  buildHourlyBarsSvg,
  buildProgressBarSvg,
  loadAccountTraffic,
  renderWidget,
} from '../modules/sub-traffic/sub-traffic.js';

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

function collectNodes(node, list = []) {
  if (!node || typeof node !== 'object') return list;
  list.push(node);
  if (Array.isArray(node.children)) {
    for (const child of node.children) collectNodes(child, list);
  }
  return list;
}

function makeResp(status, headerVal = '') {
  return {
    status,
    headers: {
      get: (name) => (String(name).toLowerCase() === 'subscription-userinfo' ? headerVal : null),
    },
    async text() { return ''; },
    async json() { return {}; },
  };
}

test('YAML is zero-MITM, zero-schedule, no real URLs and README URL is versionless', () => {
  const yaml = fs.readFileSync(path.join(ROOT, 'modules/sub-traffic/sub-traffic.yaml'), 'utf8');
  const readme = fs.readFileSync(path.join(ROOT, 'modules/sub-traffic/README.md'), 'utf8');

  assert.doesNotMatch(yaml, /^mitm:/m);
  assert.doesNotMatch(yaml, /-\s+schedule:/m);
  assert.match(yaml, /script_url:.*sub-traffic\.js\?v=\d{8}-\d+/);
  assert.match(yaml, /script_name:\s*sub-traffic/);
  assert.match(yaml, /SUB_URL_1:/);
  assert.match(yaml, /SUB_URL_2:/);
  assert.match(yaml, /SUB_URL_3:/);

  assert.match(
    readme,
    /https:\/\/raw\.githubusercontent\.com\/Yaniuan\/egern-modules\/main\/modules\/sub-traffic\/sub-traffic\.yaml(?![\?])/,
  );
  assert.doesNotMatch(readme, /\.yaml\?v=/);
});

test('parseConfig supports SUB_* variables, upstream aliases, SUB_SHOW and validation', () => {
  const cfg = parseConfig({
    SUB_URL_1: 'https://example.com/sub1?token=demo1',
    SUB_NAME_1: '主力',
    SUB_PROTOCOL_1: 'Clash',
    SUB_RESET_1: '15',
    SUB_ACCENT_1: '#0f8',
    url2: 'https://example.org/sub2?token=demo2',
    NAME2: '备用',
    SUB_URL_3: 'ftp://invalid.example/sub3',
    SUB_RESET_2: '99',
    SUB_SHOW: '2,1',
    SUB_REFRESH_MINUTES: '2',
    SUB_WIDGET_TITLE: '我的订阅',
    SUB_POLICY: 'Proxy',
  });

  assert.equal(cfg.accounts.length, 2);
  assert.equal(cfg.accounts[0].slot, 2);
  assert.equal(cfg.accounts[0].name, '备用');
  assert.equal(cfg.accounts[0].resetDay, null);
  assert.equal(cfg.accounts[1].slot, 1);
  assert.equal(cfg.accounts[1].name, '主力');
  assert.equal(cfg.accounts[1].protocol, 'Clash');
  assert.equal(cfg.accounts[1].resetDay, 15);
  assert.equal(cfg.accounts[1].accent, '#00FF88');
  assert.equal(cfg.refreshMinutes, 5);
  assert.equal(cfg.widgetTitle, '我的订阅');
  assert.equal(cfg.policy, 'Proxy');

  const badUrlCfg = parseConfig({ SUB_URL_1: 'not-a-url' });
  assert.equal(badUrlCfg.accounts[0].invalidUrl, true);
  assert.equal(badUrlCfg.accounts[0].url, '');
});

test('parseSubscriptionHeader, formatters and sanitizeError handle edge cases', () => {
  const parsed = parseSubscriptionHeader('upload=1073741824; download=2147483648; total=107374182400; expire=1798761600');
  assert.equal(parsed.upload, 1073741824);
  assert.equal(parsed.download, 2147483648);
  assert.equal(parsed.total, 107374182400);
  assert.equal(parsed.expire, 1798761600);

  // Scientific notation & missing expire
  const sci = parseSubscriptionHeader('upload=1e6; download=2e6; total=1e9');
  assert.equal(sci.upload, 1e6);
  assert.equal(sci.download, 2e6);
  assert.equal(sci.total, 1e9);
  assert.equal(sci.expire, 0);

  // Invalid / zero / negative total rejected
  assert.equal(parseSubscriptionHeader('upload=10; download=20; total=0'), null);
  assert.equal(parseSubscriptionHeader('upload=10; download=20; total=-100'), null);
  assert.equal(parseSubscriptionHeader('garbage'), null);
  assert.equal(parseSubscriptionHeader(''), null);

  // Negative upload/download clamped to 0
  const neg = parseSubscriptionHeader('upload=-5; download=1024; total=2048');
  assert.equal(neg.upload, 0);
  assert.equal(neg.download, 1024);

  assert.equal(formatBytes(0), '0B');
  assert.equal(formatBytes(512), '512B');
  assert.equal(formatBytes(1073741824), '1.00GB');
  assert.equal(formatBytes(10737418240), '10.0GB');
  assert.equal(formatBytes(107374182400), '100GB');
  assert.equal(formatExpireDate(0), '长期有效');
  assert.match(formatExpireDate(1798761600), /^2027\.01\.01$/);

  const now = Date.UTC(2026, 11, 10, 4, 0, 0); // 2026-12-10 12:00 UTC+8
  assert.equal(calcDaysUntilReset(15, now), 5);
  assert.equal(calcDaysUntilReset(10, now), 0);
  assert.equal(calcDaysUntilReset(5, now), 26); // Jan 5, 2027

  const leaked = sanitizeError(new Error('Failed GET https://secret.example.com/sub?token=abc123&key=xyz'));
  assert.doesNotMatch(leaked, /secret\.example\.com/);
  assert.doesNotMatch(leaked, /abc123/);
  assert.doesNotMatch(leaked, /xyz/);
  assert.match(leaked, /\[URL\]/);

  const variants = buildUrlVariants('https://example.com/sub?a=1');
  assert.equal(variants.length, 4);
  assert.ok(variants.includes('https://example.com/sub?a=1&flag=clash'));
});

test('loadAccountTraffic handles HEAD->GET fallback, delta/reset history, cache fallback, URL isolation and 401', async () => {
  const storage = createMemoryStorage();
  const cfg = parseConfig({ SUB_URL_1: 'https://example.com/subA?token=secretA', SUB_NAME_1: '主力', SUB_RESET_1: '15' });
  const account = cfg.accounts[0];
  const t0 = Date.UTC(2026, 11, 30, 2, 0, 0); // 10:00 UTC+8
  const GB = 1024 ** 3;

  // 1. HEAD misses header, GET with flag=clash succeeds
  const calls = [];
  const ctx1 = {
    storage,
    http: {
      async head(url) {
        calls.push(['HEAD', url]);
        return makeResp(200, '');
      },
      async get(url) {
        calls.push(['GET', url]);
        if (url.includes('flag=clash')) {
          return makeResp(200, `upload=${1 * GB}; download=${9 * GB}; total=${100 * GB}; expire=1830297600`);
        }
        return makeResp(200, '');
      },
    },
  };
  const r1 = await loadAccountTraffic(ctx1, account, { nowMs: t0 });
  assert.equal(r1.ok, true);
  assert.equal(r1.used, 10 * GB);
  assert.equal(r1.remain, 90 * GB);
  assert.equal(r1.todayUsed, 0);
  assert.ok(calls.some(([m]) => m === 'HEAD'));
  assert.ok(calls.some(([m]) => m === 'GET'));

  // Raw URL must NEVER be persisted in storage
  const rawStored = JSON.stringify(await storage.getJSON('sub_traffic.state'));
  assert.doesNotMatch(rawStored, /secretA/);
  assert.doesNotMatch(rawStored, /example\.com/);
  assert.ok(rawStored.includes(hashUrl(account.url)));

  // 2. Second fetch 1 hour later records +2GB todayUsed and hourly delta
  const ctx2 = {
    storage,
    http: {
      async head() {
        return makeResp(200, `upload=${1 * GB}; download=${11 * GB}; total=${100 * GB}; expire=1830297600`);
      },
    },
  };
  const r2 = await loadAccountTraffic(ctx2, account, { nowMs: t0 + 3600 * 1000 });
  assert.equal(r2.used, 12 * GB);
  assert.equal(r2.todayUsed, 2 * GB);
  assert.equal(r2.hourlyUsage[23], 2 * GB);

  // 3. Transient network error falls back to same-urlHash cache
  const errCtx = {
    storage,
    http: {
      async head() { throw new Error('timeout https://example.com/subA?token=secretA'); },
      async get() { throw new Error('timeout https://example.com/subA?token=secretA'); },
    },
  };
  const rStale = await loadAccountTraffic(errCtx, account, { nowMs: t0 + 4000 * 1000 });
  assert.equal(rStale.ok, true);
  assert.equal(rStale.cached, true);
  assert.equal(rStale.used, 12 * GB);
  assert.doesNotMatch(rStale.error, /secretA/);

  // 4. Changing slot 1 URL isolates cache (must NOT return old subscription A's 12GB)
  const newAccount = parseConfig({ SUB_URL_1: 'https://example.com/subB?token=secretB', SUB_NAME_1: '新订阅' }).accounts[0];
  const rNewFail = await loadAccountTraffic(errCtx, newAccount, { nowMs: t0 + 4000 * 1000 });
  assert.equal(rNewFail.ok, false);
  assert.equal(rNewFail.cached, false);
  assert.equal(rNewFail.used, 0);

  // 5. Explicit HTTP 401 marks sub_invalid (does NOT mask invalid sub with cache)
  const unauthCtx = {
    storage,
    http: {
      async head() { return makeResp(401, ''); },
      async get() { return makeResp(401, ''); },
    },
  };
  const rUnauth = await loadAccountTraffic(unauthCtx, account, { nowMs: t0 + 5000 * 1000 });
  assert.equal(rUnauth.ok, false);
  assert.equal(rUnauth.cached, false);
  assert.equal(rUnauth.errorCode, 'sub_invalid');
  assert.match(rUnauth.error, /401/);

  // 6. Traffic counter drop resets baseline cleanly (monthly reset)
  const resetCtx = {
    storage,
    http: {
      async head() {
        return makeResp(200, `upload=0; download=${1 * GB}; total=${100 * GB}; expire=1830297600`);
      },
    },
  };
  const rReset = await loadAccountTraffic(resetCtx, account, { nowMs: t0 + 7200 * 1000 });
  assert.equal(rReset.used, 1 * GB);
  assert.equal(rReset.todayUsed, 0);
});

test('SVG helpers emit clean base64 SVG without pattern or mask', () => {
  const bars = buildHourlyBarsSvg([0, 10, 50, 20], '#46D66B', 304, 14);
  assert.ok(bars.startsWith('data:image/svg+xml;base64,'));
  assert.doesNotMatch(Buffer.from(bars.split(',')[1], 'base64').toString('utf8'), /<pattern|<mask/i);

  const prog = buildProgressBarSvg(0.65, '#7A84E8', 304, 5);
  assert.ok(prog.startsWith('data:image/svg+xml;base64,'));
  assert.doesNotMatch(Buffer.from(prog.split(',')[1], 'base64').toString('utf8'), /<pattern|<mask/i);
});

test('renderWidget satisfies all 7 families across live, cached, error and empty states', () => {
  const GB = 1024 ** 3;
  const cfg = parseConfig({ SUB_URL_1: 'https://example.com/sub1' });
  const sampleResults = [
    {
      slot: 1, name: '主力订阅', protocol: 'Clash', resetDay: 15, resetInDays: 5,
      accent: '#46D66B', symbol: 'sf-symbol:server.rack',
      upload: 2 * GB, download: 18 * GB, used: 20 * GB, total: 100 * GB, remain: 80 * GB,
      todayUsed: 1.5 * GB, hourlyUsage: Array.from({ length: 24 }, (_, i) => (i % 3 === 0 ? 1024 : 0)),
      expire: 1830297600, isExpired: false, ok: true, cached: false, errorCode: '', error: '',
      fetchedAt: Date.UTC(2026, 11, 30, 2, 0, 0),
    },
    {
      slot: 2, name: '备用订阅', protocol: 'VLESS', resetDay: null, resetInDays: null,
      accent: '#7A84E8', symbol: 'sf-symbol:point.3.connected.trianglepath.dotted',
      upload: 5 * GB, download: 45 * GB, used: 50 * GB, total: 200 * GB, remain: 150 * GB,
      todayUsed: 0.5 * GB, hourlyUsage: new Array(24).fill(0),
      expire: 0, isExpired: false, ok: true, cached: true, errorCode: 'fetch_error', error: '请求超时',
      fetchedAt: Date.UTC(2026, 11, 30, 1, 30, 0),
    },
    {
      slot: 3, name: '第三订阅', protocol: 'Mixed', resetDay: 1, resetInDays: 2,
      accent: '#58A6FF', symbol: 'sf-symbol:network',
      upload: 0, download: 0, used: 0, total: 0, remain: 0,
      todayUsed: 0, hourlyUsage: new Array(24).fill(0),
      expire: 0, isExpired: false, ok: false, cached: false, errorCode: 'sub_invalid', error: '订阅失效 (HTTP 401)',
      fetchedAt: Date.UTC(2026, 11, 30, 2, 0, 0),
    },
  ];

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
    sampleResults,
    [sampleResults[1]],
    [sampleResults[2]],
    [],
  ];

  for (const family of families) {
    for (const st of states) {
      const tree = renderWidget(st, family, cfg, Date.UTC(2026, 11, 30, 2, 0, 0));
      assert.equal(tree.type, 'widget');
      assert.ok(tree.refreshAfter);
      const nodes = collectNodes(tree);
      for (const n of nodes) {
        assert.equal(n.flex, undefined, `${family}: flex forbidden`);
        assert.equal(n.justifyContent, undefined, `${family}: justifyContent forbidden`);
        if (n.type === 'stack') {
          assert.ok(n.direction === 'row' || n.direction === 'column', `${family}: stack direction required`);
          assert.notEqual(n.alignItems, 'baseline', `${family}: baseline forbidden`);
        }
        if (n.type === 'text' && n.font) {
          assert.equal(typeof n.font.size, 'number', `${family}: font.size must be numeric`);
        }
        if (n.type === 'image') {
          assert.equal(n.resizable, undefined, `${family}: resizable forbidden`);
          assert.notEqual(n.resizeMode, 'fill', `${family}: fill forbidden`);
          assert.ok(Number.isFinite(n.width) && Number.isFinite(n.height), `${family}: image width/height required`);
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
