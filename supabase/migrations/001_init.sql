-- Happy Roost: initial schema
-- Parents sign in with email (Supabase Auth). Each parent only ever sees their own data.
-- Children reach their rooster page through a private link token, never a login.

create extension if not exists pgcrypto;

create table public.roosters (
  id          uuid primary key default gen_random_uuid(),
  owner       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  ref         text not null,
  parent_name text not null,
  country     text not null check (country in ('NO','CA','US','IT','ES')),
  rooster     text not null check (char_length(rooster) between 1 and 60),
  breed       text,
  age         text,
  look        text,
  temper      text,
  reason      text,
  notes       text check (char_length(notes) <= 1000),
  photo       text check (char_length(photo) <= 200000),
  status      text not null default 'received' check (status in ('received','review','approved','declined')),
  submitted   date not null default current_date,
  decided     date,
  arrival     date,
  home        text,
  created_at  timestamptz not null default now()
);

create table public.kids (
  id         uuid primary key default gen_random_uuid(),
  rooster_id uuid not null references public.roosters(id) on delete cascade,
  owner      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 40),
  token      text not null unique default encode(gen_random_bytes(16),'hex'),
  created_at timestamptz not null default now()
);

create table public.updates (
  id         uuid primary key default gen_random_uuid(),
  rooster_id uuid not null references public.roosters(id) on delete cascade,
  owner      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  text       text not null check (char_length(text) <= 2000),
  created_at timestamptz not null default now()
);

create table public.letters (
  id         uuid primary key default gen_random_uuid(),
  rooster_id uuid not null references public.roosters(id) on delete cascade,
  owner      uuid not null references auth.users(id) on delete cascade,
  kid_id     uuid references public.kids(id) on delete set null,
  from_name  text not null check (char_length(from_name) between 1 and 40),
  msg        text not null check (char_length(msg) between 1 and 3000),
  reply      text check (char_length(reply) <= 4000),
  reply_at   timestamptz,
  created_at timestamptz not null default now()
);

-- Anonymous, privacy-friendly usage analytics (no personal data).
create table public.events (
  id         bigint generated always as identity primary key,
  name       text not null check (char_length(name) <= 40),
  path       text check (char_length(path) <= 80),
  lang       text check (char_length(lang) <= 5),
  session    text check (char_length(session) <= 40),
  created_at timestamptz not null default now()
);

create index on public.roosters(owner);
create index on public.kids(rooster_id);
create index on public.updates(rooster_id);
create index on public.letters(rooster_id);
create index on public.letters(owner);
create index on public.events(created_at);

alter table public.roosters enable row level security;
alter table public.kids     enable row level security;
alter table public.updates  enable row level security;
alter table public.letters  enable row level security;
alter table public.events   enable row level security;

-- Parents: full access to their own rows only
create policy "own roosters" on public.roosters for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy "own kids" on public.kids for all to authenticated
  using (owner = (select auth.uid()))
  with check (owner = (select auth.uid()) and exists (select 1 from public.roosters r where r.id = rooster_id and r.owner = (select auth.uid())));
create policy "own updates" on public.updates for all to authenticated
  using (owner = (select auth.uid()))
  with check (owner = (select auth.uid()) and exists (select 1 from public.roosters r where r.id = rooster_id and r.owner = (select auth.uid())));
create policy "own letters" on public.letters for all to authenticated
  using (owner = (select auth.uid()))
  with check (owner = (select auth.uid()) and exists (select 1 from public.roosters r where r.id = rooster_id and r.owner = (select auth.uid())));

-- Analytics: anyone may add an event, nobody can read them through the API
create policy "log events" on public.events for insert to anon, authenticated with check (true);

-- Children's rooster page, reached by private link token
create or replace function public.kid_page(p_token text)
returns json language sql security definer set search_path = public stable as $$
  select json_build_object(
    'kid', json_build_object('id', k.id, 'name', k.name),
    'rooster', json_build_object('id', r.id, 'rooster', r.rooster, 'breed', r.breed, 'age', r.age, 'look', r.look,
       'temper', r.temper, 'country', r.country, 'photo', r.photo, 'status', r.status, 'arrival', r.arrival, 'home', r.home),
    'updates', coalesce((select json_agg(json_build_object('text', u.text, 'date', u.created_at::date) order by u.created_at)
                         from public.updates u where u.rooster_id = r.id), '[]'::json),
    'letters', coalesce((select json_agg(json_build_object('from', l.from_name, 'msg', l.msg, 'date', l.created_at::date,
                           'reply', l.reply, 'reply_at', l.reply_at::date) order by l.created_at)
                         from public.letters l where l.rooster_id = r.id), '[]'::json))
  from public.kids k join public.roosters r on r.id = k.rooster_id
  where k.token = p_token and r.status = 'approved'
$$;

create or replace function public.kid_send_letter(p_token text, p_from text, p_msg text)
returns boolean language plpgsql security definer set search_path = public as $$
declare k record;
begin
  select kids.id, kids.rooster_id, kids.owner into k
    from public.kids join public.roosters r on r.id = kids.rooster_id
    where kids.token = p_token and r.status = 'approved';
  if not found then return false; end if;
  if (select count(*) from public.letters where kid_id = k.id and created_at > now() - interval '1 hour') >= 10 then
    return false; -- simple flood protection
  end if;
  insert into public.letters (rooster_id, owner, kid_id, from_name, msg)
    values (k.rooster_id, k.owner, k.id, left(trim(p_from), 40), left(trim(p_msg), 3000));
  return true;
end $$;

revoke all on function public.kid_page(text) from public;
revoke all on function public.kid_send_letter(text, text, text) from public;
grant execute on function public.kid_page(text) to anon, authenticated;
grant execute on function public.kid_send_letter(text, text, text) to anon, authenticated;
