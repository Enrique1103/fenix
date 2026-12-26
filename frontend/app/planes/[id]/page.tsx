"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import useSWR, { useSWRConfig } from "swr"
import { Check, ChevronDown, ChevronLeft, Plus } from "lucide-react"
import PlanForm from "@/components/plan-form"
import DocPlan from "@/components/doc-plan"
import StepSheet from "@/components/step-sheet"
import { field, btnMain, btnSoft } from "@/components/week-card"
import { deleteMilestone, nextStep, subtreeIds, type Milestone } from "@/lib/milestones"
import {
  getPlans, getPlanItems, updatePlan, deletePlan, addPlanItem, updatePlanItem,
  countChecked, flatten, longDate, nextRow, rowDone, shortDate, type ItemPatch, type Plan,
} from "@/lib/plans"

export default function PlanPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { data: plans, error, mutate } = useSWR("plans", getPlans, { revalidateOnFocus: false })
  const plan = plans?.find(p => p.id === Number(id))
  const [editing, setEditing] = useState(false)

  async function remove() {
    if (!plan) return
    const extra = plan.goal_id != null ? "Los pasos quedan en la meta." : "Se borran también sus pasos."
    if (!window.confirm(`¿Borrar el plan "${plan.title}"? ${extra}`)) return
    try { await deletePlan(plan.id); await mutate(); router.push("/planes") } catch { window.alert("No se pudo borrar el plan.") }
  }

  return (
    <div className="max-w-6xl px-4 py-6 md:px-8 md:py-8 flex flex-col gap-5">
      <Link href="/planes" className="hidden md:inline-flex items-center gap-1 text-[13px] text-zinc-400 hover:text-zinc-100 w-fit"><ChevronLeft size={14} /> Planes</Link>
      <Link href="/goals" className="md:hidden inline-flex items-center gap-1 text-[13px] text-zinc-400 w-fit min-h-9"><ChevronLeft size={14} /> Metas</Link>
      {error && <p className="text-sm text-red-400">No se pudo cargar el plan.</p>}
      {!plans && !error && <p className="text-sm text-zinc-400">Cargando…</p>}
      {plans && !plan && <p className="text-[15px] text-zinc-400">Este plan no existe. <Link href="/planes" className="font-medium text-amber-200 hover:underline">Ver los planes</Link></p>}
      {plan && (editing
        ? <><PlanForm plan={plan} goals={[]} onCancel={() => setEditing(false)} onSave={async d => { await updatePlan(plan.id, d); await mutate(); setEditing(false) }} />
            <button onClick={remove} className="text-sm text-red-400 hover:underline w-fit min-h-9">Borrar este plan</button></>
        : plan.kind === "doc" ? <DocPlan key={plan.id} plan={plan} onEdit={() => setEditing(true)} /> : <PlanBody key={plan.id} plan={plan} onEdit={() => setEditing(true)} />)}
    </div>
  )
}

function PlanBody({ plan, onEdit }: { plan: Plan; onEdit: () => void }) {
  const { mutate: globalMutate } = useSWRConfig()
  const { data: items = [], mutate, isLoading, error } = useSWR(["plan-items", plan.id], () => getPlanItems(plan), { revalidateOnFocus: false })
  const [err, setErr] = useState("")

  async function run(fn: () => Promise<unknown>) {
    try { await fn(); setErr("") } catch { setErr("No se pudo guardar. Prueba de nuevo.") }
    await mutate()
    // La tarjeta de la meta y Hoy usan los mismos pasos.
    if (plan.goal_id != null) globalMutate(["milestones", plan.goal_id])
  }
  async function patch(item: Milestone, d: ItemPatch) {
    mutate(prev => prev?.map(i => i.id === item.id ? { ...i, ...d } : i), { revalidate: false })
    await run(() => updatePlanItem(item.id, d))
  }
  function remove(item: Milestone): boolean {
    const n = subtreeIds(items, item.id).size - 1
    const extra = n > 0 ? ` También se ${n === 1 ? "borra su subpaso" : `borran sus ${n} subpasos`}.` : ""
    if (!window.confirm(`¿Borrar "${item.title}"?${plan.goal_id != null ? " También sale de la meta." : ""}${extra}`)) return false
    run(() => deleteMilestone(item.id))
    return true
  }
  const props = { plan, items, patch, remove, run, onEdit }
  return (
    <>
      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
      {error && <p className="text-sm text-red-400">No se pudieron cargar los pasos.</p>}
      {plan.kind === "table" ? <TablePlan {...props} loading={isLoading} /> : <StepsPlan {...props} loading={isLoading} />}
    </>
  )
}

