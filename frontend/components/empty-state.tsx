"use client"

import Image from "next/image"
import { Plus } from "lucide-react"

// Estado vacío con el fénix: título, texto, botón principal y sugerencias rápidas.
export default function EmptyState({ title, text, action, onAction, suggestions, onSuggest }: {
  title: string
  text: string
  action: string
  onAction: () => void
  suggestions?: string[]
  onSuggest?: (s: string) => void
}) {
  return (
    <div className="gc flex flex-col items-center text-center px-6 py-12 md:py-16">
      <Image src="/fenix-icon-transparent.png" alt="" width={168} height={168} unoptimized
        className="w-36 h-36 md:w-44 md:h-44 object-contain drop-shadow-[0_0_28px_rgba(239,159,39,0.35)]" />
      <h2 className="mt-4 text-xl md:text-2xl font-bold tracking-tight text-zinc-100">{title}</h2>
      <p className="mt-1.5 text-[15px] text-zinc-400 max-w-md">{text}</p>
      <button onClick={onAction}
        className="mt-6 flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#241C15] text-sm font-semibold shadow-[0_6px_20px_rgba(239,159,39,0.3)] transition-colors">
        <Plus size={16}/> {action}
      </button>
      {suggestions && onSuggest && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <span className="text-sm text-zinc-500">Sugerencias:</span>
          {suggestions.map(s => (
            <button key={s} onClick={() => onSuggest(s)}
              className="px-3 py-1 rounded-full border border-amber-400/40 bg-amber-400/10 text-amber-400 text-[13px] hover:bg-amber-400/20 transition-colors">
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
