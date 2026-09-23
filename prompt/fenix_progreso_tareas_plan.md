# Fénix — Plan: progreso de metas basado en tareas (además de hábitos)

## Contexto y objetivo

Hoy el progreso de una meta de Acción se calcula SOLO a partir de los hábitos vinculados (promedio ponderado de records). Pero hay metas que no se construyen con hábitos diarios, sino con **una secuencia de pasos que se completan una vez** — por ejemplo "Cursar y graduarme", cuyo avance real es: legalizar en MINREX → embajada → envío → legalizar en Uruguay → presentar a la UdelaR → revalidar → graduarse.

El usuario quiere SENTIR que se acerca a la meta final: cada paso vencido debe mover una barra de progreso. Para eso, una meta debe poder calcular su progreso a partir de **tareas completadas vinculadas a ella**, no solo de hábitos.

Objetivo: una meta de Acción puede tener progreso por hábitos, por tareas, o por ambos. Cuando tiene tareas vinculadas, la barra avanza a medida que se completan.

---

## PASO 1 — Supabase: vincular tareas a metas

Agregar una forma de asociar tareas a una meta. Una tarea pertenece a lo sumo a una meta.

```sql
ALTER TABLE tasks ADD COLUMN goal_id INTEGER REFERENCES goals(id) ON DELETE SET NULL;
```

(Si ya existe alguna relación tarea-meta de un plan anterior, omitir este paso y usar la existente.)

---

## PASO 2 — Backend: modelos

En `backend/models.py`, agregar `goal_id` opcional a los modelos de tarea:

```python
class TaskCreate(BaseModel):
    title: str
    type: str = "general"
    deadline: Optional[str] = None
    parent_task_id: Optional[int] = None
    description: Optional[str] = None
    goal_id: Optional[int] = None   # ← nuevo

class TaskUpdate(BaseModel):
    title: Optional[str] = None
    deadline: Optional[str] = None
    completed: Optional[bool] = None
    description: Optional[str] = None
    parent_task_id: Optional[int] = None
    goal_id: Optional[int] = None   # ← nuevo
```

Asegurarse de incluir `goal_id` en el INSERT y en el UPDATE del router de tasks.

---

## PASO 3 — Backend: progreso de meta combinando hábitos + tareas

Modificar `goal_progress` en `backend/routers/goals.py`. La lógica nueva para metas de tipo `action`:

```python
@router.get("/{goal_id}/progress")
def goal_progress(goal_id: int, user_id: str = Depends(get_user_id)):
    db = get_db()
    goal_res = db.table("goals").select("goal_type").eq("id", goal_id).execute().data
    if not goal_res:
        raise HTTPException(404, "Goal not found")
    goal_type = goal_res[0]["goal_type"]

    # ── MINDSET: racha de presencia (sin cambios respecto al plan anterior) ──
    if goal_type == "mindset":
        # ... mantener la lógica de racha de presencia ya existente ...
        return { "goal_type": "mindset", "streak_current": ..., "streak_best": ... }

    # ── ACTION: combinar progreso por hábitos y por tareas ──

    # 1. Progreso por TAREAS vinculadas
    tasks = db.table("tasks").select("id, completed")\
        .eq("goal_id", goal_id).eq("user_id", user_id).execute().data
    task_total = len(tasks)
    task_done = sum(1 for t in tasks if t["completed"])
    task_pct = (task_done / task_total) if task_total > 0 else None

    # 2. Progreso por HÁBITOS vinculados (lógica de promedio ponderado ya existente)
    gh_rows = db.table("goal_habits").select("habit_id, linked_at")\
        .eq("goal_id", goal_id).execute().data
    habit_pct = None
    if gh_rows:
        # ... calcular el promedio ponderado de records como en el plan anterior ...
        # resultado en variable habit_pct (0.0 a 1.0), o None si no hay datos
        habit_pct = calcular_promedio_ponderado(gh_rows)  # placeholder

    # 3. Combinar los dos progresos
    #    - Si solo hay tareas → progreso = task_pct
    #    - Si solo hay hábitos → progreso = habit_pct
    #    - Si hay ambos → promedio de los dos (50/50)
    parts = [p for p in [task_pct, habit_pct] if p is not None]
    overall = (sum(parts) / len(parts)) if parts else 0.0
    pct = round(overall * 100, 1)

    return {
        "goal_type": "action",
        "pct": pct,
        "task_total": task_total,
        "task_done": task_done,
        "has_habits": habit_pct is not None,
        "has_tasks": task_total > 0,
        # mantener streak_current / streak_best del cálculo por hábitos si existen
    }
```

