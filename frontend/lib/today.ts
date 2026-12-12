// Pantalla Hoy: registros del día (con 2 MIN), racha con llama y aviso.
// Archivo aparte de api.ts a propósito (api.ts es del trabajo de datos/auth).
import { supabase } from "./supabase"
import { isoDate } from "./api"
import type { HabitState } from "./types"

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

export interface DayEntry { state: HabitState; is_min: boolean }
export type DayMap = Record<string, DayEntry>

/** Registros de un día. Si la columna is_min todavía no existe, sigue andando sin 2 MIN. */
export async function getDay(date: string): Promise<{ day: DayMap; minReady: boolean }> {
  const res = await supabase.from("records").select("habit_id, state, is_min").eq("date", date)
  if (res.error) {
    const rows = check(await supabase.from("records").select("habit_id, state").eq("date", date)) as
      { habit_id: string; state: HabitState }[]
    return { day: Object.fromEntries(rows.map(r => [r.habit_id, { state: r.state, is_min: false }])), minReady: false }
  }
  const rows = res.data as { habit_id: string; state: HabitState; is_min: boolean }[]
  return { day: Object.fromEntries(rows.map(r => [r.habit_id, { state: r.state, is_min: !!r.is_min }])), minReady: true }
}

export async function setEntry(date: string, habitId: string, entry: DayEntry | null, minReady: boolean): Promise<void> {
  if (!entry) {
    check(await supabase.from("records").delete().eq("date", date).eq("habit_id", habitId))
    return
  }
  const row: Record<string, unknown> = { state: entry.state }
  if (minReady) row.is_min = entry.state === "done" && entry.is_min
  const existing = check(await supabase.from("records").select("id").eq("date", date).eq("habit_id", habitId)) as { id: number }[]
  if (existing.length) check(await supabase.from("records").update(row).eq("id", existing[0].id))
  else check(await supabase.from("records").insert({ date, habit_id: habitId, ...row }))
}

export async function getMood(date: string): Promise<number | null> {
  const rows = check(await supabase.from("daily_mood").select("level").eq("date", date)) as { level: number }[]
  return rows[0]?.level ?? null
}

// ── Racha ────────────────────────────────────────────────────────────────────

export interface Flame { key: "none" | "chispa" | "llama" | "fuego" | "fenix"; label: string; from: number; next: number | null }

const TIERS: Flame[] = [
  { key: "none",   label: "Sin racha", from: 0,   next: 1 },
  { key: "chispa", label: "Chispa",    from: 1,   next: 7 },
  { key: "llama",  label: "Llama",     from: 7,   next: 30 },
  { key: "fuego",  label: "Fuego",     from: 30,  next: 100 },
  { key: "fenix",  label: "Fénix",     from: 100, next: null },
]

export function flameFor(days: number): Flame {
  return [...TIERS].reverse().find(t => days >= t.from)!
}

/** ¿El día está completo? Todos los hábitos activos hechos o en descanso, con al menos uno hecho. */
export function dayComplete(habitIds: string[], day: Record<string, HabitState | undefined>): boolean {
  if (!habitIds.length) return false
  const active = habitIds.filter(h => day[h] !== "rest")
  return active.length > 0 && active.every(h => day[h] === "done")
}

/**
 * Racha de días completos. Si hoy todavía no está completo, cuenta hasta ayer
 * (la racha sigue viva hasta que termina el día). Mira hasta 400 días atrás.
 */
export async function getLiveStreak(habitIds: string[]): Promise<{ days: number; todayDone: boolean }> {
  if (!habitIds.length) return { days: 0, todayDone: false }
  const t = new Date(); t.setHours(0, 0, 0, 0)
  const from = new Date(t); from.setDate(from.getDate() - 400)
  const rows = check(await supabase.from("records").select("date, habit_id, state")
    .gte("date", isoDate(from)).lte("date", isoDate(t))) as { date: string; habit_id: string; state: HabitState }[]
  const byDate: Record<string, Record<string, HabitState>> = {}
  for (const r of rows) (byDate[r.date] ??= {})[r.habit_id] = r.state
  const isRestDay = (d: Record<string, HabitState>) => habitIds.every(h => d[h] === "rest")

  const todayDone = dayComplete(habitIds, byDate[isoDate(t)] ?? {})
  let days = todayDone ? 1 : 0
  for (let c = new Date(t), i = 0; i < 400; i++) {
    c.setDate(c.getDate() - 1)
    const d = byDate[isoDate(c)] ?? {}
    if (isRestDay(d)) continue
    if (dayComplete(habitIds, d)) days++
    else break
  }
  return { days, todayDone }
}
