// Capa de datos de Fénix: habla directo con Supabase (sin backend propio).
// Row Level Security filtra por usuario y la base pone user_id sola, así que
// acá nunca se pasa. La lógica que antes vivía en FastAPI (rachas, tendencias,
// estadísticas, progreso de metas) está portada tal cual en las funciones de
// abajo, calculada en el navegador.
import { Habit, DayRecords, MonthSummary, HabitMonthStats, Goal, GoalProgress, GoalsGraph, HabitState } from "./types"
import { supabase } from "./supabase"

// ── helpers ──────────────────────────────────────────────────────────────────

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

const pad = (n: number) => String(n).padStart(2, "0")

/** Fecha local → "YYYY-MM-DD" (sin pasar por UTC). */
export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function parseDate(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number)
  return new Date(y, m - 1, d)
}

function addDays(d: Date, n: number): Date {
  const r = new Date(d)
  r.setDate(r.getDate() + n)
  return r
}

function today(): Date {
  const t = new Date()
  return new Date(t.getFullYear(), t.getMonth(), t.getDate())
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate()
}

function monthRange(year: number, month: number): [string, string] {
  return [`${year}-${pad(month)}-01`, `${year}-${pad(month)}-${pad(daysInMonth(year, month))}`]
}

/** Lunes=0 … Domingo=6 (como Python `weekday()`). */
function weekday(d: Date): number {
  return (d.getDay() + 6) % 7
}

type Rec = { date: string; habit_id: string; state: HabitState }

async function activeHabitIds(): Promise<string[]> {
  const rows = check(await supabase.from("habits").select("id").eq("active", true))
  return (rows as { id: string }[]).map(r => r.id)
}

async function firstRecordDate(): Promise<string | null> {
  const rows = check(await supabase.from("records").select("date").order("date").limit(1))
  return (rows as { date: string }[])[0]?.date ?? null
}

/** Trae todos los records de un rango, paginando (PostgREST corta en 1000 filas). */
async function recordsInRange(start: string, end: string, habitIds?: string[]): Promise<Rec[]> {
  const out: Rec[] = []
  const page = 1000
  for (let from = 0; ; from += page) {
    let q = supabase.from("records").select("date, habit_id, state")
      .gte("date", start).lte("date", end).order("date").range(from, from + page - 1)
    if (habitIds) q = q.in("habit_id", habitIds)
    const rows = check(await q) as Rec[]
    out.push(...rows)
    if (rows.length < page) break
  }
  return out
}

function byDate(records: Rec[]): Record<string, Record<string, HabitState>> {
  const m: Record<string, Record<string, HabitState>> = {}
  for (const r of records) (m[r.date.slice(0, 10)] ??= {})[r.habit_id] = r.state
  return m
}

const round1 = (x: number) => Math.round(x * 10) / 10

// ── Habits ───────────────────────────────────────────────────────────────────

export const getHabits = async (): Promise<Habit[]> =>
  check(await supabase.from("habits").select("*").eq("active", true).order("ord")) as Habit[]

export async function createHabit(name: string): Promise<Habit> {
  const last = check(await supabase.from("habits").select("ord").order("ord", { ascending: false }).limit(1)) as { ord: number }[]
  const ord = last.length ? last[0].ord + 1 : 0
  return check(await supabase.from("habits")
    .insert({ id: crypto.randomUUID(), name: name.trim(), ord, active: true, created_at: new Date().toISOString() })
    .select().single()) as Habit
}

export const updateHabit = async (id: string, data: { name?: string; active?: boolean }): Promise<Habit> =>
  check(await supabase.from("habits").update(data).eq("id", id).select().single()) as Habit

/** Soft-delete: conserva el historial. */
export async function deleteHabit(id: string): Promise<void> {
  check(await supabase.from("habits").update({ active: false }).eq("id", id))
}

export async function reorderHabits(orderedIds: string[]): Promise<void> {
  await Promise.all(orderedIds.map((id, i) =>
    supabase.from("habits").update({ ord: i }).eq("id", id).then(check)))
}

// ── Records ──────────────────────────────────────────────────────────────────

export async function getDayRecords(date: string): Promise<DayRecords> {
  const rows = check(await supabase.from("records").select("habit_id, state").eq("date", date)) as Rec[]
  return Object.fromEntries(rows.map(r => [r.habit_id, r.state]))
}

