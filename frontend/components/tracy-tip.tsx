"use client"

import { useState } from "react"

// Enlace "💡 Cómo lo haría Tracy" que muestra u oculta un consejo del método de Brian Tracy.
export default function TracyTip({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="space-y-1.5">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        className="text-xs font-medium text-amber-500 hover:text-amber-400 hover:underline underline-offset-2">
        💡 Cómo lo haría Tracy
      </button>
      {open && (
        <p className="tracy-tip rounded-[10px] border px-3 py-2 text-[13px] leading-5">{text}</p>
      )}
    </div>
  )
}
