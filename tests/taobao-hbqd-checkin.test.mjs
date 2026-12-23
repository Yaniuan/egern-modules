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
  inspectDailyCacheValidity,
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
  assert.match(yamlText, /guide-acs\.m\.taobao\.com/);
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
    'TAOBAO_COIN_ENABLED',
    'TAOBAO_COIN_TASKS_ENABLED',
    'TAOBAO_CHECKIN_NOTIFY',
    'TAOBAO_RANDOM_SCHEDULE',
    'TAOBAO_RANDOM_WINDOW',
    'TAOBAO_COOKIE',
    'TAOBAO_POLICY',
    'TAOBAO_SYNC_CODE',
    'TAOBAO_SYNC_URL',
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
    env: { TAOBAO_POLICY: 'Direct', TAOBAO_COIN_ENABLED: 'false' },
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
    env: { TAOBAO_COIN_ENABLED: 'false' },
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
    { ...ctx, env: { TAOBAO_RANDOM_SCHEDULE: 'false', TAOBAO_COIN_ENABLED: 'false' }, storage: storage2 },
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
  const secretCookie2 = 'secret-tb-cache-cookie2';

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
    message: '今日签到成功（第 2/5 天） · 40000 元宝',
  };
  const validStorage = createStorage({
    'taobao.hbqd.cookies': {
      cookie2: secretCookie2,
      sgcookie: 'sg-cache',
      _m_h5_tk: 'h5tk_123',
    },
    'taobao.hbqd.last_success': validRecord,
    'taobao.hbqd.last_result': validRecord,
    'taobao.hbqd.last_stats': { currentProgress: 2, totalProgress: 5, amount: 40000 },
  });
  let validCalls = 0;
  const validRes = await taobaoMain({
    env: { MODE: 'http-checkin' },
    storage: validStorage,
    request: { url: 'https://h5api.m.taobao.com/__egern/checkin', headers: { Accept: 'text/html' } },
    respond: (p) => p,
    http: { async get() { validCalls += 1; throw new Error('should not fetch'); } },
  });
  assert.equal(validCalls, 0);
  assert.match(validRes.body, /已复用缓存/);
  assert.match(validRes.body, /有效（今日已签）/);
  assert.match(validRes.body, /数据日期/);
  assert.match(validRes.body, /<span class="k">数据日期<\/span><span class="v">\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}<\/span>/);
  assert.doesNotMatch(validRes.body, new RegExp(secretCookie2));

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
    message: '昨日签到成功（第 1/5 天） · 39200 元宝',
  };
  const oldStats = { currentProgress: 1, totalProgress: 5, amount: 39200 };
  const expiredStorage = createStorage({
    'taobao.hbqd.cookies': {
      cookie2: secretCookie2,
      sgcookie: 'sg-cache',
      _m_h5_tk: 'h5tk_123',
    },
    'taobao.hbqd.last_success': oldSuccess,
    'taobao.hbqd.last_result': oldSuccess,
    'taobao.hbqd.last_stats': oldStats,
  });
  assert.equal(inspectDailyCacheValidity(oldSuccess, oldSuccess, nowMs).isExpired, true);

  const expiredHtml = await taobaoMain({
    env: { MODE: 'http-status' },
    storage: expiredStorage,
    request: { url: 'https://h5api.m.taobao.com/__egern/status', headers: {} },
    respond: (p) => p,
  });
  assert.match(expiredHtml.body, /跨日待签/);
  assert.match(expiredHtml.body, /昨日数据/);
  assert.match(expiredHtml.body, /昨日签到成功（第 1\/5 天）/);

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
    assert.doesNotMatch(s, new RegExp(secretCookie2));
  }

  // 3) 重新抓取失败：保留上次成功数据及统计，并明确标示仍已过期
  const failHtml = await taobaoMain({
    env: { MODE: 'http-checkin' },
    storage: expiredStorage,
    request: { url: 'https://h5api.m.taobao.com/__egern/checkin', headers: { Accept: 'text/html' } },
    notify() {},
    respond: (p) => p,
    http: { async get() { return makeEgernHttpResponse(500, { ret: ['FAIL_SYS_SERVICE_ERROR::服务异常'] }); } },
  });
  assert.match(failHtml.body, /重新抓取失败/);
  assert.match(failHtml.body, /数据仍已过期/);
  assert.match(failHtml.body, /昨日签到成功（第 1\/5 天）/);
  assert.deepEqual(expiredStorage.getJSON('taobao.hbqd.last_success'), oldSuccess);
  assert.deepEqual(expiredStorage.getJSON('taobao.hbqd.last_stats'), oldStats);
  assert.equal(expiredStorage.getJSON('taobao.hbqd.last_result').ok, false);

  const failWidget = await buildStatusWidget({ env: {}, widgetFamily: 'systemMedium', storage: expiredStorage }, nowMs);
  assertNoFlex(failWidget);
  assert.match(JSON.stringify(failWidget), /已过期·失败/);
  assert.match(JSON.stringify(failWidget), /上次 /);

  // 4) 重新抓取成功：更新缓存、数据和时间，小组件与网页一致
  const okHtml = await taobaoMain({
    env: { MODE: 'http-checkin' },
    storage: expiredStorage,
    request: { url: 'https://h5api.m.taobao.com/__egern/checkin', headers: { Accept: 'text/html' } },
    notify() {},
    respond: (p) => p,
    http: { async get() { return makeEgernHttpResponse(200, makeSuccessMajorpagePayload()); } },
  });
  assert.match(okHtml.body, /今日签到成功/);
  assert.match(okHtml.body, /有效（今日已签）/);
  assert.equal(expiredStorage.getJSON('taobao.hbqd.last_success').ok, true);
  assert.equal(expiredStorage.getJSON('taobao.hbqd.last_success').date, todayDate);
  const refreshedWidget = await buildStatusWidget({ env: {}, widgetFamily: 'systemMedium', storage: expiredStorage }, nowMs);
  assert.match(JSON.stringify(refreshedWidget), /今日已签/);
});

