"use client"

import { useEffect, useMemo, useState } from "react"
import useSWR from "swr"
import { ChevronLeft, ChevronRight, Check, Moon, X, Flame as FlameIcon, AlertTriangle, Star, SlidersHorizontal } from "lucide-react"
import { useHabits } from "@/lib/swr-hooks"
import { isoDate, setMood } from "@/lib/api"
import { getDay, setEntry, getMood, getLiveStreak, flameFor, dayComplete, dayCounts, getHabitMeta, scheduledOn, scheduleOn, setKey, setSchedule, type DayEntry } from "@/lib/today"
import type { HabitState } from "@/lib/types"
import HoyGoals from "@/components/hoy-goals"
import HoyWeek from "@/components/hoy-week"
import ClientOnly from "@/components/client-only"
import { useRouter } from "next/navigation"

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"]
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]

// El círculo cicla: vacío → hecho → descanso → fallé → vacío.
const NEXT: Record<string, HabitState | null> = { none: "done", done: "rest", rest: "failed", failed: null }

const FLAME_STYLE: Record<string, { color: string; size: number; glow: string }> = {
  none:   { color: "var(--g-600)", size: 26, glow: "none" },
  chispa: { color: "#F6C35B",      size: 26, glow: "0 0 18px rgba(246,195,91,.35)" },
  llama:  { color: "#EF9F27",      size: 32, glow: "0 0 24px rgba(239,159,39,.45)" },
  fuego:  { color: "#F2672E",      size: 38, glow: "0 0 30px rgba(242,103,46,.5)" },
  fenix:  { color: "#EF4444",      size: 44, glow: "0 0 40px rgba(239,68,68,.55)" },
}

const TIER_FROM: Record<string, number> = { chispa: 1, llama: 7, fuego: 30, fenix: 100 }

function addDays(d: Date, n: number) { const r = new Date(d); r.setDate(r.getDate() + n); return r }

export default function HoyPage() {
  return <ClientOnly><Hoy /></ClientOnly>
}

