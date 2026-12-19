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
