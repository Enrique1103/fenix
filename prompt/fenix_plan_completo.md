# Fénix — Plan completo de mejoras
> Pasarle este documento a Claude Code en la raíz del proyecto y ejecutar fase por fase.
> Cada fase es independiente y termina con el proyecto funcionando.

---

## Contexto del proyecto

Fénix es un habit tracker full-stack con:
- **Frontend:** Next.js 16 (App Router), Tailwind v4, TypeScript
- **Backend:** FastAPI + Supabase (PostgreSQL)
- **Auth:** Supabase JWT validado en cada request

Estructura de archivos relevante:
```
backend/
  routers/habits.py, records.py, goals.py, tasks.py, mood.py, reminders.py
  models.py, auth.py, database.py, main.py

frontend/
  app/page.tsx, goals/page.tsx, stats/page.tsx, tasks/page.tsx
  app/settings/page.tsx, notifications/page.tsx, reminders/page.tsx, calendar/page.tsx
  components/task-graph.tsx, habit-cell.tsx, monthly-ekg-chart.tsx
  components/trend-chart.tsx, weekday-chart.tsx, sankey-chart.tsx
  lib/api.ts, types.ts, utils.ts, quote-utils.ts
```

---

## FASE 1 — Unificar lógica de negocio en el backend
**Objetivo:** eliminar los tres denominadores distintos y la lógica duplicada entre frontend y backend.

### 1.1 Nuevo endpoint: `GET /records/day-score/{date}`

Crear en `backend/routers/records.py`:

```python
@router.get("/day-score/{date}")
def day_score(date: str, user_id: str = Depends(get_user_id)):
    """
    Retorna para una fecha dada:
    - habit_count: total de hábitos activos
    - done: cuántos están en 'done'
    - rest: cuántos están en 'rest'
    - failed: cuántos están en 'failed'
    - is_perfect: True si done == habit_count - rest (todos los no-rest están done)
    - is_rest_day: True si todos están en 'rest'
    """
    db = get_db()
    habits = db.table("habits").select("id").eq("user_id", user_id).eq("active", True).execute()
    habit_ids = [h["id"] for h in habits.data]
    habit_count = len(habit_ids)
    if habit_count == 0:
        return {"habit_count": 0, "done": 0, "rest": 0, "failed": 0, "is_perfect": False, "is_rest_day": False}

    records = db.table("records").select("habit_id, state")\
        .eq("date", date).eq("user_id", user_id).execute()

    state_map = {str(r["habit_id"]): r["state"] for r in records.data}
    done   = sum(1 for hid in habit_ids if state_map.get(str(hid)) == "done")
    rest   = sum(1 for hid in habit_ids if state_map.get(str(hid)) == "rest")
    failed = sum(1 for hid in habit_ids if state_map.get(str(hid)) == "failed")
    active_count = habit_count - rest

    return {
        "habit_count": habit_count,
        "done": done,
        "rest": rest,
        "failed": failed,
        "is_perfect": active_count > 0 and done == active_count,
        "is_rest_day": rest == habit_count,
    }
```

### 1.2 Nuevo endpoint: `GET /records/streak`

Crear en `backend/routers/records.py`. Este endpoint calcula la racha real cruzando meses y años:

