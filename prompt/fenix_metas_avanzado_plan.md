# Fénix — Plan: sistema completo de Metas, vínculo Tarea↔Rutina y Logros
> Ejecutar en orden. Verificar que el proyecto corre correctamente al terminar cada paso.

---

## Contexto

Este plan conecta las piezas que hoy viven separadas en la cabeza del usuario:

1. **Dependencias entre metas** — una meta grande depende de metas más chicas (ej. "Ir a Cuba" depende de "Quedar fijo en el trabajo")
2. **Tipo de meta** — de acción (depende del esfuerzo propio) vs de mentalización (no depende del usuario, solo se acompaña con un ritual)
3. **Horizonte de la meta** — corto plazo vs largo plazo, como filtro/etiqueta
4. **Vínculo flexible tarea↔bloque de rutina** — un bloque de rutina (ej. "Estudiar 19:00-20:00") puede vincular una tarea distinta cada día, sin estar atado para siempre a la misma
5. **Sección de Logros** — metas completadas se archivan ahí
6. **Vista de organigrama de metas** — además de la vista de tarjetas que ya existe

---

## PASO 1 — Supabase: cambios de esquema

```sql
-- 1.1 Dependencias entre metas (igual patrón que task_deps)
CREATE TABLE goal_deps (
  id SERIAL PRIMARY KEY,
  goal_id INTEGER NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  depends_on_goal_id INTEGER NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  UNIQUE(goal_id, depends_on_goal_id)
);
ALTER TABLE goal_deps ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own" ON goal_deps USING (
  goal_id IN (SELECT id FROM goals WHERE user_id = auth.uid())
);

-- 1.2 Tipo y horizonte de meta
ALTER TABLE goals ADD COLUMN goal_type TEXT NOT NULL DEFAULT 'action';
  -- 'action' = depende del esfuerzo del usuario
  -- 'mindset' = no depende del usuario, se acompaña con un ritual
ALTER TABLE goals ADD COLUMN horizon TEXT NOT NULL DEFAULT 'long';
  -- 'short' = corto plazo (días/semanas)
  -- 'long'  = largo plazo (meses/años)
ALTER TABLE goals ADD COLUMN completed_at TIMESTAMPTZ DEFAULT NULL;
  -- NULL = meta activa. Con fecha = completada, va a Logros.

-- 1.3 Vínculo de tarea a bloques de rutina (ambas tablas de bloques)
ALTER TABLE routine_blocks ADD COLUMN task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL;
ALTER TABLE routine_day_blocks ADD COLUMN task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL;

-- 1.4 Vínculo de tarea específico POR DÍA (para que el bloque de plantilla
--     pueda tener una tarea distinta cada día sin modificar la plantilla)
CREATE TABLE routine_block_day_tasks (
  id SERIAL PRIMARY KEY,
  user_id UUID NOT NULL,
  block_id INTEGER NOT NULL REFERENCES routine_blocks(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
  UNIQUE(block_id, date)
);
ALTER TABLE routine_block_day_tasks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own" ON routine_block_day_tasks USING (user_id = auth.uid());

-- 1.5 Nota: routine_day_blocks no tiene tabla de completions separada como
--     routine_blocks (guarda completed directo en la fila). No es un bug —
--     day_blocks son únicos por fecha y no necesitan historial multi-fecha
--     como sí necesitan los bloques de plantilla reutilizables. No se toca.

-- 1.6 Tabla de logros (pendiente del plan de notificaciones anterior)
CREATE TABLE achievements (
  id SERIAL PRIMARY KEY,
  user_id UUID NOT NULL,
  type TEXT NOT NULL,
  date DATE NOT NULL,
  meta JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, type, date)
);
ALTER TABLE achievements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own" ON achievements USING (user_id = auth.uid());
```

---

## PASO 2 — Backend: modelos en `backend/models.py`

Agregar:

