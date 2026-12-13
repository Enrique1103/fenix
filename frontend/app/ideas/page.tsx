"use client"

import { useState } from "react"
import useSWR from "swr"
import Link from "next/link"
import { Lightbulb, Plus, Trash2, Target, Pencil, Check, X } from "lucide-react"
import { getIdeas, createIdea, updateIdea, deleteIdea, getNodes, addNode, updateNode, deleteNode, ideaToGoal,
  type Idea, type IdeaNode, type IdeaStatus } from "@/lib/ideas"

const STATUS: Record<IdeaStatus, { label: string; cls: string }> = {
  semilla:   { label: "Semilla",   cls: "bg-zinc-700/70 text-zinc-300" },
  creciendo: { label: "Creciendo", cls: "bg-amber-400/15 text-amber-400" },
  lista:     { label: "Lista",     cls: "bg-green-500/15 text-green-500" },
  meta:      { label: "Es meta",   cls: "bg-teal-500/15 text-teal-400" },
}

export default function IdeasPage() {
  const { data: ideas, mutate, error } = useSWR<Idea[]>("ideas", getIdeas, { revalidateOnFocus: false })
  const [sel, setSel] = useState<number | null>(null)
  const [title, setTitle] = useState("")
  const [msg, setMsg] = useState("")
  const current = ideas?.find(i => i.id === sel) ?? ideas?.[0] ?? null

  async function run(fn: () => Promise<unknown>) {
    try { await fn(); setMsg("") } catch { setMsg("No se pudo guardar. Prueba de nuevo.") }
    mutate()
  }

  return (
    <div className="px-4 md:px-8 py-5 md:py-6 pb-28">
      <header className="mb-5">
        <h1 className="text-2xl md:text-[28px] font-bold tracking-tight text-zinc-50">Ideas</h1>
        <p className="text-sm text-zinc-400">Anota la idea, ábrela en ramas y, cuando esté madura, conviértela en meta.</p>
      </header>

      {error && <p className="text-sm text-red-400 mb-3">No se pudieron cargar las ideas. Si es la primera vez, falta correr la migración de Ideas en Supabase.</p>}
      {msg && <p className="text-sm text-red-400 mb-3">{msg}</p>}

      <div className="grid md:grid-cols-[260px_1fr] gap-4 items-start">
        {/* Lista */}
        <aside className="gc rounded-2xl p-3 space-y-2">
          <form onSubmit={e => { e.preventDefault(); const t = title.trim(); if (!t) return
              run(async () => { const i = await createIdea(t); setSel(i.id); setTitle("") }) }}
            className="flex gap-2">
            <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Nueva idea…" aria-label="Nueva idea"
              className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-sm text-zinc-100 outline-none focus:border-amber-400" />
            <button aria-label="Agregar idea" className="w-9 h-9 rounded-xl bg-amber-400 text-[#241C15] grid place-items-center hover:bg-amber-300"><Plus size={18} /></button>
          </form>
          {ideas && !ideas.length && <p className="text-sm text-zinc-500 px-1 py-3">Todavía no anotaste ideas. Por ejemplo: "Taller de autos eléctricos".</p>}
          <ul className="space-y-1">
            {ideas?.map(i => (
              <li key={i.id}>
                <button onClick={() => setSel(i.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl transition-colors ${current?.id === i.id ? "bg-amber-400/10 ring-1 ring-amber-400/40" : "hover:bg-zinc-800/60"}`}>
                  <span className="block text-sm text-zinc-100 truncate">{i.title}</span>
                  <span className={`inline-block mt-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${STATUS[i.status].cls}`}>{STATUS[i.status].label}</span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        {/* Mapa */}
        {current ? <IdeaMap key={current.id} idea={current} onChange={() => mutate()} onDeleted={() => { setSel(null); mutate() }} />
          : <div className="gc rounded-2xl p-10 text-center text-zinc-500 flex flex-col items-center gap-2">
              <Lightbulb size={28} className="text-amber-400" />Elige o crea una idea para abrir su mapa.
            </div>}
      </div>
    </div>
  )
}

function IdeaMap({ idea, onChange, onDeleted }: { idea: Idea; onChange: () => void; onDeleted: () => void }) {
  const { data: nodes, mutate } = useSWR<IdeaNode[]>(["idea-nodes", idea.id], () => getNodes(idea.id), { revalidateOnFocus: false })
  const [err, setErr] = useState("")
  const [converting, setConverting] = useState(false)
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(idea.title)

  async function run(fn: () => Promise<unknown>) {
    try { await fn(); setErr("") } catch { setErr("No se pudo guardar.") }
    mutate()
  }
  const children = (pid: number | null) => (nodes ?? []).filter(n => n.parent_id === pid)

  return (
    <section className="gc rounded-2xl p-4 min-w-0">
      <div className="flex items-center gap-2 flex-wrap mb-4">
        <select value={idea.status} disabled={idea.status === "meta"} aria-label="Estado de la idea"
          onChange={e => updateIdea(idea.id, { status: e.target.value as IdeaStatus }).then(onChange)}
          className="!w-auto text-xs font-semibold rounded-lg px-2 py-1.5">
          {(["semilla", "creciendo", "lista"] as const).map(s => <option key={s} value={s}>{STATUS[s].label}</option>)}
          {idea.status === "meta" && <option value="meta">Es meta</option>}
        </select>
        <span className="text-xs text-zinc-500">{(nodes ?? []).length} ramas</span>
        <div className="ml-auto flex items-center gap-2">
          {idea.status === "meta" ? (
            <Link href="/goals" className="h-9 px-3 rounded-xl border border-teal-500/40 text-teal-400 text-sm font-semibold flex items-center gap-2 hover:bg-teal-500/10">
              <Target size={15} /> Ver la meta
            </Link>
          ) : (
            <button disabled={converting} onClick={async () => {
                setConverting(true)
                try { await ideaToGoal(idea, nodes ?? []); onChange() } catch { setErr("No se pudo crear la meta.") }
                setConverting(false)
              }}
              className="h-9 px-3 rounded-xl bg-amber-400 text-[#241C15] text-sm font-semibold flex items-center gap-2 hover:bg-amber-300 disabled:opacity-50">
              <Target size={15} /> {converting ? "Creando…" : "Convertir en meta"}
            </button>
          )}
          <button aria-label="Borrar idea" onClick={() => { if (confirm(`¿Borrar la idea "${idea.title}" y su mapa?`)) deleteIdea(idea.id).then(onDeleted) }}
            className="w-9 h-9 rounded-xl border border-zinc-700 text-zinc-400 grid place-items-center hover:text-red-400 hover:border-red-500/50">
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      <div className="overflow-x-auto pb-2">
        <div className="flex items-center min-w-max py-2">
          {/* Raíz */}
          <div className="shrink-0 rounded-2xl px-4 py-3 bg-amber-400 text-[#241C15] font-bold shadow-lg max-w-[240px] flex items-center gap-2">
            {editingTitle ? (
              <form onSubmit={e => { e.preventDefault(); const t = titleDraft.trim(); if (t) updateIdea(idea.id, { title: t }).then(onChange); setEditingTitle(false) }} className="flex gap-1">
                <input autoFocus value={titleDraft} onChange={e => setTitleDraft(e.target.value)} aria-label="Título de la idea"
                  className="bg-white/70 rounded px-1.5 py-0.5 text-sm text-[#241C15] outline-none w-40" />
                <button aria-label="Guardar"><Check size={15} /></button>
              </form>
            ) : (
              <>
                <span className="break-words">{idea.title}</span>
                <button aria-label="Editar título" onClick={() => setEditingTitle(true)} className="opacity-60 hover:opacity-100"><Pencil size={13} /></button>
              </>
            )}
          </div>
          <Children parentId={null} nodes={children} root
            onAdd={(pid, t) => run(() => addNode(idea.id, pid, t))}
            onEdit={(id, t) => run(() => updateNode(id, t))}
            onDelete={id => run(() => deleteNode(id))} />
        </div>
      </div>
      {err && <p className="text-sm text-red-400 mt-2">{err}</p>}
      <p className="text-xs text-zinc-500 mt-3">Toca + para abrir una rama nueva. Toca el texto de una rama para cambiarlo.</p>
    </section>
  )
}

type Handlers = { onAdd: (pid: number | null, t: string) => void; onEdit: (id: number, t: string) => void; onDelete: (id: number) => void }

function Children({ parentId, nodes, root, ...h }: { parentId: number | null; nodes: (pid: number | null) => IdeaNode[]; root?: boolean } & Handlers) {
  const kids = nodes(parentId)
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState("")
  return (
    <div className="flex items-center">
      <div className="w-6 border-t-2 border-amber-400/50" />
      <div className="relative flex flex-col gap-2 py-1">
        {kids.length + (root ? 1 : 0) > 1 && <div className="absolute left-0 top-[22px] bottom-[22px] border-l-2 border-amber-400/50" />}
        {kids.map(n => (
          <div key={n.id} className="flex items-center">
            <div className={`border-t-2 border-amber-400/50 ${kids.length + (root ? 1 : 0) > 1 ? "w-4" : "w-0"}`} />
            <NodeBox node={n} {...h} />
            {nodes(n.id).length > 0 && <Children parentId={n.id} nodes={nodes} {...h} />}
          </div>
        ))}
        {root && <div className="flex items-center">
          {kids.length > 0 && <div className="w-4" />}
          {adding ? (
            <form onSubmit={e => { e.preventDefault(); const t = text.trim(); if (t) h.onAdd(parentId, t); setText(""); setAdding(false) }} className="flex items-center gap-1">
              <input autoFocus value={text} onChange={e => setText(e.target.value)} onBlur={() => !text && setAdding(false)}
                placeholder={root ? "Rama principal…" : "Sub-rama…"} aria-label="Texto de la rama"
                className="px-3 py-2 rounded-xl bg-zinc-900 border border-amber-400/60 text-sm text-zinc-100 outline-none w-48" />
              <button aria-label="Agregar" className="w-8 h-8 rounded-lg bg-amber-400 text-[#241C15] grid place-items-center"><Check size={15} /></button>
            </form>
          ) : (
            <button onClick={() => setAdding(true)} aria-label={root ? "Agregar rama" : "Agregar sub-rama"}
              className="h-8 px-2.5 rounded-lg border border-dashed border-zinc-600 text-zinc-400 text-xs flex items-center gap-1 hover:border-amber-400 hover:text-amber-400">
              <Plus size={13} />{kids.length === 0 ? "Primera rama" : ""}
            </button>
          )}
        </div>}
      </div>
    </div>
  )
}

function NodeBox({ node, onAdd, onEdit, onDelete }: { node: IdeaNode } & Handlers) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(node.text)
  const [adding, setAdding] = useState(false)
  const [child, setChild] = useState("")
  return (
    <div className="flex items-center gap-1">
      <div className="group rounded-xl px-3 py-2 bg-zinc-900 border border-zinc-700 text-sm text-zinc-100 max-w-[220px] flex items-center gap-1.5">
        {editing ? (
          <form onSubmit={e => { e.preventDefault(); const t = text.trim(); if (t && t !== node.text) onEdit(node.id, t); setEditing(false) }} className="flex gap-1">
            <input autoFocus value={text} onChange={e => setText(e.target.value)} onBlur={() => setEditing(false)} aria-label="Editar rama"
              className="bg-transparent outline-none w-40" />
          </form>
        ) : (
          <button onClick={() => setEditing(true)} className="text-left break-words">{node.text}</button>
        )}
        <button aria-label="Agregar sub-rama" onClick={() => setAdding(true)} className="text-zinc-500 hover:text-amber-400 opacity-0 group-hover:opacity-100 focus:opacity-100"><Plus size={13} /></button>
        <button aria-label="Borrar rama" onClick={() => { if (confirm(`¿Borrar "${node.text}" y sus sub-ramas?`)) onDelete(node.id) }}
          className="text-zinc-500 hover:text-red-400 opacity-0 group-hover:opacity-100 focus:opacity-100"><X size={13} /></button>
      </div>
      {adding && (
        <form onSubmit={e => { e.preventDefault(); const t = child.trim(); if (t) onAdd(node.id, t); setChild(""); setAdding(false) }} className="flex items-center">
          <div className="w-4 border-t-2 border-amber-400/50" />
          <input autoFocus value={child} onChange={e => setChild(e.target.value)} onBlur={() => !child && setAdding(false)} placeholder="Sub-rama…" aria-label="Texto de la sub-rama"
            className="px-3 py-2 rounded-xl bg-zinc-900 border border-amber-400/60 text-sm text-zinc-100 outline-none w-40" />
        </form>
      )}
    </div>
  )
}
