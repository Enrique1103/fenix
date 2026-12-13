"use client"

import { useState, useEffect } from "react"
import useSWR from "swr"
import GoalMilestones from "@/components/goal-milestones"
import { useGoals, useHabits } from "@/lib/swr-hooks"
import {
  Plus, Pencil, Trash2, X, Check, CalendarDays,
  Flame, Target, Trophy, ImageIcon, LayoutGrid,
  GitBranch, Flag, Star, Heart, Compass,
} from "lucide-react"
import { getCompletedMilestones, getMilestones, type Milestone } from "@/lib/milestones"
import {
  createGoal, updateGoal, deleteGoal,
  attachHabit, detachHabit, setFocusGoal,
  completeGoal, getCompletedGoals,
} from "@/lib/api"
import { getPillars } from "@/lib/prefs"
import { Goal, Habit } from "@/lib/types"
import { supabase } from "@/lib/supabase"
import { semanticColor } from "@/lib/color"
import dynamic from "next/dynamic"
import { DateInput } from "@/components/date-input"
const GoalGraph = dynamic(() => import("@/components/goal-graph").then(m => ({ default: m.GoalGraph })), {
  ssr: false,
  loading: () => <div className="h-[520px] bg-zinc-900 rounded-2xl animate-pulse"/>,
})

type ViewMode = "cards" | "graph"
type TabMode  = "active" | "achievements"

function fmtDate(iso: string) {
  const [y, m, d] = iso.split("-")
  return `${d}/${m}/${y}`
}

function daysLeft(deadline: string) {
  const diff = Math.ceil((new Date(deadline).getTime() - Date.now()) / 86400000)
  if (diff < 0) return { label: `${Math.abs(diff)}d vencida`, color: "text-red-400" }
  if (diff === 0) return { label: "Hoy",                       color: "text-amber-400" }
  return           { label: `${diff}d restantes`,              color: "text-zinc-400"  }
}

// ── StepsProgress ─────────────────────────────────────────────────────────────

/** Avance de la meta = pasos cumplidos sobre el total (comparte caché con GoalMilestones). */
function useSteps(goalId: number) {
  return useSWR<Milestone[]>(["milestones", goalId], () => getMilestones(goalId), { revalidateOnFocus: false }).data ?? []
}

function StepsProgress({ steps }: { steps: Milestone[] }) {
  if (steps.length === 0) return null
  const done  = steps.filter(m => m.done_at).length
  const pct   = Math.round(done / steps.length * 100)
  const color = semanticColor(pct)
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <span className="text-[10px] text-zinc-500">Avance</span>
        <span className="text-xs font-semibold tabular-nums" style={{ color }}>{done} de {steps.length} pasos</span>
      </div>
      <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
        <div className="h-full rounded-full transition-all duration-700"
          style={{ width: `${pct}%`, backgroundColor: color }}/>
      </div>
    </div>
  )
}

// ── GoalBody ──────────────────────────────────────────────────────────────────

interface GoalDisplayProps {
  goal:       Goal
  habits:     Habit[]
  onEdit:     () => void
  onDelete:   () => void
  onComplete: () => void
  onFocus:    () => void
}

