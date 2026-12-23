const BASE_URL = 'https://music.163.com';
const VIRTUAL_STATUS_URL = `${BASE_URL}/__egern/status`;
const VIRTUAL_CHECKIN_URL = `${BASE_URL}/__egern/checkin`;

const DEFAULT_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const HTTP_TIMEOUT_MS = 20000;
const DEFAULT_RANDOM_WINDOW = '08-11';
const MAX_JITTER_SEC = 14;

const SETTINGS = {
  captureEnabled: 'NETEASE_CAPTURE',
  captureNotify: 'NETEASE_CAPTURE_NOTIFY',
  checkinEnabled: 'NETEASE_CHECKIN_ENABLED',
  checkinNotify: 'NETEASE_CHECKIN_NOTIFY',
  randomSchedule: 'NETEASE_RANDOM_SCHEDULE',
  randomWindow: 'NETEASE_RANDOM_WINDOW',
  cookieEnv: 'NETEASE_COOKIE',
  policy: 'NETEASE_POLICY',
  syncCode: 'NETEASE_SYNC_CODE',
  syncUrl: 'NETEASE_SYNC_URL',
};

const SYNC_MODULE_ID = 'netease-checkin';
const DEFAULT_SYNC_URL = 'https://davflare.anixuan.org';
const SYNC_SCHEMA_VERSION = 1;
const SYNC_HTTP_TIMEOUT_MS = 8000;

const KEYS = {
  cookies: 'netease.cookies',
  authUpdatedAt: 'netease.auth_updated_at',
  lastResult: 'netease.last_result',
  lastSuccess: 'netease.last_success',
  lastStats: 'netease.last_stats',
  dailyPlan: 'netease.daily_plan',
  captureNoticeState: 'netease.capture_notice_state',
  syncStatus: 'netease.sync_status',
  lastSyncedSig: 'netease.last_synced_sig',
};

// ---- Pure-JS UTF-8 & Base64 helpers (no Buffer / Node builtins) ----
function utf8Bytes(str) {
  const s = String(str ?? '');
  if (typeof TextEncoder === 'function') {
    return new TextEncoder().encode(s);
  }
  const out = [];
  for (let i = 0; i < s.length; i += 1) {
    let code = s.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < s.length) {
      const next = s.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i += 1;
      }
    }
    if (code <= 0x7f) out.push(code);
    else if (code <= 0x7ff) out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code <= 0xffff) out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    else out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  return new Uint8Array(out);
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function bytesToBase64(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const has1 = i + 1 < bytes.length;
    const has2 = i + 2 < bytes.length;
    const b1 = has1 ? bytes[i + 1] : 0;
    const b2 = has2 ? bytes[i + 2] : 0;
    out += B64_CHARS[b0 >> 2];
    out += B64_CHARS[((b0 & 0x03) << 4) | (b1 >> 4)];
    out += has1 ? B64_CHARS[((b1 & 0x0f) << 2) | (b2 >> 6)] : '=';
    out += has2 ? B64_CHARS[b2 & 0x3f] : '=';
  }
  return out;
}

// ---- Pure-JS AES-128-CBC (FIPS 197, PKCS#7) ----
const AES_SBOX = [
  0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,
  0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
  0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,
  0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
  0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,
  0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
  0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,
  0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
  0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,
  0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
  0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,
  0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
  0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,
  0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
  0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,
  0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16,
];
const AES_RCON = [0x01,0x02,0x04,0x08,0x10,0x20,0x40,0x80,0x1b,0x36];

function xtime(a) {
  const shifted = a << 1;
  return (shifted & 0x100) ? ((shifted ^ 0x11b) & 0xff) : (shifted & 0xff);
}

function gfMul(a, b) {
  let r = 0;
  let x = a;
  let y = b;
  while (y > 0) {
    if (y & 1) r ^= x;
    x = xtime(x);
    y >>= 1;
  }
  return r;
}

function aesExpandKey(keyBytes) {
  const w = [];
  for (let i = 0; i < 16; i += 4) {
    w.push([keyBytes[i], keyBytes[i + 1], keyBytes[i + 2], keyBytes[i + 3]]);
  }
  for (let i = 4; i < 44; i += 1) {
    let t = w[i - 1].slice();
    if (i % 4 === 0) {
      t = [AES_SBOX[t[1]] ^ AES_RCON[Math.floor(i / 4) - 1], AES_SBOX[t[2]], AES_SBOX[t[3]], AES_SBOX[t[0]]];
    }
    w.push([w[i - 4][0] ^ t[0], w[i - 4][1] ^ t[1], w[i - 4][2] ^ t[2], w[i - 4][3] ^ t[3]]);
  }
  return w;
}

function aesEncryptBlock(block, w) {
  const s = [
    [block[0], block[4], block[8], block[12]],
    [block[1], block[5], block[9], block[13]],
    [block[2], block[6], block[10], block[14]],
    [block[3], block[7], block[11], block[15]],
  ];
  const addRoundKey = (rnd) => {
    for (let c = 0; c < 4; c += 1) {
      for (let r = 0; r < 4; r += 1) s[r][c] ^= w[rnd * 4 + c][r];
    }
  };
  addRoundKey(0);
  for (let rnd = 1; rnd <= 10; rnd += 1) {
    for (let r = 0; r < 4; r += 1) {
      for (let c = 0; c < 4; c += 1) s[r][c] = AES_SBOX[s[r][c]];
    }
    for (let r = 1; r < 4; r += 1) {
      s[r] = s[r].slice(r).concat(s[r].slice(0, r));
    }
    if (rnd < 10) {
      for (let c = 0; c < 4; c += 1) {
        const a0 = s[0][c]; const a1 = s[1][c]; const a2 = s[2][c]; const a3 = s[3][c];
        s[0][c] = gfMul(a0, 2) ^ gfMul(a1, 3) ^ a2 ^ a3;
        s[1][c] = a0 ^ gfMul(a1, 2) ^ gfMul(a2, 3) ^ a3;
        s[2][c] = a0 ^ a1 ^ gfMul(a2, 2) ^ gfMul(a3, 3);
        s[3][c] = gfMul(a0, 3) ^ a1 ^ a2 ^ gfMul(a3, 2);
      }
    }
    addRoundKey(rnd);
  }
  const out = new Uint8Array(16);
  let idx = 0;
  for (let c = 0; c < 4; c += 1) {
    for (let r = 0; r < 4; r += 1) {
      out[idx++] = s[r][c];
    }
  }
  return out;
}

export function aes128CbcEncrypt(dataBytes, keyBytes, ivBytes) {
  const input = dataBytes instanceof Uint8Array ? dataBytes : utf8Bytes(dataBytes);
  const key = keyBytes instanceof Uint8Array ? keyBytes : utf8Bytes(keyBytes);
  const iv = ivBytes instanceof Uint8Array ? ivBytes : utf8Bytes(ivBytes);
  const w = aesExpandKey(key);
  const pad = 16 - (input.length % 16);
  const padded = new Uint8Array(input.length + pad);
  padded.set(input, 0);
  for (let i = input.length; i < padded.length; i += 1) padded[i] = pad;
  const out = new Uint8Array(padded.length);
  let prev = iv;
  for (let offset = 0; offset < padded.length; offset += 16) {
    const block = new Uint8Array(16);
    for (let j = 0; j < 16; j += 1) block[j] = padded[offset + j] ^ prev[j];
    const enc = aesEncryptBlock(block, w);
    out.set(enc, offset);
    prev = enc;
  }
  return out;
}

