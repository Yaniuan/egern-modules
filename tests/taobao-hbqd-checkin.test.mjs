import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import taobaoMain, {
  md5Hex,
  buildMtopSign,
  captureRequest,
  captureResponseCookie,
  checkin,
  runScheduledCheckin,
  buildStatusWidget,
} from '../modules/taobao-hbqd-checkin/taobao-hbqd-checkin.js';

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

function makeSuccessMajorpagePayload(overrides = {}) {
  return {
    api: 'mtop.taobao.irises.hbqd.majorpage',
    v: '1.0',
    ret: ['SUCCESS::调用成功'],
    data: {
      bizSuccess: true,
      data: {
        autoSign: true,
        signTask: {
          status: 'SIGN',
          currentProgress: 1,
          totalProgress: 5,
          progressList: [
            {
              progress: 1,
              status: 'REACH',
              rewards: [{ amount: '7200', amountUnit: '个', type: 'YUANBAO' }],
            },
            {
              progress: 5,
              status: 'NOT_REACH',
              rewards: [{ amount: '1', amountUnit: '元', type: 'WITHDRAW_CHANCE' }],
            },
          ],
        },
        yuanbaoAccount: {
          amount: 39200,
          cashValue: '3.92',
          cashValueUnit: '元',
          hongbaoValue: '4.9',
          hongbaoValueUnit: '元',
          leftTarget: '60800',
          leftTargetUnit: '个',
          progressPercent: '39.2',
          targetValue: '10',
        },
        pops: {
          popList: [
            {
              type: 'MAJOR_HONGBAO_SEND_POP',
              materials: { amount: '7.2', threshold: '20' },
            },
          ],
        },
        ...overrides,
      },
    },
  };
}

