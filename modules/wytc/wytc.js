/*
 * Egern adapter for 芜优停车 签到与积分任务.
 * Original logic: ZenmoFeiShi/Qx wytc.js
 * The Qx globals below are scoped compatibility shims backed by Egern ctx.
 */

const MODULE_ID = "wytc";
const MODULE_NAME = "芜优停车 签到与积分任务";
const PREFIX = "WYTC";
const LAST_RESULT_KEY = "wytc.legacy.last_result";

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
    //2026/12/17  00:11
    /*
    @Name：芜优停车签到与积分任务（自动获取 CK）
    @Author：TG@ZenMoFiShi
    [rewrite_local]
    ^https:\/\/parking\.whcsbc\.com\/app\/api\/objs\/ url script-request-header https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/wytc.js
    ^https:\/\/parking\.whcsbc\.com\/app\/api\/objs\/.*(?:[Ll]ogin|thirdLogin).* url script-response-body https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/wytc.js

    [task_local]
    5 9 * * * https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/wytc.js, tag=芜优停车签到与积分任务, require-devices=18784FD7C73A, enabled=true

    [MITM]
    hostname = parking.whcsbc.com

    */
    const WYTC_NAME = "芜优停车";
    const WYTC_STATE_KEY = "wytc_qx_state_v1";
    const WYTC_BASE = "https://parking.whcsbc.com";
    const WYTC_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x1800512c) NetType/WIFI Language/zh_CN";
    const WYTC_REFERER = "https://servicewechat.com/wxf5fd3fbd756d622e/179/page-frame.html";
    const WYTC_NAV_TASKS = { park_search_navigation: 1, charge_search_navigation: 1 };

    function wytcHeader(headers, name) {
        const keys = Object.keys(headers || {});
        for (let i = 0; i < keys.length; i++) {
            if (keys[i].toLowerCase() === String(name).toLowerCase()) return String(headers[keys[i]] || "");
        }
        return "";
    }

    function wytcLoad() {
        try { return JSON.parse($prefs.valueForKey(WYTC_STATE_KEY) || "{}") || {}; } catch (e) { return {}; }
    }

    function wytcSave(state) {
        $prefs.setValueForKey(JSON.stringify(state), WYTC_STATE_KEY);
    }

    function wytcNotify(title, body) {
        $notify(WYTC_NAME, title, body || "");
    }

    function wytcLog(text) {
        console.log("[芜优停车] " + text);
    }

    function wytcError(err) {
        return (err && (err.message || err.error)) || String(err || "未知错误");
    }

    function wytcSleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    function wytcApplyToken(token, userCode, source) {
        token = String(token || "").trim();
        if (!/^[0-9A-Za-z_-]{16,80}$/.test(token)) return false;
        const st = wytcLoad();
        const first = !st.token;
        let changed = false;
        if (st.token !== token) {
            st.token = token;
            changed = true;
        }
        if (userCode && st.userCode !== String(userCode)) {
            st.userCode = String(userCode);
            changed = true;
        }
        if (!changed) return false;
        st.updatedAt = Date.now();
        wytcSave(st);
        wytcLog("CK 已" + (first ? "获取" : "更新") + "（" + source + "）");
        if (first) wytcNotify("CK 获取成功", "登录凭证已自动保存，每日自动签到并进行积分任务");
        return true;
    }

    function wytcCaptureRequest(req) {
        const headers = (req && req.headers) || {};
        let token = wytcHeader(headers, "x-token").trim();
        let userCode = "";
        if (!token) {
            const cookie = wytcHeader(headers, "cookie");
            const m = cookie.match(/(?:^|;\s*)nervsid=([^;]+)/);
            if (m) token = decodeURIComponent(m[1]).trim();
        }
        if (req && req.url) {
            const um = String(req.url).match(/[?&]userCode=([^&]+)/);
            if (um) {
                try {
                    const u = JSON.parse(decodeURIComponent(um[1]));
                    if (u && u.userToken && !token) token = String(u.userToken).trim();
                    if (u && u.userCode) userCode = String(u.userCode);
                } catch (e) {}
            }
        }
        wytcApplyToken(token, userCode, "请求");
    }

    function wytcCaptureResponse(resp) {
        const body = resp && resp.body;
        if (!body || typeof body !== "string") return;
        let json = null;
        try { json = JSON.parse(body); } catch (e) { return; }
        const data = json && json.data;
        if (data && data.userToken) {
            wytcApplyToken(data.userToken, data.userCode ? String(data.userCode) : "", "登录响应");
        }
    }

    function wytcFetch(method, path, payload, token) {
        const headers = {
            "Accept": "*/*",
            "Content-Type": "application/json",
            "X-Token": token,
            "cookie": "nervsid=" + token,
            "Referer": WYTC_REFERER,
            "User-Agent": WYTC_UA,
            "organize": "[object Null]",
            "thToken": ""
        };
        const opts = { url: WYTC_BASE + path, method: method, headers: headers };
        if (payload !== null && payload !== undefined) opts.body = JSON.stringify(payload);
        return new Promise((resolve, reject) => {
            let settled = false;
            const timer = setTimeout(() => {
                if (settled) return;
                settled = true;
                reject(new Error("请求超时"));
            }, 20000);
            $task.fetch(opts).then(res => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                resolve(res);
            }, err => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                reject(new Error(wytcError(err)));
            });
        });
    }

    function wytcIsOk(json) {
        return !!(json && (json.success === true || String(json.code) === "200"));
    }

    async function wytcApi(method, path, payload, token) {
        let lastErr = null;
        for (let attempt = 0; attempt < 3; attempt++) {
            try {
                const res = await wytcFetch(method, path, payload, token);
                const text = res && res.body ? String(res.body) : "";
                let json = null;
                try { json = JSON.parse(text); } catch (e) {}
                const status = Number(res && res.statusCode) || 0;
                const authCode = json ? String(json.code || "") : "";
                if (status === 401 || status === 403 || (json && (/NeedLogin|LoginInvalid|AccountDisable/.test(authCode) || json.errType === "AuthorizationError"))) {
                    const err = new Error((json && json.msg) || "需要登录");
                    err.needLogin = true;
                    throw err;
                }
                if (json) return { status: status, json: json };
                if (status === 200 && !text) return { status: status, json: {} };
                throw new Error("返回内容异常（HTTP " + status + "）");
            } catch (e) {
                if (e && e.needLogin) throw e;
                lastErr = e;
                if (attempt < 2) await wytcSleep(1200 + attempt * 800);
            }
        }
        throw lastErr;
    }

    async function wytcTask() {
        const state = wytcLoad();
        const token = String(state.token || "");
        if (!token) {
            wytcNotify("尚未获取 CK", "请打开芜优停车小程序并进入一次，QX 会自动捕获登录凭证");
            return;
        }

        const me = await wytcApi("GET", "/app/api/objs/CurrentUser", null, token);
        if (!wytcIsOk(me.json)) throw new Error(me.json.msg || "登录状态校验失败");
        const accountName = String((me.json.data || {}).accountName || "");
        if (accountName && accountName !== state.accountName) {
            state.accountName = accountName;
            wytcSave(state);
        }

        const lines = [];
        let progress = 0;
        let pointsBefore = null;
        let pointsAfter = null;

        try {
            const pd = await wytcApi("GET", "/app/api/objs/user_point/detail", null, token);
            if (wytcIsOk(pd.json)) pointsBefore = Number((pd.json.data || {}).point);
        } catch (e) {
            if (e && e.needLogin) throw e;
        }

        const listRes = await wytcApi("GET", "/app/api/objs/user_task/user_task_list", null, token);
        if (!wytcIsOk(listRes.json)) throw new Error(listRes.json.msg || "任务列表获取失败");
        let tasks = Array.isArray(listRes.json.data) ? listRes.json.data : [];

        const signTask = tasks.find(t => t && t.taskKey === "sign_in");
        if (!signTask || Number(signTask.taskStatus) !== 3) {
            try {
                const r = await wytcApi("GET", "/app/api/objs/user_task/sign_in", null, token);
                if (wytcIsOk(r.json)) {
                    const p = Number((r.json.data || {}).point) || 0;
                    lines.push("签到：成功" + (p > 0 ? " +" + p + " 积分" : ""));
                    progress++;
                } else if (/已签到/.test(String(r.json.msg || ""))) {
                    lines.push("签到：今日已签到");
                } else {
                    lines.push("签到：失败（" + (r.json.msg || r.json.code || "未知") + "）");
                }
            } catch (e) {
                if (e && e.needLogin) throw e;
                lines.push("签到：失败（" + wytcError(e) + "）");
            }
        } else {
            lines.push("签到：今日已签到");
        }

        const tried = {};
        const manual = [];
        for (let pass = 0; pass < 4; pass++) {
            const tr = await wytcApi("GET", "/app/api/objs/user_task/user_task_list", null, token);
            if (!wytcIsOk(tr.json)) break;
            tasks = Array.isArray(tr.json.data) ? tr.json.data : [];
            let did = false;
            for (let i = 0; i < tasks.length; i++) {
                const t = tasks[i];
                if (!t || !t.taskKey || t.taskKey === "sign_in") continue;
                if (t.taskStatus === undefined || t.taskStatus === null) continue;
                const st = Number(t.taskStatus);
                const name = t.taskName || t.taskKey;
                const mark = t.taskKey + ":" + st;
                if (tried[mark]) continue;

                if (st === 0) {
                    tried[mark] = 1;
                    try {
                        const r = await wytcApi("POST", "/app/api/objs/user_task/receive_task", { taskKey: t.taskKey }, token);
                        if (wytcIsOk(r.json)) {
                            wytcLog("领取任务：" + name);
                            did = true;
                        } else {
                            lines.push(name + "：领取任务失败（" + (r.json.msg || r.json.code || "未知") + "）");
                        }
                    } catch (e) {
                        if (e && e.needLogin) throw e;
                        lines.push(name + "：领取任务失败（" + wytcError(e) + "）");
                    }
                } else if (st === 2) {
                    tried[mark] = 1;
                    try {
                        const r = await wytcApi("POST", "/app/api/objs/user_task/receive_task_reward", { taskKey: t.taskKey }, token);
                        if (wytcIsOk(r.json)) {
                            const p = Number((r.json.data || {}).point) || 0;
                            lines.push(name + "：领取成功" + (p > 0 ? " +" + p + " 积分" : ""));
                            progress++;
                            did = true;
                        } else {
                            lines.push(name + "：领取失败（" + (r.json.msg || r.json.code || "未知") + "）");
                        }
                    } catch (e) {
                        if (e && e.needLogin) throw e;
                        lines.push(name + "：领取失败（" + wytcError(e) + "）");
                    }
                } else if (st === 1) {
                    if (WYTC_NAV_TASKS[t.taskKey]) {
                        tried[mark] = 1;
                        try {
                            const signVal = Number(t.createAt) || Math.floor(Date.now() / 1000);
                            const n = await wytcApi("POST", "/app/api/objs/user_task/everyday_task_notify", { taskKey: t.taskKey, sign: signVal }, token);
                            if (!wytcIsOk(n.json)) {
                                lines.push(name + "：任务上报失败（" + (n.json.msg || n.json.code || "未知") + "）");
                                continue;
                            }
                            await wytcSleep(2500);
                            const r = await wytcApi("POST", "/app/api/objs/user_task/receive_task_reward", { taskKey: t.taskKey }, token);
                            if (wytcIsOk(r.json)) {
                                const p = Number((r.json.data || {}).point) || 0;
                                lines.push(name + "：完成" + (p > 0 ? " +" + p + " 积分" : ""));
                                progress++;
                            } else {
                                lines.push(name + "：奖励领取失败（" + (r.json.msg || r.json.code || "未知") + "）");
                            }
                        } catch (e) {
                            if (e && e.needLogin) throw e;
                            lines.push(name + "：失败（" + wytcError(e) + "）");
                        }
                    } else if (manual.indexOf(name) < 0) {
                        manual.push(name);
                    }
                }
            }
            if (!did) break;
        }

        try {
            const pd2 = await wytcApi("GET", "/app/api/objs/user_point/detail", null, token);
            if (wytcIsOk(pd2.json)) pointsAfter = Number((pd2.json.data || {}).point);
        } catch (e) {
            if (e && e.needLogin) throw e;
        }

        let diff = 0;
        if (pointsBefore !== null && pointsAfter !== null) {
            diff = pointsAfter - pointsBefore;
            lines.push("积分：" + pointsBefore + " → " + pointsAfter + (diff ? "（" + (diff > 0 ? "+" : "") + diff + "）" : ""));
        } else if (pointsAfter !== null) {
            lines.push("当前积分：" + pointsAfter);
        }
        if (manual.length) lines.push("需手动：" + manual.join("、"));

        let title;
        if (diff > 0) title = "今日任务 +" + diff + " 积分";
        else if (progress > 0) title = "任务执行完成";
        else title = "今日任务已完成";

        const body = lines.join("\n");
        wytcLog(body.replace(/\n/g, " | "));
        wytcNotify(title, body);
    }

    if (typeof $response !== "undefined" && $response) {
        try { wytcCaptureResponse($response); } catch (e) { wytcLog("CK 保存失败：" + wytcError(e)); }
        $done({ body: $response.body });
    } else if (typeof $request !== "undefined" && $request) {
        try { wytcCaptureRequest($request); } catch (e) { wytcLog("CK 保存失败：" + wytcError(e)); }
        $done({});
    } else if (typeof $task !== "undefined" && $task) {
        wytcTask().catch(err => {
            const msg = wytcError(err);
            wytcLog("任务失败：" + msg);
            if (err && err.needLogin) {
                wytcNotify("CK 已失效", "请打开芜优停车小程序重新进入一次，QX 会自动更新 CK");
            } else {
                wytcNotify("任务失败", msg.slice(0, 120));
            }
        }).then(() => $done(), () => $done());
    } else if (typeof $done === "function") {
        $done({});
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
