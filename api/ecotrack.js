const ECOTRACK_API_TOKEN = process.env.ECOTRACK_API_TOKEN || "";

// Packers runs on the Ecotrack platform, so only the tenant host changed; paths and
// payloads are the same. ECOTRACK_API_URL accepts either the full create-order URL
// (legacy form) or just the tenant origin.
function normalizeEcotrackBase(value) {
  let base = String(value || "").trim().replace(/\/+$/, "");
  if (!base) return "";
  base = base.replace(/\/create\/orders?$/i, "");
  if (!/\/api\/v\d+$/i.test(base)) base = `${base}/api/v1`;
  return base;
}

const ECOTRACK_BASE_URL = normalizeEcotrackBase(
  process.env.ECOTRACK_API_URL || "https://packers.ecotrack.dz/api/v1/create/order",
);

// Previous carrier. Only used to look up orders dispatched before the switch, and
// only when the old token is still configured.
const ECOTRACK_LEGACY_API_TOKEN = process.env.ECOTRACK_LEGACY_API_TOKEN || "";
const ECOTRACK_LEGACY_BASE_URL = normalizeEcotrackBase(
  process.env.ECOTRACK_LEGACY_API_URL || "https://app.ecotrack.dz/api/v1/create/order",
);

const ecotrackUrl = (path) => `${ECOTRACK_BASE_URL}/${path}`;
const legacyEcotrackUrl = (path) => `${ECOTRACK_LEGACY_BASE_URL}/${path}`;

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || process.env.SUPABASE_ANON_KEY;

function normalizeString(str) {
  if (!str) return "";
  return String(str)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // Remove accents
    .toLowerCase()
    .replace(/[^a-z0-9]/g, ''); // Remove spaces, hyphens, etc.
}

// Best-effort in-memory rate limits, keyed on the ingress IP. Deterrent only:
// counters reset on cold start. Every public lookup is throttled; receipt
// downloads (which carry PII) get a stricter cap.
const LOOKUP_THROTTLE_MAX = 60;
const LOOKUP_THROTTLE_WINDOW_MS = 60 * 1000;
const RECEIPT_THROTTLE_MAX = 10;
const RECEIPT_THROTTLE_WINDOW_MS = 60 * 1000;
const lookupThrottle = new Map();
const receiptThrottle = new Map();

function isThrottled(map, ip, max, windowMs) {
  if (!ip) return true;
  const now = Date.now();
  const entry = map.get(ip);
  if (!entry || now - entry.t0 > windowMs) {
    map.set(ip, { count: 1, t0: now });
    return false;
  }
  entry.count += 1;
  return entry.count > max;
}

function getClientIp(req) {
  const headers = (req && req.headers) || {};
  return String(headers["x-vercel-forwarded-for"] || headers["x-forwarded-for"] || headers["x-real-ip"] || "")
    .split(",")[0]
    .trim();
}

function normalizeDzPhone(value) {
  let digits = String(value || "").replace(/[^0-9]/g, "");
  if (digits.startsWith("00213")) digits = `0${digits.slice(5)}`;
  else if (digits.startsWith("213")) digits = `0${digits.slice(3)}`;
  // Legacy rows may store the 9-digit national form without the leading zero.
  if (/^[0-9]{9}$/.test(digits)) digits = `0${digits}`;
  return digits;
}

function isValidDzPhone(phone) {
  return /^0[0-9]{9}$/.test(phone);
}

