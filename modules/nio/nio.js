/*
 * Egern adapter for 蔚来 签到与惊喜商城.
 * Original logic: ZenmoFeiShi/Qx NIO.js
 * The Qx globals below are scoped compatibility shims backed by Egern ctx.
 */

const MODULE_ID = "nio";
const MODULE_NAME = "蔚来 签到与惊喜商城";
const PREFIX = "NIO";
const LAST_RESULT_KEY = "nio.legacy.last_result";

function storageGet(ctx, key) {
  try {
    const value = ctx?.storage?.get?.(key);
    return value == null ? null : String(value);
  } catch {
    return null;
  }
}

function storageSet(ctx, key, value) {
  try {
    ctx?.storage?.set?.(key, String(value ?? ''));
    return true;
  } catch {
    return false;
  }
}

function storageRemove(ctx, key) {
  try {
    if (typeof ctx?.storage?.remove === 'function') ctx.storage.remove(key);
    else ctx?.storage?.set?.(key, '');
    return true;
  } catch {
    return false;
  }
}

function redact(value) {
  return String(value ?? '')
    .replace(/(cookie|token|authorization|auth|openid|unionid|session|sign|refract-key|refract-sign|access[_-]?token|refresh[_-]?token)\s*[=:]\s*[^;\s,]+/gi, '$1=***')
    .replace(/[A-Za-z0-9_-]{36,}/g, '***')
    .slice(0, 1200);
}

function headerObject(value) {
  if (!value) return {};
  if (typeof value.entries === 'function') {
    try { return Object.fromEntries(value.entries()); } catch {}
  }
  return { ...value };
}

async function responseBody(value) {
  if (!value) return '';
  if (typeof value.body === 'string') return value.body;
  if (typeof value.text === 'function') {
    try { return await value.text(); } catch {}
  }
  if (typeof value.json === 'function') {
    try { return JSON.stringify(await value.json()); } catch {}
  }
  return '';
}

function plainRequest(value) {
  if (!value) return undefined;
  return {
    url: String(value.url || ''),
    method: String(value.method || 'GET'),
    headers: headerObject(value.headers),
    body: typeof value.body === 'string' ? value.body : (value.body == null ? '' : String(value.body)),
  };
}

function plainResponse(value, body, requestUrl = '') {
  if (!value) return undefined;
  return {
    url: String(value.url || requestUrl || ''),
    status: Number(value.status ?? value.statusCode ?? 200),
    statusCode: Number(value.status ?? value.statusCode ?? 200),
    headers: headerObject(value.headers),
    body: String(body ?? ''),
  };
}

function widgetText(text, size = 'body', color = '#24303A') {
  return { type: 'text', text: String(text ?? ''), font: { size, weight: 'medium' }, textColor: color, maxLines: 4, minScale: 0.72 };
}

function buildWidget(ctx) {
  let last = null;
  try { last = JSON.parse(storageGet(ctx, LAST_RESULT_KEY) || 'null'); } catch {}
  const summary = last?.title || '尚未执行';
  const detail = last?.body || last?.subtitle || '先运行模块或等待计划任务';
  return {
    type: 'widget',
    refreshAfter: Date.now() + 15 * 60 * 1000,
    padding: 14,
    gap: 8,
    backgroundColor: { light: '#F6F8FA', dark: '#171A1D' },
    children: [
      { type: 'stack', direction: 'row', alignItems: 'center', children: [
        { type: 'image', src: 'sf-symbol:checkmark.seal.fill', width: 16, height: 16, color: '#1976D2' },
        widgetText(MODULE_NAME, 'headline'),
        { type: 'spacer' },
        widgetText(last?.at ? String(last.at).slice(11, 16) : '--', 'caption2', '#6B747C'),
      ] },
      widgetText(summary, 'subheadline', '#1976D2'),
      widgetText(detail, 'caption1', '#68737C'),
    ],
  };
}

