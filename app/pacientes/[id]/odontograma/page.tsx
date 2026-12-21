'use client'
import { useState, useEffect, useMemo, useId } from 'react'
import { useParams } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { 
  Loader2, ChevronLeft, X, User, Baby, 
  Trash2, Info, CalendarDays, EyeOff, Settings, CheckCircle2, ChevronRight, Activity, Stethoscope
} from 'lucide-react'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import { toast } from 'sonner'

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
  if (zona === 'Arcada Inferior') return temporal ? [...c3, ...c4] : [...c3, ...c4];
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
      const { data: presupuestos } = await supabase.from('presupuestos').select('id').eq('paciente_id', pacienteId);
      if (presupuestos?.length) {
          const { data: allItems } = await supabase
            .from('presupuesto_items')
            .select(`*, progreso, prestaciones:prestacion_id("Nombre Accion", "Nombre", icono_tipo)`)
            .in('presupuesto_id', presupuestos.map(p => p.id))
            .neq('estado', 'cancelada');

          if (allItems) {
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
          <div className="flex items-center gap-3 mb-8 text-blue-600 border-b border-slate-100 pb-6">
            <div className="bg-blue-50 p-2.5 rounded-2xl shadow-inner">
              <Stethoscope size={22} strokeWidth={2.5}/>
            </div>
            <div>
              <h2 className="text-xl font-bold uppercase tracking-tight text-slate-800">Odontograma Histórico</h2>
              <p className="text-[10px] font-bold text-slate-400 tracking-wide mt-0.5">Tratamientos Iniciados y Realizados</p>
            </div>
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
                        <p className="px-3 py-2 text-[10px] font-bold uppercase text-blue-600 border-b border-slate-100 mb-2 text-center">{menuContextual.zona || (menuContextual.cara ? `Pieza ${menuContextual.diente} (${menuContextual.cara})` : `Pieza ${menuContextual.diente}`)}</p>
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
                      <td className="px-6 py-5 text-center font-bold text-xs text-slate-700">{h.pieza}</td>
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
              <h3 className="font-bold text-base tracking-tight">Detalles {typeof verInfoElemento === 'number' ? `Pieza ${verInfoElemento}` : verInfoElemento}</h3>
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

// ── Dibujo de cada pieza: corona y raíces en línea gris fina (estilo odontograma clásico) ──
// Coordenadas de la pieza superior: raíz hacia arriba (y=0) y corona hacia abajo (y=120).
// Las piezas inferiores usan el mismo dibujo volteado en vertical.
type TipoPieza = 'central' | 'lateral' | 'canino' | 'premolar' | 'premolar2' | 'molarSup' | 'molarInf'

const tipoDePieza = (id: number): TipoPieza => {
  const cuadrante = Math.floor(id / 10)
  const d = id % 10
  const inferior = [3, 4, 7, 8].includes(cuadrante)
  const temporal = cuadrante >= 5
  if (temporal) {
    if (d === 1) return 'central'
    if (d === 2) return 'lateral'
    if (d === 3) return 'canino'
    return inferior ? 'molarInf' : 'molarSup'
  }
  if (d === 1) return inferior ? 'lateral' : 'central'
  if (d === 2) return 'lateral'
  if (d === 3) return 'canino'
  if (d === 4) return inferior ? 'premolar' : 'premolar2'
  if (d === 5) return 'premolar'
  return inferior ? 'molarInf' : 'molarSup'
}

const FORMA: Record<TipoPieza, { contorno: string; detalles: string[]; conductos: string[]; anchoCorona: number }> = {
  central: {
    contorno: 'M30 6 C24 8 21 30 20 58 C19 66 15 72 14 82 C13 96 16 110 22 114 C26 116 34 116 38 114 C44 110 47 96 46 82 C45 72 41 66 40 58 C39 30 36 8 30 6 Z',
    detalles: ['M17 74 Q30 80 43 74'],
    conductos: ['M30 12 L30 70'],
    anchoCorona: 16,
  },
  lateral: {
    contorno: 'M30 10 C25 12 23 32 22 58 C21 66 18 72 17 82 C16 96 19 108 24 112 C28 114 32 114 36 112 C41 108 44 96 43 82 C42 72 39 66 38 58 C37 32 35 12 30 10 Z',
    detalles: ['M19 74 Q30 79 41 74'],
    conductos: ['M30 16 L30 70'],
    anchoCorona: 13,
  },
  canino: {
    contorno: 'M30 2 C24 4 21 30 20 60 C19 68 15 74 15 86 C15 98 22 108 30 116 C38 108 45 98 45 86 C45 74 41 68 40 60 C39 30 36 4 30 2 Z',
    detalles: ['M17 76 Q30 82 43 76'],
    conductos: ['M30 8 L30 72'],
    anchoCorona: 15,
  },
  premolar: {
    contorno: 'M30 10 C24 12 22 34 21 60 C20 68 13 74 13 86 C13 100 18 112 30 114 C42 112 47 100 47 86 C47 74 40 68 39 60 C38 34 36 12 30 10 Z',
    detalles: ['M15 76 Q30 82 45 76', 'M21 106 Q30 101 39 106'],
    conductos: ['M30 16 L30 72'],
    anchoCorona: 17,
  },
  premolar2: {
    contorno: 'M24 12 C20 14 20 36 21 60 C20 68 13 74 13 86 C13 100 18 112 30 114 C42 112 47 100 47 86 C47 74 40 68 39 60 C40 36 40 14 36 12 C34 11 31 14 30 24 C29 14 26 11 24 12 Z',
    detalles: ['M15 76 Q30 82 45 76', 'M21 106 Q30 101 39 106'],
    conductos: ['M25 18 L27 70', 'M35 18 L33 70'],
    anchoCorona: 17,
  },
  molarSup: {
    contorno: 'M8 74 C6 60 6 40 10 18 C11 12 16 12 17 18 C19 34 22 50 26 62 C28 50 29 34 30 20 C31 13 35 13 36 20 C37 34 37 50 37 62 C40 50 43 34 45 18 C46 12 51 12 52 18 C55 40 55 60 52 74 C56 82 56 100 50 110 C44 116 16 116 10 110 C4 100 4 82 8 74 Z',
    detalles: ['M9 76 Q30 82 51 76', 'M14 106 Q22 100 30 104 Q38 100 46 106'],
    conductos: ['M13 20 L19 68', 'M33 20 L32 68', 'M48 20 L42 68'],
    anchoCorona: 22,
  },
  molarInf: {
    contorno: 'M8 74 C7 56 9 36 12 16 C13 10 19 10 20 16 C22 34 25 50 30 60 C35 50 38 34 40 16 C41 10 47 10 48 16 C51 36 53 56 52 74 C56 82 56 100 50 110 C44 116 16 116 10 110 C4 100 4 82 8 74 Z',
    detalles: ['M9 76 Q30 82 51 76', 'M14 106 Q22 100 30 104 Q38 100 46 106'],
    conductos: ['M16 18 L22 68', 'M44 18 L38 68'],
    anchoCorona: 22,
  },
}

const COLOR_REALIZADO = '#059669'
const COLOR_PENDIENTE = '#dc2626'
const COLOR_MANUAL = '#2563eb'
const COLOR_LESION = '#0f172a'

const colorDeElemento = (el: { nombre: string; isManual: boolean; realizado?: boolean }) => {
  if (!el.isManual) return el.realizado ? COLOR_REALIZADO : COLOR_PENDIENTE
  const n = el.nombre.toLowerCase()
  const lesion = LESIONES_LISTA.some(l => l.toLowerCase() === n) || n.includes('mal estado')
  return lesion ? COLOR_LESION : COLOR_MANUAL
}

const etiquetaCorta = (nombre: string): string => {
  const n = nombre.toLowerCase()
  if (n.includes('protesis') || n.includes('prótesis') || n.includes('removible')) return 'PR'
  if (n.includes('residuo radicular') || n === 'rr') return 'RR'
  if (n.includes('limpieza') || n.includes('pulido') || n.includes('destartraje') || n.includes('profilaxis')) return 'LP'
  if (n.includes('rayos') || n.includes('radiograf') || n.includes('scanner') || n.includes('panoram')) return 'RX'
  if (n.includes('blanque')) return 'BL'
  if (n.includes('movilidad')) return 'MV'
  const palabras = nombre.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ ]/g, ' ').trim().split(/\s+/).filter(Boolean)
  if (palabras.length >= 2) return (palabras[0][0] + palabras[1][0]).toUpperCase()
  return (palabras[0] || '?').slice(0, 2).toUpperCase()
}

