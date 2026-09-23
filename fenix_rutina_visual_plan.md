# Fénix — Plan: rediseño visual de la pantalla Rutina

## Contexto

La pantalla de Rutina hoy tiene tres problemas visuales:
1. En laptop, el timeline ocupa solo una columna y deja un enorme espacio vacío a la derecha.
2. Las cards de bloque son demasiado altas y con colores muy lavados (degradados tenues) que se ven sucios, sobre todo en modo oscuro (manchas marrón-verdosas).
3. El indicador de "ahora" es una línea roja clínica.

Este plan resuelve los tres:
- **Laptop:** dividir el día en dos columnas — AM (izquierda) y PM (derecha) — conectadas por una flecha, dando continuidad. En móvil se mantiene una sola columna vertical (AM arriba, PM abajo).
- **Cards:** fondo neutro limpio + borde izquierdo de color saturado (estilo A). Más compactas.
- **Indicador "ahora":** reemplazar la línea roja por HUELLAS DE PIES humanos — un rastro de 2-3 huellas tenues que llevan hasta el bloque actual, donde hay una huella más grande de color que parpadea.

---

## PASO 1 — Responsive: dos columnas en laptop, una en móvil

En `frontend/app/routine/page.tsx`, el contenedor del timeline debe cambiar de layout según el ancho:

```typescript
// Detectar si es desktop (ancho >= 1024px) para mostrar dos columnas
const [isDesktop, setIsDesktop] = useState(false)
useEffect(() => {
  const check = () => setIsDesktop(window.innerWidth >= 1024)
  check()
  window.addEventListener("resize", check)
  return () => window.removeEventListener("resize", check)
}, [])
```

Dividir los bloques del día en dos grupos por su hora de inicio:
- **AM:** bloques que empiezan antes de las 12:00
- **PM:** bloques que empiezan a las 12:00 o después

```typescript
const amBlocks = allBlocks.filter(b => timeToMinutes(b.start_time) < 12 * 60)
const pmBlocks = allBlocks.filter(b => timeToMinutes(b.start_time) >= 12 * 60)
```

Layout:
- Si `isDesktop`: render en grid de dos columnas (`grid-template-columns: 1fr 40px 1fr`), con AM en la primera, una flecha (`ChevronRight` o `ArrowRight` de lucide) en la columna del medio centrada verticalmente, y PM en la tercera.
- Si móvil: render en una sola columna vertical, todos los bloques juntos (AM seguido de PM), como está hoy.

Cada columna es un timeline independiente que arranca en la primera hora de su grupo (AM desde las 06:00, PM desde las 12:00) hasta su última hora.

---

## PASO 2 — Colores de las cards (estilo A: fondo neutro + borde de color)

Reemplazar el estilo actual de las cards de bloque. Eliminar cualquier degradado (`gradient`) del fondo. El nuevo patrón:

```typescript
// Color por categoría (mantener los colores existentes de category_color):
// El fondo es neutro, SOLO el borde izquierdo lleva el color saturado.

<div
  className="rounded-lg px-2.5 py-2 mb-2 border-l-[3px] relative"
  style={{
    borderColor: block.category_color,
    background: "var(--card-bg)",  // neutro: claro #f8fafc o equivalente, oscuro #0f172a
  }}
>
  <p className="text-xs font-medium leading-tight" style={{ color: "var(--card-text)" }}>
    {block.title}
  </p>
  <p className="text-[10px] mt-0.5 text-zinc-500">
    {block.start_time} – {block.end_time}
  </p>
  <div className="flex gap-1.5 mt-1">
    <span className="text-[9px] px-1.5 py-0.5 rounded-lg"
      style={{ background: `${block.category_color}26`, color: block.category_color }}>
      {block.category_label}
    </span>
    {block.habit_id && (
      <span className="text-[9px] px-1.5 py-0.5 rounded-lg bg-cyan-500/15 text-cyan-400">
        ↔ hábito
      </span>
    )}
  </div>
</div>
```

Definir las variables CSS de la card en `globals.css`:

```css
:root {
  --card-bg: #f8fafc;      /* modo claro: fondo casi blanco, limpio */
  --card-text: #0f172a;
}
[data-theme="dark"] {
  --card-bg: #0f172a;      /* modo oscuro: neutro oscuro limpio, SIN tinte marrón */
  --card-text: #e2e8f0;
}
```

IMPORTANTE: nada de degradados ni de fondos con tinte de color en la card. El fondo es neutro (claro u oscuro) y el color de categoría vive SOLO en el borde izquierdo de 3px y en el tag pequeño. Esto elimina el efecto de "manchas sucias" que se ve hoy en modo oscuro.