const WEAPI_PRESET_KEY = utf8Bytes('0CoJUm6Qyw8W8jud');
const WEAPI_IV = utf8Bytes('0102030405060708');
const WEAPI_RSA_E = 0x10001n;
const WEAPI_RSA_N = BigInt(
  '0x00e0b509f6259df8642dbc35662901477df22677ec152b5ff68ace615bb7b725152b3ab17a876aea8a5aa76d2e417629ec4ee341f56135fccf695280104e0312ecbda92557c93870114af6c9d05c4f7f0c3685b7a46bee255932575cce10b424d813cfe4875d3e82047b97ddef52741d546b8e289dc6935b3ece0462db0a22b8e7',
);
const SECRET_ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function modPow(base, exp, mod) {
  let result = 1n;
  let b = base % mod;
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % mod;
    e >>= 1n;
    b = (b * b) % mod;
  }
  return result;
}

export function weapiParams(payload, secretOverride = '') {
  const text = JSON.stringify(payload ?? {});
  let secret = secretOverride;
  if (!secret) {
    for (let i = 0; i < 16; i += 1) {
      secret += SECRET_ALPHABET[Math.floor(Math.random() * SECRET_ALPHABET.length)];
    }
  }
  const firstEnc = bytesToBase64(aes128CbcEncrypt(utf8Bytes(text), WEAPI_PRESET_KEY, WEAPI_IV));
  const params = bytesToBase64(aes128CbcEncrypt(utf8Bytes(firstEnc), utf8Bytes(secret), WEAPI_IV));
  const revBytes = utf8Bytes(secret.split('').reverse().join(''));
  let m = 0n;
  for (const byte of revBytes) {
    m = (m << 8n) | BigInt(byte);
  }
  const encSecKey = modPow(m, WEAPI_RSA_E, WEAPI_RSA_N).toString(16).padStart(256, '0');
  return { params, encSecKey };
}

// ---- Standard module helpers ----
function settingEnabled(ctx, name, fallback = true) {
  const v = ctx?.env?.[name];
  if (v == null || String(v).trim() === '') return fallback;
  return !['false', '0', 'no', 'off'].includes(String(v).trim().toLowerCase());
}

function getEnvString(ctx, name) {
  const v = ctx?.env?.[name];
  return typeof v === 'string' ? v.trim() : String(v ?? '').trim();
}

function firstHeader(headers, name) {
  if (!headers) return '';
  try {
    if (typeof headers.get === 'function') {
      const v = headers.get(name);
      if (v) return String(v).trim();
    }
    const lower = name.toLowerCase();
    const k = Object.keys(headers).find((x) => x.toLowerCase() === lower);
    const v = k ? headers[k] : '';
    return Array.isArray(v) ? v.join('; ') : String(v ?? '');
  } catch { return ''; }
}

async function storageGet(ctx, key, fallback = '') {
  if (!ctx?.storage || typeof ctx.storage.get !== 'function') return fallback;
  try { const v = await Promise.resolve(ctx.storage.get(key)); return v == null ? fallback : String(v); } catch { return fallback; }
}

async function storageSet(ctx, key, value) {
  if (!ctx?.storage || typeof ctx.storage.set !== 'function') return;
  try { await Promise.resolve(ctx.storage.set(key, String(value ?? ''))); } catch { /* ignore */ }
}

