'use client'
import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import CamposServicio from '@/components/CamposServicio'
import { SIN_SERVICIO, servicioParaGuardar } from '@/lib/convenios'
import AvisoRutRepetido from '@/components/AvisoRutRepetido'
import { buscarPacientesMismoRut, rutParaGuardar, rutParaMostrar } from '@/lib/rut'
import { useRouter } from 'next/navigation'
import { 
  UserPlus, ArrowLeft, Save, Loader2, CheckCircle2, 
  AlertTriangle, MapPin, Users, User, FileDigit, 
  CalendarDays, Map, Building2, Smartphone, Phone, 
  Mail, Briefcase, UserCircle2, ChevronDown
} from 'lucide-react'
import Link from 'next/link'
import { toast } from 'sonner'
import { motion } from 'framer-motion'
import { marca } from '@/lib/saas/marca'

export default function NuevoPaciente() {
  const router = useRouter()
  const [cargando, setCargando] = useState(false)
  const [exito, setExito] = useState(false)
  const [listaConvenios, setListaConvenios] = useState<string[]>([])
  const [esOtroDocumento, setEsOtroDocumento] = useState(false)
  
  const [form, setForm] = useState<any>({
    tipo_paciente: '-',
    nombre: '',
    apellido: '',
    rut: '',
    fecha_nacimiento: '',
    nombre_social: '',
    email: '',
    prevision: 'Sin convenio',
    ...SIN_SERVICIO,
    tramo_fonasa: '',
    numero_interno: '',
    sexo: '',
    genero: '',
    ciudad: '',
    comuna: '',
    direccion: '',
    telefono_fijo: '',
    telefono: '', 
    actividad_profesion: '',
    empleador: '',
    observaciones_personales: '',
    apoderado_nombre: '',
    apoderado_rut: '',
    referencia: ''
  })

  useEffect(() => {
    async function fetchConvenios() {
      const { data } = await supabase.from('convenios').select('nombre_convenio').eq('estado', 'Habilitado')
      if (data) {
        const nombres = data.map(c => c.nombre_convenio)
        setListaConvenios(['Sin convenio', ...nombres.filter(n => n !== 'Sin convenio')])
      }
    }
    fetchConvenios()
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (cargando) return
    
    if (!form.nombre || !form.apellido || (!form.rut && !esOtroDocumento)) {
        toast.error("Faltan campos obligatorios", {
            description: "Por favor completa Nombre, Apellido y Documento."
        })
        return
    }
    if (form.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) {
        toast.error("El email no es válido", { description: "Revísalo o déjalo vacío." })
        return
    }

    setCargando(true)

    // 1. OBTENER EL USUARIO ACTUAL PARA LA AUDITORÍA
    const { data: { user } } = await supabase.auth.getUser();

    // 2. FORMATEO DE RUT O DOCUMENTO EXTRANJERO
    let rutFinal = form.rut.toUpperCase().trim();
    if (esOtroDocumento) {
        // Se guarda tal cual lo escribió el usuario. Si está vacío, genera uno automático.
        if (!rutFinal) rutFinal = `OTRO-DOC-${Date.now()}`;
    } else {
        // RUT chileno: siempre 12345678-9 (sin puntos, sin ceros a la izquierda, con guion)
        rutFinal = rutParaGuardar(rutFinal);
    }

    try {
      if (rutFinal) {
        // Reconoce el RUT aunque esté guardado con o sin puntos/guion (o sin dígito verificador)
        const existente = esOtroDocumento
          ? (await supabase.from('pacientes').select('nombre, apellido, activo, motivo_deshabilitado, rut').eq('rut', rutFinal).maybeSingle()).data
          : (await buscarPacientesMismoRut(rutFinal))[0] || null

        if (existente) {
          if (existente.activo === false) {
              toast.warning("PACIENTE RESTRINGIDO", {
                  description: `El documento pertenece a ${existente.nombre} ${existente.apellido}, quien se encuentra deshabilitado. Motivo: ${existente.motivo_deshabilitado || 'No especificado'}.`,
                  duration: 8000,
                  icon: <AlertTriangle className="text-amber-500" />
              })
          } else {
              toast.error(`El documento ${rutParaMostrar(existente.rut) || rutFinal} ya existe`, {
                  description: `Pertenece a ${existente.nombre} ${existente.apellido}`,
                  duration: 5000
              })
          }
          setCargando(false)
          return
        }
      }

      // 3. GUARDAR PACIENTE
      const { error: errorInsert } = await supabase
        .from('pacientes')
        .insert([{ 
          ...form, 
          ...(await servicioParaGuardar(form.prevision, form)),
          rut: rutFinal,
          tramo_fonasa: form.tramo_fonasa || null,
          fecha_nacimiento: form.fecha_nacimiento || null,
          email: form.email.trim().toLowerCase() || null,
          nombre: form.nombre.toUpperCase().trim(),
          apellido: form.apellido.toUpperCase().trim(),
          extranjero: esOtroDocumento, // Marcamos si es extranjero según el checkbox
          activo: true 
        }])

      if (errorInsert) {
        if (errorInsert.code === '23505') {
            throw new Error("El RUT ya se encuentra registrado.")
        }
        throw errorInsert
      }

      // 4. REGISTRAR EN LA TABLA DE AUDITORÍA
      if (user) {
        await supabase.from('auditoria_clinica').insert([{
          usuario_id: user.id,
          accion: 'CREAR',
          tabla: 'pacientes',
          detalles: `Se creó el paciente ${form.nombre.toUpperCase().trim()} ${form.apellido.toUpperCase().trim()} con documento ${rutFinal}.`
        }])
      }

      setExito(true)
      toast.success("Paciente registrado correctamente")
      setTimeout(() => router.push('/pacientes'), 2000)

    } catch (error: any) {
      console.error("Error completo:", error)
      toast.error("Error al guardar", {
          description: error.message || "No se pudo conectar con el servidor"
      })
      setCargando(false)
    }
  }

  // ── PANTALLA DE ÉXITO ──
  if (exito) return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center bg-slate-50">
      <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} className="bg-white p-12 rounded-3xl shadow-sm border border-slate-200/80 text-center max-w-sm w-full">
        <div className="w-24 h-24 bg-emerald-50 rounded-full flex items-center justify-center mx-auto mb-6 shadow-inner">
          <CheckCircle2 className="text-emerald-500" size={50} strokeWidth={2.5} />
        </div>
        <h2 className="text-2xl font-bold text-slate-800 tracking-tight">Ficha creada</h2>
        <p className="text-slate-400 font-bold mt-2 text-[11px] tracking-wide text-center">Ficha creada con éxito</p>
      </motion.div>
    </div>
  )

  // ── PANTALLA PRINCIPAL ──
  const seccion = "bg-white p-4 md:p-5 rounded-xl border border-slate-200"
  const tituloSeccion = "text-sm font-semibold text-slate-800 mb-3 flex items-center gap-2"
  const selectClase = "w-full px-3 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-[#0596AF] focus:ring-2 focus:ring-[#0596AF]/15 transition cursor-pointer"
  const etiquetaClase = "block text-xs font-semibold text-slate-500 mb-1"

  return (
    <div className="min-h-screen p-4 md:p-6 bg-slate-50">
      <main className="max-w-6xl mx-auto text-left">
        <form onSubmit={handleSubmit} className="space-y-4">

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Link href="/pacientes" className="p-2 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-[#0596AF] hover:border-[#0596AF] transition" aria-label="Volver a pacientes">
                <ArrowLeft size={18} />
              </Link>
              <div>
                <h1 className="text-xl md:text-2xl font-bold text-slate-800 tracking-tight">Nuevo paciente</h1>
                <p className="text-slate-500 text-sm">Solo nombre, apellidos y RUT son obligatorios</p>
              </div>
            </div>
          </div>

          {/* DATOS PRINCIPALES */}
          <section className={seccion}>
            <h2 className={tituloSeccion}><User size={16} className="text-[#0596AF]" /> Datos principales</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <InputWithIcon icon={User} label="Nombre *" value={form.nombre} onChange={(v:any) => setForm({...form, nombre: v})} required placeholder="Juan Pablo" autoFocus />
              <InputWithIcon icon={User} label="Apellidos *" value={form.apellido} onChange={(v:any) => setForm({...form, apellido: v})} required placeholder="Pérez Silva" />

              <div className="text-left">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-500">{esOtroDocumento ? 'Documento *' : 'RUT *'}</label>
                  <label className="flex items-center gap-1.5 cursor-pointer text-[11px] font-medium text-slate-400">
                    Otro doc.
                    <span className="relative inline-flex items-center">
                      <input type="checkbox" className="sr-only peer" checked={esOtroDocumento} onChange={(e) => {
                        setEsOtroDocumento(e.target.checked);
                        setForm((prev: any) => ({...prev, rut: ''}));
                      }}/>
                      <span className="w-7 h-4 bg-slate-200 rounded-full peer-checked:bg-[#0596AF] transition after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:after:translate-x-3"></span>
                    </span>
                  </label>
                </div>
                <div className="relative">
                  <FileDigit size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    required={!esOtroDocumento}
                    placeholder={esOtroDocumento ? "Pasaporte, DNI…" : "12.345.678-K"}
                    className="w-full pl-9 pr-3 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-[#0596AF] focus:ring-2 focus:ring-[#0596AF]/15 transition placeholder:text-slate-300"
                    value={form.rut || ''}
                    onChange={(e) => setForm({...form, rut: e.target.value})}
                  />
                </div>
                <AvisoRutRepetido rut={form.rut || ''} esOtroDocumento={esOtroDocumento} />
              </div>

              <InputWithIcon icon={Smartphone} label="WhatsApp / celular" value={form.telefono} onChange={(v:any) => setForm({...form, telefono: v})} placeholder="+56 9 1234 5678" />
              <InputWithIcon icon={Mail} label="Email" type="email" value={form.email} onChange={(v:any) => setForm({...form, email: v})} placeholder="correo@ejemplo.com" />
              <InputWithIcon icon={CalendarDays} type="date" label="Fecha de nacimiento" value={form.fecha_nacimiento} onChange={(v:any) => setForm({...form, fecha_nacimiento: v})} />

              <div className="text-left">
                <label className={etiquetaClase}>Convenio</label>
                <select className={selectClase} value={form.prevision} onChange={(e) => setForm({...form, prevision: e.target.value})}>
                  {listaConvenios.map(conv => <option key={conv} value={conv}>{conv}</option>)}
                </select>
              </div>
              <CamposServicio convenio={form.prevision} valor={form} onChange={v => setForm((f: any) => ({...f, ...v}))} campo={selectClase} etiqueta={etiquetaClase} />

              <div className="text-left">
                <label className={etiquetaClase}>Tramo Fonasa</label>
                <select className={selectClase} value={form.tramo_fonasa} onChange={(e) => setForm({...form, tramo_fonasa: e.target.value})}>
                  <option value="">No informado / no es Fonasa</option>
                  {['A', 'B', 'C', 'D'].map(t => <option key={t} value={t}>Fonasa {t}</option>)}
                </select>
              </div>

              <div className="text-left">
                <label className={etiquetaClase}>Tipo de paciente</label>
                <select required className={selectClase} value={form.tipo_paciente} onChange={(e) => setForm({...form, tipo_paciente: e.target.value})}>
                  <option value="-">General</option>
                  <option value="discapacidad">Discapacidad</option>
                  <option value="embarazada">Embarazada</option>
                  <option value="funcionario clinica">Funcionario Clínica</option>
                  <option value="menor de edad">Menor de Edad</option>
                  <option value="paciente adulto mayor">Paciente Adulto Mayor</option>
                </select>
              </div>
            </div>
          </section>

          {/* DATOS OPCIONALES, PLEGADOS */}
          <details className={`${seccion} group`} open={!!(form.direccion || form.apoderado_nombre || form.observaciones_personales)}>
            <summary className="text-sm font-semibold text-slate-800 flex items-center gap-2 cursor-pointer list-none select-none">
              <MapPin size={16} className="text-[#0596AF]" /> Dirección, apoderado y otros datos
              <span className="text-xs font-normal text-slate-400">(opcional)</span>
              <ChevronDown size={16} className="ml-auto text-slate-400 transition-transform group-open:rotate-180" />
            </summary>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-3">
              <div className="sm:col-span-2"><InputWithIcon icon={Map} label="Dirección" value={form.direccion} onChange={(v:any) => setForm({...form, direccion: v})} placeholder="Av. Principal 123" /></div>
              <InputWithIcon icon={MapPin} label="Comuna" value={form.comuna} onChange={(v:any) => setForm({...form, comuna: v})} placeholder={marca().comuna || 'Comuna'} />
              <InputWithIcon icon={Building2} label="Ciudad" value={form.ciudad} onChange={(v:any) => setForm({...form, ciudad: v})} placeholder="Santiago" />
              <InputWithIcon icon={Phone} label="Teléfono fijo" value={form.telefono_fijo} onChange={(v:any) => setForm({...form, telefono_fijo: v})} placeholder="2 2345 6789" />
              <InputWithIcon icon={User} label="Nombre apoderado" value={form.apoderado_nombre} onChange={(v:any) => setForm({...form, apoderado_nombre: v})} placeholder="Nombre completo" />
              <InputWithIcon icon={FileDigit} label="RUT apoderado" value={form.apoderado_rut} onChange={(v:any) => setForm({...form, apoderado_rut: v})} placeholder="12.345.678-K" />
              <InputWithIcon icon={UserPlus} label="¿Cómo nos conoció?" value={form.referencia} onChange={(v:any) => setForm({...form, referencia: v})} placeholder="Instagram, un amigo…" />
              <InputWithIcon icon={UserCircle2} label="Nombre social" value={form.nombre_social} onChange={(v:any) => setForm({...form, nombre_social: v})} placeholder="Opcional" />
              <InputWithIcon icon={Briefcase} label="Profesión" value={form.actividad_profesion} onChange={(v:any) => setForm({...form, actividad_profesion: v})} placeholder="Ocupación" />
              <div className="sm:col-span-2 text-left">
                <label className={etiquetaClase}>Observaciones internas</label>
                <textarea className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-[#0596AF] focus:ring-2 focus:ring-[#0596AF]/15 transition resize-none placeholder:text-slate-300" rows={2} placeholder="Alertas, notas…"
                  value={form.observaciones_personales || ''} onChange={(e) => setForm({...form, observaciones_personales: e.target.value})} />
              </div>
            </div>
          </details>

          {/* BOTÓN GUARDAR, SIEMPRE A LA VISTA */}
          <div className="sticky bottom-0 z-10 -mx-4 md:mx-0 px-4 md:px-0 py-3 bg-slate-50/95 backdrop-blur flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            <Link href="/pacientes" className="px-5 py-2.5 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-600 hover:bg-slate-100 text-center transition">Cancelar</Link>
            <button
              type="submit"
              disabled={cargando}
              className="px-6 py-2.5 bg-[#FCB62C] hover:bg-[#F2A817] text-[#071B39] rounded-lg font-semibold text-sm shadow-sm transition flex justify-center items-center gap-2 disabled:opacity-50"
            >
              {cargando ? <Loader2 className="animate-spin" size={16} /> : <Save size={16} />}
              {cargando ? 'Guardando…' : 'Crear ficha'}
            </button>
          </div>
        </form>
      </main>
    </div>
  )
}

function InputWithIcon({ label, value, onChange, type = "text", required = false, placeholder = "", icon: Icon, autoFocus = false }: any) {
  return (
    <div className="text-left">
      <label className="block text-xs font-semibold text-slate-500 mb-1">{label}</label>
      <div className="relative">
        <Icon size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
        <input
          required={required}
          type={type}
          autoFocus={autoFocus}
          placeholder={placeholder}
          className="w-full pl-9 pr-3 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-[#0596AF] focus:ring-2 focus:ring-[#0596AF]/15 transition placeholder:text-slate-300"
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    </div>
  )
}
