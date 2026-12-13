-- Fénix: pasos de cada meta en forma de árbol (subpasos sin límite de niveles) y con orden.
-- Cómo aplicarlo: Supabase → SQL Editor → pegar este archivo → Run.
-- Se puede correr más de una vez. NO borra metas ni pasos:
--   * los pasos actuales quedan como pasos de primer nivel, en el mismo orden y con su tilde;
--   * las dependencias "Después de" (depends_on) y "En espera" (on_hold) quedan en la tabla
--     pero la app ya no las usa.

alter table public.milestones
  add column if not exists parent_id bigint references public.milestones (id) on delete cascade;
alter table public.milestones
  add column if not exists ord integer;

-- Orden inicial = orden de creación, dentro de cada meta (solo donde todavía no hay orden).
with numbered as (
  select id, row_number() over (partition by goal_id order by created_at, id) - 1 as n
    from public.milestones
)
update public.milestones m
   set ord = numbered.n
  from numbered
 where m.id = numbered.id and m.ord is null;

alter table public.milestones alter column ord set default 0;
create index if not exists milestones_parent_idx on public.milestones (parent_id);
