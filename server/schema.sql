create table if not exists users (id serial primary key, email text unique not null, hash text not null);
create table if not exists usage_daily (
  user_id int references users on delete cascade, device_id uuid, day date, domain text, seconds int not null,
  primary key (user_id, device_id, day, domain));
create table if not exists gate_events (
  id uuid primary key, user_id int references users on delete cascade, domain text not null,
  action text not null, reason text, created_at timestamptz not null);
alter table users add column if not exists role text not null default 'user';
