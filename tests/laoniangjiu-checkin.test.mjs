import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import lnjMain, {
  isQmaiOk,
  isQmaiAuthError,
  getRedeemableGoods,
  captureRequest,
  captureLoginResponse,
  checkin,
  runScheduledCheckin,
  buildStatusWidget,
  getStatusSnapshot,
  pullRemoteCache,
  pushRemoteCache,
} from '../modules/laoniangjiu-checkin/laoniangjiu-checkin.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const createStorage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return {
    get: (k) => (m.has(k) ? m.get(k) : null),
    set: (k, v) => m.set(k, String(v)),
    getJSON: (k) => (m.has(k) ? (typeof m.get(k) === 'string' ? JSON.parse(m.get(k)) : structuredClone(m.get(k))) : null),
    setJSON: (k, v) => m.set(k, structuredClone(v)),
  };
};
const assertNoFlex = (n) => {
  assert.equal(n.flex, undefined);
  if (Array.isArray(n.children)) n.children.forEach(assertNoFlex);
};

test('laoniangjiu-checkin manifest declares Qmai MITM hostnames, 8 scriptings, and body_required on login hook', () => {
  const yaml = fs.readFileSync(path.join(REPO_ROOT, 'modules/laoniangjiu-checkin/laoniangjiu-checkin.yaml'), 'utf8');
  assert.match(yaml, /webapi\.qmai\.cn/);
  assert.match(yaml, /qmwebapi\.qmai\.cn/);
  assert.match(yaml, /body_required:\s*true/);
  assert.match(yaml, /MODE:\s*"capture-login-response"/);
  assert.equal([...yaml.matchAll(/script_url:/g)].length, 8);
});

test('laoniangjiu-checkin captures request headers and login response, filters other mini-program appids, and deduplicates notices', async () => {
  const storage = createStorage();
  const notices = [];
  const ctx = { env: {}, storage, notify: (n) => notices.push(n) };
  const reqUrl = 'https://webapi.qmai.cn/web/cmk-center/sign/userSignStatistics';
  const loginUrl = 'https://qmwebapi.qmai.cn/web/account-center/oauth/mini-app-login';

  // 1) 其他企迈小程序（appid 不同）必须忽略
  await captureRequest({
    ...ctx,
    request: {
      url: reqUrl,
      headers: {
        Referer: 'https://servicewechat.com/wx0000000000000000/123/page-frame.html',
        'Qm-User-Token': 'other-miniapp-token-999',
        'store-id': '99999',
      },
    },
  });
  await captureLoginResponse({
    ...ctx,
    request: { url: loginUrl, headers: { Referer: 'https://servicewechat.com/wx0000000000000000/123/page-frame.html' } },
    response: { status: 200, text: async () => JSON.stringify({ status: true, code: 0, data: { token: 'other-resp-tok', store: { storeId: '88888' } } }) },
  });
  assert.equal(storage.getJSON('laoniangjiu.auth'), null);
  assert.equal(notices.length, 0);

  // 2) 首次请求头捕获（老娘舅 appid）
  await captureRequest({
    ...ctx,
    request: {
      url: reqUrl,
      headers: {
        Referer: 'https://servicewechat.com/wx6970ed1a10abf76e/346/page-frame.html',
        'Qm-User-Token': 'secret_lnj_tok_1',
        'store-id': '32091',
      },
    },
  });
  assert.equal(storage.getJSON('laoniangjiu.auth').token, 'secret_lnj_tok_1');
  assert.equal(storage.getJSON('laoniangjiu.auth').storeId, '32091');
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /抓取完成/);
  assert.doesNotMatch(JSON.stringify(notices), /secret_lnj_tok_1/);

  // 3) 重复抓取静默
  await captureRequest({
    ...ctx,
    request: {
      url: reqUrl,
      headers: { 'Qm-User-Token': 'secret_lnj_tok_1', 'store-id': '32091' },
    },
  });
  assert.equal(notices.length, 1);

  // 4) 短时间并发重复更新只通知 1 次（来自登录响应体）
  const body2 = JSON.stringify({ status: true, code: 0, data: { token: 'secret_lnj_tok_2', store: { storeId: 32092 } } });
  const [r1, r2] = await Promise.all([
    captureLoginResponse({
      ...ctx,
      request: { url: loginUrl, headers: { Referer: 'https://servicewechat.com/wx6970ed1a10abf76e/346/page-frame.html' } },
      response: { status: 200, text: async () => body2 },
    }),
    captureLoginResponse({
      ...ctx,
      request: { url: loginUrl, headers: { Referer: 'https://servicewechat.com/wx6970ed1a10abf76e/346/page-frame.html' } },
      response: { status: 200, text: async () => body2 },
    }),
  ]);
  assert.equal(r1.body, body2);
  assert.equal(r2.body, body2);
  assert.equal(notices.length, 2);
  assert.match(notices[1].title, /已更新/);
  assert.equal(storage.getJSON('laoniangjiu.auth').token, 'secret_lnj_tok_2');
  assert.equal(storage.getJSON('laoniangjiu.auth').storeId, '32092');
  assert.doesNotMatch(JSON.stringify(notices), /secret_lnj_tok_2/);

  // 5) 无效/空登录响应不覆盖已有有效数据且不误报
  await captureLoginResponse({
    ...ctx,
    request: { url: loginUrl, headers: {} },
    response: { status: 500, text: async () => JSON.stringify({ status: false, code: 500, data: { token: 'bad-tok' } }) },
  });
  await captureRequest({
    ...ctx,
    request: { url: reqUrl, headers: { 'Qm-User-Token': '   ' } },
  });
  assert.equal(storage.getJSON('laoniangjiu.auth').token, 'secret_lnj_tok_2');
  assert.equal(notices.length, 2);
});

