"use client"

import { useMemo, useState } from "react"
import useSWR from "swr"
import { ChevronLeft, ChevronRight, Pencil } from "lucide-react"
import ClientOnly from "@/components/client-only"
import { field, btnMain, btnSoft } from "@/components/week-card"
import { isoDate } from "@/lib/api"
import { MONTHS, daysInMonth, firstWeekdayOffset } from "@/lib/utils"
import { longDate } from "@/lib/plans"
import { getJournalMonth, getLastWeight, saveEntry, type JournalDraft } from "@/lib/journal"

const WD = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"]
const pad = (n: number) => String(n).padStart(2, "0")
const lines = (s: string) => s.split("\n").map(l => l.trim()).filter(Boolean)

export default function DiarioPage() {
  return <ClientOnly><Diario /></ClientOnly>
}

function Diario() {
  const today = useMemo(() => isoDate(new Date()), [])
  const [ym, setYm] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() + 1 } })
  const [picked, setPicked] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const n = daysInMonth(ym.y, ym.m)
  const from = `${ym.y}-${pad(ym.m)}-01`, to = `${ym.y}-${pad(ym.m)}-${n}`
  const { data: entries = [], mutate, error, isLoading } = useSWR(["journal", from], () => getJournalMonth(from, to), { revalidateOnFocus: false })
  const { data: weight, mutate: mutateWeight } = useSWR("last-weight", getLastWeight, { revalidateOnFocus: false })

  // Sin elegir un día se abre la última hoja del mes.
  const last = entries[entries.length - 1]?.date
  const day = picked ?? last ?? (today >= from && today <= to ? today : from)
  const entry = entries.find(e => e.date === day)
  const has = new Set(entries.map(e => e.date))

  function move(d: number) {
    const k = ym.y * 12 + ym.m - 1 + d
    setYm({ y: Math.floor(k / 12), m: (k % 12) + 1 }); setPicked(null); setEditing(false)
  }
  const [yy, mm, dd] = day.split("-").map(Number)
  const heading = `${WD[new Date(yy, mm - 1, dd).getDay()]} ${longDate(day)}`
  const head = "text-sm font-semibold mb-1.5"
  const navBtn = "w-9 h-9 grid place-items-center rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900"

  return (
    <div className="max-w-6xl px-4 py-6 md:px-8 md:py-8 flex flex-col gap-6">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight text-zinc-100 leading-tight">Diario</h1>
        <p className="text-sm text-zinc-400 mt-1">Lo que pasó. Se lo cuentas a Claude por audio y queda acá.</p>
      </div>
      {error && <p className="text-sm text-red-400">No se pudo cargar el diario.</p>}

      <div className="grid lg:grid-cols-[250px_minmax(0,1fr)] gap-7 items-start">
        <section aria-label="Días" className="max-w-[320px]">
          <div className="flex items-center mb-2">
            <h2 className="flex-1 text-[15px] font-semibold text-zinc-100">{MONTHS[ym.m - 1]} de {ym.y}</h2>
            <button onClick={() => move(-1)} aria-label="Mes anterior" className={navBtn}><ChevronLeft size={17} /></button>
            <button onClick={() => move(1)} aria-label="Mes siguiente" className={navBtn}><ChevronRight size={17} /></button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[13px]">
            {["L", "M", "X", "J", "V", "S", "D"].map(d => <span key={d} className="text-xs text-zinc-400 py-1">{d}</span>)}
            {Array.from({ length: firstWeekdayOffset(ym.y, ym.m) }, (_, i) => <span key={`b${i}`} />)}
            {Array.from({ length: n }, (_, i) => {
              const d = `${ym.y}-${pad(ym.m)}-${pad(i + 1)}`, on = d === day
              return <button key={d} disabled={d > today} onClick={() => { setPicked(d); setEditing(false) }} aria-pressed={on} aria-label={`${longDate(d)}${has.has(d) ? ", con hoja" : ""}`}
                className={`h-8 rounded-lg tabular-nums border ${has.has(d) ? "bg-amber-400 text-[#412402] font-bold" : "text-zinc-300 enabled:hover:bg-zinc-900 disabled:text-zinc-500"} ${on ? "border-zinc-100" : "border-transparent"}`}>{i + 1}</button>
            })}
          </div>
          <p className="text-[13px] text-zinc-400 mt-3">Los días con hoja se ven en naranja.</p>
          {weight && (
            <div className="gc p-4 mt-5"><p className="text-[13px] text-zinc-400">Último peso</p><p className="text-2xl font-bold text-zinc-100 mt-0.5">{String(weight.weight_kg).replace(".", ",")} kg</p><p className="text-[13px] text-zinc-400">{longDate(weight.date)}</p></div>
          )}
        </section>

        {editing ? (
          <EntryForm key={day} heading={heading} start={entry ?? { date: day, story: "", progress: "", pending: "", changes: "", frog: "", weight_kg: null }}
            onCancel={() => setEditing(false)} onSave={async d => { await saveEntry(d); await mutate(); mutateWeight(); setEditing(false) }} />
        ) : (
          <article className="gc p-6 md:p-8 space-y-6">
            <div className="flex items-start gap-3">
              <h2 className="flex-1 text-[22px] font-bold text-zinc-100 leading-tight">{heading}</h2>
              {entry && <button onClick={() => setEditing(true)} aria-label="Editar la hoja" title="Editar" className={navBtn}><Pencil size={15} /></button>}
            </div>
            {isLoading ? <p className="text-sm text-zinc-400">Cargando…</p> : !entry ? (
              <div className="space-y-4"><p className="text-[15px] text-zinc-400">Este día no tiene hoja.</p><button onClick={() => setEditing(true)} className={btnSoft}>Escribirla a mano</button></div>
            ) : <>
              {entry.story && <p className="text-[19px] leading-relaxed text-zinc-200 whitespace-pre-line max-w-[65ch]" style={{ fontFamily: "var(--font-serif), Georgia, serif" }}>{entry.story}</p>}
              {(entry.progress || entry.pending) && (
                <div className="grid sm:grid-cols-2 gap-7 border-t border-zinc-700 pt-5">
                  {entry.progress && <div><h3 className={`${head} text-[#1f7f6d]`}>Avanzó</h3><ul className="space-y-1.5 text-[15px] leading-normal text-zinc-100">{lines(entry.progress).map((l, i) => <li key={i}>{l}</li>)}</ul></div>}
                  {entry.pending && <div><h3 className={`${head} text-amber-200`}>Quedó pendiente</h3><ul className="space-y-1.5 text-[15px] leading-normal text-zinc-100">{lines(entry.pending).map((l, i) => <li key={i}>{l}</li>)}</ul></div>}
                </div>
              )}
              {entry.changes && <div className="border-t border-zinc-700 pt-5"><h3 className={`${head} text-zinc-300`}>Lo que cambió en Fénix</h3><p className="text-[15px] leading-relaxed text-zinc-100 whitespace-pre-line">{entry.changes}</p></div>}
              {entry.weight_kg != null && <p className="text-[15px] text-zinc-300">Peso: {String(entry.weight_kg).replace(".", ",")} kg</p>}
              {entry.frog && <div className="week-day-on rounded-xl px-5 py-4"><p className="text-[13px] font-semibold opacity-80">El sapo de mañana</p><p className="text-lg font-semibold mt-0.5">{entry.frog}</p></div>}
            </>}
          </article>
        )}
      </div>
    </div>
  )
}

