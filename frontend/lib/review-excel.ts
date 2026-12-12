// Exporta la Revisión semanal a un .xlsx (se carga solo al tocar el botón).
import type { WeekSummary, Reflection } from "./review"

const DOW = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]
const MARK: Record<string, string> = { done: "✓", rest: "☾", failed: "✗", off: "–" }
const FILL: Record<string, string> = { done: "FF22C55E", rest: "FFCBD5E1", failed: "FFEF4444" }

export async function exportWeek(w: WeekSummary, r: Reflection) {
  const ExcelJS = (await import("exceljs")).default
  const wb = new ExcelJS.Workbook()
  wb.creator = "Fénix"
  const ws = wb.addWorksheet("Semana", { views: [{ state: "frozen", ySplit: 4 }] })
  ws.columns = [{ width: 30 }, ...DOW.map(() => ({ width: 7 })), { width: 10 }, { width: 8 }]

  ws.mergeCells(1, 1, 1, 10)
  ws.getCell(1, 1).value = `Fénix · Semana del ${fmt(w.start)} al ${fmt(w.end)}`
  ws.getCell(1, 1).font = { bold: true, size: 15, color: { argb: "FFEF9F27" } }
  ws.getCell(2, 1).value = `Cumplimiento ${w.pct}%${w.prevPct !== null ? ` (semana anterior ${w.prevPct}%)` : ""} · Días Fénix ${w.fenixDays} · Días perfectos ${w.perfectDays}${w.moodAvg !== null ? ` · Ánimo promedio ${w.moodAvg}` : ""}`

  const head = ws.getRow(4)
  head.values = ["Hábito", ...w.dates.map((d, i) => `${DOW[i]} ${d.slice(8)}`), "Hechos", "2 min"]
  head.font = { bold: true }
  head.eachCell(c => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1C2430" } }; c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.alignment = { horizontal: "center" } })

  w.habits.forEach((h, i) => {
    const row = ws.getRow(5 + i)
    row.values = [(h.isKey ? "★ " : "") + h.name, ...h.days.map(d => (d ? MARK[d] : "")), `${h.done}/${h.due}`, h.min || ""]
    h.days.forEach((d, j) => {
      const c = row.getCell(2 + j); c.alignment = { horizontal: "center" }
      if (d && FILL[d]) { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: FILL[d] } }; c.font = { bold: true, color: { argb: "FFFFFFFF" } } }
    })
    row.getCell(9).alignment = { horizontal: "center" }; row.getCell(10).alignment = { horizontal: "center" }
  })
  let y = 5 + w.habits.length
  const moodRow = ws.getRow(y); moodRow.values = ["Ánimo (1-10)", ...w.moods.map(m => m ?? "")]; moodRow.font = { italic: true }
  moodRow.eachCell((c, n) => { if (n > 1) c.alignment = { horizontal: "center" } })
  y += 2

  const section = (title: string, lines: string[]) => {
    ws.getCell(y, 1).value = title; ws.getCell(y, 1).font = { bold: true, color: { argb: "FFEF9F27" } }; y++
    for (const l of lines.length ? lines : ["—"]) { ws.mergeCells(y, 1, y, 10); ws.getCell(y, 1).value = l; ws.getCell(y, 1).alignment = { wrapText: true }; y++ }
    y++
  }
  section("Tareas hechas", w.tasksDone)
  section("Hitos cumplidos", w.milestonesDone.map(m => m.goal ? `${m.title} (${m.goal})` : m.title))
  section("Logros de la semana", r.wins ? [r.wins] : [])
  section("Qué aprendí", r.lessons ? [r.lessons] : [])
  section("Foco de la próxima semana", r.next_focus ? [r.next_focus] : [])

  const buf = await wb.xlsx.writeBuffer()
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }))
  const a = document.createElement("a"); a.href = url; a.download = `fenix-semana-${w.start}.xlsx`; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

function fmt(iso: string) { const [y, m, d] = iso.split("-"); return `${d}/${m}/${y}` }
