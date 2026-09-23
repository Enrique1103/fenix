Tengo dos problemas que necesito que diagnostiques antes de corregir nada.

## 1. El organigrama de metas no se está renderizando

En la pantalla de Metas, cuando selecciono la vista de organigrama (el ícono de árbol/red junto a lista y grid), se sigue mostrando la vista de tarjetas en grilla, no un grafo con nodos y conexiones.

Mostrame:
- El contenido completo de `frontend/components/goal-graph.tsx` (si existe)
- El fragmento de `frontend/app/goals/page.tsx` donde se maneja el estado de "vista" (lista/grid/organigrama) y dónde se decide qué componente renderizar según la vista seleccionada
- Si `goal-graph.tsx` no existe o está vacío, decímelo explícitamente

## 2. Necesito quitar la clasificación Diarias/Semanales/Mensuales de Tareas

Quiero eliminar las pestañas Diarias/Semanales/Mensuales en la pantalla de Tareas y el campo `type` que las sostiene, reemplazándolo por filtros/orden manual (por fecha límite, por estado completado/pendiente).

Antes de tocar nada, mostrame:
- Todos los lugares donde se usa el campo `type` de una tarea en el backend (`backend/routers/tasks.py`, `backend/models.py`)
- Todos los lugares donde se usa en el frontend (`frontend/app/tasks/page.tsx`, `frontend/lib/types.ts`, `frontend/lib/api.ts`, y cualquier otro componente que filtre o cuente tareas por type, incluyendo el sankeyData y cualquier vínculo con Rutina que dependa de type)
- Si la tarea suggested (`/tasks/suggested`) o el vínculo de tarea-rutina (`routine_block_day_tasks`) dependen de `type` de alguna forma

No cambies nada todavía. Solo mostrame el panorama completo de ambos problemas para que pueda decidir cómo proceder.
