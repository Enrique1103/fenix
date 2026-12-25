-- Fénix: planes y semana. Se puede correr más de una vez. No borra ni cambia datos.
--
-- Un plan no copia los pasos: usa los mismos de la tabla milestones, así Metas y Planes
-- muestran siempre lo mismo.
--   · plan con goal_id           → todos los pasos de esa meta
--   · plan con goal_id y root_id → solo lo que cuelga de ese paso
--   · plan sin goal_id           → los pasos con plan_id = id del plan (no salen en Metas)

create table if not exists public.plans (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null,
  note        text not null default '',
  kind        text not null default 'steps' check (kind in ('steps', 'table')),
  goal_id     bigint references public.goals (id) on delete cascade,
  root_id     bigint references public.milestones (id) on delete cascade,
  item_label  text not null default 'Paso',         -- encabezado de la primera columna de la tabla
  columns     jsonb not null default '[]'::jsonb,   -- [{ "key": "grabada", "label": "Grabada" }]
  status      text not null default 'active' check (status in ('active', 'waiting', 'done')),
  wait_note   text not null default '',             -- qué tiene que pasar para retomarlo
  pace        text not null default '',             -- "un video cada dos semanas"
  start_date  date,
  end_date    date,
  ord         integer not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists plans_user_idx on public.plans (user_id);
create index if not exists plans_goal_idx on public.plans (goal_id);
create index if not exists plans_root_idx on public.plans (root_id);
alter table public.plans enable row level security;
drop policy if exists "own rows" on public.plans;
create policy "own rows" on public.plans for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Ficha de cada paso y casillas de la tabla.
alter table public.milestones
  add column if not exists plan_id    bigint references public.plans (id) on delete cascade,
  add column if not exists section    text,                                  -- grupo dentro de la tabla
  add column if not exists about      text not null default '',              -- qué es
  add column if not exists done_when  text not null default '',              -- está terminado cuando
  add column if not exists material   jsonb not null default '[]'::jsonb,    -- ["Guion_Clase_01.pdf"]
  add column if not exists notes      text not null default '',
  add column if not exists checks     jsonb not null default '{}'::jsonb;    -- { "grabada": true, "audio": "na" }
create index if not exists milestones_plan_idx on public.milestones (plan_id);

-- Un paso puede ser de una meta o de un plan sin meta.
alter table public.milestones alter column goal_id drop not null;
alter table public.milestones drop constraint if exists milestones_goal_or_plan;
alter table public.milestones add constraint milestones_goal_or_plan check (goal_id is not null or plan_id is not null);

-- Qué toca cada día.
create table if not exists public.week_items (
  id            bigint generated always as identity primary key,
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date          date not null,
  title         text not null,
  note          text not null default '',
  label         text not null default '',            -- de qué es: Integrador, Libreta…
  steps         jsonb not null default '[]'::jsonb,  -- [{ "t": "Correr el estudio", "done": false }]
  plan_id       bigint references public.plans (id) on delete set null,
  milestone_id  bigint references public.milestones (id) on delete set null,
  done_at       timestamptz,
  ord           integer not null default 0,
  created_at    timestamptz not null default now()
);
create index if not exists week_items_user_date_idx on public.week_items (user_id, date);
create index if not exists week_items_plan_idx on public.week_items (plan_id);
create index if not exists week_items_milestone_idx on public.week_items (milestone_id);
alter table public.week_items enable row level security;
drop policy if exists "own rows" on public.week_items;
create policy "own rows" on public.week_items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
