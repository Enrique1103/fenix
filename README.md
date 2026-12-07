# Fénix (web)

App web de hábitos y metas. **Next.js (en `frontend/`) + Supabase**, sin backend propio:
la web habla directo con Supabase (login, datos e imágenes) y Row Level Security
hace que cada usuario vea solo lo suyo. Se publica en Vercel.

## Supabase (una vez)

En SQL Editor correr, en orden:
1. `supabase/migrations/20261206000000_fenix_init.sql`
2. `supabase/migrations/20261207000000_web_nextjs.sql`

En Authentication → URL Configuration poner como **Site URL** la dirección de Vercel.

## Correr en la PC

```bash
cd frontend
npm install
# frontend/.env.local (no se sube a git):
#   NEXT_PUBLIC_SUPABASE_URL=https://<proyecto>.supabase.co
#   NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_...
npm run dev
```

## Publicar en Vercel (sin GitHub)

```bash
cd frontend
npx vercel            # la primera vez: login y crear el proyecto
npx vercel env add NEXT_PUBLIC_SUPABASE_URL production
npx vercel env add NEXT_PUBLIC_SUPABASE_ANON_KEY production
npx vercel --prod
```

## Qué cambió respecto de la versión anterior

- Se eliminó el backend FastAPI (Render): su lógica (rachas, tendencias, estadísticas,
  progreso de metas) está portada a `frontend/lib/api.ts`.
- Se eliminaron Rutina, Recordatorios y Notificaciones.
- Paleta Fénix: grises cálidos, ámbar para acciones, verde = hecho, rojo = fallido.