```python
@router.get("/streak")
def get_streak(user_id: str = Depends(get_user_id)):
    """
    Calcula streak_current y streak_best sobre TODO el historial del usuario.
    Reglas:
    - Un día perfecto: todos los hábitos no-rest están en 'done'
    - Días donde algún hábito tiene 'rest' se EXCLUYEN (no rompen ni suman)
    - streak_current: días perfectos consecutivos hacia atrás desde hoy
    - streak_best: racha perfecta más larga de toda la historia
    """
    db = get_db()
    habits = db.table("habits").select("id").eq("user_id", user_id).eq("active", True).execute()
    habit_ids = [str(h["id"]) for h in habits.data]
    habit_count = len(habit_ids)
    if habit_count == 0:
        return {"streak_current": 0, "streak_best": 0}

    first_res = db.table("records").select("date").eq("user_id", user_id).order("date").limit(1).execute()
    if not first_res.data:
        return {"streak_current": 0, "streak_best": 0}

    from datetime import date as date_type, timedelta
    start = date_type.fromisoformat(str(first_res.data[0]["date"])[:10])
    today = date_type.today()

    records = db.table("records").select("date, habit_id, state")\
        .eq("user_id", user_id).gte("date", str(start)).lte("date", str(today)).execute()

    by_date: dict[str, dict[str, str]] = {}
    for r in records.data:
        d = str(r["date"])[:10]
        by_date.setdefault(d, {})[str(r["habit_id"])] = r["state"]

    streak_best = 0
    run = 0
    cur = start
    while cur <= today:
        key = str(cur)
        day = by_date.get(key, {})
        has_rest = any(day.get(hid) == "rest" for hid in habit_ids)
        if has_rest:
            cur += timedelta(days=1)
            continue
        all_done = all(day.get(hid) == "done" for hid in habit_ids)
        if all_done:
            run += 1
            streak_best = max(streak_best, run)
        else:
            run = 0
        cur += timedelta(days=1)

    # streak_current: hacia atrás desde hoy
    streak_current = 0
    check = today
    while check >= start:
        key = str(check)
        day = by_date.get(key, {})
        has_rest = any(day.get(hid) == "rest" for hid in habit_ids)
        if has_rest:
            check -= timedelta(days=1)
            continue
        if all(day.get(hid) == "done" for hid in habit_ids):
            streak_current += 1
            check -= timedelta(days=1)
        else:
            break

    return {"streak_current": streak_current, "streak_best": streak_best}
```

### 1.3 Modificar `GET /records/month/{year}/{month}`

El endpoint actual devuelve solo `done` counts. Agregar un campo `pct` calculado correctamente:

```python
# Al final del endpoint get_month, antes del return, agregar:
habits_count_res = db.table("habits").select("id").eq("user_id", user_id).eq("active", True).execute()
habit_count = len(habits_count_res.data)

# Traer también los rest del mes para calcular pct correcto
rest_res = db.table("records").select("date").gte("date", start).lte("date", end)\
    .eq("state", "rest").eq("user_id", user_id).execute()
rest_by_date: dict[str, int] = {}
for r in rest_res.data:
    d = str(r["date"])
    rest_by_date[d] = rest_by_date.get(d, 0) + 1

today_str = str(date_type.today())
days_elapsed = min(int(end[-2:]), int(today_str[-2:]) if today_str[:7] == start[:7] else int(end[-2:]))
total_slots = days_elapsed * habit_count - sum(rest_by_date.values())
total_done = sum(summary.values())
pct = round(total_done / total_slots * 100, 1) if total_slots > 0 else 0

return {"summary": summary, "pct": pct, "habit_count": habit_count}
```

Nota: esto cambia la forma del response. Actualizar `api.ts` y `getMonthSummary` en consecuencia.

### 1.4 Corregir `weekday_avg`: usar dateutil en vez de months × 30

```python
# En records.py, reemplazar:
range_start = today - timedelta(days=months * 30)
# Por:
from dateutil.relativedelta import relativedelta
range_start = today - relativedelta(months=months)
```

Si `dateutil` no está en requirements.txt, agregarlo: `python-dateutil==2.9.0`

### 1.5 Corregir `weekly_trend`: ignorar semanas con 0 datos reales

```python
# Al armar result, cambiar:
result.append({"week_start": str(ws), "label": _week_label(ws), "pct": pct})
# Por:
if done > 0 or ws == current_monday:  # siempre incluir semana actual
    result.append({"week_start": str(ws), "label": _week_label(ws), "pct": pct})
```

### 1.6 Corregir `goal_progress`: usar `linked_at` como fecha de inicio

En Supabase, agregar columna `linked_at TIMESTAMPTZ DEFAULT NOW()` a la tabla `goal_habits`.

En `goals.py`, modificar `attach_habit`:
```python
db.table("goal_habits").insert({
    "goal_id": goal_id,
    "habit_id": habit_id,
    "linked_at": str(date_type.today())
}).execute()
```

En `goal_progress`, cambiar cómo se obtiene `start_date` por hábito:
```python
# En vez de usar created_at de la meta, usar el linked_at más antiguo entre los hábitos vinculados
gh_rows = db.table("goal_habits").select("habit_id, linked_at")\
    .eq("goal_id", goal_id).execute().data
if not gh_rows:
    return {"pct": 0, ...}
habit_ids = [r["habit_id"] for r in gh_rows]
start_date = min(str(r["linked_at"])[:10] for r in gh_rows)
```

