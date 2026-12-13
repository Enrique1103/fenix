"use client"

import { useState } from "react"
import { supabase } from "@/lib/supabase"

// Llega acá desde el mail de "¿Olvidaste tu contraseña?" (ya con sesión iniciada por el enlace).
export default function NuevaClavePage() {
  const [pass, setPass] = useState("")
  const [pass2, setPass2] = useState("")
  const [msg, setMsg] = useState("")
  const [ok, setOk] = useState(false)
  const [loading, setLoading] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (pass.length < 6) return setMsg("Usa al menos 6 caracteres.")
    if (pass !== pass2) return setMsg("Las dos contraseñas no coinciden.")
    setLoading(true)
    const { error } = await supabase.auth.updateUser({ password: pass })
    setLoading(false)
    if (error) setMsg(error.message.includes("session") ? "El enlace venció. Pide uno nuevo desde el inicio de sesión." : error.message)
    else { setOk(true); setMsg(""); setTimeout(() => { window.location.href = "/" }, 1500) }
  }

  const input = "w-full px-4 py-3 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-100 text-[15px] placeholder:text-zinc-500 outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/25"
  return (
    <div className="min-h-[70vh] flex items-center justify-center px-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-3">
        <h1 className="text-2xl font-bold text-zinc-50">Contraseña nueva</h1>
        <input type="password" autoComplete="new-password" aria-label="Contraseña nueva" placeholder="Contraseña nueva"
          value={pass} onChange={e => setPass(e.target.value)} className={input} required />
        <input type="password" autoComplete="new-password" aria-label="Repetir contraseña" placeholder="Repetir contraseña"
          value={pass2} onChange={e => setPass2(e.target.value)} className={input} required />
        {msg && <p className="text-red-400 text-xs">{msg}</p>}
        {ok && <p className="text-green-500 text-xs">Listo, contraseña cambiada. Entrando…</p>}
        <button type="submit" disabled={loading || ok}
          className="w-full py-3 rounded-xl font-semibold text-sm bg-amber-400 text-[#241C15] hover:bg-amber-300 disabled:opacity-50">
          {loading ? "Guardando…" : "Guardar contraseña"}
        </button>
      </form>
    </div>
  )
}
