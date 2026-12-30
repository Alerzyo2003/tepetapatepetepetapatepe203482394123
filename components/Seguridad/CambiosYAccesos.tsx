'use client'
// Auditoría de fichas: qué se cambió o borró (con el texto anterior) y quién abrió cada ficha. Solo administración.
import { useEffect, useState } from 'react'
import { Loader2, Search } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { filtroPalabraPaciente } from '@/lib/busquedaPacientes'

const POR_PAGINA = 50
const TABLAS: Record<string, string> = {
  evoluciones: 'Evolución', antecedentes: 'Antecedente', paciente_consentimientos: 'Consentimiento', documentos_clinicos: 'Documento clínico',
  documentos_pacientes: 'Archivo', archivos_pacientes: 'Archivo', recetas: 'Receta', periodontogramas: 'Periodontograma', odontogramas: 'Odontograma',
  odontograma_dibujos: 'Odontograma', pacientes: 'Datos del paciente', presupuestos: 'Presupuesto', presupuesto_items: 'Prestación', rx_hallazgos: 'Hallazgos de radiografía',
}
const CAMPOS: Record<string, string> = {
  descripcion_procedimiento: 'Texto', observaciones: 'Observaciones', observacion: 'Observación', contenido: 'Contenido', estado: 'Estado', telefono: 'Teléfono', email: 'Correo',
  nombre: 'Nombre', apellido: 'Apellido', rut: 'RUT', fecha_nacimiento: 'Nacimiento', direccion: 'Dirección', prevision: 'Convenio', tramo_fonasa: 'Tramo Fonasa',
  no_recibir_avisos: 'No recibir avisos', observaciones_personales: 'Observaciones internas', indicaciones: 'Indicaciones', medicamentos: 'Medicamentos', progreso: 'Avance (%)',
  nombre_prestacion: 'Prestación', precio_pactado: 'Precio', diente_id: 'Pieza', cantidad: 'Cantidad', nombre_tratamiento: 'Nombre', aprobado: 'Aprobado', categoria: 'Tipo',
  titulo_documento: 'Título', nombre_consentimiento: 'Nombre', nombre_archivo: 'Archivo', titulo: 'Título', descripcion: 'Descripción', activo: 'Activo', motivo_deshabilitado: 'Motivo',
  hallazgos: 'Hallazgos', ia: 'Lectura de la IA', revisada: 'Revisada', tipo_rx: 'Tipo de radiografía',
}
const OCULTOS = /(^id$|_id$|^url_|^created_at$|^creado_|^fecha_registro$|^secciones$|^titular|^actualizado_(por|nombre|en)$)/

