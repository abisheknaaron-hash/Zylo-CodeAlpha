alter table addresses add column if not exists saved boolean not null default false;
create table if not exists contact_messages(id serial primary key,name text not null,email text not null,subject text not null,message text not null,created_at timestamptz default now());