async function readJSON(ctx, key, fallback) {
  if (!ctx?.storage) return fallback;
  try {
    if (typeof ctx.storage.getJSON === 'function') {
      const v = await Promise.resolve(ctx.storage.getJSON(key));
      return v == null ? fallback : v;
    }
    const raw = await storageGet(ctx, key, '');
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}

async function writeJSON(ctx, key, value) {
  if (!ctx?.storage) return;
  try {
    if (typeof ctx.storage.setJSON === 'function') {
      await Promise.resolve(ctx.storage.setJSON(key, value));
      return;
    }
    await storageSet(ctx, key, JSON.stringify(value));
  } catch { /* ignore */ }
}

function safeNotify(ctx, opts) {
  if (ctx && typeof ctx.notify === 'function') { try { ctx.notify(opts); } catch { /* ignore */ } }
}

function toFiniteNumber(v) {
  return v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
}

function parseJsonSafe(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

async function readBodyTextSafe(msg) {
  if (!msg) return '';
  if (typeof msg.text === 'function') { try { return await msg.text(); } catch { /* fall through */ } }
  if (typeof msg.json === 'function') { try { const p = await msg.json(); return p == null ? '' : JSON.stringify(p); } catch { return ''; } }
  return typeof msg.body === 'string' ? msg.body : '';
}

function isHttpSuccess(resp) {
  const s = Number(resp?.status);
  return Number.isFinite(s) && s >= 200 && s < 300;
}

function formatUtc8(ms) {
  if (!Number.isFinite(ms)) return '--';
  const d = new Date(ms + 8 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

function formatUtc8Seconds(ms) {
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms + 8 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}

function getUtc8DayStartMs(nowMs) {
  return Date.parse(`${formatUtc8(nowMs).slice(0, 10)}T00:00:00+08:00`);
}

function escapeHtml(v) {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function sanitizeMessage(raw, fallback = '未知错误') {
  return (String(raw ?? '').trim() || fallback)
    .replace(/(MUSIC_U|__csrf|Cookie)\s*[=:]\s*[^;\s,&]+/gi, '$1=***')
    .slice(0, 160);
}

function redactSyncSecret(text, secret) {
  const out = String(text ?? '');
  return (!secret || !out.includes(secret)) ? out : out.split(secret).join('***');
}

function parseRandomWindow(raw) {
  const m = String(raw || '').trim().match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
  if (m) {
    const startHour = Number(m[1]); const endHour = Number(m[2]);
    if (Number.isInteger(startHour) && Number.isInteger(endHour) && startHour >= 0 && endHour <= 24 && startHour < endHour) {
      return { startHour, endHour, key: `${String(startHour).padStart(2, '0')}-${String(endHour).padStart(2, '0')}` };
    }
  }
  return { startHour: 8, endHour: 11, key: DEFAULT_RANDOM_WINDOW };
}

function sleepMs(ms) {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

function encodeForm(obj) {
  return Object.entries(obj)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
}

export function extractNeteaseCookie(raw) {
  let value = String(raw || '').trim().replace(/^cookie:\s*/i, '');
  if (!value) return null;
  const musicUMatch = value.match(/(?:^|[;\s])MUSIC_U=([^;\s]+)/);
  const csrfMatch = value.match(/(?:^|[;\s])__csrf=([^;\s]+)/);
  const musicU = musicUMatch ? musicUMatch[1].trim() : (!value.includes('=') ? value : '');
  if (!musicU) return null;
  const csrf = csrfMatch ? csrfMatch[1].trim() : '';
  const fullCookie = value.includes(';') ? value : '';
  return { musicU, csrf, fullCookie };
}

function getSyncConfig(ctx) {
  const code = getEnvString(ctx, SETTINGS.syncCode);
  if (!code) return null;
  const rawUrl = getEnvString(ctx, SETTINGS.syncUrl) || DEFAULT_SYNC_URL;
  return /^https?:\/\//i.test(rawUrl) ? { baseUrl: rawUrl.replace(/\/+$/, ''), code, moduleId: SYNC_MODULE_ID } : null;
}

function normalizeUsableSuccessRecord(record) {
  if (!record || typeof record !== 'object' || record.ok !== true) return null;
  const hasDate = typeof record.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(record.date) && Number.isFinite(Date.parse(`${record.date}T00:00:00+08:00`));
  const hasAt = typeof record.at === 'string' && Number.isFinite(Date.parse(record.at));
  return hasDate || hasAt ? record : null;
}

function sanitizeSyncSuccessRecord(record, secret = '') {
  const valid = normalizeUsableSuccessRecord(record);
  if (!valid) return null;
  const atMs = typeof valid.at === 'string' ? Date.parse(valid.at) : NaN;
  const hasDate = typeof valid.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valid.date) && Number.isFinite(Date.parse(`${valid.date}T00:00:00+08:00`));
  const date = hasDate ? valid.date : (Number.isFinite(atMs) ? formatUtc8(atMs).slice(0, 10) : '');
  const at = Number.isFinite(atMs) ? new Date(atMs).toISOString() : new Date(`${date}T00:00:00+08:00`).toISOString();
  return {
    at, date, ok: true,
    status: typeof valid.status === 'string' && valid.status ? valid.status : 'success',
    alreadySignedIn: Boolean(valid.alreadySignedIn),
    message: redactSyncSecret(sanitizeMessage(valid.message, ''), secret),
  };
}

function sanitizeSyncStats(stats) {
  if (!stats || typeof stats !== 'object' || Array.isArray(stats)) return null;
  const clean = {};
  if (typeof stats.nickname === 'string' && stats.nickname.trim()) clean.nickname = stats.nickname.trim().slice(0, 40);
  if (typeof stats.mobileDone === 'boolean') clean.mobileDone = stats.mobileDone;
  if (typeof stats.webDone === 'boolean') clean.webDone = stats.webDone;
  if (typeof stats.yunbeiDone === 'boolean') clean.yunbeiDone = stats.yunbeiDone;
  const num = toFiniteNumber(stats.yunbeiNum);
  if (num !== null) clean.yunbeiNum = num;
  return Object.keys(clean).length > 0 ? clean : null;
}

function parseTimestampMs(iso) {
  if (typeof iso !== 'string' || !iso) return -Infinity;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : -Infinity;
}

function getSuccessTimestampMs(record) {
  const v = normalizeUsableSuccessRecord(record);
  if (!v) return -Infinity;
  const atMs = parseTimestampMs(v.at);
  return Number.isFinite(atMs) ? atMs : parseTimestampMs(v.date ? `${v.date}T00:00:00+08:00` : '');
}

async function buildEffectiveAuth(ctx) {
  const envCookie = extractNeteaseCookie(getEnvString(ctx, SETTINGS.cookieEnv));
  const stored = await readJSON(ctx, KEYS.cookies, null);
  const cookies = envCookie || (stored && stored.musicU ? stored : null);
  return { cookies, isComplete: Boolean(cookies && cookies.musicU) };
}

function computeLocalSyncSignature(lastSuccess, authUpdatedAt = '') {
  const c = normalizeUsableSuccessRecord(lastSuccess);
  let s = '';
  if (c) { const m = typeof c.at === 'string' ? Date.parse(c.at) : NaN; s = Number.isFinite(m) ? new Date(m).toISOString() : (typeof c.date === 'string' ? c.date : ''); }
  const a = parseTimestampMs(authUpdatedAt);
  const ast = Number.isFinite(a) ? new Date(a).toISOString() : '';
  return (s || ast) ? `${s}|${ast}` : '';
}

export async function pullRemoteCache(ctx, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.get !== 'function') return { used: false, updatedLocal: false, unauthorized: false, reason: 'unconfigured' };
  try {
    const resp = await ctx.http.get(`${config.baseUrl}/api/egern/sync?module=${encodeURIComponent(config.moduleId)}`, {
      headers: { Authorization: `Bearer ${config.code}`, 'X-Egern-Code': config.code, Accept: 'application/json' },
      timeout: SYNC_HTTP_TIMEOUT_MS,
    });
    const status = Number(resp?.status);
    if (status === 401 || status === 403) { await storageSet(ctx, KEYS.syncStatus, 'unauthorized'); return { used: false, updatedLocal: false, unauthorized: true, reason: 'unauthorized' }; }
    if (!isHttpSuccess(resp)) return { used: false, updatedLocal: false, unauthorized: false, reason: status === 404 ? 'not_found' : `http_${status || 'error'}` };
    const parsed = parseJsonSafe(await readBodyTextSafe(resp));
    const payload = (parsed?.ok === true && parsed?.data && typeof parsed.data === 'object') ? parsed.data : parsed;
    if (!payload || payload.version !== SYNC_SCHEMA_VERSION) return { used: false, updatedLocal: false, unauthorized: false, reason: 'invalid_snapshot' };
    const lastSuccess = sanitizeSyncSuccessRecord(payload.lastSuccess, config.code);
    const lastStats = sanitizeSyncStats(payload.lastStats);
    const cookies = payload.cookies && typeof payload.cookies === 'object' && payload.cookies.musicU ? payload.cookies : null;
    const authUpdatedAt = Number.isFinite(parseTimestampMs(payload.authUpdatedAt)) ? new Date(parseTimestampMs(payload.authUpdatedAt)).toISOString() : (payload.updatedAt || new Date(nowMs).toISOString());
    if (!lastSuccess && !cookies) return { used: false, updatedLocal: false, unauthorized: false, reason: 'invalid_snapshot' };
    let updatedLocal = false; let validToday = false;
    if (lastSuccess) {
      const localSuccess = normalizeUsableSuccessRecord(await readJSON(ctx, KEYS.lastSuccess, null));
      const rv = inspectDailyCacheValidity(lastSuccess, null, nowMs);
      validToday = rv.isValid;
      if (!localSuccess || getSuccessTimestampMs(lastSuccess) > getSuccessTimestampMs(localSuccess)) {
        await writeJSON(ctx, KEYS.lastSuccess, lastSuccess);
        if (lastStats) await writeJSON(ctx, KEYS.lastStats, lastStats);
        if (rv.isValid) await writeJSON(ctx, KEYS.lastResult, lastSuccess);
        updatedLocal = true;
      }
    }
    if (cookies) {
      const localAuth = await buildEffectiveAuth(ctx);
      if (!localAuth.isComplete || parseTimestampMs(authUpdatedAt) > parseTimestampMs(await storageGet(ctx, KEYS.authUpdatedAt, ''))) {
        await writeJSON(ctx, KEYS.cookies, { musicU: String(cookies.musicU), csrf: String(cookies.csrf || ''), fullCookie: String(cookies.fullCookie || '') });
        await storageSet(ctx, KEYS.authUpdatedAt, authUpdatedAt);
        updatedLocal = true;
      }
    }
    await storageSet(ctx, KEYS.syncStatus, 'synced');
    if (updatedLocal || validToday) {
      const sig = computeLocalSyncSignature(await readJSON(ctx, KEYS.lastSuccess, null), await storageGet(ctx, KEYS.authUpdatedAt, ''));
      if (sig) await storageSet(ctx, KEYS.lastSyncedSig, sig);
    }
    return { used: true, updatedLocal, unauthorized: false, validToday };
  } catch { return { used: false, updatedLocal: false, unauthorized: false, reason: 'network_error' }; }
}

async function backfillRemoteIfNeeded(ctx, lastSuccess, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.post !== 'function') return { uploaded: false, reason: 'unconfigured' };
  if (!inspectDailyCacheValidity(lastSuccess, null, nowMs).isValid) return { uploaded: false, reason: 'not_valid_today' };
  const sig = computeLocalSyncSignature(lastSuccess, await storageGet(ctx, KEYS.authUpdatedAt, ''));
  if (!sig || (await storageGet(ctx, KEYS.lastSyncedSig, '')) === sig) return { uploaded: false, reason: 'already_synced' };
  return pushRemoteCache(ctx, lastSuccess, await readJSON(ctx, KEYS.lastStats, null), nowMs);
}

export async function pushRemoteCache(ctx, lastSuccess = null, lastStats = null, nowMs = Date.now()) {
  const config = getSyncConfig(ctx);
  if (!config || !ctx?.http || typeof ctx.http.post !== 'function') return { uploaded: false, reason: 'unconfigured' };
  const cleanSuccess = sanitizeSyncSuccessRecord(lastSuccess, config.code);
  const cleanStats = sanitizeSyncStats(lastStats);
  const storedCookies = await readJSON(ctx, KEYS.cookies, null);
  const authUpdatedAt = await storageGet(ctx, KEYS.authUpdatedAt, '');
  const hasAuth = Boolean(storedCookies && storedCookies.musicU);
  if (!cleanSuccess && !hasAuth) return { uploaded: false, reason: 'empty_payload' };
  const payload = {
    meta: { date: cleanSuccess?.date || null, summary: cleanSuccess?.message || (hasAuth ? '已同步登录态' : null), checkedIn: Boolean(cleanSuccess), hasAuth },
    data: {
      version: SYNC_SCHEMA_VERSION,
      updatedAt: new Date(nowMs).toISOString(),
      date: cleanSuccess?.date || null,
      lastSuccess: cleanSuccess,
      lastStats: cleanStats,
      cookies: hasAuth ? storedCookies : null,
      authUpdatedAt: hasAuth ? (authUpdatedAt || new Date(nowMs).toISOString()) : null,
    },
  };
  try {
    const resp = await ctx.http.post(`${config.baseUrl}/api/egern/sync?module=${encodeURIComponent(config.moduleId)}`, {
      headers: { Authorization: `Bearer ${config.code}`, 'X-Egern-Code': config.code, 'Content-Type': 'application/json; charset=utf-8', Accept: 'application/json' },
      body: JSON.stringify(payload),
      timeout: SYNC_HTTP_TIMEOUT_MS,
    });
    const status = Number(resp?.status);
    if (status === 401 || status === 403) { await storageSet(ctx, KEYS.syncStatus, 'unauthorized'); return { uploaded: false, unauthorized: true, reason: 'unauthorized' }; }
    if (!isHttpSuccess(resp)) return { uploaded: false, reason: `http_${status || 'error'}` };
    await storageSet(ctx, KEYS.syncStatus, 'synced');
    const sig = computeLocalSyncSignature(lastSuccess, authUpdatedAt);
    if (sig) await storageSet(ctx, KEYS.lastSyncedSig, sig);
    return { uploaded: true, status };
  } catch { return { uploaded: false, reason: 'network_error' }; }
}

async function getOrCreateDailyPlan(ctx, nowMs, randomFn = Math.random) {
  const todayDate = formatUtc8(nowMs).slice(0, 10);
  const window = parseRandomWindow(getEnvString(ctx, SETTINGS.randomWindow));
  const cached = await readJSON(ctx, KEYS.dailyPlan, null);
  if (cached && cached.date === todayDate && cached.window === window.key && Number.isFinite(cached.targetAtMs)) return cached;
  const dayStartMs = getUtc8DayStartMs(nowMs);
  const totalMinutes = (window.endHour - window.startHour) * 60;
  const offsetMin = Math.min(totalMinutes - 1, Math.max(0, Math.floor(randomFn() * totalMinutes)));
  const jitterSec = Math.min(MAX_JITTER_SEC, Math.max(0, Math.floor(randomFn() * (MAX_JITTER_SEC + 1))));
  const targetAtMs = dayStartMs + window.startHour * 3600000 + offsetMin * 60000;
  const plan = { date: todayDate, window: window.key, targetAtMs, targetTime: formatUtc8(targetAtMs).slice(11), jitterSec };
  await writeJSON(ctx, KEYS.dailyPlan, plan);
  return plan;
}

export function inspectDailyCacheValidity(lastSuccess, lastResult, nowMs = Date.now()) {
  const todayDate = formatUtc8(nowMs).slice(0, 10);
  const dayStartMs = getUtc8DayStartMs(nowMs);
  const effectiveSuccess = normalizeUsableSuccessRecord(lastSuccess) || normalizeUsableSuccessRecord(lastResult);
  const successAtMs = effectiveSuccess?.at ? Date.parse(effectiveSuccess.at) : NaN;
  const hasDate = typeof effectiveSuccess?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(effectiveSuccess.date) && Number.isFinite(Date.parse(`${effectiveSuccess.date}T00:00:00+08:00`));
  const successDate = hasDate ? effectiveSuccess.date : (Number.isFinite(successAtMs) ? formatUtc8(successAtMs).slice(0, 10) : '');
  const lastAtMs = lastResult?.at ? Date.parse(lastResult.at) : NaN;
  const lastDate = lastResult?.date || (Number.isFinite(lastAtMs) ? formatUtc8(lastAtMs).slice(0, 10) : '');
  const isValid = Boolean(effectiveSuccess && successDate === todayDate);
  const isExpired = Boolean(effectiveSuccess && successDate !== todayDate);
  const todayFailed = Boolean(lastResult && lastResult.ok === false && lastDate === todayDate);
  const refetchFailed = Boolean(isExpired && todayFailed);
  const validityStatus = isValid ? 'valid' : refetchFailed ? 'expired_refetch_failed' : isExpired ? 'expired' : 'missing';
  const validityLabel = validityStatus === 'valid' ? '有效（今日已签）' : validityStatus === 'expired_refetch_failed' ? '数据已过期 · 重新抓取失败（保留上次成功数据）' : validityStatus === 'expired' ? '数据已过期 · 待重新抓取' : '暂无有效数据 · 待抓取';
  let expiresAt = null;
  if (isValid) expiresAt = new Date(dayStartMs + 86400000).toISOString();
  return { todayDate, isValid, checkedInToday: isValid, isExpired, isMissing: !effectiveSuccess, todayFailed, refetchFailed, validityStatus, validityLabel, expiresAt, lastSuccess: effectiveSuccess, successAtMs, successDate, lastAtMs, lastDate };
}

export async function runScheduledCheckin(ctx, options = {}) {
  const { nowMs = Date.now(), randomFn = Math.random, sleepFn = sleepMs } = options;
  if (!settingEnabled(ctx, SETTINGS.checkinEnabled)) return { skipped: true, reason: 'disabled' };
  let validity = inspectDailyCacheValidity(await readJSON(ctx, KEYS.lastSuccess, null), await readJSON(ctx, KEYS.lastResult, null), nowMs);
  if (validity.isValid) { await backfillRemoteIfNeeded(ctx, validity.lastSuccess, nowMs); return { skipped: true, reason: 'already_checked_in', date: validity.todayDate }; }
  const remote = await pullRemoteCache(ctx, nowMs);
  if (remote.updatedLocal) {
    validity = inspectDailyCacheValidity(await readJSON(ctx, KEYS.lastSuccess, null), await readJSON(ctx, KEYS.lastResult, null), nowMs);
    if (validity.isValid) return { skipped: true, reason: 'already_checked_in', date: validity.todayDate, fromRemoteCache: true };
  }
  if (settingEnabled(ctx, SETTINGS.randomSchedule, true)) {
    const plan = await getOrCreateDailyPlan(ctx, nowMs, randomFn);
    if (nowMs < plan.targetAtMs) return { skipped: true, reason: 'before_random_target', date: validity.todayDate, targetTime: plan.targetTime, targetAtMs: plan.targetAtMs };
    if (plan.jitterSec > 0) await sleepFn(Math.min(plan.jitterSec, MAX_JITTER_SEC) * 1000);
  }
  return checkin(ctx, { manual: false, nowMs });
}

function stableStringify(value) {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'object') return JSON.stringify(String(value).trim());
  if (Array.isArray(value)) return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  const keys = Object.keys(value).sort();
  const parts = [];
  for (const k of keys) {
    const v = value[k];
    if (v === undefined || v === null || v === '') continue;
    const s = stableStringify(v);
    if (s && s !== '""' && s !== '{}') parts.push(`${JSON.stringify(k)}:${s}`);
  }
  return `{${parts.join(',')}}`;
}

function captureFingerprint(meaningful) {
  const text = stableStringify(meaningful);
  if (!text || text === '{}') return '';
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ((c + i) & 0xff), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function parseCaptureNoticeRecord(raw) {
  if (!raw) return { state: '', fp: '', at: 0 };
  if (typeof raw === 'object') {
    return { state: String(raw.state || ''), fp: String(raw.fp || ''), at: Number(raw.at || 0) };
  }
  const text = String(raw).trim();
  if (text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object') {
        return { state: String(parsed.state || ''), fp: String(parsed.fp || ''), at: Number(parsed.at || 0) };
      }
    } catch {}
  }
  return { state: text, fp: '', at: 0 };
}

function neteaseCaptureSnapshot(cookies) {
  const musicU = typeof cookies?.musicU === 'string' ? cookies.musicU.trim() : '';
  const csrf = typeof cookies?.csrf === 'string' ? cookies.csrf.trim() : '';
  const state = musicU ? 'complete' : 'none';
  const fp = musicU ? captureFingerprint({ musicU, csrf }) : '';
  return { state, fp };
}

const CAPTURE_NOTICE_RECENT = new WeakMap();

async function emitUnifiedCaptureNotice(ctx, prevSnap, nextSnap, messages) {
  if (nextSnap.state === 'none' || !nextSnap.fp) return;
  const lastNotice = parseCaptureNoticeRecord(await storageGet(ctx, KEYS.captureNoticeState, ''));
  if (prevSnap.state === nextSnap.state && prevSnap.fp === nextSnap.fp) {
    if (lastNotice.state !== nextSnap.state || lastNotice.fp !== nextSnap.fp) {
      await storageSet(ctx, KEYS.captureNoticeState, JSON.stringify({ state: nextSnap.state, fp: nextSnap.fp, at: Date.now() }));
    }
    return;
  }
  if (lastNotice.state === nextSnap.state && lastNotice.fp === nextSnap.fp) return;
  const nowMs = Date.now();
  const noticeKey = `${nextSnap.state}:${nextSnap.fp}`;
  const storeRef = ctx && typeof ctx.storage === 'object' && ctx.storage ? ctx.storage : null;
  if (storeRef) {
    const recent = CAPTURE_NOTICE_RECENT.get(storeRef);
    if (recent && recent.key === noticeKey && nowMs - recent.at < 2000) return;
    CAPTURE_NOTICE_RECENT.set(storeRef, { key: noticeKey, at: nowMs });
  }
  await storageSet(ctx, KEYS.captureNoticeState, JSON.stringify({ state: nextSnap.state, fp: nextSnap.fp, at: nowMs }));
  if (!settingEnabled(ctx, SETTINGS.captureNotify)) return;
  if (prevSnap.state === 'none' && nextSnap.state === 'partial') {
    safeNotify(ctx, messages.partial);
  } else if (nextSnap.state === 'complete' && (prevSnap.state === 'none' || prevSnap.state === 'partial')) {
    safeNotify(ctx, messages.complete);
  } else if (prevSnap.state !== 'none' && prevSnap.state === nextSnap.state && prevSnap.fp !== nextSnap.fp) {
    safeNotify(ctx, messages.updated);
  }
}

export async function captureRequest(ctx) {
  if (!settingEnabled(ctx, SETTINGS.captureEnabled)) return;
  const url = String(ctx?.request?.url || '');
  if (!/^https:\/\/(?:music\.163\.com\/(?!__egern\/)|interface\.music\.163\.com\/)/i.test(url)) return;
  const cookieHeader = firstHeader(ctx?.request?.headers, 'cookie');
  const parsed = extractNeteaseCookie(cookieHeader);
  if (!parsed || !parsed.musicU || !String(parsed.musicU).trim()) return;
  const prev = await readJSON(ctx, KEYS.cookies, null);
  const nextCookies = {
    musicU: String(parsed.musicU).trim(),
    csrf: (typeof parsed.csrf === 'string' && parsed.csrf.trim()) ? parsed.csrf.trim() : (prev?.csrf || ''),
    fullCookie: parsed.fullCookie || prev?.fullCookie || '',
  };
  const prevSnap = neteaseCaptureSnapshot(prev);
  const nextSnap = neteaseCaptureSnapshot(nextCookies);
  const meaningfulChanged = prevSnap.state !== nextSnap.state || prevSnap.fp !== nextSnap.fp;
  const storageChanged = !prev || prev.musicU !== nextCookies.musicU || prev.csrf !== nextCookies.csrf || (nextCookies.fullCookie && prev.fullCookie !== nextCookies.fullCookie);
  if (storageChanged) {
    await writeJSON(ctx, KEYS.cookies, nextCookies);
    if (meaningfulChanged) {
      await storageSet(ctx, KEYS.authUpdatedAt, new Date().toISOString());
    }
  }
  await emitUnifiedCaptureNotice(ctx, prevSnap, nextSnap, {
    complete: { title: '网易云音乐登录态抓取完成', body: '已捕获 MUSIC_U，后续将自动执行每日签到。', sound: false, duration: 6 },
    updated: { title: '网易云音乐登录态已更新', body: '检测到 MUSIC_U 或 __csrf 变化，已自动更新本地存储。', sound: false, duration: 6 },
  });
  if (meaningfulChanged && nextSnap.state === 'complete') {
    await pushRemoteCache(ctx, await readJSON(ctx, KEYS.lastSuccess, null), await readJSON(ctx, KEYS.lastStats, null));
  }
}

function buildCookieString(cookies, minimal = false) {
  if (!minimal && cookies.fullCookie) return cookies.fullCookie;
  let out = `MUSIC_U=${cookies.musicU}; os=pc; appver=2.9.7`;
  if (cookies.csrf) out += `; __csrf=${cookies.csrf}`;
  return out;
}

async function callWeapi(ctx, cookies, path, payload, minimal = false) {
  const policy = getEnvString(ctx, SETTINGS.policy);
  const fullPath = cookies.csrf ? `${path}?csrf_token=${encodeURIComponent(cookies.csrf)}` : path;
  const body = encodeForm(weapiParams(payload));
  const resp = await ctx.http.post(`${BASE_URL}${fullPath}`, {
    headers: {
      'User-Agent': DEFAULT_USER_AGENT,
      Cookie: buildCookieString(cookies, minimal),
      Referer: `${BASE_URL}/`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
    timeout: HTTP_TIMEOUT_MS,
    ...(policy ? { policy } : {}),
  });
  return parseJsonSafe(await readBodyTextSafe(resp)) || { code: Number(resp?.status) || -1 };
}

function formatSignResult(resp) {
  const code = Number(resp?.code);
  if (code === 200 && resp?.msg === '功能暂不支持') return { ok: true, already: true, text: '已签或暂不支持' };
  if (code === 200) {
    const pt = toFiniteNumber(resp?.point);
    return { ok: true, already: false, text: pt ? `成功 +${pt}经验` : '成功' };
  }
  if (code === -2) return { ok: true, already: true, text: '今日已签' };
  return { ok: false, already: false, text: sanitizeMessage(resp?.message || resp?.msg || `错误码 ${resp?.code}`) };
}

async function recordAndNotify(ctx, record, { manual, notifyTitle }) {
  await writeJSON(ctx, KEYS.lastResult, record);
  if (record?.ok === true) {
    await writeJSON(ctx, KEYS.lastSuccess, record);
    await pushRemoteCache(ctx, record, await readJSON(ctx, KEYS.lastStats, null));
  }
  if (manual || settingEnabled(ctx, SETTINGS.checkinNotify)) {
    safeNotify(ctx, { title: notifyTitle || '网易云音乐签到', body: record.message, sound: record.ok === false, duration: record.ok === false ? 8 : 5 });
  }
  return record;
}

export async function checkin(ctx, options = {}) {
  const { manual = false, nowMs = Date.now() } = options;
  if (!manual && !settingEnabled(ctx, SETTINGS.checkinEnabled)) return { skipped: true, reason: 'disabled' };
  const dateStr = formatUtc8(nowMs).slice(0, 10);
  const atIso = new Date(nowMs).toISOString();

  let auth = await buildEffectiveAuth(ctx);
  if (!auth.isComplete && getSyncConfig(ctx)) {
    const pulled = await pullRemoteCache(ctx, nowMs);
    if (pulled.updatedLocal) auth = await buildEffectiveAuth(ctx);
  }
  if (!auth.isComplete) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'missing_auth', message: '未捕获到网易云 Cookie（MUSIC_U），请开启 MITM 访问 music.163.com 或填写 NETEASE_COOKIE' }, { manual, notifyTitle: '网易云音乐 · 缺少登录态' });
  }

  let useMinimal = false;
  let acc;
  let profile = null;
  try {
    acc = await callWeapi(ctx, auth.cookies, '/weapi/nuser/account/get', {}, false);
    profile = acc?.profile || null;
    if ((Number(acc?.code) !== 200 || !profile) && auth.cookies.fullCookie) {
      const acc2 = await callWeapi(ctx, auth.cookies, '/weapi/nuser/account/get', {}, true);
      if (Number(acc2?.code) === 200 && acc2?.profile) {
        acc = acc2;
        profile = acc2.profile;
        useMinimal = true;
      }
    }
  } catch (err) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'network_error', message: `网络异常：${sanitizeMessage(err instanceof Error ? err.message : String(err))}` }, { manual, notifyTitle: '网易云音乐 · 网络异常' });
  }
  if (Number(acc?.code) !== 200 || !profile) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'auth_expired', message: `Cookie 已失效（code=${acc?.code ?? '?'}），请重新登录 music.163.com` }, { manual, notifyTitle: '网易云音乐 · 登录失效' });
  }

  const nickname = String(profile.nickname || '').trim().slice(0, 40);
  let mobileRes;
  let webRaw;
  let ybRaw;
  try {
    mobileRes = formatSignResult(await callWeapi(ctx, auth.cookies, '/weapi/point/dailyTask', { type: 0 }, useMinimal));
    webRaw = await callWeapi(ctx, auth.cookies, '/weapi/point/dailyTask', { type: 1 }, useMinimal);
    ybRaw = await callWeapi(ctx, auth.cookies, '/weapi/pointmall/user/sign', {}, useMinimal);
  } catch (err) {
    return recordAndNotify(ctx, { at: atIso, date: dateStr, ok: false, status: 'network_error', message: `签到请求异常：${sanitizeMessage(err instanceof Error ? err.message : String(err))}` }, { manual, notifyTitle: '网易云音乐 · 网络异常' });
  }
  const webParsed = formatSignResult(webRaw);
  const webDegraded = !webParsed.ok && Number(webRaw?.code) === 403;
  let yunbeiOk = false;
  let yunbeiDone = false;
  let yunbeiNum = 0;
  let yunbeiText = '';
  if (Number(ybRaw?.code) === 200) {
    yunbeiOk = true;
    yunbeiDone = true;
    const data = ybRaw?.data || {};
    if (data.sign) {
      yunbeiNum = toFiniteNumber(data.yunbeiNum) || 0;
      yunbeiText = yunbeiNum > 0 ? `+${yunbeiNum}云贝` : '签到成功';
    } else {
      yunbeiText = '今日已签';
    }
  } else {
    yunbeiText = sanitizeMessage(ybRaw?.message || ybRaw?.msg || `错误码 ${ybRaw?.code}`);
  }

  const ok = mobileRes.ok && (webParsed.ok || webDegraded) && yunbeiOk;
  const stats = { nickname, mobileDone: mobileRes.ok, webDone: webParsed.ok, yunbeiDone, yunbeiNum };
  await writeJSON(ctx, KEYS.lastStats, stats);

  const parts = [
    `手机:${mobileRes.text}`,
    webDegraded ? '网页:风控跳过' : `网页:${webParsed.text}`,
    `云贝:${yunbeiText}`,
  ];
  const allAlready = mobileRes.already && (webParsed.already || webDegraded) && yunbeiDone && yunbeiNum === 0;
  const message = parts.join(' · ');
  return recordAndNotify(ctx, {
    at: atIso,
    date: dateStr,
    ok,
    status: ok ? (allAlready ? 'already' : 'success') : 'error',
    alreadySignedIn: ok && allAlready,
    message,
  }, { manual, notifyTitle: ok ? '网易云音乐签到' : '网易云音乐签到失败' });
}

