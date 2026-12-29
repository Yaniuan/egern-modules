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
  isValidIsoDate,
  shiftIsoDate,
  diffIsoDays,
  parseFrankfurterSeries,
  recordLocalHistory,
  readLocalHistory,
  evaluateCurrencyExtreme,
  runAlertCheck,
  loadExtremeMap,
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
  assert.match(yamlText, /^name:\s*实时汇率$/m);
  assert.match(yamlText, /^description:\s*.+/m);
  assert.match(yamlText, /^env_schema:/m);
  assert.match(yamlText, /^\s+BASE_CURRENCY:/m);
  assert.match(yamlText, /^\s+CURRENCIES:/m);
  assert.match(yamlText, /^\s+DISPLAY_MODE:/m);
  assert.match(yamlText, /^\s+REFRESH_MINUTES:/m);
  assert.match(yamlText, /^compat_arguments:/m);
  assert.match(yamlText, /^\s+ALERT_CRON:\s*"0 9 \* \* \*"$/m);
  assert.match(yamlText, /^\s+ALERT_ENABLED:/m);
  assert.match(yamlText, /^\s+ALERT_LOOKBACK_DAYS:/m);
  assert.match(yamlText, /^\s+ALERT_CURRENCIES:/m);
  assert.match(yamlText, /^\s+ALERT_TYPES:/m);
  assert.match(yamlText, /^scriptings:/m);
  assert.match(yamlText, /^\s+-\s+generic:/m);
  assert.match(yamlText, /^\s+-\s+schedule:/m);
  assert.match(yamlText, /MODE:\s*"alert-check"/);
  assert.match(yamlText, /MODE:\s*"alert-manual"/);
  assert.match(
    yamlText,
    /script_url:\s*https:\/\/raw\.githubusercontent\.com\/Yaniuan\/egern-modules\/main\/modules\/exchange-rate\/exchange-rate\.js(\?v=[^\s]+)?/,
  );
  const scriptUrls = [...yamlText.matchAll(/script_url:\s*([^\s]+)/g)].map((m) => m[1]);
  assert.equal(scriptUrls.length, 3);
  for (const url of scriptUrls) {
    assert.match(
      url,
      /^https:\/\/raw\.githubusercontent\.com\/Yaniuan\/egern-modules\/main\/modules\/exchange-rate\/exchange-rate\.js(\?v=[^\s]+)?$/,
    );
  }
  assert.match(yamlText, /^widgets:/m);

  const scriptNameInScripting = yamlText.match(/scriptings:\s*\n\s*-\s*generic:\s*\n\s*name:\s*([^\n]+)/)?.[1]?.trim();
  const scriptNameInWidget = yamlText.match(/widgets:\s*\n\s*-\s*name:[^\n]+\n\s*script_name:\s*([^\n]+)/)?.[1]?.trim();
  assert.equal(scriptNameInScripting, 'exchange-rate');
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

test('date helpers and parseFrankfurterSeries validate dates, base currency, and rates', () => {
  assert.equal(isValidIsoDate('2026-12-19'), true);
  assert.equal(isValidIsoDate('2026-02-30'), false);
  assert.equal(isValidIsoDate('2026-13-01'), false);
  assert.equal(isValidIsoDate('not-a-date'), false);
  assert.equal(shiftIsoDate('2026-12-01', -1), '2026-11-30');
  assert.equal(diffIsoDays('2026-12-19', '2026-12-10'), 9);

  const parsed = parseFrankfurterSeries({
    amount: 1,
    base: 'CNY',
    rates: {
      '2026-12-03': { USD: 0.149 },
      '2026-02-30': { USD: 0.15 },
      '2026-12-01': { USD: 0.151, HKD: -1 },
      '2026-12-02': { usd: 0.15, BAD1: 1, EUR: 0 },
    },
  }, 'CNY');
  assert.equal(parsed.length, 3);
  assert.deepEqual(parsed.map((x) => x.date), ['2026-12-01', '2026-12-02', '2026-12-03']);
  assert.deepEqual(parsed[0].rates, { USD: 0.151 });
  assert.deepEqual(parsed[1].rates, { USD: 0.15 });

  assert.throws(() => parseFrankfurterSeries({ base: 'USD', rates: { '2026-12-01': { CNY: 7 } } }, 'CNY'));
});

test('parseConfig parses alert options with safe defaults and bounds', () => {
  const def = parseConfig({});
  assert.equal(def.alertEnabled, true);
  assert.equal(def.alertLookbackDays, 30);
  assert.deepEqual(def.alertCurrencies, ['USD', 'HKD', 'EUR', 'JPY', 'GBP']);
  assert.equal(def.alertTypes, 'both');

  const custom = parseConfig({
    BASE_CURRENCY: 'CNY',
    CURRENCIES: 'USD,HKD,EUR',
    ALERT_ENABLED: 'false',
    ALERT_LOOKBACK_DAYS: '1',
    ALERT_CURRENCIES: 'jpy, cny, usd; invalid jpy',
    ALERT_TYPES: 'high',
  });
  assert.equal(custom.alertEnabled, false);
  assert.equal(custom.alertLookbackDays, 2);
  assert.deepEqual(custom.alertCurrencies, ['JPY', 'USD']);
  assert.equal(custom.alertTypes, 'high');

  const over = parseConfig({ ALERT_LOOKBACK_DAYS: '999', ALERT_TYPES: 'LOW' });
  assert.equal(over.alertLookbackDays, 365);
  assert.equal(over.alertTypes, 'low');
});

