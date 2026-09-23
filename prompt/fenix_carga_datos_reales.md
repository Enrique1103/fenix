# Fénix — Carga inicial de datos reales

Necesito que cargues todos mis datos reales en la app (metas, hábitos, vínculos, dependencias entre metas, y plantillas de rutina). Hacelo directamente en la base de datos de Supabase con mi user_id, o mediante los endpoints de la API si es más seguro. Preguntame mi user_id si lo necesitás.

IMPORTANTE: Antes de cargar, verificá si ya existen algunas de estas metas o hábitos (cargué algunos en pruebas anteriores). Si existe un duplicado, actualizalo en vez de crear uno nuevo. Específicamente, ya sé que existe una meta "Obtener la residencia permanente" duplicada — dejá solo una.

---

## 1. METAS (17 en total)

Crear cada meta con su `title`, `goal_type` ('action' o 'mindset') y `horizon` ('short' o 'long').

### Rama Cuba / Celi
| Título | Tipo | Horizonte |
|---|---|---|
| Reencuentro con Celi en Cuba | action | long |
| Ir de vacaciones a Cuba | action | long |
| Obtener la residencia permanente | mindset | short |
| Quedar fijo en el trabajo | action | short |
| Obtener 6000 USD | action | short |
| Construir un físico excelente | action | long |
| Aprender LabVIEW | action | short |
| Dominar la electrónica | action | short |

### Rama Graduación
| Título | Tipo | Horizonte |
|---|---|---|
| Cursar y graduarme | action | long |
| Revalidar título | action | short |
| Presentar a la UdelaR | action | short |
| Legalizar en Uruguay | action | short |
| Envío desde Cuba a Uruguay | mindset | short |
| Legalización en la embajada | mindset | short |
| Legalización en el MINREX | mindset | short |

### Rama Moto
| Título | Tipo | Horizonte |
|---|---|---|
| Aprender a manejar moto y sacar licencia | action | short |

### Rama Inglés
| Título | Tipo | Horizonte |
|---|---|---|
| Aprender inglés | action | long |

---

## 2. DEPENDENCIAS ENTRE METAS (goal_deps)

Crear estas relaciones de dependencia. Formato: "A depende de B" significa que A no se puede completar hasta que B esté lista (B es prerequisito de A).

### Rama Cuba / Celi
- "Reencuentro con Celi en Cuba" depende de "Ir de vacaciones a Cuba"
- "Ir de vacaciones a Cuba" depende de "Obtener la residencia permanente"
- "Ir de vacaciones a Cuba" depende de "Quedar fijo en el trabajo"
- "Quedar fijo en el trabajo" depende de "Obtener 6000 USD"
- "Quedar fijo en el trabajo" depende de "Construir un físico excelente"
- "Quedar fijo en el trabajo" depende de "Aprender LabVIEW"
- "Quedar fijo en el trabajo" depende de "Dominar la electrónica"

### Rama Graduación (cadena secuencial estricta)
- "Cursar y graduarme" depende de "Revalidar título"
- "Revalidar título" depende de "Presentar a la UdelaR"
- "Presentar a la UdelaR" depende de "Legalizar en Uruguay"
- "Legalizar en Uruguay" depende de "Envío desde Cuba a Uruguay"
- "Envío desde Cuba a Uruguay" depende de "Legalización en la embajada"
- "Legalización en la embajada" depende de "Legalización en el MINREX"

### Ramas Moto e Inglés
- Sin dependencias (independientes)

---

## 3. HÁBITOS (16 en total)

Crear cada hábito. La columna "Vincular a meta" indica con qué meta hay que crear la relación en `goal_habits` (si dice "—", el hábito NO se vincula a ninguna meta).

