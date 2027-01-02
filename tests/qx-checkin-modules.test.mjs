import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = path.resolve('modules');
const modules = [
  ['alittle', '一点点奶茶签到', 'crmapi.alittle-group.cn'],
  ['calshot', 'CalShot 每日打卡', 'calshotapi.sdtsdt.net'],
  ['cmcc-sign', '中国移动净化与签到', 'wx.10086.cn'],
  ['unicom', '中国联通净化与签到', 'act.10010.com'],
  ['guoquan', '锅圈食汇 签到与积分任务', 'apigw.zzgqsh.com'],
  ['hongze', '洪泽论坛 签到（多账号）', 'app.hongze.net'],
  ['laichong', '莱充 签到与视频任务', 'saas.laichon.com'],
  ['lbx', '老百姓大药房 签到', 'mall.lbxcn.com'],
  ['midea', '美的服务签到', 'mcsp.midea.com'],
  ['mixc', '一点万象 签到', 'app.mixcapp.com'],
  ['mlnb', '茉莉奶白', 'webapi.qmai.cn'],
  ['ncxs', '奶茶先生', 'pos.meituan.com'],
  ['nio', '蔚来 签到与惊喜商城', 'gateway-front-external.nio.com'],
  ['nodeseek', 'NS论坛 签到', 'www.nodeseek.com'],
  ['pdddk', '拼多多打卡（自动获取 CK）', 'api.pinduoduo.com'],
  ['pingme', 'PingMe 签到+视频奖励', 'api.pingmeapp.net'],
  ['qqmusic', 'QQ音乐 签到与金币领奖', 'u6.y.qq.com'],
  ['suileyoo', '随乐游 签到', 'm.suileyoo.com'],
  ['t3cx', 'T3打车 签到与福气任务', 'passenger.t3go.cn'],
  ['teld', '特来电签到', 'sgi.teld.cn'],
  ['wetalk', 'WeTalk 签到与视频奖励', 'api.wetalkapp.com'],
  ['wxnwhchd', '皖小能/芜湖充换电 签到', 'ahzhyy-xcx.ahcce.com'],
  ['wytc', '芜优停车 签到与积分任务', 'parking.whcsbc.com'],
  ['xxcd', '星星充电 签到与任务', 'gateway.starcharge.com'],
  ['ymxk', '悦马星空 签到', 'appapi.changan-mazda.com.cn'],
  ['weigang', '卫岗牛奶签到', 'h5.youzan.com'],
  ['chenguang', '晨光牛奶签到', 'www.tianshangding.net'],
  ['baidi', '白帝订奶签到', 'h5.youzan.com'],
  ['hlyl', '活力伊利签到', 'msmarket.msx.digitalyili.com'],
  ['wuyouxing', '无忧行签到与每日任务', 'app3.jegotrip.com.cn'],
];

const moduleContext = () => {
  const values = new Map();
  const notifications = [];
  const responses = [];
  const state = { networkCalls: 0 };
  return {
    values,
    notifications,
    responses,
    state,
    storage: {
      get: (key) => values.get(key),
      set: (key, value) => values.set(key, String(value)),
      remove: (key) => values.delete(key),
    },
    notify: (value) => notifications.push(value),
    http: {
      get: async () => {
        state.networkCalls += 1;
        return { status: 200, headers: {}, body: '{}' };
      },
      post: async () => {
        state.networkCalls += 1;
        return { status: 200, headers: {}, body: '{}' };
      },
    },
    respond: (value) => {
      responses.push(value);
      return value;
    },
  };
};

async function withTimeout(promise, label) {
  let timeout;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error(`${label} timed out`)), 5000);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

