import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import hubMain, {
  parseEnabledModules,
  parseUtilityModules,
  parseMarketModules,
  loadHubSnapshot,
  computeHubRefreshAfter,
  buildHubWidget,
  handleHttpStatus,
} from '../modules/checkin-hub/checkin-hub.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

function createStorage(initial = {}) {
  const kv = new Map(Object.entries(initial));
  return {
    get(key) {
      return kv.has(key) ? kv.get(key) : null;
    },
    set(key, value) {
      kv.set(key, value);
    },
    getJSON(key) {
      if (!kv.has(key)) return null;
      const v = kv.get(key);
      return typeof v === 'string' ? JSON.parse(v) : structuredClone(v);
    },
    setJSON(key, value) {
      kv.set(key, structuredClone(value));
    },
  };
}

function assertNoFlex(node) {
  assert.equal(node.flex, undefined);
  if (Array.isArray(node.children)) node.children.forEach(assertNoFlex);
}

test('checkin-hub manifest follows repo conventions and is zero-MITM pure JS', () => {
  const yamlPath = path.join(REPO_ROOT, 'modules/checkin-hub/checkin-hub.yaml');
  const jsPath = path.join(REPO_ROOT, 'modules/checkin-hub/checkin-hub.js');
  const yamlText = fs.readFileSync(yamlPath, 'utf8');
  const jsText = fs.readFileSync(jsPath, 'utf8');

  assert.match(yamlText, /^name:\s*"?综合任务总览"?$/m);
  assert.match(yamlText, /^author:\s*"?Yaniuan"?$/m);
  assert.match(yamlText, /homepage:\s*"?https:\/\/github\.com\/Yaniuan\/egern-modules"?/m);
  assert.match(
    yamlText,
    /manual:\s*"?https:\/\/github\.com\/Yaniuan\/egern-modules\/blob\/main\/modules\/checkin-hub\/README\.md"?/m,
  );
  assert.doesNotMatch(yamlText, /^mitm:/m);

  const scriptUrls = [...yamlText.matchAll(/script_url:\s*"?([^"\s]+)"?/g)].map((m) => m[1]);
  assert.equal(scriptUrls.length, 2);
  for (const url of scriptUrls) {
    assert.match(
      url,
      /^https:\/\/raw\.githubusercontent\.com\/Yaniuan\/egern-modules\/main\/modules\/checkin-hub\/checkin-hub\.js(\?v=[^\s]+)?$/,
    );
  }
  assert.match(yamlText, /http:\/\/checkin-hub\\\\\.egern/);
  assert.match(yamlText, /MODE:\s*"http-status"/);

  for (const key of [
    'CHECKIN_HUB_MODULES',
    'CHECKIN_HUB_UTILITY_MODULES',
    'CHECKIN_HUB_MARKET_MODULES',
    'CHECKIN_HUB_TITLE',
    'CHECKIN_HUB_SYNC_CODE',
    'CHECKIN_HUB_SYNC_URL',
    'CHECKIN_HUB_RANDOM_WINDOW',
  ]) {
    assert.match(yamlText, new RegExp(`^\\s+${key}:`, 'm'));
  }

  assert.match(yamlText, /^widgets:/m);
  assert.match(yamlText, /-\s+name:\s*"综合任务总览"\s*\n\s+script_name:\s*"综合任务总览"/);
  assert.doesNotMatch(jsText, /from\s+['"]node:/);
  assert.doesNotMatch(jsText, /require\s*\(/);
});

test('local-only mode aggregates all 11 checkin modules with 0 HTTP calls, zero flex, and zero secret leaks', async () => {
  const nowMs = Date.parse('2026-12-20T09:30:00+08:00');
  const todayIso = new Date(nowMs - 60_000).toISOString();
  const storage = createStorage({
    'hetune.access_token': 'secret-hetune-tok',
    'hetune.last_success': { at: todayIso, date: '2026-12-20', ok: true, message: '今日签到成功，到账 $0.42' },
    'huazhu.cookies': { userToken: 'secret-hz-tok' },
    'huazhu.last_success': { at: todayIso, date: '2026-12-20', ok: true, message: '今日签到成功' },
    'huazhu.last_stats': { memberPoint: 120, yearSignInCount: 8 },
    'jd.cookies': { pt_key: 'secret-jd-key', pt_pin: 'secret-jd-pin' },
    'jd.last_success': { at: todayIso, date: '2026-12-20', ok: true, message: '京豆 +5' },
    'jd.last_stats': { jingBeans: 350 },
    'pdd.token': 'secret-pdd-tok',
    'pdd.uid': '123456',
    'pdd.last_success': { at: todayIso, date: '2026-12-20', ok: true, message: '打卡成功' },
    'pdd.last_stats': { point: 180, days: 4, lightCur: 2, lightTarget: 3 },
    'taobao.hbqd.cookies': { cookie2: 'secret-tb-c2', sgcookie: 'secret-tb-sg' },
    'taobao.hbqd.last_success': { at: todayIso, date: '2026-12-20', ok: true, message: '今日签到成功' },
    'taobao.hbqd.last_stats': { amount: 39200, cashValue: '3.92' },
    'bili.cookies': { SESSDATA: 'secret-bili-s', bili_jct: 'secret-bili-j' },
    'bili.last_success': { at: todayIso, date: '2026-12-20', ok: true, message: 'Lv6' },
    'bili.last_stats': { level: 6, money: 500 },
    'tieba.bduss': 'secret-tieba-b',
    'tieba.last_success': { at: todayIso, date: '2026-12-20', ok: true, message: 'ok' },
    'tieba.last_stats': { total: 5, signed: 2, already: 3 },
    'v2ex.cookies': { A2: 'secret-v2-a2' },
    'v2ex.last_success': { at: todayIso, date: '2026-12-20', ok: true, message: 'ok' },
    'v2ex.last_stats': { days: 10 },
    'weibo.params': { gsid: 'secret-wb-g' },
    'weibo.last_success': { at: todayIso, date: '2026-12-20', ok: true, message: 'ok' },
    'weibo.last_stats': { total: 4, signed: 1, already: 3 },
    'cloud189.access_token': 'secret-c189-at',
    'cloud189.last_success': { at: todayIso, date: '2026-12-20', ok: true, message: '个人 +120M' },
    'cloud189.last_stats': { bonusMb: 120, usedBytes: 1024, totalBytes: 100 * 1024 * 1024 * 1024 },
    'netease.cookies': { musicU: 'secret-ne-u', csrf: 'secret-ne-c' },
    'netease.last_success': { at: todayIso, date: '2026-12-20', ok: true, message: '云贝 +10' },
    'netease.last_stats': { yunbeiDone: true, yunbeiNum: 10 },
  });

  let httpCalls = 0;
  const ctx = {
    env: {},
    storage,
    http: { async get() { httpCalls += 1; throw new Error('should not fetch when sync code is empty'); } },
  };

  const snap = await loadHubSnapshot(ctx, nowMs);
  assert.equal(httpCalls, 0);
  assert.equal(snap.syncStatus, 'disabled');
  assert.equal(snap.allDone, true);
  assert.equal(snap.checkedInCount, 11);
  assert.equal(snap.totalCount, 11);
  assert.equal(snap.validDataCount, 11);
  assert.equal(snap.dataStatusLabel, '凭据有效');
  assert.equal(snap.dataStatusTone, 'ok');
  for (const item of snap.items) {
    assert.equal(item.dataStatus, 'valid');
    assert.equal(item.dataStatusLabel, '有效');
  }
  assert.equal(snap.badgeLabel, '11/11 已签');
  assert.equal(snap.badgeTone, 'ok');
  assert.equal(computeHubRefreshAfter(nowMs, snap), new Date('2026-12-21T00:05:00+08:00').toISOString());

  for (const family of [
    'accessoryInline',
    'accessoryCircular',
    'accessoryRectangular',
    'systemSmall',
    'systemMedium',
    'systemLarge',
    'systemExtraLarge',
  ]) {
    const widget = await buildHubWidget({ ...ctx, widgetFamily: family }, nowMs);
    assert.equal(widget.type, 'widget');
    assertNoFlex(widget);
    const json = JSON.stringify(widget);
    assert.doesNotMatch(json, /secret-hetune-tok|secret-hz-tok|secret-jd-key|secret-pdd-tok|secret-tb-c2|secret-c189-at|secret-ne-u/);
    if (family === 'systemMedium' || family === 'systemLarge') {
      assert.match(json, /河图/);
      assert.match(json, /华住会/);
      assert.match(json, /京东/);
      assert.match(json, /拼多多/);
      assert.match(json, /淘宝红包/);
      assert.match(json, /天翼云盘/);
      assert.match(json, /\+120M/);
      assert.match(json, /网易云音乐/);
      assert.match(json, /\+10云贝/);
      assert.match(json, /39200元宝/);
      assert.match(json, /350京豆/);
      assert.match(json, /180积分/);
      assert.match(json, /120积分/);
      assert.match(json, /\$0\.42/);
      assert.match(json, /凭据有效/);
      // 校验固定列宽对齐（名称 / 数据状态 / 签到状态列宽在所有行完全一致）
      const rows = widget.children[1].children;
      const expectedWidths = family === 'systemLarge' ? [66, 42, 46] : [54, 42, 48];
      for (const row of rows) {
        const fixedWidths = row.children.filter((c) => typeof c.width === 'number' && c.children?.length > 0).map((c) => c.width);
        assert.deepEqual(fixedWidths, expectedWidths);
      }
    }
    if (family === 'systemSmall') {
      const rows = widget.children[1].children;
      for (const row of rows) {
        const fixedWidths = row.children.filter((c) => typeof c.width === 'number' && c.children?.length > 0).map((c) => c.width);
        assert.deepEqual(fixedWidths, [46, 30, 36]);
      }
    }
    if (family === 'accessoryRectangular') {
      const rows = widget.children.slice(1, 5);
      for (const row of rows) {
        const fixedWidths = row.children.filter((c) => typeof c.width === 'number' && c.children?.length > 0).map((c) => c.width);
        assert.deepEqual(fixedWidths, [42, 28, 34]);
      }
      assert.doesNotMatch(JSON.stringify(widget), /工具任务/);
    }
  }

  const defaultOut = await hubMain(ctx);
  assert.equal(defaultOut.type, 'widget');
});

test('Davflare auth-code cross-device mode aggregates the default checkin and utility modules onto isolated empty desktop without leaking secrets', async () => {
  const nowMs = Date.parse('2026-12-20T09:40:00+08:00');
  const todayIso = new Date(nowMs - 120_000).toISOString();
  const syncCode = 'egc_hub_test_code_999';
  const syncBaseUrl = 'https://davflare.anixuan.org';
  const remote = {
    'hetune-checkin': {
      ok: true,
      meta: { hasAuth: true },
      data: { version: 1, lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: '今日签到成功，到账 $0.50' }, accessToken: 'never-leak-hetune' },
    },
    'huazhu-checkin': {
      ok: true,
      meta: { hasAuth: true },
      data: { version: 1, lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: '今日已签' }, lastStats: { memberPoint: 200, yearSignInCount: 10 }, cookies: { userToken: 'never-leak-hz' } },
    },
    'jd-checkin': {
      ok: true,
      meta: { hasAuth: true },
      data: { version: 1, lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: '京豆 +6' }, lastStats: { jingBeans: 420 }, cookies: { pt_key: 'never-leak-jd' } },
    },
    'pdd-checkin': {
      ok: true,
      meta: { hasAuth: true },
      data: { version: 1, lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: '打卡成功' }, lastStats: { point: 260, days: 5 }, pddAuth: { token: 'never-leak-pdd' } },
    },
    'taobao-hbqd-checkin': {
      ok: true,
      meta: { hasAuth: true },
      data: { version: 1, lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: '今日签到成功' }, lastStats: { amount: 40000, cashValue: '4.00' }, cookies: { cookie2: 'never-leak-tb' } },
    },
    'bili-checkin': { ok: true, meta: { hasAuth: true }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: 'ok' }, lastStats: { level: 6, money: 500 } } },
    'tieba-checkin': { ok: true, meta: { hasAuth: true }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: 'ok' }, lastStats: { total: 5, signed: 5 } } },
    'v2ex-checkin': { ok: true, meta: { hasAuth: true }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: 'ok' }, lastStats: { days: 10 } } },
    'weibo-checkin': { ok: true, meta: { hasAuth: true }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: 'ok' }, lastStats: { total: 3, signed: 3 } } },
    'cloud189-checkin': { ok: true, meta: { hasAuth: true }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: '个人 +100M' }, lastStats: { bonusMb: 100, usedBytes: 0, totalBytes: 2 * 1024 ** 4 }, tokens: { accessToken: 'never-leak-c189' } } },
    'netease-checkin': { ok: true, meta: { hasAuth: true }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: '云贝 +5' }, lastStats: { yunbeiDone: true, yunbeiNum: 5 }, cookies: { musicU: 'never-leak-ne' } } },
    'laoniangjiu-checkin': { ok: true, meta: { hasAuth: true }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: '签到成功 +5 积分' }, lastStats: { points: 120, signDays: 6 }, auth: { token: 'never-leak-lnj' } } },
    'dnshe-renew': { ok: true, meta: { hasAuth: false }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-19', at: '2026-12-19T08:00:00.000Z', message: '续期检查完成' }, lastStats: { total: 2, renewed: 0, skipped: 2, failed: 0, minDaysLeft: 45 }, apiKey: 'never-leak-dnshe' } },
    'leigod-pause': { ok: true, meta: { hasAuth: false }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-19', at: '2026-12-19T22:00:00.000Z', message: '已暂停' }, lastStats: { paused: true, pauseStatusId: 4 }, accountToken: 'never-leak-leigod' } },
    'ezviz-capture': { ok: true, meta: { hasAuth: false }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-19', at: '2026-12-19T18:00:00.000Z', message: '抓拍完成' }, lastStats: { serial: 'CAM01', channelNo: 1 }, accessToken: 'never-leak-ezviz' } },
    'yjb-fund': { ok: true, meta: { hasAuth: true, summary: '2 只基金' }, data: { version: 1, auth: { token: 'never-leak-yjb-tok' }, cache: { rows: [{ dailyChangeAmount: 12.3 }, { dailyChangeAmount: -2.1 }], savedAt: nowMs, marketStatus: 'open', dataStatus: 'live' } } },
    'exchange-rate': { ok: true, meta: { hasAuth: false, summary: 'CNY · 5 币种 · ER' }, data: { version: 1, caches: { CNY: { base: 'CNY', rates: { USD: 0.14, EUR: 0.13, JPY: 21, HKD: 1.09, GBP: 0.11 }, sourceShortName: 'ER', rateDate: '2026-12-20', fetchedAt: nowMs } } } },
  };

  let fetchedModules = [];
  let rejectCode = false;
  const mockHttp = {
    async get(url, options) {
      const parsed = new URL(url);
      assert.equal(parsed.origin, syncBaseUrl);
      assert.equal(parsed.pathname, '/api/egern/sync');
      assert.equal(options?.headers?.Authorization, `Bearer ${syncCode}`);
      assert.equal(options?.headers?.['X-Egern-Code'], syncCode);
      const mod = parsed.searchParams.get('module');
      fetchedModules.push(mod);
      if (rejectCode) {
        return { status: 401, text: async () => JSON.stringify({ ok: false, error: 'invalid_code' }) };
      }
      return { status: 200, text: async () => JSON.stringify(remote[mod]) };
    },
  };

  const desktopStorage = createStorage();
  const widget = await buildHubWidget({
    env: { CHECKIN_HUB_SYNC_CODE: syncCode, CHECKIN_HUB_SYNC_URL: syncBaseUrl },
    widgetFamily: 'systemMedium',
    storage: desktopStorage,
    http: mockHttp,
  }, nowMs);

  assert.equal(fetchedModules.length, 49);
  const json = JSON.stringify(widget);
  assert.match(json, /12\/12 已签/);
  assert.match(json, /3\/3 正常/);
  assert.match(json, /2\/2 正常/);
  assert.match(json, /工具与自动化/);
  assert.match(json, /DNSHE 续期/);
  assert.match(json, /雷神暂停/);
  assert.match(json, /萤石抓拍/);
  assert.match(json, /行情与资产/);
  assert.match(json, /养基宝持仓/);
  assert.match(json, /实时汇率/);
  assert.match(json, /Davflare 已同步/);
  assert.doesNotMatch(json, /never-leak-|egc_hub_test_code_999/);
  assert.equal(widget.refreshAfter, new Date('2026-12-21T00:05:00+08:00').toISOString());

  // 确认本地 remote_cache 不保存任何 Cookie/Token/授权码
  const cachedText = JSON.stringify(desktopStorage.getJSON('checkin_hub.remote_cache'));
  assert.doesNotMatch(cachedText, /never-leak-|egc_hub_test_code_999/);

  // 401 时优雅降级为本地状态
  rejectCode = true;
  const unauthWidget = await buildHubWidget({
    env: { CHECKIN_HUB_SYNC_CODE: syncCode, CHECKIN_HUB_SYNC_URL: syncBaseUrl },
    widgetFamily: 'systemMedium',
    storage: createStorage(),
    http: mockHttp,
  }, nowMs);
  assert.match(JSON.stringify(unauthWidget), /授权未通过·仅本地/);
  const unauthSnap = await loadHubSnapshot({
    env: { CHECKIN_HUB_SYNC_CODE: syncCode, CHECKIN_HUB_SYNC_URL: syncBaseUrl },
    storage: createStorage(),
    http: mockHttp,
  }, nowMs);
  assert.equal(unauthSnap.syncStatus, 'unauthorized');
  assert.equal(unauthSnap.checkedInCount, 0);
});

