# Fénix — Plan: pantalla Rutina
> Ejecutar en orden. El proyecto debe correr correctamente al terminar cada paso.

---

## Concepto

Una pantalla de planificación diaria con:
- Timeline vertical por horas con línea roja en tiempo real
- Plantillas de rutina reutilizables (evita duplicar datos por día)
- Bloques con título, hora, categoría, hábito vinculado y notas
- Drag vertical para mover bloques de hora
- Categorías personalizables con botón +
- Sincronización: completar un bloque vinculado marca el hábito como `done`
- Dark y light theme

---

## PASO 1 — Supabase: tablas nuevas

Ejecutar en el SQL editor de Supabase en este orden:

```sql
-- Plantillas de rutina
CREATE TABLE routine_templates (
  id SERIAL PRIMARY KEY,
  user_id UUID NOT NULL,
  name TEXT NOT NULL,
  color TEXT DEFAULT '#22c55e',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Bloques de una plantilla
CREATE TABLE routine_blocks (
  id SERIAL PRIMARY KEY,
  template_id INTEGER NOT NULL REFERENCES routine_templates(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  title TEXT NOT NULL,
  start_time TEXT NOT NULL,   -- "HH:MM" formato 24h
  end_time TEXT NOT NULL,     -- "HH:MM" formato 24h
  category TEXT NOT NULL,     -- 'work' | 'health' | 'personal' | custom
  category_label TEXT NOT NULL, -- nombre visible de la categoría
  category_color TEXT DEFAULT '#6366f1', -- color hex de la categoría
  habit_id TEXT DEFAULT NULL, -- FK a habits.id (opcional)
  notes TEXT DEFAULT NULL,
  ord INTEGER DEFAULT 0,      -- orden para el drag
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Categorías personalizadas por usuario
CREATE TABLE routine_categories (
  id SERIAL PRIMARY KEY,
  user_id UUID NOT NULL,
  label TEXT NOT NULL,
  color TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Ajustes puntuales por fecha (sobreescriben o agregan a la plantilla base del día)
CREATE TABLE routine_day_overrides (
  id SERIAL PRIMARY KEY,
  user_id UUID NOT NULL,
  date DATE NOT NULL,           -- fecha específica
  template_id INTEGER REFERENCES routine_templates(id) ON DELETE SET NULL,
  -- Si template_id es NULL, el día no tiene plantilla asignada
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, date)
);

-- Bloques extra para un día específico (ajustes puntuales, no en plantilla)
CREATE TABLE routine_day_blocks (
  id SERIAL PRIMARY KEY,
  user_id UUID NOT NULL,
  date DATE NOT NULL,
  title TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  category TEXT NOT NULL,
  category_label TEXT NOT NULL,
  category_color TEXT DEFAULT '#6366f1',
  habit_id TEXT DEFAULT NULL,
  notes TEXT DEFAULT NULL,
  completed BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Estado de completado de bloques de plantilla en un día específico
-- (los bloques de plantilla no tienen estado por sí mismos)
CREATE TABLE routine_block_completions (
  id SERIAL PRIMARY KEY,
  user_id UUID NOT NULL,
  block_id INTEGER NOT NULL REFERENCES routine_blocks(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  completed BOOLEAN DEFAULT FALSE,
  UNIQUE(user_id, block_id, date)
);

-- RLS: habilitar Row Level Security en todas las tablas nuevas
ALTER TABLE routine_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE routine_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE routine_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE routine_day_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE routine_day_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE routine_block_completions ENABLE ROW LEVEL SECURITY;

-- Políticas RLS (usuario solo ve sus propios datos)
CREATE POLICY "own" ON routine_templates USING (user_id = auth.uid());
CREATE POLICY "own" ON routine_blocks USING (user_id = auth.uid());
CREATE POLICY "own" ON routine_categories USING (user_id = auth.uid());
CREATE POLICY "own" ON routine_day_overrides USING (user_id = auth.uid());
CREATE POLICY "own" ON routine_day_blocks USING (user_id = auth.uid());
CREATE POLICY "own" ON routine_block_completions USING (user_id = auth.uid());
```

---

## PASO 2 — Backend: modelos en `backend/models.py`

Agregar al final del archivo:

```python
# ── Rutina ────────────────────────────────────────────────────────────────────

class TemplateCreate(BaseModel):
    name: str
    color: Optional[str] = "#22c55e"

class TemplateUpdate(BaseModel):
    name: Optional[str] = None
    color: Optional[str] = None

class BlockCreate(BaseModel):
    template_id: int
    title: str
    start_time: str           # "HH:MM"
    end_time: str             # "HH:MM"
    category: str             # 'work' | 'health' | 'personal' | custom slug
    category_label: str       # nombre visible
    category_color: str = "#6366f1"
    habit_id: Optional[str] = None
    notes: Optional[str] = None
    ord: int = 0

class BlockUpdate(BaseModel):
    title: Optional[str] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    category: Optional[str] = None
    category_label: Optional[str] = None
    category_color: Optional[str] = None
    habit_id: Optional[str] = None
    notes: Optional[str] = None
    ord: Optional[int] = None

class CategoryCreate(BaseModel):
    label: str
    color: str

class DayBlockCreate(BaseModel):
    date: str                 # "YYYY-MM-DD"
    title: str
    start_time: str
    end_time: str
    category: str
    category_label: str
    category_color: str = "#6366f1"
    habit_id: Optional[str] = None
    notes: Optional[str] = None

class DayBlockUpdate(BaseModel):
    title: Optional[str] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    category: Optional[str] = None
    category_label: Optional[str] = None
    category_color: Optional[str] = None
    habit_id: Optional[str] = None
    notes: Optional[str] = None
    completed: Optional[bool] = None

class BlockCompletion(BaseModel):
    block_id: int
    date: str                 # "YYYY-MM-DD"
    completed: bool

class DayOverride(BaseModel):
    date: str                 # "YYYY-MM-DD"
    template_id: Optional[int] = None
```

---

## PASO 3 — Backend: router `backend/routers/routine.py`

