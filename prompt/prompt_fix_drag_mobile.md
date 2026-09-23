Tengo un bug específico de mobile en los organigramas (tanto `frontend/components/task-graph.tsx` como `frontend/components/goal-graph.tsx`, si ambos existen con esta lógica): al deslizar el dedo en pantalla táctil para hacer scroll o panear la vista, en cambio se mueven los nodos de lugar. El gesto de "scrollear/ver el resto del grafo" está siendo interpretado como "arrastrar este nodo".

## Diagnóstico que necesito primero

Mostrame el código de los event handlers de drag en estos componentes — específicamente busco:
- `onPointerDown`, `onPointerMove`, `onPointerUp` (o los equivalentes `onTouchStart/Move/End` si usan eventos táctiles en vez de Pointer Events)
- El `DRAG_THRESHOLD` o lógica similar que ya existe (vi que `task-graph.tsx` tenía una constante así) para distinguir un click de un arrastre
- Si hay algún `preventDefault()` o `touch-action` CSS aplicado actualmente al contenedor del grafo

## El comportamiento correcto que necesito

1. En desktop (mouse): el drag de nodos debe seguir funcionando exactamente igual que ahora — click y arrastrar con el mouse mueve el nodo.

2. En mobile (touch): necesito diferenciar dos gestos:
   - Un toque y arrastre QUE EMPIEZA SOBRE UN NODO debe mover ese nodo (esto ya funciona, no tocar).
   - Un toque y arrastre QUE EMPIEZA EN EL FONDO/CANVAS VACÍO (no sobre ningún nodo) debe hacer scroll/pan de la vista, no mover nada.

3. El problema reportado es que probablemente el contenedor entero está capturando el gesto de touch incluso cuando el dedo no tocó directamente un nodo, o el `touch-action` del contenedor está bloqueando el scroll nativo del navegador.

## Corrección esperada

- Aplicar `touch-action: none` SOLO a los nodos individuales (el elemento que se arrastra), nunca al contenedor scrolleable completo.
- El contenedor que envuelve todo el canvas del organigrama debe mantener `touch-action: pan-x pan-y` (o simplemente no tener `touch-action: none`) para que el navegador pueda scrollear con normalidad cuando el dedo no está sobre un nodo.
- Verificar que el listener de `pointerdown`/`touchstart` esté puesto en cada nodo individualmente (no en el `<svg>` o contenedor padre completo) — si hoy el contenedor padre escucha el evento y luego decide qué nodo se tocó, cambiar la lógica para que cada nodo capture su propio evento de drag de forma aislada.
- Si el componente ya usa Pointer Events (`onPointerDown` etc.), asegurate de llamar `e.stopPropagation()` dentro del handler del nodo para que el contenedor no reciba también el evento y entre en conflicto.

Mostrame el diagnóstico primero, decime en qué archivo y línea está el problema exacto, y después aplicá la corrección.