function Hoy() {
  // Hoy es la pantalla del celular: en la laptop se marca desde Hábitos.
  const router = useRouter()
  useEffect(() => {
    if (window.matchMedia("(min-width: 768px)").matches) router.replace("/")
  }, [router])
  const todayDate = useMemo(() => { const t = new Date(); t.setHours(0, 0, 0, 0); return t }, [])
  const [date, setDate] = useState(todayDate)
  const key = isoDate(date)
  const isToday = key === isoDate(todayDate)

  const { data: habitsAll } = useHabits()
  const habits = (habitsAll ?? []).filter(h => h.active)
  const habitIds = habits.map(h => h.id)

  const { data: dayData, mutate: mutateDay } = useSWR(["day", key], () => getDay(key), { revalidateOnFocus: false })
  const { data: mood, mutate: mutateMood } = useSWR(["mood", key], () => getMood(key), { revalidateOnFocus: false })
  const { data: meta, mutate: mutateMeta } = useSWR("habit-meta", getHabitMeta, { revalidateOnFocus: false })
  const { data: streak, mutate: mutateStreak } = useSWR(
    habitIds.length && meta ? ["live-streak", habitIds.join(","), meta.keys.size, JSON.stringify(meta.schedules)] : null,
    () => getLiveStreak(habitIds, meta), { revalidateOnFocus: false })
  const [err, setErr] = useState("")
  const [editing, setEditing] = useState<string | null>(null)

  const day = dayData?.day ?? {}
  const minReady = dayData?.minReady ?? true
  const states = Object.fromEntries(Object.entries(day).map(([k, v]) => [k, v.state])) as Record<string, HabitState>
  const toca = (id: string) => scheduledOn(meta, id, key)
  const doneCount = habits.filter(h => day[h.id]?.state === "done").length
  const activeCount = habits.filter(h => toca(h.id) && day[h.id]?.state !== "rest").length
  const complete = dayComplete(habitIds, states, meta, key)
  const fenixDay = dayCounts(habitIds, meta, key, states) === true
  const hasKeys = !!meta && habits.some(h => meta.keys.has(h.id))
  const pendingKey = habits.filter(h => (hasKeys ? meta!.keys.has(h.id) : true) && toca(h.id) && !day[h.id]).length

  async function save(habitId: string, entry: DayEntry | null) {
    const next = { ...day }
    if (entry) next[habitId] = entry; else delete next[habitId]
    mutateDay({ day: next, minReady }, false)
    try { await setEntry(key, habitId, entry, minReady); setErr("") }
    catch { setErr("No se pudo guardar. Prueba de nuevo.") }
    mutateDay(); mutateStreak()
  }

  function cycle(habitId: string) {
    const cur = day[habitId]?.state ?? "none"
    const n = NEXT[cur]
    save(habitId, n ? { state: n, is_min: false } : null)
  }

  function toggleMin(habitId: string) {
    const cur = day[habitId]
    if (cur?.state === "done" && cur.is_min) save(habitId, null)
    else save(habitId, { state: "done", is_min: true })
  }

  async function pickMood(level: number) {
    const v = mood === level ? 0 : level
    mutateMood(v || null, false)
    try { await setMood(key, v) } catch { setErr("No se pudo guardar el ánimo.") }
    mutateMood()
  }

  const days = streak?.days ?? 0
  const flame = flameFor(days)
  const fs = FLAME_STYLE[flame.key]
  const toNext = flame.next ? flame.next - days : 0
  const tierPct = flame.next ? Math.round(((days - flame.from) / (flame.next - flame.from)) * 100) : 100
  // Subió de nivel la llama: celebración a pantalla completa (una vez por nivel).
  const [levelUp, setLevelUp] = useState<string | null>(null)
  useEffect(() => {
    if (!streak) return
    const order = ["none", "chispa", "llama", "fuego", "fenix"]
    const last = localStorage.getItem("fenix-flame-tier") ?? "none"
    if (order.indexOf(flame.key) > order.indexOf(last) && flame.key !== "none") setLevelUp(flame.key)
    localStorage.setItem("fenix-flame-tier", flame.key)
  }, [streak, flame.key])

  const atRisk = isToday && days > 0 && !fenixDay && habits.length > 0
  const lateHour = new Date().getHours() >= 18

  return (
    <div className="max-w-3xl px-4 md:px-8 py-5 md:py-6 pb-28">
      {/* Fecha con flechas */}
      <header className="flex items-center gap-3 mb-5">
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl md:text-[28px] font-bold tracking-tight text-zinc-50">
            {isToday ? "Hoy" : DIAS[date.getDay()][0].toUpperCase() + DIAS[date.getDay()].slice(1)}
          </h1>
          <p className="text-sm text-zinc-400">
            {DIAS[date.getDay()]} {date.getDate()} de {MESES[date.getMonth()]}
          </p>
        </div>
        <button aria-label="Día anterior" onClick={() => setDate(addDays(date, -1))}
          className="w-9 h-9 rounded-xl border border-zinc-700 grid place-items-center text-zinc-300 hover:bg-zinc-800">
          <ChevronLeft size={18} />
        </button>
        {!isToday && (
          <button onClick={() => setDate(todayDate)}
            className="h-9 px-3 rounded-xl border border-zinc-700 text-sm text-zinc-300 hover:bg-zinc-800">Hoy</button>
        )}
        <button aria-label="Día siguiente" disabled={isToday} onClick={() => setDate(addDays(date, 1))}
          className="w-9 h-9 rounded-xl border border-zinc-700 grid place-items-center text-zinc-300 hover:bg-zinc-800 disabled:opacity-30 disabled:hover:bg-transparent">
          <ChevronRight size={18} />
        </button>
      </header>

      {/* Aviso de racha */}
      {atRisk && (
        <div role="alert" className={`mb-4 flex items-center gap-3 rounded-2xl px-4 py-3 border
          ${lateHour ? "border-red-500/40 bg-red-500/10 text-red-300" : "border-amber-400/40 bg-amber-400/[0.07] text-amber-200"}`}>
          <AlertTriangle size={18} className="shrink-0" />
          <p className="text-sm">
            <b>Vas a perder tu racha de {days} {days === 1 ? "día" : "días"}.</b>{" "}
            Te {pendingKey === 1 ? "falta 1 hábito" : `faltan ${pendingKey} hábitos`}{hasKeys ? " clave" : ""}. Con la versión de 2 minutos alcanza.
          </p>
        </div>
      )}

      {/* Lo que toca según la semana de Planes */}
      <HoyWeek date={key} />

      {/* Llama */}
      <section className="gc rounded-2xl p-4 mb-4 flex items-center gap-4">
        <div className="w-16 h-16 rounded-2xl grid place-items-center bg-zinc-900 shrink-0" style={{ boxShadow: fs.glow }}>
          <FlameIcon size={fs.size} color={fs.color} fill={flame.key === "none" ? "none" : fs.color} fillOpacity={0.25} strokeWidth={2} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-bold text-zinc-50 tabular-nums">{days}</span>
            <span className="text-sm text-zinc-400">{days === 1 ? "Día Fénix seguido" : "Días Fénix seguidos"}</span>
            <span className="ml-auto text-xs font-semibold px-2 py-0.5 rounded-full" style={{ color: fs.color, background: "var(--g-900)" }}>
              {flame.label}
            </span>
          </div>
          {flame.next ? (
            <>
              <div className="h-1.5 rounded-full bg-zinc-700 mt-2 overflow-hidden">
                <div className="h-full rounded-full transition-all" style={{ width: `${tierPct}%`, background: fs.color === "var(--g-600)" ? "#EF9F27" : fs.color }} />
              </div>
              <p className="text-xs text-zinc-500 mt-1.5">
                {toNext} {toNext === 1 ? "día" : "días"} para {flameFor(flame.next).label}
              </p>
            </>
          ) : <p className="text-xs text-zinc-500 mt-1.5">Nivel máximo. Renaciste.</p>}
        </div>
      </section>

      {/* Hábitos del día */}
      <section className="gc rounded-2xl p-2 mb-4">
        <div className="flex items-center justify-between px-3 pt-2 pb-1">
          <h2 className="text-sm font-semibold text-zinc-200">Hábitos</h2>
          <span className="flex items-center gap-2">
            {fenixDay && !complete && <span className="text-xs font-semibold text-amber-400">Día Fénix 🔥</span>}
            <span className={`text-xs font-semibold ${complete ? "text-green-500" : "text-zinc-500"}`}>
              {complete ? "Día perfecto ✓" : `${doneCount} de ${activeCount}`}
            </span>
          </span>
        </div>
        {!habits.length && <p className="px-3 py-6 text-sm text-zinc-500">Todavía no tienes hábitos. Créalos en Hábitos, desde la laptop.</p>}
        <ul>
          {habits.map(h => {
            const e = day[h.id]
            const st = e?.state
            const off = !toca(h.id) && !st
            const isKey = !!meta?.keys.has(h.id)
            return (
              <li key={h.id} className="rounded-xl hover:bg-zinc-800/50">
                <div className="flex items-center gap-3 px-3 py-2.5">
                  <button onClick={() => cycle(h.id)} aria-label={`${h.name}: ${st ?? (off ? "no toca hoy" : "sin marcar")}`}
                    className={`w-9 h-9 rounded-full grid place-items-center shrink-0 transition-colors border-2
                      ${st === "done" ? "bg-green-500 border-green-500 text-white"
                      : st === "rest" ? "bg-zinc-700 border-zinc-700 text-zinc-300"
                      : st === "failed" ? "bg-red-500/15 border-red-500 text-red-500"
                      : off ? "border-dashed border-zinc-700 text-zinc-500"
                      : "border-zinc-600 text-transparent hover:border-amber-400"}`}>
                    {st === "done" ? <Check size={18} strokeWidth={3} /> : st === "rest" || off ? <Moon size={16} /> : st === "failed" ? <X size={18} strokeWidth={3} /> : null}
                  </button>
                  <span className={`flex-1 min-w-0 truncate text-[15px] ${st === "done" || off ? "text-zinc-400" : "text-zinc-100"}`}>
                    {isKey && <Star size={13} className="inline -mt-0.5 mr-1.5 text-amber-400" fill="currentColor" aria-label="Hábito clave" />}
                    {h.name}
                    {e?.is_min && <span className="ml-2 text-xs text-amber-400 font-semibold">versión 2 min</span>}
                    {off && <span className="ml-2 text-xs text-zinc-500">no toca hoy</span>}
                  </span>
                  {minReady && !off && (
                    <button onClick={() => toggleMin(h.id)}
                      title="Hice la versión mínima (2 minutos). Cuenta para la racha."
                      className={`text-[11px] font-bold px-2.5 py-1.5 rounded-lg border transition-colors
                        ${e?.is_min ? "bg-amber-400 border-amber-400 text-[#241C15]" : "border-zinc-700 text-zinc-400 hover:border-amber-400 hover:text-amber-400"}`}>
                      2 MIN
                    </button>
                  )}
                  {meta?.ready && (
                    <button onClick={() => setEditing(editing === h.id ? null : h.id)} aria-label={`Configurar ${h.name}`}
                      className={`w-8 h-8 rounded-lg grid place-items-center ${editing === h.id ? "text-amber-400 bg-amber-400/10" : "text-zinc-500 hover:text-zinc-200"}`}>
                      <SlidersHorizontal size={15} />
                    </button>
                  )}
                </div>
                {editing === h.id && meta && (
                  <HabitConfig isKey={isKey} weekdays={scheduleOn(meta, h.id, isoDate(todayDate)) ?? [0, 1, 2, 3, 4, 5, 6]}
                    onKey={async v => { try { await setKey(h.id, v); setErr("") } catch { setErr("No se pudo guardar.") } mutateMeta() }}
                    onDays={async w => { try { await setSchedule(h.id, w); setErr("") } catch { setErr("No se pudo guardar.") } mutateMeta() }} />
                )}
              </li>
            )
          })}
        </ul>
        {meta && !meta.ready && habits.length > 0 && (
          <p className="px-3 pb-2 text-xs text-zinc-500">Para hábitos clave y frecuencias falta correr la migración key_habits_schedules en Supabase.</p>
        )}
        {!minReady && habits.length > 0 && (
          <p className="px-3 pb-2 text-xs text-zinc-500">Para el botón 2 MIN falta correr la migración records_min en Supabase.</p>
        )}
      </section>

      {/* Próximo paso de la meta foco */}
      <HoyGoals />

      {/* Ánimo */}
      <section className="gc rounded-2xl p-4">
        <h2 className="text-sm font-semibold text-zinc-200 mb-3">¿Cómo te sientes? <span className="text-zinc-500 font-normal">1 a 10</span></h2>
        <div className="grid grid-cols-10 gap-1.5">
          {Array.from({ length: 10 }, (_, i) => i + 1).map(n => (
            <button key={n} onClick={() => pickMood(n)}
              className={`h-10 rounded-xl text-sm font-semibold tabular-nums transition-colors
                ${mood === n ? "bg-amber-400 text-[#633806]" : "bg-zinc-700/60 text-zinc-300 hover:bg-zinc-700"}`}>
              {n}
            </button>
          ))}
        </div>
      </section>

      {err && <p className="mt-3 text-sm text-red-400">{err}</p>}

      {levelUp && (
        <button onClick={() => setLevelUp(null)} aria-label="Cerrar"
          className="fixed inset-0 z-[100] grid place-items-center bg-black/80 backdrop-blur-sm flame-pop-bg">
          <div className="text-center">
            <div className="flame-pop mx-auto w-40 h-40 rounded-full grid place-items-center"
              style={{ boxShadow: `0 0 120px 20px ${FLAME_STYLE[levelUp].color}`, background: "radial-gradient(circle, rgba(255,255,255,.08), transparent 70%)" }}>
              <FlameIcon size={110} color={FLAME_STYLE[levelUp].color} fill={FLAME_STYLE[levelUp].color} fillOpacity={0.35} strokeWidth={1.6} />
            </div>
            <p className="mt-6 text-sm uppercase tracking-[0.3em] text-zinc-300">Nuevo nivel</p>
            <p className="text-4xl font-bold text-white mt-1">{flameFor(TIER_FROM[levelUp]).label}</p>
            <p className="text-zinc-300 mt-2">{days} {days === 1 ? "Día Fénix" : "Días Fénix"} seguidos</p>
            <p className="text-xs text-zinc-500 mt-6">Toca para seguir</p>
          </div>
        </button>
      )}
    </div>
  )
}

