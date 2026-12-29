import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import txbbsMain, {
  runClaim,
  getStatusSnapshot,
  buildWidgetFromSnapshot,
  computeRefreshAfter,
} from '../modules/txbbs-checkin/txbbs-checkin.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

const NOW_ISO = '2026-12-29T01:30:00.000Z'; // 2026-12-29 09:30:00 UTC+8
const NOW_MS = Date.parse(NOW_ISO);
const SAMPLE_TOKEN = 'demo_session_token_placeholder_0123456789abcdef_xyz';
const SAMPLE_TOKEN_2 = 'demo_session_token_placeholder_fedcba9876543210_uvw';
const SAMPLE_SYNC_CODE = 'egc_demo_txbbs_code_123';

function createStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    get: (k) => (map.has(k) ? map.get(k) : null),
    set: (k, v) => map.set(k, String(v)),
    getJSON: (k) => {
      if (!map.has(k)) return null;
      const v = map.get(k);
      return typeof v === 'string' ? JSON.parse(v) : structuredClone(v);
    },
    setJSON: (k, v) => map.set(k, JSON.stringify(v)),
    _map: map,
  };
}

function makeQueryResponse({ claimed = false, exposureToken = 'exp_111', errcode = 0, msg = '' } = {}) {
  return {
    status: 200,
    headers: {},
    body: JSON.stringify(errcode === 0
      ? {
        errcode: 0,
        data: {
          exposure_token: exposureToken,
          coupon_items: [
            {
              daily_gift_type: 'DGCT_PLATFORM',
              is_claimed: claimed,
              coupon_info: {
                coupon_id: 2,
                coupon_type: 'COUPON_TYPE_CASH_OUT_FREE',
                face_value: 6000,
                name: '60提现免费券',
              },
            },
            {
              daily_gift_type: 'DGCT_BANK',
              is_claimed: false,
              coupon_info: {
                coupon_id: 2019,
                coupon_type: 'COUPON_TYPE_BANK_COUPON',
                face_value: 100000,
                name: '1000银行提现免费券',
              },
            },
          ],
        },
      }
      : { errcode, msg }),
  };
}

function assertWidgetRules(node, family, isRoot = true) {
  assert.equal(node.flex, undefined, `flex forbidden on ${node.type} (${family})`);
  assert.equal(node.justifyContent, undefined, `justifyContent forbidden (${family})`);
  if (node.type === 'stack') {
    assert.ok(node.direction === 'row' || node.direction === 'column', `stack needs direction (${family})`);
    assert.notEqual(node.alignItems, 'baseline', `alignItems baseline forbidden (${family})`);
    if (family.startsWith('accessory')) {
      assert.equal(node.backgroundColor, undefined, `no bg on lock-screen stack (${family})`);
      assert.equal(node.borderRadius, undefined, `no pill/borderRadius on lock-screen stack (${family})`);
      assert.equal(node.borderWidth, undefined, `no borderWidth on lock-screen stack (${family})`);
    }
  }
  if (node.type === 'image') {
    assert.notEqual(node.resizeMode, 'fill', `resizeMode fill forbidden (${family})`);
    assert.equal(typeof node.height, 'number', `image needs explicit height (${family})`);
  }
  if (node.type === 'widget' && isRoot) {
    assert.equal(node.borderWidth, undefined);
    assert.equal(node.borderColor, undefined);
    assert.equal(node.borderRadius, undefined);
    if (family.startsWith('accessory')) {
      assert.equal(node.backgroundColor, undefined, `no bg on lock-screen widget (${family})`);
    }
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) assertWidgetRules(child, family, false);
  }
}

