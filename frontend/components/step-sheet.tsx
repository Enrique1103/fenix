"use client"

import { useState } from "react"
import { CalendarPlus, ExternalLink, FileText, Pencil, Trash2, X } from "lucide-react"
import { field, btnMain, btnSoft } from "@/components/week-card"
import { DateInput } from "@/components/date-input"
import { isoDate } from "@/lib/api"
import type { Milestone } from "@/lib/milestones"
import { longDate, type ItemPatch, type Plan } from "@/lib/plans"
import { createWeekItem } from "@/lib/week"

const DAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"]

/** La ficha de un paso: qué es, cuándo está terminado, con qué material y tus notas. */
export default function StepSheet({ plan, item, stage, onSave, onDelete, onAddChild, onClose }: {
  plan: Plan
  item: Milestone
  /** De qué etapa es, arriba del título. */
  stage?: string
  onSave: (d: ItemPatch) => Promise<void>
  onDelete: () => void
  onAddChild?: () => void
  onClose?: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [notes, setNotes] = useState(item.notes ?? "")
  const [picking, setPicking] = useState(false)
  const [msg, setMsg] = useState("")

  const isTable = plan.kind === "table"
  const next = Array.from({ length: 10 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d })

  async function toWeek(d: Date) {
    setPicking(false)
    try {
      await createWeekItem({ date: isoDate(d), title: item.title, label: plan.title, plan_id: plan.id, milestone_id: item.id })
      setMsg(`Quedó para el ${DAYS[d.getDay()]} ${longDate(isoDate(d))}.`)
    } catch { setMsg("No se pudo pasar a la semana. Prueba de nuevo.") }
  }

  if (editing) return (
    <SheetForm plan={plan} item={item} onCancel={() => setEditing(false)} onSave={async d => { await onSave(d); setEditing(false) }} />
  )

  const head = "text-[13px] font-semibold text-amber-200 mb-1"
  const links = item.links ?? []
  const material = item.material ?? []
  const missing = !item.about && !item.done_when && !material.length && !links.length
  return (
    <article className="gc p-5 md:p-7 space-y-5" aria-label={item.title}>
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <h2 className={`text-[22px] font-bold leading-tight break-words ${item.done_at ? "text-zinc-400" : "text-zinc-100"}`}>{item.title}</h2>
          {(stage || item.due_date) && <p className="text-[13px] text-zinc-400 mt-1">{[stage, item.due_date && `para el ${longDate(item.due_date)}`].filter(Boolean).join(", ")}</p>}
        </div>
        <button onClick={() => setEditing(true)} aria-label="Editar la ficha" title="Editar" className="w-9 h-9 grid place-items-center rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900"><Pencil size={15} /></button>
        <button onClick={onDelete} aria-label="Borrar" title="Borrar" className="w-9 h-9 grid place-items-center rounded-lg text-zinc-400 hover:text-red-400 hover:bg-zinc-900"><Trash2 size={15} /></button>
        {onClose && <button onClick={onClose} aria-label="Cerrar la ficha" title="Cerrar" className="w-9 h-9 grid place-items-center rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900"><X size={17} /></button>}
      </div>

      {item.about && <div><h3 className={head}>Qué es</h3><p className="text-[15px] leading-relaxed text-zinc-100 whitespace-pre-line">{item.about}</p></div>}
      {item.done_when && <div><h3 className={head}>Está terminado cuando</h3><p className="text-[15px] leading-relaxed text-zinc-100 whitespace-pre-line">{item.done_when}</p></div>}
      {(material.length > 0 || links.length > 0) && (
        <div><h3 className={`${head} mb-2`}>Material</h3>
          <ul className="flex flex-wrap gap-2">
            {material.map((m, i) => <li key={i} className="flex items-center gap-1.5 text-[13px] text-zinc-200 bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 min-w-0"><FileText size={13} className="shrink-0 text-zinc-400" /><span className="break-all">{m}</span></li>)}
            {links.map((l, i) => <li key={`l${i}`}><a href={l.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-[13px] text-amber-200 bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 hover:underline"><ExternalLink size={13} />{l.label}</a></li>)}
          </ul></div>
      )}
      {missing && !isTable && <p className="text-[15px] text-zinc-400">Esta ficha está vacía. <button onClick={() => setEditing(true)} className="font-medium text-amber-200 hover:underline">Escribir qué es</button></p>}

      <div>
        <label htmlFor={`notas-${item.id}`} className={`block ${head}`}>Mis notas</label>
        <textarea id={`notas-${item.id}`} rows={3} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Lo que voy descubriendo"
          onBlur={() => { if (notes !== (item.notes ?? "")) onSave({ notes }) }} className={field} />
      </div>

      <div className="flex flex-wrap gap-2">
        {!isTable && <button onClick={() => onSave({ done_at: item.done_at ? null : new Date().toISOString() })} className={item.done_at ? btnSoft : btnMain}>{item.done_at ? "Volver a pendiente" : "Marcar terminado"}</button>}
        <button onClick={() => { setPicking(p => !p); setMsg("") }} aria-expanded={picking} className={`${btnSoft} flex items-center gap-2`}><CalendarPlus size={15} /> Pasar a la semana</button>
        {onAddChild && <button onClick={onAddChild} className={btnSoft}>Agregar subpaso</button>}
      </div>
      {picking && (
        <div><p className="text-[13px] text-zinc-400 mb-2">¿Qué día?</p>
          <div className="flex flex-wrap gap-2">{next.map((d, i) => (
            <button key={i} onClick={() => toWeek(d)} className="h-10 px-3 rounded-lg border border-zinc-600 text-[13px] text-zinc-200 hover:border-amber-400">{i === 0 ? "hoy" : `${DAYS[d.getDay()].slice(0, 3)} ${d.getDate()}`}</button>
          ))}</div></div>
      )}
      {msg && <p role="status" className="text-sm text-zinc-300">{msg}</p>}
    </article>
  )
}

function SheetForm({ plan, item, onSave, onCancel }: { plan: Plan; item: Milestone; onSave: (d: ItemPatch) => Promise<void>; onCancel: () => void }) {
  const [title, setTitle] = useState(item.title)
  const [about, setAbout] = useState(item.about ?? "")
  const [doneWhen, setDoneWhen] = useState(item.done_when ?? "")
  const [material, setMaterial] = useState((item.material ?? []).join("\n"))
  const [due, setDue] = useState<string | null>(item.due_date ?? null)
  const [section, setSection] = useState(item.section ?? "")
  const [skip, setSkip] = useState<string[]>(plan.columns.filter(c => item.checks?.[c.key] === "na").map(c => c.key))
  const isTable = plan.kind === "table"
  const lab = "block text-[13px] font-medium text-zinc-300 space-y-1"

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    const d: ItemPatch = {
      title: title.trim(), about: about.trim(), done_when: doneWhen.trim(), due_date: due,
      material: material.split("\n").map(s => s.trim()).filter(Boolean),
    }
    if (isTable) {
      const checks = { ...(item.checks ?? {}) }
      for (const c of plan.columns) {
        if (skip.includes(c.key)) checks[c.key] = "na"
        else if (checks[c.key] === "na") delete checks[c.key]
      }
      d.checks = checks
      d.section = section.trim() || null
    }
    onSave(d)
  }
  return (
    <form onSubmit={submit} className="gc p-5 md:p-7 space-y-4">
      <label className={lab}>Nombre<input autoFocus value={title} onChange={e => setTitle(e.target.value)} className={field} /></label>
      {isTable && <label className={lab}>Grupo<input value={section} onChange={e => setSection(e.target.value)} className={field} /></label>}
      <label className={lab}>Qué es<textarea rows={3} value={about} onChange={e => setAbout(e.target.value)} className={field} /></label>
      <label className={lab}>Está terminado cuando<textarea rows={2} value={doneWhen} onChange={e => setDoneWhen(e.target.value)} className={field} /></label>
      <label className={lab}>Material, uno por renglón<textarea rows={3} value={material} onChange={e => setMaterial(e.target.value)} className={field} /></label>
      <div className={lab}><span>Para cuándo</span><DateInput value={due} onChange={setDue} /></div>
      {isTable && (
        <fieldset><legend className="text-[13px] font-medium text-zinc-300 mb-1">No lleva</legend>
          <div className="flex flex-wrap gap-x-5">{plan.columns.map(c => (
            <label key={c.key} className="flex items-center gap-2 min-h-10 text-[15px] text-zinc-200">
              <input type="checkbox" checked={skip.includes(c.key)} onChange={() => setSkip(s => s.includes(c.key) ? s.filter(k => k !== c.key) : [...s, c.key])} className="w-[18px] h-[18px] accent-[#EF9F27]" />{c.label}</label>
          ))}</div></fieldset>
      )}
      <div className="flex gap-2"><button type="submit" disabled={!title.trim()} className={btnMain}>Guardar</button><button type="button" onClick={onCancel} className={btnSoft}>Cancelar</button></div>
    </form>
  )
}