export async function getMonthSummary(year: number, month: number): Promise<{
  summary: MonthSummary; pct: number; habit_count: number
}> {
  const [start, end] = monthRange(year, month)
  const [records, habitIds] = await Promise.all([recordsInRange(start, end), activeHabitIds()])
  const summary: MonthSummary = {}
  let rest = 0
  for (const r of records) {
    if (r.state === "done") summary[r.date] = (summary[r.date] ?? 0) + 1
    else if (r.state === "rest") rest++
  }
  const t = today()
  const isCurrent = t.getFullYear() === year && t.getMonth() + 1 === month
  const daysElapsed = isCurrent ? t.getDate() : daysInMonth(year, month)
  const totalSlots = daysElapsed * habitIds.length - rest
  const totalDone = Object.values(summary).reduce((a, b) => a + b, 0)
  return { summary, pct: totalSlots > 0 ? round1(totalDone / totalSlots * 100) : 0, habit_count: habitIds.length }
}

export async function getMonthByHabit(year: number, month: number): Promise<HabitMonthStats> {
  const [start, end] = monthRange(year, month)
  const stats: HabitMonthStats = {}
  for (const r of await recordsInRange(start, end)) {
    if (r.state === "done") stats[r.habit_id] = (stats[r.habit_id] ?? 0) + 1
  }
  return stats
}

function weekLabel(ws: Date): string {
  const thursday = addDays(ws, 3)
  let m = new Date(thursday.getFullYear(), thursday.getMonth(), 1)
  while (weekday(m) !== 0) m = addDays(m, 1)
  const diff = Math.round((ws.getTime() - m.getTime()) / 86400000)
  const weekNum = ws >= m ? Math.max(1, Math.floor(diff / 7) + 1) : 1
  return `S${weekNum}/${thursday.getMonth() + 1}/${String(thursday.getFullYear()).slice(2)}`
}

export async function getWeeklyTrend(): Promise<{ week_start: string; label: string; pct: number }[]> {
  const [habitIds, first] = await Promise.all([activeHabitIds(), firstRecordDate()])
  if (!habitIds.length || !first) return []
  const firstDate = parseDate(first)
  const firstMonday = addDays(firstDate, -weekday(firstDate))
  const t = today()
  const currentMonday = addDays(t, -weekday(t))
  const done: Record<string, number> = {}
  const rest: Record<string, number> = {}
  for (const r of await recordsInRange(isoDate(firstMonday), isoDate(t))) {
    if (r.state === "done") done[r.date] = (done[r.date] ?? 0) + 1
    else if (r.state === "rest") rest[r.date] = (rest[r.date] ?? 0) + 1
  }
  const result = []
  for (let ws = firstMonday; ws <= currentMonday; ws = addDays(ws, 7)) {
    const days = Array.from({ length: 7 }, (_, j) => addDays(ws, j)).filter(d => d <= t).map(isoDate)
    const d = days.reduce((a, k) => a + (done[k] ?? 0), 0)
    const r = days.reduce((a, k) => a + (rest[k] ?? 0), 0)
    const total = days.length * habitIds.length - r
    const pct = total ? round1(d / total * 100) : 0
    if (d > 0 || ws.getTime() === currentMonday.getTime()) {
      result.push({ week_start: isoDate(ws), label: weekLabel(ws), pct })
    }
  }
  return result
}

const MONTHS_ES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"]

export async function getMonthlyTrend(): Promise<{ label: string; pct: number }[]> {
  const [habitIds, first] = await Promise.all([activeHabitIds(), firstRecordDate()])
  if (!habitIds.length || !first) return []
  const f = parseDate(first)
  const t = today()
  const byMonth: Record<string, { done: number; rest: number }> = {}
  for (const r of await recordsInRange(`${f.getFullYear()}-${pad(f.getMonth() + 1)}-01`, isoDate(t))) {
    const k = r.date.slice(0, 7)
    byMonth[k] ??= { done: 0, rest: 0 }
    if (r.state === "done") byMonth[k].done++
    else if (r.state === "rest") byMonth[k].rest++
  }
  const result = []
  let y = f.getFullYear(), m = f.getMonth() + 1
  while (y < t.getFullYear() || (y === t.getFullYear() && m <= t.getMonth() + 1)) {
    const s = byMonth[`${y}-${pad(m)}`] ?? { done: 0, rest: 0 }
    const isCurrent = y === t.getFullYear() && m === t.getMonth() + 1
    const total = (isCurrent ? t.getDate() : daysInMonth(y, m)) * habitIds.length - s.rest
    result.push({ label: `${MONTHS_ES[m - 1]} ${String(y).slice(2)}`, pct: total > 0 ? round1(s.done / total * 100) : 0 })
    if (++m > 12) { m = 1; y++ }
  }
  return result
}

