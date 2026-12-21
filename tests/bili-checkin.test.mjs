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
