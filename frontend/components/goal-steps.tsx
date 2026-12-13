"use client"

import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import useSWR from "swr"
import { Check, GripVertical, Plus, Trash2, X, Network, List as ListIcon, MoreHorizontal, CornerDownRight, Link2, ExternalLink } from "lucide-react"
import TracyTip from "@/components/tracy-tip"
import {
  getMilestones, createMilestone, renameMilestone, setMilestoneDone, deleteMilestone,
  setMilestoneLinks, normalizeUrl, defaultLabel, type StepLink,
  buildTree, subtreeIds, planMove, saveMoves, sortSteps,
  type Milestone, type StepNode, type DropMode,
} from "@/lib/milestones"

// Árbol de pasos de una meta. Dos vistas con los mismos datos, casillas y botones:
// lista con sangría y organigrama (la meta arriba, los pasos debajo).
// Reordenar y anidar van separados:
// - Lista: al arrastrar, la altura elige el lugar y correr el mouse a la derecha / izquierda
//   elige el nivel (como en Notion). La línea naranja muestra dónde y a qué nivel cae.
// - Organigrama: arrastrar solo cambia el orden entre pasos del mismo nivel.
// - Tab / Shift+Tab lo hacen subpaso del de arriba / lo suben un nivel.
// - "Mover debajo de…" (menú ⋯) lo lleva, con sus subpasos, a cualquier otro paso o a la meta.

type Drop = {
  targetId: number | null
  mode: DropMode
  /** Línea de la lista: posición relativa al contenedor y texto del nivel. */
  line?: { top: number; left: number }
  label?: string
}
type AddAt = { parentId: number | null } | null

const GREEN = "#1f7f6d"

export function useSteps(goalId: number) {
  return useSWR<Milestone[]>(["milestones", goalId], () => getMilestones(goalId), { revalidateOnFocus: false })
}