export async function getWeekdayAvg(months = 3): Promise<Record<string, number>> {
  const habitIds = await activeHabitIds()
  if (!habitIds.length) return {}
  const t = today()
  const start = new Date(t.getFullYear(), t.getMonth() - months, t.getDate())
  const done = Array(7).fill(0), rest = Array(7).fill(0), total = Array(7).fill(0)
  const seen = new Set<string>()
  for (const r of await recordsInRange(isoDate(start), isoDate(t))) {
    const wd = weekday(parseDate(r.date))
    if (r.state === "done") done[wd]++
    else if (r.state === "rest") rest[wd]++
    if (!seen.has(r.date)) { total[wd] += habitIds.length; seen.add(r.date) }
  }
  return Object.fromEntries(Array.from({ length: 7 }, (_, wd) => {
    const denom = total[wd] - rest[wd]
    return [String(wd), denom > 0 ? round1(done[wd] / denom * 100) : 0]
  }))
}

export async function getMonthAll(year: number, month: number): Promise<{ date: string; habit_id: string; state: string }[]> {
  const [start, end] = monthRange(year, month)
  return recordsInRange(start, end)
}

/** Racha de días perfectos (todos los hábitos hechos; un día con algún descanso se saltea). */
export async function getStreak(): Promise<{ streak_current: number; streak_best: number }> {
  const [habitIds, first] = await Promise.all([activeHabitIds(), firstRecordDate()])
  if (!habitIds.length || !first) return { streak_current: 0, streak_best: 0 }
  const start = parseDate(first)
  const t = today()
  const days = byDate(await recordsInRange(isoDate(start), isoDate(t)))
  const hasRest = (day: Record<string, HabitState>) => habitIds.some(h => day[h] === "rest")
  const allDone = (day: Record<string, HabitState>) => habitIds.every(h => day[h] === "done")

  let best = 0, run = 0
  for (let cur = start; cur <= t; cur = addDays(cur, 1)) {
    const day = days[isoDate(cur)] ?? {}
    if (hasRest(day)) continue
    if (allDone(day)) best = Math.max(best, ++run)
    else run = 0
  }
  let current = 0
  for (let c = t; c >= start; c = addDays(c, -1)) {
    const day = days[isoDate(c)] ?? {}
    if (hasRest(day)) continue
    if (allDone(day)) current++
    else break
  }
  return { streak_current: current, streak_best: best }
}

export async function getDayScore(date: string): Promise<{
  habit_count: number; done: number; rest: number; failed: number;
  is_perfect: boolean; is_rest_day: boolean;
}> {
  const [habitIds, day] = await Promise.all([activeHabitIds(), getDayRecords(date)])
  const n = habitIds.length
  if (!n) return { habit_count: 0, done: 0, rest: 0, failed: 0, is_perfect: false, is_rest_day: false }
  const count = (s: HabitState) => habitIds.filter(h => day[h] === s).length
  const done = count("done"), rest = count("rest"), failed = count("failed")
  const active = n - rest
  return { habit_count: n, done, rest, failed, is_perfect: active > 0 && done === active, is_rest_day: rest === n }
}

export async function setRecord(date: string, habitId: string, state: string | null): Promise<{ state: string | null }> {
  if (state === null) {
    check(await supabase.from("records").delete().eq("date", date).eq("habit_id", habitId))
  } else {
    const existing = check(await supabase.from("records").select("id").eq("date", date).eq("habit_id", habitId)) as { id: number }[]
    if (existing.length) check(await supabase.from("records").update({ state }).eq("id", existing[0].id))
    else check(await supabase.from("records").insert({ date, habit_id: habitId, state }))
  }
  return { state }
}

