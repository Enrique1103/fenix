"use client"

import { useSyncExternalStore } from "react"

const never = () => () => {}

/** Muestra el contenido solo en el navegador: lo que depende de la fecha de hoy no puede salir del servidor (otra hora, otra zona). */
export default function ClientOnly({ children }: { children: React.ReactNode }) {
  const ready = useSyncExternalStore(never, () => true, () => false)
  return ready ? children : null
}
