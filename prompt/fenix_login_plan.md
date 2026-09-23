# Fénix — Plan: rediseño de la pantalla de login
> Ejecutar en orden. Verificar que el login funciona correctamente al terminar.

---

## Contexto

La pantalla actual (`frontend/app/login/page.tsx`) tiene una animación compleja de "fénix renaciendo" — llamas CSS, chispas, ceniza, glow pulsante — que se ve recargada y poco profesional. El botón dice "Resurgir" en vez de "Iniciar sesión". El logo tiene un fondo rectangular con degradado azul-verde que se ve como un placeholder.

Este plan:
1. Reemplaza el logo actual por una versión sin fondo (silueta del ave flotando)
2. Elimina toda la animación de llamas/chispas/ceniza
3. Cambia "Resurgir" por "Iniciar sesión"
4. Aplica un fondo plano minimalista, coherente con el dark theme de Fénix
5. Usa el sistema de diseño existente (cards `.gc`, inputs consistentes)

---

## PASO 1 — Preparar el logo sin fondo

El logo actual está en `frontend/public/fenix-icon.png` con fondo rectangular azul-verde.

**Acción:** Quitar el fondo de esa imagen y guardar el resultado como `frontend/public/fenix-icon-transparent.png`.

Usar un removedor de fondo (rembg, remove.bg, o equivalente) sobre la imagen actual. Verificar visualmente que los bordes de las alas y las llamas queden limpios, sin halo del color de fondo anterior.

Si el recorte automático deja ruido o artefactos en los bordes, aplicar una limpieza manual o un leve `GaussianBlur` de 1px sobre el canal alpha para suavizar.

**Resultado esperado:** un PNG con fondo transparente, mostrando solo la silueta del ave de fuego, lista para colocarse sobre cualquier fondo oscuro sin caja visible alrededor.

---

## PASO 2 — Reescribir `frontend/app/login/page.tsx`

Reemplazar el archivo completo. Eliminar:
- Las constantes `SPARKS` y `FLAMES`
- Todos los `@keyframes` (`phoenixRise`, `flameRise`, `sparkFloat`, `glowPulse`, `textEmerge`, `formEmerge`, `ashDrift`)
- Los divs de glow, ash particles, flames y sparks
- El texto "Resurgir" / "Resurgiendo…"

Nueva implementación:

```typescript
"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { supabase } from "@/lib/supabase"

export default function LoginPage() {
  const [mode, setMode]         = useState<"login" | "signup">("login")
  const [email, setEmail]       = useState("")
  const [password, setPassword] = useState("")
  const [loading, setLoading]   = useState(false)
  const [error, setError]       = useState("")
  const [success, setSuccess]   = useState("")
  const router = useRouter()

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError("")
    setSuccess("")

    if (mode === "login") {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) {
        setError(error.message)
        setLoading(false)
      } else {
        window.location.href = "/"
      }
    } else {
      const { data, error } = await supabase.auth.signUp({ email, password })
      if (error) {
        setError(`Error: ${error.message}`)
        setLoading(false)
      } else if (data.session) {
        window.location.href = "/"
      } else {
        setSuccess("Cuenta creada. Revisá tu correo para confirmarla.")
        setLoading(false)
      }
    }
  }

  function toggleMode() {
    setMode(m => m === "login" ? "signup" : "login")
    setError("")
    setSuccess("")
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#020817] px-6 py-12">

      {/* ── Logo ── */}
      <div className="relative w-32 h-32 mb-5 select-none">
        <Image
          src="/fenix-icon-transparent.png"
          alt="FÉNIX"
          fill
          className="object-contain"
          priority
        />
      </div>

      {/* ── Marca ── */}
      <h1 className="text-3xl font-medium tracking-wide text-amber-400"
        style={{ fontFamily: "var(--font-serif)" }}>
        FÉNIX
      </h1>
      <p className="text-amber-200/55 text-[13px] italic mt-1.5 text-center max-w-xs"
        style={{ fontFamily: "var(--font-serif)" }}>
        &ldquo;Lo fácil nunca hizo historia&rdquo;
      </p>

      {/* ── Form ── */}
      <form onSubmit={handleSubmit} className="w-full max-w-sm mt-8 space-y-3">

        <input
          type="email"
          placeholder="Correo electrónico"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          className="w-full px-4 py-3 rounded-xl bg-zinc-900/70 border border-slate-700/50 text-zinc-100
            placeholder:text-zinc-500 text-sm outline-none focus:border-green-500/50
            focus:ring-1 focus:ring-green-500/20 transition-all"
        />
        <input
          type="password"
          placeholder="Contraseña"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          className="w-full px-4 py-3 rounded-xl bg-zinc-900/70 border border-slate-700/50 text-zinc-100
            placeholder:text-zinc-500 text-sm outline-none focus:border-green-500/50
            focus:ring-1 focus:ring-green-500/20 transition-all"
        />

        {error   && <p className="text-red-400 text-xs text-center">{error}</p>}
        {success && <p className="text-green-400 text-xs text-center">{success}</p>}

        <button type="submit" disabled={loading}
          className="w-full py-3 rounded-xl font-semibold text-sm transition-all
            bg-green-500 text-white hover:bg-green-600
            disabled:opacity-50 disabled:cursor-not-allowed">
          {loading
            ? (mode === "login" ? "Iniciando sesión…" : "Creando cuenta…")
            : (mode === "login" ? "Iniciar sesión" : "Crear cuenta")}
        </button>

        <p className="text-center text-xs text-zinc-500 pt-1">
          {mode === "login" ? "¿Aún no tenés cuenta?" : "¿Ya tenés cuenta?"}
          {" "}
          <button type="button" onClick={toggleMode}
            className="text-amber-400 hover:text-amber-300 transition-colors font-medium">
            {mode === "login" ? "Crear cuenta" : "Iniciar sesión"}
          </button>
        </p>
      </form>
    </div>
  )
}
```

---

## PASO 3 — Verificación final

- [ ] El logo se ve sin caja ni fondo rectangular, flotando sobre el dark theme
- [ ] El botón dice "Iniciar sesión" (no "Resurgir")
- [ ] No queda ninguna animación de llamas, chispas o ceniza
- [ ] El login funciona igual que antes (signInWithPassword / signUp sin cambios de lógica)
- [ ] El toggle entre "Iniciar sesión" y "Crear cuenta" sigue funcionando
- [ ] Los mensajes de error y éxito se muestran correctamente
- [ ] La frase "Lo fácil nunca hizo historia" se mantiene

---

## Notas

- No se modifica la lógica de autenticación — solo la presentación visual.
- El archivo `fenix-icon.png` original se mantiene sin tocar (puede seguir usándose en `top-nav.tsx`); solo se agrega el nuevo `fenix-icon-transparent.png` para esta pantalla.
- Si en el futuro se quiere usar el logo sin fondo también en `top-nav.tsx`, sería un cambio aparte fuera de este plan.

---

## Archivos modificados

| Archivo | Tipo de cambio |
|---|---|
| `frontend/public/fenix-icon-transparent.png` | Nuevo archivo (logo sin fondo) |
| `frontend/app/login/page.tsx` | Reescribir completo |
