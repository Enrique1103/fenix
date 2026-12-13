"use client"

import Link from "next/link"
import useSWR from "swr"
import { Target, Star, ArrowRight } from "lucide-react"
import { useGoals } from "@/lib/swr-hooks"
import { getMilestones, nextStep, type Milestone } from "@/lib/milestones"

// Arriba de Hoy: "Mis metas" (para releerlas cada mañana) y el próximo paso de la meta foco.
export default function HoyGoals() {
  const { data: goals = [] } = useGoals()
  const focus = goals.find(g => g.is_focus)
  const { data: steps = [] } = useSWR<Milestone[]>(focus ? ["milestones", focus.id] : null,
    () => getMilestones(focus!.id), { revalidateOnFocus: false })
  if (goals.length === 0) return null

  const ordered = [...goals].sort((a, b) => Number(!!b.is_focus) - Number(!!a.is_focus))
  const step = nextStep(steps)

  return (
    <section className="gc rounded-2xl p-4 mb-4 space-y-3">
      <div>
        <h2 className="text-sm font-semibold text-zinc-200 flex items-center gap-1.5">
          <Target size={14} className="text-amber-400" /> Mis metas
        </h2>
        <ul className="mt-2 space-y-1.5">
          {ordered.map(g => (
            <li key={g.id} className={`text-[15px] leading-snug flex items-start gap-2 ${g.is_focus ? "text-amber-300 font-semibold" : "text-zinc-200"}`}>
              {g.is_focus
                ? <Star size={13} className="mt-1 shrink-0 text-amber-400" fill="currentColor" aria-label="Meta foco" />
                : <span className="mt-2 w-1.5 h-1.5 rounded-full bg-zinc-600 shrink-0" />}
              <span className="min-w-0 break-words">{g.title}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="border-t border-zinc-700/60 pt-3">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">Próximo paso</p>
        {!focus ? (
          <Link href="/goals" className="mt-1 text-sm text-zinc-400 hover:text-amber-400 flex items-center gap-1">
            Marcá tu meta foco con la ⭐ en Metas <ArrowRight size={13} />
          </Link>
        ) : step ? (
          <Link href="/goals" className="mt-1 flex items-center gap-2 rounded-xl border border-amber-400/50 bg-amber-400/10 px-3 py-2 hover:bg-amber-400/15">
            <span className="w-4 h-4 rounded-full border-2 border-amber-400 shrink-0" />
            <span className="flex-1 min-w-0 text-[15px] font-semibold text-zinc-100 break-words">{step.title}</span>
            <ArrowRight size={14} className="text-amber-400 shrink-0" />
          </Link>
        ) : (
          <Link href="/goals" className="mt-1 text-sm text-zinc-400 hover:text-amber-400 flex items-center gap-1">
            {steps.some(m => !m.done_at) ? "Los pasos que quedan están en espera o van después de otro." : "Agregale un paso a tu meta foco."}
            <ArrowRight size={13} />
          </Link>
        )}
      </div>
    </section>
  )
}
