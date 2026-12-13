"use client"

import { useEffect, useRef, useState } from "react"
import useSWR from "swr"
import { Check, GripVertical, Plus, Trash2, X, Network, List as ListIcon } from "lucide-react"
import TracyTip from "@/components/tracy-tip"
import {
  getMilestones, createMilestone, renameMilestone, setMilestoneDone, deleteMilestone,
  buildTree, subtreeIds, planMove, saveMoves, sortSteps,
  type Milestone, type StepNode, type DropMode,
} from "@/lib/milestones"

// Árbol de pasos de una meta. Dos vistas con los mismos datos, casillas y arrastre:
// lista con sangría y organigrama (la meta arriba, los pasos debajo).
// Arrastre (desde el asa ⋮⋮): soltar en el borde de un paso = antes/después; en el medio = subpaso.

type Drop = { targetId: number | null; mode: DropMode }
type AddAt = { parentId: number | null } | null

const GREEN = "#1f7f6d"

export function useSteps(goalId: number) {
  return useSWR<Milestone[]>(["milestones", goalId], () => getMilestones(goalId), { revalidateOnFocus: false })
}

export default function GoalSteps({ goalId, goalTitle, onAllDone }: {
  goalId: number
  goalTitle: string
  /** Se llama cuando se tilda el último paso pendiente. */
  onAllDone: () => void
}) {
  const { data: rows = [], mutate, error } = useSteps(goalId)
  const [view, setView]       = useState<"list" | "org">("list")
  const [editing, setEditing] = useState<number | null>(null)
  const [adding, setAdding]   = useState<AddAt>(null)
  const [msg, setMsg]         = useState("")
  const [drag, setDrag]       = useState<{ id: number; title: string; x: number; y: number } | null>(null)
  const [drop, setDrop]       = useState<Drop | null>(null)
  const dropRef = useRef<Drop | null>(null)
  const orgRef  = useRef<HTMLDivElement>(null)
  // Al abrir el organigrama, centrarlo en la meta (en el celular queda más ancho que la pantalla).
  useEffect(() => {
    const el = orgRef.current
    if (view === "org" && el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
  }, [view])
  const treeReady = rows.length === 0 || "parent_id" in rows[0]

  const tree = buildTree(rows)
  const done = rows.filter(r => r.done_at).length

  async function run(fn: () => Promise<unknown>) {
    try { await fn(); setMsg("") }
    catch (e) { setMsg(e instanceof Error && e.message === "No se borró el paso" ? "No se pudo borrar el paso. Avísame y lo reviso." : treeReady ? "No se pudo guardar. Prueba de nuevo." : "Para usar subpasos y arrastrar, ejecuta la migración de pasos en Supabase.") }
    await mutate()
  }

  async function toggle(m: Milestone) {
    const nowDone = !m.done_at
    const next = rows.map(r => r.id === m.id ? { ...r, done_at: nowDone ? new Date().toISOString() : null } : r)
    mutate(next, false)
    await run(() => setMilestoneDone(m.id, nowDone))
    if (nowDone && next.length > 0 && next.every(r => r.done_at)) onAllDone()
  }

  async function add(parentId: number | null, title: string) {
    const t = title.trim()
    if (!t) return
    const ord = rows.filter(r => (r.parent_id ?? null) === parentId).length
    setAdding(null)
    await run(() => createMilestone(goalId, t, parentId, ord, treeReady))
  }

  async function rename(id: number, title: string) {
    const t = title.trim()
    setEditing(null)
    if (!t || t === rows.find(r => r.id === id)?.title) return
    mutate(rows.map(r => r.id === id ? { ...r, title: t } : r), false)
    await run(() => renameMilestone(id, t))
  }

  async function remove(id: number) {
    const gone = subtreeIds(rows, id)
    setEditing(null)
    mutate(rows.filter(r => !gone.has(r.id)), false)
    await run(() => deleteMilestone(id))
  }

  // ── Arrastre ────────────────────────────────────────────────────────────────
  function startDrag(e: React.PointerEvent, m: Milestone) {
    if (!treeReady) { setMsg("Para arrastrar pasos, ejecuta la migración de pasos en Supabase."); return }
    e.preventDefault()
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const forbidden = subtreeIds(rows, m.id)
    const sx = e.clientX, sy = e.clientY
    let started = false
    document.body.style.userSelect = "none"

    const move = (ev: PointerEvent) => {
      if (!started && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return
      started = true
      setDrag({ id: m.id, title: m.title, x: ev.clientX, y: ev.clientY })
      let d: Drop | null = null
      for (const hit of document.elementsFromPoint(ev.clientX, ev.clientY)) {
        const t = (hit as HTMLElement).closest?.("[data-step-drop]") as HTMLElement | null
        if (!t || t.dataset.goal !== String(goalId)) continue
        const raw = t.dataset.stepDrop!
        if (raw === "root") { d = { targetId: null, mode: "inside" }; break }
        const id = Number(raw)
        if (forbidden.has(id)) break
        const r = t.getBoundingClientRect()
        const f = t.dataset.axis === "x" ? (ev.clientX - r.left) / r.width : (ev.clientY - r.top) / r.height
        d = { targetId: id, mode: f < 0.28 ? "before" : f > 0.72 ? "after" : "inside" }
        break
      }
      dropRef.current = d
      setDrop(d)
    }
    const up = () => {
      el.removeEventListener("pointermove", move)
      el.removeEventListener("pointerup", up)
      el.removeEventListener("pointercancel", up)
      document.body.style.userSelect = ""
      const d = dropRef.current
      dropRef.current = null
      setDrag(null); setDrop(null)
      if (!started || !d) return
      const plan = planMove(rows, m.id, d.targetId, d.mode)
      if (!plan || plan.changes.length === 0) return
      mutate(sortSteps(plan.rows), false)
      run(() => saveMoves(plan.changes))
    }
    el.addEventListener("pointermove", move)
    el.addEventListener("pointerup", up)
    el.addEventListener("pointercancel", up)
  }

  const dropOn = (id: number) => drop?.targetId === id ? drop.mode : null

  if (error) return <p className="text-xs text-zinc-500">No se pudieron cargar los pasos.</p>

  const shared = { goalId, rows, editing, setEditing, adding, setAdding, add, rename, remove, toggle, startDrag, dropOn, dragId: drag?.id ?? null, treeReady }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-zinc-100">Pasos</span>
        <button onClick={() => setView(v => v === "list" ? "org" : "list")}
          className="hidden md:flex items-center gap-1.5 text-xs text-zinc-400 hover:text-amber-400 px-2 py-1 rounded-lg hover:bg-amber-500/10 transition-colors">
          {view === "list" ? <><Network size={13}/> Ver como organigrama</> : <><ListIcon size={13}/> Ver como lista</>}
        </button>
      </div>
      <TracyTip text="Anota todo lo que necesitas hacer, sin orden. Después ordénalo: arrastra cada paso debajo del paso del que depende. Haz algo hoy, aunque sea pequeño, y algo cada día."/>

      {/* Lista con sangría: siempre en el celular; en laptop cuando se eligió "lista" */}
      <div className={view === "org" ? "md:hidden" : ""}>
        <ul className="space-y-0.5">
          {tree.map(n => <ListNode key={n.id} node={n} depth={0} {...shared}/>)}
        </ul>
        {adding?.parentId === null && (
          <AddInput onAdd={t => add(null, t)} onCancel={() => setAdding(null)}/>
        )}
      </div>

      {/* Organigrama: solo en laptop */}
      {view === "org" && (
        <div ref={orgRef} className="hidden md:block overflow-x-auto -mx-1 px-1 pb-3">
          <div className="org-tree w-max min-w-full">
            <ul>
              <li>
                <div data-step-drop="root" data-goal={goalId}
                  className={`org-node mx-auto w-[220px] rounded-xl border-2 px-4 py-2.5 text-center text-sm font-semibold leading-snug
                    ${drop && drop.targetId === null ? "border-amber-400 bg-amber-400/15" : "border-amber-400/60 bg-amber-400/10"} text-zinc-100`}>
                  {goalTitle}
                </div>
                {(tree.length > 0 || adding?.parentId === null) && (
                  <ul>
                    {tree.map(n => <OrgNode key={n.id} node={n} {...shared}/>)}
                    {adding?.parentId === null && <li><AddInput className="w-[180px]" onAdd={t => add(null, t)} onCancel={() => setAdding(null)}/></li>}
                  </ul>
                )}
              </li>
            </ul>
          </div>
        </div>
      )}

      {rows.length === 0 && !adding && (
        <p className="text-xs text-zinc-500">Divide tu meta en pasos. Cada paso puede tener subpasos.</p>
      )}

      <button onClick={() => { setAdding({ parentId: null }); setEditing(null) }}
        className="flex items-center gap-1 text-xs font-medium text-amber-500 hover:text-amber-400 px-1 py-1">
        <Plus size={13}/> Paso
      </button>

      {msg && <p className="text-xs text-red-400">{msg}</p>}

      {/* Lo que se arrastra sigue al dedo / mouse */}
      {drag && (
        <div className="fixed z-[60] pointer-events-none px-3 py-1.5 rounded-lg bg-zinc-900 border border-amber-400/60 text-xs text-zinc-100 shadow-xl max-w-[240px] truncate"
          style={{ left: drag.x + 12, top: drag.y + 8 }}>
          {drag.title}
          <span className="block text-[10px] text-amber-400">
            {!drop ? "Suéltalo sobre otro paso" : drop.targetId === null ? "Pasa a primer nivel" : drop.mode === "inside" ? "Pasa a ser subpaso" : drop.mode === "before" ? "Va antes" : "Va después"}
          </span>
        </div>
      )}
      <span className="sr-only">{done} de {rows.length} pasos hechos</span>
    </div>
  )
}

// ── Piezas compartidas ────────────────────────────────────────────────────────

interface Shared {
  goalId: number
  rows: Milestone[]
  editing: number | null
  setEditing: (id: number | null) => void
  adding: AddAt
  setAdding: (a: AddAt) => void
  add: (parentId: number | null, title: string) => void
  rename: (id: number, title: string) => void
  remove: (id: number) => void
  toggle: (m: Milestone) => void
  startDrag: (e: React.PointerEvent, m: Milestone) => void
  dropOn: (id: number) => DropMode | null
  dragId: number | null
  treeReady: boolean
}

function CheckBox({ done, onClick, label, small = false }: { done: boolean; onClick: () => void; label: string; small?: boolean }) {
  return (
    <button onClick={onClick} aria-label={label} aria-pressed={done}
      className={`${small ? "w-4 h-4 mt-0.5 rounded-[4px] border-[1.5px]" : "w-5 h-5 rounded-md border-2"} shrink-0 grid place-items-center transition-colors
        ${done ? "border-transparent" : "border-zinc-500 hover:border-amber-400"}`}
      style={done ? { background: GREEN } : undefined}>
      {done && <Check size={small ? 10 : 12} strokeWidth={3} className="text-white"/>}
    </button>
  )
}

function Grip({ m, s, small = false }: { m: Milestone; s: Shared; small?: boolean }) {
  return (
    <button onPointerDown={e => s.startDrag(e, m)} aria-label={`Arrastrar ${m.title}`} title="Arrastrar"
      className={`shrink-0 ${small ? "mt-0.5 -ml-0.5" : "p-0.5 -ml-1"} text-zinc-500 hover:text-zinc-300 cursor-grab active:cursor-grabbing touch-none`}>
      <GripVertical size={small ? 13 : 14}/>
    </button>
  )
}

function Title({ m, s, className = "" }: { m: Milestone; s: Shared; className?: string }) {
  const done = !!m.done_at
  return (
    <button onClick={() => { s.setEditing(m.id); s.setAdding(null) }} title="Editar o borrar"
      className={`text-left min-w-0 break-words text-[13px] leading-snug hover:text-amber-400 ${done ? "line-through text-zinc-500" : "text-zinc-100"} ${className}`}>
      {m.title}
    </button>
  )
}

function AddSub({ m, s }: { m: Milestone; s: Shared }) {
  return (
    <button onClick={() => { s.setAdding({ parentId: m.id }); s.setEditing(null) }} aria-label={`Agregar subpaso a ${m.title}`} title="Agregar subpaso"
      className="shrink-0 p-1 rounded-md text-zinc-500 hover:text-amber-400 hover:bg-amber-500/10">
      <Plus size={13}/>
    </button>
  )
}

function DeleteBtn({ m, s }: { m: Milestone; s: Shared }) {
  return (
    <button aria-label={`Borrar ${m.title}`} title="Borrar paso"
      onClick={() => {
        const n = subtreeIds(s.rows, m.id).size - 1
        if (n > 0 && !window.confirm(`Este paso tiene ${n} ${n === 1 ? "subpaso" : "subpasos"}. ¿Borrar todo?`)) return
        s.remove(m.id)
      }}
      className="shrink-0 p-1 rounded-md text-zinc-500 hover:text-red-400 hover:bg-red-500/10">
      <Trash2 size={13}/>
    </button>
  )
}

function AddInput({ onAdd, onCancel, className = "" }: { onAdd: (t: string) => void; onCancel: () => void; className?: string }) {
  const [t, setT] = useState("")
  return (
    <form onSubmit={e => { e.preventDefault(); onAdd(t) }} className={`flex items-center gap-1.5 ${className}`}>
      <input aria-label="Nuevo paso" autoFocus value={t} onChange={e => setT(e.target.value)} placeholder="Nuevo paso"
        onKeyDown={e => { if (e.key === "Escape") onCancel() }}
        className="flex-1 min-w-0 bg-zinc-800 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-[13px] text-zinc-100 outline-none focus:border-amber-400"/>
      <button type="submit" aria-label="Agregar" className="p-1.5 rounded-lg bg-amber-400 text-[#633806]"><Check size={13} strokeWidth={3}/></button>
      <button type="button" onClick={onCancel} aria-label="Cancelar" className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-300"><X size={13}/></button>
    </form>
  )
}

function EditBox({ node, s, stacked = false }: { node: StepNode; s: Shared; stacked?: boolean }) {
  const [t, setT] = useState(node.title)
  const [confirm, setConfirm] = useState(false)
  const subCount = subtreeIds(s.rows, node.id).size - 1
  if (confirm) return (
    <div className="flex-1 min-w-0 rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-2 space-y-1.5">
      <p className="text-xs text-zinc-200">Este paso tiene {subCount} {subCount === 1 ? "subpaso" : "subpasos"}. ¿Borrar todo?</p>
      <div className="flex gap-2">
        <button onClick={() => s.remove(node.id)} className="px-2.5 py-1 rounded-md bg-red-500 text-white text-xs font-semibold">Borrar todo</button>
        <button onClick={() => setConfirm(false)} className="px-2.5 py-1 rounded-md text-xs text-zinc-400 hover:text-zinc-200">Cancelar</button>
      </div>
    </div>
  )
  if (stacked) return (
    <form onSubmit={e => { e.preventDefault(); s.rename(node.id, t) }} className="w-full space-y-1.5">
      <textarea aria-label="Texto del paso" autoFocus value={t} onChange={e => setT(e.target.value)} rows={4}
        onKeyDown={e => {
          if (e.key === "Escape") s.setEditing(null)
          if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); s.rename(node.id, t) }
        }}
        className="w-full resize-none bg-zinc-800 border border-amber-400/60 rounded-lg px-2 py-1.5 text-sm leading-5 text-zinc-100 outline-none"/>
      <div className="flex items-center gap-1">
        <button type="submit" aria-label="Guardar" className="p-1.5 rounded-lg bg-amber-400 text-[#633806]"><Check size={13} strokeWidth={3}/></button>
        <button type="button" aria-label="Agregar subpaso" title="Agregar subpaso" onClick={() => { s.setEditing(null); s.setAdding({ parentId: node.id }) }}
          className="p-1.5 rounded-lg text-zinc-500 hover:text-amber-400 hover:bg-amber-500/10"><Plus size={13}/></button>
        <button type="button" aria-label="Borrar paso" onClick={() => subCount > 0 ? setConfirm(true) : s.remove(node.id)}
          className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10"><Trash2 size={13}/></button>
        <button type="button" aria-label="Cancelar" onClick={() => s.setEditing(null)} className="ml-auto p-1.5 rounded-lg text-zinc-500 hover:text-zinc-300"><X size={13}/></button>
      </div>
    </form>
  )
  return (
    <form onSubmit={e => { e.preventDefault(); s.rename(node.id, t) }} className="flex-1 min-w-0 flex items-center gap-1.5">
      <input aria-label="Texto del paso" autoFocus value={t} onChange={e => setT(e.target.value)}
        onKeyDown={e => { if (e.key === "Escape") s.setEditing(null) }}
        className="flex-1 min-w-0 bg-zinc-800 border border-amber-400/60 rounded-lg px-2.5 py-1 text-[13px] text-zinc-100 outline-none"/>
      <button type="submit" aria-label="Guardar" className="p-1.5 rounded-lg bg-amber-400 text-[#633806]"><Check size={13} strokeWidth={3}/></button>
      <button type="button" aria-label="Borrar paso" onClick={() => subCount > 0 ? setConfirm(true) : s.remove(node.id)}
        className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10"><Trash2 size={13}/></button>
      <button type="button" aria-label="Cancelar" onClick={() => s.setEditing(null)} className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-300"><X size={13}/></button>
    </form>
  )
}

