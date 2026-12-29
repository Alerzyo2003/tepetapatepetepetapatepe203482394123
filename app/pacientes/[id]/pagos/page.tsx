'use client'
import React, { useState, useEffect, useRef } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { RUTA_SIN_PERMISO } from '@/lib/permisos'
import { supabase } from '@/lib/supabase'
import {  
  Loader2, Coins, ReceiptText, CheckCircle2,
  CreditCard, Banknote, Landmark, History, EyeOff, ChevronUp,
  ChevronDown, Printer, Trash2, FileText, Wallet, Plus, User, X, CheckSquare, ScanLine, Pencil, Mail
} from 'lucide-react'
import { toast } from 'sonner'
import { asegurarMiCaja, obtenerMiCaja } from '@/lib/cajas'
import { motion, AnimatePresence } from 'framer-motion'
import ModalRxTomada from '@/components/Modales/ModalRxTomada'
import EnviarCorreoModal from '@/components/Correo/EnviarCorreoModal'
import { pdfDeElemento } from '@/lib/correo/pdfCliente'
import HistorialDentalink from '@/components/Pagos/HistorialDentalink'
import { BotonTuu, PendientesTuu, esTarjeta, useCobroTuu } from '@/components/Pagos/CobroTuu'
import ModalAbonoTratamientos, { type TratamientoPorPagar, type PrestacionPorPagar, type MedioAbono } from '@/components/Pagos/ModalAbonoTratamientos'

type MedioPago = {
    id: string;
    metodo: string;
    monto: number;
    numeroBoleta: string;
    numeroTransferencia: string;
    banco: string;
}

