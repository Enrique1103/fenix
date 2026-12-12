-- Fénix: versión "2 MIN" de un hábito (Hábitos Atómicos, regla de los 2 minutos).
-- Un registro hecho en su versión mínima sigue contando como hecho para rachas;
-- is_min solo marca que fue la versión corta.
alter table public.records add column if not exists is_min boolean not null default false;