export async function resetMonth(year: number, month: number): Promise<void> {
  const [start, end] = monthRange(year, month)
  check(await supabase.from("records").delete().gte("date", start).lte("date", end))
}

export async function resetAll(): Promise<void> {
  check(await supabase.from("records").delete().not("id", "is", null))
}

// ── Goals ────────────────────────────────────────────────────────────────────

async function withHabitIds(goals: Goal[]): Promise<Goal[]> {
  if (!goals.length) return goals
  const links = check(await supabase.from("goal_habits").select("goal_id, habit_id").in("goal_id", goals.map(g => g.id))) as
    { goal_id: number; habit_id: string }[]
  const map: Record<number, string[]> = {}
  for (const l of links) (map[l.goal_id] ??= []).push(l.habit_id)
  return goals.map(g => ({ ...g, habit_ids: map[g.id] ?? [] }))
}

export async function getGoals(): Promise<Goal[]> {
  const goals = check(await supabase.from("goals").select("*").is("completed_at", null).order("created_at")) as Goal[]
  return withHabitIds(goals)
}

export async function createGoal(data: {
  title: string; description?: string | null; commitment?: string | null;
  deadline?: string | null; image_url?: string | null;
  goal_type?: "action" | "mindset"; horizon?: "short" | "long"
}): Promise<Goal> {
  const goal = check(await supabase.from("goals").insert({ ...data, created_at: new Date().toISOString() }).select().single()) as Goal
  return { ...goal, habit_ids: [] }
}

export async function updateGoal(id: number, data: Partial<Omit<Goal, "id" | "created_at" | "habit_ids">>): Promise<Goal> {
  const goal = check(await supabase.from("goals").update(data).eq("id", id).select().single()) as Goal
  return (await withHabitIds([goal]))[0]
}

export async function deleteGoal(id: number): Promise<void> {
  check(await supabase.from("goals").delete().eq("id", id))
}

export async function attachHabit(goalId: number, habitId: string): Promise<void> {
  check(await supabase.from("goal_habits")
    .upsert({ goal_id: goalId, habit_id: habitId, linked_at: isoDate(today()) }, { onConflict: "goal_id,habit_id", ignoreDuplicates: true }))
}

export async function detachHabit(goalId: number, habitId: string): Promise<void> {
  check(await supabase.from("goal_habits").delete().eq("goal_id", goalId).eq("habit_id", habitId))
}

export async function getGoalProgress(goalId: number): Promise<GoalProgress> {
  const goal = check(await supabase.from("goals").select("goal_type").eq("id", goalId).single()) as { goal_type: string }
  const goalType = goal.goal_type === "mindset" ? "mindset" : "action"
  const links = check(await supabase.from("goal_habits").select("habit_id, linked_at").eq("goal_id", goalId)) as
    { habit_id: string; linked_at: string }[]
  if (!links.length) {
    return goalType === "mindset"
      ? { goal_type: "mindset", streak_current: 0, streak_best: 0 }
      : { goal_type: "action", pct: 0, perfect_days: 0, active_days: 0, streak_current: 0, streak_best: 0 }
  }
  const habitIds = links.map(l => l.habit_id)
  const start = parseDate(links.map(l => l.linked_at.slice(0, 10)).sort()[0])
  const t = today()
  const days = byDate(await recordsInRange(isoDate(start), isoDate(t), habitIds))
  const dayOf = (d: Date) => days[isoDate(d)] ?? {}

  if (goalType === "mindset") {
    const anyDone = (d: Date) => habitIds.some(h => dayOf(d)[h] === "done")
    let current = 0
    for (let c = t; c >= start && anyDone(c); c = addDays(c, -1)) current++
    let best = 0, run = 0
    for (let c = start; c <= t; c = addDays(c, 1)) {
      if (anyDone(c)) best = Math.max(best, ++run)
      else run = 0
    }
    return { goal_type: "mindset", streak_current: current, streak_best: best }
  }

  const activeAndDone = (d: Date) => {
    const day = dayOf(d)
    const active = habitIds.length - habitIds.filter(h => day[h] === "rest").length
    return { active, done: habitIds.filter(h => day[h] === "done").length }
  }
  let total = 0, activeDays = 0, perfectDays = 0
  for (let c = start; c <= t; c = addDays(c, 1)) {
    const { active, done } = activeAndDone(c)
    if (active <= 0) continue
    total += done / active
    activeDays++
    if (done === active) perfectDays++
  }
  let current = 0
  for (let c = t; c >= start; c = addDays(c, -1)) {
    const { active, done } = activeAndDone(c)
    if (active <= 0) continue
    if (done === active) current++
    else break
  }
  let best = 0, run = 0
  for (let c = start; c <= t; c = addDays(c, 1)) {
    const { active, done } = activeAndDone(c)
    if (active <= 0) continue
    if (done === active) best = Math.max(best, ++run)
    else run = 0
  }
  return {
    goal_type: "action",
    pct: activeDays > 0 ? round1(total / activeDays * 100) : 0,
    perfect_days: perfectDays, active_days: activeDays,
    streak_current: current, streak_best: best,
  }
}

