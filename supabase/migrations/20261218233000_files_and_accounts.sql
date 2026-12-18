-- File storage + accounts.
-- * family-files: private bucket for everything visitors upload (originals, web copies,
--   thumbnails). Paths: {visitor_id}/{upload_id}/{original|web|thumb}.{ext}. Reached only
--   through short-lived signed URLs made by the server.
-- * uploads: one row per uploaded file with everything the AI read from it.
-- * person_media: which archive people appear in which uploads.
-- * accounts: email + password sign-up. An account owns one visitor id, so every family,
--   upload and question pack the visitor made before signing up stays theirs.

insert into storage.buckets (id, name, public, file_size_limit)
values ('family-files', 'family-files', false, 52428800)
on conflict (id) do nothing;

create table public.accounts (
  id             text primary key,
  email          text not null unique,
  password_hash  text not null,              -- scrypt, salted
  visitor_id     text not null unique,       -- the visitor id this account owns
  created_at     timestamptz not null default now(),
  last_login_at  timestamptz
);

create table public.uploads (
  id               text primary key,
  visitor_id       text not null,
  conversation_id  text,
  filename         text not null,
  mime             text,
  bytes            bigint,
  sha256           text,
  path_original    text,
  path_web         text,
  path_thumb       text,
  kind             text,
  title            text,
  extraction       jsonb,
  status           text not null default 'uploading' check (status in ('uploading','read','failed')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index uploads_visitor_idx on public.uploads (visitor_id, created_at desc);
create index uploads_sha_idx on public.uploads (visitor_id, sha256);

create table public.person_media (
  person_id   text not null references public.people(id) on delete cascade,
  upload_id   text not null references public.uploads(id) on delete cascade,
  role        text not null default 'mention' check (role in ('portrait','record','mention')),
  visitor_id  text,
  created_at  timestamptz not null default now(),
  primary key (person_id, upload_id)
);
create index person_media_upload_idx on public.person_media (upload_id);

alter table public.accounts enable row level security;
alter table public.uploads enable row level security;
alter table public.person_media enable row level security;
revoke all on public.accounts, public.uploads, public.person_media from anon, authenticated;
