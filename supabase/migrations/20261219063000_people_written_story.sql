-- The written life story for each person: generated once from saved research, reused instantly,
-- and rewritten only when the facts behind it change (new relatives linked, new stories found).
alter table public.people
  add column if not exists story_md text,
  add column if not exists story_basis text,
  add column if not exists story_written_at timestamptz;
