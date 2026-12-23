import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import hetuneMain, {
  captureRequest,
  captureRefreshRequest,
  captureAuthResponse,
  checkin,
  runScheduledCheckin,
  buildStatusWidget,
  inspectDailyCacheValidity,
} from '../modules/hetune-checkin/hetune-checkin.js';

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
    dump() {
      return kv;
    },
  };
}

function makeEgernHttpResponse(status, bodyObj, headers = {}) {
  const raw = typeof bodyObj === 'string' ? bodyObj : JSON.stringify(bodyObj);
  // 故意不提供 response.ok，模拟 Egern ctx.http 真实返回对象
  return {
    status,
    headers,
    async text() {
      return raw;
    },
    async json() {
      return JSON.parse(raw);
    },
  };
}

test('hetune-checkin module YAML has unified metadata and 10 script entries pointing to Yaniuan/egern-modules', () => {
  const yamlPath = path.join(REPO_ROOT, 'modules/hetune-checkin/hetune-checkin.yaml');
  const jsPath = path.join(REPO_ROOT, 'modules/hetune-checkin/hetune-checkin.js');
  const yamlText = fs.readFileSync(yamlPath, 'utf8');
  const jsText = fs.readFileSync(jsPath, 'utf8');

  assert.match(yamlText, /^name:\s*"?河图每日签到"?$/m);
  assert.match(yamlText, /^author:\s*"?Yaniuan"?$/m);
  assert.match(yamlText, /homepage:\s*"?https:\/\/github\.com\/Yaniuan\/egern-modules"?/m);
  assert.match(yamlText, /manual:\s*"?https:\/\/github\.com\/Yaniuan\/egern-modules\/blob\/main\/modules\/hetune-checkin\/README\.md"?/m);
  assert.match(yamlText, /hetune\.top/);
  assert.doesNotMatch(yamlText, /hetune-egern-checkin/);

  const scriptUrls = [...yamlText.matchAll(/script_url:\s*"?([^"\s]+)"?/g)].map((m) => m[1]);
  assert.equal(scriptUrls.length, 10);
  for (const url of scriptUrls) {
    assert.match(
      url,
      /^https:\/\/raw\.githubusercontent\.com\/Yaniuan\/egern-modules\/main\/modules\/hetune-checkin\/hetune-checkin\.js(\?v=[^\s]+)?$/,
    );
  }

  for (const key of [
    'HETUNE_CAPTURE',
    'HETUNE_CAPTURE_NOTIFY',
    'HETUNE_CHECKIN_ENABLED',
    'HETUNE_CHECKIN_NOTIFY',
    'HETUNE_RANDOM_SCHEDULE',
    'HETUNE_RANDOM_WINDOW',
    'HETUNE_REFRESH_TOKEN',
    'HETUNE_POLICY',
    'HETUNE_SYNC_CODE',
    'HETUNE_SYNC_URL',
  ]) {
    assert.match(yamlText, new RegExp(`^\\s+${key}:`, 'm'));
  }
  assert.match(yamlText, /CHECKIN_CRON:\s*"\*\/5 8-10 \* \* \*"/);

  assert.match(yamlText, /MODE:\s*"http-checkin"/);
  assert.match(yamlText, /MODE:\s*"http-status"/);
  assert.match(yamlText, /MODE:\s*"checkin-manual"/);
  assert.match(yamlText, /MODE:\s*"status"/);
  assert.match(yamlText, /^widgets:/m);
  assert.match(yamlText, /-\s+name:\s*"河图签到状态"\s*\n\s+script_name:\s*"河图 · 登录态与签到状态"/);
  assert.doesNotMatch(yamlText, /河图立即签到/);
  assert.doesNotMatch(jsText, /from\s+['"]node:/);
  assert.doesNotMatch(jsText, /require\s*\(/);
});

test('MITM capture preserves raw body strings and saves tokens, expiry, and cookies', async () => {
  const storage = createStorage();
  const notices = [];
  const ctx = {
    env: {},
    storage,
    notify(n) {
      notices.push(n);
    },
    request: {
      url: 'https://hetune.top/api/v1/hetu/member',
      headers: {
        Authorization: 'Bearer access-from-req',
        Cookie: 'cf_clearance=abc; theme=dark',
      },
    },
  };

  await captureRequest(ctx);
  assert.equal(storage.get('hetune.access_token'), 'access-from-req');
  assert.deepEqual(storage.getJSON('hetune.cookies'), { cf_clearance: 'abc', theme: 'dark' });
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /抓取进行中/);

  const rawRefreshReq = '{"refresh_token":"refresh-from-req"}';
  const reqPassThrough = await captureRefreshRequest({
    ...ctx,
    request: {
      url: 'https://hetune.top/api/v1/auth/refresh',
      async text() {
        return rawRefreshReq;
      },
    },
  });
  assert.equal(reqPassThrough.body, rawRefreshReq);
  assert.equal(storage.get('hetune.refresh_token'), 'refresh-from-req');
  assert.equal(notices.length, 2);
  assert.match(notices[1].title, /抓取完成/);

  const rawAuthResp = JSON.stringify({
    code: 0,
    data: {
      access_token: 'access-from-auth',
      refresh_token: 'refresh-from-auth',
      expires_in: 3600,
    },
  });
  const respPassThrough = await captureAuthResponse({
    ...ctx,
    request: { url: 'https://hetune.top/api/v1/auth/login' },
    response: {
      status: 200,
      headers: { 'set-cookie': ['sid=xyz; Path=/; HttpOnly'] },
      async text() {
        return rawAuthResp;
      },
    },
  });
  assert.equal(respPassThrough.body, rawAuthResp);
  assert.equal(storage.get('hetune.access_token'), 'access-from-auth');
  assert.equal(storage.get('hetune.refresh_token'), 'refresh-from-auth');
  assert.ok(Number(storage.get('hetune.token_expires_at')) > Date.now());
  assert.equal(storage.getJSON('hetune.cookies').sid, 'xyz');
});

test('checkin succeeds on Egern HTTP 200 without response.ok and handles already-checked-in', async () => {
  const now = 1_797_200_000_000;
  const storage = createStorage({
    'hetune.access_token': 'valid-access',
    'hetune.refresh_token': 'valid-refresh',
    'hetune.token_expires_at': String(now + 3600_000),
    'hetune.cookies': { sid: 's1' },
  });
  const requests = [];
  const notices = [];
  let mode = 'credit';

  const ctx = {
    env: { HETUNE_POLICY: 'Direct' },
    storage,
    notify(n) {
      notices.push(n);
    },
    http: {
      async post(url, options) {
        requests.push({ url, options });
        if (mode === 'credit') {
          return makeEgernHttpResponse(200, {
            code: 0,
            data: { credited: true, amount: 0.25 },
          });
        }
        return makeEgernHttpResponse(200, {
          code: 0,
          data: { credited: false, checkin_done: true },
        });
      },
    },
  };

  const r1 = await checkin(ctx, { nowMs: 1_797_200_000_000 });
  assert.equal(r1.ok, true);
  assert.equal(r1.message, '今日签到成功，到账 $0.25');
  assert.equal(requests[0].url, 'https://hetune.top/api/v1/hetu/member/checkin');
  assert.equal(requests[0].options.body, '{}');
  assert.equal(requests[0].options.policy, 'Direct');
  assert.equal(requests[0].options.headers.Authorization, 'Bearer valid-access');
  assert.equal(requests[0].options.headers.Cookie, 'sid=s1');
  assert.equal(notices[0].body, '今日签到成功，到账 $0.25');

  mode = 'done';
  const r2 = await checkin(ctx, { nowMs: 1_797_200_060_000 });
  assert.equal(r2.message, '今日已签到，无需重复领取');
});

test('checkin auto-refreshes expired token (proactive and 401 retry) and supports HETUNE_REFRESH_TOKEN fallback', async () => {
  // 1) 401 触发自动刷新并旋转 refresh_token
  const storage = createStorage({
    'hetune.access_token': 'stale-access',
    'hetune.refresh_token': 'old-refresh',
    'hetune.token_expires_at': String(Date.now() + 3600_000),
  });
  let checkinCalls = 0;
  const ctx401 = {
    env: {},
    storage,
    notify() {},
    http: {
      async post(url, options) {
        if (url.endsWith('/auth/refresh')) {
          assert.equal(JSON.parse(options.body).refresh_token, 'old-refresh');
          return makeEgernHttpResponse(200, {
            code: 0,
            data: {
              access_token: 'new-access',
              refresh_token: 'new-refresh',
              expires_in: 7200,
            },
          }, { 'Set-Cookie': ['sid=rotated; Path=/'] });
        }
        checkinCalls += 1;
        if (checkinCalls === 1) {
          assert.equal(options.headers.Authorization, 'Bearer stale-access');
          return makeEgernHttpResponse(401, { code: 401, message: 'unauthorized' });
        }
        assert.equal(options.headers.Authorization, 'Bearer new-access');
        assert.match(options.headers.Cookie, /sid=rotated/);
        return makeEgernHttpResponse(200, { code: 0, data: { credited: true, amount: 0.5 } });
      },
    },
  };

  const res401 = await checkin(ctx401);
  assert.equal(res401.message, '今日签到成功，到账 $0.5');
  assert.equal(storage.get('hetune.access_token'), 'new-access');
  assert.equal(storage.get('hetune.refresh_token'), 'new-refresh');

  // 2) 冷启动仅有 HETUNE_REFRESH_TOKEN 环境变量时主动先换取 access_token
  const emptyStorage = createStorage();
  const ctxEnv = {
    env: { HETUNE_REFRESH_TOKEN: 'env-refresh-token', MODE: 'checkin-manual' },
    storage: emptyStorage,
    notify() {},
    http: {
      async post(url, options) {
        if (url.endsWith('/auth/refresh')) {
          assert.equal(JSON.parse(options.body).refresh_token, 'env-refresh-token');
          return makeEgernHttpResponse(200, {
            code: 0,
            data: { access_token: 'env-access', refresh_token: 'env-refresh-2', expires_in: 3600 },
          });
        }
        assert.equal(options.headers.Authorization, 'Bearer env-access');
        return makeEgernHttpResponse(200, { code: 0, data: { credited: true, amount: 0.1 } });
      },
    },
  };

  const widget = await hetuneMain(ctxEnv);
  assert.equal(widget.type, 'widget');
  assert.equal(emptyStorage.get('hetune.access_token'), 'env-access');
});

test('status mode returns polished Widget DSL across sizes without notifications or token leaks', async () => {
  const secretAccess = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.secretAccessPayload';
  const secretRefresh = 'secret-refresh-token-value';
  const storage = createStorage({
    'hetune.access_token': secretAccess,
    'hetune.refresh_token': secretRefresh,
    'hetune.token_expires_at': String(1_797_203_600_000),
    'hetune.cookies': { sid: 's1', cf: 'c1' },
    'hetune.last_result': {
      at: '2026-12-14T00:00:00.000Z',
      date: '2026-12-14',
      ok: true,
      message: '今日签到成功，到账 $0.25',
    },
  });

  function assertNoFlex(node) {
    assert.equal(node.flex, undefined);
    if (Array.isArray(node.children)) node.children.forEach(assertNoFlex);
  }

  const notices = [];
  for (const widgetFamily of [
    'systemSmall',
    'systemMedium',
    'systemLarge',
    'accessoryInline',
    'accessoryCircular',
    'accessoryRectangular',
  ]) {
    const widget = await hetuneMain({
      env: { MODE: 'status' },
      widgetFamily,
      storage,
      notify(n) {
        notices.push(n);
      },
    });
    assert.equal(widget.type, 'widget');
    assert.equal(widget.url, undefined);
    assert.ok(!Number.isNaN(Date.parse(widget.refreshAfter)));
    assertNoFlex(widget);
    const serialized = JSON.stringify(widget);
    assert.doesNotMatch(serialized, new RegExp(secretAccess));
    assert.doesNotMatch(serialized, new RegExp(secretRefresh));
    assert.doesNotMatch(serialized, /Cookie/);
    assert.doesNotMatch(serialized, /点击.*立即签到/);
  }
  assert.equal(notices.length, 0, 'background widget refresh should not trigger popup notifications');

  const todayMs = Date.parse('2026-12-14T02:00:00+08:00');
  const todayWidget = await buildStatusWidget({ env: {}, widgetFamily: 'systemMedium', storage }, todayMs);
  const todayText = JSON.stringify(todayWidget);
  assert.match(todayText, /今日已签/);
  assert.match(todayText, /完整 \(可自动续签\)/);
  assert.match(todayText, /今日签到成功，到账 \$0\.25/);
});

test('http-checkin and http-status trigger endpoints respond via ctx.respond without leaking tokens', async () => {
  const secretAccess = 'secret-jwt-access-token';
  const secretRefresh = 'secret-jwt-refresh-token';
  const storage = createStorage({
    'hetune.access_token': secretAccess,
    'hetune.refresh_token': secretRefresh,
    'hetune.token_expires_at': String(Date.now() + 3600_000),
    'hetune.cookies': { sid: 's1' },
  });

  let respondedPayload = null;
  const htmlRes = await hetuneMain({
    env: { MODE: 'http-checkin' },
    storage,
    request: { url: 'https://hetune.top/__egern/checkin', headers: { Accept: 'text/html' } },
    notify() {},
    respond(payload) {
      respondedPayload = payload;
      return payload;
    },
    http: {
      async post() {
        return makeEgernHttpResponse(200, { code: 0, data: { credited: true, amount: 0.3 } });
      },
    },
  });
  assert.equal(respondedPayload, htmlRes);
  assert.equal(respondedPayload.status, 200);
  assert.match(respondedPayload.body, /数据日期/);
  assert.match(respondedPayload.body, /\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/);
  assert.match(respondedPayload.headers['Content-Type'], /text\/html/);
  assert.match(respondedPayload.body, /今日签到成功，到账 \$0\.3/);
  assert.doesNotMatch(respondedPayload.body, new RegExp(secretAccess));
  assert.doesNotMatch(respondedPayload.body, new RegExp(secretRefresh));

  const jsonStatus = await hetuneMain({
    env: { MODE: 'http-status' },
    storage,
    request: { url: 'https://hetune.top/__egern/status?format=json', headers: {} },
    respond(payload) {
      return payload;
    },
  });
  assert.equal(jsonStatus.status, 200);
  assert.match(jsonStatus.headers['Content-Type'], /application\/json/);
  const parsed = JSON.parse(jsonStatus.body);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.hasAccessToken, true);
  assert.equal(parsed.hasRefreshToken, true);
  assert.doesNotMatch(jsonStatus.body, new RegExp(secretAccess));
  assert.doesNotMatch(jsonStatus.body, new RegExp(secretRefresh));
});

test('runScheduledCheckin applies random daily window, jitter, fast-skip, and disable override', async () => {
  const storage = createStorage({
    'hetune.access_token': 'valid-access',
    'hetune.refresh_token': 'valid-refresh',
    'hetune.token_expires_at': String(Date.parse('2026-12-21T00:00:00+08:00')),
  });
  let httpCalls = 0;
  const sleeps = [];
  const ctx = {
    env: {},
    storage,
    notify() {},
    http: {
      async post() {
        httpCalls += 1;
        return makeEgernHttpResponse(200, { code: 0, data: { credited: true, amount: 0.2 } });
      },
    },
  };
  const seq = [0.5, 0.4];
  const randomFn = () => seq.shift() ?? 0;
  const sleepFn = async (ms) => {
    sleeps.push(ms);
  };

  // 1) 窗口内 08:00 触发，随机目标应落在 09:30（0.5 * 180 = 90min），未到点跳过
  const early = await runScheduledCheckin(ctx, {
    nowMs: Date.parse('2026-12-20T08:00:00+08:00'),
    randomFn,
    sleepFn,
  });
  assert.equal(early.skipped, true);
  assert.equal(early.reason, 'before_random_target');
  assert.equal(early.targetTime, '09:30');
  assert.equal(httpCalls, 0);

  const widget = await buildStatusWidget({ env: {}, storage }, Date.parse('2026-12-20T08:05:00+08:00'));
  assert.match(JSON.stringify(widget), /今日计划 09:30 签到/);

  // 2) 到点后带秒级抖动执行（floor(0.4 * 15) = 6s）
  const done = await runScheduledCheckin(ctx, {
    nowMs: Date.parse('2026-12-20T09:30:00+08:00'),
    randomFn,
    sleepFn,
  });
  assert.equal(done.ok, true);
  assert.equal(httpCalls, 1);
  assert.deepEqual(sleeps, [6000]);

  // 3) 同日已签后直接毫秒级跳过
  const repeat = await runScheduledCheckin(ctx, {
    nowMs: Date.parse('2026-12-20T09:35:00+08:00'),
    randomFn,
    sleepFn,
  });
  assert.equal(repeat.skipped, true);
  assert.equal(repeat.reason, 'already_checked_in');
  assert.equal(httpCalls, 1);

  // 4) 自定义窗口 09-12 与关闭随机模式
  const storage2 = createStorage({
    'hetune.access_token': 'valid-access',
    'hetune.refresh_token': 'valid-refresh',
    'hetune.token_expires_at': String(Date.parse('2026-12-21T00:00:00+08:00')),
  });
  const customEarly = await runScheduledCheckin(
    { ...ctx, env: { HETUNE_RANDOM_WINDOW: '09-12' }, storage: storage2 },
    { nowMs: Date.parse('2026-12-20T08:50:00+08:00'), randomFn: () => 0.5, sleepFn },
  );
  assert.equal(customEarly.skipped, true);
  assert.equal(customEarly.targetTime, '10:30');

  const bypass = await runScheduledCheckin(
    { ...ctx, env: { HETUNE_RANDOM_SCHEDULE: 'false' }, storage: storage2 },
    { nowMs: Date.parse('2026-12-20T08:50:00+08:00'), randomFn: () => 0.5, sleepFn },
  );
  assert.equal(bypass.ok, true);
  assert.equal(httpCalls, 2);
});

test('buildStatusWidget adapts refreshAfter (stops refreshing after daily checkin)', async () => {
  const checkedStorage = createStorage({
    'hetune.last_result': { at: '2026-12-20T01:30:00.000Z', date: '2026-12-20', ok: true, status: 'success', message: 'ok' },
  });
  const checkedWidget = await buildStatusWidget({ env: {}, storage: checkedStorage }, Date.parse('2026-12-20T09:40:00+08:00'));
  assert.equal(checkedWidget.refreshAfter, new Date('2026-12-21T00:05:00+08:00').toISOString());

  const emptyStorage = createStorage();
  const beforeWin = await buildStatusWidget({ env: {}, storage: emptyStorage }, Date.parse('2026-12-20T01:30:00+08:00'));
  assert.equal(beforeWin.refreshAfter, new Date('2026-12-20T08:05:00+08:00').toISOString());

  const inWin = await buildStatusWidget({ env: {}, storage: emptyStorage }, Date.parse('2026-12-20T09:00:00+08:00'));
  assert.equal(inWin.refreshAfter, new Date('2026-12-20T09:10:00+08:00').toISOString());

  const afterWin = await buildStatusWidget({ env: {}, storage: emptyStorage }, Date.parse('2026-12-20T12:00:00+08:00'));
  assert.equal(afterWin.refreshAfter, new Date('2026-12-20T12:30:00+08:00').toISOString());
});

test('unified daily cache validity, cache reuse, expiry display, and refetch failure/success retention', async () => {
  const nowMs = Date.now();
  const fmtUtc8 = (ms) => {
    const d = new Date(ms + 8 * 3600 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  };
  const todayDate = fmtUtc8(nowMs).slice(0, 10);
  const yesterdayMs = nowMs - 24 * 3600 * 1000;
  const yesterdayDate = fmtUtc8(yesterdayMs).slice(0, 10);
  const secretAccess = 'secret-cache-test-access';
  const secretRefresh = 'secret-cache-test-refresh';

  const assertNoFlex = (node) => {
    assert.equal(node.flex, undefined);
    if (Array.isArray(node.children)) node.children.forEach(assertNoFlex);
  };

  // 1) 未过期：复用缓存，不发网络请求
  const validRecord = {
    at: new Date(nowMs - 60_000).toISOString(),
    date: todayDate,
    ok: true,
    status: 200,
    message: '今日签到成功，到账 $0.25',
  };
  const validStorage = createStorage({
    'hetune.access_token': secretAccess,
    'hetune.refresh_token': secretRefresh,
    'hetune.token_expires_at': String(nowMs + 3600_000),
    'hetune.last_success': validRecord,
    'hetune.last_result': validRecord,
  });
  let validHttpCalls = 0;
  const validHttpRes = await hetuneMain({
    env: { MODE: 'http-checkin' },
    storage: validStorage,
    request: { url: 'https://hetune.top/__egern/checkin', headers: { Accept: 'text/html' } },
    respond: (p) => p,
    http: { async post() { validHttpCalls += 1; throw new Error('should not fetch'); } },
  });
  assert.equal(validHttpCalls, 0);
  assert.match(validHttpRes.body, /已复用缓存/);
  assert.match(validHttpRes.body, /有效（今日已签）/);
  assert.match(validHttpRes.body, /\?force=1/);
  assert.doesNotMatch(validHttpRes.body, new RegExp(secretAccess));
  assert.doesNotMatch(validHttpRes.body, new RegExp(secretRefresh));

  const validJsonRes = await hetuneMain({
    env: { MODE: 'http-checkin' },
    storage: validStorage,
    request: { url: 'https://hetune.top/__egern/checkin?format=json', headers: {} },
    respond: (p) => p,
    http: { async post() { validHttpCalls += 1; throw new Error('should not fetch'); } },
  });
  assert.equal(validHttpCalls, 0);
  assert.equal(JSON.parse(validJsonRes.body).result.reusedCache, true);

  const schedSkip = await runScheduledCheckin({
    env: {},
    storage: validStorage,
    http: { async post() { validHttpCalls += 1; throw new Error('should not fetch'); } },
  }, { nowMs });
  assert.equal(schedSkip.skipped, true);
  assert.equal(schedSkip.reason, 'already_checked_in');
  assert.equal(validHttpCalls, 0);

  // 2) 已过期：小组件与网页均明确显示过期与重抓入口
  const oldSuccess = {
    at: new Date(yesterdayMs).toISOString(),
    date: yesterdayDate,
    ok: true,
    status: 200,
    message: '昨日签到成功，到账 $0.18',
  };
  const expiredStorage = createStorage({
    'hetune.access_token': secretAccess,
    'hetune.refresh_token': secretRefresh,
    'hetune.token_expires_at': String(nowMs + 3600_000),
    'hetune.last_success': oldSuccess,
    'hetune.last_result': oldSuccess,
  });
  const expiredValidity = inspectDailyCacheValidity(oldSuccess, oldSuccess, nowMs);
  assert.equal(expiredValidity.isExpired, true);
  assert.equal(expiredValidity.validityStatus, 'expired');

  const expiredHtml = await hetuneMain({
    env: { MODE: 'http-status' },
    storage: expiredStorage,
    request: { url: 'https://hetune.top/__egern/status', headers: {} },
    respond: (p) => p,
  });
  assert.match(expiredHtml.body, /跨日待签/);
  assert.match(expiredHtml.body, /昨日数据/);
  assert.match(expiredHtml.body, /昨日签到成功，到账 \$0\.18/);
  assert.match(expiredHtml.body, /https:\/\/hetune\.top\/__egern\/checkin/);

  for (const family of ['systemSmall', 'systemMedium', 'systemLarge', 'accessoryRectangular']) {
    const w = await buildStatusWidget({ env: {}, widgetFamily: family, storage: expiredStorage }, nowMs);
    assertNoFlex(w);
    const s = JSON.stringify(w);
    if (family === 'accessoryRectangular') {
      assert.match(s, /待签到/);
    } else {
      assert.match(s, /昨日数据/);
    }
    assert.doesNotMatch(s, /点击.*立即签到/);
    assert.doesNotMatch(s, new RegExp(secretAccess));
  }

  // 3) 重新抓取失败：保留上次成功数据及原时间，并明确标示仍已过期
  const failHtml = await hetuneMain({
    env: { MODE: 'http-checkin' },
    storage: expiredStorage,
    request: { url: 'https://hetune.top/__egern/checkin', headers: { Accept: 'text/html' } },
    notify() {},
    respond: (p) => p,
    http: { async post() { return makeEgernHttpResponse(500, { message: '上游服务异常' }); } },
  });
  assert.match(failHtml.body, /重新抓取失败/);
  assert.match(failHtml.body, /数据仍已过期/);
  assert.match(failHtml.body, /昨日签到成功，到账 \$0\.18/);
  assert.deepEqual(expiredStorage.getJSON('hetune.last_success'), oldSuccess);
  assert.equal(expiredStorage.getJSON('hetune.last_result').ok, false);

  const failJsonStatus = await hetuneMain({
    env: { MODE: 'http-status' },
    storage: expiredStorage,
    request: { url: 'https://hetune.top/__egern/status?format=json', headers: {} },
    respond: (p) => p,
  });
  const failParsed = JSON.parse(failJsonStatus.body);
  assert.equal(failParsed.isExpired, true);
  assert.equal(failParsed.refetchFailed, true);
  assert.equal(failParsed.validityStatus, 'expired_refetch_failed');
  assert.equal(failParsed.lastSuccessAt, oldSuccess.at);

  const failWidget = await buildStatusWidget({ env: {}, widgetFamily: 'systemMedium', storage: expiredStorage }, nowMs);
  assertNoFlex(failWidget);
  const failWidgetText = JSON.stringify(failWidget);
  assert.match(failWidgetText, /已过期·失败/);
  assert.match(failWidgetText, /数据已过期/);
  assert.match(failWidgetText, /上次 /);
  assert.doesNotMatch(failWidgetText, /刷新 \d{2}:\d{2}/);

  // 4) 重新抓取成功：更新缓存、数据和时间，小组件与网页一致
  const okHtml = await hetuneMain({
    env: { MODE: 'http-checkin' },
    storage: expiredStorage,
    request: { url: 'https://hetune.top/__egern/checkin', headers: { Accept: 'text/html' } },
    notify() {},
    respond: (p) => p,
    http: { async post() { return makeEgernHttpResponse(200, { code: 0, data: { credited: true, amount: 0.42 } }); } },
  });
  assert.match(okHtml.body, /今日签到成功，到账 \$0\.42/);
  assert.match(okHtml.body, /有效（今日已签）/);
  assert.equal(expiredStorage.getJSON('hetune.last_success').ok, true);
  assert.equal(expiredStorage.getJSON('hetune.last_success').date, todayDate);
  const refreshedWidget = await buildStatusWidget({ env: {}, widgetFamily: 'systemMedium', storage: expiredStorage }, nowMs);
  assert.match(JSON.stringify(refreshedWidget), /今日已签/);
  assert.match(JSON.stringify(refreshedWidget), /今日签到成功，到账 \$0\.42/);
});

test('hetune-checkin Davflare auth-code sync: full sync, isolated desktop reuse, 401 fallback, empty local-only, and failure retention', async () => {
  const nowMs = Date.parse('2026-12-20T09:30:00+08:00');
  const syncCode = 'egc_hetune_test_12345';
  const syncBaseUrl = 'https://davflare.anixuan.org';
  const syncEnv = {
    HETUNE_SYNC_URL: syncBaseUrl,
    HETUNE_SYNC_CODE: syncCode,
    HETUNE_RANDOM_SCHEDULE: 'false',
  };
  const remoteRecords = new Map();
  let uploadCount = 0;
  let downloadCount = 0;
  let hetuneCalls = 0;
  let failHetune = false;
  let rejectCode = false;

  const mockHttp = {
    async get(url, options) {
      const parsed = new URL(url);
      if (parsed.origin === syncBaseUrl && parsed.pathname === '/api/egern/sync') {
        downloadCount += 1;
        assert.equal(parsed.searchParams.get('module'), 'hetune-checkin');
        const presented = options?.headers?.['X-Egern-Code'] || '';
        assert.equal(options?.headers?.Authorization, `Bearer ${presented}`);
        if (rejectCode || presented !== syncCode) {
          return makeEgernHttpResponse(401, { ok: false, error: 'invalid_code' });
        }
        const raw = remoteRecords.get('hetune-checkin');
        return raw ? makeEgernHttpResponse(200, raw) : makeEgernHttpResponse(404, { ok: false });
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
        remoteRecords.set('hetune-checkin', JSON.stringify({
          ok: true,
          module: 'hetune-checkin',
          updatedAt: new Date(nowMs).toISOString(),
          meta: bodyObj.meta,
          data: bodyObj.data,
        }));
        return makeEgernHttpResponse(200, { ok: true });
      }
      if (parsed.hostname === 'hetune.top') {
        hetuneCalls += 1;
        if (failHetune) {
          return makeEgernHttpResponse(503, { code: 500, message: 'service busy' });
        }
        return makeEgernHttpResponse(200, { code: 0, data: { credited: true, amount: 0.66 } });
      }
      throw new Error(`Unexpected POST ${url}`);
    },
  };

  // Phone checks in & uploads tokens + cookies + lastSuccess
  const phoneStorage = createStorage({
    'hetune.access_token': 'acc-phone-secret',
    'hetune.refresh_token': 'ref-phone-secret',
    'hetune.token_expires_at': String(nowMs + 3600_000),
    'hetune.cookies': { sid: 'sid-phone' },
  });
  const res = await checkin({ env: syncEnv, storage: phoneStorage, notify() {}, http: mockHttp }, { manual: true, nowMs });
  assert.equal(res.ok, true);
  assert.equal(hetuneCalls, 1);
  assert.equal(uploadCount, 1);

  // Isolated empty desktop reuses today's result with 0 Hetune calls and backfills tokens
  const desktopStorage = createStorage();
  const widget = await buildStatusWidget({ env: syncEnv, widgetFamily: 'systemMedium', storage: desktopStorage, http: mockHttp }, nowMs);
  assert.equal(hetuneCalls, 1);
  assert.equal(downloadCount, 1);
  assert.match(JSON.stringify(widget), /今日已签/);
  assert.doesNotMatch(JSON.stringify(widget), /acc-phone-secret/);
  assert.doesNotMatch(JSON.stringify(widget), new RegExp(syncCode));
  assert.equal(desktopStorage.get('hetune.access_token'), 'acc-phone-secret');
  assert.equal(desktopStorage.get('hetune.refresh_token'), 'ref-phone-secret');

  // Next day failed refresh preserves local & remote lastSuccess (0 uploads on failure)
  const savedRemote = remoteRecords.get('hetune-checkin');
  const savedLocalSuccess = desktopStorage.getJSON('hetune.last_success');
  const uploadsBeforeFail = uploadCount;
  failHetune = true;
  await assert.rejects(() => runScheduledCheckin(
    { env: syncEnv, storage: desktopStorage, notify() {}, http: mockHttp },
    { nowMs: nowMs + 24 * 3600 * 1000 },
  ));
  assert.equal(uploadCount, uploadsBeforeFail);
  assert.equal(remoteRecords.get('hetune-checkin'), savedRemote);
  assert.deepEqual(desktopStorage.getJSON('hetune.last_success'), savedLocalSuccess);

  // 401 unauthorized gracefully falls back to local
  rejectCode = true;
  const unauthResp = await hetuneMain({
    env: { ...syncEnv, MODE: 'http-status' },
    storage: createStorage(),
    request: { url: 'https://hetune.top/__egern/status?format=json', headers: {} },
    respond: (p) => p,
    http: mockHttp,
  });
  assert.equal(JSON.parse(unauthResp.body).syncStatus, 'unauthorized');
  rejectCode = false;

  // Empty auth code = pure local (0 Davflare requests)
  const dlBefore = downloadCount;
  const localResp = await hetuneMain({
    env: { HETUNE_SYNC_URL: syncBaseUrl, MODE: 'http-status' },
    storage: createStorage(),
    request: { url: 'https://hetune.top/__egern/status?format=json', headers: {} },
    respond: (p) => p,
    http: mockHttp,
  });
  assert.equal(JSON.parse(localResp.body).syncStatus, 'disabled');
  assert.equal(downloadCount, dlBefore);
});

test('automatic one-time backfill uploads existing valid today snapshot once when sync code is newly added', async () => {
  const nowMs = Date.parse('2026-12-20T10:15:00+08:00');
  const todayIso = new Date(nowMs - 60_000).toISOString();
  const authAt = new Date(nowMs - 3600_000).toISOString();
  const syncEnv = { HETUNE_SYNC_CODE: 'egc_hetune_backfill', HETUNE_SYNC_URL: 'https://davflare.anixuan.org' };
  const storage = createStorage({
    'hetune.access_token': 'acc-local-only',
    'hetune.refresh_token': 'ref-local-only',
    'hetune.auth_updated_at': authAt,
    'hetune.last_success': { at: todayIso, date: '2026-12-20', ok: true, status: 200, message: '今日已签 $0.33' },
  });

  let uploadCount = 0;
  let lastPayload = null;
  const mockHttp = {
    async get() { throw new Error('should not GET when local state is valid today with auth'); },
    async post(url, opts) {
      uploadCount += 1;
      lastPayload = JSON.parse(opts.body);
      assert.match(url, /\/api\/egern\/sync\?module=hetune-checkin$/);
      return makeEgernHttpResponse(200, { ok: true });
    },
  };

  await buildStatusWidget({ env: syncEnv, storage, http: mockHttp }, nowMs);
  assert.equal(uploadCount, 1);
  assert.equal(lastPayload.data.lastSuccess.date, '2026-12-20');
  assert.equal(storage.get('hetune.last_synced_sig'), `${todayIso}|${authAt}`);

  // 第二次刷新不再重复上传
  await buildStatusWidget({ env: syncEnv, storage, http: mockHttp }, nowMs + 60_000);
  await runScheduledCheckin({ env: syncEnv, storage, http: mockHttp }, { nowMs: nowMs + 120_000 });
  assert.equal(uploadCount, 1);
});

test('inspectDailyCacheValidity rejects corrupted lastSuccess records without valid date/at', () => {
  const nowMs = Date.parse('2026-12-20T10:15:00+08:00');
  const todayIso = new Date(nowMs - 60_000).toISOString();
  assert.equal(inspectDailyCacheValidity({ ok: true }, null, nowMs).validityStatus, 'missing');
  assert.equal(inspectDailyCacheValidity({ ok: true, date: 'invalid' }, null, nowMs).validityStatus, 'missing');
  const fallback = inspectDailyCacheValidity(
    { ok: true, date: 'invalid' },
    { ok: true, date: '2026-12-20', at: todayIso, message: 'ok' },
    nowMs,
  );
  assert.equal(fallback.isValid, true);
  assert.equal(fallback.validityStatus, 'valid');
});

test('widget footer displays Davflare sync badge only when HETUNE_SYNC_CODE is configured', async () => {
  const nowMs = Date.parse('2026-12-21T10:00:00+08:00');
  const todayIso = new Date(nowMs - 60_000).toISOString();
  const baseStorage = {
    'hetune.access_token': 'acc-tok',
    'hetune.refresh_token': 'ref-tok',
    'hetune.last_success': { at: todayIso, date: '2026-12-21', ok: true, status: 200, message: 'ok' },
    'hetune.sync_status': 'synced',
    'hetune.last_synced_sig': `${todayIso}|`,
  };
  const localWidget = await buildStatusWidget({ env: {}, storage: createStorage(baseStorage) }, nowMs);
  assert.doesNotMatch(JSON.stringify(localWidget), /Davflare/);

  const syncedWidget = await buildStatusWidget({
    env: { HETUNE_SYNC_CODE: 'egc_ht_badge' },
    widgetFamily: 'systemMedium',
    storage: createStorage(baseStorage),
  }, nowMs);
  assert.match(JSON.stringify(syncedWidget), /Davflare 已同步/);
  assert.doesNotMatch(JSON.stringify(syncedWidget), /egc_ht_badge/);

  const unauthWidget = await buildStatusWidget({
    env: { HETUNE_SYNC_CODE: 'egc_ht_badge' },
    widgetFamily: 'systemSmall',
    storage: createStorage({ ...baseStorage, 'hetune.sync_status': 'unauthorized' }),
  }, nowMs);
  assert.match(JSON.stringify(unauthWidget), /Davflare 未授权/);
});

test('status separates credential validity (authExpired) from midnight rollover and recovers on auth_updated_at', async () => {
  const nowMs = Date.parse('2026-12-22T01:00:00+08:00');
  const expiredAuthStorage = createStorage({
    'hetune.access_token': 'acc-old',
    'hetune.refresh_token': 'ref-old',
    'hetune.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-22', ok: false, status: 'error', message: '登录态已过期，请重新登录' },
  });
  const expiredWidget = await buildStatusWidget({ env: {}, widgetFamily: 'systemMedium', storage: expiredAuthStorage }, nowMs);
  assert.match(JSON.stringify(expiredWidget), /已失效/);
  assert.match(JSON.stringify(expiredWidget), /登录失效/);

  const recoveredStorage = createStorage({
    'hetune.access_token': 'acc-new',
    'hetune.refresh_token': 'ref-new',
    'hetune.auth_updated_at': new Date(nowMs).toISOString(),
    'hetune.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-22', ok: false, status: 'error', message: '登录态已过期，请重新登录' },
  });
  const recoveredWidget = await buildStatusWidget({ env: {}, widgetFamily: 'systemMedium', storage: recoveredStorage }, nowMs);
  assert.match(JSON.stringify(recoveredWidget), /完整 \(可自动续签\)/);
  assert.doesNotMatch(JSON.stringify(recoveredWidget), /已失效/);

  // 仅 access_token 且本地过期时间戳已到
  const localExpStorage = createStorage({
    'hetune.access_token': 'acc-only',
    'hetune.token_expires_at': String(nowMs - 1000),
  });
  const localExpWidget = await buildStatusWidget({ env: {}, widgetFamily: 'systemMedium', storage: localExpStorage }, nowMs);
  assert.match(JSON.stringify(localExpWidget), /已失效/);
});

