import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import biliMain, { getMixinKey, wbiSign, captureRequest, checkin, buildStatusWidget } from '../modules/bili-checkin/bili-checkin.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const createStorage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, v), getJSON: (k) => (m.has(k) ? (typeof m.get(k) === 'string' ? JSON.parse(m.get(k)) : structuredClone(m.get(k))) : null), setJSON: (k, v) => m.set(k, structuredClone(v)) };
};
const assertNoFlex = (n) => { assert.equal(n.flex, undefined); if (Array.isArray(n.children)) n.children.forEach(assertNoFlex); };

test('bili-checkin manifest and WBI signing match Node crypto MD5', () => {
  const yaml = fs.readFileSync(path.join(REPO_ROOT, 'modules/bili-checkin/bili-checkin.yaml'), 'utf8');
  assert.match(yaml, /api\.bilibili\.com/);
  assert.equal([...yaml.matchAll(/script_url:/g)].length, 7);
  const mk = getMixinKey('7cd084941338484aae1ad9425b84077c', '4932caff0ff746eab6f01bf08b70ac45');
  assert.equal(mk.length, 32);
  const signed = wbiSign({ ps: 20, pn: 1 }, mk, 1700000000);
  const exp = crypto.createHash('md5').update(`pn=1&ps=20&wts=1700000000${mk}`).digest('hex');
  assert.equal(signed.w_rid, exp);
});

test('bili-checkin captures cookies, executes watch/share/live/manga without spending coins by default, and renders widgets/HTML', async () => {
  const storage = createStorage();
  await captureRequest({ env: {}, storage, request: { url: 'https://api.bilibili.com/x/web-interface/nav', headers: { Cookie: 'SESSDATA=secret_sess; bili_jct=secret_jct' } } });
  assert.equal(storage.getJSON('bili.cookies').SESSDATA, 'secret_sess');

  const nowMs = Date.parse('2026-12-22T09:20:00+08:00');
  let rewardCount = 0;
  let coinAddCalled = false;
  const res = await checkin({
    env: {}, storage,
    http: {
      async get(url) {
        if (url.includes('/x/web-interface/nav')) return { status: 200, text: async () => JSON.stringify({ code: 0, data: { isLogin: true, level_info: { current_level: 6 }, money: 500, wbi_img: { img_url: 'https://i0.hdslb.com/a/7cd084941338484aae1ad9425b84077c.png', sub_url: 'https://i0.hdslb.com/b/4932caff0ff746eab6f01bf08b70ac45.png' } } }) };
        if (url.includes('/x/member/web/exp/reward')) {
          rewardCount += 1;
          return { status: 200, text: async () => JSON.stringify({ code: 0, data: { watch: false, share: rewardCount > 1, coins: 0 } }) };
        }
        if (url.includes('/x/web-interface/popular')) return { status: 200, text: async () => JSON.stringify({ code: 0, data: { list: [{ aid: 111, cid: 222, bvid: 'BV1xx' }] } }) };
        if (url.includes('/sign/DoSign')) return { status: 200, text: async () => JSON.stringify({ code: 0 }) };
        throw new Error(`Unexpected GET ${url}`);
      },
      async post(url) {
        if (url.includes('/coin/add')) coinAddCalled = true;
        return { status: 200, text: async () => JSON.stringify({ code: 0 }) };
      },
    },
  }, { manual: true, nowMs, sleepFn: async () => {} });
  assert.equal(res.ok, true);
  assert.equal(coinAddCalled, false);
  assert.equal(res.level, 6);
  assert.equal(res.money, 500);
  assert.equal(res.watched, true);
  assert.equal(res.shared, true);
  assert.equal(res.liveSigned, true);
  assert.equal(res.mangaSigned, true);

  const html = await biliMain({ env: { MODE: 'http-status' }, storage, request: { url: 'https://api.bilibili.com/__egern/status', headers: { Accept: 'text/html' } }, respond: (p) => p });
  assert.match(html.body, /数据日期/);
  assert.doesNotMatch(html.body, /secret_sess|secret_jct/);

  for (const fam of ['accessoryInline', 'accessoryCircular', 'accessoryRectangular', 'systemSmall', 'systemMedium', 'systemLarge', 'systemExtraLarge']) {
    const w = await buildStatusWidget({ env: { BILI_SYNC_CODE: 'egc_bili' }, storage, widgetFamily: fam }, nowMs);
    assertNoFlex(w);
    assert.doesNotMatch(JSON.stringify(w), /secret_sess|secret_jct|egc_bili/);
  }
});

