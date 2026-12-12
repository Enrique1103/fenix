"use client"

import { useEffect, useState } from "react"
import { getDailyQuotes, getSettings } from "@/lib/quote-utils"
import type { Quote as QuoteT } from "@/lib/quotes"
import { Quote } from "lucide-react"

// Frase del día en grande, arriba del contenido (solo laptop; en el teléfono
// la muestra la barra superior).
export default function QuoteBanner() {
  const [quote, setQuote] = useState<QuoteT | null>(null)

  useEffect(() => {
    const { quoteCount } = getSettings()
    const q = getDailyQuotes(quoteCount)
    if (q.length > 0) setQuote(q[0])
  }, [])

  if (!quote) return null
  return (
    <section className="hidden md:block px-8 pt-6">
      <blockquote className="flex items-start gap-4 rounded-2xl border border-amber-400/30 border-l-4 border-l-amber-400 bg-amber-400/[0.07] quote-box px-5 py-4">
        <span className="mt-1 w-9 h-9 shrink-0 rounded-xl bg-amber-400/15 text-amber-400 flex items-center justify-center">
          <Quote size={17} />
        </span>
        <div className="min-w-0">
          <p className="text-[22px] leading-snug text-zinc-100"
            style={{ fontFamily: "var(--font-serif)", fontStyle: "italic" }}>
            &ldquo;{quote.text}&rdquo;
          </p>
          <footer className="mt-1.5 text-sm text-amber-400">— {quote.author}</footer>
        </div>
      </blockquote>
    </section>
  )
}