Crear el archivo completo:

```python
from fastapi import APIRouter, Depends, HTTPException
from database import get_db
from auth import get_user_id
from models import (
    TemplateCreate, TemplateUpdate,
    BlockCreate, BlockUpdate,
    CategoryCreate,
    DayBlockCreate, DayBlockUpdate,
    BlockCompletion, DayOverride,
)

router = APIRouter(prefix="/routine", tags=["routine"])


# ── Plantillas ────────────────────────────────────────────────────────────────

@router.get("/templates")
def get_templates(user_id: str = Depends(get_user_id)):
    db = get_db()
    return db.table("routine_templates").select("*")\
        .eq("user_id", user_id).order("created_at").execute().data

@router.post("/templates")
def create_template(body: TemplateCreate, user_id: str = Depends(get_user_id)):
    db = get_db()
    res = db.table("routine_templates").insert({
        "user_id": user_id,
        "name": body.name,
        "color": body.color,
    }).execute()
    return res.data[0]

@router.patch("/templates/{tid}")
def update_template(tid: int, body: TemplateUpdate, user_id: str = Depends(get_user_id)):
    db = get_db()
    data = body.model_dump(exclude_unset=True)
    res = db.table("routine_templates").update(data)\
        .eq("id", tid).eq("user_id", user_id).execute()
    if not res.data:
        raise HTTPException(404, "Template not found")
    return res.data[0]

@router.delete("/templates/{tid}", status_code=204)
def delete_template(tid: int, user_id: str = Depends(get_user_id)):
    db = get_db()
    db.table("routine_templates").delete()\
        .eq("id", tid).eq("user_id", user_id).execute()


# ── Bloques de plantilla ──────────────────────────────────────────────────────

@router.get("/templates/{tid}/blocks")
def get_blocks(tid: int, user_id: str = Depends(get_user_id)):
    db = get_db()
    return db.table("routine_blocks").select("*")\
        .eq("template_id", tid).eq("user_id", user_id)\
        .order("start_time").execute().data

@router.post("/blocks")
def create_block(body: BlockCreate, user_id: str = Depends(get_user_id)):
    db = get_db()
    res = db.table("routine_blocks").insert({
        "user_id": user_id,
        **body.model_dump(),
    }).execute()
    return res.data[0]

@router.patch("/blocks/{bid}")
def update_block(bid: int, body: BlockUpdate, user_id: str = Depends(get_user_id)):
    db = get_db()
    data = body.model_dump(exclude_unset=True)
    res = db.table("routine_blocks").update(data)\
        .eq("id", bid).eq("user_id", user_id).execute()
    if not res.data:
        raise HTTPException(404, "Block not found")
    return res.data[0]

@router.delete("/blocks/{bid}", status_code=204)
def delete_block(bid: int, user_id: str = Depends(get_user_id)):
    db = get_db()
    db.table("routine_blocks").delete()\
        .eq("id", bid).eq("user_id", user_id).execute()

@router.put("/templates/{tid}/blocks/reorder")
def reorder_blocks(tid: int, ordered_ids: list[int], user_id: str = Depends(get_user_id)):
    """Recibe lista de IDs en el nuevo orden y actualiza el campo ord."""
    db = get_db()
    for i, bid in enumerate(ordered_ids):
        db.table("routine_blocks").update({"ord": i})\
            .eq("id", bid).eq("user_id", user_id).execute()
    return {"ok": True}


# ── Categorías personalizadas ─────────────────────────────────────────────────

@router.get("/categories")
def get_categories(user_id: str = Depends(get_user_id)):
    db = get_db()
    return db.table("routine_categories").select("*")\
        .eq("user_id", user_id).order("created_at").execute().data

@router.post("/categories")
def create_category(body: CategoryCreate, user_id: str = Depends(get_user_id)):
    db = get_db()
    res = db.table("routine_categories").insert({
        "user_id": user_id,
        "label": body.label,
        "color": body.color,
    }).execute()
    return res.data[0]

@router.delete("/categories/{cid}", status_code=204)
def delete_category(cid: int, user_id: str = Depends(get_user_id)):
    db = get_db()
    db.table("routine_categories").delete()\
        .eq("id", cid).eq("user_id", user_id).execute()


# ── Vista del día ─────────────────────────────────────────────────────────────

@router.get("/day/{date}")
def get_day(date: str, user_id: str = Depends(get_user_id)):
    """
    Retorna todo lo necesario para renderizar un día:
    - template: plantilla asignada al día (o None)
    - template_blocks: bloques de la plantilla con su estado de completado para esa fecha
    - day_blocks: bloques extra específicos de esa fecha
    - habit_states: estado actual de los hábitos del día
    """
    db = get_db()

    # 1. Plantilla del día (override o None)
    override = db.table("routine_day_overrides").select("template_id")\
        .eq("date", date).eq("user_id", user_id).execute().data
    template_id = override[0]["template_id"] if override else None

    # Si no hay override, usar la última plantilla usada o la primera disponible
    if template_id is None:
        templates = db.table("routine_templates").select("id")\
            .eq("user_id", user_id).order("created_at").limit(1).execute().data
        if templates:
            template_id = templates[0]["id"]

    template = None
    template_blocks = []
    if template_id:
        tmpl_res = db.table("routine_templates").select("*")\
            .eq("id", template_id).eq("user_id", user_id).execute().data
        template = tmpl_res[0] if tmpl_res else None

        blocks_res = db.table("routine_blocks").select("*")\
            .eq("template_id", template_id).eq("user_id", user_id)\
            .order("start_time").execute().data

        # Completions para esta fecha
        block_ids = [b["id"] for b in blocks_res]
        completions = {}
        if block_ids:
            comp_res = db.table("routine_block_completions").select("block_id, completed")\
                .in_("block_id", block_ids).eq("date", date).eq("user_id", user_id).execute().data
            completions = {c["block_id"]: c["completed"] for c in comp_res}

        template_blocks = [{**b, "completed": completions.get(b["id"], False)} for b in blocks_res]

    # 2. Bloques extra del día
    day_blocks = db.table("routine_day_blocks").select("*")\
        .eq("date", date).eq("user_id", user_id).order("start_time").execute().data

    # 3. Estado de hábitos del día
    habit_states = db.table("records").select("habit_id, state")\
        .eq("date", date).eq("user_id", user_id).execute().data
    habit_map = {str(r["habit_id"]): r["state"] for r in habit_states}

    habits = db.table("habits").select("id, name, active")\
        .eq("user_id", user_id).eq("active", True).order("ord").execute().data
    habits_with_state = [{**h, "state": habit_map.get(str(h["id"]))} for h in habits]

    return {
        "template": template,
        "template_blocks": template_blocks,
        "day_blocks": day_blocks,
        "habits": habits_with_state,
    }

@router.post("/day/override")
def set_day_override(body: DayOverride, user_id: str = Depends(get_user_id)):
    """Asigna una plantilla específica a una fecha (upsert)."""
    db = get_db()
    existing = db.table("routine_day_overrides").select("id")\
        .eq("date", body.date).eq("user_id", user_id).execute().data
    if existing:
        db.table("routine_day_overrides").update({"template_id": body.template_id})\
            .eq("id", existing[0]["id"]).execute()
    else:
        db.table("routine_day_overrides").insert({
            "user_id": user_id,
            "date": body.date,
            "template_id": body.template_id,
        }).execute()
    return {"ok": True}


# ── Bloques extra del día ─────────────────────────────────────────────────────

@router.post("/day/blocks")
def create_day_block(body: DayBlockCreate, user_id: str = Depends(get_user_id)):
    db = get_db()
    res = db.table("routine_day_blocks").insert({
        "user_id": user_id,
        **body.model_dump(),
    }).execute()
    return res.data[0]

@router.patch("/day/blocks/{bid}")
def update_day_block(bid: int, body: DayBlockUpdate, user_id: str = Depends(get_user_id)):
    db = get_db()
    data = body.model_dump(exclude_unset=True)
    res = db.table("routine_day_blocks").update(data)\
        .eq("id", bid).eq("user_id", user_id).execute()
    if not res.data:
        raise HTTPException(404, "Day block not found")
    return res.data[0]

@router.delete("/day/blocks/{bid}", status_code=204)
def delete_day_block(bid: int, user_id: str = Depends(get_user_id)):
    db = get_db()
    db.table("routine_day_blocks").delete()\
        .eq("id", bid).eq("user_id", user_id).execute()


# ── Completar bloques ─────────────────────────────────────────────────────────

@router.post("/complete")
def complete_block(body: BlockCompletion, user_id: str = Depends(get_user_id)):
    """
    Marca un bloque de plantilla como completado/pendiente para una fecha.
    Si el bloque tiene habit_id vinculado, también actualiza el record del hábito.
    """
    db = get_db()

    # Upsert completion
    existing = db.table("routine_block_completions").select("id")\
        .eq("block_id", body.block_id).eq("date", body.date)\
        .eq("user_id", user_id).execute().data

    if existing:
        db.table("routine_block_completions").update({"completed": body.completed})\
            .eq("id", existing[0]["id"]).execute()
    else:
        db.table("routine_block_completions").insert({
            "user_id": user_id,
            "block_id": body.block_id,
            "date": body.date,
            "completed": body.completed,
        }).execute()

    # Si tiene hábito vinculado, sincronizar
    block = db.table("routine_blocks").select("habit_id")\
        .eq("id", body.block_id).execute().data
    if block and block[0].get("habit_id"):
        habit_id = block[0]["habit_id"]
        new_state = "done" if body.completed else None
        existing_rec = db.table("records").select("id")\
            .eq("date", body.date).eq("habit_id", habit_id)\
            .eq("user_id", user_id).execute().data
        if new_state is None:
            if existing_rec:
                db.table("records").delete()\
                    .eq("id", existing_rec[0]["id"]).execute()
        elif existing_rec:
            db.table("records").update({"state": new_state})\
                .eq("id", existing_rec[0]["id"]).execute()
        else:
            db.table("records").insert({
                "date": body.date,
                "habit_id": habit_id,
                "state": new_state,
                "user_id": user_id,
            }).execute()

    return {"ok": True}
```

