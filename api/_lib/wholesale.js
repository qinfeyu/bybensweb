// Shared helpers for the private wholesale catalogue.
// All Supabase access here uses the service role; nothing in this module is
// imported by browser code, so password hashes and secrets never ship to clients.

const crypto = require("crypto");

const SUPABASE_URL =
  process.env.SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "https://uogwlzuiemxwsnpigydg.supabase.co";

const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_SECRET_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.SUPABASE_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "";

const SESSION_SECRET = process.env.WHOLESALE_SESSION_SECRET || "";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const CONFIG_ID = "main";
const COOKIE_NAME = "bb_wholesale";

const SB_HEADERS = {
  "Content-Type": "application/json",
  apikey: SUPABASE_KEY,
  Authorization: `Bearer ${SUPABASE_KEY}`,
  Prefer: "return=representation",
};

function noStore(res) {
  res.setHeader("Cache-Control", "no-store, private, must-revalidate");
}

function isConfigured() {
  return Boolean(SUPABASE_URL && SUPABASE_KEY && SESSION_SECRET);
}

async function getConfig() {
  const url = `${SUPABASE_URL}/rest/v1/wholesale_config?id=eq.${encodeURIComponent(CONFIG_ID)}&select=id,link_key,password_hash,session_version&limit=1`;
  const res = await fetch(url, { headers: SB_HEADERS });
  if (!res.ok) throw new Error(`wholesale_config read failed (${res.status})`);
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}

async function saveConfig(patch) {
  const payload = { id: CONFIG_ID, updated_at: new Date().toISOString(), ...patch };
  const res = await fetch(`${SUPABASE_URL}/rest/v1/wholesale_config`, {
    method: "POST",
    headers: { ...SB_HEADERS, Prefer: "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`wholesale_config write failed (${res.status})`);
  return res.json().catch(() => []);
}

async function listProducts(includeInactive = false) {
  const buildUrl = (columns) => {
    const params = [`select=${columns}`];
    if (!includeInactive) params.push("active=eq.true");
    params.push("order=sort_order.asc,created_at.asc");
    return `${SUPABASE_URL}/rest/v1/wholesale_products?${params.join("&")}`;
  };
  const columns = "id,name,description,price,image_url,image_urls,active,sort_order";

  let res = await fetch(buildUrl(columns), { headers: SB_HEADERS });
  // Deploy-before-migration safety: image_urls may not exist yet.
  if (res.status === 400) {
    res = await fetch(buildUrl("id,name,description,price,image_url,active,sort_order"), {
      headers: SB_HEADERS,
    });
  }
  if (!res.ok) throw new Error(`wholesale_products read failed (${res.status})`);
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) ? rows : [];
}

function publicConfig(config) {
  return {
    linkKey: (config && config.link_key) || "",
    hasPassword: Boolean(config && config.password_hash),
    sessionVersion: Number((config && config.session_version) || 0),
  };
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(password, stored) {
  const parts = String(stored || "").split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const expected = Buffer.from(parts[2], "hex");
  if (!expected.length) return false;
  const actual = crypto.scryptSync(String(password), parts[1], expected.length);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""));
  const right = Buffer.from(String(b || ""));
  return left.length > 0 && left.length === right.length && crypto.timingSafeEqual(left, right);
}

function newLinkKey() {
  return crypto.randomBytes(18).toString("base64url");
}

function signSession(config) {
  const payload = JSON.stringify({
    exp: Date.now() + SESSION_TTL_MS,
    v: Number((config && config.session_version) || 0),
  });
  const body = Buffer.from(payload).toString("base64url");
  const signature = crypto.createHmac("sha256", SESSION_SECRET).update(body).digest("base64url");
  return `${body}.${signature}`;
}

function verifySession(token, config) {
  if (!SESSION_SECRET || !token || !config) return false;
  const parts = String(token).split(".");
  if (parts.length !== 2) return false;
  const expected = crypto.createHmac("sha256", SESSION_SECRET).update(parts[0]).digest("base64url");
  if (!safeEqual(parts[1], expected)) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    return Number(payload.exp) > Date.now() && Number(payload.v) === Number(config.session_version || 0);
  } catch (_) {
    return false;
  }
}

function readCookie(req, name) {
  const header = (req.headers && req.headers.cookie) || "";
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      try { return decodeURIComponent(part.slice(idx + 1).trim()); }
      catch (_) { return part.slice(idx + 1).trim(); }
    }
  }
  return "";
}

function sessionCookie(token) {
  return [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ].join("; ");
}

function clearSessionCookie() {
  return `${COOKIE_NAME}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

module.exports = {
  CONFIG_ID,
  COOKIE_NAME,
  SESSION_TTL_MS,
  clearSessionCookie,
  getConfig,
  hashPassword,
  isConfigured,
  listProducts,
  newLinkKey,
  noStore,
  publicConfig,
  readCookie,
  safeEqual,
  saveConfig,
  sessionCookie,
  signSession,
  verifyPassword,
  verifySession,
};
