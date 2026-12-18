-- Chat interface: anonymous visitors with a question counter, their conversations,
-- and paid 10-question packs. Server-only access (secret key), like the other tables.

create table if not exists public.visitors (
  id                   text primary key,          -- random id stored in an httpOnly cookie
  created_at           timestamptz not null default now(),
  questions_used       int not null default 0 check (questions_used >= 0),
  questions_purchased  int not null default 0 check (questions_purchased >= 0)
);

create table if not exists public.conversations (
  id          text primary key,
  visitor_id  text not null references public.visitors(id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  title       text not null default '',
  messages    jsonb not null default '[]'::jsonb,
  cost_usd    numeric not null default 0
);
create index if not exists conversations_visitor_idx on public.conversations(visitor_id, updated_at desc);

create table if not exists public.question_orders (
  ref         text primary key,                   -- Stripe Checkout Session id
  visitor_id  text not null references public.visitors(id) on delete cascade,
  questions   int not null,
  email       text,
  created_at  timestamptz not null default now()
);

-- Atomic counter update used by the app (no lost updates when two tabs ask at once).
create or replace function public.bump_visitor(p_id text, p_used int, p_purchased int)
returns setof public.visitors
language sql
set search_path = ''
as $$
  insert into public.visitors (id, questions_used, questions_purchased)
  values (p_id, greatest(p_used, 0), greatest(p_purchased, 0))
  on conflict (id) do update
    set questions_used      = greatest(public.visitors.questions_used + p_used, 0),
        questions_purchased = greatest(public.visitors.questions_purchased + p_purchased, 0)
  returning *;
$$;

alter table public.visitors        enable row level security;
alter table public.conversations   enable row level security;
alter table public.question_orders enable row level security;
revoke all on public.visitors, public.conversations, public.question_orders from anon, authenticated;
revoke execute on function public.bump_visitor(text, int, int) from public, anon, authenticated;
grant execute on function public.bump_visitor(text, int, int) to service_role;
