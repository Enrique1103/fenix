"use client"

import { useState } from "react"
import useSWR from "swr"
import { Trash2 } from "lucide-react"
import { field, btnMain, btnSoft } from "@/components/week-card"
import { DateInput } from "@/components/date-input"
import { isoDate } from "@/lib/api"
import { shortDate } from "@/lib/plans"
import { getShopping, addShopping, setBought, deleteShopping, getBills, addBill, payBill, deleteBill, type Bill, type ShoppingItem } from "@/lib/household"

const h2 = "text-lg font-bold text-zinc-100 mb-2.5"
const trash = "p-2 text-zinc-500 hover:text-red-400 md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100"

export function Shopping() {
  const { data = [], mutate, error } = useSWR<ShoppingItem[]>("shopping", getShopping, { revalidateOnFocus: false })
  const [text, setText] = useState("")
  const [qty, setQty] = useState("")
  const [err, setErr] = useState("")
  const bought = data.filter(i => i.bought_at)

  async function run(fn: () => Promise<unknown>) {
    try { await fn(); setErr("") } catch { setErr("No se pudo guardar. Prueba de nuevo.") }
    await mutate()
  }
  function mark(ids: number[], on: boolean) {
    mutate(prev => prev?.map(i => ids.includes(i.id) ? { ...i, bought_at: on ? new Date().toISOString() : null } : i), { revalidate: false })
    run(() => setBought(ids, on))
  }
  return (
    <section>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={h2}>Compra semanal</h2>
        {bought.length > 0 && <button onClick={() => mark(bought.map(i => i.id), false)} className="text-sm font-medium text-amber-200 hover:underline min-h-9">Empezar de nuevo la lista</button>}
      </div>
      {data.length > 0 && <ul className="rounded-xl bg-zinc-800 border border-zinc-700 mb-2.5">{data.map(i => (
        <li key={i.id} className="group flex items-center border-b border-zinc-700 last:border-0 pr-2">
          <label className="flex-1 min-w-0 flex items-center gap-3 pl-4 min-h-12 cursor-pointer">
            <input type="checkbox" checked={!!i.bought_at} onChange={() => mark([i.id], !i.bought_at)} className="w-5 h-5 shrink-0 accent-[#1f7f6d]" />
            <span className={`flex-1 min-w-0 break-words text-[15px] ${i.bought_at ? "line-through text-zinc-400" : "text-zinc-100"}`}>{i.text}</span>
            <span className="text-[13px] text-zinc-400">{i.quantity}</span>
          </label>
          <button onClick={() => { mutate(p => p?.filter(x => x.id !== i.id), { revalidate: false }); run(() => deleteShopping(i.id)) }} aria-label={`Borrar ${i.text}`} className={trash}><Trash2 size={15} /></button>
        </li>
      ))}</ul>}
      <form onSubmit={e => { e.preventDefault(); const t = text.trim(); if (!t) return; setText(""); setQty(""); run(() => addShopping(t, qty.trim() || null)) }} className="flex gap-2">
        <input value={text} onChange={e => setText(e.target.value)} aria-label="Qué comprar" placeholder="Qué comprar" className={`${field} flex-1 !w-auto min-w-0`} />
        <input value={qty} onChange={e => setQty(e.target.value)} aria-label="Cantidad" placeholder="Cantidad" className={`${field} !w-28`} />
        <button type="submit" disabled={!text.trim()} className={btnSoft}>Agregar</button>
      </form>
      {(err || error) && <p className="text-sm text-red-400 mt-2">{err || "No se pudo cargar la compra."}</p>}
    </section>
  )
}

const money = (b: Bill) => b.amount == null ? "" : `${b.currency === "USD" ? "US$" : "$"} ${Number(b.amount).toLocaleString("es-UY")}`

