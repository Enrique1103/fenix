"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import useSWR from "swr"
import { getPlans } from "@/lib/plans"
import GoalSteps, { useSteps } from "@/components/goal-steps"
import { useGoals } from "@/lib/swr-hooks"
import {
  Plus, Pencil, Trash2, X, Check, CalendarDays,
  Trophy, ImageIcon, Star, Compass,
  Flame, ChevronDown, ListChecks,
} from "lucide-react"
import { createGoal, updateGoal, deleteGoal, setFocusGoal, completeGoal, getCompletedGoals, setGoalCheckpoints, sortCheckpoints, hasCheckpointsColumn } from "@/lib/api"
import { getPillars, savePillars } from "@/lib/prefs"
import { Goal, Checkpoint } from "@/lib/types"
import { supabase } from "@/lib/supabase"
import { DateInput } from "@/components/date-input"
import TracyTip from "@/components/tracy-tip"
import EmptyState from "@/components/empty-state"

type TabMode = "active" | "achievements"

function fmtDate(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split("-")
  return `${d}/${m}/${y}`
}

function daysLeft(deadline: string) {
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const diff = Math.round((new Date(deadline + "T00:00:00").getTime() - today.getTime()) / 86400000)
  if (diff < 0)   return { label: `venció hace ${-diff} ${diff === -1 ? "día" : "días"}`, color: "text-red-400" }
  if (diff === 0) return { label: "es hoy",                                           color: "text-amber-400" }
  return           { label: `faltan ${diff} ${diff === 1 ? "día" : "días"}`,          color: "text-zinc-400"  }
}

