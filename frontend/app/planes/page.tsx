"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import useSWR from "swr"
import { btnSoft } from "@/components/week-card"
import ClientOnly from "@/components/client-only"
import PlanForm from "@/components/plan-form"
import EmptyState from "@/components/empty-state"
import { useGoals } from "@/lib/swr-hooks"
import { nextStep } from "@/lib/milestones"
import { getPlans, getPlanItems, createPlan, countChecked, nextRow, longDate, readMd, type Plan } from "@/lib/plans"
import { nextSection, parsePlan } from "@/lib/plan-md"
import { isoDate } from "@/lib/api"
import { getWeekItems } from "@/lib/week"

const DAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"]

export default function PlanesPage() {
  return <ClientOnly><Planes /></ClientOnly>
}

function Planes() {
  const router = useRouter()
  const { data: plans = [], error, isLoading, mutate } = useSWR("plans", getPlans, { revalidateOnFocus: false })
  const { data: goals = [] } = useGoals()
  const [creating, setCreating] = useState(false)
  const [md, setMd] = useState<{ title: string; body: string } | undefined>()
  const [fileErr, setFileErr] = useState("")
  const fileRef = useRef<HTMLInputElement>(null)

  async function pickFile(f?: File) {
    if (!f) return
    try {
      const body = await readMd(f)
      setMd({ title: parsePlan(body).title || f.name.replace(/\.[^.]+$/, ""), body }); setFileErr(""); setCreating(true)
    } catch (e) { setFileErr((e as Error).message) }
  }
  const stop = () => { setCreating(false); setMd(undefined) }

  const active = plans.filter(p => p.status === "active")
  const waiting = plans.filter(p => p.status === "waiting")
  const done = plans.filter(p => p.status === "done")
  const today = isoDate(new Date())
  const [week] = useState(() => isoDate(new Date(Date.now() + 6 * 86400000)))
  const { data: coming = [] } = useSWR(["week", today, week], () => getWeekItems(today, week), { revalidateOnFocus: false })
  const daysOf = (p: Plan) => [...new Set(coming.filter(i => i.plan_id === p.id && !i.done_at).map(i => DAYS[new Date(i.date + "T00:00:00").getDay()]))]

  return (
    <div className="max-w-6xl px-4 py-6 md:px-8 md:py-8 flex flex-col gap-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-zinc-100 leading-tight">Planes</h1>
          <p className="text-sm text-zinc-400 mt-1">Cómo se llega, con todo el detalle.</p>
        </div>
        {!creating && <div className="flex flex-wrap justify-end gap-2">
          <button onClick={() => fileRef.current?.click()} className={btnSoft}>Cargar .md</button>
          <button onClick={() => setCreating(true)} className={btnSoft}>Nuevo plan</button>
          <input ref={fileRef} type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" aria-label="Archivo .md del plan" className="hidden" onChange={e => { pickFile(e.target.files?.[0]); e.target.value = "" }} />
        </div>}
      </div>

      {fileErr && <p role="alert" className="text-sm text-red-400">{fileErr}</p>}
      {creating && (
        <PlanForm md={md} goals={goals.filter(g => !plans.some(p => p.goal_id === g.id && p.root_id == null))} onCancel={stop}
          onSave={async d => { const p = await createPlan({ ...d, ord: plans.length }); await mutate(); router.push(`/planes/${p.id}`) }} />
      )}

      {error && <p className="text-sm text-red-400">No se pudieron cargar los planes.</p>}
      {isLoading && <p className="text-sm text-zinc-400">Cargando…</p>}
      {!isLoading && !error && plans.length === 0 && !creating && (
        <EmptyState title="Todavía no tienes planes" text="Un plan separa una meta en pasos con su explicación, o en una tabla si repites lo mismo muchas veces."
          action="Crear el primero" onAction={() => setCreating(true)} />
      )}

      {plans.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[15px] font-semibold text-zinc-300">Planes activos</h2>
          {active.map(p => <PlanCard key={p.id} plan={p} days={daysOf(p)} />)}
          {!active.length && <p className="text-[15px] text-zinc-400">No hay ninguno activo.</p>}
        </section>
      )}
      {waiting.length > 0 && <PlanList title="En espera" plans={waiting} />}
      {done.length > 0 && <PlanList title="Terminados" plans={done} />}
    </div>
  )
}

