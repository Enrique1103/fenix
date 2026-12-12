-- Fénix: reflexión de la Revisión semanal (una fila por semana, que empieza el lunes).
-- Cómo aplicarlo: Supabase → SQL Editor → pegar este archivo → Run.
create table if not exists public.weekly_reviews (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  week_start  date not null,
  wins        text not null default '',
  lessons     text not null default '',
  next_focus  text not null default '',
  updated_at  timestamptz not null default now(),
  unique (user_id, week_start)
);
alter table public.weekly_reviews enable row level security;
drop policy if exists "own rows" on public.weekly_reviews;
create policy "own rows" on public.weekly_reviews for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