async function uploadGoalImage(file: File): Promise<string> {
  const ext  = file.name.split(".").pop()
  const { data: { user } } = await supabase.auth.getUser()
  const path = `${user!.id}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from("goal-images").upload(path, file, { upsert: true })
  if (error) throw error
  return supabase.storage.from("goal-images").getPublicUrl(path).data.publicUrl
}

// ── FrameImage ────────────────────────────────────────────────────────────────

/** Marco de tamaño fijo: la foto entra entera (sin recortar) y el resto se rellena con la misma foto difuminada. */
function FrameImage({ src }: { src: string }) {
  return (
    <div className="relative w-full h-full overflow-hidden bg-zinc-900">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 opacity-50"/>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="absolute inset-0 w-full h-full object-contain"/>
    </div>
  )
}

// ── PurposeStrip ──────────────────────────────────────────────────────────────

/** "Mi propósito": los pilares, solo como recordatorio. Se crean, editan y borran acá mismo. */
function PurposeStrip() {
  const { data: pillars, mutate } = useSWR("pillars", getPillars, { revalidateOnFocus: false })
  const [draft, setDraft] = useState<string[] | null>(null)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState("")
  if (!pillars) return null

  async function save() {
    if (!draft) return
    setSaving(true); setErr("")
    try { await savePillars(draft); await mutate(); setDraft(null) }
    catch { setErr("No se pudo guardar. Prueba de nuevo.") }
    finally { setSaving(false) }
  }

  const head = (
    <div className="flex items-center justify-between gap-2">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
        <Compass size={11}/> Mi propósito
      </p>
      {!draft && (
        <button onClick={() => setDraft(pillars.length ? [...pillars] : [""])} aria-label="Editar mi propósito" title="Editar"
          className="p-1 -m-1 rounded-md text-amber-500/70 hover:text-amber-400 hover:bg-amber-400/10">
          <Pencil size={13}/>
        </button>
      )}
    </div>
  )

  return (
    <div className="rounded-2xl border border-amber-400/25 bg-amber-400/[0.06] px-4 py-3">
      {head}
      {draft ? (
        <form onSubmit={e => { e.preventDefault(); save() }} className="mt-2 space-y-1.5">
          <div className="pb-1.5">
            <TracyTip text="Antes de fijar metas, aclara tus valores: lo que de verdad te importa en la vida. Pregúntate: si pudiera vivir como quisiera, ¿cómo sería mi vida en 5 años? Piensa en tu trabajo, tu familia, tu salud, tu dinero y tu paz interior. Escribe cada pilar en presente y en positivo, una frase por renglón. Tus metas deberían apoyar al menos uno de ellos."/>
          </div>
          {draft.map((p, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-4 shrink-0 text-right text-sm text-amber-400/80 font-semibold tabular-nums">{i + 1}.</span>
              <input value={p} autoFocus={i === draft.length - 1 && p === ""} aria-label={`Pilar ${i + 1}`}
                onChange={e => setDraft(d => d!.map((x, j) => j === i ? e.target.value : x))}
                className="flex-1 min-w-0 bg-[var(--card)] border border-amber-400/30 rounded-lg px-2.5 py-1.5 text-sm text-zinc-100 outline-none focus:border-amber-400"/>
              <button type="button" onClick={() => setDraft(d => d!.filter((_, j) => j !== i))} aria-label={`Borrar pilar ${i + 1}`} title="Borrar"
                className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10"><Trash2 size={13}/></button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button type="button" onClick={() => setDraft(d => [...d!, ""])}
              className="flex items-center gap-1 text-xs font-medium text-amber-500 hover:text-amber-400 px-1 py-1">
              <Plus size={13}/> Pilar
            </button>
            <span className="flex-1"/>
            <button type="button" onClick={() => { setDraft(null); setErr("") }} className="px-3 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-zinc-200">Cancelar</button>
            <button type="submit" disabled={saving} className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#633806] text-xs font-semibold disabled:opacity-50">
              {saving ? "Guardando…" : "Guardar"}
            </button>
          </div>
          {err && <p className="text-xs text-red-400">{err}</p>}
        </form>
      ) : pillars.length === 0 ? (
        <button onClick={() => setDraft([""])} className="mt-2 text-sm text-zinc-400 hover:text-amber-400">
          Escribe los pilares de tu vida para tenerlos presentes.
        </button>
      ) : (
        <ol className="mt-2 space-y-1.5">
          {pillars.map((p, i) => (
            <li key={i} className="flex gap-2 text-sm leading-6 text-zinc-300">
              <span className="w-4 shrink-0 text-right text-amber-400/80 font-semibold tabular-nums">{i + 1}.</span>
              <span className="min-w-0">{p}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

// ── GoalCard ──────────────────────────────────────────────────────────────────

type SectionKey = "why" | "hitos" | "pasos"
const SECTION_DEFAULTS: Record<SectionKey, boolean> = { why: true, hitos: false, pasos: false }

/** Secciones abiertas/cerradas de una tarjeta, recordadas por meta en este navegador. */
function useSections(goalId: number) {
  const key = `fenix-goal-sections-${goalId}`
  const [open, setOpen] = useState<Record<SectionKey, boolean>>(() => {
    if (typeof window === "undefined") return SECTION_DEFAULTS
    try { return { ...SECTION_DEFAULTS, ...JSON.parse(localStorage.getItem(key) ?? "{}") } } catch { return SECTION_DEFAULTS }
  })
  const toggle = (k: SectionKey) => setOpen(prev => {
    const next = { ...prev, [k]: !prev[k] }
    try { localStorage.setItem(key, JSON.stringify(next)) } catch {}
    return next
  })
  return [open, toggle] as const
}

/** Botón-píldora de una sección plegable (mismo estilo para Por qué, Hitos y Pasos). */
function SectionPill({ open, onClick, icon, children }: { open: boolean; onClick: () => void; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-expanded={open}
      className={`group inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors
        ${open ? "border-amber-400/60 bg-amber-400/10 text-amber-500" : "border-[var(--card-line)] text-zinc-400 hover:text-amber-500 hover:border-amber-400/50"}`}>
      {icon}
      {children}
      <ChevronDown size={12} aria-hidden className={`transition-transform ${open ? "rotate-180" : ""}`}/>
    </button>
  )
}

function WhySection({ why, open, onToggle }: { why: string | null; open: boolean; onToggle: () => void }) {
  const reasons = (why ?? "").split("\n").map(l => l.replace(/^\s*[-•*·]\s*/, "").trim()).filter(Boolean)
  if (reasons.length === 0) return null
  return (
    <div className="space-y-1.5">
      <SectionPill open={open} onClick={onToggle}
        icon={<Flame size={13} aria-hidden fill={open ? "currentColor" : "none"}
          className={open ? "why-flame-on text-amber-500" : "text-zinc-500 group-hover:text-amber-500 transition-colors"}/>}>
        Por qué ({reasons.length})
      </SectionPill>
      {open && (
        <ul className="list-disc pl-5 space-y-0.5 text-sm leading-6 text-zinc-300 marker:text-amber-400">
          {reasons.map((r, i) => <li key={i} className="break-words">{r}</li>)}
        </ul>
      )}
    </div>
  )
}

const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` }