test('laoniangjiu-checkin completes full sign-in, fallback points, paginated goods, widgets, and HTML without leaking token', async () => {
  assert.equal(isQmaiOk({ status: true, code: 0 }), true);
  assert.equal(isQmaiOk({ status: false, code: 0 }), false);
  assert.equal(isQmaiAuthError({ code: 9001 }), true);
  assert.equal(isQmaiAuthError({ message: '登录超时' }), true);
  assert.equal(isQmaiAuthError({ code: 500, message: '服务器繁忙' }, 500), false);

  const storage = createStorage({
    'laoniangjiu.auth': { token: 'secret_full_tok', storeId: '32090', appid: 'wx6970ed1a10abf76e' },
  });
  const notices = [];
  const nowMs = Date.parse('2026-12-24T09:15:00+08:00');
  let statsCalls = 0;
  let goodsPageCalls = [];

  const res = await checkin({
    env: {},
    storage,
    notify: (n) => notices.push(n),
    http: {
      async post(url, opts) {
        assert.equal(opts.headers['Qm-User-Token'], 'secret_full_tok');
        assert.equal(opts.headers['Qm-From'], 'wechat');
        assert.equal(opts.headers['Qm-From-Type'], 'catering');
        if (url.endsWith('/cmk-center/sign/userSignStatistics')) {
          statsCalls += 1;
          return {
            status: 200,
            text: async () => JSON.stringify({
              status: true,
              code: 0,
              data: statsCalls === 1 ? { signStatus: 0, signDays: 4 } : { signStatus: 1, signDays: 5 },
            }),
          };
        }
        if (url.endsWith('/cmk-center/sign/takePartInSign')) {
          return {
            status: 200,
            text: async () => JSON.stringify({
              status: true,
              code: 0,
              data: {
                rewardDetailList: [
                  { rewardType: 2, rewardName: '积分', sendNum: 10 },
                  { rewardType: 3, rewardName: '豆浆券', sendNum: 2 },
                ],
              },
            }),
          };
        }
        if (url.endsWith('/catering/crm/points-info')) {
          return { status: 200, text: async () => JSON.stringify({ status: false, code: 500, message: 'temp error' }) };
        }
        if (url.endsWith('/mall-apiserver/integral/user/points-info')) {
          return { status: 200, text: async () => JSON.stringify({ status: true, code: 0, data: { totalPoints: 120 } }) };
        }
        if (url.endsWith('/mall-apiserver/store/integral/list')) {
          return { status: 200, text: async () => JSON.stringify({ status: true, code: 0, data: [{ storeInfo: { storeId: '300111' } }] }) };
        }
        if (url.endsWith('/mall-apiserver/integral/item/goods')) {
          const body = JSON.parse(opts.body);
          goodsPageCalls.push(body.page);
          if (body.page === 1) {
            return {
              status: 200,
              text: async () => JSON.stringify({
                status: true,
                code: 0,
                data: {
                  total: 2,
                  data: [
                    { goodsName: '茶叶蛋券', pointsPrice: 50, remainStocks: 5 },
                  ],
                },
              }),
            };
          }
          return { status: 200, text: async () => JSON.stringify({ status: true, code: 0, data: { total: 2, data: [] } }) };
        }
        throw new Error(`Unexpected POST ${url}`);
      },
    },
  }, { manual: true, nowMs, sleepFn: async () => {} });

  assert.equal(res.ok, true);
  assert.equal(res.status, 'success');
  assert.equal(res.gain, 10);
  assert.equal(res.signDays, 5);
  assert.equal(res.points, 120);
  assert.equal(res.redeemableCount, 1);
  assert.equal(storage.getJSON('laoniangjiu.auth').shopId, '300111');
  assert.deepEqual(goodsPageCalls, [1, 2]);
  assert.match(res.message, /签到成功 \+10 积分/);
  assert.match(res.message, /豆浆券×2/);
  assert.match(res.message, /连续 5 天/);
  assert.match(res.message, /当前 120 积分/);
  assert.match(notices[0].body, /茶叶蛋券 50 积分/);
  assert.doesNotMatch(JSON.stringify(notices), /secret_full_tok/);

  // 验证可兑换过滤规则
  const filtered = getRedeemableGoods([
    { goodsName: '太贵', pointsPrice: 200, remainStocks: 5 },
    { goodsName: '售罄', pointsPrice: 10, remainStocks: 0 },
    { goodsName: '下架', pointsPrice: 10, remainStocks: 5, timeCycleExtraVo: { saleIng: false } },
    { goodsName: 'B', pointsPrice: 80, remainStocks: 2 },
    { goodsName: 'A', pointsPrice: 30, remainStocks: 1 },
  ], 120);
  assert.deepEqual(filtered.map((x) => x.goodsName), ['A', 'B']);

  const html = await lnjMain({
    env: { MODE: 'http-status' },
    storage,
    request: { url: 'https://webapi.qmai.cn/__egern/status', headers: { Accept: 'text/html' } },
    respond: (p) => p,
  });
  assert.match(html.body, /数据日期/);
  assert.match(html.body, /120积分/);
  assert.doesNotMatch(html.body, /secret_full_tok/);

  for (const fam of ['accessoryInline', 'accessoryCircular', 'accessoryRectangular', 'systemSmall', 'systemMedium', 'systemLarge', 'systemExtraLarge']) {
    const w = await buildStatusWidget({ env: { LNJ_SYNC_CODE: 'egc_lnj_secret' }, storage, widgetFamily: fam }, nowMs);
    assertNoFlex(w);
    assert.doesNotMatch(JSON.stringify(w), /secret_full_tok|egc_lnj_secret/);
  }
});

