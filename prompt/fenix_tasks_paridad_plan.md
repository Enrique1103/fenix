# Fénix — Plan: paridad de funciones entre lista y organigrama de tareas

## Contexto

Hoy la vista de lista de Tareas permite completar, y presumiblemente editar/eliminar. La vista de organigrama (`task-graph.tsx`) solo muestra los nodos y permite agregar subtareas — no se puede completar, editar, ni ver/editar la descripción desde ahí. Tampoco el formulario de creación expone el campo `description` que ya existe en la base de datos.

El objetivo: **todo lo que se puede hacer desde la lista, se puede hacer desde el grafo, y viceversa.**

Además, el modal de creación/edición de tareas debe seguir el MISMO estilo visual que ya tiene el modal "Nueva meta" en `frontend/app/goals/page.tsx` — mismo header con título y botón X, mismos inputs con fondo oscuro y bordes sutiles, mismo botón final de ancho completo en verde. Revisar ese modal como referencia visual antes de construir el de tareas.

---

## PASO 0 — Tomar como referencia el modal "Nueva meta"

Antes de construir nada, leer el componente del modal de creación de metas en `frontend/app/goals/page.tsx` (el que muestra "Nueva meta" con los campos Tipo, Horizonte, Imagen, Título, Descripción, Compromiso, Fecha límite) y replicar exactamente:

- La estructura del header: título a la izquierda, botón X a la derecha, mismo tamaño de fuente y peso
- El estilo de cada input/textarea: mismo fondo, mismo borde, mismo radio de esquina, mismo padding
- El estilo de los botones tipo toggle (como "Acción" / "Mentalización") si aplica a algún campo de tareas
- El botón final de ancho completo en verde con el texto de acción ("Crear meta" → "Crear tarea" / "Guardar")
- El mismo overlay de fondo (ya corregido a `bg-black/60`)

Usar las mismas clases de Tailwind que ya usa ese modal, no inventar un estilo nuevo. Si el modal de metas usa un componente compartido de input/textarea, reutilizarlo en el de tareas en vez de duplicar estilos inline.

---

## PASO 1 — Agregar campo descripción al formulario de creación

En `frontend/app/tasks/page.tsx`, ubicar el componente `AddForm` (o como se llame el formulario de nueva tarea/subtarea) y agregar un textarea opcional, con el MISMO estilo visual que el textarea de "Descripción" del modal de metas:

```typescript
// Agregar estado:
const [description, setDescription] = useState("")

// Agregar al JSX, después del input de título — mismo estilo que goals:
<div className="mb-4">
  <label className="text-sm text-zinc-400 mb-1.5 block">Descripción</label>
  <textarea
    value={description}
    onChange={e => setDescription(e.target.value)}
    placeholder="¿Qué hay que hacer exactamente?"
    className="w-full bg-zinc-900/70 border border-slate-700/40 rounded-xl px-4 py-3
      text-sm text-zinc-200 placeholder:text-zinc-500 outline-none resize-none h-20
      focus:border-green-500/40"
  />
</div>

// Al enviar el formulario, incluir description en el payload de createTask:
onAdd(title, deadline, parentId, description || undefined)
```

Actualizar la función `handleAddTask` en la página para pasar `description` a `createTask`:

```typescript
function handleAddTask(title: string, deadline?: string, parentId?: number, description?: string) {
  return createTask({ title, type: "general", deadline, parent_task_id: parentId, description }).then(load)
}
```

Verificar que `createTask` en `frontend/lib/api.ts` ya acepta `description` en su tipo (debería estar desde el plan anterior que agregó el campo a la base de datos) — si no, agregarlo.

---

## PASO 2 — Crear un modal de edición/detalle de tarea reutilizable, con el estilo de "Nueva meta"

Crear `frontend/components/task-detail-modal.tsx` — este modal se va a usar TANTO desde la lista como desde el grafo, así se garantiza paridad real (un solo componente, dos puntos de entrada). El diseño debe verse como una versión de tareas del modal "Nueva meta":