test('taobao-hbqd-checkin manifest follows repo naming, MITM, scripting, and widget conventions', () => {
  const yamlPath = path.join(REPO_ROOT, 'modules/taobao-hbqd-checkin/taobao-hbqd-checkin.yaml');
  const jsPath = path.join(REPO_ROOT, 'modules/taobao-hbqd-checkin/taobao-hbqd-checkin.js');
  const yamlText = fs.readFileSync(yamlPath, 'utf8');
  const jsText = fs.readFileSync(jsPath, 'utf8');

  assert.match(yamlText, /^name:\s*"?淘宝红包每日签到"?$/m);
  assert.match(yamlText, /^author:\s*"?Yaniuan"?$/m);
  assert.match(yamlText, /homepage:\s*"?https:\/\/github\.com\/Yaniuan\/egern-modules"?/m);
  assert.match(
    yamlText,
    /manual:\s*"?https:\/\/github\.com\/Yaniuan\/egern-modules\/blob\/main\/modules\/taobao-hbqd-checkin\/README\.md"?/m,
  );
  assert.match(yamlText, /acs\.m\.taobao\.com/);
  assert.match(yamlText, /h5api\.m\.taobao\.com/);

  const scriptUrls = [...yamlText.matchAll(/script_url:\s*"?([^"\s]+)"?/g)].map((m) => m[1]);
  assert.equal(scriptUrls.length, 8);
  for (const url of scriptUrls) {
    assert.match(
      url,
      /^https:\/\/raw\.githubusercontent\.com\/Yaniuan\/egern-modules\/main\/modules\/taobao-hbqd-checkin\/taobao-hbqd-checkin\.js(\?v=[^\s]+)?$/,
    );
  }

  for (const key of [
    'TAOBAO_CAPTURE',
    'TAOBAO_CAPTURE_NOTIFY',
    'TAOBAO_CHECKIN_ENABLED',
    'TAOBAO_CHECKIN_NOTIFY',
    'TAOBAO_RANDOM_SCHEDULE',
    'TAOBAO_RANDOM_WINDOW',
    'TAOBAO_COOKIE',
    'TAOBAO_POLICY',
  ]) {
    assert.match(yamlText, new RegExp(`^\\s+${key}:`, 'm'));
  }
  assert.match(yamlText, /CHECKIN_CRON:\s*"\*\/5 8-10 \* \* \*"/);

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
  assert.match(yamlText, /-\s+name:\s*"淘宝红包签到状态"\s*\n\s+script_name:\s*"淘宝红包 · 登录态与签到状态"/);
  assert.doesNotMatch(jsText, /from\s+['"]node:/);
  assert.doesNotMatch(jsText, /require\s*\(/);
  assert.doesNotMatch(jsText, /\bunescape\s*\(/);
});

test('pure-JS md5Hex and buildMtopSign match Node crypto MD5 for ASCII and UTF-8 inputs', () => {
  const samples = [
    '',
    'a',
    'abc',
    'message digest',
    'abcdefghijklmnopqrstuvwxyz',
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
    '淘宝红包每日签到测试',
    'fake_token&1797698129000&12574478&{"pageType":"hbqd2025","spmb":"29993575","source":"","helpWay":""}',
  ];
  for (const s of samples) {
    const expected = crypto.createHash('md5').update(s, 'utf8').digest('hex');
    assert.equal(md5Hex(s), expected, `MD5 mismatch for ${JSON.stringify(s)}`);
  }

  const token = 'abc123token';
  const ts = 1797698129000;
  const appKey = '12574478';
  const dataStr = '{"pageType":"hbqd2025","spmb":"29993575","source":"","helpWay":""}';
  const expectedSign = crypto
    .createHash('md5')
    .update(`${token}&${ts}&${appKey}&${dataStr}`, 'utf8')
    .digest('hex');
  assert.equal(buildMtopSign(token, ts, appKey, dataStr), expectedSign);
});

test('MITM capture handles multi-header HTTP/2 Cookie, page params, Set-Cookie expiry, dedup notifications, and TAOBAO_CAPTURE=false', async () => {
  const storage = createStorage();
  const notices = [];
  const fakeCookie2 = 'fake-cookie2-val-001';
  const fakeSgcookie = 'fake-sgcookie-val-002';

  // 1) 先捕获不含完整辅助会话字段的部分 Cookie
  await captureRequest({
    env: {},
    storage,
    notify(n) {
      notices.push(n);
    },
    request: {
      url: 'https://acs.m.taobao.com/gw/mtop.taobao.irises.hbqd.major.hongbao.query/1.0/?data=%7B%7D',
      headers: {
        getAll(name) {
          if (name.toLowerCase() === 'cookie') {
            return [`cna=fake-cna`, `cookie2=${fakeCookie2}`];
          }
          return [];
        },
      },
    },
  });

  assert.deepEqual(storage.getJSON('taobao.hbqd.cookies'), {
    cna: 'fake-cna',
    cookie2: fakeCookie2,
  });
  assert.equal(storage.get('taobao.hbqd.capture_completeness'), 'partial');
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /抓取进行中/);
  assert.doesNotMatch(notices[0].body, new RegExp(fakeCookie2));

  // 2) 重复仅部分 Cookie 不重复弹窗
  await captureRequest({
    env: {},
    storage,
    notify(n) {
      notices.push(n);
    },
    request: {
      url: 'https://acs.m.taobao.com/gw/mtop.taobao.irises.hbqd.pop.recordshow/1.0/',
      headers: { Cookie: `cookie2=${fakeCookie2}; t=fake-t` },
    },
  });
  assert.equal(notices.length, 1);

  // 3) 捕获 majorpage 中的 sgcookie 与 pageType/spmb 后升级为 complete
  const dataQuery = encodeURIComponent(JSON.stringify({ pageType: 'hbqd2026', spmb: '88881234', source: '' }));
  await captureRequest({
    env: {},
    storage,
    notify(n) {
      notices.push(n);
    },
    request: {
      url: `https://acs.m.taobao.com/gw/mtop.taobao.irises.hbqd.majorpage/1.0/?type=originaljson&data=${dataQuery}`,
      headers: { Cookie: `sgcookie=${fakeSgcookie}; unb=123456` },
    },
  });
  assert.equal(storage.getJSON('taobao.hbqd.cookies').sgcookie, fakeSgcookie);
  assert.equal(storage.getJSON('taobao.hbqd.page_params').pageType, 'hbqd2026');
  assert.equal(storage.getJSON('taobao.hbqd.page_params').spmb, '88881234');
  assert.equal(storage.get('taobao.hbqd.capture_completeness'), 'complete');
  assert.equal(notices.length, 2);
  assert.match(notices[1].title, /抓取完成/);
  assert.doesNotMatch(notices[1].body, new RegExp(fakeSgcookie));

  // 4) Set-Cookie 合并（含逗号日期 Expires）与 Max-Age=0 移除
  await captureResponseCookie({
    env: {},
    storage,
    notify() {},
    response: {
      headers: {
        'set-cookie': '_m_h5_tk=tok123_9999; Expires=Wed, 21 Oct 2099 07:28:00 GMT; Path=/, cna=deleted; Max-Age=0; Path=/',
      },
    },
  });
  const merged = storage.getJSON('taobao.hbqd.cookies');
  assert.equal(merged._m_h5_tk, 'tok123_9999');
  assert.equal(merged.cna, undefined);

  // 5) TAOBAO_CAPTURE=false 不更新已保存凭据
  await captureRequest({
    env: { TAOBAO_CAPTURE: 'false' },
    storage,
    notify() {},
    request: {
      url: 'https://acs.m.taobao.com/gw/mtop.taobao.irises.hbqd.majorpage/1.0/',
      headers: { Cookie: 'cookie2=should-not-overwrite' },
    },
  });
  assert.equal(storage.getJSON('taobao.hbqd.cookies').cookie2, fakeCookie2);
});

test('checkin performs 2-step _m_h5_tk refresh, persists token and stats, and ensures same-day idempotency', async () => {
  const nowMs = Date.parse('2026-12-20T08:00:00+08:00');
  const storage = createStorage({
    'taobao.hbqd.cookies': {
      cookie2: 'fake-cookie2-live',
      sgcookie: 'fake-sgcookie-live',
      unb: '10001',
    },
  });

  const calls = [];
  const notices = [];
  let tokenIssued = false;

  const ctx = {
    env: { TAOBAO_POLICY: 'Direct' },
    storage,
    notify(n) {
      notices.push(n);
    },
    http: {
      async get(url, options) {
        calls.push({ url, options });
        const parsed = new URL(url);
        const sign = parsed.searchParams.get('sign');
        const t = parsed.searchParams.get('t');
        const appKey = parsed.searchParams.get('appKey');
        const data = parsed.searchParams.get('data');

        if (!tokenIssued) {
          assert.equal(sign, buildMtopSign('', t, appKey, data));
          tokenIssued = true;
          return makeEgernHttpResponse(
            200,
            { ret: ['FAIL_SYS_TOKEN_EMPTY::令牌为空'], data: {} },
            {
              'set-cookie': [
                '_m_h5_tk=freshToken123_1797700000000; Path=/',
                '_m_h5_tk_enc=freshEnc456; Path=/',
              ],
            },
          );
        }

        assert.equal(sign, buildMtopSign('freshToken123', t, appKey, data));
        assert.equal(options.policy, 'Direct');
        assert.match(options.headers.Cookie, /_m_h5_tk=freshToken123_1797700000000/);
        return makeEgernHttpResponse(200, makeSuccessMajorpagePayload());
      },
    },
  };

  const first = await checkin(ctx, { manual: false, nowMs });
  assert.equal(calls.length, 2);
  assert.equal(first.ok, true);
  assert.equal(first.status, 'success');
  assert.equal(first.alreadySignedIn, false);
  assert.equal(first.amount, 39200);
  assert.equal(first.cashValue, '3.92');
  assert.equal(first.hongbaoValue, '4.9');
  assert.match(first.message, /今日签到成功/);
  assert.match(first.message, /第 1\/5 天/);
  assert.match(first.message, /\+7200元宝/);
  assert.match(first.message, /39200 元宝/);
  assert.equal(storage.getJSON('taobao.hbqd.cookies')._m_h5_tk, 'freshToken123_1797700000000');
  assert.equal(storage.getJSON('taobao.hbqd.cookies')._m_h5_tk_enc, 'freshEnc456');
  assert.equal(storage.getJSON('taobao.hbqd.last_stats').amount, 39200);
  assert.equal(notices.length, 1);

  // 同日二次执行应标记为 already
  const second = await checkin(ctx, { manual: false, nowMs: nowMs + 60_000 });
  assert.equal(second.ok, true);
  assert.equal(second.status, 'already');
  assert.equal(second.alreadySignedIn, true);
  assert.match(second.message, /今日已签到/);
  assert.equal(calls.length, 3);
});

test('checkin respects TAOBAO_CHECKIN_ENABLED, TAOBAO_COOKIE fallback, session expiry, and risk control', async () => {
  const nowMs = Date.parse('2026-12-20T08:00:00+08:00');
  const storage = createStorage();

  // 1) 关闭自动签到时 schedule 模式跳过
  const skipped = await checkin({ env: { TAOBAO_CHECKIN_ENABLED: 'false' }, storage }, { manual: false, nowMs });
  assert.deepEqual(skipped, { skipped: true, reason: 'disabled' });

  // 2) 缺少登录态
  const missing = await checkin({ env: {}, storage, notify() {} }, { manual: true, nowMs });
  assert.equal(missing.ok, false);
  assert.equal(missing.status, 'missing_auth');

  // 3) TAOBAO_COOKIE 兜底覆盖 + SESSION_EXPIRED
  const expired = await checkin(
    {
      env: { TAOBAO_COOKIE: 'cookie2=env-c2; sgcookie=env-sg; _m_h5_tk=tok_1' },
      storage,
      notify() {},
      http: {
        async get(_url, options) {
          assert.match(options.headers.Cookie, /cookie2=env-c2/);
          return makeEgernHttpResponse(200, { ret: ['FAIL_SYS_SESSION_EXPIRED::Session过期'], data: {} });
        },
      },
    },
    { manual: true, nowMs },
  );
  assert.equal(expired.ok, false);
  assert.equal(expired.status, 'auth_expired');

  // 4) 风控拦截
  const risk = await checkin(
    {
      env: { TAOBAO_COOKIE: 'cookie2=env-c2; unb=10002; _m_h5_tk=tok_2' },
      storage,
      notify() {},
      http: {
        async get() {
          return makeEgernHttpResponse(200, { ret: ['RGV587_ERROR::SM::哎哟喂,被挤爆啦'], data: {} });
        },
      },
    },
    { manual: true, nowMs },
  );
  assert.equal(risk.ok, false);
  assert.equal(risk.status, 'risk_control');
});

test('virtual HTTP pages and buildStatusWidget render cleanly without leaking cookies', async () => {
  const nowMs = Date.parse('2026-12-20T09:00:00+08:00');
  const secretCookie2 = 'super-secret-cookie2-value';
  const storage = createStorage({
    'taobao.hbqd.cookies': {
      cookie2: secretCookie2,
      sgcookie: 'super-secret-sgcookie-value',
      _m_h5_tk: 'super-secret-h5tk_123',
    },
    'taobao.hbqd.last_result': {
      at: new Date(nowMs).toISOString(),
      date: '2026-12-20',
      ok: true,
      status: 'success',
      message: '今日签到成功（第 1/5 天，+7200元宝） · 39200 元宝 · 3.92元现金 / 4.9元红包',
    },
    'taobao.hbqd.last_stats': {
      currentProgress: 1,
      totalProgress: 5,
      amount: 39200,
      cashValue: '3.92',
      cashValueUnit: '元',
      hongbaoValue: '4.9',
      hongbaoValueUnit: '元',
    },
  });

  // HTML 状态页
  let htmlResp;
  await taobaoMain({
    env: { MODE: 'http-status' },
    storage,
    request: { url: 'https://h5api.m.taobao.com/__egern/status', headers: {} },
    respond(r) {
      htmlResp = r;
    },
  });
  assert.equal(htmlResp.status, 200);
  assert.match(htmlResp.headers['Content-Type'], /text\/html/);
  assert.match(htmlResp.body, /淘宝红包每日签到/);
  assert.match(htmlResp.body, /39200 元宝/);
  assert.doesNotMatch(htmlResp.body, new RegExp(secretCookie2));

  // JSON 状态页
  let jsonResp;
  await taobaoMain({
    env: { MODE: 'http-status' },
    storage,
    request: { url: 'https://h5api.m.taobao.com/__egern/status?format=json', headers: {} },
    respond(r) {
      jsonResp = r;
    },
  });
  const parsed = JSON.parse(jsonResp.body);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.isComplete, true);
  assert.equal(parsed.amount, 39200);
  assert.doesNotMatch(jsonResp.body, new RegExp(secretCookie2));

  // 所有尺寸小组件
  for (const family of [
    'accessoryInline',
    'accessoryCircular',
    'accessoryRectangular',
    'systemSmall',
    'systemMedium',
    'systemLarge',
  ]) {
    const widget = await buildStatusWidget({ widgetFamily: family, storage, env: {} }, nowMs);
    assert.equal(widget.type, 'widget');
    assert.ok(Array.isArray(widget.children) && widget.children.length > 0);
    const serialized = JSON.stringify(widget);
    assert.doesNotMatch(serialized, new RegExp(secretCookie2));
    assert.match(serialized, /今日已签/);
  }
});

test('runScheduledCheckin applies random daily window, jitter, fast-skip, and disable override', async () => {
  const storage = createStorage({
    'taobao.hbqd.cookies': {
      cookie2: 'fake-c2',
      sgcookie: 'fake-sg',
      _m_h5_tk: 'fake-tok_1',
    },
  });
  let httpCalls = 0;
  const sleeps = [];
  const ctx = {
    env: {},
    storage,
    notify() {},
    http: {
      async get() {
        httpCalls += 1;
        return makeEgernHttpResponse(200, makeSuccessMajorpagePayload());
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
  assert.equal(httpCalls, 1);
  assert.deepEqual(sleeps, [6000]);

  const repeat = await runScheduledCheckin(ctx, {
    nowMs: Date.parse('2026-12-20T09:35:00+08:00'),
    randomFn,
    sleepFn,
  });
  assert.equal(repeat.skipped, true);
  assert.equal(repeat.reason, 'already_checked_in');
  assert.equal(httpCalls, 1);

  const storage2 = createStorage({
    'taobao.hbqd.cookies': {
      cookie2: 'fake-c2',
      sgcookie: 'fake-sg',
      _m_h5_tk: 'fake-tok_1',
    },
  });
  const customEarly = await runScheduledCheckin(
    { ...ctx, env: { TAOBAO_RANDOM_WINDOW: '09-12' }, storage: storage2 },
    { nowMs: Date.parse('2026-12-20T08:50:00+08:00'), randomFn: () => 0.5, sleepFn },
  );
  assert.equal(customEarly.skipped, true);
  assert.equal(customEarly.targetTime, '10:30');

  const bypass = await runScheduledCheckin(
    { ...ctx, env: { TAOBAO_RANDOM_SCHEDULE: 'false' }, storage: storage2 },
    { nowMs: Date.parse('2026-12-20T08:50:00+08:00'), randomFn: () => 0.5, sleepFn },
  );
  assert.equal(bypass.ok, true);
  assert.equal(httpCalls, 2);
});

test('buildStatusWidget adapts refreshAfter (stops refreshing after daily checkin)', async () => {
  const checkedStorage = createStorage({
    'taobao.hbqd.last_result': { at: '2026-12-20T01:30:00.000Z', date: '2026-12-20', ok: true, status: 'success', message: 'ok' },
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