```python
# ── Metas: tipo, horizonte, dependencias ───────────────────────────────────────

class GoalCreate(BaseModel):
    title: str
    description: Optional[str] = None
    commitment: Optional[str] = None
    deadline: Optional[str] = None
    image_url: Optional[str] = None
    goal_type: str = "action"     # 'action' | 'mindset'
    horizon: str = "long"          # 'short' | 'long'

class GoalUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    commitment: Optional[str] = None
    deadline: Optional[str] = None
    image_url: Optional[str] = None
    goal_type: Optional[str] = None
    horizon: Optional[str] = None
    completed_at: Optional[str] = None   # set a fecha para marcar como logro, null para reabrir

class GoalDepCreate(BaseModel):
    depends_on_goal_id: int

# ── Vínculo tarea-rutina por día ────────────────────────────────────────────────

class BlockDayTaskSet(BaseModel):
    block_id: int
    date: str
    task_id: Optional[int] = None   # null = quitar vínculo de ese día
```

Modificar `BlockCreate`, `BlockUpdate`, `DayBlockCreate`, `DayBlockUpdate` (ya definidos en el plan de Rutina) para incluir:

```python
class BlockCreate(BaseModel):
    # ...campos existentes...
    task_id: Optional[int] = None

class BlockUpdate(BaseModel):
    # ...campos existentes...
    task_id: Optional[int] = None

class DayBlockCreate(BaseModel):
    # ...campos existentes...
    task_id: Optional[int] = None

class DayBlockUpdate(BaseModel):
    # ...campos existentes...
    task_id: Optional[int] = None
```

---

## PASO 3 — Backend: extender `backend/routers/goals.py`

Agregar estos endpoints al router existente:

```python
# ── Dependencias entre metas ────────────────────────────────────────────────────

@router.get("/{goal_id}/deps")
def get_goal_deps(goal_id: int, user_id: str = Depends(get_user_id)):
    db = get_db()
    rows = db.table("goal_deps").select("depends_on_goal_id")\
        .eq("goal_id", goal_id).execute().data
    return [r["depends_on_goal_id"] for r in rows]

@router.post("/{goal_id}/deps")
def add_goal_dep(goal_id: int, body: GoalDepCreate, user_id: str = Depends(get_user_id)):
    db = get_db()
    existing = db.table("goal_deps").select("id")\
        .eq("goal_id", goal_id).eq("depends_on_goal_id", body.depends_on_goal_id).execute().data
    if not existing:
        db.table("goal_deps").insert({
            "goal_id": goal_id,
            "depends_on_goal_id": body.depends_on_goal_id,
        }).execute()
    return {"ok": True}

@router.delete("/{goal_id}/deps/{dep_id}", status_code=204)
def remove_goal_dep(goal_id: int, dep_id: int, user_id: str = Depends(get_user_id)):
    db = get_db()
    db.table("goal_deps").delete()\
        .eq("goal_id", goal_id).eq("depends_on_goal_id", dep_id).execute()


# ── Vista de organigrama completo ───────────────────────────────────────────────

@router.get("/graph")
def get_goals_graph(user_id: str = Depends(get_user_id)):
    """
    Retorna todas las metas activas (no completadas) con sus dependencias,
    listas para renderizar como organigrama.
    """
    db = get_db()
    goals = db.table("goals").select("*")\
        .eq("user_id", user_id).is_("completed_at", "null").execute().data

    goal_ids = [g["id"] for g in goals]
    deps = []
    if goal_ids:
        deps = db.table("goal_deps").select("goal_id, depends_on_goal_id")\
            .in_("goal_id", goal_ids).execute().data

    return {"goals": goals, "deps": deps}


# ── Completar / archivar meta ───────────────────────────────────────────────────

@router.post("/{goal_id}/complete")
def complete_goal(goal_id: int, user_id: str = Depends(get_user_id)):
    db = get_db()
    from datetime import date as date_type
    res = db.table("goals").update({"completed_at": str(date_type.today())})\
        .eq("id", goal_id).eq("user_id", user_id).execute()
    if not res.data:
        raise HTTPException(404, "Goal not found")
    return res.data[0]

@router.post("/{goal_id}/reopen")
def reopen_goal(goal_id: int, user_id: str = Depends(get_user_id)):
    db = get_db()
    res = db.table("goals").update({"completed_at": None})\
        .eq("id", goal_id).eq("user_id", user_id).execute()
    if not res.data:
        raise HTTPException(404, "Goal not found")
    return res.data[0]

@router.get("/achievements")
def get_achievements_goals(user_id: str = Depends(get_user_id)):
    """Metas completadas, para la sección de Logros."""
    db = get_db()
    return db.table("goals").select("*")\
        .eq("user_id", user_id).not_.is_("completed_at", "null")\
        .order("completed_at", desc=True).execute().data
```

