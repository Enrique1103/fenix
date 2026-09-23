# Fénix — Plan: corregir selects, date pickers y overlay de modales

## Contexto

Tres problemas visuales detectados en modo claro (probablemente también afectan el oscuro en menor medida):

1. Los `<select>` nativos (ej. "Vincular hábito") se ven sin estilo, con el gris azulado por defecto del navegador.
2. El `<input type="date">` nativo abre el date picker del sistema operativo, sin ningún estilo de Fénix.
3. El overlay de fondo de los modales se ve gris sólido opaco en vez de semitransparente — tapa el contenido en vez de atenuarlo.

---

## PASO 1 — Estilizar los `<select>` nativos

Buscar todos los `<select>` del proyecto (en Rutina: categoría/hábito vinculado; en Goals: tipo/horizonte; en cualquier otro lado) y aplicarles una clase consistente.

Crear en `frontend/app/globals.css` (o el archivo de estilos globales que use el proyecto):

```css
select {
  appearance: none;
  -webkit-appearance: none;
  background-color: var(--select-bg, rgba(255,255,255,0.9));
  border: 1px solid var(--select-border, rgba(0,0,0,0.12));
  border-radius: 12px;
  padding: 10px 14px;
  font-size: 14px;
  color: var(--select-text, #1e293b);
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2'><polyline points='6 9 12 15 18 9'/></svg>");
  background-repeat: no-repeat;
  background-position: right 12px center;
  padding-right: 36px;
  cursor: pointer;
  transition: border-color 0.15s;
}

select:hover {
  border-color: var(--select-border-hover, rgba(0,0,0,0.2));
}

select:focus {
  outline: none;
  border-color: #22c55e;
  box-shadow: 0 0 0 3px rgba(34,197,94,0.15);
}

[data-theme="dark"] select {
  background-color: rgba(15,23,42,0.8);
  border-color: rgba(71,85,105,0.4);
  color: #e2e8f0;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2394a3b8' stroke-width='2'><polyline points='6 9 12 15 18 9'/></svg>");
}

select option {
  background-color: var(--select-option-bg, #ffffff);
  color: var(--select-text, #1e293b);
}

[data-theme="dark"] select option {
  background-color: #0f172a;
  color: #e2e8f0;
}
```

Aplicar esto globalmente — no hace falta tocar cada componente individual, el selector CSS `select` ya alcanza a todos. Verificar que no rompe ningún `<select>` existente (Rutina BlockModal, Goals tipo/horizonte si usan select nativo).

---

## PASO 2 — Reemplazar el `<input type="date">` nativo

El date picker nativo del sistema operativo no se puede estilizar de forma confiable entre navegadores — la única solución real es reemplazarlo por un componente propio.

### Instalar librería ligera

```bash
npm install react-day-picker date-fns
```

### Crear `frontend/components/date-input.tsx`

```typescript
"use client"

import { useState, useRef, useEffect } from "react"
import { DayPicker } from "react-day-picker"
import { format } from "date-fns"
import { es } from "date-fns/locale"
import { Calendar } from "lucide-react"
import "react-day-picker/dist/style.css"

interface DateInputProps {
  value: string | null  // "YYYY-MM-DD"
  onChange: (date: string | null) => void
  placeholder?: string
}

export function DateInput({ value, onChange, placeholder = "Seleccionar fecha" }: DateInputProps) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const selected = value ? new Date(value + "T00:00:00") : undefined

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", handleClick)
    return () => document.removeEventListener("mousedown", handleClick)
  }, [])

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-sm text-left
          bg-zinc-900/70 border border-slate-700/40
          text-zinc-200 outline-none hover:border-slate-600/60 transition-colors"
      >
        <Calendar size={15} className="text-zinc-500 shrink-0"/>
        <span className={value ? "text-zinc-200" : "text-zinc-500"}>
          {selected ? format(selected, "d 'de' MMMM, yyyy", { locale: es }) : placeholder}
        </span>
      </button>

      {open && (
        <div className="absolute z-50 mt-2 rounded-xl border border-slate-700/40 bg-zinc-900 shadow-xl p-2">
          <DayPicker
            mode="single"
            selected={selected}
            onSelect={(d) => {
              onChange(d ? format(d, "yyyy-MM-dd") : null)
              setOpen(false)
            }}
            locale={es}
            classNames={{
              today: "text-green-400 font-bold",
              selected: "bg-green-500 text-white rounded-md",
              day: "text-zinc-300 hover:bg-zinc-800 rounded-md",
              caption_label: "text-zinc-200 font-medium",
              nav_button: "text-zinc-400 hover:text-zinc-200",
            }}
          />
          <button
            type="button"
            onClick={() => { onChange(null); setOpen(false) }}
            className="w-full mt-1 py-2 text-xs text-zinc-500 hover:text-zinc-300 transition-colors"
          >
            Quitar fecha
          </button>
        </div>
      )}
    </div>
  )
}
```

