import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import leigodMain, {
  extractTokenFromCookie,
  captureRequest,
  captureResponse,
  pauseAccount,
  pushRemoteCache,
  buildStatusWidget,
} from '../modules/leigod-pause/leigod-pause.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const createStorage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return {
    get: (k) => (m.has(k) ? m.get(k) : null),
    set: (k, v) => m.set(k, v),
    getJSON: (k) => (m.has(k) ? (typeof m.get(k) === 'string' ? JSON.parse(m.get(k)) : structuredClone(m.get(k))) : null),
    setJSON: (k, v) => m.set(k, structuredClone(v)),
  };
};
const assertNoFlex = (n) => {
  assert.equal(n.flex, undefined);
  if (Array.isArray(n.children)) n.children.forEach(assertNoFlex);
};

test('leigod-pause manifest follows repo conventions and is pure ESM JS', () => {
  const yaml = fs.readFileSync(path.join(REPO_ROOT, 'modules/leigod-pause/leigod-pause.yaml'), 'utf8');
  const js = fs.readFileSync(path.join(REPO_ROOT, 'modules/leigod-pause/leigod-pause.js'), 'utf8');
  assert.match(yaml, /^name:\s*"?雷神加速器定时暂停"?$/m);
  assert.match(yaml, /^author:\s*"?Yaniuan"?$/m);
  assert.match(yaml, /CHECKIN_CRON:\s*"0 3 \* \* \*"/);
  assert.match(yaml, /webapi\.leigod\.com/);
  assert.equal([...yaml.matchAll(/script_url:/g)].length, 8);
  assert.doesNotMatch(js, /from\s+['"]node:|require\s*\(/);
  assert.equal(extractTokenFromCookie('foo=1; account_token=tok_abc; bar=2'), 'tok_abc');
});

test('leigod-pause captures token, handles noop/active->pause->verify/auth_expired, strips secrets in Davflare upload, and renders widgets & HTML', async () => {
  const storage = createStorage();
  await captureRequest({
    env: {},
    storage,
    request: { url: 'https://webapi.leigod.com/api/user/info', body: JSON.stringify({ account_token: 'tok_req_secret' }) },
  });
  assert.equal(storage.get('leigod.account_token'), 'tok_req_secret');

  await captureResponse({
    env: {},
    storage,
    request: { url: 'https://webapi.leigod.com/wap/login/bind' },
    response: { text: async () => JSON.stringify({ code: 0, data: { login_info: { account_token: 'tok_resp_secret' } } }) },
  });
  assert.equal(storage.get('leigod.account_token'), 'tok_resp_secret');

  const nowMs = Date.parse('2026-12-22T03:00:15+08:00');
  const uploadedBodies = [];
  const env = { LEIGOD_SYNC_CODE: 'egc_lg_secret', LEIGOD_SYNC_URL: 'https://davflare.anixuan.org' };

  // 1) Active -> pause -> verify paused
  let infoCalls = 0;
  const activeHttp = {
    async get() { return { status: 404, text: async () => '{}' }; },
    async post(url, opts) {
      if (url.includes('davflare.anixuan.org')) {
        uploadedBodies.push(opts.body);
        return { status: 200, text: async () => '{"ok":true}' };
      }
      if (url.includes('/api/user/info')) {
        infoCalls += 1;
        return { status: 200, text: async () => JSON.stringify({ code: 0, data: { pause_status_id: infoCalls === 1 ? 0 : 1, last_pause_time: 123 } }) };
      }
      if (url.includes('/api/user/pause')) {
        return { status: 200, text: async () => JSON.stringify({ code: 0, msg: 'OK' }) };
      }
      return { status: 404, text: async () => '{}' };
    },
  };
  const pausedRes = await pauseAccount({ env, storage, http: activeHttp }, { manual: true, nowMs });
  assert.equal(pausedRes.ok, true);
  assert.equal(pausedRes.status, 'paused');
  assert.equal(uploadedBodies.length, 1);
  assert.doesNotMatch(uploadedBodies[0], /tok_resp_secret|egc_lg_secret/);

  // Direct pushRemoteCache redacts account_token if present in message
  await pushRemoteCache({ env, storage, http: activeHttp }, { ...pausedRes, message: 'ok tok_resp_secret' }, { paused: true }, nowMs);
  assert.doesNotMatch(uploadedBodies[1], /tok_resp_secret|egc_lg_secret/);

  // 2) Already paused noop
  const noopHttp = {
    async post(url) {
      if (url.includes('davflare.anixuan.org')) return { status: 200, text: async () => '{"ok":true}' };
      return { status: 200, text: async () => JSON.stringify({ code: 0, data: { pause_status_id: 1 } }) };
    },
  };
  const noopRes = await pauseAccount({ env, storage, http: noopHttp }, { manual: false, nowMs });
  assert.equal(noopRes.ok, true);
  assert.equal(noopRes.status, 'already_paused');

  // 3) Auth expired handling
  const expHttp = {
    async post() { return { status: 200, text: async () => JSON.stringify({ code: 400006, msg: '登录已过期' }) }; },
  };
  const expRes = await pauseAccount({ env, storage, http: expHttp }, { manual: true, nowMs });
  assert.equal(expRes.ok, false);
  assert.equal(expRes.status, 'auth_expired');

  // Virtual HTML & JSON status pages
  const savedNow = Date.now;
  Date.now = () => nowMs;
  try {
    const html = await leigodMain({
      env: { ...env, MODE: 'http-status' },
      storage,
      http: activeHttp,
      request: { url: 'https://webapi.leigod.com/__egern/status', headers: { Accept: 'text/html' } },
      respond: (p) => p,
    });
    assert.equal(html.status, 200);
    assert.match(html.body, /数据日期/);
    assert.match(html.body, /2026-12-22 03:00:15/);
    assert.doesNotMatch(html.body, /tok_resp_secret|egc_lg_secret/);
  } finally {
    Date.now = savedNow;
  }

  // 7-family widgets: zero flex, Davflare badge, zero secret leaks
  for (const fam of [
    'accessoryInline',
    'accessoryCircular',
    'accessoryRectangular',
    'systemSmall',
    'systemMedium',
    'systemLarge',
    'systemExtraLarge',
  ]) {
    const w = await buildStatusWidget({ env, storage, http: activeHttp, widgetFamily: fam }, nowMs);
    assert.equal(w.type, 'widget');
    assertNoFlex(w);
    const json = JSON.stringify(w);
    assert.doesNotMatch(json, /tok_resp_secret|egc_lg_secret/);
    if (fam.startsWith('system')) {
      assert.match(json, /Davflare/);
    }
  }

  // Network error records ok:false without throwing or overwriting lastSuccess
  const prevSuccess = storage.getJSON('leigod.last_success');
  const netFail = await pauseAccount(
    { env: {}, storage, http: { async post() { throw new Error('ECONNRESET tok_resp_secret'); } } },
    { manual: true, nowMs: nowMs + 60_000 },
  );
  assert.equal(netFail.ok, false);
  assert.equal(netFail.status, 'network_error');
  assert.doesNotMatch(netFail.message, /tok_resp_secret/);
  assert.deepEqual(storage.getJSON('leigod.last_success'), prevSuccess);

  // Failed run uploads sanitized lastResult (checkedIn:false, hasAuth:false, no token)
  const failUploads = [];
  await pauseAccount(
    {
      env: { LEIGOD_SYNC_CODE: 'egc_lg_fail', LEIGOD_SYNC_URL: 'https://davflare.anixuan.org' },
      storage: createStorage(),
      http: { async post(_url, opts) { failUploads.push(JSON.parse(opts.body)); return { status: 200, text: async () => '{"ok":true}' }; } },
    },
    { manual: true, nowMs },
  );
  assert.equal(failUploads.length, 1);
  assert.equal(failUploads[0].meta.checkedIn, false);
  assert.equal(failUploads[0].meta.hasAuth, false);
  assert.equal(failUploads[0].data.lastResult.status, 'missing_auth');
});

test('leigod-pause unified capture notifies on first capture and token updates, ignores identical/invalid/bursts', async () => {
  const storage = createStorage();
  const notices = [];
  const ctx = { env: {}, storage, notify: (n) => notices.push(n) };
  const url = 'https://webapi.leigod.com/api/user/info';

  // 1) 首次抓取
  await captureRequest({ ...ctx, request: { url, headers: { Cookie: 'account_token=lg_tok_1; other=a' } } });
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /抓取完成/);
  assert.doesNotMatch(JSON.stringify(notices), /lg_tok_1/);

  // 2) 重复抓取（无关 Cookie 变化）静默
  await captureRequest({ ...ctx, request: { url, headers: { Cookie: 'other=b; account_token=lg_tok_1' } } });
  assert.equal(notices.length, 1);

  // 3) 短时间并发重复更新只通知 1 次
  await Promise.all([
    captureResponse({ ...ctx, request: { url }, response: { text: async () => JSON.stringify({ data: { account_token: 'lg_tok_2' } }) } }),
    captureResponse({ ...ctx, request: { url }, response: { text: async () => JSON.stringify({ data: { account_token: 'lg_tok_2' } }) } }),
  ]);
  assert.equal(notices.length, 2);
  assert.match(notices[1].title, /已更新/);
  assert.equal(storage.get('leigod.account_token'), 'lg_tok_2');
  assert.doesNotMatch(JSON.stringify(notices), /lg_tok_2/);

  // 4) 无效/空值不覆盖且不误报
  await captureResponse({ ...ctx, request: { url }, response: { text: async () => JSON.stringify({ data: { account_token: '   ' } }) } });
  await captureRequest({ ...ctx, request: { url, headers: { Cookie: 'other=c' } } });
  assert.equal(storage.get('leigod.account_token'), 'lg_tok_2');
  assert.equal(notices.length, 2);
});

test('leigod-pause widget and web consistently show 已失效 on auth_expired and keep valid on network error', async () => {
  const nowMs = Date.parse('2026-12-23T10:00:00+08:00');
  const statusUrl = 'https://webapi.leigod.com/__egern/status';

  const expStore = createStorage({
    'leigod.account_token': 'lg_ok',
    'leigod.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'leigod.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'auth_expired', message: '凭证过期' },
  });
  assert.match(JSON.stringify(await buildStatusWidget({ env: {}, storage: expStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.match((await leigodMain({ env: { MODE: 'http-status' }, storage: expStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body, /已失效.*重新抓取或登录/);

  const netStore = createStorage({
    'leigod.account_token': 'lg_ok',
    'leigod.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'leigod.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'error', message: '网络超时' },
  });
  assert.doesNotMatch(JSON.stringify(await buildStatusWidget({ env: {}, storage: netStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.doesNotMatch((await leigodMain({ env: { MODE: 'http-status' }, storage: netStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body, /已失效/);
});
