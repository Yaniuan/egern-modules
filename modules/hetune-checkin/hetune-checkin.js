const API_BASE = "https://hetune.top/api/v1";
const SETTINGS = {
  captureEnabled: "HETUNE_CAPTURE",
  captureNotify: "HETUNE_CAPTURE_NOTIFY",
  checkinEnabled: "HETUNE_CHECKIN_ENABLED",
  checkinNotify: "HETUNE_CHECKIN_NOTIFY",
};
const KEYS = {
  accessToken: "hetune.access_token",
  refreshToken: "hetune.refresh_token",
  cookies: "hetune.cookies",
  lastResult: "hetune.last_result",
  captureNoticeState: "hetune.capture_notice_state",
  captureCompleteness: "hetune.capture_completeness",
};

function settingEnabled(ctx, name, fallback = true) {
  const value = ctx.env?.[name];
  if (value == null || String(value).trim() === "") return fallback;
  return !["false", "0", "no", "off"].includes(String(value).trim().toLowerCase());
}

function getHeader(headers, name) {
  if (!headers) return null;
  try {
    if (typeof headers.getAll === "function") {
      const values = headers.getAll(name);
      if (Array.isArray(values) && values.length > 0) return values;
    }
    if (typeof headers.get === "function") {
      const value = headers.get(name);
      if (value) return [value];
    }
    const value = headers[name] ?? headers[name.toLowerCase()];
    return value == null ? null : Array.isArray(value) ? value : [String(value)];
  } catch {
    return null;
  }
}

function firstHeader(headers, name) {
  const values = getHeader(headers, name);
  return values && values.length ? String(values[0]) : "";
}

