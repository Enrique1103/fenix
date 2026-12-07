-- Fénix web (Next.js): ajustes sobre el esquema inicial.
-- Cómo aplicarlo: Supabase → SQL Editor → pegar este archivo → Run.
-- Se puede correr más de una vez sin romper nada.

-- Los hábitos se pueden crear sin pasar id (la base genera uno).
alter table public.habits alter column id set default gen_random_uuid()::text;

-- Campos que usa la web: ícono/color del hábito y URL pública de la imagen de la meta.
alter table public.habits add column if not exists icon  text;
alter table public.habits add column if not exists color text;
alter table public.goals  add column if not exists image_url text;

-- Las imágenes de las metas se muestran con URL pública (nombres imposibles de
-- adivinar). Subir/borrar sigue limitado a la carpeta <user_id>/ de cada uno.
update storage.buckets set public = true where id = 'goal-images';
