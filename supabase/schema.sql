-- ============================================================================
-- DOOM (Liquid Aura v4.0) — Supabase Database Schema (Safe Idempotent Upgrade)
-- Paste into Supabase Dashboard -> SQL Editor -> Run (safe on existing DBs)
-- ============================================================================

create extension if not exists "pgcrypto";

create table if not exists public.nodes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  slug text not null,
  description text default '',
  system_prompt text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  node_id uuid references public.nodes(id) on delete set null,
  title text not null default 'New Chat',
  starred boolean not null default false,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- Allow general chats without requiring a project node
alter table public.threads alter column node_id drop not null;
alter table public.threads add column if not exists starred boolean not null default false;

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  thread_id uuid not null references public.threads(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  reasoning text,
  engine text,
  model text,
  image_url text,
  video_url text,
  forge_artifact jsonb,
  sources jsonb,
  search_verified boolean default false,
  tools_used jsonb,
  attachments jsonb,
  created_at timestamptz not null default now()
);

alter table public.messages add column if not exists video_url text;
alter table public.messages add column if not exists sources jsonb;
alter table public.messages add column if not exists search_verified boolean default false;
alter table public.messages add column if not exists tools_used jsonb;
alter table public.messages add column if not exists attachments jsonb;

create table if not exists public.node_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  node_id uuid not null references public.nodes(id) on delete cascade,
  name text not null,
  content text not null,
  size_bytes integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  content text not null,
  category text not null default 'general',
  created_at timestamptz not null default now()
);

alter table public.nodes enable row level security;
alter table public.threads enable row level security;
alter table public.messages enable row level security;
alter table public.node_files enable row level security;
alter table public.memories enable row level security;

drop policy if exists "Own nodes" on public.nodes;
create policy "Own nodes" on public.nodes for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Own threads" on public.threads;
create policy "Own threads" on public.threads for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Own messages" on public.messages;
create policy "Own messages" on public.messages for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Own node files" on public.node_files;
create policy "Own node files" on public.node_files for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Own memories" on public.memories;
create policy "Own memories" on public.memories for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create index if not exists idx_threads_updated on public.threads(user_id, updated_at desc);
create index if not exists idx_messages_thread on public.messages(thread_id, created_at asc);
create index if not exists idx_node_files_node on public.node_files(node_id);
