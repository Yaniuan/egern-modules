import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tiebaMain, { md5Hex, tiebaAppSign, captureRequest, checkin, buildStatusWidget } from '../modules/tieba-checkin/tieba-checkin.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const createStorage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, v), getJSON: (k) => (m.has(k) ? (typeof m.get(k) === 'string' ? JSON.parse(m.get(k)) : structuredClone(m.get(k))) : null), setJSON: (k, v) => m.set(k, structuredClone(v)) };
};
const assertNoFlex = (n) => { assert.equal(n.flex, undefined); if (Array.isArray(n.children)) n.children.forEach(assertNoFlex); };

test('tieba-checkin manifest and pure JS MD5 app sign match Node crypto', () => {
  const yaml = fs.readFileSync(path.join(REPO_ROOT, 'modules/tieba-checkin/tieba-checkin.yaml'), 'utf8');
  assert.match(yaml, /tieba\.baidu\.com/);
  assert.equal([...yaml.matchAll(/script_url:/g)].length, 7);
  assert.equal(md5Hex('贴吧测试'), crypto.createHash('md5').update('贴吧测试').digest('hex'));
  const params = { kw: '测试吧', fid: '123', tbs: 't1' };
  const expected = crypto.createHash('md5').update('fid=123kw=测试吧tbs=t1tiebaclient!!!').digest('hex').toUpperCase();
  assert.equal(tiebaAppSign(params), expected);
});

test('tieba-checkin captures BDUSS, signs unsigned forums, handles 160002 & renders widgets/HTML without leaks', async () => {
  const storage = createStorage();
  await captureRequest({ env: {}, storage, request: { url: 'https://tieba.baidu.com/f', headers: { Cookie: 'BDUSS=secret_bduss_val; STOKEN=s' } } });
  assert.equal(storage.get('tieba.bduss'), 'secret_bduss_val');

  const nowMs = Date.parse('2026-12-22T09:10:00+08:00');
  let signCalls = 0;
  const res = await checkin({
    env: {}, storage,
    http: {
      async get(url) {
        if (url.includes('/dc/common/tbs')) return { status: 200, text: async () => JSON.stringify({ is_login: 1, tbs: 'tbs_ok' }) };
        return { status: 200, text: async () => JSON.stringify({ data: { like_forum: [{ forum_id: 1, forum_name: 'bar1', is_sign: 1 }, { forum_id: 2, forum_name: 'bar2', is_sign: 0 }, { forum_id: 3, forum_name: 'bar3', is_sign: 0 }] } }) };
      },
      async post() {
        signCalls += 1;
        return { status: 200, text: async () => JSON.stringify({ error_code: signCalls === 1 ? '0' : '160002' }) };
      },
    },
  }, { manual: true, nowMs, sleepFn: async () => {} });
  assert.equal(res.ok, true);
  assert.equal(signCalls, 2);
  assert.equal(res.total, 3);
  assert.equal(res.signed, 1);
  assert.equal(res.already, 2);

  const html = await tiebaMain({ env: { MODE: 'http-status' }, storage, request: { url: 'https://tieba.baidu.com/__egern/status', headers: { Accept: 'text/html' } }, respond: (p) => p });
  assert.match(html.body, /2026-12-22 09:10:00/);
  assert.doesNotMatch(html.body, /secret_bduss_val/);

  for (const fam of ['accessoryInline', 'accessoryCircular', 'accessoryRectangular', 'systemSmall', 'systemMedium', 'systemLarge', 'systemExtraLarge']) {
    const w = await buildStatusWidget({ env: { TIEBA_SYNC_CODE: 'egc_tb' }, storage, widgetFamily: fam }, nowMs);
    assertNoFlex(w);
    assert.doesNotMatch(JSON.stringify(w), /secret_bduss_val|egc_tb/);
  }
});

test('tieba-checkin unified capture notifies on first capture and BDUSS updates, ignores noise/invalid/bursts', async () => {
  const storage = createStorage();
  const notices = [];
  const ctx = { env: {}, storage, notify: (n) => notices.push(n) };
  const url = 'https://tieba.baidu.com/f';

  // 1) 首次抓取
  await captureRequest({ ...ctx, request: { url, headers: { Cookie: 'BDUSS=tb_1; STOKEN=s1' } } });
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /抓取完成/);
  assert.doesNotMatch(JSON.stringify(notices), /tb_1/);

  // 2) 重复抓取（无关 Cookie 和顺序变化）静默
  await captureRequest({ ...ctx, request: { url, headers: { Cookie: 'STOKEN=s2; BDUSS=tb_1; BAIDUID=noise' } } });
  assert.equal(notices.length, 1);

  // 3) 短时间并发重复更新只通知 1 次
  await Promise.all([
    captureRequest({ ...ctx, request: { url, headers: { Cookie: 'BDUSS=tb_2' } } }),
    captureRequest({ ...ctx, request: { url, headers: { Cookie: 'BDUSS=tb_2; STOKEN=s3' } } }),
  ]);
  assert.equal(notices.length, 2);
  assert.match(notices[1].title, /已更新/);
  assert.equal(storage.get('tieba.bduss'), 'tb_2');
  assert.doesNotMatch(JSON.stringify(notices), /tb_2/);

  // 4) 无效/缺失 BDUSS 不覆盖且不误报
  await captureRequest({ ...ctx, request: { url, headers: { Cookie: 'STOKEN=only_s; BDUSS=' } } });
  assert.equal(storage.get('tieba.bduss'), 'tb_2');
  assert.equal(notices.length, 2);
});

test('tieba-checkin widget and web consistently show 已失效 on auth_expired and keep valid on network error', async () => {
  const nowMs = Date.parse('2026-12-23T10:00:00+08:00');
  const statusUrl = 'https://tieba.baidu.com/__egern/status';

  const expStore = createStorage({
    'tieba.bduss': 'bd_ok',
    'tieba.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'tieba.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'auth_expired', message: 'BDUSS 已过期' },
  });
  assert.match(JSON.stringify(await buildStatusWidget({ env: {}, storage: expStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.match((await tiebaMain({ env: { MODE: 'http-status' }, storage: expStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body, /已失效.*重新抓取或登录/);

  const netStore = createStorage({
    'tieba.bduss': 'bd_ok',
    'tieba.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'tieba.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'error', message: '网络超时' },
  });
  assert.doesNotMatch(JSON.stringify(await buildStatusWidget({ env: {}, storage: netStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.doesNotMatch((await tiebaMain({ env: { MODE: 'http-status' }, storage: netStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body, /已失效/);
});