export default function GoalSteps({ goalId, goalTitle, onAllDone, hideTitle = false }: {
  goalId: number
  goalTitle: string
  /** La tarjeta ya muestra "Pasos" en su encabezado plegable. */
  hideTitle?: boolean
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
  const [menu, setMenu]       = useState<{ id: number; x: number; y: number; top: number } | null>(null)
  const [moving, setMoving]   = useState<number | null>(null)
  const [linking, setLinking] = useState<number | null>(null)
  const dropRef = useRef<Drop | null>(null)
  const orgRef  = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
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
    catch (e) { setMsg(e instanceof Error && e.message === "No se borró el paso" ? "No se pudo borrar el paso. Avísame y lo reviso." : treeReady ? "No se pudo guardar. Prueba de nuevo." : "Para usar subpasos y mover pasos, ejecuta la migración de pasos en Supabase.") }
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

  const linksReady = rows.length === 0 || "links" in rows[0]
  async function saveLinks(id: number, links: StepLink[]) {
    if (!linksReady) { setMsg("Para usar enlaces, ejecuta el SQL de enlaces (20261213200000_pasos_enlaces.sql) en Supabase."); return }
    mutate(rows.map(r => r.id === id ? { ...r, links } : r), false)
    await run(() => setMilestoneLinks(id, links))
  }

  function confirmRemove(id: number) {
    const n = subtreeIds(rows, id).size - 1
    if (n > 0 && !window.confirm(`Este paso tiene ${n} ${n === 1 ? "subpaso" : "subpasos"}. ¿Borrar todo?`)) return
    remove(id)
  }

  // ── Mover (→, ←, "Mover debajo de…" y arrastre) ─────────────────────────────
  const siblingsOf = (m: Milestone) => sortSteps(rows.filter(r => (r.parent_id ?? null) === (m.parent_id ?? null)))
  function canIndent(id: number) {
    const m = rows.find(r => r.id === id)
    return !!m && siblingsOf(m).findIndex(r => r.id === id) > 0
  }
  function canOutdent(id: number) {
    return rows.find(r => r.id === id)?.parent_id != null
  }

  function focusTitle(id: number) {
    setTimeout(() => {
      const els = document.querySelectorAll<HTMLElement>(`[data-step-title="${goalId}-${id}"]`)
      ;[...els].find(el => el.offsetParent !== null)?.focus()
    }, 60)
  }

  async function applyMove(id: number, targetId: number | null, mode: DropMode, newTitle?: string) {
    if (!treeReady) { setMsg("Para mover pasos, ejecuta la migración de pasos en Supabase."); return }
    const plan = planMove(rows, id, targetId, mode)
    if (!plan) return
    const m = rows.find(r => r.id === id)
    const t = newTitle?.trim()
    const renamed = t && t !== m?.title ? t : null
    if (plan.changes.length === 0 && !renamed) return
    mutate(sortSteps(plan.rows.map(r => r.id === id && renamed ? { ...r, title: renamed } : r)), false)
    await run(() => Promise.all([
      saveMoves(plan.changes),
      renamed ? renameMilestone(id, renamed) : null,
    ]))
  }

  /** dir 1 = → (subpaso del de arriba), -1 = ← (subir un nivel). */
  function shift(id: number, dir: 1 | -1, newTitle?: string) {
    const m = rows.find(r => r.id === id)
    if (!m) return
    if (dir === 1) {
      const sib = siblingsOf(m)
      const i = sib.findIndex(r => r.id === id)
      if (i <= 0) return
      applyMove(id, sib[i - 1].id, "inside", newTitle)
    } else {
      if (m.parent_id == null) return
      applyMove(id, m.parent_id, "after", newTitle)
    }
    if (editing !== id) focusTitle(id)
  }

  function startDrag(e: React.PointerEvent, m: Milestone) {
    if (e.button !== 0 || editing === m.id) return
    const tgt = e.target as HTMLElement
    if (tgt.closest("input, textarea")) return
    if (!treeReady) { setMsg("Para mover pasos, ejecuta la migración de pasos en Supabase."); return }
    if (tgt.closest("[data-grip]")) e.preventDefault()
    const parent = m.parent_id ?? null
    const byId = new Map(rows.map(r => [r.id, r]))
    const own = subtreeIds(rows, m.id)
    const axis = (e.currentTarget as HTMLElement).closest<HTMLElement>("[data-step-drop]")?.dataset.axis ?? "y"
    const startDepth = (() => { let d = 0, p = m.parent_id; while (p != null) { d++; p = byId.get(p)?.parent_id } return d })()
    const sx = e.clientX, sy = e.clientY
    let started = false

    // Lista: lugar por altura, nivel por desplazamiento horizontal.
    const listDrop = (ev: PointerEvent): Drop | null => {
      const box = listRef.current
      if (!box) return null
      const flat = [...box.querySelectorAll<HTMLElement>("[data-step-drop][data-axis=y]")]
        .filter(el => el.offsetParent !== null && !own.has(Number(el.dataset.stepDrop)))
        .map(el => ({ id: Number(el.dataset.stepDrop), depth: Number(el.dataset.depth), r: el.getBoundingClientRect() }))
      let i = flat.findIndex(f => ev.clientY < f.r.top + f.r.height / 2)
      if (i === -1) i = flat.length
      const above = flat[i - 1], below = flat[i]
      const maxD = above ? above.depth + 1 : 0
      const minD = Math.min(below ? below.depth : 0, maxD)
      const depth = Math.max(minD, Math.min(maxD, startDepth + Math.round((ev.clientX - sx) / 28)))
      let d: Drop
      if (below && below.depth === depth) d = { targetId: below.id, mode: "before" }
      else {
        let j = i - 1
        while (j >= 0 && flat[j].depth > depth) j--
        if (j < 0) d = { targetId: null, mode: "inside" }
        else d = flat[j].depth === depth ? { targetId: flat[j].id, mode: "after" } : { targetId: flat[j].id, mode: "inside" }
      }
      const parentId = d.mode === "inside" ? d.targetId : (byId.get(d.targetId!)?.parent_id ?? null)
      const b = box.getBoundingClientRect()
      const y = below ? below.r.top : above ? above.r.bottom : b.top
      return {
        ...d,
        line: { top: y - b.top - 1, left: depth * 22 + 22 },
        label: parentId == null ? "Primer nivel" : `Dentro de: ${byId.get(parentId)?.title ?? ""}`,
      }
    }

    // Organigrama: solo orden entre pasos del mismo nivel.
    const orgDrop = (ev: PointerEvent): Drop | null => {
      for (const hit of document.elementsFromPoint(ev.clientX, ev.clientY)) {
        const t = (hit as HTMLElement).closest?.("[data-step-drop]") as HTMLElement | null
        if (!t || t.dataset.goal !== String(goalId)) continue
        let id: number | null = Number(t.dataset.stepDrop)
        let deeper = false
        while (id != null) {
          const r = byId.get(id)
          if (!r) { id = null; break }
          if ((r.parent_id ?? null) === parent) break
          id = r.parent_id ?? null
          deeper = true
        }
        if (id == null || id === m.id) return null
        const r = t.getBoundingClientRect()
        const f = (ev.clientX - r.left) / r.width
        return { targetId: id, mode: deeper || f >= 0.5 ? "after" : "before" }
      }
      return null
    }

    const move = (ev: PointerEvent) => {
      if (!started) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return
        started = true
        document.body.style.userSelect = "none"
      }
      setDrag({ id: m.id, title: m.title, x: ev.clientX, y: ev.clientY })
      const d = axis === "x" ? orgDrop(ev) : listDrop(ev)
      dropRef.current = d
      setDrop(d)
    }
    const up = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", up)
      document.body.style.userSelect = ""
      const d = dropRef.current
      dropRef.current = null
      setDrag(null); setDrop(null)
      if (!started) return
      // Que soltar no cuente como un clic (abriría la edición del paso).
      const stop = (ce: Event) => { ce.stopPropagation(); ce.preventDefault() }
      window.addEventListener("click", stop, { capture: true, once: true })
      setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 100)
      if (d) applyMove(m.id, d.targetId, d.mode)
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", up)
  }

  const dropOn = (id: number) => !drop?.line && drop?.targetId === id && drop.mode !== "inside" ? drop.mode : null

  if (error) return <p className="text-xs text-zinc-500">No se pudieron cargar los pasos.</p>

  const shared: Shared = {
    goalId, rows, editing, setEditing, adding, setAdding, add, rename, confirmRemove, toggle, startDrag, dropOn,
    dragId: drag?.id ?? null, canIndent, canOutdent, shift, openLinks: id => setLinking(id),
    openMenu: (id, el) => { const r = el.getBoundingClientRect(); setMenu({ id, x: r.right, y: r.bottom, top: r.top }) },
  }
  const menuStep = menu ? rows.find(r => r.id === menu.id) : undefined

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        {hideTitle ? <span/> : <span className="text-sm font-semibold text-zinc-100">Pasos</span>}
        <button onClick={() => setView(v => v === "list" ? "org" : "list")}
          className="hidden md:flex items-center gap-1.5 text-xs text-zinc-400 hover:text-amber-400 px-2 py-1 rounded-lg hover:bg-amber-500/10 transition-colors">
          {view === "list" ? <><Network size={13}/> Ver como organigrama</> : <><ListIcon size={13}/> Ver como lista</>}
        </button>
      </div>
      <TracyTip text="Anota todo lo que necesitas hacer, sin orden. Después ordénalo: arrastra cada paso debajo del paso del que depende. Haz algo hoy, aunque sea pequeño, y algo cada día."/>

      {/* Lista con sangría: siempre en el celular; en laptop cuando se eligió "lista" */}
      <div ref={listRef} className={`relative ${view === "org" ? "md:hidden" : ""}`}>
        {drop?.line && (
          <span aria-hidden style={{ top: drop.line.top, left: drop.line.left }}
            className="pointer-events-none absolute right-0 z-10 h-[2px] rounded-full bg-[#ef9f27] before:absolute before:-left-1 before:-top-[3px] before:w-2 before:h-2 before:rounded-full before:bg-[#ef9f27]"/>
        )}
        <ul className="space-y-0.5">
          {tree.map(n => <ListNode key={n.id} node={n} depth={0} {...shared}/>)}
        </ul>
        {adding?.parentId === null && (
          <AddInput onAdd={t => add(null, t)} onCancel={() => setAdding(null)}/>
        )}
      </div>

      {/* Organigrama: solo en laptop */}
      {view === "org" && (
        <div ref={orgRef} className="hidden md:block overflow-x-auto -mx-1 px-3 pt-3 pb-3">
          <div className="org-tree w-max min-w-full">
            <ul>
              <li>
                <div className="org-node mx-auto w-[220px] rounded-xl border-2 border-amber-400/60 bg-amber-400/10 px-4 py-2.5 text-center text-sm font-semibold leading-snug text-zinc-100">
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

      {/* Flotantes: van al body para que "fixed" se ubique respecto a la pantalla y no a la tarjeta */}
      {typeof document !== "undefined" && createPortal(<>
      {/* Lo que se arrastra sigue al dedo / mouse */}
      {drag && (
        <div className="fixed z-[60] pointer-events-none px-3 py-1.5 rounded-lg bg-zinc-900 border border-amber-400/60 text-xs text-zinc-100 shadow-xl max-w-[240px] truncate"
          style={{ left: drag.x + 12, top: drag.y + 8 }}>
          {drag.title}
          <span className="block text-[10px] text-amber-400">
            {!drop ? "Suéltalo entre pasos del mismo nivel" : drop.label ?? (drop.mode === "before" ? "Va antes" : "Va después")}
          </span>
        </div>
      )}

      {/* Menú de un paso */}
      {menu && menuStep && (
        <>
          <div className="fixed inset-0 z-[70]" onClick={() => setMenu(null)}/>
          <div role="menu" aria-label={`Opciones de ${menuStep.title}`}
            onKeyDown={e => { if (e.key === "Escape") setMenu(null) }}
            className="fixed z-[71] w-52 rounded-xl border border-[var(--card-line)] bg-[var(--card)] shadow-xl py-1"
            style={{ left: Math.max(8, Math.min(menu.x - 208, window.innerWidth - 216)), top: menu.y + 140 < window.innerHeight ? menu.y + 4 : Math.max(8, menu.top - 132) }}>
            <MenuItem autoFocus onClick={() => { setMenu(null); setEditing(null); setAdding({ parentId: menuStep.id }) }}>
              <Plus size={14}/> Agregar subpaso
            </MenuItem>
            <MenuItem onClick={() => { setMenu(null); setEditing(null); setMoving(menuStep.id) }}>
              <CornerDownRight size={14}/> Mover debajo de…
            </MenuItem>
            <MenuItem onClick={() => { setMenu(null); setEditing(null); setLinking(menuStep.id) }}>
              <Link2 size={14}/> Enlaces (Drive)…
            </MenuItem>
            <MenuItem danger onClick={() => { setMenu(null); confirmRemove(menuStep.id) }}>
              <Trash2 size={14}/> Borrar
            </MenuItem>
          </div>
        </>
      )}

      {linking != null && rows.find(r => r.id === linking) && (
        <LinksDialog step={rows.find(r => r.id === linking)!} ready={linksReady}
          onSave={links => saveLinks(linking, links)} onClose={() => setLinking(null)}/>
      )}
      {moving != null && (
        <MoveDialog rows={rows} tree={tree} id={moving} goalTitle={goalTitle}
          onPick={target => { setMoving(null); applyMove(moving, target, "inside") }}
          onClose={() => setMoving(null)}/>
      )}
      </>, document.body)}
      <span className="sr-only">{done} de {rows.length} pasos hechos</span>
    </div>
  )
}