**Modificar el endpoint existente `GET /goals`** para que solo devuelva metas activas por defecto:

```python
@router.get("/")
def get_goals(user_id: str = Depends(get_user_id)):
    db = get_db()
    return db.table("goals").select("*")\
        .eq("user_id", user_id).is_("completed_at", "null")\
        .order("created_at").execute().data
```

**Modificar `goal_progress`** para ramificar según `goal_type`:

```python
@router.get("/{goal_id}/progress")
def goal_progress(goal_id: int, user_id: str = Depends(get_user_id)):
    db = get_db()
    goal_res = db.table("goals").select("goal_type").eq("id", goal_id).execute().data
    if not goal_res:
        raise HTTPException(404, "Goal not found")
    goal_type = goal_res[0]["goal_type"]

    gh_rows = db.table("goal_habits").select("habit_id, linked_at")\
        .eq("goal_id", goal_id).execute().data
    if not gh_rows:
        return {"goal_type": goal_type, "pct": 0, "perfect_days": 0,
                "active_days": 0, "streak_current": 0, "streak_best": 0}

    habit_ids = [r["habit_id"] for r in gh_rows]
    start_date = min(str(r["linked_at"])[:10] for r in gh_rows)

    from datetime import date as date_type, timedelta
    today = date_type.today()
    start = date_type.fromisoformat(start_date)

    records_res = db.table("records").select("date, habit_id, state")\
        .in_("habit_id", habit_ids).gte("date", str(start)).lte("date", str(today))\
        .eq("user_id", user_id).execute()

    by_date: dict[str, dict[str, str]] = {}
    for r in records_res.data:
        d = str(r["date"])[:10]
        by_date.setdefault(d, {})[str(r["habit_id"])] = r["state"]

    if goal_type == "mindset":
        # Racha de PRESENCIA: alcanza con que al menos un hábito vinculado
        # esté en 'done' ese día. Sin %, sin todo-o-nada.
        streak_current = 0
        check = today
        while check >= start:
            day = by_date.get(str(check), {})
            present = any(day.get(hid) == "done" for hid in habit_ids)
            if present:
                streak_current += 1
                check -= timedelta(days=1)
            else:
                break

        streak_best = 0
        run = 0
        cur = start
        while cur <= today:
            day = by_date.get(str(cur), {})
            present = any(day.get(hid) == "done" for hid in habit_ids)
            if present:
                run += 1
                streak_best = max(streak_best, run)
            else:
                run = 0
            cur += timedelta(days=1)

        return {
            "goal_type": "mindset",
            "streak_current": streak_current,
            "streak_best": streak_best,
        }

    else:
        # Meta de acción: PROMEDIO PONDERADO en vez de todo-o-nada.
        # Cada día vale (hábitos done / hábitos no-rest), no 0 o 1.
        total_pct = 0.0
        active_days = 0
        perfect_days = 0

        cur = start
        while cur <= today:
            day = by_date.get(str(cur), {})
            rest_count = sum(1 for hid in habit_ids if day.get(hid) == "rest")
            active_habits = len(habit_ids) - rest_count
            if active_habits <= 0:
                cur += timedelta(days=1)
                continue
            done_count = sum(1 for hid in habit_ids if day.get(hid) == "done")
            day_pct = done_count / active_habits
            total_pct += day_pct
            active_days += 1
            if day_pct == 1.0:
                perfect_days += 1
            cur += timedelta(days=1)

        pct = round((total_pct / active_days) * 100, 1) if active_days > 0 else 0

        # Streak sigue siendo todo-o-nada (eso sí tiene sentido para "racha")
        streak_current = 0
        check = today
        while check >= start:
            day = by_date.get(str(check), {})
            rest_count = sum(1 for hid in habit_ids if day.get(hid) == "rest")
            active_habits = len(habit_ids) - rest_count
            if active_habits <= 0:
                check -= timedelta(days=1)
                continue
            done_count = sum(1 for hid in habit_ids if day.get(hid) == "done")
            if done_count == active_habits:
                streak_current += 1
                check -= timedelta(days=1)
            else:
                break

        streak_best = 0
        run = 0
        cur = start
        while cur <= today:
            day = by_date.get(str(cur), {})
            rest_count = sum(1 for hid in habit_ids if day.get(hid) == "rest")
            active_habits = len(habit_ids) - rest_count
            if active_habits <= 0:
                cur += timedelta(days=1)
                continue
            done_count = sum(1 for hid in habit_ids if day.get(hid) == "done")
            if done_count == active_habits:
                run += 1
                streak_best = max(streak_best, run)
            else:
                run = 0
            cur += timedelta(days=1)

        return {
            "goal_type": "action",
            "pct": pct,
            "perfect_days": perfect_days,
            "active_days": active_days,
            "streak_current": streak_current,
            "streak_best": streak_best,
        }
```