export function Bills() {
  const { data = [], mutate, error, isLoading } = useSWR<Bill[]>("bills", getBills, { revalidateOnFocus: false })
  const [adding, setAdding] = useState(false)
  const [err, setErr] = useState("")
  const today = isoDate(new Date())
  const [soon] = useState(() => isoDate(new Date(Date.now() + 10 * 86400000)))
  async function run(fn: () => Promise<unknown>) {
    try { await fn(); setErr("") } catch { setErr("No se pudo guardar. Prueba de nuevo.") }
    await mutate()
  }
  return (
    <section>
      <h2 className={h2}>Por pagar</h2>
      {data.length > 0 && <ul className="rounded-xl bg-zinc-800 border border-zinc-700 mb-2.5">{data.map(b => (
        <li key={b.id} className="group flex flex-wrap items-center gap-x-3 border-b border-zinc-700 last:border-0 pl-4 pr-2 min-h-14 py-1.5">
          <span className="flex-1 min-w-[140px] text-[15px] text-zinc-100 break-words">{b.name}<span className="block text-[13px] text-zinc-400">{[money(b), b.monthly ? "todos los meses" : ""].filter(Boolean).join(", ")}</span></span>
          <span className={`text-sm font-semibold ${b.next_due <= soon ? "text-red-400" : "text-zinc-300"}`}>{b.next_due < today ? `venció el ${shortDate(b.next_due)}` : shortDate(b.next_due)}</span>
          <button onClick={() => run(() => payBill(b, today))} className="h-9 px-3 rounded-lg border border-zinc-600 text-[13px] font-semibold text-zinc-200 hover:bg-zinc-900">Pagada</button>
          <button onClick={() => { if (window.confirm(`¿Borrar "${b.name}"?`)) run(() => deleteBill(b.id)) }} aria-label={`Borrar ${b.name}`} className={trash}><Trash2 size={15} /></button>
        </li>
      ))}</ul>}
      {!isLoading && !error && !data.length && !adding && <p className="text-[15px] text-zinc-400 mb-2">No hay nada por pagar.</p>}
      {adding ? <BillForm onCancel={() => setAdding(false)} onSave={async b => { await run(() => addBill(b)); setAdding(false) }} />
        : <button onClick={() => setAdding(true)} className={btnSoft}>Agregar cuenta</button>}
      {(err || error) && <p className="text-sm text-red-400 mt-2">{err || "No se pudieron cargar las cuentas."}</p>}
    </section>
  )
}

function BillForm({ onSave, onCancel }: { onSave: (b: Pick<Bill, "name" | "next_due" | "amount" | "currency" | "monthly">) => Promise<void>; onCancel: () => void }) {
  const [name, setName] = useState("")
  const [due, setDue] = useState<string | null>(null)
  const [amount, setAmount] = useState("")
  const [currency, setCurrency] = useState("UYU")
  const [monthly, setMonthly] = useState(true)
  const [err, setErr] = useState("")
  function submit(e: React.FormEvent) {
    e.preventDefault()
    // En Uruguay el punto separa miles y la coma decimales.
    const n = amount.trim() ? Number(amount.replace(/\./g, "").replace(",", ".")) : null
    if (!name.trim() || !due) { setErr("Falta el nombre o la fecha."); return }
    if (n !== null && !(n >= 0)) { setErr("El monto no es un número válido."); return }
    onSave({ name: name.trim(), next_due: due, amount: n, currency, monthly })
  }
  const lab = "block text-[13px] font-medium text-zinc-300 space-y-1"
  return (
    <form onSubmit={submit} className="rounded-xl bg-zinc-800 border border-zinc-700 p-4 grid sm:grid-cols-2 gap-3">
      <label className={lab}>Qué hay que pagar<input autoFocus value={name} onChange={e => setName(e.target.value)} className={field} /></label>
      <div className={lab}><span>Cuándo vence</span><DateInput value={due} onChange={setDue} /></div>
      <label className={lab}>Monto (opcional)<input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} className={field} /></label>
      <label className={lab}>Moneda<select value={currency} onChange={e => setCurrency(e.target.value)}><option value="UYU">Pesos</option><option value="USD">Dólares</option></select></label>
      <label className="sm:col-span-2 flex items-center gap-2.5 min-h-10 text-[15px] text-zinc-200"><input type="checkbox" checked={monthly} onChange={e => setMonthly(e.target.checked)} className="w-5 h-5 accent-[#EF9F27]" /> Se paga todos los meses</label>
      {err && <p className="sm:col-span-2 text-sm text-red-400">{err}</p>}
      <div className="sm:col-span-2 flex gap-2"><button type="submit" className={btnMain}>Agregar</button><button type="button" onClick={onCancel} className={btnSoft}>Cancelar</button></div>
    </form>
  )
}