function EntryForm({ start, heading, onSave, onCancel }: { start: JournalDraft; heading: string; onSave: (d: JournalDraft) => Promise<void>; onCancel: () => void }) {
  const [d, setD] = useState<JournalDraft>({ date: start.date, story: start.story, progress: start.progress, pending: start.pending, changes: start.changes, frog: start.frog, weight_kg: start.weight_kg })
  const [kg, setKg] = useState(start.weight_kg != null ? String(start.weight_kg).replace(".", ",") : "")
  const [err, setErr] = useState("")
  const [busy, setBusy] = useState(false)
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const w = kg.trim() ? Number(kg.replace(",", ".")) : null
    if (w !== null && !(w > 0 && w < 500)) { setErr("El peso no es un número válido."); return }
    setBusy(true); setErr("")
    try { await onSave({ ...d, weight_kg: w }) } catch { setErr("No se pudo guardar. Prueba de nuevo.") }
    setBusy(false)
  }
  const area = (k: "story" | "progress" | "pending" | "changes", label: string, rows: number) => (
    <label className="block text-[13px] font-medium text-zinc-300 space-y-1">{label}
      <textarea rows={rows} value={d[k]} onChange={e => setD({ ...d, [k]: e.target.value })} className={field} /></label>
  )
  return (
    <form onSubmit={submit} className="gc p-6 md:p-8 space-y-4">
      <h2 className="text-[22px] font-bold text-zinc-100">{heading}</h2>
      {area("story", "Qué pasó", 5)}
      <div className="grid sm:grid-cols-2 gap-4">{area("progress", "Qué avanzó, uno por renglón", 3)}{area("pending", "Qué quedó pendiente, uno por renglón", 3)}</div>
      {area("changes", "Lo que cambió en Fénix", 2)}
      <div className="grid sm:grid-cols-[minmax(0,1fr)_120px] gap-4">
        <label className="block text-[13px] font-medium text-zinc-300 space-y-1">El sapo de mañana<input value={d.frog} onChange={e => setD({ ...d, frog: e.target.value })} className={field} /></label>
        <label className="block text-[13px] font-medium text-zinc-300 space-y-1">Peso en kg<input inputMode="decimal" value={kg} onChange={e => setKg(e.target.value)} className={field} /></label>
      </div>
      {err && <p className="text-sm text-red-400">{err}</p>}
      <div className="flex gap-2"><button type="submit" disabled={busy} className={btnMain}>Guardar</button><button type="button" onClick={onCancel} className={btnSoft}>Cancelar</button></div>
    </form>
  )
}