| Hábito | Vincular a meta |
|---|---|
| Leer | — |
| Estudiar LabVIEW | Aprender LabVIEW |
| Estudiar electrónica | Dominar la electrónica |
| Estudiar inglés | Aprender inglés |
| Estudiar leyes de tráfico | Aprender a manejar moto y sacar licencia |
| Hacer deporte | Construir un físico excelente |
| Registrar entrenamiento | Construir un físico excelente |
| Comer sano | Construir un físico excelente |
| Beber 2 litros de agua | Construir un físico excelente |
| Escuchar podcast del 1% | — |
| Dormir 7 horas | Construir un físico excelente |
| No beber alcohol | Construir un físico excelente |
| Orar y agradecer | — |
| Leer las metas al despertar | — |
| Leer las metas antes de dormir | — |
| Análisis financiero | Obtener 6000 USD |

Nota: "Orar y agradecer", "Leer las metas al despertar" y "Leer las metas antes de dormir" quedan SIN vincular a propósito — son rituales generales de enfoque, no deben inflar el progreso de ninguna meta.

---

## 4. PLANTILLAS DE RUTINA

### Plantilla "Semana laboral"

Crear una `routine_template` llamada "Semana laboral" con estos bloques. La columna "Vincular hábito" indica el `habit_id` a asociar (si dice "—", sin vínculo). Categorías sugeridas: trabajo (work), salud (health), personal (personal).

| Inicio | Fin | Título | Categoría | Vincular hábito |
|---|---|---|---|---|
| 06:30 | 08:00 | Despertar + traslado (ritual + lectura) | personal | Leer las metas al despertar |
| 08:00 | 17:30 | Trabajo en Indra | work | — |
| 17:30 | 19:00 | Traslado (audio inglés + descanso) | personal | Estudiar inglés |
| 19:00 | 19:45 | Gimnasio | health | Hacer deporte |
| 19:45 | 21:00 | Ducha, comer, tareas de casa | personal | — |
| 21:00 | 22:30 | Estudio técnico (protegido) | work | Estudiar LabVIEW |
| 22:30 | 22:55 | Inglés (lección activa) | work | Estudiar inglés |
| 22:55 | 23:20 | Cierre del día (leer metas) | personal | Leer las metas antes de dormir |
| 23:20 | 06:30 | Dormir | health | Dormir 7 horas |

Notas sobre la plantilla:
- El bloque "Gimnasio" idealmente también debería poder marcar "Registrar entrenamiento" — pero como un bloque solo vincula un hábito, dejá "Hacer deporte" como principal. El usuario marcará "Registrar entrenamiento" manualmente.
- El bloque "Estudio técnico" está vinculado a "Estudiar LabVIEW" por defecto, pero el usuario va a cambiar la tarea/hábito del día según corresponda (a veces "Estudiar electrónica"). Esto es esperado.
- El traslado de la tarde vincula "Estudiar inglés" porque escucha el audio de la lección; la lección activa de la noche también. El usuario marca el hábito una vez al día (no se duplica el conteo: el record de hábito es por día, no por bloque).

### Plantilla "Fin de semana"

Crear una `routine_template` llamada "Fin de semana" con estos bloques:

| Inicio | Fin | Título | Categoría | Vincular hábito |
|---|---|---|---|---|
| 09:00 | 12:00 | Mandados, feria, descanso, Celi | personal | — |
| 12:00 | 13:00 | Análisis financiero de la semana | personal | Análisis financiero |
| 15:00 | 17:30 | Bloque largo de estudio técnico | work | Estudiar LabVIEW |
| 17:30 | 18:30 | Inglés + lectura libre | work | Estudiar inglés |
| 20:00 | 23:00 | Tiempo libre sin culpa | personal | — |

---

## 5. VERIFICACIÓN FINAL

Después de cargar todo, confirmame:
- [ ] Las 17 metas existen con su tipo y horizonte correcto (sin la residencia duplicada)
- [ ] Las dependencias entre metas se ven correctamente en la vista de organigrama
- [ ] Los 16 hábitos existen
- [ ] Los vínculos hábito-meta son correctos (y los 3 rituales quedaron SIN vincular)
- [ ] Las 2 plantillas de rutina existen con sus bloques y vínculos a hábitos
- [ ] En la vista de organigrama de Metas se ven las 4 ramas independientes (Cuba/Celi, Graduación, Moto, Inglés)

Mostrame un resumen de lo cargado al terminar.
