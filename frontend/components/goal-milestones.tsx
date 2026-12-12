"use client"

import { useState } from "react"
import useSWR from "swr"
import { Check, Lock, Plus, Trash2, Flag, ChevronRight } from "lucide-react"
import {
  getMilestones, createMilestone, setMilestoneDone, deleteMilestone,
  milestoneStatus, milestoneLevels, type Milestone,
} from "@/lib/milestones"

// Organigrama de hitos de una meta: columnas por nivel de dependencia
// (izquierda → derecha). Cada hito se tilda al cumplirlo.
export default function GoalMilestones({ goalId }: { goalId: number }) {
  const { data = [], mutate, error } = useSWR<Milestone[]>(["milestones", goalId], () => getMilestones(goalId), { revalidateOnFocus: false })
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState("")
  const [dep, setDep] = useState<string>("")
  const [msg, setMsg] = useState("")

  const levels = milestoneLevels(data)
  const done = data.filter(m => m.done_at).length
  const next = data.find(m => milestoneStatus(m, data) === "current")

  async function run(fn: () => Promise<unknown>) {
    try { await fn(); setMsg("") } catch { setMsg("No se pudo guardar. Probá de nuevo.") }
    mutate()
  }

  async function add(e: React.FormEvent) {
    e.preventDefault()
    const t = title.trim()
    if (!t) return
    const last = data[data.length - 1]
    setTitle(""); setAdding(false)
    await run(() => createMilestone(goalId, t, dep === "none" ? null : dep ? Number(dep) : last?.id ?? null))
    setDep("")
  }

  if (error) return <p className="text-xs text-zinc-500">Para usar hitos, corré la migración de hitos en Supabase.</p>

  return (
    <div className="border-t border-zinc-700/60 pt-3 mt-1 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Flag size={14} className="text-amber-400 shrink-0" />
          <span className="text-sm font-semibold text-zinc-100">Hitos</span>
          {data.length > 0 && <span className="text-xs text-zinc-500">{done} de {data.length}</span>}
          {next && <span className="text-xs text-zinc-400 truncate">· Próximo: <span className="text-amber-400">{next.title}</span></span>}
        </div>
        <button onClick={() => setAdding(a => !a)}
          className="flex items-center gap-1 text-xs text-amber-400 hover:text-amber-300 shrink-0">
          <Plus size={13} /> Hito
        </button>
      </div>

      {adding && (
        <form onSubmit={add} className="flex flex-wrap items-center gap-2">
          <label htmlFor={`ms-${goalId}`} className="sr-only">Nuevo hito</label>
          <input id={`ms-${goalId}`} autoFocus value={title} onChange={e => setTitle(e.target.value)} placeholder="Ej.: Documentación UdelaR"
            className="flex-1 min-w-[180px] bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-1.5 text-sm text-zinc-100 outline-none focus:border-amber-400" />
          {data.length > 0 && (
            <select value={dep} onChange={e => setDep(e.target.value)} aria-label="Depende de"
              className="bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1.5 text-sm text-zinc-300">
              <option value="">Después de: {data[data.length - 1].title}</option>
              {data.slice(0, -1).map(m => <option key={m.id} value={m.id}>Después de: {m.title}</option>)}
              <option value="none">Sin requisito previo</option>
            </select>
          )}
          <button type="submit" className="px-3 py-1.5 rounded-lg bg-amber-400 text-[#633806] text-sm font-bold">Agregar</button>
        </form>
      )}

      {data.length === 0 && !adding && (
        <p className="text-xs text-zinc-500">Partí la meta en pasos. Cada hito puede depender del anterior.</p>
      )}

      {levels.length > 0 && (
        <div className="overflow-x-auto pb-1">
          <div className="flex items-stretch gap-2 w-max">
            {levels.map((lvl, i) => (
              <div key={i} className="flex items-center gap-2">
                {i > 0 && <ChevronRight size={16} className="text-zinc-600 shrink-0" />}
                <div className="flex flex-col gap-2">
                  {lvl.map(m => {
                    const st = milestoneStatus(m, data)
                    const parent = m.depends_on ? data.find(x => x.id === m.depends_on) : null
                    return (
                      <div key={m.id}
                        className={`group w-48 rounded-xl border px-3 py-2 flex items-start gap-2
                          ${st === "done" ? "bg-green-500/10 border-green-500/40"
                            : st === "current" ? "bg-amber-400/10 border-amber-400/50"
                            : "bg-zinc-800 border-zinc-700"}`}>
                        <button onClick={() => run(() => setMilestoneDone(m.id, !m.done_at))}
                          disabled={st === "blocked"}
                          aria-label={m.done_at ? `Desmarcar ${m.title}` : `Marcar ${m.title} como cumplido`}
                          className={`mt-0.5 w-5 h-5 shrink-0 rounded-full border-2 flex items-center justify-center
                            ${st === "done" ? "bg-green-500 border-green-500"
                              : st === "current" ? "border-amber-400 hover:bg-amber-400/20"
                              : "border-zinc-600 cursor-not-allowed"}`}>
                          {st === "done" && <Check size={12} strokeWidth={3} className="text-white" />}
                          {st === "blocked" && <Lock size={10} className="text-zinc-500" />}
                        </button>
                        <div className="flex-1 min-w-0">
                          <p className={`text-[13px] font-semibold leading-snug ${st === "done" ? "text-zinc-300" : "text-zinc-100"}`}>{m.title}</p>
                          <p className={`text-[11px] ${st === "done" ? "text-green-400" : st === "current" ? "text-amber-400" : "text-zinc-500"}`}>
                            {st === "done" ? "Cumplido" : st === "current" ? "En curso" : `Espera: ${parent?.title}`}
                          </p>
                        </div>
                        <button onClick={() => run(() => deleteMilestone(m.id))} aria-label={`Borrar ${m.title}`}
                          className="p-0.5 text-zinc-600 hover:text-red-400 lg:opacity-0 lg:group-hover:opacity-100">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {msg && <p className="text-xs text-red-400">{msg}</p>}
    </div>
  )
}