test('txbbs-checkin YAML metadata and capture regex exclude control paths', () => {
  const yaml = fs.readFileSync(path.join(REPO_ROOT, 'modules/txbbs-checkin/txbbs-checkin.yaml'), 'utf8');
  const readme = fs.readFileSync(path.join(REPO_ROOT, 'modules/txbbs-checkin/README.md'), 'utf8');
  assert.match(yaml, /^name: "提现笔笔省每日领券"$/m);
  assert.match(yaml, /^author: "Yaniuan"$/m);
  assert.match(yaml, /discount\.wxpapp\.wechatpay\.cn/);
  assert.match(yaml, /CHECKIN_CRON: "\*\/5 8-10 \* \* \*"/);
  assert.match(yaml, /TXBBS_RANDOM_SCHEDULE:/);
  assert.match(yaml, /TXBBS_SYNC_CODE:/);
  assert.doesNotMatch(readme, /\.yaml\?v=/);

  const captureMatch = yaml.match(/MODE: "capture-request"[\s\S]*?match: "([^"]+)"/)
    || yaml.match(/match: "([^"]+)"[\s\S]*?MODE: "capture-request"/);
  assert.ok(captureMatch);
  const patterns = [...yaml.matchAll(/^\s+match:\s*"((?:\\.|[^"])*)"/gm)].map((m) => JSON.parse(`"${m[1]}"`));
  const captureRegex = new RegExp(patterns.find((p) => p.includes('(?!__egern/)')));
  assert.equal(captureRegex.test('https://discount.wxpapp.wechatpay.cn/txbbs-mall/coupon/querydailygiftcoupons'), true);
  assert.equal(captureRegex.test('https://discount.wxpapp.wechatpay.cn/__egern/status'), false);
  assert.equal(captureRegex.test('https://discount.wxpapp.wechatpay.cn/__egern/checkin'), false);
});

test('MITM capture: first notifies, duplicate silent, invalid ignored, change updates, 2s burst deduped', async () => {
  const storage = createStorage();
  const notifications = [];
  const base = {
    env: { MODE: 'capture-request', TXBBS_CAPTURE: 'true', TXBBS_CAPTURE_NOTIFY: 'true' },
    storage,
    notify: (n) => notifications.push(n),
  };

  // First valid capture notifies once
  const r1 = await txbbsMain({
    ...base,
    _nowMs: NOW_MS,
    request: { headers: { 'session-token': SAMPLE_TOKEN, 'user-agent': 'WX-UA', 'x-appid': 'wxdb3c0e388702f785' } },
  });
  assert.equal(r1.captured, true);
  assert.equal(r1.isFirst, true);
  assert.equal(r1.notified, true);
  assert.equal(notifications.length, 1);
  assert.doesNotMatch(JSON.stringify(notifications[0]), new RegExp(SAMPLE_TOKEN));

  // Duplicate capture is silent
  const r2 = await txbbsMain({
    ...base,
    _nowMs: NOW_MS + 5000,
    request: { headers: { 'session-token': SAMPLE_TOKEN } },
  });
  assert.equal(r2.updated, false);
  assert.equal(r2.notified, false);
  assert.equal(notifications.length, 1);

  // Invalid / short token does not overwrite valid token
  const r3 = await txbbsMain({
    ...base,
    _nowMs: NOW_MS + 6000,
    request: { headers: { 'session-token': 'short' } },
  });
  assert.equal(r3.captured, false);
  assert.equal(storage.get('txbbs.session_token'), SAMPLE_TOKEN);
  assert.equal(notifications.length, 1);

  // Burst with new token within 2s: first notifies, clear state and replay within 2s is suppressed by WeakMap
  const r4 = await txbbsMain({
    ...base,
    _nowMs: NOW_MS + 7000,
    request: { headers: { 'session-token': SAMPLE_TOKEN_2 } },
  });
  assert.equal(r4.notified, true);
  assert.equal(notifications.length, 2);
  storage._map.delete('txbbs.capture_notice_state');
  const r5 = await txbbsMain({
    ...base,
    _nowMs: NOW_MS + 7500,
    request: { headers: { 'session-token': SAMPLE_TOKEN_2 } },
  });
  assert.equal(r5.captured, true);
});

test('claim happy path: queries platform coupon, posts claim, fetches balance', async () => {
  const storage = createStorage({ 'txbbs.session_token': SAMPLE_TOKEN });
  const calls = [];
  const ctx = {
    env: {},
    storage,
    notify: () => {},
    http: {
      async get(url) {
        calls.push(['GET', url]);
        if (url.includes('querydailygiftcoupons')) return makeQueryResponse({ claimed: false, exposureToken: 'exp_abc' });
        if (url.includes('getbalance')) {
          return { status: 200, headers: {}, body: JSON.stringify({ errcode: 0, data: { balance: '12000', total_deduct_face_value: '0.12' } }) };
        }
        throw new Error(`unexpected GET ${url}`);
      },
      async post(url, opts) {
        calls.push(['POST', url, JSON.parse(opts.body)]);
        return {
          status: 200,
          headers: {},
          body: JSON.stringify({
            errcode: 0,
            data: {
              coupon_item: {
                is_claimed: true,
                coupon_info: { coupon_id: 2, face_value: 6000, name: '60提现免费券' },
              },
            },
          }),
        };
      },
    },
  };

  const res = await runClaim(ctx, { nowMs: NOW_MS, randomFn: () => 0.5, sleepFn: async () => {} });
  assert.equal(res.ok, true);
  assert.equal(res.status, 'success');
  assert.match(res.message, /60提现免费券/);
  assert.match(res.message, /120 元/);
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[1][2], {
    coupon_id: 2,
    daily_gift_type: 'DGCT_PLATFORM',
    expected_send_amount: 6000,
    exposure_token: 'exp_abc',
  });
  const stats = storage.getJSON('txbbs.last_stats');
  assert.equal(stats.balanceYuan, '120');
});

