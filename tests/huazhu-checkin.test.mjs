import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import huazhuMain, {
  captureRequest,
  captureResponseCookie,
  checkin,
  runScheduledCheckin,
  buildStatusWidget,
  inspectDailyCacheValidity,
} from '../modules/huazhu-checkin/huazhu-checkin.js';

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

test('huazhu-checkin manifest follows repo naming, MITM, scripting, and widget conventions', () => {
  const yamlPath = path.join(REPO_ROOT, 'modules/huazhu-checkin/huazhu-checkin.yaml');
  const jsPath = path.join(REPO_ROOT, 'modules/huazhu-checkin/huazhu-checkin.js');
  const yamlText = fs.readFileSync(yamlPath, 'utf8');
  const jsText = fs.readFileSync(jsPath, 'utf8');

  assert.match(yamlText, /^name:\s*"?华住会每日签到"?$/m);
  assert.match(yamlText, /^author:\s*"?Yaniuan"?$/m);
  assert.match(yamlText, /homepage:\s*"?https:\/\/github\.com\/Yaniuan\/egern-modules"?/m);
  assert.match(
    yamlText,
    /manual:\s*"?https:\/\/github\.com\/Yaniuan\/egern-modules\/blob\/main\/modules\/huazhu-checkin\/README\.md"?/m,
  );
  assert.match(yamlText, /appgw\.huazhu\.com/);

  const scriptUrls = [...yamlText.matchAll(/script_url:\s*"?([^"\s]+)"?/g)].map((m) => m[1]);
  assert.equal(scriptUrls.length, 8);
  for (const url of scriptUrls) {
    assert.match(
      url,
      /^https:\/\/raw\.githubusercontent\.com\/Yaniuan\/egern-modules\/main\/modules\/huazhu-checkin\/huazhu-checkin\.js(\?v=[^\s]+)?$/,
    );
  }

  for (const key of [
    'HUAZHU_CAPTURE',
    'HUAZHU_CAPTURE_NOTIFY',
    'HUAZHU_CHECKIN_ENABLED',
    'HUAZHU_CHECKIN_NOTIFY',
    'HUAZHU_RANDOM_SCHEDULE',
    'HUAZHU_RANDOM_WINDOW',
    'HUAZHU_USER_TOKEN',
    'HUAZHU_DEVICE_TOKEN',
    'HUAZHU_POLICY',
    'HUAZHU_SYNC_CODE',
    'HUAZHU_SYNC_URL',
  ]) {
    assert.match(yamlText, new RegExp(`^\\s+${key}:`, 'm'));
  }
  assert.match(yamlText, /CHECKIN_CRON:\s*"\*\/5 8-10 \* \* \*"/);

  assert.match(yamlText, /MODE:\s*"http-checkin"/);
  assert.match(yamlText, /MODE:\s*"http-status"/);
  assert.match(yamlText, /MODE:\s*"capture-request"/);
  assert.match(yamlText, /MODE:\s*"capture-response-cookie"/);
  assert.match(yamlText, /MODE:\s*"checkin"/);
  assert.match(yamlText, /MODE:\s*"status"/);
  assert.match(yamlText, /MODE:\s*"checkin-manual"/);
  assert.match(yamlText, /MODE:\s*"notification-test"/);
  assert.match(yamlText, /^widgets:/m);
  assert.match(yamlText, /-\s+name:\s*"华住会签到状态"\s*\n\s+script_name:\s*"华住会 · 登录态与签到状态"/);
  assert.doesNotMatch(yamlText, /点击.*立即签到/);
  assert.doesNotMatch(jsText, /from\s+['"]node:/);
  assert.doesNotMatch(jsText, /require\s*\(/);
});

test('MITM capture handles multi-header HTTP/2 Cookie, deviceToken, Set-Cookie expiry, dedup notifications, and HUAZHU_CAPTURE=false', async () => {
  const storage = createStorage();
  const notices = [];
  const fakeUserToken = 'fake-user-token-001';
  const fakeDeviceToken = 'v2:fake/device+token==';

  // 1) HTTP/2 多条 cookie 头（使用 getAll 模拟）访问 sign_header
  await captureRequest({
    env: {},
    storage,
    notify(n) {
      notices.push(n);
    },
    request: {
      url: 'https://appgw.huazhu.com/game/sign_header',
      headers: {
        getAll(name) {
          if (name.toLowerCase() === 'cookie') {
            return [`_hudVID=vid-123`, `userToken=${fakeUserToken}`];
          }
          return [];
        },
        get(name) {
          const map = {
            'user-agent': 'MiniProgram-UA/1.0',
            'client-platform': 'WX-MP',
          };
          return map[name.toLowerCase()] || null;
        },
      },
    },
  });

  assert.deepEqual(storage.getJSON('huazhu.cookies'), {
    _hudVID: 'vid-123',
    userToken: fakeUserToken,
  });
  assert.equal(storage.get('huazhu.user_agent'), 'MiniProgram-UA/1.0');
  assert.equal(storage.get('huazhu.client_platform'), 'WX-MP');
  assert.equal(storage.get('huazhu.capture_completeness'), 'partial');
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /抓取进行中/);
  assert.doesNotMatch(notices[0].body, new RegExp(fakeUserToken));

  // 2) 重复仅带 cookie 的请求不重复弹窗
  await captureRequest({
    env: {},
    storage,
    notify(n) {
      notices.push(n);
    },
    request: {
      url: 'https://appgw.huazhu.com/game/sign_alert',
      headers: { Cookie: `_hudVID=vid-123; userToken=${fakeUserToken}` },
    },
  });
  assert.equal(notices.length, 1);

  // 3) 点击签到捕获 /game/sign_in 中的 deviceToken 后升级为 complete
  await captureRequest({
    env: {},
    storage,
    notify(n) {
      notices.push(n);
    },
    request: {
      url: `https://appgw.huazhu.com/game/sign_in?date=1797620523&deviceToken=${encodeURIComponent(fakeDeviceToken)}`,
      headers: { Cookie: `userToken=${fakeUserToken}` },
    },
  });
  assert.equal(storage.get('huazhu.device_token'), fakeDeviceToken);
  assert.equal(storage.get('huazhu.capture_completeness'), 'complete');
  assert.equal(notices.length, 2);
  assert.match(notices[1].title, /抓取完成/);
  assert.doesNotMatch(notices[1].body, new RegExp(fakeDeviceToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

  // 4) Set-Cookie 合并与 Max-Age=0 移除
  await captureResponseCookie({
    env: {},
    storage,
    notify() {},
    response: {
      headers: {
        'set-cookie': [
          'acw_tc=new-acw; Path=/',
          '_hudVID=deleted; Max-Age=0; Path=/',
        ],
      },
    },
  });
  const mergedCookies = storage.getJSON('huazhu.cookies');
  assert.equal(mergedCookies.acw_tc, 'new-acw');
  assert.equal(mergedCookies._hudVID, undefined);

  // 5) HUAZHU_CAPTURE=false 不更新已保存凭据
  await captureRequest({
    env: { HUAZHU_CAPTURE: 'false' },
    storage,
    notify() {},
    request: {
      url: 'https://appgw.huazhu.com/game/sign_in?date=1797620999&deviceToken=should-not-overwrite',
      headers: { Cookie: 'userToken=should-not-overwrite' },
    },
  });
  assert.equal(storage.getJSON('huazhu.cookies').userToken, fakeUserToken);
  assert.equal(storage.get('huazhu.device_token'), fakeDeviceToken);
});

test('checkin succeeds via sign_header + sign_in and handles already-signed-in idempotency', async () => {
  const nowMs = Date.parse('2026-12-19T08:00:00+08:00');
  const fakeUserToken = 'token-checkin-ok';
  const fakeDeviceToken = 'v2:device-fp-ok';
  const storage = createStorage({
    'huazhu.cookies': { _hudVID: 'vid-a', userToken: fakeUserToken },
    'huazhu.device_token': fakeDeviceToken,
    'huazhu.user_agent': 'Test-WX-MP-UA',
    'huazhu.client_platform': 'WX-MP',
  });

  const calls = [];
  const notices = [];
  let already = false;

  const ctx = {
    env: { HUAZHU_POLICY: 'Direct' },
    storage,
    notify(n) {
      notices.push(n);
    },
    http: {
      async get(url, options) {
        calls.push({ url, options });
        if (url.endsWith('/game/sign_header')) {
          return makeEgernHttpResponse(200, {
            code: 200,
            businessCode: '1000',
            message: '',
            content: {
              point: 3,
              activityPoints: 1,
              againSignInDays: already ? 1 : 2,
              signToday: already,
              memberPoint: already ? 7 : 4,
              yearSignInCount: already ? 4 : 3,
            },
          });
        }
        return makeEgernHttpResponse(200, {
          code: 200,
          businessCode: '1000',
          message: '',
          content: {
            signResult: true,
            point: 3,
            activityPoints: 1,
            yearSignInCount: 4,
            riskResult: null,
          },
        });
      },
    },
  };

  const res1 = await checkin(ctx, { nowMs });
  assert.equal(res1.ok, true);
  assert.equal(res1.status, 'success');
  assert.equal(res1.point, 3);
  assert.equal(res1.yearSignInCount, 4);
  assert.equal(res1.memberPoint, 7);
  assert.match(res1.message, /今日签到成功，获得 3 积分（年度累计 4 次，当前积分 7）/);

  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://appgw.huazhu.com/game/sign_header');
  assert.equal(calls[0].options.policy, 'Direct');
  assert.equal(calls[0].options.headers.Origin, 'https://cdn.huazhu.com');
  assert.equal(calls[0].options.headers.Referer, 'https://cdn.huazhu.com/');
  assert.equal(calls[0].options.headers['client-platform'], 'WX-MP');
  assert.equal(calls[0].options.headers['User-Agent'], 'Test-WX-MP-UA');
  assert.match(calls[0].options.headers.Cookie, new RegExp(`userToken=${fakeUserToken}`));

  const parsedSignIn = new URL(calls[1].url);
  assert.equal(parsedSignIn.pathname, '/game/sign_in');
  assert.equal(parsedSignIn.searchParams.get('date'), String(Math.floor(nowMs / 1000)));
  assert.equal(parsedSignIn.searchParams.get('deviceToken'), fakeDeviceToken);
  assert.equal(notices.length, 1);

  // 第二次今日已签到：只调 sign_header，跳过 sign_in
  already = true;
  const res2 = await checkin(ctx, { nowMs: nowMs + 60_000 });
  assert.equal(res2.ok, true);
  assert.equal(res2.status, 'already');
  assert.equal(calls.length, 3);
  assert.match(res2.message, /今日已签到，无需重复领取/);
});

test('checkin handles missing credentials, env fallback, expired session, riskResult, HTTP errors, and enabled switch', async () => {
  const nowMs = Date.parse('2026-12-19T08:30:00+08:00');

  // 1) 缺失凭据时不发网络请求
  let netCalled = false;
  const missingStorage = createStorage();
  const missingRes = await checkin({
    env: {},
    storage: missingStorage,
    notify() {},
    http: {
      async get() {
        netCalled = true;
        return makeEgernHttpResponse(200, {});
      },
    },
  }, { nowMs });
  assert.equal(netCalled, false);
  assert.equal(missingRes.ok, false);
  assert.equal(missingRes.status, 'missing');

  // 2) HUAZHU_CHECKIN_ENABLED=false 跳过定时任务，但 checkin-manual 仍执行
  const skipped = await checkin({
    env: { HUAZHU_CHECKIN_ENABLED: 'false', HUAZHU_USER_TOKEN: 'env-ut' },
    storage: createStorage(),
    http: { async get() { throw new Error('should not call'); } },
  }, { nowMs });
  assert.deepEqual(skipped, { skipped: true, reason: 'disabled' });

  const envFallbackCalls = [];
  const manualWidget = await huazhuMain({
    env: {
      MODE: 'checkin-manual',
      HUAZHU_CHECKIN_ENABLED: 'false',
      HUAZHU_USER_TOKEN: 'userToken=env-user-token',
      HUAZHU_DEVICE_TOKEN: 'env-device-token',
    },
    storage: createStorage(),
    notify() {},
    http: {
      async get(url, options) {
        envFallbackCalls.push({ url, options });
        if (url.endsWith('/game/sign_header')) {
          return makeEgernHttpResponse(200, { code: 200, content: { signToday: false, memberPoint: 10 } });
        }
        return makeEgernHttpResponse(200, {
          code: 200,
          content: { signResult: true, point: 2, yearSignInCount: 5, riskResult: null },
        });
      },
    },
  });
  assert.equal(manualWidget.type, 'widget');
  assert.equal(envFallbackCalls.length, 2);
  assert.equal(envFallbackCalls[0].options.headers.Cookie, 'userToken=env-user-token');
  assert.equal(new URL(envFallbackCalls[1].url).searchParams.get('deviceToken'), 'env-device-token');

  // 3) HTTP 401 登录态失效
  const expiredRes = await checkin({
    env: { HUAZHU_USER_TOKEN: 'expired-token' },
    storage: createStorage(),
    notify() {},
    http: {
      async get() {
        return makeEgernHttpResponse(401, { code: 401, message: '未登录' });
      },
    },
  }, { nowMs });
  assert.equal(expiredRes.ok, false);
  assert.equal(expiredRes.status, 'expired');

  // 4) riskResult 风控拒绝
  const riskRes = await checkin({
    env: { HUAZHU_USER_TOKEN: 'valid-token' },
    storage: createStorage(),
    notify() {},
    http: {
      async get(url) {
        if (url.endsWith('/game/sign_header')) {
          return makeEgernHttpResponse(200, { code: 200, content: { signToday: false } });
        }
        return makeEgernHttpResponse(200, {
          code: 200,
          content: { signResult: false, riskResult: { block: true } },
        });
      },
    },
  }, { nowMs });
  assert.equal(riskRes.ok, false);
  assert.equal(riskRes.status, 'error');
  assert.match(riskRes.message, /风控/);

  // 5) HTTP 500 服务端异常
  const err500 = await checkin({
    env: { HUAZHU_USER_TOKEN: 'valid-token' },
    storage: createStorage(),
    notify() {},
    http: {
      async get() {
        return makeEgernHttpResponse(500, { message: '网关超时' });
      },
    },
  }, { nowMs });
  assert.equal(err500.ok, false);
  assert.equal(err500.status, 'error');
  assert.match(err500.message, /网关超时/);
});

test('http-checkin and http-status respond cleanly via ctx.respond without credential leaks', async () => {
  const secretUserToken = 'secret-huazhu-user-token-xyz';
  const secretDeviceToken = 'v2:secret-huazhu-device-token-abc';
  const storage = createStorage({
    'huazhu.cookies': { _hudVID: 'vid-secret', userToken: secretUserToken },
    'huazhu.device_token': secretDeviceToken,
  });

  let capturedPayload = null;
  const htmlRes = await huazhuMain({
    env: { MODE: 'http-checkin' },
    storage,
    request: { url: 'https://appgw.huazhu.com/__egern/checkin', headers: { Accept: 'text/html' } },
    notify() {},
    respond(payload) {
      capturedPayload = payload;
      return payload;
    },
    http: {
      async get(url) {
        if (url.endsWith('/game/sign_header')) {
          return makeEgernHttpResponse(200, { code: 200, content: { signToday: false, memberPoint: 12, yearSignInCount: 8 } });
        }
        return makeEgernHttpResponse(200, {
          code: 200,
          content: { signResult: true, point: 3, yearSignInCount: 9, riskResult: null },
        });
      },
    },
  });

  assert.equal(capturedPayload, htmlRes);
  assert.equal(htmlRes.status, 200);
  assert.match(htmlRes.body, /数据日期/);
  assert.match(htmlRes.body, /\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/);
  assert.match(htmlRes.headers['Content-Type'], /text\/html/);
  assert.match(htmlRes.body, /今日签到成功，获得 3 积分/);
  assert.doesNotMatch(htmlRes.body, new RegExp(secretUserToken));
  assert.doesNotMatch(htmlRes.body, new RegExp(secretDeviceToken));
  assert.doesNotMatch(htmlRes.body, /vid-secret/);

  const jsonStatus = await huazhuMain({
    env: { MODE: 'http-status' },
    storage,
    request: { url: 'https://appgw.huazhu.com/__egern/status?format=json', headers: {} },
    respond(payload) {
      return payload;
    },
  });
  assert.equal(jsonStatus.status, 200);
  assert.match(jsonStatus.headers['Content-Type'], /application\/json/);
  const parsed = JSON.parse(jsonStatus.body);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.hasUserToken, true);
  assert.equal(parsed.hasDeviceToken, true);
  assert.equal(parsed.memberPoint, 15);
  assert.equal(parsed.yearSignInCount, 9);
  assert.doesNotMatch(jsonStatus.body, new RegExp(secretUserToken));
  assert.doesNotMatch(jsonStatus.body, new RegExp(secretDeviceToken));
});

test('status mode builds valid Widget DSL across all 7 families with zero flex and zero credential leaks', async () => {
  const secretUserToken = 'secret-widget-user-token';
  const secretDeviceToken = 'v2:secret-widget-device-token';
  const storage = createStorage({
    'huazhu.cookies': { userToken: secretUserToken, _hudVID: 'vid-w' },
    'huazhu.device_token': secretDeviceToken,
    'huazhu.last_stats': { memberPoint: 15, yearSignInCount: 9 },
    'huazhu.last_result': {
      at: '2026-12-19T00:05:00.000Z',
      date: '2026-12-19',
      ok: true,
      status: 'success',
      message: '今日签到成功，获得 3 积分（年度累计 9 次，当前积分 15）',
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
    'systemExtraLarge',
    'accessoryInline',
    'accessoryCircular',
    'accessoryRectangular',
  ]) {
    const widget = await huazhuMain({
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
    assert.doesNotMatch(serialized, new RegExp(secretUserToken));
    assert.doesNotMatch(serialized, new RegExp(secretDeviceToken));
    assert.doesNotMatch(serialized, /Cookie/);
    assert.doesNotMatch(serialized, /点击.*立即签到/);
  }
  assert.equal(notices.length, 0);

  const nowMs = Date.parse('2026-12-19T09:00:00+08:00');
  const mediumWidget = await buildStatusWidget({ env: {}, widgetFamily: 'systemMedium', storage }, nowMs);
  const mediumText = JSON.stringify(mediumWidget);
  assert.match(mediumText, /今日已签/);
  assert.match(mediumText, /完整（含设备指纹）/);
  assert.match(mediumText, /15 积分 · 年签 9 天/);
});

test('runScheduledCheckin applies random daily window, jitter, fast-skip, and disable override', async () => {
  const storage = createStorage({
    'huazhu.cookies': { userToken: 'fake-token' },
    'huazhu.device_token': 'fake-device',
  });
  let httpCalls = 0;
  const sleeps = [];
  const ctx = {
    env: {},
    storage,
    notify() {},
    http: {
      async get(url) {
        httpCalls += 1;
        if (url.endsWith('/game/sign_header')) {
          return makeEgernHttpResponse(200, {
            code: 200,
            content: { point: 3, signToday: false, memberPoint: 10, yearSignInCount: 5 },
          });
        }
        return makeEgernHttpResponse(200, {
          code: 200,
          content: { signResult: true, point: 3, memberPoint: 13, yearSignInCount: 6 },
        });
      },
    },
  };
  const seq = [0.5, 0.4];
  const randomFn = () => seq.shift() ?? 0;
  const sleepFn = async (ms) => {
    sleeps.push(ms);
  };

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

  const done = await runScheduledCheckin(ctx, {
    nowMs: Date.parse('2026-12-20T09:30:00+08:00'),
    randomFn,
    sleepFn,
  });
  assert.equal(done.ok, true);
  assert.equal(httpCalls, 2);
  assert.deepEqual(sleeps, [6000]);

  const repeat = await runScheduledCheckin(ctx, {
    nowMs: Date.parse('2026-12-20T09:35:00+08:00'),
    randomFn,
    sleepFn,
  });
  assert.equal(repeat.skipped, true);
  assert.equal(repeat.reason, 'already_checked_in');
  assert.equal(httpCalls, 2);

  const storage2 = createStorage({
    'huazhu.cookies': { userToken: 'fake-token' },
    'huazhu.device_token': 'fake-device',
  });
  const customEarly = await runScheduledCheckin(
    { ...ctx, env: { HUAZHU_RANDOM_WINDOW: '09-12' }, storage: storage2 },
    { nowMs: Date.parse('2026-12-20T08:50:00+08:00'), randomFn: () => 0.5, sleepFn },
  );
  assert.equal(customEarly.skipped, true);
  assert.equal(customEarly.targetTime, '10:30');

  const bypass = await runScheduledCheckin(
    { ...ctx, env: { HUAZHU_RANDOM_SCHEDULE: 'false' }, storage: storage2 },
    { nowMs: Date.parse('2026-12-20T08:50:00+08:00'), randomFn: () => 0.5, sleepFn },
  );
  assert.equal(bypass.ok, true);
  assert.equal(httpCalls, 4);
});

test('buildStatusWidget adapts refreshAfter (stops refreshing after daily checkin)', async () => {
  const checkedStorage = createStorage({
    'huazhu.last_result': { at: '2026-12-20T01:30:00.000Z', date: '2026-12-20', ok: true, status: 'success', message: 'ok' },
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
  const secretToken = 'secret-huazhu-cache-token';

  const assertNoFlex = (node) => {
    assert.equal(node.flex, undefined);
    if (Array.isArray(node.children)) node.children.forEach(assertNoFlex);
  };

  // 1) 未过期：复用缓存，不发网络请求
  const validRecord = {
    at: new Date(nowMs - 60_000).toISOString(),
    date: todayDate,
    ok: true,
    status: 'success',
    message: '今日签到成功，获得 3 积分',
  };
  const validStorage = createStorage({
    'huazhu.cookies': { userToken: secretToken },
    'huazhu.device_token': 'v2:device-cache',
    'huazhu.last_success': validRecord,
    'huazhu.last_result': validRecord,
    'huazhu.last_stats': { memberPoint: 50, yearSignInCount: 10 },
  });
  let validCalls = 0;
  const validRes = await huazhuMain({
    env: { MODE: 'http-checkin' },
    storage: validStorage,
    request: { url: 'https://appgw.huazhu.com/__egern/checkin', headers: { Accept: 'text/html' } },
    respond: (p) => p,
    http: { async get() { validCalls += 1; throw new Error('should not fetch'); } },
  });
  assert.equal(validCalls, 0);
  assert.match(validRes.body, /已复用缓存/);
  assert.match(validRes.body, /有效（今日已签）/);
  assert.doesNotMatch(validRes.body, new RegExp(secretToken));

  const schedSkip = await runScheduledCheckin({
    env: {},
    storage: validStorage,
    http: { async get() { validCalls += 1; throw new Error('should not fetch'); } },
  }, { nowMs });
  assert.equal(schedSkip.skipped, true);
  assert.equal(schedSkip.reason, 'already_checked_in');
  assert.equal(validCalls, 0);

  // 2) 已过期：小组件与网页均明确显示过期与重抓入口
  const oldSuccess = {
    at: new Date(yesterdayMs).toISOString(),
    date: yesterdayDate,
    ok: true,
    status: 'success',
    message: '昨日签到成功，获得 2 积分',
  };
  const oldStats = { memberPoint: 47, yearSignInCount: 9 };
  const expiredStorage = createStorage({
    'huazhu.cookies': { userToken: secretToken },
    'huazhu.device_token': 'v2:device-cache',
    'huazhu.last_success': oldSuccess,
    'huazhu.last_result': oldSuccess,
    'huazhu.last_stats': oldStats,
  });
  assert.equal(inspectDailyCacheValidity(oldSuccess, oldSuccess, nowMs).isExpired, true);

  const expiredHtml = await huazhuMain({
    env: { MODE: 'http-status' },
    storage: expiredStorage,
    request: { url: 'https://appgw.huazhu.com/__egern/status', headers: {} },
    respond: (p) => p,
  });
  assert.match(expiredHtml.body, /跨日待签/);
  assert.match(expiredHtml.body, /昨日数据/);
  assert.match(expiredHtml.body, /昨日签到成功，获得 2 积分/);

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
    assert.doesNotMatch(s, new RegExp(secretToken));
  }

  // 3) 重新抓取失败：保留上次成功数据及统计，并明确标示仍已过期
  const failHtml = await huazhuMain({
    env: { MODE: 'http-checkin' },
    storage: expiredStorage,
    request: { url: 'https://appgw.huazhu.com/__egern/checkin', headers: { Accept: 'text/html' } },
    notify() {},
    respond: (p) => p,
    http: { async get() { return makeEgernHttpResponse(500, { message: '网关异常' }); } },
  });
  assert.match(failHtml.body, /重新抓取失败/);
  assert.match(failHtml.body, /数据仍已过期/);
  assert.match(failHtml.body, /昨日签到成功，获得 2 积分/);
  assert.deepEqual(expiredStorage.getJSON('huazhu.last_success'), oldSuccess);
  assert.deepEqual(expiredStorage.getJSON('huazhu.last_stats'), oldStats);
  assert.equal(expiredStorage.getJSON('huazhu.last_result').ok, false);

  const failWidget = await buildStatusWidget({ env: {}, widgetFamily: 'systemMedium', storage: expiredStorage }, nowMs);
  assertNoFlex(failWidget);
  assert.match(JSON.stringify(failWidget), /已过期·失败/);
  assert.match(JSON.stringify(failWidget), /上次 /);

  // 4) 重新抓取成功：更新缓存、数据和时间，小组件与网页一致
  const okHtml = await huazhuMain({
    env: { MODE: 'http-checkin' },
    storage: expiredStorage,
    request: { url: 'https://appgw.huazhu.com/__egern/checkin', headers: { Accept: 'text/html' } },
    notify() {},
    respond: (p) => p,
    http: {
      async get(url) {
        if (url.endsWith('/game/sign_header')) {
          return makeEgernHttpResponse(200, { code: 200, content: { signToday: false, memberPoint: 47, yearSignInCount: 9 } });
        }
        return makeEgernHttpResponse(200, { code: 200, content: { signResult: true, point: 5, yearSignInCount: 10, riskResult: null } });
      },
    },
  });
  assert.match(okHtml.body, /今日签到成功，获得 5 积分/);
  assert.match(okHtml.body, /有效（今日已签）/);
  assert.equal(expiredStorage.getJSON('huazhu.last_success').ok, true);
  assert.equal(expiredStorage.getJSON('huazhu.last_success').date, todayDate);
  const refreshedWidget = await buildStatusWidget({ env: {}, widgetFamily: 'systemMedium', storage: expiredStorage }, nowMs);
  assert.match(JSON.stringify(refreshedWidget), /今日已签/);
  assert.match(JSON.stringify(refreshedWidget), /获得 5 积分/);
});

test('huazhu-checkin Davflare auth-code sync: full sync, isolated desktop reuse, 401 fallback, empty local-only, and failure retention', async () => {
  const nowMs = Date.parse('2026-12-20T09:30:00+08:00');
  const syncCode = 'egc_huazhu_test_12345';
  const syncBaseUrl = 'https://davflare.anixuan.org';
  const syncEnv = {
    HUAZHU_SYNC_URL: syncBaseUrl,
    HUAZHU_SYNC_CODE: syncCode,
    HUAZHU_RANDOM_SCHEDULE: 'false',
  };
  const remoteRecords = new Map();
  let uploadCount = 0;
  let downloadCount = 0;
  let huazhuCalls = 0;
  let failHuazhu = false;
  let rejectCode = false;

  const mockHttp = {
    async get(url, options) {
      const parsed = new URL(url);
      if (parsed.origin === syncBaseUrl && parsed.pathname === '/api/egern/sync') {
        downloadCount += 1;
        assert.equal(parsed.searchParams.get('module'), 'huazhu-checkin');
        const presented = options?.headers?.['X-Egern-Code'] || '';
        assert.equal(options?.headers?.Authorization, `Bearer ${presented}`);
        if (rejectCode || presented !== syncCode) {
          return makeEgernHttpResponse(401, { ok: false, error: 'invalid_code' });
        }
        const raw = remoteRecords.get('huazhu-checkin');
        return raw ? makeEgernHttpResponse(200, raw) : makeEgernHttpResponse(404, { ok: false });
      }
      if (parsed.hostname === 'appgw.huazhu.com') {
        huazhuCalls += 1;
        if (failHuazhu) return makeEgernHttpResponse(503, { message: 'busy' });
        if (parsed.pathname === '/game/sign_header') {
          return makeEgernHttpResponse(200, { code: 200, content: { signToday: false, memberPoint: 100, yearSignInCount: 5 } });
        }
        return makeEgernHttpResponse(200, { code: 200, content: { signResult: true, point: 10, yearSignInCount: 6, riskResult: null } });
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
        remoteRecords.set('huazhu-checkin', JSON.stringify({
          ok: true,
          module: 'huazhu-checkin',
          updatedAt: new Date(nowMs).toISOString(),
          meta: bodyObj.meta,
          data: bodyObj.data,
        }));
        return makeEgernHttpResponse(200, { ok: true });
      }
      throw new Error(`Unexpected POST ${url}`);
    },
  };

  const phoneStorage = createStorage({
    'huazhu.cookies': { userToken: 'hz-secret-token' },
    'huazhu.device_token': 'v2:hz-device-1',
  });
  const res = await checkin({ env: syncEnv, storage: phoneStorage, notify() {}, http: mockHttp }, { manual: true, nowMs });
  assert.equal(res.ok, true);
  assert.equal(huazhuCalls, 2);
  assert.equal(uploadCount, 1);

  const desktopStorage = createStorage();
  const widget = await buildStatusWidget({ env: syncEnv, widgetFamily: 'systemMedium', storage: desktopStorage, http: mockHttp }, nowMs);
  assert.equal(huazhuCalls, 2);
  assert.equal(downloadCount, 1);
  assert.match(JSON.stringify(widget), /今日已签/);
  assert.doesNotMatch(JSON.stringify(widget), /hz-secret-token/);
  assert.doesNotMatch(JSON.stringify(widget), new RegExp(syncCode));
  assert.equal(desktopStorage.getJSON('huazhu.cookies').userToken, 'hz-secret-token');
  assert.equal(desktopStorage.get('huazhu.device_token'), 'v2:hz-device-1');

  const savedRemote = remoteRecords.get('huazhu-checkin');
  const savedLocalSuccess = desktopStorage.getJSON('huazhu.last_success');
  const uploadsBeforeFail = uploadCount;
  failHuazhu = true;
  const failed = await runScheduledCheckin(
    { env: syncEnv, storage: desktopStorage, notify() {}, http: mockHttp },
    { nowMs: nowMs + 24 * 3600 * 1000 },
  );
  assert.equal(failed.ok, false);
  assert.equal(uploadCount, uploadsBeforeFail);
  assert.equal(remoteRecords.get('huazhu-checkin'), savedRemote);
  assert.deepEqual(desktopStorage.getJSON('huazhu.last_success'), savedLocalSuccess);

  rejectCode = true;
  const unauthResp = await huazhuMain({
    env: { ...syncEnv, MODE: 'http-status' },
    storage: createStorage(),
    request: { url: 'https://appgw.huazhu.com/__egern/status?format=json', headers: {} },
    respond: (p) => p,
    http: mockHttp,
  });
  assert.equal(JSON.parse(unauthResp.body).syncStatus, 'unauthorized');
  rejectCode = false;

  const dlBefore = downloadCount;
  const localResp = await huazhuMain({
    env: { HUAZHU_SYNC_URL: syncBaseUrl, MODE: 'http-status' },
    storage: createStorage(),
    request: { url: 'https://appgw.huazhu.com/__egern/status?format=json', headers: {} },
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
  const syncEnv = { HUAZHU_SYNC_CODE: 'egc_huazhu_backfill', HUAZHU_SYNC_URL: 'https://davflare.anixuan.org' };
  const storage = createStorage({
    'huazhu.cookies': { userToken: 'hz-local-token' },
    'huazhu.auth_updated_at': authAt,
    'huazhu.last_success': { at: todayIso, date: '2026-12-20', ok: true, status: 'success', message: '今日已签' },
    'huazhu.last_stats': { memberPoint: 180, yearSignInCount: 12 },
  });

  let uploadCount = 0;
  let lastPayload = null;
  const mockHttp = {
    async get() { throw new Error('should not GET when local state is valid today with auth'); },
    async post(url, opts) {
      uploadCount += 1;
      lastPayload = JSON.parse(opts.body);
      assert.match(url, /\/api\/egern\/sync\?module=huazhu-checkin$/);
      return makeEgernHttpResponse(200, { ok: true });
    },
  };

  await buildStatusWidget({ env: syncEnv, storage, http: mockHttp }, nowMs);
  assert.equal(uploadCount, 1);
  assert.equal(lastPayload.data.lastStats.memberPoint, 180);
  assert.equal(storage.get('huazhu.last_synced_sig'), `${todayIso}|${authAt}`);

  await buildStatusWidget({ env: syncEnv, storage, http: mockHttp }, nowMs + 60_000);
  await runScheduledCheckin({ env: syncEnv, storage, http: mockHttp }, { nowMs: nowMs + 120_000 });
  assert.equal(uploadCount, 1);
});

test('inspectDailyCacheValidity rejects corrupted lastSuccess and null/empty stats are not coerced to 0', async () => {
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

  // 通过 Davflare 补传验证 sanitizeSyncStats 不会将 null/'' 转成 0
  let uploadedStats;
  const storage = createStorage({
    'huazhu.cookies': { userToken: 'hz-local-token' },
    'huazhu.last_success': { at: todayIso, date: '2026-12-20', ok: true, status: 'success', message: '今日已签' },
    'huazhu.last_stats': { memberPoint: null, yearSignInCount: '', lastPoint: 5 },
  });
  await buildStatusWidget({
    env: { HUAZHU_SYNC_CODE: 'egc_hz_null', HUAZHU_SYNC_URL: 'https://davflare.anixuan.org' },
    storage,
    http: {
      async post(_url, opts) {
        uploadedStats = JSON.parse(opts.body).data.lastStats;
        return makeEgernHttpResponse(200, { ok: true });
      },
    },
  }, nowMs);
  assert.deepEqual(uploadedStats, { lastPoint: 5 });
});

test('widget footer displays Davflare sync badge only when HUAZHU_SYNC_CODE is configured', async () => {
  const nowMs = Date.parse('2026-12-21T10:00:00+08:00');
  const todayIso = new Date(nowMs - 60_000).toISOString();
  const baseStorage = {
    'huazhu.cookies': { userToken: 'hz-tok' },
    'huazhu.last_success': { at: todayIso, date: '2026-12-21', ok: true, status: 'success', message: 'ok' },
    'huazhu.sync_status': 'synced',
    'huazhu.last_synced_sig': `${todayIso}|`,
  };
  const localWidget = await buildStatusWidget({ env: {}, storage: createStorage(baseStorage) }, nowMs);
  assert.doesNotMatch(JSON.stringify(localWidget), /Davflare/);

  const syncedWidget = await buildStatusWidget({
    env: { HUAZHU_SYNC_CODE: 'egc_hz_badge' },
    widgetFamily: 'systemMedium',
    storage: createStorage(baseStorage),
  }, nowMs);
  assert.match(JSON.stringify(syncedWidget), /Davflare 已同步/);
  assert.doesNotMatch(JSON.stringify(syncedWidget), /egc_hz_badge/);

  const unauthWidget = await buildStatusWidget({
    env: { HUAZHU_SYNC_CODE: 'egc_hz_badge' },
    widgetFamily: 'systemSmall',
    storage: createStorage({ ...baseStorage, 'huazhu.sync_status': 'unauthorized' }),
  }, nowMs);
  assert.match(JSON.stringify(unauthWidget), /Davflare 未授权/);
});

test('status separates credential validity (authExpired) from midnight rollover and recovers on auth_updated_at', async () => {
  const nowMs = Date.parse('2026-12-22T01:00:00+08:00');
  const expiredAuthStorage = createStorage({
    'huazhu.cookies': { userToken: 'hz-old' },
    'huazhu.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-22', ok: false, status: 'expired', message: '华住会登录态已过期' },
  });
  const expiredWidget = await buildStatusWidget({ env: {}, widgetFamily: 'systemMedium', storage: expiredAuthStorage }, nowMs);
  assert.match(JSON.stringify(expiredWidget), /已失效/);
  assert.match(JSON.stringify(expiredWidget), /登录失效/);

  const recoveredStorage = createStorage({
    'huazhu.cookies': { userToken: 'hz-new' },
    'huazhu.auth_updated_at': new Date(nowMs).toISOString(),
    'huazhu.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-22', ok: false, status: 'expired', message: '华住会登录态已过期' },
  });
  const recoveredWidget = await buildStatusWidget({ env: {}, widgetFamily: 'systemMedium', storage: recoveredStorage }, nowMs);
  assert.match(JSON.stringify(recoveredWidget), /已捕获登录态/);
  assert.doesNotMatch(JSON.stringify(recoveredWidget), /已失效/);
});

test('huazhu-checkin unified capture notifies on first capture and credential updates, ignores noise/invalid/bursts', async () => {
  const storage = createStorage();
  const notices = [];
  const ctx = { env: {}, storage, notify: (n) => notices.push(n) };
  const signUrl = 'https://appgw.huazhu.com/game/sign_in?deviceToken=hz_dt_1';

  // 1) 首次完整抓取
  await captureRequest({ ...ctx, request: { url: signUrl, headers: { Cookie: 'userToken=hz_ut_1; track=t1' } } });
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /抓取完成/);
  assert.doesNotMatch(JSON.stringify(notices), /hz_ut_1|hz_dt_1/);

  // 2) 重复抓取（Cookie 顺序变化、无关 Cookie/UA 变化）静默
  await captureRequest({
    ...ctx,
    request: {
      url: 'https://appgw.huazhu.com/game/sign_in?deviceToken=hz_dt_1&t=999',
      headers: { Cookie: 'track=t2; userToken=hz_ut_1; extra=xyz', 'User-Agent': 'OtherUA/2.0' },
    },
  });
  assert.equal(notices.length, 1);

  // 3) 短时间并发重复更新最多通知 1 次
  await Promise.all([
    captureRequest({ ...ctx, request: { url: 'https://appgw.huazhu.com/game/sign_in?deviceToken=hz_dt_2', headers: { Cookie: 'userToken=hz_ut_1' } } }),
    captureRequest({ ...ctx, request: { url: 'https://appgw.huazhu.com/game/sign_in?deviceToken=hz_dt_2', headers: { Cookie: 'userToken=hz_ut_1' } } }),
  ]);
  assert.equal(notices.length, 2);
  assert.match(notices[1].title, /已更新/);
  assert.equal(storage.get('huazhu.device_token'), 'hz_dt_2');
  assert.doesNotMatch(JSON.stringify(notices), /hz_dt_2/);

  // 4) 无效/空凭证不覆盖已有有效数据且不误报
  await captureRequest({ ...ctx, request: { url: 'https://appgw.huazhu.com/game/sign_in?deviceToken=', headers: { Cookie: 'track=only_noise' } } });
  assert.equal(storage.getJSON('huazhu.cookies')?.userToken, 'hz_ut_1');
  assert.equal(storage.get('huazhu.device_token'), 'hz_dt_2');
  assert.equal(notices.length, 2);

  // 5) Set-Cookie 更新 userToken 触发更新通知
  await captureResponseCookie({ ...ctx, response: { headers: { 'set-cookie': 'userToken=hz_ut_2; Path=/' } } });
  assert.equal(notices.length, 3);
  assert.match(notices[2].title, /已更新/);
  assert.equal(storage.getJSON('huazhu.cookies')?.userToken, 'hz_ut_2');
});

test('huazhu-checkin web status banner shows 已失效 on auth_expired and keeps valid on network error', async () => {
  const nowMs = Date.parse('2026-12-23T10:00:00+08:00');
  const statusUrl = 'https://appgw.huazhu.com/__egern/status';

  const expStore = createStorage({
    'huazhu.cookies': { userToken: 'hz_ok' },
    'huazhu.device_token': 'dt_ok',
    'huazhu.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'huazhu.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'expired', message: '华住会登录态已过期' },
  });
  const expHtml = (await huazhuMain({ env: { MODE: 'http-status' }, storage: expStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body;
  assert.match(JSON.stringify(await buildStatusWidget({ env: {}, storage: expStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.match(expHtml, /登录态已失效，请重新抓取或登录/);

  const netStore = createStorage({
    'huazhu.cookies': { userToken: 'hz_ok' },
    'huazhu.device_token': 'dt_ok',
    'huazhu.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'huazhu.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'error', message: '网络超时' },
  });
  const netHtml = (await huazhuMain({ env: { MODE: 'http-status' }, storage: netStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body;
  assert.doesNotMatch(JSON.stringify(await buildStatusWidget({ env: {}, storage: netStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.doesNotMatch(netHtml, /登录态已失效/);
});