test('regression: null numeric mapping, strict ret/error parsing, getSetCookie & stale-token guard, and JSONP response', async () => {
  const nowMs = Date.parse('2026-12-20T09:15:00+08:00');
  const baseCookies = { cookie2: 'c2-reg', sgcookie: 'sg-reg', _m_h5_tk: 'staleTok_1' };

  // 1) null/空数值字段不误映射为 0，且不会发生 null===null 奖励误匹配
  const nullStorage = createStorage({ 'taobao.hbqd.cookies': { ...baseCookies } });
  const nullRes = await checkin({
    env: {},
    storage: nullStorage,
    notify() {},
    http: {
      async get() {
        return makeEgernHttpResponse(200, makeSuccessMajorpagePayload({
          signTask: {
            status: 'SIGN',
            currentProgress: null,
            totalProgress: '',
            progressList: [
              {
                progress: null,
                status: 'NOT_REACH',
                rewards: [{ amount: '9999', amountUnit: '个', type: 'YUANBAO' }],
              },
            ],
          },
          yuanbaoAccount: { amount: '' },
        }));
      },
    },
  }, { manual: true, nowMs });
  assert.equal(nullRes.ok, true);
  assert.equal(nullRes.currentProgress, null);
  assert.equal(nullRes.totalProgress, null);
  assert.equal(nullRes.amount, null);
  assert.equal(nullRes.rewardText, '');
  assert.doesNotMatch(nullRes.message, /第 0\/0 天/);
  assert.doesNotMatch(nullRes.message, /0 元宝/);
  assert.doesNotMatch(nullRes.message, /9999/);

  // 2) ret 为 SUCCESS 但 bizSuccess=false 时必须透出真实业务错误而非 SUCCESS::调用成功
  const bizFailStorage = createStorage({ 'taobao.hbqd.cookies': { ...baseCookies } });
  const bizFail = await checkin({
    env: {},
    storage: bizFailStorage,
    notify() {},
    http: {
      async get() {
        return makeEgernHttpResponse(200, {
          ret: ['SUCCESS::调用成功'],
          data: { bizSuccess: false, errorMsg: '活动太火爆' },
        });
      },
    },
  }, { manual: true, nowMs });
  assert.equal(bizFail.ok, false);
  assert.match(bizFail.message, /活动太火爆/);
  assert.doesNotMatch(bizFail.message, /SUCCESS::调用成功/);

  // 2b) 非 SUCCESS 前缀但包含 "success" 字样的 ret 不得误判为成功
  const fakeSuccess = await checkin({
    env: {},
    storage: bizFailStorage,
    notify() {},
    http: {
      async get() {
        return makeEgernHttpResponse(200, {
          ret: ['FAIL_BIZ::not success'],
          data: { bizSuccess: true, data: { signTask: { status: 'SIGN' } } },
        });
      },
    },
  }, { manual: true, nowMs });
  assert.equal(fakeSuccess.ok, false);
  assert.match(fakeSuccess.message, /FAIL_BIZ::not success/);

  // 3) 过期 _m_h5_tk 且服务端未下发新 Set-Cookie 时不浪费重复重试
  let staleCalls = 0;
  const staleRes = await checkin({
    env: {},
    storage: createStorage({ 'taobao.hbqd.cookies': { ...baseCookies } }),
    notify() {},
    http: {
      async get() {
        staleCalls += 1;
        return makeEgernHttpResponse(200, { ret: ['FAIL_SYS_TOKEN_EXOIRED::令牌过期'], data: {} });
      },
    },
  }, { manual: true, nowMs });
  assert.equal(staleCalls, 1);
  assert.equal(staleRes.ok, false);

  // 4) Fetch 标准 Headers.getSetCookie() 刷新令牌 + JSONP 响应兜底解析
  let fetchCalls = 0;
  const jsonpStorage = createStorage({ 'taobao.hbqd.cookies': { cookie2: 'c2-j', sgcookie: 'sg-j' } });
  const jsonpRes = await checkin({
    env: { TAOBAO_COIN_ENABLED: 'false' },
    storage: jsonpStorage,
    notify() {},
    http: {
      async get(url) {
        fetchCalls += 1;
        if (fetchCalls === 1) {
          return {
            status: 200,
            headers: {
              getSetCookie() {
                return ['_m_h5_tk=fetchTok999_1797700000000; Path=/'];
              },
              get() {
                return null;
              },
            },
            async text() {
              return JSON.stringify({ ret: ['FAIL_SYS_TOKEN_EMPTY::令牌为空'], data: {} });
            },
          };
        }
        assert.equal(new URL(url).searchParams.get('sign'), buildMtopSign('fetchTok999', new URL(url).searchParams.get('t'), new URL(url).searchParams.get('appKey'), new URL(url).searchParams.get('data')));
        return makeEgernHttpResponse(200, `mtopjsonp1(${JSON.stringify(makeSuccessMajorpagePayload())});`);
      },
    },
  }, { manual: true, nowMs });
  assert.equal(fetchCalls, 2);
  assert.equal(jsonpRes.ok, true);
  assert.equal(jsonpRes.amount, 39200);
  assert.equal(jsonpStorage.getJSON('taobao.hbqd.cookies')._m_h5_tk, 'fetchTok999_1797700000000');
});

