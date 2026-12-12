-- Fénix: hábitos clave (Día Fénix) y frecuencia por día de la semana.
-- * habits.is_key: hábito que "no puedo dejar de hacer". Día Fénix = todos los
--   clave hechos (vale la versión 2 min).
-- * habit_schedules: qué días de la semana toca cada hábito, desde una fecha
--   (valid_from). Cambiar la frecuencia no reescribe el pasado. Sin fila = todos
--   los días. weekdays: 0 = domingo … 6 = sábado.
-- Cómo aplicarlo: Supabase → SQL Editor → pegar este archivo → Run.
-- Se puede correr más de una vez sin romper nada.

alter table public.habits add column if not exists is_key boolean not null default false;

create table if not exists public.habit_schedules (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  habit_id    text not null references public.habits (id) on delete cascade,
  weekdays    smallint[] not null,
  valid_from  date not null,
  created_at  timestamptz not null default now(),
  unique (habit_id, valid_from)
);

alter table public.habit_schedules enable row level security;
drop policy if exists "own rows" on public.habit_schedules;
create policy "own rows" on public.habit_schedules for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
