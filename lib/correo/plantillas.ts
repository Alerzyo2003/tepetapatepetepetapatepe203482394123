// Plantillas de correo de la clínica. HTML con tablas y estilos en línea (así se ve bien en Gmail, Outlook y el celular).
// Colores de AureoDent.
import { esPiloto, marca } from '@/lib/saas/marca'
import { clinicaActual } from '@/lib/saas/servidor'
import { LOGO_CID } from './logo'

// Datos de la clínica del contexto (piloto si aún no hay multi-clínica). Son "get": se leen al armar cada correo.
export const CLINICA = {
  get nombre() { return marca().nombre },
  get lema() { return marca().lema },
  get direccion() { return marca().direccion },
  get mapa() { return marca().mapa },
  get whatsapp() { return marca().telefono },
  get whatsappLink() { return marca().whatsappLink },
}
// Una clínica nueva puede no tener todavía WhatsApp, dirección o página para confirmar: el correo se arma igual.
const wsp = (mensaje = '') => CLINICA.whatsappLink && `${CLINICA.whatsappLink}${mensaje ? `?text=${mensaje}` : ''}`
const enlaceWsp = () => wsp() ? `<a href="${esc(wsp())}" style="color:${C.teal};font-weight:700;text-decoration:none">Escríbenos por WhatsApp</a>` : 'Responde este correo'
const contacto = () => CLINICA.whatsapp ? `WhatsApp: ${CLINICA.whatsapp}` : 'Responde este correo si tienes dudas'
const direccionYContacto = () => [CLINICA.direccion && `Dirección: ${CLINICA.direccion}`, contacto()].filter(Boolean).join('. ')
const urlConfirmar = (citaId: string) => { const p = marca().portal; return p ? `${p}/confirmar/${citaId}?via=correo` : '' }
const botonConfirmar = (texto: string, citaId: string) => urlConfirmar(citaId) ? boton(texto, urlConfirmar(citaId)) : boton(texto, wsp(encodeURIComponent('Hola, confirmo mi asistencia a mi cita.')))
const confirmaTexto = (citaId: string) => urlConfirmar(citaId) ? ` Confirma aquí: ${urlConfirmar(citaId)}` : ''

const C = {
  navy: '#182945', navy2: '#22365A', teal: '#1A9EB2', tealSuave: '#E6F5F7', amarillo: '#F7B932', amarilloSuave: '#FEF6E4',
  verde: '#6A9532', magenta: '#A3214A', texto: '#26324A', gris: '#6B7488', fondo: '#EEF1F5', borde: '#E3E7EE',
}
const FUENTE = "'Segoe UI',Roboto,Helvetica,Arial,sans-serif"

const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))
const clp = (n: number) => `$${Math.round(Number(n) || 0).toLocaleString('es-CL')}`
const fechaDe = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`)

export const fechaLargaES = (iso: string) =>
  fechaDe(iso).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Santiago' })
export const horaHHMM = (ts: string) => String(ts).replace(' ', 'T').slice(11, 16)
const diaSemana = (iso: string) => fechaDe(iso).toLocaleDateString('es-CL', { weekday: 'long', timeZone: 'America/Santiago' })
const diaNum = (iso: string) => fechaDe(iso).toLocaleDateString('es-CL', { day: 'numeric', timeZone: 'America/Santiago' })
const mesCorto = (iso: string) => fechaDe(iso).toLocaleDateString('es-CL', { month: 'short', timeZone: 'America/Santiago' }).replace('.', '').toUpperCase()

// ---------- Piezas ----------
function boton(texto: string, url: string, tipo: 'principal' | 'secundario' = 'principal') {
  if (!url) return ''
  const bg = tipo === 'principal' ? C.amarillo : '#ffffff'
  const color = C.navy
  const borde = tipo === 'principal' ? C.amarillo : C.borde
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto"><tr>
    <td align="center" bgcolor="${bg}" style="border-radius:999px;background:${bg};border:2px solid ${borde}">
      <a href="${esc(url)}" target="_blank" style="display:inline-block;padding:14px 30px;font-family:${FUENTE};font-size:15px;font-weight:700;color:${color};text-decoration:none;border-radius:999px">${texto}</a>
    </td></tr></table>`
}