---

## PASO 4 — Backend: extender `backend/routers/routine.py`

Agregar endpoints para el vínculo de tarea por día:

```python
@router.post("/blocks/day-task")
def set_block_day_task(body: BlockDayTaskSet, user_id: str = Depends(get_user_id)):
    """
    Asigna (o quita) una tarea específica a un bloque de plantilla para una fecha.
    No modifica la plantilla — solo aplica a ese día.
    """
    db = get_db()
    existing = db.table("routine_block_day_tasks").select("id")\
        .eq("block_id", body.block_id).eq("date", body.date)\
        .eq("user_id", user_id).execute().data

    if body.task_id is None:
        if existing:
            db.table("routine_block_day_tasks").delete()\
                .eq("id", existing[0]["id"]).execute()
        return {"ok": True}

    if existing:
        db.table("routine_block_day_tasks").update({"task_id": body.task_id})\
            .eq("id", existing[0]["id"]).execute()
    else:
        db.table("routine_block_day_tasks").insert({
            "user_id": user_id,
            "block_id": body.block_id,
            "date": body.date,
            "task_id": body.task_id,
        }).execute()
    return {"ok": True}
```

**Modificar `GET /routine/day/{date}`** para incluir la tarea del día en cada bloque de plantilla, y completar también la tarea vinculada cuando se completa el bloque:

```python
# Dentro de get_day(), después de armar template_blocks, agregar:
block_ids = [b["id"] for b in blocks_res]
day_tasks = {}
if block_ids:
    dt_res = db.table("routine_block_day_tasks").select("block_id, task_id")\
        .in_("block_id", block_ids).eq("date", date).eq("user_id", user_id).execute().data
    day_tasks = {r["block_id"]: r["task_id"] for r in dt_res}

# Resolver detalles de cada tarea vinculada (para mostrar título y estado)
all_task_ids = set(t for t in day_tasks.values() if t) | \
               set(b["task_id"] for b in blocks_res if b.get("task_id"))
tasks_map = {}
if all_task_ids:
    tasks_res = db.table("tasks").select("id, title, completed")\
        .in_("id", list(all_task_ids)).execute().data
    tasks_map = {t["id"]: t for t in tasks_res}

template_blocks = [{
    **b,
    "completed": completions.get(b["id"], False),
    # La tarea del día tiene prioridad sobre la tarea fija del bloque
    "effective_task_id": day_tasks.get(b["id"]) or b.get("task_id"),
    "task": tasks_map.get(day_tasks.get(b["id"]) or b.get("task_id"))
} for b in blocks_res]
```

**Modificar `POST /routine/complete`** para también completar la tarea vinculada del día:

