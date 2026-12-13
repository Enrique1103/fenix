export interface Habit {
  id: string
  name: string
  icon?: string | null
  color?: string | null
  ord: number
  active: boolean
  created_at: string
}

export type HabitState = 'done' | 'rest' | 'failed'

export interface DayRecords {
  [habitId: string]: HabitState
}

export interface MonthSummary {
  [date: string]: number
}

export interface HabitMonthStats {
  [habitId: string]: number
}

export interface Goal {
  id: number
  title: string
  description: string | null
  commitment: string | null
  deadline: string | null
  image_url: string | null
  created_at: string
  habit_ids: string[]
  /** Columnas viejas: quedan en la base pero la app ya no las usa. */
  goal_type?: "action" | "mindset"
  horizon?: "short" | "long"
  /** "¿Por qué la quiero?" (reemplaza a Compromiso). Falta si no se corrió la migración. */
  why?: string | null
  /** Meta foco (solo una a la vez). */
  is_focus?: boolean
  /** Hitos opcionales (marcas en el camino). Falta si no se corrió la migración de hitos. */
  checkpoints?: Checkpoint[] | null
  completed_at: string | null
}

export interface Checkpoint {
  id: string
  text: string
  /** AAAA-MM-DD */
  date: string | null
  done_at: string | null
}


