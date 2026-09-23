# Fénix — Plan: sugerencia diaria de "qué hacer ahora"
> Versión mínima: usa solo datos que ya existen en la base. No agrega ningún campo nuevo que el usuario tenga que llenar.

---

## Contexto

El usuario pierde tiempo decidiendo qué tarea atacar primero, y a veces decide por gusto personal en vez de por urgencia real, sin notarlo. La solución no es que el sistema decida por él — es que le muestre **una sugerencia con el motivo**, calculada con datos que ya existen (deadline, antigüedad sin tocar, si bloquea a otras tareas). El usuario sigue eligiendo, pero con información real delante.

No se agrega ningún campo nuevo a `tasks`. No se le pide nada al usuario. Es puramente un cálculo sobre datos existentes.

---

## PASO 1 — Backend: endpoint de sugerencia

Agregar en `backend/routers/tasks.py`:

```python
@router.get("/suggested")
def get_suggested_task(user_id: str = Depends(get_user_id)):
    """
    Calcula la tarea más urgente de hoy usando solo datos existentes:
    - Días hasta el deadline (cuanto menos quede, más urgente)
    - Días sin tocar la tarea desde su creación (estancamiento)
    - Si bloquea a otras tareas activas (desatascar el sistema)

    No pide ningún dato nuevo al usuario. Si no hay tareas pendientes
    con deadline ni bloqueos, retorna None.
    """
    db = get_db()
    from datetime import date as date_type

    tasks_res = db.table("tasks").select("*")\
        .eq("user_id", user_id).eq("completed", False).execute()
    tasks = tasks_res.data
    if not tasks:
        return {"task": None, "reason": None}

    deps_res = db.table("task_deps").select("task_id, depends_on_task_id").execute()
    deps = deps_res.data

    # Cuántas tareas activas dependen de cada tarea (cuántas desbloquea)
    blocks_count: dict[int, int] = {}
    for d in deps:
        dep_id = d["depends_on_task_id"]
        blocks_count[dep_id] = blocks_count.get(dep_id, 0) + 1

    today = date_type.today()
    scored = []

    for t in tasks:
        score = 0
        reasons = []

        # Factor 1: urgencia por deadline
        if t.get("deadline"):
            deadline = date_type.fromisoformat(t["deadline"])
            days_left = (deadline - today).days
            if days_left < 0:
                score += 100
                reasons.append(f"venció hace {abs(days_left)} día(s)")
            elif days_left == 0:
                score += 90
                reasons.append("vence hoy")
            elif days_left <= 3:
                score += 70 - days_left * 5
                reasons.append(f"vence en {days_left} día(s)")
            elif days_left <= 7:
                score += 30
                reasons.append(f"vence en {days_left} días")

        # Factor 2: estancamiento (creada hace tiempo, sin completar)
        created = date_type.fromisoformat(str(t["created_at"])[:10])
        age_days = (today - created).days
        if age_days >= 14:
            score += 25
            reasons.append(f"está pendiente desde hace {age_days} días")
        elif age_days >= 7:
            score += 10

        # Factor 3: desbloquea otras tareas
        unblocks = blocks_count.get(t["id"], 0)
        if unblocks > 0:
            score += unblocks * 15
            reasons.append(f"desbloquea {unblocks} tarea(s) más")

        if score > 0:
            scored.append((score, t, reasons))

    if not scored:
        return {"task": None, "reason": None}

    scored.sort(key=lambda x: x[0], reverse=True)
    best_score, best_task, best_reasons = scored[0]

    return {
        "task": best_task,
        "reason": " · ".join(best_reasons[:2]),  # máximo 2 motivos, para no saturar
    }
```

---

## PASO 2 — Frontend: tipo y endpoint en `frontend/lib/api.ts`

```typescript
export interface SuggestedTask {
  task: Task | null
  reason: string | null
}

export const getSuggestedTask = (): Promise<SuggestedTask> =>
  req("/tasks/suggested")
```

---

## PASO 3 — Frontend: componente de sugerencia

Crear `frontend/components/suggested-task-card.tsx`:

```typescript
"use client"

import { useEffect, useState } from "react"
import { Sparkles, ArrowRight } from "lucide-react"
import { getSuggestedTask, SuggestedTask } from "@/lib/api"
import { useRouter } from "next/navigation"

export function SuggestedTaskCard() {
  const [data, setData] = useState<SuggestedTask | null>(null)
  const router = useRouter()

  useEffect(() => {
    getSuggestedTask().then(setData)
  }, [])

  if (!data || !data.task) return null

  return (
    <div className="gc p-4 mb-3 border-amber-500/20"
      style={{ background: "rgba(251,146,60,0.06)" }}>
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-lg bg-amber-500/15 flex items-center justify-center shrink-0">
          <Sparkles size={15} className="text-amber-400"/>
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[10px] uppercase tracking-widest text-amber-500/70 mb-1">
            Sugerido para hoy
          </p>
          <p className="text-sm font-semibold text-zinc-100">{data.task.title}</p>
          {data.reason && (
            <p className="text-xs text-zinc-500 mt-1">{data.reason}</p>
          )}
        </div>
        <button
          onClick={() => router.push("/tasks")}
          className="shrink-0 p-2 rounded-lg hover:bg-zinc-800/50 transition-colors">
          <ArrowRight size={16} className="text-zinc-500"/>
        </button>
      </div>
    </div>
  )
}
```

---

## PASO 4 — Integrar en el dashboard principal

En `frontend/app/page.tsx`, importar y renderizar arriba de todo, antes de la grilla de hábitos:

```typescript
import { SuggestedTaskCard } from "@/components/suggested-task-card"

// En el render, justo después del header de la página, antes de la grilla:
<SuggestedTaskCard />
```

---

## PASO 5 — Verificación final

- [ ] El endpoint `/tasks/suggested` responde sin error cuando no hay tareas pendientes (retorna `task: null`)
- [ ] Una tarea con deadline próximo aparece sugerida con el motivo correcto
- [ ] Una tarea vieja sin deadline pero estancada por 14+ días también puede aparecer sugerida
- [ ] Una tarea que bloquea a otras sube en el ranking
- [ ] El card no aparece si no hay ninguna sugerencia razonable (evitar ruido falso)
- [ ] No se agregó ningún campo nuevo a la tabla `tasks` ni se le pide nada al usuario

---

## Nota de diseño

Esto es intencionalmente la versión más simple posible. No hay:
- Campo de esfuerzo estimado
- Campo de energía requerida
- Cruce con el ánimo diario
- Feedback al completar

Si después de usarlo un tiempo se nota que falta precisión, esas mejoras se evalúan por separado — nunca antes de validar que esta versión mínima ya ayuda en la práctica.

---

## Archivos modificados

| Archivo | Tipo de cambio |
|---|---|
| `backend/routers/tasks.py` | Nuevo endpoint `/suggested` |
| `frontend/lib/api.ts` | Tipo `SuggestedTask` + endpoint |
| `frontend/components/suggested-task-card.tsx` | Nuevo |
| `frontend/app/page.tsx` | Integrar el card arriba del dashboard |