test('evaluateCurrencyExtreme handles high/low, window average, direction inversion, window boundaries, ties, and insufficient coverage', () => {
  // 7-day window ending 2026-12-10 => [2026-12-04, 2026-12-10]
  // Note: 2026-12-03 is OUTSIDE the 7-day window!
  const series = [
    { date: '2026-12-03', rates: { USD: 0.10 } }, // to_base = 10.0 (outside window, should be ignored)
    { date: '2026-12-04', rates: { USD: 0.15 } }, // to_base = 6.6667
    { date: '2026-12-05', rates: { USD: 0.145 } }, // to_base = 6.8966 (prev high in window)
    { date: '2026-12-08', rates: { USD: 0.148 } }, // to_base = 6.7568
    { date: '2026-12-10', rates: { USD: 0.14 } }, // to_base = 7.1429 (new 7-day high!)
  ];

  // to_base: 1 USD = X CNY -> X hits 7-day high, and windowAverage covers ONLY [2026-12-04, 2026-12-10]
  const highToBase = evaluateCurrencyExtreme({
    code: 'USD',
    displayMode: 'to_base',
    lookbackDays: 7,
    series,
    source: 'frankfurter',
  });
  assert.equal(highToBase.status, 'high');
  assert.equal(highToBase.currentDate, '2026-12-10');
  assert.equal(highToBase.prevMaxDate, '2026-12-05');
  assert.equal(highToBase.earliestDate, '2026-12-04');
  assert.equal(highToBase.sampleCount, 4);
  const expectedHighMean = (1 / 0.15 + 1 / 0.145 + 1 / 0.148 + 1 / 0.14) / 4;
  assert.ok(Math.abs(highToBase.windowAverage - expectedHighMean) < 1e-10);

  // from_base: 1 CNY = X USD -> inverted, X hits 7-day low
  const lowFromBase = evaluateCurrencyExtreme({
    code: 'USD',
    displayMode: 'from_base',
    lookbackDays: 7,
    series,
    source: 'frankfurter',
  });
  assert.equal(lowFromBase.status, 'low');
  assert.equal(lowFromBase.prevMinDate, '2026-12-05');
  const expectedFromBaseMean = (0.15 + 0.145 + 0.148 + 0.14) / 4;
  assert.ok(Math.abs(lowFromBase.windowAverage - expectedFromBaseMean) < 1e-10);

  // Extreme INSIDE the window prevents false high alert and computes normal arithmetic mean
  const blockedByInside = evaluateCurrencyExtreme({
    code: 'USD',
    displayMode: 'to_base',
    lookbackDays: 10,
    series,
    source: 'frankfurter',
  });
  assert.equal(blockedByInside.status, 'normal');
  const expected10dMean = (1 / 0.10 + 1 / 0.15 + 1 / 0.145 + 1 / 0.148 + 1 / 0.14) / 5;
  assert.ok(Math.abs(blockedByInside.windowAverage - expected10dMean) < 1e-10);

  // Exact tie returns normal (no alert) with valid window average
  const tieSeries = [
    { date: '2026-12-04', rates: { USD: 0.145 } },
    { date: '2026-12-07', rates: { USD: 0.15 } },
    { date: '2026-12-10', rates: { USD: 0.145 } },
  ];
  const tieEval = evaluateCurrencyExtreme({ code: 'USD', lookbackDays: 7, series: tieSeries, source: 'frankfurter' });
  assert.equal(tieEval.status, 'normal');
  assert.ok(Math.abs(tieEval.windowAverage - ((1 / 0.145 + 1 / 0.15 + 1 / 0.145) / 3)) < 1e-10);

  // Missing, single-point, and malformed series return unknown with windowAverage === null
  const emptyEval = evaluateCurrencyExtreme({ code: 'USD', lookbackDays: 30, series: [], source: 'local' });
  assert.equal(emptyEval.status, 'unknown');
  assert.equal(emptyEval.windowAverage, null);

  const singleEval = evaluateCurrencyExtreme({
    code: 'USD',
    lookbackDays: 30,
    series: [{ date: '2026-12-10', rates: { USD: 0.14 } }],
    source: 'local',
  });
  assert.equal(singleEval.status, 'unknown');
  assert.equal(singleEval.windowAverage, null);

  const badEval = evaluateCurrencyExtreme({
    code: 'USD',
    lookbackDays: 7,
    series: [
      { date: 'bad', rates: { USD: 0.2 } },
      { date: '2026-12-10', rates: { USD: NaN } },
    ],
    source: 'local',
  });
  assert.equal(badEval.status, 'unknown');
  assert.equal(badEval.windowAverage, null);

  // Only 5 days of local history for a 30-day window => unknown (insufficient coverage) and no fabricated mean
  const shortLocal = [
    { date: '2026-12-06', rates: { TWD: 4.5 } },
    { date: '2026-12-07', rates: { TWD: 4.4 } },
    { date: '2026-12-08', rates: { TWD: 4.3 } },
    { date: '2026-12-09', rates: { TWD: 4.2 } },
    { date: '2026-12-10', rates: { TWD: 4.1 } },
  ];
  const shortEval = evaluateCurrencyExtreme({
    code: 'TWD',
    lookbackDays: 30,
    series: shortLocal,
    source: 'local',
  });
  assert.equal(shortEval.status, 'unknown');
  assert.equal(shortEval.reason, 'insufficient_coverage');
  assert.equal(shortEval.windowAverage, null);

  // Frankfurter truncated window (starts way after windowStartDate) => unknown and no fabricated mean
  const shortFrank = [
    { date: '2026-12-06', rates: { USD: 0.15 } },
    { date: '2026-12-09', rates: { USD: 0.148 } },
    { date: '2026-12-10', rates: { USD: 0.14 } },
  ];
  const truncEval = evaluateCurrencyExtreme({
    code: 'USD',
    lookbackDays: 30,
    series: shortFrank,
    source: 'frankfurter',
  });
  assert.equal(truncEval.status, 'unknown');
  assert.equal(truncEval.reason, 'insufficient_coverage');
  assert.equal(truncEval.windowAverage, null);
});

