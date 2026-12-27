import { Fragment } from "react"
import { isDone, isTask, isTaskLine, taskText } from "@/lib/plan-md"

// Muestra el texto de un plan. Solo lo que usan los planes: títulos, listas, casillas, tablas,
// citas, código, negrita y enlaces. Nunca se inserta HTML del texto.

function inline(s: string): React.ReactNode[] {
  return s.split(/(~~[^~]+~~|\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g).map((p, i) => {
    if (/^~~.+~~$/.test(p)) return <s key={i} className="text-zinc-400">{p.slice(2, -2)}</s>
    if (/^\*\*.+\*\*$/.test(p)) return <strong key={i} className="font-semibold text-zinc-100">{p.slice(2, -2)}</strong>
    if (/^`.+`$/.test(p)) return <code key={i} className="rounded bg-zinc-900 border border-zinc-700 px-1 py-0.5 text-[0.9em] break-words">{p.slice(1, -1)}</code>
    if (/^\*[^*]+\*$/.test(p)) return <em key={i}>{p.slice(1, -1)}</em>
    const a = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(p)
    if (a) return <a key={i} href={a[2]} target="_blank" rel="noopener noreferrer" className="text-amber-200 underline underline-offset-2">{a[1]}</a>
    return <Fragment key={i}>{p}</Fragment>
  })
}

const BULLET = /^\s*[-*+]\s+(?!\[[ xX]\]\s)/
const NUMBER = /^\s*\d+[.)]\s+(?!\[[ xX]\]\s)/
const cells = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map(c => c.trim())
const starts = (l: string) => isTaskLine(l) || BULLET.test(l) || NUMBER.test(l) || /^#{1,6}\s/.test(l) || /^\s*(```|~~~)/.test(l) || /^\s*>/.test(l) || /^\s*\|/.test(l) || /^\s*(-{3,}|\*{3,})\s*$/.test(l)
const indent = (l: string) => Math.min(3, Math.floor((/^\s*/.exec(l)?.[0].replace(/\t/g, "  ").length ?? 0) / 2)) * 22

export default function Markdown({ lines, onToggle }: { lines: string[]; onToggle?: (text: string, done: boolean) => void }) {
  const out: React.ReactNode[] = []
  let i = 0
  while (i < lines.length) {
    const l = lines[i], key = i
    if (!l.trim() || /^\s*(-{3,}|\*{3,})\s*$/.test(l)) { i++; continue }
    const h = /^(#{3,6})\s+(.+)$/.exec(l)
    if (h) { out.push(<h3 key={key} className="text-[17px] font-bold text-zinc-100 pt-2">{inline(h[2])}</h3>); i++; continue }
    if (/^\s*(```|~~~)/.test(l)) {
      const code: string[] = []; i++
      while (i < lines.length && !/^\s*(```|~~~)/.test(lines[i])) code.push(lines[i++])
      i++
      out.push(<pre key={key} className="overflow-x-auto rounded-xl bg-zinc-900 border border-zinc-700 p-3 text-[13px] text-zinc-200">{code.join("\n")}</pre>); continue
    }
    if (isTaskLine(l)) {
      const rows: string[] = []
      while (i < lines.length && isTaskLine(lines[i])) rows.push(lines[i++])
      out.push(<ul key={key}>{rows.map((r, n) => {
        const done = isDone(r), text = r.replace(/^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]\s+/, "")
        if (!isTask(r)) return <li key={n} style={{ paddingLeft: indent(r) + 32 }} className="py-2.5 text-[15px] leading-relaxed text-zinc-300 break-words">{inline(text)}</li>
        return (
          <li key={n} style={{ paddingLeft: indent(r) }}>
            <label className="flex items-start gap-3 min-h-11 py-2.5 cursor-pointer">
              <input type="checkbox" checked={done} disabled={!onToggle} onChange={() => onToggle?.(taskText(r), !done)} className="w-5 h-5 mt-0.5 shrink-0 accent-[#1f7f6d]" />
              <span className={`text-[15px] leading-relaxed min-w-0 break-words ${done ? "line-through text-zinc-400" : "text-zinc-100"}`}>{inline(text)}</span>
            </label>
          </li>
        )
      })}</ul>); continue
    }
    if (BULLET.test(l) || NUMBER.test(l)) {
      const re = BULLET.test(l) ? BULLET : NUMBER, rows: string[] = []
      while (i < lines.length && re.test(lines[i])) rows.push(lines[i++])
      const Tag = re === NUMBER ? "ol" : "ul"
      out.push(<Tag key={key} className={`${re === NUMBER ? "list-decimal" : "list-disc"} pl-5 space-y-1.5 text-[15px] leading-relaxed text-zinc-100 marker:text-zinc-400`}>
        {rows.map((r, n) => <li key={n} style={{ marginLeft: indent(r) }} className="break-words">{inline(r.replace(re, ""))}</li>)}</Tag>); continue
    }
    if (/^\s*\|/.test(l)) {
      const rows: string[] = []
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(lines[i++])
      const head = cells(rows[0]), body = rows.slice(1).filter(r => !/^[\s|:-]+$/.test(r)).map(cells)
      out.push(<div key={key} className="overflow-x-auto"><table className="w-full text-sm">
        <thead><tr>{head.map((c, n) => <th key={n} scope="col" className="text-left font-semibold text-zinc-400 px-3 py-2 first:pl-0">{inline(c)}</th>)}</tr></thead>
        <tbody>{body.map((r, n) => <tr key={n} className="border-t border-zinc-700">{r.map((c, m) => <td key={m} className="px-3 py-2.5 first:pl-0 align-top text-zinc-100">{inline(c)}</td>)}</tr>)}</tbody>
      </table></div>); continue
    }
    const quote = /^\s*>/.test(l), text = [l.replace(/^\s*>\s?/, "")]; i++
    while (i < lines.length && lines[i].trim() && (quote ? /^\s*>/.test(lines[i]) : !starts(lines[i]))) text.push(lines[i++].replace(/^\s*>\s?/, ""))
    out.push(<p key={key} className={`text-[15px] leading-relaxed text-zinc-100 whitespace-pre-line break-words ${quote ? "border-l-2 border-amber-400 pl-3" : ""}`}>{inline(text.join("\n"))}</p>)
  }
  return <div className="space-y-4">{out}</div>
}
