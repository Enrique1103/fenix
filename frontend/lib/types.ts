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
  goal_type: "action" | "mindset"
  horizon: "short" | "long"
  completed_at: string | null
}

export type GoalProgress =
  | { goal_type: "action"; pct: number; perfect_days: number; active_days: number; streak_current: number; streak_best: number }
  | { goal_type: "mindset"; streak_current: number; streak_best: number }

export interface GoalsGraph {
  goals: Goal[]
  deps: { goal_id: number; depends_on_goal_id: number }[]
}

