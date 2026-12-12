import type { LucideIcon } from "lucide-react"

export default function ComingSoon({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <div className="max-w-xl mx-auto px-6 py-16 text-center flex flex-col items-center gap-3">
      <div className="w-14 h-14 rounded-2xl bg-amber-400/15 text-amber-400 flex items-center justify-center">
        <Icon size={26} />
      </div>
      <h1 className="text-2xl font-extrabold tracking-tight text-zinc-100">{title}</h1>
      <p className="text-zinc-400">{text}</p>
      <span className="text-xs text-zinc-500 border border-zinc-700 rounded-full px-3 py-1">Próximamente</span>
    </div>
  )
}
