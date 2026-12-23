import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import ezvizMain, {
  parseEzvizAuth,
  captureSnapshot,
  pushRemoteCache,
  buildStatusWidget,
} from '../modules/ezviz-capture/ezviz-capture.js';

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

test('ezviz-capture manifest is zero-MITM and parseEzvizAuth handles &, ;, and separate env vars', () => {
  const yaml = fs.readFileSync(path.join(REPO_ROOT, 'modules/ezviz-capture/ezviz-capture.yaml'), 'utf8');
  const js = fs.readFileSync(path.join(REPO_ROOT, 'modules/ezviz-capture/ezviz-capture.js'), 'utf8');
  assert.match(yaml, /^name:\s*"?萤石定时抓拍"?$/m);
  assert.doesNotMatch(yaml, /^mitm:/m);
  assert.match(yaml, /CHECKIN_CRON:\s*"0 8-20\/2 \* \* \*"/);
  assert.equal([...yaml.matchAll(/script_url:/g)].length, 5);
  assert.doesNotMatch(js, /from\s+['"]node:|require\s*\(/);

  assert.deepEqual(parseEzvizAuth({ env: { EZVIZ_AUTH: 'k1&s1' } }), { appKey: 'k1', appSecret: 's1' });
  assert.deepEqual(parseEzvizAuth({ env: { EZVIZ_AUTH: 'k2;s2' } }), { appKey: 'k2', appSecret: 's2' });
  assert.deepEqual(parseEzvizAuth({ env: { EZVIZ_APP_KEY: 'k3', EZVIZ_APP_SECRET: 's3' } }), { appKey: 'k3', appSecret: 's3' });
  assert.equal(parseEzvizAuth({ env: {} }), null);
});

test('ezviz-capture fetches token -> device list -> capture, skips list with explicit serial, strips secrets in Davflare upload, and renders widgets & HTML', async () => {
  const nowMs = Date.parse('2026-12-22T10:00:25+08:00');
  const storage = createStorage();
  const env = {
    EZVIZ_AUTH: 'ez_key_secret&ez_sec_secret',
    EZVIZ_SYNC_CODE: 'egc_ez_secret',
    EZVIZ_SYNC_URL: 'https://davflare.anixuan.org',
  };

  const calls = [];
  const uploadedBodies = [];
  const mockHttp = {
    async get() { return { status: 404, text: async () => '{}' }; },
    async post(url, opts) {
      calls.push(url);
      if (url.includes('davflare.anixuan.org')) {
        uploadedBodies.push(opts.body);
        return { status: 200, text: async () => '{"ok":true}' };
      }
      if (url.includes('/api/lapp/token/get')) {
        return { status: 200, text: async () => JSON.stringify({ code: '200', data: { accessToken: 'ez_tok_secret', areaDomain: 'https://open.ys7.com' } }) };
      }
      if (url.includes('/api/lapp/device/list')) {
        return { status: 200, text: async () => JSON.stringify({ code: '200', data: [{ deviceSerial: 'OFF1', status: 0 }, { deviceSerial: 'CAM123', status: 1 }] }) };
      }
      if (url.includes('/api/lapp/device/capture')) {
        return { status: 200, text: async () => JSON.stringify({ code: '200', data: { picUrl: 'https://img.ys7.com/snap.jpg' } }) };
      }
      return { status: 404, text: async () => '{}' };
    },
  };

  const res = await captureSnapshot({ env, storage, http: mockHttp }, { manual: true, nowMs });
  assert.equal(res.ok, true);
  assert.equal(res.serial, 'CAM123');
  assert.equal(res.picUrl, 'https://img.ys7.com/snap.jpg');
  assert.ok(calls.some((u) => u.includes('/device/list')));
  assert.equal(uploadedBodies.length, 1);
  assert.doesNotMatch(uploadedBodies[0], /ez_key_secret|ez_sec_secret|ez_tok_secret|egc_ez_secret/);

  // Explicit serial skips /device/list
  const calls2 = [];
  const res2 = await captureSnapshot(
    {
      env: { ...env, EZVIZ_DEVICE_SERIAL: 'CUSTOM9' },
      storage,
      http: {
        async post(url, opts) {
          calls2.push(url);
          return mockHttp.post(url, opts);
        },
      },
    },
    { manual: true, nowMs: nowMs + 60_000 },
  );
  assert.equal(res2.ok, true);
  assert.equal(res2.serial, 'CUSTOM9');
  assert.equal(calls2.some((u) => u.includes('/device/list')), false);

  await pushRemoteCache({ env, storage, http: mockHttp }, { ...res2, message: 'err ez_key_secret ez_sec_secret' }, { serial: 'CUSTOM9', channelNo: '1', picUrl: 'https://img.ys7.com/snap.jpg' }, nowMs);
  assert.doesNotMatch(uploadedBodies[uploadedBodies.length - 1], /ez_key_secret|ez_sec_secret|egc_ez_secret/);

  // Virtual HTML & JSON status pages
  const savedNow = Date.now;
  Date.now = () => nowMs + 60_000;
  try {
    const html = await ezvizMain({
      env: { ...env, MODE: 'http-status' },
      storage,
      http: mockHttp,
      request: { url: 'http://ezviz-capture.egern/status', headers: { Accept: 'text/html' } },
      respond: (p) => p,
    });
    assert.equal(html.status, 200);
    assert.match(html.body, /数据日期/);
    assert.match(html.body, /https:\/\/img\.ys7\.com\/snap\.jpg/);
    assert.doesNotMatch(html.body, /ez_key_secret|ez_sec_secret|ez_tok_secret|egc_ez_secret/);
  } finally {
    Date.now = savedNow;
  }

  for (const fam of [
    'accessoryInline',
    'accessoryCircular',
    'accessoryRectangular',
    'systemSmall',
    'systemMedium',
    'systemLarge',
    'systemExtraLarge',
  ]) {
    const w = await buildStatusWidget({ env, storage, http: mockHttp, widgetFamily: fam }, nowMs);
    assert.equal(w.type, 'widget');
    assertNoFlex(w);
    const json = JSON.stringify(w);
    assert.doesNotMatch(json, /ez_key_secret|ez_sec_secret|ez_tok_secret|egc_ez_secret/);
    if (fam.startsWith('system')) {
      assert.match(json, /Davflare/);
    }
  }

  // Network error records ok:false without throwing or overwriting lastSuccess
  const prevSuccess = storage.getJSON('ezviz.last_success');
  const netFail = await captureSnapshot(
    { env, storage, http: { async post() { throw new Error('timeout ez_key_secret ez_sec_secret'); } } },
    { manual: true, nowMs: nowMs + 120_000 },
  );
  assert.equal(netFail.ok, false);
  assert.equal(netFail.status, 'network_error');
  assert.doesNotMatch(netFail.message, /ez_key_secret|ez_sec_secret/);
  assert.deepEqual(storage.getJSON('ezviz.last_success'), prevSuccess);

  // Cross-day local lastSuccess backfills once on status check
  const backfillUploads = [];
  await buildStatusWidget({
    env,
    storage: createStorage({
      'ezviz.last_success': { at: '2026-12-18T09:00:00.000Z', date: '2026-12-18', ok: true, status: 'success', message: '旧抓拍' },
      'ezviz.last_stats': { serial: 'CAM9', channelNo: '1', picUrl: 'https://img.ys7.com/a.jpg' },
    }),
    http: {
      async get() { return { status: 404, text: async () => '{}' }; },
      async post(_url, opts) { backfillUploads.push(JSON.parse(opts.body)); return { status: 200, text: async () => '{"ok":true}' }; },
    },
  }, nowMs);
  assert.equal(backfillUploads.length, 1);
  assert.equal(backfillUploads[0].data.lastSuccess.date, '2026-12-18');
  assert.equal(backfillUploads[0].meta.hasAuth, false);
});

test('ezviz-capture widget and web consistently show 已失效 on auth_expired and keep valid on network error', async () => {
  const nowMs = Date.parse('2026-12-23T10:00:00+08:00');
  const statusUrl = 'http://ezviz-capture.egern/status';
  const env = { EZVIZ_AUTH: 'ak_demo&sk_demo' };

  const expStore = createStorage({
    'ezviz.last_success': { at: new Date(nowMs - 86400_000).toISOString(), date: '2026-12-22', ok: true, status: 'success', message: '昨日已抓拍' },
    'ezviz.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'auth_expired', message: '换取 Token 失败' },
  });
  assert.match(JSON.stringify(await buildStatusWidget({ env, storage: expStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.match((await ezvizMain({ env: { ...env, MODE: 'http-status' }, storage: expStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body, /已失效/);

  const netStore = createStorage({
    'ezviz.last_success': { at: new Date(nowMs - 86400_000).toISOString(), date: '2026-12-22', ok: true, status: 'success', message: '昨日已抓拍' },
    'ezviz.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'network_error', message: '请求超时' },
  });
  assert.doesNotMatch(JSON.stringify(await buildStatusWidget({ env, storage: netStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.doesNotMatch((await ezvizMain({ env: { ...env, MODE: 'http-status' }, storage: netStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body, /已失效/);
});