test('all Qx adapted modules have complete Egern metadata', () => {
  for (const [slug, name, host] of modules) {
    const yamlPath = path.join(root, slug, `${slug}.yaml`);
    const jsPath = path.join(root, slug, `${slug}.js`);
    const readmePath = path.join(root, slug, 'README.md');
    const yaml = fs.readFileSync(yamlPath, 'utf8');
    const js = fs.readFileSync(jsPath, 'utf8');
    assert.match(yaml, new RegExp(`^name: "${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"$`, 'm'));
    assert.match(yaml, /author: "Yaniuan"/);
    assert.match(yaml, /CHECKIN_CRON:/);
    assert.match(yaml, /MODE: "http-status"/);
    assert.match(yaml, /MODE: "http-checkin"/);
    assert.match(yaml, new RegExp(host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.match(js, /export default async function/);
    assert.match(js, /const \$prefs = pref;/);
    assert.match(js, /const \$task = task;/);
    assert.match(js, /const \$notify =/);
    assert.match(js, /const \$done = legacyDone;/);
    assert.doesNotMatch(js, /\beval\s*\(/);
    assert.doesNotMatch(js, /\bnew\s+Function\s*\(/);
    assert.ok(fs.existsSync(readmePath), `${slug} README is missing`);
  }
});
test('Qx capture rules do not intercept Egern control URLs', () => {
  for (const [slug, , host] of modules) {
    const yaml = fs.readFileSync(path.join(root, slug, `${slug}.yaml`), 'utf8');
    const patterns = [...yaml.matchAll(/^\s+match:\s*(?:"((?:\\.|[^"])*)"|'([^']*)')\s*$/gm)]
      .map(([, doubleQuoted, singleQuoted]) => doubleQuoted === undefined
        ? singleQuoted
        : JSON.parse(`"${doubleQuoted}"`));
    for (const url of [`https://${host}/__egern/status`, `https://${host}/__egern/checkin`]) {
      for (const source of patterns) {
        const pattern = new RegExp(source);
        assert.ok(!pattern.test(url) || source.includes('__egern/'), `${slug} capture rule overlaps ${url}: ${source}`);
      }
    }
  }
});

test('all Qx adapted modules return status and notification-test results', async () => {
  for (const [slug] of modules) {
    const module = await import(`../modules/${slug}/${slug}.js?test=${slug}`);
    const ctx = moduleContext();
    const status = await module.default({ ...ctx, env: { MODE: 'status' } });
    assert.equal(status?.type, 'widget', `${slug} status should return a widget`);
    const httpStatus = await module.default({
      ...ctx,
      env: { MODE: 'http-status' },
      request: { url: `https://${slug}.example/__egern/status`, headers: { accept: 'application/json' } },
    });
    assert.equal(httpStatus?.status, 200, `${slug} status endpoint should return HTTP 200`);
    assert.equal(JSON.parse(httpStatus.body).ok, true);
    const notification = await module.default({ ...ctx, env: { MODE: 'notification-test' } });
    assert.equal(notification?.type, 'widget', `${slug} notification-test should return a widget`);
    assert.equal(ctx.notifications.length, 1, `${slug} should send one notification`);
  }
});

test('Qx request and response capture contexts finish without scheduled network calls', async () => {
  const responseCaptureModules = new Set([
    'cmcc-sign', 'midea', 'mlnb', 'ncxs', 'pingme', 't3cx', 'wetalk', 'wxnwhchd', 'wytc', 'ymxk', 'weigang', 'chenguang', 'hlyl',
  ]);
  for (const [slug, , host] of modules) {
    const module = await import(`../modules/${slug}/${slug}.js?capture=${slug}`);
    const requestContext = moduleContext();
    const requestUrl = `https://${host}/__adapter_capture_probe`;
    await withTimeout(module.default({
      ...requestContext,
      env: { MODE: 'capture-request' },
      request: { url: requestUrl, method: 'GET', headers: {}, body: '' },
    }), `${slug} request capture`);
    assert.equal(requestContext.state.networkCalls, 0, `${slug} request capture must not run scheduled requests`);

    if (responseCaptureModules.has(slug)) {
      const responseContext = moduleContext();
      await withTimeout(module.default({
        ...responseContext,
        env: { MODE: 'capture-response' },
        request: { url: requestUrl, method: 'GET', headers: {}, body: '' },
        response: { url: requestUrl, status: 200, headers: {}, body: '{}' },
      }), `${slug} response capture`);
      assert.equal(responseContext.state.networkCalls, 0, `${slug} response capture must not run scheduled requests`);
    }
  }
});

const assertNoFlex = (node) => {
  if (!node || typeof node !== 'object') return;
  assert.equal(node.flex, undefined);
  if (Array.isArray(node.children)) node.children.forEach(assertNoFlex);
};

test('all 30 Qx YAMLs declare random schedule and Davflare sync env vars with expected defaults', () => {
  for (const [slug] of modules) {
    const yaml = fs.readFileSync(path.join(root, slug, `${slug}.yaml`), 'utf8');
    const prefix = slug === 't3cx' ? 'T3' : slug.replace(/-sign$/, '').toUpperCase();
    assert.match(yaml, new RegExp(`^  ${prefix}_RANDOM_SCHEDULE:`, 'm'), `${slug} missing RANDOM_SCHEDULE`);
    assert.match(yaml, new RegExp(`^  ${prefix}_RANDOM_WINDOW:`, 'm'), `${slug} missing RANDOM_WINDOW`);
    assert.match(yaml, new RegExp(`^  ${prefix}_SYNC_CODE:`, 'm'), `${slug} missing SYNC_CODE`);
    assert.match(yaml, new RegExp(`^  ${prefix}_SYNC_URL:`, 'm'), `${slug} missing SYNC_URL`);
    if (slug === 'qqmusic') {
      assert.match(yaml, /QQMUSIC_RANDOM_SCHEDULE:[\s\S]*?default_value: "false"/);
    } else {
      assert.match(yaml, new RegExp(`${prefix}_RANDOM_SCHEDULE:[\\s\\S]*?default_value: "true"`));
      assert.match(yaml, /CHECKIN_CRON: "\*\/5 8-10 \* \* \*"/);
    }
  }
});

test('Qx random schedule skips before target or when already signed today, and never blocks manual/http-checkin', async () => {
  const mod = await import('../modules/alittle/alittle.js?sched=1');
  const earlyMs = Date.parse('2026-12-25T08:01:00+08:00');
  const ctxEarly = moduleContext();
  const skipEarly = await mod.default({
    ...ctxEarly,
    env: { MODE: 'schedule', ALITTLE_RANDOM_SCHEDULE: 'true', ALITTLE_RANDOM_WINDOW: '08-11' },
    _nowMs: earlyMs,
    _randomFn: () => 0.9,
    _sleepFn: async () => {},
  });
  assert.equal(skipEarly.skipped, true);
  assert.equal(skipEarly.reason, 'before_random_target');
  assert.equal(ctxEarly.state.networkCalls, 0);
  const plan = JSON.parse(ctxEarly.values.get('alittle.daily_plan'));
  assert.equal(plan.date, '2026-12-25');
  assert.equal(plan.window, '08-11');

  // Already checked in today skips immediately with 0 network calls
  const ctxDone = moduleContext();
  ctxDone.values.set('alittle.last_success', JSON.stringify({ at: new Date(earlyMs).toISOString(), date: '2026-12-25', ok: true, status: 'success', message: '今日已签到' }));
  const skipDone = await mod.default({
    ...ctxDone,
    env: { MODE: 'schedule', ALITTLE_RANDOM_SCHEDULE: 'true', ALITTLE_RANDOM_WINDOW: '08-11' },
    _nowMs: Date.parse('2026-12-25T10:30:00+08:00'),
    _sleepFn: async () => {},
  });
  assert.equal(skipDone.skipped, true);
  assert.equal(skipDone.reason, 'already_checked_in');
  assert.equal(ctxDone.state.networkCalls, 0);

  // RANDOM_SCHEDULE=false does not skip before window
  const ctxOff = moduleContext();
  const runOff = await withTimeout(mod.default({
    ...ctxOff,
    env: { MODE: 'schedule', ALITTLE_RANDOM_SCHEDULE: 'false' },
    _nowMs: Date.parse('2026-12-25T07:00:00+08:00'),
    _sleepFn: async () => {},
  }), 'alittle schedule off');
  assert.equal(runOff?.skipped, undefined);

  // CHECKIN_ENABLED=false skips schedule but NEVER blocks manual
  const ctxDis = moduleContext();
  const skipDis = await mod.default({
    ...ctxDis,
    env: { MODE: 'schedule', ALITTLE_CHECKIN_ENABLED: 'false' },
    _nowMs: earlyMs,
  });
  assert.equal(skipDis.skipped, true);
  assert.equal(skipDis.reason, 'disabled');
  const manRes = await withTimeout(mod.default({
    ...ctxDis,
    env: { MODE: 'manual', ALITTLE_CHECKIN_ENABLED: 'false', ALITTLE_RANDOM_SCHEDULE: 'true' },
    _nowMs: earlyMs,
    _sleepFn: async () => {},
  }), 'alittle manual bypass');
  assert.equal(manRes?.skipped, undefined);

  // http-checkin reuses today valid cache unless ?force=1
  const httpReuse = await mod.default({
    ...ctxDone,
    env: { MODE: 'http-checkin' },
    _nowMs: Date.parse('2026-12-25T10:30:00+08:00'),
    request: { url: 'https://crmapi.alittle-group.cn/__egern/checkin?format=json', headers: { accept: 'application/json' } },
  });
  assert.equal(JSON.parse(httpReuse.body).reusedCache, true);
  assert.equal(ctxDone.state.networkCalls, 0);
});

test('Qx Davflare sync isolates per module, pulls valid remote cache, handles 401/network failures gracefully, and never leaks sync code', async () => {
  const mod = await import('../modules/teld/teld.js?sync=1');
  const nowMs = Date.parse('2026-12-25T09:15:00+08:00');
  const syncCode = 'egc_secret_teld_123';

  // 1) Pull valid remote cache skips duplicate scheduled run
  const ctxPull = moduleContext();
  const pulledUrls = [];
  ctxPull.http = {
    get: async (url) => {
      pulledUrls.push(url);
      return {
        status: 200,
        headers: {},
        body: JSON.stringify({
          ok: true,
          data: {
            version: 1,
            lastSuccess: { at: new Date(nowMs - 60000).toISOString(), date: '2026-12-25', ok: true, status: 'success', message: '签到成功' },
          },
        }),
      };
    },
    post: async () => ({ status: 200, headers: {}, body: '{"ok":true}' }),
  };
  const skipRemote = await mod.default({
    ...ctxPull,
    env: { MODE: 'schedule', TELD_SYNC_CODE: syncCode, TELD_SYNC_URL: 'https://dav.example.com' },
    _nowMs: nowMs,
    _sleepFn: async () => {},
  });
  assert.equal(skipRemote.skipped, true);
  assert.equal(skipRemote.fromRemoteCache, true);
  assert.equal(pulledUrls[0], 'https://dav.example.com/api/egern/sync?module=teld');
  assert.equal(ctxPull.values.get('teld.sync_status'), 'synced');

  // 2) 401 unauthorized sets sync_status=unauthorized without breaking http-status
  const ctx401 = moduleContext();
  ctx401.http = {
    get: async () => ({ status: 401, headers: {}, body: '{"ok":false}' }),
    post: async () => ({ status: 401, headers: {}, body: '{"ok":false}' }),
  };
  const st401 = await mod.default({
    ...ctx401,
    env: { MODE: 'http-status', TELD_SYNC_CODE: syncCode, TELD_SYNC_URL: 'https://dav.example.com' },
    _nowMs: nowMs,
    request: { url: 'https://sgi.teld.cn/__egern/status?format=json', headers: { accept: 'application/json' } },
  });
  assert.equal(st401.status, 200);
  assert.equal(ctx401.values.get('teld.sync_status'), 'unauthorized');
  assert.doesNotMatch(st401.body, /egc_secret_teld_123/);

  // 3) Network error during sync pull degrades gracefully
  const ctxNet = moduleContext();
  ctxNet.http = {
    get: async () => { throw new Error('network down'); },
    post: async () => { throw new Error('network down'); },
  };
  const stNet = await mod.default({
    ...ctxNet,
    env: { MODE: 'http-status', TELD_SYNC_CODE: syncCode, TELD_SYNC_URL: 'https://dav.example.com' },
    _nowMs: nowMs,
    request: { url: 'https://sgi.teld.cn/__egern/status?format=json', headers: { accept: 'application/json' } },
  });
  assert.equal(stNet.status, 200);
});

test('Qx authExpired vs network_error consistency across HTML, JSON, and 7 zero-flex widget families', async () => {
  const mod = await import('../modules/ncxs/ncxs.js?auth=1');
  const nowMs = Date.parse('2026-12-25T10:00:00+08:00');
  const ctxExp = moduleContext();
  ctxExp.values.set('ncxs.auth_captured', 'true');
  ctxExp.values.set('ncxs.auth_updated_at', new Date(nowMs - 3600_000).toISOString());
  ctxExp.values.set('ncxs.legacy.last_result', JSON.stringify({ at: new Date(nowMs).toISOString(), date: '2026-12-25', ok: false, status: 'auth_expired', message: '登录态已失效' }));
  const html = await mod.default({
    ...ctxExp,
    env: { MODE: 'http-status' },
    _nowMs: nowMs,
    request: { url: 'https://pos.meituan.com/__egern/status', headers: { accept: 'text/html' } },
  });
  assert.match(html.headers['Content-Type'], /text\/html/);
  assert.match(html.body, /登录态已失效/);
  const jsonRes = await mod.default({
    ...ctxExp,
    env: { MODE: 'http-status' },
    _nowMs: nowMs,
    request: { url: 'https://pos.meituan.com/__egern/status?format=json', headers: {} },
  });
  assert.equal(JSON.parse(jsonRes.body).authExpired, true);
  assert.equal(JSON.parse(jsonRes.body).authShortStatus, '已失效');
  for (const fam of ['accessoryInline', 'accessoryCircular', 'accessoryRectangular', 'systemSmall', 'systemMedium', 'systemLarge', 'systemExtraLarge']) {
    const w = await mod.default({ ...ctxExp, env: { MODE: 'status' }, widgetFamily: fam, _nowMs: nowMs });
    assertNoFlex(w);
    if (fam !== 'accessoryInline') assert.match(JSON.stringify(w), /失效/);
  }

  // Network error must NOT mark authExpired
  const ctxNet = moduleContext();
  ctxNet.values.set('ncxs.auth_captured', 'true');
  ctxNet.values.set('ncxs.auth_updated_at', new Date(nowMs - 3600_000).toISOString());
  ctxNet.values.set('ncxs.legacy.last_result', JSON.stringify({ at: new Date(nowMs).toISOString(), date: '2026-12-25', ok: false, status: 'network_error', message: '网络超时' }));
  const netJson = await mod.default({
    ...ctxNet,
    env: { MODE: 'http-status' },
    _nowMs: nowMs,
    request: { url: 'https://pos.meituan.com/__egern/status?format=json', headers: {} },
  });
  assert.equal(JSON.parse(netJson.body).authExpired, false);
  assert.equal(JSON.parse(netJson.body).authShortStatus, '已捕获');
});
