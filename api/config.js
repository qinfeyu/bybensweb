const SUPABASE_URL =
  process.env.SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "https://uogwlzuiemxwsnpigydg.supabase.co";

const SUPABASE_KEY =
  process.env.SUPABASE_ANON_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "";

const handleWholesale = require("./_lib/wholesale-handler");

module.exports = async function handler(req, res) {
  // Wholesale lives inside this existing function so the Hobby plan's
  // 12-serverless-function limit is not exceeded.
  const urlMode = new URL(req.url || "", "http://localhost").searchParams.get("wholesale");
  const mode = String((req.query && req.query.wholesale) || urlMode || "");
  if (mode) return handleWholesale(mode, req, res);

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  res.setHeader("Content-Type", "application/json");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  return res.status(200).json({
    supabaseUrl: SUPABASE_URL,
    supabaseKey: SUPABASE_KEY,
  });
};
