-- Fénix: planes escritos en un archivo .md. Se puede correr más de una vez. No borra ni cambia datos.
-- El plan entero vive en body, y las casillas "- [x]" del texto son el avance.
alter table public.plans add column if not exists body text not null default '';
alter table public.plans drop constraint if exists plans_kind_check;
alter table public.plans add constraint plans_kind_check check (kind in ('steps', 'table', 'doc'));
