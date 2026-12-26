"use client"

import { useState } from "react"
import useSWR, { useSWRConfig } from "swr"
import { WeekSteps } from "@/components/week-card"
import { getWeekItems, saveWeekItem, type WeekItem } from "@/lib/week"

// En Hoy (celular): lo que toca ese día según la semana armada en Planes.
export default function HoyWeek({ date }: { date: string }) {
  const { data = [], mutate } = useSWR(["week", date, date], () => getWeekItems(date, date), { revalidateOnFocus: false })
  const { mutate: globalMutate } = useSWRConfig()
  const [err, setErr] = useState("")
  if (!data.length) return null
  async function patch(item: WeekItem, d: Partial<WeekItem>) {
    mutate(prev => prev?.map(i => i.id === item.id ? { ...i, ...d } : i), { revalidate: false })
    try { if (await saveWeekItem(item, d)) globalMutate("plans"); setErr("") } catch { setErr("No se pudo guardar. Prueba de nuevo.") }
    mutate()
  }
  return (
    <section className="gc rounded-2xl p-4 mb-4 space-y-4">
      {data.map(item => (
        <div key={item.id}>
          <p className="text-[13px] font-semibold text-amber-200">Lo de este día{item.label && `, ${item.label}`}</p>
          <p className="text-[17px] font-bold text-zinc-100 leading-snug mt-0.5">{item.title}</p>
          {item.note && <p className="text-[13px] text-zinc-400 mt-0.5">{item.note}</p>}
          <div className="mt-1"><WeekSteps item={item} onChange={d => patch(item, d)} /></div>
        </div>
      ))}
      {err && <p className="text-sm text-red-400">{err}</p>}
    </section>
  )
}