### Reemplazar usos existentes

Buscar todos los `<input type="date">` del proyecto y reemplazarlos por `<DateInput>`:

- `frontend/app/tasks/page.tsx` (AddForm — deadline de tarea)
- `frontend/app/goals/page.tsx` (deadline de meta)
- Cualquier otro lugar que use `type="date"`

Ejemplo de reemplazo:

```typescript
// Antes:
<input type="date" value={deadline} onChange={e => setDeadline(e.target.value)} />

// Después:
<DateInput value={deadline} onChange={setDeadline} placeholder="Fecha límite (opcional)" />
```

---

## PASO 3 — Corregir el overlay de los modales en modo claro

El problema visible en las capturas: el fondo detrás del modal se ve gris opaco sólido tapando todo el contenido, en vez de un oscurecimiento semitransparente que deje entrever lo que hay atrás.

El patrón correcto, que funciona igual en dark y light:

```typescript
<div className="fixed inset-0 bg-black/60 z-30 flex items-end" onClick={onClose}>
```

Buscar en cada modal del proyecto (BlockModal y modal de nueva plantilla en Rutina, cualquier modal en Goals o Tasks) el div que hace de overlay. Si aparece algo como:

- Una clase de color gris claro sólido sin opacidad (`bg-gray-400`, `bg-slate-300`, etc.)
- Una clase condicional por tema que cambia el overlay a un gris claro cuando el tema es light

Reemplazarlo siempre por `bg-black/60` (o el equivalente en CSS: `background: rgba(0,0,0,0.6)`), sin condicionarlo por tema — el overlay debe oscurecer el fondo de la misma manera sin importar si la app está en modo claro u oscuro.

Revisar específicamente:
- `frontend/app/routine/page.tsx` — overlay del BlockModal y del modal "Nueva plantilla"
- Cualquier otro componente con `fixed inset-0` que sirva de fondo de modal

---

## PASO 4 — Verificación final

- [ ] Todos los `<select>` se ven con el estilo de Fénix (bordes redondeados, flecha personalizada, sin el gris azulado nativo)
- [ ] Las fechas se eligen con el componente `DateInput` propio, no con el picker del sistema operativo
- [ ] El overlay detrás de cualquier modal es siempre oscuro semitransparente (`bg-black/60`), nunca gris claro sólido
- [ ] Probar en modo claro Y oscuro — ambos casos deben verse coherentes con el resto de la app
- [ ] Las opciones dentro de los `<select>` (el dropdown abierto) también respetan el tema, no aparecen blancas sobre fondo oscuro o viceversa

---

## Archivos modificados

| Archivo | Tipo de cambio |
|---|---|
| `frontend/app/globals.css` | Estilos para `select` y `select option` |
| `frontend/components/date-input.tsx` | Nuevo componente |
| `frontend/app/tasks/page.tsx` | Reemplazar `input type="date"` |
| `frontend/app/goals/page.tsx` | Reemplazar `input type="date"` |
| `frontend/app/routine/page.tsx` | Corregir overlay de modales, reemplazar selects si los usa |
| `package.json` | Agregar `react-day-picker` y `date-fns` (si no está ya) |
