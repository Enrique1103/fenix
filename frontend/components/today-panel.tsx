"use client"

import { useCallback, useState } from "react"
import { Check, Moon, X, Flame, ChevronLeft, ChevronRight } from "lucide-react"
import { useHomeData } from "@/lib/swr-hooks"
import { setRecord, setMood } from "@/lib/api"

// Panel "Hoy" fijo a la derecha en la laptop. Usa la misma caché SWR que la
// grilla de Hábitos, así lo que marcás acá aparece al instante allá y viceversa.

const NEXT: Record<string, string | undefined> = { none: "done", done: "rest", rest: "failed", failed: undefined }

function pad(n: number) { return String(n).padStart(2, "0") }
function iso(d: Date) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }

const DAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"]
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]

export default function TodayPanel() {
  const [offset, setOffset] = useState(0) // 0 = hoy, -1 = ayer...
  const day = new Date()
  day.setDate(day.getDate() + offset)
  const ds = iso(day)
  const { data, mutate } = useHomeData(day.getFullYear(), day.getMonth() + 1)
  const [error, setError] = useState("")

  const records = data?.matrix[ds] ?? {}
  const habits = (data?.habits ?? []).filter(h => h.active !== false)
  const mood = data?.moodMap[ds]
  const doneCount = habits.filter(h => records[h.id] === "done").length
  const activeCount = habits.filter(h => records[h.id] !== "rest").length
  const perfect = activeCount > 0 && doneCount === activeCount

  const cycle = useCallback(async (habitId: string) => {
    const next = NEXT[records[habitId] ?? "none"]
    mutate(prev => {
      if (!prev) return prev
      const m = { ...prev.matrix, [ds]: { ...(prev.matrix[ds] ?? {}) } }
      if (next === undefined) delete m[ds][habitId]
      else m[ds][habitId] = next
      return { ...prev, matrix: m }
    }, { revalidate: false })
    try { await setRecord(ds, habitId, next ?? null); setError("") }
    catch { setError("No se pudo guardar. Probá de nuevo."); mutate() }
  }, [records, ds, mutate])

  const pickMood = useCallback(async (level: number) => {
    const value = level === mood ? 0 : level
    mutate(prev => {
      if (!prev) return prev
      const mm = { ...prev.moodMap }
      if (value === 0) delete mm[ds]; else mm[ds] = value
      return { ...prev, moodMap: mm }
    }, { revalidate: false })
    try { await setMood(ds, value); setError("") }
    catch { setError("No se pudo guardar el ánimo."); mutate() }
  }, [mood, ds, mutate])

  return (
    <aside
      className="hidden lg:flex fixed inset-y-0 right-0 w-80 z-40 flex-col gap-3 px-4 py-5 overflow-y-auto border-l border-zinc-700/60"
      style={{ background: "var(--nav-bg)" }}
      aria-label="Hoy"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center">
          <button onClick={() => setOffset(o => o - 1)} aria-label="Día anterior"
            className="w-7 h-10 flex items-center justify-center text-zinc-400 hover:text-zinc-100">
            <ChevronLeft size={18} />
          </button>
          <div>
            <p className="text-xs text-zinc-400">{DAYS[day.getDay()]} {day.getDate()} de {MONTHS[day.getMonth()]}</p>
            <h2 className="text-xl font-extrabold tracking-tight text-zinc-100">
              {offset === 0 ? "Hoy" : offset === -1 ? "Ayer" : "Otro día"}
            </h2>
          </div>
          <button onClick={() => setOffset(o => Math.min(0, o + 1))} disabled={offset === 0} aria-label="Día siguiente"
            className="w-7 h-10 flex items-center justify-center text-zinc-400 hover:text-zinc-100 disabled:opacity-30">
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-amber-400/15 border border-amber-400/30 text-amber-400 font-bold"
          title="Racha actual">
          <Flame size={16} fill="currentColor" />
          {data?.streakData.streak_current ?? 0}
        </div>
      </div>

      <div className="flex items-baseline justify-between mt-1">
        <h3 className="text-sm font-bold text-amber-400">Hábitos</h3>
        <span className={`text-xs ${perfect ? "text-green-400 font-semibold" : "text-zinc-400"}`}>
          {perfect ? "Día perfecto ✓" : `${doneCount} de ${activeCount}`}
        </span>
      </div>

      {habits.length === 0 && (
        <p className="text-sm text-zinc-500">Todavía no tenés hábitos. Crealos desde Hábitos.</p>
      )}

      <div className="flex flex-col gap-2">
        {habits.map(h => {
          const s = records[h.id]
          const on = s === "done"
          return (
            <button
              key={h.id}
              onClick={() => cycle(h.id)}
              className={`flex items-center gap-3 p-2.5 rounded-2xl border text-left transition-colors
                ${on ? "bg-green-500/10 border-green-500/40" : "bg-zinc-800 border-zinc-700 hover:border-zinc-600"}`}
              aria-label={`Cambiar estado de ${h.name}`}
            >
              <span className={`w-9 h-9 shrink-0 rounded-full flex items-center justify-center border-2
                ${s === "done" ? "bg-green-500 border-green-500"
                  : s === "rest" ? "bg-zinc-700 border-zinc-600"
                  : s === "failed" ? "bg-red-500 border-red-500"
                  : "border-amber-600"}`}>
                {s === "done" && <Check size={16} strokeWidth={3} className="text-white" />}
                {s === "rest" && <Moon size={15} className="text-zinc-300" />}
                {s === "failed" && <X size={15} strokeWidth={3} className="text-white" />}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold text-zinc-100 truncate">{h.name}</span>
                <span className="block text-[11px] text-zinc-500">
                  {s === "done" ? "Hecho" : s === "rest" ? "Descanso" : s === "failed" ? "Fallé" : "Sin marcar"}
                </span>
              </span>
            </button>
          )
        })}
      </div>
      <p className="text-[11px] text-zinc-500">Tocá para ciclar: hecho → descanso → fallé → vacío.</p>

      <div className="mt-auto rounded-2xl bg-zinc-800 border border-zinc-700 p-3">
        <div className="flex items-baseline justify-between mb-2">
          <span className="text-sm font-semibold text-zinc-100">¿Cómo te sentiste?</span>
          <span className="text-sm font-bold text-amber-400">{mood ? `${mood}/10` : "—"}</span>
        </div>
        <div className="grid grid-cols-10 gap-1">
          {Array.from({ length: 10 }, (_, i) => i + 1).map(n => (
            <button key={n} onClick={() => pickMood(n)} aria-label={`Ánimo ${n} de 10`}
              className={`h-7 rounded-md text-[11px] font-bold border
                ${n === mood ? "bg-amber-400 border-amber-400 text-[#633806]" : "border-zinc-700 text-zinc-400 hover:border-zinc-500"}`}>
              {n}
            </button>
          ))}
        </div>
      </div>
      {error && <p className="text-xs text-red-400">{error}</p>}
    </aside>
  )
}