test('laoniangjiu-checkin handles already-signed responses (signStatus=1 and 已签 message)', async () => {
  const nowMs = Date.parse('2026-12-24T10:00:00+08:00');
  const s1 = createStorage({ 'laoniangjiu.auth': { token: 't1', storeId: '32090' } });
  const r1 = await checkin({
    env: { LNJ_CHECK_GOODS: 'false' },
    storage: s1,
    http: {
      async post(url) {
        if (url.endsWith('/userSignStatistics')) return { status: 200, text: async () => JSON.stringify({ status: true, code: 0, data: { signStatus: 1, signDays: 7 } }) };
        if (url.endsWith('/points-info')) return { status: 200, text: async () => JSON.stringify({ status: true, code: 0, data: { totalPoints: 88 } }) };
        throw new Error(`Unexpected ${url}`);
      },
    },
  }, { manual: true, nowMs, sleepFn: async () => {} });
  assert.equal(r1.ok, true);
  assert.equal(r1.status, 'already_signed');
  assert.equal(r1.alreadySignedIn, true);
  assert.equal(r1.points, 88);

  const s2 = createStorage({ 'laoniangjiu.auth': { token: 't2', storeId: '32090' } });
  const r2 = await checkin({
    env: { LNJ_CHECK_GOODS: 'false' },
    storage: s2,
    http: {
      async post(url) {
        if (url.endsWith('/userSignStatistics')) return { status: 200, text: async () => JSON.stringify({ status: true, code: 0, data: { signStatus: 0, signDays: 3 } }) };
        if (url.endsWith('/takePartInSign')) return { status: 200, text: async () => JSON.stringify({ status: false, code: 1001, message: '今日已签到' }) };
        if (url.endsWith('/points-info')) return { status: 200, text: async () => JSON.stringify({ status: true, code: 0, data: { totalPoints: 66 } }) };
        throw new Error(`Unexpected ${url}`);
      },
    },
  }, { manual: true, nowMs, sleepFn: async () => {} });
  assert.equal(r2.ok, true);
  assert.equal(r2.status, 'already_signed');
  assert.equal(r2.alreadySignedIn, true);
});