const enTexto = (v: any): string => {
  if (v === null || v === undefined || v === '') return '(vacío)'
  if (typeof v === 'boolean') return v ? 'Sí' : 'No'
  if (typeof v === 'object') return '(dibujo o datos)'
  const s = String(v)
  if (s.startsWith('data:image')) return '(imagen o firma)'
  // Las evoluciones y documentos se guardan con formato: aquí se muestra solo el texto
  const limpio = /<[a-z][\s\S]*>/i.test(s) ? new DOMParser().parseFromString(s, 'text/html').body.textContent || '' : s
  return limpio.length > 600 ? `${limpio.slice(0, 600)}…` : limpio
}
const camposVisibles = (o: any) => Object.keys(o || {}).filter(k => CAMPOS[k] || !OCULTOS.test(k))
const fechaHora = (iso: string) => new Date(iso).toLocaleString('es-CL', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export default function CambiosYAccesos({ vista }: { vista: 'cambios' | 'accesos' }) {
  const [filas, setFilas] = useState<any[]>([])
  const [pacientes, setPacientes] = useState<Record<string, string>>({})
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [hayMas, setHayMas] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const [aplicada, setAplicada] = useState('')
  const [soloAjenas, setSoloAjenas] = useState(false)

  useEffect(() => { const t = setTimeout(() => setAplicada(busqueda.trim()), 350); return () => clearTimeout(t) }, [busqueda])
  useEffect(() => { cargar(0) }, [vista, aplicada, soloAjenas]) // eslint-disable-line react-hooks/exhaustive-deps

  async function cargar(desde: number) {
    setCargando(true)
    setError('')
    try {
      const tabla = vista === 'cambios' ? 'ficha_historial' : 'ficha_accesos'
      let q = supabase.from(tabla).select('*').order(vista === 'cambios' ? 'ocurrido_en' : 'abierto_en', { ascending: false }).range(desde, desde + POR_PAGINA)
      if (vista === 'accesos' && soloAjenas) q = q.eq('es_su_paciente', false)
      if (aplicada.length > 2) {
        // Busca por paciente (nombre o RUT) o por quien lo hizo
        let qp = supabase.from('pacientes').select('id').limit(100)
        aplicada.split(/\s+/).map(p => filtroPalabraPaciente(p)).forEach(f => { if (f) qp = qp.or(f) })
        const { data: pacs } = await qp
        const ids = (pacs || []).map((p: any) => p.id)
        const nombre = `usuario_nombre.ilike."%${aplicada.replace(/["\\%]/g, '')}%"`
        q = q.or(ids.length ? `${nombre},paciente_id.in.(${ids.join(',')})` : nombre)
      }
      const { data, error } = await q
      if (error) throw error
      const nuevas = (data || []).slice(0, POR_PAGINA)
      setHayMas((data || []).length > POR_PAGINA)
      setFilas(prev => desde ? [...prev, ...nuevas] : nuevas)
      const faltan = Array.from(new Set(nuevas.map((f: any) => f.paciente_id).filter((id: string) => id && !pacientes[id])))
      if (faltan.length) {
        const { data: ps } = await supabase.from('pacientes').select('id, nombre, apellido').in('id', faltan)
        setPacientes(prev => ({ ...prev, ...Object.fromEntries((ps || []).map((p: any) => [p.id, `${p.nombre || ''} ${p.apellido || ''}`.trim()])) }))
      }
    } catch (e: any) {
      console.error('Auditoría de fichas:', e)
      setError('No se pudo cargar el registro. Intenta de nuevo.')
    } finally { setCargando(false) }
  }

  const nombrePaciente = (f: any) => pacientes[f.paciente_id] || (f.tabla === 'pacientes' && f.operacion === 'BORRAR' ? `${f.antes?.nombre || ''} ${f.antes?.apellido || ''}`.trim() : '') || 'Paciente'

  return (
    <section className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
      <div className="p-4 md:p-5 border-b border-slate-100 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input type="search" value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar por paciente, RUT o persona del equipo" aria-label="Buscar"
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-[#0596AF] focus:ring-4 focus:ring-[#0596AF]/15" />
        </div>
        {vista === 'accesos' && (
          <label className="flex items-center gap-2 text-sm font-semibold text-slate-600 cursor-pointer">
            <input type="checkbox" checked={soloAjenas} onChange={e => setSoloAjenas(e.target.checked)} className="w-4 h-4 accent-[#0596AF]" /> Solo doctores en fichas ajenas
          </label>
        )}
      </div>

      {error ? <p role="alert" className="p-10 text-center text-sm font-medium text-red-700">{error}</p>
        : !filas.length && cargando ? <div className="p-14 flex justify-center"><Loader2 className="animate-spin text-[#0596AF]" size={30} /></div>
        : !filas.length ? <p className="p-14 text-center text-sm text-slate-500">{aplicada || soloAjenas ? 'No hay registros con esa búsqueda.' : 'Todavía no hay registros.'}</p>
        : (
          <ul className="divide-y divide-slate-100">
            {filas.map(f => (
              <li key={f.id} className="px-4 md:px-5 py-4 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <p className="text-slate-600 min-w-0">
                    <b className="text-[#071B39]">{f.usuario_nombre || 'Sistema'}</b>{' '}
                    {vista === 'accesos' ? 'abrió la ficha de ' : f.operacion === 'BORRAR' ? <span className="font-semibold text-red-700">borró: </span> : 'cambió: '}
                    {vista === 'cambios' && <>{TABLAS[f.tabla] || f.tabla} de </>}
                    {pacientes[f.paciente_id] ? <a href={`/pacientes/${f.paciente_id}`} className="font-semibold text-[#047C91] hover:underline">{nombrePaciente(f)}</a> : <span className="font-semibold">{nombrePaciente(f)}</span>}
                  </p>
                  <time className="text-xs text-slate-500 whitespace-nowrap tabular-nums">{fechaHora(f.ocurrido_en || f.abierto_en)}</time>
                </div>
                {vista === 'accesos' && f.motivo && <p className="mt-1.5 text-slate-600"><span className="font-semibold text-[#8A5A00]">Motivo:</span> {f.motivo}</p>}
                {vista === 'cambios' && camposVisibles(f.antes).length > 0 && (
                  <details className="mt-1.5" open={f.operacion === 'EDITAR' && camposVisibles(f.antes).length <= 2}>
                    <summary className="cursor-pointer text-xs font-semibold text-[#047C91]">{f.operacion === 'BORRAR' ? 'Ver lo que decía' : 'Ver el cambio'}</summary>
                    <dl className="mt-2 space-y-3">
                      {camposVisibles(f.antes).filter(k => f.operacion === 'EDITAR' || enTexto(f.antes[k]) !== '(vacío)').map(k => (
                        <div key={k} className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                          <dt className="text-xs font-bold text-slate-500">{CAMPOS[k] || k.replace(/_/g, ' ')}</dt>
                          <dd className="mt-1 whitespace-pre-wrap break-words text-slate-700">
                            {f.operacion === 'EDITAR'
                              ? <><span className="block"><span className="font-semibold">Antes:</span> {enTexto(f.antes[k])}</span><span className="block mt-1"><span className="font-semibold">Después:</span> {enTexto(f.despues?.[k])}</span></>
                              : enTexto(f.antes[k])}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
      {hayMas && !error && (
        <div className="p-4 border-t border-slate-100 text-center">
          <button type="button" onClick={() => cargar(filas.length)} disabled={cargando} className="px-5 py-2.5 rounded-xl border border-slate-200 text-sm font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50">{cargando ? 'Cargando…' : 'Ver más'}</button>
        </div>
      )}
    </section>
  )
}
