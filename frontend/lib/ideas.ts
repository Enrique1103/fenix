// Ideas: lista de ideas y el árbol (mapa mental) de cada una. Archivo aparte de api.ts.
import { supabase } from "./supabase"
import { createGoal } from "./api"

export type IdeaStatus = "semilla" | "creciendo" | "lista" | "meta"
export interface Idea { id: number; title: string; status: IdeaStatus; goal_id: number | null; created_at: string }
export interface IdeaNode { id: number; idea_id: number; parent_id: number | null; text: string; created_at: string }

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

export async function getIdeas(): Promise<Idea[]> {
  return check(await supabase.from("ideas").select("id,title,status,goal_id,created_at").order("created_at", { ascending: false })) as Idea[]
}
export async function createIdea(title: string): Promise<Idea> {
  return check(await supabase.from("ideas").insert({ title }).select("id,title,status,goal_id,created_at").single()) as Idea
}
export async function updateIdea(id: number, data: Partial<Pick<Idea, "title" | "status" | "goal_id">>): Promise<void> {
  check(await supabase.from("ideas").update(data).eq("id", id))
}
export async function deleteIdea(id: number): Promise<void> {
  check(await supabase.from("ideas").delete().eq("id", id))
}

export async function getNodes(ideaId: number): Promise<IdeaNode[]> {
  return check(await supabase.from("idea_nodes").select("id,idea_id,parent_id,text,created_at").eq("idea_id", ideaId).order("created_at")) as IdeaNode[]
}
export async function addNode(ideaId: number, parentId: number | null, text: string): Promise<void> {
  check(await supabase.from("idea_nodes").insert({ idea_id: ideaId, parent_id: parentId, text }))
}
export async function updateNode(id: number, text: string): Promise<void> {
  check(await supabase.from("idea_nodes").update({ text }).eq("id", id))
}
export async function deleteNode(id: number): Promise<void> {
  check(await supabase.from("idea_nodes").delete().eq("id", id))
}

/** Pasa la idea a meta: crea la meta con las ramas principales como descripción. */
export async function ideaToGoal(idea: Idea, nodes: IdeaNode[]): Promise<number> {
  const top = nodes.filter(n => n.parent_id === null).map(n => `• ${n.text}`).join("\n")
  const goal = await createGoal({ title: idea.title, description: top || null, goal_type: "action", horizon: "long" })
  await updateIdea(idea.id, { status: "meta", goal_id: goal.id })
  return goal.id
}
