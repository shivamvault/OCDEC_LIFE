-- OCDEC - LIFE Supabase Schema (Multi-user isolated workspaces + Real-time Forest Leaderboard)
-- Run this once in your Supabase Project -> SQL Editor

-- 1. Isolated per-user records table (covers all 13 OCDEC local-first tables)
create table if not exists public.ocdec_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  table_name text not null,
  record_id text not null,
  data jsonb not null,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, table_name, record_id)
);

create index if not exists idx_ocdec_records_user_updated
  on public.ocdec_records (user_id, updated_at desc);

alter table public.ocdec_records enable row level security;

create policy "Users can only access their own OCDEC records"
  on public.ocdec_records
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 2. Public Real-Time Forest Focus Leaderboard
create table if not exists public.focus_leaderboard (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'OCDEC User',
  avatar_url text,
  total_minutes integer not null default 0,
  trees_grown integer not null default 0,
  streak_days integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.focus_leaderboard enable row level security;

create policy "Anyone can view the Forest leaderboard"
  on public.focus_leaderboard
  for select
  using (true);

create policy "Users can insert their own leaderboard row"
  on public.focus_leaderboard
  for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own leaderboard row"
  on public.focus_leaderboard
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Enable Supabase Realtime for live leaderboard updates
alter publication supabase_realtime add table public.focus_leaderboard;

-- Explicit table grants for Supabase API roles
grant usage on schema public to anon, authenticated;
grant select on public.focus_leaderboard to anon, authenticated;
grant insert, update, delete on public.focus_leaderboard to authenticated;
grant select, insert, update, delete on public.ocdec_records to authenticated;
