-- ============================================================================
-- DOOM v7 COBALT — PRODUCTION SCHEMA (Idempotent & Strict Row-Level Security)
-- Safe to run on both fresh databases and existing d-core databases.
-- Adds per-chat `canvas_nodes` so every conversation keeps its own Spatial Board.
-- ============================================================================

create extension if not exists pgcrypto;

create table if not exists public.nodes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text default '',
  system_prompt text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.node_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  node_id uuid not null references public.nodes(id) on delete cascade,
  name text not null,
  content text not null default '',
  size_bytes integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  node_id uuid references public.nodes(id) on delete set null,
  title text not null default 'New Chat',
  starred boolean not null default false,
  canvas_nodes jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  thread_id uuid not null references public.threads(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null default '',
  reasoning text,
  engine text,
  model text,
  image_url text,
  video_url text,
  sources jsonb default '[]'::jsonb,
  search_verified boolean default false,
  attachments jsonb default '[]'::jsonb,
  forge_artifact jsonb,
  created_at timestamptz not null default now()
);

-- Safe idempotent upgrades for existing databases
alter table public.threads add column if not exists starred boolean not null default false;
alter table public.threads add column if not exists canvas_nodes jsonb not null default '[]'::jsonb;
alter table public.messages add column if not exists reasoning text;
alter table public.messages add column if not exists engine text;
alter table public.messages add column if not exists model text;
alter table public.messages add column if not exists image_url text;
alter table public.messages add column if not exists video_url text;
alter table public.messages add column if not exists sources jsonb default '[]'::jsonb;
alter table public.messages add column if not exists search_verified boolean default false;
alter table public.messages add column if not exists attachments jsonb default '[]'::jsonb;
alter table public.messages add column if not exists forge_artifact jsonb;

create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  content text not null,
  category text not null default 'personal',
  created_at timestamptz not null default now()
);

create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  replica_voice text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  message_id text,
  reason text not null,
  details text default '',
  created_at timestamptz not null default now()
);

-- The orbit on Home: reminders, and chats that were given a time.
create table if not exists public.orbit_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  thread_id uuid references public.threads(id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  due timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_nodes_user on public.nodes(user_id, created_at desc);
create index if not exists idx_node_files_node on public.node_files(node_id, created_at desc);
create index if not exists idx_threads_user_updated on public.threads(user_id, updated_at desc);
create index if not exists idx_messages_thread_created on public.messages(thread_id, created_at asc);
create index if not exists idx_memories_user on public.memories(user_id, created_at desc);
-- When the alert went out. Moving a reminder clears it, so it rings again.
alter table public.orbit_items add column if not exists rang_at timestamptz;

-- How it repeats, and its coming times worked out by the app (see src/lib/repeat.ts).
alter table public.orbit_items add column if not exists repeat text
  check (repeat is null or (char_length(repeat) <= 60 and repeat ~ '^(day|week:[0-6](,[0-6])*|month:[0-9]{1,2}|year:[0-9]{1,2}-[0-9]{1,2})@[0-9]{2}:[0-9]{2}(/[0-9]{4}-[0-9]{2}-[0-9]{2})?$'));
alter table public.orbit_items add column if not exists later timestamptz[] not null default '{}' check (cardinality(later) <= 100);

-- Android apps that may read their owner's reminders, and nothing else. Only a fingerprint of the phone's key is kept.
create table if not exists public.phone_links (
  fingerprint text primary key check (fingerprint ~ '^[0-9a-f]{64}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  seen_at timestamptz not null default now()
);

-- Exams being prepared for: topics, and how well each one is known.
create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  day date not null,
  topics jsonb not null default '[]' check (jsonb_typeof(topics) = 'array' and pg_column_size(topics) < 200000),
  items uuid[] not null default '{}' check (cardinality(items) <= 4),
  updated_at timestamptz not null default now()
);

-- Plans. Nobody can write these tables from the app: a plan is only ever set by the server.
create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null check (plan in ('lite', 'plus', 'pro')),
  until timestamptz not null,
  updated_at timestamptz not null default now()
);

