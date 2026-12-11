-- Run send-emails every 10 minutes. The shared secret lives in a private table only the server can read.
create extension if not exists pg_cron;
create extension if not exists pg_net;
create schema if not exists private;
create table if not exists private.settings (key text primary key, value text not null);
insert into private.settings (key, value) values ('cron_secret', encode(gen_random_bytes(24), 'hex')) on conflict (key) do nothing;
revoke all on schema private from public, anon, authenticated;

create or replace function public.check_cron_secret(p text) returns boolean
language sql security definer set search_path = private stable as $$
  select exists (select 1 from private.settings where key = 'cron_secret' and value = p)
$$;
revoke all on function public.check_cron_secret(text) from public, anon, authenticated;
grant execute on function public.check_cron_secret(text) to service_role;

select cron.schedule('happy-roost-emails', '*/10 * * * *', $$
  select net.http_post(
    url := 'https://kpmcqmajswpkglgfjjyt.supabase.co/functions/v1/send-emails',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(select value from private.settings where key = 'cron_secret')),
    body := '{}'::jsonb)
$$);
