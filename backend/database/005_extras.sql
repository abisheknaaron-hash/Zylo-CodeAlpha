create table if not exists settings(id int primary key,free_from int not null,fee int not null);
insert into settings values(1,999,79) on conflict do nothing;
create table if not exists password_resets(token_hash text primary key,user_id int not null references users on delete cascade,expires_at timestamptz not null);
alter table settings enable row level security;
alter table password_resets enable row level security;