---

## FASE 2 — Corregir bugs visibles en el frontend
**Objetivo:** lo que el usuario ve todos los días debe ser correcto.

### 2.1 `frontend/lib/utils.ts` — eliminar `streak()`

Borrar la función `streak()` completa. Ya no se usa — el backend la calcula.
Mantener: `formatDateHeader`, `toISODate`, `daysInMonth`, `firstWeekdayOffset`, `MONTHS`, `DAYS_SHORT`.

### 2.2 `frontend/lib/api.ts` — agregar nuevos endpoints

```typescript
// Agregar:
export const getStreak = (): Promise<{ streak_current: number; streak_best: number }> =>
  req("/records/streak")

export const getDayScore = (date: string): Promise<{
  habit_count: number; done: number; rest: number; failed: number;
  is_perfect: boolean; is_rest_day: boolean;
}> => req(`/records/day-score/${date}`)
```

Actualizar `getMonthSummary` para el nuevo response shape:
```typescript
export const getMonthSummary = (year: number, month: number): Promise<{
  summary: MonthSummary; pct: number; habit_count: number
}> => req(`/records/month/${year}/${month}`)
```

### 2.3 `frontend/app/page.tsx` — corregir métricas del dashboard

Reemplazar el cálculo local de streak y porcentaje:

```typescript
// ELIMINAR estos cálculos locales:
// const { current: currentStreak } = streak(monthlySummary, habits.length, year, month)
// const habitPcts = habits.map(h => { ... Math.round(done / days * 100) ... })
// const currentPct = Math.round(totalDoneMonth / (habits.length * days) * 100)

// AGREGAR en el estado:
const [streakData, setStreakData] = useState({ streak_current: 0, streak_best: 0 })
const [monthPct, setMonthPct] = useState(0)

// AGREGAR en load():
const [streakRes, monthRes] = await Promise.all([
  getStreak(),
  getMonthSummary(year, month),
])
setStreakData(streakRes)
setMonthPct(monthRes.pct)
// usar monthRes.summary en lugar de summary directo

// En el render, usar streakData.streak_current en lugar de currentStreak
// y monthPct en lugar del cálculo local
```

Para `habitPcts` (mejor y peor hábito), el denominador correcto es días transcurridos:
```typescript
const today = new Date()
const daysElapsed = (year === today.getFullYear() && month === today.getMonth() + 1)
  ? today.getDate()
  : daysInMonth(year, month)

const habitPcts = habits.map(h => {
  const done = Object.values(matrix).filter(dayRec => dayRec[h.id] === 'done').length
  return { id: h.id, name: h.name, pct: daysElapsed > 0 ? Math.round(done / daysElapsed * 100) : 0 }
})
```

### 2.4 `frontend/app/stats/page.tsx` — usar streak del backend

```typescript
// ELIMINAR:
// const { current: currentStreak, best: bestStreak } = streak(summary, total, year, month)

// AGREGAR estado:
const [streakData, setStreakData] = useState({ streak_current: 0, streak_best: 0 })

// En el useEffect global (carga una sola vez):
getStreak().then(setStreakData)

// En render usar streakData.streak_current y streakData.streak_best
// Para perfectDays, usar monthRes.summary igual que antes pero con denominador correcto
```

### 2.5 `frontend/app/tasks/page.tsx` — corregir sankeyData

```typescript
// REEMPLAZAR:
// const sankeyData = {
//   completed: allTasks.filter(t => t.completed).length,
//   overdue:   allTasks.filter(t => !t.completed && ...).length,
//   pending:   allTasks.filter(t => !t.completed && ...).length,
// }

// POR (filtrar por tab activa):
const tabTasks = allTasks.filter(t => t.type === tab)
const sankeyData = {
  completed: tabTasks.filter(t => t.completed).length,
  overdue:   tabTasks.filter(t => !t.completed && !!t.deadline && t.deadline < today).length,
  pending:   tabTasks.filter(t => !t.completed && (!t.deadline || t.deadline >= today)).length,
}
```

### 2.6 `frontend/components/top-nav.tsx` — agregar Calendar al nav

