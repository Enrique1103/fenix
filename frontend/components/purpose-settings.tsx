"use client"

import { useState } from "react"
import useSWR from "swr"
import { Compass } from "lucide-react"
import { getPillars, savePillars } from "@/lib/prefs"

// Ajustes → "Mi propósito": los 5 pilares que se ven arriba de Metas.
export default function PurposeSettings() {
  const { data, mutate } = useSWR("pillars", getPillars, { revalidateOnFocus: false })
  const [draft, setDraft] = useState<string[] | null>(null)
  const [status, setStatus] = useState<"" | "saving" | "saved" | "error">("")
  const rows = draft ?? (data ? [...data, ...Array(Math.max(0, 5 - data.length)).fill("")].slice(0, 5) : [])
  const setRows = (f: (rs: string[]) => string[]) => setDraft(f(rows))

  async function save() {
    setStatus("saving")
    try { await savePillars(rows); await mutate(); setDraft(null); setStatus("saved"); setTimeout(() => setStatus(""), 2000) }
    catch { setStatus("error") }
  }

  return (
    <div className="gc overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-700/40">
        <Compass size={14} className="text-zinc-400"/>
        <p className="text-xs uppercase tracking-wider text-zinc-400">Mi propósito</p>
      </div>
      <div className="px-4 py-4 space-y-2">
        <p className="text-xs text-zinc-500">Tus 5 pilares. Se ven arriba de Metas como recordatorio.</p>
        {rows.map((r, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="w-5 text-sm font-semibold text-amber-400 tabular-nums text-right">{i + 1}.</span>
            <label htmlFor={`pillar-${i}`} className="sr-only">Pilar {i + 1}</label>
            <input id={`pillar-${i}`} value={r} onChange={e => setRows(rs => rs.map((x, j) => j === i ? e.target.value : x))}
              className="flex-1 bg-zinc-800 rounded-xl px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-amber-400/50"/>
          </div>
        ))}
        <div className="flex items-center gap-3 pt-1">
          <button onClick={save} disabled={status === "saving"}
            className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#633806] text-sm font-semibold disabled:opacity-50">
            {status === "saving" ? "Guardando…" : "Guardar pilares"}
          </button>
          {status === "saved" && <span className="text-xs text-green-400">Guardado</span>}
          {status === "error" && <span className="text-xs text-red-400">No se pudo guardar. ¿Corriste la migración de Metas en Supabase?</span>}
        </div>
      </div>
    </div>
  )
}