export async function getGoalDeps(goalId: number): Promise<number[]> {
  const rows = check(await supabase.from("goal_deps").select("depends_on_goal_id").eq("goal_id", goalId)) as { depends_on_goal_id: number }[]
  return rows.map(r => r.depends_on_goal_id)
}

export async function addGoalDep(goalId: number, dependsOnGoalId: number): Promise<void> {
  check(await supabase.from("goal_deps")
    .upsert({ goal_id: goalId, depends_on_goal_id: dependsOnGoalId }, { onConflict: "goal_id,depends_on_goal_id", ignoreDuplicates: true }))
}

export async function removeGoalDep(goalId: number, depId: number): Promise<void> {
  check(await supabase.from("goal_deps").delete().eq("goal_id", goalId).eq("depends_on_goal_id", depId))
}

export async function getGoalsGraph(): Promise<GoalsGraph> {
  const goals = check(await supabase.from("goals").select("*").is("completed_at", null)) as Goal[]
  const deps = goals.length
    ? check(await supabase.from("goal_deps").select("goal_id, depends_on_goal_id").in("goal_id", goals.map(g => g.id))) as GoalsGraph["deps"]
    : []
  return { goals, deps }
}

export const completeGoal = async (goalId: number): Promise<Goal> =>
  check(await supabase.from("goals").update({ completed_at: isoDate(today()) }).eq("id", goalId).select().single()) as Goal

export const reopenGoal = async (goalId: number): Promise<Goal> =>
  check(await supabase.from("goals").update({ completed_at: null }).eq("id", goalId).select().single()) as Goal

export const getCompletedGoals = async (): Promise<Goal[]> =>
  check(await supabase.from("goals").select("*").not("completed_at", "is", null).order("completed_at", { ascending: false })) as Goal[]

// ── Mood ─────────────────────────────────────────────────────────────────────

export async function getMonthMood(year: number, month: number): Promise<Record<string, number>> {
  const [start, end] = monthRange(year, month)
  const rows = check(await supabase.from("daily_mood").select("date, level").gte("date", start).lte("date", end)) as
    { date: string; level: number }[]
  return Object.fromEntries(rows.map(r => [r.date, r.level]))
}

export async function getMoodAvg(year: number, month: number): Promise<{ avg: number | null }> {
  const levels = Object.values(await getMonthMood(year, month))
  return { avg: levels.length ? round1(levels.reduce((a, b) => a + b, 0) / levels.length) : null }
}

/** level 0 borra el registro del día. */
export async function setMood(date: string, level: number): Promise<{ level: number }> {
  if (level === 0) check(await supabase.from("daily_mood").delete().eq("date", date))
  else {
    const existing = check(await supabase.from("daily_mood").select("id").eq("date", date)) as { id: number }[]
    if (existing.length) check(await supabase.from("daily_mood").update({ level }).eq("id", existing[0].id))
    else check(await supabase.from("daily_mood").insert({ date, level }))
  }
  return { level }
}

// ── Stats ────────────────────────────────────────────────────────────────────

export interface MonthStats {
  fulfillment_pct: number
  fulfillment_done: number
  fulfillment_rest: number
  fulfillment_failed: number
  fulfillment_possible: number
  perfect_days: number
  partial_days: number
  empty_days: number
  habit_consistency: { id: string; name: string; pct: number }[]
  habit_count: number
}

