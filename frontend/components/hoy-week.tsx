"use client"

import { useState } from "react"
import useSWR from "swr"
import { WeekSteps } from "@/components/week-card"
import { isoDate } from "@/lib/api"
import { weekStart } from "@/lib/review"
import { getWeekItems, updateWeekItem, spareFor, type WeekItem } from "@/lib/week"

const DAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"]

// En Hoy (celular): lo que toca ese día según la semana armada en Planes.
export default function HoyWeek({ date }: { date: string }) {
  const sunday = weekStart(new Date(date + "T00:00:00")); sunday.setDate(sunday.getDate() + 6)
  const end = isoDate(sunday)
  const { data: week = [], mutate } = useSWR(["week", date, end], () => getWeekItems(date, end), { revalidateOnFocus: false })
  const data = week.filter(i => i.date === date)
  const spare = spareFor(week, date)
  const [err, setErr] = useState("")
  if (!data.length) return null
  async function patch(item: WeekItem, d: Partial<WeekItem>) {
    mutate(prev => prev?.map(i => i.id === item.id ? { ...i, ...d } : i), { revalidate: false })
    try { await updateWeekItem(item.id, d); setErr("") } catch { setErr("No se pudo guardar. Prueba de nuevo.") }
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
      {spare && (
        <details className="rounded-xl bg-amber-400/10 px-3.5 py-2.5">
          <summary className="cursor-pointer text-[15px] text-zinc-100"><span className="font-semibold text-amber-200">Si te sobra tiempo:</span> adelanta lo del {DAYS[new Date(spare.date + "T00:00:00").getDay()]}, {spare.title}</summary>
          <WeekSteps item={spare} onChange={d => patch(spare, d)} />
        </details>
      )}
      {err && <p className="text-sm text-red-400">{err}</p>}
    </section>
  )
}