test('local ctx.storage cache reuse, corrupted/expired recovery, failure retention, and cross-device isolation boundary', async () => {
  const nowMs = Date.now();
  const fmtUtc8 = (ms) => {
    const d = new Date(ms + 8 * 3600 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  };
  const todayDate = fmtUtc8(nowMs).slice(0, 10);
  const secretCookie2 = 'dual-secret-cookie2';
  const secretSg = 'dual-secret-sg';
  const secretH5 = 'dual-secret-h5tk_1';

  // 1) 损坏缓存（非法日期/时间字段 + 损坏 JSON 字符串）均视为无效/缺失并触发重新抓取
  const badObj = { ok: true, date: 'invalid-date', at: 'not-a-date', message: 'corrupted' };
  const badValidity = inspectDailyCacheValidity(badObj, badObj, nowMs);
  assert.equal(badValidity.isValid, false);
  assert.equal(badValidity.isExpired, false);
  assert.equal(badValidity.isMissing, true);
  assert.equal(badValidity.lastSuccess, null);

  const corruptStorage = createStorage({
    'taobao.hbqd.cookies': { cookie2: secretCookie2, sgcookie: secretSg, _m_h5_tk: secretH5 },
    'taobao.hbqd.last_success': '{broken-json',
    'taobao.hbqd.last_result': badObj,
  });
  let recoverCalls = 0;
  const recoverResp = await taobaoMain({
    env: { MODE: 'http-checkin', TAOBAO_COIN_ENABLED: 'false' },
    storage: corruptStorage,
    request: { url: 'https://h5api.m.taobao.com/__egern/checkin', headers: { Accept: 'text/html' } },
    notify() {},
    respond: (p) => p,
    http: {
      async get() {
        recoverCalls += 1;
        return makeEgernHttpResponse(200, makeSuccessMajorpagePayload());
      },
    },
  });
  assert.equal(recoverCalls, 1);
  assert.match(recoverResp.body, /今日签到成功/);
  assert.equal(corruptStorage.getJSON('taobao.hbqd.last_success').ok, true);
  assert.equal(corruptStorage.getJSON('taobao.hbqd.last_success').date, todayDate);

  // 2) 单设备本地 ctx.storage 复用（同一设备的网页/小组件/定时任务共享本机缓存，零请求且不含凭据）
  const localDeviceStorage = createStorage({
    'taobao.hbqd.cookies': { cookie2: secretCookie2, sgcookie: secretSg, _m_h5_tk: secretH5 },
  });
  let fetchCalls = 0;
  await taobaoMain({
    env: { MODE: 'http-checkin', TAOBAO_COIN_ENABLED: 'false' },
    storage: localDeviceStorage,
    request: { url: 'https://h5api.m.taobao.com/__egern/checkin', headers: { Accept: 'text/html' } },
    notify() {},
    respond: (p) => p,
    http: { async get() { fetchCalls += 1; return makeEgernHttpResponse(200, makeSuccessMajorpagePayload()); } },
  });
  assert.equal(fetchCalls, 1);

  for (const key of ['taobao.hbqd.last_success', 'taobao.hbqd.last_result', 'taobao.hbqd.last_stats']) {
    const serialized = JSON.stringify(localDeviceStorage.getJSON(key));
    assert.doesNotMatch(serialized, new RegExp(secretCookie2));
    assert.doesNotMatch(serialized, new RegExp(secretSg));
    assert.doesNotMatch(serialized, new RegExp(secretH5));
  }

  let reuseViolations = 0;
  const noFetchHttp = { async get() { reuseViolations += 1; throw new Error('should reuse local valid cache'); } };
  const statusLocal = await taobaoMain({
    env: { MODE: 'http-status' },
    storage: localDeviceStorage,
    request: { url: 'https://h5api.m.taobao.com/__egern/status?format=json', headers: {} },
    respond: (p) => p,
    http: noFetchHttp,
  });
  assert.equal(JSON.parse(statusLocal.body).checkedInToday, true);
  assert.equal(JSON.parse(statusLocal.body).amount, 39200);

  const widgetLocal = await buildStatusWidget({ env: {}, widgetFamily: 'systemMedium', storage: localDeviceStorage }, nowMs);
  assert.match(JSON.stringify(widgetLocal), /今日已签/);

  const checkinLocal = await taobaoMain({
    env: { MODE: 'http-checkin' },
    storage: localDeviceStorage,
    request: { url: 'https://h5api.m.taobao.com/__egern/checkin?format=json', headers: {} },
    respond: (p) => p,
    http: noFetchHttp,
  });
  assert.equal(JSON.parse(checkinLocal.body).result.reusedCache, true);

  const schedLocal = await runScheduledCheckin({
    env: { TAOBAO_RANDOM_SCHEDULE: 'false' },
    storage: localDeviceStorage,
    http: noFetchHttp,
  }, { nowMs });
  assert.equal(schedLocal.skipped, true);
  assert.equal(schedLocal.reason, 'already_checked_in');
  assert.equal(reuseViolations, 0);

  // 3) 缓存过期后刷新失败：保留上次成功结果与统计，不覆盖 last_success / last_stats
  const savedSuccess = localDeviceStorage.getJSON('taobao.hbqd.last_success');
  const savedStats = localDeviceStorage.getJSON('taobao.hbqd.last_stats');
  const nextDayMs = nowMs + 24 * 3600 * 1000;
  await runScheduledCheckin({
    env: { TAOBAO_RANDOM_SCHEDULE: 'false' },
    storage: localDeviceStorage,
    notify() {},
    http: { async get() { return makeEgernHttpResponse(503, { ret: ['FAIL_SYS_SERVICE_ERROR::服务忙'] }); } },
  }, { nowMs: nextDayMs });
  assert.deepEqual(localDeviceStorage.getJSON('taobao.hbqd.last_success'), savedSuccess);
  assert.deepEqual(localDeviceStorage.getJSON('taobao.hbqd.last_stats'), savedStats);
  assert.equal(localDeviceStorage.getJSON('taobao.hbqd.last_result').ok, false);

  // 4) 跨设备边界：手机与电脑各自使用独立本地 ctx.storage，当前未接入跨设备同步存储，电脑端无法读到手机缓存
  const desktopStorage = createStorage({
    'taobao.hbqd.cookies': { cookie2: secretCookie2, sgcookie: secretSg, _m_h5_tk: secretH5 },
  });
  const desktopStatus = await taobaoMain({
    env: { MODE: 'http-status' },
    storage: desktopStorage,
    request: { url: 'https://h5api.m.taobao.com/__egern/status?format=json', headers: {} },
    respond: (p) => p,
  });
  assert.equal(JSON.parse(desktopStatus.body).validityStatus, 'missing');

  let desktopCalls = 0;
  await runScheduledCheckin({
    env: { TAOBAO_RANDOM_SCHEDULE: 'false', TAOBAO_COIN_ENABLED: 'false' },
    storage: desktopStorage,
    notify() {},
    http: { async get() { desktopCalls += 1; return makeEgernHttpResponse(200, makeSuccessMajorpagePayload()); } },
  }, { nowMs });
  assert.equal(desktopCalls, 1, 'without a real cross-device sync backend, desktop cannot reuse phone local ctx.storage');
});

test('cross-device Davflare auth-code sync: phone uploads full module data, isolated desktop reuses & refreshes, unauthorized/empty stays local, and failure preserves snapshots', async () => {
  const nowMs = Date.parse('2026-12-20T09:30:00+08:00');
  const secretCookie2 = 'phone-secret-cookie2-xyz';
  const secretSg = 'phone-secret-sg-xyz';
  const secretH5 = 'phone-secret-h5tk-xyz_1';
  const syncCode = 'egc_test_auth_code_987654321';
  const syncBaseUrl = 'https://davflare.anixuan.org';
  const syncEnv = {
    TAOBAO_SYNC_URL: `${syncBaseUrl}/`,
    TAOBAO_SYNC_CODE: syncCode,
    TAOBAO_RANDOM_SCHEDULE: 'false',
    TAOBAO_COIN_ENABLED: 'false',
  };

  // 模拟 Davflare /api/egern/sync 服务端存储（手机与电脑不共享 ctx.storage）
  const remoteRecords = new Map();
  let uploadCount = 0;
  let downloadCount = 0;
  let taobaoCalls = 0;
  let failTaobao = false;
  let rejectCode = false;
  const uploadedRecords = [];

  const mockHttp = {
    async get(url, options) {
      const parsed = new URL(url);
      if (parsed.origin === syncBaseUrl && parsed.pathname === '/api/egern/sync') {
        downloadCount += 1;
        assert.equal(parsed.searchParams.get('module'), 'taobao-hbqd-checkin');
        const presented = options?.headers?.['X-Egern-Code'] || '';
        assert.equal(options?.headers?.Authorization, `Bearer ${presented}`);
        if (rejectCode || presented !== syncCode) {
          return makeEgernHttpResponse(401, { ok: false, error: 'invalid_code' });
        }
        const mod = parsed.searchParams.get('module');
        if (!remoteRecords.has(mod)) {
          return makeEgernHttpResponse(404, { ok: false, error: 'not_found' });
        }
        return makeEgernHttpResponse(200, remoteRecords.get(mod));
      }
      if (parsed.hostname === 'h5api.m.taobao.com') {
        taobaoCalls += 1;
        if (failTaobao) {
          return makeEgernHttpResponse(503, { ret: ['FAIL_SYS_SERVICE_ERROR::服务忙'] });
        }
        return makeEgernHttpResponse(200, makeSuccessMajorpagePayload());
      }
      throw new Error(`Unexpected GET ${url}`);
    },
    async post(url, options) {
      const parsed = new URL(url);
      if (parsed.origin === syncBaseUrl && parsed.pathname === '/api/egern/sync') {
        uploadCount += 1;
        assert.equal(parsed.searchParams.get('module'), 'taobao-hbqd-checkin');
        const presented = options?.headers?.['X-Egern-Code'] || '';
        assert.equal(options?.headers?.Authorization, `Bearer ${presented}`);
        if (rejectCode || presented !== syncCode) {
          return makeEgernHttpResponse(401, { ok: false, error: 'invalid_code' });
        }
        const rawBody = String(options?.body || '');
        const bodyObj = JSON.parse(rawBody);
        uploadedRecords.push({ url, rawBody, bodyObj });
        remoteRecords.set('taobao-hbqd-checkin', JSON.stringify({
          ok: true,
          module: 'taobao-hbqd-checkin',
          updatedAt: new Date(nowMs).toISOString(),
          meta: bodyObj.meta,
          data: bodyObj.data,
        }));
        return makeEgernHttpResponse(200, { ok: true, module: 'taobao-hbqd-checkin' });
      }
      throw new Error(`Unexpected POST ${url}`);
    },
  };

  // 1) 手机端捕获完整登录态与页面参数后签到并上传完整数据（不含授权码本身）
  const phoneStorage = createStorage();
  await captureRequest({
    env: syncEnv,
    storage: phoneStorage,
    http: mockHttp,
    notify() {},
    request: {
      url: `https://acs.m.taobao.com/gw/mtop.taobao.irises.hbqd.majorpage/1.0/?data=${encodeURIComponent(JSON.stringify({ pageType: 'hbqd2026', spmb: '99990001' }))}`,
      headers: { Cookie: `cookie2=${secretCookie2}; sgcookie=${secretSg}; _m_h5_tk=${secretH5}` },
    },
  });
  assert.equal(uploadCount, 1);

  const phoneRes = await checkin(
    { env: syncEnv, storage: phoneStorage, notify() {}, http: mockHttp },
    { manual: true, nowMs },
  );
  assert.equal(phoneRes.ok, true);
  assert.equal(taobaoCalls, 1);
  assert.equal(uploadCount, 2);

  const lastUploaded = uploadedRecords[uploadedRecords.length - 1];
  assert.doesNotMatch(lastUploaded.rawBody, new RegExp(syncCode));
  assert.equal(lastUploaded.bodyObj.meta.checkedIn, true);
  assert.equal(lastUploaded.bodyObj.meta.hasAuth, true);
  assert.equal(lastUploaded.bodyObj.meta.cookieCount, 3);
  assert.equal(lastUploaded.bodyObj.data.version, 1);
  assert.equal(lastUploaded.bodyObj.data.lastSuccess.ok, true);
  assert.equal(lastUploaded.bodyObj.data.lastStats.amount, 39200);
  assert.equal(lastUploaded.bodyObj.data.cookies.cookie2, secretCookie2);
  assert.equal(lastUploaded.bodyObj.data.pageParams.pageType, 'hbqd2026');

  // 2) 电脑端使用完全空白、无淘宝 Cookie 的独立 ctx.storage，通过各入口读取 Davflare 并跳过淘宝请求
  const desktopWidgetStorage = createStorage();
  const desktopWidget = await buildStatusWidget(
    { env: syncEnv, widgetFamily: 'systemMedium', storage: desktopWidgetStorage, http: mockHttp },
    nowMs,
  );
  assert.equal(taobaoCalls, 1);
  assert.equal(downloadCount, 1);
  const desktopWidgetJson = JSON.stringify(desktopWidget);
  assert.match(desktopWidgetJson, /今日已签/);
  assert.match(desktopWidgetJson, /39200 元宝/);
  assert.doesNotMatch(desktopWidgetJson, new RegExp(secretCookie2));
  assert.doesNotMatch(desktopWidgetJson, new RegExp(syncCode));
  assert.equal(desktopWidgetStorage.getJSON('taobao.hbqd.last_success').ok, true);
  assert.equal(desktopWidgetStorage.getJSON('taobao.hbqd.last_stats').amount, 39200);
  assert.equal(desktopWidgetStorage.getJSON('taobao.hbqd.cookies').cookie2, secretCookie2);
  assert.equal(desktopWidgetStorage.getJSON('taobao.hbqd.page_params').pageType, 'hbqd2026');

  // 2b) 电脑端空 storage 调用 http-status（不泄露 Cookie 或授权码）
  const desktopStatusStorage = createStorage();
  const savedDateNowForStatus = Date.now;
  let desktopStatusResp;
  try {
    Date.now = () => nowMs;
    desktopStatusResp = await taobaoMain({
      env: { ...syncEnv, MODE: 'http-status' },
      storage: desktopStatusStorage,
      request: { url: 'https://h5api.m.taobao.com/__egern/status?format=json', headers: {} },
      respond: (p) => p,
      http: mockHttp,
    });
  } finally {
    Date.now = savedDateNowForStatus;
  }
  assert.doesNotMatch(desktopStatusResp.body, new RegExp(secretCookie2));
  assert.doesNotMatch(desktopStatusResp.body, new RegExp(syncCode));
  const desktopStatus = JSON.parse(desktopStatusResp.body);
  assert.equal(desktopStatus.checkedInToday, true);
  assert.equal(desktopStatus.amount, 39200);
  assert.equal(desktopStatus.syncConfigured, true);
  assert.equal(desktopStatus.syncStatus, 'synced');
  assert.equal(taobaoCalls, 1);

  // 2c) 电脑端空 storage 调用 http-checkin（复用远端缓存，0 次淘宝请求）
  const desktopCheckinStorage = createStorage();
  const savedDateNow = Date.now;
  let desktopCheckinResp;
  try {
    Date.now = () => nowMs;
    desktopCheckinResp = await taobaoMain({
      env: { ...syncEnv, MODE: 'http-checkin' },
      storage: desktopCheckinStorage,
      request: { url: 'https://h5api.m.taobao.com/__egern/checkin?format=json', headers: {} },
      respond: (p) => p,
      http: mockHttp,
    });
  } finally {
    Date.now = savedDateNow;
  }
  const desktopCheckinBody = JSON.parse(desktopCheckinResp.body);
  assert.equal(desktopCheckinBody.result.reusedCache, true);
  assert.equal(desktopCheckinBody.result.cached, true);
  assert.equal(desktopCheckinBody.result.fromRemoteCache, true);
  assert.equal(taobaoCalls, 1);

  // 2d) 电脑端空 storage 调用 runScheduledCheckin（跳过淘宝请求）
  const desktopSchedStorage = createStorage();
  const desktopSched = await runScheduledCheckin(
    { env: syncEnv, storage: desktopSchedStorage, http: mockHttp },
    { nowMs },
  );
  assert.equal(desktopSched.skipped, true);
  assert.equal(desktopSched.reason, 'already_checked_in');
  assert.equal(desktopSched.fromRemoteCache, true);
  assert.equal(taobaoCalls, 1);

  // 3) 远端快照损坏时忽略并回退到淘宝抓取
  for (const badPayload of [
    '{corrupted-json',
    JSON.stringify({ ok: true, data: { version: 99, lastSuccess: lastUploaded.bodyObj.data.lastSuccess } }),
    JSON.stringify({ ok: true, data: { version: 1, lastSuccess: { ok: true, date: 'bad-date', at: 'invalid' } } }),
  ]) {
    remoteRecords.set('taobao-hbqd-checkin', badPayload);
    const freshStorage = createStorage({
      'taobao.hbqd.cookies': { cookie2: secretCookie2, sgcookie: secretSg, _m_h5_tk: secretH5 },
    });
    const beforeCalls = taobaoCalls;
    const beforeUploads = uploadCount;
    const fallbackRes = await runScheduledCheckin(
      { env: syncEnv, storage: freshStorage, notify() {}, http: mockHttp },
      { nowMs },
    );
    assert.equal(fallbackRes.ok, true);
    assert.equal(taobaoCalls, beforeCalls + 1);
    assert.equal(uploadCount, beforeUploads + 1);
  }

  // 4) 次日：空白电脑端自动从 Davflare 拉取 Cookie 尝试刷新；刷新失败时不覆盖本地与远端成功快照
  const savedRemoteSnapshot = remoteRecords.get('taobao-hbqd-checkin');
  const savedLocalSuccess = desktopWidgetStorage.getJSON('taobao.hbqd.last_success');
  const savedLocalStats = desktopWidgetStorage.getJSON('taobao.hbqd.last_stats');
  const uploadsBeforeFail = uploadCount;
  failTaobao = true;
  const nextDayMs = nowMs + 24 * 3600 * 1000;
  const failedRefresh = await runScheduledCheckin(
    { env: syncEnv, storage: desktopWidgetStorage, notify() {}, http: mockHttp },
    { nowMs: nextDayMs },
  );
  assert.equal(failedRefresh.ok, false);
  assert.equal(uploadCount, uploadsBeforeFail, 'failed refresh must not upload or overwrite remote snapshot');
  assert.equal(remoteRecords.get('taobao-hbqd-checkin'), savedRemoteSnapshot);
  assert.deepEqual(desktopWidgetStorage.getJSON('taobao.hbqd.last_success'), savedLocalSuccess);
  assert.deepEqual(desktopWidgetStorage.getJSON('taobao.hbqd.last_stats'), savedLocalStats);
  assert.equal(desktopWidgetStorage.getJSON('taobao.hbqd.last_result').ok, false);

  // 5) 授权码无效或被停用（401）时优雅降级为本地模式
  rejectCode = true;
  const unauthStorage = createStorage();
  const unauthStatus = await taobaoMain({
    env: { ...syncEnv, MODE: 'http-status' },
    storage: unauthStorage,
    request: { url: 'https://h5api.m.taobao.com/__egern/status?format=json', headers: {} },
    respond: (p) => p,
    http: mockHttp,
  });
  const unauthBody = JSON.parse(unauthStatus.body);
  assert.equal(unauthBody.syncConfigured, true);
  assert.equal(unauthBody.syncStatus, 'unauthorized');
  rejectCode = false;

  // 6) 未填写授权码（仅配置 URL 或全部留空）时保持纯本地模式，不请求 Davflare
  const downloadsBeforeUnconfigured = downloadCount;
  const uploadsBeforeUnconfigured = uploadCount;
  const localOnlyStatus = await taobaoMain({
    env: { TAOBAO_SYNC_URL: syncBaseUrl, MODE: 'http-status' },
    storage: createStorage(),
    request: { url: 'https://h5api.m.taobao.com/__egern/status?format=json', headers: {} },
    respond: (p) => p,
    http: mockHttp,
  });
  assert.equal(JSON.parse(localOnlyStatus.body).syncConfigured, false);
  assert.equal(JSON.parse(localOnlyStatus.body).syncStatus, 'disabled');
  assert.equal(downloadCount, downloadsBeforeUnconfigured);
  assert.equal(uploadCount, uploadsBeforeUnconfigured);
});

test('automatic one-time backfill uploads existing valid today snapshot once when sync code is newly added', async () => {
  const nowMs = Date.parse('2026-12-20T10:15:00+08:00');
  const todayIso = new Date(nowMs - 60_000).toISOString();
  const cookiesAt = new Date(nowMs - 3600_000).toISOString();
  const syncEnv = { TAOBAO_SYNC_CODE: 'egc_tb_backfill', TAOBAO_SYNC_URL: 'https://davflare.anixuan.org' };
  const storage = createStorage({
    'taobao.hbqd.cookies': { cookie2: 'tb-c2' },
    'taobao.hbqd.cookies_updated_at': cookiesAt,
    'taobao.hbqd.last_success': { at: todayIso, date: '2026-12-20', ok: true, status: 'success', message: '今日已签' },
    'taobao.hbqd.last_stats': { amount: 42000, cashValue: '4.20' },
  });

  let uploadCount = 0;
  let lastPayload = null;
  const mockHttp = {
    async get() { throw new Error('should not GET when local state is valid today with auth'); },
    async post(url, opts) {
      uploadCount += 1;
      lastPayload = JSON.parse(opts.body);
      assert.match(url, /\/api\/egern\/sync\?module=taobao-hbqd-checkin$/);
      return makeEgernHttpResponse(200, { ok: true });
    },
  };

  await buildStatusWidget({ env: syncEnv, storage, http: mockHttp }, nowMs);
  assert.equal(uploadCount, 1);
  assert.equal(lastPayload.data.lastStats.amount, 42000);
  assert.equal(storage.get('taobao.hbqd.last_synced_sig'), `${todayIso}|${cookiesAt}`);

  await buildStatusWidget({ env: syncEnv, storage, http: mockHttp }, nowMs + 60_000);
  await runScheduledCheckin({ env: syncEnv, storage, http: mockHttp }, { nowMs: nowMs + 120_000 });
  assert.equal(uploadCount, 1);
});

test('widget footer displays Davflare sync badge only when TAOBAO_SYNC_CODE is configured', async () => {
  const nowMs = Date.parse('2026-12-21T10:00:00+08:00');
  const todayIso = new Date(nowMs - 60_000).toISOString();
  const baseStorage = {
    'taobao.hbqd.cookies': { cookie2: 'c2' },
    'taobao.hbqd.last_success': { at: todayIso, date: '2026-12-21', ok: true, status: 'success', message: 'ok' },
    'taobao.hbqd.sync_status': 'synced',
    'taobao.hbqd.last_synced_sig': `${todayIso}|`,
  };
  const localWidget = await buildStatusWidget({ env: {}, storage: createStorage(baseStorage) }, nowMs);
  assert.doesNotMatch(JSON.stringify(localWidget), /Davflare/);

  const syncedWidget = await buildStatusWidget({
    env: { TAOBAO_SYNC_CODE: 'egc_tb_badge' },
    widgetFamily: 'systemMedium',
    storage: createStorage(baseStorage),
  }, nowMs);
  assert.match(JSON.stringify(syncedWidget), /Davflare 已同步/);
  assert.doesNotMatch(JSON.stringify(syncedWidget), /egc_tb_badge/);

  const unauthWidget = await buildStatusWidget({
    env: { TAOBAO_SYNC_CODE: 'egc_tb_badge' },
    widgetFamily: 'systemSmall',
    storage: createStorage({ ...baseStorage, 'taobao.hbqd.sync_status': 'unauthorized' }),
  }, nowMs);
  assert.match(JSON.stringify(unauthWidget), /Davflare 未授权/);
});

test('taocoin integration signs in, fetches balance, persists stats & sync payload, renders HTML/widgets, and captures taocoin cookies', async () => {
  const nowMs = Date.parse('2026-12-21T09:10:00+08:00');
  const storage = createStorage();

  // 1) captureRequest captures cookies from taocoin and coingame URLs
  await captureRequest({
    env: {},
    storage,
    notify() {},
    request: {
      url: 'https://h5api.m.taobao.com/h5/mtop.taobao.pc.growth.taocoin.pcSign4Sync/1.0/',
      headers: { Cookie: 'cookie2=coin-c2; sgcookie=coin-sg' },
    },
  });
  await captureRequest({
    env: {},
    storage,
    notify() {},
    request: {
      url: 'https://h5api.m.taobao.com/h5/mtop.coingame.town.index.get.pc/1.0/',
      headers: { Cookie: '_m_h5_tk=tok999_1797868600000' },
    },
  });
  assert.equal(storage.getJSON('taobao.hbqd.cookies').cookie2, 'coin-c2');
  assert.equal(storage.getJSON('taobao.hbqd.cookies')._m_h5_tk, 'tok999_1797868600000');

  // 2) Full checkin runs majorpage + POST pcSign4Sync + GET town.index.get.pc
  const called = [];
  let syncPayload = null;
  const ctx = {
    env: {
      TAOBAO_SYNC_CODE: 'egc_coin_sync',
      TAOBAO_SYNC_URL: 'https://davflare.anixuan.org',
      TAOBAO_COIN_TASKS_ENABLED: 'false',
    },
    storage,
    notify() {},
    http: {
      async get(url, options) {
        const parsed = new URL(url);
        called.push({ method: 'GET', api: parsed.searchParams.get('api'), url, options });
        if (parsed.searchParams.get('api') === 'mtop.taobao.irises.hbqd.majorpage') {
          return makeEgernHttpResponse(200, makeSuccessMajorpagePayload());
        }
        if (parsed.searchParams.get('api') === 'mtop.coingame.town.index.get.pc') {
          const t = parsed.searchParams.get('t');
          const appKey = parsed.searchParams.get('appKey');
          const data = parsed.searchParams.get('data');
          assert.equal(parsed.searchParams.get('sign'), buildMtopSign('tok999', t, appKey, data));
          return makeEgernHttpResponse(200, {
            ret: ['SUCCESS::调用成功'],
            data: {
              model: {
                userInfo: { coinAmount: 74553, coinSaving: '745' },
                signActivityInfo: { signProgressDesc: '已连签2天' },
              },
            },
          });
        }
        throw new Error(`Unexpected GET ${url}`);
      },
      async post(url, options) {
        const parsed = new URL(url);
        if (parsed.pathname === '/api/egern/sync') {
          syncPayload = JSON.parse(options.body);
          return makeEgernHttpResponse(200, { ok: true });
        }
        called.push({ method: 'POST', api: parsed.searchParams.get('api'), url, options });
        assert.equal(parsed.searchParams.get('api'), 'mtop.taobao.pc.growth.taocoin.pcSign4Sync');
        const t = parsed.searchParams.get('t');
        const appKey = parsed.searchParams.get('appKey');
        assert.equal(parsed.searchParams.get('sign'), buildMtopSign('tok999', t, appKey, '{}'));
        assert.equal(options.body, 'data=%7B%7D');
        return makeEgernHttpResponse(200, {
          ret: ['SUCCESS::调用成功'],
          data: { code: 200, data: true, message: 'OK' },
        });
      },
    },
  };

  const res = await checkin(ctx, { manual: true, nowMs });
  assert.equal(res.ok, true);
  assert.equal(res.coinStatus, 'success');
  assert.equal(res.coinAmount, 74553);
  assert.equal(res.coinSaving, '745');
  assert.equal(res.coinSignDesc, '已连签2天');
  assert.match(res.message, /淘金币已签（74553金币）/);
  assert.deepEqual(
    called.map((c) => `${c.method}:${c.api}`),
    [
      'GET:mtop.taobao.irises.hbqd.majorpage',
      'POST:mtop.taobao.pc.growth.taocoin.pcSign4Sync',
      'GET:mtop.coingame.town.index.get.pc',
    ],
  );
  assert.equal(storage.getJSON('taobao.hbqd.last_stats').coinAmount, 74553);
  assert.equal(syncPayload?.data?.lastStats?.coinAmount, 74553);
  assert.equal(syncPayload?.data?.lastSuccess?.coinStatus, 'success');

  // 3) HTML status page displays 淘金币 row; widgets render cleanly across 7 families with zero flex/leaks
  const htmlRes = await taobaoMain({
    env: { MODE: 'http-status', TAOBAO_SYNC_CODE: 'egc_coin_sync' },
    storage,
    request: { url: 'https://h5api.m.taobao.com/__egern/status', headers: { Accept: 'text/html' } },
    respond: (p) => p,
  });
  assert.match(htmlRes.body, /<span class="k">淘金币<\/span><span class="v">74553 淘金币（约抵¥745） · 已连签2天<\/span>/);
  assert.doesNotMatch(htmlRes.body, /coin-c2|coin-sg|tok999|egc_coin_sync/);

  const assertNoFlex = (node) => {
    assert.equal(node.flex, undefined);
    if (Array.isArray(node.children)) node.children.forEach(assertNoFlex);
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
    const widget = await buildStatusWidget({ env: {}, storage, widgetFamily: family }, nowMs);
    assertNoFlex(widget);
    const json = JSON.stringify(widget);
    assert.doesNotMatch(json, /coin-c2|coin-sg|tok999|egc_coin_sync/);
    if (family === 'systemMedium' || family === 'systemLarge') {
      assert.match(json, /74553/);
    }
  }
});

test('taocoin risk control or error degrades gracefully without failing 红包签到, and TAOBAO_COIN_ENABLED=false skips calls', async () => {
  const nowMs = Date.parse('2026-12-21T09:20:00+08:00');
  const baseStorage = {
    'taobao.hbqd.cookies': { cookie2: 'c2', sgcookie: 'sg', _m_h5_tk: 'tk_999' },
  };

  const riskRes = await checkin({
    env: {},
    storage: createStorage(baseStorage),
    notify() {},
    http: {
      async get(url) {
        if (url.includes('majorpage')) return makeEgernHttpResponse(200, makeSuccessMajorpagePayload());
        throw new Error('coin town network failure');
      },
      async post() {
        return makeEgernHttpResponse(200, { ret: ['RGV587_ERROR::SM::哎哟喂,被挤爆啦'], data: {} });
      },
    },
  }, { manual: true, nowMs });
  assert.equal(riskRes.ok, true);
  assert.equal(riskRes.coinStatus, 'risk_control');
  assert.match(riskRes.message, /淘金币风控跳过/);

  let coinCalled = false;
  const disabledRes = await checkin({
    env: { TAOBAO_COIN_ENABLED: 'false' },
    storage: createStorage(baseStorage),
    notify() {},
    http: {
      async get(url) {
        if (url.includes('majorpage')) return makeEgernHttpResponse(200, makeSuccessMajorpagePayload());
        coinCalled = true;
        throw new Error('should skip taocoin');
      },
      async post() {
        coinCalled = true;
        throw new Error('should skip taocoin');
      },
    },
  }, { manual: true, nowMs });
  assert.equal(disabledRes.ok, true);
  assert.equal(coinCalled, false);
});

test('status separates credential validity (authExpired) from midnight rollover and recovers on cookies_updated_at', async () => {
  const nowMs = Date.parse('2026-12-22T01:00:00+08:00');
  const expiredAuthStorage = createStorage({
    'taobao.hbqd.cookies': { cookie2: 'c2-old', sgcookie: 'sg-old' },
    'taobao.hbqd.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-22', ok: false, status: 'auth_expired', message: '淘宝登录态已过期' },
  });
  const expiredWidget = await buildStatusWidget({ env: {}, widgetFamily: 'systemMedium', storage: expiredAuthStorage }, nowMs);
  assert.match(JSON.stringify(expiredWidget), /已失效/);
  assert.match(JSON.stringify(expiredWidget), /登录失效/);

  const recoveredStorage = createStorage({
    'taobao.hbqd.cookies': { cookie2: 'c2-new', sgcookie: 'sg-new' },
    'taobao.hbqd.cookies_updated_at': new Date(nowMs).toISOString(),
    'taobao.hbqd.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-22', ok: false, status: 'auth_expired', message: '淘宝登录态已过期' },
  });
  const recoveredWidget = await buildStatusWidget({ env: {}, widgetFamily: 'systemMedium', storage: recoveredStorage }, nowMs);
  assert.match(JSON.stringify(recoveredWidget), /完整（2 项）/);
  assert.doesNotMatch(JSON.stringify(recoveredWidget), /已失效/);
});

