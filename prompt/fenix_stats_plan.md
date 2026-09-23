# Fénix — Plan: nueva pantalla de estadísticas
> Ejecutar en orden. Cada paso debe dejar el proyecto funcionando antes de continuar.

---

## Contexto

Se rediseña completamente `frontend/app/stats/page.tsx` con:
- 5 métricas nuevas con gráficos de dona y pastel (Chart.js)
- Nueva métrica de recuperación calculada en el backend
- Sistema de color semántico global compartido por toda la app
- Adaptado a dark theme (default) y light theme de Fénix

---

## PASO 1 — Sistema de color semántico global

Crear `frontend/lib/color.ts`:

```typescript
/**
 * Sistema de color semántico de Fénix.
 * Verde ≥ 75% · Ámbar 50–74% · Rojo < 50%
 * Usar estas funciones en TODA la app para colorear valores porcentuales.
 */

export function semanticColor(pct: number): string {
  if (pct >= 75) return "#22c55e"
  if (pct >= 50) return "#fb923c"
  return "#ef4444"
}

export function semanticClass(pct: number): string {
  if (pct >= 75) return "text-green-400"
  if (pct >= 50) return "text-amber-400"
  return "text-red-400"
}

export function semanticBg(pct: number): string {
  if (pct >= 75) return "bg-green-500/10 border-green-500/20"
  if (pct >= 50) return "bg-amber-500/10 border-amber-500/20"
  return "bg-red-500/10 border-red-500/20"
}

// Para días: compara valor actual vs anterior
// Retorna clase CSS de color para la diferencia
export function diffClass(diff: number): string {
  if (diff > 0) return "text-green-400"
  if (diff < 0) return "text-red-400"
  return "text-zinc-500"
}

// Para la recuperación: menos días = mejor
export function recoveryColor(days: number): string {
  if (days <= 1) return "#22c55e"
  if (days <= 3) return "#fb923c"
  return "#ef4444"
}
```

Actualizar los archivos que hoy calculan colores manualmente para usar estas funciones:
- `frontend/app/goals/page.tsx` → función `barColor(pct)` → reemplazar por `semanticColor(pct)`
- `frontend/components/weekday-chart.tsx` → función `barColor(pct)` → reemplazar por `semanticColor(pct)`
- `frontend/app/page.tsx` → clases del card de comparación → reemplazar por `semanticClass` y `semanticBg`

---

## PASO 2 — Nueva métrica de recuperación en el backend

Agregar en `backend/routers/records.py`:

```python
@router.get("/recovery")
def get_recovery(user_id: str = Depends(get_user_id)):
    """
    Calcula la métrica de recuperación: cuántos días tarda el usuario
    en volver a tener un día perfecto después de uno fallado.

    Reglas:
    - Un día "fallado" es aquel donde al menos un hábito no-rest está en failed o sin registro
    - Un día "perfecto" es aquel donde todos los hábitos no-rest están en done
    - Los días de rest se ignoran (no cuentan como fallado ni como recuperación)
    - Se calculan todos los episodios de caída+recuperación del historial
    - Retorna: avg (promedio), best (mínimo), worst (máximo), last_fall (fecha última caída),
      last_recovery_days (días que tardó en recuperarse del último episodio)
    """
    db = get_db()
    habits_res = db.table("habits").select("id").eq("user_id", user_id).eq("active", True).execute()
    habit_ids = [str(h["id"]) for h in habits_res.data]
    habit_count = len(habit_ids)

    if habit_count == 0:
        return {"avg": 0, "best": 0, "worst": 0, "last_fall": None, "last_recovery_days": None, "episodes": 0}

    first_res = db.table("records").select("date").eq("user_id", user_id).order("date").limit(1).execute()
    if not first_res.data:
        return {"avg": 0, "best": 0, "worst": 0, "last_fall": None, "last_recovery_days": None, "episodes": 0}

    start = date_type.fromisoformat(str(first_res.data[0]["date"])[:10])
    today = date_type.today()

    records = db.table("records").select("date, habit_id, state")\
        .eq("user_id", user_id).gte("date", str(start)).lte("date", str(today)).execute()

    by_date: dict[str, dict[str, str]] = {}
    for r in records.data:
        d = str(r["date"])[:10]
        by_date.setdefault(d, {})[str(r["habit_id"])] = r["state"]

    def day_status(key: str) -> str:
        """'perfect' | 'failed' | 'rest' | 'empty'"""
        day = by_date.get(key, {})
        if not day:
            return "empty"
        all_rest = all(day.get(hid) == "rest" for hid in habit_ids)
        if all_rest:
            return "rest"
        active = [hid for hid in habit_ids if day.get(hid) != "rest"]
        if not active:
            return "rest"
        if all(day.get(hid) == "done" for hid in active):
            return "perfect"
        return "failed"

    # Recolectar episodios: (fecha_caída, días_hasta_recuperación)
    episodes = []
    in_fall = False
    fall_date = None
    fall_days = 0

    cur = start
    while cur <= today:
        key = str(cur)
        status = day_status(key)

        if status == "rest":
            cur += timedelta(days=1)
            continue

        if not in_fall:
            if status == "failed" or status == "empty":
                in_fall = True
                fall_date = cur
                fall_days = 1
        else:
            if status == "perfect":
                episodes.append({"fall": str(fall_date), "days": fall_days})
                in_fall = False
                fall_date = None
                fall_days = 0
            else:
                fall_days += 1

        cur += timedelta(days=1)

    if not episodes:
        return {
            "avg": 0, "best": 0, "worst": 0,
            "last_fall": str(fall_date) if fall_date else None,
            "last_recovery_days": None,
            "episodes": 0
        }

    days_list = [e["days"] for e in episodes]
    last = episodes[-1]

    return {
        "avg": round(sum(days_list) / len(days_list), 1),
        "best": min(days_list),
        "worst": max(days_list),
        "last_fall": last["fall"],
        "last_recovery_days": last["days"],
        "episodes": len(episodes),
    }
```

