create table if not exists public.fib_notification_links (
 user_id uuid primary key references public.fib_members(user_id) on delete cascade,
 chat_id text unique,
 link_hash text unique,
 link_expires_at timestamptz
);
create table if not exists public.fib_meeting_notices (
 id text primary key,
 actor uuid not null references public.fib_members(user_id),
 created_at timestamptz not null default now(),
 delivered integer not null default 0,
 failed integer not null default 0
);
alter table public.fib_notification_links enable row level security;
alter table public.fib_meeting_notices enable row level security;
revoke all on public.fib_notification_links,public.fib_meeting_notices from anon,authenticated;
grant select,insert,update,delete on public.fib_notification_links,public.fib_meeting_notices to service_role;
