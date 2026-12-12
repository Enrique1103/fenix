"use client"

import { usePathname } from "next/navigation"
import { AuthProvider } from "@/context/auth-context"
import TopNav from "@/components/top-nav"
import SideNav from "@/components/side-nav"
import TodayPanel from "@/components/today-panel"

// Teléfono/tablet: barra superior de siempre.
// Laptop (lg+): menú lateral a la izquierda y Hoy fijo a la derecha.
export default function ClientLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const isLogin = pathname === "/login"

  return (
    <AuthProvider>
      {!isLogin && <div className="lg:hidden"><TopNav /></div>}
      {!isLogin && <SideNav />}
      {!isLogin && <TodayPanel />}
      <main className={isLogin ? "min-h-screen" : "app-main min-h-screen"}>
        {children}
      </main>
    </AuthProvider>
  )
}