Nota de diseño: cuando una meta tiene tareas Y hábitos, el progreso es 50% tareas + 50% hábitos. Para metas como "Graduarme" que solo tienen tareas (sin hábitos), el progreso es puramente la fracción de tareas completadas — exactamente lo que el usuario quiere sentir.

---

## PASO 4 — Frontend: tipos

En `frontend/lib/types.ts`, extender el progreso de acción:

```typescript
export type GoalProgress =
  | {
      goal_type: "action"
      pct: number
      task_total: number
      task_done: number
      has_habits: boolean
      has_tasks: boolean
      streak_current?: number
      streak_best?: number
    }
  | { goal_type: "mindset"; streak_current: number; streak_best: number }
```

Agregar `goal_id` opcional al tipo `Task`.

---

## PASO 5 — Frontend: API

En `frontend/lib/api.ts`, actualizar `createTask` y `updateTask` para aceptar `goal_id`. Agregar un helper para asignar una tarea a una meta si hace falta.

---

## PASO 6 — Frontend: mostrar el progreso de tareas en la card de meta

En `frontend/app/goals/page.tsx`, en el `ProgressDisplay` de metas de acción, cuando la meta tiene tareas mostrar también el conteo:

```typescript
if (progress.goal_type === "action") {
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
      {progress.has_tasks && (
        <p className="text-[11px] text-zinc-500 mt-1.5">
          {progress.task_done} de {progress.task_total} pasos completados
        </p>
      )}
    </div>
  )
}
```

Así "Cursar y graduarme" mostraría "1 de 7 pasos completados" con la barra al 14%, y cada paso que el usuario complete la hace subir — el sentimiento de "cada vez más cerca" que busca.

---

## PASO 7 — Frontend: asignar una tarea a una meta

En el modal de creación/edición de tareas (el `TaskDetailModal` y el formulario de nueva tarea), agregar un selector opcional de meta:

```typescript
<div className="mb-3">
  <label className="text-sm text-zinc-400 mb-1.5 block">Parte de la meta (opcional)</label>
  <select value={goalId ?? ""} onChange={e => setGoalId(e.target.value ? Number(e.target.value) : null)}>
    <option value="">— Ninguna —</option>
    {goals.map(g => <option key={g.id} value={g.id}>{g.title}</option>)}
  </select>
</div>
```

Cargar la lista de metas con `getGoals()` al abrir el modal.

---

## PASO 8 — Verificación final

- [ ] Se puede asignar una tarea a una meta desde el modal de tarea
- [ ] Una meta de acción SOLO con tareas (sin hábitos) muestra progreso = fracción de tareas completadas
- [ ] Completar una tarea vinculada hace subir la barra de la meta inmediatamente
- [ ] La card de la meta muestra "X de N pasos completados" cuando tiene tareas
- [ ] Una meta con hábitos Y tareas combina ambos progresos (50/50)
- [ ] Una meta solo con hábitos sigue funcionando igual que antes (no se rompió nada)
- [ ] Las metas de mentalización siguen mostrando racha de presencia, sin cambios

---

## Archivos modificados

| Archivo | Tipo de cambio |
|---|---|
| Supabase SQL | `goal_id` en tasks |
| `backend/models.py` | `goal_id` en TaskCreate/TaskUpdate |
| `backend/routers/tasks.py` | Incluir goal_id en INSERT/UPDATE |
| `backend/routers/goals.py` | Progreso combinando hábitos + tareas |
| `frontend/lib/types.ts` | GoalProgress extendido, goal_id en Task |
| `frontend/lib/api.ts` | goal_id en createTask/updateTask |
| `frontend/app/goals/page.tsx` | Mostrar "X de N pasos" y barra por tareas |
| `frontend/components/task-detail-modal.tsx` | Selector de meta |