test('syncStatus distinguishes disabled, empty (404), error (500/network), unauthorized (401), and synced (200)', async () => {
  const nowMs = Date.parse('2026-12-20T09:40:00+08:00');
  const syncEnv = { CHECKIN_HUB_SYNC_CODE: 'egc_test_5states', CHECKIN_HUB_SYNC_URL: 'https://davflare.anixuan.org' };

  const disabledWidget = await buildHubWidget({ env: {}, widgetFamily: 'systemMedium', storage: createStorage() }, nowMs);
  assert.match(JSON.stringify(disabledWidget), /未配置同步/);
  const disabledSmall = await buildHubWidget({ env: {}, widgetFamily: 'systemSmall', storage: createStorage() }, nowMs);
  assert.match(JSON.stringify(disabledSmall), /· 本地/);

  const emptyHttp = { async get() { return { status: 404, text: async () => '{"ok":false}' }; } };
  const emptySnap = await loadHubSnapshot({ env: syncEnv, storage: createStorage(), http: emptyHttp }, nowMs);
  assert.equal(emptySnap.syncStatus, 'empty');
  const emptyWidget = await buildHubWidget({ env: syncEnv, widgetFamily: 'systemMedium', storage: createStorage(), http: emptyHttp }, nowMs);
  assert.match(JSON.stringify(emptyWidget), /云端暂无数据/);
  const emptySmall = await buildHubWidget({ env: syncEnv, widgetFamily: 'systemSmall', storage: createStorage(), http: emptyHttp }, nowMs);
  assert.match(JSON.stringify(emptySmall), /云端无数据/);

  const http500 = { async get() { return { status: 500, text: async () => 'err' }; } };
  const err500Snap = await loadHubSnapshot({ env: syncEnv, storage: createStorage(), http: http500 }, nowMs);
  assert.equal(err500Snap.syncStatus, 'error');
  const err500Widget = await buildHubWidget({ env: syncEnv, widgetFamily: 'systemMedium', storage: createStorage(), http: http500 }, nowMs);
  assert.match(JSON.stringify(err500Widget), /同步请求失败/);

  const netErrHttp = { async get() { throw new Error('network down'); } };
  const netErrSnap = await loadHubSnapshot({ env: syncEnv, storage: createStorage(), http: netErrHttp }, nowMs);
  assert.equal(netErrSnap.syncStatus, 'error');
  const netErrSmall = await buildHubWidget({ env: syncEnv, widgetFamily: 'systemSmall', storage: createStorage(), http: netErrHttp }, nowMs);
  assert.match(JSON.stringify(netErrSmall), /同步失败/);
});

