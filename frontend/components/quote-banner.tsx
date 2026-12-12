"use client"

import { useEffect, useState } from "react"
import { getDailyQuotes, getSettings } from "@/lib/quote-utils"
import { Quote } from "@/lib/quotes"

// Frase del día en grande, arriba del contenido (solo laptop; en el teléfono
// la muestra la barra superior).
export default function QuoteBanner() {
  const [quote, setQuote] = useState<Quote | null>(null)

  useEffect(() => {
    const { quoteCount } = getSettings()
    const q = getDailyQuotes(quoteCount)
    if (q.length > 0) setQuote(q[0])
  }, [])

  if (!quote) return null
  return (
    <section className="hidden lg:block px-8 pt-8 pb-6 border-b border-zinc-700/60">
      <blockquote className="max-w-4xl">
        <p className="text-[26px] leading-snug text-amber-200"
          style={{ fontFamily: "var(--font-serif)", fontStyle: "italic" }}>
          &ldquo;{quote.text}&rdquo;
        </p>
        <footer className="mt-2 text-sm text-amber-400" style={{ fontFamily: "var(--font-serif)" }}>
          — {quote.author}
        </footer>
      </blockquote>
    </section>
  )
}
