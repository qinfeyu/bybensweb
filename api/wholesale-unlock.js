// Verifies the private link key + password and issues a signed, HttpOnly cookie.
// The cookie carries the current session_version so changing the password in
// the panel immediately invalidates every existing wholesale session.

const {
  getConfig,
  isConfigured,
  noStore,
  readCookie,
  safeEqual,
  sessionCookie,
  signSession,
  verifyPassword,
  verifySession,
  COOKIE_NAME,
} = require("./_lib/wholesale");

const MAX_FAILURES = 8;
const WINDOW_MS = 15 * 60 * 1000;
const failures = new Map(); // Per serverless instance; best-effort throttle.

function clientIp(req) {
  const headers = req.headers || {};
  // x-real-ip is overwritten by the edge; use it before the spoofable XFF chain.
  const real = String(headers["x-real-ip"] || "");
  const forwarded = String(headers["x-forwarded-for"] || "");
  return (real || forwarded.split(",")[0] || req.socket?.remoteAddress || "unknown").trim();
}

function isThrottled(ip) {
  const entry = failures.get(ip);
  if (!entry) return false;
  if (entry.until <= Date.now()) {
    failures.delete(ip);
    return false;
  }
  return entry.count >= MAX_FAILURES;
}

function recordFailure(ip) {
  const entry = failures.get(ip) || { count: 0, until: Date.now() + WINDOW_MS };
  entry.count += 1;
  failures.set(ip, entry);
}

function clearFailures(ip) {
  failures.delete(ip);
}

module.exports = async function handler(req, res) {
  noStore(res);

  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return res.status(200).end();
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!isConfigured()) {
    return res.status(503).json({ error: "Wholesale access is not configured." });
  }

  // Already unlocked: don't waste a scrypt verification on a valid session.
  const existing = readCookie(req, COOKIE_NAME);
  if (existing) {
    try {
      const config = await getConfig();
      if (verifySession(existing, config)) {
        return res.status(200).json({ success: true });
      }
    } catch (_) {}
  }

  const ip = clientIp(req);
  if (isThrottled(ip)) {
    res.setHeader("Retry-After", "900");
    return res.status(429).json({ error: "Too many attempts. Try again later." });
  }

  const body = typeof req.body === "string"
    ? (() => { try { return JSON.parse(req.body); } catch (_) { return {}; } })()
    : (req.body || {});
  const key = String(body.key || "");
  const password = String(body.password || "");

  if (!key || !password) {
    recordFailure(ip);
    return res.status(401).json({ error: "Invalid link or password." });
  }

  try {
    const config = await getConfig();
    const keyOk = Boolean(config && safeEqual(key, config.link_key));
    const passwordOk = Boolean(config && config.password_hash && verifyPassword(password, config.password_hash));

    if (!keyOk || !passwordOk) {
      recordFailure(ip);
      return res.status(401).json({ error: "Invalid link or password." });
    }

    clearFailures(ip);
    const token = signSession(config);
    res.setHeader("Set-Cookie", sessionCookie(token));
    return res.status(200).json({ success: true });
  } catch (e) {
    console.error("[wholesale-unlock]", e && e.message ? e.message : e);
    return res.status(503).json({ error: "Wholesale access is temporarily unavailable." });
  }
};