async function getStatusSnapshot(ctx, nowMs = Date.now(), overrideResult = null) {
  let auth = await buildEffectiveAuth(ctx);
  let storedSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
  let lastResult = overrideResult || (await readJSON(ctx, KEYS.lastResult, null));
  let stats = await readJSON(ctx, KEYS.lastStats, {}) || {};
  const dailyPlan = await readJSON(ctx, KEYS.dailyPlan, null);
  const randomEnabled = settingEnabled(ctx, SETTINGS.randomSchedule, true);
  const randomWindow = parseRandomWindow(getEnvString(ctx, SETTINGS.randomWindow)).key;
  let validity = inspectDailyCacheValidity(overrideResult?.ok === true ? overrideResult : storedSuccess, lastResult, nowMs);
  if (!overrideResult && (!validity.isValid || !auth.isComplete)) {
    const remote = await pullRemoteCache(ctx, nowMs);
    if (remote.updatedLocal) {
      auth = await buildEffectiveAuth(ctx);
      storedSuccess = await readJSON(ctx, KEYS.lastSuccess, null);
      lastResult = await readJSON(ctx, KEYS.lastResult, null);
      stats = await readJSON(ctx, KEYS.lastStats, {}) || {};
      validity = inspectDailyCacheValidity(storedSuccess, lastResult, nowMs);
    }
  } else if (!overrideResult && validity.isValid) {
    await backfillRemoteIfNeeded(ctx, validity.lastSuccess, nowMs);
  }
  const authUpdatedAtRaw = await storageGet(ctx, KEYS.authUpdatedAt, '');
  const authUpdatedAtMs = authUpdatedAtRaw ? Date.parse(authUpdatedAtRaw) : NaN;
  const isAuthExpiredResult = Boolean(
    lastResult && lastResult.ok === false && (lastResult.status === 'auth_expired' || lastResult.status === 'expired')
  );
  const latestGoodAuthMs = Math.max(
    Number.isFinite(validity.successAtMs) ? validity.successAtMs : 0,
    Number.isFinite(authUpdatedAtMs) ? authUpdatedAtMs : 0,
  );
  const authExpired = Boolean(
    auth.isComplete &&
    isAuthExpiredResult &&
    (!Number.isFinite(validity.lastAtMs) || latestGoodAuthMs === 0 || validity.lastAtMs >= latestGoodAuthMs)
  );
  const plannedTime = !validity.checkedInToday && randomEnabled && dailyPlan?.date === validity.todayDate && dailyPlan?.targetTime ? dailyPlan.targetTime : null;
  let badgeLabel = '待签到'; let badgeTone = 'warn';
  if (validity.checkedInToday) { badgeLabel = '今日已签'; badgeTone = 'ok'; }
  else if (authExpired) { badgeLabel = '登录失效'; badgeTone = 'error'; }
  else if (validity.refetchFailed) { badgeLabel = '已过期·失败'; badgeTone = 'error'; }
  else if (validity.todayFailed) { badgeLabel = lastResult?.status === 'missing_auth' ? '未登录' : '签到异常'; badgeTone = 'error'; }
  else if (!auth.isComplete) { badgeLabel = '未登录'; badgeTone = 'error'; }
  else if (validity.isExpired) { badgeLabel = '数据已过期'; badgeTone = 'warn'; }
  const yunbeiNum = toFiniteNumber(stats.yunbeiNum);
  const statsSummary = yunbeiNum !== null && yunbeiNum > 0
    ? `+${yunbeiNum} 云贝`
    : (stats.yunbeiDone ? '云贝已签' : (stats.nickname ? String(stats.nickname) : '暂无统计'));
  const lastSuccessTimeShort = Number.isFinite(validity.successAtMs) ? (validity.successDate === validity.todayDate ? formatUtc8(validity.successAtMs).slice(11) : formatUtc8(validity.successAtMs).slice(5)) : '--';
  const todayStatusText = validity.checkedInToday ? (validity.lastSuccess?.message || '今日已签') : authExpired ? '登录态已失效，请重新抓取或登录' : plannedTime ? `今日计划 ${plannedTime} 签到` : (validity.todayFailed ? (lastResult?.message || '今日异常') : '今日尚未签到');
  const authStatus = authExpired ? '已失效（请重新抓取或登录）' : auth.isComplete ? '已捕获 MUSIC_U' : '未捕获登录态';
  const authShortStatus = authExpired ? '已失效' : auth.isComplete ? '已登录' : '未登录';
  const authTone = authExpired ? 'error' : auth.isComplete ? 'ok' : 'error';
  return {
    isComplete: auth.isComplete, authExpired, checkedInToday: validity.checkedInToday, isExpired: validity.isExpired, refetchFailed: validity.refetchFailed, validityStatus: validity.validityStatus, validityLabel: validity.validityLabel, lastSuccess: validity.lastSuccess || null, lastSuccessTimeShort, badgeLabel, badgeTone, authStatus, authShortStatus, authTone, statsSummary, todayStatusText, lastSummary: lastResult?.message ? `${lastResult.message} (${formatUtc8(validity.lastAtMs || nowMs)})` : '暂无记录', lastSuccessSummary: validity.lastSuccess?.message ? `${validity.lastSuccess.message} (${formatUtc8(validity.successAtMs)})` : '暂无成功记录', plannedTime, randomScheduleEnabled: randomEnabled, randomWindow, syncConfigured: Boolean(getSyncConfig(ctx)), syncStatus: getSyncConfig(ctx) ? (await storageGet(ctx, KEYS.syncStatus, '') || 'ready') : 'disabled',
  };
}

