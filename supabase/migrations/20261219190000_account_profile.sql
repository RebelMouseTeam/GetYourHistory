-- Optional profile for signed-in users.
alter table accounts add column if not exists display_name text;
alter table accounts add column if not exists bio text;
alter table accounts add column if not exists photo text; -- small JPEG data URL (resized in the browser)
