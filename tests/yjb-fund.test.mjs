import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import widget, {
  captureRequest,
  captureAuthResponse,
  parseCapturedToken,
  inspectCacheValidity,
  loadFundData,
  handleHttpStatus,
  handleHttpRefresh,
  pushRemoteCache,
} from '../modules/yjb-fund/yjb-fund.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

const response = (data, status = 200) => ({
  status,
  json: async () => ({ code: 200, data }),
});

function textNodes(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (node.type === 'text') out.push(node);
  Object.values(node).forEach((value) => (Array.isArray(value)
    ? value.forEach((item) => textNodes(item, out))
    : textNodes(value, out)));
  return out;
}

function denseFundRows(widgetNode) {
  return (widgetNode.children || [])
    .filter((child) => child.type === 'stack'
      && child.direction === 'row'
      && child.children?.[0]?.children?.[0]?.text === '●')
    .map((child) => ({
      name: child.children[0].children[1].text,
      dotColor: child.children[0].children[0].textColor,
    }));
}

function storage(seed, failWrites = false) {
  const values = new Map(Object.entries(seed || {}));
  return {
    getJSON: async (key) => values.get(key),
    setJSON: async (key, value) => {
      if (failWrites) throw new Error('storage unavailable');
      values.set(key, value);
    },
    dump: () => values,
  };
}

function liveContext(family = 'systemLarge') {
  const holdings = [
    { fund_id: 101, money: 1000 },
    { fund_id: 102, money: 2000 },
  ];
  return {
    env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: family,
    storage: storage(),
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/')) return response({ list: holdings });
        if (url.includes('/increase-rate')) {
          const id = Number(new URL(url).searchParams.get('fund_id'));
          return response({ weighted_increase_rate: id === 101 ? 1.2 : -0.4, increase_amount: id === 101 ? 12 : -8, market_status: 'open' });
        }
        throw new Error(url);
      },
      post: async (url) => url.includes('/market/v1/fund/batch')
        ? response(holdings.map((holding, index) => ({ fund_id: holding.fund_id, short_name: `基金${index + 1}` })))
        : response([]),
    },
  };
}

async function testFamilies() {
  for (const family of ['systemSmall', 'systemMedium', 'systemLarge', 'systemExtraLarge', 'accessoryRectangular', 'accessoryCircular', 'accessoryInline']) {
    const nodes = textNodes(await widget(liveContext(family)));
    const values = nodes.map((node) => String(node.text));
    assert(values.some((value) => value.includes('当日涨幅')), `${family} missing daily fields`);
    assert(values.some((value) => value.includes('开市')), `${family} missing market status`);
    assert(!values.some((value) => /持有收益|占比|字段上限/.test(value)), `${family} renders removed fields`);
    if (!family.startsWith('accessory')) {
      assert(values.some((value) => value.includes('Token 验证成功')), `${family} missing token status`);
    }
  }
}

async function testClosedStateAndFallbackParsing() {
  let quoteCalls = 0;
  const ctx = {
    env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemLarge',
    storage: storage(),
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/')) return response({ list: [
          { fund_id: 201, money: 1000, market_status: 'closed' },
          { fund_id: 202, money: 1000, market_status: 'closed' },
          { fund_id: 203, market_status: 'closed' },
        ] });
        if (url.includes('/fund/')) {
          quoteCalls += 1;
          return response({});
        }
        throw new Error(url);
      },
      post: async () => response({ result: {
        one: { fund_id: 201, short_name: '休市基金一', day_growth_rate: 1 },
        two: { fund_id: 202, short_name: '休市基金二', day_growth_rate: -1 },
        three: { fund_id: 203, short_name: '无净值基金' },
      } }),
    },
  };
  const nodes = textNodes(await widget(ctx));
  const values = nodes.map((node) => String(node.text));
  const dots = nodes.filter((node) => node.text === '●');
  assert(values.some((value) => value.includes('休市 · 最后成功')));
  assert(values.some((value) => value.includes('Token 验证成功')));
  assert(values.some((value) => value.includes('休市基金一'))
    && values.some((value) => value.includes('休市基金二'))
    && values.some((value) => value.includes('无净值基金')));
  assert.equal(quoteCalls, 0, 'closed market should not request quote fallbacks');
  assert.equal(dots.length, 3);
  assert.deepEqual(dots.map((node) => node.textColor), ['#FF5B5B', '#FF5B5B', '#A9AAB5']);
}

async function testOpenMarketGroupsRowsByDotColor() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date()).map((part) => [part.type, part.value]));
  const today = `${parts.year}-${parts.month}-${parts.day}`;
  const now = new Date().toISOString();
  const holdings = [
    { fund_id: 221, short_name: '延迟一', market_status: 'open' },
    { fund_id: 222, short_name: '实时一', market_status: 'open' },
    { fund_id: 223, short_name: '无数据', market_status: 'open' },
    { fund_id: 224, short_name: '延迟二', market_status: 'open' },
    { fund_id: 225, short_name: '实时二', market_status: 'open' },
  ];
  const liveIds = new Set([222, 225]);
  const ctx = {
    env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemLarge',
    storage: storage(),
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/')) return response({ list: holdings });
        if (url.includes('/increase-rate')) {
          const id = Number(new URL(url).searchParams.get('fund_id'));
          if (id === 223) return response({ market_status: 'open' });
          const amounts = { 221: 4, 222: 2, 224: -2, 225: 5 };
          const percents = { 221: 0.4, 222: 0.2, 224: -0.2, 225: 0.5 };
          return response({
            weighted_increase_rate: percents[id],
            increase_amount: amounts[id],
            market_status: 'open',
            time: now,
            true_valuation_date: liveIds.has(id) ? today : '2000-01-01',
          });
        }
        if (url.includes('/gz-data')) return response({ day: today, list: null });
        if (url.includes('/fund/overview')) return response({});
        if (url.includes('/fund-history-nav')) return response({ list: [] });
        throw new Error(url);
      },
      post: async () => response([]),
    },
  };

  const rows = denseFundRows(await widget(ctx));
  assert.deepEqual(rows.map((row) => row.name), ['实时二', '实时一', '延迟一', '延迟二', '无数据']);
  assert.deepEqual(rows.map((row) => row.dotColor), [
    '#43C89A', '#43C89A', '#FF5B5B', '#FF5B5B', '#A9AAB5',
  ]);

  const inlineValues = textNodes(await widget({ ...ctx, widgetFamily: 'accessoryInline', storage: storage() }))
    .map((node) => String(node.text));
  assert(inlineValues.some((value) => value.includes('实时二')));
  assert(!inlineValues.some((value) => value.includes('实时一')));
}

async function testClosedLatestNavUsesGreenIndicator() {
  const ctx = {
    env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemLarge',
    storage: storage(),
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/')) return response({ list: [
          { fund_id: 211, money: 1000, market_status: 'closed' },
          { fund_id: 212, money: 1000, last_net: 1.12, market_status: 'closed' },
        ] });
        if (url.includes('/increase-rate') || url.includes('/gz-data') || url.includes('/fund/overview') || url.includes('/fund-history-nav')) {
          throw new Error(`closed market should not request quote source: ${url}`);
        }
        throw new Error(url);
      },
      post: async () => response({ result: {
        one: { fund_id: 211, short_name: '已获取净值', nav: 1.2345, market_status: 'closed', day_growth_rate: 0.5 },
        two: { fund_id: 212, short_name: '持仓返回最新净值', market_status: 'closed', day_growth_rate: -0.5 },
      } }),
    },
  };
  const nodes = textNodes(await widget(ctx));
  const dots = nodes.filter((node) => node.text === '●');
  assert.equal(dots.length, 2);
  assert.deepEqual(dots.map((node) => node.textColor), ['#43C89A', '#43C89A']);
}

async function testClosedMarketSortsByIncome() {
  const holdings = [
    { fund_id: 231, short_name: '休市负收益', money: 1000, market_status: 'closed' },
    { fund_id: 232, short_name: '休市高收益', money: 1000, market_status: 'closed' },
    { fund_id: 233, short_name: '休市中收益', money: 1000, market_status: 'closed' },
  ];
  const ctx = {
    env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemLarge',
    storage: storage(),
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/')) return response({ list: holdings });
        if (url.includes('/fund/')) throw new Error(`closed market should not request quote source: ${url}`);
        throw new Error(url);
      },
      post: async () => response({ result: {
        one: { fund_id: 231, short_name: '休市负收益', nav: 1.1, day_growth_rate: -10, market_status: 'closed' },
        two: { fund_id: 232, short_name: '休市高收益', nav: 1.2, day_growth_rate: 20, market_status: 'closed' },
        three: { fund_id: 233, short_name: '休市中收益', nav: 1.15, day_growth_rate: 5, market_status: 'closed' },
      } }),
    },
  };
  const rows = denseFundRows(await widget(ctx));
  assert.deepEqual(rows.map((row) => row.name), ['休市高收益', '休市中收益', '休市负收益']);
}

async function testStorageFailureDoesNotHideData() {
  const ctx = liveContext('systemMedium');
  ctx.storage = storage({}, true);
  const values = textNodes(await widget(ctx)).map((node) => String(node.text));
  assert(values.some((value) => value.includes('基金1')));
  assert(values.some((value) => value.includes('开市')));
  assert(!values.some((value) => value.includes('更新失败')));
}

async function testSourceCircuitBreakerAndBatchFallback() {
  const holdings = Array.from({ length: 5 }, (_, index) => ({
    fund_id: 301 + index,
    short_name: `持仓基金${index + 1}`,
    money: 1000,
  }));
  let rateCalls = 0;
  let estimateCalls = 0;
  const ctx = {
    env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemLarge',
    storage: storage(),
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/')) return response({ list: holdings });
        if (url.includes('/increase-rate')) {
          rateCalls += 1;
          return response({});
        }
        if (url.includes('/gz-data')) {
          estimateCalls += 1;
          return response({ weighted_increase_rate: -0.7, market_status: 'open' });
        }
        throw new Error(url);
      },
      post: async (url) => {
        if (url.includes('/market/v1/fund/batch')) throw new Error('metadata source unavailable');
        throw new Error(url);
      },
    },
  };
  const values = textNodes(await widget(ctx)).map((node) => String(node.text));
  assert.equal(estimateCalls, holdings.length, 'estimate fallback should cover every holding');
  assert(rateCalls < holdings.length * 2, `source circuit breaker did not reduce probes: ${rateCalls}`);
  assert(holdings.every((holding) => values.some((value) => value.includes(holding.short_name))), 'holding names must survive metadata failure');
  assert(values.filter((value) => value.includes('当日涨幅')).length >= holdings.length);
}

async function testAmountOnlyPrimarySource() {
  let estimateCalls = 0;
  const ctx = {
    env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemLarge',
    storage: storage(),
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/')) return response({ list: [{ fund_id: 401, money: 1000, short_name: '金额源基金' }] });
        if (url.includes('/increase-rate')) return response({ increase_amount: 7, market_status: 'open' });
        if (url.includes('/gz-data')) {
          estimateCalls += 1;
          return response({});
        }
        throw new Error(url);
      },
      post: async () => response([]),
    },
  };
  const values = textNodes(await widget(ctx)).map((node) => String(node.text));
  assert(values.some((value) => value.includes('当日涨幅金额 +7.00')));
  assert(values.some((value) => value.includes('开市 · 实时')));
  assert.equal(estimateCalls, 0, 'amount-only primary quote should not trigger fallbacks');
}

