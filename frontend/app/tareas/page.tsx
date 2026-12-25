"use client"

import { useState } from "react"
import useSWR from "swr"
import { Check, Star, Trash2, Plus } from "lucide-react"
import EmptyState from "@/components/empty-state"
import { Shopping, Bills } from "@/components/household"
import { getTasks, createTask, updateTask, deleteTask, type Task } from "@/lib/tasks"

// Importantes (⭐) arriba, después el resto; las hechas al final.
function sortTasks(list: Task[]) {
  return [...list].sort((a, b) =>
    (a.done_at ? 1 : 0) - (b.done_at ? 1 : 0) ||
    (b.important ? 1 : 0) - (a.important ? 1 : 0) ||
    b.created_at.localeCompare(a.created_at))
}

export default function TareasPage() {
  const { data, mutate, isLoading, error } = useSWR<Task[]>("tasks", getTasks, { revalidateOnFocus: false })
  const [text, setText] = useState("")
  const [star, setStar] = useState(false)
  const [msg, setMsg] = useState("")

  const tasks = sortTasks(data ?? [])
  const pending = tasks.filter(t => !t.done_at)
  const done = tasks.filter(t => t.done_at)

  async function run(fn: () => Promise<unknown>) {
    try { await fn(); setMsg("") } catch { setMsg("No se pudo guardar. Prueba de nuevo.") }
    mutate()
  }

  async function add(e: React.FormEvent) {
    e.preventDefault()
    const t = text.trim()
    if (!t) return
    setText(""); setStar(false)
    await run(() => createTask(t, star))
  }

  function patch(id: number, p: Partial<Task>) {
    mutate(prev => prev?.map(t => t.id === id ? { ...t, ...p } : t), { revalidate: false })
    run(() => updateTask(id, p))
  }

  function remove(id: number) {
    mutate(prev => prev?.filter(t => t.id !== id), { revalidate: false })
    run(() => deleteTask(id))
  }

  const row = (t: Task) => (
    <li key={t.id} className="group flex items-center gap-3 px-4 py-3 border-b border-zinc-700/60 last:border-0">
      <button onClick={() => patch(t.id, { done_at: t.done_at ? null : new Date().toISOString() })}
        aria-label={t.done_at ? "Marcar como pendiente" : "Marcar como hecha"}
        className={`w-5 h-5 shrink-0 rounded-md border-2 flex items-center justify-center
          ${t.done_at ? "bg-green-500 border-green-500" : "border-zinc-600 hover:border-zinc-400"}`}>
        {t.done_at && <Check size={13} strokeWidth={3} className="text-white" />}
      </button>
      <span className={`flex-1 min-w-0 text-[15px] ${t.done_at ? "line-through text-zinc-500" : "text-zinc-100"}`}>{t.text}</span>
      <button onClick={() => patch(t.id, { important: !t.important })}
        aria-label={t.important ? "Quitar importante" : "Marcar importante"}
        className={`p-1 ${t.important ? "text-amber-400" : "text-zinc-600 hover:text-zinc-400"}`}>
        <Star size={18} fill={t.important ? "currentColor" : "none"} />
      </button>
      <button onClick={() => remove(t.id)} aria-label="Borrar tarea"
        className="p-1 text-zinc-600 hover:text-red-400 md:opacity-0 md:group-hover:opacity-100">
        <Trash2 size={16} />
      </button>
    </li>
  )

  return (
    <div className="max-w-3xl px-4 py-6 md:px-8 md:py-8 flex flex-col gap-4">
      <div className="flex items-baseline justify-between">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-zinc-100 leading-tight">Tareas</h1>
          <p className="text-sm text-zinc-400 mt-1">Lo suelto: lo que no es parte de una meta.</p>
        </div>
        <span className="text-sm text-zinc-500">{pending.length} pendientes</span>
      </div>

      <form onSubmit={add} className="flex items-center gap-2 rounded-xl bg-zinc-800 border border-zinc-700 px-3 py-2">
        <Plus size={18} className="text-zinc-500 shrink-0" />
        <label htmlFor="new-task" className="sr-only">Nueva tarea</label>
        <input id="new-task" value={text} onChange={e => setText(e.target.value)} placeholder="Nueva tarea y Enter"
          className="flex-1 min-w-0 bg-transparent outline-none text-[15px] text-zinc-100 placeholder:text-zinc-500 py-1" />
        <button type="button" onClick={() => setStar(s => !s)} aria-label="Importante"
          className={`p-1 ${star ? "text-amber-400" : "text-zinc-600 hover:text-zinc-400"}`}>
          <Star size={18} fill={star ? "currentColor" : "none"} />
        </button>
        <button type="submit" className="px-3 py-1.5 rounded-lg bg-amber-400 text-[#633806] text-sm font-bold">Agregar</button>
      </form>

      {msg && <p className="text-sm text-red-400">{msg}</p>}
      {error && <p className="text-sm text-red-400">No se pudieron cargar las tareas. ¿Corriste la migración de tareas en Supabase?</p>}
      {isLoading && <p className="text-sm text-zinc-500">Cargando…</p>}
      {!isLoading && !error && tasks.length === 0 && (
        <EmptyState title="Sin tareas pendientes"
          text="Anota lo que tienes que hacer y marca con ⭐ lo importante."
          action="Crear primera tarea" onAction={() => document.getElementById("new-task")?.focus()}
          suggestions={["Pagar las cuentas", "Hacer las compras", "Responder correos", "Ordenar el escritorio"]}
          onSuggest={t => run(() => createTask(t, false))}/>
      )}

      {pending.length > 0 && <ul className="rounded-xl bg-zinc-800/60 border border-zinc-700">{pending.map(row)}</ul>}
      {done.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-zinc-500 py-1">Hechas ({done.length})</summary>
          <ul className="mt-2 rounded-xl bg-zinc-800/40 border border-zinc-700">{done.map(row)}</ul>
        </details>
      )}

      <div className="mt-4 space-y-8">
        <Shopping />
        <Bills />
      </div>
    </div>
  )
}
