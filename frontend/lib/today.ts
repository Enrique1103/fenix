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

// ── Hábitos clave y frecuencias ──────────────────────────────────────────────

export interface Schedule { weekdays: number[]; valid_from: string }
export interface HabitMeta { ready: boolean; keys: Set<string>; schedules: Record<string, Schedule[]> }

/** Si la migración key_habits_schedules todavía no corrió, ready = false y todo toca todos los días. */
export async function getHabitMeta(): Promise<HabitMeta> {
  const [h, sc] = await Promise.all([
    supabase.from("habits").select("id, is_key"),
    supabase.from("habit_schedules").select("habit_id, weekdays, valid_from").order("valid_from"),
  ])
  if (h.error || sc.error) return { ready: false, keys: new Set(), schedules: {} }
  const keys = new Set((h.data as { id: string; is_key: boolean }[]).filter(r => r.is_key).map(r => r.id))
  const schedules: Record<string, Schedule[]> = {}
  for (const r of sc.data as { habit_id: string; weekdays: number[]; valid_from: string }[])
    (schedules[r.habit_id] ??= []).push({ weekdays: r.weekdays, valid_from: r.valid_from })
  return { ready: true, keys, schedules }
}

/** Frecuencia vigente en una fecha (null = todos los días). */
export function scheduleOn(meta: HabitMeta | undefined, habitId: string, date: string): number[] | null {
  const list = meta?.schedules[habitId]
  if (!list) return null
  let cur: number[] | null = null
  for (const s of list) if (s.valid_from <= date) cur = s.weekdays
  return cur
}

export function scheduledOn(meta: HabitMeta | undefined, habitId: string, date: string): boolean {
  const w = scheduleOn(meta, habitId, date)
  if (!w) return true
  const [y, m, d] = date.split("-").map(Number)
  return w.includes(new Date(y, m - 1, d).getDay())
}

export async function setKey(habitId: string, isKey: boolean): Promise<void> {
  check(await supabase.from("habits").update({ is_key: isKey }).eq("id", habitId))
}

/** Cambia la frecuencia desde hoy; los días anteriores quedan como estaban. */
export async function setSchedule(habitId: string, weekdays: number[]): Promise<void> {
  const from = isoDate(new Date())
  check(await supabase.from("habit_schedules").upsert({ habit_id: habitId, weekdays, valid_from: from }, { onConflict: "habit_id,valid_from" }))
}

/**
 * ¿El día cuenta para la racha? Mira los hábitos clave (o todos si no hay clave).
 * Los que no tocan ese día o están en descanso no cuentan. null = día sin nada que hacer (se saltea).
 */
export function dayCounts(habitIds: string[], meta: HabitMeta | undefined, date: string,
  day: Record<string, HabitState | undefined>): boolean | null {
  const keys = habitIds.filter(h => meta?.keys.has(h))
  const target = (keys.length ? keys : habitIds).filter(h => scheduledOn(meta, h, date) && day[h] !== "rest")
  if (!target.length) return null
  return target.every(h => day[h] === "done")
}

/** ¿Están hechos todos los hábitos que tocan hoy? (Día perfecto) */
export function dayComplete(habitIds: string[], day: Record<string, HabitState | undefined>,
  meta?: HabitMeta, date?: string): boolean {
  const active = habitIds.filter(h => (!meta || !date || scheduledOn(meta, h, date)) && day[h] !== "rest")
  return active.length > 0 && active.every(h => day[h] === "done")
}

/**
 * Racha de días Fénix (todos los hábitos clave hechos; si no hay clave, todos).
 * Si hoy todavía no cuenta, se mide hasta ayer: la racha sigue viva hasta que termina el día.
 */
export async function getLiveStreak(habitIds: string[], meta?: HabitMeta): Promise<{ days: number; todayDone: boolean }> {
  if (!habitIds.length) return { days: 0, todayDone: false }
  const t = new Date(); t.setHours(0, 0, 0, 0)
  const from = new Date(t); from.setDate(from.getDate() - 400)
  const rows = check(await supabase.from("records").select("date, habit_id, state")
    .gte("date", isoDate(from)).lte("date", isoDate(t))) as { date: string; habit_id: string; state: HabitState }[]
  const byDate: Record<string, Record<string, HabitState>> = {}
  for (const r of rows) (byDate[r.date] ??= {})[r.habit_id] = r.state

  const tk = isoDate(t)
  const todayDone = dayCounts(habitIds, meta, tk, byDate[tk] ?? {}) === true
  let days = todayDone ? 1 : 0
  for (let c = new Date(t), i = 0; i < 400; i++) {
    c.setDate(c.getDate() - 1)
    const k = isoDate(c)
    const v = dayCounts(habitIds, meta, k, byDate[k] ?? {})
    if (v === null) continue
    if (v) days++
    else break
  }
  return { days, todayDone }
}
