-- Emails to parents: sign-up received, accepted/declined, settled in (3 days), news reminder (14 days),
-- and a heads-up when a child writes a letter. Sent by the send-emails edge function every 10 minutes.
alter table public.roosters add column if not exists lang text not null default 'en' check (lang in ('en','no'));
alter table public.letters  add column if not exists notified boolean not null default false;

create table if not exists public.email_log (
  id         bigint generated always as identity primary key,
  rooster_id uuid references public.roosters(id) on delete cascade,
  letter_id  uuid references public.letters(id) on delete cascade,
  kind       text not null,
  sent_at    timestamptz not null default now(),
  unique (rooster_id, kind)
);
create index if not exists email_log_letter on public.email_log(letter_id);
alter table public.email_log enable row level security; -- no policies: only the server can use it