test('runAlertCheck handles Frankfurter alerts, dedup, ALERT_TYPES, ALERT_ENABLED, mixed local fallback, and manual widget', async () => {
  const nowMs = Date.parse('2026-12-10T09:00:00+08:00');
  const storage = createMemoryStorage();
  const notices = [];

  // Seed 6 days of local history for TWD (not enough for 10-day window yet)
  for (const [date, rate] of [
    ['2026-12-05', 4.6],
    ['2026-12-06', 4.58],
    ['2026-12-07', 4.55],
    ['2026-12-08', 4.52],
    ['2026-12-09', 4.50],
  ]) {
    await recordLocalHistory({ storage }, 'CNY', date, { TWD: rate });
  }

  const mockHttp = {
    async get(url) {
      if (url.includes('api.frankfurter.dev/v1/')) {
        return createMockResponse(200, {
          amount: 1,
          base: 'CNY',
          start_date: '2026-11-25',
          end_date: '2026-12-09',
          rates: {
            '2026-11-28': { USD: 0.150, EUR: 0.130 },
            '2026-12-01': { USD: 0.148, EUR: 0.132 },
            '2026-12-05': { USD: 0.147, EUR: 0.131 },
            '2026-12-09': { USD: 0.140, EUR: 0.138 }, // to_base: USD new 10d high, EUR new 10d high? Wait 1/0.138 < 1/0.130 => EUR new 10d low!
          },
        });
      }
      if (url.includes('open.er-api.com')) {
        return createMockResponse(200, {
          result: 'success',
          time_last_update_utc: 'Thu, 10 Dec 2026 00:00:00 +0000',
          rates: { CNY: 1, TWD: 4.30 },
        });
      }
      throw new Error(`unexpected URL: ${url}`);
    },
  };

  const ctx = {
    env: {
      BASE_CURRENCY: 'CNY',
      CURRENCIES: 'USD,EUR,TWD',
      DISPLAY_MODE: 'to_base',
      ALERT_LOOKBACK_DAYS: '10',
      ALERT_TYPES: 'both',
    },
    storage,
    http: mockHttp,
    notify(n) {
      notices.push(n);
    },
  };

  // First run: USD high + EUR low triggered, TWD insufficient coverage => unknown (no alert for TWD)
  const r1 = await runAlertCheck(ctx, { nowMs });
  assert.equal(r1.skipped, false);
  assert.equal(r1.newAlerts.length, 2);
  assert.equal(r1.notified, true);
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /近10天/);
  assert.match(notices[0].body, /USD 近10天新高/);
  assert.match(notices[0].body, /1 USD = /);
  assert.match(notices[0].body, /EUR 近10天新低/);
  assert.match(notices[0].body, /ECB 2026-12-01~2026-12-09/);
  assert.doesNotMatch(notices[0].body, /TWD/);

  const twdResult1 = r1.results.find((r) => r.code === 'TWD');
  assert.equal(twdResult1.status, 'unknown');

  // Second run same data date: deduplicated (no duplicate notification)
  const r2 = await runAlertCheck(ctx, { nowMs: nowMs + 60_000 });
  assert.equal(r2.newAlerts.length, 0);
  assert.equal(r2.notified, false);
  assert.equal(notices.length, 1);

  // ALERT_TYPES: 'high' filters out EUR low on a fresh storage state
  const highOnlyNotices = [];
  const rHighOnly = await runAlertCheck({
    ...ctx,
    env: { ...ctx.env, ALERT_TYPES: 'high' },
    storage: createMemoryStorage(),
    notify(n) {
      highOnlyNotices.push(n);
    },
  }, { nowMs });
  assert.deepEqual(rHighOnly.triggered.map((x) => x.code), ['USD']);
  assert.equal(highOnlyNotices.length, 1);

  // ALERT_ENABLED: 'false' skips scheduled check
  const skipped = await runAlertCheck({
    ...ctx,
    env: { ...ctx.env, ALERT_ENABLED: 'false' },
    http: { async get() { throw new Error('should not call http when disabled'); } },
  }, { manual: false, nowMs });
  assert.equal(skipped.skipped, true);

  // Now backfill local TWD history to cover full 10-day window (2026-12-01..2026-12-10)
  await recordLocalHistory({ storage }, 'CNY', '2026-12-01', { TWD: 4.70 });
  const localAfter = await readLocalHistory({ storage }, 'CNY');
  assert.equal(localAfter[0].date, '2026-12-01');

  const r3 = await runAlertCheck({
    ...ctx,
    env: { ...ctx.env, ALERT_CURRENCIES: 'TWD' },
  }, { nowMs: nowMs + 120_000 });
  assert.equal(r3.triggered.length, 1);
  assert.equal(r3.triggered[0].code, 'TWD');
  assert.equal(r3.triggered[0].source, 'local');
  assert.equal(r3.triggered[0].status, 'high'); // 1/4.30 > 1/4.50
  assert.equal(r3.notified, true);
  assert.match(notices[1].body, /TWD 近10天新高/);
  assert.match(notices[1].body, /本地积累 2026-12-01~2026-12-10/);

  // MODE: 'alert-manual' returns valid Widget DSL with zero flex
  const manualWidget = await widgetMain({
    ...ctx,
    env: { ...ctx.env, MODE: 'alert-manual', ALERT_ENABLED: 'false' },
  });
  assertValidWidgetDsl(manualWidget);
  assert.match(collectNodeText(manualWidget).join(' '), /汇率极值检查/);
});