function HitosSection({ list, open, onToggle, onChange }: {
  list: Checkpoint[]; open: boolean; onToggle: () => void; onChange: (list: Checkpoint[]) => Promise<void>
}) {
  const [party, setParty] = useState<string | null>(null)
  const [err, setErr] = useState("")
  if (list.length === 0) return null
  const done = list.filter(c => c.done_at).length
  const today = todayISO()

  async function tick(c: Checkpoint) {
    const nowDone = !c.done_at
    if (nowDone) { setParty(c.id); setTimeout(() => setParty(p => p === c.id ? null : p), 1800) }
    try {
      setErr("")
      await onChange(list.map(x => x.id === c.id ? { ...x, done_at: nowDone ? new Date().toISOString() : null } : x))
    } catch { setErr("No se pudo guardar. Prueba de nuevo.") }
  }

  return (
    <div className="space-y-1.5">
      <SectionPill open={open} onClick={onToggle} icon={<span aria-hidden>🚩</span>}>
        Hitos ({done}/{list.length})
      </SectionPill>
      {open && (
        <ul className="space-y-1">
          {sortCheckpoints(list).map(c => {
            const late = !c.done_at && !!c.date && c.date < today
            return (
              <li key={c.id} className="relative flex items-center gap-2.5 py-0.5">
                <button onClick={() => tick(c)} aria-pressed={!!c.done_at}
                  aria-label={c.done_at ? `Desmarcar hito ${c.text}` : `Marcar hito ${c.text} como cumplido`}
                  className={`w-[18px] h-[18px] shrink-0 rounded-[5px] border-2 grid place-items-center transition-colors
                    ${c.done_at ? "border-transparent" : "border-zinc-500 hover:border-amber-400"}`}
                  style={c.done_at ? { background: "#1f7f6d" } : undefined}>
                  {c.done_at && <Check size={11} strokeWidth={3} className="text-white"/>}
                </button>
                <span className={`flex-1 min-w-0 break-words text-sm ${c.done_at ? "line-through text-zinc-500" : "text-zinc-100"}`}>{c.text}</span>
                {c.date && (
                  <span className={`shrink-0 text-xs tabular-nums ${late ? "text-amber-500 font-semibold" : "text-zinc-500"}`}
                    title={late ? "La fecha ya pasó: pon una nueva y sigue adelante" : undefined}>
                    {late && "⏰ "}{fmtDate(c.date)}
                  </span>
                )}
                {party === c.id && <Celebration/>}
              </li>
            )
          })}
        </ul>
      )}
      {err && <p className="text-xs text-red-400">{err}</p>}
    </div>
  )
}

/** Festejo breve al cumplir un hito: confeti y "¡Hito cumplido! 🎉". */
function Celebration() {
  const colors = ["#ef9f27", "#1f7f6d", "#e5484d", "#3b82f6", "#f5d04a"]
  return (
    <span aria-live="polite" className="pointer-events-none absolute left-0 top-1/2 z-20">
      {Array.from({ length: 14 }).map((_, i) => {
        const ang = (i / 14) * Math.PI * 2
        return <span key={i} className="hito-confetti absolute w-1.5 h-2.5 rounded-[1px]"
          style={{ background: colors[i % colors.length], ["--dx" as string]: `${Math.cos(ang) * (34 + (i % 3) * 10)}px`, ["--dy" as string]: `${Math.sin(ang) * (26 + (i % 4) * 8) - 10}px`, ["--rot" as string]: `${i * 47}deg` }}/>
      })}
      <span className="hito-badge absolute left-7 -top-3 whitespace-nowrap rounded-full bg-[#1f7f6d] px-2.5 py-0.5 text-xs font-semibold text-white shadow">¡Hito cumplido! 🎉</span>
    </span>
  )
}