```python
# Después de sincronizar el hábito, agregar:
day_task_res = db.table("routine_block_day_tasks").select("task_id")\
    .eq("block_id", body.block_id).eq("date", body.date).execute().data
effective_task_id = day_task_res[0]["task_id"] if day_task_res else None
if not effective_task_id:
    block_task_res = db.table("routine_blocks").select("task_id")\
        .eq("id", body.block_id).execute().data
    effective_task_id = block_task_res[0].get("task_id") if block_task_res else None

if effective_task_id:
    db.table("tasks").update({"completed": body.completed})\
        .eq("id", effective_task_id).eq("user_id", user_id).execute()
```

---

## PASO 5 — Backend: tabla y router `achievements` (pendiente del plan anterior)

Verificar que el router `backend/routers/achievements.py` del plan de notificaciones esté creado y registrado en `main.py`. Si no existe, crearlo:

```python
from fastapi import APIRouter, Depends
from database import get_db
from auth import get_user_id

router = APIRouter(prefix="/achievements", tags=["achievements"])

@router.get("/")
def get_achievements(user_id: str = Depends(get_user_id)):
    db = get_db()
    return db.table("achievements").select("*")\
        .eq("user_id", user_id).order("date", desc=True).limit(30).execute().data

@router.post("/")
def upsert_achievement(type: str, date: str, meta: dict = None, user_id: str = Depends(get_user_id)):
    db = get_db()
    existing = db.table("achievements").select("id")\
        .eq("user_id", user_id).eq("type", type).eq("date", date).execute().data
    if not existing:
        db.table("achievements").insert({
            "user_id": user_id, "type": type, "date": date, "meta": meta or {}
        }).execute()
    return {"ok": True}
```

En `main.py`:
```python
from routers import habits, records, tasks, goals, reminders, mood, routine, achievements
# ...
app.include_router(achievements.router)
```

---

## PASO 6 — Frontend: tipos en `frontend/lib/types.ts`

```typescript
// Actualizar Goal:
export interface Goal {
  id: number
  title: string
  description: string | null
  commitment: string | null
  deadline: string | null
  image_url: string | null
  created_at: string
  habit_ids: string[]
  goal_type: "action" | "mindset"
  horizon: "short" | "long"
  completed_at: string | null
}

// Actualizar GoalProgress (ahora es unión discriminada):
export type GoalProgress =
  | { goal_type: "action"; pct: number; perfect_days: number; active_days: number; streak_current: number; streak_best: number }
  | { goal_type: "mindset"; streak_current: number; streak_best: number }

export interface GoalsGraph {
  goals: Goal[]
  deps: { goal_id: number; depends_on_goal_id: number }[]
}

// Actualizar RoutineBlock y RoutineDayBlock — agregar:
//   task_id: number | null
//   effective_task_id?: number | null  (solo en la respuesta de /routine/day)
//   task?: { id: number; title: string; completed: boolean } | null  (solo en /routine/day)
```

---

## PASO 7 — Frontend: endpoints en `frontend/lib/api.ts`

```typescript
// ── Metas: dependencias, tipo, logros ───────────────────────────────────────────

export const getGoalDeps = (goalId: number): Promise<number[]> =>
  req(`/goals/${goalId}/deps`)

export const addGoalDep = (goalId: number, dependsOnGoalId: number): Promise<void> =>
  req(`/goals/${goalId}/deps`, { method: "POST", body: JSON.stringify({ depends_on_goal_id: dependsOnGoalId }) })

export const removeGoalDep = (goalId: number, depId: number): Promise<void> =>
  req(`/goals/${goalId}/deps/${depId}`, { method: "DELETE" })

export const getGoalsGraph = (): Promise<GoalsGraph> =>
  req("/goals/graph")

export const completeGoal = (goalId: number): Promise<Goal> =>
  req(`/goals/${goalId}/complete`, { method: "POST" })

export const reopenGoal = (goalId: number): Promise<Goal> =>
  req(`/goals/${goalId}/reopen`, { method: "POST" })

export const getCompletedGoals = (): Promise<Goal[]> =>
  req("/goals/achievements")

// ── Rutina: tarea del día por bloque ────────────────────────────────────────────

export const setBlockDayTask = (blockId: number, date: string, taskId: number | null): Promise<void> =>
  req("/routine/blocks/day-task", { method: "POST", body: JSON.stringify({ block_id: blockId, date, task_id: taskId }) })

// ── Logros generales ─────────────────────────────────────────────────────────────

export const getAchievements = (): Promise<{ id: number; type: string; date: string; meta: any }[]> =>
  req("/achievements")
```

