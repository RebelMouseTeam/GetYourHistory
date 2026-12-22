-- Collaborators: relatives invited to help verify and edit a family's tree.
alter table shares add column if not exists collab_key text unique;
create table if not exists family_members (
  conversation_id text not null references conversations(id) on delete cascade,
  visitor_id text not null,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, visitor_id)
);
create index if not exists family_members_visitor on family_members (visitor_id);
alter table family_members enable row level security;
