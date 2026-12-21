import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import hubMain, {
  parseEnabledModules,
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

  assert.match(yamlText, /^name:\s*"?每日签到总览"?$/m);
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
    'CHECKIN_HUB_TITLE',
    'CHECKIN_HUB_SYNC_CODE',
    'CHECKIN_HUB_SYNC_URL',
    'CHECKIN_HUB_RANDOM_WINDOW',
  ]) {
    assert.match(yamlText, new RegExp(`^\\s+${key}:`, 'm'));
  }

  assert.match(yamlText, /^widgets:/m);
  assert.match(yamlText, /-\s+name:\s*"每日签到总览"\s*\n\s+script_name:\s*"每日签到总览"/);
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
      const expectedWidths = family === 'systemLarge' ? [62, 52, 58] : [54, 42, 48];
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
      const rows = widget.children.slice(1);
      for (const row of rows) {
        const fixedWidths = row.children.filter((c) => typeof c.width === 'number' && c.children?.length > 0).map((c) => c.width);
        assert.deepEqual(fixedWidths, [42, 28, 34]);
      }
    }
  }

  const defaultOut = await hubMain(ctx);
  assert.equal(defaultOut.type, 'widget');
});

test('Davflare auth-code cross-device mode aggregates 5 modules onto isolated empty desktop without leaking secrets', async () => {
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

  assert.equal(fetchedModules.length, 11);
  const json = JSON.stringify(widget);
  assert.match(json, /11\/11 已签/);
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
  assert.equal(parseEnabledModules('').length, 11);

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

  // 未捕获凭据：显示“未捕获”
  const missingSnap = await loadHubSnapshot({
    env: { CHECKIN_HUB_MODULES: 'jd-checkin' },
    storage: createStorage(),
  }, nowMs);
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
  assert.equal(fullCachedSnap.checkedInCount, 11);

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
  assert.deepEqual(requested.sort(), ['bili-checkin', 'cloud189-checkin', 'huazhu-checkin', 'jd-checkin', 'netease-checkin', 'pdd-checkin', 'taobao-hbqd-checkin', 'tieba-checkin', 'v2ex-checkin', 'weibo-checkin']);
  assert.equal(partialSnap.syncStatus, 'synced');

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
  assert.match(htmlRes.body, /11\/11 已签/);
  assert.match(htmlRes.body, /Davflare 已同步/);
  assert.match(htmlRes.body, /2026-12-21 10:19:25/);
  assert.match(htmlRes.body, /https:\/\/m\.pinduoduo\.net\/__egern\/checkin/);
  assert.match(htmlRes.body, /https:\/\/h5api\.m\.taobao\.com\/__egern\/checkin/);
  assert.match(htmlRes.body, /https:\/\/cloud\.189\.cn\/__egern\/checkin/);
  assert.match(htmlRes.body, /https:\/\/music\.163\.com\/__egern\/checkin/);
  assert.doesNotMatch(htmlRes.body, /secret-ht-tok|never-leak-cookie|egc_hub_web_secret_888/);
  assert.equal(getCount, 10);

  // /refresh forces re-fetch of all 11 modules including locally valid hetune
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
  assert.equal(parsed.checkedInCount, 11);
  assert.match(parsed.updatedDateTimeSeconds, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  assert.equal(getCount, 21);
});
