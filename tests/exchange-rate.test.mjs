import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import widgetMain, {
  PROVIDERS,
  parseConfig,
  computeDisplayRate,
  formatRate,
  parseProviderPayload,
  fetchRatesWithFallback,
  loadRates,
  resolveLayoutMetrics,
  buildAlignedRatioText,
  renderWidget,
} from '../modules/exchange-rate/exchange-rate.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const YAML_PATH = path.join(REPO_ROOT, 'modules/exchange-rate/exchange-rate.yaml');
const SCRIPT_PATH = path.join(REPO_ROOT, 'modules/exchange-rate/exchange-rate.js');

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    async getJSON(key) {
      return store.has(key) ? structuredClone(store.get(key)) : null;
    },
    async setJSON(key, value) {
      store.set(key, structuredClone(value));
    },
    dump() {
      return store;
    },
  };
}

function createMockResponse(status, jsonBody) {
  return {
    status,
    async json() {
      return structuredClone(jsonBody);
    },
  };
}

function collectNodeText(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (node.type === 'text' && typeof node.text === 'string') {
    out.push(node.text);
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      collectNodeText(child, out);
    }
  }
  return out;
}

function assertValidWidgetDsl(tree) {
  assert.equal(tree.type, 'widget');
  assert.equal(typeof tree.refreshAfter, 'string');
  assert.ok(!Number.isNaN(Date.parse(tree.refreshAfter)), 'refreshAfter must be valid ISO timestamp');
  assert.ok(Array.isArray(tree.children) && tree.children.length > 0);

  const validTypes = new Set(['widget', 'stack', 'text', 'image', 'spacer', 'date']);
  function walk(node) {
    assert.ok(validTypes.has(node.type), `unexpected node type: ${node.type}`);
    assert.equal(node.flex, undefined, 'widget DSL nodes should avoid flex to prevent vertical clipping in WidgetKit');
    if (node.type === 'text') {
      assert.equal(typeof node.text, 'string');
      assert.ok(node.text.length > 0, 'text node must be non-empty');
    }
    if (Array.isArray(node.children)) {
      for (const child of node.children) walk(child);
    }
  }
  walk(tree);
}

test('module YAML contains valid Egern module fields and consistent script bindings', () => {
  const yamlText = fs.readFileSync(YAML_PATH, 'utf8');
  assert.match(yamlText, /^name:\s*实时汇率看板/m);
  assert.match(yamlText, /^description:\s*.+/m);
  assert.match(yamlText, /^env_schema:/m);
  assert.match(yamlText, /^\s+BASE_CURRENCY:/m);
  assert.match(yamlText, /^\s+CURRENCIES:/m);
  assert.match(yamlText, /^\s+DISPLAY_MODE:/m);
  assert.match(yamlText, /^\s+REFRESH_MINUTES:/m);
  assert.match(yamlText, /^scriptings:/m);
  assert.match(yamlText, /^\s+-\s+generic:/m);
  assert.match(
    yamlText,
    /script_url:\s*https:\/\/raw\.githubusercontent\.com\/Yaniuan\/egern-modules\/main\/modules\/exchange-rate\/exchange-rate\.js(\?v=[^\s]+)?/,
  );
  assert.match(yamlText, /^widgets:/m);

  const scriptNameInScripting = yamlText.match(/scriptings:\s*\n\s*-\s*generic:\s*\n\s*name:\s*([^\n]+)/)?.[1]?.trim();
  const scriptNameInWidget = yamlText.match(/widgets:\s*\n\s*-\s*name:[^\n]+\n\s*script_name:\s*([^\n]+)/)?.[1]?.trim();
  assert.equal(scriptNameInScripting, 'exchange-rate-widget');
  assert.equal(scriptNameInWidget, scriptNameInScripting);
});

