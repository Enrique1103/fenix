// Pasos de una meta (tabla milestones). Forman un árbol: cada paso puede tener subpasos
// (parent_id) sin límite de niveles, y se ordenan entre hermanos con ord.
import { supabase } from "./supabase"

export interface Milestone {
  id: number
  goal_id: number
  title: string
  /** Paso padre (null = paso de primer nivel). Falta si no se corrió la migración del árbol. */
  parent_id?: number | null
  ord?: number | null
  done_at: string | null
  created_at: string
  /** Enlaces (Drive, etc.). Falta si no se corrió la migración de enlaces. */
  links?: StepLink[] | null
  due_date?: string | null
  // Ficha del paso y casillas de las tablas (migración de planes).
  plan_id?: number | null
  section?: string | null
  about?: string
  done_when?: string
  material?: string[]
  notes?: string
  /** Casillas de un plan en tabla: true = hecha, "na" = no lleva. */
  checks?: Record<string, boolean | "na">
}

export interface StepLink { url: string; label: string }

export interface StepNode extends Milestone { children: StepNode[] }

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

export async function getMilestones(goalId: number): Promise<Milestone[]> {
  const rows = check(await supabase.from("milestones").select("*").eq("goal_id", goalId).order("created_at")) as Milestone[]
  return sortSteps(rows)
}

/** Orden estable: por ord y, si empata o falta, por fecha de creación. */
export function sortSteps(rows: Milestone[]): Milestone[] {
  return [...rows].sort((a, b) =>
    (a.ord ?? 0) - (b.ord ?? 0) || a.created_at.localeCompare(b.created_at) || a.id - b.id)
}

/** Arma el árbol. Un paso cuyo padre no existe queda en primer nivel. */
export function buildTree(rows: Milestone[]): StepNode[] {
  const nodes = new Map<number, StepNode>(rows.map(r => [r.id, { ...r, children: [] }]))
  const roots: StepNode[] = []
  for (const r of sortSteps(rows)) {
    const n = nodes.get(r.id)!
    const p = r.parent_id != null ? nodes.get(r.parent_id) : undefined
    ;(p ? p.children : roots).push(n)
  }
  return roots
}

/** Ids de un paso y de todos sus subpasos. */
export function subtreeIds(rows: Milestone[], id: number): Set<number> {
  const out = new Set([id])
  let grew = true
  while (grew) {
    grew = false
    for (const r of rows) if (r.parent_id != null && out.has(r.parent_id) && !out.has(r.id)) { out.add(r.id); grew = true }
  }
  return out
}

export async function createMilestone(goalId: number, title: string, parentId: number | null, ord: number, treeReady = true): Promise<void> {
  // Sin la migración del árbol solo se pueden agregar pasos de primer nivel.
  const row: Record<string, unknown> = treeReady ? { goal_id: goalId, title, parent_id: parentId, ord } : { goal_id: goalId, title }
  check(await supabase.from("milestones").insert(row))
}

export async function renameMilestone(id: number, title: string): Promise<void> {
  check(await supabase.from("milestones").update({ title }).eq("id", id))
}

export async function setMilestoneLinks(id: number, links: StepLink[]): Promise<void> {
  check(await supabase.from("milestones").update({ links }).eq("id", id))
}

/** Arregla lo que pega el usuario: agrega https:// si falta. Null si no parece un enlace. */
export function normalizeUrl(raw: string): string | null {
  let u = raw.trim()
  if (!u) return null
  if (!/^https?:\/\//i.test(u)) u = "https://" + u
  try { const x = new URL(u); return x.hostname.includes(".") ? x.toString() : null } catch { return null }
}

/** Nombre corto si el usuario no puso uno: "Drive", "Docs" o el dominio. */
export function defaultLabel(url: string): string {
  try {
    const h = new URL(url).hostname.replace(/^www\./, "")
    if (h === "drive.google.com") return "Drive"
    if (h === "docs.google.com") return "Docs"
    return h
  } catch { return "Enlace" }
}

export async function setMilestoneDone(id: number, done: boolean): Promise<void> {
  check(await supabase.from("milestones").update({ done_at: done ? new Date().toISOString() : null }).eq("id", id))
}

/** Borra el paso; sus subpasos se borran solos (on delete cascade). */
export async function deleteMilestone(id: number): Promise<void> {
  const rows = check(await supabase.from("milestones").delete().eq("id", id).select("id")) as { id: number }[]
  // Si la base no borró nada (permisos), avisar en vez de que el paso "vuelva" sin explicación.
  if (rows.length === 0) throw new Error("No se borró el paso")
}

export type DropMode = "before" | "after" | "inside"

/**
 * Calcula cómo queda el árbol al soltar `dragId` antes, después o adentro de `targetId`
 * (targetId null = al final del primer nivel). Devuelve las filas con parent_id/ord nuevos
 * y la lista de cambios a guardar. Null si el movimiento no vale (soltar sobre sí mismo o un subpaso propio).
 */
export function planMove(rows: Milestone[], dragId: number, targetId: number | null, mode: DropMode):
  { rows: Milestone[]; changes: { id: number; parent_id: number | null; ord: number }[] } | null {
  if (targetId != null && subtreeIds(rows, dragId).has(targetId)) return null
  const target = targetId != null ? rows.find(r => r.id === targetId) : undefined
  const newParent = targetId == null ? null : mode === "inside" ? targetId : (target?.parent_id ?? null)
  const siblings = (p: number | null) => sortSteps(rows.filter(r => (r.parent_id ?? null) === p && r.id !== dragId))
  const list = siblings(newParent).map(r => r.id)
  let at = list.length
  if (targetId != null && mode !== "inside") {
    at = list.indexOf(targetId) + (mode === "after" ? 1 : 0)
  }
  list.splice(at, 0, dragId)

  const next = new Map(rows.map(r => [r.id, { ...r }]))
  const oldParent = rows.find(r => r.id === dragId)?.parent_id ?? null
  const touched = new Map<number, { parent_id: number | null; ord: number }>()
  list.forEach((id, i) => touched.set(id, { parent_id: newParent, ord: i }))
  if (oldParent !== newParent) siblings(oldParent).forEach((r, i) => touched.set(r.id, { parent_id: oldParent, ord: i }))

  const changes: { id: number; parent_id: number | null; ord: number }[] = []
  for (const [id, v] of touched) {
    const cur = next.get(id)!
    if ((cur.parent_id ?? null) !== v.parent_id || cur.ord !== v.ord) {
      changes.push({ id, ...v })
      next.set(id, { ...cur, ...v })
    }
  }
  return { rows: [...next.values()], changes }
}

export async function saveMoves(changes: { id: number; parent_id: number | null; ord: number }[]): Promise<void> {
  await Promise.all(changes.map(c =>
    supabase.from("milestones").update({ parent_id: c.parent_id, ord: c.ord }).eq("id", c.id).then(check)))
}

/** Próximo paso: el primero pendiente recorriendo el árbol en orden, bajando hasta su subpaso pendiente. */
export function nextStep(rows: Milestone[]): Milestone | undefined {
  const find = (nodes: StepNode[]): StepNode | undefined => {
    for (const n of nodes) {
      if (n.done_at) continue
      return find(n.children) ?? n
    }
  }
  return find(buildTree(rows))
}