test('taocoin daily tasks run query -> clickGoodsAd -> trigger -> re-query -> award -> balance, degrade gracefully on risk control, and obey TAOBAO_COIN_TASKS_ENABLED', async () => {
  const nowMs = Date.parse('2026-12-22T09:15:00+08:00');
  const storage = createStorage();

  // Capture recognizes pentaprism and pc.growth URLs
  await captureRequest({
    env: {},
    storage,
    notify() {},
    request: {
      url: 'https://h5api.m.taobao.com/h5/mtop.taobao.pentaprism.scene.query/1.0/',
      headers: { Cookie: 'cookie2=task-c2; sgcookie=task-sg; _m_h5_tk=taskTk_1797900000000' },
    },
  });
  assert.equal(storage.getJSON('taobao.hbqd.cookies').cookie2, 'task-c2');

  const called = [];
  let queryCount = 0;
  let syncPayload = null;
  const ctx = {
    env: {
      TAOBAO_SYNC_CODE: 'egc_task_sync',
      TAOBAO_SYNC_URL: 'https://davflare.anixuan.org',
      TAOBAO_COIN_ENABLED: 'true',
      TAOBAO_COIN_TASKS_ENABLED: 'true',
    },
    storage,
    notify() {},
    http: {
      async get(url, options) {
        const parsed = new URL(url);
        const api = parsed.searchParams.get('api');
        if (parsed.hostname === 'huodong.taobao.com') {
          called.push({ method: 'VISIT', api: parsed.hostname });
          return makeEgernHttpResponse(200, '<html>ok</html>');
        }
        called.push({ method: 'GET', api, url, options });
        if (api === 'mtop.taobao.irises.hbqd.majorpage') {
          return makeEgernHttpResponse(200, makeSuccessMajorpagePayload());
        }
        const t = parsed.searchParams.get('t');
        const appKey = parsed.searchParams.get('appKey');
        const data = parsed.searchParams.get('data');
        assert.equal(parsed.searchParams.get('sign'), buildMtopSign('taskTk', t, appKey, data));

        if (api === 'mtop.taobao.pentaprism.scene.query') {
          queryCount += 1;
          assert.equal(parsed.searchParams.get('isSec'), '1');
          assert.equal(parsed.searchParams.get('secType'), '2');
          assert.equal(options.headers.Referer, 'https://huodong.taobao.com/');
          const dataObj = JSON.parse(data);
          assert.equal(dataObj.sceneId, '8676');
          if (queryCount === 1) {
            return makeEgernHttpResponse(200, {
              ret: ['SUCCESS::调用成功'],
              data: {
                finishCount: 0,
                totalCount: 2,
                model: [
                  {
                    id: '101',
                    assets: { title: '逛心仪商品' },
                    processDesc: JSON.stringify({ type: 'click' }),
                    progress: { status: 'INIT', needTimes: 1, times: 0 },
                    taskParams: JSON.stringify({ sceneId: '8676', deliveryId: 'del-101', implId: 'impl-101' }),
                  },
                  {
                    id: '102',
                    assets: { title: '浏览活动页', actionUrl: 'https://huodong.taobao.com/demo' },
                    progress: { status: 'ACCEPTED', needTimes: 1, times: 0 },
                    subList: [{ taskParams: { sceneId: '8676', deliveryId: 'del-102', implId: 'impl-102', activityId: 'act-102' } }],
                  },
                ],
              },
            });
          }
          return makeEgernHttpResponse(200, {
            ret: ['SUCCESS::调用成功'],
            data: {
              finishCount: 0,
              totalCount: 2,
              model: [
                {
                  id: '101',
                  assets: { title: '逛心仪商品', acceptBtn: '领奖励' },
                  progress: { status: 'AWARDING' },
                  taskParams: { sceneId: '8676', deliveryId: 'del-101', implId: 'impl-101', activityId: 'act-101', awardIndex: '1' },
                },
                {
                  id: '102',
                  assets: { title: '浏览活动页', acceptBtn: '领取' },
                  progress: { status: 'AWARD' },
                  taskParams: { sceneId: '8676', deliveryId: 'del-102', implId: 'impl-102', activityId: 'act-102', awardIndex: '2' },
                },
              ],
            },
          });
        }
        if (api === 'mtop.taobao.pc.growth.clickGoodsAd') {
          const d = JSON.parse(data);
          assert.equal(d.deliveryId, 'del-101');
          assert.equal(d.implId, 'impl-101');
          return makeEgernHttpResponse(200, { ret: ['SUCCESS::调用成功'], data: {} });
        }
        if (api === 'mtop.taobao.pentaprism.scene.trigger') {
          const d = JSON.parse(data);
          assert.equal(d.deliveryId, 'del-102');
          assert.equal(d.implId, 'impl-102');
          return makeEgernHttpResponse(200, { ret: ['SUCCESS::调用成功'], data: {} });
        }
        if (api === 'mtop.taobao.pentaprism.scene.award') {
          const d = JSON.parse(data);
          const reward = d.deliveryId === 'del-101' ? 50 : 70;
          return makeEgernHttpResponse(200, {
            ret: ['SUCCESS::调用成功'],
            data: { model: { rewardInfo: { coinAmount: reward } } },
          });
        }
        if (api === 'mtop.coingame.town.index.get.pc') {
          return makeEgernHttpResponse(200, {
            ret: ['SUCCESS::调用成功'],
            data: {
              model: {
                userInfo: { coinAmount: 74673, coinSaving: '746' },
                signActivityInfo: { signProgressDesc: '已连签3天' },
              },
            },
          });
        }
        throw new Error(`Unexpected GET ${url}`);
      },
      async post(url, options) {
        const parsed = new URL(url);
        if (parsed.pathname === '/api/egern/sync') {
          syncPayload = JSON.parse(options.body);
          return makeEgernHttpResponse(200, { ok: true });
        }
        called.push({ method: 'POST', api: parsed.searchParams.get('api') });
        return makeEgernHttpResponse(200, {
          ret: ['SUCCESS::调用成功'],
          data: { code: 200, data: true, message: 'OK' },
        });
      },
    },
  };

  const res = await checkin(ctx, { manual: true, nowMs, sleepFn: async () => {} });
  assert.equal(res.ok, true);
  assert.equal(res.coinStatus, 'success');
  assert.equal(res.coinTaskDone, 2);
  assert.equal(res.coinTaskTotal, 2);
  assert.equal(res.coinTaskReward, 120);
  assert.match(res.message, /任务 \+120金币（2\/2）/);
  assert.deepEqual(
    called.map((c) => `${c.method}:${c.api}`),
    [
      'GET:mtop.taobao.irises.hbqd.majorpage',
      'POST:mtop.taobao.pc.growth.taocoin.pcSign4Sync',
      'GET:mtop.taobao.pentaprism.scene.query',
      'GET:mtop.taobao.pc.growth.clickGoodsAd',
      'VISIT:huodong.taobao.com',
      'GET:mtop.taobao.pentaprism.scene.trigger',
      'GET:mtop.taobao.pentaprism.scene.query',
      'GET:mtop.taobao.pentaprism.scene.award',
      'GET:mtop.taobao.pentaprism.scene.award',
      'GET:mtop.coingame.town.index.get.pc',
    ],
  );
  assert.equal(storage.getJSON('taobao.hbqd.last_stats').coinTaskDone, 2);
  assert.equal(storage.getJSON('taobao.hbqd.last_stats').coinTaskReward, 120);
  assert.equal(syncPayload?.data?.lastStats?.coinTaskDone, 2);
  assert.equal(syncPayload?.data?.lastStats?.coinTaskReward, 120);

  const htmlRes = await taobaoMain({
    env: { MODE: 'http-status', TAOBAO_SYNC_CODE: 'egc_task_sync' },
    storage,
    request: { url: 'https://h5api.m.taobao.com/__egern/status', headers: { Accept: 'text/html' } },
    respond: (p) => p,
  });
  assert.match(htmlRes.body, /任务 2\/2/);
  assert.doesNotMatch(htmlRes.body, /task-c2|task-sg|taskTk|egc_task_sync/);

  // Risk control on scene.query degrades gracefully without failing hbqd or taocoin sign
  const riskRes = await checkin({
    env: { TAOBAO_COIN_ENABLED: 'true', TAOBAO_COIN_TASKS_ENABLED: 'true' },
    storage: createStorage({
      'taobao.hbqd.cookies': { cookie2: 'c2', sgcookie: 'sg', _m_h5_tk: 'tk_999' },
    }),
    notify() {},
    http: {
      async get(url) {
        if (url.includes('majorpage')) return makeEgernHttpResponse(200, makeSuccessMajorpagePayload());
        if (url.includes('pentaprism.scene.query')) {
          return makeEgernHttpResponse(200, { ret: ['RGV587_ERROR::SM::风控拦截'], data: {} });
        }
        return makeEgernHttpResponse(200, { ret: ['SUCCESS::调用成功'], data: { model: { userInfo: { coinAmount: 100 } } } });
      },
      async post() {
        return makeEgernHttpResponse(200, { ret: ['SUCCESS::调用成功'], data: { code: 200, data: true } });
      },
    },
  }, { manual: true, nowMs, sleepFn: async () => {} });
  assert.equal(riskRes.ok, true);
  assert.equal(riskRes.coinStatus, 'success');
  assert.match(riskRes.message, /任务风控跳过/);

  // TAOBAO_COIN_TASKS_ENABLED=false skips all task endpoints
  let taskCalled = false;
  const skipRes = await checkin({
    env: { TAOBAO_COIN_ENABLED: 'true', TAOBAO_COIN_TASKS_ENABLED: 'false' },
    storage: createStorage({
      'taobao.hbqd.cookies': { cookie2: 'c2', sgcookie: 'sg', _m_h5_tk: 'tk_999' },
    }),
    notify() {},
    http: {
      async get(url) {
        if (url.includes('pentaprism') || url.includes('clickGoodsAd')) {
          taskCalled = true;
          throw new Error('should not call task endpoint');
        }
        if (url.includes('majorpage')) return makeEgernHttpResponse(200, makeSuccessMajorpagePayload());
        return makeEgernHttpResponse(200, { ret: ['SUCCESS::调用成功'], data: { model: { userInfo: { coinAmount: 100 } } } });
      },
      async post() {
        return makeEgernHttpResponse(200, { ret: ['SUCCESS::调用成功'], data: { code: 200, data: true } });
      },
    },
  }, { manual: true, nowMs, sleepFn: async () => {} });
  assert.equal(skipRes.ok, true);
  assert.equal(taskCalled, false);
});

