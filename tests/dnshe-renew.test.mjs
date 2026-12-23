import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import dnsheMain, {
  parseDnsheAuth,
  checkAndRenew,
  runScheduledCheckin,
  pushRemoteCache,
  buildStatusWidget,
  inspectDailyCacheValidity,
} from '../modules/dnshe-renew/dnshe-renew.js';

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

test('dnshe-renew manifest is zero-MITM and follows repo conventions', () => {
  const yaml = fs.readFileSync(path.join(REPO_ROOT, 'modules/dnshe-renew/dnshe-renew.yaml'), 'utf8');
  const js = fs.readFileSync(path.join(REPO_ROOT, 'modules/dnshe-renew/dnshe-renew.js'), 'utf8');
  assert.match(yaml, /^name:\s*"?DNSHE域名自动续期"?$/m);
  assert.match(yaml, /^author:\s*"?Yaniuan"?$/m);
  assert.doesNotMatch(yaml, /^mitm:/m);
  assert.match(yaml, /CHECKIN_CRON:\s*"\*\/5 8-10 \* \* \*"/);
  assert.match(yaml, /DNSHE_API_AUTH:/);
  assert.match(yaml, /DNSHE_SYNC_CODE:/);
  assert.equal([...yaml.matchAll(/script_url:/g)].length, 5);
  assert.doesNotMatch(js, /from\s+['"]node:|require\s*\(/);
});

test('parseDnsheAuth handles &, ;, and separate env vars', () => {
  assert.deepEqual(parseDnsheAuth({ env: { DNSHE_API_AUTH: 'k1&s1' } }), { key: 'k1', secret: 's1' });
  assert.deepEqual(parseDnsheAuth({ env: { DNSHE_API_AUTH: 'k2;s2' } }), { key: 'k2', secret: 's2' });
  assert.deepEqual(parseDnsheAuth({ env: { DNSHE_API_KEY: 'k3', DNSHE_API_SECRET: 's3' } }), { key: 'k3', secret: 's3' });
  assert.equal(parseDnsheAuth({ env: {} }), null);
});

test('dnshe-renew lists, renews expiring domains, skips never_expires/far/422, never uploads secrets to Davflare, and renders 7-family widgets & HTML', async () => {
  const nowMs = Date.parse('2026-12-22T09:20:45+08:00');
  const storage = createStorage();
  const env = {
    DNSHE_API_AUTH: 'dnshe_key_secret&dnshe_sec_secret',
    DNSHE_RENEW_DAYS: '30',
    DNSHE_SYNC_CODE: 'egc_dnshe_secret',
    DNSHE_SYNC_URL: 'https://davflare.anixuan.org',
  };

  const renewedIds = [];
  const uploadedBodies = [];
  const mockHttp = {
    async get(url, opts) {
      if (url.includes('davflare.anixuan.org')) return { status: 404, text: async () => '{}' };
      assert.equal(opts.headers['X-API-Key'], 'dnshe_key_secret');
      assert.equal(opts.headers['X-API-Secret'], 'dnshe_sec_secret');
      return {
        status: 200,
        text: async () => JSON.stringify({
          success: true,
          subdomains: [
            { id: 1, full_domain: 'a.dnshe.com', never_expires: 1, expires_at: '2026-12-25 00:00:00' },
            { id: 2, full_domain: 'b.dnshe.com', never_expires: 0, expires_at: '2027-06-01 00:00:00' },
            { id: 3, full_domain: 'c.dnshe.com', never_expires: 0, expires_at: '2027-01-01 00:00:00' },
            { id: 4, full_domain: 'd.dnshe.com', never_expires: 0, expires_at: '2027-01-05 00:00:00' },
          ],
        }),
      };
    },
    async post(url, opts) {
      if (url.includes('davflare.anixuan.org')) {
        uploadedBodies.push(opts.body);
        return { status: 200, text: async () => JSON.stringify({ ok: true }) };
      }
      const body = JSON.parse(opts.body);
      renewedIds.push(body.subdomain_id);
      if (body.subdomain_id === 3) {
        return { status: 200, text: async () => JSON.stringify({ success: true }) };
      }
      return { status: 422, text: async () => JSON.stringify({ success: false, error_code: 'renewal_not_yet_available' }) };
    },
  };

  const res = await checkAndRenew({ env, storage, http: mockHttp }, { manual: true, nowMs });
  assert.equal(res.ok, true);
  assert.deepEqual(renewedIds, [3, 4]);
  assert.equal(res.total, 4);
  assert.equal(res.renewed, 1);
  assert.equal(res.skipped, 3);
  assert.equal(res.failed, 0);

  // Davflare upload must NOT contain API Key/Secret or sync code
  assert.equal(uploadedBodies.length, 1);
  assert.doesNotMatch(uploadedBodies[0], /dnshe_key_secret|dnshe_sec_secret|egc_dnshe_secret/);

  // Direct pushRemoteCache check also strips API Key, API Secret, and sync code
  await pushRemoteCache({ env, storage, http: mockHttp }, { ...res, message: 'ok dnshe_key_secret dnshe_sec_secret' }, { total: 4, renewed: 1 }, nowMs);
  assert.equal(uploadedBodies.length, 2);
  assert.doesNotMatch(uploadedBodies[1], /dnshe_key_secret|dnshe_sec_secret|egc_dnshe_secret/);

  // Cache validity + scheduled skip
  assert.equal(inspectDailyCacheValidity({ ok: true, date: 'bad' }, null, nowMs).isValid, false);
  const skip = await runScheduledCheckin({ env, storage, http: mockHttp }, { nowMs });
  assert.equal(skip.skipped, true);
  assert.equal(skip.reason, 'already_checked_in');

  // Network error on list records ok:false and preserves prior lastSuccess
  const prevSuccess = storage.getJSON('dnshe.last_success');
  const netFail = await checkAndRenew(
    { env, storage, http: { async get() { throw new Error('network down dnshe_key_secret'); } } },
    { manual: true, nowMs: nowMs + 60_000 },
  );
  assert.equal(netFail.ok, false);
  assert.equal(netFail.status, 'network_error');
  assert.doesNotMatch(netFail.message, /dnshe_key_secret/);
  assert.deepEqual(storage.getJSON('dnshe.last_success'), prevSuccess);

  // Failed run (e.g. missing_auth) still uploads sanitized lastResult to Davflare with checkedIn:false
  const failUploads = [];
  const failStorage = createStorage();
  const failRes = await checkAndRenew(
    {
      env: { DNSHE_SYNC_CODE: 'egc_dnshe_fail_sync', DNSHE_SYNC_URL: 'https://davflare.anixuan.org' },
      storage: failStorage,
      http: {
        async post(url, opts) {
          failUploads.push(JSON.parse(opts.body));
          return { status: 200, text: async () => '{"ok":true}' };
        },
      },
    },
    { manual: true, nowMs },
  );
  assert.equal(failRes.ok, false);
  assert.equal(failRes.status, 'missing_auth');
  assert.equal(failUploads.length, 1);
  assert.equal(failUploads[0].meta.checkedIn, false);
  assert.equal(failUploads[0].meta.hasAuth, false);
  assert.equal(failUploads[0].data.lastResult.status, 'missing_auth');
  assert.doesNotMatch(JSON.stringify(failUploads[0]), /egc_dnshe_fail_sync/);

  // Cross-day local lastSuccess backfills once when status page runs
  const backfillUploads = [];
  const oldStorage = createStorage({
    'dnshe.last_success': { at: '2026-12-18T08:00:00.000Z', date: '2026-12-18', ok: true, status: 'success', message: '旧成功' },
    'dnshe.last_stats': { total: 2, renewed: 0, skipped: 2, failed: 0, minDaysLeft: 40 },
  });
  await buildStatusWidget({
    env,
    storage: oldStorage,
    http: {
      async get() { return { status: 404, text: async () => '{}' }; },
      async post(url, opts) { backfillUploads.push(JSON.parse(opts.body)); return { status: 200, text: async () => '{"ok":true}' }; },
    },
  }, nowMs);
  assert.equal(backfillUploads.length, 1);
  assert.equal(backfillUploads[0].data.lastSuccess.date, '2026-12-18');
  assert.equal(backfillUploads[0].meta.checkedIn, true);

  // Virtual HTML status & JSON pages
  const savedNow = Date.now;
  Date.now = () => nowMs;
  try {
    const html = await dnsheMain({
      env: { ...env, MODE: 'http-status' },
      storage,
      http: mockHttp,
      request: { url: 'http://dnshe-renew.egern/status', headers: { Accept: 'text/html' } },
      respond: (p) => p,
    });
    assert.equal(html.status, 200);
    assert.match(html.body, /数据日期/);
    assert.match(html.body, /2026-12-22 09:20:45/);
    assert.doesNotMatch(html.body, /dnshe_key_secret|dnshe_sec_secret|egc_dnshe_secret/);

    const jsonRes = await dnsheMain({
      env: { ...env, MODE: 'http-status' },
      storage,
      http: mockHttp,
      request: { url: 'http://dnshe-renew.egern/status?format=json', headers: {} },
      respond: (p) => p,
    });
    assert.equal(jsonRes.headers['Content-Type'], 'application/json; charset=utf-8');
    assert.doesNotMatch(jsonRes.body, /dnshe_key_secret|dnshe_sec_secret|egc_dnshe_secret/);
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
    const w = await buildStatusWidget({ env, storage, http: mockHttp, widgetFamily: fam }, nowMs);
    assert.equal(w.type, 'widget');
    assertNoFlex(w);
    const json = JSON.stringify(w);
    assert.doesNotMatch(json, /dnshe_key_secret|dnshe_sec_secret|egc_dnshe_secret/);
    if (fam.startsWith('system')) {
      assert.match(json, /Davflare/);
    }
  }
});

test('dnshe-renew widget and web consistently show 已失效 on auth_expired and keep valid on network error', async () => {
  const nowMs = Date.parse('2026-12-23T10:00:00+08:00');
  const statusUrl = 'http://dnshe-renew.egern/status';
  const env = { DNSHE_API_AUTH: 'k_demo&s_demo' };

  const expStore = createStorage({
    'dnshe.last_success': { at: new Date(nowMs - 86400_000).toISOString(), date: '2026-12-22', ok: true, status: 'success', message: '昨日正常' },
    'dnshe.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'auth_expired', message: 'HTTP 401' },
  });
  assert.match(JSON.stringify(await buildStatusWidget({ env, storage: expStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.match((await dnsheMain({ env: { ...env, MODE: 'http-status' }, storage: expStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body, /已失效/);

  const netStore = createStorage({
    'dnshe.last_success': { at: new Date(nowMs - 86400_000).toISOString(), date: '2026-12-22', ok: true, status: 'success', message: '昨日正常' },
    'dnshe.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'error', message: 'HTTP 502' },
  });
  assert.doesNotMatch(JSON.stringify(await buildStatusWidget({ env, storage: netStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.doesNotMatch((await dnsheMain({ env: { ...env, MODE: 'http-status' }, storage: netStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body, /已失效/);
});