async function testTokenConfigurationStates() {
  const missingValues = textNodes(await widget({
    env: { YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemMedium',
    storage: storage(),
    http: { get: async () => response({}), post: async () => response({}) },
  })).map((node) => String(node.text));
  assert(missingValues.some((value) => value.includes('Token 验证失败 · 未配置')));

  const invalidValues = textNodes(await widget({
    env: { YJB_TOKEN: 'expired', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemMedium',
    storage: storage(),
    http: {
      get: async () => ({ status: 401, json: async () => ({ code: 401, message: 'unauthorized' }) }),
      post: async () => response({}),
    },
  })).map((node) => String(node.text));
  assert(invalidValues.some((value) => value.includes('Token 验证失败 · 令牌无效')));
}

async function testQuoteSourceFailureIsVisibleWithCachedValues() {
  const ctx = {
    env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemLarge',
    storage: storage({
      'yjb-fund-widget-cache-v2': {
        rows: [{
          id: '501', name: '缓存基金', dailyChangeAmount: 9.5, dailyChangePct: 0.8,
          dailyChangeIsLive: true, estimateNav: 1.2, lastNav: 1.1,
        }],
        marketStatus: '开市', updatedAt: '11/10 14:00', savedAt: Date.now(),
      },
    }),
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/')) return response({ list: [{ fund_id: 501, short_name: '缓存基金', money: 1000, market_status: 'open' }] });
        if (/increase-rate|gz-data|fund\/overview|fund-history-nav/.test(url)) {
          throw new Error('quote endpoint unavailable');
        }
        throw new Error(url);
      },
      post: async () => response([]),
    },
  };
  const nodes = textNodes(await widget(ctx));
  const values = nodes.map((node) => String(node.text));
  assert(values.some((value) => value.includes('开市 · 行情源请求失败')));
  assert(values.some((value) => value.includes('缓存基金')));
  assert(values.some((value) => value.includes('当日涨幅金额 +9.50')));
  const dot = nodes.find((node) => node.text === '●');
  assert.equal(dot.textColor, '#FF5B5B', 'cached quote must not be marked live');
}