Actualizar `createGoal` y `updateGoal` para incluir `goal_type` y `horizon`:

```typescript
export const createGoal = (data: {
  title: string; description?: string; commitment?: string; deadline?: string;
  image_url?: string; goal_type?: "action" | "mindset"; horizon?: "short" | "long"
}): Promise<Goal> => req("/goals", { method: "POST", body: JSON.stringify(data) })
```

---

## PASO 8 — Frontend: actualizar `frontend/app/goals/page.tsx`

Cambios principales:

1. **Selector de tipo y horizonte al crear/editar meta**: dos grupos de botones — "Acción / Mentalización" y "Corto plazo / Largo plazo".

2. **Render condicional del progreso** según `goal_type`:

```typescript
function ProgressDisplay({ progress }: { progress: GoalProgress }) {
  if (progress.goal_type === "mindset") {
    return (
      <div className="mt-3">
        <p className="text-2xl font-bold text-amber-400">{progress.streak_current} días</p>
        <p className="text-xs text-zinc-500">conectándote con esta meta</p>
      </div>
    )
  }
  return (
    <div className="mt-3">
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs text-zinc-500">Progreso</span>
        <span className="text-sm font-bold" style={{ color: semanticColor(progress.pct) }}>
          {progress.pct}%
        </span>
      </div>
      <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
        <div className="h-full rounded-full" style={{
          width: `${progress.pct}%`,
          backgroundColor: semanticColor(progress.pct)
        }}/>
      </div>
    </div>
  )
}
```

3. **Botón "Marcar como logro"** en cada card — llama a `completeGoal(id)` y la quita de la vista activa.

4. **Toggle de vista**: "Tarjetas" / "Organigrama" arriba de la lista, junto al botón de nueva meta.

5. **Ordenar las cards por horizonte**: primero `short`, después `long`, agrupadas con un separador de sección.

---

## PASO 9 — Frontend: nuevo componente `frontend/components/goal-graph.tsx`

Similar estructura al `task-graph.tsx` planeado anteriormente — canvas libre con nodos arrastrables y conexiones de dependencia. Diferencias:

- Los nodos son Metas, no Tareas
- Color del nodo según `goal_type`: ámbar para acción, gris/teal para mentalización
- Click en nodo expande mostrando: descripción, compromiso, % o racha según tipo
- Conectar dos metas llama a `addGoalDep`
- Metas completadas no aparecen en el grafo (ya están en Logros)

```typescript
"use client"

import { useState, useEffect, useRef } from "react"
import { Goal, GoalsGraph } from "@/lib/types"
import { getGoalsGraph, addGoalDep, removeGoalDep } from "@/lib/api"

// Reutilizar el mismo patrón de canvas libre + drag-to-connect
// definido en el plan de task-graph: nodePositions en localStorage,
// modo conexión con botón "+", flechas SVG superpuestas.

// Color por tipo:
function goalColor(goal: Goal): string {
  return goal.goal_type === "action" ? "#fb923c" : "#94a3b8"
}
```

---

## PASO 10 — Frontend: sección de Logros

Recomendación: pestaña dentro de `/goals` (Activas / Logros), no un ítem nuevo en el nav.

```typescript
"use client"

import { useEffect, useState } from "react"
import { getCompletedGoals, reopenGoal } from "@/lib/api"
import { Goal } from "@/lib/types"

function AchievementsTab() {
  const [goals, setGoals] = useState<Goal[]>([])

  useEffect(() => { getCompletedGoals().then(setGoals) }, [])

  return (
    <div className="space-y-3">
      {goals.length === 0 && (
        <p className="text-sm text-zinc-600">Todavía no completaste ninguna meta. ¡Vas a llegar!</p>
      )}
      {goals.map(g => (
        <div key={g.id} className="gc p-4">
          <p className="text-sm font-semibold text-zinc-200">{g.title}</p>
          <p className="text-xs text-zinc-500 mt-1">
            Completada el {new Date(g.completed_at!).toLocaleDateString("es-UY")}
          </p>
        </div>
      ))}
    </div>
  )
}
```