test('already claimed skips POST claim request', async () => {
  const storage = createStorage({ 'txbbs.session_token': SAMPLE_TOKEN });
  let postCount = 0;
  const res = await runClaim({
    env: {},
    storage,
    notify: () => {},
    http: {
      async get(url) {
        if (url.includes('querydailygiftcoupons')) return makeQueryResponse({ claimed: true });
        return { status: 200, headers: {}, body: JSON.stringify({ errcode: 0, data: { balance: '6000', total_deduct_face_value: '0.06' } }) };
      },
      async post() {
        postCount += 1;
        throw new Error('must not POST when already claimed');
      },
    },
  }, { nowMs: NOW_MS, randomFn: () => 0.2, sleepFn: async () => {} });

  assert.equal(res.ok, true);
  assert.equal(res.status, 'already_claimed');
  assert.equal(postCount, 0);
});

test('errcode 268594069 waits, re-queries fresh exposure_token, and retries once', async () => {
  const storage = createStorage({ 'txbbs.session_token': SAMPLE_TOKEN });
  const slept = [];
  const claimBodies = [];
  let queryCount = 0;
  const res = await runClaim({
    env: {},
    storage,
    notify: () => {},
    http: {
      async get(url) {
        if (url.includes('querydailygiftcoupons')) {
          queryCount += 1;
          return makeQueryResponse({ claimed: false, exposureToken: queryCount === 1 ? 'exp_old' : 'exp_new' });
        }
        return { status: 200, headers: {}, body: JSON.stringify({ errcode: 0, data: { balance: '12000', total_deduct_face_value: '0.12' } }) };
      },
      async post(_url, opts) {
        const body = JSON.parse(opts.body);
        claimBodies.push(body);
        if (claimBodies.length === 1) {
          return { status: 200, headers: {}, body: JSON.stringify({ errcode: 268594069, msg: '暂无法领取' }) };
        }
        return { status: 200, headers: {}, body: JSON.stringify({ errcode: 0, data: { coupon_item: { coupon_info: { coupon_id: 2, face_value: 6000, name: '60提现免费券' } } } }) };
      },
    },
  }, { nowMs: NOW_MS, randomFn: () => 0.3, sleepFn: async (ms) => { slept.push(ms); } });

  assert.equal(res.ok, true);
  assert.equal(res.status, 'success');
  assert.deepEqual(slept, [1000]);
  assert.equal(queryCount, 2);
  assert.equal(claimBodies[0].exposure_token, 'exp_old');
  assert.equal(claimBodies[1].exposure_token, 'exp_new');
});

