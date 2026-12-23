import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import weiboMain, { parseWeiboParams, captureRequest, checkin, buildStatusWidget } from '../modules/weibo-checkin/weibo-checkin.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const createStorage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, v), getJSON: (k) => (m.has(k) ? (typeof m.get(k) === 'string' ? JSON.parse(m.get(k)) : structuredClone(m.get(k))) : null), setJSON: (k, v) => m.set(k, structuredClone(v)) };
};
const assertNoFlex = (n) => { assert.equal(n.flex, undefined); if (Array.isArray(n.children)) n.children.forEach(assertNoFlex); };

test('weibo-checkin manifest and param parser follow repo conventions', () => {
  const yaml = fs.readFileSync(path.join(REPO_ROOT, 'modules/weibo-checkin/weibo-checkin.yaml'), 'utf8');
  assert.match(yaml, /api\.weibo\.cn/);
  assert.equal([...yaml.matchAll(/script_url:/g)].length, 7);
  const parsed = parseWeiboParams('https://api.weibo.cn/2/page?gsid=SECRET_GSID_1234567890&s=abc&unknown=ignored');
  assert.equal(parsed.gsid, 'SECRET_GSID_1234567890');
  assert.equal(parsed.s, 'abc');
  assert.equal(parsed.unknown, undefined);
});

test('weibo-checkin captures gsid, paginates supertopics, signs undone topics, and renders widgets/HTML safely', async () => {
  const storage = createStorage();
  await captureRequest({ env: {}, storage, request: { url: 'https://api.weibo.cn/2/page?gsid=SECRET_GSID_1234567890&c=iphone' } });
  assert.equal(storage.getJSON('weibo.params').gsid, 'SECRET_GSID_1234567890');

  const nowMs = Date.parse('2026-12-22T09:15:00+08:00');
  const id1 = '100808' + 'a'.repeat(32);
  const id2 = '100808' + 'b'.repeat(32);
  let btnCalls = 0;
  const res = await checkin({
    env: {}, storage,
    http: {
      async get(url) {
        if (url.includes('/2/page/button')) {
          btnCalls += 1;
          return { status: 200, text: async () => JSON.stringify({ result: 1, msg: '签到成功' }) };
        }
        return {
          status: 200,
          text: async () => JSON.stringify({
            cards: [{
              card_group: [
                { card_type: '8', scheme: `sinaweibo://pageinfo?containerid=${id1}`, title_sub: '话题A', buttons: [{ name: '已签' }] },
                { card_type: '8', scheme: `sinaweibo://pageinfo?containerid=${id2}`, title_sub: '话题B', buttons: [{ name: '签到' }] },
              ],
            }],
            cardlistInfo: {},
          }),
        };
      },
    },
  }, { manual: true, nowMs, sleepFn: async () => {} });
  assert.equal(res.ok, true);
  assert.equal(btnCalls, 1);
  assert.equal(res.total, 2);
  assert.equal(res.signed, 1);
  assert.equal(res.already, 1);

  const html = await weiboMain({ env: { MODE: 'http-status' }, storage, request: { url: 'https://api.weibo.cn/__egern/status', headers: { Accept: 'text/html' } }, respond: (p) => p });
  assert.match(html.body, /数据日期/);
  assert.doesNotMatch(html.body, /SECRET_GSID_1234567890/);

  for (const fam of ['accessoryInline', 'accessoryCircular', 'accessoryRectangular', 'systemSmall', 'systemMedium', 'systemLarge', 'systemExtraLarge']) {
    const w = await buildStatusWidget({ env: { WEIBO_SYNC_CODE: 'egc_wb' }, storage, widgetFamily: fam }, nowMs);
    assertNoFlex(w);
    assert.doesNotMatch(JSON.stringify(w), /SECRET_GSID_1234567890|egc_wb/);
  }
});

test('weibo-checkin unified capture notifies on first capture and gsid updates, ignores noise/invalid/bursts', async () => {
  const storage = createStorage();
  const notices = [];
  const ctx = { env: {}, storage, notify: (n) => notices.push(n) };

  // 1) 首次抓取
  await captureRequest({ ...ctx, request: { url: 'https://api.weibo.cn/2/page?gsid=wb_g1&s=abc&from=100' } });
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /抓取完成/);
  assert.doesNotMatch(JSON.stringify(notices), /wb_g1/);

  // 2) 重复抓取（易变 s/from 参数变化）静默
  await captureRequest({ ...ctx, request: { url: 'https://api.weibo.cn/2/page?from=999&s=xyz&gsid=wb_g1' } });
  assert.equal(notices.length, 1);

  // 3) 短时间并发重复更新只通知 1 次
  await Promise.all([
    captureRequest({ ...ctx, request: { url: 'https://api.weibo.cn/2/page?gsid=wb_g2&s=1' } }),
    captureRequest({ ...ctx, request: { url: 'https://api.weibo.cn/2/page?gsid=wb_g2&s=2' } }),
  ]);
  assert.equal(notices.length, 2);
  assert.match(notices[1].title, /已更新/);
  assert.equal(storage.getJSON('weibo.params')?.gsid, 'wb_g2');
  assert.doesNotMatch(JSON.stringify(notices), /wb_g2/);

  // 4) 无效/缺失 gsid 不覆盖且不误报
  await captureRequest({ ...ctx, request: { url: 'https://api.weibo.cn/2/page?s=only&from=2' } });
  assert.equal(storage.getJSON('weibo.params')?.gsid, 'wb_g2');
  assert.equal(notices.length, 2);
});

test('weibo-checkin widget and web consistently show 已失效 on auth_expired and keep valid on network error', async () => {
  const nowMs = Date.parse('2026-12-23T10:00:00+08:00');
  const statusUrl = 'https://api.weibo.cn/__egern/status';

  const expStore = createStorage({
    'weibo.params': { gsid: 'gs_ok' },
    'weibo.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'weibo.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'auth_expired', message: 'gsid 失效' },
  });
  assert.match(JSON.stringify(await buildStatusWidget({ env: {}, storage: expStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.match((await weiboMain({ env: { MODE: 'http-status' }, storage: expStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body, /已失效.*重新抓取或登录/);

  const netStore = createStorage({
    'weibo.params': { gsid: 'gs_ok' },
    'weibo.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'weibo.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'error', message: '网络超时' },
  });
  assert.doesNotMatch(JSON.stringify(await buildStatusWidget({ env: {}, storage: netStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.doesNotMatch((await weiboMain({ env: { MODE: 'http-status' }, storage: netStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body, /已失效/);
});
