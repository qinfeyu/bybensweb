-- Private wholesale catalogue: products + access configuration.
-- Run once in the Supabase SQL editor, then: notify pgrst, 'reload schema';
--
-- Product writes go through /api/admin-mutate with the service role.
-- Password/link changes go through /api/config?wholesale=admin (admin auth),
-- which stores only a scrypt hash. No anon policies are granted: all reads
-- happen server-side via /api/config?wholesale=products (cookie gate) or admin
-- routes. Wholesale endpoints share the existing /api/config function to stay
-- within the Vercel Hobby 12-function limit.
--
-- Vercel env var required in addition to Supabase env vars:
--   WHOLESALE_SESSION_SECRET   (long random string used to sign access cookies)
-- Rotating this value signs out every wholesaler.

create table if not exists public.wholesale_products (
  id          text primary key,
  name        text not null default '',
  description text not null default '',
  price       numeric not null default 0,
  image_url   text not null default '',
  active      boolean not null default true,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);

create index if not exists wholesale_products_active_order_idx
  on public.wholesale_products (active, sort_order, created_at);

create table if not exists public.wholesale_config (
  id             text primary key,
  link_key       text not null default md5(random()::text || clock_timestamp()::text),
  password_hash  text not null default '',
  session_version integer not null default 0,
  updated_at     timestamptz not null default now()
);

insert into public.wholesale_config (id)
values ('main')
on conflict (id) do nothing;

alter table public.wholesale_products enable row level security;
alter table public.wholesale_config enable row level security;

notify pgrst, 'reload schema';