export interface RecoveryStats {
  avg: number
  best: number
  worst: number
  last_fall: string | null
  last_recovery_days: number | null
  episodes: number
}

export async function getMonthStats(year: number, month: number): Promise<MonthStats> {
  const habits = await getHabits()
  const ids = habits.map(h => h.id)
  const n = ids.length
  if (!n) {
    return {
      fulfillment_pct: 0, fulfillment_done: 0, fulfillment_rest: 0, fulfillment_failed: 0, fulfillment_possible: 0,
      perfect_days: 0, partial_days: 0, empty_days: 0, habit_consistency: [], habit_count: 0,
    }
  }
  const [start, end] = monthRange(year, month)
  const t = today()
  const isCurrent = t.getFullYear() === year && t.getMonth() + 1 === month
  const daysElapsed = isCurrent ? t.getDate() : daysInMonth(year, month)
  const days = byDate(await recordsInRange(start, isCurrent ? isoDate(t) : end))

  let totalDone = 0, totalRest = 0, totalFailed = 0, perfect = 0, partial = 0, empty = 0
  const hDone: Record<string, number> = {}, hRest: Record<string, number> = {}
  for (let i = 1; i <= daysElapsed; i++) {
    const day = days[`${year}-${pad(month)}-${pad(i)}`]
    if (!day) { empty++; continue }
    let d = 0, r = 0, f = 0
    for (const h of ids) {
      if (day[h] === "done") { d++; hDone[h] = (hDone[h] ?? 0) + 1 }
      else if (day[h] === "rest") { r++; hRest[h] = (hRest[h] ?? 0) + 1 }
      else f++
    }
    totalDone += d; totalRest += r; totalFailed += f
    const active = n - r
    if (active === 0) continue
    if (d === active) perfect++
    else if (d > 0) partial++
    else empty++
  }
  const possible = daysElapsed * n - totalRest
  const consistency = habits.map(h => {
    const denom = daysElapsed - (hRest[h.id] ?? 0)
    return { id: h.id, name: h.name, pct: denom > 0 ? round1((hDone[h.id] ?? 0) / denom * 100) : 0 }
  }).sort((a, b) => b.pct - a.pct)

  return {
    fulfillment_pct: possible > 0 ? round1(totalDone / possible * 100) : 0,
    fulfillment_done: totalDone, fulfillment_rest: totalRest, fulfillment_failed: totalFailed,
    fulfillment_possible: possible,
    perfect_days: perfect, partial_days: partial, empty_days: empty,
    habit_consistency: consistency, habit_count: n,
  }
}

/** Cuántos días tardás en volver a un día perfecto después de una caída. */
export async function getRecovery(): Promise<RecoveryStats> {
  const empty: RecoveryStats = { avg: 0, best: 0, worst: 0, last_fall: null, last_recovery_days: null, episodes: 0 }
  const [ids, first] = await Promise.all([activeHabitIds(), firstRecordDate()])
  if (!ids.length || !first) return empty
  const start = parseDate(first)
  const t = today()
  const days = byDate(await recordsInRange(isoDate(start), isoDate(t)))
  const status = (key: string) => {
    const day = days[key]
    if (!day) return "empty"
    const active = ids.filter(h => day[h] !== "rest")
    if (!active.length) return "rest"
    return active.every(h => day[h] === "done") ? "perfect" : "failed"
  }
  const episodes: { fall: string; days: number }[] = []
  let inFall = false, fallDate: string | null = null, fallDays = 0
  for (let c = start; c <= t; c = addDays(c, 1)) {
    const key = isoDate(c)
    const s = status(key)
    if (s === "rest") continue
    if (!inFall) {
      if (s === "failed" || s === "empty") { inFall = true; fallDate = key; fallDays = 1 }
    } else if (s === "perfect") {
      episodes.push({ fall: fallDate!, days: fallDays })
      inFall = false; fallDate = null; fallDays = 0
    } else fallDays++
  }
  if (!episodes.length) return { ...empty, last_fall: fallDate }
  const list = episodes.map(e => e.days)
  const last = episodes[episodes.length - 1]
  return {
    avg: round1(list.reduce((a, b) => a + b, 0) / list.length),
    best: Math.min(...list), worst: Math.max(...list),
    last_fall: last.fall, last_recovery_days: last.days, episodes: episodes.length,
  }
}
