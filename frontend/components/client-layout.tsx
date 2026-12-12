"use client"

import { usePathname } from "next/navigation"
import { AuthProvider } from "@/context/auth-context"
import TopNav from "@/components/top-nav"
import SideNav from "@/components/side-nav"
import QuoteBanner from "@/components/quote-banner"

// Teléfono/tablet: barra superior de siempre.
// Laptop (md+, desde 768px): menú lateral a la izquierda y la frase del día arriba del contenido.
export default function ClientLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const isLogin = pathname === "/login"

  return (
    <AuthProvider>
      {!isLogin && <div className="md:hidden"><TopNav /></div>}
      {!isLogin && <SideNav />}
      <main className={isLogin ? "min-h-screen" : "app-main min-h-screen"}>
        {!isLogin && <QuoteBanner />}
        {children}
      </main>
    </AuthProvider>
  )
}