---

## PASO 11 — Frontend: vínculo tarea-rutina por día en el modal de bloque

Modificar el `BlockModal` del plan de Rutina para agregar un selector de tarea:

```typescript
// Agregar estado:
const [taskId, setTaskId] = useState<number | null>(block?.effective_task_id ?? block?.task_id ?? null)
const [tasks, setTasks] = useState<Task[]>([])

useEffect(() => { getTasks().then(setTasks) }, [])

// En el render, después del selector de hábito:
<div className="mb-3">
  <label className="text-[10px] uppercase tracking-widest text-zinc-600 mb-1.5 block">
    Tarea de hoy (opcional)
  </label>
  <select className="w-full bg-zinc-900/80 border border-slate-700/40 rounded-xl px-3 py-2.5
    text-sm text-zinc-400 outline-none"
    value={taskId ?? ""} onChange={e => setTaskId(e.target.value ? Number(e.target.value) : null)}>
    <option value="">— Sin vincular —</option>
    {tasks.filter(t => !t.completed).map(t => (
      <option key={t.id} value={t.id}>{t.title}</option>
    ))}
  </select>
</div>

// En handleSave, si es un bloque de plantilla (no day block) y se eligió tarea:
if (!isDay && taskId !== (block?.effective_task_id ?? null)) {
  await setBlockDayTask(block.id, date, taskId)
}
```

Y en el render del bloque dentro del timeline, mostrar la tarea vinculada con su propio check:

```typescript
{block.task && (
  <div className="flex items-center gap-2 mt-2 pt-2 border-t border-slate-700/20">
    <button onClick={e => {
      e.stopPropagation()
      updateTask(block.task.id, { completed: !block.task.completed }).then(load)
    }}
      className={`w-4 h-4 rounded border flex items-center justify-center
        ${block.task.completed ? "bg-cyan-500 border-cyan-500" : "border-slate-600"}`}>
      {block.task.completed && <Check size={9} className="text-white"/>}
    </button>
    <span className={`text-[11px] ${block.task.completed ? "line-through text-zinc-600" : "text-cyan-300"}`}>
      {block.task.title}
    </span>
  </div>
)}
```

---

## PASO 12 — Verificación final

- [ ] Crear una meta de tipo "mindset" muestra racha de presencia, no %
- [ ] Crear una meta de tipo "action" muestra % con promedio ponderado (no todo-o-nada)
- [ ] Vincular dos metas con dependencia y verla reflejada en `/goals/graph`
- [ ] Toggle Tarjetas/Organigrama funciona en la pantalla de Metas
- [ ] Marcar una meta como completada la mueve a Logros y la saca de la vista activa
- [ ] Un bloque de Rutina puede tener una tarea distinta vinculada cada día sin tocar la plantilla
- [ ] Completar el bloque en Rutina marca la tarea vinculada como completada
- [ ] La tabla `achievements` existe y el endpoint responde sin error 500

---

## Archivos modificados

| Archivo | Tipo de cambio |
|---|---|
| Supabase SQL | goal_deps, columnas en goals, task_id en routine_blocks/day_blocks, routine_block_day_tasks, achievements |
| `backend/models.py` | Modelos de metas, deps y vínculo tarea-día |
| `backend/routers/goals.py` | Deps, graph, complete/reopen, progress ramificado |
| `backend/routers/routine.py` | day-task endpoint, day view extendido, complete extendido |
| `backend/routers/achievements.py` | Nuevo (o verificar existente) |
| `backend/main.py` | Registrar achievements si falta |
| `frontend/lib/types.ts` | Goal, GoalProgress, GoalsGraph, campos task_id |
| `frontend/lib/api.ts` | Nuevos endpoints |
| `frontend/app/goals/page.tsx` | Tipo/horizonte, progreso condicional, toggle de vista, tab de Logros |
| `frontend/components/goal-graph.tsx` | Nuevo |
| Modal de bloque en `frontend/app/routine/page.tsx` | Selector de tarea del día |