export default async function (ctx = {}) {
  const mode = String(ctx?.env?.MODE || '');
  const isHttpCheckin = mode === 'http-checkin';
  const isCapture = !isHttpCheckin && Boolean(ctx?.request || ctx?.response);
  const captureEnabled = !['false', '0', 'no', 'off'].includes(String(ctx?.env?.[PREFIX + '_CAPTURE'] ?? 'true').trim().toLowerCase());
  const checkinEnabled = !['false', '0', 'no', 'off'].includes(String(ctx?.env?.[PREFIX + '_CHECKIN_ENABLED'] ?? 'true').trim().toLowerCase());
  const notifyCapture = !['false', '0', 'no', 'off'].includes(String(ctx?.env?.[PREFIX + '_CAPTURE_NOTIFY'] ?? 'true').trim().toLowerCase());
  const notifyCheckin = !['false', '0', 'no', 'off'].includes(String(ctx?.env?.[PREFIX + '_CHECKIN_NOTIFY'] ?? 'true').trim().toLowerCase());

  if (mode === 'status') return buildWidget(ctx);
  if (mode === 'notification-test') {
    try { ctx.notify?.({ title: MODULE_NAME, body: 'Egern 通知脚本已成功运行。', sound: false, duration: 8 }); } catch {}
    return buildWidget(ctx);
  }
  if (mode === 'http-status') {
    let last = null;
    try { last = JSON.parse(storageGet(ctx, LAST_RESULT_KEY) || 'null'); } catch {}
    const payload = {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      body: JSON.stringify({ ok: true, module: MODULE_ID, name: MODULE_NAME, lastResult: last }),
    };
    return typeof ctx?.respond === 'function' ? ctx.respond(payload) : { response: payload };
  }
  if (isCapture && !captureEnabled) return ctx?.response ? { body: ctx.response.body } : {};
  if (!isCapture && mode === 'schedule' && !checkinEnabled) return buildWidget(ctx);

  const doneState = { called: false, value: undefined };
  let resolveDone;
  const donePromise = new Promise((resolve) => { resolveDone = resolve; });
  const legacyDone = (value) => {
    if (doneState.called) return;
    doneState.called = true;
    doneState.value = value;
    resolveDone();
  };

  const recordNotify = (title, subtitle, body) => {
    const allowed = isCapture ? notifyCapture : notifyCheckin;
    const item = { title: redact(title || MODULE_NAME), subtitle: redact(subtitle || ''), body: redact(body || ''), at: new Date().toISOString() };
    const message = [item.subtitle, item.body].filter(Boolean).join('\n').slice(0, 1200);
    const resultText = [item.title, item.subtitle, item.body].filter(Boolean).join('\n').slice(0, 1200);
    const date = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
    const failed = /失败|异常|错误|失效|过期|缺少/.test(resultText);
    const positive = !failed && /(?:签到|打卡)\s*(?:成功|完成)|已(?:签到|打卡)/.test(resultText);
    item.date = date;
    item.ok = positive;
    item.status = positive ? 'success' : (failed ? 'error' : 'info');
    item.message = message || item.title;
    storageSet(ctx, LAST_RESULT_KEY, JSON.stringify(item));
    if (isCapture && !failed) storageSet(ctx, MODULE_ID + '.auth_captured', 'true');
    if (!isCapture && positive) {
      storageSet(ctx, MODULE_ID + '.last_success', JSON.stringify({ at: item.at, date, ok: true, status: 'success', message: item.message }));
    }
    if (!allowed) return;
    try { ctx.notify?.({ title: item.title, body: [item.subtitle, item.body].filter(Boolean).join('\n'), sound: false, duration: 10 }); } catch {}
  };

  const pref = {
    valueForKey(key) { return storageGet(ctx, key); },
    setValueForKey(value, key) {
      const saved = storageSet(ctx, key, value);
      if (saved && isCapture) storageSet(ctx, MODULE_ID + '.auth_captured', 'true');
      return saved;
    },
    removeValueForKey(key) { return storageRemove(ctx, key); },
  };
  const persistentStore = {
    read(key) { return storageGet(ctx, key); },
    write(value, key) {
      const saved = storageSet(ctx, key, value);
      if (saved && isCapture) storageSet(ctx, MODULE_ID + '.auth_captured', 'true');
      return saved;
    },
  };
  const makeFetch = async (request) => {
    const req = request || {};
    const url = String(req.url || '');
    const method = String(req.method || 'GET').toUpperCase();
    const options = { headers: headerObject(req.headers) };
    if (req.body !== undefined && req.body !== null && req.body !== '') options.body = typeof req.body === 'string' ? req.body : String(req.body);
    const policy = ctx?.env?.[PREFIX + '_POLICY'] || ctx?.env?.policy;
    if (policy) options.policy = policy;
    if (req.timeout || req.opts?.timeout) options.timeout = Number(req.timeout || req.opts.timeout);
    try {
      let response;
      if (method === 'GET' && typeof ctx?.http?.get === 'function') response = await ctx.http.get(url, options);
      else if (method === 'POST' && typeof ctx?.http?.post === 'function') response = await ctx.http.post(url, options);
      else if (typeof ctx?.http?.request === 'function') response = await ctx.http.request(url, { ...options, method });
      else if (typeof ctx?.http?.post === 'function') response = await ctx.http.post(url, options);
      else throw new Error('缺少 Egern HTTP 运行环境');
      return { statusCode: Number(response?.status ?? response?.statusCode ?? 200), headers: headerObject(response?.headers), body: await responseBody(response) };
    } catch (error) {
      throw { error: String(error?.message || error || '请求失败') };
    }
  };
  const task = { fetch: makeFetch };
  const httpClient = {
    get(request, callback) { makeFetch(typeof request === 'string' ? { url: request } : request).then((r) => callback?.(null, r, r.body), (e) => callback?.(e, null, '')); },
    post(request, callback) { makeFetch({ ...(typeof request === 'string' ? { url: request } : request), method: 'POST' }).then((r) => callback?.(null, r, r.body), (e) => callback?.(e, null, '')); },
  };
  const request = isHttpCheckin ? undefined : plainRequest(ctx?.request);
  const response = ctx?.response ? plainResponse(ctx.response, await responseBody(ctx.response), ctx?.request?.url) : undefined;
  const variables = { ...(ctx?.env || {}), policy: ctx?.env?.[PREFIX + '_POLICY'] || ctx?.env?.policy || '' };
  const $environment = { variables };
  const $argument = ctx?.env || {};
  const $notification = { post: (title, subtitle, body) => recordNotify(title, subtitle, body) };
  const $env = { isQX: true };
  const $loon = undefined;
  const $prefs = pref;
  const $persistentStore = persistentStore;
  const $task = task;
  const $httpClient = httpClient;
  const $request = request;
  const $response = response;
  const $notify = (title, subtitle, body) => recordNotify(title, subtitle, body);
  const $done = legacyDone;

  try {
    //2026/12/14  13:36
    /*
    @Name：蔚来签到与惊喜商城
    @Author：TG@ZenMoFiShi
    [rewrite_local]
    ^https:\/\/gateway-front-external\.nio\.com\/moat\/2001244\/n\/c\/csd-config\/config url script-request-header https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/NIO.js
    ^https:\/\/app\.nio\.com\/n\/c\/award\/v2\/checkin url script-request-header https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/NIO.js

    [task_local]
    40 8 * * * https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/NIO.js, tag=蔚来签到与惊喜商城, require-devices=18784FD7C73A, enabled=true

    [MITM]
    hostname = app.nio.com, gateway-front-external.nio.com

    */

    const NIO_NAME = "蔚来签到与惊喜商城";
    const NIO_AUTH = "nio_authorization";
    const NIO_UA = "nio_user_agent";
    const NIO_BASE = "https://gateway-front-external.nio.com/moat/2001244";

    function nioHeader(headers, name) {
      const key = Object.keys(headers || {}).find(k => k.toLowerCase() === name.toLowerCase());
      return key ? headers[key] : "";
    }

    function nioJson(text) {
      try { return JSON.parse(text || "{}"); } catch (_) { return {}; }
    }

    function nioDate() {
      return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
    }

    function nioOk(json) {
      return json && (json.result_code === "success" || json.resultCode === "0000");
    }

    function nioError(json, status) {
      const code = String(json.result_code || json.resultCode || status || "unknown");
      if (/unauthor|invalid.*token|auth.*fail|login/i.test(code) || status === 401 || status === 403) {
        return "登录凭据已失效，请重新打开蔚来福利中心";
      }
      return json.message || json.resultDesc || json.resultMsg || code;
    }

    async function nioFetch(path, method, body, auth, ua, form) {
      const headers = {
        Accept: "application/json, text/plain, */*",
        Authorization: auth,
        "User-Agent": ua,
        "Accept-Language": "zh-CN,zh-Hans;q=0.9",
        Origin: "null"
      };
      let payload;
      if (body !== undefined) {
        if (form) {
          headers["Content-Type"] = "application/x-www-form-urlencoded";
          payload = Object.keys(body).map(k => encodeURIComponent(k) + "=" + encodeURIComponent(body[k])).join("&");
        } else {
          headers["Content-Type"] = "application/json";
          payload = JSON.stringify(body);
        }
      }
      const response = await $task.fetch({ url: NIO_BASE + path, method: method || "GET", headers, body: payload });
      const json = nioJson(response.body);
      console.log(NIO_NAME + " " + path.split("?")[0] + " HTTP " + response.statusCode);
      if (response.statusCode < 200 || response.statusCode >= 300) throw new Error(nioError(json, response.statusCode));
      return json;
    }

    if (typeof $request !== "undefined") {
      try {
        const auth = nioHeader($request.headers, "Authorization");
        const ua = nioHeader($request.headers, "User-Agent");
        if (auth) {
          const changed = $prefs.valueForKey(NIO_AUTH) !== auth;
          $prefs.setValueForKey(auth, NIO_AUTH);
          if (ua) $prefs.setValueForKey(ua, NIO_UA);
          if (changed) $notify(NIO_NAME, "凭据获取成功", "已保存 Authorization，可执行自动任务");
        }
      } catch (e) {
        console.log(NIO_NAME + " 凭据保存失败：" + (e.message || e));
      }
      $done({});
    } else {
      (async () => {
        const auth = $prefs.valueForKey(NIO_AUTH) || "";
        const ua = $prefs.valueForKey(NIO_UA) || "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 NIOAppCN/6.11.1";
        if (!auth) {
          $notify(NIO_NAME, "缺少登录凭据", "请打开蔚来 App 福利中心，等待凭据获取通知");
          return;
        }

        const config = await nioFetch("/n/c/csd-config/config?key=nio-community-h5.nio-community-h5.new-checkin-activity&biz_code=nio-h5-cn", "GET", undefined, auth, ua);
        if (!nioOk(config)) throw new Error(nioError(config));
        const configData = typeof config.data === "string" ? nioJson(config.data) : (config.data || {});
        const mocId = configData.common && configData.common.moc_id;
        if (!mocId) throw new Error("未获取到签到活动 ID");

        const sign = await nioFetch("/n/c/award/v2/checkin", "POST", { event: "checkin" }, auth, ua);
        if (!nioOk(sign)) throw new Error("每日签到失败：" + nioError(sign));
        const signData = sign.data || {};
        const lines = ["每日签到：" + (signData.checked_in ? "成功" : "已签到")];
        if (signData.continuous_checkin_days !== undefined) lines.push("连续签到 " + signData.continuous_checkin_days + " 天，累计 " + (signData.accumulate_days || 0) + " 天");

        const recommend = await nioFetch("/n/a/csd-page/recommendation/detail/area", "POST", {
          area_code: "common_surprise_mall_recommend",
          num: 4,
          public_features: {}
        }, auth, ua);
        if (!nioOk(recommend)) throw new Error("惊喜商城商品获取失败：" + nioError(recommend));
        const feeds = recommend.data && Array.isArray(recommend.data.feed_list) ? recommend.data.feed_list : [];
        const product = feeds.map(x => x.feed_detail || {}).find(x => x.spu_code);
        if (!product) throw new Error("惊喜商城暂未返回可浏览商品");

        const now = Math.floor(Date.now() / 1000);
        const view = await nioFetch("/c/award_cn/checkin", "POST", {
          event: "life_view",
          report_time: String(now),
          resource_id: String(product.spu_code)
        }, auth, ua, true);
        if (!nioOk(view) || !view.data || view.data.checked_in !== true) throw new Error("商城浏览任务失败：" + nioError(view));
        const stats = view.data.stats || {};
        lines.push("惊喜商城：浏览成功（" + (product.product_name || product.spu_code) + "）");
        if (stats.continuous_days !== undefined) lines.push("商城任务：连续 " + stats.continuous_days + " 天，累计 " + (stats.accumulate_days || 0) + " 天");

        try {
          await nioFetch("/n/a/gameplay/v1/moc/checkin_activity/card/ack", "POST", { date_str: nioDate() }, auth, ua);
        } catch (e) {
          console.log(NIO_NAME + " 日签卡确认跳过：" + (e.message || e));
        }

        $notify(NIO_NAME, "任务完成", lines.join("\n"));
      })().catch(e => {
        console.log(NIO_NAME + " 执行失败：" + (e.message || e));
        $notify(NIO_NAME, "执行失败", String(e.message || e));
      }).finally(() => $done());
    }

  } catch (error) {
    recordNotify(MODULE_NAME, '脚本异常', String(error?.message || error));
    legacyDone();
  }
  if (!doneState.called) await donePromise;
  const result = doneState.value ?? (response ? { body: response.body } : {});
  if (mode === 'http-checkin') {
    let last = null;
    try { last = JSON.parse(storageGet(ctx, LAST_RESULT_KEY) || 'null'); } catch {}
    const payload = {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      body: JSON.stringify({ ok: Boolean(last?.ok), module: MODULE_ID, name: MODULE_NAME, result, lastResult: last }),
    };
    return typeof ctx?.respond === 'function' ? ctx.respond(payload) : { response: payload };
  }
  return result;
}
