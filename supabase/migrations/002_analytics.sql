-- Daily usage summary for the site owner (readable in the Supabase dashboard / SQL editor only).
create or replace view public.daily_stats with (security_invoker = true) as
select created_at::date as day,
       count(*) filter (where name = 'view')        as page_views,
       count(distinct session)                       as visitors,
       count(*) filter (where name = 'signup')       as signups,
       count(*) filter (where name = 'letter_sent')  as letters,
       count(*) filter (where name = 'reply_sent')   as replies
from public.events
group by 1
order by 1 desc;

revoke all on public.daily_stats from anon, authenticated;