test('mixed states, subset filtering via CHECKIN_HUB_MODULES, and adaptive refreshAfter before/in/after window', async () => {
  assert.deepEqual(parseEnabledModules('jd-checkin, unknown-mod, taobao-hbqd-checkin'), ['jd-checkin', 'taobao-hbqd-checkin']);
  assert.equal(parseEnabledModules('').length, 44);

  const nowMs = Date.parse('2026-12-20T09:00:00+08:00');
  const storage = createStorage({
    'jd.cookies': { pt_key: 'k', pt_pin: 'p' },
    'jd.daily_plan': { date: '2026-12-20', targetTime: '09:45' },
    'taobao.hbqd.cookies': { cookie2: 'c2' },
    'taobao.hbqd.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-20', ok: false, message: 'err' },
  });

  const snap = await loadHubSnapshot({
    env: { CHECKIN_HUB_MODULES: 'jd-checkin,taobao-hbqd-checkin' },
    storage,
  }, nowMs);
  assert.equal(snap.totalCount, 2);
  assert.equal(snap.checkedInCount, 0);
  assert.equal(snap.failedCount, 1);
  assert.equal(snap.badgeTone, 'error');
  assert.equal(snap.dataStatusLabel, '凭据有效');
  assert.equal(snap.items[0].dataStatusLabel, '有效');
  assert.equal(snap.items[0].shortStatus, '09:45');
  assert.equal(snap.items[1].dataStatusLabel, '有效');
  assert.equal(snap.items[1].dataStatusCompact, '有效');
  assert.equal(snap.items[1].shortStatus, '异常');

  // 跨日后 Cookie 仍有效：凭据列保持绿色“有效”，签到列显示“待签”
  const rolloverSnap = await loadHubSnapshot({
    env: { CHECKIN_HUB_MODULES: 'jd-checkin' },
    storage: createStorage({
      'jd.cookies': { pt_key: 'k', pt_pin: 'p' },
      'jd.last_success': { at: new Date(nowMs - 24 * 3600 * 1000).toISOString(), date: '2026-12-19', ok: true, message: '昨日成功' },
    }),
  }, nowMs);
  assert.equal(rolloverSnap.dataStatusLabel, '凭据有效');
  assert.equal(rolloverSnap.dataStatusTone, 'ok');
  assert.equal(rolloverSnap.items[0].dataStatus, 'valid');
  assert.equal(rolloverSnap.items[0].dataStatusLabel, '有效');
  assert.equal(rolloverSnap.items[0].dataStatusCompact, '有效');
  assert.equal(rolloverSnap.items[0].authExpired, false);
  assert.equal(rolloverSnap.items[0].shortStatus, '待签');

  // 凭据真实失效（auth_expired）：显示“凭据失效 / 已失效”
  const expiredAuthSnap = await loadHubSnapshot({
    env: { CHECKIN_HUB_MODULES: 'jd-checkin' },
    storage: createStorage({
      'jd.cookies': { pt_key: 'k', pt_pin: 'p' },
      'jd.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-20', ok: false, status: 'auth_expired', message: '登录态已过期' },
    }),
  }, nowMs);
  assert.equal(expiredAuthSnap.dataStatusLabel, '凭据失效');
  assert.equal(expiredAuthSnap.dataStatusTone, 'error');
  assert.equal(expiredAuthSnap.items[0].dataStatus, 'expired');
  assert.equal(expiredAuthSnap.items[0].dataStatusLabel, '已失效');
  assert.equal(expiredAuthSnap.items[0].shortStatus, '已失效');
  assert.equal(expiredAuthSnap.items[0].authExpired, true);

  // 重新抓到 Cookie（auth_updated_at 新于失败时间）：恢复为“有效”
  const recoveredSnap = await loadHubSnapshot({
    env: { CHECKIN_HUB_MODULES: 'jd-checkin' },
    storage: createStorage({
      'jd.cookies': { pt_key: 'k-new', pt_pin: 'p' },
      'jd.auth_updated_at': new Date(nowMs).toISOString(),
      'jd.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-20', ok: false, status: 'auth_expired', message: '登录态已过期' },
    }),
  }, nowMs);
  assert.equal(recoveredSnap.dataStatusLabel, '凭据有效');
  assert.equal(recoveredSnap.items[0].dataStatusLabel, '有效');
  assert.equal(recoveredSnap.items[0].authExpired, false);
  assert.equal(recoveredSnap.items[0].shortStatus, '异常');

  // 纯本地模式无任何本地数据时不列出仓库未导入模块
  const emptyLocalSnap = await loadHubSnapshot({
    env: { CHECKIN_HUB_MODULES: 'jd-checkin' },
    storage: createStorage(),
  }, nowMs);
  assert.equal(emptyLocalSnap.totalCount, 0);
  assert.equal(emptyLocalSnap.badgeLabel, '暂无模块');

  // 已导入但未捕获凭据（存在本地运行记录）：显示“未捕获”
  const missingSnap = await loadHubSnapshot({
    env: { CHECKIN_HUB_MODULES: 'jd-checkin' },
    storage: createStorage({
      'jd.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-20', ok: false, status: 'missing_auth', message: '未登录' },
    }),
  }, nowMs);
  assert.equal(missingSnap.totalCount, 1);
  assert.equal(missingSnap.dataStatusLabel, '未捕获');
  assert.equal(missingSnap.items[0].dataStatus, 'missing');
  assert.equal(missingSnap.items[0].dataStatusLabel, '未捕获');
  assert.equal(missingSnap.items[0].shortStatus, '未登录');

  assert.equal(computeHubRefreshAfter(Date.parse('2026-12-20T01:00:00+08:00'), snap), new Date('2026-12-20T08:05:00+08:00').toISOString());
  assert.equal(computeHubRefreshAfter(nowMs, snap), new Date('2026-12-20T09:10:00+08:00').toISOString());
  assert.equal(computeHubRefreshAfter(Date.parse('2026-12-20T12:00:00+08:00'), snap), new Date('2026-12-20T12:30:00+08:00').toISOString());
});