async function testOverviewNestedQuoteFallback() {
  const dateParts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date()).map((part) => [part.type, part.value]));
  const today = `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
  const makeContext = (valuationDate) => ({
    env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemLarge',
    storage: storage(),
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/')) return response({ list: [{ fund_id: 601, short_name: '嵌套估值基金', money: 1000 }] });
        if (url.includes('/increase-rate')) return {
          status: 200, json: async () => ({ code: 1001, message: '暂无持仓重仓股信息' }),
        };
        if (url.includes('/gz-data')) return response({ day: today, list: null });
        if (url.includes('/fund/overview')) return response({
          code: '000601', market_status: 'open', rate: null, nv_info: {
            code: '000601',
            vgszzl: '1.25', vgsz: '1.0125', dwjz: '1.0',
            time: new Date().toISOString(), gztime: today, true_valuation_date: valuationDate,
          },
        });
        throw new Error(url);
      },
      post: async () => response([]),
    },
  });
  const liveNodes = textNodes(await widget(makeContext(today)));
  const liveValues = liveNodes.map((node) => String(node.text));
  assert(liveValues.some((value) => value.includes('开市 · 实时')));
  assert(liveValues.some((value) => value.includes('当日涨幅 +1.25%')));
  assert.equal(liveNodes.find((node) => node.text === '●').textColor, '#43C89A');

  const staleNodes = textNodes(await widget(makeContext('2000-01-01')));
  const staleValues = staleNodes.map((node) => String(node.text));
  assert(staleValues.some((value) => value.includes('开市 · 数据延迟')));
  assert.equal(staleNodes.find((node) => node.text === '●').textColor, '#FF5B5B');
}

async function testSlowQuoteCompletesBeforeFetchDeadline() {
  const ctx = liveContext('systemLarge');
  const originalGet = ctx.http.get;
  ctx.http.get = async (url) => {
    if (url.includes('/increase-rate')) {
      await new Promise((resolve) => setTimeout(resolve, 11000));
      return response({ weighted_increase_rate: 0.6, increase_amount: 6, market_status: 'open' });
    }
    return originalGet(url);
  };
  const values = textNodes(await widget(ctx)).map((node) => String(node.text));
  assert(values.some((value) => value.includes('开市 · 实时')));
  assert(values.some((value) => value.includes('当日涨幅金额 +6.00')));
}

function assertValidDsl(node, nodePath = 'widget') {
  assert(node && typeof node === 'object', `${nodePath}: node must be object`);
  assert(['widget', 'stack', 'text', 'image', 'spacer', 'date'].includes(node.type), `${nodePath}: invalid type ${node.type}`);
  if (node.opacity !== undefined) {
    assert(['text', 'image', 'date'].includes(node.type), `${nodePath}: opacity not allowed on ${node.type}`);
  }
  if (node.borderRadius !== undefined || node.borderWidth !== undefined || node.borderColor !== undefined) {
    assert(['stack', 'image'].includes(node.type), `${nodePath}: border properties not allowed on ${node.type}`);
  }
  if (node.width !== undefined || node.height !== undefined) {
    assert(['stack', 'image'].includes(node.type), `${nodePath}: width/height not allowed on ${node.type}`);
  }
  if (node.backgroundGradient) {
    assert(Array.isArray(node.backgroundGradient.colors) && node.backgroundGradient.colors.length > 0, `${nodePath}: gradient requires colors`);
    if (node.backgroundGradient.stops) {
      assert.equal(node.backgroundGradient.stops.length, node.backgroundGradient.colors.length, `${nodePath}: stops length mismatch`);
    }
  }
  if (node.type === 'text') {
    assert.equal(typeof node.text, 'string', `${nodePath}: text must be string`);
    if (node.maxLines !== undefined) assert(Number.isInteger(node.maxLines) && node.maxLines >= 1, `${nodePath}: invalid maxLines`);
    if (node.minScale !== undefined) assert(node.minScale > 0 && node.minScale <= 1, `${nodePath}: invalid minScale`);
  }
  if (node.type === 'image') {
    assert(typeof node.src === 'string' && (node.src.startsWith('sf-symbol:') || node.src.startsWith('data:')), `${nodePath}: invalid image src`);
  }
  if (node.type === 'stack') {
    assert(Array.isArray(node.children), `${nodePath}: stack.children must be array`);
  }
  if (Array.isArray(node.children)) {
    node.children.forEach((child, index) => assertValidDsl(child, `${nodePath}.children[${index}]`));
  }
}

async function testDslValidityAcrossAllFamilies() {
  for (const family of ['systemSmall', 'systemMedium', 'systemLarge', 'systemExtraLarge', 'accessoryRectangular', 'accessoryCircular', 'accessoryInline']) {
    const tree = await widget(liveContext(family));
    assertValidDsl(tree, family);
  }
}

async function testSummaryVisibilityByFamily() {
  for (const family of ['systemMedium', 'systemLarge', 'systemExtraLarge']) {
    const values = textNodes(await widget(liveContext(family))).map((node) => node.text);
    assert(values.includes('当日涨幅金额'), `${family} should show summary label`);
    assert(values.includes('+4.00'), `${family} should show aggregated summary amount`);
  }
  for (const family of ['systemSmall', 'accessoryRectangular', 'accessoryCircular', 'accessoryInline']) {
    const values = textNodes(await widget(liveContext(family))).map((node) => node.text);
    assert(!values.includes('+4.00'), `${family} should omit header summary amount`);
  }
}

async function testEmptyAndErrorVisualStates() {
  const families = ['systemSmall', 'systemMedium', 'systemLarge', 'accessoryRectangular'];
  const emptyCtx = (family) => ({
    env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: family,
    storage: storage(),
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/')) return response({ list: [] });
        throw new Error(url);
      },
      post: async () => response([]),
    },
  });
  const missingCtx = (family) => ({
    env: { YJB_SIGNING_SECRET: 'test' },
    widgetFamily: family,
    storage: storage(),
    http: { get: async () => response({}), post: async () => response({}) },
  });
  const invalidCtx = (family) => ({
    env: { YJB_TOKEN: 'expired', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: family,
    storage: storage(),
    http: {
      get: async () => ({ status: 401, json: async () => ({ code: 401, message: 'unauthorized' }) }),
      post: async () => response({}),
    },
  });
  const networkErrorCtx = (family) => ({
    env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: family,
    storage: storage(),
    http: {
      get: async () => { throw new Error('network down'); },
      post: async () => response({}),
    },
  });

  for (const family of families) {
    const emptyTree = await widget(emptyCtx(family));
    assertValidDsl(emptyTree, `empty.${family}`);
    assert(textNodes(emptyTree).some((node) => node.text.includes('暂无基金持仓')), `${family} missing empty state`);

    const missingTree = await widget(missingCtx(family));
    assertValidDsl(missingTree, `missing.${family}`);
    const missingTexts = textNodes(missingTree).map((node) => node.text);
    assert(missingTexts.some((value) => value.includes('未配置登录令牌')), `${family} missing token title`);
    if (!family.startsWith('accessory')) {
      assert(missingTexts.some((value) => value.includes('Token 验证失败 · 未配置')), `${family} missing token footer`);
    }

    const invalidTree = await widget(invalidCtx(family));
    assertValidDsl(invalidTree, `invalid.${family}`);
    const invalidTexts = textNodes(invalidTree).map((node) => node.text);
    assert(invalidTexts.some((value) => value.includes('登录令牌已失效')), `${family} missing invalid token title`);
    if (!family.startsWith('accessory')) {
      assert(invalidTexts.some((value) => value.includes('Token 验证失败 · 令牌无效')), `${family} missing invalid token footer`);
    }

    const networkTree = await widget(networkErrorCtx(family));
    assertValidDsl(networkTree, `network.${family}`);
    assert(textNodes(networkTree).some((node) => node.text.includes('network down')), `${family} missing network error message`);
  }
}

async function testDisabledFieldsState() {
  for (const envExtra of [
    { YJB_SHOW_DAILY_CHANGE_AMOUNT: '0', YJB_SHOW_DAILY_CHANGE_PCT: '0' },
    { YJB_MAX_FIELDS: '0' },
  ]) {
    for (const family of ['systemSmall', 'systemMedium', 'systemLarge', 'accessoryRectangular']) {
      const ctx = liveContext(family);
      ctx.env = { ...ctx.env, ...envExtra };
      const tree = await widget(ctx);
      assertValidDsl(tree, `disabled.${family}`);
      assert(textNodes(tree).some((node) => node.text.includes('当日涨幅字段已关闭')), `${family} missing disabled pill`);
    }
  }
}

async function testDenseListAndLongNames() {
  const holdings = Array.from({ length: 10 }, (_, index) => ({
    fund_id: 700 + index,
    short_name: `超长名称基金管理有限公司精选混合型证券投资基金第${index + 1}期`,
    money: 10000,
    market_status: 'open',
  }));
  const makeDenseCtx = (family) => ({
    env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: family,
    storage: storage(),
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/')) return response({ list: holdings });
        if (url.includes('/increase-rate')) {
          const id = Number(new URL(url).searchParams.get('fund_id'));
          const offset = id - 700;
          return response({
            weighted_increase_rate: Number(((5 - offset) * 0.4).toFixed(2)),
            increase_amount: (5 - offset) * 40,
            market_status: 'open',
          });
        }
        throw new Error(url);
      },
      post: async () => response([]),
    },
  });

  for (const family of ['systemMedium', 'systemLarge', 'systemExtraLarge']) {
    const tree = await widget(makeDenseCtx(family));
    assertValidDsl(tree, `dense.${family}`);
    const rows = denseFundRows(tree);
    assert(rows.length >= 4, `${family} should render dense fund rows`);
    assert(rows[0].name.includes('第1期') && rows[1].name.includes('第2期'), `${family} should preserve descending sort order`);
    if (family !== 'systemMedium') {
      assert.equal(rows.length, 10, `${family} should show all 10 rows`);
    }
    for (const node of textNodes(tree)) {
      if (node.text === '●') continue;
      assert.equal(node.maxLines, 1, `${family} dense text "${node.text}" must clamp to 1 line`);
      assert(node.minScale !== undefined && node.minScale <= 0.8, `${family} dense text "${node.text}" must allow scaling`);
    }
  }
}

async function testOptionalWidgetUrl() {
  const withoutUrl = await widget(liveContext('systemMedium'));
  assert.equal(withoutUrl.url, undefined, 'url should be omitted when YJB_WIDGET_URL is unset');

  const ctxWithUrl = liveContext('systemMedium');
  ctxWithUrl.env.YJB_WIDGET_URL = 'https://yangjibao.com';
  const withUrl = await widget(ctxWithUrl);
  assert.equal(withUrl.url, 'https://yangjibao.com', 'url should attach to root widget when configured');
}

async function testEnvNormalizationAndSigningSecretFallback() {
  let receivedAuth = '';
  const ctx = liveContext('systemMedium');
  ctx.env = {
    YJB_TOKEN: '  trimmed-token \n',
    YJB_SIGNING_SECRET: '   ',
    YJB_SHOW_DAILY_CHANGE_AMOUNT: 'false',
    YJB_SHOW_DAILY_CHANGE_PCT: 'true',
  };
  const origGet = ctx.http.get;
  ctx.http.get = async (url, options) => {
    receivedAuth = options?.headers?.Authorization || '';
    return origGet(url, options);
  };
  const tree = await widget(ctx);
  assertValidDsl(tree, 'envNormalization');
  assert.equal(receivedAuth, 'ios:trimmed-token', 'token should be trimmed before auth header construction');
  const texts = textNodes(tree).map((node) => node.text);
  assert(texts.some((value) => value.includes('Token 验证成功')), 'empty YJB_SIGNING_SECRET should fall back to built-in secret');
  assert(texts.some((value) => value.includes('当日涨幅 +1.20%')), 'boolean true toggle should enable pct');
  assert(!texts.some((value) => value.includes('当日涨幅金额 +12.00')), 'boolean false toggle should hide per-fund amount');
}

async function testPrecisionRoundingAndNegativeZero() {
  const ctx = {
    env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemLarge',
    storage: storage(),
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/')) {
          return response({
            list: [
              { fund_id: 751, short_name: '微亏红pct基金', market_status: 'open' },
              { fund_id: 752, short_name: '负零归零基金', market_status: 'open' },
              { fund_id: 753, short_name: '符号金额基金', market_status: 'open' },
            ],
          });
        }
        if (url.includes('/increase-rate')) {
          const id = Number(new URL(url).searchParams.get('fund_id'));
          if (id === 751) return response({ increase_amount: -0.001, weighted_increase_rate: 0.15, market_status: 'open' });
          if (id === 752) return response({ increase_amount: -0.001, weighted_increase_rate: -0.004, market_status: 'open' });
          return response({ increase_amount: '-¥12.34', weighted_increase_rate: '   ', market_status: 'open' });
        }
        if (url.includes('/gz-data') || url.includes('/fund/overview')) return response({});
        if (url.includes('/fund-history-nav')) return response({ list: [] });
        throw new Error(url);
      },
      post: async () => response([]),
    },
  };
  const nodes = textNodes(await widget(ctx));
  const texts = nodes.map((node) => node.text);
  assert(!texts.some((t) => t.includes('-0.00')), 'must never display -0.00');
  assert(texts.some((t) => /当日涨幅金额\s+0\.00 · 当日涨幅\s+\+0\.15%/.test(t)), 'near-zero amount formats cleanly without minus sign');
  const microNode = nodes.find((node) => /当日涨幅\s+\+0\.15%/.test(node.text));
  assert.equal(microNode.textColor, '#FF6B6B', 'positive pct should preserve positive direction when amount rounds to 0.00');
  assert(texts.some((t) => /当日涨幅金额\s+-12\.34 · 当日涨幅\s+--/.test(t)), 'signed currency should parse and blank pct must remain -- instead of 0.00%');
}

async function testShareBasedGainCalculationWithoutDoubleCompounding() {
  const ctx = {
    env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemLarge',
    storage: storage(),
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/')) {
          return response({ list: [{ fund_id: 801, short_name: '份额基金', hold_share: 1000, last_net: 1.0, market_status: 'open' }] });
        }
        if (url.includes('/increase-rate')) {
          return response({ gsz: '1.05', gszzl: '5', last_net: '1.0', market_status: 'open' });
        }
        throw new Error(url);
      },
      post: async () => response([]),
    },
  };
  const texts = textNodes(await widget(ctx)).map((node) => node.text);
  assert(texts.some((t) => t.includes('当日涨幅金额 +50.00')), 'share-based gain must compute 50.00 without double compounding');
  assert(!texts.some((t) => t.includes('+52.50')), 'must not multiply post-gain market value by daily pct');
}

async function testBusinessCode1001DoesNotTripCircuitBreakerOrRetry() {
  const rateCallsById = new Map();
  const holdings = [
    { fund_id: 901, short_name: '债基一', money: 1000, market_status: 'open' },
    { fund_id: 902, short_name: '债基二', money: 1000, market_status: 'open' },
    { fund_id: 903, short_name: '债基三', money: 1000, market_status: 'open' },
    { fund_id: 904, short_name: '股基四', money: 1000, market_status: 'open' },
  ];
  const ctx = {
    env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemLarge',
    storage: storage(),
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/')) return response({ list: holdings });
        if (url.includes('/increase-rate')) {
          const id = Number(new URL(url).searchParams.get('fund_id'));
          rateCallsById.set(id, (rateCallsById.get(id) || 0) + 1);
          if (id === 904) return response({ weighted_increase_rate: 1.5, increase_amount: 15, market_status: 'open' });
          return { status: 200, json: async () => ({ code: 1001, message: '暂无持仓重仓股信息' }) };
        }
        if (url.includes('/gz-data')) return response({ weighted_increase_rate: 0.3, market_status: 'open' });
        throw new Error(url);
      },
      post: async () => response([]),
    },
  };
  const tree = await widget(ctx);
  assert.equal(rateCallsById.get(901), 1, 'code 1001 should not trigger retry');
  assert.equal(rateCallsById.get(902), 1, 'code 1001 should not trigger retry');
  assert.equal(rateCallsById.get(903), 1, 'code 1001 should not trigger retry');
  assert.equal(rateCallsById.get(904), 1, 'code 1001 on 3 funds must not trip circuit breaker for 4th fund');
  const rows = denseFundRows(tree);
  assert.equal(rows[0].name, '股基四');
  assert.equal(rows[0].dotColor, '#43C89A');
}

async function testAccountIdCacheAndInFlightDeduplication() {
  let userAccountCalls = 0;
  let activeAccount = 1;
  const sharedStorage = storage();
  const makeCtx = () => ({
    env: { YJB_TOKEN: 'acc-token', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemLarge',
    storage: sharedStorage,
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) {
          userAccountCalls += 1;
          return response({ list: [{ id: activeAccount }] });
        }
        if (url.includes('/fund-accounts/1/funds')) {
          if (activeAccount !== 1) return { status: 404, json: async () => ({ code: 404, message: 'missing account' }) };
          return response({ list: [{ fund_id: 951, short_name: '账户缓存基金', money: 1000, market_status: 'open' }] });
        }
        if (url.includes('/fund-accounts/2/funds')) {
          return response({ list: [{ fund_id: 952, short_name: '新发现账户基金', money: 1000, market_status: 'open' }] });
        }
        if (url.includes('/increase-rate')) {
          return response({ weighted_increase_rate: 1.0, increase_amount: 10, market_status: 'open' });
        }
        throw new Error(url);
      },
      post: async () => response([]),
    },
  });

  await widget(makeCtx());
  assert.equal(userAccountCalls, 1, 'first run discovers accountId');
  await widget(makeCtx());
  assert.equal(userAccountCalls, 1, 'second run reuses cached accountId without querying /users/v1/user-account');

  activeAccount = 2;
  const expiredCtx = makeCtx();
  expiredCtx.now = new Date(Date.now() + 61_000);
  const thirdTexts = textNodes(await widget(expiredCtx)).map((n) => n.text);
  assert.equal(userAccountCalls, 2, 'stale cached account failure after TTL expiry should re-discover accountId');
  assert(thirdTexts.some((t) => t.includes('新发现账户基金')));
}

async function testAdaptiveRefreshScheduling() {
  const customCtx = liveContext('systemMedium');
  customCtx.env.YJB_REFRESH_SECONDS = '20';
  const beforeCustom = Date.now();
  const customTree = await widget(customCtx);
  const customDelta = (new Date(customTree.refreshAfter).getTime() - beforeCustom) / 1000;
  assert(customDelta >= 18 && customDelta <= 25, `custom refresh should be ~20s, got ${customDelta}s`);

  const partialCtx = {
    env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemMedium',
    storage: storage(),
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/')) {
          return response({
            list: [
              { fund_id: 961, short_name: '实时', money: 1000, market_status: 'open' },
              { fund_id: 962, short_name: '缺失', money: 1000, market_status: 'open' },
            ],
          });
        }
        if (url.includes('/increase-rate')) {
          const id = Number(new URL(url).searchParams.get('fund_id'));
          return id === 961
            ? response({ weighted_increase_rate: 0.5, increase_amount: 5, market_status: 'open' })
            : response({ market_status: 'open' });
        }
        if (url.includes('/gz-data') || url.includes('/fund/overview')) return response({});
        if (url.includes('/fund-history-nav')) return response({ list: [] });
        throw new Error(url);
      },
      post: async () => response([]),
    },
  };
  const beforePartial = Date.now();
  const partialTree = await widget(partialCtx);
  const partialDelta = (new Date(partialTree.refreshAfter).getTime() - beforePartial) / 1000;
  assert(partialDelta >= 28 && partialDelta <= 35, `partial/degraded open market should use fast 30s recovery, got ${partialDelta}s`);
}

async function testLifecycleScopeCancelsPendingWorkOnTimeout() {
  let rateCalls = 0;
  let cacheWrites = 0;
  const realSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn, delay, ...args) => (
    Number(delay) >= 50000
      ? realSetTimeout(fn, 40, ...args)
      : realSetTimeout(fn, delay, ...args)
  );
  try {
    const ctx = {
      env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test' },
      widgetFamily: 'systemMedium',
      storage: {
        getJSON: async () => null,
        setJSON: async () => { cacheWrites += 1; },
      },
      http: {
        get: async (url) => {
          if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
          if (url.includes('/fund-accounts/')) return response({ list: [{ fund_id: 971, money: 1000, market_status: 'open' }] });
          if (url.includes('/increase-rate')) {
            rateCalls += 1;
            return response({});
          }
          return response({});
        },
        post: async () => response([]),
      },
    };
    const tree = await widget(ctx);
    await new Promise((resolve) => realSetTimeout(resolve, 260));
    assertValidDsl(tree, 'timeoutLifecycle');
    assert.equal(rateCalls, 1, 'disposed run scope must cancel retry attempts after deadline');
    assert.equal(cacheWrites, 0, 'timed-out run must not write cache after completion');
  } finally {
    globalThis.setTimeout = realSetTimeout;
  }
}

async function testClosedMarketErrorsAndEmptyStatus() {
  const errCtx = {
    env: { YJB_TOKEN: 'expired', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemMedium',
    storage: storage({
      'yjb-fund-widget-cache-v2': {
        rows: [{ id: '1', name: '休市缓存基金', dailyChangeAmount: 5.2, dailyChangePct: 0.5 }],
        marketStatus: '休市',
        updatedAt: '11/22 15:00',
        savedAt: Date.now(),
      },
    }),
    http: {
      get: async () => ({ status: 401, json: async () => ({ code: 401, message: 'unauthorized' }) }),
      post: async () => response({}),
    },
  };
  const errTexts = textNodes(await widget(errCtx)).map((n) => n.text);
  assert(errTexts.some((t) => t.includes('休市 · 更新失败')), 'closed market error should render 休市 · 更新失败 instead of 休市 · 最后成功');
  assert(!errTexts.some((t) => t.includes('休市 · 最后成功')), 'closed market error must not claim 最后成功');

  const emptyCtx = {
    env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemMedium',
    storage: storage(),
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/')) return response({ list: [] });
        throw new Error(url);
      },
      post: async () => response([]),
    },
  };
  const emptyTree = await widget(emptyCtx);
  const emptyTexts = textNodes(emptyTree).map((n) => n.text);
  assert(emptyTexts.some((t) => t.includes('暂无基金持仓')), 'empty holdings should render 暂无基金持仓');
  assert(emptyTexts.some((t) => t.includes('无持仓')), 'empty holdings status pill should show 无持仓');
}

async function testAuthFailureShortCircuitsCachedAccountAndQuoteFallbacks() {
  let accountLookups = 0;
  const sharedStorage = storage();
  await widget({
    env: { YJB_TOKEN: 'tok', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemMedium',
    storage: sharedStorage,
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) {
          accountLookups += 1;
          return response({ list: [{ id: 1 }] });
        }
        if (url.includes('/fund-accounts/1/funds')) {
          return response({ list: [{ fund_id: 11, short_name: '测试', money: 100, market_status: 'open' }] });
        }
        if (url.includes('/increase-rate')) return response({ weighted_increase_rate: 0.5, market_status: 'open' });
        throw new Error(url);
      },
      post: async () => response([]),
    },
  });
  assert.equal(accountLookups, 1);

  const auth401Tree = await widget({
    env: { YJB_TOKEN: 'tok', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemMedium',
    now: new Date(Date.now() + 61_000),
    storage: sharedStorage,
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) {
          accountLookups += 1;
          return response({ list: [{ id: 1 }] });
        }
        if (url.includes('/fund-accounts/1/funds')) {
          return { status: 401, json: async () => ({ code: 401, message: 'unauthorized' }) };
        }
        throw new Error(url);
      },
      post: async () => response([]),
    },
  });
  assert.equal(accountLookups, 1, 'HTTP 401 on cached account must fail fast without retrying /users/v1/user-account');
  assert(textNodes(auth401Tree).some((n) => n.text.includes('Token 验证失败 · 令牌无效')));

  let fallbackCalls = 0;
  let rateCalls = 0;
  await widget({
    env: { YJB_TOKEN: 'tok2', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemLarge',
    storage: storage(),
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/')) {
          return response({
            list: [
              { fund_id: 21, money: 100, market_status: 'open' },
              { fund_id: 22, money: 100, market_status: 'open' },
              { fund_id: 23, money: 100, market_status: 'open' },
              { fund_id: 24, money: 100, market_status: 'open' },
            ],
          });
        }
        if (url.includes('/increase-rate')) {
          rateCalls += 1;
          return { status: 401, json: async () => ({ code: 401, message: 'unauthorized' }) };
        }
        if (/gz-data|fund\/overview|fund-history-nav/.test(url)) {
          fallbackCalls += 1;
          return response({});
        }
        throw new Error(url);
      },
      post: async () => response([]),
    },
  });
  assert.equal(fallbackCalls, 0, 'HTTP 401 on quote source must short-circuit fallback endpoints');
  assert(rateCalls <= 3, `HTTP 401 should stop probing subsequent funds, got ${rateCalls}`);
}

async function testCrossAccountCacheIsolationAndMissingToken() {
  const sharedStorage = storage();
  await widget({
    env: { YJB_TOKEN: 'token-account-A', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemLarge',
    storage: sharedStorage,
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/1/funds')) return response({ list: [{ fund_id: 31, short_name: '账户A私密基金', money: 5000, market_status: 'open' }] });
        if (url.includes('/increase-rate')) return response({ weighted_increase_rate: 1.5, increase_amount: 75, market_status: 'open' });
        throw new Error(url);
      },
      post: async () => response([]),
    },
  });

  const missingTokenTree = await widget({
    env: { YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemLarge',
    storage: sharedStorage,
    http: { get: async () => response({}), post: async () => response({}) },
  });
  const missingTexts = textNodes(missingTokenTree).map((n) => n.text);
  assert(!missingTexts.some((t) => t.includes('账户A私密基金')), 'missing token must not leak cached holdings');
  assert(missingTexts.some((t) => t.includes('未配置登录令牌')));

  const accountBTree = await widget({
    env: { YJB_TOKEN: 'token-account-B', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemLarge',
    storage: sharedStorage,
    http: {
      get: async () => { throw new Error('network error'); },
      post: async () => response({}),
    },
  });
  const bTexts = textNodes(accountBTree).map((n) => n.text);
  assert(!bTexts.some((t) => t.includes('账户A私密基金')), 'different token must not inherit another token cached holdings');

  const explicitAccountTree = await widget({
    env: { YJB_TOKEN: 'token-account-A', YJB_ACCOUNT_ID: '999', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemLarge',
    storage: sharedStorage,
    http: {
      get: async () => { throw new Error('network error'); },
      post: async () => response({}),
    },
  });
  const explicitTexts = textNodes(explicitAccountTree).map((n) => n.text);
  assert(!explicitTexts.some((t) => t.includes('账户A私密基金')), 'different YJB_ACCOUNT_ID must not inherit cached holdings of account 1');
}

async function testHangingHttpRequestRespectsPerRequestTimeout() {
  const realSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn, delay, ...args) => (
    Number(delay) === 12000
      ? realSetTimeout(fn, 30, ...args)
      : realSetTimeout(fn, delay, ...args)
  );
  try {
    const start = Date.now();
    const tree = await widget({
      env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test' },
      widgetFamily: 'systemMedium',
      storage: storage(),
      http: {
        get: () => new Promise(() => {}),
        post: () => new Promise(() => {}),
      },
    });
    const elapsed = Date.now() - start;
    assert(elapsed < 1000, `per-request timeout should fire well before 55s deadline, elapsed=${elapsed}ms`);
    const texts = textNodes(tree).map((n) => n.text);
    assert(texts.some((t) => t.includes('Token 验证失败 · 请求超时')), 'hanging HTTP call should be reported as 请求超时');
  } finally {
    globalThis.setTimeout = realSetTimeout;
  }
}

async function testBatchMetadataTimestampDoesNotSkipLiveQuote() {
  let increaseRateCalls = 0;
  const tree = await widget({
    env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemLarge',
    storage: storage(),
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/')) {
          return response({
            list: [{ fund_id: 405, short_name: '元数据基金', money: 1000, day_growth_rate: 0.2, market_status: 'open' }],
          });
        }
        if (url.includes('/increase-rate')) {
          increaseRateCalls += 1;
          return response({ weighted_increase_rate: 1.65, increase_amount: 16.5, market_status: 'open' });
        }
        throw new Error(url);
      },
      post: async () => response([{ fund_id: 405, short_name: '元数据基金', update_time: new Date().toISOString() }]),
    },
  });
  assert.equal(increaseRateCalls, 1, 'settled holding rate + batch update_time without live quote fields must still query /increase-rate');
  assert(textNodes(tree).some((n) => n.text.includes('当日涨幅 +1.65%')));
}

async function testHolidayAndTemporaryClosureFallback() {
  const makeNoStatusCtx = (nowIso, envExtra = {}) => ({
    env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test', ...envExtra },
    widgetFamily: 'systemMedium',
    now: nowIso,
    storage: storage(),
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/')) return response({ list: [{ fund_id: 511, short_name: '节假日基金', money: 1000 }] });
        if (url.includes('/increase-rate')) return response({ weighted_increase_rate: 0.4, increase_amount: 4 });
        throw new Error(url);
      },
      post: async () => response([{ fund_id: 511, short_name: '节假日基金', day_growth_rate: 0.4, nav: 1.25 }]),
    },
  });

  // 2026-10-01 is National Day statutory holiday during 10:00 trading hours
  const holidayNow = '2026-10-01T10:00:00+08:00';
  const holidayTree = await widget(makeNoStatusCtx(holidayNow));
  const holidayTexts = textNodes(holidayTree).map((n) => n.text);
  assert(holidayTexts.some((t) => t.includes('休市 · 最后成功')), 'holiday without explicit status should fall back to 休市');
  const holidayDelta = (new Date(holidayTree.refreshAfter).getTime() - new Date(holidayNow).getTime()) / 1000;
  assert.equal(holidayDelta, 900, 'holiday fallback should schedule 900s closed refresh');

  // Pre-market on holiday should NOT wake up at 09:30, whereas pre-market on normal trading day aligns to 09:30 (600s)
  const holidayPremarket = '2026-10-01T09:20:00+08:00';
  const holidayPreTree = await widget(makeNoStatusCtx(holidayPremarket));
  assert.equal((new Date(holidayPreTree.refreshAfter).getTime() - new Date(holidayPremarket).getTime()) / 1000, 900);

  const normalPremarket = '2026-12-02T09:20:00+08:00';
  const normalPreTree = await widget(makeNoStatusCtx(normalPremarket));
  assert.equal((new Date(normalPreTree.refreshAfter).getTime() - new Date(normalPremarket).getTime()) / 1000, 600);

  // Temporary closure via YJB_CLOSED_DATES range on a normal Wednesday 10:00
  const normalTradingNow = '2026-12-02T10:00:00+08:00';
  const rangeClosedTree = await widget(makeNoStatusCtx(normalTradingNow, { YJB_CLOSED_DATES: '2026-12-01..2026-12-03' }));
  assert(textNodes(rangeClosedTree).some((n) => n.text.includes('休市 · 最后成功')), 'YJB_CLOSED_DATES range should mark day closed');
  assert.equal((new Date(rangeClosedTree.refreshAfter).getTime() - new Date(normalTradingNow).getTime()) / 1000, 900);

  // Force closed via YJB_FORCE_CLOSED=1 when API omits status
  const forceClosedTree = await widget(makeNoStatusCtx(normalTradingNow, { YJB_FORCE_CLOSED: '1' }));
  assert(textNodes(forceClosedTree).some((n) => n.text.includes('休市 · 最后成功')));
  assert.equal((new Date(forceClosedTree.refreshAfter).getTime() - new Date(normalTradingNow).getTime()) / 1000, 900);

  // Explicit API open status MUST still win even on a holiday with YJB_FORCE_CLOSED=1
  const explicitOpenTree = await widget({
    env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test', YJB_FORCE_CLOSED: '1' },
    widgetFamily: 'systemMedium',
    now: holidayNow,
    storage: storage(),
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/')) return response({ list: [{ fund_id: 512, short_name: '显式开市', money: 1000, market_status: 'open' }] });
        if (url.includes('/increase-rate')) return response({ weighted_increase_rate: 0.8, increase_amount: 8, market_status: 'open' });
        throw new Error(url);
      },
      post: async () => response([]),
    },
  });
  assert(textNodes(explicitOpenTree).some((n) => n.text.includes('开市 · 实时')), 'explicit API market_status must override holiday/force-closed fallback');
  assert.equal((new Date(explicitOpenTree.refreshAfter).getTime() - new Date(holidayNow).getTime()) / 1000, 60);
}

async function testAuthFailureAndEmptyRefreshBackoff() {
  const tradingNow = '2026-12-02T10:00:00+08:00';
  const missingTree = await widget({
    env: { YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemMedium',
    now: tradingNow,
    storage: storage(),
    http: { get: async () => response({}), post: async () => response({}) },
  });
  assert.equal(
    (new Date(missingTree.refreshAfter).getTime() - new Date(tradingNow).getTime()) / 1000,
    900,
    'missing token should back off to 900s instead of 30s',
  );

  const invalidTree = await widget({
    env: { YJB_TOKEN: 'bad', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemMedium',
    now: tradingNow,
    storage: storage(),
    http: {
      get: async () => ({ status: 401, json: async () => ({ code: 401, message: 'unauthorized' }) }),
      post: async () => response({}),
    },
  });
  assert.equal(
    (new Date(invalidTree.refreshAfter).getTime() - new Date(tradingNow).getTime()) / 1000,
    900,
    'invalid 401 token should back off to 900s instead of 30s',
  );

  const emptyTree = await widget({
    env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: 'systemMedium',
    now: tradingNow,
    storage: storage(),
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/')) return response({ list: [] });
        throw new Error(url);
      },
      post: async () => response([]),
    },
  });
  assert.equal(
    (new Date(emptyTree.refreshAfter).getTime() - new Date(tradingNow).getTime()) / 1000,
    300,
    'open-market empty holdings should back off to 300s',
  );
}

async function testManifest() {
  const yamlPath = path.join(REPO_ROOT, 'modules/yjb-fund/yjb-fund.yaml');
  const jsPath = path.join(REPO_ROOT, 'modules/yjb-fund/yjb-fund.js');
  const yamlText = fs.readFileSync(yamlPath, 'utf8');
  const jsText = fs.readFileSync(jsPath, 'utf8');

  assert.match(yamlText, /^name:\s*养基宝持仓$/m);
  assert.match(yamlText, /^author:\s*Yaniuan$/m);
  assert.match(yamlText, /homepage:\s*https:\/\/github\.com\/Yaniuan\/egern-modules/m);
  assert.match(yamlText, /manual:\s*https:\/\/github\.com\/Yaniuan\/egern-modules\/blob\/main\/modules\/yjb-fund\/README\.md/m);
  assert.doesNotMatch(yamlText, /egern-yjb-widget/);
  assert.match(yamlText, /^mitm:\s*\n\s*hostnames:\s*\n\s*-\s*app-api\.yangjibao\.com/m);
  for (const key of ['YJB_AUTO_CAPTURE', 'YJB_CAPTURE_NOTIFY']) {
    assert.match(yamlText, new RegExp(`^\\s+${key}:`, 'm'));
  }
  const scriptUrls = [...yamlText.matchAll(/script_url:\s*([^\s]+)/g)].map((m) => m[1]);
  assert.equal(scriptUrls.length, 5);
  for (const url of scriptUrls) {
    assert.match(
      url,
      /^https:\/\/raw\.githubusercontent\.com\/Yaniuan\/egern-modules\/main\/modules\/yjb-fund\/yjb-fund\.js(\?v=[^\s]+)?$/,
    );
  }
  assert.match(yamlText, /MODE:\s*capture-request/);
  assert.match(yamlText, /MODE:\s*capture-auth-response/);
  assert.match(yamlText, /MODE:\s*http-status/);
  assert.match(yamlText, /MODE:\s*http-refresh/);
  assert.match(yamlText, /\(\?!__egern\/\)/);

  const scriptName = yamlText.match(/-\s+generic:\s*\n\s*name:\s*([^\n]+)/)?.[1]?.trim();
  const widgetScriptName = yamlText.match(/widgets:\s*\n\s*-\s*name:[^\n]+\n\s*script_name:\s*([^\n]+)/)?.[1]?.trim();
  assert.equal(scriptName, 'yjb-fund');
  assert.equal(widgetScriptName, scriptName);
  assert.doesNotMatch(jsText, /from\s+['"]node:/);
  assert.doesNotMatch(jsText, /require\s*\(/);
}

async function testMitmAutoCaptureAndWidgetReuse() {
  const secretToken = 'yjb-secret-jwt-token-9876543210';
  const rotatedToken = 'yjb-rotated-jwt-token-1122334455';
  const store = storage();
  const notices = [];

  // 1) Token parser rejects placeholders/whitespace/too-short strings
  assert.equal(parseCapturedToken('ios: '), '');
  assert.equal(parseCapturedToken('<在本机填写养基宝登录令牌>'), '');
  assert.equal(parseCapturedToken('ios:short'), '');
  assert.equal(parseCapturedToken(`ios:${secretToken}`), secretToken);
  assert.equal(parseCapturedToken(`Bearer ${secretToken}`), secretToken);

  // 2) Unauthenticated request without Authorization header does nothing silently
  await captureRequest({
    env: { MODE: 'capture-request' },
    storage: store,
    request: { url: 'https://app-api.yangjibao.com/market/v1/public', headers: {} },
    notify: (n) => notices.push(n),
  });
  assert.equal(notices.length, 0);
  assert.equal(await store.getJSON('yjb-fund-auth-v1'), undefined);

  // 3) Malformed Authorization header triggers clear failure notice, stores nothing, never reports success
  await widget({
    env: { MODE: 'capture-request' },
    storage: store,
    request: {
      url: 'https://app-api.yangjibao.com/position/v1/static/fund-accounts/886/funds',
      headers: { Authorization: 'ios: ' },
    },
    notify: (n) => notices.push(n),
  });
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /捕获失败/);
  assert.equal(await store.getJSON('yjb-fund-auth-v1'), undefined);

  // 4) Valid authenticated App request captures token + accountId, dedupes repeat notices, never leaks token
  await widget({
    env: { MODE: 'capture-request' },
    storage: store,
    request: {
      url: 'https://app-api.yangjibao.com/position/v1/static/fund-accounts/886/funds',
      headers: { Authorization: `ios:${secretToken}` },
    },
    notify: (n) => notices.push(n),
  });
  const savedAuth = await store.getJSON('yjb-fund-auth-v1');
  assert.equal(savedAuth.token, secretToken);
  assert.equal(savedAuth.accountId, '886');
  assert.equal(savedAuth.status, 'valid');
  assert.equal(notices.length, 2);
  assert.match(notices[1].title, /自动获取成功/);
  assert.doesNotMatch(JSON.stringify(notices), new RegExp(secretToken));

  // Repeat request with same token does not re-notify
  await captureRequest({
    env: { MODE: 'capture-request' },
    storage: store,
    request: {
      url: 'https://app-api.yangjibao.com/position/v1/static/fund-accounts/886/funds',
      headers: { Authorization: `ios:${secretToken}` },
    },
    notify: (n) => notices.push(n),
  });
  assert.equal(notices.length, 2);

  // 5) Widget executes without manual YJB_TOKEN, reusing captured token and captured accountId directly
  const seenUrls = [];
  const seenAuthHeaders = [];
  const autoTree = await widget({
    env: {},
    widgetFamily: 'systemMedium',
    storage: store,
    http: {
      get: async (url, opts) => {
        seenUrls.push(url);
        seenAuthHeaders.push(opts.headers.Authorization);
        if (url.includes('/fund-accounts/886/funds')) {
          return response({ list: [{ fund_id: 301, money: 5000 }] });
        }
        if (url.includes('/increase-rate')) {
          return response({ weighted_increase_rate: 1.5, increase_amount: 75, market_status: 'open' });
        }
        throw new Error(`unexpected GET: ${url}`);
      },
      post: async () => response([{ fund_id: 301, short_name: '自动捕获基金' }]),
    },
  });
  assert(seenUrls.some((u) => u.includes('/fund-accounts/886/funds')));
  assert(!seenUrls.some((u) => u.includes('/users/v1/user-account')), 'should reuse captured accountId directly');
  assert(seenAuthHeaders.every((h) => h === `ios:${secretToken}`));
  const autoText = textNodes(autoTree).map((n) => n.text).join(' ');
  assert.match(autoText, /自动捕获基金/);
  assert.match(autoText, /Token 验证成功/);
  assert.doesNotMatch(JSON.stringify(autoTree), new RegExp(secretToken));

  // 6) Manual env.YJB_TOKEN overrides captured token
  const manualOverrideToken = 'manual-override-token-000111222';
  const overrideAuthHeaders = [];
  await widget({
    env: { YJB_TOKEN: manualOverrideToken },
    widgetFamily: 'systemMedium',
    storage: store,
    http: {
      get: async (url, opts) => {
        overrideAuthHeaders.push(opts.headers.Authorization);
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 999 }] });
        if (url.includes('/fund-accounts/999/funds')) return response({ list: [] });
        throw new Error(url);
      },
      post: async () => response([]),
    },
  });
  assert(overrideAuthHeaders.every((h) => h === `ios:${manualOverrideToken}`));

  // 7) capture-auth-response saves token, preserves raw body string, and rejects non-2xx/error responses
  const rawLoginSuccess = JSON.stringify({
    code: 200,
    data: { token: rotatedToken, account_id: '902' },
  });
  const passthroughOk = await widget({
    env: { MODE: 'capture-auth-response' },
    storage: store,
    request: { url: 'https://app-api.yangjibao.com/users/v1/login' },
    response: {
      status: 200,
      text: async () => rawLoginSuccess,
    },
    notify: (n) => notices.push(n),
  });
  assert.equal(passthroughOk.body, rawLoginSuccess);
  const rotatedAuth = await store.getJSON('yjb-fund-auth-v1');
  assert.equal(rotatedAuth.token, rotatedToken);
  assert.equal(rotatedAuth.accountId, '902');
  assert.doesNotMatch(JSON.stringify(notices), new RegExp(rotatedToken));

  const rawLoginFail = JSON.stringify({ code: 401, message: 'invalid sms code' });
  const failNoticesBefore = notices.length;
  const passthroughFail = await captureAuthResponse({
    env: { MODE: 'capture-auth-response' },
    storage: store,
    request: { url: 'https://app-api.yangjibao.com/users/v1/login' },
    response: {
      status: 401,
      text: async () => rawLoginFail,
    },
    notify: (n) => notices.push(n),
  });
  assert.equal(passthroughFail.body, rawLoginFail);
  assert.equal((await store.getJSON('yjb-fund-auth-v1')).token, rotatedToken, 'failed auth response must not overwrite valid token');
  assert.equal(notices.length, failNoticesBefore + 1);
  assert.match(notices[notices.length - 1].title, /获取失败/);

  // 8) Storage write failure reports explicit error instead of false success
  const failWriteStore = storage({}, true);
  const failWriteNotices = [];
  await captureRequest({
    env: { MODE: 'capture-request' },
    storage: failWriteStore,
    request: {
      url: 'https://app-api.yangjibao.com/users/v1/user-account',
      headers: { Authorization: `ios:${secretToken}` },
    },
    notify: (n) => failWriteNotices.push(n),
  });
  assert.equal(failWriteNotices.length, 1);
  assert.match(failWriteNotices[0].title, /保存失败/);
  assert.doesNotMatch(failWriteNotices[0].title, /成功/);

  // 9) YJB_AUTO_CAPTURE=false disables capture
  const disabledStore = storage();
  const disabledNotices = [];
  await captureRequest({
    env: { MODE: 'capture-request', YJB_AUTO_CAPTURE: 'false' },
    storage: disabledStore,
    request: {
      url: 'https://app-api.yangjibao.com/users/v1/user-account',
      headers: { Authorization: `ios:${secretToken}` },
    },
    notify: (n) => disabledNotices.push(n),
  });
  assert.equal(await disabledStore.getJSON('yjb-fund-auth-v1'), undefined);
  assert.equal(disabledNotices.length, 0);

  // 10) When auto-captured token returns 401, widget marks auth record invalid and surfaces clear error state
  const invalidationStore = storage({
    'yjb-fund-auth-v1': { token: rotatedToken, tokenHash: 'h', accountId: '902', status: 'valid' },
  });
  const expiredTree = await widget({
    env: {},
    widgetFamily: 'systemMedium',
    storage: invalidationStore,
    http: {
      get: async () => response({ message: 'unauthorized' }, 401),
      post: async () => response([]),
    },
  });
  assert.equal((await invalidationStore.getJSON('yjb-fund-auth-v1')).status, 'invalid');
  const expiredText = textNodes(expiredTree).map((n) => n.text).join(' ');
  assert.match(expiredText, /登录令牌已失效/);
  assert.doesNotMatch(JSON.stringify(expiredTree), new RegExp(rotatedToken));
}

async function testTypographyAndAlignmentAcrossFamilies() {
  function assertNoFlex(node, nodePath = 'widget') {
    assert.equal(node.flex, undefined, `${nodePath}: must not use flex (WidgetKit vertical clipping risk)`);
    if (Array.isArray(node.children)) {
      node.children.forEach((child, idx) => assertNoFlex(child, `${nodePath}.children[${idx}]`));
    }
  }

  const holdings = [
    { fund_id: 901, money: 100000, short_name: '超大额增长精选混合基金' },
    { fund_id: 902, money: 2000, short_name: '债券稳健A' },
    { fund_id: 903, money: 5000, short_name: '纳斯达克科技指数联接' },
    { fund_id: 904, money: 1000, short_name: '货币增强' },
  ];
  const makeCtx = (family, list = holdings) => ({
    env: { YJB_TOKEN: 'test', YJB_SIGNING_SECRET: 'test' },
    widgetFamily: family,
    storage: storage(),
    http: {
      get: async (url) => {
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/')) return response({ list });
        if (url.includes('/increase-rate')) {
          const id = Number(new URL(url).searchParams.get('fund_id'));
          if (id === 901) return response({ weighted_increase_rate: 1.2, increase_amount: 1200.5, market_status: 'open' });
          if (id === 902) return response({ weighted_increase_rate: -0.4, increase_amount: -8, market_status: 'open' });
          if (id === 903) return response({ weighted_increase_rate: 0.01, increase_amount: 0.5, market_status: 'open' });
          return response({ market_status: 'open' });
        }
        throw new Error(url);
      },
      post: async (url) => url.includes('/market/v1/fund/batch')
        ? response(list.map((h) => ({ fund_id: h.fund_id, short_name: h.short_name })))
        : response([]),
    },
  });

  // 1) All 7 families (dense 4-holding + empty state) have zero flex and Menlo on numeric metrics
  for (const family of ['systemSmall', 'systemMedium', 'systemLarge', 'systemExtraLarge', 'accessoryRectangular', 'accessoryCircular', 'accessoryInline']) {
    const tree = await widget(makeCtx(family));
    assertValidDsl(tree, `align.${family}`);
    assertNoFlex(tree, `align.${family}`);

    const emptyTree = await widget(makeCtx(family, []));
    assertValidDsl(emptyTree, `align.empty.${family}`);
    assertNoFlex(emptyTree, `align.empty.${family}`);

    const nodes = textNodes(tree);
    if (family === 'systemMedium' || family === 'systemLarge' || family === 'systemExtraLarge') {
      const summaryAmt = nodes.find((n) => n.text === '+1193.00');
      assert(summaryAmt, `${family}: missing summary amount`);
      assert.equal(summaryAmt.font.family, 'Menlo', `${family}: summary amount must use Menlo`);
      assert.equal(summaryAmt.textAlign, 'right', `${family}: summary amount must align right`);

      const rowNodes = (tree.children || []).filter(
        (c) => c.type === 'stack' && c.direction === 'row' && c.children?.[0]?.children?.[0]?.text === '●',
      );
      assert.equal(rowNodes.length, 4, `${family}: expected 4 dense rows`);
      const metricInfo = rowNodes.map((r) => {
        assert.equal(r.alignItems, 'center', `${family}: dense row must vertically center`);
        assert.equal(r.children[1].type, 'spacer', `${family}: dense row must separate name & metric with spacer`);
        const pill = r.children[2];
        assert(Number.isFinite(pill.width) && pill.width > 0, `${family}: dense pill must use fixed uniform width`);
        assert.equal(pill.children[0].type, 'spacer', `${family}: dense pill must right-align text via spacer`);
        const metricNode = pill.children[1];
        assert.equal(metricNode.font.family, 'Menlo', `${family}: metric pill must use Menlo`);
        assert.equal(metricNode.textAlign, 'right', `${family}: metric pill must align right`);
        assert(metricNode.minScale <= 0.8 && metricNode.minScale >= 0.7, `${family}: metric pill minScale should avoid over-shrinking`);
        assert(r.children[0].children[1].minScale >= 0.8, `${family}: fund name minScale should avoid uneven micro-shrinking`);
        return { size: metricNode.font.size, width: pill.width, len: metricNode.text.length, padY: r.padding[0] };
      });
      // Every dense row shares identical font size, identical pill width, AND identical padded Menlo string length
      assert(metricInfo.every((m) => m.size === metricInfo[0].size), `${family}: metric font sizes must match`);
      assert(metricInfo.every((m) => m.width === metricInfo[0].width), `${family}: dense pill widths must match`);
      assert(metricInfo.every((m) => m.len === metricInfo[0].len), `${family}: dense metric strings must be column-padded to equal length`);
    } else if (family === 'systemSmall' || family === 'accessoryRectangular' || family === 'accessoryCircular') {
      const metricNodes = nodes.filter((n) => /当日涨幅/.test(n.text));
      assert(metricNodes.length > 0, `${family}: missing metric nodes`);
      for (const m of metricNodes) {
        assert.equal(m.font.family, 'Menlo', `${family}: metric "${m.text}" must use Menlo`);
      }
    }
  }

  // 2) Continuous adaptive vertical fill: 4 rows fill with larger padding/gap than 11 rows (10 visible + overflow)
  const manyHoldings = Array.from({ length: 11 }, (_, idx) => ({
    fund_id: 920 + idx,
    money: 1000 * (idx + 1),
    short_name: idx === 3 ? '易方达中债7-10年期国开行债券指数A' : `基金测试${idx + 1}`,
  }));
  const large4 = await widget(makeCtx('systemLarge', holdings));
  const large11 = await widget(makeCtx('systemLarge', manyHoldings));
  const rows4 = (large4.children || []).filter((c) => c.type === 'stack' && c.direction === 'row' && c.children?.[0]?.children?.[0]?.text === '●');
  const rows11 = (large11.children || []).filter((c) => c.type === 'stack' && c.direction === 'row' && c.children?.[0]?.children?.[0]?.text === '●');
  assert(rows4[0].padding[0] > rows11[0].padding[0], '4-row Large widget must expand row padding to fill widget height');
  assert(large4.gap > large11.gap, '4-row Large widget must expand row gap to fill widget height');
  assert(rows11[0].padding[0] >= 4, '11-row Large widget should still pad rows cleanly to fill height');

  // 2) systemMedium regular (2-holding) layout also aligns with Menlo, spacer, and zero flex
  const regularMed = await widget(makeCtx('systemMedium', holdings.slice(0, 2)));
  assertValidDsl(regularMed, 'align.systemMedium.regular');
  assertNoFlex(regularMed, 'align.systemMedium.regular');
  const regRows = (regularMed.children || []).filter(
    (c) => c.type === 'stack' && c.direction === 'row' && c.children?.[0]?.children?.[0]?.text === '●',
  );
  assert.equal(regRows.length, 2, 'systemMedium regular should render 2 rows');
  for (const r of regRows) {
    assert.equal(r.alignItems, 'center');
    assert.equal(r.children[1].type, 'spacer');
    assert.equal(r.children[2].alignItems, 'end');
    const amtNode = r.children[2].children[0];
    const pctNode = r.children[2].children[1].children[0];
    assert.equal(amtNode.font.family, 'Menlo');
    assert.equal(amtNode.textAlign, 'right');
    assert.equal(pctNode.font.family, 'Menlo');
    assert.equal(pctNode.textAlign, 'right');
    assert.doesNotMatch(amtNode.text, /\s{2,}/, 'preserve exact single-space copy');
    assert.doesNotMatch(pctNode.text, /\s{2,}/, 'preserve exact single-space copy');
  }
}

await testManifest();
await testMitmAutoCaptureAndWidgetReuse();
await testFamilies();
await testClosedStateAndFallbackParsing();
await testOpenMarketGroupsRowsByDotColor();
await testClosedLatestNavUsesGreenIndicator();
await testClosedMarketSortsByIncome();
await testStorageFailureDoesNotHideData();
await testSourceCircuitBreakerAndBatchFallback();
await testAmountOnlyPrimarySource();
await testTokenConfigurationStates();
await testQuoteSourceFailureIsVisibleWithCachedValues();
await testOverviewNestedQuoteFallback();
await testSlowQuoteCompletesBeforeFetchDeadline();
await testDslValidityAcrossAllFamilies();
await testSummaryVisibilityByFamily();
await testEmptyAndErrorVisualStates();
await testDisabledFieldsState();
await testDenseListAndLongNames();
await testOptionalWidgetUrl();
await testEnvNormalizationAndSigningSecretFallback();
await testPrecisionRoundingAndNegativeZero();
await testShareBasedGainCalculationWithoutDoubleCompounding();
await testBusinessCode1001DoesNotTripCircuitBreakerOrRetry();
await testAccountIdCacheAndInFlightDeduplication();
await testAdaptiveRefreshScheduling();
await testLifecycleScopeCancelsPendingWorkOnTimeout();
await testClosedMarketErrorsAndEmptyStatus();
await testAuthFailureShortCircuitsCachedAccountAndQuoteFallbacks();
await testCrossAccountCacheIsolationAndMissingToken();
await testHangingHttpRequestRespectsPerRequestTimeout();
await testBatchMetadataTimestampDoesNotSkipLiveQuote();
await testHolidayAndTemporaryClosureFallback();
await testAuthFailureAndEmptyRefreshBackoff();
async function testUnifiedCacheValidityAndRefetchFlow() {
  const secretToken = 'secret-yjb-token-unified-ttl-123456';
  const store = storage();
  let httpCalls = 0;
  let shouldFail = false;
  let currentMoney = 12.5;
  let currentPct = 1.25;

  const makeCtx = (extra = {}) => ({
    env: { YJB_TOKEN: secretToken, YJB_SIGNING_SECRET: 'test', YJB_REFRESH_SECONDS: '60', ...(extra.env || {}) },
    widgetFamily: extra.widgetFamily || 'systemMedium',
    now: extra.now,
    request: extra.request,
    storage: store,
    respond: extra.respond || ((payload) => payload),
    http: {
      get: async (url) => {
        httpCalls += 1;
        if (shouldFail) throw new Error(`upstream boom ${secretToken}`);
        if (url.includes('/users/v1/user-account')) return response({ list: [{ id: 1 }] });
        if (url.includes('/fund-accounts/')) return response({ list: [{ fund_id: 101, money: 1000, market_status: 'open' }] });
        if (url.includes('/increase-rate')) {
          return response({ weighted_increase_rate: currentPct, increase_amount: currentMoney, market_status: 'open' });
        }
        throw new Error(url);
      },
      post: async (url) => {
        httpCalls += 1;
        if (shouldFail) throw new Error(`upstream boom ${secretToken}`);
        return url.includes('/market/v1/fund/batch')
          ? response([{ fund_id: 101, short_name: '统一缓存基金' }])
          : response([]);
      },
    },
  });

  // 1) Initial widget run fetches live data and writes expiresAt / ttlSeconds / dataStatus
  const t0 = new Date();
  const w1 = await widget(makeCtx({ now: t0 }));
  assert(httpCalls > 0, 'initial run should fetch live data');
  const saved1 = await store.getJSON('yjb-fund-widget-cache-v2');
  assert(saved1 && Number.isFinite(saved1.expiresAt) && saved1.expiresAt > t0.getTime(), 'cache must store future expiresAt');
  assert.equal(saved1.dataStatus, 'live');
  assert(textNodes(w1).some((n) => n.text.includes('+12.50')));

  // 2) Before expiry: widget AND web status reuse cache with ZERO HTTP requests
  const callsAfterInitial = httpCalls;
  const freshNow = new Date(saved1.expiresAt - 5000);
  const wFresh = await widget(makeCtx({ now: freshNow }));
  assert.equal(httpCalls, callsAfterInitial, 'fresh widget run must reuse cache without HTTP requests');
  assert(textNodes(wFresh).some((n) => n.text.includes('+12.50')));

  const statusFreshJson = await handleHttpStatus(makeCtx({
    now: freshNow,
    request: { url: 'https://app-api.yangjibao.com/__egern/status?format=json', headers: {} },
  }));
  assert.equal(httpCalls, callsAfterInitial, 'fresh web status must reuse cache without HTTP requests');
  const parsedFresh = JSON.parse(statusFreshJson.body);
  assert.equal(parsedFresh.fromCache, true);
  assert.equal(parsedFresh.isExpired, false);
  assert.equal(parsedFresh.dataStatus, 'live');
  assert.equal(parsedFresh.rows[0].dailyChangeAmount, '+12.50');
  assert.doesNotMatch(statusFreshJson.body, new RegExp(secretToken));

  const statusFreshHtml = await handleHttpStatus(makeCtx({
    now: freshNow,
    request: { url: 'https://app-api.yangjibao.com/__egern/status', headers: { Accept: 'text/html' } },
  }));
  assert.match(statusFreshHtml.body, /复用有效缓存/);
  assert.match(statusFreshHtml.body, /数据日期/);
  assert.match(statusFreshHtml.body, /\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/);
  assert.doesNotMatch(statusFreshHtml.body, new RegExp(secretToken));

  // 3) After expiry: web status shows expired + refetch link WITHOUT fetching
  const expiredNow = new Date(saved1.expiresAt + 5000);
  const validity = inspectCacheValidity(saved1, {
    token: secretToken,
    base: 'https://app-api.yangjibao.com',
    configuredAccountId: '',
    nowMs: expiredNow.getTime(),
  });
  assert.equal(validity.isFresh, false);
  assert.equal(validity.isExpired, true);

  const statusExpiredHtml = await handleHttpStatus(makeCtx({
    now: expiredNow,
    request: { url: 'https://app-api.yangjibao.com/__egern/status', headers: { Accept: 'text/html' } },
  }));
  assert.equal(httpCalls, callsAfterInitial, 'passive web status must not fetch when expired');
  assert.match(statusExpiredHtml.body, /数据已过期/);
  assert.match(statusExpiredHtml.body, /\/__egern\/refresh/);
  assert.doesNotMatch(statusExpiredHtml.body, new RegExp(secretToken));

  // 4) Failed refetch (web + widget) preserves last successful data, does NOT advance expiresAt, and keeps expired status
  shouldFail = true;
  const origExpiresAt = saved1.expiresAt;
  const origUpdatedAt = saved1.updatedAt;
  const refreshFailRes = await handleHttpRefresh(makeCtx({
    now: expiredNow,
    request: { url: 'https://app-api.yangjibao.com/__egern/refresh', headers: { Accept: 'text/html' } },
  }));
  assert(httpCalls > callsAfterInitial, 'manual refresh must attempt refetch');
  assert.match(refreshFailRes.body, /重新抓取失败/);
  assert.match(refreshFailRes.body, /数据仍已过期/);
  assert.match(refreshFailRes.body, /\+12\.50/);
  assert.doesNotMatch(refreshFailRes.body, new RegExp(secretToken));

  const savedAfterFail = await store.getJSON('yjb-fund-widget-cache-v2');
  assert.equal(savedAfterFail.expiresAt, origExpiresAt, 'failed refetch must not extend expiresAt');
  assert.equal(savedAfterFail.updatedAt, origUpdatedAt, 'failed refetch must not overwrite updatedAt');

  const wExpiredFail = await widget(makeCtx({ now: expiredNow, widgetFamily: 'systemLarge' }));
  const wExpiredTexts = textNodes(wExpiredFail).map((n) => n.text);
  assert(wExpiredTexts.some((t) => t.includes('数据已过期')), 'widget must explicitly display expired state on failed refetch');
  assert(wExpiredTexts.some((t) => t.includes('__egern/refresh')), 'widget notice must prompt refetch endpoint');
  assert(wExpiredTexts.some((t) => t.includes('+12.50')), 'widget must retain last successful data');
  assert(!wExpiredTexts.some((t) => t.includes('开市 · 实时')), 'widget must not label failed expired data as live');

  // 5) Successful refetch updates cache, data, updatedAt, expiresAt, and syncs widget + web status
  shouldFail = false;
  currentMoney = 28.8;
  currentPct = 2.88;
  const refreshOkJson = await handleHttpRefresh(makeCtx({
    now: new Date(expiredNow.getTime() + 1000),
    request: { url: 'https://app-api.yangjibao.com/__egern/refresh?format=json', headers: {} },
  }));
  const parsedOk = JSON.parse(refreshOkJson.body);
  assert.equal(parsedOk.ok, true);
  assert.equal(parsedOk.isExpired, false);
  assert.equal(parsedOk.fromCache, false);
  assert.equal(parsedOk.rows[0].dailyChangeAmount, '+28.80');
  assert(parsedOk.expiresAt > origExpiresAt, 'successful refetch must advance expiresAt');

  const callsAfterRecovery = httpCalls;
  const wRecovered = await widget(makeCtx({ now: new Date(parsedOk.expiresAt - 2000) }));
  assert.equal(httpCalls, callsAfterRecovery, 'recovered widget run should reuse updated cache');
  assert(textNodes(wRecovered).some((n) => n.text.includes('+28.80')));
  const statusRecovered = await loadFundData(makeCtx({ now: new Date(parsedOk.expiresAt - 2000) }), {
    forceRefresh: false,
    allowNetwork: false,
  });
  assert.equal(httpCalls, callsAfterRecovery);
  assert.equal(statusRecovered.isExpired, false);
  assert.equal(statusRecovered.rows[0].dailyChangeAmount, 28.8);
}

async function testDavflareAuthCodeSync() {
  const yamlText = fs.readFileSync(path.join(REPO_ROOT, 'modules/yjb-fund/yjb-fund.yaml'), 'utf8');
  assert.match(yamlText, /^\s+YJB_SYNC_CODE:/m);
  assert.match(yamlText, /^\s+YJB_SYNC_URL:/m);

  const syncCode = 'egc_yjb_test_12345';
  const syncBaseUrl = 'https://davflare.anixuan.org';
  const remoteRecords = new Map();
  let uploadCount = 0;
  let downloadCount = 0;
  let yjbCalls = 0;
  let failYjb = false;
  let rejectCode = false;

  const makeStore = () => {
    const map = new Map();
    return {
      async getJSON(k) { return map.has(k) ? structuredClone(map.get(k)) : null; },
      async setJSON(k, v) { map.set(k, structuredClone(v)); },
      async get(k) { return map.has(k) ? map.get(k) : null; },
      async set(k, v) { map.set(k, v); },
    };
  };

  const makeHttp = () => ({
    async get(url, options) {
      const parsed = new URL(url);
      if (parsed.origin === syncBaseUrl && parsed.pathname === '/api/egern/sync') {
        downloadCount += 1;
        assert.equal(parsed.searchParams.get('module'), 'yjb-fund');
        const presented = options?.headers?.['X-Egern-Code'] || '';
        assert.equal(options?.headers?.Authorization, `Bearer ${presented}`);
        if (rejectCode || presented !== syncCode) {
          return { status: 401, text: async () => JSON.stringify({ ok: false, error: 'invalid_code' }) };
        }
        const raw = remoteRecords.get('yjb-fund');
        return raw
          ? { status: 200, text: async () => raw }
          : { status: 404, text: async () => JSON.stringify({ ok: false }) };
      }
      yjbCalls += 1;
      if (failYjb) throw new Error('network error');
      if (url.includes('/users/v1/user-account')) {
        return response({ list: [{ id: 1 }] });
      }
      if (url.includes('/fund-accounts/')) {
        return response({ list: [{ fund_id: 101, money: 1000 }] });
      }
      if (url.includes('/increase-rate')) {
        return response({ weighted_increase_rate: 1.5, increase_amount: 15, market_status: 'open' });
      }
      return response({});
    },
    async post(url, options) {
      const parsed = new URL(url);
      if (parsed.origin === syncBaseUrl && parsed.pathname === '/api/egern/sync') {
        uploadCount += 1;
        const bodyStr = String(options?.body || '');
        assert.doesNotMatch(bodyStr, new RegExp(syncCode));
        const bodyObj = JSON.parse(bodyStr);
        remoteRecords.set('yjb-fund', JSON.stringify({
          ok: true,
          module: 'yjb-fund',
          updatedAt: new Date(nowMs).toISOString(),
          meta: bodyObj.meta,
          data: bodyObj.data,
        }));
        return { status: 200, text: async () => JSON.stringify({ ok: true }) };
      }
      if (url.includes('/market/v1/fund/batch')) {
        return response([{ fund_id: 101, short_name: '测试基金A' }]);
      }
      return response({});
    },
  });

  const nowMs = Date.parse('2026-12-20T02:00:00.000Z'); // Monday-like check; cache TTL fresh regardless
  const syncEnv = { YJB_SYNC_CODE: syncCode, YJB_SYNC_URL: syncBaseUrl };
  const phoneStore = makeStore();
  const phoneHttp = makeHttp();

  // Phone captures token via MITM -> uploads auth
  await captureRequest({
    env: syncEnv,
    storage: phoneStore,
    http: phoneHttp,
    notify() {},
    request: {
      url: 'https://app-api.yangjibao.com/assets/list?account_id=acc-1',
      headers: { Authorization: 'ios:yjb-phone-token-xyz' },
    },
  });
  assert.equal(uploadCount, 1);

  // Phone fetches fresh holdings -> uploads cache + auth
  const phoneData = await loadFundData({
    env: syncEnv,
    storage: phoneStore,
    http: phoneHttp,
    now: new Date(nowMs),
  }, { forceRefresh: true, allowNetwork: true });
  assert.equal(phoneData.rows.length, 1);
  assert.equal(uploadCount, 2);
  const yjbCallsAfterPhone = yjbCalls;

  // Isolated empty desktop reuses valid synced cache with 0 YJB calls & backfills token
  const desktopStore = makeStore();
  const desktopData = await loadFundData({
    env: syncEnv,
    storage: desktopStore,
    http: makeHttp(),
    now: new Date(nowMs + 5000),
  }, { forceRefresh: false, allowNetwork: true });
  assert.equal(yjbCalls, yjbCallsAfterPhone);
  assert.equal(downloadCount, 1);
  assert.equal(desktopData.fromCache, true);
  assert.equal(desktopData.rows.length, 1);
  assert.equal(desktopData.tokenState.status, 'success');
  assert.equal(Number.isFinite(desktopData.tokenState.verifiedAt), true);
  assert.equal(desktopData.syncState.configured, true);
  assert.equal(desktopData.syncState.status, 'synced');
  const desktopWidget = await widget({
    env: syncEnv,
    storage: desktopStore,
    http: makeHttp(),
    widgetFamily: 'systemLarge',
    now: new Date(nowMs + 5000),
  });
  const desktopWidgetText = JSON.stringify(desktopWidget);
  assert.match(desktopWidgetText, /Token 验证成功/);
  assert.doesNotMatch(desktopWidgetText, /Token 未验证/);
  assert.match(desktopWidgetText, /Davflare 已同步/);
  assert.doesNotMatch(desktopWidgetText, new RegExp(syncCode));
  const localOnlyWidget = await widget({
    env: {},
    storage: desktopStore,
    http: makeHttp(),
    widgetFamily: 'systemLarge',
    now: new Date(nowMs + 5000),
  });
  assert.doesNotMatch(JSON.stringify(localOnlyWidget), /Davflare/);
  assert.equal((await desktopStore.getJSON('yjb-fund-auth-v1')).token, 'yjb-phone-token-xyz');

  // Failed forced refresh preserves remote snapshot (0 uploads on failure)
  const savedRemote = remoteRecords.get('yjb-fund');
  const uploadsBeforeFail = uploadCount;
  failYjb = true;
  await loadFundData({
    env: syncEnv,
    storage: desktopStore,
    http: makeHttp(),
    now: new Date(nowMs + 10_000),
  }, { forceRefresh: true, allowNetwork: true });
  assert.equal(uploadCount, uploadsBeforeFail);
  assert.equal(remoteRecords.get('yjb-fund'), savedRemote);
  failYjb = false;

  // 401 unauthorized gracefully falls back without throwing
  rejectCode = true;
  await loadFundData({
    env: syncEnv,
    storage: makeStore(),
    http: makeHttp(),
    now: new Date(nowMs),
  }, { forceRefresh: false, allowNetwork: false });
  rejectCode = false;

  // Empty sync code = pure local (0 Davflare requests)
  const dlBefore = downloadCount;
  await loadFundData({
    env: { YJB_SYNC_URL: syncBaseUrl },
    storage: makeStore(),
    http: makeHttp(),
    now: new Date(nowMs),
  }, { forceRefresh: false, allowNetwork: false });
  assert.equal(downloadCount, dlBefore);

  // Invalid auth record must not be uploaded to Davflare
  const uploadsBeforeInvalid = uploadCount;
  const invalidAuthRes = await pushRemoteCache(
    { env: syncEnv, storage: makeStore(), http: makeHttp() },
    null,
    { token: 'revoked-token-123', status: 'invalid', capturedAt: nowMs },
    nowMs,
  );
  assert.equal(invalidAuthRes.uploaded, false);
  assert.equal(invalidAuthRes.reason, 'empty_payload');
  assert.equal(uploadCount, uploadsBeforeInvalid);
}

async function testUnifiedCaptureUpdateAndBurstDedup() {
  const store = storage();
  const notices = [];
  const ctx = { env: { MODE: 'capture-request' }, storage: store, notify: (n) => notices.push(n) };
  const t1 = 'yjb-token-first-111222333';
  const t2 = 'yjb-token-second-444555666';

  // 1) 首次抓取
  await captureRequest({
    ...ctx,
    request: { url: 'https://app-api.yangjibao.com/position/v1/static/fund-accounts/101/funds', headers: { Authorization: `ios:${t1}` } },
  });
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /自动获取成功/);
  assert.doesNotMatch(JSON.stringify(notices), /yjb-token-first-111222333/);

  // 2) 重复相同 token + accountId 静默（请求头和登录响应均静默）
  await captureRequest({
    ...ctx,
    request: { url: 'https://app-api.yangjibao.com/position/v1/static/fund-accounts/101/funds', headers: { Authorization: `ios:${t1}` } },
  });
  await captureAuthResponse({
    env: { MODE: 'capture-auth-response' },
    storage: store,
    request: { url: 'https://app-api.yangjibao.com/users/v1/login' },
    response: { status: 200, text: async () => JSON.stringify({ code: 200, data: { token: t1, account_id: '101' } }) },
    notify: (n) => notices.push(n),
  });
  assert.equal(notices.length, 1);

  // 3) 短时间并发重复更新只通知 1 次且标题为已更新
  await Promise.all([
    captureRequest({
      ...ctx,
      request: { url: 'https://app-api.yangjibao.com/position/v1/static/fund-accounts/101/funds', headers: { Authorization: `ios:${t2}` } },
    }),
    captureRequest({
      ...ctx,
      request: { url: 'https://app-api.yangjibao.com/position/v1/static/fund-accounts/101/funds', headers: { Authorization: `ios:${t2}` } },
    }),
  ]);
  assert.equal(notices.length, 2);
  assert.match(notices[1].title, /已更新/);
  assert.equal((await store.getJSON('yjb-fund-auth-v1')).token, t2);
  assert.doesNotMatch(JSON.stringify(notices), /yjb-token-second-444555666/);

  // 4) accountId 变更触发已更新
  await captureAuthResponse({
    env: { MODE: 'capture-auth-response' },
    storage: store,
    request: { url: 'https://app-api.yangjibao.com/users/v1/login' },
    response: { status: 200, text: async () => JSON.stringify({ code: 200, data: { token: t2, account_id: '202' } }) },
    notify: (n) => notices.push(n),
  });
  assert.equal(notices.length, 3);
  assert.match(notices[2].title, /已更新/);
  assert.equal((await store.getJSON('yjb-fund-auth-v1')).accountId, '202');

  // 5) 无效登录响应不覆盖已有有效数据且不误报成功/更新
  await captureAuthResponse({
    env: { MODE: 'capture-auth-response' },
    storage: store,
    request: { url: 'https://app-api.yangjibao.com/users/v1/login' },
    response: { status: 500, text: async () => JSON.stringify({ code: 500, message: 'err' }) },
    notify: (n) => notices.push(n),
  });
  assert.equal((await store.getJSON('yjb-fund-auth-v1')).token, t2);
  assert.match(notices[notices.length - 1].title, /失败/);
}

async function testWidgetAndWebAuthValidityConsistency() {
  const nowMs = Date.parse('2026-12-23T10:00:00+08:00');
  const invalidAuthStore = storage({
    'yjb-fund-auth-v1': { token: 'old-invalid-tok', tokenHash: 'h1', accountId: '101', status: 'invalid', invalidatedAt: nowMs - 60_000 },
  });
  const invalidWidget = await widget({ env: {}, widgetFamily: 'systemMedium', storage: invalidAuthStore, now: nowMs });
  const invalidHtml = (await handleHttpStatus({ env: {}, storage: invalidAuthStore, now: nowMs, respond: (p) => p, request: { url: 'https://app-api.yangjibao.com/__egern/status', headers: { Accept: 'text/html' } } })).body;
  const invalidJson = JSON.parse((await handleHttpStatus({ env: {}, storage: invalidAuthStore, now: nowMs, respond: (p) => p, request: { url: 'https://app-api.yangjibao.com/__egern/status?format=json' } })).body);
  assert.match(JSON.stringify(invalidWidget), /已失效/);
  assert.match(invalidHtml, /登录令牌已失效/);
  assert.equal(invalidJson.authExpired, true);
  assert.match(invalidJson.authStatusLabel, /已失效/);

  // 网络错误不得将已捕获令牌标记为已失效
  const netErrStore = storage({
    'yjb-fund-auth-v1': { token: 'still-valid-tok', tokenHash: 'h2', accountId: '101', status: 'valid' },
  });
  const netErrWidget = await widget({
    env: {},
    widgetFamily: 'systemMedium',
    storage: netErrStore,
    now: nowMs,
    http: {
      get: async () => { throw new Error('network timeout'); },
      post: async () => { throw new Error('network timeout'); },
    },
  });
  assert.equal((await netErrStore.getJSON('yjb-fund-auth-v1')).status, 'valid');
  assert.doesNotMatch(JSON.stringify(netErrWidget), /登录令牌已失效/);
  const netErrJson = JSON.parse((await handleHttpStatus({ env: {}, storage: netErrStore, now: nowMs, respond: (p) => p, request: { url: 'https://app-api.yangjibao.com/__egern/status?format=json' } })).body);
  assert.equal(netErrJson.authExpired, false);
}

await testTypographyAndAlignmentAcrossFamilies();
await testUnifiedCacheValidityAndRefetchFlow();
await testDavflareAuthCodeSync();
await testUnifiedCaptureUpdateAndBurstDedup();
await testWidgetAndWebAuthValidityConsistency();
console.log('PASS: all 37 test suites passed (families, dot grouping, precision/rounding, 1001/401 isolation, cache isolation, per-request timeout, holiday/closure fallback, adaptive refresh, lifecycle scope, typography/alignment, unified cache/refetch, Davflare auth-code sync, unified capture update/burst dedup, widget/web auth validity, DSL validity)');
