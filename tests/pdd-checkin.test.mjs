import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import pddMain, {
  captureRequest,
  checkin,
  runScheduledCheckin,
  buildStatusWidget,
  inspectDailyCacheValidity,
  pullRemoteCache,
  pushRemoteCache,
} from '../modules/pdd-checkin/pdd-checkin.js';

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
      return Object.fromEntries(kv.entries());
    },
  };
}

function assertNoFlex(node) {
  assert.equal(node.flex, undefined);
  if (Array.isArray(node.children)) node.children.forEach(assertNoFlex);
}

function jsonResp(status, bodyObj) {
  const text = JSON.stringify(bodyObj);
  return {
    status,
    headers: {},
    text: async () => text,
    json: async () => bodyObj,
  };
}

function htmlResp(status, html) {
  return {
    status,
    headers: {},
    text: async () => html,
  };
}

test('pdd-checkin manifest follows repo conventions and pure JS rules', () => {
  const yamlPath = path.join(REPO_ROOT, 'modules/pdd-checkin/pdd-checkin.yaml');
  const jsPath = path.join(REPO_ROOT, 'modules/pdd-checkin/pdd-checkin.js');
  const yamlText = fs.readFileSync(yamlPath, 'utf8');
  const jsText = fs.readFileSync(jsPath, 'utf8');

  assert.match(yamlText, /^name:\s*"?拼多多每日签到"?$/m);
  assert.match(yamlText, /^author:\s*"?Yaniuan"?$/m);
  assert.match(yamlText, /homepage:\s*"?https:\/\/github\.com\/Yaniuan\/egern-modules"?/m);
  assert.match(
    yamlText,
    /manual:\s*"?https:\/\/github\.com\/Yaniuan\/egern-modules\/blob\/main\/modules\/pdd-checkin\/README\.md"?/m,
  );
  assert.match(yamlText, /CHECKIN_CRON:\s*"\*\/5 8-10 \* \* \*"/);
  assert.match(yamlText, /-\s+"m\.pinduoduo\.net"/);
  assert.match(yamlText, /-\s+"api\.pinduoduo\.com"/);
  assert.match(yamlText, /-\s+"mobile\.yangkeduo\.com"/);

  const scriptUrls = [...yamlText.matchAll(/script_url:\s*"?([^"\s]+)"?/g)].map((m) => m[1]);
  assert.equal(scriptUrls.length, 7);
  for (const url of scriptUrls) {
    assert.equal(
      url,
      'https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/pdd-checkin/pdd-checkin.js?v=20261223-1',
    );
  }

  for (const key of [
    'PDD_CAPTURE',
    'PDD_CAPTURE_NOTIFY',
    'PDD_CHECKIN_ENABLED',
    'PDD_SIGN_ENABLED',
    'PDD_LIGHT_ENABLED',
    'PDD_CHECKIN_NOTIFY',
    'PDD_RANDOM_SCHEDULE',
    'PDD_RANDOM_WINDOW',
    'PDD_COOKIE',
    'PDD_POLICY',
    'PDD_SYNC_CODE',
    'PDD_SYNC_URL',
  ]) {
    assert.match(yamlText, new RegExp(`^\\s+${key}:`, 'm'));
  }

  assert.match(yamlText, /name:\s*"拼多多签到状态"/);
  assert.match(yamlText, /script_name:\s*"拼多多 · 登录态与签到状态"/);
  assert.doesNotMatch(jsText, /from\s+['"]node:/);
  assert.doesNotMatch(jsText, /require\s*\(/);
});

test('captureRequest separates api/web cookies and captures ETag, token, uid, anti-token, bsPageUrl, and xbrand_special_sale params', async () => {
  const storage = createStorage();
  const notifications = [];
  const ctx = {
    env: {},
    storage,
    notify: (opts) => notifications.push(opts),
  };

  // 1) api.pinduoduo.com cookies stored separately
  await captureRequest({
    ...ctx,
    request: {
      url: 'https://api.pinduoduo.com/api/some/endpoint?pdduid=0',
      headers: {
        cookie: 'api_only=yes; pdd_user_id=0',
        'user-agent': 'Desktop/1.0',
      },
    },
  });
  assert.equal(storage.getJSON('pdd.api_cookies')?.api_only, 'yes');
  assert.equal(storage.getJSON('pdd.cookies'), null);
  assert.equal(storage.get('pdd.uid'), null);
  assert.equal(notifications.length, 0);

  // 2) m.pinduoduo.net member page captures core auth + ETag + anti-token + ua + referer
  const refUrl = 'https://m.pinduoduo.net/tandy_vase.html?__rp_name=xbrand_points_landing&access_from=home';
  await captureRequest({
    ...ctx,
    request: {
      url: 'https://m.pinduoduo.net/proxy/api/api/brand-burberry/bybt_point/index?pdduid=123456&access_from=home',
      headers: {
        cookie: 'pdd_user_id=123456; pdd_user_uin=UIN888; ETag=ck_etag_1',
        accesstoken: 'tok_secret_abc',
        etag: 'hdr_etag_2',
        'anti-token': '0ao_anti_token_long_enough_12345',
        'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
        referer: refUrl,
      },
    },
  });
  assert.equal(storage.get('pdd.token'), 'tok_secret_abc');
  assert.equal(storage.getJSON('pdd.cookies')?.PDDAccessToken, 'tok_secret_abc');
  assert.equal(storage.get('pdd.uid'), '123456');
  assert.equal(storage.get('pdd.uin'), 'UIN888');
  assert.equal(storage.get('pdd.etag'), 'hdr_etag_2');
  assert.equal(storage.get('pdd.anti_token'), '0ao_anti_token_long_enough_12345');
  assert.equal(storage.get('pdd.page_url'), refUrl);
  assert.equal(storage.get('pdd.access_from'), 'home');
  assert.equal(notifications.length, 1);

  // 3) brand_activity_subsidy.html captures bsPageUrl
  const bsUrl = 'https://m.pinduoduo.net/brand_activity_subsidy.html?home_rec_goods=1&foo=bar';
  await captureRequest({
    ...ctx,
    request: { url: bsUrl, headers: {} },
  });
  assert.equal(storage.get('pdd.bs_page_url'), bsUrl);

  // 4) xbrand_special_sale captures lightEncrypt & lightAccessFrom
  await captureRequest({
    ...ctx,
    request: {
      url: 'https://m.pinduoduo.net/xbrand_special_sale.html?encrypt_access_from=ENC_XYZ&access_from=coupon_tab',
      headers: {},
    },
  });
  assert.equal(storage.get('pdd.light_encrypt'), 'ENC_XYZ');
  assert.equal(storage.get('pdd.light_access_from'), 'coupon_tab');
  assert.ok(Number(storage.get('pdd.light_page_seen_at')) > 0);
  // 新增消费券点亮关键参数时触发一次更新提醒
  assert.equal(notifications.length, 2);
  assert.match(notifications[1].title, /已更新/);

  // 5) 忽略 __egern/ 虚拟路径
  await captureRequest({
    ...ctx,
    request: {
      url: 'https://m.pinduoduo.net/__egern/status',
      headers: { accesstoken: 'should_not_override' },
    },
  });
  assert.equal(storage.get('pdd.token'), 'tok_secret_abc');
});

test('checkin executes member sign-in and coupon lighting end-to-end with auto-refresh encrypt_access_from and end_task retry', async () => {
  const nowMs = Date.parse('2026-12-21T09:15:00+08:00');
  const storage = createStorage({
    'pdd.token': 'tok_valid',
    'pdd.uid': '999001',
    'pdd.bs_page_url': 'https://m.pinduoduo.net/brand_activity_subsidy.html?home_rec_goods=1',
    'pdd.etag': 'etag_test',
  });
  const sleeps = [];
  const calls = [];
  let signIndexCount = 0;
  let lightIndexCount = 0;
  let endCount = 0;

  const ctx = {
    env: {},
    storage,
    notify: () => {},
    http: {
      async get(url) {
        calls.push({ method: 'GET', url });
        return htmlResp(200, '<script>window.__INIT__={"encrypt_access_from":"ENC_FRESH_123"};</script>');
      },
      async post(url, opts) {
        const body = JSON.parse(opts.body);
        calls.push({ method: 'POST', url, headers: opts.headers, body });
        if (url.includes('/brand-burberry/bybt_point/index')) {
          signIndexCount += 1;
          if (signIndexCount === 1) {
            return jsonResp(200, {
              success: true,
              result: {
                point: 120,
                signIn: {
                  signBtnStatus: 0,
                  signInStatus: 3,
                  sevenSignItemList: [{ todayItem: true, status: 0, isDraw: false }],
                },
              },
            });
          }
          return jsonResp(200, {
            success: true,
            result: {
              point: 125,
              signIn: {
                signBtnStatus: 1,
                signInStatus: 4,
                sevenSignItemList: [{ todayItem: true, status: 1, isDraw: false }],
              },
            },
          });
        }
        if (url.includes('/brand-burberry/bybt_point/manual_sign')) {
          assert.equal(body.is_draw, false);
          return jsonResp(200, { success: true, result: { toast: '打卡 +5 积分' } });
        }
        if (url.includes('/brand-sega/special-sale-coupon/index')) {
          assert.equal(body.encrypt_access_from, 'ENC_FRESH_123');
          lightIndexCount += 1;
          if (lightIndexCount === 1) {
            return jsonResp(200, {
              success: true,
              result: { light_up_module: { activity_status: 20, current_num: 1, target_num: 3 } },
            });
          }
          return jsonResp(200, {
            success: true,
            result: { light_up_module: { activity_status: 22, current_num: 2, target_num: 3 } },
          });
        }
        if (url.includes('/brand-sega/light-up/start_task')) {
          return jsonResp(200, {
            success: true,
            result: { code: 0, data: { status: 0, taskId: 'TASK_42', taskDuration: 10 } },
          });
        }
        if (url.includes('/brand-sega/light-up/end_task')) {
          assert.equal(body.task_id, 'TASK_42');
          endCount += 1;
          if (endCount === 1) return jsonResp(200, { success: true, result: { code: 1, data: { status: -1, msg: 'busy' } } });
          return jsonResp(200, { success: true, result: { code: 0, data: { status: 0, toast: '点亮+1' } } });
        }
        throw new Error(`Unexpected URL: ${url}`);
      },
    },
  };

  const res = await checkin(ctx, { manual: true, nowMs, sleepFn: async (ms) => { sleeps.push(ms); } });
  assert.equal(res.ok, true);
  assert.equal(res.status, 'success');
  assert.equal(res.point, 125);
  assert.equal(res.days, 4);
  assert.equal(res.lightCur, 2);
  assert.equal(res.lightTarget, 3);
  assert.match(res.message, /积分 \+5\(125\)/);
  assert.match(res.message, /消费券点亮成功\(2\/3\)/);
  assert.equal(storage.get('pdd.light_encrypt'), 'ENC_FRESH_123');
  assert.deepEqual(sleeps, [1000, 11000, 2000, 800]);
});

test('checkin handles draw skip, auth fail, risk control, PDD_COOKIE fallback, and light-only mode', async () => {
  const nowMs = Date.parse('2026-12-21T09:20:00+08:00');
  const noopSleep = async () => {};

  // 1) Draw day skips manual_sign; PDD_LIGHT_ENABLED=false skips light
  const drawStorage = createStorage();
  let drawPostCount = 0;
  const drawRes = await checkin({
    env: { PDD_COOKIE: 'PDDAccessToken=env_tok; pdd_user_id=555', PDD_LIGHT_ENABLED: 'false' },
    storage: drawStorage,
    http: {
      async post(url) {
        drawPostCount += 1;
        assert.match(url, /bybt_point\/index\?pdduid=555/);
        return jsonResp(200, {
          success: true,
          result: { point: 50, signIn: { sevenSignItemList: [{ todayItem: true, status: 0, isDraw: true }] } },
        });
      },
    },
  }, { manual: true, nowMs, sleepFn: noopSleep });
  assert.equal(drawPostCount, 1);
  assert.equal(drawRes.ok, true);
  assert.equal(drawRes.status, 'draw');
  assert.equal(drawRes.lightStatus, 'disabled');

  // 2) Auth fail (40001) stops before lighting
  const authStorage = createStorage({ 'pdd.token': 'expired', 'pdd.uid': '111' });
  let authCalls = 0;
  const authRes = await checkin({
    env: {},
    storage: authStorage,
    http: {
      async post() {
        authCalls += 1;
        return jsonResp(200, { success: false, error_code: 40001, error_msg: '请登录' });
      },
    },
  }, { manual: true, nowMs, sleepFn: noopSleep });
  assert.equal(authCalls, 1);
  assert.equal(authRes.ok, false);
  assert.equal(authRes.status, 'auth_expired');

  // 3) Risk fail (54001) marks risk
  const riskRes = await checkin({
    env: { PDD_LIGHT_ENABLED: 'false' },
    storage: createStorage({ 'pdd.token': 't', 'pdd.uid': '111' }),
    http: {
      async post() {
        return jsonResp(200, { success: false, error_code: 54001, error_msg: '风控拦截' });
      },
    },
  }, { manual: true, nowMs, sleepFn: noopSleep });
  assert.equal(riskRes.ok, false);
  assert.equal(riskRes.status, 'risk');

  // 4) Already lit (22) with PDD_SIGN_ENABLED=false succeeds
  const lightOnlyRes = await checkin({
    env: { PDD_SIGN_ENABLED: 'false' },
    storage: createStorage({ 'pdd.token': 't', 'pdd.uid': '111', 'pdd.light_encrypt': 'E1' }),
    http: {
      async post(url) {
        assert.match(url, /special-sale-coupon\/index/);
        return jsonResp(200, {
          success: true,
          result: { light_up_module: { activity_status: 22, current_num: 2, target_num: 3 } },
        });
      },
    },
  }, { manual: true, nowMs, sleepFn: noopSleep });
  assert.equal(lightOnlyRes.ok, true);
  assert.equal(lightOnlyRes.status, 'already');
  assert.equal(lightOnlyRes.signStatus, 'disabled');
});

test('runScheduledCheckin obeys random window plan, jitter, and daily cache skip', async () => {
  const storage = createStorage({ 'pdd.token': 'tok', 'pdd.uid': '222' });
  let postCount = 0;
  const ctx = {
    env: { PDD_RANDOM_SCHEDULE: 'true', PDD_RANDOM_WINDOW: '08-11', PDD_LIGHT_ENABLED: 'false' },
    storage,
    http: {
      async post() {
        postCount += 1;
        return jsonResp(200, {
          success: true,
          result: { point: 80, signIn: { sevenSignItemList: [{ todayItem: true, status: 1 }] } },
        });
      },
    },
  };

  // randomFn returns 0.5 → 09:30, jitter = 7s
  const before = await runScheduledCheckin(ctx, {
    nowMs: Date.parse('2026-12-21T08:15:00+08:00'),
    randomFn: () => 0.5,
    sleepFn: async () => {},
  });
  assert.equal(before.skipped, true);
  assert.equal(before.reason, 'before_random_target');
  assert.equal(before.targetTime, '09:30');
  assert.equal(postCount, 0);

  const slept = [];
  const run = await runScheduledCheckin(ctx, {
    nowMs: Date.parse('2026-12-21T09:35:00+08:00'),
    randomFn: () => 0.5,
    sleepFn: async (ms) => { slept.push(ms); },
  });
  assert.equal(run.ok, true);
  assert.equal(postCount, 1);
  assert.deepEqual(slept, [7000]);

  const skippedAgain = await runScheduledCheckin(ctx, {
    nowMs: Date.parse('2026-12-21T10:00:00+08:00'),
    randomFn: () => 0.5,
    sleepFn: async () => {},
  });
  assert.equal(skippedAgain.skipped, true);
  assert.equal(skippedAgain.reason, 'already_checked_in');
  assert.equal(postCount, 1);
});

test('inspectDailyCacheValidity rejects corrupted lastSuccess and buildStatusWidget renders all 7 families with zero flex and Davflare badge', async () => {
  const nowMs = Date.parse('2026-12-21T09:30:00+08:00');
  assert.equal(inspectDailyCacheValidity({ ok: true, date: 'bad-date' }, null, nowMs).isValid, false);
  assert.equal(inspectDailyCacheValidity({ ok: false, date: '2026-12-21' }, null, nowMs).isValid, false);
  assert.equal(inspectDailyCacheValidity({ ok: true, date: '2026-12-21', at: new Date(nowMs - 1000).toISOString() }, null, nowMs).isValid, true);

  const storage = createStorage({
    'pdd.token': 'SECRET_PDD_TOK',
    'pdd.uid': '999888777',
    'pdd.anti_token': 'SECRET_ANTI_TOKEN_999999999999',
    'pdd.etag': 'SECRET_ETAG',
    'pdd.light_encrypt': 'SECRET_ENCRYPT',
    'pdd.last_success': { ok: true, date: '2026-12-21', at: new Date(nowMs - 60_000).toISOString(), status: 'success', message: '打卡成功 · 积分 125' },
    'pdd.last_stats': { point: 125, days: 4, lightCur: 2, lightTarget: 3 },
    'pdd.sync_status': 'synced',
  });
  const ctx = {
    env: { PDD_SYNC_CODE: 'egc_secret_code_123' },
    storage,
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
    const widget = await buildStatusWidget({ ...ctx, widgetFamily: family }, nowMs);
    assert.equal(widget.type, 'widget');
    assertNoFlex(widget);
    assert.equal(widget.refreshAfter, new Date('2026-12-22T00:05:00+08:00').toISOString());
    const serialized = JSON.stringify(widget);
    assert.doesNotMatch(serialized, /SECRET_PDD_TOK|999888777|SECRET_ANTI_TOKEN|SECRET_ETAG|SECRET_ENCRYPT|egc_secret_code_123/);
    if (family === 'systemMedium' || family === 'systemLarge' || family === 'systemSmall') {
      assert.match(serialized, /Davflare 已同步/);
    }
  }
});

test('http-status and http-checkin virtual pages render escaped HTML with second-level data date, JSON format, and cache reuse', async () => {
  const nowMs = Date.parse('2026-12-21T10:15:30+08:00');
  const savedNow = Date.now;
  Date.now = () => nowMs;
  try {
    const storage = createStorage({
      'pdd.token': 'SECRET_WEB_TOK',
      'pdd.uid': '123456',
      'pdd.last_success': {
        ok: true,
        date: '2026-12-21',
        at: '2026-12-21T02:14:25.000Z',
        status: 'success',
        message: '打卡成功 <script>alert(1)</script>',
      },
      'pdd.last_stats': { point: 200, days: 5 },
    });

    const htmlRes = await pddMain({
      env: { MODE: 'http-status' },
      storage,
      request: { url: 'https://m.pinduoduo.net/__egern/status', headers: { Accept: 'text/html' } },
      respond: (p) => p,
    });
    assert.equal(htmlRes.status, 200);
    assert.match(htmlRes.body, /<span class="k">数据日期<\/span><span class="v">\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}<\/span>/);
    assert.match(htmlRes.body, /2026-12-21 10:14:25/);
    assert.doesNotMatch(htmlRes.body, /<script>alert\(1\)<\/script>/);
    assert.doesNotMatch(htmlRes.body, /SECRET_WEB_TOK|123456/);

    let postCount = 0;
    const reuseRes = await pddMain({
      env: { MODE: 'http-checkin' },
      storage,
      request: { url: 'https://m.pinduoduo.net/__egern/checkin?format=json', headers: {} },
      http: { async post() { postCount += 1; throw new Error('should reuse cache'); } },
      respond: (p) => p,
    });
    assert.equal(postCount, 0);
    const parsed = JSON.parse(reuseRes.body);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.result.reusedCache, true);
  } finally {
    Date.now = savedNow;
  }
});

test('Davflare cross-device sync shares results across isolated devices, backfills once, and keeps lastSuccess on refresh failure', async () => {
  const nowMs = Date.parse('2026-12-21T09:40:00+08:00');
  const todayIso = new Date(nowMs - 30_000).toISOString();
  const syncCode = 'egc_pdd_test_code';
  const syncBaseUrl = 'https://davflare.anixuan.org';
  let serverRecord = null;
  let postCount = 0;
  let getCount = 0;

  const mockHttp = {
    async get(url, opts) {
      getCount += 1;
      assert.equal(new URL(url).searchParams.get('module'), 'pdd-checkin');
      assert.equal(opts.headers.Authorization, `Bearer ${syncCode}`);
      if (!serverRecord) return jsonResp(404, { ok: false });
      return jsonResp(200, { ok: true, meta: serverRecord.meta, data: serverRecord.data });
    },
    async post(url, opts) {
      postCount += 1;
      assert.equal(new URL(url).searchParams.get('module'), 'pdd-checkin');
      serverRecord = JSON.parse(opts.body);
      return jsonResp(200, { ok: true });
    },
  };

  // Device A has valid local success → one-time auto-backfill on scheduled run
  const phoneStorage = createStorage({
    'pdd.token': 'phone_tok',
    'pdd.uid': '888',
    'pdd.auth_updated_at': todayIso,
    'pdd.last_success': { ok: true, date: '2026-12-21', at: todayIso, status: 'success', message: '打卡成功 · 积分 300' },
    'pdd.last_stats': { point: 300, days: 6, lightCur: 1, lightTarget: 3 },
  });
  const phoneCtx = {
    env: { PDD_SYNC_CODE: syncCode, PDD_SYNC_URL: syncBaseUrl },
    storage: phoneStorage,
    http: mockHttp,
  };
  await runScheduledCheckin(phoneCtx, { nowMs });
  assert.equal(postCount, 1);
  await runScheduledCheckin(phoneCtx, { nowMs });
  assert.equal(postCount, 1); // dedup via pdd.last_synced_sig

  // Device B (empty isolated storage) pulls from Davflare and skips upstream PDD request
  const desktopStorage = createStorage();
  const desktopCtx = {
    env: { PDD_SYNC_CODE: syncCode, PDD_SYNC_URL: syncBaseUrl },
    storage: desktopStorage,
    http: mockHttp,
  };
  const desktopRun = await runScheduledCheckin(desktopCtx, { nowMs });
  assert.equal(desktopRun.skipped, true);
  assert.equal(desktopRun.reason, 'already_checked_in');
  assert.equal(desktopRun.fromRemoteCache, true);
  assert.equal(desktopStorage.get('pdd.token'), 'phone_tok');
  assert.equal(desktopStorage.getJSON('pdd.last_stats')?.point, 300);
  assert.ok(getCount >= 1);

  // Explicit pushRemoteCache followed by failed checkin retains lastSuccess
  const pushed = await pushRemoteCache(phoneCtx, phoneStorage.getJSON('pdd.last_success'), phoneStorage.getJSON('pdd.last_stats'), nowMs);
  assert.equal(pushed.uploaded, true);

  const prevSuccess = desktopStorage.getJSON('pdd.last_success');
  const failRes = await checkin({
    env: { PDD_LIGHT_ENABLED: 'false' },
    storage: desktopStorage,
    http: { async post() { return jsonResp(500, { success: false, error_msg: 'server down' }); } },
  }, { manual: true, nowMs: nowMs + 60_000, sleepFn: async () => {} });
  assert.equal(failRes.ok, false);
  assert.deepEqual(desktopStorage.getJSON('pdd.last_success'), prevSuccess);

  // 401 marks unauthorized gracefully
  const unauth = await pullRemoteCache({
    env: { PDD_SYNC_CODE: 'bad_code', PDD_SYNC_URL: syncBaseUrl },
    storage: createStorage(),
    http: { async get() { return jsonResp(401, { ok: false }); } },
  }, nowMs);
  assert.equal(unauth.unauthorized, true);
  assert.equal(unauth.used, false);
});

test('status separates credential validity (authExpired) from midnight rollover and recovers on auth_updated_at', async () => {
  const nowMs = Date.parse('2026-12-22T01:00:00+08:00');
  const expiredAuthStorage = createStorage({
    'pdd.token': 'old-tok',
    'pdd.uid': '12345',
    'pdd.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-22', ok: false, status: 'auth_expired', message: '拼多多登录态已失效' },
  });
  const expiredWidget = await buildStatusWidget({ env: {}, widgetFamily: 'systemMedium', storage: expiredAuthStorage }, nowMs);
  assert.match(JSON.stringify(expiredWidget), /已失效/);
  assert.match(JSON.stringify(expiredWidget), /登录失效/);

  const recoveredStorage = createStorage({
    'pdd.token': 'new-tok',
    'pdd.uid': '12345',
    'pdd.auth_updated_at': new Date(nowMs).toISOString(),
    'pdd.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-22', ok: false, status: 'auth_expired', message: '拼多多登录态已失效' },
  });
  const recoveredWidget = await buildStatusWidget({ env: {}, widgetFamily: 'systemMedium', storage: recoveredStorage }, nowMs);
  const authRow = recoveredWidget.children[1].children[1];
  assert.equal(authRow.children[0].text, '登录凭证');
  assert.equal(authRow.children[2].text, '完整');
  assert.equal(authRow.children[2].textColor.light, '#15803D');
});