-- What each plan costs and may use. This is the only place these numbers are kept.
-- month and day are AI spending for one person, in millionths of a dollar. month covers any 30 days.
-- everyone_day is the most a whole plan may spend in a day, so free accounts made by the hundred can't run up a bill.
-- Keep month below half of what is left of the price after GST and the payment fee.
create table if not exists public.plans (
  plan text primary key check (plan in ('free', 'lite', 'plus', 'pro')),
  price integer not null check (price >= 0),
  month bigint not null check (month > 0),
  day bigint not null check (day > 0),
  everyone_day bigint,
  models text[] not null
);
insert into public.plans values
  ('free', 0, 60000, 12000, 200000, '{spark,beam}'),
  ('lite', 199, 800000, 140000, null, '{spark,beam,lumen,image}'),
  ('plus', 1499, 6500000, 1200000, null, '{spark,beam,lumen,prism,halo,zenith,image,job}'),
  ('pro', 3999, 16000000, 3000000, null, '{spark,beam,lumen,prism,halo,zenith,image,job}')
on conflict (plan) do update set price = excluded.price, month = excluded.month, day = excluded.day, everyone_day = excluded.everyone_day, models = excluded.models;

create table if not exists public.ai_use (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  plan text not null,
  spent bigint not null default 0 check (spent >= 0),
  primary key (user_id, day, plan)
);
create index if not exists ai_use_day on public.ai_use (day, plan);

-- Bigger jobs on files and code. The work itself runs at Anthropic; this says whose it is and what was set aside.
-- hold is in millionths of a dollar, base is what earlier rounds cost in cents, open means not settled yet.
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id text not null unique check (char_length(session_id) <= 100),
  title text not null check (char_length(title) <= 80),
  model text not null check (model in ('lumen', 'halo')),
  message text check (char_length(message) <= 100),
  hold bigint not null check (hold > 0),
  on_day text not null,
  base numeric not null default 0,
  open boolean not null default true,
  files text[] not null default '{}' check (cardinality(files) <= 10),
  created_at timestamptz not null default now()
);
create index if not exists jobs_user on public.jobs (user_id, created_at desc);
-- Until when the site keeps looking whether the job is finished, to alert its owner. Empty once someone knows.
alter table public.jobs add column if not exists check_until timestamptz default now() + interval '6 hours';
alter table public.jobs add column if not exists checked_at timestamptz not null default now();
alter table public.jobs drop constraint if exists jobs_files_check;
alter table public.jobs add constraint jobs_files_check check (cardinality(files) <= 20);

-- Files sent ahead of a job, in pieces. They belong to one person and are gone after a day if no job used them.
create table if not exists public.job_uploads (
  file_id text primary key check (char_length(file_id) <= 100),
  user_id uuid not null references auth.users(id) on delete cascade,
  size integer not null check (size between 0 and 4000000),
  created_at timestamptz not null default now()
);
create index if not exists job_uploads_user on public.job_uploads (user_id);

-- Devices that want alerts while Leander is closed. Each one brings its own signing key.
create table if not exists public.push_devices (
  endpoint text primary key check (endpoint like 'https://%' and char_length(endpoint) <= 1000),
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null check (char_length(p256dh) <= 120),
  auth text not null check (char_length(auth) <= 40),
  public_key text not null check (char_length(public_key) <= 120),
  private_key text not null check (char_length(private_key) <= 60),
  seen_at timestamptz not null default now()
);

create index if not exists idx_push_devices_user on public.push_devices(user_id, seen_at desc);
create index if not exists idx_orbit_items_due on public.orbit_items(due) where rang_at is null;
create index if not exists idx_orbit_items_later on public.orbit_items((later[1])) where cardinality(later) > 0;
create index if not exists idx_phone_links_user on public.phone_links(user_id);
create index if not exists idx_exams_user on public.exams(user_id);
create index if not exists idx_orbit_items_user on public.orbit_items(user_id, created_at);

