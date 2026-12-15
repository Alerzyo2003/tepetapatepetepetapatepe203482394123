'use client'
// Botón para dictar texto con la voz (reconocimiento de voz del navegador: gratis, sin enviar audio a servidores propios).
// Cada frase reconocida se entrega con onTexto ya con mayúscula y puntuación dicha ("punto", "coma", "punto aparte").
import { useEffect, useRef, useState } from 'react'
import { Mic, MicOff } from 'lucide-react'

const PUNTUACION: [RegExp, string][] = [
  [/\s*\b(punto y aparte|punto aparte|nueva l[ií]nea|nuevo p[aá]rrafo)\b\s*/gi, '.\n'],
  [/\s*\bpunto y coma\b\s*/gi, '; '],
  [/\s*\bpunto\b\s*/gi, '. '],
  [/\s*\bcoma\b\s*/gi, ', '],
  [/\s*\bdos puntos\b\s*/gi, ': '],
]

// Ajusta lo dictado: puntuación dicha, mayúscula al inicio y después de un punto
export function limpiarDictado(t: string, inicioDeOracion: boolean) {
  let s = ' ' + t.trim() + ' '
  for (const [re, r] of PUNTUACION) s = s.replace(re, r)
  s = s.replace(/\s+([.,;:])/g, '$1').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').trim()
  s = s.replace(/([.\n]\s*)([a-záéíóúñ])/g, (_, a, b) => a + b.toUpperCase())
  if (inicioDeOracion) s = s.charAt(0).toUpperCase() + s.slice(1)
  return s
}

export default function BotonDictar({ onTexto, textoActual = '', className = '' }: {
  onTexto: (texto: string) => void
  textoActual?: string // para saber si va con mayúscula (inicio de oración)
  className?: string
}) {
  const [soportado, setSoportado] = useState(false)
  const [escuchando, setEscuchando] = useState(false)
  const [parcial, setParcial] = useState('')
  const recRef = useRef<any>(null)
  const seguirRef = useRef(false)
  const textoRef = useRef(textoActual)
  const onTextoRef = useRef(onTexto)
  useEffect(() => { textoRef.current = textoActual }, [textoActual])
  useEffect(() => { onTextoRef.current = onTexto }, [onTexto])

  useEffect(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SR) return
    setSoportado(true)
    const rec = new SR()
    rec.lang = 'es-CL'; rec.continuous = true; rec.interimResults = true
    rec.onresult = (e: any) => {
      let interino = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]
        if (r.isFinal) {
          const previo = textoRef.current.replace(/<[^>]*>/g, ' ').trim()
          const inicio = !previo || /[.!?\n]$/.test(previo)
          const limpio = limpiarDictado(r[0].transcript, inicio)
          if (limpio) onTextoRef.current(limpio)
        } else interino += r[0].transcript
      }
      setParcial(interino)
    }
    // El navegador corta solo tras un silencio: si el usuario no lo detuvo, se vuelve a encender
    rec.onend = () => { setParcial(''); if (seguirRef.current) { try { rec.start() } catch { /* ya activo */ } } else setEscuchando(false) }
    rec.onerror = (e: any) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { seguirRef.current = false; setEscuchando(false); alert('Permite el uso del micrófono en el navegador para dictar.') } }
    recRef.current = rec
    return () => { seguirRef.current = false; try { rec.stop() } catch { /* nada */ } }
  }, [])

  const alternar = () => {
    const rec = recRef.current
    if (!rec) return
    if (escuchando) { seguirRef.current = false; rec.stop(); setEscuchando(false) }
    else { seguirRef.current = true; try { rec.start() } catch { /* ya activo */ } setEscuchando(true) }
  }

  if (!soportado) return null
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <button type="button" onMouseDown={e => e.preventDefault()} onClick={alternar}
        title={escuchando ? 'Detener dictado' : 'Dictar con la voz (di "punto", "coma" o "punto aparte")'}
        className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-colors ${escuchando ? 'bg-red-500 text-white animate-pulse' : 'bg-blue-50 text-blue-600 hover:bg-blue-100'}`}>
        {escuchando ? <MicOff size={14} /> : <Mic size={14} />} {escuchando ? 'Detener' : 'Dictar'}
      </button>
      {escuchando && <span className="text-[11px] italic text-slate-400 truncate max-w-[220px]">{parcial || 'Escuchando…'}</span>}
    </span>
  )
}