test('remote cache reuse skips redundant GETs, partial 404 keeps synced, null stats fall back, and sync code is redacted', async () => {
  const nowMs = Date.parse('2026-12-20T10:00:00+08:00');
  const todayIso = new Date(nowMs - 60_000).toISOString();
  const syncCode = 'egc_hub_redact_me_777';
  const syncEnv = {
    CHECKIN_HUB_SYNC_CODE: syncCode,
    CHECKIN_HUB_SYNC_URL: 'https://davflare.anixuan.org',
  };

  // 1) remote_cache 已有全部今日有效数据时，刷新不重复发 GET 请求且保持 synced
  const fullCacheStorage = createStorage({
    'checkin_hub.remote_cache': {
      'hetune-checkin': { lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: '到账 $0.20' }, hasAuth: true },
      'huazhu-checkin': { lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: '已签' }, lastStats: { memberPoint: 100 }, hasAuth: true },
      'jd-checkin': { lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: '京豆 +1' }, lastStats: { jingBeans: 50 }, hasAuth: true },
      'pdd-checkin': { lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: '已签' }, lastStats: { point: 90 }, hasAuth: true },
      'taobao-hbqd-checkin': { lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: '已签' }, lastStats: { amount: 1000 }, hasAuth: true },
      'bili-checkin': { lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: 'ok' }, hasAuth: true },
      'tieba-checkin': { lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: 'ok' }, hasAuth: true },
      'v2ex-checkin': { lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: 'ok' }, hasAuth: true },
      'weibo-checkin': { lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: 'ok' }, hasAuth: true },
      'cloud189-checkin': { lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: 'ok' }, hasAuth: true },
      'netease-checkin': { lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: 'ok' }, hasAuth: true },
      'laoniangjiu-checkin': { lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: 'ok' }, lastStats: { points: 100, signDays: 3 }, hasAuth: true },
      'dnshe-renew': { lastSuccess: { ok: true, date: '2026-12-19', at: '2026-12-19T08:00:00.000Z', message: 'ok' }, lastStats: { total: 2, minDaysLeft: 30 }, hasAuth: false },
      'leigod-pause': { lastSuccess: { ok: true, date: '2026-12-19', at: '2026-12-19T22:00:00.000Z', message: 'ok' }, lastStats: { paused: true }, hasAuth: false },
      'ezviz-capture': { lastSuccess: { ok: true, date: '2026-12-19', at: '2026-12-19T18:00:00.000Z', message: 'ok' }, lastStats: { serial: 'CAM01' }, hasAuth: false },
      'yjb-fund': { synced: true, marketData: { fundCount: 2, dailyProfit: 10, marketStatus: 'open', dataStatus: 'live', updatedAt: todayIso }, hasAuth: true },
      'exchange-rate': { synced: true, marketData: { base: 'CNY', currencyCount: 5, sourceShortName: 'ER', updatedAt: todayIso }, hasAuth: false },
      ...Object.fromEntries([
        'teld', 'alittle', 'cmcc-sign', 'wetalk', 't3cx', 'pingme', 'midea', 'ymxk',
        'qqmusic', 'wxnwhchd', 'wytc', 'guoquan', 'xxcd', 'laichong', 'nio',
        'hongze', 'calshot', 'mixc', 'nodeseek', 'lbx', 'suileyoo', 'ncxs', 'mlnb', 'pdddk', 'weigang', 'chenguang', 'baidi', 'hlyl', 'wuyouxing', 'unicom', 'txbbs-checkin', 'workbuddy-checkin',
      ].map((id) => [id, { lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: `${id} ok` }, hasAuth: true }])),
    },
  });
  let getCount = 0;
  const fullCachedSnap = await loadHubSnapshot({
    env: syncEnv,
    storage: fullCacheStorage,
    http: { async get() { getCount += 1; throw new Error('should not GET when remote_cache is valid today'); } },
  }, nowMs);
  assert.equal(getCount, 0);
  assert.equal(fullCachedSnap.syncStatus, 'synced');
  assert.equal(fullCachedSnap.checkedInCount, 44);
  assert.equal(fullCachedSnap.utilityOkCount, 3);
  assert.equal(fullCachedSnap.utilityTotalCount, 3);
  assert.equal(fullCachedSnap.marketOkCount, 2);
  assert.equal(fullCachedSnap.marketTotalCount, 2);

  // 2) 部分模块命中今日有效 remote_cache、其余返回 404 时，仅拉取缺失模块且整体保持 synced
  const partialStorage = createStorage({
    'checkin_hub.remote_cache': {
      'hetune-checkin': { lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: '到账 $0.20' }, hasAuth: true },
    },
  });
  const requested = [];
  const partialSnap = await loadHubSnapshot({
    env: syncEnv,
    storage: partialStorage,
    http: {
      async get(url) {
        requested.push(new URL(url).searchParams.get('module'));
        return { status: 404, text: async () => '{"ok":false}' };
      },
    },
  }, nowMs);
  assert.deepEqual(requested.sort(), [
    'alittle', 'baidi', 'bili-checkin', 'calshot', 'chenguang', 'cloud189-checkin', 'cmcc-sign', 'dnshe-renew',
    'exchange-rate', 'ezviz-capture', 'guoquan', 'hlyl', 'hongze', 'huazhu-checkin', 'jd-checkin',
    'laichong', 'laoniangjiu-checkin', 'lbx', 'leigod-pause', 'midea', 'mixc', 'mlnb', 'ncxs',
    'netease-checkin', 'nio', 'nodeseek', 'pdd-checkin', 'pdddk', 'pingme', 'qqmusic',
    'suileyoo', 't3cx', 'taobao-hbqd-checkin', 'teld', 'tieba-checkin', 'txbbs-checkin', 'unicom', 'v2ex-checkin',
    'weibo-checkin', 'weigang', 'wetalk', 'workbuddy-checkin', 'wuyouxing', 'wxnwhchd', 'wytc', 'xxcd', 'yjb-fund', 'ymxk',
  ]);
  assert.equal(partialSnap.syncStatus, 'synced');
  assert.deepEqual(partialSnap.items.map((i) => i.id), ['hetune-checkin']);
  assert.equal(partialSnap.totalCount, 1);
  assert.equal(partialSnap.utilityTotalCount, 0);

  // 3) null/空字符串统计不误显示为 0 或 null；远端回显的授权码会被脱敏
  const storageNullAndSecret = createStorage();
  const nullSnap = await loadHubSnapshot({
    env: { ...syncEnv, CHECKIN_HUB_MODULES: 'huazhu-checkin,jd-checkin,taobao-hbqd-checkin' },
    storage: storageNullAndSecret,
    http: {
      async get(url) {
        const mod = new URL(url).searchParams.get('module');
        if (mod === 'huazhu-checkin') {
          return {
            status: 200,
            text: async () => JSON.stringify({
              ok: true,
              meta: { hasAuth: true },
              data: { version: 1, lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: `今日成功 ${syncCode}` }, lastStats: { memberPoint: null, yearSignInCount: '' } },
            }),
          };
        }
        if (mod === 'jd-checkin') {
          return {
            status: 200,
            text: async () => JSON.stringify({
              ok: true,
              meta: { hasAuth: true },
              data: { version: 1, lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: '京东已签' }, lastStats: { jingBeans: '' } },
            }),
          };
        }
        return {
          status: 200,
          text: async () => JSON.stringify({
            ok: true,
            meta: { hasAuth: true },
            data: { version: 1, lastSuccess: { ok: true, date: '2026-12-20', at: todayIso, message: '淘宝已签' }, lastStats: { amount: null, cashValue: '0' } },
          }),
        };
      },
    },
  }, nowMs);
  assert.equal(nullSnap.items[0].summary, '今日成功 ***');
  assert.equal(nullSnap.items[1].summary, '京东已签');
  assert.equal(nullSnap.items[2].summary, '淘宝已签');
  assert.doesNotMatch(JSON.stringify(storageNullAndSecret.getJSON('checkin_hub.remote_cache')), new RegExp(syncCode));

  // 4) 新增模块的敏感字段（MUSIC_U / BDUSS）在 sanitizeText 中同样会被脱敏
  const storageNewSecrets = createStorage({
    'netease.cookies': { musicU: 'u' },
    'netease.last_success': { ok: true, date: '2026-12-20', at: todayIso, message: 'err MUSIC_U=secret_mu_123' },
    'tieba.bduss': 'b',
    'tieba.last_success': { ok: true, date: '2026-12-20', at: todayIso, message: 'err BDUSS=secret_bd_456' },
  });
  const redactedSnap = await loadHubSnapshot({
    env: { CHECKIN_HUB_MODULES: 'netease-checkin,tieba-checkin' },
    storage: storageNewSecrets,
  }, nowMs);
  const redactedJson = JSON.stringify(redactedSnap);
  assert.doesNotMatch(redactedJson, /secret_mu_123|secret_bd_456/);
  assert.match(redactedJson, /MUSIC_U=\*\*\*/);
  assert.match(redactedJson, /BDUSS=\*\*\*/);
});