```typescript
// En NAV_MAIN, agregar:
import { Activity, BarChart2, Target, ClipboardList, Bell, Settings, Sun, Moon, CalendarDays } from "lucide-react"

const NAV_MAIN = [
  { href: "/",         icon: Activity,      label: "Hábitos"      },
  { href: "/stats",    icon: BarChart2,     label: "Estadísticas" },
  { href: "/goals",    icon: Target,        label: "Metas"        },
  { href: "/tasks",    icon: ClipboardList, label: "Tareas"       },
  { href: "/calendar", icon: CalendarDays,  label: "Calendario"   },
]
```

---

## FASE 3 — Limpiar código muerto
**Objetivo:** eliminar ruido sin romper nada.

### 3.1 Borrar `frontend/components/nav.tsx`
Archivo completo (35 líneas). No está importado en ningún lugar. Eliminarlo.

### 3.2 Limpiar `frontend/lib/utils.ts`
- Eliminar `formatDateHeader` — no está importada en ningún archivo
- Verificar que después de eliminar `streak()` en 2.1 no queden imports rotos

### 3.3 Limpiar `frontend/lib/api.ts`
- Eliminar el comentario duplicado `// ── Tasks ──` de la línea 83 (la sección vacía entre Goals y el segundo bloque de Tasks)

### 3.4 Corregir `main.py`: CORS en producción
```python
# Reemplazar:
allow_origins=["*"]
# Por:
import os
ALLOWED_ORIGINS = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",")
app.add_middleware(CORSMiddleware, allow_origins=ALLOWED_ORIGINS, ...)
```
Agregar `ALLOWED_ORIGINS=https://tu-dominio.com` en el `.env` de producción.

---

## FASE 4 — Task description + modelo de datos
**Objetivo:** preparar el modelo de Task para el nuevo organigrama.

### 4.1 Supabase: agregar columna `description` a la tabla `tasks`

Ejecutar en Supabase SQL editor:
```sql
ALTER TABLE tasks ADD COLUMN description TEXT;
```

### 4.2 `backend/models.py` — agregar `description`

```python
class TaskCreate(BaseModel):
    title: str
    type: str
    deadline: Optional[str] = None
    parent_task_id: Optional[int] = None
    description: Optional[str] = None   # ← nuevo

class TaskUpdate(BaseModel):
    title: Optional[str] = None
    completed: Optional[bool] = None
    deadline: Optional[str] = None
    description: Optional[str] = None   # ← nuevo
```

### 4.3 `backend/routers/tasks.py` — pasar description en INSERT y PATCH

```python
# En POST /tasks/:
res = db.table("tasks").insert({
    ...
    "description": body.description,
}).execute()

# En PATCH /tasks/{task_id}:
# Ya usa model_dump(exclude_unset=True) — funciona automáticamente
```

### 4.4 `frontend/lib/types.ts` — agregar description a Task

```typescript
export interface Task {
  id: number
  title: string
  description: string | null   // ← nuevo
  type: "daily" | "weekly" | "monthly"
  deadline: string | null
  completed: boolean
  created_at: string
  parent_task_id: number | null
  dep_ids: number[]
}
```

### 4.5 `frontend/lib/api.ts` — pasar description en createTask y updateTask

```typescript
export const createTask = (data: {
  title: string; type: string; deadline?: string;
  parent_task_id?: number; description?: string   // ← nuevo
}): Promise<Task> => req("/tasks", { method: "POST", body: JSON.stringify(data) })

export const updateTask = (id: number, data: {
  title?: string; completed?: boolean; deadline?: string | null;
  description?: string | null   // ← nuevo
}): Promise<Task> => req(`/tasks/${id}`, { method: "PATCH", body: JSON.stringify(data) })
```

---

## FASE 5 — Reescribir task-graph.tsx
**Objetivo:** canvas libre con nodos drag-to-connect y descripción oculta al tocar.

### 5.1 Concepto del nuevo componente

El nuevo `task-graph.tsx` debe:
- Renderizar en un `<canvas>` o SVG de tamaño libre (no una grilla de columnas)
- Cada nodo muestra solo el **título** de la tarea
- Al **tocar/clickear** un nodo, se expande mostrando la **descripción**
- Para **conectar** dos nodos: click largo o botón de "conectar" en el nodo origen, luego click en el nodo destino
- La conexión crea una dependencia (`dep_ids`) via `POST /tasks/{id}/deps/{depId}`
- Las flechas son dirigidas: de la tarea dependiente hacia la tarea requerida
- Los nodos se pueden **arrastrar** libremente por el canvas
- Un nodo **bloqueado** (sus deps no están completadas) se muestra con opacidad reducida y un candado

