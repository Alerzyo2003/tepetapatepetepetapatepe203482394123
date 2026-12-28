'use client'
import { useState, useEffect, useMemo, useCallback } from 'react'
import { useParams } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { 
  Loader2, ChevronLeft, X, User, Baby, 
  Trash2, Info, CalendarDays, EyeOff, Settings, CheckCircle2, ChevronRight, Activity, Stethoscope, Box
} from 'lucide-react'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import { toast } from 'sonner'
import dynamic from 'next/dynamic'
import { bocaDelPaciente, marcarHallazgo } from '@/lib/boca3d/estado'
import { cargarCatalogo, guardarPrestacion, punto, type Donde } from '@/lib/prestaciones/agregar'
import { DienteDibujo, IconoZona, type ElementoPieza, LogoTratamiento } from '@/components/DienteDibujo'

const Odontograma3D = dynamic(() => import('@/components/Boca3D/Odontograma3D'), { ssr: false })

// DENTICIÓN PERMANENTE
const c1 = [18, 17, 16, 15, 14, 13, 12, 11];
const c2 = [21, 22, 23, 24, 25, 26, 27, 28];
const c3 = [48, 47, 46, 45, 44, 43, 42, 41];
const c4 = [31, 32, 33, 34, 35, 36, 37, 38];

// DENTICIÓN TEMPORAL
const t1 = [55, 54, 53, 52, 51];
const t2 = [61, 62, 63, 64, 65];
const t3 = [85, 84, 83, 82, 81];
const t4 = [71, 72, 73, 74, 75];

const PREEXISTENCIAS_LISTA = [
  "Corona", "Corona provisoria", "Endodoncia", "Restauración", "Implante", "Perno muñon",
  "Prótesis removible", "Amalgama", "Sellante", "Ausente"
];

const LESIONES_LISTA = [
  "Caries", "Infección Pulpar", "Fractura", "Movilidad", "Residuo Radicular", "Erosión", "Atrición", "Abfracción", 
  "Corona (mal estado)", "Corona provisoria (mal estado)", "Perno muñon (mal estado)", 
  "Restauración (mal estado)", "Amalgama (mal estado)", "Implante (mal estado)", "Endodoncia (mal estado)", "Otro"
];

const obtenerDientesPorZona = (zona: string, temporal: boolean): number[] => {
  if (zona === 'Arcada Superior') return temporal ? [...t1, ...t2] : [...c1, ...c2];
  if (zona === 'Arcada Inferior') return temporal ? [...t3, ...t4] : [...c3, ...c4];
  if (!temporal) {
    if (zona === 'Sextante 1') return [18, 17, 16, 15, 14];
    if (zona === 'Sextante 2') return [13, 12, 11, 21, 22, 23];
    if (zona === 'Sextante 3') return [24, 25, 26, 27, 28];
    if (zona === 'Sextante 4') return [38, 37, 36, 35, 34];
    if (zona === 'Sextante 5') return [33, 32, 31, 41, 42, 43];
    if (zona === 'Sextante 6') return [44, 45, 46, 47, 48];
  } else {
    if (zona === 'Sextante 1') return [55, 54];
    if (zona === 'Sextante 2') return [53, 52, 51, 61, 62, 63];
    if (zona === 'Sextante 3') return [64, 65];
    if (zona === 'Sextante 4') return [75, 74];
    if (zona === 'Sextante 5') return [73, 72, 71, 81, 82, 83];
    if (zona === 'Sextante 6') return [84, 85];
  }
  return [];
}