test('renderWidget aligns codes, mean pills, extreme pills, and Menlo rate columns across all widget sizes without flex', () => {
  const result = {
    status: 'live',
    cacheLabel: '实时',
    isCached: false,
    isStale: false,
    base: 'CNY',
    rates: { USD: 0.149, HKD: 1.17, EUR: 0.138, JPY: 24.1 },
    sourceShortName: 'ER-API',
    fetchedAt: Date.parse('2026-12-19T10:00:00+08:00'),
    refreshAfterMs: Date.parse('2026-12-19T11:00:00+08:00'),
  };
  const cfg = parseConfig({
    BASE_CURRENCY: 'CNY',
    CURRENCIES: 'USD,HKD,EUR,JPY',
    ALERT_LOOKBACK_DAYS: '14',
  });
  const extremeMap = {
    USD: { status: 'high', lookbackDays: 14, windowAverage: 6.68, currentDate: '2026-12-18', prevMax: 6.7, source: 'frankfurter' },
    HKD: { status: 'low', lookbackDays: 14, windowAverage: 0.86, currentDate: '2026-12-18', prevMin: 0.86, source: 'frankfurter' },
    EUR: { status: 'normal', lookbackDays: 14, windowAverage: 7.2134, source: 'frankfurter' },
    JPY: { status: 'unknown', lookbackDays: 14, windowAverage: null, reason: 'insufficient_coverage' },
  };

  // systemMedium (1-column): uniform 5-child structure [nameCell, code, badgeGroup, spacer, rate]
  const medium = renderWidget(result, cfg, 'systemMedium', extremeMap);
  assertValidWidgetDsl(medium);
  const mediumText = collectNodeText(medium).join(' ');
  assert.match(mediumText, /近14日新高/);
  assert.match(mediumText, /近14日新低/);
  assert.match(mediumText, /均 6\.6800/);
  assert.match(mediumText, /均 0\.8600/);
  assert.match(mediumText, /均 7\.2134/);
  assert.match(mediumText, /均     --/); // padded to uniform width (6 chars)
  assert.match(mediumText, /近14日极值\/均值/);
  assert.doesNotMatch(mediumText, /30日/);

  const medRows = medium.children[1].children;
  const medRateSizes = [];
  const medRateLengths = [];
  const medMeanLengths = [];
  for (const row of medRows) {
    assert.equal(row.children.length, 5); // nameCell, code, badgeGroup, spacer, rate
    assert.equal(row.children[1].font.family, 'Menlo');
    assert.equal(row.children[1].minScale, 1);
    const badgeGroup = row.children[2];
    assert.equal(badgeGroup.type, 'stack');
    assert.equal(badgeGroup.direction, 'row');
    assert.equal(badgeGroup.alignItems, 'center');
    const meanBadge = badgeGroup.children[0];
    medMeanLengths.push(meanBadge.children[0].text.length);
    if (badgeGroup.children.length === 2) {
      const extBadge = badgeGroup.children[1];
      // Matching font size and vertical padding for aligned pill heights
      assert.equal(extBadge.children[0].font.size, meanBadge.children[0].font.size);
      assert.deepEqual(extBadge.padding, meanBadge.padding);
    }
    const rateNode = row.children[4];
    assert.equal(rateNode.font.family, 'Menlo');
    assert.equal(rateNode.textAlign, 'right');
    assert.equal(rateNode.minScale, 0.9);
    medRateSizes.push(rateNode.font.size);
    medRateLengths.push(rateNode.text.length);
  }
  // Every row in the card shares identical rate font size, rate width, and padded mean width
  assert.ok(medRateSizes.every((s) => s === medRateSizes[0]));
  assert.ok(medRateLengths.every((l) => l === medRateLengths[0]));
  assert.ok(medMeanLengths.every((l) => l === medMeanLengths[0]));
  assert.equal(medRows[0].children[2].children[1].children[0].text, '近14日新高');
  assert.equal(medRows[0].children[2].children[1].children[0].textColor.light, '#DC2626');
  assert.equal(medRows[1].children[2].children[1].children[0].text, '近14日新低');
  assert.equal(medRows[1].children[2].children[1].children[0].textColor.light, '#15803D');

  // normal status with missing/invalid windowAverage downgrades cleanly to unknown (均 --)
  const degraded = renderWidget(result, cfg, 'systemMedium', {
    EUR: { status: 'normal', lookbackDays: 14, windowAverage: null },
  });
  assertValidWidgetDsl(degraded);
  assert.match(collectNodeText(degraded).join(' '), /均 --/);
  assert.match(collectNodeText(degraded).join(' '), /近14日历史不足/);

  // systemLarge & systemExtraLarge: 2-line range blocks showing N-day min/avg/max and uncluttered rate line
  for (const family of ['systemLarge', 'systemExtraLarge']) {
    const large = renderWidget(result, cfg, family, extremeMap);
    assertValidWidgetDsl(large);
    const largeText = collectNodeText(large).join(' ');
    assert.match(largeText, /近14日/);
    assert.match(largeText, /低 /);
    assert.match(largeText, /均 6\.6800/);
    assert.match(largeText, /均 0\.8600/);
    assert.match(largeText, /近14日新高/);
    assert.match(largeText, /近14日新低/);
    assert.match(largeText, /均 7\.2134/);
    assert.match(largeText, /均     --/);
    assert.match(largeText, /高 /);
    const lBlocks = large.children[1].children;
    assert.equal(lBlocks.length, 4);
    const lRateSizes = lBlocks.map((b) => b.children[0].children.at(-1).font.size);
    assert.ok(lRateSizes.every((s) => s === lRateSizes[0]));
    for (const b of lBlocks) {
      assert.equal(b.direction, 'column');
      assert.equal(b.children.length, 2);
      const top = b.children[0];
      const range = b.children[1];
      assert.equal(top.children.at(-1).font.family, 'Menlo');
      assert.equal(top.children.at(-1).textAlign, 'right');
      assert.equal(top.children.at(-1).minScale, 0.88);
      assert.equal(range.children[0].text, '近14日');
      assert.equal(range.children[2].font.family, 'Menlo');
      assert.equal(range.children[2].textAlign, 'right');
    }
  }

  // systemSmall with 5 currencies caps at 4 stacked 2-line rows and shows truncation suffix
  const cfg5 = parseConfig({ BASE_CURRENCY: 'CNY', CURRENCIES: 'USD,HKD,EUR,JPY,GBP', ALERT_LOOKBACK_DAYS: '14' });
  const res5 = { ...result, rates: { USD: 0.149, HKD: 1.17, EUR: 0.138, JPY: 24.1, GBP: 0.116 } };
  const small = renderWidget(res5, cfg5, 'systemSmall', extremeMap);
  assertValidWidgetDsl(small);
  const smallRows = small.children[1].children;
  assert.equal(smallRows.length, 4);
  for (const r of smallRows) {
    assert.equal(r.direction, 'column'); // 2-line cell prevents horizontal collision
    assert.equal(r.children[0].children[3].font.family, 'Menlo');
    assert.equal(r.children[0].children[3].textAlign, 'right');
    assert.equal(r.children[0].children[3].minScale, 0.9);
  }
  const smallText = collectNodeText(small).join(' ');
  assert.match(smallText, /均6\.6800/);
  assert.match(smallText, /14日高/);
  assert.match(smallText, /均0\.8600/);
  assert.match(smallText, /14日低/);
  assert.match(smallText, /均7\.2134/);
  assert.match(smallText, /均    --/);
  assert.match(smallText, /显示 4\/5 种/);

  // Multi-window range checks (7 / 14 / 30 / 90 days) for inclusive windowMin/windowMax & dates
  const makeDailySeries = (endDate, totalDays, fn) => {
    const out = [];
    for (let i = totalDays - 1; i >= 0; i -= 1) {
      const date = shiftIsoDate(endDate, -i);
      out.push({ date, rates: { USD: fn(i) } });
    }
    return out;
  };
  const endDate = '2026-12-30';
  // i = days ago (0 = today). Plant extreme spikes outside 7d/30d windows to confirm exact boundary filtering.
  const series90 = makeDailySeries(endDate, 100, (daysAgo) => {
    if (daysAgo === 0) return 1 / 7.10; // current breaks 7d & 30d high
    if (daysAgo === 3) return 1 / 6.50; // inside 7d/14d/30d/90d
    if (daysAgo === 10) return 1 / 6.20; // inside 14d/30d/90d, outside 7d
    if (daysAgo === 29) return 1 / 6.90; // exact start of 30d window
    if (daysAgo === 30) return 1 / 9.99; // JUST outside 30d window!
    if (daysAgo === 60) return 1 / 5.50; // inside 90d only
    if (daysAgo === 90) return 1 / 8.88; // JUST outside 90d window!
    return 1 / 6.70;
  });
  const e7 = evaluateCurrencyExtreme({ code: 'USD', displayMode: 'to_base', lookbackDays: 7, series: series90, source: 'local' });
  assert.equal(e7.windowStartDate, '2026-12-24');
  assert.ok(Math.abs(e7.windowMin - 6.50) < 1e-10);
  assert.ok(Math.abs(e7.windowMax - 7.10) < 1e-10);
  assert.equal(e7.windowMaxDate, endDate);
  assert.equal(e7.windowMinDate, '2026-12-27');

  const e30 = evaluateCurrencyExtreme({ code: 'USD', displayMode: 'to_base', lookbackDays: 30, series: series90, source: 'local' });
  assert.equal(e30.windowStartDate, '2026-12-01');
  assert.ok(Math.abs(e30.windowMin - 6.20) < 1e-10);
  assert.ok(Math.abs(e30.windowMax - 7.10) < 1e-10); // excludes day-30 spike (9.99)
  assert.equal(e30.windowMaxDate, endDate);

  const e90 = evaluateCurrencyExtreme({ code: 'USD', displayMode: 'to_base', lookbackDays: 90, series: series90, source: 'local' });
  assert.equal(e90.windowStartDate, '2026-10-02');
  assert.ok(Math.abs(e90.windowMin - 5.50) < 1e-10);
  assert.ok(Math.abs(e90.windowMax - 9.99) < 1e-10); // includes day-30 (9.99), excludes day-90 (8.88)

  // from_base direction inverts min/max properly
  const e30FromBase = evaluateCurrencyExtreme({ code: 'USD', displayMode: 'from_base', lookbackDays: 30, series: series90, source: 'local' });
  assert.ok(Math.abs(e30FromBase.windowMin - (1 / 7.10)) < 1e-10);
  assert.ok(Math.abs(e30FromBase.windowMax - (1 / 6.20)) < 1e-10);

  // systemLarge renders configured 30d range cleanly for 5 currencies
  const cfg30 = parseConfig({ BASE_CURRENCY: 'CNY', CURRENCIES: 'USD,HKD,EUR,JPY,GBP', ALERT_LOOKBACK_DAYS: '30' });
  const w30 = renderWidget(res5, cfg30, 'systemLarge', {
    USD: e30,
    HKD: { status: 'low', lookbackDays: 30, windowAverage: 0.8531, windowMin: 0.848, windowMax: 0.861, currentDate: endDate, source: 'frankfurter' },
    EUR: { status: 'normal', lookbackDays: 30, windowAverage: 7.2043, windowMin: 7.1425, windowMax: 7.289, source: 'frankfurter' },
    JPY: { status: 'unknown', lookbackDays: 30, windowAverage: null, windowMin: null, windowMax: null, source: 'frankfurter' },
    GBP: { status: 'normal', lookbackDays: 30, windowAverage: 8.6198, windowMin: 8.5442, windowMax: 8.712, source: 'frankfurter' },
  });
  assertValidWidgetDsl(w30);
  const w30Text = collectNodeText(w30).join(' ');
  assert.match(w30Text, /近30日区间/);
  assert.match(w30Text, /低 6\.2000 · 均 /);
  assert.match(w30Text, /高 7\.1000/);
  assert.match(w30Text, /低     -- · 均     -- · 高     --/);

  // 8 and 12 currencies remain valid in systemLarge (<=10 uses 2-line unified card, >10 uses compact 1-line)
  const cfg8 = parseConfig({ BASE_CURRENCY: 'CNY', CURRENCIES: 'USD,HKD,EUR,JPY,GBP,AUD,CAD,CHF', ALERT_LOOKBACK_DAYS: '30' });
  const w8 = renderWidget({ ...result, rates: Object.fromEntries(cfg8.currencies.map((c) => [c, 0.15])) }, cfg8, 'systemLarge', { USD: e30 });
  assertValidWidgetDsl(w8);
  assert.equal(w8.children[1].children.length, 8);
  assert.equal(w8.children[1].children[0].direction, 'column');

  const cfg12 = parseConfig({ BASE_CURRENCY: 'CNY', CURRENCIES: 'USD,HKD,EUR,JPY,GBP,AUD,CAD,CHF,SGD,NZD,KRW,THB', ALERT_LOOKBACK_DAYS: '30' });
  const w12 = renderWidget({ ...result, rates: Object.fromEntries(cfg12.currencies.map((c) => [c, 0.15])) }, cfg12, 'systemLarge', { USD: e30 });
  assertValidWidgetDsl(w12);
  assert.equal(w12.children[1].children.length, 12);
  assert.equal(w12.children[1].children[0].direction, 'row');

  // systemMedium 2-column grid (9 currencies caps at 8 stacked 2-line cells)
  const cfg9 = parseConfig({
    BASE_CURRENCY: 'CNY',
    CURRENCIES: 'USD,HKD,EUR,JPY,GBP,AUD,CAD,CHF,SGD',
    ALERT_LOOKBACK_DAYS: '14',
  });
  const res9 = {
    ...result,
    rates: { USD: 0.149, HKD: 1.17, EUR: 0.138, JPY: 24.1, GBP: 0.116, AUD: 0.225, CAD: 0.213, CHF: 0.126, SGD: 0.193 },
  };
  const med9 = renderWidget(res9, cfg9, 'systemMedium', extremeMap);
  assertValidWidgetDsl(med9);
  const gridRows = med9.children[1].children;
  assert.equal(gridRows.length, 4); // 8 cells max in 2-column stacked history layout
  assert.equal(gridRows[0].children[0].direction, 'column');
  const med9Text = collectNodeText(med9).join(' ');
  assert.match(med9Text, /均6\.6800/);
  assert.match(med9Text, /14日高/);
  assert.match(med9Text, /均0\.8600/);
  assert.match(med9Text, /14日低/);
  assert.match(med9Text, /显示 8\/9 种/);

  // accessoryInline (high/normal/unknown), accessoryCircular, and accessoryRectangular
  const inlineHigh = renderWidget(result, cfg, 'accessoryInline', extremeMap);
  assertValidWidgetDsl(inlineHigh);
  assert.match(collectNodeText(inlineHigh).join(' '), /近14日新高·均6\.6800/);

  const inlineNorm = renderWidget(
    result,
    parseConfig({ BASE_CURRENCY: 'CNY', CURRENCIES: 'EUR', ALERT_LOOKBACK_DAYS: '14' }),
    'accessoryInline',
    extremeMap,
  );
  assert.match(collectNodeText(inlineNorm).join(' '), /均7\.2134/);

  const inlineUnknown = renderWidget(
    result,
    parseConfig({ BASE_CURRENCY: 'CNY', CURRENCIES: 'JPY', ALERT_LOOKBACK_DAYS: '14' }),
    'accessoryInline',
    extremeMap,
  );
  assert.match(collectNodeText(inlineUnknown).join(' '), /均--/);

  const circular = renderWidget(result, cfg, 'accessoryCircular', extremeMap);
  assertValidWidgetDsl(circular);

  const rect = renderWidget(result, cfg, 'accessoryRectangular', extremeMap);
  assertValidWidgetDsl(rect);
  const rectText = collectNodeText(rect).join(' ');
  assert.match(rectText, /均6\.6800/);
  assert.match(rectText, /14日高/);
  assert.match(rectText, /均0\.8600/);
  assert.match(rectText, /14日低/);
  for (const row of rect.children.slice(1)) {
    const rateNode = row.children[row.children.length - 1];
    assert.equal(rateNode.font.family, 'Menlo');
    assert.equal(rateNode.textAlign, 'right');
    assert.equal(rateNode.minScale, 0.85);
  }
});

