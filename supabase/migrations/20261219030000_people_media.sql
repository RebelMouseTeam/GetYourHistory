-- Pictures for each person: portraits, places, maps, records, newspaper clippings, graves, ships.
-- [{url, kind, caption, page}] — url is a direct image link, page the web page it came from.
alter table public.people add column if not exists media jsonb not null default '[]'::jsonb;
