-- =============================================================================
-- Store Packers tracking numbers alongside the previous carrier's ids
-- =============================================================================
-- Orders are now dispatched through Packers (https://packers.ecotrack.dz), which
-- runs on the same Ecotrack platform as the previous carrier. Tracking numbers
-- from the new carrier are written to `packers_tracking_id`; `ecotrack_id` keeps
-- the numbers issued before the switch so old orders stay readable.
--
-- `api/ecotrack.js` reads `packers_tracking_id` first and only falls back to
-- `ecotrack_id` when the order predates the switch (and the legacy token is
-- configured). The column must exist before deploying the updated API, otherwise
-- the tracking PATCH is silently rejected.
--
-- IDEMPOTENT: safe to run more than once.
--
-- Run it in the Supabase SQL editor against the live database.
-- =============================================================================

alter table public.orders
  add column if not exists packers_tracking_id text;

comment on column public.orders.packers_tracking_id is
  'Packers (packers.ecotrack.dz) tracking number. Legacy carrier ids stay in ecotrack_id.';