test('loadExtremeMap caches evaluations, mixes Frankfurter + local history, and degrades silently on outage', async () => {
  const nowMs = Date.parse('2026-12-10T09:00:00+08:00');
  const storage = createMemoryStorage();
  const cfg = parseConfig({ BASE_CURRENCY: 'CNY', CURRENCIES: 'USD,TWD', ALERT_LOOKBACK_DAYS: '7' });

  for (const [date, rate] of [
    ['2026-12-04', 4.6],
    ['2026-12-06', 4.55],
    ['2026-12-08', 4.5],
    ['2026-12-10', 4.3],
  ]) {
    await recordLocalHistory({ storage }, 'CNY', date, { TWD: rate });
  }

  let httpCalls = 0;
  const ctx = {
    env: cfg,
    storage,
    http: {
      async get(url) {
        httpCalls += 1;
        assert.match(url, /api\.frankfurter\.dev\/v1\//);
        return createMockResponse(200, {
          amount: 1,
          base: 'CNY',
          rates: {
            '2026-12-04': { USD: 0.15 },
            '2026-12-07': { USD: 0.148 },
            '2026-12-09': { USD: 0.14 },
          },
        });
      },
    },
  };

  // First call fetches Frankfurter once and evaluates TWD from local history
  const map1 = await loadExtremeMap(ctx, cfg, nowMs);
  assert.equal(httpCalls, 1);
  assert.equal(map1.USD.status, 'high');
  assert.equal(map1.USD.source, 'frankfurter');
  assert.equal(map1.TWD.status, 'high');
  assert.equal(map1.TWD.source, 'local');

  // Second call within 6h hits cache (zero HTTP calls)
  const map2 = await loadExtremeMap(ctx, cfg, nowMs + 60_000);
  assert.equal(httpCalls, 1);
  assert.equal(map2.USD.status, 'high');

  // Network outage on empty cache degrades gracefully without throwing
  const emptyMap = await loadExtremeMap({
    storage: createMemoryStorage(),
    http: { async get() { throw new Error('offline'); } },
  }, cfg, nowMs);
  assert.equal(emptyMap.USD.status, 'unknown');
  assert.equal(emptyMap.TWD.status, 'unknown');
});

test('exchange-rate Davflare auth-code sync: cross-device reuse, history merge, 401 fallback, empty local-only, and failure retention', async () => {
  const yamlText = fs.readFileSync(path.join(REPO_ROOT, 'modules/exchange-rate/exchange-rate.yaml'), 'utf8');
  assert.match(yamlText, /^\s+SYNC_CODE:/m);
  assert.match(yamlText, /^\s+SYNC_URL:/m);

  const nowMs = Date.parse('2026-12-20T09:00:00+08:00');
  const syncCode = 'egc_fx_test_12345';
  const syncBaseUrl = 'https://davflare.anixuan.org';
  const syncEnv = { SYNC_CODE: syncCode, SYNC_URL: syncBaseUrl };
  const cfg = parseConfig({ BASE_CURRENCY: 'CNY', CURRENCIES: 'USD,HKD', REFRESH_MINUTES: '60' });

  const remoteRecords = new Map();
  let uploadCount = 0;
  let downloadCount = 0;
  let fxCalls = 0;
  let rejectCode = false;

  const mockHttp = {
    async get(url, options) {
      const parsed = new URL(url);
      if (parsed.origin === syncBaseUrl && parsed.pathname === '/api/egern/sync') {
        downloadCount += 1;
        assert.equal(parsed.searchParams.get('module'), 'exchange-rate');
        const presented = options?.headers?.['X-Egern-Code'] || '';
        assert.equal(options?.headers?.Authorization, `Bearer ${presented}`);
        if (rejectCode || presented !== syncCode) {
          return { status: 401, text: async () => JSON.stringify({ ok: false, error: 'invalid_code' }) };
        }
        const raw = remoteRecords.get('exchange-rate');
        return raw
          ? { status: 200, text: async () => raw }
          : { status: 404, text: async () => JSON.stringify({ ok: false }) };
      }
      throw new Error(`Unexpected GET ${url}`);
    },
    async post(url, options) {
      const parsed = new URL(url);
      if (parsed.origin === syncBaseUrl && parsed.pathname === '/api/egern/sync') {
        uploadCount += 1;
        const bodyStr = String(options?.body || '');
        assert.doesNotMatch(bodyStr, new RegExp(syncCode));
        const bodyObj = JSON.parse(bodyStr);
        remoteRecords.set('exchange-rate', JSON.stringify({
          ok: true,
          module: 'exchange-rate',
          updatedAt: new Date(nowMs).toISOString(),
          meta: bodyObj.meta,
          data: bodyObj.data,
        }));
        return { status: 200, text: async () => JSON.stringify({ ok: true }) };
      }
      throw new Error(`Unexpected POST ${url}`);
    },
  };

  const fakeProvider = [PROVIDERS[0]];
  const fakeFxPayload = {
    result: 'success',
    base_code: 'CNY',
    time_last_update_unix: Math.floor(nowMs / 1000),
    time_last_update_utc: 'Sun, 20 Dec 2026 00:00:00 +0000',
    rates: { USD: 0.14, HKD: 1.09 },
  };

  // Device A fetches live rates -> uploads cache & history
  const deviceAStorage = createMemoryStorage();
  const resA = await loadRates(
    {
      env: syncEnv,
      storage: deviceAStorage,
      http: {
        ...mockHttp,
        async get(url, opts) {
          if (String(url).startsWith(syncBaseUrl)) return mockHttp.get(url, opts);
          fxCalls += 1;
          return { status: 200, json: async () => fakeFxPayload };
        },
      },
    },
    cfg,
    nowMs,
    fakeProvider,
  );
  assert.equal(resA.status, 'live');
  assert.equal(fxCalls, 1);
  assert.equal(uploadCount, 1);

  // Isolated empty Device B reuses fresh synced cache with 0 FX provider calls and gets history
  const deviceBStorage = createMemoryStorage();
  const dlBeforeB = downloadCount;
  const resB = await loadRates(
    { env: syncEnv, storage: deviceBStorage, http: mockHttp },
    cfg,
    nowMs + 5 * 60_000,
    fakeProvider,
  );
  assert.equal(fxCalls, 1);
  assert.equal(downloadCount, dlBeforeB + 1);
  assert.equal(resB.fromRemoteCache, true);
  assert.equal(resB.rates.USD, 0.14);
  assert.equal(resB.syncConfigured, true);
  assert.equal(resB.syncStatus, 'synced');
  const syncedWidgetJson = JSON.stringify(renderWidget(resB, cfg, 'systemMedium'));
  assert.match(syncedWidgetJson, /Davflare 已同步/);
  assert.doesNotMatch(syncedWidgetJson, new RegExp(syncCode));
  const smallSyncedJson = JSON.stringify(renderWidget(resB, cfg, 'systemSmall'));
  assert.match(smallSyncedJson, /Davflare/);
  const unauthWidgetJson = JSON.stringify(renderWidget({ ...resB, syncStatus: 'unauthorized' }, cfg, 'systemMedium'));
  assert.match(unauthWidgetJson, /Davflare 未授权/);
  const localWidgetJson = JSON.stringify(renderWidget({ ...resB, syncConfigured: false, syncStatus: 'disabled' }, cfg, 'systemMedium'));
  assert.doesNotMatch(localWidgetJson, /Davflare/);
  const histB = await readLocalHistory({ storage: deviceBStorage }, 'CNY');
  assert.equal(histB.length, 1);
  assert.equal(histB[0].date, '2026-12-20');

  // Failed refresh on expired cache preserves remote snapshot (0 uploads on failure)
  const savedRemote = remoteRecords.get('exchange-rate');
  const uploadsBeforeFail = uploadCount;
  const failProvider = [{
    id: 'fail',
    name: 'FailFX',
    shortName: 'FX',
    buildUrl: () => 'https://example.invalid/fail',
    parse: () => { throw new Error('boom'); },
  }];
  const staleRes = await loadRates(
    {
      env: syncEnv,
      storage: deviceBStorage,
      http: {
        ...mockHttp,
        async get(url, opts) {
          if (String(url).startsWith(syncBaseUrl)) return mockHttp.get(url, opts);
          throw new Error('offline');
        },
      },
    },
    cfg,
    nowMs + 3 * 3600_000,
    failProvider,
  );
  assert.equal(staleRes.status, 'cache_stale');
  assert.equal(uploadCount, uploadsBeforeFail);
  assert.equal(remoteRecords.get('exchange-rate'), savedRemote);

  // Empty sync code = pure local (0 Davflare requests)
  const dlBefore = downloadCount;
  await loadRates(
    {
      env: { SYNC_URL: syncBaseUrl },
      storage: createMemoryStorage(),
      http: {
        ...mockHttp,
        async get(url, opts) {
          if (String(url).startsWith(syncBaseUrl)) return mockHttp.get(url, opts);
          return { status: 200, json: async () => fakeFxPayload };
        },
      },
    },
    cfg,
    nowMs,
    fakeProvider,
  );
  assert.equal(downloadCount, dlBefore);
});
