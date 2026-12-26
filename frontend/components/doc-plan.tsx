"use client"

import { useMemo, useRef, useState } from "react"
import { useSWRConfig } from "swr"
import { CalendarPlus, Check, Download, FileUp } from "lucide-react"
import Markdown from "@/components/markdown"
import { field, btnMain, btnSoft } from "@/components/week-card"
import { isoDate } from "@/lib/api"
import { keepMarks, markTasks, nextSection, parsePlan, sectionTasks } from "@/lib/plan-md"
import { getPlanBody, longDate, readMd, savePlanBody, type Plan } from "@/lib/plans"
import { createWeekItem, syncWeekSteps } from "@/lib/week"

const DAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"]

/** Un plan escrito en .md: a la izquierda sus secciones y a la derecha el texto, con las casillas para marcar. */
export default function DocPlan({ plan, onEdit }: { plan: Plan; onEdit: () => void }) {
  const { mutate } = useSWRConfig()
  const doc = useMemo(() => parsePlan(plan.body), [plan.body])
  const [picked, setPicked] = useState<number | null>(null)
  const [writing, setWriting] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)
  const [msg, setMsg] = useState("")
  const [err, setErr] = useState("")
  const sheetRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  // Se queda en la sección elegida aunque se terminen sus casillas.
  const [first] = useState(() => { const n = nextSection(doc); return n ? doc.sections.indexOf(n) : 0 })
  const at = Math.min(picked ?? first, doc.sections.length - 1)
  const cur = doc.sections[at]
  const next = nextSection(doc)
  const days = Array.from({ length: 10 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d })

  const show = (body: string) => mutate("plans", (prev?: Plan[]) => prev?.map(p => p.id === plan.id ? { ...p, body } : p), { revalidate: false })

  function toggle(text: string, done: boolean) {
    const title = cur.title, mark = [{ t: text, done }]
    show(markTasks(plan.body, title, mark))
    // De a uno y sobre lo último guardado: así no se pisa lo que se cambió desde otro lado.
    queue.current = queue.current.then(async () => {
      try {
        const body = markTasks(await getPlanBody(plan.id), title, mark)
        await savePlanBody(plan.id, body)
        await syncWeekSteps(plan.id, title, mark)
        setErr("")
      } catch { setErr("No se pudo guardar. Prueba de nuevo."); await mutate("plans") }
    })
  }
  async function replace(text: string) {
    try {
      const body = keepMarks(await getPlanBody(plan.id), text)
      await savePlanBody(plan.id, body)
      await mutate("plans"); setErr(""); setWriting(null); setPicked(null)
      return true
    } catch { setErr("No se pudo guardar. Prueba de nuevo."); return false }
  }
  async function upload(f?: File) {
    if (!f) return
    try { if (await replace(await readMd(f))) setMsg("Se cargó el archivo nuevo. Lo que ya estaba marcado sigue marcado.") }
    catch (e) { setErr((e as Error).message) }
  }
  function download() {
    const a = document.createElement("a")
    a.href = URL.createObjectURL(new Blob([plan.body], { type: "text/markdown" }))
    a.download = `${plan.title}.md`; a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  async function toWeek(d: Date) {
    setPicking(false)
    try {
      await createWeekItem({ date: isoDate(d), title: cur.title, label: plan.title, plan_id: plan.id, steps: sectionTasks(doc, cur) })
      setMsg(`Quedó para el ${DAYS[d.getDay()]} ${longDate(isoDate(d))}.`)
    } catch { setMsg("No se pudo pasar a la semana. Prueba de nuevo.") }
  }
  function open(i: number) {
    setPicked(i); setPicking(false); setMsg("")
    if (window.innerWidth < 1024) setTimeout(() => sheetRef.current?.scrollIntoView({ block: "start" }), 30)
  }

  const line = [doc.total ? `${doc.done} de ${doc.total} tareas hechas` : "", plan.end_date && `termina el ${longDate(plan.end_date)}`].filter(Boolean).join(", ")
  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[28px] font-bold tracking-tight text-zinc-100 leading-tight break-words">{plan.title}</h1>
          {line && <p className="text-sm text-zinc-300 mt-1.5">{line}</p>}
          {plan.note && <p className="text-sm text-zinc-400 mt-0.5">{plan.note}</p>}
        </div>
        {writing === null && <div className="flex flex-wrap gap-2">
          <button onClick={() => setWriting(plan.body)} className={btnSoft}>Editar texto</button>
          <button onClick={onEdit} className={btnSoft}>Editar plan</button>
        </div>}
      </header>
      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}

      {writing !== null ? (
        <form onSubmit={e => { e.preventDefault(); replace(writing) }} className="gc p-5 space-y-3">
          <label className="block text-[13px] font-medium text-zinc-300 space-y-1">Texto del plan
            <textarea autoFocus value={writing} onChange={e => setWriting(e.target.value)} rows={26} spellCheck className={`${field} font-mono !text-[13px] leading-relaxed`} /></label>
          <p className="text-[13px] text-zinc-400">Con # empieza una etapa, con ## una sección y con - [ ] una casilla. Las casillas se desmarcan desde el plan, no desde acá.</p>
          <div className="flex gap-2"><button type="submit" disabled={!writing.trim()} className={btnMain}>Guardar</button>
            <button type="button" onClick={() => setWriting(null)} className={btnSoft}>Cancelar</button></div>
        </form>
      ) : (
        <div className="grid lg:grid-cols-[340px_minmax(0,1fr)] gap-5 items-start">
          <div className="space-y-3">
            <nav aria-label="Secciones del plan" className="gc p-2.5">
              {doc.sections.map((s, i) => {
                const intro = s.title === s.chapter
                const label = s.chapter && s.chapter !== doc.sections[i - 1]?.chapter && !intro
                const full = s.total > 0 && s.done === s.total
                return (
                  <div key={i}>
                    {label && <p className="px-3 pt-4 pb-1 text-[13px] font-semibold text-amber-200">{s.chapter}</p>}
                    <button onClick={() => open(i)} aria-current={i === at}
                      className={`w-full flex items-center gap-3 rounded-xl px-3 min-h-11 py-2 text-left ${intro && s.chapter ? "mt-3" : ""} ${i === at ? "bg-amber-400/15" : "hover:bg-zinc-900"}`}>
                      <span className={`flex-1 min-w-0 break-words text-sm ${intro && s.chapter ? "font-semibold text-amber-200" : full ? "text-zinc-400" : s === next ? "font-semibold text-zinc-100" : "text-zinc-100"}`}>{s.title}</span>
                      {full ? <Check size={15} strokeWidth={3} className="shrink-0 text-green-500" aria-label="Hecha" />
                        : s.total > 0 && <span className="text-xs text-zinc-400 tabular-nums shrink-0">{s.done} de {s.total}</span>}
                    </button>
                  </div>
                )
              })}
            </nav>
            <div className="flex flex-wrap gap-x-4 px-1">
              <button onClick={() => fileRef.current?.click()} className="flex items-center gap-1.5 text-[13px] text-zinc-400 hover:text-zinc-100 min-h-9"><FileUp size={14} /> Cambiar el .md</button>
              <button onClick={download} className="flex items-center gap-1.5 text-[13px] text-zinc-400 hover:text-zinc-100 min-h-9"><Download size={14} /> Descargar</button>
              <input ref={fileRef} type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" aria-label="Archivo .md nuevo" className="hidden" onChange={e => { upload(e.target.files?.[0]); e.target.value = "" }} />
            </div>
          </div>
          {cur && (
            <article ref={sheetRef} aria-label={cur.title} className="gc p-5 md:p-7 space-y-4 scroll-mt-[var(--nav-h)]">
              <div>
                {cur.chapter && cur.chapter !== cur.title && <p className="text-[13px] text-zinc-400 mb-1">{cur.chapter}</p>}
                <h2 className="text-[22px] font-bold leading-tight text-zinc-100 break-words">{cur.title}</h2>
              </div>
              <Markdown lines={doc.lines.slice(cur.from, cur.to)} onToggle={toggle} />
              <div className="flex flex-wrap gap-2 pt-2">
                {cur.total > 0 && <button onClick={() => { setPicking(p => !p); setMsg("") }} aria-expanded={picking} className={`${btnSoft} flex items-center gap-2`}><CalendarPlus size={15} /> Pasar a la semana</button>}
                {at < doc.sections.length - 1 && <button onClick={() => open(at + 1)} className={`${btnSoft} max-w-full truncate`}>Siguiente sección</button>}
              </div>
              {picking && (
                <div><p className="text-[13px] text-zinc-400 mb-2">¿Qué día?</p>
                  <div className="flex flex-wrap gap-2">{days.map((d, i) => (
                    <button key={i} onClick={() => toWeek(d)} className="h-10 px-3 rounded-lg border border-zinc-600 text-[13px] text-zinc-200 hover:border-amber-400">{i === 0 ? "hoy" : `${DAYS[d.getDay()].slice(0, 3)} ${d.getDate()}`}</button>
                  ))}</div></div>
              )}
              {msg && <p role="status" className="text-sm text-zinc-300">{msg}</p>}
            </article>
          )}
        </div>
      )}
    </>
  )
}