test('hetune-checkin unified capture notifies on first capture and token updates, ignores identical/invalid/bursts', async () => {
  const storage = createStorage();
  const notices = [];
  const ctx = { env: {}, storage, notify: (n) => notices.push(n) };
  const authUrl = 'https://hetune.top/api/v1/auth/login';
  const apiUrl = 'https://hetune.top/api/v1/user/profile';

  // 1) 首次完整抓取
  await captureAuthResponse({
    ...ctx,
    request: { url: authUrl },
    response: { status: 200, text: async () => JSON.stringify({ code: 0, data: { access_token: 'ht_at_1', refresh_token: 'ht_rt_1', expires_in: 3600 } }) },
  });
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /抓取完成/);
  assert.doesNotMatch(JSON.stringify(notices), /ht_at_1|ht_rt_1/);

  // 2) 重复访问（相同令牌、不同 Cookie/expires_in）静默
  await captureRequest({ ...ctx, request: { url: apiUrl, headers: { Authorization: 'Bearer ht_at_1', Cookie: 'foo=bar; ts=123' } } });
  await captureAuthResponse({
    ...ctx,
    request: { url: authUrl },
    response: { status: 200, text: async () => JSON.stringify({ code: 0, data: { access_token: 'ht_at_1', refresh_token: 'ht_rt_1', expires_in: 7200 } }) },
  });
  assert.equal(notices.length, 1);

  // 3) 短时间并发重复更新只通知 1 次
  await Promise.all([
    captureRefreshRequest({ ...ctx, request: { url: 'https://hetune.top/api/v1/auth/refresh', text: async () => JSON.stringify({ refresh_token: 'ht_rt_2' }) } }),
    captureRefreshRequest({ ...ctx, request: { url: 'https://hetune.top/api/v1/auth/refresh', text: async () => JSON.stringify({ refresh_token: 'ht_rt_2' }) } }),
  ]);
  assert.equal(notices.length, 2);
  assert.match(notices[1].title, /已更新/);
  assert.equal(storage.get('hetune.refresh_token'), 'ht_rt_2');
  assert.doesNotMatch(JSON.stringify(notices), /ht_rt_2/);

  // 4) 无效响应不覆盖已有有效数据且不误报
  await captureAuthResponse({
    ...ctx,
    request: { url: authUrl },
    response: { status: 401, text: async () => JSON.stringify({ code: 401, message: 'unauthorized' }) },
  });
  await captureRequest({ ...ctx, request: { url: apiUrl, headers: { Authorization: 'Bearer   ' } } });
  assert.equal(storage.get('hetune.access_token'), 'ht_at_1');
  assert.equal(storage.get('hetune.refresh_token'), 'ht_rt_2');
  assert.equal(notices.length, 2);
});

test('hetune-checkin web status banner shows 已失效 on auth_expired and keeps valid on network error', async () => {
  const nowMs = Date.parse('2026-12-23T10:00:00+08:00');
  const statusUrl = 'https://hetune.top/__egern/status';

  const expStore = createStorage({
    'hetune.access_token': 'acc_ok',
    'hetune.refresh_token': 'ref_ok',
    'hetune.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'hetune.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'auth_expired', message: '登录态已过期' },
  });
  const expHtml = (await hetuneMain({ env: { MODE: 'http-status' }, storage: expStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body;
  assert.match(JSON.stringify(await buildStatusWidget({ env: {}, storage: expStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.match(expHtml, /登录态已失效，请重新抓取或登录/);

  const netStore = createStorage({
    'hetune.access_token': 'acc_ok',
    'hetune.refresh_token': 'ref_ok',
    'hetune.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'hetune.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'error', message: '网络超时' },
  });
  const netHtml = (await hetuneMain({ env: { MODE: 'http-status' }, storage: netStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body;
  assert.doesNotMatch(JSON.stringify(await buildStatusWidget({ env: {}, storage: netStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.doesNotMatch(netHtml, /登录态已失效/);
});
