"use client"

import Link from "next/link"
import Image from "next/image"
import { usePathname } from "next/navigation"
import { Activity, CalendarDays, ListTodo, Target, Lightbulb, Map, NotebookPen, BarChart2, CalendarCheck, Settings, Sun, Moon } from "lucide-react"
import { useEffect, useState } from "react"
import { useAuth } from "@/context/auth-context"

// Menú lateral de la laptop (maqueta "Fénix en cada dispositivo").
const NAV_MAIN = [
  { href: "/",       icon: Activity,  label: "Hábitos" },
  { href: "/semana", icon: CalendarDays, label: "Semana" },
  { href: "/tareas", icon: ListTodo,  label: "Tareas"  },
  { href: "/goals",  icon: Target,    label: "Metas"   },
  { href: "/planes", icon: Map,       label: "Planes"  },
  { href: "/ideas",  icon: Lightbulb, label: "Ideas"   },
  { href: "/diario", icon: NotebookPen, label: "Diario" },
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
  const { user } = useAuth()
  const [theme, setTheme] = useState<"dark" | "light">("dark")

  useEffect(() => {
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
      className="hidden md:flex fixed inset-y-0 left-0 w-56 z-40 flex-col gap-1 px-3 py-5 border-r border-zinc-700/60"
      style={{ background: "var(--nav-bg)" }}
    >
      <div className="flex items-center gap-2.5 px-2 pb-5">
        <div className="w-9 h-9 rounded-full overflow-hidden shrink-0"
          style={{ boxShadow: "0 0 14px rgba(239,159,39,0.45)" }}>
          <Image src="/fenix-icon.png" alt="" width={36} height={36} unoptimized className="w-full h-full object-cover" />
        </div>
        <span className="text-lg font-extrabold tracking-tight text-zinc-100">Fénix</span>
      </div>

      {NAV_MAIN.map(n => <NavItem key={n.href} {...n} active={pathname === n.href || (n.href !== "/" && pathname.startsWith(n.href + "/"))} />)}

      <p className="px-3 pt-4 pb-1 text-xs font-medium text-zinc-500">Más</p>
      {NAV_MAS.map(n => <NavItem key={n.href} {...n} sub active={pathname === n.href} />)}

      <div className="mt-auto -mx-3 border-t border-zinc-700/60">
        <button
          onClick={toggleTheme}
          role="switch"
          aria-checked={theme === "light"}
          className="w-full flex items-center gap-2.5 px-6 py-3 text-[13px] text-zinc-400 hover:text-zinc-100"
        >
          {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
          <span className="flex-1 text-left">Tema claro</span>
          <span className={`w-9 h-5 rounded-full p-0.5 transition-colors ${theme === "light" ? "bg-amber-400" : "bg-zinc-700"}`}>
            <span className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${theme === "light" ? "translate-x-4" : ""}`} />
          </span>
        </button>
        {user && (
          <div className="flex items-center gap-2.5 px-6 py-3 border-t border-zinc-700/60">
            <span className="w-8 h-8 rounded-full bg-amber-400/15 text-amber-400 text-sm font-bold flex items-center justify-center shrink-0">
              {(user.email ?? "?").charAt(0).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1 text-[13px] text-zinc-300 truncate" title={user.email ?? ""}>
              {(user.email ?? "").split("@")[0]}
            </span>
          </div>
        )}
      </div>
    </aside>
  )
}
