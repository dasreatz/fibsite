-- Apply after 001_portal.sql. Existing records remain intact.
begin;
alter table public.fib_applications add column if not exists questionnaire jsonb not null default '{}'::jsonb;
commit;