// Qué se dibuja para cada hallazgo o tratamiento
type Marca = { tipo: 'endo' | 'restauracion' | 'corona' | 'provisoria' | 'implante' | 'perno' | 'sellante' | 'fractura' | 'infeccion' | 'erosion' | 'atricion' | 'movilidad' | 'etiqueta'; color: string; texto?: string; malEstado?: boolean }

const marcaDe = (nombre: string, icono: string | null, color: string): Marca | null => {
  const n = (icono || '').toLowerCase() + ' ' + nombre.toLowerCase()
  const malEstado = n.includes('mal estado')
  if (n.includes('extrac') || n.includes('exodoncia') || n.includes('ausente') || n.includes('sano')) return null
  if (n.includes('endo')) return { tipo: 'endo', color, malEstado }
  if (n.includes('impla')) return { tipo: 'implante', color, malEstado }
  if (n.includes('perno') || n.includes('muñ') || n.includes('munon')) return { tipo: 'perno', color, malEstado }
  if (n.includes('provisoria')) return { tipo: 'provisoria', color, malEstado }
  if (n.includes('corona')) return { tipo: 'corona', color, malEstado }
  if (n.includes('sellante')) return { tipo: 'sellante', color }
  if (n.includes('fractu')) return { tipo: 'fractura', color }
  if (n.includes('infecci')) return { tipo: 'infeccion', color }
  if (n.includes('erosi') || n.includes('abfrac')) return { tipo: 'erosion', color }
  if (n.includes('atrici')) return { tipo: 'atricion', color }
  if (n.includes('caries') || n.includes('restaura') || n.includes('amalgama') || n.includes('resina') || n.includes('ionomero') || n.includes('obturac')) return { tipo: 'restauracion', color, malEstado }
  return { tipo: 'etiqueta', color, texto: etiquetaCorta(nombre) }
}

