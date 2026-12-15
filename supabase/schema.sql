-- ============================================================================
-- V.I.R.U.S. (Hybrid Core v3.2) — Supabase Database Schema
-- Safe to run on fresh OR existing V.I.R.U.S. Supabase databases
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. PROJECTS (User-created workspaces with custom instructions & knowledge files)
create table if not exists public.nodes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  slug text not null,
  description text default '',
  system_prompt text not null default '',
  created_at timestamptz not null default now()
);

-- 2. THREADS (General chats have node_id = null; Project chats link to node_id)
create table if not exists public.threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  node_id uuid references public.nodes(id) on delete set null,
  title text not null default 'New chat',
  is_starred boolean not null default false,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.threads alter column node_id drop not null;
alter table public.threads add column if not exists is_starred boolean not null default false;

-- 3. MESSAGES (Chat history + Thinking trace + Artifacts + Images + Vision + Sources)
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  thread_id uuid not null references public.threads(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  reasoning text,
  engine text,
  model text,
  route_reason text,
  image_url text,
  attachments jsonb,
  sources jsonb,
  tools_used jsonb,
  forge_artifact jsonb,
  created_at timestamptz not null default now()
);

alter table public.messages add column if not exists route_reason text;
alter table public.messages add column if not exists attachments jsonb;
alter table public.messages add column if not exists sources jsonb;
alter table public.messages add column if not exists tools_used jsonb;

-- 4. PROJECT FILES (Extracted PDF, text, CSV, and code files per Project)
create table if not exists public.node_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  node_id uuid not null references public.nodes(id) on delete cascade,
  name text not null,
  content text not null,
  size_bytes integer not null default 0,
  created_at timestamptz not null default now()
);

-- 5. MEMORIES (Cross-chat persistent Memory Vault)
create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  content text not null,
  category text not null default 'general',
  created_at timestamptz not null default now()
);

-- Enable Row Level Security (Strictly private to your logged-in account)
alter table public.nodes enable row level security;
alter table public.threads enable row level security;
alter table public.messages enable row level security;
alter table public.node_files enable row level security;
alter table public.memories enable row level security;

-- Policies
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

-- Indexes for fast loading
create index if not exists idx_threads_user on public.threads(user_id, updated_at desc);
create index if not exists idx_threads_node on public.threads(node_id, updated_at desc);
create index if not exists idx_messages_thread on public.messages(thread_id, created_at asc);
create index if not exists idx_node_files_node on public.node_files(node_id);
