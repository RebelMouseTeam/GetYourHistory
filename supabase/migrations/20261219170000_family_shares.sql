-- A family's private share link (one per family) and the people invited to it.
create table if not exists shares (
  id text primary key,
  conversation_id text not null unique,
  visitor_id text not null,
  title text,
  cover text,
  views integer not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists share_invites (
  id bigserial primary key,
  share_id text not null references shares(id) on delete cascade,
  email text not null,
  from_name text,
  status text not null default 'pending',
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (share_id, email)
);
alter table shares enable row level security;
alter table share_invites enable row level security;
create or replace function bump_share_views(p_id text) returns void language sql security definer set search_path = public as $$
  update shares set views = views + 1 where id = p_id;
$$;
revoke all on function bump_share_views(text) from public, anon, authenticated;