```typescript
"use client"

import { useState } from "react"
import { X, Trash2, Check } from "lucide-react"
import { Task } from "@/lib/types"
import { updateTask, deleteTask } from "@/lib/api"
import { DateInput } from "@/components/date-input"

interface TaskDetailModalProps {
  task: Task
  onClose: () => void
  onSaved: () => void
}

export function TaskDetailModal({ task, onClose, onSaved }: TaskDetailModalProps) {
  const [title, setTitle] = useState(task.title)
  const [description, setDescription] = useState(task.description ?? "")
  const [deadline, setDeadline] = useState<string | null>(task.deadline)
  const [completed, setCompleted] = useState(task.completed)
  const [saving, setSaving] = useState(false)

  async function handleSave() {
    setSaving(true)
    try {
      await updateTask(task.id, { title, description, deadline, completed })
      onSaved()
      onClose()
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    await deleteTask(task.id)
    onSaved()
    onClose()
  }

  async function handleToggleComplete() {
    const next = !completed
    setCompleted(next)
    await updateTask(task.id, { completed: next })
    onSaved()
  }

  return (
    <div className="fixed inset-0 bg-black/60 z-30 flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-lg bg-[#0f172a] rounded-2xl border border-slate-700/40
        max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>

        {/* Header — igual que "Nueva meta": título a la izquierda, X a la derecha */}
        <div className="flex items-center justify-between px-6 pt-6 pb-2">
          <h2 className="text-lg font-bold text-zinc-100">Detalle de tarea</h2>
          <button onClick={onClose} className="text-zinc-500 hover:text-zinc-300 transition-colors">
            <X size={20}/>
          </button>
        </div>

        <div className="px-6 pb-6 space-y-4">

          {/* Estado completada — toggle visual simple */}
          <div className="flex items-center gap-3 pt-2">
            <button
              onClick={handleToggleComplete}
              className={`w-7 h-7 rounded-full border flex items-center justify-center shrink-0 transition-all
                ${completed ? "bg-green-500 border-green-500" : "border-slate-600"}`}>
              {completed && <Check size={14} className="text-white"/>}
            </button>
            <p className="text-sm font-medium text-zinc-300">
              {completed ? "Completada" : "Pendiente"}
            </p>
          </div>

          {/* Título — mismo estilo que el input de Título en metas */}
          <div>
            <label className="text-sm text-zinc-400 mb-1.5 block">Título</label>
            <input
              value={title}
              onChange={e => setTitle(e.target.value)}
              className="w-full bg-zinc-900/70 border border-slate-700/40 rounded-xl px-4 py-3
                text-sm text-zinc-200 outline-none focus:border-green-500/40"
            />
          </div>

          {/* Descripción — mismo estilo que el textarea de metas */}
          <div>
            <label className="text-sm text-zinc-400 mb-1.5 block">Descripción</label>
            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Sin descripción"
              className="w-full bg-zinc-900/70 border border-slate-700/40 rounded-xl px-4 py-3
                text-sm text-zinc-200 placeholder:text-zinc-500 outline-none resize-none h-24
                focus:border-green-500/40"
            />
          </div>

          {/* Fecha límite — mismo ícono y label que en metas */}
          <div>
            <label className="text-sm text-zinc-400 mb-1.5 block flex items-center gap-1.5">
              Fecha límite
            </label>
            <DateInput value={deadline} onChange={setDeadline} placeholder="Sin fecha límite"/>
          </div>

          {/* Acciones */}
          <div className="flex gap-2 pt-2">
            <button onClick={handleDelete}
              className="px-4 py-3 rounded-xl border border-red-500/30 bg-red-500/8 text-red-400">
              <Trash2 size={16}/>
            </button>
            <button onClick={onClose}
              className="flex-1 py-3 rounded-xl border border-slate-700/40 text-zinc-400 text-sm font-medium">
              Cancelar
            </button>
          </div>

          {/* Botón principal — mismo estilo que "Crear meta": verde, ancho completo */}
          <button onClick={handleSave} disabled={saving}
            className="w-full py-3.5 rounded-xl bg-green-600 hover:bg-green-700 text-white
              text-sm font-semibold transition-colors disabled:opacity-50">
            {saving ? "Guardando..." : "Guardar cambios"}
          </button>
        </div>
      </div>
    </div>
  )
}
```

