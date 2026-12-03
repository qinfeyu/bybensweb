// Returns the private wholesale catalogue only to holders of a valid unlock cookie.

const {
  COOKIE_NAME,
  getConfig,
  isConfigured,
  listProducts,
  noStore,
  readCookie,
  verifySession,
} = require("./_lib/wholesale");

module.exports = async function handler(req, res) {
  noStore(res);

  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    return res.status(200).end();
  }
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
    const products = rows.map((p) => ({
      id: String(p.id),
      name: String(p.name || ""),
      description: String(p.description || ""),
      price: Number(p.price || 0),
      imageUrl: String(p.image_url || ""),
    }));

    return res.status(200).json({ success: true, products });
  } catch (e) {
    console.error("[wholesale-products]", e && e.message ? e.message : e);
    return res.status(503).json({ error: "Wholesale catalogue is temporarily unavailable." });
  }
};
