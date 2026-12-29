-- =============================================================================
-- Track which Ecotrack carrier handled each order (Packers / Imir / Ghost)
-- =============================================================================
-- All active carriers run on the Ecotrack platform, but each has its own tenant
-- host and API token (packers.ecotrack.dz, imir.ecotrack.dz, ghostdelivery.ecotrack.dz).
-- `delivery_carrier` records which company a parcel was dispatched to and
-- `carrier_tracking_id` holds that company's tracking number.
--
-- Existing columns are left untouched:
--   - `packers_tracking_id` keeps older Packers tracking numbers readable
--     (and is also written on new Packers dispatches).
--   - `ecotrack_id` keeps pre-Packers legacy tracking numbers readable.
--
-- `api/ecotrack.js` resolves tracking in this order:
--   1. delivery_carrier + carrier_tracking_id (queried on that carrier's tenant)
--   2. packers_tracking_id (queried on Packers)
--   3. ecotrack_id (queried on legacy app.ecotrack.dz when ECOTRACK_LEGACY_API_TOKEN is set)
--
-- Run this BEFORE deploying the updated /api/ecotrack and panel (the API also
-- falls back safely if these columns are missing).
--
-- IDEMPOTENT: safe to run more than once.
-- Run it in the Supabase SQL editor against the live database.
-- =============================================================================

alter table public.orders
  add column if not exists delivery_carrier text,
  add column if not exists carrier_tracking_id text;

comment on column public.orders.delivery_carrier is
  'Slug of the Ecotrack carrier this order was dispatched to: packers, imir, or ghost.';

comment on column public.orders.carrier_tracking_id is
  'Tracking number issued by the carrier named in delivery_carrier.';
