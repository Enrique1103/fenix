-- Fénix: diario. Una hoja por día. No toca nada de lo existente.
create table if not exists public.journal_entries (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date        date not null,
  story       text not null default '',   -- lo que contó Luis, con sus palabras
  progress    text not null default '',   -- qué avanzó
  pending     text not null default '',   -- qué quedó pendiente
  changes     text not null default '',   -- qué se cambió en Fénix
  frog        text not null default '',   -- la tarea importante del día siguiente
  weight_kg   numeric(5,2) check (weight_kg > 0),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, date)
);
alter table public.journal_entries enable row level security;
drop policy if exists "own rows" on public.journal_entries;
create policy "own rows" on public.journal_entries for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
