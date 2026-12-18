-- People archive: every confirmed person from AI research or GEDCOM imports, merged into one
-- shared family-tree graph. Shaped like GEDCOM: people (INDI) + relationships (FAM links:
-- parent→child and spouse↔spouse), so trees are easy to walk and to export again.
-- Server-only access (secret key); RLS on with no policies, like the other tables.

create table public.people (
  id             text primary key,
  full_name      text not null,
  given_names    text,
  surname        text,
  maiden_name    text,
  given_key      text not null default '',   -- folded, for matching
  surname_key    text not null default '',
  maiden_key     text,
  sex            text not null default 'U' check (sex in ('M','F','U')),
  birth_date     text,                       -- as recorded ("ABT 1868", "12 MAR 1920")
  birth_year     int,
  birth_place    text,
  death_date     text,
  death_year     int,
  death_place    text,
  burial_place   text,
  occupation     text,
  summary        text,                       -- short AI profile
  facts          jsonb not null default '[]'::jsonb,  -- [{type,date,place,value}]
  stories        jsonb not null default '[]'::jsonb,  -- [{title,text,source}]
  story_count    int not null default 0,
  interest       int check (interest between 0 and 10),  -- AI grade: how interesting their stories are
  sources        jsonb not null default '[]'::jsonb,  -- [url or citation]
  ext_ids        jsonb not null default '{}'::jsonb,  -- {gedcom:{"<import>":"@I12@"}, findagrave:"…"}
  origin         text not null default 'ai' check (origin in ('ai','gedcom','user')),
  confirmations  int not null default 0,     -- how many visitors confirmed this person
  researched_at  timestamptz,                -- last AI research (skip paid research when fresh)
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index people_surname_idx on public.people (surname_key, birth_year);
create index people_maiden_idx on public.people (maiden_key) where maiden_key is not null;

create table public.relationships (
  id           bigint generated always as identity primary key,
  person_id    text not null references public.people(id) on delete cascade,
  relative_id  text not null references public.people(id) on delete cascade,
  kind         text not null check (kind in ('parent','spouse')),  -- parent: person_id is a parent of relative_id
  detail       jsonb not null default '{}'::jsonb,                 -- e.g. {marriage_date, marriage_place}
  source       text,                                               -- ai | gedcom:<import id> | archive
  created_at   timestamptz not null default now(),
  unique (person_id, relative_id, kind),
  check (person_id <> relative_id)
);
create index relationships_relative_idx on public.relationships (relative_id);

create table public.person_confirmations (
  person_id        text not null references public.people(id) on delete cascade,
  visitor_id       text not null,
  conversation_id  text,
  created_at       timestamptz not null default now(),
  primary key (person_id, visitor_id)
);

create table public.gedcom_imports (
  id           text primary key,
  visitor_id   text not null,
  filename     text,
  source       text,
  individuals  int not null default 0,
  families     int not null default 0,
  created      int not null default 0,
  merged       int not null default 0,
  created_at   timestamptz not null default now()
);

alter table public.people enable row level security;
alter table public.relationships enable row level security;
alter table public.person_confirmations enable row level security;
alter table public.gedcom_imports enable row level security;
revoke all on public.people, public.relationships, public.person_confirmations, public.gedcom_imports from anon, authenticated;
