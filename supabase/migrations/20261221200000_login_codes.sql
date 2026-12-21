-- One-time sign-in codes sent by email ("forgot password"). Only the server reads or writes them.
create table if not exists login_codes (
  email text primary key,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  sent_at timestamptz not null default now()
);
alter table login_codes enable row level security;