async function handleGet(req, res) {
  try {
    const orderId = req.query.orderId || req.query.id;
    const phone = req.query.phone;

    if (!orderId || !phone) {
      return res.status(400).json({ success: false, error: "Order ID and Phone Number are required." });
    }

    // Fail closed when the platform does not give us an ingress IP: every public
    // lookup (including receipts) is throttled, with a stricter cap for receipts.
    const clientIp = getClientIp(req);
    if (!clientIp) {
      return res.status(429).json({ success: false, error: "Unable to determine request origin. Please try again later." });
    }
    const isReceipt = req.query.receipt === "1";
    if (isThrottled(
      isReceipt ? receiptThrottle : lookupThrottle,
      clientIp,
      isReceipt ? RECEIPT_THROTTLE_MAX : LOOKUP_THROTTLE_MAX,
      isReceipt ? RECEIPT_THROTTLE_WINDOW_MS : LOOKUP_THROTTLE_WINDOW_MS,
    )) {
      return res.status(429).json({ success: false, error: "Too many lookup requests. Please try again later." });
    }

    if (!SUPABASE_URL || !SUPABASE_KEY) {
      return res.status(500).json({ success: false, error: "Database configuration missing." });
    }

    // 1. Fetch order from Supabase. packers_tracking_id is newer than ecotrack_id,
    // so fall back to narrower select lists if the column has not been added yet.
    const orderSelects = [
      "id,phone,status,packers_tracking_id,ecotrack_id",
      "id,phone,status,ecotrack_id",
      "id,phone,status",
    ];
    let orders = null;
    for (const select of orderSelects) {
      const sbRes = await fetch(`${SUPABASE_URL}/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}&select=${select}&limit=1`, {
        headers: {
          "apikey": SUPABASE_KEY,
          "Authorization": `Bearer ${SUPABASE_KEY}`
        }
      });
      const rows = await sbRes.json().catch(() => null);
      // PostgREST returns an error object (not an array) for unknown columns.
      if (Array.isArray(rows)) {
        orders = rows;
        break;
      }
    }

    if (!Array.isArray(orders)) {
      return res.status(500).json({ success: false, error: "Database error. Please ensure the packers_tracking_id column is created." });
    }

    if (orders.length === 0) {
      return res.status(404).json({ success: false, error: "Order not found." });
    }

    const order = orders[0];

    // 2. Validate the full phone number (exact match, not a last-N-digits suffix)
    // to prevent cross-order enumeration. Prefixes and formatting are normalized.
    const inputPhone = normalizeDzPhone(phone);
    const storedPhone = normalizeDzPhone(order.phone);
    if (!isValidDzPhone(inputPhone) || storedPhone !== inputPhone) {
      return res.status(401).json({ success: false, error: "Phone number does not match this order." });
    }

    // Client receipt re-download. Must run BEFORE the no-trackingId early return so a
    // freshly placed (not yet dispatched) order can still download its receipt. The
    // phone check above is already an exact normalized match; the stricter receipt
    // throttle was applied at the top of handleGet.
    if (isReceipt) {
      const receiptRes = await fetch(`${SUPABASE_URL}/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}&select=id,first_name,last_name,phone,wilaya,commune,address,delivery_type,created_at,items,subtotal,delivery_cost,promo_discount,promo_code,total&limit=1`, {
        headers: { "apikey": SUPABASE_KEY, "Authorization": `Bearer ${SUPABASE_KEY}` }
      });
      const receiptRows = await receiptRes.json().catch(() => []);
      const row = Array.isArray(receiptRows) ? receiptRows[0] : null;
      if (!row) {
        return res.status(404).json({ success: false, error: "Order receipt not found." });
      }

      const items = (Array.isArray(row.items) ? row.items : []).map((it) => ({
        productId: it.productId !== undefined ? it.productId : (it.product_id || ""),
        name: it.name || "",
        isGift: !!it.isGift,
        flavor: it.flavor || "",
        variant: it.variant || "",
        qty: Number(it.qty) || 1,
        unitPrice: Number(it.unitPrice !== undefined ? it.unitPrice : it.unit_price) || 0,
        lineTotal: Number(it.lineTotal !== undefined ? it.lineTotal : it.line_total) || 0,
      }));

      return res.status(200).json({
        success: true,
        receipt: {
          orderId: row.id,
          createdAt: row.created_at || null,
          customer: {
            firstName: row.first_name || "",
            lastName: row.last_name || "",
            phone: row.phone || "",
            wilaya: row.wilaya || "",
            commune: row.commune || "",
            address: row.address || "",
          },
          deliveryType: row.delivery_type || "home",
          items,
          subtotal: Number(row.subtotal) || 0,
          deliveryCost: Number(row.delivery_cost) || 0,
          promoDiscount: Number(row.promo_discount) || 0,
          promoCode: row.promo_code || "",
          total: Number(row.total) || 0,
        },
      });
    }

    // 3. Resolve the tracking number. New dispatches live in packers_tracking_id;
    // ecotrack_id holds numbers issued by the previous carrier.
    const packersTrackingId = order.packers_tracking_id || null;
    const legacyTrackingId = order.ecotrack_id || null;

    if (!packersTrackingId && !legacyTrackingId) {
      return res.status(200).json({
        success: true,
        tracking: null,
        message: "Your order is being processed and has not been dispatched to the delivery company yet.",
        status: order.status
      });
    }

    // Orders dispatched before the carrier switch only resolve when the old token is
    // still configured. Otherwise report "processing" rather than an error.
    const useLegacy = !packersTrackingId;
    if (useLegacy && !ECOTRACK_LEGACY_API_TOKEN) {
      return res.status(200).json({
        success: true,
        tracking: null,
        message: "Your order is being processed and has not been dispatched to the delivery company yet.",
        status: order.status
      });
    }

    const trackingId = useLegacy ? legacyTrackingId : packersTrackingId;
    const trackingToken = useLegacy ? ECOTRACK_LEGACY_API_TOKEN : ECOTRACK_API_TOKEN;
    if (!trackingToken) {
      return res.status(500).json({ success: false, error: "Ecotrack API not configured." });
    }

    // 4. Fetch tracking from the carrier
    const trackingUrl = useLegacy ? legacyEcotrackUrl("get/tracking/info") : ecotrackUrl("get/tracking/info");
    const etRes = await fetch(`${trackingUrl}?tracking=${encodeURIComponent(trackingId)}`, {
      method: "GET",
      headers: {
        "Authorization": `Bearer ${trackingToken}`
      }
    });

    // A tracking number the carrier has not scanned in yet is not an error.
    if (etRes.status === 404) {
      return res.status(200).json({
        success: true,
        tracking: null,
        message: "Tracking information is not available yet.",
        status: order.status
      });
    }

    if (!etRes.ok) {
      return res.status(etRes.status).json({ success: false, error: "Failed to fetch tracking details from delivery provider." });
    }

    const etData = await etRes.json().catch(() => null);

    return res.status(200).json({
      success: true,
      trackingId: trackingId,
      carrier: useLegacy ? "legacy" : "packers",
      trackingData: etData
    });

  } catch (err) {
    return res.status(500).json({ success: false, error: err.message || "Internal server error" });
  }
}

