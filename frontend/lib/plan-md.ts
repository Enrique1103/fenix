// Un plan escrito en .md. El texto es la única fuente: las casillas "- [x]" son el avance.

export interface MdSection {
  /** Título de nivel 1 bajo el que está ("Etapa 1. Cerrar ETAP"). */
  chapter: string
  title: string
  /** Primera línea del contenido y la que sigue a la última, en el texto completo. */
  from: number
  to: number
  done: number
  total: number
}
export interface MdPlan { title: string; lines: string[]; sections: MdSection[]; done: number; total: number }

const TASK = /^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\]\s+)(.*)$/
/** Tarea tachada: quedó descartada, se ve pero no cuenta. */
const DROPPED = /^~~/
const FENCE = /^\s*(```|~~~)/

export const isTaskLine = (line: string) => TASK.test(line)
export const isTask = (line: string) => { const m = TASK.exec(line); return !!m && !DROPPED.test(m[4]) }
export const isDone = (line: string) => /[xX]/.test(TASK.exec(line)?.[2] ?? "")
/** El texto de una línea sin las marcas de negrita, código o enlace. */
export const plain = (s: string) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*`]|~~/g, "").trim()
export const taskText = (line: string) => plain(TASK.exec(line)?.[4] ?? "")
const setTask = (line: string, done: boolean) => line.replace(TASK, (_, a, __, b, c) => `${a}${done ? "x" : " "}${b}${c}`)
const split = (body: string) => body.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n")

/** Separa el texto en secciones: cada título "##" es una, y "#" las agrupa. En una etapa sin "##", las secciones son los "###". */
export function parsePlan(body: string): MdPlan {
  const lines = split(body)
  const all: MdSection[] = []
  let title = "", chapter = "", fence = false
  let cur: MdSection = { chapter: "", title: "", from: 0, to: 0, done: 0, total: 0 }
  // Las etapas ("#") que tienen "##" adentro.
  const withH2 = new Set<number>()
  let h1 = -1, f = false
  lines.forEach((l, i) => {
    if (FENCE.test(l)) { f = !f; return }
    if (f) return
    if (/^#\s/.test(l)) h1 = i
    else if (/^##\s/.test(l)) withH2.add(h1)
  })
  h1 = -1
  const close = (at: number) => {
    cur.to = at
    const text = lines.slice(cur.from, at).some(l => l.trim() && !/^\s*(-{3,}|\*{3,})\s*$/.test(l))
    if (text) all.push(cur)
  }
  lines.forEach((l, i) => {
    if (FENCE.test(l)) { fence = !fence; return }
    if (fence) return
    const h = /^(#{1,3})\s+(.+?)\s*#*$/.exec(l)
    if (h && h[1].length === 1) h1 = i
    if (h && (h[1].length < 3 || (h1 >= 0 && !withH2.has(h1)))) {
      close(i)
      const t = plain(h[2])
      if (h[1].length === 1) {
        // El primer título es el nombre del plan, no una etapa.
        if (!title && !all.length) title = t.replace(/^plan\s*:\s*/i, ""); else chapter = t
      }
      cur = { chapter, title: h[1].length === 1 ? (chapter || "Sobre el plan") : t, from: i + 1, to: 0, done: 0, total: 0 }
    } else if (isTask(l)) { cur.total++; if (isDone(l)) cur.done++ }
  })
  close(lines.length)
  title = title ? title[0].toUpperCase() + title.slice(1) : ""
  return { title, lines, sections: all, done: all.reduce((n, s) => n + s.done, 0), total: all.reduce((n, s) => n + s.total, 0) }
}

/** La primera sección con algo sin marcar. */
export const nextSection = (p: MdPlan) => p.sections.find(s => s.done < s.total)

export const sectionTasks = (p: MdPlan, s: MdSection) =>
  p.lines.slice(s.from, s.to).filter(isTask).map(l => ({ t: taskText(l), done: isDone(l) }))

/** Marca casillas de una sección por su texto. Devuelve el mismo texto si no cambia nada. */
export function markTasks(body: string, section: string, marks: { t: string; done: boolean }[]): string {
  const p = parsePlan(body)
  const s = p.sections.find(x => x.title === section)
  if (!s) return body
  const want = new Map(marks.map(m => [m.t, m.done]))
  let changed = false
  for (let i = s.from; i < s.to; i++) {
    if (!isTask(p.lines[i])) continue
    const d = want.get(taskText(p.lines[i]))
    if (d !== undefined && d !== isDone(p.lines[i])) { p.lines[i] = setTask(p.lines[i], d); changed = true }
  }
  return changed ? p.lines.join("\n") : body
}

/** Al cambiar el archivo, lo que ya estaba marcado sigue marcado si la tarea sigue en la misma sección. */
export function keepMarks(before: string, after: string): string {
  const a = parsePlan(before)
  let out = parsePlan(after).lines.join("\n")
  for (const s of a.sections) out = markTasks(out, s.title, sectionTasks(a, s).filter(t => t.done))
  return out
}
