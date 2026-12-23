import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import neteaseMain, {
  aes128CbcEncrypt,
  weapiParams,
  extractNeteaseCookie,
  captureRequest,
  checkin,
  runScheduledCheckin,
  buildStatusWidget,
  inspectDailyCacheValidity,
} from '../modules/netease-checkin/netease-checkin.js';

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

test('netease-checkin manifest follows repo conventions and AES-128-CBC / weapi matches Node crypto', () => {
  const yaml = fs.readFileSync(path.join(REPO_ROOT, 'modules/netease-checkin/netease-checkin.yaml'), 'utf8');
  const js = fs.readFileSync(path.join(REPO_ROOT, 'modules/netease-checkin/netease-checkin.js'), 'utf8');
  assert.match(yaml, /^name:\s*"?网易云音乐自动签到"?$/m);
  assert.match(yaml, /^author:\s*"?Yaniuan"?$/m);
  assert.match(yaml, /CHECKIN_CRON:\s*"\*\/5 8-10 \* \* \*"/);
  assert.match(yaml, /NETEASE_RANDOM_SCHEDULE:/);
  assert.match(yaml, /NETEASE_SYNC_CODE:/);
  assert.match(yaml, /music\.163\.com/);
  assert.equal([...yaml.matchAll(/script_url:/g)].length, 7);
  assert.doesNotMatch(js, /from\s+['"]node:|require\s*\(/);

  // Cross-verify pure-JS AES-128-CBC against Node crypto.createCipheriv
  const presetKey = Buffer.from('0CoJUm6Qyw8W8jud');
  const iv = Buffer.from('0102030405060708');
  const payload = { type: 0, note: '网易云测试' };
  const secret = 'AbCdEf1234567890';
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');

  const pureFirst = Buffer.from(aes128CbcEncrypt(plaintext, presetKey, iv));
  const c1 = crypto.createCipheriv('aes-128-cbc', presetKey, iv);
  const nodeFirst = Buffer.concat([c1.update(plaintext), c1.final()]);
  assert.deepEqual(pureFirst, nodeFirst);

  const c2 = crypto.createCipheriv('aes-128-cbc', Buffer.from(secret), iv);
  const nodeSecond = Buffer.concat([c2.update(Buffer.from(nodeFirst.toString('base64'))), c2.final()]).toString('base64');

  const out = weapiParams(payload, secret);
  assert.equal(out.params, nodeSecond);
  assert.equal(out.encSecKey.length, 256);
  assert.match(out.encSecKey, /^[0-9a-f]{256}$/);

  assert.deepEqual(extractNeteaseCookie('Cookie: MUSIC_U=u1; __csrf=c1; os=pc'), {
    musicU: 'u1',
    csrf: 'c1',
    fullCookie: 'MUSIC_U=u1; __csrf=c1; os=pc',
  });
});

test('netease-checkin captures MUSIC_U, falls back to minimal cookie, handles web 403 degradation, renders 7-family widgets & HTML', async () => {
  const storage = createStorage();
  await captureRequest({
    env: {},
    storage,
    request: { url: 'https://music.163.com/weapi/nuser/account/get', headers: { Cookie: 'MUSIC_U=music_u_secret; __csrf=csrf_secret; P_INFO=foo|bar' } },
  });
  assert.equal(storage.getJSON('netease.cookies').musicU, 'music_u_secret');
  assert.equal(storage.getJSON('netease.cookies').csrf, 'csrf_secret');

  const nowMs = Date.parse('2026-12-22T09:12:34+08:00');
  const calls = [];
  const mockHttp = {
    async post(url, opts) {
      calls.push({ url, cookie: opts.headers.Cookie });
      if (url.includes('/weapi/nuser/account/get')) {
        if (opts.headers.Cookie.includes('P_INFO=')) {
          return { status: 200, text: async () => JSON.stringify({ code: 301 }) };
        }
        return { status: 200, text: async () => JSON.stringify({ code: 200, profile: { nickname: 'Alice' } }) };
      }
      if (url.includes('/weapi/point/dailyTask')) {
        // First call mobile (200 +5), second call web (403 risk control -> graceful degradation)
        const taskCalls = calls.filter((c) => c.url.includes('/dailyTask')).length;
        if (taskCalls === 1) return { status: 200, text: async () => JSON.stringify({ code: 200, point: 5 }) };
        return { status: 403, text: async () => JSON.stringify({ code: 403, msg: 'risk' }) };
      }
      if (url.includes('/weapi/pointmall/user/sign')) {
        return { status: 200, text: async () => JSON.stringify({ code: 200, data: { sign: true, yunbeiNum: 10 } }) };
      }
      return { status: 404, text: async () => '{}' };
    },
  };

  const res = await checkin({ env: {}, storage, http: mockHttp }, { manual: true, nowMs });
  assert.equal(res.ok, true);
  assert.equal(storage.getJSON('netease.last_stats').yunbeiNum, 10);
  assert.equal(storage.getJSON('netease.last_stats').webDone, false);
  assert.match(res.message, /网页:风控跳过/);
  assert.match(res.message, /云贝:\+10云贝/);
  assert.equal(calls.filter((c) => c.url.includes('/account/get')).length, 2);

  assert.equal(inspectDailyCacheValidity({ ok: true, date: 'bad' }, null, nowMs).isValid, false);
  const skip = await runScheduledCheckin({ env: {}, storage }, { nowMs });
  assert.equal(skip.skipped, true);
  assert.equal(skip.reason, 'already_checked_in');

  const savedNow = Date.now;
  Date.now = () => nowMs;
  try {
    const html = await neteaseMain({
      env: { MODE: 'http-status' },
      storage,
      request: { url: 'https://music.163.com/__egern/status', headers: { Accept: 'text/html' } },
      respond: (p) => p,
    });
    assert.equal(html.status, 200);
    assert.match(html.body, /数据日期/);
    assert.match(html.body, /2026-12-22 09:12:34/);
    assert.doesNotMatch(html.body, /music_u_secret|csrf_secret/);

    const jsonRes = await neteaseMain({
      env: { MODE: 'http-status' },
      storage,
      request: { url: 'https://music.163.com/__egern/status?format=json', headers: {} },
      respond: (p) => p,
    });
    assert.equal(jsonRes.headers['Content-Type'], 'application/json; charset=utf-8');
    assert.doesNotMatch(jsonRes.body, /music_u_secret|csrf_secret/);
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
    const w = await buildStatusWidget({ env: { NETEASE_SYNC_CODE: 'egc_ne_secret' }, storage, widgetFamily: fam }, nowMs);
    assert.equal(w.type, 'widget');
    assertNoFlex(w);
    const json = JSON.stringify(w);
    assert.doesNotMatch(json, /music_u_secret|csrf_secret|egc_ne_secret/);
    if (fam.startsWith('system')) {
      assert.match(json, /Davflare/);
    }
  }

  // Network error records ok:false without throwing or overwriting lastSuccess
  const prevSuccess = storage.getJSON('netease.last_success');
  const netFail = await checkin(
    { env: {}, storage, http: { async post() { throw new Error('socket hang up'); } } },
    { manual: true, nowMs: nowMs + 60_000 },
  );
  assert.equal(netFail.ok, false);
  assert.equal(netFail.status, 'network_error');
  assert.deepEqual(storage.getJSON('netease.last_success'), prevSuccess);
});

test('netease-checkin unified capture notifies on first capture and MUSIC_U/__csrf updates, ignores noise/invalid/bursts', async () => {
  const storage = createStorage();
  const notices = [];
  const ctx = { env: {}, storage, notify: (n) => notices.push(n) };
  const url = 'https://music.163.com/weapi/point/dailyTask';

  // 1) 首次抓取
  await captureRequest({ ...ctx, request: { url, headers: { Cookie: 'MUSIC_U=mu_1; __csrf=cf_1; NMTID=noise1' } } });
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /抓取完成/);
  assert.doesNotMatch(JSON.stringify(notices), /mu_1|cf_1/);

  // 2) 重复抓取（Cookie 顺序变化 + 无关 NMTID 变化）静默
  await captureRequest({ ...ctx, request: { url, headers: { Cookie: 'NMTID=noise2; __csrf=cf_1; MUSIC_U=mu_1; WEVNSM=1' } } });
  assert.equal(notices.length, 1);

  // 3) 短时间并发重复更新只通知 1 次
  await Promise.all([
    captureRequest({ ...ctx, request: { url, headers: { Cookie: 'MUSIC_U=mu_2; __csrf=cf_1' } } }),
    captureRequest({ ...ctx, request: { url, headers: { Cookie: '__csrf=cf_1; MUSIC_U=mu_2' } } }),
  ]);
  assert.equal(notices.length, 2);
  assert.match(notices[1].title, /已更新/);
  assert.equal(storage.getJSON('netease.cookies')?.musicU, 'mu_2');
  assert.doesNotMatch(JSON.stringify(notices), /mu_2|cf_1/);

  // 4) 无效/空凭证不覆盖且不误报
  await captureRequest({ ...ctx, request: { url, headers: { Cookie: 'NMTID=noise3; __csrf=cf_99' } } });
  assert.equal(storage.getJSON('netease.cookies')?.musicU, 'mu_2');
  assert.equal(storage.getJSON('netease.cookies')?.csrf, 'cf_1');
  assert.equal(notices.length, 2);

  // 5) __csrf 变化触发更新
  await captureRequest({ ...ctx, request: { url, headers: { Cookie: 'MUSIC_U=mu_2; __csrf=cf_2' } } });
  assert.equal(notices.length, 3);
  assert.match(notices[2].title, /已更新/);
  assert.equal(storage.getJSON('netease.cookies')?.csrf, 'cf_2');
});

test('netease-checkin widget and web consistently show 已失效 on auth_expired and keep valid on network error', async () => {
  const nowMs = Date.parse('2026-12-23T10:00:00+08:00');
  const statusUrl = 'https://music.163.com/__egern/status';
  const cookies = { musicU: 'mu_ok', csrf: 'cf_ok' };

  const expStore = createStorage({
    'netease.cookies': cookies,
    'netease.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'netease.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'auth_expired', message: '需要登录' },
  });
  assert.match(JSON.stringify(await buildStatusWidget({ env: {}, storage: expStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.match((await neteaseMain({ env: { MODE: 'http-status' }, storage: expStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body, /已失效.*重新抓取或登录/);

  const netStore = createStorage({
    'netease.cookies': cookies,
    'netease.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'netease.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'network_error', message: '连接超时' },
  });
  assert.doesNotMatch(JSON.stringify(await buildStatusWidget({ env: {}, storage: netStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.doesNotMatch((await neteaseMain({ env: { MODE: 'http-status' }, storage: netStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body, /已失效/);
});