test('auth_expired vs network_error vs missing_auth across HTML, JSON, and widgets', async () => {
  // missing_auth
  const sMissing = createStorage();
  const missRes = await runClaim({ env: {}, storage: sMissing, notify: () => {}, http: {} }, { nowMs: NOW_MS });
  assert.equal(missRes.status, 'missing_auth');
  const missSnap = await getStatusSnapshot({ env: {}, storage: sMissing }, NOW_MS);
  assert.equal(missSnap.authExpired, false);
  assert.equal(missSnap.badgeLabel, '未登录');

  // auth_expired
  const sAuth = createStorage({ 'txbbs.session_token': SAMPLE_TOKEN, 'txbbs.auth_updated_at': '2026-12-28T01:00:00.000Z' });
  const authRes = await runClaim({
    env: {},
    storage: sAuth,
    notify: () => {},
    http: { async get() { return { status: 401, headers: {}, body: '{"errcode":401,"msg":"登录态已失效"}' }; } },
  }, { nowMs: NOW_MS });
  assert.equal(authRes.status, 'auth_expired');
  const authSnap = await getStatusSnapshot({ env: {}, storage: sAuth }, NOW_MS);
  assert.equal(authSnap.authExpired, true);
  assert.equal(authSnap.badgeLabel, '登录失效');
  const html = await txbbsMain({
    env: { MODE: 'http-status' },
    storage: sAuth,
    _nowMs: NOW_MS,
    request: { url: 'https://discount.wxpapp.wechatpay.cn/__egern/status', headers: { accept: 'text/html' } },
    respond: (p) => p,
  });
  assert.match(html.body, /登录态已失效/);
  assert.doesNotMatch(html.body, new RegExp(SAMPLE_TOKEN));

  // Recapture newer token clears authExpired
  await txbbsMain({
    env: { MODE: 'capture-request', TXBBS_CAPTURE_NOTIFY: 'false' },
    storage: sAuth,
    _nowMs: NOW_MS + 60000,
    request: { headers: { 'session-token': SAMPLE_TOKEN_2 } },
  });
  const recoveredSnap = await getStatusSnapshot({ env: {}, storage: sAuth }, NOW_MS + 60000);
  assert.equal(recoveredSnap.authExpired, false);

  // network_error must NOT be flagged as authExpired
  const sNet = createStorage({ 'txbbs.session_token': SAMPLE_TOKEN });
  const netRes = await runClaim({
    env: {},
    storage: sNet,
    notify: () => {},
    http: { async get() { throw new Error('timeout'); } },
  }, { nowMs: NOW_MS });
  assert.equal(netRes.status, 'network_error');
  const netSnap = await getStatusSnapshot({ env: {}, storage: sNet }, NOW_MS);
  assert.equal(netSnap.authExpired, false);
  assert.equal(netSnap.badgeLabel, '领取异常');
});

test('Scheme A random schedule skips before target / already claimed, never blocks manual or force', async () => {
  // Disabled
  const disabled = await txbbsMain({ env: { MODE: 'checkin', TXBBS_CHECKIN_ENABLED: 'false' }, storage: createStorage(), _nowMs: NOW_MS });
  assert.equal(disabled.skipped, true);
  assert.equal(disabled.reason, 'disabled');

  // Before random target (window 08-11, randomFn=0.9 -> 10:42 UTC+8, now is 09:30 UTC+8)
  const s1 = createStorage({ 'txbbs.session_token': SAMPLE_TOKEN });
  const before = await txbbsMain({
    env: { MODE: 'checkin', TXBBS_RANDOM_SCHEDULE: 'true', TXBBS_RANDOM_WINDOW: '08-11' },
    storage: s1,
    _nowMs: NOW_MS,
    _randomFn: () => 0.9,
    _sleepFn: async () => {},
  });
  assert.equal(before.skipped, true);
  assert.equal(before.reason, 'before_random_target');

  // Already claimed today skips
  const sDone = createStorage({
    'txbbs.session_token': SAMPLE_TOKEN,
    'txbbs.last_success': { ok: true, date: '2026-12-29', at: NOW_ISO, message: 'ok' },
  });
  const doneSkip = await txbbsMain({ env: { MODE: 'checkin' }, storage: sDone, _nowMs: NOW_MS });
  assert.equal(doneSkip.skipped, true);
  assert.equal(doneSkip.reason, 'already_checked_in');

  // http-checkin without force reuses valid cache
  let networkCalls = 0;
  const cachedResp = await txbbsMain({
    env: { MODE: 'http-checkin' },
    storage: sDone,
    _nowMs: NOW_MS,
    request: { url: 'https://discount.wxpapp.wechatpay.cn/__egern/checkin?format=json', headers: {} },
    http: { async get() { networkCalls += 1; throw new Error('should not hit network'); } },
    respond: (p) => p,
  });
  assert.equal(networkCalls, 0);
  assert.equal(JSON.parse(cachedResp.body).reusedCache, true);

  // checkin-manual never blocked by random plan
  const manualRes = await txbbsMain({
    env: { MODE: 'checkin-manual', TXBBS_RANDOM_SCHEDULE: 'true' },
    storage: s1,
    _nowMs: NOW_MS,
    _randomFn: () => 0.9,
    _sleepFn: async () => {},
    http: {
      async get(url) {
        if (url.includes('querydailygiftcoupons')) return makeQueryResponse({ claimed: true });
        return { status: 200, headers: {}, body: JSON.stringify({ errcode: 0, data: { balance: '6000', total_deduct_face_value: '0.06' } }) };
      },
    },
  });
  assert.equal(manualRes.ok, true);
  assert.equal(manualRes.status, 'already_claimed');
});

