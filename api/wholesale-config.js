// Admin-only access settings for the private wholesale catalogue.
// Password hashes never leave this file: the panel only receives linkKey and
// a hasPassword boolean. Both actions bump session_version to invalidate
// cookies that were issued with the old credentials/link.

const { applyAdminCors, requireAdmin } = require("./_lib/admin-auth");
const { writeAuditLog } = require("./_lib/audit-log");
const {
  getConfig,
  hashPassword,
  isConfigured,
  listProducts,
  newLinkKey,
  noStore,
  publicConfig,
  saveConfig,
} = require("./_lib/wholesale");

function mapProduct(p) {
  return {
    id: String(p.id),
    name: String(p.name || ""),
    description: String(p.description || ""),
    price: Number(p.price || 0),
    imageUrl: String(p.image_url || ""),
    active: p.active !== false,
    sortOrder: Number(p.sort_order || 0),
  };
}

module.exports = async function handler(req, res) {
  if (!applyAdminCors(req, res)) {
    return res.status(403).json({ error: "Origin not allowed" });
  }
  noStore(res);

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
        products: rows.map(mapProduct),
      });
    }

    if (req.method !== "POST") {
      return res.status(405).json({ error: "Method not allowed" });
    }

    const { action, password } = req.body || {};
    const current = await getConfig();
    const nextVersion = Number((current && current.session_version) || 0) + 1;
    let patch;
    let auditDetail;

    if (action === "setPassword") {
      if (typeof password !== "string" || password.length < 8 || password.length > 128) {
        return res.status(400).json({ error: "Password must be 8–128 characters." });
      }
      patch = {
        password_hash: hashPassword(password),
        session_version: nextVersion,
      };
      auditDetail = "Wholesale password changed";
    } else if (action === "rotateLink") {
      patch = {
        link_key: newLinkKey(),
        session_version: nextVersion,
      };
      auditDetail = "Wholesale access link rotated";
    } else {
      return res.status(400).json({ error: "Invalid action" });
    }

    await saveConfig(patch);
    await writeAuditLog({
      action: action === "setPassword" ? "wholesale.password.set" : "wholesale.link.rotate",
      actor: admin.email || admin.user_metadata?.email || "",
      table: "wholesale_config",
      targetId: "main",
      detail: auditDetail,
    });

    const updated = await getConfig();
    return res.status(200).json({ success: true, config: publicConfig(updated) });
  } catch (e) {
    console.error("[wholesale-config]", e && e.message ? e.message : e);
    return res.status(503).json({ error: "Unable to update wholesale settings." });
  }
};