test('taobao-hbqd-checkin unified capture notifies on first capture and core cookie/pageParams updates, ignores _m_h5_tk noise/invalid/bursts', async () => {
  const storage = createStorage();
  const notices = [];
  const ctx = { env: {}, storage, notify: (n) => notices.push(n) };
  const url = 'https://h5api.m.taobao.com/h5/mtop.taobao.irises.hbqd.majorpage/1.0/?data=%7B%22pageType%22%3A%22hbqd2025%22%2C%22spmb%22%3A%2229993575%22%7D';

  // 1) 首次完整抓取
  await captureRequest({
    ...ctx,
    request: { url, headers: { Cookie: 'cookie2=tb_c1; unb=100; sgcookie=sg1; _m_h5_tk=tok1_111' } },
  });
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /抓取完成/);
  assert.doesNotMatch(JSON.stringify(notices), /tb_c1|sg1|tok1_111/);

  // 2) 重复访问（顺序变化 + _m_h5_tk 刷新 + 无关 Cookie）静默
  await captureRequest({
    ...ctx,
    request: { url, headers: { Cookie: 'sgcookie=sg1; _m_h5_tk=tok2_222; unb=100; cookie2=tb_c1; cna=noise' } },
  });
  await captureResponseCookie({
    ...ctx,
    response: { headers: { 'set-cookie': '_m_h5_tk=tok3_333; Path=/' } },
  });
  assert.equal(notices.length, 1);

  // 3) 短时间并发重复核心凭证更新最多通知 1 次
  await Promise.all([
    captureRequest({ ...ctx, request: { url, headers: { Cookie: 'cookie2=tb_c2; unb=100; sgcookie=sg1' } } }),
    captureRequest({ ...ctx, request: { url, headers: { Cookie: 'unb=100; sgcookie=sg1; cookie2=tb_c2' } } }),
  ]);
  assert.equal(notices.length, 2);
  assert.match(notices[1].title, /已更新/);
  assert.equal(storage.getJSON('taobao.hbqd.cookies')?.cookie2, 'tb_c2');
  assert.doesNotMatch(JSON.stringify(notices), /tb_c2|sg1/);

  // 4) 无效/无关 Cookie 不覆盖有效数据且不误报
  await captureRequest({ ...ctx, request: { url, headers: { Cookie: 'cna=only_noise; t=123' } } });
  assert.equal(storage.getJSON('taobao.hbqd.cookies')?.cookie2, 'tb_c2');
  assert.equal(notices.length, 2);

  // 5) pageParams 变更触发更新
  const url2 = 'https://h5api.m.taobao.com/h5/mtop.taobao.irises.hbqd.majorpage/1.0/?data=%7B%22pageType%22%3A%22hbqd2026%22%2C%22spmb%22%3A%2229993575%22%7D';
  await captureRequest({
    ...ctx,
    request: { url: url2, headers: { Cookie: 'cookie2=tb_c2; unb=100; sgcookie=sg1' } },
  });
  assert.equal(notices.length, 3);
  assert.match(notices[2].title, /已更新/);
  assert.equal(storage.getJSON('taobao.hbqd.page_params')?.pageType, 'hbqd2026');
});

