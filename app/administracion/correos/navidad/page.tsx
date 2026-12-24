'use client'
// Saludo de Navidad a los pacientes con cita en el último año. Envía mientras esta página esté abierta.
import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Loader2, Pause, Send } from 'lucide-react'
import { toast } from 'sonner'
import { enviarTandaNavidad, estadoNavidad, probarNavidad } from './actions'

type Estado = Awaited<ReturnType<typeof estadoNavidad>>
const n = (x: number) => x.toLocaleString('es-CL')

export default function NavidadPage() {
  const [e, setE] = useState<Estado | null>(null), [error, setError] = useState(''), [enviando, setEnviando] = useState(false), [aviso, setAviso] = useState(''), [para, setPara] = useState(''), [probando, setProbando] = useState(false), [probado, setProbado] = useState(false)
  const activo = useRef(false), reloj = useRef<any>(null)
  const cargar = useCallback(() => estadoNavidad().then(setE).catch(() => setError('No se pudo cargar. Esta página es solo para administración.')), [])
  useEffect(() => { cargar(); return () => { activo.current = false; clearTimeout(reloj.current) } }, [cargar])
  useEffect(() => { if (!enviando) return; const f = (x: BeforeUnloadEvent) => x.preventDefault(); window.addEventListener('beforeunload', f); return () => window.removeEventListener('beforeunload', f) }, [enviando])

  const pausar = (m = '') => { activo.current = false; clearTimeout(reloj.current); setEnviando(false); setAviso(m) }
  const tanda = async (fallos = 0) => {
    if (!activo.current) return
    const inicio = Date.now()
    let r: Awaited<ReturnType<typeof enviarTandaNavidad>>
    try { r = await enviarTandaNavidad() } catch {
      if (fallos >= 5) return pausar('Se cortó la conexión. Revisa el internet y vuelve a apretar enviar: sigue donde quedó.')
      reloj.current = setTimeout(() => tanda(fallos + 1), 60000); return
    }
    if ('pendiente' in r) setE(x => x && { ...x, ...(r as any) })
    if (r.detener) return pausar(r.detener)
    if ('pendiente' in r && r.pendiente === 0) return pausar('Listo: se envió a toda la lista.')
    if (activo.current) reloj.current = setTimeout(() => tanda(), Math.max(5000, 60000 - (Date.now() - inicio)))
  }
  const partir = () => {
    if (!e || !window.confirm(`Se enviará el saludo a ${n(e.pendiente)} pacientes, 3 por minuto. ¿Partimos?`)) return
    activo.current = true; setEnviando(true); setAviso(''); tanda()
  }
  const probar = async () => {
    setProbando(true); const r = await probarNavidad(para.trim()).catch(() => ({ ok: false, error: 'No se pudo enviar.' })); setProbando(false)
    if (r.ok) { setProbado(true); toast.success('Prueba enviada. Revisa tu correo.') } else toast.error(r.error || 'No se pudo enviar.')
  }

  if (error) return <p className="p-10 text-center font-semibold text-slate-600">{error}</p>
  if (!e) return <div className="grid place-items-center p-32"><Loader2 className="animate-spin text-[#0596AF]" size={32} /></div>
  const total = e.pendiente + e.enviado + e.error + e.enviando, hechos = total - e.pendiente, horas = e.pendiente / 180, bloqueado = !e.configurado || e.modoPrueba || e.terminado
  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 text-left sm:p-8">
      <div><h1 className="text-2xl font-bold text-slate-800">Saludo de Navidad</h1><p className="mt-1 text-sm font-medium text-slate-600">A los pacientes con una cita en el último año. Cada uno lo recibe por separado y una sola vez.</p></div>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <section className="rounded-3xl border border-slate-200 bg-white p-5"><h2 className="font-bold text-slate-800">1. Mándate una prueba</h2>
            <div className="mt-3 flex gap-2"><input type="email" aria-label="Tu correo" placeholder="tu@correo.cl" value={para} onChange={x => setPara(x.target.value)} className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700 outline-none focus:border-[#0596AF]" /><button type="button" onClick={probar} disabled={probando || !para || !e.configurado} className="min-h-11 rounded-xl border border-slate-300 px-4 text-sm font-bold text-slate-700 disabled:opacity-40">{probando ? 'Enviando…' : 'Enviar prueba'}</button></div>
            {probado && <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-emerald-700"><CheckCircle2 size={16} /> Revisa que haya llegado y no esté en spam.</p>}</section>
          <section className="rounded-3xl border border-slate-200 bg-white p-5"><h2 className="font-bold text-slate-800">2. Envía a los pacientes</h2>
            <div className="mt-4 h-3 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={hechos} aria-valuemax={total} aria-label="Avance"><div className="h-full rounded-full bg-[#0596AF] transition-all" style={{ width: `${total ? (hechos / total) * 100 : 0}%` }} /></div>
            <p className="mt-2 text-sm font-semibold text-slate-700">{n(e.enviado)} enviados · {n(e.pendiente)} faltan{e.error ? ` · ${n(e.error)} con error` : ''}{e.enviando && !enviando ? ` · ${n(e.enviando)} sin confirmar` : ''}</p>
            {e.pendiente > 0 && <p className="mt-1 text-sm font-medium text-slate-600">Salen 3 por minuto para no bloquear la casilla. Tarda unas {horas.toLocaleString('es-CL', { maximumFractionDigits: 1 })} horas.</p>}
            {enviando ? <button type="button" onClick={() => pausar('En pausa. Al volver a enviar, sigue donde quedó.')} className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 font-bold text-slate-700"><Pause size={18} /> Pausar</button>
              : <button type="button" onClick={partir} disabled={bloqueado || !probado || !e.pendiente} className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#047C91] font-bold text-white disabled:opacity-40"><Send size={18} /> {hechos ? 'Seguir enviando' : `Enviar a ${n(e.pendiente)} pacientes`}</button>}
            {!probado && !enviando && e.pendiente > 0 && <p className="mt-2 text-center text-xs font-medium text-slate-600">Primero envía la prueba.</p>}
            {enviando && <p className="mt-3 flex items-start gap-2 text-sm font-semibold text-[#036477]"><Loader2 size={16} className="mt-0.5 shrink-0 animate-spin" /> Enviando. Deja esta página abierta y el computador encendido, sin suspender.</p>}
            {(aviso || e.modoPrueba) && <p role="status" className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900"><AlertTriangle size={16} className="mt-0.5 shrink-0" /> <span className="min-w-0 break-words">{aviso || 'El correo está en modo prueba (CORREO_SOLO_A en Vercel): no se envía a pacientes.'}</span></p>}</section>
        </div>
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white"><p className="border-b border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700">Asunto: {e.asunto}</p><iframe title="Vista previa" srcDoc={e.html} sandbox="" className="h-[640px] w-full" /></section>
      </div>
    </div>
  )
}
