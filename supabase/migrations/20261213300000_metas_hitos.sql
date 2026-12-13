-- Fénix: hitos opcionales por meta (marcas en el camino, con fecha).
-- Cómo aplicarlo: Supabase → SQL Editor → pegar este archivo → Run.
-- Se puede correr más de una vez. No borra nada.
-- Cada hito es { "id", "text", "date" (AAAA-MM-DD o null), "done_at" (fecha o null) } dentro de una lista.
-- Los hitos no cuentan en el avance de pasos ni mandan la meta a Logros.

alter table public.goals
  add column if not exists checkpoints jsonb not null default '[]'::jsonb;