test('guide-acs general mtop capture auto-refreshes cookie2, ignores identical noise, and protects core cookies from empty/expired wiping', async () => {
  const storage = createStorage();
  const notices = [];
  const ctx = { env: {}, storage, notify: (n) => notices.push(n) };
  const homeUrl = 'https://guide-acs.m.taobao.com/gw/mtop.taobao.wireless.home.newface.awesome.get/1.0/';

  // 1) 平时打开淘宝首页（guide-acs.m.taobao.com）即可自动捕获完整登录态
  await captureRequest({
    ...ctx,
    request: {
      url: homeUrl,
      headers: { Cookie: 'cookie2=home_c1; sgcookie=home_sg1; unb=999; cna=cna1' },
    },
  });
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /抓取完成/);
  const firstUpdatedAt = storage.get('taobao.hbqd.cookies_updated_at');
  assert.ok(firstUpdatedAt);

  // 2) 重复相同核心 Cookie 或仅无关 Cookie 变化时不更新 cookies_updated_at 且不弹窗
  await captureRequest({
    ...ctx,
    request: {
      url: homeUrl,
      headers: { Cookie: 'cookie2=home_c1; sgcookie=home_sg1; unb=999; cna=cna2' },
    },
  });
  assert.equal(notices.length, 1);
  assert.equal(storage.get('taobao.hbqd.cookies_updated_at'), firstUpdatedAt);

  // 3) 空核心 Cookie 值与过期 Set-Cookie 不得清除已保存的核心会话 Cookie（非核心 Cookie 仍可过期删除）
  await captureRequest({
    ...ctx,
    request: {
      url: homeUrl,
      headers: { Cookie: 'cookie2=; sgcookie=   ; cna=cna3' },
    },
  });
  await captureResponseCookie({
    ...ctx,
    response: {
      headers: {
        'set-cookie': 'cookie2=deleted; Max-Age=0; Path=/, sgcookie=; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/, cna=deleted; Max-Age=0; Path=/',
      },
    },
  });
  const afterProtect = storage.getJSON('taobao.hbqd.cookies');
  assert.equal(afterProtect.cookie2, 'home_c1');
  assert.equal(afterProtect.sgcookie, 'home_sg1');
  assert.equal(afterProtect.unb, '999');
  assert.equal(afterProtect.cna, undefined);
  assert.equal(notices.length, 1);

  // 4) 淘宝 App 常规流量携带新 cookie2 时自动静默更新并提醒「已更新」
  await captureRequest({
    ...ctx,
    request: {
      url: homeUrl,
      headers: { Cookie: 'cookie2=home_c2; sgcookie=home_sg1; unb=999' },
    },
  });
  assert.equal(storage.getJSON('taobao.hbqd.cookies')?.cookie2, 'home_c2');
  assert.equal(notices.length, 2);
  assert.match(notices[1].title, /已更新/);
  assert.doesNotMatch(JSON.stringify(notices), /home_c1|home_c2|home_sg1/);
});

