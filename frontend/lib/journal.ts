// Diario: una hoja por día.
import { supabase } from "./supabase"

export interface JournalEntry {
  id: number
  date: string
  story: string
  progress: string
  pending: string
  changes: string
  frog: string
  weight_kg: number | null
}
export type JournalDraft = Omit<JournalEntry, "id">

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

const COLS = "id,date,story,progress,pending,changes,frog,weight_kg"

export async function getJournalMonth(from: string, to: string): Promise<JournalEntry[]> {
  return check(await supabase.from("journal_entries").select(COLS).gte("date", from).lte("date", to).order("date")) as JournalEntry[]
}
export async function getLastWeight(): Promise<{ date: string; weight_kg: number } | null> {
  const rows = check(await supabase.from("journal_entries").select("date,weight_kg").not("weight_kg", "is", null)
    .order("date", { ascending: false }).limit(1)) as { date: string; weight_kg: number }[]
  return rows[0] ?? null
}
export async function saveEntry(entry: JournalDraft): Promise<void> {
  check(await supabase.from("journal_entries").upsert({ ...entry, updated_at: new Date().toISOString() }, { onConflict: "user_id,date" }))
}
