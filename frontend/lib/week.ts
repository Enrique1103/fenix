// La semana: qué toca cada día, con sus pasos concretos.
import { supabase } from "./supabase"

export interface WeekStep { t: string; done: boolean }
export interface WeekItem {
  id: number
  date: string
  title: string
  note: string
  label: string
  steps: WeekStep[]
  plan_id: number | null
  milestone_id: number | null
  done_at: string | null
  ord: number
}
export type WeekDraft = Pick<WeekItem, "date" | "title"> & Partial<Omit<WeekItem, "id" | "date" | "title">>

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

export async function getWeekItems(from: string, to: string): Promise<WeekItem[]> {
  return check(await supabase.from("week_items").select("*").gte("date", from).lte("date", to).order("date").order("ord").order("id")) as WeekItem[]
}
export async function createWeekItem(data: WeekDraft): Promise<void> {
  check(await supabase.from("week_items").insert(data))
}
export async function updateWeekItem(id: number, data: Partial<Omit<WeekItem, "id">>): Promise<void> {
  check(await supabase.from("week_items").update(data).eq("id", id))
}
export async function deleteWeekItem(id: number): Promise<void> {
  check(await supabase.from("week_items").delete().eq("id", id))
}

/** Marca un paso. Lo del día queda hecho cuando están todos. */
export function toggleStep(item: WeekItem, index: number): Pick<WeekItem, "steps" | "done_at"> {
  const steps = item.steps.map((s, i) => i === index ? { ...s, done: !s.done } : s)
  return { steps, done_at: steps.every(s => s.done) ? item.done_at ?? new Date().toISOString() : null }
}
/** Marca o desmarca todo lo del día de una vez. */
export function toggleAll(item: WeekItem): Pick<WeekItem, "steps" | "done_at"> {
  const done = !item.done_at
  return { steps: item.steps.map(s => ({ ...s, done })), done_at: done ? new Date().toISOString() : null }
}

/**
 * Qué adelantar si sobra tiempo ese día: lo próximo sin hacer del mismo plan y, si no hay,
 * de otro plan. Solo cuenta lo que es de un plan: una clase de manejo o la mudanza tienen su día.
 */
export function spareFor(items: WeekItem[], date: string): WeekItem | null {
  const later = items.filter(i => i.date > date && i.plan_id != null && !i.done_at)
  const mine = new Set(items.filter(i => i.date === date).map(i => i.plan_id))
  return later.find(i => mine.has(i.plan_id)) ?? later[0] ?? null
}
