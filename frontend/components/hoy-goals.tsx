"use client"

import Link from "next/link"
import useSWR from "swr"
import { ArrowRight } from "lucide-react"
import { useGoals } from "@/lib/swr-hooks"
import { getMilestones, nextStep, type Milestone } from "@/lib/milestones"

// En Hoy, debajo de los hábitos: el próximo paso de la meta foco.
export default function HoyGoals() {
  const { data: goals = [] } = useGoals()
  const focus = goals.find(g => g.is_focus)
  const { data: steps = [] } = useSWR<Milestone[]>(focus ? ["milestones", focus.id] : null,
    () => getMilestones(focus!.id), { revalidateOnFocus: false })
  if (goals.length === 0) return null

  const step = nextStep(steps)

  return (
    <section className="gc rounded-2xl p-4 mb-4">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">Próximo paso</p>
        {!focus ? (
          <Link href="/goals" className="mt-1 text-sm text-zinc-400 hover:text-amber-400 flex items-center gap-1">
            Marca tu meta foco con la ⭐ en Metas <ArrowRight size={13} />
          </Link>
        ) : step ? (
          <Link href="/goals" className="mt-1 flex items-center gap-2 rounded-xl border border-amber-400/50 bg-amber-400/10 px-3 py-2 hover:bg-amber-400/15">
            <span className="w-4 h-4 rounded-full border-2 border-amber-400 shrink-0" />
            <span className="flex-1 min-w-0 text-[15px] font-semibold text-zinc-100 break-words">{step.title}</span>
            <ArrowRight size={14} className="text-amber-400 shrink-0" />
          </Link>
        ) : (
          <Link href="/goals" className="mt-1 text-sm text-zinc-400 hover:text-amber-400 flex items-center gap-1">
            {steps.length > 0 ? "Hiciste todos los pasos de tu meta foco 🎉" : "Agrégale un paso a tu meta foco."}
            <ArrowRight size={13} />
          </Link>
        )}
      </div>
    </section>
  )
}
