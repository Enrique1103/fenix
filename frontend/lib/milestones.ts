// Hitos de una meta. Archivo aparte de api.ts a propósito.
import { supabase } from "./supabase"

export interface Milestone {
  id: number
  goal_id: number
  title: string
  depends_on: number | null
  done_at: string | null
  created_at: string
}

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

export async function getMilestones(goalId: number): Promise<Milestone[]> {
  return check(await supabase.from("milestones").select("id,goal_id,title,depends_on,done_at,created_at")
    .eq("goal_id", goalId).order("created_at")) as Milestone[]
}

export async function createMilestone(goalId: number, title: string, dependsOn: number | null): Promise<void> {
  check(await supabase.from("milestones").insert({ goal_id: goalId, title, depends_on: dependsOn }))
}

export async function setMilestoneDone(id: number, done: boolean): Promise<void> {
  check(await supabase.from("milestones").update({ done_at: done ? new Date().toISOString() : null }).eq("id", id))
}

export async function deleteMilestone(id: number): Promise<void> {
  check(await supabase.from("milestones").delete().eq("id", id))
}

export type MilestoneStatus = "done" | "current" | "blocked"

/** Estado de cada hito: cumplido, en curso (su previo está cumplido) o bloqueado. */
export function milestoneStatus(m: Milestone, all: Milestone[]): MilestoneStatus {
  if (m.done_at) return "done"
  const dep = m.depends_on ? all.find(x => x.id === m.depends_on) : null
  return !dep || dep.done_at ? "current" : "blocked"
}

/** Agrupa en niveles para el organigrama: nivel 0 = sin dependencia, nivel n = depende de uno del n-1. */
export function milestoneLevels(all: Milestone[]): Milestone[][] {
  const depth = new Map<number, number>()
  const byId = new Map(all.map(m => [m.id, m]))
  const d = (m: Milestone, seen: Set<number>): number => {
    if (depth.has(m.id)) return depth.get(m.id)!
    const p = m.depends_on ? byId.get(m.depends_on) : undefined
    const v = p && !seen.has(p.id) ? d(p, new Set(seen).add(m.id)) + 1 : 0
    depth.set(m.id, v)
    return v
  }
  all.forEach(m => d(m, new Set([m.id])))
  const levels: Milestone[][] = []
  all.forEach(m => { const l = depth.get(m.id)!; (levels[l] ??= []).push(m) })
  return levels.filter(Boolean)
}

/** Hitos cumplidos de todas las metas, para la pestaña Logros. */
export async function getCompletedMilestones(): Promise<{ id: number; title: string; done_at: string; goal: string }[]> {
  const rows = check(await supabase.from("milestones").select("id, title, done_at, goals(title)")
    .not("done_at", "is", null).order("done_at", { ascending: false })) as unknown as
    { id: number; title: string; done_at: string; goals: { title: string } | null }[]
  return rows.map(r => ({ id: r.id, title: r.title, done_at: r.done_at, goal: r.goals?.title ?? "" }))
}