test('pdd-checkin unified capture notifies on first capture and meaningful updates, ignores noise/invalid/bursts', async () => {
  const storage = createStorage();
  const notices = [];
  const ctx = { env: {}, storage, notify: (n) => notices.push(n) };
  const url = 'https://m.pinduoduo.net/proxy/api/api/brand-burberry/bybt_point/index?pdduid=10001';

  // 1) 首次完整抓取
  await captureRequest({
    ...ctx,
    request: {
      url,
      headers: {
        cookie: 'pdd_user_id=10001; foo=1',
        accesstoken: 'pdd_tok_1',
        'anti-token': '0ao_anti_token_long_enough_11111',
      },
    },
  });
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /抓取完成/);
  assert.doesNotMatch(JSON.stringify(notices), /pdd_tok_1/);

  // 2) 重复抓取（仅易变 anti-token / etag / 无关 Cookie 变化）静默
  await captureRequest({
    ...ctx,
    request: {
      url,
      headers: {
        cookie: 'foo=2; pdd_user_id=10001; bar=xyz',
        accesstoken: 'pdd_tok_1',
        etag: 'new_etag_999',
        'anti-token': '0ao_anti_token_long_enough_22222',
      },
    },
  });
  assert.equal(notices.length, 1);

  // 3) 短时间并发重复更新（含 Cookie 中 PDDAccessToken 轮换）只通知 1 次
  await Promise.all([
    captureRequest({ ...ctx, request: { url, headers: { cookie: 'PDDAccessToken=pdd_tok_2; pdd_user_id=10001' } } }),
    captureRequest({ ...ctx, request: { url, headers: { cookie: 'pdd_user_id=10001; PDDAccessToken=pdd_tok_2' } } }),
  ]);
  assert.equal(notices.length, 2);
  assert.match(notices[1].title, /已更新/);
  assert.equal(storage.get('pdd.token'), 'pdd_tok_2');
  assert.doesNotMatch(JSON.stringify(notices), /pdd_tok_2/);

  // 4) 无效/空凭证不覆盖已有数据且不误报
  await captureRequest({ ...ctx, request: { url: 'https://m.pinduoduo.net/proxy/api/other?pdduid=0', headers: { cookie: 'noise=1', accesstoken: '   ' } } });
  assert.equal(storage.get('pdd.token'), 'pdd_tok_2');
  assert.equal(storage.get('pdd.uid'), '10001');
  assert.equal(notices.length, 2);
});

test('pdd-checkin web status banner shows 已失效 on auth_expired and keeps valid on network error', async () => {
  const nowMs = Date.parse('2026-12-23T10:00:00+08:00');
  const statusUrl = 'https://m.pinduoduo.net/__egern/status';

  const expStore = createStorage({
    'pdd.token': 'tok_ok',
    'pdd.uid': '12345',
    'pdd.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'pdd.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'auth_expired', message: '拼多多登录态已失效' },
  });
  const expHtml = (await pddMain({ env: { MODE: 'http-status' }, storage: expStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body;
  assert.match(JSON.stringify(await buildStatusWidget({ env: {}, storage: expStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.match(expHtml, /登录态已失效，请重新抓取或登录/);

  const netStore = createStorage({
    'pdd.token': 'tok_ok',
    'pdd.uid': '12345',
    'pdd.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'pdd.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'risk_control', message: '风控拦截' },
  });
  const netHtml = (await pddMain({ env: { MODE: 'http-status' }, storage: netStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body;
  assert.doesNotMatch(JSON.stringify(await buildStatusWidget({ env: {}, storage: netStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.doesNotMatch(netHtml, /登录态已失效/);
});