---

## PASO 4 — Registrar el router en `backend/main.py`

```python
# Agregar el import:
from routers import habits, records, tasks, goals, reminders, mood, routine

# Agregar al final de los include_router:
app.include_router(routine.router)
```

---

## PASO 5 — Frontend: tipos en `frontend/lib/types.ts`

Agregar al final:

```typescript
// ── Rutina ────────────────────────────────────────────────────────────────────

export interface RoutineTemplate {
  id: number
  name: string
  color: string
  created_at: string
}

export interface RoutineBlock {
  id: number
  template_id: number
  title: string
  start_time: string       // "HH:MM"
  end_time: string         // "HH:MM"
  category: string
  category_label: string
  category_color: string
  habit_id: string | null
  notes: string | null
  ord: number
  completed?: boolean      // solo al leer el día
}

export interface RoutineDayBlock {
  id: number
  date: string
  title: string
  start_time: string
  end_time: string
  category: string
  category_label: string
  category_color: string
  habit_id: string | null
  notes: string | null
  completed: boolean
}

export interface RoutineCategory {
  id: number
  label: string
  color: string
}

export interface RoutineDayView {
  template: RoutineTemplate | null
  template_blocks: (RoutineBlock & { completed: boolean })[]
  day_blocks: RoutineDayBlock[]
  habits: { id: string; name: string; state: string | null }[]
}
```

---

## PASO 6 — Frontend: endpoints en `frontend/lib/api.ts`

Agregar al final:

```typescript
// ── Rutina ────────────────────────────────────────────────────────────────────

export const getTemplates = (): Promise<RoutineTemplate[]> =>
  req("/routine/templates")

export const createTemplate = (data: { name: string; color?: string }): Promise<RoutineTemplate> =>
  req("/routine/templates", { method: "POST", body: JSON.stringify(data) })

export const updateTemplate = (id: number, data: { name?: string; color?: string }): Promise<RoutineTemplate> =>
  req(`/routine/templates/${id}`, { method: "PATCH", body: JSON.stringify(data) })

export const deleteTemplate = (id: number): Promise<void> =>
  req(`/routine/templates/${id}`, { method: "DELETE" })

export const getTemplateBlocks = (tid: number): Promise<RoutineBlock[]> =>
  req(`/routine/templates/${tid}/blocks`)

export const createBlock = (data: Omit<RoutineBlock, "id" | "completed">): Promise<RoutineBlock> =>
  req("/routine/blocks", { method: "POST", body: JSON.stringify(data) })

export const updateBlock = (id: number, data: Partial<Omit<RoutineBlock, "id" | "template_id">>): Promise<RoutineBlock> =>
  req(`/routine/blocks/${id}`, { method: "PATCH", body: JSON.stringify(data) })

export const deleteBlock = (id: number): Promise<void> =>
  req(`/routine/blocks/${id}`, { method: "DELETE" })

export const reorderBlocks = (tid: number, orderedIds: number[]): Promise<void> =>
  req(`/routine/templates/${tid}/blocks/reorder`, { method: "PUT", body: JSON.stringify(orderedIds) })

export const getCategories = (): Promise<RoutineCategory[]> =>
  req("/routine/categories")

export const createCategory = (data: { label: string; color: string }): Promise<RoutineCategory> =>
  req("/routine/categories", { method: "POST", body: JSON.stringify(data) })

export const deleteCategory = (id: number): Promise<void> =>
  req(`/routine/categories/${id}`, { method: "DELETE" })

export const getDayView = (date: string): Promise<RoutineDayView> =>
  req(`/routine/day/${date}`)

export const setDayOverride = (date: string, templateId: number | null): Promise<void> =>
  req("/routine/day/override", { method: "POST", body: JSON.stringify({ date, template_id: templateId }) })

export const createDayBlock = (data: Omit<RoutineDayBlock, "id" | "completed">): Promise<RoutineDayBlock> =>
  req("/routine/day/blocks", { method: "POST", body: JSON.stringify(data) })

export const updateDayBlock = (id: number, data: Partial<RoutineDayBlock>): Promise<RoutineDayBlock> =>
  req(`/routine/day/blocks/${id}`, { method: "PATCH", body: JSON.stringify(data) })

export const deleteDayBlock = (id: number): Promise<void> =>
  req(`/routine/day/blocks/${id}`, { method: "DELETE" })

export const completeBlock = (blockId: number, date: string, completed: boolean): Promise<void> =>
  req("/routine/complete", { method: "POST", body: JSON.stringify({ block_id: blockId, date, completed }) })
```

---

## PASO 7 — Frontend: agregar Rutina al nav en `frontend/components/top-nav.tsx`

```typescript
import { Activity, BarChart2, Target, ClipboardList, CalendarDays, Clock } from "lucide-react"

const NAV_MAIN = [
  { href: "/",        icon: Activity,      label: "Hábitos"      },
  { href: "/stats",   icon: BarChart2,     label: "Estadísticas" },
  { href: "/goals",   icon: Target,        label: "Metas"        },
  { href: "/tasks",   icon: ClipboardList, label: "Tareas"       },
  { href: "/calendar",icon: CalendarDays,  label: "Calendario"   },
  { href: "/routine", icon: Clock,         label: "Rutina"       },
]
```

---

## PASO 8 — Frontend: crear `frontend/app/routine/page.tsx`

### Constantes y helpers

```typescript
"use client"

import { useEffect, useState, useRef, useCallback } from "react"
import { ChevronLeft, ChevronRight, Plus, Check, Pencil, Trash2, GripVertical } from "lucide-react"
import {
  getTemplates, createTemplate, updateTemplate, deleteTemplate,
  getDayView, setDayOverride,
  createBlock, updateBlock, deleteBlock, reorderBlocks,
  createDayBlock, updateDayBlock, deleteDayBlock,
  completeBlock,
  getCategories, createCategory, deleteCategory,
} from "@/lib/api"
import { RoutineTemplate, RoutineBlock, RoutineDayBlock, RoutineDayView, RoutineCategory } from "@/lib/types"

// Categorías base (siempre disponibles)
const BASE_CATEGORIES = [
  { slug: "work",     label: "Trabajo",  color: "#6366f1" },
  { slug: "health",   label: "Salud",    color: "#22c55e" },
  { slug: "personal", label: "Personal", color: "#fb923c" },
]

const HOURS = Array.from({ length: 17 }, (_, i) => i + 6) // 06:00 – 22:00
const ROW_H = 76 // px por hora en el timeline

function toISODate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
}

function timeToMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number)
  return h * 60 + m
}

function minutesToTime(m: number): string {
  const h = Math.floor(m / 60)
  const min = m % 60
  return `${String(h).padStart(2,'0')}:${String(min).padStart(2,'0')}`
}

function blockTopPx(startTime: string): number {
  const mins = timeToMinutes(startTime) - 6 * 60 // offset desde 06:00
  return (mins / 60) * ROW_H
}

function blockHeightPx(startTime: string, endTime: string): number {
  const diff = timeToMinutes(endTime) - timeToMinutes(startTime)
  return Math.max((diff / 60) * ROW_H, 40)
}

function nowTopPx(): number {
  const now = new Date()
  const mins = now.getHours() * 60 + now.getMinutes() - 6 * 60
  return (mins / 60) * ROW_H
}
```

### Estado principal de la página