test('laoniangjiu-checkin widget and web consistently show 已失效 on auth_expired and keep valid on network error', async () => {
  const nowMs = Date.parse('2026-12-24T10:00:00+08:00');
  const authRecord = { token: 'secret_auth_test_tok', storeId: '32090' };

  // 1) 明确认证失效（code 9001）
  const expiredStore = createStorage({
    'laoniangjiu.auth': authRecord,
    'laoniangjiu.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
  });
  const expRes = await checkin({
    env: {},
    storage: expiredStore,
    http: {
      async post() {
        return { status: 200, text: async () => JSON.stringify({ status: false, code: 9001, message: '登录超时' }) };
      },
    },
  }, { manual: true, nowMs, sleepFn: async () => {} });
  assert.equal(expRes.ok, false);
  assert.equal(expRes.status, 'auth_expired');
  const expSnap = await getStatusSnapshot({ env: {}, storage: expiredStore }, nowMs);
  assert.equal(expSnap.authExpired, true);
  assert.equal(expSnap.authShortStatus, '已失效');
  const expWidget = await buildStatusWidget({ env: {}, storage: expiredStore, widgetFamily: 'systemMedium' }, nowMs);
  const expHtml = await lnjMain({
    env: { MODE: 'http-status' },
    storage: expiredStore,
    request: { url: 'https://webapi.qmai.cn/__egern/status', headers: { Accept: 'text/html' } },
    respond: (p) => p,
  });
  assert.match(JSON.stringify(expWidget), /已失效/);
  assert.match(expHtml.body, /登录态已失效，请重新抓取或登录/);
  assert.doesNotMatch(expHtml.body, /secret_auth_test_tok/);

  // 2) 网络错误不得将有效凭证误标为已失效
  const netErrStore = createStorage({
    'laoniangjiu.auth': authRecord,
    'laoniangjiu.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
  });
  const netRes = await checkin({
    env: {},
    storage: netErrStore,
    http: {
      async post() {
        throw new Error('network timeout');
      },
    },
  }, { manual: true, nowMs, sleepFn: async () => {} });
  assert.equal(netRes.ok, false);
  assert.equal(netRes.status, 'network_error');
  const netSnap = await getStatusSnapshot({ env: {}, storage: netErrStore }, nowMs);
  assert.equal(netSnap.authExpired, false);
  assert.equal(netSnap.authShortStatus, '完整');
});

test('laoniangjiu-checkin supports random schedule window and Davflare sync sanitization', async () => {
  const storage = createStorage({ 'laoniangjiu.auth': { token: 'tok_sched', storeId: '32090' } });
  const earlyNow = Date.parse('2026-12-24T08:01:00+08:00');
  const skipRes = await runScheduledCheckin({ env: { LNJ_RANDOM_WINDOW: '08-11' }, storage }, { nowMs: earlyNow, randomFn: () => 0.9, sleepFn: async () => {} });
  assert.equal(skipRes.skipped, true);
  assert.equal(skipRes.reason, 'before_random_target');

  let pushedBody = null;
  const syncCode = 'egc_lnj_sync_123';
  const pushRes = await pushRemoteCache(
    {
      env: { LNJ_SYNC_CODE: syncCode, LNJ_SYNC_URL: 'https://dav.example.com' },
      storage,
      http: {
        async post(url, opts) {
          assert.equal(url, 'https://dav.example.com/api/egern/sync?module=laoniangjiu-checkin');
          pushedBody = JSON.parse(opts.body);
          return { status: 200, text: async () => '{"ok":true}' };
        },
      },
    },
    { at: new Date(earlyNow).toISOString(), date: '2026-12-24', ok: true, status: 'success', message: `ok ${syncCode}` },
    { signDays: 2, points: 50, shopId: '292098' },
    earlyNow,
  );
  assert.equal(pushRes.uploaded, true);
  assert.doesNotMatch(pushedBody.data.lastSuccess.message, /egc_lnj_sync_123/);

  const freshStore = createStorage();
  const pullRes = await pullRemoteCache(
    {
      env: { LNJ_SYNC_CODE: syncCode, LNJ_SYNC_URL: 'https://dav.example.com' },
      storage: freshStore,
      http: {
        async get() {
          return {
            status: 200,
            text: async () => JSON.stringify({
              ok: true,
              data: {
                version: 1,
                lastSuccess: { at: new Date(earlyNow).toISOString(), date: '2026-12-24', ok: true, message: '签到成功' },
                lastStats: { signDays: 2, points: 50 },
                auth: { token: 'synced_tok', storeId: '32090' },
                authUpdatedAt: new Date(earlyNow).toISOString(),
              },
            }),
          };
        },
      },
    },
    earlyNow,
  );
  assert.equal(pullRes.used, true);
  assert.equal(pullRes.updatedLocal, true);
  assert.equal(freshStore.getJSON('laoniangjiu.auth').token, 'synced_tok');
  assert.equal(freshStore.getJSON('laoniangjiu.last_stats').points, 50);
});
