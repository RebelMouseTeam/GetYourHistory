-- Living relatives are left out of shared links unless the family chooses to include them; sign-up records the age confirmation.
alter table shares add column if not exists include_living boolean not null default false;
alter table accounts add column if not exists age_confirmed_at timestamptz;