function DibujoMarca({ marca, forma, idx }: { marca: Marca; forma: typeof FORMA[TipoPieza]; idx: number }) {
  const c = marca.color
  const uid = useId().replace(/:/g, '')
  const rayado = marca.malEstado ? `rayado-${idx}-${uid}` : null
  const relleno = rayado ? `url(#${rayado})` : c
  const defs = rayado ? (<defs><pattern id={rayado} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" stroke={c} strokeWidth="2" /></pattern></defs>) : null
  const w = forma.anchoCorona
  switch (marca.tipo) {
    case 'endo':
      return <g>{defs}{forma.conductos.map((d, i) => <path key={i} d={d} stroke={relleno} strokeWidth={3.2} strokeLinecap="round" fill="none" />)}</g>
    case 'restauracion':
      return <g>{defs}<path d={`M${30 - w * 0.55} 86 L${30 - w * 0.55} 100 Q30 ${110} ${30 + w * 0.55} 100 L${30 + w * 0.55} 86`} fill="none" stroke={relleno} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" /></g>
    case 'corona':
      return <g>{defs}<circle cx={30} cy={94} r={w + 6} fill={c} fillOpacity={0.08} stroke={relleno} strokeWidth={2.6} /></g>
    case 'provisoria':
      return <g>{defs}<circle cx={30} cy={94} r={w + 6} fill={c} fillOpacity={0.08} stroke={relleno} strokeWidth={2.6} strokeDasharray="5 3" /></g>
    case 'implante':
      return <g stroke={c} strokeWidth={2} fill="none" strokeLinecap="round">{defs}<rect x={25} y={14} width={10} height={56} rx={3} fill={c} fillOpacity={0.15} />{[24, 34, 44, 54, 64].map(y => <line key={y} x1={22} y1={y} x2={38} y2={y - 3} />)}</g>
    case 'perno':
      return <g>{defs}<path d="M23 76 L37 76 L30 32 Z" fill={relleno} fillOpacity={rayado ? 1 : 0.85} stroke={c} strokeWidth={1.5} strokeLinejoin="round" /></g>
    case 'sellante':
      return <path d={`M${30 - w * 0.6} 108 Q30 100 ${30 + w * 0.6} 108`} fill="none" stroke={c} strokeWidth={3.5} strokeLinecap="round" />
    case 'fractura':
      return <path d="M38 80 L27 92 L35 94 L23 110" fill="none" stroke={c} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
    case 'infeccion':
      return <circle cx={30} cy={10} r={7} fill={c} fillOpacity={0.85} />
    case 'erosion':
      return <path d={`M${30 - w * 0.7} 80 Q30 88 ${30 + w * 0.7} 80`} fill="none" stroke={c} strokeWidth={3} strokeLinecap="round" />
    case 'atricion':
      return <line x1={30 - w * 0.6} y1={113} x2={30 + w * 0.6} y2={113} stroke={c} strokeWidth={3.5} strokeLinecap="round" />
    case 'movilidad':
      return <g stroke={c} strokeWidth={2.4} fill="none" strokeLinecap="round"><path d="M4 80 Q0 94 4 108" /><path d="M56 80 Q60 94 56 108" /></g>
    default:
      return null
  }
}

function DienteVisual({ id, invert = false, estadoDiente, onContextMenu, onFaceClick, itemsDiente = [] }: any) {
  const hallazgos: string[] = estadoDiente?.hallazgos || []
  const forma = FORMA[tipoDePieza(Number(id))]

  const isAusenteManual = hallazgos.includes('Ausente')
  const exodoncia = itemsDiente.find((i: any) => {
    const n = String(i.display_nombre).toLowerCase()
    const ico = String(i.icono_tipo || i.prestaciones?.icono_tipo || '').toLowerCase()
    return n.includes('extrac') || n.includes('exodoncia') || ico.includes('extrac')
  })
  const isAusente = isAusenteManual || !!exodoncia
  const colorX = exodoncia ? (exodoncia.estado === 'realizado' ? COLOR_REALIZADO : COLOR_PENDIENTE) : COLOR_LESION

  // Hallazgos manuales de la pieza + tratamientos que no son de una cara (o que van en la raíz)
  const elementos: { nombre: string; icono: string | null; isManual: boolean; realizado?: boolean }[] = hallazgos.map(h => ({ nombre: h, icono: null, isManual: true }))
  itemsDiente.forEach((t: any) => {
    const n = String(t.display_nombre).toLowerCase()
    const ico = String(t.icono_tipo || t.prestaciones?.icono_tipo || '').toLowerCase()
    const esPieza = ['endo', 'impla', 'perno', 'corona', 'extra', 'exodoncia', 'protesis', 'prótesis'].some(k => n.includes(k) || ico.includes(k)) || ico === 'default' || ico === 'otro'
    if ((!t.cara || esPieza) && !elementos.some(e => e.nombre === t.display_nombre)) {
      elementos.push({ nombre: t.display_nombre, icono: ico || null, isManual: false, realizado: t.estado === 'realizado' })
    }
  })

  const marcas = isAusente ? [] : elementos.map(el => marcaDe(el.nombre, el.icono, colorDeElemento(el))).filter(Boolean) as Marca[]
  const dibujos = marcas.filter(m => m.tipo !== 'etiqueta')
  const etiquetas = marcas.filter(m => m.tipo === 'etiqueta').slice(0, 2)
  const voltear = invert ? 'translate(0 120) scale(1 -1)' : undefined
  // Centro de la corona en pantalla (arriba para las inferiores)
  const yCorona = invert ? 26 : 94

  return (
    <div className={`flex flex-col items-center gap-1 group ${invert ? 'flex-col-reverse' : ''}`}>
      <div onClick={onContextMenu} onContextMenu={onContextMenu} title={`Pieza ${id}`} className="relative w-[42px] sm:w-[46px] h-[84px] sm:h-[92px] cursor-pointer transition-transform duration-200 hover:scale-[1.06]">
        <svg viewBox="0 0 60 120" className="w-full h-full overflow-visible">
          <g transform={voltear}>
            <path d={forma.contorno} fill={isAusente ? '#F1F5F9' : '#FFFFFF'} stroke={isAusente ? '#CBD5E1' : '#94A3B8'} strokeWidth={1.3} strokeLinejoin="round" className="transition-colors group-hover:stroke-[#0596AF]" />
            {!isAusente && forma.detalles.map((d, i) => <path key={i} d={d} fill="none" stroke="#CBD5E1" strokeWidth={1} strokeLinecap="round" />)}
            {dibujos.map((m, i) => <DibujoMarca key={i} marca={m} forma={forma} idx={i} />)}
          </g>
          {isAusente && (
            <g stroke={colorX} strokeWidth={3.5} strokeLinecap="round" opacity={0.85}>
              <line x1={10} y1={12} x2={50} y2={108} />
              <line x1={50} y1={12} x2={10} y2={108} />
            </g>
          )}
          {etiquetas.map((m, i) => (
            <g key={i} transform={`translate(30 ${yCorona + (i - (etiquetas.length - 1) / 2) * 16})`}>
              <rect x={-11} y={-7} width={22} height={14} rx={3} fill={m.color} />
              <text x={0} y={3.6} textAnchor="middle" fontSize={9.5} fontWeight={800} fill="#FFFFFF" style={{ fontFamily: 'inherit' }}>{m.texto}</text>
            </g>
          ))}
        </svg>
      </div>
      <span className="text-[11px] font-semibold text-slate-500 tabular-nums group-hover:text-[#047C91] transition-colors cursor-pointer" onClick={onContextMenu} onContextMenu={onContextMenu}>{id}</span>
      <div>
        <CarasDentales id={id} estado={estadoDiente} itemsDiente={itemsDiente} onFaceClick={onFaceClick} invert={invert} />
      </div>
    </div>
  )
}

// Ícono de sextante o arcada: el arco completo en gris y la parte elegida destacada
function IconoZona({ zona }: { zona: string }) {
  const tramos = { izq: 'M6 34 Q6 18 17 11', centro: 'M17 11 Q30 2 43 11', der: 'M43 11 Q54 18 54 34' }
  const sup = ['Sextante 1', 'Sextante 2', 'Sextante 3', 'Arcada Superior'].includes(zona)
  const destacado: string[] =
    zona.startsWith('Arcada') ? ['izq', 'centro', 'der'] :
    zona === 'Sextante 1' || zona === 'Sextante 6' ? ['izq'] :
    zona === 'Sextante 2' || zona === 'Sextante 5' ? ['centro'] : ['der']
  return (
    <svg viewBox="0 0 60 40" className="w-12 h-8" aria-hidden="true">
      <g transform={sup ? undefined : 'translate(0 40) scale(1 -1)'}>
        {Object.entries(tramos).map(([k, d]) => (
          <path key={k} d={d} fill="none" stroke={destacado.includes(k) ? '#071B39' : '#D5DCE5'} strokeWidth={destacado.includes(k) ? 3.5 : 2.5} strokeLinecap="round" />
        ))}
      </g>
    </svg>
  )
}


function LogoRender({ hallazgo, iconoKey, colorOverride, isRealizado, isPendiente }: { hallazgo?: string, iconoKey?: string, colorOverride?: string, isRealizado?: boolean, isPendiente?: boolean }) {
  const originalName = (hallazgo || "").toLowerCase();
  const explicitIcon = (iconoKey || "").toLowerCase();
  const h = explicitIcon || originalName; 
  
  const isLesion = LESIONES_LISTA.some(l => l.toLowerCase() === originalName);
  const isMalEstado = originalName.includes("mal estado") || originalName.includes("fractu") || originalName.includes("infec");
  
  let color = "#2563eb"; 
  if (colorOverride) color = colorOverride;
  else if (isRealizado) color = "#059669"; 
  else if (isPendiente) color = "#dc2626"; 
  else if (isLesion || isMalEstado) color = "#0f172a"; 

  const patternId = `hash-${Math.random().toString(36).substring(2, 9)}`;
  const pattern = isMalEstado ? (<defs><pattern id={patternId} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke={color} strokeWidth="3" /></pattern></defs>) : null;
  const fill = isMalEstado ? `url(#${patternId})` : color;
  
  if (h === "otro" || h.includes("estrella")) return <g>{pattern}<polygon points="50,15 61,35 83,38 68,54 71,76 50,66 29,76 32,54 17,38 39,35" fill={fill} /></g>;
  if (h.includes("erosi") || h.includes("abfrac")) return <g>{pattern}<path d="M 25 80 Q 50 100 75 80" fill="none" stroke={color} strokeWidth="8" strokeLinecap="round" /></g>;
  if (h.includes("atrici")) return <g>{pattern}<line x1="20" y1="10" x2="80" y2="10" stroke={color} strokeWidth="10" strokeLinecap="round" /></g>;
  if (h.includes("infecci")) return <g>{pattern}<circle cx="50" cy="110" r="14" fill={fill} /></g>;
  if (h.includes("fractu")) return <path d="M 65 10 L 45 50 L 60 50 L 35 100" stroke={color} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" fill="none" />;
  if (h.includes("movilidad")) return <g stroke={color} strokeWidth="6" fill="none" strokeLinecap="round"><path d="M 15 30 Q -5 60 15 90" /><path d="M 85 30 Q 105 60 85 90" /></g>;
  if (h.includes("endo")) return <g><path d="M 35 25 L 35 95 M 65 25 L 65 95" stroke={isMalEstado ? "url(#" + patternId + ")" : color} strokeWidth="8" strokeLinecap="round" /></g>;
  if (h.includes("impla")) return <g fill={fill}><rect x="40" y="20" width="20" height="70" rx="4" /><line x1="32" y1="35" x2="68" y2="35" stroke={color} strokeWidth="6" strokeLinecap="round"/><line x1="32" y1="55" x2="68" y2="55" stroke={color} strokeWidth="6" strokeLinecap="round"/><line x1="32" y1="75" x2="68" y2="75" stroke={color} strokeWidth="6" strokeLinecap="round"/></g>;
  if (h.includes("perno") || h.includes("muñón") || h.includes("munon")) return <path d="M 25 20 L 75 20 L 50 90 Z" fill={fill} stroke={color} strokeWidth="4" strokeLinejoin="round" />;
  if (h.includes("provisoria")) return <g><circle cx="50" cy="50" r="35" fill={isMalEstado ? fill : "none"} stroke={color} strokeWidth="6" /><text x="50" y="65" textAnchor="middle" fontSize="40" fontWeight="900" fill={isMalEstado ? "#fff" : color}>P</text></g>;
  if (h.includes("corona")) return <circle cx="50" cy="50" r="35" fill={isMalEstado ? fill : "none"} stroke={color} strokeWidth="6" />;
  if (h.includes("protesis") || h.includes("removible")) return <g stroke={color} strokeWidth="8" strokeLinecap="round"><line x1="15" y1="40" x2="85" y2="40" /><line x1="15" y1="60" x2="85" y2="60" /></g>;
  if (h.includes("sellante")) return <path d="M 20 30 Q 50 50 80 30" fill="none" stroke={color} strokeWidth="8" strokeLinecap="round" />;
  if (h.includes("rr") || h.includes("residuo radicular")) return <g><rect x="15" y="30" width="70" height="40" rx="8" fill={color} /><text x="50" y="58" fill="#fff" fontSize="28" fontWeight="900" textAnchor="middle">RR</text></g>;
  if (h.includes("extrac") || h.includes("exodoncia") || h.includes("ausente")) return <g stroke={color} strokeWidth="12" strokeLinecap="round" opacity="0.8"><line x1="15" y1="15" x2="85" y2="85" /><line x1="85" y1="15" x2="15" y2="85" /></g>;
  if (h.includes("limpieza") || h.includes("pulido") || h.includes("destartraje") || h.includes("profilaxis")) return <g fill={color}><circle cx="30" cy="30" r="10"/><circle cx="75" cy="45" r="8"/><circle cx="45" cy="75" r="14"/></g>;
  if (h.includes("rayos") || h.includes("radiografia") || h.includes("scanner") || h.includes("panoramica")) return <g stroke={color} strokeWidth="8" fill="none"><rect x="15" y="20" width="70" height="60" rx="8" /><circle cx="50" cy="50" r="16"/></g>;
  if (h.includes("sano")) return <path d="M 25 50 L 45 70 L 80 30" stroke={color} strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" fill="none" />;
  if (h.includes("caries") || h.includes("restauraci") || h.includes("amalgama") || h.includes("resina") || h.includes("ionomero")) return <g>{pattern}<path d="M 35 35 Q 50 20 65 35 Q 80 50 65 65 Q 50 80 35 65 Q 20 50 35 35 Z" fill={fill} /></g>;

  return <circle cx="50" cy="50" r="25" fill={fill} opacity="0.8" />;
}
