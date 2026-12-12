// Tareas: notas simples con ⭐ importante. Archivo aparte de api.ts a propósito.
import { supabase } from "./supabase"

export interface Task {
  id: number
  text: string
  important: boolean
  done_at: string | null
  created_at: string
}

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

export async function getTasks(): Promise<Task[]> {
  return check(await supabase.from("tasks").select("id,text,important,done_at,created_at").order("created_at", { ascending: false })) as Task[]
}

export async function createTask(text: string, important = false): Promise<Task> {
  return check(await supabase.from("tasks").insert({ text, important }).select().single()) as Task
}

export async function updateTask(id: number, data: Partial<Pick<Task, "text" | "important" | "done_at">>): Promise<void> {
  check(await supabase.from("tasks").update(data).eq("id", id))
}

export async function deleteTask(id: number): Promise<void> {
  check(await supabase.from("tasks").delete().eq("id", id))
}