alter table public.nodes enable row level security;
alter table public.node_files enable row level security;
alter table public.threads enable row level security;
alter table public.messages enable row level security;
alter table public.memories enable row level security;
alter table public.user_profiles enable row level security;
alter table public.content_reports enable row level security;
alter table public.orbit_items enable row level security;
alter table public.push_devices enable row level security;
alter table public.phone_links enable row level security;
alter table public.exams enable row level security;

alter table public.subscriptions enable row level security;
alter table public.plans enable row level security;
alter table public.ai_use enable row level security;
alter table public.jobs enable row level security;
alter table public.job_uploads enable row level security;
revoke all on public.subscriptions, public.plans, public.ai_use, public.jobs, public.job_uploads from public, anon, authenticated;

drop policy if exists "phone_links_owner_all" on public.phone_links;
create policy "phone_links_owner_all" on public.phone_links
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "exams_owner_all" on public.exams;
create policy "exams_owner_all" on public.exams
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "push_devices_owner_all" on public.push_devices;
create policy "push_devices_owner_all" on public.push_devices
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "nodes_owner_all" on public.nodes;
create policy "nodes_owner_all" on public.nodes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "node_files_owner_all" on public.node_files;
create policy "node_files_owner_all" on public.node_files
  for all using (auth.uid() = user_id) with check (
    auth.uid() = user_id and exists (select 1 from public.nodes n where n.id = node_id and n.user_id = auth.uid())
  );

drop policy if exists "threads_owner_all" on public.threads;
create policy "threads_owner_all" on public.threads
  for all using (auth.uid() = user_id) with check (
    auth.uid() = user_id and (node_id is null or exists (select 1 from public.nodes n where n.id = node_id and n.user_id = auth.uid()))
  );

drop policy if exists "messages_owner_all" on public.messages;
create policy "messages_owner_all" on public.messages
  for all using (auth.uid() = user_id) with check (
    auth.uid() = user_id and exists (select 1 from public.threads t where t.id = thread_id and t.user_id = auth.uid())
  );

drop policy if exists "memories_owner_all" on public.memories;
create policy "memories_owner_all" on public.memories
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "user_profiles_owner_all" on public.user_profiles;
create policy "user_profiles_owner_all" on public.user_profiles
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "orbit_items_owner_all" on public.orbit_items;
create policy "orbit_items_owner_all" on public.orbit_items
  for all using (auth.uid() = user_id) with check (
    auth.uid() = user_id and (thread_id is null or exists (select 1 from public.threads t where t.id = thread_id and t.user_id = auth.uid()))
  );

drop policy if exists "content_reports_insert_own" on public.content_reports;
create policy "content_reports_insert_own" on public.content_reports
  for insert with check (auth.uid() = user_id);

drop policy if exists "content_reports_read_own" on public.content_reports;
create policy "content_reports_read_own" on public.content_reports
  for select using (auth.uid() = user_id);

-- Account deletion: a signed-in user can delete only their own login.
-- Every table above references auth.users with "on delete cascade", so their rows go with it.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- Reminder alerts while Leander is closed ------------------------------------

create or replace function public.reset_rang_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.due is distinct from old.due then new.rang_at := null; end if;
  return new;
end $$;
drop trigger if exists orbit_items_reset_rang_at on public.orbit_items;
create trigger orbit_items_reset_rang_at before update on public.orbit_items
  for each row execute function public.reset_rang_at();

