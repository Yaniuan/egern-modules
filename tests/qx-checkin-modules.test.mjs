import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = path.resolve('modules');
const modules = [
  ['alittle', '一点点奶茶签到', 'crmapi.alittle-group.cn'],
  ['calshot', 'CalShot 每日打卡', 'calshotapi.sdtsdt.net'],
  ['cmcc-sign', '中国移动签到', 'wx.10086.cn'],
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
    'cmcc-sign', 'midea', 'mlnb', 'ncxs', 'pingme', 't3cx', 'wetalk', 'wxnwhchd', 'wytc', 'ymxk',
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
