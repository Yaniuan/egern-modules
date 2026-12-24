/*
 * Egern adapter for NS论坛 签到.
 * Original logic: ZenmoFeiShi/Qx Nodeseek_NsCheckin.js
 * The Qx globals below are scoped compatibility shims backed by Egern ctx.
 */

const MODULE_ID = "nodeseek";
const MODULE_NAME = "NS论坛 签到";
const PREFIX = "NODESEEK";
const LAST_RESULT_KEY = "nodeseek.legacy.last_result";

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
    //2026.4.8

    /*
    @Name：NS论坛签到
    @Author：怎么肥事
    1️⃣使用方法：点击个人头像进入信息页面获取
    [rewrite_local]
    ^https:\/\/www\.nodeseek\.com\/api\/account\/getInfo\/\d+\?readme=1$ url script-request-header https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/Nodeseek_NsCheckin.js

    [task_local]
    1 0 * * * https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/Nodeseek_NsCheckin.js, tag=NS🍗签到, img-url=https://raw.githubusercontent.com/fmz200/wool_scripts/main/icons/author/ZenMoFeiShi.png, enabled=true
    [MITM]
    hostname = www.nodeseek.com

    */

    const NS_HEADER_KEY = "NS_NodeseekHeaders";
    const isGetHeader = typeof $request !== "undefined";

    const NEED_KEYS = [
      "Connection",
      "Accept-Encoding",
      "Priority",
      "Content-Type",
      "Origin",
      "refract-sign",
      "User-Agent",
      "refract-key",
      "Sec-Fetch-Mode",
      "Cookie",
      "Host",
      "Referer",
      "Accept-Language",
      "Accept",
    ];

    function pickNeedHeaders(src = {}) {
      const dst = {};
      const get = (name) =>
        src[name] ??
        src[name.toLowerCase()] ??
        src[name.toUpperCase()];
      for (const k of NEED_KEYS) {
        const v = get(k);
        if (v !== undefined) dst[k] = v;
      }
      return dst;
    }

    if (isGetHeader) {
      const allHeaders = $request.headers || {};
      const picked = pickNeedHeaders(allHeaders);

      if (!picked || Object.keys(picked).length === 0) {
        console.log("[NS] picked headers empty:", JSON.stringify(allHeaders));
        $notify("NS Headers 获取失败", "", "未获取到指定请求头，请重新再试一次。");
        $done({});
      } else {
        const ok = $prefs.setValueForKey(JSON.stringify(picked), NS_HEADER_KEY);
        console.log("[NS] saved picked headers:", JSON.stringify(picked));
        if (ok) {
          $notify("NS Headers 获取成功", "", "指定请求头已持久化保存。");
        } else {
          $notify("NS Headers 保存失败", "", "写入持久化存储失败，请检查配置。");
        }
        $done({});
      }
    } else {
      // 🔹 读取已保存指定 headers，重放签到请求：https://www.nodeseek.com/api/attendance?random=true
      const raw = $prefs.valueForKey(NS_HEADER_KEY);
      if (!raw) {
        $notify("NS签到结果", "无法签到", "本地没有已保存的请求头，请先抓包访问一次 个人页面。");
        $done();
      }

      let savedHeaders = {};
      try {
        savedHeaders = JSON.parse(raw) || {};
      } catch (e) {
        console.log("[NS] parse saved headers failed:", e);
        $notify("NS签到结果", "无法签到", "本地保存的请求头数据损坏，请重新访问一次个人页面。");
        $done();
      }

      const url = `https://www.nodeseek.com/api/attendance?random=true`;
      const method = `POST`;

      const headers = {
        Connection: savedHeaders["Connection"] || `keep-alive`,
        "Accept-Encoding":
          savedHeaders["Accept-Encoding"] || `gzip, deflate, br`,
        Priority: savedHeaders["Priority"] || `u=3, i`,
        "Content-Type":
          savedHeaders["Content-Type"] || `text/plain;charset=UTF-8`,
        Origin: savedHeaders["Origin"] || `https://www.nodeseek.com`,
        "refract-sign": savedHeaders["refract-sign"] || ``,
        "User-Agent":
          savedHeaders["User-Agent"] ||
          `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7.2 Mobile/15E148 Safari/604.1`,
        "refract-key": savedHeaders["refract-key"] || ``,
        "Sec-Fetch-Mode": savedHeaders["Sec-Fetch-Mode"] || `cors`,
        Cookie: savedHeaders["Cookie"] || ``,
        Host: savedHeaders["Host"] || `www.nodeseek.com`,
        Referer:
          savedHeaders["Referer"] ||
          `https://www.nodeseek.com/sw.js?v=0.3.33`,
        "Accept-Language":
          savedHeaders["Accept-Language"] || `zh-CN,zh-Hans;q=0.9`,
        Accept: savedHeaders["Accept"] || `*/*`,
      };

      const body = ``;

      const myRequest = {
        url: url,
        method: method,
        headers: headers,
        body: body,
      };

      $task.fetch(myRequest).then(
        (resp) => {
          const status = resp.statusCode;
          const body = resp.body || "";

          let msg = "";
          try {
            const obj = JSON.parse(body);
            msg = obj?.message ? String(obj.message) : "";
            console.log(`[NS签到] parsed message: ${msg || "(empty)"}`);
          } catch (e) {
            console.log(`[NS签到] JSON parse failed: ${e}`);
          }

          if (status === 403) {
            const content = `暂时被风控，稍后再试\n${
              msg ? `内容：${msg}` : `响应体：${body}`
            }`;
            console.log(`[NS签到] notify(403): ${content}`);
            $notify("NS签到结果", "403 风控", content);
          } else if (status === 500) {
            const content = msg || body || "服务器错误(500)，无返回内容";
            console.log(`[NS签到] notify(500): ${content}`);
            $notify("NS签到结果", "500 服务器错误", content);
          } else if (status >= 200 && status < 300) {
            const content = msg || "NS签到成功，但未返回 message";
            console.log(`[NS签到] notify(success): ${content}`);
            $notify("NS签到结果", "签到成功", content);
          } else {
            const content = msg || body || `请求失败，status=${status}`;
            console.log(`[NS签到] notify(other): ${content}`);
            $notify("NS签到结果", `请求异常 ${status}`, content);
          }

          $done();
        },
        (reason) => {
          const err = reason?.error ? String(reason.error) : String(reason || "");
          console.log(`[NS签到] request error: ${err}`);
          $notify("NS签到结果", "请求错误", err);
          $done();
        }
      );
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
