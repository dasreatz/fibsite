begin;
create table if not exists public.fib_recruitment_settings (
 id integer primary key check (id=1),
 accepting boolean not null,
 updated_at timestamptz not null default now()
);
alter table public.fib_recruitment_settings enable row level security;
revoke all on public.fib_recruitment_settings from anon, authenticated;
grant select, insert, update on public.fib_recruitment_settings to service_role;
create schema if not exists fib_internal;
revoke all on schema fib_internal from public, anon, authenticated;
grant usage on schema fib_internal to service_role;
create or replace function fib_internal.application_cooldown() returns trigger language plpgsql security invoker set search_path=pg_catalog,public as $$
declare k text; sid text := coalesce(nullif(ltrim(new.questionnaire->>'gameId','0'),''),'0');
begin
  -- Serialize simultaneous submissions for either identifier, in consistent order.
  for k in select v from unnest(array['email:'||lower(trim(new.email)),'static:'||sid]) as t(v) order by v loop
    perform pg_advisory_xact_lock(hashtextextended(k,0));
  end loop;
  if exists(select 1 from public.fib_applications a where a.created_at > now()-interval '5 days' and (lower(trim(a.email))=lower(trim(new.email)) or coalesce(nullif(ltrim(a.questionnaire->>'gameId','0'),''),'0')=sid)) then
    raise exception 'Application cooldown' using errcode='23505';
  end if;
  return new;
end; $$;
revoke all on function fib_internal.application_cooldown() from public, anon, authenticated;
drop trigger if exists fib_application_cooldown on public.fib_applications;
create trigger fib_application_cooldown before insert on public.fib_applications for each row execute function fib_internal.application_cooldown();
commit;
