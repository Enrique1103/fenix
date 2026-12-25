// Compra semanal y cuentas por pagar (se ven en Tareas).
import { supabase } from "./supabase"

export interface ShoppingItem { id: number; text: string; quantity: string | null; bought_at: string | null }
export interface Bill {
  id: number
  name: string
  next_due: string
  due_day: number | null
  amount: number | null
  currency: string
  monthly: boolean
}

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

export async function getShopping(): Promise<ShoppingItem[]> {
  return check(await supabase.from("shopping_items").select("id,text,quantity,bought_at").order("created_at").order("id")) as ShoppingItem[]
}
export async function addShopping(text: string, quantity: string | null): Promise<void> {
  check(await supabase.from("shopping_items").insert({ text, quantity }))
}
export async function setBought(ids: number[], bought: boolean): Promise<void> {
  check(await supabase.from("shopping_items").update({ bought_at: bought ? new Date().toISOString() : null }).in("id", ids))
}
export async function deleteShopping(id: number): Promise<void> {
  check(await supabase.from("shopping_items").delete().eq("id", id))
}

export async function getBills(): Promise<Bill[]> {
  return check(await supabase.from("bills").select("id,name,next_due,due_day,amount,currency,monthly").eq("active", true).order("next_due")) as Bill[]
}
export async function addBill(b: Pick<Bill, "name" | "next_due" | "amount" | "currency" | "monthly">): Promise<void> {
  check(await supabase.from("bills").insert({ ...b, due_day: Number(b.next_due.slice(8, 10)) }))
}
export async function deleteBill(id: number): Promise<void> {
  check(await supabase.from("bills").delete().eq("id", id))
}

/** El mismo día del mes siguiente; si ese mes es más corto, su último día. */
export function nextMonth(iso: string, day: number): string {
  const [y, m] = iso.split("-").map(Number)
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1
  const last = new Date(ny, nm, 0).getDate()
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`
}

/** Pagada: si es mensual pasa al mes siguiente; si no, sale de la lista. */
export async function payBill(b: Bill, todayIso: string): Promise<void> {
  const data = b.monthly
    ? { last_paid_at: todayIso, next_due: nextMonth(b.next_due, b.due_day ?? Number(b.next_due.slice(8, 10))) }
    : { last_paid_at: todayIso, active: false }
  check(await supabase.from("bills").update(data).eq("id", b.id))
}
