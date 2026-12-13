-- Fénix: enlaces (por ejemplo a Google Drive) en cada paso de una meta.
-- Cómo aplicarlo: Supabase → SQL Editor → pegar este archivo → Run.
-- Se puede correr más de una vez. No borra nada.
-- Cada enlace es { "url": "...", "label": "..." } dentro de una lista.

alter table public.milestones
  add column if not exists links jsonb not null default '[]'::jsonb;
