-- GetYourHistory core schema: one row per family (projects) and per purchase (orders).
-- Applied to the hosted project "Get Your History" on 2026-12-18.
create table if not exists public.projects (
  id          text primary key,
  created_at  timestamptz not null default now(),
  input       jsonb not null,
  status      text not null default 'created',
  progress    int not null default 0,
  log         jsonb not null default '[]'::jsonb,
  matches     jsonb,
  selected    jsonb,
  story       jsonb,
  error       text,
  cost_usd    numeric not null default 0,
  demo        boolean not null default false
);

create table if not exists public.orders (
  ref         text primary key,
  project_id  text not null references public.projects(id) on delete cascade,
  sku         text not null check (sku in ('DOC','BUNDLE','VIDEO')),
  email       text,
  created_at  timestamptz not null default now()
);
create index if not exists orders_project_idx on public.orders(project_id);

-- Locked down: only the website's server (secret key) may read or write.
alter table public.projects enable row level security;
alter table public.orders   enable row level security;
revoke all on public.projects from anon, authenticated;
revoke all on public.orders   from anon, authenticated;
