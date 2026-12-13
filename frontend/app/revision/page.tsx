"use client"

import { useEffect, useMemo, useState } from "react"
import useSWR from "swr"
import { ChevronLeft, ChevronRight, Download, Check, Moon, X, Star, Flame, Sparkles, TrendingUp, TrendingDown, Smile } from "lucide-react"
import { isoDate } from "@/lib/api"
import { weekStart, getWeekSummary, getReflection, saveReflection, type Reflection } from "@/lib/review"

const DOW = ["L", "M", "M", "J", "V", "S", "D"]
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
const fmt = (iso: string) => { const [, m, d] = iso.split("-").map(Number); return `${d} ${MESES[m - 1]}` }

export default function RevisionPage() {
  const thisWeek = useMemo(() => weekStart(new Date()), [])
  const [start, setStart] = useState(thisWeek)
  const key = isoDate(start)
  const isCurrent = key === isoDate(thisWeek)
  const move = (n: number) => { const d = new Date(start); d.setDate(d.getDate() + 7 * n); setStart(d) }

  const { data: w, error } = useSWR(["week", key], () => getWeekSummary(start), { revalidateOnFocus: false })
  const { data: refl, mutate: mutateRefl } = useSWR(["refl", key], () => getReflection(key), { revalidateOnFocus: false })
  const [draft, setDraft] = useState<Reflection>({ wins: "", lessons: "", next_focus: "" })
  const [saved, setSaved] = useState<"" | "saving" | "ok" | "err">("")
  const [exporting, setExporting] = useState(false)
  useEffect(() => { if (refl) setDraft(refl.data) }, [refl])

  async function save() {
    setSaved("saving")
    try { await saveReflection(key, draft); setSaved("ok"); mutateRefl() } catch { setSaved("err") }
  }
  async function doExport() {
    if (!w) return
    setExporting(true)
    try { const { exportWeek } = await import("@/lib/review-excel"); await exportWeek(w, draft) } finally { setExporting(false) }
  }

  const delta = w && w.prevPct !== null ? w.pct - w.prevPct : null

  return (
    <div className="max-w-4xl px-4 md:px-8 py-5 md:py-6 pb-28 space-y-4">
      <header className="flex items-center gap-3 flex-wrap">
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl md:text-[28px] font-bold tracking-tight text-zinc-50">Revisión semanal</h1>
          <p className="text-sm text-zinc-400">{w ? `${fmt(w.start)} – ${fmt(w.end)}` : "…"}{isCurrent && " · esta semana"}</p>
        </div>
        <button aria-label="Semana anterior" onClick={() => move(-1)} className="w-9 h-9 rounded-xl border border-zinc-700 grid place-items-center text-zinc-300 hover:bg-zinc-800"><ChevronLeft size={18} /></button>
        <button aria-label="Semana siguiente" disabled={isCurrent} onClick={() => move(1)} className="w-9 h-9 rounded-xl border border-zinc-700 grid place-items-center text-zinc-300 hover:bg-zinc-800 disabled:opacity-30"><ChevronRight size={18} /></button>
        <button onClick={doExport} disabled={!w || exporting}
          className="h-9 px-4 rounded-xl bg-amber-400 text-[#241C15] text-sm font-semibold flex items-center gap-2 hover:bg-amber-300 disabled:opacity-50">
          <Download size={16} /> {exporting ? "Generando…" : "Exportar a Excel"}
        </button>
      </header>

      {error && <p className="text-sm text-red-400">No se pudo cargar la semana.</p>}

      {/* Números */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat icon={delta !== null && delta < 0 ? TrendingDown : TrendingUp} label="Cumplimiento"
          value={w ? `${w.pct}%` : "–"} sub={delta !== null ? `${delta >= 0 ? "+" : ""}${delta} vs semana anterior` : "sin semana anterior"}
          tone={delta !== null && delta < 0 ? "text-red-400" : "text-green-500"} />
        <Stat icon={Flame} label="Días Fénix" value={w ? String(w.fenixDays) : "–"} sub="hábitos clave hechos" tone="text-amber-400" />
        <Stat icon={Sparkles} label="Días perfectos" value={w ? String(w.perfectDays) : "–"} sub="todo lo que tocaba" tone="text-green-500" />
        <Stat icon={Smile} label="Ánimo promedio" value={w?.moodAvg != null ? String(w.moodAvg) : "–"} sub="de 1 a 10" tone="text-amber-400" />
      </section>

      {/* Grilla de la semana */}
      <section className="gc rounded-2xl p-4 overflow-x-auto">
        <h2 className="text-sm font-semibold text-zinc-200 mb-3">Hábitos</h2>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-zinc-500 text-xs">
              <th className="text-left font-medium pb-2">Hábito</th>
              {w?.dates.map((d, i) => <th key={d} className="font-medium pb-2 w-10">{DOW[i]}<div className="text-[10px] text-zinc-600">{d.slice(8)}</div></th>)}
              <th className="font-medium pb-2 w-16">Hechos</th>
            </tr>
          </thead>
          <tbody>
            {w?.habits.map(h => (
              <tr key={h.id} className="border-t border-zinc-700/40">
                <td className="py-2 pr-2 text-zinc-200 truncate max-w-[180px]">
                  {h.isKey && <Star size={12} className="inline -mt-0.5 mr-1 text-amber-400" fill="currentColor" />}{h.name}
                </td>
                {h.days.map((d, i) => (
                  <td key={i} className="py-2 text-center">
                    <span className={`inline-grid place-items-center w-7 h-7 rounded-lg
                      ${d === "done" ? "bg-green-500 text-white" : d === "failed" ? "bg-red-500/15 text-red-500" : d === "rest" || d === "off" ? "bg-zinc-700/60 text-zinc-400" : "border border-zinc-700"}`}>
                      {d === "done" ? <Check size={14} strokeWidth={3} /> : d === "failed" ? <X size={14} strokeWidth={3} /> : d === "rest" || d === "off" ? <Moon size={12} /> : null}
                    </span>
                  </td>
                ))}
                <td className="py-2 text-center text-zinc-300 tabular-nums">{h.done}/{h.due}{h.min > 0 && <div className="text-[10px] text-amber-400">{h.min}× 2 min</div>}</td>
              </tr>
            ))}
            {w && !w.habits.length && <tr><td className="py-6 text-zinc-500" colSpan={9}>Todavía no tienes hábitos.</td></tr>}
          </tbody>
        </table>
      </section>

      <div className="grid md:grid-cols-2 gap-4">
        <List title="Tareas hechas" items={w?.tasksDone ?? []} empty="Ninguna tarea marcada como hecha esta semana." />
        <List title="Pasos cumplidos" items={(w?.milestonesDone ?? []).map(m => m.goal ? `${m.title} · ${m.goal}` : m.title)} empty="Ningún paso cumplido esta semana." />
      </div>

      {/* Reflexión */}
      <section className="gc rounded-2xl p-4 space-y-3">
        <h2 className="text-sm font-semibold text-zinc-200">Reflexión</h2>
        {refl && !refl.ready && <p className="text-xs text-zinc-500">Para guardar la reflexión falta correr la migración weekly_reviews en Supabase. Igual puedes escribirla y exportarla.</p>}
        <Field label="¿Qué logré esta semana?" value={draft.wins} onChange={v => { setDraft({ ...draft, wins: v }); setSaved("") }} />
        <Field label="¿Qué aprendí o qué me costó?" value={draft.lessons} onChange={v => { setDraft({ ...draft, lessons: v }); setSaved("") }} />
        <Field label="Foco de la próxima semana" value={draft.next_focus} onChange={v => { setDraft({ ...draft, next_focus: v }); setSaved("") }} />
        <div className="flex items-center gap-3">
          <button onClick={save} disabled={!refl?.ready || saved === "saving"}
            className="h-9 px-4 rounded-xl border border-amber-400/60 text-amber-400 text-sm font-semibold hover:bg-amber-400/10 disabled:opacity-40">
            {saved === "saving" ? "Guardando…" : "Guardar reflexión"}
          </button>
          {saved === "ok" && <span className="text-xs text-green-500">Guardada ✓</span>}
          {saved === "err" && <span className="text-xs text-red-400">No se pudo guardar.</span>}
        </div>
      </section>
    </div>
  )
}

function Stat({ icon: Icon, label, value, sub, tone }: { icon: typeof Flame; label: string; value: string; sub: string; tone: string }) {
  return (
    <div className="gc rounded-2xl p-4">
      <div className="flex items-center gap-2 text-xs text-zinc-400"><Icon size={14} className={tone} />{label}</div>
      <div className="text-2xl font-bold text-zinc-50 mt-1 tabular-nums">{value}</div>
      <div className="text-xs text-zinc-500 mt-0.5">{sub}</div>
    </div>
  )
}

function List({ title, items, empty }: { title: string; items: string[]; empty: string }) {
  return (
    <section className="gc rounded-2xl p-4">
      <h2 className="text-sm font-semibold text-zinc-200 mb-2">{title} <span className="text-zinc-500 font-normal">{items.length || ""}</span></h2>
      {items.length ? (
        <ul className="space-y-1.5">{items.map((t, i) => <li key={i} className="flex gap-2 text-sm text-zinc-300"><Check size={15} className="text-green-500 mt-0.5 shrink-0" />{t}</li>)}</ul>
      ) : <p className="text-sm text-zinc-500">{empty}</p>}
    </section>
  )
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="text-xs text-zinc-400">{label}</span>
      <textarea value={value} onChange={e => onChange(e.target.value)} rows={2}
        className="mt-1 w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-sm text-zinc-100 outline-none focus:border-amber-400 resize-y" />
    </label>
  )
}
