"use client"

import { useState } from "react"
import Link from "next/link"
import useSWR from "swr"
import ClientOnly from "@/components/client-only"
import WeekCard from "@/components/week-card"
import { useGoals } from "@/lib/swr-hooks"
import { getPlans, shortDate } from "@/lib/plans"
import { isoDate } from "@/lib/api"

export default function SemanaPage() {
  return <ClientOnly><Semana /></ClientOnly>
}

/** Qué toca cada día, qué fechas se acercan y qué planes esperan su turno. */
function Semana() {
  const { data: plans = [] } = useSWR("plans", getPlans, { revalidateOnFocus: false })
  const { data: goals = [] } = useGoals()
  const waiting = plans.filter(p => p.status === "waiting")
  const today = isoDate(new Date())
  const [limit] = useState(() => isoDate(new Date(Date.now() + 10 * 86400000)))

  // Fechas de las metas y de sus hitos, juntas.
  const soon = goals.flatMap(g => [
    ...(g.deadline ? [{ key: `m${g.id}`, date: g.deadline, text: g.title }] : []),
    ...(g.checkpoints ?? []).filter(c => c.date && !c.done_at).map(c => ({ key: `h${g.id}-${c.id}`, date: c.date!, text: c.text })),
  ]).filter(d => d.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6)

  return (
    <div className="max-w-6xl px-4 py-6 md:px-8 md:py-8 flex flex-col gap-6">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight text-zinc-100 leading-tight">Semana</h1>
        <p className="text-sm text-zinc-400 mt-1">Qué toca cada día.</p>
      </div>

      <WeekCard plans={plans} />

      <div className="grid md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-6 items-start">
        <section className="gc p-5">
          <h2 className="text-[17px] font-semibold text-zinc-100 mb-2">Próximas fechas</h2>
          {soon.length ? (
            <ul>{soon.map(d => (
              <li key={d.key} className="grid grid-cols-[64px_minmax(0,1fr)] gap-2 py-2.5 text-[15px] border-t border-zinc-700 first:border-0">
                <span className={`font-semibold ${d.date <= limit ? "text-red-400" : "text-zinc-100"}`}>{shortDate(d.date)}</span>
                <span className="text-zinc-200 leading-snug">{d.text}</span>
              </li>
            ))}</ul>
          ) : <p className="text-[15px] text-zinc-400">No hay fechas cargadas en tus metas.</p>}
        </section>
        <section className="gc p-5">
          <h2 className="text-[17px] font-semibold text-zinc-100 mb-2">En espera</h2>
          {waiting.length ? (
            <ul>{waiting.map(p => (
              <li key={p.id} className="border-t border-zinc-700 first:border-0">
                <Link href={`/planes/${p.id}`} className="block py-2.5 text-[15px] text-zinc-100 hover:underline">
                  {p.title}{p.wait_note && <span className="block text-[13px] text-zinc-400">{p.wait_note}</span>}
                </Link>
              </li>
            ))}</ul>
          ) : <p className="text-[15px] text-zinc-400">Ningún plan en espera.</p>}
        </section>
      </div>
    </div>
  )
}