```typescript
export default function RoutinePage() {
  const [date, setDate] = useState(new Date())
  const [dayView, setDayView] = useState<RoutineDayView | null>(null)
  const [templates, setTemplates] = useState<RoutineTemplate[]>([])
  const [categories, setCategories] = useState<RoutineCategory[]>([])
  const [loading, setLoading] = useState(true)
  const [nowPx, setNowPx] = useState(nowTopPx())

  // Modal de bloque
  const [modal, setModal] = useState<{
    open: boolean
    mode: "create" | "edit"
    isDay: boolean           // true = bloque del día, false = bloque de plantilla
    block: Partial<RoutineBlock & RoutineDayBlock> | null
  }>({ open: false, mode: "create", isDay: false, block: null })

  // Modal nueva plantilla
  const [tmplModal, setTmplModal] = useState(false)
  const [newTmplName, setNewTmplName] = useState("")

  // Modal nueva categoría
  const [catInput, setCatInput] = useState("")
  const [catColor, setCatColor] = useState("#8b5cf6")
  const [showCatInput, setShowCatInput] = useState(false)

  // Drag
  const dragRef = useRef<{
    blockId: number
    isDay: boolean
    startY: number
    startTime: string
  } | null>(null)
```

### Carga de datos

```typescript
  const dateStr = toISODate(date)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [view, tmpl, cats] = await Promise.all([
        getDayView(dateStr),
        getTemplates(),
        getCategories(),
      ])
      setDayView(view)
      setTemplates(tmpl)
      setCategories(cats)
    } finally {
      setLoading(false)
    }
  }, [dateStr])

  useEffect(() => { load() }, [load])

  // Línea NOW en tiempo real
  useEffect(() => {
    const interval = setInterval(() => setNowPx(nowTopPx()), 30000)
    return () => clearInterval(interval)
  }, [])

  function prevDay() { setDate(d => { const n = new Date(d); n.setDate(n.getDate()-1); return n }) }
  function nextDay() { setDate(d => { const n = new Date(d); n.setDate(n.getDate()+1); return n }) }
```

### Drag para mover bloques

```typescript
  function onDragStart(e: React.PointerEvent, blockId: number, isDay: boolean, startTime: string) {
    dragRef.current = { blockId, isDay, startY: e.clientY, startTime }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function onDragMove(e: React.PointerEvent) {
    if (!dragRef.current) return
    const dy = e.clientY - dragRef.current.startY
    const deltaMinutes = Math.round((dy / ROW_H) * 60 / 15) * 15 // snap a 15 min
    const origMins = timeToMinutes(dragRef.current.startTime)
    const newMins = Math.max(6*60, Math.min(22*60, origMins + deltaMinutes))
    // Preview visual: mover el elemento mientras arrastra
    const el = document.getElementById(`block-${dragRef.current.isDay ? 'd' : 't'}-${dragRef.current.blockId}`)
    if (el) el.style.top = `${blockTopPx(minutesToTime(newMins))}px`
  }

  async function onDragEnd(e: React.PointerEvent) {
    if (!dragRef.current) return
    const dy = e.clientY - dragRef.current.startY
    const deltaMinutes = Math.round((dy / ROW_H) * 60 / 15) * 15
    const { blockId, isDay, startTime } = dragRef.current
    dragRef.current = null

    if (Math.abs(deltaMinutes) < 15) return // sin cambio significativo

    // Calcular nueva hora
    const block = isDay
      ? dayView?.day_blocks.find(b => b.id === blockId)
      : dayView?.template_blocks.find(b => b.id === blockId)
    if (!block) return

    const origStart = timeToMinutes(block.start_time)
    const origEnd = timeToMinutes(block.end_time)
    const duration = origEnd - origStart
    const newStart = Math.max(6*60, Math.min(22*60 - duration, origStart + deltaMinutes))
    const newEnd = newStart + duration

    try {
      if (isDay) {
        await updateDayBlock(blockId, {
          start_time: minutesToTime(newStart),
          end_time: minutesToTime(newEnd),
        })
      } else {
        await updateBlock(blockId, {
          start_time: minutesToTime(newStart),
          end_time: minutesToTime(newEnd),
        })
      }
      load()
    } catch { load() }
  }
```

### Completar bloque con sincronización a hábitos

```typescript
  async function handleComplete(blockId: number, isDay: boolean, currentCompleted: boolean) {
    const next = !currentCompleted
    try {
      if (isDay) {
        await updateDayBlock(blockId, { completed: next })
        // Sincronizar hábito si tiene uno vinculado
        const block = dayView?.day_blocks.find(b => b.id === blockId)
        if (block?.habit_id) {
          // El backend de completeBlock maneja la sincronización para bloques de plantilla.
          // Para bloques del día, actualizar el record manualmente via setRecord
          const { setRecord } = await import("@/lib/api")
          await setRecord(dateStr, block.habit_id, next ? "done" : null)
        }
      } else {
        await completeBlock(blockId, dateStr, next) // sincroniza hábito automáticamente
      }
      load()
    } catch { load() }
  }
```

### Render del timeline

