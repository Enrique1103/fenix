"use client"

import Link from "next/link"
import Image from "next/image"
import { usePathname } from "next/navigation"
import { Activity, ListTodo, Target, Lightbulb, BarChart2, CalendarCheck, Settings, Sun, Moon } from "lucide-react"
import { useEffect, useState } from "react"
import { getDailyQuotes, getSettings } from "@/lib/quote-utils"
import { Quote } from "@/lib/quotes"

// Menú lateral de la laptop (maqueta "Fénix en cada dispositivo").
const NAV_MAIN = [
  { href: "/",       icon: Activity,  label: "Hábitos" },
  { href: "/tareas", icon: ListTodo,  label: "Tareas"  },
  { href: "/goals",  icon: Target,    label: "Metas"   },
  { href: "/ideas",  icon: Lightbulb, label: "Ideas"   },
]

const NAV_MAS = [
  { href: "/stats",    icon: BarChart2,     label: "Estadísticas"     },
  { href: "/revision", icon: CalendarCheck, label: "Revisión semanal" },
  { href: "/settings", icon: Settings,      label: "Ajustes"          },
]

function NavItem({ href, icon: Icon, label, active, sub }: {
  href: string; icon: typeof Activity; label: string; active: boolean; sub?: boolean
}) {
  return (
    <Link
      href={href}
      className={`flex items-center gap-2.5 rounded-xl transition-colors
        ${sub ? "px-3 py-2 text-[13px]" : "px-3 py-2.5 text-sm"}
        ${active
          ? "bg-amber-400/15 text-amber-400 font-semibold"
          : "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/60"}`}
    >
      <Icon size={sub ? 15 : 17} strokeWidth={active ? 2.4 : 1.8} />
      {label}
    </Link>
  )
}

export default function SideNav() {
  const pathname = usePathname()
  const [quote, setQuote] = useState<Quote | null>(null)
  const [theme, setTheme] = useState<"dark" | "light">("dark")

  useEffect(() => {
    const { quoteCount } = getSettings()
    const q = getDailyQuotes(quoteCount)
    if (q.length > 0) setQuote(q[0])
    setTheme((localStorage.getItem("fenix-theme") ?? "dark") as "dark" | "light")
  }, [])

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark"
    setTheme(next)
    localStorage.setItem("fenix-theme", next)
    document.documentElement.setAttribute("data-theme", next)
  }

  return (
    <aside
      className="hidden lg:flex fixed inset-y-0 left-0 w-56 z-40 flex-col gap-1 px-3 py-5 border-r border-zinc-700/60"
      style={{ background: "var(--nav-bg)" }}
    >
      <div className="flex items-center gap-2.5 px-2 pb-5">
        <div className="w-9 h-9 rounded-full overflow-hidden shrink-0"
          style={{ boxShadow: "0 0 14px rgba(239,159,39,0.45)" }}>
          <Image src="/fenix-icon.png" alt="" width={36} height={36} unoptimized className="w-full h-full object-cover" />
        </div>
        <span className="text-lg font-extrabold tracking-tight text-zinc-100">Fénix</span>
      </div>

      {NAV_MAIN.map(n => <NavItem key={n.href} {...n} active={pathname === n.href} />)}

      <p className="px-3 pt-4 pb-1 text-xs font-medium text-zinc-500">Más</p>
      {NAV_MAS.map(n => <NavItem key={n.href} {...n} sub active={pathname === n.href} />)}

      <div className="mt-auto flex flex-col gap-3">
        {quote && (
          <div className="px-2">
            <p className="text-[12px] text-amber-200/80 leading-snug line-clamp-4"
              style={{ fontFamily: "var(--font-serif)", fontStyle: "italic" }}>
              &ldquo;{quote.text}&rdquo;
            </p>
            <p className="text-[11px] text-amber-500/60 mt-1" style={{ fontFamily: "var(--font-serif)" }}>
              — {quote.author}
            </p>
          </div>
        )}
        <button
          onClick={toggleTheme}
          className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/60"
        >
          {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
          {theme === "dark" ? "Tema claro" : "Tema oscuro"}
        </button>
      </div>
    </aside>
  )
}
