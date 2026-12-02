-- Partial fulfillment tracking for pre-order lines.
--
-- unit_price       : the price the line was actually sold at (persisted so it
--                    survives a reload / a different device).
-- fulfilled_qty    : how many units of this line have been handed to the customer.
-- fulfilled_value  : DZD already credited to the DZD budget for this line.
--                    Kept as its own column so a line fulfilled in several
--                    batches (different prices) still reverts to the exact amount.
-- fulfilled_at     : timestamp of the last fulfillment on the line.
--
-- Apply once in the Supabase SQL editor.

ALTER TABLE public.pre_order_items
  ADD COLUMN IF NOT EXISTS unit_price numeric DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fulfilled_qty integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fulfilled_value numeric DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fulfilled_at timestamptz;
