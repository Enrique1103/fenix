Quiero verificar que toda la lógica reciente funciona de verdad, de punta a punta. Hacé una auditoría funcional siguiendo estos pasos, EN ORDEN. No arregles nada todavía — solo probá y reportá.

## 1. Levantar el proyecto

- Iniciá backend y frontend
- Confirmá que ambos arrancan sin errores en consola

## 2. Metas — tipo y horizonte

- Crear una meta nueva de tipo "acción", horizonte "largo"
- Crear otra meta de tipo "mentalización", horizonte "corto"
- Verificar que cada una muestra el progreso correcto:
  - La de acción debe mostrar % (promedio ponderado, no todo-o-nada)
  - La de mentalización debe mostrar racha de presencia, sin %
- Vincular un hábito a cada una y marcar el hábito como hecho un día — verificar que el progreso se actualiza

## 3. Metas — dependencias y organigrama

- Crear una tercera meta y marcarla como dependiente de una de las anteriores
- Cambiar a la vista de organigrama
- Reportar EXACTAMENTE qué se ve: ¿nodos con conexiones reales, o se sigue mostrando la vista de tarjetas?
- Si el organigrama no funciona, decir en qué archivo está el problema

## 4. Metas — logros

- Marcar una meta como completada
- Verificar que desaparece de "Activas" y aparece en "Logros"
- Verificar que se puede reabrir desde Logros

## 5. Tareas — estado de las pestañas

- Reportar si las pestañas Diarias/Semanales/Mensuales siguen presentes
- Listar todos los lugares del código (backend y frontend) donde el campo `type` de tareas se usa actualmente

## 6. Tareas — sugerencia de prioridad

- Crear 3 tareas: una con deadline en 2 días, una sin deadline creada hace 20 días, una recién creada sin deadline
- Verificar que `/tasks/suggested` devuelve la tarea con deadline próximo como prioritaria
- Verificar que el card "Sugerido para hoy" aparece en el dashboard principal con el motivo correcto
- Si no aparece, decir por qué (¿el componente no está montado? ¿el endpoint falla?)

## 7. Rutina — vínculo con tareas

- Crear una plantilla de rutina con un bloque
- Vincular una tarea específica a ese bloque para el día de hoy
- Completar el bloque desde Rutina
- Verificar que la tarea vinculada se marcó como completada automáticamente
- Cambiar de día (mañana) y verificar que el mismo bloque puede tener una tarea distinta vinculada sin afectar la de hoy

## 8. Rutina — sincronización con hábitos

- Vincular un hábito a un bloque de rutina
- Completar el bloque
- Verificar en la pantalla de Hábitos que el hábito quedó marcado como 'done' ese día

## 9. Achievements (tabla pendiente)

- Verificar que la tabla `achievements` existe en Supabase
- Verificar que `GET /achievements` responde sin error 500

## Reporte final

Para cada punto, indicar:
- ✅ Funciona correctamente
- ⚠️ Funciona parcialmente (explicar qué falla)
- ❌ No funciona (explicar el error exacto y en qué archivo está)

Cerrar con una tabla resumen y una lista priorizada de qué corregir primero.
