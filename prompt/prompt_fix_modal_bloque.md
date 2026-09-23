El modal "Nuevo bloque" en Rutina (`frontend/app/routine/page.tsx`, componente `BlockModal`) se ve mal en la parte superior — el header con el título "Nuevo bloque" y el botón X parece pegado al borde superior, sin separación visual del resto, dando sensación de que el contenido "se pierde" o está cortado contra el límite de la pantalla.

Mostrame primero el JSX completo del contenedor raíz del modal y su header (las primeras 20-30 líneas del componente `BlockModal`, específicamente el div que envuelve todo y el div del header con el título y la X).

Después corregilo así:

1. El modal debe tener un padding superior consistente con el resto del padding lateral (si el padding lateral es `p-5` o similar, el superior debe ser igual, no menor).

2. Verificar que el contenedor del modal no esté usando `items-end` con el modal pegado directamente al borde superior de la ventana cuando el contenido es alto — si el modal puede superar la altura de la pantalla, debe centrarse verticalmente con margen arriba y abajo, no anclarse al tope.

3. Agregar separación clara entre el header (título + X) y el primer campo del formulario — un margin-bottom de al menos 16px (`mb-4`), y opcionalmente un borde inferior sutil (`border-b border-slate-700/30 pb-4`) para que el header se sienta como una sección separada del cuerpo del formulario.

4. Si el modal usa `items-end` (apareciendo desde abajo como un bottom-sheet), confirmar que eso es intencional — en ese caso, asegurate de que el `border-radius` superior (`rounded-t-2xl`) se vea completo y no recortado por el viewport, agregando un pequeño margen superior si el contenido es muy alto.

Aplicá la corrección y mostrame el resultado.
