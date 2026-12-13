"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { supabase } from "@/lib/supabase"

export default function LoginPage() {
  const [mode, setMode]         = useState<"login" | "signup" | "reset">("login")
  const [email, setEmail]       = useState("")
  const [password, setPassword] = useState("")
  const [loading, setLoading]   = useState(false)
  const [error, setError]       = useState("")
  const [success, setSuccess]   = useState("")
  const router = useRouter()

  useEffect(() => {
    const html = document.documentElement
    const prev = html.getAttribute("data-theme")
    html.setAttribute("data-theme", "dark")
    return () => {
      if (prev) html.setAttribute("data-theme", prev)
      else html.removeAttribute("data-theme")
    }
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError("")
    setSuccess("")

    if (mode === "reset") {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth/callback?next=/auth/nueva-clave`,
      })
      if (error) setError(error.message)
      else setSuccess("Te mandamos un correo con un enlace para elegir una contraseña nueva.")
      setLoading(false)
      return
    }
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
        setSuccess("Cuenta creada. Revisa tu correo para confirmarla.")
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
    <div className="min-h-screen flex flex-col items-center justify-center bg-zinc-950 px-6 py-12">

      {/* ── Logo ── */}
      <div className="relative w-32 h-32 mb-5 select-none">
        <Image
          src="/fenix-icon-transparent.png"
          alt="FÉNIX"
          fill
          sizes="128px"
          className="object-contain"
          priority
        />
      </div>

      {/* ── Marca ── */}
      <h1 className="text-3xl font-medium tracking-wide text-amber-400"
        style={{ fontFamily: "var(--font-serif)" }}>
        FÉNIX
      </h1>
      <p className="text-amber-200/80 text-[14px] italic mt-1.5 text-center max-w-xs"
        style={{ fontFamily: "var(--font-serif)" }}>
        &ldquo;Lo fácil nunca hizo historia&rdquo;
      </p>

      {/* ── Form ── */}
      <form onSubmit={handleSubmit} className="w-full max-w-sm mt-8 space-y-3">

        <input
          type="email"
          aria-label="Correo electrónico"
          autoComplete="email"
          placeholder="Correo electrónico"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          className="w-full px-4 py-3 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-100 text-[15px]
            placeholder:text-zinc-500 outline-none focus:border-amber-400
            focus:ring-2 focus:ring-amber-400/25 transition-all"
        />
        {mode !== "reset" && (
        <input
          type="password"
          aria-label="Contraseña"
          autoComplete="current-password"
          placeholder="Contraseña"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          className="w-full px-4 py-3 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-100 text-[15px]
            placeholder:text-zinc-500 outline-none focus:border-amber-400
            focus:ring-2 focus:ring-amber-400/25 transition-all"
        />
        )}
        {mode === "login" && (
          <div className="text-right -mt-1">
            <button type="button" onClick={() => { setMode("reset"); setError(""); setSuccess("") }}
              className="text-xs text-zinc-400 hover:text-amber-400">¿Olvidaste tu contraseña?</button>
          </div>
        )}

        {error   && <p className="text-red-400 text-xs text-center">{error}</p>}
        {success && <p className="text-green-400 text-xs text-center">{success}</p>}

        <button type="submit" disabled={loading}
          className="w-full py-3 rounded-xl font-semibold text-sm transition-all
            bg-amber-400 text-[#241C15] hover:bg-amber-300
            disabled:opacity-50 disabled:cursor-not-allowed">
          {mode === "reset"
            ? (loading ? "Enviando…" : "Enviarme el enlace")
            : loading
            ? (mode === "login" ? "Iniciando sesión…" : "Creando cuenta…")
            : (mode === "login" ? "Iniciar sesión" : "Crear cuenta")}
        </button>

        <p className="text-center text-xs text-zinc-500 pt-1">
          {mode === "login" ? "¿Aún no tienes cuenta?" : mode === "reset" ? "¿Te acordaste?" : "¿Ya tienes cuenta?"}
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