// Packers shows `produit` as the parcel description. Always use
// "Standard Pack (N)" where N is the total number of units in the order.
async function buildPackersDescription(payload) {
  if (payload.reference && SUPABASE_URL && SUPABASE_KEY) {
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/orders?id=eq.${encodeURIComponent(String(payload.reference))}&select=items`,
        { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
      );
      if (res.ok) {
        const rows = await res.json().catch(() => []);
        const raw = Array.isArray(rows) && rows[0] ? rows[0].items : null;
        const list = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (Array.isArray(list)) {
          const totalUnits = list.reduce(
            (sum, it) => sum + Math.max(0, Number(it && (it.qty ?? it.quantity ?? 1)) || 0),
            0
          );
          return `Standard Pack (${totalUnits})`;
        }
      }
    } catch (err) {
      console.warn("[ecotrack] Could not read order items for description:", err && err.message);
    }
  }
  // Fallback for callers already sending the expected format; never forward
  // arbitrary (potentially 250+ char) product lists to Packers.
  const desc = String(payload.produit || '').trim();
  return /^Standard Pack \(\d+\)$/.test(desc) ? desc : "Standard Pack";
}

async function handlePost(req, res) {
  try {
    const payload = req.body || {};
    
    // Validate required fields
    if (!payload.nom_client || !payload.telephone || !payload.adresse || !payload.commune || !payload.code_wilaya || !payload.montant) {
      return res.status(400).json({ success: false, error: "Missing required Ecotrack fields." });
    }

    if (!ECOTRACK_API_TOKEN) {
      return res.status(500).json({ success: false, error: "ECOTRACK_API_TOKEN is not configured on the server." });
    }

    payload.produit = await buildPackersDescription(payload);

    // 1. Auto-sanitize Phone Number
    let cleanPhone = String(payload.telephone).replace(/\s+/g, ''); 
    if (cleanPhone.startsWith('+213')) cleanPhone = '0' + cleanPhone.substring(4);
    if (cleanPhone.startsWith('00213')) cleanPhone = '0' + cleanPhone.substring(5);
    payload.telephone = cleanPhone;

    // Force "Colis Fragile" and "Poids" flags for all orders
    payload.fragile = 1;
    payload.weight = 2;

    const buildFormParams = (p) => {
      const formParams = new URLSearchParams();
      formParams.append("api_token", ECOTRACK_API_TOKEN);
      for (const [key, value] of Object.entries(p)) {
        formParams.append(key, value);
      }
      return formParams;
    };

    let response = await fetch(ecotrackUrl("create/order"), {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Authorization": `Bearer ${ECOTRACK_API_TOKEN}`
      },
      body: buildFormParams(payload)
    });

    let data = await response.json().catch(() => null);

    // 2. Auto-Match Commune if Ecotrack rejects the commune name/wilaya mapping.
    const communeError = !response.ok && response.status === 422 && JSON.stringify(data || "").toLowerCase().includes("commune");
    if (communeError) {
      try {
        const resComm = await fetch(`${ecotrackUrl("get/communes")}?api_token=${ECOTRACK_API_TOKEN}&wilaya_id=${payload.code_wilaya}`, {
          headers: { "Authorization": `Bearer ${ECOTRACK_API_TOKEN}` }
        });
        const commData = await resComm.json().catch(() => null);

        let correctedCommune = null;
        if (commData && typeof commData === 'object') {
          const targetNorm = normalizeString(payload.commune);
          const items = Array.isArray(commData) ? commData : Object.values(commData);
          const wilayaCommunes = items.filter((c) => c && c.nom && String(c.wilaya_id) === String(payload.code_wilaya));

          // 1) Exact normalized match
          const exact = wilayaCommunes.find((c) => normalizeString(c.nom) === targetNorm);
          if (exact) correctedCommune = exact.nom;

          // 2) Unique partial match (handles minor spelling/spacing differences)
          if (!correctedCommune && targetNorm) {
            const partial = wilayaCommunes.filter((c) => {
              const n = normalizeString(c.nom);
              return n.includes(targetNorm) || targetNorm.includes(n);
            });
            if (partial.length === 1) correctedCommune = partial[0].nom;
          }
        }

        // Retry with corrected commune
        if (correctedCommune) {
          payload.commune = correctedCommune;
          response = await fetch(ecotrackUrl("create/order"), {
            method: "POST",
            headers: {
              "Content-Type": "application/x-www-form-urlencoded",
              "Authorization": `Bearer ${ECOTRACK_API_TOKEN}`
            },
            body: buildFormParams(payload)
          });
          data = await response.json().catch(() => null);
        } else {
          console.warn("[ecotrack] Commune auto-correction could not find a match", {
            commune: payload.commune,
            code_wilaya: payload.code_wilaya,
          });
        }
      } catch (err) {
        console.error("Commune auto-correction failed", err);
      }
    }

    if (!response.ok) {
      return res.status(400).json({ 
        success: false, 
        error: `Provider API Error (${response.status}): ${data?.message || data?.error || 'Endpoint not found or invalid payload. Check ECOTRACK_API_URL / ECOTRACK_API_TOKEN.'}`,
        details: data 
      });
    }

    // Save the Packers tracking number to Supabase. Older carriers used ecotrack_id,
    // which is left untouched so pre-switch orders keep their history.
    const trackingCode = data?.tracking || data?.tracking_id || "";
    if (!trackingCode) {
      console.warn("[ecotrack] Order created but no tracking number was returned", {
        reference: payload.reference,
        response: data,
      });
    }

    if (trackingCode) {
      if (SUPABASE_URL && SUPABASE_KEY && payload.reference) {
        await fetch(`${SUPABASE_URL}/rest/v1/orders?id=eq.${encodeURIComponent(payload.reference)}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "apikey": SUPABASE_KEY,
            "Authorization": `Bearer ${SUPABASE_KEY}`
          },
          body: JSON.stringify({ packers_tracking_id: trackingCode })
        }).catch(() => null);
      }
    }

    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message || "Failed to submit to Ecotrack" });
  }
}