function readJSON(ctx, key, fallback) {
  try {
    return ctx.storage.getJSON(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(ctx, key, value) {
  ctx.storage.setJSON(key, value);
}

function isHetuneURL(url) {
  return /^https:\/\/hetune\.top(?:\/|$)/i.test(String(url || ""));
}

function parseCookiePair(value) {
  const pair = String(value || "").split(";", 1)[0].trim();
  const separator = pair.indexOf("=");
  if (separator <= 0) return null;
  return {
    name: pair.slice(0, separator).trim(),
    value: pair.slice(separator + 1).trim(),
  };
}

function mergeCookieHeader(ctx, cookieHeader) {
  if (!cookieHeader) return;
  const jar = readJSON(ctx, KEYS.cookies, {});
  for (const item of String(cookieHeader).split(";")) {
    const pair = parseCookiePair(item);
    if (pair) jar[pair.name] = pair.value;
  }
  writeJSON(ctx, KEYS.cookies, jar);
}

function mergeSetCookies(ctx, setCookieHeaders) {
  if (!Array.isArray(setCookieHeaders) || setCookieHeaders.length === 0) return;
  const jar = readJSON(ctx, KEYS.cookies, {});
  for (const raw of setCookieHeaders) {
    const pair = parseCookiePair(raw);
    if (!pair) continue;
    const maxAge = String(raw).match(/;\s*max-age\s*=\s*(-?\d+)/i);
    const expires = String(raw).match(/;\s*expires\s*=\s*([^;]+)/i);
    const isExpired =
      (maxAge && Number(maxAge[1]) <= 0) ||
      (expires && Number.isFinite(Date.parse(expires[1])) && Date.parse(expires[1]) <= Date.now());
    if (isExpired) {
      delete jar[pair.name];
    } else {
      jar[pair.name] = pair.value;
    }
  }
  writeJSON(ctx, KEYS.cookies, jar);
}

function cookieHeader(ctx) {
  const jar = readJSON(ctx, KEYS.cookies, {});
  return Object.entries(jar)
    .filter(([name, value]) => name && value != null)
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
}

function tokenPayload(data) {
  return data && data.data && typeof data.data === "object" ? data.data : data;
}

function saveTokens(ctx, data) {
  const payload = tokenPayload(data);
  if (!payload || typeof payload !== "object") return;
  if (typeof payload.access_token === "string" && payload.access_token.trim()) {
    ctx.storage.set(KEYS.accessToken, payload.access_token.trim());
  }
  if (typeof payload.refresh_token === "string" && payload.refresh_token.trim()) {
    ctx.storage.set(KEYS.refreshToken, payload.refresh_token.trim());
  }
}

function notifyCaptureState(ctx, completeOverride) {
  if (!settingEnabled(ctx, SETTINGS.captureNotify)) return;
  if (!ctx.storage.get(KEYS.accessToken)) return;
  const complete =
    typeof completeOverride === "boolean"
      ? completeOverride
      : ctx.storage.get(KEYS.captureCompleteness) === "partial"
        ? false
        : Boolean(ctx.storage.get(KEYS.refreshToken));

  const state = complete ? "complete" : "partial";
  if (ctx.storage.get(KEYS.captureNoticeState) === state) return;
  ctx.storage.set(KEYS.captureNoticeState, state);
  ctx.notify({
    title: complete ? "河图登录态抓取完成" : "河图登录态抓取进行中",
    body: complete
      ? "访问令牌和刷新令牌已成功捕获并保存。"
      : "已捕获访问令牌；刷新令牌尚未捕获。请等待网站刷新登录态，或在 Egern MITM 生效时重新登录。",
    sound: false,
    duration: complete ? 8 : 10,
  });
}

function parseAccessToken(value) {
  const match = String(value || "").match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}

async function captureRequest(ctx) {
  if (!settingEnabled(ctx, SETTINGS.captureEnabled)) return;
  const request = ctx.request;
  if (!request || !isHetuneURL(request.url)) return;

  const accessToken = parseAccessToken(firstHeader(request.headers, "authorization"));
  if (accessToken) {
    ctx.storage.set(KEYS.accessToken, accessToken);
    if (!ctx.storage.get(KEYS.refreshToken)) {
      ctx.storage.set(KEYS.captureCompleteness, "partial");
    }
  }

  mergeCookieHeader(ctx, firstHeader(request.headers, "cookie"));
  notifyCaptureState(ctx);
}

async function captureRefreshRequest(ctx) {
  if (!settingEnabled(ctx, SETTINGS.captureEnabled)) return;
  const request = ctx.request;
  if (!request || !isHetuneURL(request.url)) return;
  const body = await request.json();
  if (body && typeof body.refresh_token === "string" && body.refresh_token.trim()) {
    ctx.storage.set(KEYS.refreshToken, body.refresh_token.trim());
  }
  return { body };
}

async function captureResponseCookie(ctx) {
  if (!settingEnabled(ctx, SETTINGS.captureEnabled)) return;
  const response = ctx.response;
  if (!response) return;
  mergeSetCookies(ctx, getHeader(response.headers, "set-cookie"));
}

async function captureAuthResponse(ctx) {
  if (!settingEnabled(ctx, SETTINGS.captureEnabled)) return;
  const response = ctx.response;
  if (!response) return;
  try {
    const body = await response.json();
    const payload = tokenPayload(body);
    const requestURL = String(ctx.request?.url || "");
    const isRefresh = /\/api\/v1\/auth\/refresh(?:[?#]|$)/i.test(requestURL);
    const status = Number(response.status);
    const succeeded = status >= 200 && status < 300;
    if (!succeeded) {
      mergeSetCookies(ctx, getHeader(response.headers, "set-cookie"));
      return { body };
    }

    const accessToken =
      typeof payload?.access_token === "string" ? payload.access_token.trim() : "";
    const refreshToken =
      typeof payload?.refresh_token === "string" ? payload.refresh_token.trim() : "";

    saveTokens(ctx, body);
    if (!isRefresh && accessToken) {
      if (refreshToken) {
        ctx.storage.set(KEYS.captureCompleteness, "complete");
        ctx.storage.set(KEYS.captureNoticeState, "");
        notifyCaptureState(ctx, true);
      } else {
        ctx.storage.set(KEYS.captureCompleteness, "partial");
        notifyCaptureState(ctx, false);
      }
    } else if (
      isRefresh &&
      ctx.storage.get(KEYS.accessToken) &&
      ctx.storage.get(KEYS.refreshToken)
    ) {
      ctx.storage.set(KEYS.captureCompleteness, "complete");
      notifyCaptureState(ctx, true);
    }

    mergeSetCookies(ctx, getHeader(response.headers, "set-cookie"));
    return { body };
  } catch {
    return;
  }
}

function requestHeaders(ctx, accessToken) {
  const headers = {
    Accept: "application/json",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    "Content-Type": "application/json",
    Origin: "https://hetune.top",
    Referer: "https://hetune.top/member",
    "X-User-UI-Request": "1",
  };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const cookies = cookieHeader(ctx);
  if (cookies) headers.Cookie = cookies;
  return headers;
}

function responseMessage(data) {
  const payload = data && data.data && typeof data.data === "object" ? data.data : data;
  if (!payload || typeof payload !== "object") return "";
  if (payload.credited) {
    const amount = payload.amount == null ? "" : `，到账 ${payload.amount}`;
    return `签到成功${amount}`;
  }
  if (payload.checkin_done || payload.already_checked_in) return "今日已经签到";
  return String(data?.message || payload.message || "");
}

async function refreshAccessToken(ctx) {
  const refreshToken = ctx.storage.get(KEYS.refreshToken);
  if (!refreshToken) return "";

  const response = await ctx.http.post(`${API_BASE}/auth/refresh`, {
    headers: requestHeaders(ctx),
    body: { refresh_token: refreshToken },
    timeout: 15000,
    credentials: "include",
  });
  const data = await response.json();
  saveTokens(ctx, data);
  return ctx.storage.get(KEYS.accessToken) || "";
}

async function checkin(ctx) {
  if (!settingEnabled(ctx, SETTINGS.checkinEnabled)) return;

  let accessToken = ctx.storage.get(KEYS.accessToken) || "";
  let response = await ctx.http.post(`${API_BASE}/hetu/member/checkin`, {
    headers: requestHeaders(ctx, accessToken),
    timeout: 15000,
    credentials: "include",
  });

  if (response.status === 401 || response.status === 403) {
    accessToken = await refreshAccessToken(ctx);
    if (!accessToken) throw new Error("没有可用的刷新令牌，请先打开河图会员页完成一次登录态捕获");
    response = await ctx.http.post(`${API_BASE}/hetu/member/checkin`, {
      headers: requestHeaders(ctx, accessToken),
      body: {},
      timeout: 15000,
      credentials: "include",
    });
  }

  const data = await response.json();
  if (!response.ok) {
    throw new Error(String(data?.message || data?.error || `HTTP ${response.status}`));
  }

  const message = responseMessage(data) || "签到请求已完成";
  writeJSON(ctx, KEYS.lastResult, {
    at: new Date().toISOString(),
    status: response.status,
    message,
  });
  if (settingEnabled(ctx, SETTINGS.checkinNotify)) {
    ctx.notify({
      title: "河图每日签到",
      body: message,
      sound: false,
      duration: 5,
    });
  }
}

export default async function (ctx) {
  if (ctx.env?.MODE === "notification-test") {
    ctx.notify({
      title: "河图通知测试",
      body: "Egern 通知脚本已成功运行。",
      sound: false,
      duration: 8,
    });
    return {
      type: "widget",
      children: [
        {
          type: "text",
          text: "通知测试已发送",
          font: { size: "body", weight: "semibold" },
          textColor: "#24352A",
        },
      ],
      backgroundColor: "#E8F3EC",
      padding: 16,
    };
  }

  try {
    switch (ctx.env?.MODE) {
      case "capture-request":
        await captureRequest(ctx);
        return;
      case "capture-refresh-request":
        return await captureRefreshRequest(ctx);
      case "capture-response-cookie":
        await captureResponseCookie(ctx);
        return;
      case "capture-auth-response":
        return await captureAuthResponse(ctx);
      case "checkin":
      default:
        await checkin(ctx);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const isCheckin = !ctx.env?.MODE || ctx.env.MODE === "checkin";
    if (isCheckin) {
      writeJSON(ctx, KEYS.lastResult, {
        at: new Date().toISOString(),
        status: "error",
        message,
      });
      if (settingEnabled(ctx, SETTINGS.checkinNotify)) {
        ctx.notify({
          title: "河图每日签到失败",
          body: message,
          sound: true,
          duration: 8,
        });
      }
    }
    throw error;
  }
}