---

## PASO 3 — Nuevo endpoint: estadísticas del mes

Agregar en `backend/routers/records.py`. Este endpoint devuelve todo lo necesario para la pantalla de stats en una sola llamada:

```python
@router.get("/month-stats/{year}/{month}")
def month_stats(year: int, month: int, user_id: str = Depends(get_user_id)):
    """
    Retorna todas las métricas del mes para la pantalla de estadísticas:
    - fulfillment_pct: tasa de cumplimiento (done / posibles sin rest)
    - fulfillment_done: cantidad de done
    - fulfillment_rest: cantidad de rest
    - fulfillment_failed: cantidad de failed
    - fulfillment_possible: total posible (días × hábitos - rest)
    - perfect_days: días donde todos los hábitos no-rest están done
    - partial_days: días con al menos un done pero no todos
    - empty_days: días sin ningún registro
    - habit_consistency: dict {habit_id: pct} — consistencia por hábito
    """
    db = get_db()
    habits_res = db.table("habits").select("id, name").eq("user_id", user_id).eq("active", True).execute()
    habits = habits_res.data
    habit_ids = [str(h["id"]) for h in habits]
    habit_count = len(habit_ids)

    if habit_count == 0:
        return {
            "fulfillment_pct": 0, "fulfillment_done": 0, "fulfillment_rest": 0,
            "fulfillment_failed": 0, "fulfillment_possible": 0,
            "perfect_days": 0, "partial_days": 0, "empty_days": 0,
            "habit_consistency": [], "habit_count": 0
        }

    start, end = _month_range(year, month)
    today = date_type.today()
    cap = str(today) if (year, month) == (today.year, today.month) else end
    days_elapsed = today.day if (year, month) == (today.year, today.month) else calendar.monthrange(year, month)[1]

    records = db.table("records").select("date, habit_id, state")\
        .gte("date", start).lte("date", cap).eq("user_id", user_id).execute()

    by_date: dict[str, dict[str, str]] = {}
    for r in records.data:
        d = str(r["date"])[:10]
        by_date.setdefault(d, {})[str(r["habit_id"])] = r["state"]

    # Contadores globales
    total_done = total_rest = total_failed = 0
    perfect_days = partial_days = empty_days = 0

    # Contadores por hábito
    habit_done: dict[str, int] = {hid: 0 for hid in habit_ids}
    habit_rest: dict[str, int] = {hid: 0 for hid in habit_ids}

    for i in range(days_elapsed):
        d = str(date_type(year, month, i + 1))
        day = by_date.get(d, {})

        if not day:
            empty_days += 1
            continue

        done_count = rest_count = failed_count = 0
        for hid in habit_ids:
            s = day.get(hid)
            if s == "done":
                done_count += 1
                habit_done[hid] = habit_done.get(hid, 0) + 1
            elif s == "rest":
                rest_count += 1
                habit_rest[hid] = habit_rest.get(hid, 0) + 1
            else:
                failed_count += 1

        total_done += done_count
        total_rest += rest_count
        total_failed += failed_count

        active = habit_count - rest_count
        if active == 0:
            continue
        if done_count == active:
            perfect_days += 1
        elif done_count > 0:
            partial_days += 1
        else:
            empty_days += 1

    possible = days_elapsed * habit_count - total_rest
    fulfillment_pct = round(total_done / possible * 100, 1) if possible > 0 else 0

    # Consistencia por hábito
    habit_consistency = []
    for h in habits:
        hid = str(h["id"])
        done = habit_done.get(hid, 0)
        rest = habit_rest.get(hid, 0)
        denom = days_elapsed - rest
        pct = round(done / denom * 100, 1) if denom > 0 else 0
        habit_consistency.append({"id": hid, "name": h["name"], "pct": pct})

    habit_consistency.sort(key=lambda x: x["pct"], reverse=True)

    return {
        "fulfillment_pct": fulfillment_pct,
        "fulfillment_done": total_done,
        "fulfillment_rest": total_rest,
        "fulfillment_failed": total_failed,
        "fulfillment_possible": possible,
        "perfect_days": perfect_days,
        "partial_days": partial_days,
        "empty_days": empty_days,
        "habit_consistency": habit_consistency,
        "habit_count": habit_count,
    }
```