test('widget script is self-contained with zero Node built-in imports', () => {
  const jsText = fs.readFileSync(SCRIPT_PATH, 'utf8');
  assert.doesNotMatch(jsText, /from\s+['"]node:/);
  assert.doesNotMatch(jsText, /require\s*\(/);
});

test('parseConfig handles defaults, custom base, deduplication, and bounds', () => {
  const def = parseConfig({});
  assert.equal(def.baseCurrency, 'CNY');
  assert.deepEqual(def.currencies, ['USD', 'HKD', 'EUR', 'JPY', 'GBP']);
  assert.equal(def.displayMode, 'to_base');
  assert.equal(def.refreshMinutes, 60);

  const usdBase = parseConfig({ BASE_CURRENCY: 'usd', CURRENCIES: '' });
  assert.equal(usdBase.baseCurrency, 'USD');
  assert.deepEqual(usdBase.currencies, ['CNY', 'HKD', 'EUR', 'JPY', 'GBP']);

  const custom = parseConfig({
    BASE_CURRENCY: 'hkd',
    CURRENCIES: 'cny, usd，hkd;eur INVALID usd',
    DISPLAY_MODE: 'from_base',
    REFRESH_MINUTES: '2',
    WIDGET_TITLE: '港币汇率',
    POLICY: 'Proxy',
  });
  assert.equal(custom.baseCurrency, 'HKD');
  assert.deepEqual(custom.currencies, ['CNY', 'USD', 'EUR']);
  assert.equal(custom.displayMode, 'from_base');
  assert.equal(custom.refreshMinutes, 5);
  assert.equal(custom.widgetTitle, '港币汇率');
  assert.equal(custom.policy, 'Proxy');
});

test('computeDisplayRate and formatRate compute exact conversion ratios', () => {
  // 1 CNY = 0.14935181 USD => 1 USD = 6.6956 CNY
  const usdToCny = computeDisplayRate(0.14935181, 'to_base');
  assert.ok(Math.abs(usdToCny - 6.6956) < 0.0001);
  assert.equal(formatRate(usdToCny), '6.6956');

  // 1 CNY = 24.08 JPY => 1 JPY = 0.041528 CNY
  const jpyToCny = computeDisplayRate(24.08, 'to_base');
  assert.equal(formatRate(jpyToCny), '0.0415');
  assert.equal(formatRate(computeDisplayRate(24.08, 'from_base')), '24.0800');

  // High value currency >= 100 uses 2 decimals
  assert.equal(formatRate(185.4321), '185.43');
  // Very small value < 0.01 uses 6 decimals
  assert.equal(formatRate(0.00381234), '0.003812');
  // Invalid values
  assert.equal(computeDisplayRate(0, 'to_base'), null);
  assert.equal(computeDisplayRate(-1, 'from_base'), null);
  assert.equal(formatRate(null), '--');
});

test('parseProviderPayload supports all four free API schemas', () => {
  const er = parseProviderPayload('open-er-api', {
    result: 'success',
    time_last_update_unix: 1797120152,
    rates: { CNY: 1, USD: 0.1493, HKD: 1.1695 },
  }, 'CNY');
  assert.equal(er.rates.USD, 0.1493);
  assert.ok(er.rateUpdatedAt > 0);

  const fawaz1 = parseProviderPayload('fawaz-jsdelivr', {
    date: '2026-12-13',
    cny: { usd: 0.1497, hkd: 1.1721, jpy: 24.12 },
  }, 'CNY');
  assert.equal(fawaz1.rates.USD, 0.1497);
  assert.equal(fawaz1.rateDate, '2026-12-13');

  const frank = parseProviderPayload('frankfurter', {
    amount: 1,
    base: 'CNY',
    date: '2026-12-11',
    rates: { USD: 0.14969, EUR: 0.13834 },
  }, 'CNY');
  assert.equal(frank.rates.EUR, 0.13834);

  const fawaz2 = parseProviderPayload('fawaz-pages', {
    date: '2026-12-13',
    cny: { gbp: 0.1157 },
  }, 'CNY');
  assert.equal(fawaz2.rates.GBP, 0.1157);
});

test('fetchRatesWithFallback switches to fallback providers when upstream fails', async () => {
  const config = parseConfig({ BASE_CURRENCY: 'CNY', CURRENCIES: 'USD,HKD' });
  const calls = [];
  const ctx = {
    http: {
      async get(url) {
        calls.push(url);
        if (url.includes('open.er-api.com')) {
          return createMockResponse(503, {});
        }
        if (url.includes('cdn.jsdelivr.net')) {
          throw new Error('network down');
        }
        if (url.includes('api.frankfurter.dev')) {
          return createMockResponse(200, {
            date: '2026-12-11',
            rates: { USD: 0.1497, HKD: 1.1724 },
          });
        }
        throw new Error('unexpected provider');
      },
    },
  };

  const res = await fetchRatesWithFallback(ctx, config);
  assert.equal(res.sourceId, 'frankfurter');
  assert.equal(res.isFallback, true);
  assert.equal(calls.length, 3);
  assert.equal(res.rates.USD, 0.1497);
});

test('fetchRatesWithFallback skips partial provider when full-coverage fallback succeeds', async () => {
  const config = parseConfig({ BASE_CURRENCY: 'CNY', CURRENCIES: 'USD,TWD' });
  const ctx = {
    http: {
      async get(url) {
        if (url.includes('open.er-api.com')) {
          throw new Error('primary timeout');
        }
        if (url.includes('cdn.jsdelivr.net')) {
          // Suppose jsDelivr fails so it hits Frankfurter (no TWD) then CF Pages (has TWD)
          return createMockResponse(502, {});
        }
        if (url.includes('api.frankfurter.dev')) {
          return createMockResponse(200, {
            date: '2026-12-11',
            rates: { USD: 0.1497 },
          });
        }
        if (url.includes('currency-api.pages.dev')) {
          return createMockResponse(200, {
            date: '2026-12-13',
            cny: { usd: 0.1497, twd: 4.82 },
          });
        }
        throw new Error('unexpected url');
      },
    },
  };

  const res = await fetchRatesWithFallback(ctx, config);
  assert.equal(res.sourceId, 'fawaz-pages');
  assert.equal(res.rates.TWD, 4.82);
});

test('loadRates uses fresh TTL cache without network calls and falls back to stale cache on outage', async () => {
  const now = 1_797_200_000_000;
  const config = parseConfig({ BASE_CURRENCY: 'CNY', CURRENCIES: 'USD,HKD,EUR,JPY,GBP', REFRESH_MINUTES: '30' });
  const storage = createMemoryStorage();
  let httpCount = 0;

  const liveCtx = {
    storage,
    http: {
      async get() {
        httpCount += 1;
        return createMockResponse(200, {
          result: 'success',
          time_last_update_unix: Math.floor(now / 1000),
          rates: { USD: 0.1493, HKD: 1.1695, EUR: 0.1384, JPY: 24.08, GBP: 0.1155 },
        });
      },
    },
  };

  const first = await loadRates(liveCtx, config, now);
  assert.equal(first.status, 'live');
  assert.equal(first.cacheLabel, '实时');
  assert.equal(httpCount, 1);

  // Within 30 minutes -> cache hit, zero HTTP requests
  const second = await loadRates(liveCtx, config, now + 10 * 60 * 1000);
  assert.equal(second.status, 'cache_fresh');
  assert.equal(second.cacheLabel, '本地缓存');
  assert.equal(httpCount, 1);

  // Expired TTL and all providers failing -> stale cache fallback
  const outageCtx = {
    storage,
    http: {
      async get() {
        throw new Error('offline');
      },
    },
  };
  const third = await loadRates(outageCtx, config, now + 45 * 60 * 1000);
  assert.equal(third.status, 'cache_stale');
  assert.equal(third.cacheLabel, '离线缓存');
  assert.equal(third.isStale, true);
  assert.equal(third.rates.USD, 0.1493);
  assert.equal(third.refreshAfterMs, now + 45 * 60 * 1000 + 5 * 60 * 1000);

  const staleWidget = renderWidget(third, config, 'systemMedium');
  assertValidWidgetDsl(staleWidget);
  const allText = collectNodeText(staleWidget).join(' ');
  assert.match(allText, /离线缓存/);
  assert.match(allText, /1 USD = 6\.6979 CNY/);
});

test('cold-start outage renders clear error widget DSL across widget families', async () => {
  const storage = createMemoryStorage();
  const families = [
    'systemSmall',
    'systemMedium',
    'systemLarge',
    'systemExtraLarge',
    'accessoryInline',
    'accessoryCircular',
    'accessoryRectangular',
  ];

  for (const widgetFamily of families) {
    const widget = await widgetMain({
      env: { BASE_CURRENCY: 'CNY', CURRENCIES: 'USD,HKD,EUR,JPY,GBP' },
      widgetFamily,
      storage,
      http: {
        async get() {
          throw new Error('DNS failed');
        },
      },
    });
    assertValidWidgetDsl(widget);
    const text = collectNodeText(widget).join(' ');
    assert.match(text, /异常|失败/);
  }
});

test('renderWidget renders Chinese currency names, codes, and ratios for all sizes', () => {
  const config = parseConfig({});
  const result = {
    status: 'live',
    cacheLabel: '实时',
    isCached: false,
    isStale: false,
    base: 'CNY',
    rates: { USD: 0.14935, HKD: 1.1695, EUR: 0.1384, JPY: 24.08, GBP: 0.1155 },
    sourceShortName: 'ER-API',
    fetchedAt: 1_797_200_000_000,
    refreshAfterMs: 1_797_203_600_000,
  };

  for (const family of ['systemSmall', 'systemMedium', 'systemLarge', 'accessoryInline', 'accessoryCircular', 'accessoryRectangular']) {
    const dsl = renderWidget(result, config, family);
    assertValidWidgetDsl(dsl);
    const joined = collectNodeText(dsl).join(' ');
    assert.match(joined, /USD/);
    if (family === 'systemMedium' || family === 'systemLarge') {
      assert.match(joined, /美元/);
      assert.match(joined, /人民币/);
      assert.match(joined, /ER-API/);
    }
    if (family === 'systemMedium') {
      assert.equal(dsl.children.length, 4);
      assert.equal(dsl.children[2].type, 'spacer');
      assert.equal(dsl.children[1].flex, undefined);
      assert.ok(dsl.children[1].backgroundColor, 'systemMedium body should use a unified card container');
      assert.equal(dsl.children[1].children.length, 5);
    }
  }
});

test('adaptive layout scales font sizes, spacing, and columns by currency count', () => {
  const m3 = resolveLayoutMetrics('systemMedium', 3);
  const m5 = resolveLayoutMetrics('systemMedium', 5);
  const m6 = resolveLayoutMetrics('systemMedium', 6);
  const m8 = resolveLayoutMetrics('systemMedium', 8);

  assert.ok(m3.rateSize > m5.rateSize && m5.rateSize > m6.rateSize);
  assert.ok(m3.cardPadV > m5.cardPadV && m5.cardPadV > m6.cardPadV);
  assert.equal(m6.columns, 1);
  assert.equal(m8.columns, 2);

  const manyCurrencies = 'USD,HKD,EUR,JPY,GBP,AUD,CAD,CHF,SGD,KRW,TWD,THB';
  const baseResult = {
    status: 'live',
    cacheLabel: '实时',
    isCached: false,
    isStale: false,
    base: 'CNY',
    rates: {
      USD: 0.1493, HKD: 1.1695, EUR: 0.1384, JPY: 24.08, GBP: 0.1155,
      AUD: 0.23, CAD: 0.21, CHF: 0.13, SGD: 0.2, KRW: 210, TWD: 4.82, THB: 5.1,
    },
    sourceShortName: 'ER-API',
    fetchedAt: 1_797_200_000_000,
    refreshAfterMs: 1_797_203_600_000,
  };

  // 6 currencies in systemMedium -> 6 single-column rows
  const cfg6 = parseConfig({ CURRENCIES: 'USD,HKD,EUR,JPY,GBP,AUD' });
  const w6 = renderWidget(baseResult, cfg6, 'systemMedium');
  assertValidWidgetDsl(w6);
  assert.equal(w6.children[1].children.length, 6);
  assert.match(collectNodeText(w6).join(' '), /澳元/);

  // 8 currencies in systemMedium -> 4 paired grid rows (2 columns)
  const cfg8 = parseConfig({ CURRENCIES: 'USD,HKD,EUR,JPY,GBP,AUD,CAD,CHF' });
  const w8 = renderWidget(baseResult, cfg8, 'systemMedium');
  assertValidWidgetDsl(w8);
  assert.equal(w8.children[1].children.length, 4);
  assert.match(collectNodeText(w8).join(' '), /瑞郎|瑞士法郎/);

  // 6 currencies in systemSmall -> 6 compact rows
  const wSmall6 = renderWidget(baseResult, cfg6, 'systemSmall');
  assertValidWidgetDsl(wSmall6);
  assert.equal(wSmall6.children[1].children.length, 6);

  // systemLarge adapts from separate cards (5) to unified card (12)
  const cfg12 = parseConfig({ CURRENCIES: manyCurrencies });
  const l5 = resolveLayoutMetrics('systemLarge', 5);
  const l12 = resolveLayoutMetrics('systemLarge', 12);
  assert.equal(l5.separateCards, true);
  assert.equal(l12.separateCards, false);
  const wLarge12 = renderWidget(baseResult, cfg12, 'systemLarge');
  assertValidWidgetDsl(wLarge12);
  assert.equal(wLarge12.children[1].children.length, 12);
});

test('typography uses Menlo monospaced font, fixed name column width, and padded right-aligned rates', () => {
  const cfg = parseConfig({ BASE_CURRENCY: 'CNY', CURRENCIES: 'USD,JPY,MYR' });
  const ratioShort = buildAlignedRatioText({ code: 'USD', formattedRate: '6.6956' }, cfg, 7);
  const ratioLong = buildAlignedRatioText({ code: 'JPY', formattedRate: '24.0800' }, cfg, 7);
  assert.equal(ratioShort, '1 USD =  6.6956 CNY');
  assert.equal(ratioLong, '1 JPY = 24.0800 CNY');
  assert.equal(ratioShort.length, ratioLong.length);

  const w = renderWidget({
    status: 'live',
    cacheLabel: '实时',
    isCached: false,
    isStale: false,
    base: 'CNY',
    rates: { USD: 0.1493, JPY: 0.0415, MYR: 0.62 },
    sourceShortName: 'ER-API',
    fetchedAt: 1_797_200_000_000,
    refreshAfterMs: 1_797_203_600_000,
  }, cfg, 'systemMedium');
  assertValidWidgetDsl(w);

  const rows = w.children[1].children;
  // Every row has a fixed-width name container with identical width
  const nameWidths = rows.map((r) => r.children[0].width);
  assert.ok(nameWidths.every((width) => Number.isFinite(width) && width === nameWidths[0]));

  // Currency codes use Menlo and rate nodes use Menlo + textAlign right
  for (const row of rows) {
    const codeNode = row.children[1];
    const rateNode = row.children[3];
    assert.equal(codeNode.font.family, 'Menlo');
    assert.equal(rateNode.font.family, 'Menlo');
    assert.equal(rateNode.textAlign, 'right');
  }
});

test('live smoke test: fetches real rates from free APIs and renders widget', async () => {
  const storage = createMemoryStorage();
  const ctx = {
    env: {
      BASE_CURRENCY: 'CNY',
      CURRENCIES: 'USD,HKD,EUR,JPY,GBP',
      DISPLAY_MODE: 'to_base',
      REFRESH_MINUTES: '60',
    },
    widgetFamily: 'systemMedium',
    storage,
    http: {
      async get(url, options = {}) {
        const resp = await fetch(url, { headers: options.headers });
        return {
          status: resp.status,
          async json() {
            return resp.json();
          },
        };
      },
    },
  };

  const widget = await widgetMain(ctx);
  assertValidWidgetDsl(widget);
  const text = collectNodeText(widget).join(' ');
  assert.match(text, /美元/);
  assert.match(text, /USD/);
  assert.match(text, /1 USD = \d+\.\d{4} CNY/);

  const cached = await storage.getJSON('egern_fx_cache_v1_CNY');
  assert.ok(cached && cached.rates && cached.rates.USD > 0);
  const usdToCny = 1 / cached.rates.USD;
  assert.ok(usdToCny > 5 && usdToCny < 10, `unexpected USD->CNY rate: ${usdToCny}`);
  assert.ok(PROVIDERS.some((p) => p.id === cached.sourceId));
});
