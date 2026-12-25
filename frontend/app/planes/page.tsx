"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import useSWR from "swr"
import WeekCard, { btnSoft } from "@/components/week-card"
import ClientOnly from "@/components/client-only"
import PlanForm from "@/components/plan-form"
import EmptyState from "@/components/empty-state"
import { useGoals } from "@/lib/swr-hooks"
import { nextStep } from "@/lib/milestones"
import { getPlans, getPlanItems, createPlan, countChecked, nextRow, longDate, shortDate, type Plan } from "@/lib/plans"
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

  const active = plans.filter(p => p.status === "active")
  const waiting = plans.filter(p => p.status === "waiting")
  const done = plans.filter(p => p.status === "done")
  const today = isoDate(new Date())
  // Fechas de las metas y de sus hitos, juntas.
  const soon = goals.flatMap(g => [
    ...(g.deadline ? [{ key: `m${g.id}`, date: g.deadline, text: g.title }] : []),
    ...(g.checkpoints ?? []).filter(c => c.date && !c.done_at).map(c => ({ key: `h${g.id}-${c.id}`, date: c.date!, text: c.text })),
  ]).filter(d => d.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5)
  const [week] = useState(() => isoDate(new Date(Date.now() + 6 * 86400000)))
  const { data: coming = [] } = useSWR(["week", today, week], () => getWeekItems(today, week), { revalidateOnFocus: false })
  const daysOf = (p: Plan) => [...new Set(coming.filter(i => i.plan_id === p.id && !i.done_at).map(i => DAYS[new Date(i.date + "T00:00:00").getDay()]))]
  const [limit] = useState(() => isoDate(new Date(Date.now() + 10 * 86400000)))

  return (
    <div className="max-w-6xl px-4 py-6 md:px-8 md:py-8 flex flex-col gap-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-zinc-100 leading-tight">Planes</h1>
          <p className="text-sm text-zinc-400 mt-1">Cómo se llega, con todo el detalle.</p>
        </div>
        {!creating && <button onClick={() => setCreating(true)} className={btnSoft}>Nuevo plan</button>}
      </div>

      {creating && (
        <PlanForm goals={goals.filter(g => !plans.some(p => p.goal_id === g.id && p.root_id == null))} onCancel={() => setCreating(false)}
          onSave={async d => { const p = await createPlan({ ...d, ord: plans.length }); await mutate(); router.push(`/planes/${p.id}`) }} />
      )}

      <WeekCard plans={plans} />

      {error && <p className="text-sm text-red-400">No se pudieron cargar los planes.</p>}
      {isLoading && <p className="text-sm text-zinc-400">Cargando…</p>}
      {!isLoading && !error && plans.length === 0 && !creating && (
        <EmptyState title="Todavía no tienes planes" text="Un plan separa una meta en pasos con su explicación, o en una tabla si repites lo mismo muchas veces."
          action="Crear el primero" onAction={() => setCreating(true)} />
      )}

      {plans.length > 0 && (
        <div className="grid lg:grid-cols-[minmax(0,1fr)_280px] gap-6 items-start">
          <section className="space-y-3">
            <h2 className="text-[15px] font-semibold text-zinc-300">Planes activos</h2>
            {active.map(p => <PlanCard key={p.id} plan={p} days={daysOf(p)} />)}
            {!active.length && <p className="text-[15px] text-zinc-400">No hay ninguno activo.</p>}
          </section>
          <div className="space-y-6">
            {soon.length > 0 && (
              <section>
                <h2 className="text-[15px] font-semibold text-zinc-300 mb-1.5">Próximas fechas</h2>
                <ul className="text-sm">
                  {soon.map(g => (
                    <li key={g.key} className="grid grid-cols-[60px_minmax(0,1fr)] gap-2 py-2">
                      <span className={`font-semibold ${g.date <= limit ? "text-red-400" : "text-zinc-100"}`}>{shortDate(g.date)}</span>
                      <span className="text-zinc-200 leading-snug">{g.text}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {waiting.length > 0 && <PlanList title="En espera" plans={waiting} />}
            {done.length > 0 && <PlanList title="Terminados" plans={done} />}
          </div>
        </div>
      )}
    </div>
  )
}

function PlanList({ title, plans }: { title: string; plans: Plan[] }) {
  return (
    <section>
      <h2 className="text-[15px] font-semibold text-zinc-300 mb-1.5">{title}</h2>
      <ul>{plans.map(p => (
        <li key={p.id}><Link href={`/planes/${p.id}`} className="block py-2 text-sm text-zinc-100 hover:text-amber-200">
          {p.title}{p.status === "waiting" && p.wait_note && <span className="block text-[13px] text-zinc-400">{p.wait_note}</span>}
        </Link></li>
      ))}</ul>
    </section>
  )
}

function PlanCard({ plan, days }: { plan: Plan; days: string[] }) {
  const { data: items } = useSWR(["plan-items", plan.id], () => getPlanItems(plan), { revalidateOnFocus: false })
  let progress: React.ReactNode = null, next: string | undefined
  if (items && plan.kind === "table") {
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