-- Runs every minute. Calls the site only when something is due. Each reminder is claimed first, so it rings once.
create or replace function public.ring_due_reminders() returns void
language plpgsql security definer set search_path = '' as $$
declare alerts jsonb;
begin
  delete from public.push_devices where seen_at < now() - interval '60 days';
  delete from public.phone_links where seen_at < now() - interval '90 days';
  with picked as (
    select i.id,
      (i.rang_at is null and i.due <= now() and i.due > now() - interval '1 hour')
        or exists (select 1 from unnest(i.later) t where t <= now() and t > now() - interval '1 hour') as fresh
    from public.orbit_items i
    where (i.rang_at is null and i.due <= now() and i.due > now() - interval '1 hour')
      or (cardinality(i.later) > 0 and i.later[1] <= now())
    order by i.due limit 100 for update skip locked
  ), claimed as (
    update public.orbit_items o
    set rang_at = now(), later = array(select t from unnest(o.later) t where t > now() order by t)
    from picked p where o.id = p.id
    returning o.id, o.user_id, o.title, p.fresh
  )
  select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'endpoint', d.endpoint, 'p256dh', d.p256dh,
    'auth', d.auth, 'public_key', d.public_key, 'private_key', d.private_key))
  into alerts
  from claimed c
  cross join lateral (select * from public.push_devices p where p.user_id = c.user_id order by p.seen_at desc limit 5) d
  where c.fresh;
  if alerts is not null then
    perform net.http_post(url := 'https://doom-core.vercel.app/api/ring', body := jsonb_build_object('alerts', alerts), timeout_milliseconds := 30000);
  end if;
  -- The site looks in on running jobs and clears out files no job used.
  if exists (select 1 from public.jobs where open and check_until > now())
    or exists (select 1 from public.job_uploads where created_at < now() - interval '1 day') then
    perform net.http_post(url := 'https://doom-core.vercel.app/api/job/done', body := '{}'::jsonb, timeout_milliseconds := 55000);
  end if;
end $$;
revoke all on function public.ring_due_reminders() from public, anon, authenticated;

-- Called by the Android app in the background. The phone's key only ever gives back its owner's reminders.
-- Null means the key is no longer accepted, and the phone then forgets everything.
create or replace function public.phone_reminders(phone_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare owner uuid;
begin
  if phone_key is null or char_length(phone_key) <> 64 then return null; end if;
  update public.phone_links set seen_at = now()
  where fingerprint = encode(sha256(convert_to(phone_key, 'UTF8')), 'hex')
  returning user_id into owner;
  if owner is null then return null; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'times', (
      select jsonb_agg(floor(extract(epoch from t) * 1000)::bigint order by t) from unnest(array[i.due] || i.later) t
    )))
    from (select * from public.orbit_items where user_id = owner and due is not null order by due limit 60) i
  ), '[]'::jsonb);
end $$;
revoke all on function public.phone_reminders(text) from public;
grant execute on function public.phone_reminders(text) to anon, authenticated;

-- Plans: every count and check happens here. Only the server may call these.
create or replace function public.plan_of(who uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select plan from public.subscriptions where user_id = who and until > now()), 'free')
$$;

-- The day changes at midnight in India.
create or replace function public.plan_day() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Kolkata')::date $$;

