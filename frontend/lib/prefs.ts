// Preferencias del usuario (tabla user_prefs): por ahora, los pilares de "Mi propósito".
import { supabase } from "./supabase"

export const DEFAULT_PILLARS = [
  "Ser un buen profesional y feliz.",
  "Una hermosa familia y tiempo para disfrutarla.",
  "Ayudar a mi familia en Cuba.",
  "Emprendimiento + trabajo → libertad financiera.",
  "Vivir en paz.",
]

/** Pilares guardados; si todavía no hay fila (o falta la migración), los iniciales. */
export async function getPillars(): Promise<string[]> {
  const { data, error } = await supabase.from("user_prefs").select("pillars").maybeSingle()
  if (error || !data || !Array.isArray(data.pillars)) return DEFAULT_PILLARS
  return (data.pillars as unknown[]).map(String)
}

export async function savePillars(pillars: string[]): Promise<void> {
  const clean = pillars.map(p => p.trim()).filter(Boolean)
  const { data: { user } } = await supabase.auth.getUser()
  const { error } = await supabase.from("user_prefs")
    .upsert({ user_id: user!.id, pillars: clean, updated_at: new Date().toISOString() }, { onConflict: "user_id" })
  if (error) throw new Error(error.message)
}
