'use client'
// Elegir el escaneo STL del paciente y ubicar sus dientes (cinco toques por arcada)
import { useCallback, useEffect, useState } from 'react'
import { Box, Check, Loader2, Save, Undo2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { punto } from '@/lib/prestaciones/agregar'
import { descargarScanner, esSoloStl, guardarScanner, guardarVista, listarScanners, type ScannerGuardado } from '@/lib/scanner/guardar'
import { leerStl } from '@/lib/scanner/marcas'
import { supabase } from '@/lib/supabase'
import type { EscenaReal, Piezas, Punto } from '@/lib/boca3d/real'

export type Escaneo = { g: ScannerGuardado; mallas: Float32Array[]; piezas: Piezas }
const NOMBRES = ['la segunda muela de la derecha del paciente', 'el colmillo de la derecha', 'el diente central derecho', 'el colmillo de la izquierda', 'la segunda muela de la izquierda'], GUIA = { arriba: [17, 13, 11, 23, 27], abajo: [47, 43, 41, 33, 37] }
const bot = 'flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold disabled:opacity-50', borde = `${bot} border border-slate-300 bg-white text-slate-800 hover:border-[#0596AF]`, lleno = `${bot} bg-[#047C91] text-white hover:bg-[#036477]`

export default function PanelEscaneo({ pacienteId, abierto, abrir, piezas, ponerPiezas, escena, alUbicar }: { pacienteId: string; abierto: Escaneo | null; abrir: (e: Escaneo | null) => void; piezas: Piezas; ponerPiezas: (p: Piezas) => void; escena: EscenaReal | null; alUbicar: (x: boolean) => void }) {
  const [lista, setLista] = useState<ScannerGuardado[] | null>(null), [ocupado, setOcupado] = useState(''), [falla, setFalla] = useState('')
  const [guia, setGuia] = useState<{ arcada: 'arriba' | 'abajo'; puntos: Punto[]; malla: number } | null>(null), [corrige, setCorrige] = useState<number | null>(null), [cambios, setCambios] = useState(false)
  const cargar = useCallback(() => { setFalla(''); listarScanners(pacienteId).then(l => setLista(l.filter(esSoloStl))).catch(e => setFalla(e.message)) }, [pacienteId])
  useEffect(() => { cargar() }, [cargar])
  useEffect(() => { alUbicar(!!guia || !!corrige); return () => alUbicar(false) }, [guia, corrige, alUbicar])
  useEffect(() => {
    if (!escena) return
    escena.ponerMarcas(guia?.puntos || []); escena.soloMalla(guia && abierto!.mallas.length > 1 ? guia.malla : null)
    escena.alPunto = guia ? p => {
      const puntos = [...guia.puntos, p]; if (puntos.length < 5) { setGuia({ ...guia, puntos }); return }
      ponerPiezas({ ...piezas, ...escena.ubicar(guia.arcada === 'arriba', puntos) }); setGuia(null); setCambios(true); toast.success('Dientes ubicados', { description: 'Revisa los números. Si alguno quedó corrido, tócalo en la lista para moverlo.' })
    } : corrige ? p => { ponerPiezas({ ...piezas, [corrige]: p }); setCorrige(null); setCambios(true) } : null
    return () => { escena.alPunto = null }
  }, [escena, guia, corrige, piezas, ponerPiezas, abierto])
  const archivos = (abierto?.mallas || []).map((_, i) => String(abierto?.g.vista?.modelos?.[i]?.nombre || `Archivo ${i + 1}`))
  const partir = (arcada: 'arriba' | 'abajo') => { const i = archivos.findIndex(n => (arcada === 'arriba' ? /sup|max|upper|arriba/i : /inf|mand|lower|abajo/i).test(n)); setCorrige(null); setGuia({ arcada, puntos: [], malla: i >= 0 ? i : arcada === 'arriba' ? 0 : archivos.length - 1 }) }

  const elegir = async (g: ScannerGuardado) => {
    if (cambios && !window.confirm('Hay dientes ubicados sin guardar. ¿Seguir igual?')) return
    setOcupado('Abriendo'); setFalla('')
    try { const mallas: Float32Array[] = []; for (const a of await descargarScanner(g, setOcupado)) mallas.push(leerStl(await a.blob.arrayBuffer())); if (!mallas.length) throw new Error('El escaneo está vacío.'); setGuia(null); setCorrige(null); setCambios(false); abrir({ g, mallas, piezas: g.vista?.piezas || {} }) } catch (e: any) { setFalla(e?.message || 'No se pudo abrir.') } finally { setOcupado('') }
  }
  const subir = async (files: File[]) => {
    if (!files.length) return
    setOcupado('Leyendo'); setFalla('')
    try {
      for (const f of files) { if (!/\.stl$/i.test(f.name)) throw new Error('El archivo debe ser STL.'); if (f.size > 150 * 1024 * 1024) throw new Error('El archivo es demasiado grande. Expórtalo con menos resolución.'); leerStl(await f.arrayBuffer()) }
      const g = await guardarScanner(pacienteId, { id: `sin-serie-stl|${crypto.randomUUID()}`, paciente: '', fecha: '', total: 0, extension: 'stl', cortes: files.map(blob => ({ blob, sintaxis: '1.2.840.10008.1.2' })) }, files.length === 1 ? files[0].name.replace(/\.stl$/i, '') : 'Escaneo intraoral', { modelos: files.map(f => ({ nombre: f.name.replace(/\.stl$/i, '').slice(0, 60), visible: true })), lineas: [] }, setOcupado, () => true)
      toast.success('Escaneo guardado en la ficha'); cargar(); await elegir(g)
    } catch (e: any) { setFalla(e?.message || 'No se pudo guardar.') } finally { setOcupado('') }
  }
  const guardar = async () => {
    if (!abierto) return; setOcupado('Guardando')
    try { const { data } = await supabase.from('scanners').select('vista').eq('id', abierto.g.id).maybeSingle(); await guardarVista(abierto.g, { ...(data?.vista || abierto.g.vista || {}), piezas }); setCambios(false); cargar(); toast.success('Dientes guardados en el escaneo') } catch (e: any) { toast.error(e?.message || 'No se pudo guardar.') } finally { setOcupado('') }
  }
  const filas = (['arriba', 'abajo'] as const).map(a => [a, (a === 'arriba' ? [17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27] : [47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37]).filter(d => piezas[d])] as const), hay = Object.keys(piezas).length > 0

  if (guia) { const i = guia.puntos.length; return <div className="space-y-3">
    <div className="flex gap-1.5" aria-hidden="true">{NOMBRES.map((_, k) => <span key={k} className={`h-2 flex-1 rounded-full ${k < i ? 'bg-[#047C91]' : k === i ? 'bg-[#0596AF]/50' : 'bg-slate-200'}`} />)}</div>
    <div aria-live="polite" className="rounded-2xl bg-[#E6F6F9] p-4"><p className="text-xs font-bold text-[#036477]">Toque {i + 1} de 5 · arcada {guia.arcada === 'arriba' ? 'superior' : 'inferior'}</p><p className="mt-1 text-lg font-bold leading-snug text-slate-900">Toca {NOMBRES[i]} ({punto(GUIA[guia.arcada][i])})</p><p className="mt-1 text-sm font-medium text-slate-700">Toca el centro, por donde mastica. Si ese diente falta, toca el lugar donde iría.</p></div>
    {archivos.length > 1 && !i && <label className="block text-sm font-semibold text-slate-700">Archivo de la arcada {guia.arcada === 'arriba' ? 'superior' : 'inferior'}<select value={guia.malla} onChange={e => setGuia({ ...guia, malla: Number(e.target.value) })} className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-medium text-slate-900">{archivos.map((n, k) => <option key={k} value={k}>{n}</option>)}</select></label>}
    <p className="text-sm font-medium text-slate-600">Arrastra para girar y usa dos dedos o la rueda para acercar.</p>
    <button type="button" disabled={!i} onClick={() => setGuia({ ...guia, puntos: guia.puntos.slice(0, -1) })} className={borde}><Undo2 size={16} /> Deshacer último toque</button><button type="button" onClick={() => setGuia(null)} className="min-h-11 w-full text-sm font-bold text-slate-700 underline">Cancelar</button></div> }

  return <div className="space-y-4">
    {falla && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-800">{falla}</p>}
    {abierto && <>
      <p className="flex items-center gap-2 text-sm font-bold text-slate-900"><Box size={17} className="shrink-0 text-[#047C91]" /><span className="min-w-0 break-words">{abierto.g.nombre}</span></p>
      {!hay && <p className="text-sm font-medium text-slate-700">Para poner prestaciones sobre estos dientes, la app necesita saber cuál es cuál. Son cinco toques por arcada y se hace una sola vez.</p>}
      <div className="grid gap-2">{filas.map(([a, l]) => <button key={a} type="button" disabled={!escena} onClick={() => partir(a)} className={l.length ? borde : lleno}>{l.length ? <Check size={16} className="text-emerald-700" /> : null}{l.length ? 'Volver a ubicar' : 'Ubicar'} arcada {a === 'arriba' ? 'superior' : 'inferior'}</button>)}</div>
      {hay && <div><h3 className="text-sm font-bold text-slate-800">Corregir un diente</h3><p className="text-sm font-medium text-slate-600">{corrige ? `Ahora toca en el escaneo dónde va el ${punto(corrige)}.` : 'Elige el número y toca su lugar en el escaneo.'}</p>
        {filas.map(([a, l]) => l.length > 0 && <div key={a} className="mt-2 flex flex-wrap gap-1.5">{l.map(d => <button key={d} type="button" aria-pressed={corrige === d} aria-label={`Corregir pieza ${punto(d)}`} onClick={() => setCorrige(c => c === d ? null : d)} className={`min-h-10 min-w-11 rounded-lg border text-sm font-bold ${corrige === d ? 'border-[#0596AF] bg-[#047C91] text-white' : 'border-slate-200 text-slate-700 hover:border-[#0596AF]'}`}>{punto(d)}</button>)}</div>)}</div>}
      {cambios && <button type="button" onClick={guardar} disabled={!!ocupado} className={lleno}>{ocupado ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Guardar ubicación</button>}
      <button type="button" onClick={() => { if (!cambios || window.confirm('Hay dientes ubicados sin guardar. ¿Volver al modelo igual?')) { setCambios(false); abrir(null) } }} className={borde}>Volver al modelo general</button></>}
    <div className={abierto ? 'border-t border-slate-200 pt-4' : ''}><h3 className="text-sm font-bold text-slate-800">{abierto ? 'Otros escaneos' : 'La boca real del paciente'}</h3>
      {!abierto && <p className="mt-1 text-sm font-medium text-slate-600">Usa su escaneo intraoral (STL) para marcar y mostrar las prestaciones sobre sus propios dientes.</p>}
      {!lista && !falla && <p role="status" className="flex items-center gap-2 py-4 text-sm font-semibold text-slate-600"><Loader2 size={16} className="animate-spin" /> Buscando escaneos</p>}
      {lista && <ul className="mt-2 space-y-2">{lista.filter(g => g.id !== abierto?.g.id).map(g => <li key={g.id}><button type="button" disabled={!!ocupado} onClick={() => elegir(g)} className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-slate-200 px-3 text-left hover:border-[#0596AF] disabled:opacity-50"><Box size={18} className="shrink-0 text-[#047C91]" /><span className="min-w-0"><b className="block truncate text-sm text-slate-900">{g.nombre}</b><span className="block text-xs font-medium text-slate-600">{new Date(g.creado_en).toLocaleDateString('es-CL')}{g.vista?.piezas && Object.keys(g.vista.piezas).length ? ' · dientes ubicados' : ''}</span></span></button></li>)}</ul>}
      {lista && !lista.length && !abierto && <p className="mt-2 rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm font-medium text-slate-600">Este paciente no tiene escaneos STL guardados.</p>}
      <label className={`${borde} mt-3 cursor-pointer ${ocupado ? 'pointer-events-none opacity-60' : ''}`}>{ocupado ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />} {ocupado || 'Subir STL'}<input type="file" accept=".stl" multiple className="sr-only" onChange={e => { subir(Array.from(e.target.files || [])); e.target.value = '' }} /></label>
      <p className="mt-2 text-xs font-medium text-slate-600">Si vienen dos archivos (superior e inferior), súbelos juntos. Revisa que sean de este paciente: el STL no trae nombre.</p></div>
  </div>
}