function renderHtmlPage(title, s, actionResult = null) {
  const banner = actionResult
    ? `<div class="banner ${actionResult.ok ? 'ok' : 'error'}">${escapeHtml(actionResult.bannerMessage || actionResult.message)}</div>`
    : (s.authExpired ? '<div class="banner error">登录态已失效，请重新抓取或登录。</div>' : '');
  const dataDate = formatUtc8Seconds(s.lastSuccess?.at ? Date.parse(s.lastSuccess.at) : NaN) || s.lastSuccess?.date || '暂无';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${escapeHtml(title)}</title>
<style>:root{color-scheme:light dark;--bg:#f6f7fb;--card:#fff;--fg:#111827;--muted:#6b7280;--bd:#e5e7eb;--accent:#dc2626}@media(prefers-color-scheme:dark){:root{--bg:#111318;--card:#1b1f27;--fg:#f3f4f6;--muted:#9ca3af;--bd:#2b313d;--accent:#f87171}}body{margin:0;padding:20px 16px;font-family:-apple-system,sans-serif;background:var(--bg);color:var(--fg)}.wrap{max-width:480px;margin:0 auto}.card{background:var(--card);border:1px solid var(--bd);border-radius:14px;padding:18px}h1{font-size:18px;margin:0 0 12px}.banner{padding:10px 12px;border-radius:10px;font-size:14px;font-weight:600;margin-bottom:14px}.banner.ok,.ok{color:#15803d}.banner.ok{background:rgba(21,128,61,.12)}.warn{color:#b45309}.banner.error,.error{color:#b91c1c}.banner.error{background:rgba(185,28,28,.12)}.row{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid var(--bd);font-size:14px}.row:last-of-type{border-bottom:none}.k{color:var(--muted)}.v{text-align:right;font-weight:500}.actions{display:flex;gap:10px;margin-top:16px}a.btn{flex:1;text-align:center;padding:10px;border-radius:10px;text-decoration:none;font-size:14px;font-weight:600;background:var(--accent);color:#fff}a.btn.sec{background:transparent;color:var(--fg);border:1px solid var(--bd)}</style></head>
<body><div class="wrap"><div class="card"><h1>${escapeHtml(title)}</h1>${banner}
<div class="row"><span class="k">数据状态</span><span class="v ${escapeHtml(s.badgeTone)}">${escapeHtml(s.validityLabel)}</span></div>
<div class="row"><span class="k">数据日期</span><span class="v">${escapeHtml(dataDate)}</span></div>
<div class="row"><span class="k">登录态</span><span class="v ${escapeHtml(s.authTone)}">${escapeHtml(s.authStatus)}</span></div>
<div class="row"><span class="k">云贝统计</span><span class="v">${escapeHtml(s.statsSummary)}</span></div>
<div class="row"><span class="k">上次成功</span><span class="v">${escapeHtml(s.lastSuccessSummary)}</span></div>
<div class="row"><span class="k">最近结果</span><span class="v">${escapeHtml(s.lastSummary)}</span></div>
<div class="actions"><a class="btn" href="${VIRTUAL_CHECKIN_URL}">立即签到</a><a class="btn sec" href="${VIRTUAL_CHECKIN_URL}?force=1">强刷</a><a class="btn sec" href="${VIRTUAL_STATUS_URL}">刷新</a></div>
</div></div></body></html>`;
}

function wantsJsonResponse(ctx) {
  return /[?&]format=json(?:&|$)/i.test(String(ctx?.request?.url || '')) || (/application\/json/i.test(firstHeader(ctx?.request?.headers, 'accept')) && !/text\/html/i.test(firstHeader(ctx?.request?.headers, 'accept')));
}

function sendSyntheticResponse(ctx, payload) {
  return (ctx && typeof ctx.respond === 'function') ? ctx.respond(payload) : { response: payload };
}

const TONES = {
  ok: { bg: { light: '#E7F6EC', dark: '#163522' }, fg: { light: '#15803D', dark: '#4ADE80' } },
  warn: { bg: { light: '#FEF3C7', dark: '#3D2B10' }, fg: { light: '#B45309', dark: '#FBBF24' } },
  error: { bg: { light: '#FEE2E2', dark: '#451A1A' }, fg: { light: '#B91C1C', dark: '#F87171' } },
};

function makeText(text, font, textColor, extra = {}) {
  return { type: 'text', text: String(text), font, textColor, maxLines: 1, minScale: 0.72, ...extra };
}

function computeRefreshAfter(nowMs, snap) {
  const dayStartMs = getUtc8DayStartMs(nowMs);
  if (snap.checkedInToday) return new Date(dayStartMs + 86400000 + 300000).toISOString();
  const win = parseRandomWindow(snap.randomWindow);
  const ws = dayStartMs + win.startHour * 3600000;
  const we = dayStartMs + win.endHour * 3600000;
  if (snap.randomScheduleEnabled && nowMs < ws) return new Date(ws + 300000).toISOString();
  if (nowMs >= ws && nowMs < we) return new Date(nowMs + 600000).toISOString();
  return new Date(nowMs + 1800000).toISOString();
}

export async function buildStatusWidget(ctx, nowMs = Date.now(), overrideResult = null) {
  const family = ctx?.widgetFamily || 'systemMedium';
  const snap = await getStatusSnapshot(ctx, nowMs, overrideResult);
  const badgeTone = TONES[snap.badgeTone] || TONES.warn;
  const authTone = TONES[snap.authTone] || TONES.error;
  const refreshAfter = computeRefreshAfter(nowMs, snap);
  const primaryFg = { light: '#111827', dark: '#F3F4F6' };
  const secondaryFg = { light: '#6B7280', dark: '#9CA3AF' };
  const mutedFg = { light: '#9CA3AF', dark: '#6B7280' };
  const accentFg = { light: '#DC2626', dark: '#F87171' };

  if (family === 'accessoryInline') return { type: 'widget', refreshAfter, children: [makeText(`网易云 · ${snap.badgeLabel}`, { size: 'caption1', weight: 'medium' }, primaryFg)] };
  if (family === 'accessoryCircular') return { type: 'widget', refreshAfter, padding: 4, children: [{ type: 'stack', direction: 'column', alignItems: 'center', gap: 1, children: [makeText('网易云', { size: 9.5, weight: 'bold' }, accentFg), makeText(snap.badgeLabel, { size: 9.5, weight: 'semibold' }, badgeTone.fg, { minScale: 0.6 })] }] };
  if (family === 'accessoryRectangular') return { type: 'widget', refreshAfter, padding: 6, gap: 3, children: [{ type: 'stack', direction: 'row', alignItems: 'center', gap: 4, children: [makeText('网易云音乐', { size: 11, weight: 'bold' }, primaryFg), { type: 'spacer' }, makeText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg)] }, makeText(`云贝：${snap.statsSummary}`, { size: 10 }, primaryFg), makeText(`登录态：${snap.authShortStatus}`, { size: 10 }, secondaryFg)] };

  const isSmall = family === 'systemSmall';
  const isLarge = family === 'systemLarge' || family === 'systemExtraLarge';
  const syncBadge = snap.syncConfigured ? (snap.syncStatus === 'synced' ? 'Davflare 已同步' : snap.syncStatus === 'unauthorized' ? 'Davflare 未授权' : 'Davflare 同步') : '';
  const footerLeft = isSmall ? (syncBadge || '随机窗口签到') : (syncBadge ? `每日自动签到 · ${syncBadge}` : '手机/网页/云贝签到');
  const rows = isSmall
    ? [makeText(snap.todayStatusText, { size: 11.5, weight: 'semibold' }, badgeTone.fg, { maxLines: 2 }), makeText(`登录态：${snap.authShortStatus}`, { size: 10.5 }, authTone.fg), makeText(snap.statsSummary, { size: 9.5, family: 'Menlo' }, secondaryFg)]
    : [
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('今日状态', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.todayStatusText, { size: isLarge ? 13 : 12, weight: 'semibold' }, badgeTone.fg, { textAlign: 'right' })] },
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('登录态', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.authShortStatus, { size: isLarge ? 13 : 12, weight: 'semibold' }, authTone.fg, { textAlign: 'right' })] },
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('云贝统计', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.statsSummary, { size: isLarge ? 12.5 : 11.5, family: 'Menlo' }, primaryFg, { textAlign: 'right' })] },
        ...(isLarge ? [{ type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [makeText('最近执行', { size: 12 }, secondaryFg), { type: 'spacer' }, makeText(snap.lastSummary, { size: 12 }, secondaryFg, { textAlign: 'right' })] }] : []),
      ];
  return {
    type: 'widget', refreshAfter,
    padding: isSmall ? [10, 11, 10, 11] : (isLarge ? 14 : [10, 14, 10, 14]),
    gap: isSmall ? 5 : (isLarge ? 10 : 6),
    backgroundColor: { light: '#F6F7FB', dark: '#14161A' },
    children: [
      { type: 'stack', direction: 'row', alignItems: 'center', gap: 6, children: [{ type: 'image', src: 'sf-symbol:music.note', color: accentFg, width: isSmall ? 13 : 15, height: isSmall ? 13 : 15 }, makeText(isSmall ? '网易云' : '网易云音乐签到', { size: isSmall ? 12 : (isLarge ? 15 : 13.5), weight: 'bold' }, primaryFg), { type: 'spacer' }, { type: 'stack', direction: 'row', alignItems: 'center', padding: [2, 6, 2, 6], borderRadius: 999, backgroundColor: badgeTone.bg, children: [makeText(snap.badgeLabel, { size: 10, weight: 'semibold' }, badgeTone.fg)] }] },
      { type: 'stack', direction: 'column', gap: isSmall ? 6 : (isLarge ? 10 : 7), padding: isSmall ? [8, 9, 8, 9] : (isLarge ? [12, 14, 12, 14] : [8, 12, 8, 12]), borderRadius: 12, backgroundColor: { light: '#FFFFFF', dark: '#1E2229' }, children: rows },
      { type: 'spacer' },
      { type: 'stack', direction: 'row', alignItems: 'center', children: [makeText(footerLeft, { size: 10 }, mutedFg), { type: 'spacer' }, makeText(snap.isExpired ? `上次 ${snap.lastSuccessTimeShort}` : `刷新 ${formatUtc8(nowMs).slice(11)}`, { size: 10, family: 'Menlo' }, mutedFg)] },
    ],
  };
}

export default async function (ctx = {}) {
  const mode = ctx?.env?.MODE;
  if (mode === 'notification-test') {
    safeNotify(ctx, { title: '网易云音乐通知测试', body: 'Egern 通知脚本已成功运行。', sound: false, duration: 8 });
    return { type: 'widget', children: [{ type: 'text', text: '通知测试已发送', font: { size: 'body', weight: 'semibold' }, textColor: '#24352A' }], backgroundColor: '#E8F3EC', padding: 16 };
  }
  if (mode === 'http-status') {
    const snap = await getStatusSnapshot(ctx);
    return wantsJsonResponse(ctx)
      ? sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify({ ok: true, ...snap }) })
      : sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: renderHtmlPage('网易云音乐签到 · 状态', snap) });
  }
  if (mode === 'http-checkin') {
    const nowMs = Date.now();
    const force = /[?&]force=(?:1|true)(?:&|$)/i.test(String(ctx?.request?.url || ''));
    let preValidity = inspectDailyCacheValidity(await readJSON(ctx, KEYS.lastSuccess, null), await readJSON(ctx, KEYS.lastResult, null), nowMs);
    let fromRemoteCache = false;
    if (!preValidity.isValid && !force) {
      const remote = await pullRemoteCache(ctx, nowMs);
      if (remote.updatedLocal) {
        preValidity = inspectDailyCacheValidity(await readJSON(ctx, KEYS.lastSuccess, null), await readJSON(ctx, KEYS.lastResult, null), nowMs);
        if (preValidity.isValid) fromRemoteCache = true;
      }
    }
    let actionResult;
    if (preValidity.isValid && !force) {
      if (!fromRemoteCache) await backfillRemoteIfNeeded(ctx, preValidity.lastSuccess, nowMs);
      actionResult = { ...preValidity.lastSuccess, reusedCache: true, cached: true, fromRemoteCache, bannerMessage: `今日数据有效，已复用缓存：${preValidity.lastSuccess.message}` };
    } else {
      try { actionResult = await checkin(ctx, { manual: true, nowMs }); } catch (error) {
        actionResult = { at: new Date(nowMs).toISOString(), date: formatUtc8(nowMs).slice(0, 10), ok: false, status: 'error', message: sanitizeMessage(error instanceof Error ? error.message : String(error)) };
        await writeJSON(ctx, KEYS.lastResult, actionResult);
      }
    }
    const snap = await getStatusSnapshot(ctx, nowMs, actionResult);
    return wantsJsonResponse(ctx)
      ? sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify({ ok: Boolean(actionResult.ok), result: actionResult, status: snap }) })
      : sendSyntheticResponse(ctx, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: renderHtmlPage('网易云音乐签到 · 结果', snap, actionResult) });
  }
  if (mode === 'status') return buildStatusWidget(ctx);
  if (mode === 'capture-request') { await captureRequest(ctx); return; }
  if (mode === 'checkin-manual') return buildStatusWidget(ctx, Date.now(), await checkin(ctx, { manual: true }));
  return runScheduledCheckin(ctx);
}
