'use client'
// Solicitudes de hora hechas desde la web, pendientes de validar por recepción.
import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { toast } from 'sonner'
import { Ban, CheckCircle2, Globe, Loader2, MessageCircle, Phone, Stethoscope } from 'lucide-react'
import ModalShell from './ModalShell'
import { generarEnlaceReagendar } from './data'
import { enviarAvisoCitaRechazada, enviarConfirmacionCita } from '@/app/correo/actions'
import { abrirWhatsApp, buscarDoctor, esWebFonasa, fechaISODeStr, fechaLarga, horaDeStr, nombrePaciente, URL_CONFIRMAR } from './utils'
import type { Profesional } from './types'

interface Props {
  abierto: boolean;
  onClose: () => void;
  onCambio: () => void;
  citas: any[];
  profesionales: Profesional[];
  usuarioLogueado: string | null;
}

// Correo escrito al pedir la hora que la ficha todavía no tiene (cualquiera pudo pedirla con el RUT del paciente)
const correoPorGuardar = (cita: any) => !!cita.correo_web && !String(cita.pacientes?.email || '').trim();

export default function ModalCitasWeb({ abierto, onClose, onCambio, citas, profesionales, usuarioLogueado }: Props) {
  const [procesando, setProcesando] = useState<string | null>(null);
  // Correos que recepción decidió no guardar en la ficha
  const [sinGuardar, setSinGuardar] = useState<Record<string, boolean>>({});

  const validar = async (cita: any) => {
    setProcesando(cita.id);
    try {
      const { error } = await supabase.from('citas').update({ estado_confirmacion: 'enviado', estado: 'programada' }).eq('id', cita.id);
      if (error) throw error;
      toast.success('Cita web aprobada');
      // El correo que escribió por la web pasa a la ficha recién ahora, y solo si la ficha no tenía uno
      const correoNuevo = correoPorGuardar(cita) && !sinGuardar[cita.id] ? cita.correo_web : null;
      if (correoNuevo) {
        const { error: errCorreo } = await supabase.from('pacientes').update({ email: correoNuevo }).eq('id', cita.paciente_id);
        if (errCorreo) toast.warning('La cita se aprobó, pero no se pudo guardar el correo en la ficha');
      }
      // Correo al paciente: su hora quedó agendada (con botón para confirmar asistencia)
      enviarConfirmacionCita([cita.id]).then(r => {
        if (r?.enviado) toast.success('Se envió la confirmación por correo', { description: (r as any).para });
        else if (r?.motivo === 'error') toast.warning('No se pudo enviar el correo de confirmación', { description: (r as any).error });
      }).catch(() => {});
      if (cita.pacientes?.telefono) {
        const mensaje = `Hola ${nombrePaciente(cita.pacientes)}, tu solicitud de hora para el día ${fechaLarga(fechaISODeStr(cita.inicio))} a las ${horaDeStr(cita.inicio)} hrs ha sido validada y agendada con éxito.\n\nPor favor confirma tu asistencia haciendo clic en el siguiente enlace:\n${URL_CONFIRMAR}/${cita.id}?via=whatsapp${correoNuevo ? `\n\nTus avisos llegarán también al correo ${correoNuevo}. Si no es tuyo, respóndenos este mensaje.` : ''}\n\n¡Te esperamos en Clínica Dignidad!`;
        abrirWhatsApp(cita.pacientes.telefono, mensaje);
      } else {
        toast.warning('La cita fue aprobada, pero el paciente no tiene teléfono registrado.');
      }
      onCambio();
    } catch {
      toast.error('Error al aprobar cita web');
    } finally {
      setProcesando(null);
    }
  };

  const rechazar = async (citaId: string) => {
    if (!confirm('¿Estás seguro de RECHAZAR esta solicitud de hora online?\n\nSi el paciente tiene correo, le llegará un enlace para elegir otra hora.')) return;
    setProcesando(citaId);
    try {
      const { error } = await supabase.from('citas').update({ estado: 'cancelada', cancelado_por: usuarioLogueado }).eq('id', citaId);
      if (error) throw error;
      toast.success('Solicitud web rechazada');
      onCambio();
      // Correo al paciente con su enlace para reagendar (después de cancelar, así el enlace queda tomado sobre la cita cancelada)
      const enlace = await generarEnlaceReagendar(citaId);
      if (!enlace.ok) { toast.warning('No se pudo crear el enlace para reagendar; contacta al paciente.'); return; }
      const r = await enviarAvisoCitaRechazada(citaId, enlace.token);
      if (r.enviado) toast.success(`Se envió al paciente un correo para elegir otra hora (${(r as any).para})`);
      else if (r.motivo === 'sin_avisos') toast.warning('El paciente pidió no recibir avisos: no se le envió el correo.');
      else if (r.motivo === 'sin_email') toast.warning('El paciente no tiene correo: contáctalo para darle otra hora.');
      else if (r.motivo === 'apagado' || r.motivo === 'no_configurado' || r.motivo === 'modo_prueba') toast.warning('El correo automático está apagado: contacta al paciente para darle otra hora.');
      else toast.error('No se pudo enviar el correo para reagendar: contacta al paciente.');
    } catch {
      toast.error('Error al rechazar cita');
    } finally {
      setProcesando(null);
    }
  };

  return (
    <ModalShell
      abierto={abierto}
      onClose={onClose}
      posicion="arriba"
      ancho="max-w-3xl"
      icono={<Globe className="text-blue-400" size={24} />}
      colorIcono={{ bg: 'rgba(59,130,246,0.15)', border: 'rgba(59,130,246,0.6)' }}
      colorSubtitulo="#93c5fd"
      titulo="Citas Web Pendientes"
      subtitulo="Todas las solicitudes futuras · aprobar y notificar"
    >
      <div className="flex-1 p-4 md:p-6 overflow-y-auto bg-slate-50/50 custom-scrollbar space-y-4">
        {citas.length === 0 ? (
          <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-4 opacity-60">
            <CheckCircle2 className="text-emerald-500" size={60} />
            <p className="text-base md:text-sm font-bold tracking-wide text-slate-600">Al día</p>
            <p className="text-sm md:text-xs mt-1">No hay citas web pendientes de validación.</p>
          </div>
        ) : citas.map(cita => {
          const doctor = buscarDoctor(profesionales, cita.profesional_id);
          const ocupado = procesando === cita.id;
          return (
            <div key={cita.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4 transition-all hover:border-blue-300 hover:shadow-md">
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex flex-col items-center justify-center font-bold shrink-0 border border-blue-100">
                  <span className="text-sm">{horaDeStr(cita.inicio)}</span>
                </div>
                <div className="min-w-0">
                  <h4 className="font-bold text-sm text-slate-800 uppercase leading-none">{nombrePaciente(cita.pacientes)}</h4>
                  <div className="flex flex-wrap items-center gap-2 mt-2 text-[10px] font-bold text-slate-500 uppercase tracking-wide">
                    <span className="text-slate-700">{fechaLarga(fechaISODeStr(cita.inicio), { weekday: 'long', day: 'numeric', month: 'short' })}</span>
                    <span>•</span>
                    <span className="flex items-center gap-1"><Phone size={12} /> {cita.pacientes?.telefono || 'Sin teléfono'}</span>
                  </div>
                  <div className="mt-1.5 text-[10px] font-bold text-slate-500 tracking-wide flex items-center gap-1">
                    <Stethoscope size={12} /> Dr(a). {doctor?.apellido || 'S/A'}{esWebFonasa(cita) && <span className="ml-1 rounded-full border border-[#0596AF]/30 bg-[#E6F6F9] px-2 py-0.5 text-[#047C91]">Evaluación Fonasa</span>}
                  </div>
                  {correoPorGuardar(cita) && (
                    <label className="mt-2.5 flex items-start gap-2 text-xs text-slate-600 cursor-pointer">
                      <input type="checkbox" checked={!sinGuardar[cita.id]} onChange={e => setSinGuardar(prev => ({ ...prev, [cita.id]: !e.target.checked }))} className="mt-0.5 w-4 h-4 shrink-0 accent-[#0596AF]" />
                      <span>Guardar <b className="text-slate-800 break-all">{cita.correo_web}</b> en su ficha. Se le avisa por WhatsApp, por si no es suyo.</span>
                    </label>
                  )}
                </div>
              </div>
              <div className="flex gap-2 w-full md:w-auto md:shrink-0 mt-2 md:mt-0">
                <button onClick={() => rechazar(cita.id)} disabled={!!procesando} className="flex-1 md:flex-none p-3 bg-red-50 text-red-600 hover:bg-red-500 hover:text-white rounded-xl border border-red-100 transition-all font-bold text-[10px] tracking-wide flex items-center justify-center gap-2 disabled:opacity-50">
                  <Ban size={16} /> Rechazar
                </button>
                <button onClick={() => validar(cita)} disabled={!!procesando} className="flex-1 md:flex-none p-3 bg-emerald-500 text-white hover:bg-emerald-600 rounded-xl transition-all font-bold text-[10px] uppercase tracking-wide flex items-center justify-center gap-2 disabled:opacity-50 shadow-md">
                  {ocupado ? <Loader2 size={16} className="animate-spin" /> : <MessageCircle size={16} />} Validar y Avisar
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </ModalShell>
  );
}