function GoalCard({ goal, onEdit, onDelete, onAskComplete, onFocus, onImage, onCheckpoints }: {
  goal:          Goal
  onCheckpoints: (list: Checkpoint[]) => Promise<void>
  onEdit:        () => void
  onDelete:      () => void
  onAskComplete: () => void
  onFocus:       () => void
  onImage:       (url: string | null) => Promise<void>
}) {
  const { data: steps = [] } = useSteps(goal.id)
  const { data: plans = [] } = useSWR("plans", getPlans, { revalidateOnFocus: false })
  const plan = plans.find(p => p.goal_id === goal.id && p.status !== "done")
  const done   = steps.filter(m => m.done_at).length
  const pct    = steps.length ? Math.round(done / steps.length * 100) : 0
  const dl     = goal.deadline ? daysLeft(goal.deadline) : null
  const focus  = !!goal.is_focus
  const file   = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [imgErr, setImgErr] = useState("")
  // Con foto: en laptop, marco fijo a la izquierda y la meta a la derecha (los pasos con scroll).
  const side = !!goal.image_url
  const [sec, toggleSec] = useSections(goal.id)

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ""
    if (!f) return
    setBusy(true); setImgErr("")
    try { await onImage(await uploadGoalImage(f)) }
    catch { setImgErr("No se pudo subir la imagen.") }
    finally { setBusy(false) }
  }

  const iconBtn = "p-1.5 rounded-lg text-zinc-500 transition-colors"

  return (
    <article className={`gc goal-card overflow-hidden transition-all ${focus ? "!border-amber-400/70 ring-1 ring-amber-400/25" : ""}
      ${side ? "md:grid md:grid-cols-[320px_minmax(0,1fr)] md:h-[440px]" : ""}`}>
      {goal.image_url && (
        <div className="relative group h-[280px] md:h-full">
          <FrameImage src={goal.image_url}/>
          <button onClick={() => onImage(null)} aria-label="Quitar imagen" title="Quitar imagen"
            className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/50 text-white/90 hover:bg-black/70 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
            <X size={13}/>
          </button>
        </div>
      )}

      <div className={`p-4 min-w-0 ${side ? "md:h-full md:overflow-y-auto" : ""}`}>
      <div className="space-y-3">
        {/* Estrella · acciones */}
        <div className="flex items-center justify-between gap-2 -mt-1">
          {"is_focus" in goal ? (
            <button onClick={onFocus} aria-pressed={focus}
              aria-label={focus ? "Quitar como meta foco" : "Marcar como meta foco"}
              className={`flex items-center gap-1.5 -ml-1.5 px-1.5 py-1 rounded-lg text-xs font-semibold transition-colors
                ${focus ? "text-amber-400" : "text-zinc-500 hover:text-amber-400"}`}>
              <Star size={15} fill={focus ? "currentColor" : "none"}/>
              {focus ? "Meta foco" : <span className="font-normal">Marcar foco</span>}
            </button>
          ) : <span/>}
          <div className="flex items-center gap-0.5">
            <button onClick={() => file.current?.click()} disabled={busy} title={goal.image_url ? "Cambiar imagen" : "Agregar imagen"}
              aria-label={goal.image_url ? "Cambiar imagen" : "Agregar imagen"}
              className={`${iconBtn} hover:text-zinc-300 hover:bg-zinc-800 disabled:opacity-50`}>
              <ImageIcon size={14}/>
            </button>
            <input ref={file} type="file" accept="image/*" className="hidden" onChange={pick}/>
            <button onClick={onAskComplete} title="Marcar como cumplida" aria-label="Marcar como cumplida"
              className={`${iconBtn} hover:text-[#1f7f6d] hover:bg-[#1f7f6d]/10`}>
              <Trophy size={14}/>
            </button>
            <button onClick={onEdit} title="Editar" aria-label="Editar meta"
              className={`${iconBtn} hover:text-zinc-300 hover:bg-zinc-800`}>
              <Pencil size={14}/>
            </button>
            <button onClick={onDelete} title="Borrar" aria-label="Borrar meta"
              className={`${iconBtn} hover:text-red-400 hover:bg-red-500/10`}>
              <Trash2 size={14}/>
            </button>
          </div>
        </div>
        {busy && <p className="text-[11px] text-zinc-500 -mt-2">Subiendo imagen…</p>}
        {imgErr && <p className="text-[11px] text-red-400 -mt-2">{imgErr}</p>}

        {/* Título */}
        <h3 className="text-base font-semibold text-zinc-50 leading-snug break-words">{goal.title}</h3>

        {/* Fecha */}
        {goal.deadline ? (
          <p className={`flex items-center gap-1.5 text-xs ${dl?.color}`}>
            <CalendarDays size={12}/> {fmtDate(goal.deadline)} · {dl?.label}
          </p>
        ) : (
          <button onClick={onEdit} className="flex items-center gap-1.5 text-xs text-zinc-500 italic hover:text-amber-400 transition-colors">
            <CalendarDays size={12}/> Sin fecha, es un deseo. ¿Para cuándo?
          </button>
        )}

        {/* Por qué (abierto por defecto) */}
        <WhySection why={goal.why ?? goal.commitment ?? null} open={sec.why} onToggle={() => toggleSec("why")}/>

        {/* Hitos (plegado por defecto; solo si la meta tiene) */}
        <HitosSection list={goal.checkpoints ?? []} open={sec.hitos} onToggle={() => toggleSec("hitos")} onChange={onCheckpoints}/>

        {/* Pasos (plegado por defecto; la barra de avance siempre se ve) */}
        <div className="space-y-1.5 border-t border-zinc-700/60 pt-3">
          <div className="flex items-center justify-between gap-2">
            <SectionPill open={sec.pasos} onClick={() => toggleSec("pasos")} icon={<ListChecks size={13} aria-hidden/>}>
              Pasos
            </SectionPill>
            <span className="flex-1"/>
            {plan && <Link href={`/planes/${plan.id}`} className="rounded-full border border-amber-400/60 px-2.5 py-0.5 text-xs font-semibold text-amber-200 hover:bg-amber-400/10">Ver plan</Link>}
            <span className="text-xs font-semibold tabular-nums text-zinc-300">{done} de {steps.length} pasos</span>
          </div>
          <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
            <div className="h-full rounded-full transition-all duration-500"
              style={{ width: `${pct}%`, backgroundColor: pct === 100 ? "#1f7f6d" : "#ef9f27" }}/>
          </div>
        </div>
      </div>

        {sec.pasos && (
          <div className="pt-3">
            <GoalSteps goalId={goal.id} goalTitle={goal.title} onAllDone={onAskComplete} hideTitle/>
          </div>
        )}
      </div>
    </article>
  )
}

