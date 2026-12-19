-- Per-family paywall: 20 free people searched, then packs of 100; plus docs and videos bought.
alter table public.conversations
  add column if not exists people_searched int not null default 0,
  add column if not exists people_purchased int not null default 0,
  add column if not exists purchases jsonb not null default '[]'::jsonb;

-- One row per paid Stripe Checkout session (idempotent: the return page and the webhook both record it).
create table if not exists public.family_orders (
  ref             text primary key,
  conversation_id text not null references public.conversations(id) on delete cascade,
  visitor_id      text not null,
  product         text not null,
  item            text,
  amount_cents    int not null,
  email           text,
  created_at      timestamptz not null default now()
);
alter table public.family_orders enable row level security;
