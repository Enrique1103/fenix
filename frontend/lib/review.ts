// Revisión semanal: arma el resumen de una semana (lunes a domingo) y la reflexión.
import { supabase } from "./supabase"
import { isoDate } from "./api"
import { getHabitMeta, scheduledOn, dayCounts, type HabitMeta } from "./today"
import type { Habit, HabitState } from "./types"

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

export function weekStart(d: Date): Date {
  const r = new Date(d); r.setHours(0, 0, 0, 0)
  r.setDate(r.getDate() - ((r.getDay() + 6) % 7))
  return r
}

export interface HabitWeek { id: string; name: string; isKey: boolean; days: (HabitState | "off" | null)[]; done: number; due: number; min: number }
export interface WeekSummary {
  start: string; end: string; dates: string[]
  habits: HabitWeek[]
  fenixDays: number; perfectDays: number; pct: number; prevPct: number | null
  moods: (number | null)[]; moodAvg: number | null
  tasksDone: string[]; milestonesDone: { title: string; goal: string }[]
}

function pctOf(habits: Habit[], meta: HabitMeta, dates: string[], byDate: Record<string, Record<string, HabitState>>) {
  let done = 0, due = 0
  for (const d of dates) for (const h of habits) {
    const st = byDate[d]?.[h.id]
    if (!scheduledOn(meta, h.id, d) || st === "rest") continue
    due++; if (st === "done") done++
  }
  return due ? Math.round((done / due) * 100) : null
}

export async function getWeekSummary(start: Date): Promise<WeekSummary> {
  const dates = Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setDate(d.getDate() + i); return isoDate(d) })
  const prevStart = new Date(start); prevStart.setDate(prevStart.getDate() - 7)
  const s = dates[0], e = dates[6], ps = isoDate(prevStart)
  const endTs = new Date(start); endTs.setDate(endTs.getDate() + 7)

  const [habitsRaw, meta, recRes, moodRows, taskRows, msRows] = await Promise.all([
    supabase.from("habits").select("id, name, ord, active, created_at").eq("active", true).order("ord").then(r => check(r) as Habit[]),
    getHabitMeta(),
    supabase.from("records").select("date, habit_id, state, is_min").gte("date", ps).lte("date", e),
    supabase.from("daily_mood").select("date, level").gte("date", s).lte("date", e).then(r => check(r) as { date: string; level: number }[]),
    supabase.from("tasks").select("text, done_at").gte("done_at", start.toISOString()).lt("done_at", endTs.toISOString())
      .then(r => (r.error ? [] : r.data) as { text: string; done_at: string }[]),
    supabase.from("milestones").select("title, done_at, goals(title)").gte("done_at", start.toISOString()).lt("done_at", endTs.toISOString())
      .then(r => (r.error ? [] : r.data) as unknown as { title: string; goals: { title: string } | null }[]),
  ])
  let recs: { date: string; habit_id: string; state: HabitState; is_min?: boolean }[]
  if (recRes.error) recs = check(await supabase.from("records").select("date, habit_id, state").gte("date", ps).lte("date", e)) as typeof recs
  else recs = recRes.data as typeof recs

  const byDate: Record<string, Record<string, HabitState>> = {}
  const minSet = new Set<string>()
  for (const r of recs) { (byDate[r.date] ??= {})[r.habit_id] = r.state; if (r.is_min) minSet.add(r.date + r.habit_id) }

  const todayIso = isoDate(new Date())
  const habits: HabitWeek[] = habitsRaw.map(h => {
    const days: HabitWeek["days"] = dates.map(d => byDate[d]?.[h.id] ?? (scheduledOn(meta, h.id, d) ? null : "off"))
    const due = dates.filter((d, i) => d <= todayIso && days[i] !== "off" && days[i] !== "rest").length
    return { id: h.id, name: h.name, isKey: meta.keys.has(h.id), days, done: days.filter(x => x === "done").length, due,
      min: dates.filter(d => minSet.has(d + h.id)).length }
  })
  const ids = habitsRaw.map(h => h.id)
  const today = isoDate(new Date())
  const past = dates.filter(d => d <= today)
  const fenixDays = past.filter(d => dayCounts(ids, meta, d, byDate[d] ?? {}) === true).length
  const perfectDays = past.filter(d => {
    const act = ids.filter(h => scheduledOn(meta, h, d) && byDate[d]?.[h] !== "rest")
    return act.length > 0 && act.every(h => byDate[d]?.[h] === "done")
  }).length
  const prevDates = Array.from({ length: 7 }, (_, i) => { const d = new Date(prevStart); d.setDate(d.getDate() + i); return isoDate(d) })
  const moodMap = Object.fromEntries(moodRows.map(m => [m.date, m.level]))
  const moods = dates.map(d => moodMap[d] ?? null)
  const mv = moods.filter((m): m is number => m !== null)

  return {
    start: s, end: e, dates, habits, fenixDays, perfectDays,
    pct: pctOf(habitsRaw, meta, past, byDate) ?? 0,
    prevPct: pctOf(habitsRaw, meta, prevDates, byDate),
    moods, moodAvg: mv.length ? Math.round((mv.reduce((a, b) => a + b, 0) / mv.length) * 10) / 10 : null,
    tasksDone: taskRows.map(t => t.text),
    milestonesDone: msRows.map(m => ({ title: m.title, goal: m.goals?.title ?? "" })),
  }
}

export interface Reflection { wins: string; lessons: string; next_focus: string }

export async function getReflection(weekStartIso: string): Promise<{ ready: boolean; data: Reflection }> {
  const r = await supabase.from("weekly_reviews").select("wins, lessons, next_focus").eq("week_start", weekStartIso)
  const empty = { wins: "", lessons: "", next_focus: "" }
  if (r.error) return { ready: false, data: empty }
  return { ready: true, data: (r.data as Reflection[])[0] ?? empty }
}

export async function saveReflection(weekStartIso: string, data: Reflection): Promise<void> {
  check(await supabase.from("weekly_reviews").upsert({ week_start: weekStartIso, ...data, updated_at: new Date().toISOString() },
    { onConflict: "user_id,week_start" }))
}
