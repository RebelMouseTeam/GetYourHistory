-- A family asked for their film: the team is emailed the history and pictures and makes it by hand.
create table if not exists video_requests (
  id text primary key,
  conversation_id text not null references conversations(id) on delete cascade,
  visitor_id text not null,
  name text not null,
  email text not null,
  person text,
  status text not null default 'new', -- new | sent | failed
  note text,
  created_at timestamptz not null default now()
);
create index if not exists video_requests_conv on video_requests (conversation_id, created_at desc);
alter table video_requests enable row level security;
