// Wholesale request handler shared by /api/config?wholesale=...
// Kept in _lib so it does not consume an extra Vercel Serverless Function slot
// on the Hobby plan (which caps deployments at 12 functions).

const { applyAdminCors, requireAdmin } = require("./admin-auth");
const { writeAuditLog } = require("./audit-log");
const {
  COOKIE_NAME,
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
} = require("./wholesale");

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

function mapProduct(p, admin = false) {
  // image_urls is the gallery (jsonb array); image_url is the legacy first image.
  const stored = Array.isArray(p.image_urls) ? p.image_urls : [];
  const imageUrls = stored.map((u) => String(u || "").trim()).filter(Boolean);
  if (!imageUrls.length && p.image_url) imageUrls.push(String(p.image_url));
  const row = {
    id: String(p.id),
    name: String(p.name || ""),
    description: String(p.description || ""),
    price: Number(p.price || 0),
    imageUrl: imageUrls[0] || "",
    imageUrls,
  };
  if (admin) {
    row.active = p.active !== false;
    row.sortOrder = Number(p.sort_order || 0);
  }
  return row;
}

async function handlePublicProducts(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!isConfigured()) {
    return res.status(503).json({ error: "Wholesale access is not configured." });
  }
  try {
    const config = await getConfig();
    const token = readCookie(req, COOKIE_NAME);
    if (!verifySession(token, config)) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    const rows = await listProducts();
    return res.status(200).json({ success: true, products: rows.map((p) => mapProduct(p)) });
  } catch (e) {
    console.error("[wholesale:products]", e && e.message ? e.message : e);
    return res.status(503).json({ error: "Wholesale catalogue is temporarily unavailable." });
  }
}

async function handleUnlock(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!isConfigured()) {
    return res.status(503).json({ error: "Wholesale access is not configured." });
  }

  // Already unlocked: skip the expensive scrypt verification.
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
    console.error("[wholesale:unlock]", e && e.message ? e.message : e);
    return res.status(503).json({ error: "Wholesale access is temporarily unavailable." });
  }
}

async function handleAdmin(req, res) {
  if (!applyAdminCors(req, res)) {
    return res.status(403).json({ error: "Origin not allowed" });
  }
  if (req.method === "OPTIONS") return res.status(200).end();

  const admin = await requireAdmin(req, res);
  if (!admin) return;

  if (!isConfigured()) {
    return res.status(503).json({ error: "WHOLESALE_SESSION_SECRET is not configured." });
  }

  try {
    if (req.method === "GET") {
      const [config, rows] = await Promise.all([getConfig(), listProducts(true)]);
      return res.status(200).json({
        success: true,
        config: publicConfig(config),
        products: rows.map((p) => mapProduct(p, true)),
      });
    }

    if (req.method !== "POST") {
      return res.status(405).json({ error: "Method not allowed" });
    }

    const { action, password } = req.body || {};
    const current = await getConfig();
    const nextVersion = Number((current && current.session_version) || 0) + 1;
    let patch;
    let auditAction;
    let auditDetail;

    if (action === "setPassword") {
      if (typeof password !== "string" || password.length < 8 || password.length > 128) {
        return res.status(400).json({ error: "Password must be 8–128 characters." });
      }
      patch = { password_hash: hashPassword(password), session_version: nextVersion };
      auditAction = "wholesale.password.set";
      auditDetail = "Wholesale password changed";
    } else if (action === "rotateLink") {
      patch = { link_key: newLinkKey(), session_version: nextVersion };
      auditAction = "wholesale.link.rotate";
      auditDetail = "Wholesale access link rotated";
    } else {
      return res.status(400).json({ error: "Invalid action" });
    }

    await saveConfig(patch);
    await writeAuditLog({
      action: auditAction,
      actor: admin.email || admin.user_metadata?.email || "",
      table: "wholesale_config",
      targetId: "main",
      detail: auditDetail,
    });

    const updated = await getConfig();
    return res.status(200).json({ success: true, config: publicConfig(updated) });
  } catch (e) {
    console.error("[wholesale:admin]", e && e.message ? e.message : e);
    return res.status(503).json({ error: "Unable to update wholesale settings." });
  }
}

module.exports = async function handleWholesale(mode, req, res) {
  noStore(res);
  res.setHeader("Content-Type", "application/json");

  if (req.method === "OPTIONS" && mode !== "admin") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return res.status(200).end();
  }

  if (mode === "products") return handlePublicProducts(req, res);
  if (mode === "unlock") return handleUnlock(req, res);
  if (mode === "admin") return handleAdmin(req, res);
  return res.status(404).json({ error: "Not found" });
};