async function handlePackersReference(req, res) {
  if (!ECOTRACK_API_TOKEN) {
    return res.status(500).json({ success: false, error: "ECOTRACK_API_TOKEN is not configured on the server." });
  }

  const asArray = (data) => {
    if (Array.isArray(data)) return data;
    if (data && typeof data === "object") {
      for (const key of ["data", "wilayas", "communes", "results", "items", "list"]) {
        if (Array.isArray(data[key])) return data[key];
      }
      return Object.values(data);
    }
    return [];
  };

  const pickWilayaCode = (row) => {
    const raw = row?.code ?? row?.code_wilaya ?? row?.wilaya_id ?? row?.id ?? row?.numero ?? row?.wilaya_code;
    if (raw === undefined || raw === null || raw === "") return "";
    const digits = String(raw).trim().match(/\d+/);
    if (!digits) return String(raw).trim();
    return String(Number(digits[0])).padStart(2, "0");
  };

  const pickName = (row) => String(
    row?.nom ?? row?.name ?? row?.wilaya ?? row?.libelle ??
    row?.wilaya_name ?? row?.wilaya_name_ascii ?? row?.name_wilaya ??
    row?.commune_name ?? row?.commune_name_ascii ?? row?.nom_commune ?? row?.name_commune ??
    ""
  ).trim();

  const fetchJson = async (url) => {
    const r = await fetch(url, {
      method: "GET",
      headers: { "Authorization": `Bearer ${ECOTRACK_API_TOKEN}`, "Accept": "application/json" },
    });
    const data = await r.json().catch(() => null);
    return { ok: r.ok, status: r.status, data };
  };

  try {
    const wilayaId = req.query.wilaya_id ? String(req.query.wilaya_id).trim() : "";

    // Mode 1: fetch communes for a single wilaya (fast, one upstream call)
    if (wilayaId) {
      const communesRes = await fetchJson(
        `${ecotrackUrl("get/communes")}?api_token=${encodeURIComponent(ECOTRACK_API_TOKEN)}&wilaya_id=${encodeURIComponent(wilayaId)}`
      );
      if (!communesRes.ok) {
        const status = communesRes.status === 429 ? 429 : 502;
        return res.status(status).json({ success: false, error: `Failed to fetch communes for wilaya ${wilayaId} (${communesRes.status}).`, status: communesRes.status, details: communesRes.data });
      }

      const communeRows = asArray(communesRes.data).filter((row) => row && typeof row === "object" && !Array.isArray(row));
      const filtered = communeRows.filter((c) => {
        if (c.wilaya_id === undefined || c.wilaya_id === null || c.wilaya_id === "") return true;
        return String(c.wilaya_id) === String(wilayaId) || pickWilayaCode({ code: c.wilaya_id }) === pickWilayaCode({ code: wilayaId });
      });

      const seen = new Set();
      const communes = [];
      for (const c of filtered) {
        const name = pickName(c);
        if (!name) continue;
        const key = name.trim().toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        communes.push(name.trim());
      }
      communes.sort((a, b) => a.localeCompare(b, "fr", { sensitivity: "base" }));

      return res.status(200).json({ success: true, wilaya_id: wilayaId, communes });
    }

    // Mode 2: fetch wilayas list only (fast, one upstream call)
    const wilayasRes = await fetchJson(`${ecotrackUrl("get/wilayas")}?api_token=${encodeURIComponent(ECOTRACK_API_TOKEN)}`);
    if (!wilayasRes.ok) {
      return res.status(502).json({ success: false, error: `Failed to fetch wilayas from Packers (${wilayasRes.status}).`, details: wilayasRes.data });
    }

    const rawWilayas = wilayasRes.data;
    let wilayaRows = asArray(rawWilayas);

    // Handle shape: { "1": "Adrar", "2": "Chlef" } (values are strings/numbers)
    if (rawWilayas && typeof rawWilayas === "object" && !Array.isArray(rawWilayas)) {
      const entries = Object.entries(rawWilayas);
      const values = entries.map(([, v]) => v);
      const allScalar = values.length > 0 && values.every((v) => typeof v === "string" || typeof v === "number");
      if (allScalar) {
        wilayaRows = entries.map(([k, v]) => ({ __key: k, nom: String(v ?? "") }));
      } else if (wilayaRows.length === 0) {
        wilayaRows = entries.map(([k, v]) => {
          if (v && typeof v === "object" && !Array.isArray(v)) return { __key: k, ...v };
          return { __key: k, nom: String(v ?? "") };
        });
      }
    }

    const wilayas = wilayaRows
      .map((row) => {
        if (!row || typeof row !== "object" || Array.isArray(row)) return null;
        const code = pickWilayaCode(row) || pickWilayaCode({ code: row.__key });
        const name = pickName(row);
        return {
          code,
          name,
          wilaya_id: row?.id ?? row?.wilaya_id ?? row?.code ?? row?.code_wilaya ?? row?.__key ?? null,
        };
      })
      .filter((w) => w && w.code && w.name);

    wilayas.sort((a, b) => {
      const na = Number(a.code);
      const nb = Number(b.code);
      if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
      return a.code.localeCompare(b.code);
    });

    const result = {};
    for (const w of wilayas) {
      result[w.code] = { name: w.name, wilaya_id: w.wilaya_id, communes: [] };
    }

    const payload = {
      success: true,
      source: ECOTRACK_BASE_URL,
      fetchedAt: new Date().toISOString(),
      wilayaCount: Object.keys(result).length,
      communeCount: 0,
      errors: [],
      wilayas: result,
    };

    if (payload.wilayaCount === 0) {
      const sample = Array.isArray(rawWilayas) ? rawWilayas.slice(0, 2) : rawWilayas;
      let sampleStr = "";
      try { sampleStr = JSON.stringify(sample); } catch (_) { sampleStr = String(sample); }
      payload.debug = {
        rawType: Array.isArray(rawWilayas) ? "array" : typeof rawWilayas,
        rawKeys: rawWilayas && typeof rawWilayas === "object" && !Array.isArray(rawWilayas) ? Object.keys(rawWilayas).slice(0, 20) : undefined,
        sample: sampleStr.slice(0, 4000),
      };
    }

    return res.status(200).json(payload);
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message || "Internal server error" });
  }
}
module.exports = async function handler(req, res) {
  if (req.method === "GET") res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method === "GET") {
    if (req.query.action === "packers_reference") {
      return await handlePackersReference(req, res);
    }
    return await handleGet(req, res);
  } else if (req.method === "POST") {
    return await handlePost(req, res);
  } else {
    return res.status(405).json({ error: "Method not allowed" });
  }
};