### 5.2 Estructura del componente

```typescript
"use client"

// Estado del canvas:
// - nodePositions: Record<number, { x: number; y: number }> — posiciones en el canvas
// - selectedNode: number | null — nodo con descripción expandida
// - connectingFrom: number | null — nodo origen en modo conexión
// - dragging: { nodeId: number; offsetX: number; offsetY: number } | null

// Props:
// tasks: Task[] — solo las raíces de la tab activa
// allTasks: Task[] — todas las tareas para resolver deps
// onAddTask: (title, deadline, parentId?) => Promise<void>
// onConnect: (taskId, depId) => Promise<void>
// onDisconnect: (taskId, depId) => Promise<void>

// Persistencia de posiciones: localStorage key "fenix_graph_positions_{tab}"
// Al montar, cargar posiciones guardadas. Si un nodo nuevo no tiene posición, asignarle una aleatoria.
```

### 5.3 Layout inicial de nodos

Cuando un nodo no tiene posición guardada, calcular una posición inicial basada en el nivel de dependencia:
```typescript
function getInitialPosition(task: Task, allTasks: Task[], index: number) {
  const level = getDepLevel(task, allTasks) // 0 = sin deps, 1 = depende de otros, etc.
  return {
    x: 60 + (level * 280),
    y: 60 + (index % 4) * 120
  }
}
```

### 5.4 Render de nodos

Cada nodo es un `<div>` posicionado absolutamente dentro de un contenedor `position: relative`:

```typescript
// Nodo cerrado (solo título):
<div
  style={{ position: 'absolute', left: pos.x, top: pos.y, width: 200 }}
  className={`rounded-xl border px-3 py-2.5 cursor-pointer select-none
    ${isBlocked ? 'opacity-50 border-zinc-700' : 'border-zinc-600 bg-zinc-900'}
    ${isSelected ? 'ring-2 ring-green-400' : ''}
    ${isConnectingTarget ? 'ring-2 ring-blue-400' : ''}`}
  onPointerDown={handlePointerDown}
  onClick={handleClick}
>
  <p className="text-sm font-medium text-zinc-100 truncate">{task.title}</p>
  {isBlocked && <Lock size={10} className="text-zinc-500 mt-1"/>}
</div>

// Nodo expandido (título + descripción):
// misma estructura + descripción visible debajo del título
```

### 5.5 Render de conexiones (flechas)

Usar un `<svg>` absoluto encima del canvas con `pointer-events: none`:

```typescript
// Para cada dep_id de cada tarea, dibujar una flecha de task → dep
// Calcular los puntos de conexión desde los bordes de los nodos (no sus centros)
// Usar path bezier: M source_right,source_mid C mid,source_mid mid,dep_mid dep_left,dep_mid
```

### 5.6 Modo conexión

```typescript
// Agregar en cada nodo un botón pequeño "+" que al clickear:
// 1. setConnectingFrom(task.id)
// 2. El cursor cambia a crosshair
// 3. Al clickear otro nodo: onConnect(connectingFrom, clickedNode.id)
// 4. setConnectingFrom(null)
// 5. Escape cancela el modo conexión
```

---

## FASE 6 — Mejoras menores de UX
**Objetivo:** pulir detalles que mejoran la experiencia sin cambiar la lógica.

### 6.1 Settings: drag-and-drop para reordenar hábitos

El endpoint `PUT /habits/reorder` ya existe en el backend. Solo falta la UI.

En `settings/page.tsx`, agregar drag-and-drop nativo (HTML5 draggable):
```typescript
// En la lista de hábitos, hacer cada item draggable
// Al soltar, construir el array ordered_ids y llamar:
// await req("/habits/reorder", { method: "PUT", body: JSON.stringify(orderedIds) })
// No usar librerías externas — el drag nativo con onDragStart/onDragOver/onDrop es suficiente
```

### 6.2 Notifications: persistir logros en Supabase

Crear tabla en Supabase:
```sql
CREATE TABLE achievements (
  id SERIAL PRIMARY KEY,
  user_id UUID NOT NULL,
  type TEXT NOT NULL,         -- 'perfect_day' | 'best_week' | 'tasks_uptodate'
  date DATE NOT NULL,
  meta JSONB,                 -- datos adicionales del logro
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, type, date)
);
```