test('taobao-hbqd-checkin web status banner shows 已失效 on auth_expired and keeps valid on network error', async () => {
  const nowMs = Date.parse('2026-12-23T10:00:00+08:00');
  const statusUrl = 'https://h5api.m.taobao.com/__egern/status';

  const expStore = createStorage({
    'taobao.hbqd.cookies': { cookie2: 'c2_ok', sgcookie: 'sg_ok' },
    'taobao.hbqd.cookies_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'taobao.hbqd.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'auth_expired', message: '淘宝登录态已过期' },
  });
  const expHtml = (await taobaoMain({ env: { MODE: 'http-status' }, storage: expStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body;
  assert.match(JSON.stringify(await buildStatusWidget({ env: {}, storage: expStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.match(expHtml, /登录态已失效，请重新抓取或登录/);

  const netStore = createStorage({
    'taobao.hbqd.cookies': { cookie2: 'c2_ok', sgcookie: 'sg_ok' },
    'taobao.hbqd.cookies_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'taobao.hbqd.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'error', message: '网络超时' },
  });
  const netHtml = (await taobaoMain({ env: { MODE: 'http-status' }, storage: netStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body;
  assert.doesNotMatch(JSON.stringify(await buildStatusWidget({ env: {}, storage: netStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.doesNotMatch(netHtml, /登录态已失效/);
});