const dropStyle = (mode: DropMode | null, axis: "x" | "y") =>
  mode === "inside" ? "ring-2 ring-amber-400 bg-amber-400/10"
  : mode === "before" ? (axis === "y" ? "shadow-[inset_0_2px_0_0_#ef9f27]" : "shadow-[inset_3px_0_0_0_#ef9f27]")
  : mode === "after" ? (axis === "y" ? "shadow-[inset_0_-2px_0_0_#ef9f27]" : "shadow-[inset_-3px_0_0_0_#ef9f27]")
  : ""

// ── Vista lista (sangría) ─────────────────────────────────────────────────────

function ListNode({ node, depth, ...s }: { node: StepNode; depth: number } & Shared) {
  const editing = s.editing === node.id
  return (
    <li>
      <div data-step-drop={node.id} data-goal={s.goalId} data-axis="y"
        style={{ paddingLeft: depth * 22 }}
        className={`group flex items-center gap-2 rounded-lg pr-1 py-1 transition-colors ${dropStyle(s.dropOn(node.id), "y")} ${s.dragId === node.id ? "opacity-40" : ""}`}>
        <Grip m={node} s={s}/>
        <CheckBox done={!!node.done_at} onClick={() => s.toggle(node)} label={node.done_at ? `Desmarcar ${node.title}` : `Marcar ${node.title} como hecho`}/>
        {editing ? <EditBox node={node} s={s}/> : <>
          <Title m={node} s={s} className="flex-1"/>
          <span className="flex items-center md:opacity-0 md:group-hover:opacity-100 transition-opacity">
            <AddSub m={node} s={s}/><DeleteBtn m={node} s={s}/>
          </span>
        </>}
      </div>
      {(node.children.length > 0 || s.adding?.parentId === node.id) && (
        <ul className="space-y-0.5">
          {node.children.map(c => <ListNode key={c.id} node={c} depth={depth + 1} {...s}/>)}
          {s.adding?.parentId === node.id && (
            <li style={{ paddingLeft: (depth + 1) * 22 + 20 }} className="py-1">
              <AddInput onAdd={t => s.add(node.id, t)} onCancel={() => s.setAdding(null)}/>
            </li>
          )}
        </ul>
      )}
    </li>
  )
}