function franjaColores() {
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
    <td height="5" style="height:5px;line-height:5px;font-size:0;background:${C.teal}">&nbsp;</td>
    <td height="5" style="height:5px;line-height:5px;font-size:0;background:${C.amarillo}">&nbsp;</td>
    <td height="5" style="height:5px;line-height:5px;font-size:0;background:${C.verde}">&nbsp;</td>
    <td height="5" style="height:5px;line-height:5px;font-size:0;background:${C.magenta}">&nbsp;</td>
  </tr></table>`
}

// Tarjeta de una cita: bloque de fecha a la izquierda, detalles a la derecha
function tarjetaCita(c: CitaCorreo) {
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 12px;border:1px solid ${C.borde};border-radius:14px;border-collapse:separate;background:#ffffff">
    <tr>
      <td width="86" align="center" valign="middle" style="width:86px;padding:16px 0;background:${C.tealSuave};border-radius:13px 0 0 13px">
        <div style="font-family:${FUENTE};font-size:12px;font-weight:700;letter-spacing:1.5px;color:${C.teal}">${esc(mesCorto(c.inicio))}</div>
        <div style="font-family:${FUENTE};font-size:32px;line-height:36px;font-weight:800;color:${C.navy}">${esc(diaNum(c.inicio))}</div>
      </td>
      <td valign="middle" style="padding:14px 18px">
        <div style="font-family:${FUENTE};font-size:13px;color:${C.gris};text-transform:capitalize">${esc(diaSemana(c.inicio))}</div>
        <div style="font-family:${FUENTE};font-size:22px;font-weight:800;color:${C.navy};margin:2px 0">${horaHHMM(c.inicio)} hrs</div>
        <div style="font-family:${FUENTE};font-size:14px;color:${C.texto}">${esc(c.doctor)}</div>
      </td>
    </tr>
  </table>`
}

function bloqueDireccion() {
  if (!CLINICA.direccion) return ''
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:6px 0 0;background:${C.fondo};border-radius:12px"><tr>
    <td style="padding:14px 18px;font-family:${FUENTE};font-size:14px;color:${C.texto}">
      📍 <b>${esc(CLINICA.direccion)}</b><br>
      <a href="${esc(CLINICA.mapa)}" target="_blank" style="color:${C.teal};font-weight:700;text-decoration:none">Ver cómo llegar →</a>
    </td></tr></table>`
}

// Logo: el de la piloto va incrustado; el de otra clínica se enlaza; si no tiene, su nombre
function encabezado() {
  const logo = marca().logo
  if (esPiloto(clinicaActual()) && logo === '/logo.png') return `<img src="cid:${LOGO_CID}" width="190" alt="Dignidad · Centro Médico y Dental" style="display:block;width:190px;max-width:60%;height:auto;border:0">`
  return logo.startsWith('https://')
    ? `<img src="${esc(logo)}" width="120" alt="${esc(CLINICA.nombre)}" style="display:block;width:120px;max-width:50%;height:auto;border:0;border-radius:12px;color:#ffffff;font-family:${FUENTE};font-size:20px;font-weight:800">`
    : `<div style="font-family:${FUENTE};font-size:24px;font-weight:800;color:#ffffff">${esc(CLINICA.nombre)}</div>`
}

function layout(etiqueta: string, cuerpo: string, preheader = '') {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(etiqueta)}</title></head>
<body style="margin:0;padding:0;background:${C.fondo};-webkit-text-size-adjust:100%">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${C.fondo}">
    <tr><td align="center" style="padding:28px 12px">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:580px;background:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 6px 24px rgba(24,41,69,.10)">
        <tr><td align="center" bgcolor="${C.navy}" style="background:${C.navy};padding:26px 24px 18px">
          ${encabezado()}
        </td></tr>
        <tr><td>${franjaColores()}</td></tr>
        <tr><td align="center" style="padding:26px 32px 0">
          <span style="display:inline-block;padding:6px 14px;border-radius:999px;background:${C.amarilloSuave};font-family:${FUENTE};font-size:11px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;color:#9A6A00">${esc(etiqueta)}</span>
        </td></tr>
        <tr><td style="padding:18px 32px 30px;font-family:${FUENTE};font-size:15px;line-height:1.6;color:${C.texto}">
          ${cuerpo}
        </td></tr>
        <tr><td bgcolor="${C.navy}" style="background:${C.navy};padding:22px 32px;font-family:${FUENTE};font-size:12px;line-height:1.7;color:#C9D2E3" align="center">
          <div style="font-size:15px;font-style:italic;color:#ffffff;margin-bottom:6px">${esc(CLINICA.lema || CLINICA.nombre)}</div>
          ${CLINICA.direccion ? `${esc(CLINICA.direccion)}<br>` : ''}
          ${wsp() ? `WhatsApp <a href="${esc(wsp())}" style="color:${C.amarillo};font-weight:700;text-decoration:none">${esc(CLINICA.whatsapp)}</a>` : ''}
        </td></tr>
      </table>
      <p style="margin:14px 0 0;font-family:${FUENTE};font-size:11px;color:${C.gris};max-width:560px">Este es un correo automático de ${esc(CLINICA.nombre)}. Si tienes dudas, ${wsp() ? 'escríbenos por WhatsApp' : 'responde este correo'}.</p>
    </td></tr>
  </table>
</body></html>`
}

const saludo = (nombre: string) => `<p style="margin:0 0 6px;font-size:22px;font-weight:800;color:${C.navy}">Hola, ${esc(nombre)} 👋</p>`
const parrafo = (html: string, extra = '') => `<p style="margin:0 0 18px;${extra}">${html}</p>`