---

## PASO 4 — Actualizar `frontend/lib/api.ts`

Agregar los nuevos endpoints:

```typescript
// Tipos nuevos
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

// Endpoints nuevos
export const getMonthStats = (year: number, month: number): Promise<MonthStats> =>
  req(`/records/month-stats/${year}/${month}`)

export const getRecovery = (): Promise<RecoveryStats> =>
  req("/records/recovery")
```

---

## PASO 5 — Reescribir `frontend/app/stats/page.tsx`

Reemplazar el archivo completo con la nueva implementación.

### Dependencia externa necesaria

Chart.js ya está disponible en el proyecto como import React. Instalar si no está:
```bash
npm install chart.js react-chartjs-2
```

### Estructura del nuevo componente

```typescript
"use client"

import { useEffect, useState, useRef } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { getMonthStats, getRecovery, getStreak, MonthStats, RecoveryStats } from "@/lib/api"
import { MONTHS } from "@/lib/utils"
import { semanticColor, semanticClass, diffClass, recoveryColor } from "@/lib/color"

// ── Donut chart (Canvas API puro, sin Chart.js) ───────────────────────────────
// Usar Canvas 2D directamente para evitar dependencias extra.
// Dibujar anillos con arc() y stroke.

function DonutChart({ data, colors, size = 130, cutout = 0.75 }: {
  data: number[]
  colors: string[]
  size?: number
  cutout?: number
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    const cx = size / 2, cy = size / 2, r = size / 2 - 4
    const inner = r * cutout
    const total = data.reduce((a, b) => a + b, 0)
    if (total === 0) return
    ctx.clearRect(0, 0, size, size)
    let start = -Math.PI / 2
    data.forEach((val, i) => {
      const sweep = (val / total) * Math.PI * 2
      ctx.beginPath()
      ctx.moveTo(cx + r * Math.cos(start), cy + r * Math.sin(start))
      ctx.arc(cx, cy, r, start, start + sweep)
      ctx.arc(cx, cy, inner, start + sweep, start, true)
      ctx.closePath()
      ctx.fillStyle = colors[i]
      ctx.fill()
      start += sweep
    })
  }, [data, colors, size, cutout])
  return <canvas ref={ref} width={size} height={size} style={{ display: "block" }} />
}

// ── Pie chart ────────────────────────────────────────────────────────────────
function PieChart({ data, colors, size = 110 }: {
  data: number[]
  colors: string[]
  size?: number
}) {
  return <DonutChart data={data} colors={colors} size={size} cutout={0} />
}

// ── Página principal ──────────────────────────────────────────────────────────
export default function StatsPage() {
  const now = new Date()
  const [year, setYear]       = useState(now.getFullYear())
  const [month, setMonth]     = useState(now.getMonth() + 1)
  const [stats, setStats]     = useState<MonthStats | null>(null)
  const [prevStats, setPrev]  = useState<MonthStats | null>(null)
  const [recovery, setRecovery] = useState<RecoveryStats | null>(null)
  const [streak, setStreak]   = useState({ streak_current: 0, streak_best: 0 })
  const [moodAvg, setMoodAvg] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)

  // Carga una sola vez (streak + recovery no dependen del mes)
  useEffect(() => {
    getStreak().then(setStreak)
    getRecovery().then(setRecovery)
  }, [])

  // Carga mensual
  useEffect(() => {
    setLoading(true)
    const prevM = month === 1 ? 12 : month - 1
    const prevY = month === 1 ? year - 1 : year
    Promise.all([
      getMonthStats(year, month),
      getMonthStats(prevY, prevM),
      // getMonthMood(year, month) para calcular ánimo promedio
    ]).then(([s, p]) => {
      setStats(s)
      setPrev(p)
      setLoading(false)
    })
  }, [year, month])

  function prevMonth() { month === 1 ? (setMonth(12), setYear(y => y - 1)) : setMonth(m => m - 1) }
  function nextMonth() { month === 12 ? (setMonth(1), setYear(y => y + 1)) : setMonth(m => m + 1) }

  const pct = stats?.fulfillment_pct ?? 0
  const prevPct = prevStats?.fulfillment_pct ?? 0
  const diff = Math.round(pct - prevPct)

  return (
    <div className="min-h-screen bg-zinc-950 pb-24">

      {/* Header */}
      <div className="px-4 pt-4 pb-4 bg-[var(--sticky-bg)] border-b border-slate-700/40
        flex items-center justify-between sticky top-[128px] z-10">
        <button onClick={prevMonth} className="p-2 rounded-xl hover:bg-zinc-800 transition-colors">
          <ChevronLeft size={20}/>
        </button>
        <h2 className="text-lg font-bold">{MONTHS[month - 1]} {year}</h2>
        <button onClick={nextMonth} className="p-2 rounded-xl hover:bg-zinc-800 transition-colors">
          <ChevronRight size={20}/>
        </button>
      </div>

      {loading ? (
        <div className="p-4 space-y-3">
          {[1,2,3,4].map(i => <div key={i} className="h-32 bg-zinc-900 rounded-2xl animate-pulse"/>)}
        </div>
      ) : (
        <div className="p-4 space-y-3">

          {/* ── Card 1: Tasa de cumplimiento ── */}
          <div className="gc p-4">
            <p className="text-[10px] uppercase tracking-widest text-zinc-500 mb-3">Tasa de cumplimiento</p>
            <div className="flex items-center gap-4">
              <div className="flex-1">
                <p className={`text-5xl font-bold tabular-nums leading-none ${semanticClass(pct)}`}>
                  {pct}<span className="text-2xl">%</span>
                </p>
                <p className="text-xs text-zinc-500 mt-2">
                  {stats?.fulfillment_done} de {stats?.fulfillment_possible} posibles
                </p>
                <div className="flex items-center gap-2 mt-3">
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border
                    ${diff >= 0
                      ? "bg-green-500/10 text-green-400 border-green-500/20"
                      : "bg-red-500/10 text-red-400 border-red-500/20"}`}>
                    {diff >= 0 ? "+" : ""}{diff}% vs {MONTHS[month === 1 ? 11 : month - 2].slice(0,3)}
                  </span>
                </div>
              </div>
              <div className="relative shrink-0" style={{ width: 130, height: 130 }}>
                <DonutChart
                  data={[stats?.fulfillment_done ?? 0, stats?.fulfillment_rest ?? 0, stats?.fulfillment_failed ?? 0]}
                  colors={[semanticColor(pct), "#334155", "#ef4444"]}
                  size={130}
                  cutout={0.78}
                />
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className={`text-lg font-bold tabular-nums ${semanticClass(pct)}`}>{pct}%</span>
                  <span className="text-[9px] text-zinc-500">{MONTHS[month-1].slice(0,3)}</span>
                </div>
              </div>
            </div>
            <div className="flex gap-4 mt-4 pt-3 border-t border-slate-700/30">
              <div className="flex items-center gap-2 text-xs text-zinc-400">
                <span className="w-2 h-2 rounded-full bg-green-500 inline-block"/>
                Completados <span className="font-semibold text-zinc-200 ml-1">{stats?.fulfillment_done}</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-zinc-400">
                <span className="w-2 h-2 rounded-full bg-slate-500 inline-block"/>
                Descanso <span className="font-semibold text-zinc-200 ml-1">{stats?.fulfillment_rest}</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-zinc-400">
                <span className="w-2 h-2 rounded-full bg-red-500 inline-block"/>
                Fallados <span className="font-semibold text-zinc-200 ml-1">{stats?.fulfillment_failed}</span>
              </div>
            </div>
          </div>

          {/* ── Grid 2 columnas: Días perfectos + Recuperación ── */}
          <div className="grid grid-cols-2 gap-3">

            {/* Días perfectos */}
            <div className="gc p-4">
              <p className="text-[10px] uppercase tracking-widest text-zinc-500 mb-3">Días del mes</p>
              <div className="flex items-center gap-3">
                <div className="relative shrink-0" style={{ width: 100, height: 100 }}>
                  <DonutChart
                    data={[stats?.perfect_days ?? 0, stats?.partial_days ?? 0, stats?.empty_days ?? 0]}
                    colors={["#22c55e", "#fb923c", "#1e293b"]}
                    size={100}
                    cutout={0.72}
                  />
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-base font-bold text-zinc-100">{stats?.perfect_days}</span>
                    <span className="text-[9px] text-zinc-500">días</span>
                  </div>
                </div>
                <div className="space-y-1.5 flex-1">
                  <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-green-500 inline-block"/>
                    Perfectos <span className="text-zinc-200 font-semibold ml-auto">{stats?.perfect_days}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 inline-block"/>
                    Parciales <span className="text-zinc-200 font-semibold ml-auto">{stats?.partial_days}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-700 inline-block"/>
                    Vacíos <span className="text-zinc-200 font-semibold ml-auto">{stats?.empty_days}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Recuperación */}
            <div className="gc p-4">
              <p className="text-[10px] uppercase tracking-widest text-zinc-500 mb-3">Recuperación</p>
              {recovery && recovery.episodes > 0 ? (
                <>
                  <p className="text-2xl font-bold tabular-nums leading-none"
                    style={{ color: recoveryColor(recovery.avg) }}>
                    {recovery.avg}<span className="text-sm"> días</span>
                  </p>
                  <p className="text-xs text-zinc-500 mt-1">promedio tras fallar</p>
                  <div className="flex gap-2 mt-3">
                    {[
                      { label: "mejor", val: recovery.best, color: "#22c55e" },
                      { label: "típico", val: recovery.avg, color: recoveryColor(recovery.avg) },
                      { label: "peor", val: recovery.worst, color: "#ef4444" },
                    ].map(({ label, val, color }) => (
                      <div key={label} className="flex-1 bg-zinc-900/60 border border-slate-700/40 rounded-lg p-1.5 text-center">
                        <p className="text-sm font-bold" style={{ color }}>{val}d</p>
                        <p className="text-[9px] text-zinc-600 mt-0.5">{label}</p>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-xs text-zinc-600 mt-2">Sin datos aún</p>
              )}
            </div>
          </div>

          {/* ── Mini stats: Racha · Mejor racha · Ánimo ── */}
          <div className="grid grid-cols-3 gap-2">
            <div className="gc p-3 text-center">
              <p className="text-[10px] uppercase tracking-widest text-zinc-500 mb-1">Racha</p>
              <p className={`text-2xl font-bold tabular-nums ${streak.streak_current > 0 ? "text-green-400" : "text-zinc-500"}`}>
                {streak.streak_current}
              </p>
              <p className="text-[10px] text-zinc-600 mt-0.5">días seguidos</p>
            </div>
            <div className="gc p-3 text-center">
              <p className="text-[10px] uppercase tracking-widest text-zinc-500 mb-1">Mejor racha</p>
              <p className="text-2xl font-bold tabular-nums text-zinc-200">{streak.streak_best}</p>
              <p className="text-[10px] text-zinc-600 mt-0.5">histórico</p>
            </div>
            <div className="gc p-3 text-center">
              <p className="text-[10px] uppercase tracking-widest text-zinc-500 mb-1">Ánimo prom.</p>
              <p className="text-2xl font-bold tabular-nums text-amber-400">
                {moodAvg ?? "—"}
              </p>
              <p className="text-[10px] text-zinc-600 mt-0.5">este mes</p>
            </div>
          </div>

          {/* ── Consistencia por hábito ── */}
          {stats && stats.habit_consistency.length > 0 && (
            <div className="gc p-4">
              <p className="text-[10px] uppercase tracking-widest text-zinc-500 mb-4">Consistencia por hábito</p>
              <div className="flex items-start gap-4">
                <div className="shrink-0" style={{ width: 110, height: 110 }}>
                  <PieChart
                    data={stats.habit_consistency.map(h => h.pct)}
                    colors={stats.habit_consistency.map(h => semanticColor(h.pct))}
                    size={110}
                  />
                </div>
                <div className="flex-1 space-y-2">
                  {stats.habit_consistency.map(h => (
                    <div key={h.id} className="flex items-center gap-2">
                      <span className="text-xs text-zinc-400 w-24 truncate shrink-0">{h.name}</span>
                      <div className="flex-1 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                        <div className="h-full rounded-full transition-all duration-700"
                          style={{ width: `${h.pct}%`, backgroundColor: semanticColor(h.pct) }}/>
                      </div>
                      <span className="text-xs font-semibold w-8 text-right shrink-0"
                        style={{ color: semanticColor(h.pct) }}>{h.pct}%</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ── Comparación vs mes anterior ── */}
          {prevStats && (
            <div className="gc p-4">
              <p className="text-[10px] uppercase tracking-widest text-zinc-500 mb-3">
                Vs {MONTHS[month === 1 ? 11 : month - 2]}
              </p>
              {[
                { label: "Tasa de cumplimiento", cur: `${pct}%`, diff: diff, unit: "%" },
                { label: "Días perfectos", cur: `${stats?.perfect_days}`, diff: (stats?.perfect_days ?? 0) - (prevStats?.perfect_days ?? 0), unit: "d" },
                { label: "Mejor racha", cur: `${streak.streak_best}d`, diff: null, unit: "" },
                { label: "Recuperación prom.", cur: recovery ? `${recovery.avg}d` : "—", diff: null, unit: "" },
                { label: "Hábito más débil", cur: stats?.habit_consistency.at(-1)?.name ?? "—", diff: null, unit: "" },
              ].map(({ label, cur, diff: d, unit }) => (
                <div key={label} className="flex items-center justify-between py-2 border-b border-slate-700/25 last:border-0">
                  <span className="text-xs text-zinc-400">{label}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-zinc-200">{cur}</span>
                    {d !== null && (
                      <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full border
                        ${d >= 0
                          ? "bg-green-500/10 text-green-400 border-green-500/20"
                          : "bg-red-500/10 text-red-400 border-red-500/20"}`}>
                        {d >= 0 ? "+" : ""}{d}{unit}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

        </div>
      )}
    </div>
  )
}
```

---

## PASO 6 — Ánimo promedio del mes

Agregar en `backend/routers/mood.py`:

```python
@router.get("/{year}/{month}/avg")
def get_mood_avg(year: int, month: int, user_id: str = Depends(get_user_id)):
    """Retorna el promedio de ánimo del mes. None si no hay datos."""
    db = get_db()
    start = f"{year:04d}-{month:02d}-01"
    import calendar as cal
    last_day = cal.monthrange(year, month)[1]
    end = f"{year:04d}-{month:02d}-{last_day:02d}"
    res = db.table("mood").select("level").gte("date", start).lte("date", end)\
        .eq("user_id", user_id).execute()
    if not res.data:
        return {"avg": None}
    avg = round(sum(r["level"] for r in res.data) / len(res.data), 1)
    return {"avg": avg}
```

Agregar en `frontend/lib/api.ts`:
```typescript
export const getMoodAvg = (year: number, month: number): Promise<{ avg: number | null }> =>
  req(`/mood/${year}/${month}/avg`)
```

Agregar en el `useEffect` mensual de stats/page.tsx:
```typescript
getMoodAvg(year, month).then(r => setMoodAvg(r.avg))
```

---

## PASO 7 — Verificación final

Después de implementar, verificar:

- [ ] La dona de tasa de cumplimiento cambia de color según el % real
- [ ] Los gráficos renderizan sin librería externa (Canvas 2D puro)
- [ ] La recuperación muestra "Sin datos aún" si el usuario no tiene episodios
- [ ] El ánimo promedio muestra "—" si no hay registros de mood
- [ ] Navegar mes a mes recarga las métricas correctamente
- [ ] El sistema de color semántico funciona en goals/page.tsx y weekday-chart.tsx

---

## Archivos modificados

| Archivo | Tipo |
|---|---|
| `frontend/lib/color.ts` | Nuevo |
| `backend/routers/records.py` | Agregar endpoints month-stats y recovery |
| `backend/routers/mood.py` | Agregar endpoint avg |
| `frontend/lib/api.ts` | Nuevos tipos y endpoints |
| `frontend/app/stats/page.tsx` | Reescribir completo |
| `frontend/app/goals/page.tsx` | Usar semanticColor |
| `frontend/components/weekday-chart.tsx` | Usar semanticColor |
| `frontend/app/page.tsx` | Usar semanticClass y semanticBg |

## Archivos que NO tocar

Todo lo demás — el plan anterior ya los dejó en orden.
