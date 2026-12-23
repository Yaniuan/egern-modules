import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import cloud189Main, {
  captureRequest,
  captureResponse,
  checkin,
  runScheduledCheckin,
  buildStatusWidget,
  inspectDailyCacheValidity,
} from '../modules/cloud189-checkin/cloud189-checkin.js';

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

test('cloud189-checkin manifest follows repo conventions and is pure ESM JS', () => {
  const yaml = fs.readFileSync(path.join(REPO_ROOT, 'modules/cloud189-checkin/cloud189-checkin.yaml'), 'utf8');
  const js = fs.readFileSync(path.join(REPO_ROOT, 'modules/cloud189-checkin/cloud189-checkin.js'), 'utf8');
  assert.match(yaml, /^name:\s*"?天翼云盘自动签到"?$/m);
  assert.match(yaml, /^author:\s*"?Yaniuan"?$/m);
  assert.match(yaml, /CHECKIN_CRON:\s*"\*\/5 8-10 \* \* \*"/);
  assert.match(yaml, /CLOUD189_RANDOM_SCHEDULE:/);
  assert.match(yaml, /CLOUD189_RANDOM_WINDOW:/);
  assert.match(yaml, /CLOUD189_SYNC_CODE:/);
  assert.match(yaml, /cloud\.189\.cn/);
  assert.match(yaml, /api\.cloud\.189\.cn/);
  assert.match(yaml, /open\.e\.189\.cn/);
  assert.equal([...yaml.matchAll(/script_url:/g)].length, 8);
  assert.doesNotMatch(js, /from\s+['"]node:|require\s*\(/);
});

test('cloud189-checkin captures tokens, auto-refreshes accessToken, signs personal+family, renders 7-family widgets & HTML without leaking secrets', async () => {
  const storage = createStorage();
  await captureRequest({
    env: {},
    storage,
    request: { url: 'https://api.cloud.189.cn/getSessionForPC.action?accessToken=expired_at_secret' },
  });
  await captureResponse({
    env: {},
    storage,
    request: { url: 'https://open.e.189.cn/api/oauth2/refreshToken.do' },
    response: { text: async () => JSON.stringify({ refreshToken: 'rt_secret_123' }) },
  });
  assert.equal(storage.get('cloud189.access_token'), 'expired_at_secret');
  assert.equal(storage.get('cloud189.refresh_token'), 'rt_secret_123');

  const nowMs = Date.parse('2026-12-22T09:15:30+08:00');
  const calls = [];
  const mockHttp = {
    async get(url) {
      calls.push(`GET ${url}`);
      if (url.includes('getSessionForPC.action')) {
        if (url.includes('accessToken=fresh_at_secret')) {
          return { status: 200, text: async () => JSON.stringify({ sessionKey: 'sk_secret_456' }) };
        }
        return { status: 200, text: async () => JSON.stringify({ res_code: 'InvalidAccessToken', res_message: 'expired' }) };
      }
      if (url.includes('getUserSizeInfo.action')) {
        return { status: 200, text: async () => JSON.stringify({ userSizeInfo: { fileSize: 10 * 1024 ** 3, totalSize: 2 * 1024 ** 4 } }) };
      }
      if (url.includes('userSign.action')) {
        return { status: 200, text: async () => JSON.stringify({ isSign: false, netdiskBonus: 120 }) };
      }
      if (url.includes('getFamilyList.action')) {
        return { status: 200, text: async () => JSON.stringify({ familyInfoResp: [{ familyId: 'fam_1', remarkName: '我的家庭' }] }) };
      }
      if (url.includes('exeFamilyUserSign.action')) {
        return { status: 200, text: async () => JSON.stringify({ signStatus: false, bonusSpace: 50 }) };
      }
      return { status: 404, text: async () => '{}' };
    },
    async post(url, opts) {
      calls.push(`POST ${url}`);
      if (url.includes('refreshToken.do')) {
        assert.match(opts.body, /refreshToken=rt_secret_123/);
        return { status: 200, text: async () => JSON.stringify({ accessToken: 'fresh_at_secret', refreshToken: 'rt_secret_new' }) };
      }
      return { status: 200, text: async () => '{}' };
    },
  };

  const res = await checkin(
    { env: { CLOUD189_FAMILIES: '我的家庭' }, storage, http: mockHttp },
    { manual: true, nowMs, sleepFn: async () => {} },
  );
  assert.equal(res.ok, true);
  assert.equal(res.bonusMb, 170);
  assert.equal(storage.get('cloud189.access_token'), 'fresh_at_secret');
  assert.equal(storage.get('cloud189.refresh_token'), 'rt_secret_new');
  assert.equal(storage.get('cloud189.session_key'), 'sk_secret_456');
  assert.match(res.message, /个人 \+120M/);
  assert.match(res.message, /家庭 \+50M/);
  assert.ok(calls.some((c) => c.includes('refreshToken.do')));
  assert.ok(calls.some((c) => c.includes('exeFamilyUserSign.action')));

  // Already signed path
  const alreadyHttp = {
    async get(url) {
      if (url.includes('getSessionForPC.action')) return { status: 200, text: async () => JSON.stringify({ sessionKey: 'sk_secret_456' }) };
      if (url.includes('getUserSizeInfo.action')) return { status: 200, text: async () => JSON.stringify({ userSizeInfo: { fileSize: 10 * 1024 ** 3, totalSize: 2 * 1024 ** 4 } }) };
      if (url.includes('userSign.action')) return { status: 200, text: async () => JSON.stringify({ isSign: true }) };
      return { status: 200, text: async () => '{}' };
    },
  };
  const already = await checkin({ env: {}, storage, http: alreadyHttp }, { manual: true, nowMs, sleepFn: async () => {} });
  assert.equal(already.ok, true);
  assert.equal(already.status, 'already');

  // Cache validity + scheduled skip
  assert.equal(inspectDailyCacheValidity({ ok: true, date: 'invalid' }, null, nowMs).isValid, false);
  const skip = await runScheduledCheckin({ env: {}, storage }, { nowMs });
  assert.equal(skip.skipped, true);
  assert.equal(skip.reason, 'already_checked_in');

  // Virtual HTML & JSON status pages
  const savedNow = Date.now;
  Date.now = () => nowMs;
  try {
    const html = await cloud189Main({
      env: { MODE: 'http-status' },
      storage,
      request: { url: 'https://cloud.189.cn/__egern/status', headers: { Accept: 'text/html' } },
      respond: (p) => p,
    });
    assert.equal(html.status, 200);
    assert.match(html.body, /数据日期/);
    assert.match(html.body, /2026-12-22 09:15:30/);
    assert.doesNotMatch(html.body, /fresh_at_secret|rt_secret_new|sk_secret_456/);

    const jsonRes = await cloud189Main({
      env: { MODE: 'http-status' },
      storage,
      request: { url: 'https://cloud.189.cn/__egern/status?format=json', headers: {} },
      respond: (p) => p,
    });
    assert.equal(jsonRes.headers['Content-Type'], 'application/json; charset=utf-8');
    assert.doesNotMatch(jsonRes.body, /fresh_at_secret|rt_secret_new|sk_secret_456/);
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
    const w = await buildStatusWidget({ env: { CLOUD189_SYNC_CODE: 'egc_c189_secret' }, storage, widgetFamily: fam }, nowMs);
    assert.equal(w.type, 'widget');
    assertNoFlex(w);
    const json = JSON.stringify(w);
    assert.doesNotMatch(json, /fresh_at_secret|rt_secret_new|sk_secret_456|egc_c189_secret/);
    if (fam.startsWith('system')) {
      assert.match(json, /Davflare/);
    }
  }
});

test('cloud189-checkin unified capture notifies on first capture and meaningful updates, ignores noise/invalid/bursts', async () => {
  const storage = createStorage();
  const notices = [];
  const ctx = { env: {}, storage, notify: (n) => notices.push(n) };
  const reqUrl = 'https://cloud.189.cn/api/portal/listFiles.action';

  // 1) 首次抓取
  await captureRequest({ ...ctx, request: { url: `${reqUrl}?accessToken=at_1&rand=1` } });
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /抓取完成/);
  assert.doesNotMatch(JSON.stringify(notices), /at_1/);

  // 2) 重复抓取（仅无关参数 rand 变化）静默
  await captureRequest({ ...ctx, request: { url: `${reqUrl}?accessToken=at_1&rand=999` } });
  assert.equal(notices.length, 1);

  // 3) 短时间并发重复请求只通知 1 次
  await Promise.all([
    captureResponse({ ...ctx, request: { url: reqUrl }, response: { text: async () => JSON.stringify({ accessToken: 'at_2', refreshToken: 'rt_2' }) } }),
    captureResponse({ ...ctx, request: { url: reqUrl }, response: { text: async () => JSON.stringify({ accessToken: 'at_2', refreshToken: 'rt_2' }) } }),
  ]);
  assert.equal(notices.length, 2);
  assert.match(notices[1].title, /已更新/);
  assert.equal(storage.get('cloud189.access_token'), 'at_2');
  assert.doesNotMatch(JSON.stringify(notices), /at_2|rt_2/);

  // 4) 无效/空响应不覆盖已有有效数据且不误报
  await captureResponse({ ...ctx, request: { url: reqUrl }, response: { text: async () => JSON.stringify({ accessToken: '   ', refreshToken: '' }) } });
  await captureResponse({ ...ctx, request: { url: reqUrl }, response: { text: async () => 'not-json' } });
  assert.equal(storage.get('cloud189.access_token'), 'at_2');
  assert.equal(notices.length, 2);

  // 5) sessionKey 变更触发更新
  await captureRequest({ ...ctx, request: { url: `${reqUrl}?sessionKey=sk_new_9` } });
  assert.equal(notices.length, 3);
  assert.match(notices[2].title, /已更新/);
  assert.equal(storage.get('cloud189.session_key'), 'sk_new_9');
});

test('cloud189-checkin widget and web consistently show 已失效 on auth_expired and keep valid on network error', async () => {
  const nowMs = Date.parse('2026-12-23T10:00:00+08:00');
  const statusUrl = 'https://cloud.189.cn/__egern/status';

  // 1) 有效会话
  const validStore = createStorage({ 'cloud189.access_token': 'at_ok', 'cloud189.auth_updated_at': new Date(nowMs - 3600_000).toISOString() });
  assert.doesNotMatch(JSON.stringify(await buildStatusWidget({ env: {}, storage: validStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.doesNotMatch((await cloud189Main({ env: { MODE: 'http-status' }, storage: validStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body, /已失效/);

  // 2) 明确认证失效
  const expStore = createStorage({
    'cloud189.access_token': 'at_ok',
    'cloud189.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'cloud189.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'auth_expired', message: '令牌已失效' },
  });
  assert.match(JSON.stringify(await buildStatusWidget({ env: {}, storage: expStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.match((await cloud189Main({ env: { MODE: 'http-status' }, storage: expStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body, /已失效.*重新抓取或登录/);

  // 3) 非认证错误不误报
  const netStore = createStorage({
    'cloud189.access_token': 'at_ok',
    'cloud189.auth_updated_at': new Date(nowMs - 3600_000).toISOString(),
    'cloud189.last_result': { at: new Date(nowMs - 60_000).toISOString(), date: '2026-12-23', ok: false, status: 'network_error', message: '网络异常' },
  });
  assert.doesNotMatch(JSON.stringify(await buildStatusWidget({ env: {}, storage: netStore, widgetFamily: 'systemMedium' }, nowMs)), /已失效/);
  assert.doesNotMatch((await cloud189Main({ env: { MODE: 'http-status' }, storage: netStore, request: { url: statusUrl, headers: { Accept: 'text/html' } }, respond: (p) => p })).body, /已失效/);
});