export interface CitaCorreo { id: string; inicio: string; doctor: string }

// ---------- Recordatorio (día anterior) ----------
export function plantillaRecordatorio(nombre: string, fechaISO: string, citas: CitaCorreo[]) {
  const dia = fechaLargaES(fechaISO)
  const asunto = `Recordatorio: tu cita en ${CLINICA.nombre} es mañana ${dia}`
  const botones = citas.length === 1
    ? botonConfirmar('✓ Confirmar mi asistencia', citas[0].id)
    : citas.map(c => `<div style="margin:0 0 10px">${botonConfirmar(`✓ Confirmar cita de las ${horaHHMM(c.inicio)}`, c.id)}</div>`).join('')
  const html = layout('Recordatorio de cita', `
    ${saludo(nombre)}
    ${parrafo(`Te esperamos <b>mañana</b>. Estos son los datos de tu ${citas.length === 1 ? 'cita' : 'citas'}:`)}
    ${citas.map(tarjetaCita).join('')}
    ${bloqueDireccion()}
    <div style="height:22px;line-height:22px">&nbsp;</div>
    ${parrafo(`Por la alta demanda de horas, <b>te pedimos confirmar tu asistencia</b>. Si no puedes venir, avísanos para darle la hora a otro paciente.`, 'text-align:center')}
    ${botones}
    <p style="margin:18px 0 0;text-align:center;font-size:13px;color:${C.gris}">¿Necesitas cambiar la hora? ${enlaceWsp()}</p>`,
    `Tu cita es mañana ${dia}. Confirma tu asistencia.`)
  const texto = `Hola ${nombre}, te recordamos tu cita en ${CLINICA.nombre} mañana ${dia}:\n` +
    citas.map(c => `- ${horaHHMM(c.inicio)} hrs con ${c.doctor}.${confirmaTexto(c.id)}`).join('\n') +
    `\n\n${direccionYContacto()}`
  return { asunto, html, texto }
}

// ---------- Confirmación al agendar ----------
export function plantillaConfirmacion(nombre: string, citas: CitaCorreo[]) {
  const asunto = citas.length === 1
    ? `Tu hora quedó agendada: ${fechaLargaES(citas[0].inicio)} a las ${horaHHMM(citas[0].inicio)} hrs`
    : `Tus horas quedaron agendadas en ${CLINICA.nombre}`
  const html = layout(citas.length === 1 ? 'Hora agendada' : 'Horas agendadas', `
    ${saludo(nombre)}
    ${parrafo(`¡Listo! Tu ${citas.length === 1 ? 'hora quedó agendada' : 'horas quedaron agendadas'} con nosotros:`)}
    ${citas.map(tarjetaCita).join('')}
    ${bloqueDireccion()}
    <div style="height:20px;line-height:20px">&nbsp;</div>
    ${parrafo(`Por favor <b>confirma tu asistencia</b>. Si no puedes venir, avísanos para darle la hora a otro paciente. Te recomendamos llegar 10 minutos antes.`, 'text-align:center')}
    ${citas.length === 1
      ? botonConfirmar('✓ Confirmar mi asistencia', citas[0].id)
      : citas.map(c => `<div style="margin:0 0 10px">${botonConfirmar(`✓ Confirmar ${fechaLargaES(c.inicio).split(',')[0]} ${horaHHMM(c.inicio)}`, c.id)}</div>`).join('')}
    <p style="margin:18px 0 0;text-align:center;font-size:13px;color:${C.gris}">El día antes también te enviaremos un recordatorio. ¿Necesitas cambiar la hora? ${enlaceWsp()}</p>`,
    citas.length === 1 ? `${fechaLargaES(citas[0].inicio)} a las ${horaHHMM(citas[0].inicio)} hrs` : 'Tus horas quedaron agendadas')
  const texto = `Hola ${nombre}, tu hora en ${CLINICA.nombre} quedó agendada:\n` +
    citas.map(c => `- ${fechaLargaES(c.inicio)} a las ${horaHHMM(c.inicio)} hrs con ${c.doctor}.${confirmaTexto(c.id)}`).join('\n') +
    `\n\n${direccionYContacto()}`
  return { asunto, html, texto }
}

