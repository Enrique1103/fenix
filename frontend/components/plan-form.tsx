"use client"

import { useState } from "react"
import { field, btnMain, btnSoft } from "@/components/week-card"
import { DateInput } from "@/components/date-input"
import { columnKey, type Plan, type PlanKind, type PlanStatus } from "@/lib/plans"
import type { Goal } from "@/lib/types"

/** Crear o editar un plan. Al crear se elige la forma; después no se cambia. */
export default function PlanForm({ plan, md, goals, onSave, onCancel }: {
  /** Un plan nuevo que sale de un archivo .md. */
  plan?: Plan; md?: { title: string; body: string }; goals: Goal[]; onSave: (d: Partial<Plan>) => Promise<void>; onCancel: () => void
}) {
  const [title, setTitle] = useState(plan?.title ?? md?.title ?? "")
  const [note, setNote] = useState(plan?.note ?? "")
  const [kind, setKind] = useState<PlanKind>(plan?.kind ?? (md ? "doc" : "steps"))
  const [goalId, setGoalId] = useState(plan?.goal_id ? String(plan.goal_id) : "")
  const [cols, setCols] = useState((plan?.columns ?? []).map(c => c.label).join(", "))
  const [label, setLabel] = useState(plan?.item_label ?? "Clase")
  const [pace, setPace] = useState(plan?.pace ?? "")
  const [end, setEnd] = useState<string | null>(plan?.end_date ?? null)
  const [status, setStatus] = useState<PlanStatus>(plan?.status ?? "active")
  const [wait, setWait] = useState(plan?.wait_note ?? "")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim() || busy) return
    // Las columnas que siguen conservan su clave, así no se pierden las casillas marcadas.
    const columns = kind === "table" ? cols.split(",").map(s => s.trim()).filter(Boolean)
      .map((l, i) => plan?.columns.find(c => c.label === l) ?? { key: columnKey(l) || `col_${i}`, label: l }) : []
    if (kind === "table" && !columns.length) { setErr("Escribe al menos una columna, por ejemplo: Vista, Practicada."); return }
    if (new Set(columns.map(c => c.key)).size !== columns.length) { setErr("Hay dos columnas con el mismo nombre."); return }
    setBusy(true); setErr("")
    try {
      await onSave({
        title: title.trim(), note: note.trim(), pace: pace.trim(), end_date: end, status, wait_note: wait.trim(), columns,
        item_label: kind === "table" ? label.trim() || "Paso" : "Paso",
        ...(plan ? {} : { kind, ...(md ? { body: md.body } : {}), goal_id: kind !== "table" && goalId ? Number(goalId) : null }),
      })
    } catch { setErr("No se pudo guardar. Prueba de nuevo.") }
    setBusy(false)
  }

  const lab = "block text-[13px] font-medium text-zinc-300 space-y-1"
  return (
    <form onSubmit={submit} className="gc p-5 grid md:grid-cols-2 gap-4">
      <label className={lab}>Nombre del plan
        <input autoFocus value={title} onChange={e => setTitle(e.target.value)} className={field} /></label>
      <label className={lab}>Aclaración
        <input value={note} onChange={e => setNote(e.target.value)} className={field} /></label>

      {!plan && !md && (
        <fieldset className="md:col-span-2 grid md:grid-cols-2 gap-3">
          <legend className="text-[13px] font-medium text-zinc-300 mb-1.5">Qué forma tiene</legend>
          {([["steps", "Pasos con ficha", "Cada paso es distinto y necesita su explicación."],
             ["table", "Tabla", "Repites lo mismo muchas veces, como las clases de un curso."]] as const).map(([k, t, d]) => (
            <label key={k} className={`flex gap-3 rounded-xl border p-3.5 cursor-pointer ${kind === k ? "border-amber-400 bg-amber-400/10" : "border-zinc-600"}`}>
              <input type="radio" name="kind" checked={kind === k} onChange={() => setKind(k)} className="mt-1 accent-[#EF9F27]" />
              <span><span className="block text-[15px] font-semibold text-zinc-100">{t}</span><span className="block text-[13px] text-zinc-400 mt-0.5">{d}</span></span>
            </label>
          ))}
        </fieldset>
      )}

      {!plan && kind !== "table" && (
        <label className={lab}>De qué meta es
          <select value={goalId} onChange={e => setGoalId(e.target.value)}>
            <option value="">De ninguna</option>
            {goals.map(g => <option key={g.id} value={g.id}>{g.title}</option>)}
          </select></label>
      )}
      {kind === "table" && <>
        <label className={lab}>Qué se marca en cada fila, separado por comas
          <input value={cols} onChange={e => setCols(e.target.value)} placeholder="Vista, Practicada, Repasada" className={field} /></label>
        <label className={lab}>Cómo se llama cada fila
          <input value={label} onChange={e => setLabel(e.target.value)} className={field} /></label>
      </>}
      <label className={lab}>Ritmo
        <input value={pace} onChange={e => setPace(e.target.value)} placeholder="una clase por semana" className={field} /></label>
      <div className={lab}><span>Hasta cuándo</span><DateInput value={end} onChange={setEnd} /></div>
      {plan && <label className={lab}>Estado
        <select value={status} onChange={e => setStatus(e.target.value as PlanStatus)}>
          <option value="active">Activo</option><option value="waiting">En espera</option><option value="done">Terminado</option>
        </select></label>}
      {status === "waiting" && <label className={lab}>Cuándo vuelve
        <input value={wait} onChange={e => setWait(e.target.value)} placeholder="al terminar el integrador" className={field} /></label>}
      {err && <p className="md:col-span-2 text-sm text-red-400">{err}</p>}
      <div className="md:col-span-2 flex gap-2">
        <button type="submit" disabled={!title.trim() || busy} className={btnMain}>{plan ? "Guardar" : "Crear plan"}</button>
        <button type="button" onClick={onCancel} className={btnSoft}>Cancelar</button>
      </div>
    </form>
  )
}
