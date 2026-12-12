-- Fénix: Ideas (lienzo tipo mapa mental). Cada idea tiene un árbol de nodos;
-- una idea madura se convierte en meta (goal_id).
-- Cómo aplicarlo: Supabase → SQL Editor → pegar este archivo → Run.
create table if not exists public.ideas (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null,
  status      text not null default 'semilla' check (status in ('semilla', 'creciendo', 'lista', 'meta')),
  goal_id     bigint references public.goals (id) on delete set null,
  created_at  timestamptz not null default now()
);
create table if not exists public.idea_nodes (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  idea_id     bigint not null references public.ideas (id) on delete cascade,
  parent_id   bigint references public.idea_nodes (id) on delete cascade,
  text        text not null,
  created_at  timestamptz not null default now()
);
create index if not exists idea_nodes_idea_idx on public.idea_nodes (user_id, idea_id);
alter table public.ideas enable row level security;
alter table public.idea_nodes enable row level security;
drop policy if exists "own rows" on public.ideas;
create policy "own rows" on public.ideas for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "own rows" on public.idea_nodes;
create policy "own rows" on public.idea_nodes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
