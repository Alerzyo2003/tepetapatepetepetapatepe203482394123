'use client'
import { useRef, useState } from 'react'
import type { Accion } from '@/lib/voz/interpretar'

export const textoAccion = (a: Accion) =>
  a.tipo === 'plantilla'
    ? `Plantilla ${a.plantilla}${a.piezas.length ? ` · pieza${a.piezas.length > 1 ? 's' : ''} ${a.piezas.join(', ')}` : ''}`
  : a.tipo === 'hallazgo'
    ? `${a.hallazgo} (odontograma)${a.piezas.length ? ` · pieza${a.piezas.length > 1 ? 's' : ''} ${a.piezas.join(', ')}` : ''}`
    : `${a.prestacion}${a.piezas.length ? ` · pieza${a.piezas.length > 1 ? 's' : ''} ${a.piezas.join(', ')}` : ''}${a.cara ? ` · cara ${a.cara}` : ''}`

// Voz → texto con el navegador (gratis). onParcial muestra lo que va entendiendo; onFinal envía.
export function useDictado(onParcial: (t: string) => void, onFinal: (t: string) => void) {
  const [escuchando, setEscuchando] = useState(false)
  const reco = useRef<any>(null)
  const soportado = typeof window !== 'undefined' && !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)
  const alternar = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SR) return
    if (escuchando) { reco.current?.stop(); return }
    const r = new SR()
    r.lang = 'es-CL'; r.interimResults = true; r.continuous = true
    let final = ''
    r.onresult = (e: any) => {
      let parcial = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) final += `${e.results[i][0].transcript} `
        else parcial += e.results[i][0].transcript
      }
      onParcial((final + parcial).trim())
    }
    r.onend = () => { setEscuchando(false); if (final.trim()) onFinal(final.trim()) }
    r.onerror = () => setEscuchando(false)
    reco.current = r
    setEscuchando(true)
    r.start()
  }
  return { soportado, escuchando, alternar }
}