/** Enlaces de un paso: abrir, borrar y agregar (pegar el enlace de Drive). */
function LinksDialog({ step, ready, onSave, onClose }: {
  step: Milestone; ready: boolean; onSave: (links: StepLink[]) => void; onClose: () => void
}) {
  const links = step.links ?? []
  const [url, setUrl] = useState("")
  const [label, setLabel] = useState("")
  const [err, setErr] = useState("")
  function add(e: React.FormEvent) {
    e.preventDefault()
    const u = normalizeUrl(url)
    if (!u) { setErr("Pega un enlace válido, por ejemplo de Google Drive."); return }
    onSave([...links, { url: u, label: label.trim() || defaultLabel(u) }])
    setUrl(""); setLabel(""); setErr("")
  }
  const field = "w-full bg-zinc-800 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-[13px] text-zinc-100 outline-none focus:border-amber-400"
  return (
    <div className="fixed inset-0 z-[72] grid place-items-center bg-black/40 p-4" onClick={onClose}
      onKeyDown={e => { if (e.key === "Escape") onClose() }}>
      <div role="dialog" aria-modal="true" aria-labelledby={`links-${step.id}`} onClick={e => e.stopPropagation()}
        className="w-full max-w-[440px] max-h-[80vh] flex flex-col rounded-2xl border border-[var(--card-line)] bg-[var(--card)] shadow-2xl">
        <div className="flex items-start gap-2 px-4 pt-4 pb-2">
          <div className="flex-1 min-w-0">
            <h3 id={`links-${step.id}`} className="text-sm font-semibold text-zinc-100">Enlaces del paso</h3>
            <p className="text-xs text-zinc-500 truncate">{step.title}</p>
          </div>
          <button onClick={onClose} aria-label="Cerrar" className="p-1 rounded-lg text-zinc-500 hover:text-zinc-300"><X size={16}/></button>
        </div>
        <div className="overflow-y-auto px-4 pb-4 space-y-3">
          {links.length > 0 ? (
            <ul className="space-y-1">
              {links.map((l, i) => (
                <li key={i} className="flex items-center gap-2 rounded-lg border border-[var(--card-line)] px-2.5 py-1.5">
                  <Link2 size={14} className="shrink-0 text-amber-500"/>
                  <a href={l.url} target="_blank" rel="noopener noreferrer" className="flex-1 min-w-0 text-[13px] text-zinc-100 hover:text-amber-500">
                    <span className="block truncate">{l.label}</span>
                    <span className="block truncate text-[11px] text-zinc-500">{l.url}</span>
                  </a>
                  <a href={l.url} target="_blank" rel="noopener noreferrer" aria-label={`Abrir ${l.label}`} className="p-1 rounded-md text-zinc-500 hover:text-amber-400"><ExternalLink size={13}/></a>
                  <button onClick={() => onSave(links.filter((_, j) => j !== i))} aria-label={`Quitar ${l.label}`}
                    className="p-1 rounded-md text-zinc-500 hover:text-red-400 hover:bg-red-500/10"><Trash2 size={13}/></button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-zinc-500">Todavía no hay enlaces. En Google Drive: clic derecho en el archivo → Compartir → Copiar enlace, y pégalo aquí.</p>
          )}
          {!ready && <p className="text-xs text-red-400">Para guardar enlaces, primero ejecuta el SQL de enlaces en Supabase.</p>}
          <form onSubmit={add} className="space-y-1.5">
            <input autoFocus value={url} onChange={e => setUrl(e.target.value)} placeholder="Pega el enlace (https://drive.google.com/…)" aria-label="Enlace" className={field}/>
            <div className="flex gap-1.5">
              <input value={label} onChange={e => setLabel(e.target.value)} placeholder="Nombre (opcional), ej.: Pasaporte" aria-label="Nombre del enlace" className={field}/>
              <button type="submit" className="shrink-0 px-3 rounded-lg bg-amber-400 text-[#633806] text-[13px] font-semibold">Agregar</button>
            </div>
            {err && <p className="text-xs text-red-400">{err}</p>}
          </form>
        </div>
      </div>
    </div>
  )
}

function LinkChips({ m }: { m: Milestone }) {
  const links = m.links ?? []
  if (links.length === 0) return null
  return <>
    {links.map((l, i) => (
      <a key={i} href={l.url} target="_blank" rel="noopener noreferrer" title={l.url}
        className="shrink-0 inline-flex items-center gap-1 max-w-[140px] rounded-full border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[11px] text-amber-500 hover:bg-amber-400/20">
        <Link2 size={11} className="shrink-0"/><span className="truncate">{l.label}</span>
      </a>
    ))}
  </>
}

function MenuItem({ children, onClick, danger = false, autoFocus = false }: { children: React.ReactNode; onClick: () => void; danger?: boolean; autoFocus?: boolean }) {
  return (
    <button role="menuitem" autoFocus={autoFocus} onClick={onClick}
      className={`w-full flex items-center gap-2 px-3 py-2 text-left text-[13px] outline-none
        ${danger ? "text-red-400 hover:bg-red-500/10 focus:bg-red-500/10" : "text-zinc-200 hover:bg-amber-500/10 focus:bg-amber-500/10"}`}>
      {children}
    </button>
  )
}

/** Lista de la meta y todos sus pasos para elegir dónde dejar el paso (como último hijo). */
function MoveDialog({ rows, tree, id, goalTitle, onPick, onClose }: {
  rows: Milestone[]; tree: StepNode[]; id: number; goalTitle: string
  onPick: (target: number | null) => void; onClose: () => void
}) {
  const step = rows.find(r => r.id === id)
  const forbidden = subtreeIds(rows, id)
  const parent = step?.parent_id ?? null
  const flat: { n: StepNode; depth: number }[] = []
  const walk = (ns: StepNode[], depth: number) => ns.forEach(n => { flat.push({ n, depth }); walk(n.children, depth + 1) })
  walk(tree, 0)
  const opt = (key: string, label: string, depth: number, target: number | null, disabled: boolean, strong = false) => (
    <button key={key} disabled={disabled} onClick={() => onPick(target)}
      style={{ paddingLeft: 12 + depth * 18 }}
      className={`w-full flex items-center gap-2 pr-3 py-2 rounded-lg text-left text-[13px] leading-snug
        ${disabled ? "text-zinc-600 cursor-not-allowed" : "text-zinc-200 hover:bg-amber-500/10"} ${strong ? "font-semibold" : ""}`}>
      <span className="min-w-0 flex-1 break-words">{label}</span>
      {target === parent && !disabled && <span className="shrink-0 text-[11px] text-zinc-500">ahora está aquí</span>}
    </button>
  )
  return (
    <div className="fixed inset-0 z-[72] grid place-items-center bg-black/40 p-4" onClick={onClose}
      onKeyDown={e => { if (e.key === "Escape") onClose() }}>
      <div role="dialog" aria-modal="true" aria-labelledby={`move-${id}`} onClick={e => e.stopPropagation()}
        className="w-full max-w-[420px] max-h-[75vh] flex flex-col rounded-2xl border border-[var(--card-line)] bg-[var(--card)] shadow-2xl">
        <div className="flex items-start gap-2 px-4 pt-4 pb-2">
          <div className="flex-1 min-w-0">
            <h3 id={`move-${id}`} className="text-sm font-semibold text-zinc-100">Mover debajo de…</h3>
            <p className="text-xs text-zinc-500 truncate">{step?.title}</p>
          </div>
          <button autoFocus onClick={onClose} aria-label="Cerrar" className="p-1 rounded-lg text-zinc-500 hover:text-zinc-300"><X size={16}/></button>
        </div>
        <div className="overflow-y-auto px-2 pb-3">
          {opt("goal", goalTitle, 0, null, false, true)}
          {flat.map(({ n, depth }) => opt(String(n.id), n.title, depth + 1, n.id, forbidden.has(n.id)))}
        </div>
      </div>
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
  confirmRemove: (id: number) => void
  toggle: (m: Milestone) => void
  startDrag: (e: React.PointerEvent, m: Milestone) => void
  dropOn: (id: number) => "before" | "after" | null
  dragId: number | null
  canIndent: (id: number) => boolean
  canOutdent: (id: number) => boolean
  shift: (id: number, dir: 1 | -1, newTitle?: string) => void
  openMenu: (id: number, el: HTMLElement) => void
  openLinks: (id: number) => void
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
    <button data-grip onPointerDown={e => { e.stopPropagation(); s.startDrag(e, m) }} aria-label={`Arrastrar ${m.title}`} title="Arrastra arriba o abajo para ordenar; a la derecha para hacerlo subpaso"
      className={`shrink-0 ${small ? "mt-0.5 -ml-0.5" : "p-0.5 -ml-1"} text-zinc-500 hover:text-zinc-300 cursor-grab active:cursor-grabbing touch-none`}>
      <GripVertical size={small ? 13 : 14}/>
    </button>
  )
}

function Title({ m, s, className = "" }: { m: Milestone; s: Shared; className?: string }) {
  const done = !!m.done_at
  return (
    <button data-step-title={`${s.goalId}-${m.id}`} onClick={() => { s.setEditing(m.id); s.setAdding(null) }} title="Editar"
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
    <button aria-label={`Borrar ${m.title}`} title="Borrar paso" onClick={() => s.confirmRemove(m.id)}
      className="shrink-0 p-1 rounded-md text-zinc-500 hover:text-red-400 hover:bg-red-500/10">
      <Trash2 size={13}/>
    </button>
  )
}

function MenuBtn({ m, s }: { m: Milestone; s: Shared }) {
  return (
    <button onClick={e => s.openMenu(m.id, e.currentTarget)} title="Más opciones" aria-label={`Más opciones de ${m.title}`} aria-haspopup="menu"
      className="shrink-0 p-1 rounded-md text-zinc-500 hover:text-amber-400 hover:bg-amber-500/10">
      <MoreHorizontal size={13}/>
    </button>
  )
}

/** Tab = →, Shift+Tab = ← sobre un paso (también mientras se edita su texto). */
function tabKey(e: React.KeyboardEvent, m: Milestone, s: Shared) {
  if (e.key !== "Tab") return
  const dir = e.shiftKey ? -1 : 1
  if (dir === 1 ? !s.canIndent(m.id) : !s.canOutdent(m.id)) return
  e.preventDefault()
  const field = (e.target as HTMLElement).closest("form")?.querySelector("input, textarea") as HTMLInputElement | HTMLTextAreaElement | null
  s.shift(m.id, dir, s.editing === m.id ? field?.value : undefined)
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
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") s.setEditing(null)
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); s.rename(node.id, t) }
  }
  if (stacked) return (
    <form onSubmit={e => { e.preventDefault(); s.rename(node.id, t) }} className="w-full space-y-1.5">
      <textarea aria-label="Texto del paso" autoFocus value={t} onChange={e => setT(e.target.value)} rows={4} onKeyDown={keys}
        className="w-full resize-none bg-zinc-800 border border-amber-400/60 rounded-lg px-2 py-1.5 text-sm leading-5 text-zinc-100 outline-none"/>
      <div className="flex items-center gap-0.5">
        <button type="submit" aria-label="Guardar" className="p-1.5 mr-0.5 rounded-lg bg-amber-400 text-[#633806]"><Check size={13} strokeWidth={3}/></button>
        <AddSub m={node} s={s}/><DeleteBtn m={node} s={s}/><MenuBtn m={node} s={s}/>
        <button type="button" aria-label="Cancelar" onClick={() => s.setEditing(null)} className="ml-auto p-1.5 rounded-lg text-zinc-500 hover:text-zinc-300"><X size={13}/></button>
      </div>
    </form>
  )
  return (
    <form onSubmit={e => { e.preventDefault(); s.rename(node.id, t) }} className="flex-1 min-w-0 space-y-1">
      <div className="flex items-center gap-1.5">
        <input aria-label="Texto del paso" autoFocus value={t} onChange={e => setT(e.target.value)} onKeyDown={keys}
          className="flex-1 min-w-0 bg-zinc-800 border border-amber-400/60 rounded-lg px-2.5 py-1 text-[13px] text-zinc-100 outline-none"/>
        <button type="submit" aria-label="Guardar" className="p-1.5 rounded-lg bg-amber-400 text-[#633806]"><Check size={13} strokeWidth={3}/></button>
        <button type="button" aria-label="Cancelar" onClick={() => s.setEditing(null)} className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-300"><X size={13}/></button>
      </div>
      <div className="flex items-center gap-0.5">
        <AddSub m={node} s={s}/><DeleteBtn m={node} s={s}/><MenuBtn m={node} s={s}/>
      </div>
    </form>
  )
}

