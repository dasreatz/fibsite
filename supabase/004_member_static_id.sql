-- Apply after 001 and 003. Does not delete existing data.
begin;
alter table public.fib_members add column if not exists static_id text;
create unique index if not exists fib_members_static_id_unique on public.fib_members(static_id) where static_id is not null;
-- Backfill only unambiguous numeric identifiers from approved applications.
with ids as (select m.user_id,a.questionnaire->>'gameId' as sid,count(*) over(partition by a.questionnaire->>'gameId') as n from public.fib_members m join public.fib_applications a on a.id=m.application_id where a.questionnaire->>'gameId' ~ '^[0-9]{1,16}$')
update public.fib_members m set static_id=i.sid from ids i where m.user_id=i.user_id and m.static_id is null and i.n=1 and not exists(select 1 from public.fib_members existing where existing.static_id=i.sid);
-- The existing director's game account ID, if not already assigned.
update public.fib_members set static_id='1916' where rank=12 and active and rp_name='Kai Muerte' and static_id is null and not exists(select 1 from public.fib_members where static_id='1916');
commit;