-- Sets money aside for one answer, or says why not.
create or replace function public.spend_ai(who uuid, which text, cost bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.plans; today date := public.plan_day(); d bigint; m bigint;
begin
  if cost is null or cost <= 0 then return null; end if;
  -- One at a time for each person, so many requests at once can't all see the same room.
  perform pg_advisory_xact_lock(hashtextextended(who::text, 0));
  select * into p from public.plans where plan = public.plan_of(who);
  if not which = any (p.models) then
    return jsonb_build_object('ok', false, 'why', 'plan', 'needs', (select plan from public.plans where which = any (models) order by price limit 1));
  end if;
  select coalesce(sum(spent) filter (where day = today), 0), coalesce(sum(spent), 0) into d, m
    from public.ai_use where user_id = who and plan = p.plan and day > today - 30;
  if m + cost > p.month then return jsonb_build_object('ok', false, 'why', 'month'); end if;
  if d + cost > p.day then return jsonb_build_object('ok', false, 'why', 'today'); end if;
  if p.everyone_day is not null and (select coalesce(sum(spent), 0) from public.ai_use where day = today and plan = p.plan) + cost > p.everyone_day then
    return jsonb_build_object('ok', false, 'why', 'busy');
  end if;
  insert into public.ai_use as u values (who, today, p.plan, cost)
  on conflict (user_id, day, plan) do update set spent = u.spent + cost;
  delete from public.ai_use where user_id = who and day < today - 60;
  return jsonb_build_object('ok', true, 'day', today || ' ' || p.plan);
end $$;

-- Swaps what was set aside for the real cost. on_day is what spend_ai returned.
create or replace function public.settle_ai(who uuid, on_day text, change bigint) returns void
language sql security definer set search_path = '' as $$
  update public.ai_use set spent = greatest(0, spent + change)
  where user_id = who and day = split_part(on_day, ' ', 1)::date and plan = split_part(on_day, ' ', 2)
$$;

-- Gives back the unused part of a job, once.
create or replace function public.close_job(job uuid, cost bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare j public.jobs;
begin
  update public.jobs set open = false where id = job and open returning * into j;
  if found then perform public.settle_ai(j.user_id, j.on_day, greatest(0, cost) - j.hold); end if;
end $$;

-- The next round of the same job.
create or replace function public.reopen_job(job uuid, held bigint, day text, msg text, so_far numeric) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.jobs set open = true, hold = held, on_day = day, message = nullif(msg, ''), base = so_far,
    check_until = now() + interval '6 hours', checked_at = now() where id = job and not open;
  return found;
end $$;
revoke all on function public.close_job(uuid, bigint), public.reopen_job(uuid, bigint, text, text, numeric) from public, anon, authenticated;
grant execute on function public.close_job(uuid, bigint), public.reopen_job(uuid, bigint, text, text, numeric) to service_role;
grant select, insert, update, delete on public.jobs, public.job_uploads to service_role;
grant select on public.push_devices to service_role;

-- Jobs to look in on now. Each is handed out at most every 25 seconds, however often the site is asked.
create or replace function public.jobs_to_check() returns setof public.jobs
language sql security definer set search_path = '' as $$
  update public.jobs set checked_at = now() where id in (
    select id from public.jobs where open and check_until > now() and checked_at < now() - interval '25 seconds'
    order by checked_at limit 20 for update skip locked
  ) returning *
$$;
revoke all on function public.jobs_to_check() from public, anon, authenticated;
grant execute on function public.jobs_to_check() to service_role;

create or replace function public.plan_state(who uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'plan', p.plan,
    'until', (select until from public.subscriptions where user_id = who and until > now()),
    'today', least(100, round(100.0 * coalesce(sum(u.spent) filter (where u.day = public.plan_day()), 0) / p.day)),
    'month', least(100, round(100.0 * coalesce(sum(u.spent), 0) / p.month)),
    'plans', (select jsonb_agg(jsonb_build_object('plan', a.plan, 'price', a.price, 'times', a.month / (select month from public.plans where plan = 'free'), 'models', a.models) order by a.price) from public.plans a))
  from public.plans p
  left join public.ai_use u on u.user_id = who and u.plan = p.plan and u.day > public.plan_day() - 30
  where p.plan = public.plan_of(who)
  group by p.plan
$$;
revoke all on function public.plan_of(uuid), public.spend_ai(uuid, text, bigint), public.settle_ai(uuid, text, bigint), public.plan_state(uuid) from public, anon, authenticated;
grant execute on function public.spend_ai(uuid, text, bigint), public.settle_ai(uuid, text, bigint), public.plan_state(uuid) to service_role;
grant select, insert, update, delete on public.subscriptions to service_role;

-- Limits that hold on every server at once ------------------------------------

-- How often each person asked for something. One row for each kind, so it can't grow.
create table if not exists public.api_turns (
  user_id uuid not null references auth.users(id) on delete cascade,
  tag text not null,
  day date not null,
  today bigint not null default 0,
  minute timestamptz not null,
  recent integer not null default 0,
  primary key (user_id, tag)
);
create table if not exists public.api_days (day date primary key, turns bigint not null default 0);
alter table public.api_turns enable row level security;
alter table public.api_days enable row level security;
revoke all on public.api_turns, public.api_days from public, anon, authenticated;

-- People who run Leander, and accounts they have blocked. Nobody can add themselves: an owner is added by hand in the
-- SQL editor, with: insert into public.owners select id from auth.users where email = 'the owner''s email';
create table if not exists public.owners (user_id uuid primary key references auth.users(id) on delete cascade);
create table if not exists public.blocked (user_id uuid primary key references auth.users(id) on delete cascade, since timestamptz not null default now());
alter table public.owners enable row level security;
alter table public.blocked enable row level security;
revoke all on public.owners, public.blocked from public, anon, authenticated;

-- Counts one request by the signed-in person and says where they stand. Calling it directly only uses up your own limit:
-- after 1,000 in a day a person no longer adds to the count for everyone.
create or replace function public.take_turn(kind text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare who uuid := auth.uid(); t public.api_turns; a public.api_turns; now_day date := (now() at time zone 'utc')::date; everyone bigint;
begin
  if who is null or not kind = any (array['chat','title','learn','search','verify','quiz','image','video','audio','tts','stt','live-token','pilot','forge-heal','report','job-post','job-put','job-delete']) then return null; end if;
  if exists (select 1 from public.blocked b where b.user_id = who) then return jsonb_build_object('blocked', true); end if;
  insert into public.api_turns as r values (who, kind, now_day, 1, date_trunc('minute', now()), 1)
  on conflict (user_id, tag) do update set
    today = case when r.day = excluded.day then r.today else 0 end + 1, day = excluded.day,
    recent = case when r.minute = excluded.minute then r.recent else 0 end + 1, minute = excluded.minute
  returning * into t;
  insert into public.api_turns as r values (who, 'all', now_day, 1, date_trunc('minute', now()), 1)
  on conflict (user_id, tag) do update set today = case when r.day = excluded.day then r.today else 0 end + 1, day = excluded.day
  returning * into a;
  if a.today <= 1000 then
    insert into public.api_days as d values (now_day, 1) on conflict (day) do update set turns = d.turns + 1 returning turns into everyone;
    if everyone = 1 then delete from public.api_days where day < now_day - 30; end if;
  else
    select turns into everyone from public.api_days where day = now_day;
  end if;
  return jsonb_build_object('minute', t.recent, 'kind', t.today, 'day', a.today, 'everyone', coalesce(everyone, 0));
end $$;
revoke all on function public.take_turn(text) from public, anon;
grant execute on function public.take_turn(text) to authenticated;

-- The owner's page. Every function checks for itself that an owner is asking.
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.owners where user_id = auth.uid())
$$;
revoke all on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated;

-- How many people, how much use and what it costs. Emails and counts only: never what anyone wrote.
create or replace function public.owner_report(find text default '') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare this_day date := (now() at time zone 'utc')::date; month_from date := public.plan_day() - 29; looked text := lower(left(coalesce(find, ''), 100));
begin
  if not public.is_owner() then raise insufficient_privilege using message = 'Only the owner can see this.'; end if;
  return jsonb_build_object(
    'people', (select count(*) from auth.users),
    'joined_today', (select count(*) from auth.users where created_at > now() - interval '1 day'),
    'active_today', (select count(*) from public.api_turns where tag = 'all' and day = this_day),
    'active_week', (select count(*) from public.api_turns where tag = 'all' and day > this_day - 7),
    'asked_today', (select coalesce(sum(turns), 0) from public.api_days where day = this_day),
    'ai_today', (select coalesce(sum(spent), 0) from public.ai_use where day = public.plan_day()),
    'ai_month', (select coalesce(sum(spent), 0) from public.ai_use where day >= month_from),
    'blocked', (select count(*) from public.blocked),
    'reports', (select count(*) from public.content_reports where created_at > now() - interval '30 days'),
    'plans', (select jsonb_agg(jsonb_build_object('plan', p.plan, 'price', p.price, 'people',
      (select count(*) from public.subscriptions s where s.plan = p.plan and s.until > now())) order by p.price) from public.plans p where p.price > 0),
    'list', coalesce((select jsonb_agg(to_jsonb(l) order by l.asked desc, l.spent desc, l.joined desc) from (
      select u.id, u.email, u.created_at as joined, public.plan_of(u.id) as plan,
        coalesce(t.today, 0) as asked, t.day as last_day, coalesce(a.spent, 0) as spent,
        exists (select 1 from public.blocked b where b.user_id = u.id) as blocked,
        exists (select 1 from public.owners o where o.user_id = u.id) as owner
      from auth.users u
      left join lateral (select case when r.day = this_day then r.today else 0 end as today, r.day from public.api_turns r where r.user_id = u.id and r.tag = 'all') t on true
      left join lateral (select sum(x.spent) as spent from public.ai_use x where x.user_id = u.id and x.day >= month_from) a on true
      where looked = '' or strpos(lower(u.email), looked) > 0
      order by 5 desc, 7 desc, 3 desc limit 50) l), '[]'::jsonb)
  );
end $$;
revoke all on function public.owner_report(text) from public, anon;
grant execute on function public.owner_report(text) to authenticated;

-- A blocked person gets no more answers. They can still open, export and delete what is theirs.
create or replace function public.owner_block(who uuid, block boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then raise insufficient_privilege using message = 'Only the owner can do this.'; end if;
  if exists (select 1 from public.owners where user_id = who) then raise exception 'An owner can''t be blocked.'; end if;
  if block then insert into public.blocked (user_id) values (who) on conflict do nothing;
  else delete from public.blocked where user_id = who; end if;
end $$;
revoke all on function public.owner_block(uuid, boolean) from public, anon;
grant execute on function public.owner_block(uuid, boolean) to authenticated;

-- Nobody can use this database as free storage: a cap on rows for each person, on the size of a row, and on what is added in a day.
create index if not exists idx_messages_user on public.messages(user_id);
create or replace function public.hold_room() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n bigint; size bigint := octet_length(new::text); added bigint; now_day date := (now() at time zone 'utc')::date;
begin
  if auth.uid() is null then return new; end if;
  if size > 16000000 then raise exception 'This is too big to save.'; end if;
  if tg_op = 'UPDATE' then return new; end if;
  execute format('select count(*) from (select 1 from public.%I where user_id = $1 limit $2) x', tg_table_name) into n using new.user_id, tg_argv[0]::bigint;
  if n >= tg_argv[0]::bigint then raise exception 'You have reached the most you can save here. Delete something first.'; end if;
  insert into public.api_turns as r values (new.user_id, 'saved', now_day, size, now(), 0)
  on conflict (user_id, tag) do update set today = case when r.day = excluded.day then r.today else 0 end + excluded.today, day = excluded.day
  returning today into added;
  if added > 100000000 then raise exception 'You have saved a lot today. Try again tomorrow.'; end if;
  return new;
end $$;
revoke all on function public.hold_room() from public, anon, authenticated;
do $$ declare t text; most int; begin
  for t, most in values ('threads', 5000), ('messages', 50000), ('memories', 2000), ('nodes', 200), ('node_files', 1000),
    ('orbit_items', 2000), ('exams', 100), ('push_devices', 30), ('phone_links', 30), ('content_reports', 500), ('user_profiles', 2) loop
    execute format('drop trigger if exists hold_room on public.%I', t);
    execute format('create trigger hold_room before insert or update on public.%I for each row execute function public.hold_room(%L)', t, most);
  end loop;
end $$;

-- Lets the app promise closed-app alerts only when the timer is really running.
create or replace function public.reminder_alerts_ready() returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare ok boolean;
begin
  if to_regclass('cron.job') is null or to_regnamespace('net') is null then return false; end if;
  execute 'select exists (select 1 from cron.job where jobname = ''ring-due-reminders'' and active)' into ok;
  return ok;
end $$;
revoke all on function public.reminder_alerts_ready() from public, anon;
grant execute on function public.reminder_alerts_ready() to authenticated;

do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    perform cron.schedule('ring-due-reminders', '* * * * *', 'select public.ring_due_reminders()');
  else
    raise notice 'Timer not available here: reminders ring only while Leander is open.';
  end if;
exception when others then
  raise warning 'Timer not started: %. Reminders ring only while Leander is open.', sqlerrm;
end $$;