// ── Vista organigrama ─────────────────────────────────────────────────────────

function OrgNode({ node, ...s }: { node: StepNode } & Shared) {
  const editing = s.editing === node.id
  const done = !!node.done_at
  return (
    <li>
      <div data-step-drop={node.id} data-goal={s.goalId} data-axis="x"
        className={`org-step group relative w-[180px] min-h-[64px] rounded-xl px-2.5 py-2.5 flex items-start gap-1.5 transition-colors
          ${dropStyle(s.dropOn(node.id), "x")} ${s.dragId === node.id ? "opacity-40" : ""}`}>
        {editing ? <EditBox node={node} s={s} stacked/> : <>
          <span className="w-3.5 -ml-1 shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity"><Grip m={node} s={s} small/></span>
          <CheckBox done={done} onClick={() => s.toggle(node)} small label={done ? `Desmarcar ${node.title}` : `Marcar ${node.title} como hecho`}/>
          <button onClick={() => { s.setEditing(node.id); s.setAdding(null) }} title={node.title}
            className={`flex-1 min-w-0 text-left text-sm leading-5 line-clamp-2 break-words hover:text-amber-500
              ${done ? "line-through text-zinc-500" : "text-zinc-100"}`}>
            {node.title}
          </button>
          <span className="absolute -top-2.5 -right-2.5 flex items-center rounded-lg border border-[var(--card-line)] bg-[var(--card)] shadow-sm opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
            <AddSub m={node} s={s}/><DeleteBtn m={node} s={s}/>
          </span>
        </>}
      </div>
      {(node.children.length > 0 || s.adding?.parentId === node.id) && (
        <ul>
          {node.children.map(c => <OrgNode key={c.id} node={c} {...s}/>)}
          {s.adding?.parentId === node.id && <li><AddInput className="w-[180px]" onAdd={t => s.add(node.id, t)} onCancel={() => s.setAdding(null)}/></li>}
        </ul>
      )}
    </li>
  )
}
