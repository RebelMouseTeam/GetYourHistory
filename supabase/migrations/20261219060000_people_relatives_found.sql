-- Every relative research found for this person (confirmed or not), so the next family that
-- confirms them gets the full list from the archive with no AI cost.
alter table public.people add column if not exists relatives_found jsonb not null default '[]'::jsonb;
