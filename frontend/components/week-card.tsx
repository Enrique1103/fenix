"use client"

import { useMemo, useState } from "react"
import useSWR from "swr"
import { Check, ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from "lucide-react"
import { isoDate } from "@/lib/api"
import { weekStart } from "@/lib/review"
import { getPlans, longDate, type Plan } from "@/lib/plans"
import {
  getWeekItems, createWeekItem, updateWeekItem, deleteWeekItem, toggleStep, toggleAll, spareFor,
  type WeekItem, type WeekDraft,
} from "@/lib/week"

const DAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]

export const field = "w-full rounded-xl bg-zinc-900 border border-zinc-600 px-3 py-2 text-[15px] text-zinc-100 outline-none focus:border-amber-400"
export const btnMain = "h-10 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#412402] text-sm font-semibold disabled:opacity-50"
export const btnSoft = "h-10 px-4 rounded-xl border border-zinc-600 text-sm font-semibold text-zinc-200 hover:bg-zinc-900"

function plus(d: Date, n: number) { const r = new Date(d); r.setDate(r.getDate() + n); return r }

/** "Esta semana": siete días, una cosa principal en cada uno, y al tocar un día sus pasos. */
export default function WeekCard() {
  const { data: plans = [] } = useSWR("plans", getPlans, { revalidateOnFocus: false })
  const today = useMemo(() => { const t = new Date(); t.setHours(0, 0, 0, 0); return t }, [])
  const thisWeek = useMemo(() => weekStart(today), [today])
  // null = todavía no movió las flechas: se abre en esta semana, o en la próxima si esta no tiene nada.
  const [picked, setPicked] = useState<Date | null>(null)
  const [daySel, setDaySel] = useState<string | null>(null)
  const [form, setForm] = useState<{ item?: WeekItem; date: string } | null>(null)
  const [err, setErr] = useState("")

  const nextWeek = plus(thisWeek, 7)
  const { data: peek } = useSWR(["week", isoDate(thisWeek), isoDate(plus(thisWeek, 13))],
    () => getWeekItems(isoDate(thisWeek), isoDate(plus(thisWeek, 13))), { revalidateOnFocus: false })
  const startNext = !!peek && !peek.some(i => i.date < isoDate(nextWeek)) && peek.length > 0
  const start = picked ?? (startNext ? nextWeek : thisWeek)
  const from = isoDate(start), to = isoDate(plus(start, 6))
  const { data: items = [], mutate, error, isLoading } = useSWR(["week", from, to], () => getWeekItems(from, to), { revalidateOnFocus: false })

  const dates = Array.from({ length: 7 }, (_, i) => isoDate(plus(start, i)))
  const todayIso = isoDate(today)
  const sel = daySel && dates.includes(daySel) ? daySel : dates.includes(todayIso) ? todayIso : dates[0]
  const of = (d: string) => items.filter(i => i.date === d)
  const planned = dates.filter(d => of(d).length > 0)
  const doneDays = planned.filter(d => of(d).every(i => i.done_at)).length

  async function run(fn: () => Promise<unknown>) {
    try { await fn(); setErr("") } catch { setErr("No se pudo guardar. Prueba de nuevo.") }
    await mutate()
  }
  function patch(item: WeekItem, data: Partial<WeekItem>) {
    mutate(prev => prev?.map(i => i.id === item.id ? { ...i, ...data } : i), { revalidate: false })
    return run(() => updateWeekItem(item.id, data))
  }
  function move(days: number) { setPicked(plus(start, days)); setDaySel(null); setForm(null) }

  const title = from === isoDate(thisWeek) ? "Esta semana" : from === isoDate(nextWeek) ? "La próxima semana" : "Semana"
  const selIndex = dates.indexOf(sel)
  const spare = spareFor(items, sel)
  const dayDone = of(sel).length > 0 && of(sel).every(i => i.done_at)

  return (
    <section aria-label={title} className="gc p-4 md:p-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-3.5">
        <h2 className="text-lg font-bold text-zinc-100">{title}</h2>
        <span className="text-sm text-zinc-400">{longDate(from)} al {longDate(to)}</span>
        <span className="flex-1" />
        {planned.length > 0 && (
          <span className="text-sm font-semibold text-amber-200">{doneDays} de {planned.length} {planned.length === 1 ? "día cumplido" : "días cumplidos"}</span>
        )}
        <span className="flex">
          <button onClick={() => move(-7)} aria-label="Semana anterior" className="w-9 h-9 grid place-items-center rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900"><ChevronLeft size={18} /></button>
          <button onClick={() => move(7)} aria-label="Semana siguiente" className="w-9 h-9 grid place-items-center rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900"><ChevronRight size={18} /></button>
        </span>
      </div>

      <div className="overflow-x-auto -mx-1 px-1 py-1">
        <div className="grid grid-cols-7 gap-2 min-w-[760px]">
          {dates.map((d, i) => {
            const list = of(d)
            const main = list.find(x => !x.done_at) ?? list[0]
            const done = list.length > 0 && list.every(x => x.done_at)
            const on = d === sel
            return (
              <button key={d} onClick={() => { setDaySel(d); setForm(null) }} aria-pressed={on}
                className={`text-left rounded-xl border p-3 min-h-[132px] flex flex-col gap-2 transition-colors
                  ${on ? "week-day-on" : "bg-zinc-900 border-zinc-700 hover:border-zinc-600"}`}>
                <span className={`flex items-center justify-between w-full text-[13px] ${on ? "opacity-80" : "text-zinc-400"}`}>
                  <span className={d === todayIso ? "font-semibold" : ""}>{d === todayIso ? "Hoy" : DAYS[i]}</span>
                  {done ? <Check size={15} strokeWidth={3} className="text-green-500" aria-label="Cumplido" /> : <span className="font-semibold tabular-nums">{Number(d.slice(8))}</span>}
                </span>
                <span className={`flex-1 text-sm font-semibold leading-snug break-words ${on ? "" : "text-zinc-100"} ${done ? "line-through opacity-70" : ""}`}>{main?.title}</span>
                <span className={`text-xs ${on ? "opacity-80" : "text-zinc-400"}`}>
                  {main?.label}{list.length > 1 && `${main?.label ? " y " : ""}${list.length - 1} más`}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="mt-4 pt-4 border-t border-zinc-700 space-y-5">
        {of(sel).map(item => form?.item?.id === item.id ? null : (
          <div key={item.id} className="grid md:grid-cols-[260px_minmax(0,1fr)] gap-x-7 gap-y-2">
            <div>
              <p className="text-[13px] text-zinc-400">{DAYS[selIndex]} {Number(sel.slice(8))}{item.label && `, ${item.label}`}</p>
              <p className="text-lg font-bold leading-tight text-zinc-100 mt-1 break-words">{item.title}</p>
              {item.note && <p className="text-[13px] leading-relaxed text-zinc-400 mt-1.5">{item.note}</p>}
              <div className="flex gap-1 mt-2 -ml-2">
                <button onClick={() => setForm({ item, date: item.date })} className="flex items-center gap-1.5 px-2 h-9 rounded-lg text-[13px] text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900"><Pencil size={13} /> Editar o mover</button>
                <button onClick={() => { if (window.confirm(`¿Quitar "${item.title}" de la semana?`)) run(() => deleteWeekItem(item.id)) }}
                  aria-label={`Quitar ${item.title}`} className="px-2 h-9 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-zinc-900"><Trash2 size={14} /></button>
              </div>
            </div>
            <WeekSteps item={item} onChange={d => patch(item, d)} />
          </div>
        ))}
        {!form && of(sel).length > 0 && (spare || dayDone) && (
          <div className="rounded-xl bg-amber-400/10 px-4 py-3 text-[15px] text-zinc-100">
            {spare ? <>
              <span className="font-semibold text-amber-200">{dayDone ? "Cumpliste. ¿Te sobra tiempo?" : "Si te sobra tiempo:"}</span>{" "}
              adelanta lo del {DAYS[dates.indexOf(spare.date)].toLowerCase()},{" "}
              <button onClick={() => setDaySel(spare.date)} className="font-semibold underline underline-offset-2 text-left">{spare.title}</button>.
            </> : <><span className="font-semibold text-amber-200">Cumpliste.</span> No queda nada para adelantar esta semana. Descansa.</>}
          </div>
        )}
        {form ? (
          <WeekForm key={form.item?.id ?? "new"} item={form.item} date={form.date} dates={[...dates, ...Array.from({ length: 7 }, (_, i) => isoDate(plus(start, i + 7)))]} plans={plans}
            onCancel={() => setForm(null)}
            onSave={async d => {
              await run(() => form.item ? updateWeekItem(form.item.id, d) : createWeekItem(d))
              setForm(null); if (dates.includes(d.date)) setDaySel(d.date)
            }} />
        ) : (
          <div className="flex items-center gap-3">
            {!isLoading && !of(sel).length && <p className="text-[15px] text-zinc-400">Nada para {DAYS[selIndex].toLowerCase()} todavía.</p>}
            <button onClick={() => setForm({ date: sel })} className="flex items-center gap-1.5 text-sm font-medium text-amber-200 h-9 hover:underline"><Plus size={15} /> Agregar algo este día</button>
          </div>
        )}
        {err && <p className="text-sm text-red-400">{err}</p>}
        {error && <p className="text-sm text-red-400">No se pudo cargar la semana.</p>}
      </div>
    </section>
  )
}

/** Los pasos de lo que toca en un día. Se usa acá y en Hoy (celular). */
export function WeekSteps({ item, onChange }: { item: WeekItem; onChange: (d: Partial<WeekItem>) => void }) {
  const steps = item.steps.length ? item.steps : [{ t: "Hecho", done: !!item.done_at }]
  return (
    <div>
      {steps.map((s, i) => (
        <label key={i} className="flex items-center gap-3 min-h-11 cursor-pointer">
          <input type="checkbox" checked={s.done} onChange={() => onChange(item.steps.length ? toggleStep(item, i) : toggleAll(item))}
            className="w-5 h-5 shrink-0 accent-[#1f7f6d]" />
          <span className={`text-[15px] break-words min-w-0 ${s.done ? "line-through text-zinc-400" : "text-zinc-100"}`}>{s.t}</span>
        </label>
      ))}
    </div>
  )
}

function WeekForm({ item, date, dates, plans, onSave, onCancel }: {
  item?: WeekItem; date: string; dates: string[]; plans: Plan[]
  onSave: (d: WeekDraft) => Promise<void>; onCancel: () => void
}) {
  const [title, setTitle] = useState(item?.title ?? "")
  const [label, setLabel] = useState(item?.label ?? "")
  const [note, setNote] = useState(item?.note ?? "")
  const [day, setDay] = useState(date)
  const [steps, setSteps] = useState((item?.steps ?? []).map(s => s.t).join("\n"))
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim() || busy) return
    setBusy(true)
    // Los pasos que ya estaban conservan su marca.
    const was = new Map((item?.steps ?? []).map(s => [s.t, s.done]))
    const list = steps.split("\n").map(t => t.trim()).filter(Boolean).map(t => ({ t, done: was.get(t) ?? false }))
    await onSave({
      date: day, title: title.trim(), label: label.trim(), note: note.trim(), steps: list,
      done_at: list.length ? (list.every(s => s.done) ? item?.done_at ?? new Date().toISOString() : null) : item?.done_at ?? null,
    })
    setBusy(false)
  }
  const options = dates.includes(day) ? dates : [day, ...dates]
  return (
    <form onSubmit={submit} className="grid md:grid-cols-2 gap-3">
      <label className="text-[13px] font-medium text-zinc-300 space-y-1">Qué hay que hacer
        <input autoFocus value={title} onChange={e => setTitle(e.target.value)} className={field} /></label>
      <label className="text-[13px] font-medium text-zinc-300 space-y-1">Qué día
        <select value={day} onChange={e => setDay(e.target.value)}>
          {options.map(d => { const [y, m, n] = d.split("-").map(Number); return <option key={d} value={d}>{DAYS[(new Date(y, m - 1, n).getDay() + 6) % 7]} {longDate(d)}</option> })}
        </select></label>
      <label className="text-[13px] font-medium text-zinc-300 space-y-1">Pasos, uno por renglón
        <textarea rows={4} value={steps} onChange={e => setSteps(e.target.value)} className={field} /></label>
      <div className="space-y-3">
        <label className="block text-[13px] font-medium text-zinc-300 space-y-1">De qué es
          <input value={label} onChange={e => setLabel(e.target.value)} list="week-labels" placeholder="Integrador, Libreta…" className={field} />
          <datalist id="week-labels">{plans.filter(p => p.status === "active").map(p => <option key={p.id} value={p.title} />)}</datalist></label>
        <label className="block text-[13px] font-medium text-zinc-300 space-y-1">Aclaración
          <input value={note} onChange={e => setNote(e.target.value)} className={field} /></label>
      </div>
      <div className="flex gap-2 md:col-span-2">
        <button type="submit" disabled={!title.trim() || busy} className={btnMain}>{item ? "Guardar" : "Agregar"}</button>
        <button type="button" onClick={onCancel} className={btnSoft}>Cancelar</button>
      </div>
    </form>
  )
}