// ── AchievementsTab ───────────────────────────────────────────────────────────

function AchievementsTab({ onReopened }: { onReopened: () => void }) {
  const [goals, setGoals] = useState<Goal[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    getCompletedGoals().then(g => { setGoals(g); setLoading(false) }).catch(() => setLoading(false))
  }, [])

  if (loading) return <div className="h-20 bg-zinc-900 rounded-2xl animate-pulse"/>

  if (goals.length === 0) return (
    <div className="text-center py-16 space-y-2">
      <Trophy size={36} className="text-zinc-700 mx-auto"/>
      <p className="text-zinc-500 text-sm">Todavía no cumpliste ninguna meta. ¡La primera está cerca!</p>
    </div>
  )

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {goals.map(g => (
        <div key={g.id} className="gc goal-card overflow-hidden">
          {g.image_url && (
            <div className="h-[200px]"><FrameImage src={g.image_url}/></div>
          )}
          <div className="p-4 flex items-start gap-3">
            {!g.image_url && (
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 flex items-center justify-center shrink-0">
                <Trophy size={18} className="text-amber-400"/>
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-zinc-100 break-words">{g.title}</p>
              {g.completed_at && (
                <p className="text-xs mt-1 flex items-center gap-1" style={{ color: "#1f7f6d" }}>
                  <Check size={12} strokeWidth={3}/> Cumplida el {fmtDate(g.completed_at)}
                </p>
              )}
            </div>
            <button
              onClick={() => {
                import("@/lib/api").then(({ reopenGoal }) => reopenGoal(g.id).then(() => {
                  setGoals(prev => prev.filter(x => x.id !== g.id))
                  onReopened()
                }))
              }}
              className="text-[11px] text-zinc-500 hover:text-amber-400 transition-colors px-2 py-1 rounded-lg hover:bg-amber-500/10 shrink-0">
              Reabrir
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}

// ── GoalModal (3 campos + hitos opcionales) ───────────────────────────────────

const newCp = (): Checkpoint => ({ id: Math.random().toString(36).slice(2, 10), text: "", date: null, done_at: null })

function GoalModal({ initial, preset, onSave, onClose }: {
  initial?: Goal
  preset?:  string
  onSave:   (data: { title: string; deadline: string | null; why: string | null }, checkpoints: Checkpoint[] | null) => Promise<void>
  onClose:  () => void
}) {
  const startCps = sortCheckpoints(initial?.checkpoints ?? [])
  const [useCps,   setUseCps]   = useState(startCps.length > 0)
  const [cps,      setCps]      = useState<Checkpoint[]>(startCps)
  const { data: cpColumn } = useSWR("goals-checkpoints-column", hasCheckpointsColumn, { revalidateOnFocus: false })
  const [title,    setTitle]    = useState(initial?.title ?? preset ?? "")
  const [deadline, setDeadline] = useState(initial?.deadline ?? "")
  const [why,      setWhy]      = useState(initial?.why ?? initial?.commitment ?? "")
  const [saving,   setSaving]   = useState(false)
  const [err,      setErr]      = useState("")

  async function handleSave() {
    if (!title.trim() || saving) return
    setSaving(true); setErr("")
    try {
      const clean = useCps ? sortCheckpoints(cps.filter(c => c.text.trim()).map(c => ({ ...c, text: c.text.trim() }))) : []
      const changed = JSON.stringify(clean) !== JSON.stringify(startCps)
      await onSave({ title: title.trim(), deadline: deadline || null, why: why.trim() || null }, changed ? clean : null)
      onClose()
    } catch (e) {
      setErr(e instanceof Error && e.message === "FALTA_SQL_HITOS"
        ? "La meta se guardó, pero los hitos no: primero ejecuta el SQL de hitos en Supabase."
        : "No se pudo guardar. Prueba de nuevo.")
    }
    finally { setSaving(false) }
  }

  function toggleCps(on: boolean) {
    if (on) { setUseCps(true); if (cps.length === 0) setCps([newCp()]); return }
    const filled = cps.filter(c => c.text.trim()).length
    if (filled > 0 && !window.confirm(`Vas a borrar ${filled === 1 ? "el hito cargado" : `los ${filled} hitos cargados`}. ¿Seguro?`)) return
    setUseCps(false); setCps([])
  }
  const editCp = (id: string, p: Partial<Checkpoint>) => setCps(list => {
    const next = list.map(c => c.id === id ? { ...c, ...p } : c)
    return "date" in p ? sortCheckpoints(next) : next
  })

  const field = "w-full bg-zinc-800 rounded-xl px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-amber-400/50"

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm px-4 pb-4"
      role="dialog" aria-modal="true" aria-labelledby="goal-modal-title">
      <div className="w-full max-w-lg bg-zinc-900 border border-slate-700/40 rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-700/40">
          <h2 id="goal-modal-title" className="font-semibold text-zinc-100">{initial ? "Editar meta" : "Nueva meta"}</h2>
          <button onClick={onClose} aria-label="Cerrar" className="p-1 text-zinc-500 hover:text-zinc-300"><X size={18}/></button>
        </div>

        <div className="p-5 space-y-5 max-h-[70vh] overflow-y-auto">
          <div className="space-y-1.5">
            <label htmlFor="goal-title" className="text-sm font-medium text-zinc-200">Mi meta</label>
            <textarea id="goal-title" value={title} onChange={e => setTitle(e.target.value)} autoFocus rows={2}
              placeholder="Yo…" className={`${field} resize-none`}/>
            <p className="text-xs text-zinc-500 leading-snug">
              En primera persona, en presente, en positivo y medible. Ej.: Corro 10 km en menos de una hora.
            </p>
            <TracyTip text="Decide exactamente qué quieres. Escríbela como si ya fuera realidad: empieza con 'Yo', en presente y en positivo. Debe ser concreta y medible, para que sepas sin dudas cuándo la cumpliste. Mal: 'Quiero aprender inglés'. Bien: 'Hablo inglés con fluidez y apruebo el examen B2'."/>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-zinc-200 flex items-center gap-1.5">
              <CalendarDays size={13}/> ¿Para cuándo?
            </label>
            <DateInput value={deadline || null} onChange={v => setDeadline(v ?? "")} placeholder="Elige una fecha"/>
            <p className="text-xs text-zinc-500">Una meta sin fecha es un deseo</p>
            <TracyTip text="Una meta sin fecha es solo un deseo. Si no sabes la fecha exacta, pon tu mejor estimación. Si no llegas a tiempo, pon una nueva fecha, pero nunca la dejes sin fecha."/>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="goal-why" className="text-sm font-medium text-zinc-200">
              ¿Por qué la quieres? <span className="font-normal text-zinc-500">(opcional)</span>
            </label>
            <textarea id="goal-why" value={why} onChange={e => setWhy(e.target.value)} rows={2}
              placeholder="Lo que me mueve a lograrla" className={`${field} resize-none`}/>
            <TracyTip text="Cuantas más razones tengas, más fuerza tendrás en los días difíciles. Pregúntate: ¿qué cambia en mi vida?, ¿a quién beneficia?, ¿cómo me voy a sentir ese día? Escribe una razón por línea."/>
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-2 text-sm font-medium text-zinc-200 cursor-pointer select-none">
              <input type="checkbox" checked={useCps} onChange={e => toggleCps(e.target.checked)}
                className="w-4 h-4 accent-[#ef9f27] cursor-pointer"/>
              Usar hitos (marcas en el camino)
            </label>
            <p className="text-xs text-zinc-500">Puntos de control con fecha que te dicen si vas a tiempo.</p>
            <TracyTip text="Si tu meta es grande, divídela en metas más pequeñas con su propia fecha. Cada hito debe ser medible: un número o un hecho que puedas comprobar. Si no llegas a tiempo, pon una nueva fecha y sigue adelante: no hay metas irreales, solo plazos irreales. Y celebra cada hito que alcances."/>
            {useCps && cpColumn === false && (
              <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400 leading-snug">
                Falta un paso para que los hitos se guarden: en Supabase (proyecto ngqr…) abre SQL Editor, pega el archivo
                20261213300000_metas_hitos.sql y toca Run. Después recarga esta página.
              </p>
            )}
            {useCps && (
              <div className="space-y-1.5 pt-1">
                {cps.map((c, i) => (
                  <div key={c.id} className="flex items-center gap-1.5">
                    <span aria-hidden className="text-sm">🚩</span>
                    <input value={c.text} onChange={e => editCp(c.id, { text: e.target.value })} aria-label={`Hito ${i + 1}`}
                      placeholder="Ej.: Mitad del camino cumplida" className={`${field} !py-2 flex-1 min-w-0`}/>
                    <input type="date" value={c.date ?? ""} onChange={e => editCp(c.id, { date: e.target.value || null })}
                      aria-label={`Fecha del hito ${i + 1}`}
                      className={`${field} !py-2 !w-[9.5rem] shrink-0`}/>
                    <button type="button" onClick={() => setCps(list => list.filter(x => x.id !== c.id))} aria-label={`Borrar hito ${i + 1}`}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10 shrink-0"><Trash2 size={14}/></button>
                  </div>
                ))}
                <button type="button" onClick={() => setCps(list => [...list, newCp()])}
                  className="flex items-center gap-1 text-xs font-medium text-amber-500 hover:text-amber-400 px-1 py-1">
                  <Plus size={13}/> Hito
                </button>
              </div>
            )}
          </div>
          {err && <p className="text-xs text-red-400">{err}</p>}
        </div>

        <div className="px-5 py-4 border-t border-slate-700/40">
          <button onClick={handleSave} disabled={!title.trim() || saving}
            className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-sm font-semibold text-[#241C15] transition-colors">
            {saving ? "Guardando…" : initial ? "Guardar cambios" : "Crear meta"}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── CompleteModal ─────────────────────────────────────────────────────────────

function CompleteModal({ goal, onYes, onClose }: { goal: Goal; onYes: () => Promise<void>; onClose: () => void }) {
  const [saving, setSaving] = useState(false)
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm px-4 pb-4"
      role="dialog" aria-modal="true" aria-labelledby="complete-title">
      <div className="w-full max-w-sm bg-zinc-900 border border-slate-700/40 rounded-2xl p-6 text-center space-y-4">
        <h2 id="complete-title" className="text-lg font-bold text-zinc-50">¿Cumpliste tu meta? 🎉</h2>
        <p className="text-sm text-zinc-400 break-words">{goal.title}</p>
        <div className="flex flex-col gap-2 pt-1">
          <button disabled={saving} onClick={async () => { setSaving(true); try { await onYes() } finally { setSaving(false) } }}
            className="w-full py-2.5 rounded-xl text-sm font-semibold text-white disabled:opacity-50" style={{ background: "#1f7f6d" }}>
            {saving ? "Guardando…" : "¡Sí, la cumplí!"}
          </button>
          <button onClick={onClose} className="w-full py-2.5 rounded-xl text-sm text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800">
            Todavía no
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function GoalsPage() {
  const { data: goals = [], isLoading: loading, mutate } = useGoals()
  const [tab,        setTab]        = useState<TabMode>("active")
  const [showModal,  setShowModal]  = useState(false)
  const [preset,     setPreset]     = useState<string>()
  const [editing,    setEditing]    = useState<Goal | undefined>(undefined)
  const [completing, setCompleting] = useState<Goal | null>(null)

  async function handleSave(data: { title: string; deadline: string | null; why: string | null }, checkpoints: Checkpoint[] | null) {
    const id = editing ? (await updateGoal(editing.id, data), editing.id) : (await createGoal(data)).id
    try {
      if (checkpoints) {
        await setGoalCheckpoints(id, checkpoints)
        // Mostrar los hitos ya en la tarjeta, sin esperar a que se vuelvan a leer las metas.
        await mutate(prev => prev?.map(g => g.id === id ? { ...g, ...data, checkpoints } : g), false)
      }
    } finally { await mutate() }
  }

  async function handleCheckpoints(goal: Goal, list: Checkpoint[]) {
    mutate(goals.map(g => g.id === goal.id ? { ...g, checkpoints: list } : g), false)
    try { await setGoalCheckpoints(goal.id, list) } finally { await mutate() }
  }

  async function handleDelete(goal: Goal) {
    if (!window.confirm(`¿Borrar la meta "${goal.title}" y todos sus pasos?`)) return
    await deleteGoal(goal.id)
    await mutate()
  }

  async function handleFocus(goal: Goal) {
    const turnOn = !goal.is_focus
    mutate(goals.map(g => ({ ...g, is_focus: turnOn ? g.id === goal.id : false })), false)
    try { await setFocusGoal(turnOn ? goal.id : null) } finally { await mutate() }
  }

  async function handleImage(goal: Goal, url: string | null) {
    mutate(goals.map(g => g.id === goal.id ? { ...g, image_url: url } : g), false)
    try { await updateGoal(goal.id, { image_url: url }) } finally { await mutate() }
  }

  // La meta foco primero; después por fecha límite (más cercana primero) y al final las sin fecha.
  const sortedGoals = [...goals].sort((a, b) =>
    Number(!!b.is_focus) - Number(!!a.is_focus)
    || (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999")
    || a.created_at.localeCompare(b.created_at))

  const newGoal = () => { setEditing(undefined); setPreset(undefined); setShowModal(true) }

  return (
    <div className="min-h-screen bg-zinc-950 pb-10">

      {/* Header */}
      <div className="px-4 pt-4 pb-4 md:px-8 md:py-5 bg-[var(--sticky-bg)] border-b border-zinc-700/60 sticky top-[var(--nav-h)] z-10">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg md:text-[28px] font-bold tracking-tight text-zinc-100 leading-tight">Metas</h1>
            <p className="text-xs text-zinc-500">Escríbela, ponle fecha y divídela en pasos</p>
          </div>
          <button onClick={newGoal}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-400/10 border border-amber-400/30 text-amber-400 text-xs font-medium hover:bg-amber-400/20 transition-colors">
            <Plus size={14}/> Nueva
          </button>
        </div>

        <div className="flex gap-1 mt-3">
          {(["active", "achievements"] as const).map(t => (
            <button key={t} onClick={() => setTab(t)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors
                ${tab === t ? "bg-zinc-700 text-zinc-100" : "text-zinc-500 hover:text-zinc-300"}`}>
              {t === "active" ? "Activas" : "Logros"}
            </button>
          ))}
        </div>
      </div>

      <div className="p-4 md:px-8 md:py-6 space-y-4 max-w-6xl">
        {tab === "active" && <PurposeStrip/>}
        {tab === "achievements" ? (
          <AchievementsTab onReopened={() => { mutate(); setTab("active") }}/>
        ) : loading ? (
          <div className="space-y-3">
            {[1, 2].map(i => <div key={i} className="h-40 bg-zinc-900 rounded-2xl animate-pulse"/>)}
          </div>
        ) : goals.length === 0 ? (
          <EmptyState title="Sin metas todavía"
            text="Escribe lo que quieres lograr, ponle fecha y divídelo en pasos."
            action="Escribir mi primera meta" onAction={newGoal}
            suggestions={["Estoy en mi peso ideal", "Hablo un nuevo idioma", "Tengo mi fondo de emergencia", "Termino mis estudios"]}
            onSuggest={t => { setEditing(undefined); setPreset(t); setShowModal(true) }}/>
        ) : (
          sortedGoals.map(goal => (
            <GoalCard key={goal.id} goal={goal}
              onEdit={() => { setEditing(goal); setShowModal(true) }}
              onDelete={() => handleDelete(goal)}
              onAskComplete={() => setCompleting(goal)}
              onFocus={() => handleFocus(goal)}
              onImage={url => handleImage(goal, url)}
              onCheckpoints={list => handleCheckpoints(goal, list)}
            />
          ))
        )}
      </div>

      {showModal && (
        <GoalModal initial={editing} preset={preset} onSave={handleSave}
          onClose={() => { setShowModal(false); setEditing(undefined) }}/>
      )}
      {completing && (
        <CompleteModal goal={completing}
          onYes={async () => { await completeGoal(completing.id); setCompleting(null); await mutate() }}
          onClose={() => setCompleting(null)}/>
      )}
    </div>
  )
}