const DOW = ["D", "L", "M", "M", "J", "V", "S"]
const DOW_FULL = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"]

function HabitConfig({ isKey, weekdays, onKey, onDays }: {
  isKey: boolean; weekdays: number[]; onKey: (v: boolean) => void; onDays: (w: number[]) => void
}) {
  // Lunes primero, como el calendario de Uruguay.
  const order = [1, 2, 3, 4, 5, 6, 0]
  function toggle(d: number) {
    const next = weekdays.includes(d) ? weekdays.filter(x => x !== d) : [...weekdays, d].sort()
    if (next.length) onDays(next)
  }
  return (
    <div className="mx-3 mb-3 p-3 rounded-xl bg-zinc-900 border border-zinc-700/60 space-y-3">
      <label className="flex items-center gap-3 cursor-pointer">
        <button role="switch" aria-checked={isKey} onClick={() => onKey(!isKey)}
          className={`w-10 h-6 rounded-full relative transition-colors ${isKey ? "bg-amber-400" : "bg-zinc-700"}`}>
          <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${isKey ? "left-[18px]" : "left-0.5"}`} />
        </button>
        <span className="text-sm text-zinc-200">Hábito clave <span className="text-zinc-500">· no puedo dejar de hacerlo</span></span>
      </label>
      <div>
        <p className="text-xs text-zinc-500 mb-1.5">Qué días toca (desde hoy)</p>
        <div className="flex gap-1.5">
          {order.map(d => (
            <button key={d} onClick={() => toggle(d)} aria-label={DOW_FULL[d]} aria-pressed={weekdays.includes(d)}
              className={`w-9 h-9 rounded-lg text-xs font-semibold transition-colors
                ${weekdays.includes(d) ? "bg-amber-400 text-[#241C15]" : "bg-zinc-700/60 text-zinc-400 hover:bg-zinc-700"}`}>
              {DOW[d]}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