```typescript
  // Combinar bloques de plantilla + bloques del día, ordenados por hora
  const allBlocks = [
    ...(dayView?.template_blocks ?? []).map(b => ({ ...b, isDay: false })),
    ...(dayView?.day_blocks ?? []).map(b => ({ ...b, isDay: true })),
  ].sort((a, b) => a.start_time.localeCompare(b.start_time))

  return (
    <div className="min-h-screen bg-zinc-950 pb-28">

      {/* ── Header ── */}
      <div className="px-4 pt-4 pb-3 border-b border-slate-700/35 sticky top-[128px] z-10"
        style={{ background: "rgba(2,8,23,0.95)", backdropFilter: "blur(20px)" }}>
        <div className="flex items-center justify-between mb-3">
          <h1 className="text-lg font-bold text-zinc-100">Rutina</h1>
          <button
            onClick={() => setModal({ open: true, mode: "create", isDay: true, block: null })}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold
              bg-green-500/12 text-green-400 border border-green-500/25">
            <Plus size={13}/> Bloque
          </button>
        </div>

        {/* Selector de plantillas */}
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
          {templates.map(t => (
            <button key={t.id}
              onClick={() => { setDayOverride(dateStr, t.id).then(load) }}
              className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs border transition-all
                ${dayView?.template?.id === t.id
                  ? "bg-green-500/12 border-green-500/25 text-green-400 font-semibold"
                  : "bg-zinc-900/60 border-slate-700/40 text-zinc-500"}`}>
              {t.name}
            </button>
          ))}
          <button
            onClick={() => setTmplModal(true)}
            className="flex-shrink-0 px-3 py-1.5 rounded-full text-xs border border-dashed
              border-slate-700/40 text-zinc-600">
            + Plantilla
          </button>
        </div>
      </div>

      {/* ── Nav día ── */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-700/20">
        <button onClick={prevDay} className="p-2 rounded-lg hover:bg-zinc-800 text-zinc-500">
          <ChevronLeft size={18}/>
        </button>
        <div className="text-center">
          <p className="text-sm font-semibold text-zinc-200">
            {date.toDateString() === new Date().toDateString() ? "Hoy · " : ""}
            {date.toLocaleDateString("es-UY", { weekday: "long", day: "numeric", month: "long" })}
          </p>
          {dayView?.template && (
            <p className="text-xs text-zinc-600 mt-0.5">Plantilla: {dayView.template.name}</p>
          )}
        </div>
        <button onClick={nextDay} className="p-2 rounded-lg hover:bg-zinc-800 text-zinc-500">
          <ChevronRight size={18}/>
        </button>
      </div>

      {/* ── Hábitos del día ── */}
      {dayView && dayView.habits.length > 0 && (
        <div className="mx-4 mt-3 p-3 rounded-xl bg-zinc-900/60 border border-slate-700/35">
          <p className="text-[10px] uppercase tracking-widest text-zinc-600 mb-2">Hábitos de hoy</p>
          <div className="flex flex-wrap gap-1.5">
            {dayView.habits.map(h => (
              <span key={h.id} className={`text-xs px-2.5 py-1 rounded-full border transition-all
                ${h.state === "done"
                  ? "bg-green-500/15 border-green-500/25 text-green-400"
                  : h.state === "rest"
                  ? "bg-zinc-700/30 border-zinc-700/40 text-zinc-500"
                  : "bg-zinc-900/40 border-slate-700/30 text-zinc-600"}`}>
                {h.state === "done" ? "✓ " : ""}{h.name}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* ── Timeline ── */}
      <div className="relative mx-4 mt-4" style={{ height: `${HOURS.length * ROW_H}px` }}>

        {/* Líneas de hora y etiquetas */}
        {HOURS.map((h, i) => (
          <div key={h} className="absolute left-0 right-0 flex items-start"
            style={{ top: i * ROW_H }}>
            <span className="text-[10px] text-slate-700 w-10 flex-shrink-0 text-right pr-2 -mt-1.5">
              {String(h).padStart(2,'0')}:00
            </span>
            <div className="flex-1 border-t border-slate-800/60 mt-0"/>
          </div>
        ))}

        {/* Línea NOW */}
        {nowPx > 0 && nowPx < HOURS.length * ROW_H && (
          <div className="absolute left-10 right-0 z-20 pointer-events-none"
            style={{ top: nowPx }}>
            <div className="relative h-0.5 bg-gradient-to-r from-red-500 to-transparent rounded">
              <div className="absolute -left-1 -top-1.5 w-3 h-3 rounded-full bg-red-500
                shadow-[0_0_8px_rgba(239,68,68,0.7)]"/>
              <span className="absolute left-3 -top-3.5 text-[10px] font-semibold text-red-500
                bg-zinc-950 px-1.5 rounded border border-red-500/30">
                {new Date().toLocaleTimeString("es-UY", { hour: "2-digit", minute: "2-digit" })}
              </span>
            </div>
          </div>
        )}

        {/* Bloques */}
        {allBlocks.map(block => {
          const top = blockTopPx(block.start_time)
          const height = blockHeightPx(block.start_time, block.end_time)
          const isCompleted = block.completed ?? false
          return (
            <div
              key={`${block.isDay ? 'd' : 't'}-${block.id}`}
              id={`block-${block.isDay ? 'd' : 't'}-${block.id}`}
              className="absolute left-12 right-0 rounded-xl px-3 py-2 cursor-pointer
                select-none touch-none transition-shadow"
              style={{
                top,
                height,
                background: `${block.category_color}18`,
                borderLeft: `3px solid ${block.category_color}`,
                opacity: isCompleted ? 0.6 : 1,
              }}
              onPointerDown={e => onDragStart(e, block.id, block.isDay, block.start_time)}
              onPointerMove={onDragMove}
              onPointerUp={onDragEnd}
              onClick={() => setModal({
                open: true,
                mode: "edit",
                isDay: block.isDay,
                block,
              })}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <p className={`text-xs font-semibold leading-tight truncate
                    ${isCompleted ? "line-through text-zinc-500" : "text-zinc-200"}`}>
                    {block.title}
                  </p>
                  <p className="text-[10px] text-zinc-600 mt-0.5">
                    {block.start_time} – {block.end_time}
                  </p>
                  <div className="flex gap-1.5 mt-1.5 flex-wrap">
                    <span className="text-[9px] px-1.5 py-0.5 rounded-full"
                      style={{ background: `${block.category_color}20`, color: block.category_color }}>
                      {block.category_label}
                    </span>
                    {block.habit_id && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded-full
                        bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                        ↔ hábito
                      </span>
                    )}
                  </div>
                </div>
                <button
                  onClick={e => { e.stopPropagation(); handleComplete(block.id, block.isDay, isCompleted) }}
                  className={`w-6 h-6 rounded-full border flex items-center justify-center flex-shrink-0
                    transition-all mt-0.5
                    ${isCompleted
                      ? "bg-green-500 border-green-500"
                      : "border-slate-600 hover:border-green-500"}`}>
                  {isCompleted && <Check size={11} className="text-white"/>}
                </button>
              </div>
            </div>
          )
        })}
      </div>

      {/* ── Modal bloque (crear/editar) ── */}
      {modal.open && (
        <BlockModal
          mode={modal.mode}
          isDay={modal.isDay}
          block={modal.block}
          date={dateStr}
          templateId={dayView?.template?.id ?? null}
          habits={dayView?.habits ?? []}
          baseCategories={BASE_CATEGORIES}
          customCategories={categories}
          onSave={load}
          onClose={() => setModal({ open: false, mode: "create", isDay: false, block: null })}
          onAddCategory={async (label, color) => {
            await createCategory({ label, color })
            const cats = await getCategories()
            setCategories(cats)
          }}
        />
      )}

      {/* ── Modal nueva plantilla ── */}
      {tmplModal && (
        <div className="fixed inset-0 bg-black/60 z-30 flex items-end"
          onClick={() => setTmplModal(false)}>
          <div className="w-full bg-zinc-900 rounded-t-2xl border-t border-slate-700/40 p-5"
            onClick={e => e.stopPropagation()}>
            <div className="w-9 h-1 bg-zinc-700 rounded mx-auto mb-4"/>
            <p className="text-sm font-semibold text-zinc-200 mb-3">Nueva plantilla</p>
            <input
              className="w-full bg-zinc-800 border border-slate-700/40 rounded-xl px-3 py-2.5
                text-sm text-zinc-200 outline-none focus:border-green-500/40"
              placeholder="Ej: Semana laboral"
              value={newTmplName}
              onChange={e => setNewTmplName(e.target.value)}
              autoFocus
            />
            <div className="flex gap-2 mt-4">
              <button onClick={() => setTmplModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-700/40 text-zinc-500 text-sm">
                Cancelar
              </button>
              <button
                onClick={async () => {
                  if (!newTmplName.trim()) return
                  await createTemplate({ name: newTmplName.trim() })
                  setNewTmplName("")
                  setTmplModal(false)
                  load()
                }}
                className="flex-2 flex-1 py-2.5 rounded-xl bg-green-500 text-white text-sm font-semibold">
                Crear
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
```

### Componente BlockModal

```typescript
function BlockModal({
  mode, isDay, block, date, templateId, habits,
  baseCategories, customCategories,
  onSave, onClose, onAddCategory,
}: {
  mode: "create" | "edit"
  isDay: boolean
  block: any
  date: string
  templateId: number | null
  habits: { id: string; name: string; state: string | null }[]
  baseCategories: { slug: string; label: string; color: string }[]
  customCategories: RoutineCategory[]
  onSave: () => void
  onClose: () => void
  onAddCategory: (label: string, color: string) => Promise<void>
}) {
  const [title, setTitle] = useState(block?.title ?? "")
  const [startTime, setStartTime] = useState(block?.start_time ?? "09:00")
  const [endTime, setEndTime] = useState(block?.end_time ?? "10:00")
  const [category, setCategory] = useState(block?.category ?? "work")
  const [categoryLabel, setCategoryLabel] = useState(block?.category_label ?? "Trabajo")
  const [categoryColor, setCategoryColor] = useState(block?.category_color ?? "#6366f1")
  const [habitId, setHabitId] = useState<string>(block?.habit_id ?? "")
  const [notes, setNotes] = useState(block?.notes ?? "")
  const [saveToTemplate, setSaveToTemplate] = useState(!isDay)
  const [saving, setSaving] = useState(false)

  // Nueva categoría
  const [showNewCat, setShowNewCat] = useState(false)
  const [newCatLabel, setNewCatLabel] = useState("")
  const [newCatColor, setNewCatColor] = useState("#8b5cf6")

  const allCategories = [
    ...baseCategories.map(c => ({ id: c.slug, label: c.label, color: c.color })),
    ...customCategories.map(c => ({ id: String(c.id), label: c.label, color: c.color })),
  ]

  async function handleSave() {
    if (!title.trim()) return
    setSaving(true)
    try {
      const data = {
        title: title.trim(),
        start_time: startTime,
        end_time: endTime,
        category,
        category_label: categoryLabel,
        category_color: categoryColor,
        habit_id: habitId || null,
        notes: notes || null,
      }

      if (mode === "create") {
        if (saveToTemplate && templateId) {
          await createBlock({ ...data, template_id: templateId, ord: 0 })
        } else {
          await createDayBlock({ ...data, date })
        }
      } else {
        if (isDay) {
          await updateDayBlock(block.id, data)
        } else {
          await updateBlock(block.id, data)
        }
      }
      onSave()
      onClose()
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!block?.id) return
    if (isDay) await deleteDayBlock(block.id)
    else await deleteBlock(block.id)
    onSave()
    onClose()
  }

  return (
    <div className="fixed inset-0 bg-black/60 z-30 flex items-end"
      onClick={onClose}>
      <div className="w-full bg-[#0f172a] rounded-t-2xl border-t border-slate-700/40 p-5 max-h-[90vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}>
        <div className="w-9 h-1 bg-zinc-700 rounded mx-auto mb-4"/>
        <p className="text-sm font-semibold text-zinc-200 mb-4">
          {mode === "create" ? "Nuevo bloque" : "Editar bloque"}
        </p>

        {/* Título */}
        <div className="mb-3">
          <label className="text-[10px] uppercase tracking-widest text-zinc-600 mb-1.5 block">Título</label>
          <input className="w-full bg-zinc-900/80 border border-slate-700/40 rounded-xl px-3 py-2.5
            text-sm text-zinc-200 outline-none focus:border-green-500/40"
            placeholder="Ej: Reunión con Pablo"
            value={title} onChange={e => setTitle(e.target.value)} autoFocus/>
        </div>

        {/* Horario */}
        <div className="grid grid-cols-2 gap-2 mb-3">
          <div>
            <label className="text-[10px] uppercase tracking-widest text-zinc-600 mb-1.5 block">Inicio</label>
            <input type="time" className="w-full bg-zinc-900/80 border border-slate-700/40 rounded-xl
              px-3 py-2.5 text-sm text-zinc-200 outline-none"
              value={startTime} onChange={e => setStartTime(e.target.value)}/>
          </div>
          <div>
            <label className="text-[10px] uppercase tracking-widest text-zinc-600 mb-1.5 block">Fin</label>
            <input type="time" className="w-full bg-zinc-900/80 border border-slate-700/40 rounded-xl
              px-3 py-2.5 text-sm text-zinc-200 outline-none"
              value={endTime} onChange={e => setEndTime(e.target.value)}/>
          </div>
        </div>

        {/* Categoría */}
        <div className="mb-3">
          <label className="text-[10px] uppercase tracking-widest text-zinc-600 mb-1.5 block">Categoría</label>
          <div className="flex flex-wrap gap-2">
            {allCategories.map(cat => (
              <button key={cat.id}
                onClick={() => { setCategory(cat.id); setCategoryLabel(cat.label); setCategoryColor(cat.color) }}
                className="px-3 py-1.5 rounded-full text-xs border transition-all"
                style={category === cat.id
                  ? { background: `${cat.color}20`, borderColor: cat.color, color: cat.color }
                  : { background: "rgba(15,23,42,0.5)", borderColor: "rgba(71,85,105,0.4)", color: "#64748b" }}>
                {cat.label}
              </button>
            ))}
            {/* Botón nueva categoría */}
            {!showNewCat ? (
              <button onClick={() => setShowNewCat(true)}
                className="px-3 py-1.5 rounded-full text-xs border border-dashed
                  border-slate-700/40 text-zinc-600">
                +
              </button>
            ) : (
              <div className="flex items-center gap-2 w-full mt-1">
                <input
                  className="flex-1 bg-zinc-900/80 border border-slate-700/40 rounded-xl px-3 py-2
                    text-xs text-zinc-200 outline-none"
                  placeholder="Nombre categoría"
                  value={newCatLabel}
                  onChange={e => setNewCatLabel(e.target.value)}
                />
                <input type="color" value={newCatColor}
                  onChange={e => setNewCatColor(e.target.value)}
                  className="w-8 h-8 rounded cursor-pointer border-0 bg-transparent"/>
                <button
                  onClick={async () => {
                    if (!newCatLabel.trim()) return
                    await onAddCategory(newCatLabel.trim(), newCatColor)
                    setCategory(newCatLabel.toLowerCase())
                    setCategoryLabel(newCatLabel.trim())
                    setCategoryColor(newCatColor)
                    setNewCatLabel("")
                    setShowNewCat(false)
                  }}
                  className="px-3 py-2 rounded-xl bg-green-500/15 text-green-400 text-xs border
                    border-green-500/25">
                  OK
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Hábito vinculado */}
        <div className="mb-3">
          <label className="text-[10px] uppercase tracking-widest text-zinc-600 mb-1.5 block">
            Vincular hábito (opcional)
          </label>
          <select className="w-full bg-zinc-900/80 border border-slate-700/40 rounded-xl px-3 py-2.5
            text-sm text-zinc-400 outline-none"
            value={habitId} onChange={e => setHabitId(e.target.value)}>
            <option value="">— Sin vincular —</option>
            {habits.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        </div>

        {/* Notas */}
        <div className="mb-3">
          <label className="text-[10px] uppercase tracking-widest text-zinc-600 mb-1.5 block">Notas</label>
          <textarea className="w-full bg-zinc-900/80 border border-slate-700/40 rounded-xl px-3 py-2.5
            text-sm text-zinc-400 outline-none resize-none h-16"
            placeholder="Descripción opcional..."
            value={notes} onChange={e => setNotes(e.target.value)}/>
        </div>

        {/* Guardar en plantilla (solo en modo create) */}
        {mode === "create" && templateId && (
          <div className="flex items-center justify-between py-2.5 px-3 rounded-xl bg-zinc-900/40
            border border-slate-700/30 mb-4">
            <span className="text-xs text-zinc-400">Guardar en plantilla</span>
            <button onClick={() => setSaveToTemplate(!saveToTemplate)}
              className={`w-10 h-5 rounded-full transition-all relative ${
                saveToTemplate ? "bg-green-500" : "bg-zinc-700"}`}>
              <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${
                saveToTemplate ? "left-5" : "left-0.5"}`}/>
            </button>
          </div>
        )}

        {/* Acciones */}
        <div className="flex gap-2">
          {mode === "edit" && (
            <button onClick={handleDelete}
              className="px-4 py-2.5 rounded-xl border border-red-500/30 bg-red-500/8
                text-red-400 text-sm">
              <Trash2 size={14}/>
            </button>
          )}
          <button onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-slate-700/40 text-zinc-500 text-sm">
            Cancelar
          </button>
          <button onClick={handleSave} disabled={saving || !title.trim()}
            className="flex-2 flex-1 py-2.5 rounded-xl bg-green-500 text-white text-sm font-semibold
              disabled:opacity-50">
            {saving ? "Guardando..." : "Guardar"}
          </button>
        </div>
      </div>
    </div>
  )
}
```

---

## PASO 9 — Verificación final

- [ ] Las tablas existen en Supabase con RLS activo
- [ ] `GET /routine/day/2026-06-14` retorna `template`, `template_blocks`, `day_blocks`, `habits`
- [ ] Crear una plantilla y agregar bloques funciona
- [ ] Navegar entre días recarga correctamente
- [ ] Completar un bloque vinculado a un hábito lo marca como `done` en el dashboard
- [ ] El drag mueve el bloque y guarda la nueva hora
- [ ] Agregar una categoría nueva aparece en el selector inmediatamente
- [ ] La línea roja se mueve en tiempo real
- [ ] Dark y light theme renderizan correctamente

---

## Resumen de archivos

| Archivo | Tipo |
|---|---|
| Supabase SQL | 6 tablas nuevas + RLS |
| `backend/models.py` | Agregar modelos de rutina |
| `backend/routers/routine.py` | Nuevo router completo |
| `backend/main.py` | Registrar router |
| `frontend/lib/types.ts` | Agregar tipos de rutina |
| `frontend/lib/api.ts` | Agregar endpoints de rutina |
| `frontend/components/top-nav.tsx` | Agregar Rutina al nav |
| `frontend/app/routine/page.tsx` | Nueva página completa |