test('handleHttpStatus serves zero-MITM HTML and JSON overview pages with second-level dates, force refresh, and zero secret leaks', async () => {
  const nowMs = Date.parse('2026-12-21T10:20:30+08:00');
  const todayIso = new Date(nowMs - 65_000).toISOString();
  const syncCode = 'egc_hub_web_secret_888';
  const storage = createStorage({
    'hetune.access_token': 'secret-ht-tok',
    'hetune.last_success': { at: todayIso, date: '2026-12-21', ok: true, message: '到账 $0.45' },
  });

  let getCount = 0;
  const mockHttp = {
    async get(url) {
      getCount += 1;
      const mod = new URL(url).searchParams.get('module');
      return {
        status: 200,
        text: async () => JSON.stringify({
          ok: true,
          meta: { hasAuth: true },
          data: {
            version: 1,
            lastSuccess: { ok: true, date: '2026-12-21', at: todayIso, message: `${mod} ok` },
            cookies: { secret: 'never-leak-cookie' },
          },
        }),
      };
    },
  };

  // HTML status page
  const htmlRes = await handleHttpStatus({
    env: { CHECKIN_HUB_SYNC_CODE: syncCode },
    storage,
    http: mockHttp,
    request: { url: 'http://checkin-hub.egern/status', headers: { Accept: 'text/html' } },
    respond: (p) => p,
  }, nowMs);
  assert.equal(htmlRes.status, 200);
  assert.equal(htmlRes.headers['Content-Type'], 'text/html; charset=utf-8');
  assert.match(htmlRes.body, /44\/44 已签/);
  assert.match(htmlRes.body, /工具与自动化/);
  assert.match(htmlRes.body, /DNSHE 续期/);
  assert.match(htmlRes.body, /雷神暂停/);
  assert.match(htmlRes.body, /萤石抓拍/);
  assert.match(htmlRes.body, /行情与资产/);
  assert.match(htmlRes.body, /养基宝持仓/);
  assert.match(htmlRes.body, /实时汇率/);
  assert.match(htmlRes.body, /Davflare 已同步/);
  assert.match(htmlRes.body, /2026-12-21 10:19:25/);
  assert.match(htmlRes.body, /https:\/\/m\.pinduoduo\.net\/__egern\/checkin/);
  assert.match(htmlRes.body, /https:\/\/h5api\.m\.taobao\.com\/__egern\/checkin/);
  assert.match(htmlRes.body, /https:\/\/cloud\.189\.cn\/__egern\/checkin/);
  assert.match(htmlRes.body, /https:\/\/music\.163\.com\/__egern\/checkin/);
  assert.match(htmlRes.body, /https:\/\/webapi\.qmai\.cn\/__egern\/checkin/);
  assert.doesNotMatch(htmlRes.body, /secret-ht-tok|never-leak-cookie|egc_hub_web_secret_888/);
  assert.equal(getCount, 49);

  // /refresh forces re-fetch of all 44 modules including locally valid hetune
  const savedDateNow = Date.now;
  let jsonRefresh;
  Date.now = () => nowMs;
  try {
    jsonRefresh = await hubMain({
      env: { MODE: 'http-status', CHECKIN_HUB_SYNC_CODE: syncCode },
      storage,
      http: mockHttp,
      request: { url: 'http://checkin-hub.egern/refresh?format=json', headers: {} },
      respond: (p) => p,
    });
  } finally {
    Date.now = savedDateNow;
  }
  assert.equal(jsonRefresh.headers['Content-Type'], 'application/json; charset=utf-8');
  const parsed = JSON.parse(jsonRefresh.body);
  assert.equal(parsed.checkedInCount, 44);
  assert.equal(parsed.utilityTotalCount, 3);
  assert.equal(parsed.utilityOkCount, 3);
  assert.equal(parsed.marketTotalCount, 2);
  assert.match(parsed.updatedDateTimeSeconds, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  assert.equal(getCount, 98);
});

test('market section aggregates yjb-fund and exchange-rate without token leaks, and utility propagates remote lastResult failures', async () => {
  const nowMs = Date.parse('2026-12-22T10:30:00+08:00');
  const todayIso = new Date(nowMs - 30_000).toISOString();
  const prevDayIso = '2026-12-20T08:00:00.000Z';
  assert.deepEqual(parseMarketModules('none'), []);
  assert.deepEqual(parseMarketModules(''), ['yjb-fund', 'exchange-rate']);
  assert.deepEqual(parseMarketModules('yjb-fund, unknown'), ['yjb-fund']);

  const syncCode = 'egc_market_util_test';
  const syncEnv = { CHECKIN_HUB_SYNC_CODE: syncCode, CHECKIN_HUB_SYNC_URL: 'https://davflare.anixuan.org' };
  const storage = createStorage();
  const mockHttp = {
    async get(url) {
      const mod = new URL(url).searchParams.get('module');
      if (mod === 'dnshe-renew') {
        return {
          status: 200,
          text: async () => JSON.stringify({
            ok: true,
            meta: { hasAuth: false, checkedIn: false, summary: '拉取域名列表失败（HTTP 401）' },
            data: {
              version: 1,
              lastSuccess: { ok: true, date: '2026-12-20', at: prevDayIso, message: '共2域名' },
              lastResult: { ok: false, date: '2026-12-22', at: todayIso, status: 'auth_expired', message: '拉取域名列表失败（HTTP 401）' },
              lastStats: { total: 2, minDaysLeft: 25 },
            },
          }),
        };
      }
      if (mod === 'yjb-fund') {
        return {
          status: 200,
          text: async () => JSON.stringify({
            ok: true,
            meta: { hasAuth: true, summary: '3 只基金' },
            data: {
              version: 1,
              auth: { token: 'never-leak-yjb-secret-token' },
              cache: { rows: [{ dailyChangeAmount: 20.5 }, { dailyChangeAmount: -5.2 }, { dailyChangeAmount: 0 }], savedAt: nowMs - 10_000, marketStatus: 'closed', dataStatus: 'live' },
            },
          }),
        };
      }
      if (mod === 'exchange-rate') {
        return {
          status: 200,
          text: async () => JSON.stringify({
            ok: true,
            meta: { hasAuth: false, summary: 'CNY · 5 币种 · ER' },
            data: {
              version: 1,
              caches: { CNY: { base: 'CNY', rates: { USD: 0.14, EUR: 0.13, JPY: 21, HKD: 1.09, GBP: 0.11 }, sourceShortName: 'ER', rateDate: '2026-12-22', fetchedAt: nowMs - 10_000 } },
            },
          }),
        };
      }
      return { status: 404, text: async () => '{"ok":false}' };
    },
  };

  const snap = await loadHubSnapshot({ env: syncEnv, storage, http: mockHttp }, nowMs);
  assert.equal(snap.syncStatus, 'synced');
  assert.equal(snap.totalCount, 0);
  assert.equal(snap.utilityTotalCount, 1);
  assert.equal(snap.utilityErrorCount, 1);
  assert.equal(snap.utilityItems[0].shortStatus, '凭据失效');
  assert.equal(snap.utilityItems[0].tone, 'error');
  assert.equal(snap.marketTotalCount, 2);
  assert.equal(snap.marketOkCount, 2);
  assert.equal(snap.marketBadgeLabel, '2/2 正常');
  const yjb = snap.marketItems.find((i) => i.id === 'yjb-fund');
  assert.equal(yjb.shortStatus, '休市');
  assert.equal(yjb.summary, '3只·+15.30');
  assert.doesNotMatch(JSON.stringify(storage.getJSON('checkin_hub.remote_cache')), /never-leak-yjb-secret-token/);

  // Market-only rendering across all 7 families + HTML
  const marketOnlyEnv = { ...syncEnv, CHECKIN_HUB_UTILITY_MODULES: 'none' };
  for (const fam of ['accessoryInline', 'accessoryCircular', 'accessoryRectangular', 'systemSmall', 'systemMedium', 'systemLarge', 'systemExtraLarge']) {
    const w = await buildHubWidget({ env: marketOnlyEnv, storage, http: mockHttp, widgetFamily: fam }, nowMs);
    assertNoFlex(w);
    const json = JSON.stringify(w);
    assert.doesNotMatch(json, /never-leak-yjb-secret-token/);
    if (fam === 'accessoryInline') assert.match(json, /行情 2\/2 正常/);
    if (fam === 'accessoryCircular') assert.match(json, /"2\/2"/);
    if (fam === 'accessoryRectangular' || fam === 'systemMedium' || fam === 'systemLarge') {
      assert.match(json, /养基宝持仓/);
      assert.match(json, /实时汇率/);
    }
  }
  const html = await handleHttpStatus({
    env: marketOnlyEnv,
    storage,
    http: mockHttp,
    request: { url: 'http://checkin-hub.egern/status', headers: { Accept: 'text/html' } },
    respond: (p) => p,
  }, nowMs);
  assert.doesNotMatch(html.body, /每日签到|工具与自动化|never-leak-yjb-secret-token/);
  assert.match(html.body, /行情与资产/);
  assert.match(html.body, /养基宝持仓/);
  assert.match(html.body, /实时汇率/);
});

test('utility section uses business-specific semantics, keeps checkin stats independent, and supports disabling utilities', async () => {
  const nowMs = Date.parse('2026-12-21T10:00:00+08:00');
  const todayIso = new Date(nowMs - 60_000).toISOString();
  const prevDayIso = '2026-12-19T22:15:00.000Z';

  assert.deepEqual(parseUtilityModules('none'), []);
  assert.deepEqual(parseUtilityModules('off'), []);
  assert.deepEqual(parseUtilityModules('dnshe-renew, unknown-tool, ezviz-capture'), ['dnshe-renew', 'ezviz-capture']);
  assert.deepEqual(parseUtilityModules(''), ['dnshe-renew', 'leigod-pause', 'ezviz-capture']);

  // Disabling utility section restores 4 pure checkin rows in accessoryRectangular
  const noUtilWidget = await buildHubWidget({
    env: { CHECKIN_HUB_UTILITY_MODULES: 'none' },
    storage: createStorage({
      'hetune.access_token': 'tok-ht',
      'huazhu.cookies': { userToken: 'tok-hz' },
      'jd.cookies': { pt_key: 'k', pt_pin: 'p' },
      'pdd.token': 'tok-pdd',
      'pdd.uid': '123',
      'dnshe.last_success': { at: prevDayIso, date: '2026-12-20', ok: true, message: 'ok' },
    }),
    widgetFamily: 'accessoryRectangular',
  }, nowMs);
  assertNoFlex(noUtilWidget);
  assert.doesNotMatch(JSON.stringify(noUtilWidget), /工具任务/);
  assert.equal(noUtilWidget.children.slice(1).length, 4);

  // Checkin stats stay 1/1 ok even when utility modules fail
  const independentSnap = await loadHubSnapshot({
    env: { CHECKIN_HUB_MODULES: 'jd-checkin' },
    storage: createStorage({
      'jd.cookies': { pt_key: 'k', pt_pin: 'p' },
      'jd.last_success': { at: todayIso, date: '2026-12-21', ok: true, message: '京豆 +5' },
      'dnshe.last_result': { at: todayIso, date: '2026-12-21', ok: false, status: 'missing_auth', message: '未配置' },
      'leigod.account_token': 'secret-leigod-tok',
      'leigod.last_success': { at: prevDayIso, date: '2026-12-20', ok: true, message: '已暂停' },
      'leigod.last_stats': { paused: true },
      'ezviz.last_success': { at: prevDayIso, date: '2026-12-20', ok: true, message: '已抓拍' },
      'ezviz.last_stats': { serial: 'CAM-X', channelNo: 1 },
    }),
  }, nowMs);
  assert.equal(independentSnap.allDone, true);
  assert.equal(independentSnap.checkedInCount, 1);
  assert.equal(independentSnap.totalCount, 1);
  assert.equal(independentSnap.badgeTone, 'ok');
  assert.equal(independentSnap.badgeLabel, '1/1 已签');
  assert.equal(independentSnap.utilityTotalCount, 3);
  assert.equal(independentSnap.utilityOkCount, 2);
  assert.equal(independentSnap.utilityErrorCount, 1);
  assert.equal(independentSnap.utilityBadgeTone, 'error');
  assert.equal(independentSnap.utilityBadgeLabel, '2/3 · 1异常');

  const byId = Object.fromEntries(independentSnap.utilityItems.map((i) => [i.id, i]));
  assert.equal(byId['dnshe-renew'].tone, 'error');
  assert.equal(byId['dnshe-renew'].shortStatus, '未配置');
  // 跨日仍保持业务成功语义（不被当作每日签到过期）
  assert.equal(byId['leigod-pause'].tone, 'ok');
  assert.equal(byId['leigod-pause'].shortStatus, '已暂停');
  assert.equal(byId['ezviz-capture'].tone, 'ok');
  assert.equal(byId['ezviz-capture'].shortStatus, '已抓拍');
  assert.match(byId['ezviz-capture'].summary, /CAM-X/);

  // 校验 DNSHE 正常 / 临期 / 已续期 / 失败 判定
  const dnsheNormal = await loadHubSnapshot({
    env: { CHECKIN_HUB_MODULES: 'jd-checkin', CHECKIN_HUB_UTILITY_MODULES: 'dnshe-renew' },
    storage: createStorage({
      'dnshe.last_success': { at: prevDayIso, date: '2026-12-20', ok: true, message: 'ok' },
      'dnshe.last_stats': { total: 3, renewed: 0, minDaysLeft: 60 },
    }),
  }, nowMs);
  assert.equal(dnsheNormal.utilityItems[0].tone, 'ok');
  assert.equal(dnsheNormal.utilityItems[0].shortStatus, '正常');

  const dnsheNearExpiry = await loadHubSnapshot({
    env: { CHECKIN_HUB_MODULES: 'jd-checkin', CHECKIN_HUB_UTILITY_MODULES: 'dnshe-renew' },
    storage: createStorage({
      'dnshe.last_success': { at: prevDayIso, date: '2026-12-20', ok: true, message: 'ok' },
      'dnshe.last_stats': { total: 2, renewed: 0, minDaysLeft: 5 },
    }),
  }, nowMs);
  assert.equal(dnsheNearExpiry.utilityItems[0].tone, 'warn');
  assert.equal(dnsheNearExpiry.utilityItems[0].shortStatus, '临期');

  const dnsheRenewed = await loadHubSnapshot({
    env: { CHECKIN_HUB_MODULES: 'jd-checkin', CHECKIN_HUB_UTILITY_MODULES: 'dnshe-renew' },
    storage: createStorage({
      'dnshe.last_success': { at: prevDayIso, date: '2026-12-20', ok: true, message: 'ok' },
      'dnshe.last_stats': { total: 2, renewed: 1, minDaysLeft: 30 },
    }),
  }, nowMs);
  assert.equal(dnsheRenewed.utilityItems[0].tone, 'ok');
  assert.equal(dnsheRenewed.utilityItems[0].shortStatus, '已续期');

  const dnsheFailed = await loadHubSnapshot({
    env: { CHECKIN_HUB_MODULES: 'jd-checkin', CHECKIN_HUB_UTILITY_MODULES: 'dnshe-renew' },
    storage: createStorage({
      'dnshe.last_result': { at: todayIso, date: '2026-12-21', ok: false, status: 'error', message: 'timeout' },
    }),
  }, nowMs);
  assert.equal(dnsheFailed.utilityItems[0].tone, 'error');
  assert.equal(dnsheFailed.utilityItems[0].shortStatus, '失败');

  // 校验雷神待确认 / 凭据失效 / 无数据无 token
  const leigodWarn = await loadHubSnapshot({
    env: { CHECKIN_HUB_MODULES: 'jd-checkin', CHECKIN_HUB_UTILITY_MODULES: 'leigod-pause' },
    storage: createStorage({
      'leigod.account_token': 'secret-lg-1',
      'leigod.last_success': { at: prevDayIso, date: '2026-12-20', ok: true, status: 'pause_requested', message: 'requested' },
      'leigod.last_stats': { paused: false },
    }),
  }, nowMs);
  assert.equal(leigodWarn.utilityItems[0].tone, 'warn');
  assert.equal(leigodWarn.utilityItems[0].shortStatus, '待确认');

  const leigodExpired = await loadHubSnapshot({
    env: { CHECKIN_HUB_MODULES: 'jd-checkin', CHECKIN_HUB_UTILITY_MODULES: 'leigod-pause' },
    storage: createStorage({
      'leigod.account_token': 'secret-lg-2',
      'leigod.last_result': { at: todayIso, date: '2026-12-21', ok: false, status: 'auth_expired', message: 'expired' },
    }),
  }, nowMs);
  assert.equal(leigodExpired.utilityItems[0].tone, 'error');
  assert.equal(leigodExpired.utilityItems[0].shortStatus, '凭据失效');

  const leigodEmpty = await loadHubSnapshot({
    env: { CHECKIN_HUB_MODULES: 'jd-checkin', CHECKIN_HUB_UTILITY_MODULES: 'leigod-pause' },
    storage: createStorage(),
  }, nowMs);
  assert.equal(leigodEmpty.utilityTotalCount, 0);

  const leigodSyncedNoAuth = await loadHubSnapshot({
    env: {
      CHECKIN_HUB_MODULES: 'jd-checkin',
      CHECKIN_HUB_UTILITY_MODULES: 'leigod-pause',
      CHECKIN_HUB_SYNC_CODE: 'egc_util_empty_test',
    },
    storage: createStorage({
      'checkin_hub.remote_cache': {
        'leigod-pause': { synced: true, lastSuccess: null, lastStats: null, hasAuth: false },
      },
    }),
    http: { async get() { return { status: 200, text: async () => JSON.stringify({ ok: true, meta: { hasAuth: false }, data: { version: 1 } }) }; } },
  }, nowMs);
  assert.equal(leigodSyncedNoAuth.utilityItems[0].tone, 'error');
  assert.equal(leigodSyncedNoAuth.utilityItems[0].shortStatus, '未配置');

  // 校验萤石离线 / 未运行 / 失败
  const ezvizOffline = await loadHubSnapshot({
    env: { CHECKIN_HUB_MODULES: 'jd-checkin', CHECKIN_HUB_UTILITY_MODULES: 'ezviz-capture' },
    storage: createStorage({
      'ezviz.last_result': { at: todayIso, date: '2026-12-21', ok: false, status: 'no_online_device', message: 'offline' },
    }),
  }, nowMs);
  assert.equal(ezvizOffline.utilityItems[0].tone, 'warn');
  assert.equal(ezvizOffline.utilityItems[0].shortStatus, '离线');

  const ezvizEmpty = await loadHubSnapshot({
    env: { CHECKIN_HUB_MODULES: 'jd-checkin', CHECKIN_HUB_UTILITY_MODULES: 'ezviz-capture' },
    storage: createStorage(),
  }, nowMs);
  assert.equal(ezvizEmpty.utilityTotalCount, 0);

  const ezvizSyncedEmpty = await loadHubSnapshot({
    env: {
      CHECKIN_HUB_MODULES: 'jd-checkin',
      CHECKIN_HUB_UTILITY_MODULES: 'ezviz-capture',
      CHECKIN_HUB_SYNC_CODE: 'egc_util_empty_test',
    },
    storage: createStorage({
      'checkin_hub.remote_cache': {
        'ezviz-capture': { synced: true, lastSuccess: null, lastStats: null, hasAuth: false },
      },
    }),
    http: { async get() { return { status: 200, text: async () => JSON.stringify({ ok: true, meta: { hasAuth: false }, data: { version: 1 } }) }; } },
  }, nowMs);
  assert.equal(ezvizSyncedEmpty.utilityItems[0].tone, 'warn');
  assert.equal(ezvizSyncedEmpty.utilityItems[0].shortStatus, '未运行');

  const ezvizError = await loadHubSnapshot({
    env: { CHECKIN_HUB_MODULES: 'jd-checkin', CHECKIN_HUB_UTILITY_MODULES: 'ezviz-capture' },
    storage: createStorage({
      'ezviz.last_result': { at: todayIso, date: '2026-12-21', ok: false, status: 'error', message: 'boom' },
    }),
  }, nowMs);
  assert.equal(ezvizError.utilityItems[0].tone, 'error');
  assert.equal(ezvizError.utilityItems[0].shortStatus, '失败');

  // 全尺寸渲染无 flex 且不泄露雷神 token
  const mixedCtx = {
    env: { CHECKIN_HUB_MODULES: 'jd-checkin' },
    storage: createStorage({
      'jd.cookies': { pt_key: 'k', pt_pin: 'p' },
      'jd.last_success': { at: todayIso, date: '2026-12-21', ok: true, message: '京豆 +5' },
      'leigod.account_token': 'secret-leigod-never-leak',
      'leigod.last_success': { at: prevDayIso, date: '2026-12-20', ok: true, message: '已暂停' },
      'leigod.last_stats': { paused: true },
    }),
  };
  for (const family of [
    'accessoryInline',
    'accessoryCircular',
    'accessoryRectangular',
    'systemSmall',
    'systemMedium',
    'systemLarge',
    'systemExtraLarge',
  ]) {
    const widget = await buildHubWidget({ ...mixedCtx, widgetFamily: family }, nowMs);
    assertNoFlex(widget);
    assert.doesNotMatch(JSON.stringify(widget), /secret-leigod-never-leak/);
  }
  const htmlOut = await handleHttpStatus({
    ...mixedCtx,
    request: { url: 'http://checkin-hub.egern/status', headers: { Accept: 'text/html' } },
    respond: (p) => p,
  }, nowMs);
  assert.doesNotMatch(htmlOut.body, /secret-leigod-never-leak/);
  assert.match(htmlOut.body, /1\/1 已签/);
  assert.match(htmlOut.body, /1\/1 正常/);
  assert.doesNotMatch(htmlOut.body, /检查续期|立即抓拍/);
  assert.match(htmlOut.body, /立即暂停/);
});

test('Davflare mode only displays connected modules in both sections, handles 403/404 removal, and renders empty/utility-only states cleanly', async () => {
  const nowMs = Date.parse('2026-12-21T10:00:00+08:00');
  const todayIso = new Date(nowMs - 60_000).toISOString();
  const prevDayIso = '2026-12-19T22:00:00.000Z';
  const syncCode = 'egc_connected_only_001';
  const syncEnv = {
    CHECKIN_HUB_SYNC_CODE: syncCode,
    CHECKIN_HUB_SYNC_URL: 'https://davflare.anixuan.org',
  };

  let remoteData = {
    'jd-checkin': {
      status: 200,
      body: {
        ok: true,
        meta: { hasAuth: true },
        data: { version: 1, lastSuccess: { ok: true, date: '2026-12-21', at: todayIso, message: '京豆 +5' }, lastStats: { jingBeans: 300 } },
      },
    },
    'taobao-hbqd-checkin': {
      status: 200,
      body: {
        ok: true,
        meta: { hasAuth: true },
        data: { version: 1, lastSuccess: { ok: true, date: '2026-12-20', at: prevDayIso, message: '昨日成功' }, lastStats: { amount: 20000 } },
      },
    },
    'dnshe-renew': {
      status: 200,
      body: {
        ok: true,
        meta: { hasAuth: false },
        data: { version: 1, lastSuccess: { ok: true, date: '2026-12-20', at: prevDayIso, message: '正常' }, lastStats: { total: 2, renewed: 0, minDaysLeft: 30 } },
      },
    },
    'bili-checkin': {
      status: 403,
      body: { ok: false, error: 'module_forbidden' },
    },
  };

  // 本地即使存在 pdd-checkin 数据，Davflare 模式下未返回 200 也不应展示
  const storage = createStorage({
    'pdd.token': 'local-only-pdd-tok',
    'pdd.uid': '999',
    'pdd.last_success': { at: todayIso, date: '2026-12-21', ok: true, message: '本地拼多多' },
  });
  const mockHttp = {
    async get(url) {
      const mod = new URL(url).searchParams.get('module');
      const entry = remoteData[mod];
      if (!entry) return { status: 404, text: async () => '{"ok":false,"error":"not_found"}' };
      return { status: entry.status, text: async () => JSON.stringify(entry.body) };
    },
  };

  const snap = await loadHubSnapshot({ env: syncEnv, storage, http: mockHttp }, nowMs);
  assert.equal(snap.syncStatus, 'synced');
  assert.deepEqual(snap.items.map((i) => i.id), ['jd-checkin', 'taobao-hbqd-checkin']);
  assert.equal(snap.totalCount, 2);
  assert.equal(snap.checkedInCount, 1);
  assert.equal(snap.dataStatusLabel, '凭据有效');
  assert.equal(snap.items[1].dataStatusLabel, '有效');
  assert.equal(snap.items[1].shortStatus, '待签');
  assert.deepEqual(snap.utilityItems.map((i) => i.id), ['dnshe-renew']);
  assert.equal(snap.utilityTotalCount, 1);
  assert.equal(snap.utilityOkCount, 1);
  assert.equal(snap.utilityBadgeLabel, '1/1 正常');

  const families = [
    'accessoryInline',
    'accessoryCircular',
    'accessoryRectangular',
    'systemSmall',
    'systemMedium',
    'systemLarge',
    'systemExtraLarge',
  ];
  for (const family of families) {
    const widget = await buildHubWidget({ env: syncEnv, storage, http: mockHttp, widgetFamily: family }, nowMs);
    assertNoFlex(widget);
    const text = JSON.stringify(widget);
    assert.doesNotMatch(text, /拼多多|B站|雷神暂停|萤石抓拍|local-only-pdd-tok/);
    if (family === 'systemMedium' || family === 'systemLarge') {
      assert.match(text, /京东/);
      assert.match(text, /淘宝红包/);
      assert.match(text, /DNSHE 续期/);
    }
  }
  const htmlPartial = await handleHttpStatus({
    env: syncEnv,
    storage,
    http: mockHttp,
    request: { url: 'http://checkin-hub.egern/status', headers: { Accept: 'text/html' } },
    respond: (p) => p,
  }, nowMs);
  assert.match(htmlPartial.body, /京东/);
  assert.match(htmlPartial.body, /淘宝红包/);
  assert.match(htmlPartial.body, /DNSHE 续期/);
  assert.doesNotMatch(htmlPartial.body, /拼多多|B站|雷神暂停|萤石抓拍/);

  // 后续强制刷新时 dnshe-renew 在 Davflare 返回 404，应从 remote_cache 移除并隐藏工具分区
  delete remoteData['dnshe-renew'];
  const afterRemoveSnap = await loadHubSnapshot({ env: syncEnv, storage, http: mockHttp }, nowMs, { forceRefresh: true });
  assert.equal(afterRemoveSnap.syncStatus, 'synced');
  assert.equal(afterRemoveSnap.utilityTotalCount, 0);
  assert.equal(afterRemoveSnap.totalCount, 2);
  assert.equal(storage.getJSON('checkin_hub.remote_cache')['dnshe-renew'], undefined);

  // 仅接入工具模块时全尺寸 + HTML 正常渲染且无 flex
  const utilOnlyStorage = createStorage();
  const utilOnlyHttp = {
    async get(url) {
      const mod = new URL(url).searchParams.get('module');
      if (mod === 'dnshe-renew') {
        return {
          status: 200,
          text: async () => JSON.stringify({
            ok: true,
            meta: { hasAuth: false },
            data: { version: 1, lastSuccess: { ok: true, date: '2026-12-20', at: prevDayIso, message: '正常' }, lastStats: { total: 1, minDaysLeft: 20 } },
          }),
        };
      }
      return { status: 404, text: async () => '{"ok":false}' };
    },
  };
  for (const family of families) {
    const widget = await buildHubWidget({ env: syncEnv, storage: utilOnlyStorage, http: utilOnlyHttp, widgetFamily: family }, nowMs);
    assertNoFlex(widget);
    const text = JSON.stringify(widget);
    assert.doesNotMatch(text, /每日签到|0\/0/);
    if (family === 'accessoryInline') assert.match(text, /工具 1\/1 正常/);
    if (family === 'accessoryCircular') assert.match(text, /"1\/1"/);
    if (family === 'accessoryRectangular' || family === 'systemMedium' || family === 'systemLarge') {
      assert.match(text, /DNSHE 续期/);
    }
  }
  const htmlUtilOnly = await handleHttpStatus({
    env: syncEnv,
    storage: utilOnlyStorage,
    http: utilOnlyHttp,
    request: { url: 'http://checkin-hub.egern/status', headers: { Accept: 'text/html' } },
    respond: (p) => p,
  }, nowMs);
  assert.doesNotMatch(htmlUtilOnly.body, /每日签到/);
  assert.match(htmlUtilOnly.body, /工具与自动化/);
  assert.match(htmlUtilOnly.body, /DNSHE 续期/);

  // 0 个已接入模块时全尺寸 + HTML 正常渲染空态且保留同步状态
  const allEmptyHttp = { async get() { return { status: 404, text: async () => '{"ok":false}' }; } };
  for (const family of families) {
    const widget = await buildHubWidget({ env: syncEnv, storage: createStorage(), http: allEmptyHttp, widgetFamily: family }, nowMs);
    assertNoFlex(widget);
    const text = JSON.stringify(widget);
    if (family === 'accessoryInline') assert.match(text, /暂无模块/);
    if (family === 'systemMedium' || family === 'systemLarge') {
      assert.match(text, /暂无已接入 Davflare 的模块/);
      assert.match(text, /云端暂无数据/);
    }
  }
  const htmlEmpty = await handleHttpStatus({
    env: syncEnv,
    storage: createStorage(),
    http: allEmptyHttp,
    request: { url: 'http://checkin-hub.egern/status', headers: { Accept: 'text/html' } },
    respond: (p) => p,
  }, nowMs);
  assert.match(htmlEmpty.body, /暂无已接入 Davflare 的模块/);
  assert.match(htmlEmpty.body, /云端暂无数据/);
  assert.doesNotMatch(htmlEmpty.body, /每日签到|工具与自动化/);
});

test('systemLarge adaptive density, true left alignment, and summary minScale across screenshot/comfortable/dense/empty/error states', async () => {
  const nowMs = Date.parse('2026-12-22T20:10:00+08:00');
  const todayIso = new Date(nowMs - 120_000).toISOString();
  const syncEnv = {
    CHECKIN_HUB_SYNC_CODE: 'egc_layout_test',
    CHECKIN_HUB_SYNC_URL: 'https://davflare.anixuan.org',
  };

  const fullRemote = {
    'hetune-checkin': { ok: true, meta: { hasAuth: true }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-22', at: todayIso, message: '今日签到成功，到账 $0.1' } } },
    'huazhu-checkin': { ok: true, meta: { hasAuth: true }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-22', at: todayIso, message: '已签' }, lastStats: { memberPoint: 197, yearSignInCount: 8 } } },
    'jd-checkin': { ok: true, meta: { hasAuth: true }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-22', at: todayIso, message: '已签' }, lastStats: { jingBeans: 243 } } },
    'pdd-checkin': { ok: true, meta: { hasAuth: true }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-22', at: todayIso, message: '已签' }, lastStats: { point: 100, days: 2 } } },
    'taobao-hbqd-checkin': { ok: true, meta: { hasAuth: true }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-22', at: todayIso, message: '已签' }, lastStats: { amount: 45305, cashValue: '4.53' } } },
    'bili-checkin': { ok: true, meta: { hasAuth: true }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-22', at: todayIso, message: '已签' }, lastStats: { level: 4, money: 895 } } },
    'netease-checkin': { ok: true, meta: { hasAuth: true }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-22', at: todayIso, message: '云贝 +50' }, lastStats: { yunbeiDone: true, yunbeiNum: 50 } } },
    'dnshe-renew': { ok: true, meta: { hasAuth: true }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-22', at: todayIso, message: '正常' }, lastStats: { total: 11, minDaysLeft: 329 } } },
    'yjb-fund': { ok: true, meta: { hasAuth: true, summary: '11 只基金' }, data: { version: 1, cache: { rows: [{ dailyChangeAmount: 1.72 }], savedAt: nowMs, marketStatus: 'closed', dataStatus: 'last_success' } } },
    'exchange-rate': { ok: true, meta: { hasAuth: false, summary: 'CNY · 166 币种 · ER-API' }, data: { version: 1, caches: { CNY: { base: 'CNY', rates: { USD: 0.14 }, sourceShortName: 'ER-API', rateDate: '2026-12-22', fetchedAt: nowMs } } } },
  };

  function makeHttp(dataMap) {
    return {
      async get(url) {
        const mod = new URL(url).searchParams.get('module');
        if (Object.prototype.hasOwnProperty.call(dataMap, mod)) {
          return { status: 200, text: async () => JSON.stringify(dataMap[mod]) };
        }
        return { status: 404, text: async () => '{"ok":false}' };
      },
    };
  }

  function fixedCellsOfRow(row) {
    return row.children.filter((c) => c.type === 'stack' && typeof c.width === 'number' && c.children?.length > 0);
  }

  function summaryTextOfRow(row) {
    return row.children.find((c) => c.type === 'text' && c.textAlign === 'right');
  }

  // 1) Screenshot scenario: 7 checkin + 1 utility + 2 market = 10 rows in systemLarge (compact tier)
  const screenshotWidget = await buildHubWidget(
    { env: syncEnv, storage: createStorage(), http: makeHttp(fullRemote), widgetFamily: 'systemLarge' },
    nowMs,
  );
  assertNoFlex(screenshotWidget);
  assert.ok(screenshotWidget.gap <= 4, `expected compact widget.gap <= 4, got ${screenshotWidget.gap}`);
  const screenshotJson = JSON.stringify(screenshotWidget);
  for (const name of ['综合任务总览', '河图', '华住会', '京东', '拼多多', '淘宝红包', 'B站', '网易云音乐', 'DNSHE 续期', '养基宝持仓', '实时汇率', '凭据有效 · Davflare 已同步']) {
    assert.match(screenshotJson, new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  const checkinCard = screenshotWidget.children[1];
  const utilCard = screenshotWidget.children[3];
  const marketCard = screenshotWidget.children[5];
  assert.ok(checkinCard.gap <= 4 && checkinCard.padding[0] <= 6);
  assert.ok(utilCard.gap <= 4 && utilCard.padding[0] <= 6);
  assert.ok(marketCard.gap <= 4 && marketCard.padding[0] <= 6);
  assert.equal(checkinCard.children.length, 7);
  assert.equal(utilCard.children.length, 1);
  assert.equal(marketCard.children.length, 2);

  for (const row of checkinCard.children) {
    const fixed = fixedCellsOfRow(row);
    assert.deepEqual(fixed.map((c) => c.width), [66, 42, 46]);
    // Name cell must use [text, spacer] so SwiftUI left-aligns instead of centering
    assert.equal(fixed[0].children.length, 2);
    assert.equal(fixed[0].children[0].type, 'text');
    assert.equal(fixed[0].children[1].type, 'spacer');
    const summary = summaryTextOfRow(row);
    assert.ok(summary && summary.minScale <= 0.7, `expected summary minScale <= 0.7, got ${summary?.minScale}`);
  }
  for (const row of [...utilCard.children, ...marketCard.children]) {
    const fixed = fixedCellsOfRow(row);
    assert.deepEqual(fixed.map((c) => c.width), [66, 46]);
    assert.equal(fixed[0].children.length, 2);
    assert.equal(fixed[0].children[0].type, 'text');
    assert.equal(fixed[0].children[1].type, 'spacer');
    const summary = summaryTextOfRow(row);
    assert.ok(summary && summary.minScale <= 0.7, `expected summary minScale <= 0.7, got ${summary?.minScale}`);
  }

  // Right-aligned fixed cell in systemSmall must use [spacer, text]
  const smallWidget = await buildHubWidget(
    { env: syncEnv, storage: createStorage(), http: makeHttp(fullRemote), widgetFamily: 'systemSmall' },
    nowMs,
  );
  assertNoFlex(smallWidget);
  const firstSmallRow = smallWidget.children[1].children[0];
  const smallFixed = fixedCellsOfRow(firstSmallRow);
  assert.equal(smallFixed[0].children[0].type, 'text');
  assert.equal(smallFixed[0].children[1].type, 'spacer');
  assert.equal(smallFixed[1].children[0].type, 'spacer');
  assert.equal(smallFixed[1].children[1].type, 'text');
  assert.ok(smallWidget.gap <= 3);

  // 2) Comfortable tier: <= 6 rows and <= 1 extra section
  const comfyRemote = {
    'hetune-checkin': fullRemote['hetune-checkin'],
    'jd-checkin': fullRemote['jd-checkin'],
    'dnshe-renew': fullRemote['dnshe-renew'],
  };
  const comfyWidget = await buildHubWidget(
    { env: syncEnv, storage: createStorage(), http: makeHttp(comfyRemote), widgetFamily: 'systemLarge' },
    nowMs,
  );
  assertNoFlex(comfyWidget);
  assert.equal(comfyWidget.gap, 7);
  assert.deepEqual(fixedCellsOfRow(comfyWidget.children[1].children[0]).map((c) => c.width), [68, 44, 48]);

  // 3) Dense tier: all 16 modules connected in systemLarge
  const denseRemote = {
    ...fullRemote,
    'cloud189-checkin': { ok: true, meta: { hasAuth: true }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-22', at: todayIso, message: '+120M' } } },
    'tieba-checkin': { ok: true, meta: { hasAuth: true }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-22', at: todayIso, message: '已签' }, lastStats: { total: 5, signed: 5 } } },
    'v2ex-checkin': { ok: true, meta: { hasAuth: true }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-22', at: todayIso, message: '已签' }, lastStats: { days: 10 } } },
    'weibo-checkin': { ok: true, meta: { hasAuth: true }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-22', at: todayIso, message: '已签' }, lastStats: { total: 3, signed: 3 } } },
    'leigod-pause': { ok: true, meta: { hasAuth: true }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-22', at: todayIso, message: '已暂停' } } },
    'ezviz-capture': { ok: true, meta: { hasAuth: true }, data: { version: 1, lastSuccess: { ok: true, date: '2026-12-22', at: todayIso, message: '已抓拍' } } },
  };
  const denseWidget = await buildHubWidget(
    { env: syncEnv, storage: createStorage(), http: makeHttp(denseRemote), widgetFamily: 'systemLarge' },
    nowMs,
  );
  assertNoFlex(denseWidget);
  assert.ok(denseWidget.gap <= 3, `expected dense widget.gap <= 3, got ${denseWidget.gap}`);
  assert.ok(denseWidget.children[1].gap <= 3, `expected dense card.gap <= 3, got ${denseWidget.children[1].gap}`);
  assert.deepEqual(fixedCellsOfRow(denseWidget.children[1].children[0]).map((c) => c.width), [62, 38, 42]);

  // 4) Empty & error states render cleanly in systemLarge without flex
  const emptyLarge = await buildHubWidget(
    { env: syncEnv, storage: createStorage(), http: makeHttp({}), widgetFamily: 'systemLarge' },
    nowMs,
  );
  assertNoFlex(emptyLarge);
  assert.match(JSON.stringify(emptyLarge), /暂无已接入 Davflare 的模块/);

  const errLarge = await buildHubWidget(
    {
      env: syncEnv,
      storage: createStorage(),
      http: { async get() { return { status: 500, text: async () => 'err' }; } },
      widgetFamily: 'systemLarge',
    },
    nowMs,
  );
  assertNoFlex(errLarge);
  assert.match(JSON.stringify(errLarge), /同步请求失败/);
});
