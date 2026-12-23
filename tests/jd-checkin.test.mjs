import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import jdMain, {
  captureRequest,
  captureResponseCookie,
  checkin,
  runScheduledCheckin,
  buildStatusWidget,
  inspectDailyCacheValidity,
} from '../modules/jd-checkin/jd-checkin.js';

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

test('jd-checkin manifest follows repo naming, MITM, scripting, random-window, and widget conventions', () => {
  const yamlPath = path.join(REPO_ROOT, 'modules/jd-checkin/jd-checkin.yaml');
  const jsPath = path.join(REPO_ROOT, 'modules/jd-checkin/jd-checkin.js');
  const yamlText = fs.readFileSync(yamlPath, 'utf8');
  const jsText = fs.readFileSync(jsPath, 'utf8');

  assert.match(yamlText, /^name:\s*"?京东每日签到"?$/m);
  assert.match(yamlText, /^author:\s*"?Yaniuan"?$/m);
  assert.match(yamlText, /homepage:\s*"?https:\/\/github\.com\/Yaniuan\/egern-modules"?/m);
  assert.match(
    yamlText,
    /manual:\s*"?https:\/\/github\.com\/Yaniuan\/egern-modules\/blob\/main\/modules\/jd-checkin\/README\.md"?/m,
  );
  assert.match(yamlText, /api\.m\.jd\.com/);
  assert.match(yamlText, /CHECKIN_CRON:\s*"\*\/5 8-10 \* \* \*"/);

  const scriptUrls = [...yamlText.matchAll(/script_url:\s*"?([^"\s]+)"?/g)].map((m) => m[1]);
  assert.equal(scriptUrls.length, 8);
  for (const url of scriptUrls) {
    assert.match(
      url,
      /^https:\/\/raw\.githubusercontent\.com\/Yaniuan\/egern-modules\/main\/modules\/jd-checkin\/jd-checkin\.js(\?v=[^\s]+)?$/,
    );
  }

  for (const key of [
    'JD_CAPTURE',
    'JD_CAPTURE_NOTIFY',
    'JD_CHECKIN_ENABLED',
    'JD_CHECKIN_NOTIFY',
    'JD_RANDOM_SCHEDULE',
    'JD_RANDOM_WINDOW',
    'JD_COOKIE',
    'JD_POLICY',
    'JD_SYNC_CODE',
    'JD_SYNC_URL',
  ]) {
    assert.match(yamlText, new RegExp(`^\\s+${key}:`, 'm'));
  }

  for (const mode of [
    'http-checkin',
    'http-status',
    'capture-request',
    'capture-response-cookie',
    'checkin',
    'status',
    'checkin-manual',
    'notification-test',
  ]) {
    assert.match(yamlText, new RegExp(`MODE:\\s*"${mode}"`));
  }

  assert.match(yamlText, /^widgets:/m);
  assert.match(yamlText, /-\s+name:\s*"京东签到状态"\s*\n\s+script_name:\s*"京东 · 登录态与签到状态"/);
  assert.doesNotMatch(jsText, /from\s+['"]node:/);
  assert.doesNotMatch(jsText, /require\s*\(/);
});

test('MITM capture handles HTTP/2 multi-header Cookie, dedup notifications, Set-Cookie expiry, and JD_CAPTURE=false', async () => {
  const storage = createStorage();
  const notices = [];
  const fakePtKey = 'fake-pt-key-001';
  const fakePtPin = 'fake-pt-pin-002';

  // 1) 无 pt_key/pt_pin 的无关请求不保存
  await captureRequest({
    env: {},
    storage,
    notify(n) {
      notices.push(n);
    },
    request: {
      url: 'https://api.m.jd.com/api?functionId=querySubStatus',
      headers: { Cookie: 'foo=bar; baz=1' },
    },
  });
  assert.equal(storage.getJSON('jd.cookies'), null);
  assert.equal(notices.length, 0);

  // 2) HTTP/2 多头先捕获 pt_pin -> partial
  await captureRequest({
    env: {},
    storage,
    notify(n) {
      notices.push(n);
    },
    request: {
      url: 'https://api.m.jd.com/api?functionId=bff_rightsCenter_userInfo',
      headers: {
        getAll(name) {
          if (name.toLowerCase() === 'cookie') return [`foo=bar`, `pt_pin=${fakePtPin}`];
          return [];
        },
      },
    },
  });
  assert.equal(storage.get('jd.capture_completeness'), 'partial');
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /抓取进行中/);
  assert.doesNotMatch(notices[0].body, new RegExp(fakePtPin));

  // 3) 重复 partial 不重复通知
  await captureRequest({
    env: {},
    storage,
    notify(n) {
      notices.push(n);
    },
    request: {
      url: 'https://api.m.jd.com/api?functionId=bff_rightsCenter_userInfo',
      headers: { Cookie: `pt_pin=${fakePtPin}` },
    },
  });
  assert.equal(notices.length, 1);

  // 4) 补齐 pt_key -> complete
  await captureRequest({
    env: {},
    storage,
    notify(n) {
      notices.push(n);
    },
    request: {
      url: 'https://api.m.jd.com/api?functionId=bff_rightsCenter_interaction',
      headers: { Cookie: `pt_key=${fakePtKey}` },
    },
  });
  assert.equal(storage.get('jd.capture_completeness'), 'complete');
  assert.equal(notices.length, 2);
  assert.match(notices[1].title, /抓取完成/);
  assert.doesNotMatch(notices[1].body, new RegExp(fakePtKey));

  // 5) Set-Cookie 更新与 Max-Age=0 移除
  await captureResponseCookie({
    env: {},
    storage,
    notify() {},
    response: {
      headers: {
        'set-cookie': 'pt_key=updated-key; Expires=Wed, 21 Oct 2099 07:28:00 GMT; Path=/, unused=x; Max-Age=0; Path=/',
      },
    },
  });
  assert.equal(storage.getJSON('jd.cookies').pt_key, 'updated-key');

  // 6) JD_CAPTURE=false 不更新
  await captureRequest({
    env: { JD_CAPTURE: 'false' },
    storage,
    notify() {},
    request: {
      url: 'https://api.m.jd.com/api?functionId=bff_rightsCenter_interaction',
      headers: { Cookie: 'pt_key=should-not-overwrite' },
    },
  });
  assert.equal(storage.getJSON('jd.cookies').pt_key, 'updated-key');
});

test('checkin runs beanDailySign + signBlindDaily + userInfo and handles already/expired/fallback cases', async () => {
  const nowMs = Date.parse('2026-12-20T08:30:00+08:00');
  const storage = createStorage({
    'jd.cookies': { pt_key: 'live-key', pt_pin: 'live-pin' },
  });
  const calls = [];
  const notices = [];
  let mode = 'success';

  const ctx = {
    env: { JD_POLICY: 'Direct' },
    storage,
    notify(n) {
      notices.push(n);
    },
    http: {
      async post(url, options) {
        calls.push({ url, options });
        assert.equal(options.policy, 'Direct');
        assert.equal(options.headers.Cookie, 'pt_key=live-key; pt_pin=live-pin');
        if (url.includes('bff_rightsCenter_interaction')) {
          if (mode === 'expired') {
            return makeEgernHttpResponse(200, { code: 'F10002', msg: '用户未登陆' });
          }
          if (mode === 'already') {
            return makeEgernHttpResponse(200, { code: '1711001', msg: '你已经签到过啦～' });
          }
          return makeEgernHttpResponse(200, {
            code: '0',
            msg: '任务已完成',
            rs: { rewardsInfo: { successRewards: { 3: [{ quantity: 3, rewardName: '京豆' }] } } },
          });
        }
        if (url.includes('bff_rights_center_index_sign')) {
          if (mode === 'already') {
            return makeEgernHttpResponse(200, { code: '1711002', displayMsg: '今天已完成签到哦！' });
          }
          return makeEgernHttpResponse(200, { code: '1711000', msg: '成功', rs: {} });
        }
        return makeEgernHttpResponse(200, {
          code: '1711000',
          msg: '成功',
          rs: { expireBeans: 230, expireDays: 30, jingBeanValue: '2.39', jingBeans: '239' },
        });
      },
    },
  };

  // 1) 首次签到成功
  const r1 = await checkin(ctx, { manual: false, nowMs });
  assert.equal(r1.ok, true);
  assert.equal(r1.status, 'success');
  assert.equal(r1.beanReward, 3);
  assert.equal(r1.jingBeans, '239');
  assert.match(r1.message, /京豆 \+3/);
  assert.match(r1.message, /权益中心签到成功/);
  assert.match(r1.message, /239 京豆/);
  assert.equal(calls.length, 3);
  assert.equal(notices.length, 1);

  // 2) 今日已签
  mode = 'already';
  const r2 = await checkin(ctx, { manual: false, nowMs: nowMs + 60_000 });
  assert.equal(r2.ok, true);
  assert.equal(r2.status, 'already');
  assert.equal(r2.alreadySignedIn, true);
  assert.match(r2.message, /京豆已签/);
  assert.match(r2.message, /权益中心已签/);

  // 3) 登录态过期
  mode = 'expired';
  const r3 = await checkin(ctx, { manual: true, nowMs: nowMs + 120_000 });
  assert.equal(r3.ok, false);
  assert.equal(r3.status, 'auth_expired');

  // 4) 缺少登录态 & JD_COOKIE 兜底
  const emptyStorage = createStorage();
  const missing = await checkin({ env: {}, storage: emptyStorage, notify() {} }, { manual: true, nowMs });
  assert.equal(missing.ok, false);
  assert.equal(missing.status, 'missing_auth');

  const envFallback = await checkin(
    {
      env: { JD_COOKIE: 'pt_key=env-key; pt_pin=env-pin' },
      storage: emptyStorage,
      notify() {},
      http: {
        async post(_url, options) {
          assert.equal(options.headers.Cookie, 'pt_key=env-key; pt_pin=env-pin');
          return makeEgernHttpResponse(200, { code: '1711001', msg: '你已经签到过啦～' });
        },
      },
    },
    { manual: true, nowMs },
  );
  assert.equal(envFallback.ok, true);
});

test('runScheduledCheckin applies random daily window, jitter, fast-skip, and disable override', async () => {
  const storage = createStorage({
    'jd.cookies': { pt_key: 'fake-key', pt_pin: 'fake-pin' },
  });
  let httpCalls = 0;
  const sleeps = [];
  const ctx = {
    env: {},
    storage,
    notify() {},
    http: {
      async post(url) {
        httpCalls += 1;
        if (url.includes('bff_rightsCenter_interaction')) {
          return makeEgernHttpResponse(200, {
            code: '0',
            rs: { rewardsInfo: { successRewards: { 3: [{ quantity: 2 }] } } },
          });
        }
        return makeEgernHttpResponse(200, { code: '1711000', rs: { jingBeans: '100', jingBeanValue: '1.00' } });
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
  assert.equal(httpCalls, 3);
  assert.deepEqual(sleeps, [6000]);

  const repeat = await runScheduledCheckin(ctx, {
    nowMs: Date.parse('2026-12-20T09:35:00+08:00'),
    randomFn,
    sleepFn,
  });
  assert.equal(repeat.skipped, true);
  assert.equal(repeat.reason, 'already_checked_in');
  assert.equal(httpCalls, 3);

  const storage2 = createStorage({
    'jd.cookies': { pt_key: 'fake-key', pt_pin: 'fake-pin' },
  });
  const customEarly = await runScheduledCheckin(
    { ...ctx, env: { JD_RANDOM_WINDOW: '09-12' }, storage: storage2 },
    { nowMs: Date.parse('2026-12-20T08:50:00+08:00'), randomFn: () => 0.5, sleepFn },
  );
  assert.equal(customEarly.skipped, true);
  assert.equal(customEarly.targetTime, '10:30');

  const bypass = await runScheduledCheckin(
    { ...ctx, env: { JD_RANDOM_SCHEDULE: 'false' }, storage: storage2 },
    { nowMs: Date.parse('2026-12-20T08:50:00+08:00'), randomFn: () => 0.5, sleepFn },
  );
  assert.equal(bypass.ok, true);
  assert.equal(httpCalls, 6);
});

test('virtual HTTP pages and buildStatusWidget render cleanly across families with zero flex and no cookie leaks', async () => {
  const nowMs = Date.parse('2026-12-20T09:40:00+08:00');
  const secretKey = 'super-secret-jd-pt-key';
  const secretPin = 'super-secret-jd-pt-pin';
  const storage = createStorage({
    'jd.cookies': { pt_key: secretKey, pt_pin: secretPin },
    'jd.last_stats': { jingBeans: '239', jingBeanValue: '2.39' },
    'jd.last_result': {
      at: new Date(nowMs).toISOString(),
      date: '2026-12-20',
      ok: true,
      status: 'success',
      message: '京豆 +3 · 权益中心签到成功｜当前 239 京豆（约¥2.39）',
    },
  });

  let htmlResp;
  await jdMain({
    env: { MODE: 'http-status' },
    storage,
    request: { url: 'https://api.m.jd.com/__egern/status', headers: {} },
    respond(r) {
      htmlResp = r;
    },
  });
  assert.equal(htmlResp.status, 200);
  assert.match(htmlResp.headers['Content-Type'], /text\/html/);
  assert.match(htmlResp.body, /京东每日签到/);
  assert.match(htmlResp.body, /239 京豆/);
  assert.doesNotMatch(htmlResp.body, new RegExp(secretKey));
  assert.doesNotMatch(htmlResp.body, new RegExp(secretPin));

  let jsonResp;
  await jdMain({
    env: { MODE: 'http-status' },
    storage,
    request: { url: 'https://api.m.jd.com/__egern/status?format=json', headers: {} },
    respond(r) {
      jsonResp = r;
    },
  });
  const parsed = JSON.parse(jsonResp.body);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.isComplete, true);
  assert.equal(parsed.jingBeans, '239');
  assert.doesNotMatch(jsonResp.body, new RegExp(secretKey));
  assert.doesNotMatch(jsonResp.body, new RegExp(secretPin));

  function assertNoFlex(node) {
    assert.equal(node.flex, undefined);
    if (Array.isArray(node.children)) node.children.forEach(assertNoFlex);
  }

  for (const family of [
    'accessoryInline',
    'accessoryCircular',
    'accessoryRectangular',
    'systemSmall',
    'systemMedium',
    'systemLarge',
    'systemExtraLarge',
  ]) {
    const widget = await buildStatusWidget({ widgetFamily: family, storage, env: {} }, nowMs);
    assert.equal(widget.type, 'widget');
    assertNoFlex(widget);
    const serialized = JSON.stringify(widget);
    assert.doesNotMatch(serialized, new RegExp(secretKey));
    assert.doesNotMatch(serialized, new RegExp(secretPin));
    assert.match(serialized, /今日已签/);
  }
});

test('buildStatusWidget adapts refreshAfter (stops refreshing after daily checkin)', async () => {
  const checkedStorage = createStorage({
    'jd.last_result': { at: '2026-12-20T01:30:00.000Z', date: '2026-12-20', ok: true, status: 'success', message: 'ok' },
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
  const secretKey = 'secret-jd-cache-key';
  const secretPin = 'secret-jd-cache-pin';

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
    message: '京豆 +5 · 权益中心签到成功｜当前 250 京豆（约¥2.50）',
  };
  const validStorage = createStorage({
    'jd.cookies': { pt_key: secretKey, pt_pin: secretPin },
    'jd.last_success': validRecord,
    'jd.last_result': validRecord,
    'jd.last_stats': { jingBeans: '250', jingBeanValue: '2.50' },
  });
  let validCalls = 0;
  const validRes = await jdMain({
    env: { MODE: 'http-checkin' },
    storage: validStorage,
    request: { url: 'https://api.m.jd.com/__egern/checkin', headers: { Accept: 'text/html' } },
    respond: (p) => p,
    http: { async post() { validCalls += 1; throw new Error('should not fetch'); } },
  });
  assert.equal(validCalls, 0);
  assert.match(validRes.body, /已复用缓存/);
  assert.match(validRes.body, /有效（今日已签）/);
  assert.match(validRes.body, /数据日期/);
  assert.match(validRes.body, /<span class="k">数据日期<\/span><span class="v">\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}<\/span>/);
  assert.doesNotMatch(validRes.body, new RegExp(secretKey));

  const schedSkip = await runScheduledCheckin({
    env: {},
    storage: validStorage,
    http: { async post() { validCalls += 1; throw new Error('should not fetch'); } },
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
    message: '昨日京豆 +2｜当前 245 京豆（约¥2.45）',
  };
  const oldStats = { jingBeans: '245', jingBeanValue: '2.45' };
  const expiredStorage = createStorage({
    'jd.cookies': { pt_key: secretKey, pt_pin: secretPin },
    'jd.last_success': oldSuccess,
    'jd.last_result': oldSuccess,
    'jd.last_stats': oldStats,
  });
  assert.equal(inspectDailyCacheValidity(oldSuccess, oldSuccess, nowMs).isExpired, true);

  const expiredHtml = await jdMain({
    env: { MODE: 'http-status' },
    storage: expiredStorage,
    request: { url: 'https://api.m.jd.com/__egern/status', headers: {} },
    respond: (p) => p,
  });
  assert.match(expiredHtml.body, /跨日待签/);
  assert.match(expiredHtml.body, /昨日数据/);
  assert.match(expiredHtml.body, /昨日京豆 \+2/);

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
    assert.doesNotMatch(s, new RegExp(secretKey));
  }

  // 3) 重新抓取失败：保留上次成功数据及京豆统计，并明确标示仍已过期
  const failHtml = await jdMain({
    env: { MODE: 'http-checkin' },
    storage: expiredStorage,
    request: { url: 'https://api.m.jd.com/__egern/checkin', headers: { Accept: 'text/html' } },
    notify() {},
    respond: (p) => p,
    http: { async post() { return makeEgernHttpResponse(500, { msg: '服务器繁忙' }); } },
  });
  assert.match(failHtml.body, /重新抓取失败/);
  assert.match(failHtml.body, /数据仍已过期/);
  assert.match(failHtml.body, /昨日京豆 \+2/);
  assert.deepEqual(expiredStorage.getJSON('jd.last_success'), oldSuccess);
  assert.deepEqual(expiredStorage.getJSON('jd.last_stats'), oldStats);
  assert.equal(expiredStorage.getJSON('jd.last_result').ok, false);

  const failWidget = await buildStatusWidget({ env: {}, widgetFamily: 'systemMedium', storage: expiredStorage }, nowMs);
  assertNoFlex(failWidget);
  assert.match(JSON.stringify(failWidget), /已过期·失败/);
  assert.match(JSON.stringify(failWidget), /上次 /);

  // 4) 重新抓取成功：更新缓存、数据和时间，小组件与网页一致
  const okHtml = await jdMain({
    env: { MODE: 'http-checkin' },
    storage: expiredStorage,
    request: { url: 'https://api.m.jd.com/__egern/checkin', headers: { Accept: 'text/html' } },
    notify() {},
    respond: (p) => p,
    http: {
      async post(url) {
        if (url.includes('bff_rightsCenter_interaction')) {
          return makeEgernHttpResponse(200, {
            code: '0',
            rs: { rewardsInfo: { successRewards: { bean: [{ quantity: 6 }] } } },
          });
        }
        if (url.includes('bff_rights_center_index_sign')) {
          return makeEgernHttpResponse(200, { code: '1711000' });
        }
        return makeEgernHttpResponse(200, {
          code: '1711000',
          rs: { jingBeans: 251, jingBeanValue: '2.51' },
        });
      },
    },
  });
  assert.match(okHtml.body, /京豆 \+6/);
  assert.match(okHtml.body, /有效（今日已签）/);
  assert.equal(expiredStorage.getJSON('jd.last_success').ok, true);
  assert.equal(expiredStorage.getJSON('jd.last_success').date, todayDate);
  const refreshedWidget = await buildStatusWidget({ env: {}, widgetFamily: 'systemMedium', storage: expiredStorage }, nowMs);
  assert.match(JSON.stringify(refreshedWidget), /今日已签/);
  assert.match(JSON.stringify(refreshedWidget), /京豆 \+6/);
});

test('jd-checkin Davflare auth-code sync: full sync, isolated desktop reuse, 401 fallback, empty local-only, and failure retention', async () => {
  const nowMs = Date.parse('2026-12-20T09:30:00+08:00');
  const syncCode = 'egc_jd_test_12345';
  const syncBaseUrl = 'https://davflare.anixuan.org';
  const syncEnv = {
    JD_SYNC_URL: syncBaseUrl,
    JD_SYNC_CODE: syncCode,
    JD_RANDOM_SCHEDULE: 'false',
  };
  const remoteRecords = new Map();
  let uploadCount = 0;
  let downloadCount = 0;
  let jdCalls = 0;
  let failJd = false;
  let rejectCode = false;

  const mockHttp = {
    async get(url, options) {
      const parsed = new URL(url);
      if (parsed.origin === syncBaseUrl && parsed.pathname === '/api/egern/sync') {
        downloadCount += 1;
        assert.equal(parsed.searchParams.get('module'), 'jd-checkin');
        const presented = options?.headers?.['X-Egern-Code'] || '';
        assert.equal(options?.headers?.Authorization, `Bearer ${presented}`);
        if (rejectCode || presented !== syncCode) {
          return makeEgernHttpResponse(401, { ok: false, error: 'invalid_code' });
        }
        const raw = remoteRecords.get('jd-checkin');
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
        remoteRecords.set('jd-checkin', JSON.stringify({
          ok: true,
          module: 'jd-checkin',
          updatedAt: new Date(nowMs).toISOString(),
          meta: bodyObj.meta,
          data: bodyObj.data,
        }));
        return makeEgernHttpResponse(200, { ok: true });
      }
      if (parsed.hostname === 'api.m.jd.com') {
        jdCalls += 1;
        if (failJd) return makeEgernHttpResponse(503, { code: '503', message: 'busy' });
        if (url.includes('bff_rightsCenter_interaction')) {
          return makeEgernHttpResponse(200, { code: '0', data: { rewardList: [{ rewardName: '京豆', quantity: 5 }] } });
        }
        if (url.includes('bff_rights_center_index_sign')) {
          return makeEgernHttpResponse(200, { code: '1711000' });
        }
        return makeEgernHttpResponse(200, { code: '1711000', rs: { jingBeans: 300, jingBeanValue: '3.00' } });
      }
      throw new Error(`Unexpected POST ${url}`);
    },
  };

  const phoneStorage = createStorage({
    'jd.cookies': { pt_key: 'jd-secret-key', pt_pin: 'jd-secret-pin' },
  });
  const res = await checkin({ env: syncEnv, storage: phoneStorage, notify() {}, http: mockHttp }, { manual: true, nowMs });
  assert.equal(res.ok, true);
  assert.equal(jdCalls, 3);
  assert.equal(uploadCount, 1);

  const desktopStorage = createStorage();
  const widget = await buildStatusWidget({ env: syncEnv, widgetFamily: 'systemMedium', storage: desktopStorage, http: mockHttp }, nowMs);
  assert.equal(jdCalls, 3);
  assert.equal(downloadCount, 1);
  assert.match(JSON.stringify(widget), /今日已签/);
  assert.doesNotMatch(JSON.stringify(widget), /jd-secret-key/);
  assert.doesNotMatch(JSON.stringify(widget), new RegExp(syncCode));
  assert.equal(desktopStorage.getJSON('jd.cookies').pt_key, 'jd-secret-key');

  const savedRemote = remoteRecords.get('jd-checkin');
  const savedLocalSuccess = desktopStorage.getJSON('jd.last_success');
  const uploadsBeforeFail = uploadCount;
  failJd = true;
  const failed = await runScheduledCheckin(
    { env: syncEnv, storage: desktopStorage, notify() {}, http: mockHttp },
    { nowMs: nowMs + 24 * 3600 * 1000 },
  );
  assert.equal(failed.ok, false);
  assert.equal(uploadCount, uploadsBeforeFail);
  assert.equal(remoteRecords.get('jd-checkin'), savedRemote);
  assert.deepEqual(desktopStorage.getJSON('jd.last_success'), savedLocalSuccess);

  rejectCode = true;
  const unauthResp = await jdMain({
    env: { ...syncEnv, MODE: 'http-status' },
    storage: createStorage(),
    request: { url: 'https://api.m.jd.com/__egern/status?format=json', headers: {} },
    respond: (p) => p,
    http: mockHttp,
  });
  assert.equal(JSON.parse(unauthResp.body).syncStatus, 'unauthorized');
  rejectCode = false;

  const dlBefore = downloadCount;
  const localResp = await jdMain({
    env: { JD_SYNC_URL: syncBaseUrl, MODE: 'http-status' },
    storage: createStorage(),
    request: { url: 'https://api.m.jd.com/__egern/status?format=json', headers: {} },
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
  const syncEnv = { JD_SYNC_CODE: 'egc_jd_backfill', JD_SYNC_URL: 'https://davflare.anixuan.org' };
  const storage = createStorage({
    'jd.cookies': { pt_key: 'jd-k', pt_pin: 'jd-p' },
    'jd.auth_updated_at': authAt,
    'jd.last_success': { at: todayIso, date: '2026-12-20', ok: true, status: 'success', message: '京豆 +5' },
    'jd.last_stats': { jingBeans: 512 },
  });

  let uploadCount = 0;
  let lastPayload = null;
  const mockHttp = {
    async get() { throw new Error('should not GET when local state is valid today with auth'); },
    async post(url, opts) {
      uploadCount += 1;
      lastPayload = JSON.parse(opts.body);
      assert.match(url, /\/api\/egern\/sync\?module=jd-checkin$/);
      return makeEgernHttpResponse(200, { ok: true });
    },
  };

  await buildStatusWidget({ env: syncEnv, storage, http: mockHttp }, nowMs);
  assert.equal(uploadCount, 1);
  assert.equal(lastPayload.data.lastStats.jingBeans, 512);
  assert.equal(storage.get('jd.last_synced_sig'), `${todayIso}|${authAt}`);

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

test('widget footer displays Davflare sync badge only when JD_SYNC_CODE is configured', async () => {
  const nowMs = Date.parse('2026-12-21T10:00:00+08:00');
  const todayIso = new Date(nowMs - 60_000).toISOString();
  const baseStorage = {
    'jd.cookies': { pt_key: 'k', pt_pin: 'p' },
    'jd.last_success': { at: todayIso, date: '2026-12-21', ok: true, status: 'success', message: 'ok' },
    'jd.sync_status': 'synced',
    'jd.last_synced_sig': `${todayIso}|`,
  };
  const localWidget = await buildStatusWidget({ env: {}, storage: createStorage(baseStorage) }, nowMs);
  assert.doesNotMatch(JSON.stringify(localWidget), /Davflare/);

  const syncedWidget = await buildStatusWidget({
    env: { JD_SYNC_CODE: 'egc_jd_badge' },
    widgetFamily: 'systemMedium',
    storage: createStorage(baseStorage),
  }, nowMs);
  assert.match(JSON.stringify(syncedWidget), /Davflare 已同步/);
  assert.doesNotMatch(JSON.stringify(syncedWidget), /egc_jd_badge/);

  const unauthWidget = await buildStatusWidget({
    env: { JD_SYNC_CODE: 'egc_jd_badge' },
    widgetFamily: 'systemSmall',
    storage: createStorage({ ...baseStorage, 'jd.sync_status': 'unauthorized' }),
  }, nowMs);
  assert.match(JSON.stringify(unauthWidget), /Davflare 未授权/);
});

test('status separates credential validity (authExpired) from midnight rollover and recovers on auth_updated_at', async () => {
  const nowMs = Date.parse('2026-12-22T01:00:00+08:00');
  const expiredAuthStorage = createStorage({
    'jd.cookies': { pt_key: 'old-k', pt_pin: 'old-p' },
    'jd.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-22', ok: false, status: 'auth_expired', message: '京东登录态已过期' },
  });
  const expiredWidget = await buildStatusWidget({ env: {}, widgetFamily: 'systemMedium', storage: expiredAuthStorage }, nowMs);
  assert.match(JSON.stringify(expiredWidget), /已失效/);
  assert.match(JSON.stringify(expiredWidget), /登录失效/);

  const recoveredStorage = createStorage({
    'jd.cookies': { pt_key: 'new-k', pt_pin: 'new-p' },
    'jd.auth_updated_at': new Date(nowMs).toISOString(),
    'jd.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-22', ok: false, status: 'auth_expired', message: '京东登录态已过期' },
  });
  const recoveredWidget = await buildStatusWidget({ env: {}, widgetFamily: 'systemMedium', storage: recoveredStorage }, nowMs);
  assert.match(JSON.stringify(recoveredWidget), /完整/);
  assert.doesNotMatch(JSON.stringify(recoveredWidget), /已失效/);
});

test('jd-checkin unified capture notifies on first capture and pt_key/pt_pin updates, ignores noise/invalid/bursts', async () => {
  const storage = createStorage();
  const notices = [];
  const ctx = { env: {}, storage, notify: (n) => notices.push(n) };
  const url = 'https://api.m.jd.com/client.action?functionId=signBeanAct';

  // 1) 首次完整抓取
  await captureRequest({ ...ctx, request: { url, headers: { Cookie: 'pt_key=jd_k1; pt_pin=jd_p1; __jda=noise1' } } });
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /抓取完成/);
  assert.doesNotMatch(JSON.stringify(notices), /jd_k1|jd_p1/);

  // 2) 重复抓取（顺序和无关 Cookie 变化）静默
  await captureRequest({ ...ctx, request: { url, headers: { Cookie: '__jda=noise2; pt_pin=jd_p1; pt_key=jd_k1; foo=bar' } } });
  assert.equal(notices.length, 1);

  // 3) 短时间并发重复更新只通知 1 次
  await Promise.all([
    captureRequest({ ...ctx, request: { url, headers: { Cookie: 'pt_key=jd_k2; pt_pin=jd_p1' } } }),
    captureRequest({ ...ctx, request: { url, headers: { Cookie: 'pt_pin=jd_p1; pt_key=jd_k2' } } }),
  ]);
  assert.equal(notices.length, 2);
  assert.match(notices[1].title, /已更新/);
  assert.equal(storage.getJSON('jd.cookies')?.pt_key, 'jd_k2');
  assert.doesNotMatch(JSON.stringify(notices), /jd_k2/);

  // 4) 无效/空凭证不覆盖且不误报
  await captureRequest({ ...ctx, request: { url, headers: { Cookie: '__jda=noise3; random=1' } } });
  assert.equal(storage.getJSON('jd.cookies')?.pt_key, 'jd_k2');
  assert.equal(storage.getJSON('jd.cookies')?.pt_pin, 'jd_p1');
  assert.equal(notices.length, 2);

  // 5) Set-Cookie 刷新 pt_key 触发更新
  await captureResponseCookie({ ...ctx, response: { headers: { 'set-cookie': 'pt_key=jd_k3; Path=/' } } });
  assert.equal(notices.length, 3);
  assert.match(notices[2].title, /已更新/);
  assert.equal(storage.getJSON('jd.cookies')?.pt_key, 'jd_k3');
});

test('jd-checkin web status banner shows 已失效 on auth_expired and keeps valid on network error', async () => {
  const nowMs = Date.parse('2026-12-23T10:00:00+08:00');
  const statusUrl = 'https://api.m.jd.com/__egern/status';

  const expStore = createStorage({
    'jd.cookies': { pt_key: 'k_ok', pt_pin: 'p_ok' },
    'jd.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'jd.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'auth_expired', message: 'JD Cookie 已失效' },
  });
  const expHtml = (await jdMain({ env: { MODE: 'http-status' }, storage: expStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body;
  assert.match(JSON.stringify(await buildStatusWidget({ env: {}, storage: expStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.match(expHtml, /登录态已失效，请重新抓取或登录/);

  const netStore = createStorage({
    'jd.cookies': { pt_key: 'k_ok', pt_pin: 'p_ok' },
    'jd.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'jd.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'error', message: 'HTTP 429 限流' },
  });
  const netHtml = (await jdMain({ env: { MODE: 'http-status' }, storage: netStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body;
  assert.doesNotMatch(JSON.stringify(await buildStatusWidget({ env: {}, storage: netStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.doesNotMatch(netHtml, /登录态已失效/);
});