Nota: ajustar los valores exactos de color/clase una vez que se inspeccione el componente real del modal de metas en el Paso 0 — el código arriba es la aproximación basada en la captura, pero debe calzar con las clases reales que use ese componente (por ejemplo si usa una clase compartida `.gc` o `.modal-input` definida en globals.css, reutilizarla en vez de repetir el inline).

---

## PASO 3 — Conectar el modal a la vista de lista

En `frontend/app/tasks/page.tsx`, en el componente `TaskNode` (el de la vista de lista), agregar estado para abrir el modal de detalle:

```typescript
// En el componente de página principal:
const [detailTask, setDetailTask] = useState<Task | null>(null)

// Pasar un handler a TaskNode para abrir el detalle, por ejemplo en el click del título
// (sin interferir con el checkbox de completar rápido que ya existe):
<span onClick={() => setDetailTask(task)} className="cursor-pointer">{task.title}</span>

// Al final del render de la página:
{detailTask && (
  <TaskDetailModal
    task={detailTask}
    onClose={() => setDetailTask(null)}
    onSaved={load}
  />
)}
```

---

## PASO 4 — Conectar el mismo modal al organigrama

En `frontend/components/task-graph.tsx`, ubicar el componente `GraphNode` y agregar el mismo patrón:

```typescript
// En el componente TaskGraph (el padre que ya recibe onAddTask):
// Agregar prop nueva:
interface TaskGraphProps {
  tasks: Task[]
  allTasks: Task[]
  onAddTask: (...) => void
  onTaskClick: (task: Task) => void  // ← nuevo
}

// En GraphNode, agregar el click handler en el nodo (sin interferir con el drag):
// Usar el mismo patrón de DRAG_THRESHOLD que ya existe para distinguir click de arrastre.
function GraphNode({ task, onClick, ... }) {
  return (
    <g onClick={() => onClick(task)} className="cursor-pointer">
      {/* contenido existente del nodo */}
    </g>
  )
}
```

En `frontend/app/tasks/page.tsx`, donde se renderiza `<TaskGraph>`, pasar el mismo `setDetailTask`:

```typescript
<TaskGraph
  tasks={roots}
  allTasks={allTasks}
  onAddTask={handleAddTask}
  onTaskClick={(task) => setDetailTask(task)}
/>
```

Así el mismo `TaskDetailModal` se abre sea cual sea la vista activa — completar, editar título/descripción/fecha, y eliminar, funcionan idénticos desde lista o desde grafo, con el mismo lenguaje visual del modal de metas.

---

## PASO 5 — Verificación final

- [ ] El modal de detalle de tarea se ve visualmente consistente con el modal "Nueva meta" (mismo header, mismos inputs, mismo botón final)
- [ ] Crear una tarea nueva permite escribir una descripción opcional, con el mismo estilo
- [ ] Desde la vista de lista, tocar una tarea abre el modal de detalle con título/descripción/fecha editables
- [ ] Desde la vista de organigrama, tocar un nodo abre el MISMO modal de detalle
- [ ] Marcar como completada funciona igual desde ambas vistas
- [ ] Eliminar una tarea funciona igual desde ambas vistas
- [ ] El drag-to-move de nodos en el grafo sigue funcionando sin abrir el modal por error (verificar que el click solo se dispara si no hubo arrastre, usando el mismo `DRAG_THRESHOLD` que ya existe en el componente)
- [ ] El overlay del nuevo modal usa `bg-black/60`, igual que el resto de modales ya corregidos

---

## Archivos modificados

| Archivo | Tipo de cambio |
|---|---|
| `frontend/components/task-detail-modal.tsx` | Nuevo, con estilo calcado del modal de metas |
| `frontend/components/task-graph.tsx` | Agregar `onTaskClick` y click handler en nodos |
| `frontend/app/tasks/page.tsx` | Campo descripción en AddForm con estilo de metas, estado de modal, conectar lista y grafo |
| `frontend/lib/api.ts` | Verificar que `createTask`/`updateTask` aceptan `description` |
