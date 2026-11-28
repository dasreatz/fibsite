begin;
create table if not exists public.fib_publications (
 kind text not null check(kind in ('news','documents','contacts','permissions')),
 id text not null,
 payload jsonb not null check(jsonb_typeof(payload)='object'),
 published boolean not null default false,
 updated_at timestamptz not null default now(),
 primary key(kind,id),
 check(kind <> 'permissions' or not published),
 check(kind <> 'documents' or payload->>'secret' is not distinct from 'Публічно')
);
alter table public.fib_publications enable row level security;
revoke all on public.fib_publications from public,anon,authenticated;
grant select,insert,update,delete on public.fib_publications to service_role;
commit;