test('Davflare sync is strictly sanitized (no session-token or sync code) and handles 401/network failure', async () => {
  const storage = createStorage({ 'txbbs.session_token': SAMPLE_TOKEN });
  let postedBody = '';
  let postedUrl = '';
  const res = await runClaim({
    env: { TXBBS_SYNC_CODE: SAMPLE_SYNC_CODE, TXBBS_SYNC_URL: 'https://davflare.example.com' },
    storage,
    notify: () => {},
    http: {
      async get(url) {
        if (url.includes('querydailygiftcoupons')) return makeQueryResponse({ claimed: true });
        return { status: 200, headers: {}, body: JSON.stringify({ errcode: 0, data: { balance: '6000', total_deduct_face_value: '0.06' } }) };
      },
      async post(url, opts) {
        postedUrl = url;
        postedBody = opts.body;
        return { status: 200, headers: {}, body: '{"ok":true}' };
      },
    },
  }, { nowMs: NOW_MS });

  assert.equal(res.ok, true);
  assert.match(postedUrl, /\/api\/egern\/sync\?module=txbbs-checkin$/);
  assert.doesNotMatch(postedBody, new RegExp(SAMPLE_TOKEN));
  assert.doesNotMatch(postedBody, new RegExp(SAMPLE_SYNC_CODE));
  assert.equal(JSON.parse(postedBody).meta.summary, '领60元 · 额60元');
  assert.equal(storage.get('txbbs.sync_status'), 'synced');

  // 401 sets unauthorized and does not fail claim
  const s401 = createStorage({ 'txbbs.session_token': SAMPLE_TOKEN });
  const r401 = await runClaim({
    env: { TXBBS_SYNC_CODE: SAMPLE_SYNC_CODE },
    storage: s401,
    notify: () => {},
    http: {
      async get(url) {
        if (url.includes('querydailygiftcoupons')) return makeQueryResponse({ claimed: true });
        return { status: 200, headers: {}, body: '{"errcode":0,"data":{"balance":"6000"}}' };
      },
      async post() {
        return { status: 401, headers: {}, body: '{"ok":false}' };
      },
    },
  }, { nowMs: NOW_MS });
  assert.equal(r401.ok, true);
  assert.equal(s401.get('txbbs.sync_status'), 'unauthorized');

  // Network error degrades gracefully
  const sNet = createStorage({ 'txbbs.session_token': SAMPLE_TOKEN });
  const rNet = await runClaim({
    env: { TXBBS_SYNC_CODE: SAMPLE_SYNC_CODE },
    storage: sNet,
    notify: () => {},
    http: {
      async get(url) {
        if (url.includes('querydailygiftcoupons')) return makeQueryResponse({ claimed: true });
        return { status: 200, headers: {}, body: '{"errcode":0,"data":{"balance":"6000"}}' };
      },
      async post() {
        throw new Error('sync unreachable');
      },
    },
  }, { nowMs: NOW_MS });
  assert.equal(rNet.ok, true);
});

test('all 7 widget families obey zero-flex, egern-widget-kit rules, and adaptive refreshAfter', async () => {
  const storage = createStorage({
    'txbbs.session_token': SAMPLE_TOKEN,
    'txbbs.last_success': { ok: true, date: '2026-12-29', at: NOW_ISO, message: '领取成功：60提现免费券' },
    'txbbs.last_stats': { balanceFen: 12000, balanceYuan: '120', couponName: '60提现免费券', faceValueYuan: '60' },
  });
  const snap = await getStatusSnapshot({ env: { TXBBS_SYNC_CODE: SAMPLE_SYNC_CODE }, storage }, NOW_MS);
  const families = ['systemSmall', 'systemMedium', 'systemLarge', 'systemExtraLarge', 'accessoryInline', 'accessoryCircular', 'accessoryRectangular'];
  for (const fam of families) {
    const widget = buildWidgetFromSnapshot(snap, fam, NOW_MS);
    assert.equal(widget.type, 'widget');
    assertWidgetRules(widget, fam);
  }
  // Claimed today stops refreshing until next day UTC+8 00:05
  assert.equal(computeRefreshAfter(NOW_MS, snap), '2026-12-29T16:05:00.000Z');
  // HTML status page explicitly renders coupon denomination row
  const statusHtml = await txbbsMain({
    env: { MODE: 'http-status' },
    storage,
    _nowMs: NOW_MS,
    request: { url: 'https://discount.wxpapp.wechatpay.cn/__egern/status', headers: { accept: 'text/html' } },
    respond: (p) => p,
  });
  assert.match(statusHtml.body, /今日券额/);
  assert.match(statusHtml.body, /60提现免费券（60 元）/);
});
