-- Fénix: Metas al estilo Brian Tracy.
-- Cómo aplicarlo: Supabase → SQL Editor → pegar este archivo → Run.
-- Se puede correr más de una vez sin romper nada. NO borra ninguna columna ni fila:
-- goal_type, horizon y commitment quedan en la tabla (la app ya no los usa).

-- 1) "¿Por qué la quiero?" (reemplaza a Compromiso). Copia el compromiso existente.
alter table public.goals add column if not exists why text;
update public.goals
   set why = commitment
 where why is null and commitment is not null and btrim(commitment) <> '';

-- 2) Meta foco: una sola por usuario.
alter table public.goals add column if not exists is_focus boolean not null default false;
create unique index if not exists goals_one_focus_per_user
  on public.goals (user_id) where is_focus;

-- 3) Pasos (antes "hitos"): interruptor "En espera".
alter table public.milestones add column if not exists on_hold boolean not null default false;

-- 4) Mi propósito: los 5 pilares, editables en Ajustes.
create table if not exists public.user_prefs (
  user_id     uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  pillars     jsonb not null default '[
    "Ser un buen profesional y feliz.",
    "Una hermosa familia y tiempo para disfrutarla.",
    "Ayudar a mi familia en Cuba.",
    "Emprendimiento + trabajo → libertad financiera.",
    "Vivir en paz."
  ]'::jsonb,
  updated_at  timestamptz not null default now()
);

grant select, insert, update, delete on public.user_prefs to authenticated;
alter table public.user_prefs enable row level security;
drop policy if exists "own rows" on public.user_prefs;
create policy "own rows" on public.user_prefs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
