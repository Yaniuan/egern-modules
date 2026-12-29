import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import wbMain, {
  decodeJwtPayload,
  tokenExpiresAtMs,
  parseEnvCredentials,
  runCheckin,
  getStatusSnapshot,
  buildWidgetFromSnapshot,
  computeRefreshAfter,
} from '../modules/workbuddy-checkin/workbuddy-checkin.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

const NOW_ISO = '2026-12-29T01:30:00.000Z'; // 2026-12-29 09:30:00 UTC+8
const NOW_MS = Date.parse(NOW_ISO);

function makeJwt(expSec) {
  const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'demo_user', exp: expSec })}.demo_sig_value_0123456789`;
}

const FRESH_TOKEN = makeJwt(Math.floor(NOW_MS / 1000) + 3600);
const EXPIRING_TOKEN = makeJwt(Math.floor(NOW_MS / 1000) + 60); // 1 min left -> triggers proactive refresh
const ROTATED_TOKEN = makeJwt(Math.floor(NOW_MS / 1000) + 7200);
const DEMO_REFRESH = 'demo_refresh_token_placeholder_0123456789abcdef';
const DEMO_REFRESH_2 = 'demo_refresh_token_rotated_fedcba9876543210';
const DEMO_SYNC_CODE = 'egc_demo_workbuddy_123';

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
  };
}

function assertWidgetRules(node, family, isRoot = true) {
  assert.equal(node.flex, undefined, `flex forbidden (${family})`);
  assert.equal(node.justifyContent, undefined, `justifyContent forbidden (${family})`);
  if (node.type === 'stack') {
    assert.ok(node.direction === 'row' || node.direction === 'column');
    assert.notEqual(node.alignItems, 'baseline');
    if (family.startsWith('accessory')) {
      assert.equal(node.backgroundColor, undefined);
      assert.equal(node.borderRadius, undefined);
      assert.equal(node.borderWidth, undefined);
    }
  }
  if (node.type === 'image') {
    assert.notEqual(node.resizeMode, 'fill');
    assert.equal(typeof node.height, 'number');
  }
  if (node.type === 'widget' && isRoot && family.startsWith('accessory')) {
    assert.equal(node.backgroundColor, undefined);
  }
  if (Array.isArray(node.children)) {
    for (const c of node.children) assertWidgetRules(c, family, false);
  }
}

test('workbuddy-checkin YAML is zero-MITM with versionless README import URL', () => {
  const yaml = fs.readFileSync(path.join(REPO_ROOT, 'modules/workbuddy-checkin/workbuddy-checkin.yaml'), 'utf8');
  const readme = fs.readFileSync(path.join(REPO_ROOT, 'modules/workbuddy-checkin/README.md'), 'utf8');
  assert.match(yaml, /^name: "WorkBuddy 每日签到"$/m);
  assert.match(yaml, /^author: "Yaniuan"$/m);
  assert.doesNotMatch(yaml, /^mitm:/m);
  assert.match(yaml, /CHECKIN_CRON: "\*\/5 8-10 \* \* \*"/);
  assert.match(yaml, /WORKBUDDY_TOKEN:/);
  assert.match(yaml, /WORKBUDDY_REFRESH_TOKEN:/);
  assert.match(yaml, /WORKBUDDY_SYNC_CODE:/);
  assert.doesNotMatch(readme, /\.yaml\?v=/);
});

test('JWT decoder and credential parser support raw, Bearer prefix, and JSON paste', () => {
  const expSec = Math.floor(NOW_MS / 1000) + 1800;
  const tok = makeJwt(expSec);
  assert.equal(decodeJwtPayload(tok)?.sub, 'demo_user');
  assert.equal(tokenExpiresAtMs(tok), expSec * 1000);
  assert.equal(decodeJwtPayload('not-a-jwt'), null);

  assert.equal(parseEnvCredentials({ env: { WORKBUDDY_TOKEN: `Bearer ${tok}` } }).token, tok);
  const fromJson = parseEnvCredentials({
    env: {
      WORKBUDDY_TOKEN: JSON.stringify({
        accessToken: tok,
        refreshToken: DEMO_REFRESH,
        uid: 'u_123',
        enterpriseId: 'ent_9',
        domain: 'copilot.tencent.com',
      }),
    },
  });
  assert.equal(fromJson.token, tok);
  assert.equal(fromJson.refreshToken, DEMO_REFRESH);
  assert.equal(fromJson.uid, 'u_123');
  assert.equal(fromJson.enterpriseId, 'ent_9');
});

test('two-stage checkin happy path fetches credits summary', async () => {
  const storage = createStorage();
  const calls = [];
  const res = await runCheckin({
    env: { WORKBUDDY_TOKEN: FRESH_TOKEN, WORKBUDDY_UID: 'u_1', WORKBUDDY_ENTERPRISE_ID: 'ent_1' },
    storage,
    notify: () => {},
    http: {
      async post(url, opts) {
        calls.push([url, opts.headers]);
        if (url.endsWith('/checkin-status')) {
          return { status: 200, body: JSON.stringify({ code: 0, data: { today_checked_in: false, streak_days: 4 } }) };
        }
        if (url.endsWith('/daily-checkin')) {
          return { status: 200, body: JSON.stringify({ code: 0, data: { credit: 10, streak_days: 5 } }) };
        }
        if (url.endsWith('/get-user-resource-summary')) {
          return { status: 200, body: JSON.stringify({ code: 0, data: { Packages: [{ CycleRemainCapacity: 120.5 }, { CycleRemainCapacity: 30 }] } }) };
        }
        throw new Error(`unexpected ${url}`);
      },
    },
  }, { nowMs: NOW_MS });

  assert.equal(res.ok, true);
  assert.equal(res.status, 'success');
  assert.match(res.message, /\+10 额度/);
  assert.match(res.message, /连续 5 天/);
  assert.match(res.message, /剩余 150\.5/);
  assert.equal(calls.length, 3);
  assert.equal(calls[0][1]['x-user-id'], 'u_1');
  assert.equal(calls[0][1]['x-enterprise-id'], 'ent_1');
  assert.equal(calls[0][1]['x-tenant-id'], 'ent_1');
  assert.deepEqual(storage.getJSON('workbuddy.last_stats'), { totalLeft: 150.5, credit: 10, streakDays: 5 });
});

test('idempotent already checked in skips daily-checkin and handles HTTP 400 code 10001', async () => {
  const storage = createStorage();
  let dailyCalls = 0;
  const r1 = await runCheckin({
    env: { WORKBUDDY_TOKEN: FRESH_TOKEN },
    storage,
    notify: () => {},
    http: {
      async post(url) {
        if (url.endsWith('/checkin-status')) return { status: 200, body: '{"code":0,"data":{"today_checked_in":true,"streak_days":6}}' };
        if (url.endsWith('/daily-checkin')) { dailyCalls += 1; throw new Error('must skip'); }
        return { status: 200, body: '{"code":0,"data":{"Packages":[]}}' };
      },
    },
  }, { nowMs: NOW_MS });
  assert.equal(r1.ok, true);
  assert.equal(r1.status, 'already_checked_in');
  assert.equal(dailyCalls, 0);

  const r2 = await runCheckin({
    env: { WORKBUDDY_TOKEN: FRESH_TOKEN },
    storage: createStorage(),
    notify: () => {},
    http: {
      async post(url) {
        if (url.endsWith('/checkin-status')) return { status: 200, body: '{"code":0,"data":{"today_checked_in":false,"streak_days":6}}' };
        if (url.endsWith('/daily-checkin')) return { status: 400, body: '{"code":10001,"msg":"今天已签到"}' };
        return { status: 200, body: '{"code":0,"data":{"Packages":[]}}' };
      },
    },
  }, { nowMs: NOW_MS });
  assert.equal(r2.ok, true);
  assert.equal(r2.status, 'already_checked_in');
});

test('proactive JWT refresh persists rotated tokens and 401 fallback retries once', async () => {
  const storage = createStorage();
  let refreshHdrs = null;
  let statusAuth = null;
  const res = await runCheckin({
    env: { WORKBUDDY_TOKEN: EXPIRING_TOKEN, WORKBUDDY_REFRESH_TOKEN: DEMO_REFRESH },
    storage,
    notify: () => {},
    http: {
      async post(url, opts) {
        if (url.endsWith('/token/refresh')) {
          refreshHdrs = opts.headers;
          return {
            status: 200,
            body: JSON.stringify({ code: 0, data: { accessToken: ROTATED_TOKEN, refreshToken: DEMO_REFRESH_2, domain: 'copilot.tencent.com' } }),
          };
        }
        if (url.endsWith('/checkin-status')) {
          statusAuth = opts.headers.authorization;
          return { status: 200, body: '{"code":0,"data":{"today_checked_in":true,"streak_days":2}}' };
        }
        return { status: 200, body: '{"code":0,"data":{"Packages":[{"CycleRemainCapacity":88}]}}' };
      },
    },
  }, { nowMs: NOW_MS });

  assert.equal(res.ok, true);
  assert.equal(refreshHdrs['x-refresh-token'], DEMO_REFRESH);
  assert.equal(refreshHdrs['x-auth-refresh-source'], 'plugin');
  assert.equal(refreshHdrs.authorization, `Bearer ${EXPIRING_TOKEN}`);
  assert.equal(statusAuth, `Bearer ${ROTATED_TOKEN}`);
  assert.equal(storage.get('workbuddy.access_token'), ROTATED_TOKEN);
  assert.equal(storage.get('workbuddy.refresh_token'), DEMO_REFRESH_2);

  // 401 fallback forced refresh retry
  const s401 = createStorage();
  let statusAttempts = 0;
  const r401 = await runCheckin({
    env: { WORKBUDDY_TOKEN: FRESH_TOKEN, WORKBUDDY_REFRESH_TOKEN: DEMO_REFRESH },
    storage: s401,
    notify: () => {},
    http: {
      async post(url) {
        if (url.endsWith('/checkin-status')) {
          statusAttempts += 1;
          if (statusAttempts === 1) return { status: 401, body: '{"code":401}' };
          return { status: 200, body: '{"code":0,"data":{"today_checked_in":true,"streak_days":3}}' };
        }
        if (url.endsWith('/token/refresh')) {
          return { status: 200, body: JSON.stringify({ code: 0, data: { accessToken: ROTATED_TOKEN } }) };
        }
        return { status: 200, body: '{"code":0,"data":{"Packages":[]}}' };
      },
    },
  }, { nowMs: NOW_MS });
  assert.equal(r401.ok, true);
  assert.equal(statusAttempts, 2);
});

test('error classification distinguishes 401 auth_expired, 403 network_error, and missing_auth', async () => {
  const sMiss = createStorage();
  const rMiss = await runCheckin({ env: {}, storage: sMiss, notify: () => {}, http: {} }, { nowMs: NOW_MS });
  assert.equal(rMiss.status, 'missing_auth');

  // HTTP 401 without refresh token -> auth_expired
  const s401 = createStorage();
  const r401 = await runCheckin({
    env: { WORKBUDDY_TOKEN: FRESH_TOKEN },
    storage: s401,
    notify: () => {},
    http: { async post() { return { status: 401, body: '{"msg":"unauthorized"}' }; } },
  }, { nowMs: NOW_MS });
  assert.equal(r401.status, 'auth_expired');
  const snap401 = await getStatusSnapshot({ env: { WORKBUDDY_TOKEN: FRESH_TOKEN }, storage: s401 }, NOW_MS);
  assert.equal(snap401.authExpired, true);
  assert.equal(snap401.badgeLabel, '登录失效');

  // HTTP 403 -> network_error (upstream edge block, NOT auth_expired!)
  const s403 = createStorage();
  const r403 = await runCheckin({
    env: { WORKBUDDY_TOKEN: FRESH_TOKEN },
    storage: s403,
    notify: () => {},
    http: { async post() { return { status: 403, body: '{"msg":"blocked"}' }; } },
  }, { nowMs: NOW_MS });
  assert.equal(r403.status, 'network_error');
  const snap403 = await getStatusSnapshot({ env: { WORKBUDDY_TOKEN: FRESH_TOKEN }, storage: s403 }, NOW_MS);
  assert.equal(snap403.authExpired, false);
  assert.equal(snap403.badgeLabel, '签到异常');
});

test('Scheme A scheduling, Davflare sanitized sync, HTML redaction, and 7-family widgets', async () => {
  const storage = createStorage();
  let syncBody = '';
  const r = await runCheckin({
    env: { WORKBUDDY_TOKEN: FRESH_TOKEN, WORKBUDDY_REFRESH_TOKEN: DEMO_REFRESH, WORKBUDDY_SYNC_CODE: DEMO_SYNC_CODE },
    storage,
    notify: () => {},
    http: {
      async post(url, opts) {
        if (url.includes('/api/egern/sync')) {
          syncBody = opts.body;
          return { status: 200, body: '{"ok":true}' };
        }
        if (url.endsWith('/checkin-status')) return { status: 200, body: '{"code":0,"data":{"today_checked_in":true,"streak_days":7}}' };
        return { status: 200, body: '{"code":0,"data":{"Packages":[{"CycleRemainCapacity":200}]}}' };
      },
    },
  }, { nowMs: NOW_MS });
  assert.equal(r.ok, true);
  assert.doesNotMatch(syncBody, new RegExp(FRESH_TOKEN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.doesNotMatch(syncBody, new RegExp(DEMO_REFRESH));
  assert.doesNotMatch(syncBody, new RegExp(DEMO_SYNC_CODE));
  assert.equal(JSON.parse(syncBody).meta.summary, '余200 · 连7天');

  // Already checked in today skips scheduled run
  const skip = await wbMain({ env: { MODE: 'checkin' }, storage, _nowMs: NOW_MS });
  assert.equal(skip.skipped, true);
  assert.equal(skip.reason, 'already_checked_in');

  // HTML page redacts all tokens
  const html = await wbMain({
    env: { MODE: 'http-status', WORKBUDDY_TOKEN: FRESH_TOKEN, WORKBUDDY_REFRESH_TOKEN: DEMO_REFRESH, WORKBUDDY_SYNC_CODE: DEMO_SYNC_CODE },
    storage,
    _nowMs: NOW_MS,
    request: { url: 'http://workbuddy-checkin.egern/status', headers: { accept: 'text/html' } },
    respond: (p) => p,
  });
  assert.match(html.body, /200/);
  assert.doesNotMatch(html.body, new RegExp(DEMO_REFRESH));
  assert.doesNotMatch(html.body, new RegExp(DEMO_SYNC_CODE));

  // All 7 widget families
  const snap = await getStatusSnapshot({ env: { WORKBUDDY_TOKEN: FRESH_TOKEN, WORKBUDDY_SYNC_CODE: DEMO_SYNC_CODE }, storage }, NOW_MS);
  for (const fam of ['systemSmall', 'systemMedium', 'systemLarge', 'systemExtraLarge', 'accessoryInline', 'accessoryCircular', 'accessoryRectangular']) {
    const w = buildWidgetFromSnapshot(snap, fam, NOW_MS);
    assert.equal(w.type, 'widget');
    assertWidgetRules(w, fam);
  }
  assert.equal(computeRefreshAfter(NOW_MS, snap), '2026-12-29T16:05:00.000Z');
});