export default function PagosPacientePage() {
  const params = useParams();
  const tuu = useCobroTuu(); // cobro con la máquina TUU
  const paciente_id = params?.id as string; 
 
  const [cargando, setCargando] = useState(true)
  const [cargandoAccion, setCargandoAccion] = useState(false)
 
  const [pacienteInfo, setPacienteInfo] = useState<any>(null)
  const [deudas, setDeudas] = useState<any[]>([])
  const [deudaTotalPlan, setDeudaTotalPlan] = useState(0)
  const [planesDetallados, setPlanesDetallados] = useState<any[]>([])
  const [historialPagos, setHistorialPagos] = useState<any[]>([])
  // Tratamientos aprobados con prestaciones por pagar (realizadas o no), para "Ingresar abono a tratamiento/s"
  const [tratamientosPorPagar, setTratamientosPorPagar] = useState<TratamientoPorPagar[]>([])
  const [modalAbonoTratAbierto, setModalAbonoTratAbierto] = useState(false)
  const [listaBancos, setListaBancos] = useState<any[]>([])
 
  const [perfil, setPerfil] = useState<any>(null);
  const puedeVerFinanzas = perfil?.rol === 'ADMIN' || perfil?.rol === 'RECEPCIONISTA';
  const router = useRouter();
  
  useEffect(() => {
    if (perfil && !puedeVerFinanzas) router.replace(RUTA_SIN_PERMISO);
  }, [perfil, puedeVerFinanzas, router]);

  const [usuarioLogueado, setUsuarioLogueado] = useState<any>(null);
  const [expandedRow, setExpandedRow] = useState<string | null>(null);
  
  const [cajaActivaId, setCajaActivaId] = useState<string | null>(null);
  const [numeroMiCaja, setNumeroMiCaja] = useState<number | null>(null);

  const [pagosSeleccionados, setPagosSeleccionados] = useState<Record<string, number>>({})
  
  const [mediosPago, setMediosPago] = useState<MedioPago[]>([{
      id: 'default', metodo: 'Transferencia', monto: 0, numeroBoleta: '', numeroTransferencia: '', banco: ''
  }])

  const [modalAbonoLibreAbierto, setModalAbonoLibreAbierto] = useState(false)
  const [modalRxAbierto, setModalRxAbierto] = useState(false)
  const [montoAbonoLibre, setMontoAbonoLibre] = useState<number | ''>('')
  const [metodoAbonoLibre, setMetodoAbonoLibre] = useState('Transferencia')
  const [numeroBoletaAbonoLibre, setNumeroBoletaAbonoLibre] = useState('')
  const [numeroTransferenciaAbonoLibre, setNumeroTransferenciaAbonoLibre] = useState('')
  const [bancoAbonoLibre, setBancoAbonoLibre] = useState('')
  const [notaAbonoLibre, setNotaAbonoLibre] = useState('')

  const [notaPago, setNotaPago] = useState('')
 
  const [pagoAImprimir, setPagoAImprimir] = useState<any>(null)
  const [pagoCorreo, setPagoCorreo] = useState<any>(null)

  const [editandoPagoId, setEditandoPagoId] = useState<string | null>(null)
  const [nuevoMetodoPago, setNuevoMetodoPago] = useState<string>('')

  const montoTotalAPagar = Object.values(pagosSeleccionados).reduce((a, b) => a + b, 0);

  useEffect(() => {
    if (montoTotalAPagar > 0) {
        setMediosPago(prev => {
            const totalPrev = prev.reduce((a, b) => a + b.monto, 0);
            if (totalPrev !== montoTotalAPagar) {
                return rebalancearMontos(prev, montoTotalAPagar);
            }
            return prev;
        });
    } else {
         setMediosPago([{
            id: 'default', metodo: 'Transferencia', monto: 0, numeroBoleta: '', numeroTransferencia: '', banco: ''
        }]);
    }
  }, [montoTotalAPagar]);

  const rebalancearMontos = (medios: MedioPago[], total: number) => {
    if (medios.length === 0) return medios;
    const split = Math.floor(total / medios.length);
    let rem = total % medios.length;
    return medios.map((m, i) => ({
        ...m,
        monto: split + (i === 0 ? rem : 0)
    }));
  };

  useEffect(() => {
    if (paciente_id) cargarDatosFinancieros()
  }, [paciente_id])

  const getDetalles = (comentario: string) => { try { return JSON.parse(comentario || '[]'); } catch(e) { return []; } }

  const registrarAuditoria = async (accion: string, tabla: string, registroId: string | null, datosAnteriores: any, datosNuevos: any, detalles: string) => {
    try {
      await supabase.from('auditoria_clinica').insert([{
        usuario_id: usuarioLogueado?.id,
        accion,
        tabla,
        detalles,
        paciente_id: paciente_id,
        registro_afectado_id: registroId,
        user_agent: window.navigator.userAgent,
        rut_usuario: perfil?.rut || null,
        nombre_usuario: perfil?.nombre_completo || usuarioLogueado?.email || 'Sistema',
        rol_al_momento: perfil?.rol || null,
        datos_anteriores: datosAnteriores,
        datos_nuevos: datosNuevos
      }]);
    } catch (error) {
      console.error("No se pudo registrar la auditoría:", error);
    }
  };

  async function cargarDatosFinancieros() {
    setCargando(true)
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
          setUsuarioLogueado(session.user);
          const { data: perfilData } = await supabase.from('perfiles').select('rol, nombre_completo, rut').eq('id', session.user.id).single();
          setPerfil(perfilData);
      }

      const { data: bancosData } = await supabase.from('bancos').select('nombre').eq('activo', true).order('nombre', { ascending: true });
      if (bancosData) setListaBancos(bancosData);

      if (session?.user) {
          const miCaja = await obtenerMiCaja(session.user.id).catch(() => null);
          setCajaActivaId(miCaja?.id || null);
          setNumeroMiCaja(miCaja?.numero_caja ?? null);
      }

      const { data: pacData } = await supabase.from('pacientes').select('*').eq('id', paciente_id).single()
      setPacienteInfo(pacData)

      // Todos los tratamientos del paciente: los aprobados forman la deuda exigible; para "abono a tratamiento/s"
      // sirven todos (un tratamiento recién se aprueba al evolucionar algo), del más nuevo al más antiguo
      const { data: todosLosPresupuestos } = await supabase
        .from('presupuestos')
        .select('id, nombre_tratamiento, aprobado, estado, created_at, fecha_creacion')
        .eq('paciente_id', paciente_id)
      const fechaPlan = (p: any) => new Date(p.fecha_creacion || p.created_at || 0).getTime();
      const presupuestosOrdenados = [...(todosLosPresupuestos || [])].sort((a, b) => fechaPlan(b) - fechaPlan(a));
      const presupuestosPaciente = presupuestosOrdenados.filter(p => p.aprobado === true);
      const idsAprobados = new Set(presupuestosPaciente.map(p => p.id));

      const idsPresupuestos = presupuestosOrdenados.map(p => p.id);
      let itemsConDeuda: any[] = [];
      let deudaPlanCompleto = 0;
      let planesParaVista: any[] = [];
      let tratamientosParaAbono: TratamientoPorPagar[] = [];

      if (idsPresupuestos.length > 0) {
        const { data: itemsData } = await supabase
            .from('presupuesto_items')
            .select(`id, observacion, precio_pactado, abonado, estado, progreso, diente_id, profesional_id, presupuesto_id,
                prestaciones:prestacion_id("Nombre Accion", "Nombre"), profesional:profesional_id(nombre, apellido)`)
            .in('presupuesto_id', idsPresupuestos)
            .not('estado', 'eq', 'cancelada');

        const todosLosItemsMapeados = (itemsData || []).map(item => {
            const precio = Number(item.precio_pactado || 0);
            const abonado = Number(item.abonado || 0);
            const deuda = precio - abonado;
            let nombreDisplay = item.observacion || "Tratamiento";
            
            if (item.prestaciones) {
                const pres = Array.isArray(item.prestaciones) ? (item.prestaciones[0] as Record<string, any>) : (item.prestaciones as Record<string, any>);
                nombreDisplay = pres?.["Nombre Accion"] || pres?.["Nombre"] || nombreDisplay;
            } else if (item.observacion && item.observacion.includes('|')) {
                nombreDisplay = item.observacion.split('|')[0].trim();
            }

            const prof = Array.isArray(item.profesional) ? item.profesional[0] : item.profesional;
            const doctor = prof ? `Dr/a. ${(prof as any).nombre || ''} ${(prof as any).apellido || ''}`.trim() : 'Sin asignar';
            return { ...item, deuda, nombreDisplay, doctor };
        });
        // Para abonar a tratamientos sirven todas las prestaciones con algo por pagar, aunque no se hayan realizado
        tratamientosParaAbono = presupuestosOrdenados.map(plan => ({
            id: plan.id,
            nombre: plan.nombre_tratamiento || 'Tratamiento General',
            detalle: [
                String(plan.estado || '').toLowerCase().includes('borrador') ? 'Borrador' : String(plan.estado || '').toLowerCase().includes('finaliz') ? 'Finalizado' : plan.aprobado ? 'Activo' : 'Sin aprobar',
                (plan.fecha_creacion || plan.created_at) ? new Date(plan.fecha_creacion || plan.created_at).toLocaleDateString('es-CL', { day: '2-digit', month: 'short', year: 'numeric' }) : '',
            ].filter(Boolean).join(' · '),
            prestaciones: todosLosItemsMapeados
                .filter(item => item.presupuesto_id === plan.id && item.deuda > 0 && String(item.estado || '').toLowerCase() !== 'cancelada')
                .map(item => ({ ...item, precio_pactado: Number(item.precio_pactado || 0) }) as PrestacionPorPagar),
        })).filter(t => t.prestaciones.length > 0);
        const itemsExigibles = todosLosItemsMapeados.filter(item => idsAprobados.has(item.presupuesto_id) && item.deuda > 0 && (item.estado === 'realizado' || Number(item.progreso || 0) > 0));

        planesParaVista = (presupuestosPaciente || []).map(plan => {
          const itemsDelPlan = itemsExigibles.filter(item => item.presupuesto_id === plan.id);
          const deudaDelPlan = itemsDelPlan.reduce((acc, item) => acc + item.deuda, 0);
          return { id: plan.id, nombre: plan.nombre_tratamiento || 'Tratamiento General', deudaTotal: deudaDelPlan };
        }).filter(p => p.deudaTotal > 0);

        deudaPlanCompleto = itemsExigibles.reduce((acc, item) => acc + item.deuda, 0);
        itemsConDeuda = itemsExigibles.filter(item => String(item.estado || 'pendiente').toLowerCase() !== 'cancelada');
      }
      setDeudas(itemsConDeuda);
      setTratamientosPorPagar(tratamientosParaAbono);
      setDeudaTotalPlan(deudaPlanCompleto);
      setPlanesDetallados(planesParaVista);

      const { data: pagosData } = await supabase.from('pagos').select('*, perfiles:anulado_por(nombre_completo), receptor:profesional_id(nombre_completo)')
        .eq('paciente_id', paciente_id).order('fecha_pago', { ascending: false })
      
      const agruparPagos = (pagosBrutos: any[]) => {
          const grupos: any = {};
          pagosBrutos.forEach(p => {
              const comentariosParsed = getDetalles(p.comentario);
              
              let descripcionTratamiento = 'Abono general';
              if (comentariosParsed.length > 0) {
                  const d = comentariosParsed[0];
                  descripcionTratamiento = `${d.prestacion}${d.diente ? ` (Pza ${d.diente})` : ''}`;
              }

              if (!grupos[p.fecha_pago]) {
                  grupos[p.fecha_pago] = {
                      ...p,
                      monto: Number(p.monto),
                      metodos_detalle: [{ id: p.id, metodo: p.metodo_pago, monto: Number(p.monto), boleta: p.numero_boleta, ref: p.numero_referencia, descripcion: descripcionTratamiento }],
                      comentarios_raw: [...comentariosParsed],
                      rawPagos: [p]
                  };
              } else {
                  grupos[p.fecha_pago].monto += Number(p.monto);
                  grupos[p.fecha_pago].metodos_detalle.push({ id: p.id, metodo: p.metodo_pago, monto: Number(p.monto), boleta: p.numero_boleta, ref: p.numero_referencia, descripcion: descripcionTratamiento });
                  grupos[p.fecha_pago].comentarios_raw.push(...comentariosParsed);
                  grupos[p.fecha_pago].rawPagos.push(p);
                  if (!grupos[p.fecha_pago].nota && p.nota) grupos[p.fecha_pago].nota = p.nota;
                  
                  const metodosSet = new Set(grupos[p.fecha_pago].metodos_detalle.map((m:any) => m.metodo));
                  grupos[p.fecha_pago].metodo_pago = Array.from(metodosSet).join(' + ');

                  const boletasSet = new Set(grupos[p.fecha_pago].metodos_detalle.map((m:any) => m.boleta).filter((b:any) => b && b !== 'S/N'));
                  grupos[p.fecha_pago].numero_boleta = Array.from(boletasSet).join(' | ');

                  const refSet = new Set(grupos[p.fecha_pago].metodos_detalle.map((m:any) => m.ref).filter(Boolean));
                  grupos[p.fecha_pago].numero_referencia = Array.from(refSet).join(' | ');
              }
          });

          Object.values(grupos).forEach((g: any) => {
              const agrupados = Object.values(g.comentarios_raw.reduce((acc: any, curr: any) => {
                  const key = curr.prestacion + (curr.diente || '');
                  if (!acc[key]) acc[key] = { ...curr };
                  else acc[key].abonado_ahora += curr.abonado_ahora;
                  return acc;
              }, {}));
              g.comentario = JSON.stringify(agrupados); 
          });

          return Object.values(grupos).sort((a: any, b: any) => new Date(b.fecha_pago).getTime() - new Date(a.fecha_pago).getTime());
      }

      setHistorialPagos(agruparPagos(pagosData || []));

    } catch (error) { toast.error("Error al cargar la información financiera") } finally { setCargando(false) }
  }

  const toggleSeleccionPago = (itemId: string, deudaMaxima: number) => {
    setPagosSeleccionados(prev => {
        const nuevos = { ...prev };
        if (nuevos[itemId] !== undefined) delete nuevos[itemId];
        else nuevos[itemId] = deudaMaxima;
        return nuevos;
    });
  }

  const handleMontoParcialChange = (itemId: string, monto: number, deudaMaxima: number) => {
    setPagosSeleccionados(prev => ({ ...prev, [itemId]: Math.min(Math.max(0, monto), deudaMaxima) }));
  }

  const agregarMedioPago = () => {
    setMediosPago(prev => {
        const nuevos = [...prev, {
            id: Math.random().toString(36).substring(7),
            metodo: 'Tarjeta de Débito',
            monto: 0,
            numeroBoleta: prev[0]?.numeroBoleta || '',
            numeroTransferencia: '',
            banco: ''
        }];
        return rebalancearMontos(nuevos, montoTotalAPagar);
    });
  };

  const eliminarMedioPago = (id: string) => {
    setMediosPago(prev => {
        const nuevos = prev.filter(m => m.id !== id);
        return rebalancearMontos(nuevos, montoTotalAPagar);
    });
  };

  const updateMedioPago = (id: string, field: keyof MedioPago, value: any) => {
    setMediosPago(prev => prev.map(m => m.id === id ? { ...m, [field]: value } : m));
  };

  const handleMontoManualChange = (id: string, nuevoMonto: number) => {
    setMediosPago(prev => {
        const index = prev.findIndex(m => m.id === id);
        if (index === -1) return prev;
        
        const validMonto = Math.min(Math.max(0, nuevoMonto), montoTotalAPagar);
        let nuevos = [...prev];
        nuevos[index] = { ...nuevos[index], monto: validMonto };

        const restante = montoTotalAPagar - validMonto;
        const otrosCount = nuevos.length - 1;

        if (otrosCount > 0) {
            const split = Math.floor(restante / otrosCount);
            let rem = restante % otrosCount;
            nuevos = nuevos.map((m, i) => {
                if (i === index) return m;
                const amount = split + (rem > 0 ? 1 : 0);
                rem--;
                return { ...m, monto: amount };
            });
        } else {
            nuevos[index].monto = montoTotalAPagar;
        }
        return nuevos;
    });
  };

  const prepararMiCaja = async (): Promise<string | null> => {
    if (!puedeVerFinanzas) { toast.error("Solo administración y recepción pueden registrar pagos."); return null; }
    if (!usuarioLogueado?.id) { toast.error("Sesión no válida. Vuelve a iniciar sesión."); return null; }
    try {
      const { caja, recienAbierta } = await asegurarMiCaja(usuarioLogueado.id, perfil?.nombre_completo || usuarioLogueado.email || 'Usuario');
      setCajaActivaId(caja.id);
      setNumeroMiCaja(caja.numero_caja ?? null);
      if (recienAbierta) toast.info(`Se abrió tu caja #${caja.numero_caja}. Los pagos de tu turno quedarán en ella.`);
      return caja.id;
    } catch (e) {
      console.error(e);
      toast.error("No se pudo abrir tu caja. Intenta nuevamente.");
      return null;
    }
  }

  // Clave de la operación de cobro: si se corta internet y se reintenta, el servidor reconoce
  // que ese pago ya quedó registrado y no lo duplica. Se renueva solo cuando el pago se confirma.
  // La clave se mantiene solo si se reintenta exactamente el mismo cobro (mismos montos, medios y prestaciones).
  const claveAbonoRef = useRef<{ huella: string; clave: string } | null>(null)
  const clavePagoRef = useRef<{ huella: string; clave: string } | null>(null)
  const nuevaClave = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)
  const claveDe = (ref: React.MutableRefObject<{ huella: string; clave: string } | null>, lineas: any[], extra: any) => {
    const huella = JSON.stringify([lineas.map(({ fecha_pago, ...resto }) => resto), extra])
    if (!ref.current || ref.current.huella !== huella) ref.current = { huella, clave: nuevaClave() }
    return ref.current.clave
  }

  const procesarAbonoLibre = async (porTuu = false) => {
    if (!montoAbonoLibre || Number(montoAbonoLibre) <= 0) return toast.error("Ingrese un monto válido");
    
    if (metodoAbonoLibre !== 'Saldo a Favor' && !porTuu) {
        if (!numeroBoletaAbonoLibre.trim()) return toast.error("Debe ingresar el número de boleta SII obligatoriamente.");
        if (metodoAbonoLibre === 'Transferencia') {
            if (!numeroTransferenciaAbonoLibre.trim() || !bancoAbonoLibre.trim()) return toast.error("Debe ingresar el N° de transferencia y seleccionar un banco obligatoriamente.");
        }
    }

    const cajaId = await prepararMiCaja();
    if (!cajaId) return;

    setCargandoAccion(true);
    try {
        const fechaPagoTransaccion = new Date().toISOString(); 
        const montoNuevo = Number(montoAbonoLibre);
        const saldoActual = Number(pacienteInfo?.saldo_a_favor || 0);
        const detalleAbono = [{ prestacion: "Ingreso Manual a Saldo a Favor", diente: null, precio: montoNuevo, doctor: "-", abonado_ahora: montoNuevo }];

        const lineasAbono = [{
                paciente_id: paciente_id,
                monto: montoNuevo,
                metodo_pago: metodoAbonoLibre,
                numero_boleta: numeroBoletaAbonoLibre.trim(),
                numero_referencia: metodoAbonoLibre === 'Transferencia' ? `${bancoAbonoLibre.trim()} - Ref: ${numeroTransferenciaAbonoLibre.trim()}` : null,
                profesional_id: usuarioLogueado?.id,
                fecha_pago: fechaPagoTransaccion,
                comentario: JSON.stringify(detalleAbono),
                nota: notaAbonoLibre.trim() || null,
                caja_id: cajaId
            }];
        const porMaquina = porTuu ? await tuu.cobrar({ pacienteId: paciente_id, metodo: metodoAbonoLibre, lineas: lineasAbono, saldoUsado: 0 }) : null;
        if (porMaquina === 'pendiente') return setModalAbonoLibreAbierto(false);
        if (porTuu && !porMaquina) return;
        const { data: idsPago, error: errPago } = porMaquina ? { data: porMaquina.ids, error: null } : await supabase.rpc('registrar_pago', {
            p_lineas: lineasAbono,
            p_saldo_usado: 0,
            p_clave: claveDe(claveAbonoRef, lineasAbono, 0),
        });
        if (errPago) throw errPago;
        claveAbonoRef.current = null;
        const idNuevoPago = Array.isArray(idsPago) ? idsPago[0] : null;
        const { data: nuevoPago, error: errLeer } = await supabase.from('pagos').select('*').eq('id', idNuevoPago).single();
        if (errLeer) throw errLeer;
        
        await registrarAuditoria(
            'INSERT_ABONO_MANUAL',
            'pagos',
            nuevoPago?.id,
            { saldo_a_favor_anterior: saldoActual },
            { saldo_a_favor_nuevo: saldoActual + montoNuevo, pago: nuevoPago },
            `Ingresó $${montoNuevo.toLocaleString('es-CL')} al saldo a favor de ${pacienteInfo?.nombre} ${pacienteInfo?.apellido} (RUT: ${pacienteInfo?.rut}). Método: ${porMaquina ? porMaquina.metodo : metodoAbonoLibre}.${notaAbonoLibre.trim() ? ` Comentario: ${notaAbonoLibre.trim()}` : ''}`
        );

        toast.success(`Se agregaron $${montoNuevo.toLocaleString('es-CL')} al Saldo a Favor.`);
        setModalAbonoLibreAbierto(false);
        setMontoAbonoLibre(''); setNumeroBoletaAbonoLibre(''); setNumeroTransferenciaAbonoLibre(''); setBancoAbonoLibre(''); setNotaAbonoLibre('');
        await cargarDatosFinancieros();

        if(window.confirm("¿Desea imprimir el comprobante de este ingreso?")) {
            imprimirComprobante({
                ...nuevoPago,
                metodos_detalle: [{ metodo: nuevoPago.metodo_pago, monto: nuevoPago.monto, boleta: nuevoPago.numero_boleta, ref: nuevoPago.numero_referencia }]
            });
        }
    } catch (e: any) { toast.error("No se pudo confirmar el ingreso", { description: 'Revisa tu conexión y vuelve a intentarlo: si ya había quedado registrado, no se duplicará.' }); } finally { setCargandoAccion(false); }
  }

  const procesarPagoCaja = async (porTuu = false) => {
    if (montoTotalAPagar <= 0) return toast.error("Seleccione al menos un tratamiento para pagar e ingrese un monto válido.");

    const sumMedios = mediosPago.reduce((acc, m) => acc + m.monto, 0);
    if (sumMedios !== montoTotalAPagar) return toast.error("La suma de los métodos de pago no coincide con el total seleccionado.");

    const saldoActual = Number(pacienteInfo?.saldo_a_favor || 0);
    let totalSaldoUsado = 0;

    for (const m of mediosPago) {
        if (m.monto <= 0) return toast.error("Todos los métodos de pago deben tener un monto mayor a 0.");
        if (m.metodo === 'Saldo a Favor') {
            totalSaldoUsado += m.monto;
        } else {
            if (!(porTuu && esTarjeta(m.metodo)) && !m.numeroBoleta.trim()) return toast.error(`Debe ingresar el N° de Boleta para el pago de $${m.monto.toLocaleString('es-CL')}.`);
            if (m.metodo === 'Transferencia') {
                if (!m.numeroTransferencia.trim() || !m.banco.trim()) return toast.error(`Faltan datos de transferencia para el pago de $${m.monto.toLocaleString('es-CL')}.`);
            }
        }
    }

    if (totalSaldoUsado > saldoActual) return toast.error("Fondos insuficientes en Billetera Virtual para cubrir el monto asignado.");

    const cajaId = await prepararMiCaja();
    if (!cajaId) return;

    setCargandoAccion(true);
    let detallesDelPago: any[] = [];
    let idsGenerados: string[] = [];
    const lineasPago: any[] = [];
    const fechaPagoTransaccion = new Date().toISOString(); 
    
    try {
        const itemIdsAPagar = Object.keys(pagosSeleccionados);
        let metodosRestantes = mediosPago.map(m => ({ ...m })); 

        for (const itemId of itemIdsAPagar) {
            let aAbonarItem = pagosSeleccionados[itemId];
            if (aAbonarItem <= 0) continue;

            const itemInfo = deudas.find(d => d.id === itemId);
            if (!itemInfo) continue;

            while (aAbonarItem > 0 && metodosRestantes.length > 0) {
                let metodoActual = metodosRestantes[0];
                let montoTomado = Math.min(aAbonarItem, metodoActual.monto);

                if (montoTomado > 0) {
                    const detalleItem = {
                        id: itemInfo.id,
                        prestacion: itemInfo.nombreDisplay,
                        diente: itemInfo.diente_id,
                        precio: itemInfo.precio_pactado,
                        doctor: itemInfo.doctor,
                        abonado_ahora: montoTomado
                    };
                    detallesDelPago.push(detalleItem);

                    lineasPago.push({
                        paciente_id: paciente_id,
                        monto: montoTomado,
                        metodo_pago: metodoActual.metodo,
                        numero_boleta: metodoActual.numeroBoleta.trim() || 'S/N',
                        numero_referencia: metodoActual.metodo === 'Transferencia' ? `${metodoActual.banco.trim()} - Ref: ${metodoActual.numeroTransferencia.trim()}` : null,
                        profesional_id: itemInfo.profesional_id,
                        item_id: itemInfo.id,
                        fecha_pago: fechaPagoTransaccion,
                        comentario: JSON.stringify([detalleItem]),
                        nota: notaPago.trim() || null,
                        caja_id: cajaId
                    });

                    aAbonarItem -= montoTomado;
                    metodoActual.monto -= montoTomado;
                }

                if (metodoActual.monto <= 0) {
                    metodosRestantes.shift(); 
                }
            }
        }

        const porMaquina = porTuu ? await tuu.cobrar({ pacienteId: paciente_id, metodo: mediosPago.find(m => esTarjeta(m.metodo))!.metodo, lineas: lineasPago, saldoUsado: totalSaldoUsado }) : null;
        if (porMaquina === 'pendiente') return setPagosSeleccionados({});
        if (porTuu && !porMaquina) return;
        const { data: idsPago, error: errPago } = porMaquina ? { data: porMaquina.ids, error: null } : await supabase.rpc('registrar_pago', { p_lineas: lineasPago, p_saldo_usado: totalSaldoUsado, p_clave: claveDe(clavePagoRef, lineasPago, totalSaldoUsado) });
        if (errPago) throw errPago;
        clavePagoRef.current = null;
        idsGenerados = Array.isArray(idsPago) ? idsPago.map(String) : [];
        if (totalSaldoUsado > 0) {
            setPacienteInfo((prev: any) => ({ ...prev, saldo_a_favor: Number(prev?.saldo_a_favor || 0) - totalSaldoUsado }));
        }

        toast.success(`Pago procesado con éxito.`);
        
        await registrarAuditoria(
            'INSERT_PAGO_TRATAMIENTO',
            'pagos, presupuesto_items',
            idsGenerados.join(', '),
            { saldo_a_favor_anterior: saldoActual },
            { 
                saldo_a_favor_nuevo: saldoActual - totalSaldoUsado,
                pagos_realizados: detallesDelPago,
                total_pagado: montoTotalAPagar 
            },
            `Registró un pago selectivo de $${montoTotalAPagar.toLocaleString('es-CL')} para ${pacienteInfo?.nombre} ${pacienteInfo?.apellido}.${notaPago.trim() ? ` Comentario: ${notaPago.trim()}` : ''}`
        );

        const detallesAgrupadosParaImprimir = Object.values(detallesDelPago.reduce((acc, curr) => {
            if (!acc[curr.id]) acc[curr.id] = { ...curr };
            else acc[curr.id].abonado_ahora += curr.abonado_ahora;
            return acc;
        }, {}));

        const metodosParaImprimir = mediosPago.map(m => ({
            metodo: porMaquina && esTarjeta(m.metodo) ? porMaquina.metodo : m.metodo, 
            monto: m.monto, 
            boleta: porMaquina && esTarjeta(m.metodo) ? porMaquina.boleta : m.numeroBoleta, 
            ref: m.metodo === 'Transferencia' ? `${m.banco} - Ref: ${m.numeroTransferencia}` : porMaquina && esTarjeta(m.metodo) ? porMaquina.ref : null
        }));

        const pagoConsolidadoParaImprimir = {
            monto: montoTotalAPagar,
            metodos_detalle: metodosParaImprimir,
            fecha_pago: fechaPagoTransaccion,
            comentario: JSON.stringify(detallesAgrupadosParaImprimir)
        };

        setPagosSeleccionados({});
        setNotaPago('');
        setMediosPago([{ id: 'default', metodo: 'Transferencia', monto: 0, numeroBoleta: '', numeroTransferencia: '', banco: '' }]);
        
        await cargarDatosFinancieros();
        if(window.confirm("¿Desea imprimir el comprobante de pago ahora?")) imprimirComprobante(pagoConsolidadoParaImprimir);

    } catch (e: any) { toast.error("No se pudo confirmar el pago", { description: 'Revisa tu conexión y vuelve a apretar Pagar: si el pago ya había quedado registrado, no se duplicará.' }); } finally { setCargandoAccion(false); }
  }

  // Abono a una o varias prestaciones (cualquier monto, aunque no estén realizadas). Mismo registro que un pago
  // a tratamiento: cada línea queda en su prestación con el doctor de la prestación; al evolucionarla queda
  // a nombre del doctor que la realiza, y en la liquidación se paga cuando esté 100% pagada y realizada.
  const claveAbonoTratRef = useRef<{ huella: string; clave: string } | null>(null)
  const procesarAbonoTratamientos = async (abonos: { prestacion: PrestacionPorPagar; monto: number }[], medio: MedioAbono, porTuu = false) => {
    const total = abonos.reduce((a, x) => a + x.monto, 0);
    if (total <= 0) return toast.error('Elige al menos una prestación y un monto.');
    const esSaldo = medio.metodo === 'Saldo a Favor';
    const saldoActual = Number(pacienteInfo?.saldo_a_favor || 0);
    if (esSaldo && total > saldoActual) return toast.error('El saldo a favor no alcanza.');
    if (!esSaldo && !porTuu && !medio.boleta.trim()) return toast.error('Debe ingresar el número de boleta SII.');
    if (medio.metodo === 'Transferencia' && (!medio.transferencia.trim() || !medio.banco.trim())) return toast.error('Faltan el N° de transferencia y el banco.');
    const cajaId = await prepararMiCaja();
    if (!cajaId) return;
    setCargandoAccion(true);
    try {
      const fecha = new Date().toISOString();
      const detalles = abonos.map(({ prestacion: it, monto }) => ({ id: it.id, prestacion: it.nombreDisplay, diente: it.diente_id ?? null, precio: it.precio_pactado, doctor: it.doctor, abonado_ahora: monto }));
      const lineas = abonos.map(({ prestacion: it, monto }, k) => ({
        paciente_id, monto, metodo_pago: medio.metodo,
        numero_boleta: esSaldo ? 'S/N' : medio.boleta.trim(),
        numero_referencia: medio.metodo === 'Transferencia' ? `${medio.banco.trim()} - Ref: ${medio.transferencia.trim()}` : null,
        profesional_id: it.profesional_id ?? null, item_id: it.id, fecha_pago: fecha,
        comentario: JSON.stringify([detalles[k]]), nota: medio.nota.trim() || null, caja_id: cajaId,
      }));
      const saldoUsado = esSaldo ? total : 0;
      const porMaquina = porTuu ? await tuu.cobrar({ pacienteId: paciente_id, metodo: medio.metodo, lineas, saldoUsado }) : null;
      if (porMaquina === 'pendiente') return setModalAbonoTratAbierto(false);
      if (porTuu && !porMaquina) return;
      const { data: ids, error } = porMaquina ? { data: porMaquina.ids, error: null } : await supabase.rpc('registrar_pago', { p_lineas: lineas, p_saldo_usado: saldoUsado, p_clave: claveDe(claveAbonoTratRef, lineas, saldoUsado) });
      if (error) throw error;
      claveAbonoTratRef.current = null;
      await registrarAuditoria(
        'INSERT_ABONO_TRATAMIENTOS', 'pagos, presupuesto_items', (Array.isArray(ids) ? ids.map(String) : []).join(', '),
        { saldo_a_favor_anterior: saldoActual },
        { saldo_a_favor_nuevo: saldoActual - saldoUsado, abonos: detalles, total },
        `Abonó $${total.toLocaleString('es-CL')} (${porMaquina ? porMaquina.metodo : medio.metodo}) a ${abonos.length} prestación(es) de ${pacienteInfo?.nombre} ${pacienteInfo?.apellido}: ${detalles.map(d => `${d.prestacion}${d.diente ? ` (Pza ${d.diente})` : ''} $${d.abonado_ahora.toLocaleString('es-CL')}`).join('; ')}.${medio.nota.trim() ? ` Comentario: ${medio.nota.trim()}` : ''}`
      );
      toast.success(`Abono de $${total.toLocaleString('es-CL')} registrado.`);
      setModalAbonoTratAbierto(false);
      await cargarDatosFinancieros();
      if (window.confirm('¿Desea imprimir el comprobante de este abono?')) {
        imprimirComprobante({
          monto: total, fecha_pago: fecha, comentario: JSON.stringify(detalles),
          metodos_detalle: [{ metodo: porMaquina ? porMaquina.metodo : medio.metodo, monto: total, boleta: porMaquina ? porMaquina.boleta : esSaldo ? 'S/N' : medio.boleta.trim(), ref: medio.metodo === 'Transferencia' ? `${medio.banco} - Ref: ${medio.transferencia}` : porMaquina?.ref || null }],
        });
      }
    } catch (e: any) {
      toast.error('No se pudo registrar el abono', { description: String(e?.message || '').includes('insuficiente') ? 'El saldo a favor cambió: recarga la página.' : 'Revisa tu conexión y vuelve a intentarlo: si ya había quedado registrado, no se duplicará.' });
    } finally { setCargandoAccion(false); }
  }

  // Cobro que quedó a medias (se cerró la página o se cortó internet)
  const retomarCobroTuu = async (c: any) => {
    if (!(await prepararMiCaja())) return; // si la caja original ya cerró, el pago queda en la de quien lo termina
    const x = await tuu.retomar(c); if (!x || x === 'pendiente') return;
    await registrarAuditoria('INSERT_PAGO_TUU_RETOMADO', 'pagos', x.ids.join(', '), null, { pagos: x.ids, boleta: x.boleta }, `Registró un cobro de $${Number(c.monto).toLocaleString('es-CL')} hecho en la máquina TUU que había quedado sin terminar.`);
    toast.success('Pago registrado.');
    await cargarDatosFinancieros();
  }

  const reversarPago = async (pago: any) => {
    if (perfil?.rol !== 'ADMIN' && perfil?.rol !== 'RECEPCIONISTA') return toast.error('No tienes permisos para anular pagos.')

    if (pago.estado === 'Anulado') return toast.info("Esta transacción ya fue anulada.");
    const esAbonoLibre = !pago.rawPagos[0].item_id;
    const mensajeConfirmacion = esAbonoLibre
      ? `Estás a punto de anular un INGRESO al Saldo a Favor por $${Number(pago.monto).toLocaleString('es-CL')}.\n\nAl presionar "ACEPTAR", se anulará el ingreso y el monto se DESCONTARÁ del Saldo a Favor del paciente (por ejemplo, si se le devolvió el dinero o fue un error).\n\nSi ese saldo ya se usó en otros pagos, no se podrá anular.`
      : `Estás a punto de quitar un PAGO A TRATAMIENTO por $${Number(pago.monto).toLocaleString('es-CL')}.\n\nAl presionar "ACEPTAR", la deuda vuelve a los tratamientos y el dinero queda en el Saldo a Favor (Billetera Virtual) del paciente.\n\nEl pago sigue contado en la caja del día en que se cobró, porque ese dinero sí entró.`;

    if (!window.confirm(mensajeConfirmacion)) return;

    const motivo = window.prompt("Por favor, ingresa el motivo de la anulación (Obligatorio):");
    if (!motivo || motivo.trim() === '') {
        return toast.info("Anulación cancelada. Es obligatorio ingresar un motivo.");
    }

    setCargandoAccion(true);
    try {
      const saldoActual = Number(pacienteInfo?.saldo_a_favor || 0);
      const { data: resultado, error: errAnular } = await supabase.rpc('pasar_pagos_a_saldo', {
        p_pago_ids: pago.rawPagos.map((p: any) => String(p.id)),
        p_motivo: motivo.trim(),
      });
      if (errAnular) throw errAnular;
      const nuevoSaldo = Number((resultado as any)?.saldo_nuevo ?? saldoActual);
      setPacienteInfo((prev: any) => ({ ...prev, saldo_a_favor: nuevoSaldo }));

      const detallesAuditoria = esAbonoLibre 
          ? `Anuló un ingreso manual agrupado de $${pago.monto.toLocaleString('es-CL')}. Se descuenta de SALDO A FAVOR. Motivo: ${motivo.trim()}`
          : `Quitó un pago agrupado a tratamiento de $${pago.monto.toLocaleString('es-CL')} y lo pasó a SALDO A FAVOR (el pago sigue vigente como abono libre). Motivo: ${motivo.trim()}`;

      const idsPagos = pago.rawPagos.map((p:any) => p.id).join(', ');
      await registrarAuditoria(
          'UPDATE_ANULACION_PAGO',
          'pagos',
          idsPagos,
          { estado_anterior: 'Completado', saldo_anterior: saldoActual },
          { estado_nuevo: esAbonoLibre ? 'Anulado' : 'Pasado a saldo a favor', saldo_nuevo: nuevoSaldo, motivo: motivo.trim(), resultado },
          detallesAuditoria
      );
      
      toast.success(esAbonoLibre ? "Ingreso anulado. El saldo a favor fue ajustado." : "Pago pasado al saldo a favor. La deuda volvió a los tratamientos.");
      await cargarDatosFinancieros();
    } catch (e: any) { toast.error("No se pudo anular", { description: e?.message }); } finally { setCargandoAccion(false); }
  }

  const handleEditarSaldoAFavor = async () => {
    if (perfil?.rol !== 'ADMIN') return toast.error("Solo los administradores pueden editar el saldo manualmente.");
    const motivo = window.prompt("⚠️ ¡ACCIÓN DELICADA! ⚠️\n\nEstás a punto de SOBREESCRIBIR el saldo a favor del paciente.\nEsta acción es para corregir errores y debe usarse con extrema precaución.\n\nPor favor, ingresa un motivo claro para esta corrección (ej: 'Ajuste por error en vuelto del 15/05'):");
    if (!motivo || motivo.trim() === '') return toast.info("La edición fue cancelada. No se ingresó un motivo.");

    const nuevoSaldoStr = window.prompt("Ahora, ingresa el NUEVO MONTO EXACTO del saldo a favor (solo números):");
    if (nuevoSaldoStr === null) return toast.info("Edición cancelada.");
    const nuevoSaldo = Number(nuevoSaldoStr);
    if (isNaN(nuevoSaldo) || nuevoSaldo < 0) return toast.error("Monto inválido. Por favor, ingresa solo números positivos.");

    const confirmacionFinal = window.confirm(`CONFIRMACIÓN FINAL:\n\nEl saldo a favor de ${pacienteInfo?.nombre} ${pacienteInfo?.apellido} se establecerá en:\n\n$${nuevoSaldo.toLocaleString('es-CL')}\n\nMotivo: ${motivo.trim()}\n\n¿Estás absolutamente seguro? Esta acción no se puede deshacer fácilmente.`);
    if (!confirmacionFinal) return toast.info("Edición cancelada por el usuario.");

    setCargandoAccion(true);
    try {
      const saldoAnterior = Number(pacienteInfo?.saldo_a_favor || 0);
      await supabase.from('pacientes').update({ saldo_a_favor: nuevoSaldo }).eq('id', paciente_id);
      
      await registrarAuditoria(
          'UPDATE_EDICION_SALDO',
          'pacientes',
          paciente_id,
          { saldo_a_favor: saldoAnterior },
          { saldo_a_favor: nuevoSaldo, motivo: motivo.trim() },
          `Admin cambió saldo de $${saldoAnterior.toLocaleString('es-CL')} a $${nuevoSaldo.toLocaleString('es-CL')}. Motivo: ${motivo.trim()}`
      );

      toast.success("Saldo a favor actualizado manualmente.");
      await cargarDatosFinancieros();
    } catch (e) { toast.error("Error al actualizar el saldo."); } finally { setCargandoAccion(false); }
  }

  const guardarNuevoMetodoPago = async (pagoId: string, metodoAnterior: string) => {
    if (!nuevoMetodoPago || nuevoMetodoPago === metodoAnterior) {
        setEditandoPagoId(null);
        return;
    }

    setCargandoAccion(true);
    try {
        const { error } = await supabase
            .from('pagos')
            .update({ metodo_pago: nuevoMetodoPago })
            .eq('id', pagoId);

        if (error) throw error;

        await registrarAuditoria(
            'UPDATE_METODO_PAGO',
            'pagos',
            pagoId,
            { metodo_anterior: metodoAnterior },
            { metodo_nuevo: nuevoMetodoPago },
            `Cambió método de pago de ${metodoAnterior} a ${nuevoMetodoPago} para solventar error de digitación.`
        );

        toast.success('Método de pago actualizado');
        setEditandoPagoId(null);
        await cargarDatosFinancieros();
    } catch (error: any) {
        toast.error('Error al actualizar', { description: error.message });
    } finally {
        setCargandoAccion(false);
    }
  };

  const imprimirComprobante = async (pago: any) => {
    setPagoAImprimir(pago);
    const toastId = toast.loading("Preparando comprobante profesional...");
    
    setTimeout(async () => {
        try {
            const html2pdf = (await import('html2pdf.js')).default;
            const element = document.getElementById('comprobante-impresion-pdf');
            
            if (!element) {
                toast.error("Error al localizar el documento", { id: toastId });
                return;
            }

            const opt = {
                margin: [15, 15, 20, 15] as [number, number, number, number],
                filename: `Comprobante_${pacienteInfo?.rut || 'Pago'}.pdf`,
                image: { type: 'jpeg', quality: 1 } as const,
                html2canvas: { scale: 2, useCORS: true, letterRendering: true, backgroundColor: '#ffffff', scrollY: 0, windowWidth: 720 },
                jsPDF: { unit: 'mm', format: 'letter', orientation: 'portrait' } as const,
                pagebreak: { mode: ['css', 'legacy'] as const }
            };

            await html2pdf().set(opt).from(element).toPdf().get('pdf').then((pdf: any) => {
                window.open(pdf.output('bloburl'), '_blank');
            });

            toast.success("Comprobante generado con éxito", { id: toastId });
        } catch (error) {
            console.error(error);
            toast.error("Error al generar el PDF", { id: toastId });
        }
    }, 200); 
  }

  if (cargando) return (
    <div className="h-full min-h-[400px] flex flex-col items-center justify-center print:hidden">
      <Loader2 className="animate-spin text-emerald-500 mb-4" size={45} />
      <p className="text-[11px] font-bold text-slate-400 tracking-wide">Cargando estado de cuenta...</p>
    </div>
  )

  const deudaTotal = deudas.reduce((acc, curr) => acc + curr.deuda, 0);
  const deudaPlan = deudaTotalPlan;
  const saldoAFavor = Number(pacienteInfo?.saldo_a_favor || 0);
  const pagosNoAnulados = historialPagos.filter((p: any) => p.estado !== 'Anulado');
  const totalPagado = pagosNoAnulados.reduce((acc: number, p: any) => acc + Number(p.monto || 0), 0);
  const pagosVigentes = pagosNoAnulados.length;

  if (perfil && !puedeVerFinanzas) {
    return (
      <div className="h-full min-h-[400px] flex items-center justify-center">
        <Loader2 className="animate-spin text-slate-300" size={32} />
      </div>
    )
  }

  const detallesImpresion = getDetalles(pagoAImprimir?.comentario);

  return (
    <>
      <ModalAbonoTratamientos
        abierto={modalAbonoTratAbierto}
        tratamientos={tratamientosPorPagar}
        saldoAFavor={Number(pacienteInfo?.saldo_a_favor || 0)}
        bancos={listaBancos}
        cargando={cargandoAccion}
        onClose={() => setModalAbonoTratAbierto(false)}
        onConfirmar={procesarAbonoTratamientos}
        tuu={tuu.listo}
      />
      {modalRxAbierto && (
        <ModalRxTomada
          pacienteId={String(paciente_id)}
          pacienteNombre={`${pacienteInfo?.nombre || ''} ${pacienteInfo?.apellido || ''}`.trim()}
          mostrarIrAPagos={false}
          onClose={() => setModalRxAbierto(false)}
          onGuardado={() => cargarDatosFinancieros()}
        />
      )}
      <div className="p-3 sm:p-5 text-left h-full print:hidden max-w-full overflow-x-hidden">

        {/* CABECERA: título y acciones principales */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-800 leading-tight">Pagos</h2>
              <p className="text-sm text-slate-500">{pacienteInfo?.nombre} {pacienteInfo?.apellido}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <button onClick={() => setModalRxAbierto(true)} className="px-3.5 py-2 rounded-lg text-sm font-semibold text-slate-600 bg-white border border-slate-200 hover:border-[#0596AF] hover:text-[#0596AF] transition flex items-center gap-1.5">
                  <ScanLine size={16} /> Rx tomada
                </button>
                <button disabled={!puedeVerFinanzas} onClick={() => setModalAbonoLibreAbierto(true)} className="px-3.5 py-2 rounded-lg text-sm font-semibold text-[#047C91] bg-[#E6F6F9] border border-[#0596AF]/30 hover:bg-[#d6eff3] transition flex items-center gap-1.5 disabled:opacity-50">
                  <Wallet size={16} /> Cargar saldo a favor
                </button>
                <button disabled={!puedeVerFinanzas} onClick={() => setModalAbonoTratAbierto(true)} className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#FCB62C] hover:bg-[#F2A817] text-[#071B39] shadow-sm transition flex items-center gap-1.5 disabled:opacity-50">
                  <Plus size={16} strokeWidth={2.5} /> Abonar a tratamientos
                </button>
            </div>
        </div>

        {/* CONTENEDOR PRINCIPAL */}
        <div className="flex flex-col gap-4">

          {puedeVerFinanzas && <PendientesTuu pacienteId={paciente_id} esAdmin={perfil?.rol === 'ADMIN'} vuelta={tuu.vuelta} alRetomar={retomarCobroTuu} />}

          {/* RESUMEN EN TRES NÚMEROS */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white p-4 rounded-xl border border-slate-200">
              <p className="text-xs font-semibold text-slate-500">Por cobrar</p>
              <p className={`text-2xl font-bold tracking-tight mt-0.5 ${deudaTotal > 0 ? 'text-red-600' : 'text-emerald-600'}`}>${deudaTotal.toLocaleString('es-CL')}</p>
              {planesDetallados.length > 1 && deudaPlan > deudaTotal ? (
                <details className="mt-1 text-xs text-slate-500">
                  <summary className="cursor-pointer select-none hover:text-slate-700">Plan completo: ${deudaPlan.toLocaleString('es-CL')}</summary>
                  <div className="mt-1.5 space-y-1">
                    {planesDetallados.map(plan => (
                      <div key={plan.id} className="flex justify-between gap-2">
                        <span className="truncate">{plan.nombre}</span><span className="font-semibold text-slate-700">${plan.deudaTotal.toLocaleString('es-CL')}</span>
                      </div>
                    ))}
                  </div>
                </details>
              ) : deudaPlan > deudaTotal ? (
                <p className="mt-1 text-xs text-slate-500">Plan completo: ${deudaPlan.toLocaleString('es-CL')}</p>
              ) : (
                <p className="mt-1 text-xs text-slate-400">{deudaTotal > 0 ? 'Tratamientos aprobados con saldo' : 'Paciente al día'}</p>
              )}
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200">
              <p className="text-xs font-semibold text-slate-500">Saldo a favor</p>
              <p className={`text-2xl font-bold tracking-tight mt-0.5 ${saldoAFavor > 0 ? 'text-[#047C91]' : 'text-slate-400'}`}>${saldoAFavor.toLocaleString('es-CL')}</p>
              <div className="mt-1 flex flex-wrap gap-3 text-xs font-semibold">
                {perfil?.rol === 'ADMIN' && (<button onClick={handleEditarSaldoAFavor} className="text-slate-500 hover:text-[#0596AF]">Editar</button>)}
                {puedeVerFinanzas && saldoAFavor > 0 && (<button onClick={() => router.push(`/devoluciones?paciente=${paciente_id}`)} className="text-slate-500 hover:text-[#0596AF]">Devolver dinero</button>)}
                {!(perfil?.rol === 'ADMIN') && !(puedeVerFinanzas && saldoAFavor > 0) && <span className="font-normal text-slate-400">Disponible para pagar</span>}
              </div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200">
              <p className="text-xs font-semibold text-slate-500">Total pagado</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5 text-slate-800">${totalPagado.toLocaleString('es-CL')}</p>
              <p className="mt-1 text-xs text-slate-400">{pagosVigentes === 1 ? '1 pago registrado' : `${pagosVigentes} pagos registrados`}</p>
            </div>
          </div>

          {/* COBRO: lista a la izquierda, formulario a la derecha */}
          {deudaTotal > 0 ? (
            <div className="grid lg:grid-cols-[1fr_380px] gap-4 items-start">

              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="flex justify-between items-center px-4 py-3 border-b border-slate-100">
                  <h3 className="text-sm font-semibold text-slate-800 flex items-center gap-2"><CheckSquare size={16} className="text-[#0596AF]" /> ¿Qué va a pagar?</h3>
                  {deudas.length > 0 && (
                    <button onClick={() => { if (Object.keys(pagosSeleccionados).length === deudas.length) setPagosSeleccionados({}); else { const todos: Record<string, number> = {}; deudas.forEach(d => { todos[d.id] = d.deuda; }); setPagosSeleccionados(todos); } }} className="text-xs font-semibold text-[#0596AF] hover:text-[#047C91]">
                      {Object.keys(pagosSeleccionados).length === deudas.length ? 'Quitar todos' : 'Elegir todos'}
                    </button>
                  )}
                </div>
                <div className="divide-y divide-slate-100">
                  {deudas.map(d => {
                    const isSelected = pagosSeleccionados[d.id] !== undefined;
                    const montoPagar = pagosSeleccionados[d.id] || 0;
                    return (
                      <div key={d.id} onClick={() => toggleSeleccionPago(d.id, d.deuda)} className={`flex flex-wrap sm:flex-nowrap items-center gap-3 px-4 py-3 cursor-pointer transition-colors ${isSelected ? 'bg-[#E6F6F9]/60' : 'hover:bg-slate-50'}`}>
                        <input type="checkbox" className="w-4 h-4 accent-[#0596AF] cursor-pointer shrink-0" checked={isSelected} readOnly />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-semibold text-slate-800 truncate">{d.nombreDisplay} {d.diente_id ? `(pieza ${d.diente_id})` : ''}</p>
                            <span className={`px-1.5 py-0.5 rounded text-[11px] font-semibold capitalize ${d.estado === 'realizado' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{d.estado}</span>
                          </div>
                          <p className="text-xs text-slate-500 truncate">{d.doctor} · Pactado ${Number(d.precio_pactado).toLocaleString('es-CL')} · Pagado ${Number(d.abonado).toLocaleString('es-CL')}</p>
                        </div>
                        <div className="ml-auto flex items-center gap-2 shrink-0">
                          {isSelected ? (
                            <div className="relative" onClick={(e) => e.stopPropagation()}>
                              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 text-xs">$</span>
                              <input type="number" title="Monto a abonar" className="w-28 py-1.5 pl-5 pr-2 bg-white border border-[#0596AF]/40 rounded-md text-sm font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-[#0596AF]/20 text-right" value={montoPagar || ''} onChange={(e) => handleMontoParcialChange(d.id, Number(e.target.value), d.deuda)} />
                            </div>
                          ) : (
                            <p className="text-sm font-semibold text-red-600 whitespace-nowrap">${d.deuda.toLocaleString('es-CL')}</p>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 lg:sticky lg:top-4">
                <div className="flex justify-between items-baseline">
                  <h3 className="text-sm font-semibold text-slate-800 flex items-center gap-2"><Coins size={16} className="text-[#0596AF]" /> Cobrar</h3>
                  <span className="text-xl font-bold text-slate-800">${montoTotalAPagar.toLocaleString('es-CL')}</span>
                </div>
                <p className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Wallet size={13} className="shrink-0" />
                  {cajaActivaId ? <>Se registra en tu caja #{numeroMiCaja ?? ''}.</> : <>Al cobrar se abre tu caja automáticamente.</>}
                </p>

                {montoTotalAPagar <= 0 ? (
                  <p className="text-sm text-slate-400 bg-slate-50 rounded-lg px-3 py-6 text-center">Marca a la izquierda lo que va a pagar.</p>
                ) : (
                  <>
                    {mediosPago.map((medio, index) => (
                      <div key={medio.id} className="relative rounded-lg border border-slate-200 bg-slate-50/60 p-3 space-y-2">
                        {mediosPago.length > 1 && (
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-500">Forma de pago {index + 1}</span>
                            <button onClick={() => eliminarMedioPago(medio.id)} className="text-slate-400 hover:text-red-500 p-1 rounded" aria-label="Quitar forma de pago"><Trash2 size={14} /></button>
                          </div>
                        )}
                        <div className="grid grid-cols-[1fr_110px] gap-2">
                          <div className="relative">
                            <select disabled={!puedeVerFinanzas} className="w-full py-2 pl-7 pr-6 bg-white border border-slate-200 rounded-md text-sm text-slate-700 outline-none focus:border-[#0596AF] appearance-none disabled:opacity-50" value={medio.metodo} onChange={(e) => updateMedioPago(medio.id, 'metodo', e.target.value)}>
                              <option value="Transferencia">Transferencia</option>
                              <option value="Tarjeta de Crédito">Tarjeta de Crédito</option>
                              <option value="Tarjeta de Débito">Tarjeta de Débito</option>
                              <option value="Efectivo">Efectivo</option>
                              {saldoAFavor > 0 && <option value="Saldo a Favor">Saldo a Favor</option>}
                            </select>
                            <div className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                              {medio.metodo.includes('Tarjeta') ? <CreditCard size={14} /> : medio.metodo === 'Efectivo' ? <Banknote size={14} /> : medio.metodo === 'Saldo a Favor' ? <Wallet size={14}/> : <Landmark size={14} />}
                            </div>
                            <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={14}/>
                          </div>
                          <div className="relative">
                            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 text-xs">$</span>
                            <input type="number" title="Monto" disabled={!puedeVerFinanzas || mediosPago.length === 1} className="w-full py-2 pl-5 pr-2 bg-white border border-slate-200 rounded-md text-sm font-semibold text-slate-800 outline-none focus:border-[#0596AF] text-right disabled:bg-slate-100 disabled:text-slate-600" value={medio.monto} onChange={(e) => handleMontoManualChange(medio.id, Number(e.target.value))} />
                          </div>
                        </div>
                        {medio.metodo !== 'Saldo a Favor' && (
                          <input type="text" disabled={!puedeVerFinanzas} placeholder="N° boleta SII *" className={`w-full py-2 px-3 bg-white border rounded-md text-sm text-slate-800 outline-none focus:border-[#0596AF] ${!medio.numeroBoleta.trim() ? 'border-amber-300' : 'border-slate-200'}`} value={medio.numeroBoleta} onChange={(e) => updateMedioPago(medio.id, 'numeroBoleta', e.target.value)} />
                        )}
                        {medio.metodo === 'Transferencia' && (
                          <div className="grid grid-cols-2 gap-2">
                            <input type="text" disabled={!puedeVerFinanzas} placeholder="N° transferencia *" className={`w-full py-2 px-3 bg-white border rounded-md text-sm outline-none focus:border-[#0596AF] ${!medio.numeroTransferencia.trim() ? 'border-amber-300' : 'border-slate-200'}`} value={medio.numeroTransferencia} onChange={(e) => updateMedioPago(medio.id, 'numeroTransferencia', e.target.value)} />
                            <div className="relative">
                              <select disabled={!puedeVerFinanzas} className={`w-full py-2 pl-3 pr-6 bg-white border rounded-md text-sm appearance-none outline-none focus:border-[#0596AF] ${!medio.banco.trim() ? 'border-amber-300 text-slate-400' : 'border-slate-200 text-slate-700'}`} value={medio.banco} onChange={(e) => updateMedioPago(medio.id, 'banco', e.target.value)}>
                                <option value="" disabled>Banco *</option>
                                {listaBancos.map(b => <option key={b.nombre} value={b.nombre}>{b.nombre}</option>)}
                              </select>
                              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={14}/>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}

                    <button onClick={agregarMedioPago} disabled={!puedeVerFinanzas} className="text-xs font-semibold text-[#0596AF] hover:text-[#047C91] flex items-center gap-1 disabled:opacity-50">
                      <Plus size={14} /> Pagar con dos formas de pago
                    </button>

                    <textarea rows={1} maxLength={500} disabled={!puedeVerFinanzas}
                      placeholder="Comentario (opcional)"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md text-sm text-slate-700 outline-none focus:border-[#0596AF] resize-none disabled:opacity-50"
                      value={notaPago} onChange={(e) => setNotaPago(e.target.value)} />
                  </>
                )}

                {tuu.listo && montoTotalAPagar > 0 && mediosPago.filter(m => esTarjeta(m.metodo)).length === 1 && <BotonTuu monto={mediosPago.find(m => esTarjeta(m.metodo))!.monto} cargando={cargandoAccion || !puedeVerFinanzas} onClick={() => procesarPagoCaja(true)} />}
                <button onClick={() => procesarPagoCaja()} disabled={cargandoAccion || montoTotalAPagar <= 0 || !puedeVerFinanzas} className="w-full py-2.5 bg-[#FCB62C] hover:bg-[#F2A817] text-[#071B39] rounded-lg font-semibold text-sm shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2">
                  {cargandoAccion ? <Loader2 className="animate-spin" size={16}/> : <CheckCircle2 size={16}/>}
                  {montoTotalAPagar <= 0 ? 'Elige qué va a pagar' : tuu.listo && mediosPago.some(m => esTarjeta(m.metodo)) ? 'Ya cobré, solo registrar' : `Cobrar $${montoTotalAPagar.toLocaleString('es-CL')}`}
                </button>
              </motion.div>
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex items-center gap-3">
              <CheckCircle2 size={20} className="text-emerald-500 shrink-0"/>
              <p className="text-sm text-slate-600"><span className="font-semibold text-slate-800">Paciente al día.</span> No hay tratamientos aprobados con deuda por cobrar.</p>
            </div>
          )}

          {/* SECCIÓN INFERIOR: HISTORIAL DE PAGOS (100% de ancho) */}
          <aside className="w-full">
            <div className="bg-white rounded-xl p-4 border border-slate-200 h-full w-full overflow-hidden">
                <h4 className="text-sm font-semibold text-slate-800 mb-2 flex items-center gap-2"><History size={16} className="text-[#0596AF]" /> Historial de pagos</h4>
                {historialPagos.length === 0 ? (
                    <div className="text-center py-8 opacity-50"><ReceiptText size={32} className="mx-auto text-slate-400 mb-3" /><p className="text-[11px] font-bold text-slate-500 tracking-wide">No hay pagos registrados</p></div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left min-w-full">
                            <thead>
                                <tr className="border-b border-slate-100">
                                    <th className="p-2 sm:p-4 text-[11px] font-bold text-slate-400 uppercase"># Pago</th>
                                    <th className="p-2 sm:p-4 text-[11px] font-bold text-slate-400">Medio(s)</th>
                                    <th className="p-2 sm:p-4 text-[11px] font-bold text-slate-400 text-right">Monto</th>
                                    <th className="hidden sm:table-cell p-4 text-[11px] font-bold text-slate-400 text-center">Acciones</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {historialPagos.map((pago: any) => {
                                    const isExpanded = expandedRow === pago.fecha_pago; 
                                    const isAnulado = pago.estado === 'Anulado';
                                    const dt = getDetalles(pago.comentario);
                                    const acciones = (
                                                    <>
                                                        <button onClick={() => setExpandedRow(isExpanded ? null : pago.fecha_pago)} className="p-2 text-slate-400 hover:bg-slate-200/80 rounded-xl transition-colors">{isExpanded ? <ChevronUp size={16}/> : <ChevronDown size={16}/>}</button>
                                                        <button onClick={() => imprimirComprobante(pago)} className="p-2 text-slate-400 hover:bg-slate-200/80 rounded-xl transition-colors"><Printer size={16} /></button>
                                                        {!isAnulado && (<button onClick={() => { setPagoAImprimir(pago); setPagoCorreo(pago) }} title="Enviar comprobante por correo" className="p-2 text-slate-400 hover:bg-slate-200/80 rounded-xl transition-colors"><Mail size={16} /></button>)}
                                                        {!isAnulado && (<button onClick={() => reversarPago(pago)} className="p-2 text-red-400 hover:bg-red-50 rounded-xl transition-colors"><Trash2 size={16} /></button>)}
                                                    </>
                                    );
                                    
                                    return (
                                        <React.Fragment key={pago.fecha_pago}>
                                            <tr className={`transition-colors text-sm ${isExpanded ? 'bg-blue-50/50' : 'hover:bg-slate-50/80'}`}>
                                                <td className="p-2 sm:p-4 align-top whitespace-nowrap">
                                                    <p className="font-bold text-slate-700 uppercase">#{pago.rawPagos[0]?.id?.substring(0, 6)}</p>
                                                    <p className="text-[11px] font-bold text-slate-400">{new Date(pago.fecha_pago).toLocaleDateString('es-CL')}</p>
                                                </td>
                                                <td className="p-2 sm:p-4 align-top">
                                                    <p className="font-bold text-slate-600 line-clamp-2 max-w-[250px] leading-tight mb-1">{pago.metodo_pago}</p>
                                                    {pago.metodos_detalle.length > 1 && (
                                                        <span className="text-[11px] bg-slate-200 text-slate-600 px-2 py-0.5 rounded-md font-bold">Múltiple</span>
                                                    )}
                                                    {pago.nota && (
                                                        <p className="mt-1.5 text-[11px] italic text-amber-700 line-clamp-2 max-w-[250px]" title={pago.nota}>💬 {pago.nota}</p>
                                                    )}
                                                </td>
                                                <td className="p-2 sm:p-4 align-top text-right whitespace-nowrap">
                                                    <p className={`font-bold text-sm sm:text-base ${isAnulado ? 'text-red-500 line-through' : 'text-emerald-600'}`}>
                                                        ${Number(pago.monto).toLocaleString('es-CL')}
                                                    </p>
                                                    {/* En celular las acciones van bajo el monto */}
                                                    <div className="sm:hidden grid grid-cols-2 justify-items-end gap-0.5 mt-1 ml-auto w-max">{acciones}</div>
                                                </td>
                                                <td className="hidden sm:table-cell p-4 align-top text-center whitespace-nowrap">
                                                    <div className="flex items-center justify-center gap-1.5">{acciones}</div>
                                                </td>
                                            </tr>
                                            {isExpanded && (
                                                <tr>
                                                    <td colSpan={4} className="p-0">
                                                        <motion.div initial={{height: 0, opacity: 0}} animate={{height: 'auto', opacity: 1}} className="bg-slate-100/80 p-5 m-3 rounded-2xl border border-slate-200/60">
                                                            
                                                            {pago.nota && (
                                                                <div className="mb-5 bg-amber-50 border border-amber-200 rounded-xl p-4">
                                                                    <h5 className="text-[11px] font-bold text-amber-700 mb-1.5">Comentario</h5>
                                                                    <p className="text-xs text-slate-700 whitespace-pre-wrap">{pago.nota}</p>
                                                                </div>
                                                            )}
                                                            <h5 className="text-[11px] font-bold text-slate-500 mb-3">Desglose de Tratamientos</h5>
                                                            {dt.length > 0 ? (
                                                                <div className="space-y-2.5 mb-5">
                                                                    {dt.map((d:any, i:number) => (
                                                                        <div key={i} className="flex justify-between items-start bg-white p-4 rounded-xl shadow-sm border border-slate-100 gap-3">
                                                                            <div className="flex-1">
                                                                                <p className="text-xs font-bold text-slate-700 uppercase break-words">{d.prestacion} {d.diente ? `(Pza ${d.diente})` : ''}</p>
                                                                                <p className="text-[11px] font-bold text-slate-400 mt-0.5">{d.doctor}</p>
                                                                            </div>
                                                                            <p className="text-sm font-bold text-emerald-600 whitespace-nowrap">${Number(d.abonado_ahora).toLocaleString('es-CL')}</p>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            ) : <p className="text-sm text-slate-400 italic mb-5">Este pago fue un abono directo a la cuenta.</p>}

                                                            <h5 className="text-[11px] font-bold text-slate-500 mb-3">Métodos de Pago Utilizados (Desglosado por Ítem)</h5>
                                                            <div className="space-y-2.5">
                                                                {pago.metodos_detalle?.map((md: any, idx: number) => (
                                                                    <div key={idx} className="flex flex-col sm:flex-row justify-between sm:items-center bg-white p-4 rounded-xl border border-slate-100 shadow-sm gap-3">
                                                                        <div className="flex-1 overflow-hidden">
                                                                            {editandoPagoId === md.id ? (
                                                                                <div className="flex flex-col gap-2 mb-1.5">
                                                                                    <select 
                                                                                        className="w-full max-w-[220px] text-xs font-bold text-slate-700 uppercase border border-slate-300 rounded-lg px-2 py-1.5 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                                                                                        value={nuevoMetodoPago}
                                                                                        onChange={(e) => setNuevoMetodoPago(e.target.value)}
                                                                                    >
                                                                                        <option value="Transferencia">Transferencia</option>
                                                                                        <option value="Tarjeta de Crédito">Tarjeta de Crédito</option>
                                                                                        <option value="Tarjeta de Débito">Tarjeta de Débito</option>
                                                                                        <option value="Efectivo">Efectivo</option>
                                                                                    </select>
                                                                                    <div className="flex gap-4">
                                                                                        <button onClick={() => setEditandoPagoId(null)} className="text-[11px] font-bold text-slate-500 hover:text-slate-700">Cancelar</button>
                                                                                        <button onClick={() => guardarNuevoMetodoPago(md.id, md.metodo)} disabled={cargandoAccion} className="text-[11px] font-bold text-emerald-600 hover:text-emerald-800 disabled:opacity-50">Guardar</button>
                                                                                    </div>
                                                                                </div>
                                                                            ) : (
                                                                                <div className="flex items-center gap-3 flex-wrap">
                                                                                    <p className="text-xs font-bold text-slate-700 uppercase">{md.metodo}</p>
                                                                                    {!isAnulado && puedeVerFinanzas && md.metodo !== 'Saldo a Favor' && (
                                                                                        <button onClick={() => { setEditandoPagoId(md.id); setNuevoMetodoPago(md.metodo); }} className="text-slate-400 hover:text-blue-500 transition-colors bg-slate-50 p-1.5 rounded-lg" title="Editar método de pago">
                                                                                            <Pencil size={13} />
                                                                                        </button>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                            {md.descripcion && (
                                                                                <p className="text-[11px] text-slate-500 font-bold mb-1 mt-1.5 truncate" title={md.descripcion}>
                                                                                    ↳ Destino: <span className="text-slate-600 font-medium">{md.descripcion}</span>
                                                                                </p>
                                                                            )}
                                                                            <p className="text-[11px] text-slate-400 mt-1">
                                                                                {md.boleta && md.boleta !== 'S/N' ? `Bol: ${md.boleta} ` : ''}
                                                                                {md.ref ? `| ${md.ref}` : ''}
                                                                            </p>
                                                                        </div>
                                                                        <p className="text-sm font-bold text-emerald-600 sm:text-right whitespace-nowrap">
                                                                            ${Number(md.monto).toLocaleString('es-CL')}
                                                                        </p>
                                                                    </div>
                                                                ))}
                                                            </div>

                                                            {isAnulado && pago.perfiles && (<div className="mt-5 pt-4 border-t border-red-200 text-center"><p className="text-[11px] font-bold text-red-500">Anulada por {pago.perfiles.nombre_completo} el {new Date(pago.fecha_anulacion).toLocaleDateString('es-CL')}</p></div>)}
                                                        </motion.div>
                                                    </td>
                                                </tr>
                                            )}
                                        </React.Fragment>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
            <HistorialDentalink pacienteId={paciente_id} pagos={historialPagos.flatMap((g: any) => g.rawPagos || [])} />
          </aside>
        </div>
      </div>

      <AnimatePresence>
        {modalAbonoLibreAbierto && (
          <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-950/40 backdrop-blur-md p-4">
             <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }} className="bg-white/95 backdrop-blur-2xl w-full max-w-lg rounded-3xl shadow-2xl flex flex-col overflow-hidden text-left border border-white/80">
                <div className="px-5 py-4 border-b border-emerald-100 bg-emerald-50/80 flex justify-between items-center shrink-0">
                   <div className="flex items-center gap-4">
                      <div className="p-3.5 bg-emerald-500 text-white rounded-2xl shadow-sm"><Wallet size={24}/></div>
                      <div>
                        <h2 className="font-bold text-xl uppercase tracking-tight text-emerald-900 leading-none">Ingresar Dinero</h2>
                        <p className="text-[11px] text-emerald-700/60 font-bold tracking-wide mt-1">Abono libre a Billetera Virtual</p>
                      </div>
                   </div>
                   <button onClick={() => setModalAbonoLibreAbierto(false)} className="p-2.5 text-emerald-500 hover:bg-emerald-100 rounded-2xl transition-colors"><X size={20}/></button>
                </div>
                <div className="p-5 space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                        <label className="text-[11px] font-bold text-slate-500 tracking-wide pl-1">Monto del abono libre ($)</label>
                        <input type="number" placeholder="Ej: 50000" className="w-full px-3 py-2.5 bg-slate-50/80 hover:bg-white border rounded-xl font-bold text-base text-emerald-600 outline-none focus:ring-4 transition-all shadow-sm" value={montoAbonoLibre} onChange={(e) => setMontoAbonoLibre(Number(e.target.value))} />
                    </div>
                    <div className="space-y-1.5">
                        <label className="text-[11px] font-bold text-slate-500 tracking-wide pl-1">Método de Pago</label>
                        <select className="w-full px-3 py-2.5 bg-slate-50/80 hover:bg-white border rounded-xl font-bold text-xs uppercase outline-none focus:ring-4 transition-all shadow-sm" value={metodoAbonoLibre} onChange={(e) => setMetodoAbonoLibre(e.target.value)}>
                            <option value="Transferencia">Transferencia</option>
                            <option value="Tarjeta de Crédito">Tarjeta de Crédito</option>
                            <option value="Tarjeta de Débito">Tarjeta de Débito</option>
                            <option value="Efectivo">Efectivo</option>
                        </select>
                    </div>
                  </div>
                    <div className="space-y-4">
                        <div className="space-y-1.5">
                            <label className="text-[11px] font-bold text-slate-500 tracking-wide pl-1">N° Boleta SII (*)</label>
                            <input type="text" placeholder="Ej: 1542" className="w-full px-3 py-2.5 bg-slate-50/80 hover:bg-white border rounded-xl font-bold text-xs uppercase outline-none focus:ring-4 transition-all shadow-sm" value={numeroBoletaAbonoLibre} onChange={(e) => setNumeroBoletaAbonoLibre(e.target.value)} />
                        </div>
                        {metodoAbonoLibre === 'Transferencia' && (
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <label className="text-[11px] font-bold text-slate-500 tracking-wide pl-1">N° Transf (*)</label>
                                    <input type="text" placeholder="Ej: TR-1092" className="w-full px-3 py-2.5 bg-slate-50/80 hover:bg-white border rounded-xl font-bold text-xs uppercase shadow-sm" value={numeroTransferenciaAbonoLibre} onChange={(e) => setNumeroTransferenciaAbonoLibre(e.target.value)} />
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-[11px] font-bold text-slate-500 tracking-wide pl-1">Banco (*)</label>
                                    <select className="w-full px-3 py-2.5 bg-slate-50/80 hover:bg-white border rounded-xl font-bold text-xs uppercase shadow-sm appearance-none" value={bancoAbonoLibre} onChange={(e) => setBancoAbonoLibre(e.target.value)}>
                                        <option value="" disabled>Seleccione</option>
                                        {listaBancos.map((b, idx) => <option key={idx} value={b.nombre}>{b.nombre}</option>)}
                                    </select>
                                </div>
                            </div>
                        )}
                        <div className="space-y-1.5">
                            <label className="text-[11px] font-bold text-slate-500 tracking-wide pl-1">Comentario (opcional)</label>
                            <textarea rows={2} maxLength={500} placeholder="Ej: Abono para tratamiento de ortodoncia"
                                className="w-full px-3 py-2.5 bg-slate-50/80 hover:bg-white border rounded-xl text-xs font-medium outline-none focus:ring-4 transition-all shadow-sm resize-none"
                                value={notaAbonoLibre} onChange={(e) => setNotaAbonoLibre(e.target.value)} />
                        </div>
                    </div>
                </div>
                <div className="px-5 py-3 border-t border-slate-100 bg-white/50 shrink-0 text-right grid grid-cols-2 gap-3">
                   {tuu.listo && esTarjeta(metodoAbonoLibre) && <div className="col-span-2"><BotonTuu monto={Number(montoAbonoLibre) || 0} cargando={cargandoAccion} onClick={() => procesarAbonoLibre(true)} /></div>}
                   <button onClick={() => setModalAbonoLibreAbierto(false)} className="w-full py-4 bg-slate-100 text-slate-600 rounded-2xl font-bold text-xs tracking-wide hover:bg-slate-200 transition-all shadow-sm">Cancelar</button>
                   <button onClick={() => procesarAbonoLibre()} disabled={cargandoAccion || !montoAbonoLibre} className="w-full py-3 bg-gradient-to-r from-emerald-500 to-emerald-600 text-white rounded-2xl font-bold text-xs uppercase shadow-xl hover:shadow-emerald-500/40 transition-all disabled:opacity-50 flex justify-center gap-2">
                      {cargandoAccion ? <Loader2 className="animate-spin" size={16}/> : <Plus size={16} strokeWidth={3}/>} {tuu.listo && esTarjeta(metodoAbonoLibre) ? 'Ya cobré, registrar' : 'Ingresar Dinero'}
                   </button>
                </div>
             </motion.div>
          </div>
        )}
      </AnimatePresence>

      {tuu.ventana}

      <EnviarCorreoModal
        abierto={!!pagoCorreo}
        onClose={() => setPagoCorreo(null)}
        tipo="comprobante"
        pacienteId={paciente_id}
        emailPaciente={pacienteInfo?.email}
        nombrePaciente={pacienteInfo ? `${pacienteInfo.nombre} ${pacienteInfo.apellido}` : undefined}
        nombreArchivo={`Comprobante_${pacienteInfo?.rut || 'Pago'}.pdf`}
        referenciaId={pagoCorreo?.id || pagoCorreo?.fecha_pago || null}
        total={pagoCorreo ? Number(pagoCorreo.monto) : null}
        generarPdf={() => {
          const el = document.getElementById('comprobante-impresion-pdf')
          if (!el) throw new Error('No se encontró el comprobante')
          return pdfDeElemento(el, { margin: [15, 15, 20, 15], html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', scrollY: 0, windowWidth: 720 } })
        }}
      />

      <div style={{ position: 'absolute', top: '-9999px', left: '0' }}>
         <div id="comprobante-impresion-pdf" style={{ width: '720px', boxSizing: 'border-box', backgroundColor: '#ffffff', color: '#111827', padding: '30px', fontFamily: 'Arial, sans-serif' }}>
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px' }}>
               <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                  <img src="/logo.png" alt="Logo" style={{ height: '50px', width: 'auto' }} crossOrigin="anonymous" />
                  <div>
                     <h1 style={{ fontSize: '12px', fontWeight: 'bold', margin: '0 0 2px 0', textTransform: 'uppercase' }}>CENTRO MEDICO Y DENTAL DIGNIDAD SPA</h1>
                     <p style={{ fontSize: '10px', margin: '0 0 2px 0', color: '#555' }}>Fecha Impresión: {new Date().toLocaleDateString('es-CL')}</p>
                     <p style={{ fontSize: '10px', margin: '0', color: '#555' }}>ID: {pagoAImprimir?.rawPagos?.[0]?.id?.substring(0, 8).toUpperCase() || pagoAImprimir?.id?.substring(0, 8).toUpperCase() || 'S/N'}</p>
                  </div>
               </div>
               <div>
                   <h2 style={{ fontSize: '18px', fontWeight: 'bold', margin: 0, textTransform: 'uppercase', color: '#333' }}>Comprobante de pago</h2>
               </div>
            </div>

            <div style={{ marginBottom: '20px' }}>
               <h3 style={{ fontSize: '12px', fontWeight: 'bold', margin: '0 0 8px 0', borderBottom: '1px solid #ddd', paddingBottom: '4px' }}>Paciente:</h3>
               <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#333' }}>
                  <div style={{ width: '48%' }}>
                     <p style={{ margin: '0 0 4px 0' }}><span style={{ fontWeight: 'bold' }}>Nombre:</span> {pacienteInfo?.nombre} {pacienteInfo?.apellido}</p>
                     <p style={{ margin: '0 0 4px 0' }}><span style={{ fontWeight: 'bold' }}>RUT:</span> {pacienteInfo?.rut || 'S/N'}</p>
                  </div>
                  <div style={{ width: '48%' }}>
                     <p style={{ margin: '0 0 4px 0' }}>
                         <span style={{ fontWeight: 'bold' }}>Fecha de Nacimiento:</span> {pacienteInfo?.fecha_nacimiento ? new Date(pacienteInfo.fecha_nacimiento).toLocaleDateString('es-CL', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }) : 'No registrada'}
                     </p>
                     <p style={{ margin: '0 0 4px 0' }}><span style={{ fontWeight: 'bold' }}>Convenio:</span> {pacienteInfo?.convenio || 'Sin convenio'}</p>
                  </div>
               </div>
            </div>

            <div style={{ marginBottom: '25px' }}>
               <h3 style={{ fontSize: '12px', fontWeight: 'bold', margin: '0 0 8px 0', borderBottom: '1px solid #ddd', paddingBottom: '4px' }}>Tratamientos pagados:</h3>
               <p style={{ fontSize: '11px', fontWeight: 'bold', margin: '0 0 2px 0' }}>Plan de Tratamiento General</p>
               <p style={{ fontSize: '11px', margin: '0 0 2px 0', color: '#444' }}>Doctor/a: {detallesImpresion[0]?.doctor || 'Especialista Tratante'}</p>
               <p style={{ fontSize: '11px', margin: '0 0 12px 0', color: '#444' }}>Convenio: {pacienteInfo?.convenio || 'Sin convenio'}</p>

               <table style={{ width: '100%', fontSize: '10px', borderCollapse: 'collapse' }}>
                  <thead>
                     <tr style={{ borderBottom: '2px solid #ccc' }}>
                        <th style={{ textAlign: 'left', padding: '6px 4px', fontWeight: 'bold', color: '#555' }}>Prestación</th>
                        <th style={{ textAlign: 'center', padding: '6px 4px', fontWeight: 'bold', color: '#555' }}>Nº Pago</th>
                        <th style={{ textAlign: 'right', padding: '6px 4px', fontWeight: 'bold', color: '#555' }}>Precio</th>
                        <th style={{ textAlign: 'right', padding: '6px 4px', fontWeight: 'bold', color: '#555' }}>Pagado</th>
                     </tr>
                  </thead>
                  <tbody>
                     {detallesImpresion.map((d: any, i: number) => (
                        <tr key={i} style={{ borderBottom: '1px solid #eee' }}>
                           <td style={{ padding: '8px 4px' }}>
                              <p style={{ margin: '0 0 2px 0', fontWeight: 'bold', color: '#333' }}>{d.prestacion} {d.diente ? `(Pza ${d.diente})` : ''}</p>
                              <p style={{ margin: 0, color: '#666' }}>Realizada: {new Date(pagoAImprimir?.fecha_pago || new Date()).toLocaleDateString('es-CL')}</p>
                           </td>
                           <td style={{ textAlign: 'center', padding: '8px 4px', verticalAlign: 'top', paddingTop: '10px' }}>
                               {pagoAImprimir?.rawPagos?.[0]?.id?.substring(0, 8).toUpperCase() || pagoAImprimir?.id?.substring(0, 8).toUpperCase() || 'S/N'}
                           </td>
                           <td style={{ textAlign: 'right', padding: '8px 4px', verticalAlign: 'top', paddingTop: '10px' }}>${Number(d.precio || 0).toLocaleString('es-CL')}</td>
                           <td style={{ textAlign: 'right', padding: '8px 4px', verticalAlign: 'top', paddingTop: '10px' }}>${Number(d.abonado_ahora || 0).toLocaleString('es-CL')}</td>
                        </tr>
                     ))}
                     {detallesImpresion.length === 0 && (
                        <tr>
                           <td style={{ padding: '8px 4px', fontWeight: 'bold' }}>Abono a cuenta clínica</td>
                           <td style={{ textAlign: 'center', padding: '8px 4px' }}>{pagoAImprimir?.id?.substring(0, 8).toUpperCase() || 'S/N'}</td>
                           <td style={{ textAlign: 'right', padding: '8px 4px' }}>${Number(pagoAImprimir?.monto || 0).toLocaleString('es-CL')}</td>
                           <td style={{ textAlign: 'right', padding: '8px 4px' }}>${Number(pagoAImprimir?.monto || 0).toLocaleString('es-CL')}</td>
                        </tr>
                     )}
                  </tbody>
               </table>
               <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '8px', paddingRight: '4px' }}>
                  <p style={{ fontSize: '11px', fontWeight: 'bold', margin: 0 }}>Total: ${Number(pagoAImprimir?.monto || 0).toLocaleString('es-CL')}</p>
               </div>
            </div>

            <div style={{ marginBottom: '40px' }}>
               <h3 style={{ fontSize: '12px', fontWeight: 'bold', margin: '0 0 8px 0', borderBottom: '1px solid #ddd', paddingBottom: '4px' }}>Transacción:</h3>
               <table style={{ width: '100%', fontSize: '10px', borderCollapse: 'collapse' }}>
                  <thead>
                     <tr style={{ borderBottom: '2px solid #ccc' }}>
                        <th style={{ textAlign: 'left', padding: '6px 4px', fontWeight: 'bold', color: '#555' }}>Nº Pago</th>
                        <th style={{ textAlign: 'left', padding: '6px 4px', fontWeight: 'bold', color: '#555' }}>Nº Factura/Boleta</th>
                        <th style={{ textAlign: 'left', padding: '6px 4px', fontWeight: 'bold', color: '#555' }}>Medio de pago</th>
                        <th style={{ textAlign: 'left', padding: '6px 4px', fontWeight: 'bold', color: '#555' }}>Fecha vencimiento</th>
                        <th style={{ textAlign: 'right', padding: '6px 4px', fontWeight: 'bold', color: '#555' }}>Monto</th>
                     </tr>
                  </thead>
                  <tbody>
                     {(pagoAImprimir?.metodos_detalle || [{ metodo: pagoAImprimir?.metodo_pago, monto: pagoAImprimir?.monto, boleta: pagoAImprimir?.numero_boleta, ref: pagoAImprimir?.numero_referencia }]).map((md: any, idx: number) => (
                        <tr key={idx} style={{ borderBottom: '1px solid #eee' }}>
                           <td style={{ padding: '8px 4px' }}>{pagoAImprimir?.rawPagos?.[0]?.id?.substring(0, 8).toUpperCase() || pagoAImprimir?.id?.substring(0, 8).toUpperCase() || 'S/N'}</td>
                           <td style={{ padding: '8px 4px' }}>{md.boleta && md.boleta !== 'S/N' ? md.boleta : '-'}</td>
                           <td style={{ padding: '8px 4px' }}>
                               {md.metodo} {md.ref ? `(Ref: ${md.ref.split('- Ref: ')[1] || md.ref})` : ''}
                           </td>
                           <td style={{ padding: '8px 4px' }}>{new Date(pagoAImprimir?.fecha_pago || new Date()).toLocaleDateString('es-CL')}</td>
                           <td style={{ textAlign: 'right', padding: '8px 4px' }}>${Number(md.monto || 0).toLocaleString('es-CL')}</td>
                        </tr>
                     ))}
                  </tbody>
               </table>
               <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '8px', paddingRight: '4px' }}>
                  <p style={{ fontSize: '11px', fontWeight: 'bold', margin: 0 }}>Total: ${Number(pagoAImprimir?.monto || 0).toLocaleString('es-CL')}</p>
               </div>
            </div>

            <div style={{ fontSize: '9px', color: '#666', textAlign: 'center', paddingTop: '20px' }}>
               <p style={{ fontWeight: 'bold', margin: '0 0 2px 0', color: '#333' }}>CENTRO MEDICO Y DENTAL DIGNIDAD SPA</p>
               <p style={{ margin: '0 0 2px 0' }}>Venancia Leiva 1871, Región Metropolitana, La Pintana</p>
               <p style={{ margin: '0 0 15px 0' }}>+56 9 6646 7641</p>
               <p style={{ margin: '0 0 10px 0' }}>Al iniciar este tratamiento declaro que acepto la Política de privacidad de la clínica.</p>
               <p style={{ margin: 0 }}>Página 1/1</p>
            </div>

         </div>
      </div>
    </>
  )
}
