/*
 * Egern adapter for 皖小能/芜湖充换电 签到.
 * Original logic: ZenmoFeiShi/Qx wxnwhchd.js
 * The Qx globals below are scoped compatibility shims backed by Egern ctx.
 */

const MODULE_ID = "wxnwhchd";
const MODULE_NAME = "皖小能/芜湖充换电 签到";
const PREFIX = "WXNWHCHD";
const LAST_RESULT_KEY = "wxnwhchd.legacy.last_result";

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
    //2026/12/18  15:28
    /*
    @Name：皖小能与芜湖充换电自动签到（自动获取与刷新 CK）
    @Author：TG@ZenMoFiShi
    [rewrite_local]
    ^https:\/\/(?:ahzhyy|ahzhyy-xcx)\.ahcce\.com\/(?:api\/+)?recharge-(mini-program\/mt|mobile\/app)\/auth\/(appletLogin|token|appAuth) url script-response-body https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/wxnwhchd.js
    ^https:\/\/(?:ahzhyy|ahzhyy-xcx)\.ahcce\.com\/(?:api\/+)?recharge-(mini-program\/mt|mobile\/app)\/ url script-request-header https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/wxnwhchd.js

    [task_local]
    35 8 * * * https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/wxnwhchd.js, tag=皖小能与芜湖充换电每日签到, require-devices=18784FD7C73A, enabled=true

    [MITM]
    hostname = ahzhyy-xcx.ahcce.com, ahzhyy.ahcce.com

    */

    const WXN_HOST = "https://ahzhyy-xcx.ahcce.com";
    const WXN_SM4_KEY = "1E5A3925017B5845DF475B030CC393AA";
    const WXN_SM4_IV = "AEC619E4D414A505BA56488343AD0407";
    const WXN_SALT = "DaG+ptpzB542IHnoqQtvbg==";
    const WXN_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x1800512c) NetType/WIFI Language/zh_CN";
    const WXN_DEVICE_DEFAULT = "7b5a2e04-2f4a-4c63-9c3a-8f7b6d2e1a55";

    const WXN_PROFILES = {
        whchd: {
            key: "whchd",
            name: "芜湖充换电",
            appId: "wxeae7a544ba694d1f",
            appSecret: "e9995a7103307eb5263e5f87393d2c7b",
            apiBase: WXN_HOST + "/recharge-mini-program/mt",
            routeBase: "/recharge-mini-program/mt",
            signBase: "/shopVipLevel",
            store: "wxn_qx_state_v1",
            referer: "https://servicewechat.com/wxeae7a544ba694d1f/83/page-frame.html",
            legacy: true,
            needsAppAuth: true
        },
        wxnm: {
            key: "wxnm",
            name: "皖小能",
            appId: "wx59a2ef1d6b61ab30",
            appSecret: "",
            apiBase: WXN_HOST + "/recharge-mobile/app",
            routeBase: "/recharge-mobile/app",
            signBase: "/shopVip",
            store: "wxnm_qx_state_v1",
            referer: "https://servicewechat.com/wx59a2ef1d6b61ab30/155/page-frame.html",
            legacy: false,
            needsAppAuth: false
        }
    };
    const WXN_PROFILE_LIST = [WXN_PROFILES.wxnm, WXN_PROFILES.whchd];

    const WXN_B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

    function wxnUtf8Bytes(str) {
        const out = [];
        for (let i = 0; i < str.length; i++) {
            let c = str.charCodeAt(i);
            if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
                const c2 = str.charCodeAt(i + 1);
                if (c2 >= 0xdc00 && c2 <= 0xdfff) {
                    c = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
                    i++;
                }
            }
            if (c < 0x80) out.push(c);
            else if (c < 0x800) {
                out.push(0xc0 | (c >> 6));
                out.push(0x80 | (c & 63));
            } else if (c < 0x10000) {
                out.push(0xe0 | (c >> 12));
                out.push(0x80 | ((c >> 6) & 63));
                out.push(0x80 | (c & 63));
            } else {
                out.push(0xf0 | (c >> 18));
                out.push(0x80 | ((c >> 12) & 63));
                out.push(0x80 | ((c >> 6) & 63));
                out.push(0x80 | (c & 63));
            }
        }
        return out;
    }

    function wxnFromUtf8(arr) {
        let s = "";
        let i = 0;
        while (i < arr.length) {
            const b = arr[i++];
            if (b < 0x80) s += String.fromCharCode(b);
            else if (b >= 0xc0 && b < 0xe0 && i < arr.length) {
                s += String.fromCharCode(((b & 31) << 6) | (arr[i++] & 63));
            } else if (b >= 0xe0 && b < 0xf0 && i + 1 < arr.length) {
                s += String.fromCharCode(((b & 15) << 12) | ((arr[i++] & 63) << 6) | (arr[i++] & 63));
            } else if (b >= 0xf0 && i + 2 < arr.length) {
                let cp = ((b & 7) << 18) | ((arr[i++] & 63) << 12) | ((arr[i++] & 63) << 6) | (arr[i++] & 63);
                cp -= 0x10000;
                s += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 1023));
            }
        }
        return s;
    }

    function wxnHexToBytes(hex) {
        const out = [];
        for (let i = 0; i + 1 < hex.length; i += 2) out.push(parseInt(hex.substr(i, 2), 16));
        return out;
    }

    function wxnBytesToHex(arr) {
        let s = "";
        for (let i = 0; i < arr.length; i++) s += (arr[i] < 16 ? "0" : "") + arr[i].toString(16);
        return s;
    }

    function wxnB64Encode(str) {
        const bytes = wxnUtf8Bytes(str);
        let out = "";
        for (let i = 0; i < bytes.length; i += 3) {
            const b0 = bytes[i];
            const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
            const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
            out += WXN_B64.charAt(b0 >> 2);
            out += WXN_B64.charAt(((b0 & 3) << 4) | (b1 >> 4));
            out += i + 1 < bytes.length ? WXN_B64.charAt(((b1 & 15) << 2) | (b2 >> 6)) : "=";
            out += i + 2 < bytes.length ? WXN_B64.charAt(b2 & 63) : "=";
        }
        return out;
    }

    function wxnB64Decode(str) {
        const clean = String(str || "").replace(/[^A-Za-z0-9+/=]/g, "");
        const out = [];
        for (let i = 0; i < clean.length; i += 4) {
            const c0 = WXN_B64.indexOf(clean.charAt(i));
            const c1 = WXN_B64.indexOf(clean.charAt(i + 1));
            const c2 = clean.charAt(i + 2) === "=" ? -1 : WXN_B64.indexOf(clean.charAt(i + 2));
            const c3 = clean.charAt(i + 3) === "=" ? -1 : WXN_B64.indexOf(clean.charAt(i + 3));
            if (c0 < 0 || c1 < 0) break;
            out.push((c0 << 2) | (c1 >> 4));
            if (c2 >= 0) out.push(((c1 & 15) << 4) | (c2 >> 2));
            if (c2 >= 0 && c3 >= 0) out.push(((c2 & 3) << 6) | c3);
        }
        return wxnFromUtf8(out);
    }

    const WXN_SBOX = [
        0xd6, 0x90, 0xe9, 0xfe, 0xcc, 0xe1, 0x3d, 0xb7, 0x16, 0xb6, 0x14, 0xc2, 0x28, 0xfb, 0x2c, 0x05,
        0x2b, 0x67, 0x9a, 0x76, 0x2a, 0xbe, 0x04, 0xc3, 0xaa, 0x44, 0x13, 0x26, 0x49, 0x86, 0x06, 0x99,
        0x9c, 0x42, 0x50, 0xf4, 0x91, 0xef, 0x98, 0x7a, 0x33, 0x54, 0x0b, 0x43, 0xed, 0xcf, 0xac, 0x62,
        0xe4, 0xb3, 0x1c, 0xa9, 0xc9, 0x08, 0xe8, 0x95, 0x80, 0xdf, 0x94, 0xfa, 0x75, 0x8f, 0x3f, 0xa6,
        0x47, 0x07, 0xa7, 0xfc, 0xf3, 0x73, 0x17, 0xba, 0x83, 0x59, 0x3c, 0x19, 0xe6, 0x85, 0x4f, 0xa8,
        0x68, 0x6b, 0x81, 0xb2, 0x71, 0x64, 0xda, 0x8b, 0xf8, 0xeb, 0x0f, 0x4b, 0x70, 0x56, 0x9d, 0x35,
        0x1e, 0x24, 0x0e, 0x5e, 0x63, 0x58, 0xd1, 0xa2, 0x25, 0x22, 0x7c, 0x3b, 0x01, 0x21, 0x78, 0x87,
        0xd4, 0x00, 0x46, 0x57, 0x9f, 0xd3, 0x27, 0x52, 0x4c, 0x36, 0x02, 0xe7, 0xa0, 0xc4, 0xc8, 0x9e,
        0xea, 0xbf, 0x8a, 0xd2, 0x40, 0xc7, 0x38, 0xb5, 0xa3, 0xf7, 0xf2, 0xce, 0xf9, 0x61, 0x15, 0xa1,
        0xe0, 0xae, 0x5d, 0xa4, 0x9b, 0x34, 0x1a, 0x55, 0xad, 0x93, 0x32, 0x30, 0xf5, 0x8c, 0xb1, 0xe3,
        0x1d, 0xf6, 0xe2, 0x2e, 0x82, 0x66, 0xca, 0x60, 0xc0, 0x29, 0x23, 0xab, 0x0d, 0x53, 0x4e, 0x6f,
        0xd5, 0xdb, 0x37, 0x45, 0xde, 0xfd, 0x8e, 0x2f, 0x03, 0xff, 0x6a, 0x72, 0x6d, 0x6c, 0x5b, 0x51,
        0x8d, 0x1b, 0xaf, 0x92, 0xbb, 0xdd, 0xbc, 0x7f, 0x11, 0xd9, 0x5c, 0x41, 0x1f, 0x10, 0x5a, 0xd8,
        0x0a, 0xc1, 0x31, 0x88, 0xa5, 0xcd, 0x7b, 0xbd, 0x2d, 0x74, 0xd0, 0x12, 0xb8, 0xe5, 0xb4, 0xb0,
        0x89, 0x69, 0x97, 0x4a, 0x0c, 0x96, 0x77, 0x7e, 0x65, 0xb9, 0xf1, 0x09, 0xc5, 0x6e, 0xc6, 0x84,
        0x18, 0xf0, 0x7d, 0xec, 0x3a, 0xdc, 0x4d, 0x20, 0x79, 0xee, 0x5f, 0x3e, 0xd7, 0xcb, 0x39, 0x48
    ];

    function wxnRotl(x, n) {
        n = n % 32;
        return ((x << n) | (x >>> (32 - n))) >>> 0;
    }

    function wxnSm4Tau(x) {
        const b0 = WXN_SBOX[(x >>> 24) & 0xff];
        const b1 = WXN_SBOX[(x >>> 16) & 0xff];
        const b2 = WXN_SBOX[(x >>> 8) & 0xff];
        const b3 = WXN_SBOX[x & 0xff];
        return ((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0;
    }

    function wxnSm4Rk(key) {
        const FK = [0xa3b1bac6, 0x56aa3350, 0x677d9197, 0xb27022dc];
        const K = new Array(36);
        const rk = new Array(32);
        for (let i = 0; i < 4; i++) {
            const mk = ((key[i * 4] << 24) | (key[i * 4 + 1] << 16) | (key[i * 4 + 2] << 8) | key[i * 4 + 3]) >>> 0;
            K[i] = (mk ^ FK[i]) >>> 0;
        }
        for (let i = 0; i < 32; i++) {
            const q = i * 4;
            const ck = ((((q * 7) & 0xff) << 24) | ((((q + 1) * 7) & 0xff) << 16) | ((((q + 2) * 7) & 0xff) << 8) | (((q + 3) * 7) & 0xff)) >>> 0;
            const x = (K[i + 1] ^ K[i + 2] ^ K[i + 3] ^ ck) >>> 0;
            const t = wxnSm4Tau(x);
            const tp = (t ^ wxnRotl(t, 13) ^ wxnRotl(t, 23)) >>> 0;
            K[i + 4] = (K[i] ^ tp) >>> 0;
            rk[i] = K[i + 4];
        }
        return rk;
    }

    function wxnSm4Block(block, rk, decrypt) {
        const X = new Array(36);
        for (let i = 0; i < 4; i++) {
            X[i] = ((block[i * 4] << 24) | (block[i * 4 + 1] << 16) | (block[i * 4 + 2] << 8) | block[i * 4 + 3]) >>> 0;
        }
        for (let i = 0; i < 32; i++) {
            const r = decrypt ? rk[31 - i] : rk[i];
            const t = (X[i + 1] ^ X[i + 2] ^ X[i + 3] ^ r) >>> 0;
            const tau = wxnSm4Tau(t);
            const l = (tau ^ wxnRotl(tau, 2) ^ wxnRotl(tau, 10) ^ wxnRotl(tau, 18) ^ wxnRotl(tau, 24)) >>> 0;
            X[i + 4] = (X[i] ^ l) >>> 0;
        }
        const out = new Array(16);
        for (let j = 0; j < 4; j++) {
            const w = X[35 - j];
            out[j * 4] = (w >>> 24) & 0xff;
            out[j * 4 + 1] = (w >>> 16) & 0xff;
            out[j * 4 + 2] = (w >>> 8) & 0xff;
            out[j * 4 + 3] = w & 0xff;
        }
        return out;
    }

    function wxnSm4Encrypt(str) {
        const key = wxnHexToBytes(WXN_SM4_KEY);
        let prev = wxnHexToBytes(WXN_SM4_IV);
        const rk = wxnSm4Rk(key);
        const data = wxnUtf8Bytes(str);
        const pad = 16 - (data.length % 16);
        for (let i = 0; i < pad; i++) data.push(pad);
        const out = [];
        for (let off = 0; off < data.length; off += 16) {
            const blk = new Array(16);
            for (let i = 0; i < 16; i++) blk[i] = data[off + i] ^ prev[i];
            const enc = wxnSm4Block(blk, rk, false);
            for (let i = 0; i < 16; i++) out.push(enc[i]);
            prev = enc;
        }
        return wxnBytesToHex(out);
    }

    function wxnSm4Decrypt(hex) {
        if (!hex || hex.length % 32 !== 0) return "";
        const key = wxnHexToBytes(WXN_SM4_KEY);
        let prev = wxnHexToBytes(WXN_SM4_IV);
        const rk = wxnSm4Rk(key);
        const raw = wxnHexToBytes(hex);
        const out = [];
        for (let off = 0; off < raw.length; off += 16) {
            const blk = raw.slice(off, off + 16);
            const dec = wxnSm4Block(blk, rk, true);
            for (let i = 0; i < 16; i++) out.push(dec[i] ^ prev[i]);
            prev = blk;
        }
        const pad = out[out.length - 1];
        if (pad < 1 || pad > 16) return "";
        return wxnFromUtf8(out.slice(0, out.length - pad));
    }

    function wxnSm3Hex(str) {
        const IV = [0x7380166f, 0x4914b2b9, 0x172442d7, 0xda8a0600, 0xa96f30bc, 0x163138aa, 0xe38dee4d, 0xb0fb0e4e];
        const bytes = wxnUtf8Bytes(str);
        const bitLen = bytes.length * 8;
        bytes.push(0x80);
        while (bytes.length % 64 !== 56) bytes.push(0);
        const hi = Math.floor(bitLen / 4294967296);
        const lo = bitLen >>> 0;
        bytes.push((hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff);
        bytes.push((lo >>> 24) & 0xff, (lo >>> 16) & 0xff, (lo >>> 8) & 0xff, lo & 0xff);
        const V = IV.slice();
        const rot = (x, n) => ((x << n) | (x >>> (32 - n))) >>> 0;
        const P0 = x => (x ^ rot(x, 9) ^ rot(x, 17)) >>> 0;
        const P1 = x => (x ^ rot(x, 15) ^ rot(x, 23)) >>> 0;
        for (let off = 0; off < bytes.length; off += 64) {
            const W = new Array(68);
            for (let i = 0; i < 16; i++) {
                const j = off + i * 4;
                W[i] = ((bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3]) >>> 0;
            }
            for (let j = 16; j < 68; j++) {
                W[j] = (P1((W[j - 16] ^ W[j - 9] ^ rot(W[j - 3], 15)) >>> 0) ^ rot(W[j - 13], 7) ^ W[j - 6]) >>> 0;
            }
            let A = V[0], B = V[1], C = V[2], D = V[3], E = V[4], F = V[5], G = V[6], H = V[7];
            for (let j = 0; j < 64; j++) {
                const T = j < 16 ? 0x79cc4519 : 0x7a879d8a;
                const A12 = rot(A, 12);
                const SS1 = rot((((A12 + E) >>> 0) + rot(T, j % 32)) >>> 0, 7);
                const SS2 = (SS1 ^ A12) >>> 0;
                const Wp = (W[j] ^ W[j + 4]) >>> 0;
                const FF = j < 16 ? (A ^ B ^ C) >>> 0 : ((A & B) | (A & C) | (B & C)) >>> 0;
                const GG = j < 16 ? (E ^ F ^ G) >>> 0 : ((E & F) | (~E & G)) >>> 0;
                const TT1 = (((FF + D) >>> 0) + SS2 + Wp) >>> 0;
                const TT2 = (((GG + H) >>> 0) + SS1 + W[j]) >>> 0;
                D = C;
                C = rot(B, 9);
                B = A;
                A = TT1;
                H = G;
                G = rot(F, 19);
                F = E;
                E = P0(TT2);
            }
            V[0] = (V[0] ^ A) >>> 0;
            V[1] = (V[1] ^ B) >>> 0;
            V[2] = (V[2] ^ C) >>> 0;
            V[3] = (V[3] ^ D) >>> 0;
            V[4] = (V[4] ^ E) >>> 0;
            V[5] = (V[5] ^ F) >>> 0;
            V[6] = (V[6] ^ G) >>> 0;
            V[7] = (V[7] ^ H) >>> 0;
        }
        let hex = "";
        for (let i = 0; i < 8; i++) hex += ("00000000" + V[i].toString(16)).slice(-8);
        return hex;
    }

    function wxnHeader(headers, name) {
        const keys = Object.keys(headers || {});
        const lower = name.toLowerCase();
        for (let i = 0; i < keys.length; i++) {
            if (keys[i].toLowerCase() === lower) return String(headers[keys[i]] || "");
        }
        return "";
    }

    function wxnLoad(profile) {
        const p = profile || WXN_PROFILES.whchd;
        let state = {};
        try { state = JSON.parse($prefs.valueForKey(p.store) || "{}") || {}; } catch (e) { state = {}; }
        if (!state.device) state.device = WXN_DEVICE_DEFAULT;
        return state;
    }

    function wxnSave(profile, state) {
        const p = profile || WXN_PROFILES.whchd;
        state.updatedAt = Date.now();
        $prefs.setValueForKey(JSON.stringify(state), p.store);
    }

    function wxnIsApiUrl(url) {
        return /^https:\/\/(?:ahzhyy|ahzhyy-xcx)\.ahcce\.com\/(?:api\/+)?recharge-(?:mini-program\/mt|mobile\/app)\//.test(String(url || ""));
    }

    function wxnProfileByUrl(url) {
        const u = String(url || "");
        if (u.indexOf("/recharge-mini-program/mt") >= 0) return WXN_PROFILES.whchd;
        if (u.indexOf("/recharge-mobile/") >= 0) return WXN_PROFILES.wxnm;
        return null;
    }

    function wxnProfileByReferer(headers) {
        const ref = wxnHeader(headers || {}, "Referer");
        if (ref.indexOf("wx59a2ef1d6b61ab30") >= 0) return WXN_PROFILES.wxnm;
        if (ref.indexOf("wxeae7a544ba694d1f") >= 0) return WXN_PROFILES.whchd;
        return null;
    }

    function wxnDetectProfile(url, headers) {
        return wxnProfileByUrl(url) || wxnProfileByReferer(headers);
    }

    function wxnNotify(profile, title, body) {
        $notify((profile && profile.name) || "皖小能", title, body || "");
    }

    function wxnLog(profile, msg) {
        console.log("[" + ((profile && profile.name) || "皖小能") + "] " + msg);
    }

    function wxnError(err) {
        return (err && (err.message || err.error)) || String(err || "未知错误");
    }

    function wxnRandomHex(bytes) {
        let s = "";
        for (let i = 0; i < bytes; i++) {
            const v = Math.floor(Math.random() * 256);
            s += (v < 16 ? "0" : "") + v.toString(16);
        }
        return s;
    }

    function wxnZeroHash() {
        let s = "";
        for (let i = 0; i < 64; i++) s += "0";
        return s;
    }

    function wxnJwtExp(jwt) {
        try {
            const parts = String(jwt || "").split(".");
            if (parts.length < 2) return 0;
            let p = parts[1].replace(/-/g, "+").replace(/_/g, "/");
            while (p.length % 4) p += "=";
            const json = wxnB64Decode(p);
            const obj = JSON.parse(json);
            return obj && obj.exp ? Number(obj.exp) * 1000 : 0;
        } catch (e) {
            return 0;
        }
    }

    function wxnApplyAuthData(state, data) {
        if (!data || typeof data !== "object") return false;
        let changed = false;
        if (typeof data.access_token === "string" && data.access_token) {
            if (state.ck !== data.access_token) changed = true;
            state.ck = data.access_token;
            state.ckExp = wxnJwtExp(data.access_token) || (Date.now() + Number(data.expires_in || 2592000) * 1000);
        }
        if (typeof data.refresh_token === "string" && data.refresh_token) {
            if (state.rt !== data.refresh_token) changed = true;
            state.rt = data.refresh_token;
        }
        const user = data.nick_name || data.user_name || data.phone;
        if (user && state.user !== String(user)) {
            state.user = String(user);
            changed = true;
        }
        return changed;
    }

    function wxnSignedHeaders(state, profile, routePath, bodyHex, opts) {
        opts = opts || {};
        const p = profile || WXN_PROFILES.whchd;
        const hdr = {
            "x-recharge-device": state.device || WXN_DEVICE_DEFAULT,
            "x-recharge-timestamp": String(Date.now()),
            "x-recharge-version": "1.0.0",
            "x-recharge-sourcetype": "4",
            "x-recharge-systemnum": "10"
        };
        if (!opts.noAppAuth) {
            if (p.legacy) {
                if (state.appAuth) hdr["x-recharge-auth"] = state.appAuth;
            } else if (state.ck) {
                hdr["x-recharge-auth"] = state.ck;
            }
        }
        const keys = Object.keys(hdr).sort();
        let S = "";
        for (let i = 0; i < keys.length; i++) S += keys[i].toLowerCase() + ":" + hdr[keys[i]] + "\n";
        const b = wxnB64Encode(wxnSm3Hex(WXN_SALT + bodyHex));
        const v = "POST\n" + b + "\n" + S + routePath;
        hdr["x-recharge-signature"] = wxnB64Encode(wxnSm3Hex(WXN_SALT + v));
        return hdr;
    }

    async function wxnApi(state, profile, routePath, params, opts) {
        opts = opts || {};
        const p = profile || WXN_PROFILES.whchd;
        let bodyData;
        if (params === null) bodyData = p.legacy ? "" : wxnSm4Encrypt("{}");
        else bodyData = wxnSm4Encrypt(JSON.stringify(params));
        const signed = wxnSignedHeaders(state, p, routePath, bodyData, opts);
        const headers = {
            "Content-Type": "application/json;charset=UTF-8",
            "User-Agent": WXN_UA,
            "Referer": p.referer
        };
        if (p.legacy || opts.basicAuth) headers["Authorization"] = "Basic c2FiZXI6c2FiZXJfc2VjcmV0";
        const skeys = Object.keys(signed);
        for (let i = 0; i < skeys.length; i++) headers[skeys[i]] = signed[skeys[i]];
        if (opts.baseAuth && state.ck) headers["Base-Auth"] = state.ck;
        if (opts.tenant) headers["Tenant-Id"] = "000000";
        const resp = await $task.fetch({
            url: p.apiBase + routePath.substring(p.routeBase.length),
            method: "POST",
            headers: headers,
            body: JSON.stringify({ data: bodyData })
        });
        let outer = null;
        try { outer = JSON.parse(resp.body || ""); } catch (e) { outer = null; }
        let inner = null;
        if (outer && String(outer.isEncrypt) === "1" && outer.data) {
            try { inner = JSON.parse(wxnSm4Decrypt(outer.data)); } catch (e) { inner = null; }
        }
        return { status: resp.statusCode, outer: outer, inner: inner, raw: resp.body || "" };
    }

    function wxnApiOk(res) {
        return !!(res && res.inner && Number(res.inner.code) === 200 && res.inner.data !== undefined && res.inner.data !== null);
    }

    function wxnErrMsg(res) {
        if (!res) return "无响应";
        if (res.inner && res.inner.msg) return String(res.inner.msg);
        if (res.outer && res.outer.msg) return String(res.outer.msg);
        if (res.status && res.status !== 200) return "HTTP " + res.status;
        return "返回异常";
    }

    function wxnAuthFailed(res) {
        if (!res) return false;
        const msg = ((res.outer && res.outer.msg) || "") + " " + ((res.inner && res.inner.msg) || "");
        if (res.status === 401) return true;
        return /未授权|未登录|缺失令牌|登录.{0,4}(失效|过期)|token.{0,4}(失效|过期|无效)|鉴权失败/i.test(msg);
    }

    async function wxnEnsureAppAuth(state, profile) {
        const p = profile || WXN_PROFILES.whchd;
        const ttl = Number(state.appAuthTtl || 2592000 * 1000);
        const age = Date.now() - Number(state.appAuthAt || 0);
        if (state.appAuth && state.appAuthAt && age < ttl - 3 * 24 * 3600 * 1000) return;
        const params = {
            appId: p.appId,
            appSecret: p.appSecret,
            timestamp: Date.now(),
            hashKey: wxnZeroHash()
        };
        const res = await wxnApi(state, p, p.routeBase + "/auth/appAuth", params, { noAppAuth: true, tenant: false, baseAuth: false });
        if (!wxnApiOk(res) || !res.inner.data || !res.inner.data.appAuth) throw new Error("appAuth失败：" + wxnErrMsg(res));
        state.appAuth = res.inner.data.appAuth;
        state.appAuthAt = Date.now();
        state.appAuthTtl = Number(res.inner.data.timeout || 2592000) * 1000;
        wxnSave(p, state);
        wxnLog(p, "appAuth 已获取");
    }

    async function wxnRefresh(state, profile) {
        const p = profile || WXN_PROFILES.whchd;
        if (!state.rt) throw new Error("缺少 refreshToken");
        wxnLog(p, "开始刷新 CK");
        const params = { grantType: "refresh_token", refreshToken: state.rt, tenantId: "000000", scope: "all" };
        const res = await wxnApi(state, p, p.routeBase + "/auth/token", params, { tenant: true, baseAuth: false, basicAuth: true });
        if (!wxnApiOk(res) || !res.inner.data || !res.inner.data.access_token) throw new Error(wxnErrMsg(res));
        wxnApplyAuthData(state, res.inner.data);
        state.ckNotified = true;
        wxnSave(p, state);
        wxnLog(p, "CK 刷新成功（静默）");
        return true;
    }

    async function wxnApiAuth(state, profile, routePath, params) {
        const p = profile || WXN_PROFILES.whchd;
        let res = await wxnApi(state, p, routePath, params, { baseAuth: true });
        if (!wxnApiOk(res) && wxnAuthFailed(res) && state.rt) {
            wxnLog(p, "登录态失效，自动刷新 CK 后重试");
            await wxnRefresh(state, p);
            res = await wxnApi(state, p, routePath, params, { baseAuth: true });
        }
        return res;
    }

    async function wxnTaskProfile(profile) {
        const p = profile;
        wxnLog(p, "开始每日签到");
        const state = wxnLoad(p);
        if (!state.ck && !state.rt) {
            wxnLog(p, "未找到登录态");
            wxnNotify(p, "未获取登录态", "请打开「" + p.name + "」小程序一次，登录后会自动保存 CK");
            return;
        }
        if (p.needsAppAuth) {
            try { await wxnEnsureAppAuth(state, p); }
            catch (e) { wxnLog(p, "appAuth 失败，继续尝试：" + wxnError(e)); }
        }
        const exp = state.ck ? wxnJwtExp(state.ck) : 0;
        if (state.rt && (!state.ck || (exp && exp - Date.now() < 24 * 3600 * 1000))) {
            try { await wxnRefresh(state, p); }
            catch (e) {
                if (!state.ck) throw e;
                wxnLog(p, "预刷新登录态失败：" + wxnError(e));
            }
        }
        const base = p.routeBase + p.signBase;
        let res = await wxnApiAuth(state, p, base + "/isSignIn", null);
        if (!wxnApiOk(res)) {
            wxnLog(p, "签到查询失败：" + wxnErrMsg(res));
            wxnNotify(p, "签到查询失败", wxnErrMsg(res));
            return;
        }
        const info = res.inner.data || {};
        if (Number(info.status) === 1) {
            wxnLog(p, "今日已签到，连续 " + (Number(info.signInDays) || 0) + " 天");
            wxnNotify(p, "今日已签到", "已连续签到 " + (Number(info.signInDays) || 0) + " 天");
            return;
        }
        let signed = await wxnApiAuth(state, p, base + "/daySignIn", null);
        if (!wxnApiOk(signed) || signed.inner.data !== true) {
            wxnLog(p, "签到失败：" + wxnErrMsg(signed));
            wxnNotify(p, "签到失败", wxnErrMsg(signed));
            return;
        }
        wxnLog(p, "daySignIn 成功");
        let after = info;
        try {
            const res2 = await wxnApiAuth(state, p, base + "/isSignIn", null);
            if (wxnApiOk(res2)) after = res2.inner.data || after;
        } catch (e) {}
        const lines = ["签到成功，连续签到 " + (Number(after.signInDays) || 0) + " 天"];
        if (after.points !== undefined && after.points !== null) lines.push("本次 +" + after.points + " 积分");
        try {
            const rp = await wxnApiAuth(state, p, base + "/userPoints", null);
            if (wxnApiOk(rp) && rp.inner.data && rp.inner.data.points !== undefined) lines.push("当前积分 " + rp.inner.data.points);
        } catch (e) {}
        wxnLog(p, "签到成功，连续 " + (Number(after.signInDays) || 0) + " 天" + (after.points !== undefined && after.points !== null ? "，本次 +" + after.points + " 积分" : ""));
        wxnNotify(p, "签到成功", lines.join("\n"));
    }

    async function wxnTaskRun() {
        for (let i = 0; i < WXN_PROFILE_LIST.length; i++) {
            const p = WXN_PROFILE_LIST[i];
            try { await wxnTaskProfile(p); }
            catch (e) {
                wxnLog(p, "任务异常：" + wxnError(e));
                wxnNotify(p, "任务异常", wxnError(e));
            }
        }
    }

    function wxnCaptureRequest() {
        const url = String(($request && $request.url) || "");
        if (!wxnIsApiUrl(url)) return;
        const headers = ($request && $request.headers) || {};
        const profile = wxnDetectProfile(url, headers);
        if (!profile) return;
        const base = wxnHeader(headers, "Base-Auth");
        const auth = wxnHeader(headers, "x-recharge-auth");
        const device = wxnHeader(headers, "x-recharge-device");
        let ck = base && base.indexOf("eyJ") === 0 ? base : "";
        if (!ck && !profile.legacy && auth && auth.indexOf("eyJ") === 0) ck = auth;
        const state = wxnLoad(profile);
        let changed = false;
        if (ck && state.ck !== ck) {
            state.ck = ck;
            state.ckExp = wxnJwtExp(ck) || state.ckExp || 0;
            changed = true;
        }
        if (device && state.device !== device) {
            state.device = device;
            changed = true;
        }
        if (!changed) return;
        const first = !state.ckNotified && state.ck;
        if (first) state.ckNotified = true;
        wxnSave(profile, state);
        if (first) {
            wxnLog(profile, "首次获取 CK 成功");
            wxnNotify(profile, "CK 已获取", "登录态已自动保存，每日 08:35 自动签到");
        } else {
            wxnLog(profile, "CK 已更新（静默）");
        }
    }

    function wxnCaptureResponse() {
        const url = String(($request && $request.url) || ($response && $response.url) || "");
        if (!wxnIsApiUrl(url)) return;
        const path = url.split("?")[0];
        if (!/\/auth\/(appletLogin|token|appAuth)$/.test(path)) return;
        const headers = ($request && $request.headers) || {};
        const profile = wxnDetectProfile(url, headers);
        if (!profile) return;
        const raw = typeof $response.body === "string" ? $response.body : ($response.body ? JSON.stringify($response.body) : "");
        if (!raw) return;
        let outer = null;
        try { outer = JSON.parse(raw); } catch (e) { return; }
        if (!outer || String(outer.isEncrypt) !== "1" || !outer.data) return;
        let inner = null;
        try { inner = JSON.parse(wxnSm4Decrypt(outer.data)); } catch (e) { return; }
        if (!inner) return;
        const state = wxnLoad(profile);
        let tokenChanged = false;
        let authChanged = false;
        let firstCk = false;
        if (/\/auth\/(appletLogin|token)$/.test(path)) {
            const data = inner.data;
            if (data && typeof data === "object" && data.access_token) {
                tokenChanged = wxnApplyAuthData(state, data);
                if (state.ck && !state.ckNotified) {
                    state.ckNotified = true;
                    firstCk = true;
                }
            }
        }
        if (profile.legacy && /\/auth\/appAuth$/.test(path)) {
            const data = inner.data;
            if (data && typeof data === "object" && data.appAuth) {
                if (state.appAuth !== data.appAuth) authChanged = true;
                state.appAuth = data.appAuth;
                state.appAuthAt = Date.now();
                state.appAuthTtl = Number(data.timeout || 2592000) * 1000;
            }
        }
        if (tokenChanged || authChanged || firstCk) wxnSave(profile, state);
        if (firstCk) {
            wxnLog(profile, "首次获取 CK 成功");
            wxnNotify(profile, "CK 已获取", (state.user ? state.user + "\n" : "") + "登录态已自动保存，每日 08:35 自动签到");
        } else if (tokenChanged) {
            wxnLog(profile, "登录态已更新（静默）");
        } else if (authChanged) {
            wxnLog(profile, "appAuth 已更新");
        }
    }

    if (typeof $response !== "undefined" && $response) {
        try { wxnCaptureResponse(); } catch (e) { console.log("[充换电] 响应保存失败：" + wxnError(e)); }
        $done({});
    } else if (typeof $request !== "undefined" && $request) {
        try { wxnCaptureRequest(); } catch (e) { console.log("[充换电] 请求保存失败：" + wxnError(e)); }
        $done({});
    } else if (typeof $task !== "undefined" && $task) {
        wxnTaskRun().catch(e => wxnNotify(WXN_PROFILES.wxnm, "任务异常", wxnError(e))).then(() => $done(), () => $done());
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