function DropLine({ mode }: { mode: "before" | "after" | null }) {
  if (!mode) return null
  return <span aria-hidden className={`pointer-events-none absolute top-0 bottom-0 z-10 w-[2px] rounded-full bg-[#ef9f27] ${mode === "before" ? "-left-[6px]" : "-right-[6px]"}`}/>
}

// ── Vista lista (sangría) ─────────────────────────────────────────────────────

function ListNode({ node, depth, ...s }: { node: StepNode; depth: number } & Shared) {
  const editing = s.editing === node.id
  return (
    <li className="relative">
      <div data-step-drop={node.id} data-goal={s.goalId} data-axis="y" data-depth={depth} onKeyDown={e => tabKey(e, node, s)}
        style={{ paddingLeft: depth * 22 }}
        className={`group flex items-center gap-2 rounded-lg pr-1 py-1 transition-colors ${s.dragId === node.id ? "opacity-40" : ""}`}>
        <Grip m={node} s={s}/>
        <CheckBox done={!!node.done_at} onClick={() => s.toggle(node)} label={node.done_at ? `Desmarcar ${node.title}` : `Marcar ${node.title} como hecho`}/>
        {editing ? <EditBox node={node} s={s}/> : <>
          <span className="flex-1 min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1">
            <Title m={node} s={s}/>
            <LinkChips m={node}/>
          </span>
          <span className="hidden md:flex items-center opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
            <AddSub m={node} s={s}/><DeleteBtn m={node} s={s}/><MenuBtn m={node} s={s}/>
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
        onPointerDown={e => s.startDrag(e, node)} onKeyDown={e => tabKey(e, node, s)}
        className={`org-step group relative w-[180px] min-h-[64px] rounded-xl px-2.5 py-2.5 flex items-start gap-1.5 transition-colors ${node.links?.length && !editing ? "pb-6" : ""}
          ${editing ? "" : "cursor-grab active:cursor-grabbing"} ${s.dragId === node.id ? "opacity-40" : ""}`}>
        <DropLine mode={s.dropOn(node.id)}/>
        {editing ? <EditBox node={node} s={s} stacked/> : <>
          <span className="w-3.5 -ml-1 shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity"><Grip m={node} s={s} small/></span>
          <CheckBox done={done} onClick={() => s.toggle(node)} small label={done ? `Desmarcar ${node.title}` : `Marcar ${node.title} como hecho`}/>
          <button data-step-title={`${s.goalId}-${node.id}`} onClick={() => { s.setEditing(node.id); s.setAdding(null) }} title={node.title}
            className={`flex-1 min-w-0 text-left text-sm leading-5 line-clamp-2 break-words hover:text-amber-500 cursor-pointer
              ${done ? "line-through text-zinc-500" : "text-zinc-100"}`}>
            {node.title}
          </button>
          {(node.links?.length ?? 0) > 0 && (
            <button onClick={() => s.openLinks(node.id)} title="Enlaces" aria-label={`Enlaces de ${node.title}`}
              className="absolute bottom-1 right-1.5 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] text-amber-500 hover:bg-amber-400/15">
              <Link2 size={11}/>{node.links!.length}
            </button>
          )}
          <span className="absolute -top-3 -right-3 z-20 flex items-center rounded-lg border border-[var(--card-line)] bg-[var(--card)] shadow-sm opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
            <AddSub m={node} s={s}/><DeleteBtn m={node} s={s}/><MenuBtn m={node} s={s}/>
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