function GoalBody({ goal, habits, onEdit, onDelete, onComplete, onFocus }: GoalDisplayProps) {
  const linked = habits.filter(h => goal.habit_ids.includes(h.id))
  const dl     = goal.deadline ? daysLeft(goal.deadline) : null
  const steps  = useSteps(goal.id)
  const focus  = !!goal.is_focus
  // Sin la migración todavía no existe "why": se muestra el compromiso viejo.
  const why    = "why" in goal ? goal.why : goal.commitment

  return (
    <div className="space-y-2.5 min-w-0 flex-1">
      {/* Title + actions */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <Target size={15} className="text-amber-400 shrink-0 mt-0.5"/>
          <div className="min-w-0">
            {focus && <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">Meta foco</p>}
            <h3 className="font-semibold text-zinc-100 text-sm leading-snug break-words">{goal.title}</h3>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {"is_focus" in goal && (
            <button onClick={onFocus} title={focus ? "Quitar como meta foco" : "Marcar como meta foco"}
              aria-pressed={focus} aria-label={focus ? "Quitar como meta foco" : "Marcar como meta foco"}
              className={`p-1.5 rounded-lg transition-colors ${focus ? "text-amber-400 hover:bg-amber-500/10" : "text-zinc-500 hover:text-amber-400 hover:bg-amber-500/10"}`}>
              <Star size={13} fill={focus ? "currentColor" : "none"}/>
            </button>
          )}
          <button onClick={onComplete} title="Marcar como logro"
            className="p-1.5 rounded-lg text-zinc-500 hover:text-green-400 hover:bg-green-500/10 transition-colors">
            <Check size={13}/>
          </button>
          <button onClick={onEdit} title="Editar"
            className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800 transition-colors">
            <Pencil size={13}/>
          </button>
          <button onClick={onDelete} title="Borrar"
            className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10 transition-colors">
            <Trash2 size={13}/>
          </button>
        </div>
      </div>

      {goal.deadline ? (
        <div className="flex items-center gap-1.5">
          <CalendarDays size={11} className={dl?.color}/>
          <span className={`text-xs ${dl?.color}`}>
            {fmtDate(goal.deadline)} · {dl?.label}
          </span>
        </div>
      ) : (
        <button onClick={onEdit}
          className="flex items-center gap-1.5 text-xs text-zinc-500 italic hover:text-amber-400 transition-colors">
          <CalendarDays size={11}/> Sin fecha, es un deseo. ¿Para cuándo?
        </button>
      )}

      {goal.description && (
        <p className="text-xs text-zinc-400 leading-snug break-words">{goal.description}</p>
      )}

      <StepsProgress steps={steps}/>

      {why && (
        <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl px-3 py-2">
          <p className="text-[10px] text-amber-400 font-medium flex items-center gap-1"><Heart size={10}/> ¿Por qué la quiero?</p>
          <p className="text-xs text-zinc-300 mt-0.5 break-words">{why}</p>
        </div>
      )}

      {linked.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {linked.map(h => (
            <span key={h.id} className="flex items-center gap-1 px-2 py-1 bg-zinc-800 rounded-lg text-xs text-zinc-400">
              <Flame size={10} className="text-amber-400"/>
              {h.name}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

// ── GoalCardItem ──────────────────────────────────────────────────────────────

function GoalCardItem(props: GoalDisplayProps) {
  const { goal } = props
  const isOverdue = goal.deadline ? daysLeft(goal.deadline).color === "text-red-400" : false
  const border = goal.is_focus ? "!border-amber-400/60 ring-1 ring-amber-400/20" : isOverdue ? "!border-red-500/30" : ""
  return (
    <div className={`gc rounded-2xl overflow-hidden transition-all ${border}`}>
      {goal.image_url ? (
        <div className="flex items-stretch">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={goal.image_url} alt={goal.title} className="w-32 object-cover shrink-0"/>
          <div className="flex-1 p-4 min-w-0">
            <GoalBody {...props}/>
          </div>
        </div>
      ) : (
        <div className="p-4">
          <GoalBody {...props}/>
        </div>
      )}
      <div className="px-4 pb-4">
        <GoalMilestones goalId={goal.id}/>
      </div>
    </div>
  )
}

// ── PurposeStrip ──────────────────────────────────────────────────────────────

/** "Mi propósito": los 5 pilares, solo como recordatorio (se editan en Ajustes). */
function PurposeStrip() {
  const { data: pillars = [] } = useSWR("pillars", getPillars, { revalidateOnFocus: false })
  if (pillars.length === 0) return null
  return (
    <div className="rounded-2xl border border-amber-400/25 bg-amber-400/[0.06] px-4 py-3">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
        <Compass size={11}/> Mi propósito
      </p>
      <ol className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
        {pillars.map((p, i) => (
          <li key={i} className="text-xs text-zinc-300">
            <span className="text-amber-400/80 font-semibold tabular-nums mr-1">{i + 1}.</span>{p}
          </li>
        ))}
      </ol>
    </div>
  )
}

// ── ViewToggle ────────────────────────────────────────────────────────────────

function ViewToggle({ view, onChange }: { view: ViewMode; onChange: (v: ViewMode) => void }) {
  return (
    <div className="flex items-center gap-1 bg-zinc-800/60 p-1 rounded-xl">
      <button onClick={() => onChange("cards")}
        className={`p-1.5 rounded-lg transition-colors ${view === "cards" ? "bg-zinc-700 text-zinc-100" : "text-zinc-500 hover:text-zinc-300"}`}
        title="Tarjetas">
        <LayoutGrid size={14}/>
      </button>
      <button onClick={() => onChange("graph")}
        className={`p-1.5 rounded-lg transition-colors ${view === "graph" ? "bg-zinc-700 text-zinc-100" : "text-zinc-500 hover:text-zinc-300"}`}
        title="Organigrama">
        <GitBranch size={14}/>
      </button>
    </div>
  )
}

// ── AchievementsTab ───────────────────────────────────────────────────────────

function AchievementsTab({ onReopened }: { onReopened: () => void }) {
  const [goals, setGoals] = useState<Goal[]>([])
  const [hitos, setHitos] = useState<{ id: number; title: string; done_at: string; goal: string }[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([getCompletedGoals(), getCompletedMilestones().catch(() => [])])
      .then(([g, m]) => { setGoals(g); setHitos(m); setLoading(false) }).catch(() => setLoading(false))
  }, [])

  if (loading) return <div className="h-20 bg-zinc-900 rounded-2xl animate-pulse"/>

  if (goals.length === 0 && hitos.length === 0) return (
    <div className="text-center py-16 space-y-2">
      <Trophy size={36} className="text-zinc-700 mx-auto"/>
      <p className="text-zinc-500 text-sm">Todavía no completaste ninguna meta ni paso.</p>
    </div>
  )

  return (
    <div className="space-y-3">
      {goals.length > 0 && <p className="text-xs font-semibold text-zinc-400 px-1">Metas cumplidas</p>}
      {goals.map(g => (
        <div key={g.id} className="gc p-4 flex items-start gap-3">
          {g.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={g.image_url} alt={g.title} className="w-12 h-12 rounded-xl object-cover shrink-0"/>
          ) : (
            <div className="w-12 h-12 rounded-xl bg-amber-500/10 flex items-center justify-center shrink-0">
              <Trophy size={18} className="text-amber-400"/>
            </div>
          )}
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-zinc-200">{g.title}</p>
            {g.completed_at && (
              <p className="text-xs text-zinc-500 mt-0.5">
                Completada el {fmtDate(g.completed_at.slice(0, 10))}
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
            className="text-[10px] text-zinc-600 hover:text-amber-400 transition-colors px-2 py-1 rounded-lg hover:bg-amber-500/10">
            Reabrir
          </button>
        </div>
      ))}
      {hitos.length > 0 && (
        <>
          <p className="text-xs font-semibold text-zinc-400 px-1 pt-2">Pasos cumplidos</p>
          {hitos.map(h => (
            <div key={h.id} className="gc p-3.5 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-green-500/15 text-green-500 grid place-items-center shrink-0"><Flag size={16}/></div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-zinc-200 truncate">{h.title}</p>
                <p className="text-xs text-zinc-500 truncate">{h.goal ? `${h.goal} · ` : ""}{fmtDate(h.done_at.slice(0, 10))}</p>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  )
}

// ── GoalModal ─────────────────────────────────────────────────────────────────

function GoalModal({ initial, habits, onSave, onClose }: {
  initial?: Goal
  habits:   Habit[]
  onSave:   (data: Parameters<typeof createGoal>[0], habitIds: string[]) => Promise<void>
  onClose:  () => void
}) {
  const [title,       setTitle]       = useState(initial?.title       ?? "")
  const [description, setDesc]        = useState(initial?.description ?? "")
  const [why,         setWhy]         = useState(initial?.why ?? initial?.commitment ?? "")
  const [deadline,    setDeadline]    = useState(initial?.deadline    ?? "")
  const [imageUrl,    setImageUrl]    = useState<string | null>(initial?.image_url ?? null)
  const [uploading,   setUploading]   = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [selected,    setSelected]    = useState<string[]>(initial?.habit_ids ?? [])
  const [saving,      setSaving]      = useState(false)

  function toggleHabit(id: string) {
    setSelected(prev => prev.includes(id) ? prev.filter(h => h !== id) : [...prev, id])
  }

  async function handleImageChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    setUploadError(null)
    try {
      const ext  = file.name.split(".").pop()
      const { data: { user } } = await supabase.auth.getUser()
      const path = `${user!.id}/${crypto.randomUUID()}.${ext}`
      const { error } = await supabase.storage.from("goal-images").upload(path, file, { upsert: true })
      if (error) throw error
      const { data } = supabase.storage.from("goal-images").getPublicUrl(path)
      setImageUrl(data.publicUrl)
    } catch (err: unknown) {
      setUploadError(err instanceof Error ? err.message : "Error al subir imagen")
    } finally {
      setUploading(false)
    }
  }

  async function handleSave() {
    if (!title.trim() || saving) return
    setSaving(true)
    try {
      await onSave({
        title:       title.trim(),
        description: description.trim() || null,
        why:         why.trim()         || null,
        deadline:    deadline           || null,
        image_url:   imageUrl,
      }, selected)
      onClose()
    } finally { setSaving(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm px-4 pb-4">
      <div className="w-full max-w-lg bg-zinc-900 border border-slate-700/40 rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-700/40">
          <h2 className="font-semibold text-zinc-100">{initial ? "Editar meta" : "Nueva meta"}</h2>
          <button onClick={onClose} className="p-1 text-zinc-500 hover:text-zinc-300"><X size={18}/></button>
        </div>

        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
          <div className="space-y-1">
            <label htmlFor="goal-title" className="text-xs text-zinc-400">Escribí tu meta *</label>
            <textarea id="goal-title" value={title} onChange={e => setTitle(e.target.value)} autoFocus
              placeholder="Yo…" rows={2}
              className="w-full bg-zinc-800 rounded-xl px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-amber-400/50 resize-none"/>
            <p className="text-[11px] text-zinc-500 leading-snug">
              Empezá con Yo, en presente y en positivo, con fecha. Ej.: Peso 77 kg antes del 30 de junio de 2027.
            </p>
          </div>

          <div className="space-y-1">
            <label className="text-xs text-zinc-400 flex items-center gap-1">
              <CalendarDays size={11}/> Fecha límite
            </label>
            <DateInput value={deadline || null} onChange={v => setDeadline(v ?? "")} placeholder="Sin fecha límite"/>
          </div>

          {/* Image */}
          <div className="space-y-1">
            <label className="text-xs text-zinc-400 flex items-center gap-1">
              <ImageIcon size={11}/> Imagen (opcional)
            </label>
            <label className={`flex items-center gap-3 cursor-pointer w-full rounded-xl border border-dashed transition-colors
              ${uploading ? "border-zinc-600 opacity-60" : "border-zinc-700 hover:border-green-500/50"}`}>
              {imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={imageUrl} alt="meta" className="w-16 h-16 object-cover rounded-xl shrink-0"/>
              ) : (
                <div className="w-16 h-16 bg-zinc-800 rounded-xl flex items-center justify-center shrink-0">
                  <ImageIcon size={20} className="text-zinc-600"/>
                </div>
              )}
              <div className="flex-1 py-3 pr-3">
                <p className="text-xs text-zinc-400">
                  {uploading ? "Subiendo…" : imageUrl ? "Cambiar imagen" : "Seleccionar imagen"}
                </p>
              </div>
              <input type="file" accept="image/*" className="hidden"
                onChange={handleImageChange} disabled={uploading}/>
            </label>
            {imageUrl && (
              <button onClick={() => setImageUrl(null)}
                className="text-[10px] text-zinc-600 hover:text-red-400 transition-colors">
                Eliminar imagen
              </button>
            )}
            {uploadError && <p className="text-[10px] text-red-400 mt-1">{uploadError}</p>}
          </div>


          <div className="space-y-1">
            <label className="text-xs text-zinc-400">Descripción</label>
            <textarea value={description} onChange={e => setDesc(e.target.value)}
              placeholder="¿Qué quieres lograr exactamente?" rows={2}
              className="w-full bg-zinc-800 rounded-xl px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-amber-400/50 resize-none"/>
          </div>

          <div className="space-y-1">
            <label className="text-xs text-zinc-400">¿Por qué la quiero? (opcional)</label>
            <input value={why} onChange={e => setWhy(e.target.value)}
              placeholder="Lo que me mueve a lograrla"
              className="w-full bg-zinc-800 rounded-xl px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-amber-400/50"/>
          </div>


          {habits.length > 0 && (
            <div className="space-y-2">
              <label className="text-xs text-zinc-400">Hábitos vinculados</label>
              <div className="flex flex-wrap gap-2">
                {habits.map(h => {
                  const active = selected.includes(h.id)
                  return (
                    <button key={h.id} onClick={() => toggleHabit(h.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all border
                        ${active
                          ? "bg-green-500/20 border-green-500/50 text-green-300"
                          : "bg-zinc-800 border-zinc-700 text-zinc-400 hover:border-zinc-500"}`}>
                      {active && <Check size={10} className="inline mr-1"/>}
                      {h.name}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-slate-700/40">
          <button onClick={handleSave} disabled={!title.trim() || saving}
            className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#241C15] disabled:opacity-40 text-sm font-semibold text-black transition-colors">
            {saving ? "Guardando…" : initial ? "Guardar cambios" : "Crear meta"}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function GoalsPage() {
  const { data: goals = [], isLoading: loading, mutate } = useGoals()
  const { data: habits = [] } = useHabits()
  const [view,      setView]      = useState<ViewMode>("cards")
  const [tab,       setTab]       = useState<TabMode>("active")
  const [showModal, setShowModal] = useState(false)
  const [editing,   setEditing]   = useState<Goal | undefined>(undefined)

  async function handleSave(data: Parameters<typeof createGoal>[0], habitIds: string[]) {
    if (editing) {
      const updated = await updateGoal(editing.id, data)
      const prev    = editing.habit_ids
      await Promise.all([
        ...habitIds.filter(id => !prev.includes(id)).map(id => attachHabit(updated.id, id)),
        ...prev.filter(id => !habitIds.includes(id)).map(id => detachHabit(updated.id, id)),
      ])
    } else {
      const goal = await createGoal(data)
      await Promise.all(habitIds.map(id => attachHabit(goal.id, id)))
    }
    await mutate()
  }

  async function handleDelete(id: number) {
    await deleteGoal(id)
    await mutate()
  }

  async function handleComplete(id: number) {
    await completeGoal(id)
    await mutate()
  }

  async function handleFocus(goal: Goal) {
    const turnOn = !goal.is_focus
    mutate(goals.map(g => ({ ...g, is_focus: turnOn ? g.id === goal.id : false })), false)
    try { await setFocusGoal(turnOn ? goal.id : null) } finally { await mutate() }
  }

  // Orden: la meta foco primero, después por fecha límite (más cercana primero), sin fecha al final.
  const sortedGoals = [...goals].sort((a, b) =>
    Number(!!b.is_focus) - Number(!!a.is_focus)
    || (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999")
    || a.created_at.localeCompare(b.created_at))

  const itemProps = (goal: Goal) => ({
    goal, habits,
    onEdit:     () => { setEditing(goal); setShowModal(true) },
    onDelete:   () => handleDelete(goal.id),
    onComplete: () => handleComplete(goal.id),
    onFocus:    () => handleFocus(goal),
  })

  return (
    <div className="min-h-screen bg-zinc-950 pb-10">

      {/* Header */}
      <div className="px-4 pt-4 pb-4 md:px-8 md:py-5 bg-[var(--sticky-bg)] border-b border-zinc-700/60 sticky top-[var(--nav-h)] z-10">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg md:text-[28px] font-bold tracking-tight text-zinc-100 leading-tight">Metas</h1>
            <p className="text-xs text-zinc-500">Escritas, con fecha y con pasos</p>
          </div>
          <div className="flex items-center gap-2">
            {tab === "active" && <ViewToggle view={view} onChange={setView}/>}
            <button onClick={() => { setEditing(undefined); setShowModal(true) }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-400/10 border border-amber-400/30 text-amber-400 text-xs font-medium hover:bg-amber-400/20 transition-colors">
              <Plus size={14}/> Nueva
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 mt-3">
          {(["active", "achievements"] as const).map(t => (
            <button key={t} onClick={() => setTab(t)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors
                ${tab === t
                  ? "bg-zinc-700 text-zinc-100"
                  : "text-zinc-500 hover:text-zinc-300"}`}>
              {t === "active" ? "Activas" : "Logros"}
            </button>
          ))}
        </div>
      </div>

      <div className="p-4 md:px-8 md:py-6 space-y-3">
        {tab === "active" && <PurposeStrip/>}
        {tab === "achievements" ? (
          <AchievementsTab onReopened={() => { mutate(); setTab("active") }}/>
        ) : loading ? (
          <div className="space-y-3">
            {[1, 2].map(i => <div key={i} className="h-20 bg-zinc-900 rounded-2xl animate-pulse"/>)}
          </div>
        ) : goals.length === 0 ? (
          <div className="text-center py-16 space-y-3">
            <Target size={36} className="text-zinc-700 mx-auto"/>
            <p className="text-zinc-500 text-sm">Sin metas todavía</p>
            <button onClick={() => { setEditing(undefined); setShowModal(true) }}
              className="px-4 py-2 rounded-xl border border-dashed border-zinc-700 text-zinc-500 text-sm hover:border-green-500/50 hover:text-green-400 transition-colors">
              Crear primera meta
            </button>
          </div>
        ) : view === "graph" ? (
          <GoalGraph
            goals={sortedGoals}
            onEdit={goal => { setEditing(goal); setShowModal(true) }}
            onComplete={handleComplete}
            onDelete={handleDelete}
          />
        ) : (
          <>
            {/* Celular: metas en carrusel (deslizar de costado) */}
            <div className="md:hidden -mx-4">
              <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory px-4 pb-2 [scrollbar-width:none]">
                {sortedGoals.map(goal => (
                  <div key={goal.id} className="snap-center shrink-0 w-[86vw] max-w-[420px]">
                    <GoalCardItem {...itemProps(goal)}/>
                  </div>
                ))}
              </div>
              {sortedGoals.length > 1 && (
                <p className="text-center text-xs text-zinc-500 mt-1">Deslizá para ver tus {sortedGoals.length} metas</p>
              )}
            </div>
            <div className="hidden md:block space-y-3">
              {sortedGoals.map(goal => <GoalCardItem key={goal.id} {...itemProps(goal)}/>)}
            </div>
          </>
        )}
      </div>

      {showModal && (
        <GoalModal
          initial={editing}
          habits={habits}
          onSave={handleSave}
          onClose={() => { setShowModal(false); setEditing(undefined) }}
        />
      )}
    </div>
  )
}