interface BodyProps {
  plan: Plan; items: Milestone[]; loading: boolean; onEdit: () => void
  patch: (i: Milestone, d: ItemPatch) => Promise<void>
  remove: (i: Milestone) => boolean
  run: (fn: () => Promise<unknown>) => Promise<void>
}

function Head({ plan, line, onEdit, children }: { plan: Plan; line?: string; onEdit: () => void; children?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-[28px] font-bold tracking-tight text-zinc-100 leading-tight break-words">{plan.title}</h1>
        {line && <p className="text-sm text-zinc-300 mt-1.5">{line}</p>}
        {plan.note && <p className="text-sm text-zinc-400 mt-0.5">{plan.note}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-x-7 gap-y-3">{children}<button onClick={onEdit} className={`${btnSoft} shrink-0`}>Editar plan</button></div>
    </header>
  )
}

function AddRow({ label, onAdd, onCancel }: { label: string; onAdd: (t: string) => Promise<void>; onCancel: () => void }) {
  const [t, setT] = useState("")
  return (
    <form onSubmit={async e => { e.preventDefault(); if (t.trim()) { await onAdd(t.trim()); setT("") } }} className="flex flex-wrap gap-2">
      <input autoFocus value={t} onChange={e => setT(e.target.value)} aria-label={label} placeholder={label} className={`${field} flex-1 !w-auto min-w-[180px]`} />
      <button type="submit" disabled={!t.trim()} className={btnMain}>Agregar</button>
      <button type="button" onClick={onCancel} className={btnSoft}>Listo</button>
    </form>
  )
}

// ── Pasos con ficha ───────────────────────────────────────────────────────────

function StepsPlan({ plan, items, loading, patch, remove, run, onEdit }: BodyProps) {
  const flat = useMemo(() => flatten(items), [items])
  const roots = flat.filter(f => f.depth === 0).map(f => f.item)
  const now = roots.findIndex(r => !r.done_at)
  const [picked, setPicked] = useState<number | null>(null)
  const [adding, setAdding] = useState<{ parent: Milestone | null } | null>(null)
  const sheetRef = useRef<HTMLDivElement>(null)

  // Sin elegir nada se abre el paso que sigue.
  const cur = flat.find(f => f.item.id === picked)?.item ?? nextStep(items) ?? flat[0]?.item
  const rootOf = (i: Milestone): Milestone => { let r = i; for (let p = items.find(x => x.id === r.parent_id); p; p = items.find(x => x.id === r.parent_id)) r = p; return r }
  const stage = cur ? (() => { const r = rootOf(cur); return `Etapa ${roots.findIndex(x => x.id === r.id) + 1}${r.id !== cur.id ? `, ${r.title}` : ""}` })() : ""
  const line = [now >= 0 ? `Etapa ${now + 1} de ${roots.length}` : roots.length ? "Todas las etapas están hechas" : "", plan.end_date && `termina el ${longDate(plan.end_date)}`].filter(Boolean).join(", ")

  return (
    <>
      <Head plan={plan} line={line} onEdit={onEdit} />
      <div className="grid lg:grid-cols-[400px_minmax(0,1fr)] gap-5 items-start">
        <section aria-label="Pasos" className="gc p-2.5">
          {loading && <p className="p-3 text-sm text-zinc-400">Cargando…</p>}
          {!loading && !flat.length && <p className="p-3 text-[15px] text-zinc-400">Agrega la primera etapa.</p>}
          <ul>
            {flat.map(({ item, depth }) => {
              const on = item.id === cur?.id
              return (
                <li key={item.id} className={`flex items-center gap-1 rounded-xl ${on ? "bg-amber-400/15" : "hover:bg-zinc-900"}`} style={{ paddingLeft: depth * 26 }}>
                  <button onClick={() => patch(item, { done_at: item.done_at ? null : new Date().toISOString() })}
                    aria-label={item.done_at ? `Volver a pendiente: ${item.title}` : `Marcar terminado: ${item.title}`} className="w-10 h-11 grid place-items-center shrink-0">
                    <span className={`w-[19px] h-[19px] rounded-md border-2 grid place-items-center ${item.done_at ? "bg-[#1f7f6d] border-[#1f7f6d]" : "border-zinc-500"}`}>{item.done_at && <Check size={12} strokeWidth={3.5} className="text-white" />}</span>
                  </button>
                  <button onClick={() => { setPicked(item.id); if (window.innerWidth < 1024) setTimeout(() => sheetRef.current?.scrollIntoView({ block: "start" }), 30) }} aria-current={on}
                    className={`flex-1 min-w-0 flex items-center gap-2 text-left py-2.5 pr-3 ${depth ? "text-sm" : "text-[15px] font-semibold"} ${item.done_at ? "text-zinc-400 line-through" : "text-zinc-100"}`}>
                    <span className="flex-1 min-w-0 break-words">{item.title}</span>
                    {item.due_date && <span className="text-xs font-medium text-zinc-400 shrink-0">{shortDate(item.due_date)}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="p-2">
            {adding ? (
              <AddRow key={adding.parent?.id ?? 0} label={adding.parent ? `Subpaso de ${adding.parent.title}` : "Nueva etapa"} onCancel={() => setAdding(null)}
                onAdd={t => { const pid = adding.parent?.id ?? null; return run(() => addPlanItem(plan, t, pid, items.filter(i => (i.parent_id ?? null) === (pid ?? plan.root_id)).length)) }} />
            ) : <button onClick={() => setAdding({ parent: null })} className="flex items-center gap-1.5 text-sm font-medium text-amber-200 h-9 px-1 hover:underline"><Plus size={15} /> Agregar etapa</button>}
          </div>
        </section>
        {cur && (
          <div ref={sheetRef} className="scroll-mt-[var(--nav-h)] lg:sticky lg:top-6">
            <StepSheet key={cur.id} plan={plan} item={cur} stage={stage} onSave={d => patch(cur, d)} onDelete={() => { if (remove(cur)) setPicked(null) }} onAddChild={() => setAdding({ parent: cur })} />
          </div>
        )}
      </div>
    </>
  )
}

// ── Tabla ─────────────────────────────────────────────────────────────────────

/** Si va al ritmo del plan, contando las filas completas contra los días que pasaron. */
function paceLine(plan: Plan, items: Milestone[]): string {
  if (!plan.start_date || !plan.end_date || !items.length) return plan.pace
  const day = (s: string) => new Date(s + "T00:00:00").getTime()
  const t = new Date(); t.setHours(0, 0, 0, 0)
  const cap = plan.pace ? plan.pace[0].toUpperCase() + plan.pace.slice(1) : ""
  if (t.getTime() < day(plan.start_date)) return [cap, `empieza el ${longDate(plan.start_date)}`].filter(Boolean).join(", ")
  const part = Math.min(1, (t.getTime() - day(plan.start_date)) / (day(plan.end_date) - day(plan.start_date)))
  const due = Math.floor(items.length * part), done = items.filter(i => i.done_at).length
  const state = done >= due ? "vas al día" : `te ${due - done === 1 ? "falta 1" : `faltan ${due - done}`} para estar al día`
  return [cap, state].filter(Boolean).join(", ")
}

function TablePlan({ plan, items, loading, patch, remove, run, onEdit }: BodyProps) {
  const [picked, setPicked] = useState<number | null>(null)
  const [adding, setAdding] = useState(false)
  const [toggled, setToggled] = useState<Record<string, boolean>>({})
  const sheetRef = useRef<HTMLDivElement>(null)
  const next = nextRow(plan, items)
  const cur = items.find(i => i.id === picked)

  const groups = useMemo(() => {
    const m = new Map<string, Milestone[]>()
    for (const i of items) { const k = i.section ?? ""; m.set(k, [...(m.get(k) ?? []), i]) }
    return [...m.entries()]
  }, [items])
  const current = next?.item.section ?? ""

  useEffect(() => { if (picked && window.innerWidth < 1280) sheetRef.current?.scrollIntoView({ block: "start" }) }, [picked])

  function toggle(item: Milestone, key: string) {
    const checks = { ...(item.checks ?? {}) }
    if (checks[key]) delete checks[key]; else checks[key] = true
    patch(item, { checks, done_at: rowDone(plan.columns, checks) ? item.done_at ?? new Date().toISOString() : null })
  }
  function save(item: Milestone, d: ItemPatch) {
    return patch(item, d.checks ? { ...d, done_at: rowDone(plan.columns, d.checks) ? item.done_at ?? new Date().toISOString() : null } : d)
  }

  return (
    <>
      <Head plan={plan} line={paceLine(plan, items)} onEdit={onEdit}>
        <dl className="flex gap-6">
          {plan.columns.map(c => (
            <div key={c.key} className="flex flex-col-reverse"><dt className="text-[13px] text-zinc-400">{c.label.toLowerCase()}</dt><dd className="text-[26px] leading-tight font-bold text-zinc-100 tabular-nums">{countChecked(items, c.key)}</dd></div>
          ))}
        </dl>
      </Head>
      {next && <p className="text-[15px] text-zinc-100 -mt-1"><span className="text-zinc-400">Sigue:</span> <button onClick={() => setPicked(next.item.id)} className="font-semibold hover:underline text-left">{next.item.title}</button></p>}
      {loading && <p className="text-sm text-zinc-400">Cargando…</p>}

      <div className={`grid gap-5 items-start ${cur ? "xl:grid-cols-[minmax(0,1fr)_380px]" : ""}`}>
        <div className="space-y-3 min-w-0">
          {groups.map(([name, rows]) => {
            const open = toggled[name] ?? (groups.length === 1 || name === current)
            const full = rows.filter(r => rowDone(plan.columns, r.checks)).length
            return (
              <section key={name} className="gc overflow-hidden">
                {name && (
                  <button onClick={() => setToggled(t => ({ ...t, [name]: !open }))} aria-expanded={open} className="w-full flex items-center gap-3 px-5 min-h-[52px] text-left hover:bg-zinc-900">
                    <span className="flex-1 text-[15px] font-semibold text-zinc-100">{name}</span>
                    <span className="text-[13px] text-zinc-400 tabular-nums">{full} de {rows.length}</span>
                    <ChevronDown size={16} className={`text-zinc-400 transition-transform ${open ? "rotate-180" : ""}`} />
                  </button>
                )}
                {open && (
                  <div className={`overflow-x-auto ${name ? "border-t border-zinc-700" : ""}`}>
                    <table className="w-full text-sm">
                      <thead><tr className="text-[13px] text-zinc-400">
                        <th scope="col" className="text-left font-semibold px-5 py-2.5 min-w-[180px]">{plan.item_label}</th>
                        {plan.columns.map(c => <th key={c.key} scope="col" className="font-semibold px-2 py-2.5 w-24">{c.label}</th>)}
                      </tr></thead>
                      <tbody>
                        {rows.map(r => (
                          <tr key={r.id} className={`border-t border-zinc-700 ${r.id === picked ? "bg-amber-400/15" : ""}`}>
                            <th scope="row" className="text-left font-medium px-5"><button onClick={() => setPicked(r.id === picked ? null : r.id)} aria-expanded={r.id === picked}
                              className={`w-full text-left py-3 hover:underline ${r.done_at ? "text-zinc-400" : "text-zinc-100"}`}>{r.title}</button></th>
                            {plan.columns.map(c => (
                              <td key={c.key} className="text-center p-0">
                                {r.checks?.[c.key] === "na" ? <span className="text-zinc-400" title="No lleva" aria-label={`${c.label}: no lleva`}>–</span> : (
                                  <label className="grid place-items-center w-full h-11 cursor-pointer"><input type="checkbox" checked={!!r.checks?.[c.key]} onChange={() => toggle(r, c.key)} aria-label={`${r.title}: ${c.label.toLowerCase()}`} className="w-5 h-5 accent-[#1f7f6d]" /></label>
                                )}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )
          })}
          {adding
            ? <AddRow label={`Nueva fila: ${plan.item_label.toLowerCase()}`} onCancel={() => setAdding(false)} onAdd={t => { const last = items[items.length - 1]; return run(() => addPlanItem(plan, t, null, (last?.ord ?? -1) + 1, last?.section)) }} />
            : <button onClick={() => setAdding(true)} className="flex items-center gap-1.5 text-sm font-medium text-amber-200 h-9 px-1 hover:underline"><Plus size={15} /> Agregar {plan.item_label.toLowerCase()}</button>}
        </div>
        {cur && (
          <div ref={sheetRef} className="scroll-mt-[var(--nav-h)] xl:sticky xl:top-6 order-first xl:order-none">
            <StepSheet key={cur.id} plan={plan} item={cur} stage={cur.section ?? undefined} onSave={d => save(cur, d)} onDelete={() => { if (remove(cur)) setPicked(null) }} onClose={() => setPicked(null)} />
          </div>
        )}
      </div>
    </>
  )
}
