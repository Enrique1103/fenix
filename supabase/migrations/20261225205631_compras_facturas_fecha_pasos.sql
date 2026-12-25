-- Fénix: compras, facturas y fecha opcional en los pasos de las metas.
-- Se puede correr más de una vez. No borra ni cambia nada de lo existente.

create table if not exists public.shopping_items (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  text        text not null,
  quantity    text,
  bought_at   timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists shopping_items_user_idx on public.shopping_items (user_id);
alter table public.shopping_items enable row level security;
drop policy if exists "own rows" on public.shopping_items;
create policy "own rows" on public.shopping_items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- due_day guarda el día original (ej. 31) para que un mes corto no lo corra.
-- Al pagar: si es mensual, next_due pasa al mes siguiente; si no, active = false.
create table if not exists public.bills (
  id            bigint generated always as identity primary key,
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name          text not null,
  next_due      date not null,
  due_day       smallint check (due_day between 1 and 31),
  amount        numeric(12,2) check (amount >= 0),
  currency      text not null default 'UYU',
  monthly       boolean not null default true,
  active        boolean not null default true,
  last_paid_at  date,
  created_at    timestamptz not null default now()
);
create index if not exists bills_user_idx on public.bills (user_id);
alter table public.bills enable row level security;
drop policy if exists "own rows" on public.bills;
create policy "own rows" on public.bills for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

alter table public.milestones add column if not exists due_date date;
