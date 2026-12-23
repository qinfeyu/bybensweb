const ECOTRACK_API_TOKEN = process.env.ECOTRACK_API_TOKEN || "";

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

const ecotrackUrl = (path) => `${ECOTRACK_BASE_URL}/${path}`;

function asArray(data) {
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object") {
    // Some Ecotrack responses wrap the list (e.g. { data: [...] } or keyed objects)
    if (Array.isArray(data.data)) return data.data;
    if (Array.isArray(data.wilayas)) return data.wilayas;
    if (Array.isArray(data.communes)) return data.communes;
    return Object.values(data);
  }
  return [];
}

function pickWilayaCode(row) {
  const raw = row?.code ?? row?.code_wilaya ?? row?.wilaya_id ?? row?.id ?? row?.numero;
  if (raw === undefined || raw === null || raw === "") return "";
  const digits = String(raw).trim().match(/\d+/);
  if (!digits) return String(raw).trim();
  return String(Number(digits[0])).padStart(2, "0");
}

function pickName(row) {
  return String(row?.nom ?? row?.name ?? row?.wilaya ?? row?.libelle ?? "").trim();
}

async function fetchJson(url) {
  const res = await fetch(url, {
    method: "GET",
    headers: {
      "Authorization": `Bearer ${ECOTRACK_API_TOKEN}`,
      "Accept": "application/json",
    },
  });
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data };
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  if (!ECOTRACK_API_TOKEN) {
    return res.status(500).json({ success: false, error: "ECOTRACK_API_TOKEN is not configured on the server." });
  }

  try {
    const wilayasRes = await fetchJson(`${ecotrackUrl("get/wilayas")}?api_token=${encodeURIComponent(ECOTRACK_API_TOKEN)}`);
    if (!wilayasRes.ok) {
      return res.status(502).json({
        success: false,
        error: `Failed to fetch wilayas from Packers (${wilayasRes.status}).`,
        details: wilayasRes.data,
      });
    }

    const wilayaRows = asArray(wilayasRes.data)
      .filter((row) => row && typeof row === "object" && !Array.isArray(row));

    // Normalize and sort wilayas
    const wilayas = wilayaRows
      .map((row) => ({
        code: pickWilayaCode(row),
        name: pickName(row),
        wilaya_id: row?.id ?? row?.wilaya_id ?? row?.code ?? row?.code_wilaya ?? null,
      }))
      .filter((w) => w.code && w.name);

    wilayas.sort((a, b) => {
      const na = Number(a.code);
      const nb = Number(b.code);
      if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
      return a.code.localeCompare(b.code);
    });

    const errors = [];
    const result = {};

    // Fetch communes per wilaya with small concurrency to stay within serverless timeouts.
    const concurrency = 6;
    let index = 0;
    async function worker() {
      while (index < wilayas.length) {
        const i = index++;
        const w = wilayas[i];
        const wilayaIdParam = w.wilaya_id ?? w.code;
        const communesRes = await fetchJson(
          `${ecotrackUrl("get/communes")}?api_token=${encodeURIComponent(ECOTRACK_API_TOKEN)}&wilaya_id=${encodeURIComponent(String(wilayaIdParam))}`
        );

        if (!communesRes.ok) {
          errors.push({ code: w.code, name: w.name, status: communesRes.status, error: "Failed to fetch communes" });
          result[w.code] = { name: w.name, communes: [] };
          continue;
        }

        const communeRows = asArray(communesRes.data)
          .filter((row) => row && typeof row === "object" && !Array.isArray(row));

        // Keep communes that belong to this wilaya when the payload includes wilaya_id; otherwise accept all.
        const filtered = communeRows.filter((c) => {
          if (c.wilaya_id === undefined || c.wilaya_id === null || c.wilaya_id === "") return true;
          return String(c.wilaya_id) === String(wilayaIdParam) || pickWilayaCode({ code: c.wilaya_id }) === w.code;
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
        result[w.code] = { name: w.name, communes };
      }
    }

    await Promise.all(Array.from({ length: Math.min(concurrency, wilayas.length) }, () => worker()));

    return res.status(200).json({
      success: true,
      source: ECOTRACK_BASE_URL,
      fetchedAt: new Date().toISOString(),
      wilayaCount: Object.keys(result).length,
      communeCount: Object.values(result).reduce((sum, w) => sum + (Array.isArray(w.communes) ? w.communes.length : 0), 0),
      errors,
      wilayas: result,
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message || "Internal server error" });
  }
};
