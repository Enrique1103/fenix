// Planes: cómo se llega a una meta. Un plan no copia los pasos: usa los mismos de la
// tabla milestones, así Metas y Planes muestran siempre lo mismo (ver la migración de planes).
import { supabase } from "./supabase"
import { sortSteps, subtreeIds, buildTree, type Milestone, type StepNode } from "./milestones"

export type PlanKind = "steps" | "table" | "doc"
export type PlanStatus = "active" | "waiting" | "done"
export interface PlanColumn { key: string; label: string }
export interface Plan {
  id: number
  title: string
  note: string
  kind: PlanKind
  goal_id: number | null
  root_id: number | null
  item_label: string
  columns: PlanColumn[]
  status: PlanStatus
  wait_note: string
  pace: string
  start_date: string | null
  end_date: string | null
  ord: number
  /** El texto en .md, si el plan es de esa forma. */
  body: string
}

export type ItemPatch = Partial<Pick<Milestone,
  "title" | "about" | "done_when" | "material" | "notes" | "due_date" | "section" | "checks" | "done_at">>

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

export async function getPlans(): Promise<Plan[]> {
  return check(await supabase.from("plans").select("*").order("ord").order("id")) as Plan[]
}

export async function createPlan(data: Partial<Plan>): Promise<Plan> {
  return check(await supabase.from("plans").insert(data).select().single()) as Plan
}

export async function updatePlan(id: number, data: Partial<Plan>): Promise<void> {
  check(await supabase.from("plans").update(data).eq("id", id))
}

/** Borra el plan. Si es de una meta, los pasos quedan en la meta. */
export async function deletePlan(id: number): Promise<void> {
  check(await supabase.from("plans").delete().eq("id", id))
}

/** El texto como está guardado ahora, para no pisar un cambio hecho desde otro lado. */
export async function getPlanBody(id: number): Promise<string> {
  return (check(await supabase.from("plans").select("body").eq("id", id).single()) as { body: string }).body
}
export async function savePlanBody(id: number, body: string): Promise<void> {
  check(await supabase.from("plans").update({ body }).eq("id", id))
}

/** Lee un archivo .md elegido por la persona. */
export async function readMd(f: File): Promise<string> {
  if (!/\.(md|markdown|txt)$/i.test(f.name)) throw new Error("Elige un archivo .md.")
  if (f.size > 500_000) throw new Error("El archivo pesa demasiado para ser un plan.")
  const text = await f.text()
  if (!text.trim()) throw new Error("El archivo está vacío.")
  return text
}

/** Los pasos del plan. Los de una meta vienen de esa meta (o de lo que cuelga de root_id). */
export async function getPlanItems(plan: Plan): Promise<Milestone[]> {
  const q = supabase.from("milestones").select("*")
  const rows = check(await (plan.goal_id != null ? q.eq("goal_id", plan.goal_id) : q.eq("plan_id", plan.id))) as Milestone[]
  if (plan.root_id == null) return sortSteps(rows)
  const ids = subtreeIds(rows, plan.root_id)
  return sortSteps(rows.filter(r => ids.has(r.id) && r.id !== plan.root_id))
}

export async function addPlanItem(plan: Plan, title: string, parentId: number | null, ord: number, section?: string | null): Promise<void> {
  check(await supabase.from("milestones").insert({
    title, ord, section: section ?? null,
    parent_id: parentId ?? plan.root_id,
    ...(plan.goal_id != null ? { goal_id: plan.goal_id } : { plan_id: plan.id }),
  }))
}

export async function updatePlanItem(id: number, data: ItemPatch): Promise<void> {
  check(await supabase.from("milestones").update(data).eq("id", id))
}

/** El árbol en el orden en que se lee, con el nivel de cada paso. */
export function flatten(rows: Milestone[]): { item: StepNode; depth: number }[] {
  const out: { item: StepNode; depth: number }[] = []
  const walk = (nodes: StepNode[], depth: number) => nodes.forEach(n => { out.push({ item: n, depth }); walk(n.children, depth + 1) })
  walk(buildTree(rows), 0)
  return out
}

/** Una fila de la tabla está hecha cuando todas sus casillas están marcadas o no las lleva. */
export function rowDone(columns: PlanColumn[], checks: Milestone["checks"]): boolean {
  return columns.length > 0 && columns.every(c => !!checks?.[c.key])
}

export function countChecked(items: Milestone[], key: string): number {
  return items.filter(i => i.checks?.[key] === true).length
}

/** La primera fila que falta y la primera casilla que le falta. */
export function nextRow(plan: Plan, items: Milestone[]): { item: Milestone; column: PlanColumn } | null {
  for (const item of items) {
    const column = plan.columns.find(c => !item.checks?.[c.key])
    if (column) return { item, column }
  }
  return null
}

const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
const MES_LARGO = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]

/** "4 ene" */
export function shortDate(iso: string): string {
  const [, m, d] = iso.slice(0, 10).split("-").map(Number)
  return `${d} ${MES[m - 1]}`
}
/** "30 de junio" (con el año si no es el actual o el que viene) */
export function longDate(iso: string): string {
  const [, m, d] = iso.slice(0, 10).split("-").map(Number)
  return `${d} de ${MES_LARGO[m - 1]}`
}

/** Clave corta para una columna nueva: "Práctica oral" → "practica_oral". */
export function columnKey(label: string): string {
  return label.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")
}