// ---------- Documentos con PDF adjunto ----------
export function plantillaDocumento(tipo: 'presupuesto' | 'receta' | 'comprobante' | 'rx', nombre: string, detalle?: { titulo?: string; total?: number; doctor?: string; cantidad?: number }) {
  const cfg = {
    presupuesto: {
      etiqueta: 'Tu presupuesto',
      icono: '🦷',
      asunto: `Tu presupuesto de ${CLINICA.nombre}${detalle?.titulo ? `: ${detalle.titulo}` : ''}`,
      intro: `Te enviamos el presupuesto de tu tratamiento. Lo encontrarás adjunto en PDF.`,
      datoTitulo: detalle?.titulo || 'Plan de tratamiento',
      datoValor: detalle?.total ? clp(detalle.total) : '',
      datoEtiqueta: 'Total',
      cierre: 'Si tienes dudas sobre el tratamiento o las formas de pago, escríbenos y te ayudamos. ¡Podemos agendar tu próxima hora cuando quieras!',
      boton: 'Quiero agendar mi hora',
    },
    receta: {
      etiqueta: 'Tu receta',
      icono: '💊',
      asunto: `Tu receta de ${CLINICA.nombre}`,
      intro: `Te enviamos tu receta. La encontrarás adjunta en PDF.`,
      datoTitulo: detalle?.doctor ? `Emitida por ${detalle.doctor}` : 'Receta médica',
      datoValor: '',
      datoEtiqueta: '',
      cierre: 'Sigue las indicaciones tal como están escritas. Si tienes cualquier molestia o duda, escríbenos.',
      boton: 'Escríbenos por WhatsApp',
    },
    rx: {
      etiqueta: 'Tus radiografías',
      icono: '🩻',
      asunto: `Tus radiografías y documentos · ${CLINICA.nombre}`,
      intro: `Te enviamos ${detalle?.cantidad && detalle.cantidad > 1 ? `tus ${detalle.cantidad} archivos` : 'tu archivo'} (radiografías o documentos clínicos). ${detalle?.cantidad && detalle.cantidad > 1 ? 'Van adjuntos' : 'Va adjunto'} en este correo.`,
      datoTitulo: detalle?.titulo || 'Radiografías y documentos',
      datoValor: '',
      datoEtiqueta: '',
      cierre: 'Puedes mostrarlos a otro profesional si lo necesitas. Si tienes dudas sobre lo que ves, escríbenos.',
      boton: 'Escríbenos por WhatsApp',
    },
    comprobante: {
      etiqueta: 'Comprobante de pago',
      icono: '✅',
      asunto: `Comprobante de pago · ${CLINICA.nombre}`,
      intro: `¡Gracias por tu pago! Te enviamos el comprobante adjunto en PDF.`,
      datoTitulo: 'Pago recibido',
      datoValor: detalle?.total ? clp(detalle.total) : '',
      datoEtiqueta: 'Monto',
      cierre: 'Guárdalo como respaldo de tu pago.',
      boton: 'Escríbenos por WhatsApp',
    },
  }[tipo]
  const tarjeta = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 20px;border:1px solid ${C.borde};border-radius:14px;border-collapse:separate">
    <tr>
      <td width="64" align="center" valign="middle" style="width:64px;padding:16px 0;background:${C.tealSuave};border-radius:13px 0 0 13px;font-size:28px">${cfg.icono}</td>
      <td valign="middle" style="padding:14px 18px;font-family:${FUENTE}">
        <div style="font-size:15px;font-weight:800;color:${C.navy}">${esc(cfg.datoTitulo)}</div>
        <div style="font-size:12px;color:${C.gris};margin-top:2px">📎 ${tipo === 'rx' ? `${detalle?.cantidad || 1} archivo(s) adjunto(s)` : 'Documento adjunto en PDF'}</div>
      </td>
      ${cfg.datoValor ? `<td align="right" valign="middle" style="padding:14px 18px;font-family:${FUENTE};white-space:nowrap">
        <div style="font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:${C.gris}">${cfg.datoEtiqueta}</div>
        <div style="font-size:20px;font-weight:800;color:${C.navy}">${cfg.datoValor}</div>
      </td>` : ''}
    </tr></table>`
  const html = layout(cfg.etiqueta, `
    ${saludo(nombre)}
    ${parrafo(cfg.intro)}
    ${tarjeta}
    ${parrafo(cfg.cierre)}
    ${boton(cfg.boton, wsp(), tipo === 'presupuesto' ? 'principal' : 'secundario')}`,
    cfg.intro)
  const texto = `Hola ${nombre}, ${cfg.intro} ${cfg.datoValor ? `${cfg.datoEtiqueta}: ${cfg.datoValor}. ` : ''}${cfg.cierre}\n\n${CLINICA.nombre} · ${contacto().replace('WhatsApp:', 'WhatsApp')}`
  return { asunto: cfg.asunto, html, texto }
}

// ---------- Aviso amable de deuda ----------
export function plantillaCobranza(nombre: string, deuda: number, items: { prestacion: string; saldo: number }[]) {
  const asunto = `${CLINICA.nombre}: tienes un saldo pendiente de ${clp(deuda)}`
  const textoWsp = encodeURIComponent(`Hola, soy ${nombre}. Recibí el correo de mi saldo pendiente de ${clp(deuda)} y quiero coordinar el pago.`)
  const filas = items.slice(0, 8).map(i => `<tr>
      <td style="padding:10px 14px;border-bottom:1px solid ${C.borde};font-family:${FUENTE};font-size:14px;color:${C.texto}">${esc(i.prestacion)}</td>
      <td align="right" style="padding:10px 14px;border-bottom:1px solid ${C.borde};font-family:${FUENTE};font-size:14px;font-weight:700;color:${C.navy};white-space:nowrap">${clp(i.saldo)}</td>
    </tr>`).join('') + (items.length > 8 ? `<tr><td colspan="2" style="padding:8px 14px;font-family:${FUENTE};font-size:12px;color:${C.gris}">y ${items.length - 8} prestación(es) más</td></tr>` : '')
  const html = layout('Saldo pendiente', `
    ${saludo(nombre)}
    ${parrafo(`Esperamos que estés muy bien. Te escribimos porque en tu ficha aparece un <b>saldo pendiente</b> por tratamientos que ya se realizaron:`)}
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 6px;border:1px solid ${C.borde};border-radius:14px;border-collapse:separate;overflow:hidden">
      ${filas}
      <tr><td style="padding:12px 14px;background:${C.amarilloSuave};font-family:${FUENTE};font-size:14px;font-weight:800;color:${C.navy}">Total pendiente</td>
          <td align="right" style="padding:12px 14px;background:${C.amarilloSuave};font-family:${FUENTE};font-size:18px;font-weight:800;color:${C.navy};white-space:nowrap">${clp(deuda)}</td></tr>
    </table>
    <div style="height:16px;line-height:16px">&nbsp;</div>
    ${parrafo(`Puedes pagarlo en tu próxima visita o escribirnos por WhatsApp para coordinar el pago por transferencia u otro medio. Si necesitas pagarlo en partes, conversemos.`)}
    ${boton('Coordinar mi pago por WhatsApp', wsp(textoWsp))}
    <p style="margin:18px 0 0;text-align:center;font-size:12px;color:${C.gris}">Si ya realizaste el pago, por favor ignora este mensaje y disculpa la molestia.</p>`,
    `Saldo pendiente de ${clp(deuda)} por tratamientos realizados.`)
  const texto = `Hola ${nombre}, en tu ficha de ${CLINICA.nombre} aparece un saldo pendiente de ${clp(deuda)} por tratamientos realizados:\n` +
    items.map(i => `- ${i.prestacion}: ${clp(i.saldo)}`).join('\n') +
    `\n\nPuedes pagarlo en tu próxima visita o coordinarlo ${CLINICA.whatsapp ? `por WhatsApp ${CLINICA.whatsapp}` : 'respondiendo este correo'}. Si ya pagaste, ignora este mensaje.`
  return { asunto, html, texto }
}

// ---------- Solicitud web rechazada: enlace para elegir otra hora ----------
export function plantillaReagendarRechazada(nombre: string, cita: CitaCorreo, url: string) {
  const asunto = `${CLINICA.nombre}: elige otra hora para tu atención`
  const html = layout('Elige otra hora', `
    ${saludo(nombre)}
    ${parrafo(`Recibimos tu solicitud de hora por la web, pero <b>esa hora no la pudimos reservar</b>:`)}
    ${tarjetaCita(cita)}
    ${parrafo(`Lo sentimos. Puedes elegir otra hora disponible directamente aquí, en menos de un minuto:`, 'text-align:center')}
    ${boton('Elegir otra hora', url)}
    <p style="margin:18px 0 0;text-align:center;font-size:13px;color:${C.gris}">El enlace es válido por 7 días. ¿Prefieres que te ayudemos? ${enlaceWsp()}</p>`,
    'Tu solicitud de hora no se pudo reservar. Elige otra hora aquí.')
  const texto = `Hola ${nombre}, recibimos tu solicitud de hora por la web para el ${fechaLargaES(cita.inicio)} a las ${horaHHMM(cita.inicio)} hrs con ${cita.doctor}, pero esa hora no la pudimos reservar.\n\n` +
    `Elige otra hora aquí (válido por 7 días): ${url}\n\n${contacto()}`
  return { asunto, html, texto }
}

// ---------- No asistió: enlace para elegir una nueva hora ----------
export function plantillaReagendarInasistencia(nombre: string, cita: CitaCorreo, url: string) {
  const asunto = `${CLINICA.nombre}: elige una nueva hora para tu atención`
  const html = layout('Elige una nueva hora', `
    ${saludo(nombre)}
    ${parrafo(`Te esperábamos el <b>${esc(fechaLargaES(cita.inicio))}</b> a las <b>${horaHHMM(cita.inicio)} hrs</b> con ${esc(cita.doctor)}, pero no pudiste venir. ¡No te preocupes, sabemos que pasan cosas!`)}
    ${parrafo(`Para que no pierdas tu tratamiento, puedes elegir una nueva hora directamente aquí, en menos de un minuto:`, 'text-align:center')}
    ${boton('Elegir nueva hora', url)}
    <p style="margin:18px 0 0;text-align:center;font-size:13px;color:${C.gris}">El enlace es válido por 7 días. ¿Prefieres que te ayudemos? ${enlaceWsp()}</p>`,
    'Elige una nueva hora para tu atención en menos de un minuto.')
  const texto = `Hola ${nombre}, te esperábamos el ${fechaLargaES(cita.inicio)} a las ${horaHHMM(cita.inicio)} hrs con ${cita.doctor}, pero no pudiste venir.\n\n` +
    `Elige una nueva hora aquí (válido por 7 días): ${url}\n\n${contacto()}`
  return { asunto, html, texto }
}

// ---------- Saludo de cumpleaños ----------
export function plantillaCumpleanos(nombre: string) {
  const asunto = `¡Feliz cumpleaños, ${nombre}! 🎉`
  const html = layout('Feliz cumpleaños', `
    <p style="margin:0 0 10px;text-align:center;font-size:44px;line-height:52px">🎂</p>
    <p style="margin:0 0 14px;text-align:center;font-size:24px;font-weight:800;color:${C.navy}">¡Feliz cumpleaños, ${esc(nombre)}!</p>
    ${parrafo(`Todo el equipo de <b>${esc(CLINICA.nombre)}</b> te desea un muy feliz cumpleaños. Que tengas un día lleno de alegría y muchas razones para sonreír.`, 'text-align:center')}
    ${parrafo(`Gracias por confiar en nosotros. ¡Un abrazo grande!`, 'text-align:center')}`,
    `Todo el equipo de ${CLINICA.nombre} te desea un feliz cumpleaños.`)
  const texto = `¡Feliz cumpleaños, ${nombre}! Todo el equipo de ${CLINICA.nombre} te desea un muy feliz cumpleaños. Que tengas un día lleno de alegría y muchas razones para sonreír. ¡Un abrazo grande!`
  return { asunto, html, texto }
}

// ---------- Saludo de Navidad ----------
export function plantillaNavidad(nombre: string) {
  const asunto = nombre ? `¡Feliz Navidad, ${nombre}! 🎄` : '¡Feliz Navidad! 🎄'
  const html = layout('Feliz Navidad', `
    <p style="margin:0 0 10px;text-align:center;font-size:44px;line-height:52px">🎄</p>
    <p style="margin:0 0 14px;text-align:center;font-size:24px;font-weight:800;color:${C.navy}">¡Feliz Navidad${nombre ? `, ${esc(nombre)}` : ''}!</p>
    ${parrafo(`Todo el equipo de <b>${esc(CLINICA.nombre)}</b> te desea una muy feliz Navidad junto a tus seres queridos. Gracias por confiar en nosotros este año.`, 'text-align:center')}
    ${parrafo('¡Un abrazo grande y felices fiestas!', 'text-align:center')}
    <p style="margin:0;text-align:center;font-size:12px;color:${C.gris}">Si no quieres recibir saludos, responde este correo y te sacamos de la lista.</p>`,
    `Todo el equipo de ${CLINICA.nombre} te desea una muy feliz Navidad.`)
  const texto = `¡Feliz Navidad${nombre ? `, ${nombre}` : ''}! Todo el equipo de ${CLINICA.nombre} te desea una muy feliz Navidad junto a tus seres queridos. Gracias por confiar en nosotros este año. ¡Un abrazo grande y felices fiestas!\n\nSi no quieres recibir saludos, responde este correo y te sacamos de la lista.`
  return { asunto, html, texto }
}

// ---------- Indicaciones después de la atención ----------
// Textos generales por tipo de atención. Siempre se aclara que mandan las indicaciones que dio su doctor(a).
export type CategoriaIndicaciones = 'cirugia' | 'endodoncia' | 'ortodoncia' | 'blanqueamiento' | 'periodoncia' | 'protesis'
export const INDICACIONES: Record<CategoriaIndicaciones, { titulo: string; icono: string; cuidados: string[]; alarma?: string[] }> = {
  cirugia: {
    titulo: 'Después de tu extracción o cirugía', icono: '🩹',
    cuidados: [
      'Muerde la gasa firmemente por 30 a 45 minutos, sin hablar ni cambiarla a cada rato.',
      'Las primeras 24 horas no escupas, no te enjuagues con fuerza, no uses bombilla y no fumes ni tomes alcohol.',
      'Aplica frío por fuera de la cara (hielo envuelto en un paño) 15 minutos sí y 15 no durante el primer día.',
      'Come cosas blandas, frías o tibias por 2 a 3 días y mastica por el otro lado.',
      'Cepíllate con cuidado sin tocar la herida. Desde el día siguiente puedes enjuagarte suave con agua tibia con sal, salvo que tu doctor(a) te indique otra cosa.',
      'Toma los medicamentos tal como te los indicaron y duerme con la cabeza un poco más alta la primera noche.',
      'Evita el ejercicio intenso por 48 horas.',
    ],
    alarma: ['Sangrado que no se detiene después de 1 hora mordiendo una gasa', 'Fiebre', 'Hinchazón o dolor que aumentan después del tercer día', 'Mal sabor u olor que no se va'],
  },
  endodoncia: {
    titulo: 'Después de tu endodoncia', icono: '🦷',
    cuidados: [
      'No muerdas cosas duras con la pieza tratada hasta que tenga su restauración definitiva (resina o corona): puede fracturarse.',
      'Es normal sentir molestia o sensibilidad al morder por 2 a 3 días. Toma los analgésicos que te indicaron.',
      'Si se sale el relleno provisorio, avísanos para reponerlo.',
      'Recuerda que la endodoncia necesita una restauración final para proteger el diente: agenda esa hora si aún no la tienes.',
    ],
    alarma: ['Hinchazón de la encía o la cara', 'Fiebre', 'Dolor fuerte que no cede con los medicamentos'],
  },
  ortodoncia: {
    titulo: 'Tu nuevo aparato de ortodoncia', icono: '😁',
    cuidados: [
      'Es normal sentir presión o molestia por 3 a 5 días. Prefiere comidas blandas esos días.',
      'Si un bracket o alambre te roza, pon un poco de cera de ortodoncia encima.',
      'Evita alimentos duros o pegajosos (caramelos, chicle, cabritas, hielo, pan duro) y corta la fruta en trozos.',
      'Cepíllate después de cada comida y usa cepillo interproximal entre los brackets.',
      'Si se suelta un bracket o te pincha un alambre, escríbenos para revisarlo.',
      'No faltes a tus controles mensuales: así el tratamiento avanza y termina a tiempo.',
    ],
  },
  blanqueamiento: {
    titulo: 'Después de tu blanqueamiento', icono: '✨',
    cuidados: [
      'Por 48 horas evita alimentos y bebidas que manchan: café, té, bebidas cola, vino tinto, salsas oscuras, betarraga y el cigarro.',
      'Es normal sentir algo de sensibilidad unos días. Una pasta para dientes sensibles ayuda.',
    ],
  },
  periodoncia: {
    titulo: 'Después de tu tratamiento de encías', icono: '🪥',
    cuidados: [
      'Es normal que las encías estén sensibles o sangren un poco por 2 a 3 días.',
      'Usa un cepillo suave y limpia entre los dientes con seda o cepillo interproximal todos los días.',
      'Si te indicaron enjuague, úsalo tal como te dijeron. Evita fumar: retrasa la recuperación de las encías.',
    ],
  },
  protesis: {
    titulo: 'Tu nueva prótesis', icono: '🙂',
    cuidados: [
      'Los primeros días es normal sentir más saliva, molestias o hablar distinto: se pasa con el uso.',
      'Límpiala después de comer con un cepillo y jabón neutro, sin agua caliente. Retírala en la noche, salvo que te indiquen otra cosa.',
      'Si aparece una llaga o te aprieta, no la fuerces: pide una hora de control para ajustarla.',
    ],
  },
}

export function plantillaIndicaciones(nombre: string, categorias: CategoriaIndicaciones[], prestaciones: string[]) {
  const cats = categorias.filter(c => INDICACIONES[c])
  const asunto = cats.length === 1 ? `${CLINICA.nombre}: ${INDICACIONES[cats[0]].titulo.toLowerCase()}` : `${CLINICA.nombre}: cuidados después de tu atención`
  const lista = (xs: string[]) => `<ul style="margin:0 0 6px;padding-left:20px">${xs.map(x => `<li style="margin:0 0 8px">${esc(x)}</li>`).join('')}</ul>`
  const secciones = cats.map(c => {
    const i = INDICACIONES[c]
    return `<p style="margin:18px 0 8px;font-size:17px;font-weight:800;color:${C.navy}">${i.icono} ${esc(i.titulo)}</p>${lista(i.cuidados)}`
  }).join('')
  const alarmas = Array.from(new Set(cats.flatMap(c => INDICACIONES[c].alarma || [])))
  const textoWsp = encodeURIComponent(`Hola, soy ${nombre}. Me atendí hoy y tengo una consulta sobre los cuidados.`)
  const html = layout('Cuidados después de tu atención', `
    ${saludo(nombre)}
    ${parrafo(`Gracias por atenderte con nosotros. ${prestaciones.length ? `Hoy te realizamos: <b>${esc(prestaciones.slice(0, 4).join(', '))}</b>.` : ''} Te dejamos los cuidados para que te recuperes bien:`)}
    ${secciones}
    ${alarmas.length ? `<div style="margin:18px 0;padding:14px 16px;border-radius:14px;background:#FDECEF;border:1px solid #F5C2CD">
      <p style="margin:0 0 6px;font-weight:800;color:${C.magenta}">Escríbenos o llámanos si tienes:</p>${lista(alarmas)}</div>` : ''}
    <p style="margin:0 0 18px;font-size:13px;color:${C.gris}">Estas son recomendaciones generales: si tu doctor(a) te dio otras indicaciones, sigue las de tu doctor(a).</p>
    ${boton('Tengo una consulta (WhatsApp)', wsp(textoWsp))}`,
    'Cuidados para después de tu atención de hoy.')
  const texto = `Hola ${nombre}, gracias por atenderte en ${CLINICA.nombre}.` + (prestaciones.length ? ` Hoy te realizamos: ${prestaciones.slice(0, 4).join(', ')}.` : '') + '\n\n' +
    cats.map(c => `${INDICACIONES[c].titulo}:\n` + INDICACIONES[c].cuidados.map(x => `- ${x}`).join('\n')).join('\n\n') +
    (alarmas.length ? `\n\nEscríbenos o llámanos si tienes:\n${alarmas.map(x => `- ${x}`).join('\n')}` : '') +
    `\n\nSi tu doctor(a) te dio otras indicaciones, sigue las de tu doctor(a). ${contacto()}`
  return { asunto, html, texto }
}

// ---------- Recordatorio de presupuesto sin comenzar ----------
export function plantillaRecordatorioPresupuesto(nombre: string, presupuestos: { titulo: string; total: number }[], etapa: 1 | 2) {
  const total = presupuestos.reduce((a, p) => a + p.total, 0)
  const asunto = etapa === 1 ? `${CLINICA.nombre}: ¿te ayudamos con tu presupuesto?` : `${CLINICA.nombre}: tu tratamiento te está esperando`
  const textoWsp = encodeURIComponent(`Hola, soy ${nombre}. Recibí el correo de mi presupuesto y quiero agendar / tengo dudas.`)
  const filas = presupuestos.slice(0, 5).map(p => `<tr>
      <td style="padding:10px 14px;border-bottom:1px solid ${C.borde};font-family:${FUENTE};font-size:14px;color:${C.texto}">${esc(p.titulo)}</td>
      <td align="right" style="padding:10px 14px;border-bottom:1px solid ${C.borde};font-family:${FUENTE};font-size:14px;font-weight:700;color:${C.navy};white-space:nowrap">${clp(p.total)}</td>
    </tr>`).join('')
  const intro = etapa === 1
    ? `Hace unos días te entregamos tu presupuesto. Queríamos saber si te quedó alguna duda sobre el tratamiento, los tiempos o las formas de pago:`
    : `Hace un tiempo preparamos tu plan de tratamiento y aún no lo comenzamos. Mientras antes se trate, más simple suele ser:`
  const html = layout(etapa === 1 ? 'Tu presupuesto' : 'Tu tratamiento', `
    ${saludo(nombre)}
    ${parrafo(intro)}
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 6px;border:1px solid ${C.borde};border-radius:14px;border-collapse:separate;overflow:hidden">
      ${filas}
      ${presupuestos.length > 1 ? `<tr><td style="padding:12px 14px;background:${C.amarilloSuave};font-family:${FUENTE};font-size:14px;font-weight:800;color:${C.navy}">Total</td>
          <td align="right" style="padding:12px 14px;background:${C.amarilloSuave};font-family:${FUENTE};font-size:16px;font-weight:800;color:${C.navy};white-space:nowrap">${clp(total)}</td></tr>` : ''}
    </table>
    <div style="height:16px;line-height:16px">&nbsp;</div>
    ${parrafo(`Podemos ayudarte a ordenar el tratamiento por etapas y ver formas de pago. Escríbenos y te agendamos.`)}
    ${boton('Quiero agendar / tengo dudas', wsp(textoWsp))}
    <p style="margin:18px 0 0;text-align:center;font-size:12px;color:${C.gris}">Si ya agendaste o decidiste no hacerlo por ahora, ignora este mensaje.</p>`,
    etapa === 1 ? '¿Te quedó alguna duda sobre tu presupuesto?' : 'Tu plan de tratamiento te está esperando.')
  const texto = `Hola ${nombre}, ${intro}\n` + presupuestos.map(p => `- ${p.titulo}: ${clp(p.total)}`).join('\n') +
    `\n\nPodemos ayudarte a ordenar el tratamiento por etapas y ver formas de pago. ${contacto()}. Si ya agendaste, ignora este mensaje.`
  return { asunto, html, texto }
}

export function plantillaPrueba() {
  return {
    asunto: `Prueba de correo · ${CLINICA.nombre}`,
    html: layout('Correo de prueba', `${saludo('equipo')}${parrafo(`¡Funciona! Este es un correo de prueba enviado desde la app de ${esc(CLINICA.nombre)}.`)}${tarjetaCita({ id: 'prueba', inicio: new Date(Date.now() + 86400000).toISOString().slice(0, 10) + ' 10:30:00', doctor: 'Dr(a). Ejemplo' })}${bloqueDireccion()}`, 'Correo de prueba'),
    texto: `Funciona: correo de prueba de la app de ${CLINICA.nombre}.`,
  }
}