function PlanList({ title, plans }: { title: string; plans: Plan[] }) {
  return (
    <section>
      <h2 className="text-[15px] font-semibold text-zinc-300 mb-1.5">{title}</h2>
      <ul>{plans.map(p => (
        <li key={p.id}><Link href={`/planes/${p.id}`} className="block py-2 text-sm text-zinc-100 hover:text-amber-200">
          {p.title}{p.status === "waiting" && p.wait_note && <span className="text-zinc-400">, {p.wait_note}</span>}
        </Link></li>
      ))}</ul>
    </section>
  )
}

function PlanCard({ plan, days }: { plan: Plan; days: string[] }) {
  const { data: items } = useSWR(plan.kind === "doc" ? null : ["plan-items", plan.id], () => getPlanItems(plan), { revalidateOnFocus: false })
  let progress: React.ReactNode = null, next: string | undefined
  if (plan.kind === "doc") {
    const doc = parsePlan(plan.body)
    next = nextSection(doc)?.title
    progress = doc.total > 0 && (
      <>
        <div className="h-2.5 rounded-md bg-zinc-700 mt-4 overflow-hidden" aria-hidden><div className="h-full bg-amber-400" style={{ width: `${doc.done / doc.total * 100}%` }} /></div>
        <p className="text-[13px] text-zinc-400 mt-2">{doc.done} de {doc.total} tareas hechas</p>
      </>
    )
  } else if (items && plan.kind === "table") {
    const row = nextRow(plan, items)
    next = row ? row.item.title : undefined
    progress = (
      <p className="flex flex-wrap gap-x-7 gap-y-1 mt-3 text-sm text-zinc-400">
        {plan.columns.map(c => {
          const of = items.filter(i => i.checks?.[c.key] !== "na").length
          return <span key={c.key}>{c.label} <b className="text-xl text-zinc-100 tabular-nums ml-1">{countChecked(items, c.key)}</b> de {of}</span>
        })}
      </p>
    )
  } else if (items) {
    const roots = items.filter(i => i.parent_id == null || i.parent_id === plan.root_id)
    const now = roots.findIndex(r => !r.done_at)
    next = nextStep(items)?.title
    progress = roots.length > 0 && (
      <>
        <div className="flex gap-1.5 mt-4" aria-hidden>
          {roots.map((r, i) => <span key={r.id} className={`h-2.5 flex-1 rounded-md ${r.done_at ? "bg-amber-400" : i === now ? "border-2 border-amber-600" : "bg-zinc-700"}`} />)}
        </div>
        <p className="text-[13px] text-zinc-400 mt-2">{now === -1 ? `Las ${roots.length} etapas están hechas` : `Etapa ${now + 1} de ${roots.length}: ${roots[now].title}`}</p>
      </>
    )
  }
  return (
    <Link href={`/planes/${plan.id}`} className="gc block p-5 hover:border-zinc-600 transition-colors">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="text-[17px] font-semibold text-zinc-100">{plan.title}</span>
        <span className="text-[13px] text-zinc-400">{plan.pace || (plan.end_date && `hasta el ${longDate(plan.end_date)}`)}</span>
      </div>
      {progress}
      {next && (
        <p className="flex flex-wrap justify-between gap-x-4 text-sm mt-3 text-zinc-100">
          <span><span className="text-zinc-400">Sigue:</span> {next}</span>
          {days.length > 0 && <span className="text-zinc-400">{days.length > 1 ? `${days.slice(0, -1).join(", ")} y ${days[days.length - 1]}` : days[0]}</span>}
        </p>
      )}
      {items && items.length === 0 && <p className="text-sm mt-2 text-zinc-400">Todavía sin pasos.</p>}
    </Link>
  )
}