Crear `backend/routers/achievements.py`:
```python
# GET /achievements — lista logros del usuario (últimos 30 días)
# POST /achievements — crea o actualiza un logro (upsert por user_id + type + date)
```

En `notifications/page.tsx`:
- Al montar, cargar logros desde `GET /achievements` en vez de calcular en cliente
- Detectar logros nuevos del día actual y persistirlos via `POST /achievements`

### 6.3 Error handling: reemplazar `catch { load() }` silencioso

En `page.tsx` (handleCycle y handleMoodSelect) y en cualquier otro lugar que tenga:
```typescript
try { await setRecord(...) } catch { load() }
```

Reemplazar por:
```typescript
try {
  await setRecord(ds, habitId, next ?? null)
} catch (err) {
  console.error("Error guardando registro:", err)
  // Revertir el estado optimista
  setMatrix(prev => ({ ...prev, [ds]: { ...(prev[ds] ?? {}) } }))
  load()
  // Mostrar un toast o mensaje de error al usuario
}
```

Agregar un componente `Toast` simple en `components/toast.tsx` para mostrar errores.

---

## Orden de ejecución recomendado

```
FASE 1 → FASE 2 → FASE 3 → FASE 4 → FASE 5 → FASE 6
```

Cada fase puede commitearse por separado. El proyecto debe correr correctamente al terminar cada una.

**Antes de FASE 1:** verificar que el entorno local está corriendo (`uvicorn main:app --reload` y `npm run dev`).

**Después de FASE 1:** probar manualmente los nuevos endpoints con curl o Postman antes de continuar.

**Después de FASE 4:** verificar en Supabase que la columna `description` existe en `tasks` y que `linked_at` existe en `goal_habits`.

**Después de FASE 5:** el componente viejo `task-graph.tsx` puede eliminarse una vez que el nuevo funcione correctamente.

---

## Archivos que NO tocar

- `backend/routers/habits.py` — correcto
- `backend/routers/mood.py` — correcto
- `backend/routers/reminders.py` — correcto
- `backend/auth.py` — correcto
- `backend/database.py` — correcto
- `frontend/components/habit-cell.tsx` — correcto
- `frontend/components/trend-chart.tsx` — correcto
- `frontend/components/weekday-chart.tsx` — correcto
- `frontend/components/monthly-ekg-chart.tsx` — correcto
- `frontend/components/mood-emoji.tsx` — correcto
- `frontend/components/sankey-chart.tsx` — correcto (solo el cálculo en tasks/page.tsx)
- `frontend/lib/quote-utils.ts` — correcto
- `frontend/app/goals/page.tsx` — correcto (solo recibe mejora del backend en FASE 1)
- `frontend/app/reminders/page.tsx` — correcto
- `frontend/app/calendar/page.tsx` — correcto (solo agregar al nav en FASE 2.6)
- `frontend/lib/supabase.ts` — correcto
- `frontend/context/auth-context.tsx` — correcto

---

## Resumen de cambios por archivo

| Archivo | Fase | Tipo de cambio |
|---|---|---|
| `backend/routers/records.py` | 1 | Nuevo endpoint streak, day-score, fix pct |
| `backend/models.py` | 4 | Agregar description a Task |
| `backend/routers/tasks.py` | 4 | Pasar description en insert/patch |
| `backend/main.py` | 3 | CORS variable de entorno |
| `frontend/lib/utils.ts` | 2-3 | Eliminar streak(), formatDateHeader |
| `frontend/lib/api.ts` | 2-4 | Nuevos endpoints, actualizar tipos |
| `frontend/lib/types.ts` | 4 | description en Task |
| `frontend/app/page.tsx` | 2 | Usar streak y pct del backend |
| `frontend/app/stats/page.tsx` | 2 | Usar streak del backend |
| `frontend/app/tasks/page.tsx` | 2 | sankeyData por tab |
| `frontend/components/top-nav.tsx` | 2 | Agregar Calendar al nav |
| `frontend/components/task-graph.tsx` | 5 | Reescribir completo |
| `frontend/components/nav.tsx` | 3 | Eliminar |
| `frontend/app/settings/page.tsx` | 6 | Drag-and-drop reorder |
| `frontend/app/notifications/page.tsx` | 6 | Persistir logros |
