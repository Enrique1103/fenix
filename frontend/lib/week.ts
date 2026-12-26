// La semana: qué toca cada día, con sus pasos concretos.
import { supabase } from "./supabase"
import { markTasks } from "./plan-md"
import { getPlanBody, savePlanBody } from "./plans"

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

/** Guarda lo marcado en un día y, si viene de un plan en .md, lo marca también ahí. */
export async function saveWeekItem(item: WeekItem, data: Partial<Omit<WeekItem, "id">>): Promise<boolean> {
  await updateWeekItem(item.id, data)
  if (item.plan_id == null || !data.steps?.length) return false
  const body = await getPlanBody(item.plan_id)
  const next = markTasks(body, item.title, data.steps)
  if (next === body) return false
  await savePlanBody(item.plan_id, next)
  return true
}
/** Al marcar en el plan, lo marca en los días que tienen esa sección. */
export async function syncWeekSteps(planId: number, title: string, marks: WeekStep[]): Promise<void> {
  const rows = check(await supabase.from("week_items").select("*").eq("plan_id", planId).eq("title", title)) as WeekItem[]
  for (const r of rows) {
    const steps = r.steps.map(s => ({ ...s, done: marks.find(m => m.t === s.t)?.done ?? s.done }))
    if (!steps.some((s, i) => s.done !== r.steps[i].done)) continue
    await updateWeekItem(r.id, { steps, done_at: steps.every(s => s.done) ? r.done_at ?? new Date().toISOString() : null })
  }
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