test('bili-checkin unified capture notifies on first capture and meaningful updates, ignores noise/invalid/bursts', async () => {
  const storage = createStorage();
  const notices = [];
  const ctx = { env: {}, storage, notify: (n) => notices.push(n) };
  const url = 'https://api.bilibili.com/x/web-interface/nav';

  // 1) 首次抓取
  await captureRequest({ ...ctx, request: { url, headers: { Cookie: 'SESSDATA=s1; bili_jct=j1; buvid3=b1' } } });
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /抓取完成/);
  assert.doesNotMatch(JSON.stringify(notices), /s1|j1/);

  // 2) 重复抓取（顺序变化 + 无关 Cookie 变化）静默
  await captureRequest({ ...ctx, request: { url, headers: { Cookie: 'buvid3=b2; bili_jct=j1; SESSDATA=s1; _uuid=rand999' } } });
  assert.equal(notices.length, 1);

  // 3) 短时间并发重复请求最多触发 1 次通知
  await Promise.all([
    captureRequest({ ...ctx, request: { url, headers: { Cookie: 'SESSDATA=s2; bili_jct=j1' } } }),
    captureRequest({ ...ctx, request: { url, headers: { Cookie: 'SESSDATA=s2; bili_jct=j1' } } }),
    captureRequest({ ...ctx, request: { url, headers: { Cookie: 'bili_jct=j1; SESSDATA=s2' } } }),
  ]);
  assert.equal(notices.length, 2);
  assert.match(notices[1].title, /已更新/);
  assert.equal(storage.getJSON('bili.cookies')?.SESSDATA, 's2');
  assert.doesNotMatch(JSON.stringify(notices), /s2|j1/);

  // 4) 无效/空凭证不覆盖已有数据，不误报
  await captureRequest({ ...ctx, request: { url, headers: { Cookie: 'buvid3=b3; _uuid=noise' } } });
  assert.equal(storage.getJSON('bili.cookies')?.SESSDATA, 's2');
  assert.equal(storage.getJSON('bili.cookies')?.bili_jct, 'j1');
  assert.equal(notices.length, 2);

  // 5) 实际变更（bili_jct 更新）触发更新通知
  await captureRequest({ ...ctx, request: { url, headers: { Cookie: 'SESSDATA=s2; bili_jct=j2' } } });
  assert.equal(notices.length, 3);
  assert.match(notices[2].title, /已更新/);
  assert.equal(storage.getJSON('bili.cookies')?.bili_jct, 'j2');
});

test('bili-checkin widget and web consistently show 已失效 on auth_expired and keep valid on network error', async () => {
  const nowMs = Date.parse('2026-12-23T10:00:00+08:00');
  const statusUrl = 'https://api.bilibili.com/__egern/status';
  const baseCookies = { SESSDATA: 's_ok', bili_jct: 'j_ok' };

  // 1) 有效会话
  const validStore = createStorage({ 'bili.cookies': baseCookies, 'bili.auth_updated_at': new Date(nowMs - 3600_000).toISOString() });
  const validW = JSON.stringify(await buildStatusWidget({ env: {}, storage: validStore, widgetFamily: 'systemMedium' }, nowMs));
  const validH = (await biliMain({ env: { MODE: 'http-status' }, storage: validStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body;
  assert.doesNotMatch(validW, /已失效/);
  assert.doesNotMatch(validH, /已失效/);

  // 2) 明确认证失效 -> 小组件与网页均显示已失效并提示重抓/登录
  const expStore = createStorage({
    'bili.cookies': baseCookies,
    'bili.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'bili.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'auth_expired', message: 'B站 Cookie 已失效' },
  });
  const expW = JSON.stringify(await buildStatusWidget({ env: {}, storage: expStore, widgetFamily: 'systemMedium' }, nowMs));
  const expH = (await biliMain({ env: { MODE: 'http-status' }, storage: expStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body;
  assert.match(expW, /已失效/);
  assert.match(expH, /已失效.*重新抓取或登录/);

  // 3) 非认证错误（网络异常）不得误报已失效
  const netStore = createStorage({
    'bili.cookies': baseCookies,
    'bili.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'bili.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'network_error', message: '网络超时' },
  });
  const netW = JSON.stringify(await buildStatusWidget({ env: {}, storage: netStore, widgetFamily: 'systemMedium' }, nowMs));
  const netH = (await biliMain({ env: { MODE: 'http-status' }, storage: netStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body;
  assert.doesNotMatch(netW, /已失效/);
  assert.doesNotMatch(netH, /已失效/);
});