Bajar también el alto mínimo de las cards: que el alto refleje la duración real del bloque pero con un mínimo más compacto (ej. min 40px en vez de 76px), para que entre más día sin tanto scroll.

---

## PASO 3 — Huellas de pies (reemplazo de la línea roja)

Crear un componente de huella `frontend/components/footprint.tsx` con el SVG de una huella de pie humano:

```typescript
export function Footprint({ size = 20, color = "#ef4444", className = "" }: {
  size?: number; color?: string; className?: string
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className}>
      <path
        fill={color}
        d="M38 78c-3-10-8-16-8-30 0-16 8-26 18-26s14 10 14 24c0 16-6 24-9 32-2 6-12 6-15 0z
           M22 30c2-4 8-4 9 1 1 4-2 8-6 7-3-1-5-5-3-8z
           M34 18c2-3 7-2 8 2 1 4-3 7-6 6-3-1-4-5-2-8z
           M48 14c2-3 6-2 7 2 1 4-3 6-6 5-2-1-3-4-1-7z
           M62 18c2-3 6-1 6 3 0 3-3 5-6 4-2-1-2-5 0-7z"
      />
    </svg>
  )
}
```

Lógica de las huellas en el timeline:

1. **Calcular qué bloque es el "actual"** según la hora real (el bloque cuyo rango `start_time`–`end_time` contiene la hora actual).

2. **Huella actual (parpadeante):** sobre el bloque actual, mostrar una huella más grande (~20px) en color rojo/coral (`#ef4444` o el coral `#D85A30`), con animación de parpadeo:

```css
@keyframes footBlink {
  0%, 100% { opacity: 1; transform: scale(1.15); }
  50% { opacity: 0.4; transform: scale(0.95); }
}
.foot-now { animation: footBlink 1.3s ease-in-out infinite; }
```

3. **Rastro de huellas recorridas (2-3, tenues):** en los bloques inmediatamente anteriores al actual (los últimos 2-3 ya pasados), mostrar huellas más chicas (~11-13px), en gris tenue (`opacity: 0.4`), SIN animación, ligeramente rotadas y alternadas a izquierda/derecha para simular el paso al caminar:

```typescript
// Alternar posición horizontal de cada huella del rastro para simular pasos
// huella 1 (más reciente): x = -34px, rotación +15deg
// huella 2: x = -30px, rotación -10deg
// huella 3 (más vieja, más tenue): x = -34px, rotación +18deg, opacity aún menor
```

Las huellas se posicionan a la izquierda de cada card (en el carril del timeline, donde antes estaba la línea roja). Solo las últimas 2-3 huellas del recorrido se muestran, no todas las del día (para no saturar).

4. Si la hora actual no cae en ningún bloque (hueco entre bloques), la huella parpadeante se ubica en el carril a la altura de la hora actual, sin card asociada.

---

## PASO 4 — Flecha conectora entre AM y PM (solo desktop)

En la columna del medio (40px de ancho), centrada verticalmente respecto al alto de las columnas, poner una flecha que indique la continuidad del día:

```typescript
{isDesktop && (
  <div className="flex items-center justify-center pt-32 text-zinc-500">
    <ArrowRight size={20} />
  </div>
)}
```

Opcional: un par de huellas tenues sobre la flecha, indicando que el camino "cruza" de la mañana a la tarde.

---

## PASO 5 — Verificación final

- [ ] En laptop (≥1024px) el día se ve en dos columnas: AM izquierda, PM derecha, con flecha al medio
- [ ] En móvil se ve en una sola columna vertical (AM arriba, PM abajo)
- [ ] Las cards tienen fondo neutro limpio (sin degradados ni manchas), con borde izquierdo de color
- [ ] En modo oscuro las cards NO tienen tinte marrón/sucio — fondo #0f172a limpio
- [ ] Las cards son más compactas que antes
- [ ] La línea roja fue reemplazada por huellas de pies humanos
- [ ] La huella del bloque actual es más grande y parpadea
- [ ] Hay un rastro de 2-3 huellas tenues que llevan hasta el bloque actual
- [ ] Las huellas se alternan izquierda/derecha simulando pasos
- [ ] Todo se ve coherente en modo claro y oscuro

---

## Archivos modificados

| Archivo | Tipo de cambio |
|---|---|
| `frontend/app/routine/page.tsx` | Layout AM/PM responsive, lógica de huellas, colores de card |
| `frontend/components/footprint.tsx` | Nuevo componente SVG de huella |
| `frontend/app/globals.css` | Variables de color de card, keyframes de parpadeo de huella |