export default function OdontogramaHistorialPage() {
  const params = useParams()
  const pacienteId = params?.id as string
  
  const [cargando, setCargando] = useState(true)
  const [dentadura, setDentadura] = useState<Record<string, any>>({})
  const [todosLosTratamientos, setTodosLosTratamientos] = useState<any[]>([])
  const [historial, setHistorial] = useState<any[]>([])
  const [vistaTemporal, setVistaTemporal] = useState(false) 
  const [ver3D, setVer3D] = useState(false)
  // Para agregar desde el 3D: planes abiertos del paciente y lo que ya tiene el plan elegido
  const [planes, setPlanes] = useState<{ id: string; nombre: string; secciones: string[]; items: any[] }[]>([])
  const [plan, setPlan] = useState('')
  const [aux, setAux] = useState<{ catalogo: Record<string, any[]>; profesionales: any[]; labs: any[] } | null>(null)
  const [profesional, setProfesional] = useState('')
  const [seccion, setSeccion] = useState('Plan General')
  const planActual = planes.find(p => p.id === plan)
  const boca3D = useMemo(() => {
    const vistos = new Set(todosLosTratamientos.map(t => t.id))
    return bocaDelPaciente(dentadura, [...todosLosTratamientos, ...(planActual?.items || []).filter(i => !vistos.has(i.id))], h => LESIONES_LISTA.some(l => l.toLowerCase() === h.toLowerCase()) || h.toLowerCase().includes('mal estado'), z => [...obtenerDientesPorZona(z, false), ...obtenerDientesPorZona(z, true)])
  }, [dentadura, todosLosTratamientos, planActual])
  // El catálogo se carga solo al abrir "Agregar"
  const cargarParaAgregar = useCallback(async () => {
    if (aux) return
    const [{ porCategoria }, profs, labs, { data: { session } }] = await Promise.all([cargarCatalogo(), supabase.from('profesionales').select('id, user_id, nombre, apellido').eq('activo', true), supabase.from('laboratorio_prestaciones').select('laboratorio_id, nombre_prestacion, costo_clinica'), supabase.auth.getSession()])
    setAux({ catalogo: porCategoria, profesionales: profs.data || [], labs: labs.data || [] })
    if (session?.user && profs.data?.some(p => p.user_id === session.user.id)) setProfesional(a => a || session.user.id)
  }, [aux])
  const agregar3D = async (prestacion: any, donde: Donde) => {
    const r = await guardarPrestacion({ plan, prestacion, seccion, profesional, donde, labPrests: aux?.labs || [] })
    if (!r) { toast.error('No se pudo agregar la prestación'); return false }
    setPlanes(l => l.map(p => p.id === plan ? { ...p, items: [...p.items, ...r.items] } : p))
    toast.success(`Agregada al plan ${planActual?.nombre || ''}`); return true
  }
  const marcar3D = async (tipo: string, dientes: number[], caras: string[]) => {
    const ok = await guardarEnBD(marcarHallazgo(dentadura, tipo, dientes, caras), tipo === 'Sano' || tipo === 'Ausente' ? `MARCAR_DIENTE_${tipo.toUpperCase()}` : 'MODIFICAR_HALLAZGO_ODONTOGRAMA', `Se aplicó '${tipo}' en Pieza ${dientes.join(', ')}${caras.length ? ` (Cara ${caras.join(', ')})` : ''}`)
    if (ok) toast.success(tipo === 'Sano' ? 'Marcado como sano' : `Registrado: ${tipo}`)
    return ok
  }
  const cerrar3D = useCallback(() => setVer3D(false), [])
  const [verInfoElemento, setVerInfoElemento] = useState<number | string | null>(null)
  
  // ESTADOS PARA AUDITORÍA
  const [sessionUser, setSessionUser] = useState<any>(null)
  const [sessionUserProfile, setSessionUserProfile] = useState<any>(null)

  const [menuContextual, setMenuContextual] = useState<{ x: number, y: number, diente: number | null, cara?: string, zona?: string, lado: 'derecha' | 'izquierda' } | null>(null)
  const [vistaMenu, setVistaMenu] = useState<'principal' | 'preexistencias' | 'lesiones'>('principal')

  useEffect(() => {
    if (pacienteId) {
      obtenerUsuario()
      fetchDatosOdontograma()
    }
  }, [pacienteId])

  async function obtenerUsuario() {
    const { data: { user } } = await supabase.auth.getUser()
    setSessionUser(user)
    if (user) {
      const { data: profile } = await supabase.from('perfiles').select('nombre_completo, rol, rut').eq('id', user.id).single();
      if (profile) setSessionUserProfile(profile);
    }
  }

  // FUNCIÓN CENTRAL DE AUDITORÍA
  const registrarAuditoria = async (accion: string, registroId: string, datosAnteriores: any, datosNuevos: any, detalles: string) => {
    try {
      await supabase.from('auditoria_clinica').insert([{
        usuario_id: sessionUser?.id,
        accion,
        tabla: 'odontogramas',
        detalles,
        paciente_id: pacienteId,
        registro_afectado_id: registroId,
        user_agent: window.navigator.userAgent,
        rut_usuario: sessionUserProfile?.rut || null,
        nombre_usuario: sessionUserProfile?.nombre_completo || sessionUser?.email || 'Sistema',
        rol_al_momento: sessionUserProfile?.rol || null,
        datos_anteriores: datosAnteriores,
        datos_nuevos: datosNuevos
      }]);
    } catch (error) {
      console.error("No se pudo registrar la auditoría:", error);
    }
  };

  async function fetchDatosOdontograma() {
    setCargando(true)
    try {
      const { data: odontoData } = await supabase.from('odontogramas').select('dentadura').eq('paciente_id', pacienteId).maybeSingle();
      if (odontoData?.dentadura) {
          const rawData = typeof odontoData.dentadura === 'string' ? JSON.parse(odontoData.dentadura) : odontoData.dentadura;
          setDentadura(rawData);
          generarHistorialDesdeDentadura(rawData);
      }
      const { data: presupuestos } = await supabase.from('presupuestos').select('id, nombre_tratamiento, estado, secciones, created_at').eq('paciente_id', pacienteId).order('created_at', { ascending: false });
      if (presupuestos?.length) {
          const { data: allItems } = await supabase
            .from('presupuesto_items')
            .select(`*, progreso, prestaciones:prestacion_id("Nombre Accion", "Nombre", icono_tipo)`)
            .in('presupuesto_id', presupuestos.map(p => p.id))
            .neq('estado', 'cancelada');

          if (allItems) {
            const abiertos = presupuestos.filter(p => !String(p.estado || '').toLowerCase().includes('finalizado')).map(p => {
              const items = allItems.filter(i => i.presupuesto_id === p.id)
              let guardadas: any = p.secciones; try { if (typeof guardadas === 'string') guardadas = JSON.parse(guardadas) } catch { guardadas = [] }
              const fases = items.map(i => String(i.observacion || i.nombre_prestacion || '').match(/\| *Fase: *([^|]+)/)?.[1]?.trim()).filter(Boolean)
              return { id: p.id, nombre: `${p.nombre_tratamiento || 'Plan sin nombre'} (${new Date(p.created_at).toLocaleDateString('es-CL')})`, secciones: [...new Set(['Plan General', ...(Array.isArray(guardadas) ? guardadas : []), ...fases])] as string[],
                items: items.map(i => ({ ...i, estado: ['realizado', 'atendido', 'terminado', 'completado', 'finalizado'].includes(String(i.estado || '').toLowerCase()) ? 'realizado' : 'pendiente', display_nombre: (i.prestaciones?.["Nombre Accion"] || i.prestaciones?.["Nombre"] || i.nombre_prestacion || i.observacion || "Tto").split('|')[0].trim() })) }
            })
            setPlanes(abiertos)
            if (abiertos.length === 1) setPlan(abiertos[0].id)
            const tratamientosIniciados = allItems.filter(i => {
                const est = String(i.estado || 'pendiente').toLowerCase();
                const finalizado = ['realizado', 'atendido', 'terminado', 'completado', 'finalizado'].includes(est);
                const enProgreso = ['en proceso', 'iniciado'].includes(est) || (i.progreso && Number(i.progreso) > 0);
                
                return finalizado || enProgreso;
            });

            const tratamientosMapeados = tratamientosIniciados.map(i => {
              const estadoNormalizado = String(i.estado || 'pendiente').toLowerCase();
              const estadoFinal = ['realizado', 'atendido', 'terminado', 'completado', 'finalizado'].includes(estadoNormalizado) ? 'realizado' : 'pendiente';
              const displayName = (i.prestaciones?.["Nombre Accion"] || i.prestaciones?.["Nombre"] || i.nombre_prestacion || i.observacion || "Tto").split('|')[0].trim();
              return { ...i, estado: estadoFinal, display_nombre: displayName };
            });
            setTodosLosTratamientos(tratamientosMapeados);
          }
      }
    } catch (e) { console.error(e) } finally { setCargando(false) }
  }

  const generarHistorialDesdeDentadura = (estadoDentadura: Record<string, any>) => {
      let historialArmado: any[] = [];
      const fechaActualStr = new Date().toLocaleDateString('es-CL');
      Object.entries(estadoDentadura).forEach(([pieza, datos]) => {
          if (datos.hallazgos) datos.hallazgos.forEach((h: string) => historialArmado.push({ idUnico: `${pieza}-h-${h}`, fecha: fechaActualStr, pieza, caras: 'General', estado: LESIONES_LISTA.includes(h) ? 'Lesión' : 'Preexistencia', tipo: h, esManual: true }));
          if (datos.caras) Object.entries(datos.caras).forEach(([cara, cond]) => { if (cond) historialArmado.push({ idUnico: `${pieza}-c-${cara}-${cond}`, fecha: fechaActualStr, pieza, caras: `Cara ${cara}`, estado: LESIONES_LISTA.includes(String(cond)) ? 'Lesión' : 'Preexistencia', tipo: String(cond), esManual: true }); });
      });
      setHistorial(historialArmado.reverse());
  }

  const historialCombinado = useMemo(() => {
      let filas = [...historial];
      todosLosTratamientos.forEach(t => {
          const estadoFinal = t.estado === 'realizado' ? 'Realizado' : 'En Proceso';
          filas.push({ idUnico: `tto-${t.id}`, fecha: new Date(t.created_at || new Date()).toLocaleDateString('es-CL'), pieza: t.zona || t.diente_id || 'General', caras: t.cara || '-', estado: estadoFinal, tipo: t.display_nombre, esManual: false });
      });
      return filas.sort((a, b) => new Date(b.fecha.split('/').reverse().join('-')).getTime() - new Date(a.fecha.split('/').reverse().join('-')).getTime());
  }, [historial, todosLosTratamientos]);

  const handleContextMenu = (e: React.MouseEvent, diente: number | null, cara?: string, zona?: string) => {
    e.preventDefault(); e.stopPropagation();
    const container = document.getElementById('odontograma-historial');
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const lado: 'derecha' | 'izquierda' = e.clientX + 300 > window.innerWidth ? 'izquierda' : 'derecha';
    setMenuContextual({ x: e.clientX - rect.left, y: e.clientY - rect.top, diente, cara, zona, lado });
    setVistaMenu('principal');
  };

  // ACTUALIZACIÓN DE GUARDADO CON AUDITORÍA
  const guardarEnBD = async (nuevoEstado: any, accionLog: string, detallesLog: string) => {
      const { data, error } = await supabase
        .from('odontogramas')
        .upsert({ paciente_id: pacienteId, dentadura: nuevoEstado }, { onConflict: 'paciente_id' })
        .select();
        
      if (!error) { 
        setDentadura(nuevoEstado); 
        generarHistorialDesdeDentadura(nuevoEstado); 
        
        // Registrar en Auditoría si se guardó correctamente
        if (data && data.length > 0) {
            await registrarAuditoria(
                accionLog,
                data[0].id,
                { dentadura: dentadura }, // El estado actual antes del cambio
                { dentadura: nuevoEstado }, // El nuevo estado
                detallesLog
            );
        }
      } else {
        toast.error("Error al actualizar el odontograma");
      }
      return !error;
  }

  const aplicarHallazgo = async (tipo: string) => {
    if (!menuContextual) return;
    let nuevoEstado = { ...dentadura };
    const teeth = menuContextual.zona ? obtenerDientesPorZona(menuContextual.zona, vistaTemporal) : [menuContextual.diente!];

    teeth.forEach(d => {
        const dId = d.toString();
        if (!nuevoEstado[dId]) nuevoEstado[dId] = { hallazgos: [], caras: {} };
        if (menuContextual.cara) {
            nuevoEstado[dId].caras[menuContextual.cara] = (nuevoEstado[dId].caras[menuContextual.cara] === tipo) ? null : tipo;
        } else {
            if (tipo === 'Sano') { nuevoEstado[dId].hallazgos = []; nuevoEstado[dId].caras = {}; }
            else if (tipo === 'Ausente') nuevoEstado[dId].hallazgos = ['Ausente'];
            else {
                const existen = (nuevoEstado[dId].hallazgos || []).filter((h:string) => h !== 'Sano' && h !== 'Ausente');
                nuevoEstado[dId].hallazgos = existen.includes(tipo) ? existen.filter((h:string) => h !== tipo) : [...existen, tipo];
            }
        }
    });

    const objetivoStr = menuContextual.zona || `Pieza ${menuContextual.diente}${menuContextual.cara ? ` (Cara ${menuContextual.cara})` : ''}`;
    const accionStr = (tipo === 'Sano' || tipo === 'Ausente') ? `MARCAR_DIENTE_${tipo.toUpperCase()}` : 'MODIFICAR_HALLAZGO_ODONTOGRAMA';
    const detallesStr = `Se aplicó '${tipo}' en ${objetivoStr}`;

    guardarEnBD(nuevoEstado, accionStr, detallesStr);
    setMenuContextual(null);
  }

  const eliminarRegistroManual = async (reg: any) => {
      let nuevoEstado = { ...dentadura };
      const dId = reg.pieza.toString();
      if (reg.caras.includes('Cara')) {
        delete nuevoEstado[dId].caras[reg.caras.replace('Cara ', '')];
      } else {
        nuevoEstado[dId].hallazgos = nuevoEstado[dId].hallazgos.filter((h:string) => h !== reg.tipo);
      }
      
      guardarEnBD(
        nuevoEstado, 
        'ELIMINAR_HALLAZGO_ODONTOGRAMA', 
        `Se eliminó el hallazgo '${reg.tipo}' en Pieza ${reg.pieza} (${reg.caras})`
      );
  }

  if (cargando) return (
    <div className="h-screen flex flex-col items-center justify-center gap-4">
      <Loader2 className="animate-spin text-blue-600" size={45} />
      <p className="text-[10px] font-bold text-slate-400 tracking-wide">Cargando Odontograma Histórico...</p>
    </div>
  )

  return (
    <div className="min-h-screen sm:p-6 md:p-10 font-sans text-left pb-24" onClick={() => setMenuContextual(null)}>
      <div className="max-w-7xl mx-auto space-y-6 sm:space-y-8">
        
        {/* HEADER / NAVEGACIÓN */}
        <div className="flex flex-col sm:flex-row gap-3 justify-between sm:items-center bg-white p-4 sm:p-6 rounded-[1.25rem] shadow-sm border border-slate-200/80">
            <Link href={`/pacientes/${pacienteId}`} className="group inline-flex items-center gap-2 font-bold text-[10px] text-slate-500 tracking-wide hover:text-blue-600 transition-all bg-slate-100/80 px-4 py-2.5 rounded-xl shadow-sm border border-slate-200/60">
              <ChevronLeft size={16} className="group-hover:-translate-x-1 transition-transform"/> Volver a la ficha
            </Link>
            
            <div className="flex bg-slate-100/80 backdrop-blur-md rounded-2xl shadow-sm border border-slate-200/60 p-1.5 [&>button]:flex-1 [&>button]:justify-center sm:[&>button]:flex-none">
                <button onClick={() => setVistaTemporal(false)} className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-[10px] font-bold transition-all ${!vistaTemporal ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}>Permanente</button>
                <button onClick={() => setVistaTemporal(true)} className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-[10px] font-bold transition-all ${vistaTemporal ? 'bg-white text-purple-600 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}>Temporal</button>
            </div>
        </div>

        {/* ODONTOGRAMA VISUAL */}
        <section id="odontograma-historial" className="bg-white p-4 sm:p-8 md:p-12 rounded-[1.25rem] sm:rounded-3xl shadow-sm border border-slate-200/80 overflow-visible relative">
          <div className="flex flex-wrap items-center gap-3 mb-8 text-blue-600 border-b border-slate-100 pb-6">
            <div className="bg-blue-50 p-2.5 rounded-2xl shadow-inner">
              <Stethoscope size={22} strokeWidth={2.5}/>
            </div>
            <div>
              <h2 className="text-xl font-bold uppercase tracking-tight text-slate-800">Odontograma Histórico</h2>
              <p className="text-[10px] font-bold text-slate-400 tracking-wide mt-0.5">Tratamientos Iniciados y Realizados</p>
            </div>
            <button type="button" onClick={() => setVer3D(true)} className="ml-auto flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-[#047C91] px-4 text-sm font-bold text-white hover:bg-[#036477]"><Box size={17} /> <span>Ver en 3D</span></button>
            {ver3D && <Odontograma3D pacienteId={pacienteId} boca={boca3D} temporal={vistaTemporal} onCerrar={cerrar3D} alAbrirAgregar={cargarParaAgregar} agregar={{
              catalogo: aux?.catalogo || null, profesionales: aux?.profesionales || [], profesional, alProfesional: setProfesional, secciones: planActual?.secciones || ['Plan General'], seccion, alSeccion: setSeccion,
              planes, plan, alPlan: id => { setPlan(id); setSeccion('Plan General') }, crearPlan: `/pacientes/${pacienteId}/tratamientos`, verPrecios: true, lesiones: LESIONES_LISTA, previos: PREEXISTENCIAS_LISTA, agregar: agregar3D, marcar: marcar3D }} />}
          </div>

          {/* En celular los dientes no caben: se desliza de lado */}
          <p className="sm:hidden text-center text-[9px] font-bold tracking-wide text-slate-400 mb-1">Desliza para ver todas las piezas →</p>
          <div className="overflow-x-auto">
          <div className="flex flex-col items-center gap-6 sm:gap-8 py-4 min-w-max w-max mx-auto">
            <div className="flex gap-4 sm:gap-6">
              <div className="flex gap-0.5 sm:gap-1 border-r border-slate-200 pr-4 sm:pr-6">
                {(!vistaTemporal ? c1 : t1).map(id => <DienteVisual key={id} id={id} seleccionado={false} onSelect={()=>{}} estadoDiente={dentadura[id.toString()]} itemsDiente={todosLosTratamientos.filter(t => String(t.diente_id) === String(id))} onContextMenu={(e:any) => handleContextMenu(e, id)} onFaceClick={(e:any, c:string) => handleContextMenu(e, id, c)} abrirPanelAgregar={()=>{}} />)}
              </div>
              <div className="flex gap-0.5 sm:gap-1">
                {(!vistaTemporal ? c2 : t2).map(id => <DienteVisual key={id} id={id} seleccionado={false} onSelect={()=>{}} estadoDiente={dentadura[id.toString()]} itemsDiente={todosLosTratamientos.filter(t => String(t.diente_id) === String(id))} onContextMenu={(e:any) => handleContextMenu(e, id)} onFaceClick={(e:any, c:string) => handleContextMenu(e, id, c)} abrirPanelAgregar={()=>{}} />)}
              </div>
            </div>
            <div className="flex gap-4 sm:gap-6">
              <div className="flex gap-0.5 sm:gap-1 border-r border-slate-200 pr-4 sm:pr-6">
                {(!vistaTemporal ? c3 : t3).map(id => <DienteVisual key={id} id={id} invert seleccionado={false} onSelect={()=>{}} estadoDiente={dentadura[id.toString()]} itemsDiente={todosLosTratamientos.filter(t => String(t.diente_id) === String(id))} onContextMenu={(e:any) => handleContextMenu(e, id)} onFaceClick={(e:any, c:string) => handleContextMenu(e, id, c)} abrirPanelAgregar={()=>{}} />)}
              </div>
              <div className="flex gap-0.5 sm:gap-1">
                {(!vistaTemporal ? c4 : t4).map(id => <DienteVisual key={id} id={id} invert seleccionado={false} onSelect={()=>{}} estadoDiente={dentadura[id.toString()]} itemsDiente={todosLosTratamientos.filter(t => String(t.diente_id) === String(id))} onContextMenu={(e:any) => handleContextMenu(e, id)} onFaceClick={(e:any, c:string) => handleContextMenu(e, id, c)} abrirPanelAgregar={()=>{}} />)}
              </div>
            </div>
          </div>
          </div>

          <div className="mt-6 sm:mt-8 border-t border-slate-100 pt-6">
            <p className="text-center text-[11px] font-semibold text-slate-400 mb-3">Marcar un sextante o una arcada completa</p>
            <div className="flex flex-wrap justify-center gap-1 sm:gap-2">
              {['Sextante 1', 'Sextante 2', 'Sextante 3', 'Sextante 4', 'Sextante 5', 'Sextante 6', 'Arcada Superior', 'Arcada Inferior'].map(z => (
                <button key={z} onClick={(e) => handleContextMenu(e, null, undefined, z)} onContextMenu={(e) => handleContextMenu(e, null, undefined, z)} className="flex flex-col items-center gap-1 px-2 sm:px-3 py-2 rounded-xl hover:bg-[#E6F6F9] transition-colors group">
                  <IconoZona zona={z} />
                  <span className="text-[11px] font-medium text-slate-600 group-hover:text-[#047C91] whitespace-nowrap">{z}</span>
                </button>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#dc2626]" />Por hacer o en proceso</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#059669]" />Realizado</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#2563eb]" />Preexistencia</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#0f172a]" />Lesión</span>
            </div>
          </div>

          <AnimatePresence>
            {menuContextual && (
              <div style={{ position: 'absolute', top: menuContextual.y + 10, left: menuContextual.lado === 'derecha' ? menuContextual.x + 20 : menuContextual.x - 220, zIndex: 999 }}>
                <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="bg-white/95 backdrop-blur-2xl border border-white/80 shadow-2xl rounded-[1.25rem] p-3 w-[220px]" onClick={(e) => e.stopPropagation()}>
                  {vistaMenu === 'principal' ? (
                      <div className="space-y-1 text-left">
                        <p className="px-3 py-2 text-[10px] font-bold uppercase text-blue-600 border-b border-slate-100 mb-2 text-center">{menuContextual.zona || (menuContextual.cara ? `Pieza ${punto(menuContextual.diente)} (${menuContextual.cara})` : `Pieza ${punto(menuContextual.diente)}`)}</p>
                        <button onClick={() => setVistaMenu('preexistencias')} className="w-full flex justify-between items-center px-3 py-2.5 rounded-xl hover:bg-blue-50 font-bold text-[9px] text-slate-700 transition-colors">Preexistencia <ChevronRight size={14}/></button>
                        <button onClick={() => setVistaMenu('lesiones')} className="w-full flex justify-between items-center px-3 py-2.5 rounded-xl hover:bg-red-50 font-bold text-[9px] text-slate-700 transition-colors">Definir Lesión <ChevronRight size={14}/></button>
                        <div className="h-px bg-slate-100 my-1"></div>
                        <button onClick={() => toast.info("Funcionalidad disponible en Planificación")} className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl hover:bg-slate-50 font-bold text-[9px] text-slate-600 transition-colors"><Settings size={14}/> Agregar Prestación</button>
                        
                        <button onClick={() => { setVerInfoElemento(menuContextual.diente || menuContextual.zona!); setMenuContextual(null); }} className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl hover:bg-slate-50 font-bold text-[9px] text-slate-600 transition-colors"><Info size={14} className="text-blue-500"/> Ver Información</button>
                        
                        <button onClick={() => aplicarHallazgo('Ausente')} className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl hover:bg-red-50 font-bold text-[9px] text-red-500 transition-colors"><EyeOff size={14}/> Ausente</button>
                        <button onClick={() => aplicarHallazgo('Sano')} className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl hover:bg-emerald-50 font-bold text-[9px] text-emerald-600 transition-colors"><CheckCircle2 size={14}/> Diente Sano</button>
                      </div>
                  ) : (
                      <div className="p-1 flex flex-col">
                        <div className="flex justify-between items-center mb-2 border-b border-slate-100 pb-2 px-2"><p className="text-[9px] font-bold uppercase text-slate-400">{vistaMenu}</p><button onClick={() => setVistaMenu('principal')} className="text-[9px] font-bold bg-slate-100 px-2.5 py-1 rounded-full hover:bg-slate-200 transition-all">Volver</button></div>
                        <div className="grid grid-cols-1 gap-1 max-h-[260px] overflow-y-auto custom-scrollbar p-1">
                          {(vistaMenu === 'preexistencias' ? PREEXISTENCIAS_LISTA : LESIONES_LISTA).map(op => (
                            <button key={op} onClick={() => aplicarHallazgo(op)} className="flex items-center gap-3 w-full p-2.5 hover:bg-blue-50 rounded-xl text-left transition-colors">
                              <div className="w-6 h-6 shrink-0"><svg viewBox="-10 -10 120 140" className="w-full h-full"><LogoRender hallazgo={op} /></svg></div>
                              <span className="text-[9px] font-bold uppercase text-slate-700">{op}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                  )}
                </motion.div>
              </div>
            )}
          </AnimatePresence>
        </section>

        {/* TABLA HISTORIAL */}
        <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 overflow-hidden">
          <div className="p-8 border-b border-slate-100 flex items-center gap-3 bg-slate-50/50">
            <div className="bg-blue-50 p-2.5 rounded-2xl text-blue-600 shadow-inner">
              <CalendarDays size={20} strokeWidth={2.5}/>
            </div>
            <h3 className="text-lg font-bold uppercase tracking-tight text-slate-800">Registro Clínico</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-slate-900 text-white text-[9px] font-bold uppercase tracking-wide">
                  <th className="px-8 py-5">Fecha</th>
                  <th className="px-6 py-5 text-center">Pieza</th>
                  <th className="px-6 py-5 text-center">Caras</th>
                  <th className="px-6 py-5">Diagnóstico</th>
                  <th className="px-6 py-5 text-center">Estado</th>
                  <th className="px-8 py-5 text-right">Anular</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {historialCombinado.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-16 text-center text-slate-400 text-xs tracking-wider font-bold">Sin registros clínicos</td>
                  </tr>
                ) : (
                  historialCombinado.map((h, i) => (
                    <tr key={i} className={`hover:bg-blue-50/30 transition-colors group ${h.estado === 'Realizado' ? 'bg-emerald-50/20' : !h.esManual ? 'bg-amber-50/20' : ''}`}>
                      <td className="px-8 py-5 text-[10px] font-bold text-slate-500">{h.fecha}</td>
                      <td className="px-6 py-5 text-center font-bold text-xs text-slate-700">{punto(h.pieza)}</td>
                      <td className="px-6 py-5 text-center text-[10px] font-bold text-slate-400 uppercase">{h.caras}</td>
                      <td className="px-6 py-5 text-xs font-bold uppercase text-slate-800">{h.tipo}</td>
                      <td className="px-6 py-5 text-center">
                        <span className={`px-2.5 py-1 rounded-lg text-[9px] font-bold uppercase tracking-wide ${h.estado === 'Preexistencia' ? 'bg-blue-50 text-blue-600 border border-blue-100' : h.estado === 'Realizado' ? 'bg-emerald-100 text-emerald-700 border border-emerald-200' : h.estado === 'En Proceso' ? 'bg-amber-100 text-amber-700 border border-amber-200' : 'bg-red-50 text-red-600 border border-red-100'}`}>
                          {h.estado}
                        </span>
                      </td>
                      <td className="px-8 py-5 text-right">
                        {h.esManual ? (
                          <button onClick={() => eliminarRegistroManual(h)} className="p-2.5 bg-slate-100 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-xl transition-all shadow-sm">
                            <Trash2 size={16}/>
                          </button>
                        ) : (
                          <span className="text-[9px] font-bold text-slate-400 px-3 py-1 bg-slate-100/80 rounded-xl border border-slate-200/60 shadow-sm">Histórico</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* PANEL LATERAL: INFORMACIÓN DEL DIENTE */}
      <AnimatePresence>
        {verInfoElemento && (
          <motion.aside initial={{ x: 450, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 450, opacity: 0 }} className="fixed top-0 right-0 h-screen w-[400px] bg-white/95 backdrop-blur-2xl shadow-2xl z-[1000] border-l border-white/80 flex flex-col overflow-hidden">
            <div className="p-6 bg-slate-900 text-white flex justify-between items-center">
              <h3 className="font-bold text-base tracking-tight">Detalles {typeof verInfoElemento === 'number' ? `Pieza ${punto(verInfoElemento)}` : verInfoElemento}</h3>
              <button onClick={() => setVerInfoElemento(null)} className="p-2.5 bg-white/10 hover:bg-white/20 rounded-2xl transition-all"><X size={18}/></button>
            </div>
            
            <div className="flex-1 overflow-y-auto p-8 space-y-8 text-left text-slate-800">
               {typeof verInfoElemento === 'number' && (
                 <div className="bg-slate-50/80 p-6 rounded-[1.25rem] border border-slate-200/60 flex flex-col items-center shadow-inner">
                    <div className="w-24 h-28 mb-4 pointer-events-none">
                       <DienteVisual id={verInfoElemento} seleccionado={false} onSelect={()=>{}} estadoDiente={dentadura[verInfoElemento.toString()]} itemsDiente={todosLosTratamientos.filter(t => String(t.diente_id) === String(verInfoElemento))} onFaceClick={()=>{}} onContextMenu={()=>{}} abrirPanelAgregar={()=>{}} />
                    </div>
                    <span className="text-[10px] font-bold text-slate-400 tracking-wide">Vista Previa anatómica</span>
                 </div>
               )}

               <div className="space-y-4">
                 <h4 className="text-[10px] font-bold text-blue-600 tracking-wide border-b border-slate-100 pb-2">Hallazgos Manuales</h4>
                 {typeof verInfoElemento === 'number' && (dentadura[verInfoElemento.toString()]?.hallazgos?.length || dentadura[verInfoElemento.toString()]?.caras) ? (
                   <>
                     {dentadura[verInfoElemento.toString()]?.hallazgos?.map((h:string, idx:number)=>(
                        <div key={idx} className="p-4 bg-white border border-slate-200/80 rounded-2xl flex items-center gap-4 shadow-sm">
                          <div className="w-8 h-8"><svg viewBox="-10 -10 120 140" className="w-full h-full"><LogoRender hallazgo={h} /></svg></div>
                          <span className="text-xs font-bold uppercase text-slate-700">{h} (Raíz)</span>
                        </div>
                     ))}
                     {dentadura[verInfoElemento.toString()]?.caras && Object.entries(dentadura[verInfoElemento.toString()].caras).map(([cara, val]) => val && (
                        <div key={cara} className="p-4 bg-white border border-slate-200/80 rounded-2xl flex items-center gap-4 shadow-sm">
                          <div className="w-8 h-8"><svg viewBox="-10 -10 120 140" className="w-full h-full"><LogoRender hallazgo={val as string} /></svg></div>
                          <span className="text-xs font-bold uppercase text-slate-700">{String(val)} (Cara {cara})</span>
                        </div>
                     ))}
                   </>
                 ) : <p className="text-xs text-slate-400 italic">Sin hallazgos clínicos manuales</p>}
               </div>

               <div className="space-y-4">
                 <h4 className="text-[10px] font-bold text-emerald-600 tracking-wide border-b border-slate-100 pb-2 mt-8">Tratamientos Iniciados</h4>
                 {(() => {
                    const tratsFiltrados = typeof verInfoElemento === 'number' 
                        ? todosLosTratamientos.filter(t => String(t.diente_id) === String(verInfoElemento))
                        : todosLosTratamientos.filter(t => t.zona === verInfoElemento);
                    
                    if (tratsFiltrados.length === 0) return <p className="text-xs text-slate-400 italic">No hay tratamientos en curso para esta área.</p>;

                    return tratsFiltrados.map((t, idx) => (
                        <div key={idx} className="p-4 bg-white border border-slate-200/80 rounded-2xl flex items-center gap-4 shadow-sm">
                          <div className="w-8 h-8 shrink-0">
                             <svg viewBox="-10 -10 120 140" className="w-full h-full">
                                <LogoRender hallazgo={t.display_nombre} iconoKey={t.prestaciones?.icono_tipo} isRealizado={t.estado === 'realizado'} isPendiente={t.estado === 'pendiente'} />
                             </svg>
                          </div>
                          <div className="flex-1">
                             <p className="text-xs font-bold uppercase text-slate-700 leading-tight">{t.display_nombre}</p>
                             <div className="flex items-center gap-2 mt-1.5">
                                <span className={`px-2 py-0.5 rounded-lg text-[9px] font-bold uppercase tracking-wide leading-none ${t.estado === 'realizado' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                                    {t.estado === 'realizado' ? 'Realizado' : 'En Proceso'}
                                </span>
                                {t.progreso > 0 && t.estado !== 'realizado' && <span className="text-[9px] font-bold text-slate-400">{t.progreso}%</span>}
                             </div>
                          </div>
                        </div>
                    ));
                 })()}
               </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  )
}

function CarasDentales({ id, itemsDiente = [], estado, onFaceClick, invert }: any) {
  const screenLeft = (id >= 11 && id <= 18) || (id >= 41 && id <= 48) || (id >= 51 && id <= 55) || (id >= 81 && id <= 85);
  const faceLeft = screenLeft ? 'D' : 'M';
  const faceRight = screenLeft ? 'M' : 'D';

  const getFill = (c: string) => {
    const valCara = estado?.caras?.[c];
    if (valCara) {
        const low = valCara.toLowerCase();
        if (low.includes('caries') || low.includes('erosi') || low.includes('atrici') || low.includes('abfrac')) {
            return "#0f172a"; 
        }
        return "#2563eb"; 
    }

    const hallazgosGenerales = estado?.hallazgos || [];
    const tieneLesionGeneralNegra = hallazgosGenerales.some((h: string) => {
        const low = h.toLowerCase();
        return low.includes('caries') || low.includes('erosi') || low.includes('atrici') || low.includes('abfrac');
    });

    if (tieneLesionGeneralNegra) {
        return "#0f172a"; 
    }

    try {
        if (itemsDiente && itemsDiente.length > 0) {
            const realiz = itemsDiente.some((i:any) => i.cara && typeof i.cara === 'string' && i.cara.includes(c) && i.estado === 'realizado');
            if (realiz) return "#059669"; 
            
            const pend = itemsDiente.some((i:any) => i.cara && typeof i.cara === 'string' && i.cara.includes(c) && i.estado !== 'realizado');
            if (pend) return "#dc2626"; 
        }
    } catch (error) {
        console.error(`Error al evaluar color en diente ${id}:`, error);
    }

    return "white"; 
  }

  const paths = { 
      V: "M 16 16 A 48 48 0 0 1 84 16 L 64 36 A 20 20 0 0 0 36 36 Z", 
      L: "M 84 84 A 48 48 0 0 1 16 84 L 36 64 A 20 20 0 0 0 64 64 Z", 
      FL: "M 16 84 A 48 48 0 0 1 16 16 L 36 36 A 20 20 0 0 0 36 64 Z", 
      FR: "M 84 16 A 48 48 0 0 1 84 84 L 64 64 A 20 20 0 0 0 64 36 Z" 
  };

  return (
    <svg viewBox="-2 -2 104 104" className={`w-8 h-8 sm:w-9 sm:h-9 ${invert ? 'rotate-180' : ''}`}>
       <path d={paths.V} fill={getFill('V')} stroke="#475569" strokeWidth="2.6" className="hover:opacity-70 cursor-pointer transition-colors" onClick={(e) => { e.stopPropagation(); onFaceClick(e, 'V'); }} onContextMenu={(e) => onFaceClick(e, 'V')} />
       <path d={paths.L} fill={getFill('L')} stroke="#475569" strokeWidth="2.6" className="hover:opacity-70 cursor-pointer transition-colors" onClick={(e) => { e.stopPropagation(); onFaceClick(e, 'L'); }} onContextMenu={(e) => onFaceClick(e, 'L')} />
       <path d={paths.FL} fill={getFill(faceLeft)} stroke="#475569" strokeWidth="2.6" className="hover:opacity-70 cursor-pointer transition-colors" onClick={(e) => { e.stopPropagation(); onFaceClick(e, faceLeft); }} onContextMenu={(e) => onFaceClick(e, faceLeft)} />
       <path d={paths.FR} fill={getFill(faceRight)} stroke="#475569" strokeWidth="2.6" className="hover:opacity-70 cursor-pointer transition-colors" onClick={(e) => { e.stopPropagation(); onFaceClick(e, faceRight); }} onContextMenu={(e) => onFaceClick(e, faceRight)} />
       <circle cx="50" cy="50" r="20" fill={getFill('O')} stroke="#475569" strokeWidth="2.6" className="hover:opacity-70 cursor-pointer transition-colors" onClick={(e) => { e.stopPropagation(); onFaceClick(e, 'O'); }} onContextMenu={(e) => onFaceClick(e, 'O')} />
    </svg>
  )
}

const COLOR_REALIZADO = '#059669'
const COLOR_PENDIENTE = '#dc2626'
const COLOR_MANUAL = '#2563eb'
const COLOR_LESION = '#0f172a'

function DienteVisual({ id, invert = false, estadoDiente, onContextMenu, onFaceClick, itemsDiente = [] }: any) {
  const hallazgos: string[] = estadoDiente?.hallazgos || []
  const items: any[] = Array.isArray(itemsDiente) ? itemsDiente : []
  const isAusenteManual = hallazgos.includes('Ausente')
  const exodoncia = items.find((i: any) => {
    const n = String(i.display_nombre).toLowerCase()
    const ico = String(i.icono_tipo || i.prestaciones?.icono_tipo || '').toLowerCase()
    return n.includes('extrac') || n.includes('exodoncia') || ico.includes('extrac')
  })
  const isAusente = isAusenteManual || !!exodoncia
  const colorAusente = exodoncia ? (exodoncia.estado === 'realizado' ? COLOR_REALIZADO : COLOR_PENDIENTE) : COLOR_LESION
  // Hallazgos de la pieza y tratamientos que no son de una sola cara (o que van en la raíz o la corona entera)
  const elementos: ElementoPieza[] = hallazgos.map(h => {
    const n = h.toLowerCase()
    const lesion = LESIONES_LISTA.some(l => l.toLowerCase() === n) || n.includes('mal estado')
    return { nombre: h, icono: null, color: lesion ? COLOR_LESION : COLOR_MANUAL }
  })
  items.forEach((t: any) => {
    const n = String(t.display_nombre).toLowerCase()
    const ico = String(t.icono_tipo || t.prestaciones?.icono_tipo || '').toLowerCase()
    const dePieza = ['endo', 'impla', 'perno', 'corona', 'extra', 'exodoncia', 'protesis', 'prótesis', 'restauraci', 'resina', 'amalgama'].some(k => n.includes(k) || ico.includes(k)) || ico === 'default' || ico === 'otro'
    if ((!t.cara || dePieza) && !elementos.some(e => e.nombre === t.display_nombre)) {
      elementos.push({ nombre: t.display_nombre, icono: ico || null, color: t.estado === 'realizado' ? COLOR_REALIZADO : COLOR_PENDIENTE })
    }
  })

  return (
    <div className={`flex flex-col items-center gap-1 group ${invert ? 'flex-col-reverse' : ''}`}>
      <div onClick={onContextMenu} onContextMenu={onContextMenu} title={`Pieza ${punto(id)}`} className="relative w-[42px] sm:w-[46px] h-[84px] sm:h-[92px] cursor-pointer transition-transform duration-200 hover:scale-[1.06]">
        <DienteDibujo id={Number(id)} invert={invert} elementos={elementos} ausente={isAusente} colorAusente={colorAusente} />
      </div>
      <span className="text-[11px] font-semibold text-slate-500 tabular-nums group-hover:text-[#047C91] transition-colors cursor-pointer" onClick={onContextMenu} onContextMenu={onContextMenu}>{punto(id)}</span>
      <div>
        <CarasDentales id={id} estado={estadoDiente} itemsDiente={itemsDiente} onFaceClick={onFaceClick} invert={invert} />
      </div>
    </div>
  )
}

// Mismo dibujo que la marca en el diente (components/DienteDibujo.tsx)
const LogoRender = LogoTratamiento
