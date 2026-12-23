import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import v2exMain, { captureRequest, checkin, runScheduledCheckin, buildStatusWidget, inspectDailyCacheValidity } from '../modules/v2ex-checkin/v2ex-checkin.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const createStorage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, v), getJSON: (k) => (m.has(k) ? (typeof m.get(k) === 'string' ? JSON.parse(m.get(k)) : structuredClone(m.get(k))) : null), setJSON: (k, v) => m.set(k, structuredClone(v)) };
};
const assertNoFlex = (n) => { assert.equal(n.flex, undefined); if (Array.isArray(n.children)) n.children.forEach(assertNoFlex); };

test('v2ex-checkin manifest follows repo conventions', () => {
  const yaml = fs.readFileSync(path.join(REPO_ROOT, 'modules/v2ex-checkin/v2ex-checkin.yaml'), 'utf8');
  const js = fs.readFileSync(path.join(REPO_ROOT, 'modules/v2ex-checkin/v2ex-checkin.js'), 'utf8');
  assert.match(yaml, /CHECKIN_CRON:\s*"\*\/5 8-10 \* \* \*"/);
  assert.equal([...yaml.matchAll(/script_url:/g)].length, 7);
  assert.doesNotMatch(js, /from\s+['"]node:|require\s*\(/);
});

test('v2ex-checkin captures A2, redeems once param, handles already-signed & expiry, renders 7-family widgets & HTML', async () => {
  const storage = createStorage();
  await captureRequest({ env: {}, storage, request: { url: 'https://www.v2ex.com/', headers: { Cookie: 'A2=secret_a2; PB3_SESSION=s1' } } });
  assert.equal(storage.getJSON('v2ex.cookies').A2, 'secret_a2');

  const nowMs = Date.parse('2026-12-22T09:10:00+08:00');
  const calls = [];
  const res = await checkin({
    env: {}, storage,
    http: {
      async get(url) {
        calls.push(url);
        if (url.includes('/redeem?once=98765')) {
          return { status: 200, url, text: async () => '<a href="/member/alice" class="top">alice</a> 已成功领取每日登录奖励 已连续登录 12 天' };
        }
        return { status: 200, url, text: async () => '<a href="/member/alice" class="top">alice</a> <input onclick="location.href=\'/mission/daily/redeem?once=98765\'">' };
      },
    },
  }, { manual: true, nowMs });
  assert.equal(res.ok, true);
  assert.equal(calls.length, 2);
  assert.equal(storage.getJSON('v2ex.last_stats').days, 12);

  // already signed skips redeem
  const already = await checkin({
    env: {}, storage,
    http: { async get(url) { return { status: 200, url, text: async () => '每日登录奖励已领取 已连续登录 12 天' }; } },
  }, { manual: true, nowMs });
  assert.equal(already.ok, true);
  assert.equal(already.status, 'already');

  // scheduled skip + invalid cache check
  assert.equal(inspectDailyCacheValidity({ ok: true, date: 'bad' }, null, nowMs).isValid, false);
  const skip = await runScheduledCheckin({ env: {}, storage }, { nowMs });
  assert.equal(skip.skipped, true);

  const html = await v2exMain({ env: { MODE: 'http-status' }, storage, request: { url: 'https://www.v2ex.com/__egern/status', headers: { Accept: 'text/html' } }, respond: (p) => p });
  assert.match(html.body, /数据日期/);
  assert.doesNotMatch(html.body, /secret_a2/);

  for (const fam of ['accessoryInline', 'accessoryCircular', 'accessoryRectangular', 'systemSmall', 'systemMedium', 'systemLarge', 'systemExtraLarge']) {
    const w = await buildStatusWidget({ env: { V2EX_SYNC_CODE: 'egc_v2' }, storage, widgetFamily: fam }, nowMs);
    assertNoFlex(w);
    assert.doesNotMatch(JSON.stringify(w), /secret_a2|egc_v2/);
  }
});

test('v2ex-checkin unified capture notifies on first capture and A2 updates, ignores noise/invalid/bursts', async () => {
  const storage = createStorage();
  const notices = [];
  const ctx = { env: {}, storage, notify: (n) => notices.push(n) };
  const url = 'https://www.v2ex.com/';

  // 1) 首次抓取
  await captureRequest({ ...ctx, request: { url, headers: { Cookie: 'A2=v2_a1; PB3_SESSION=p1' } } });
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /抓取完成/);
  assert.doesNotMatch(JSON.stringify(notices), /v2_a1/);

  // 2) 重复抓取（无关 PB3_SESSION 和顺序变化）静默
  await captureRequest({ ...ctx, request: { url, headers: { Cookie: 'PB3_SESSION=p2; A2=v2_a1; V2EX_TAB=tech' } } });
  assert.equal(notices.length, 1);

  // 3) 短时间并发重复更新只通知 1 次
  await Promise.all([
    captureRequest({ ...ctx, request: { url, headers: { Cookie: 'A2=v2_a2; PB3_SESSION=p2' } } }),
    captureRequest({ ...ctx, request: { url, headers: { Cookie: 'PB3_SESSION=p3; A2=v2_a2' } } }),
  ]);
  assert.equal(notices.length, 2);
  assert.match(notices[1].title, /已更新/);
  assert.equal(storage.getJSON('v2ex.cookies')?.A2, 'v2_a2');
  assert.doesNotMatch(JSON.stringify(notices), /v2_a2/);

  // 4) 无效/缺失 A2 不覆盖且不误报
  await captureRequest({ ...ctx, request: { url, headers: { Cookie: 'PB3_SESSION=only_p; A2=' } } });
  assert.equal(storage.getJSON('v2ex.cookies')?.A2, 'v2_a2');
  assert.equal(notices.length, 2);
});

test('v2ex-checkin widget and web consistently show 已失效 on auth_expired and keep valid on network error', async () => {
  const nowMs = Date.parse('2026-12-23T10:00:00+08:00');
  const statusUrl = 'https://www.v2ex.com/__egern/status';

  const expStore = createStorage({
    'v2ex.cookies': { A2: 'a2_ok' },
    'v2ex.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'v2ex.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'auth_expired', message: 'A2 已失效' },
  });
  assert.match(JSON.stringify(await buildStatusWidget({ env: {}, storage: expStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.match((await v2exMain({ env: { MODE: 'http-status' }, storage: expStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body, /已失效.*重新抓取或登录/);

  const netStore = createStorage({
    'v2ex.cookies': { A2: 'a2_ok' },
    'v2ex.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'v2ex.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'network_error', message: '连接超时' },
  });
  assert.doesNotMatch(JSON.stringify(await buildStatusWidget({ env: {}, storage: netStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.doesNotMatch((await v2exMain({ env: { MODE: 'http-status' }, storage: netStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body, /已失效/);
});
