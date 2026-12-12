-- Fénix: Hitos dentro de cada meta (organigrama de pasos).
-- Cada hito puede depender de otro hito de la misma meta.
-- Cómo aplicarlo: Supabase → SQL Editor → pegar este archivo → Run.
-- Se puede correr más de una vez sin romper nada.

create table if not exists public.milestones (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id     bigint not null references public.goals (id) on delete cascade,
  title       text not null,
  depends_on  bigint references public.milestones (id) on delete set null,
  done_at     timestamptz,
  created_at  timestamptz not null default now()
);

create index if not exists milestones_goal_idx on public.milestones (user_id, goal_id);

alter table public.milestones enable row level security;
drop policy if exists "own rows" on public.milestones;
create policy "own rows" on public.milestones for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
