'use client'
// Dibujo de piezas dentales (corona y raíces) para los odontogramas de la ficha y del plan de tratamiento.
import { useId } from 'react'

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

const etiquetaCorta = (nombre: string, icono: string | null = null): string => {
  const n = ((icono || '') + ' ' + nombre).toLowerCase()
  if (n.includes('ortodon') || n.includes('bracket')) return 'OR'
  if (n.includes('fija') || n.includes('puente')) return 'PF'
  if (n.includes('carilla')) return 'CA'
  if (n.includes('cirug')) return 'CX'
  if (/\botro\b/.test(n)) return 'OT'
  if (n.includes('protesis') || n.includes('prótesis') || n.includes('removible')) return 'PR'
  if (n.includes('residuo radicular') || n === 'rr') return 'RR'
  if (n.includes('limpieza') || n.includes('pulido') || n.includes('destartraje') || n.includes('profilaxis')) return 'LP'
  if (n.includes('rayos') || n.includes('radiograf') || n.includes('scanner') || n.includes('panoram')) return 'RX'
  if (n.includes('blanque')) return 'BL'
    const palabras = nombre.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ ]/g, ' ').trim().split(/\s+/).filter(Boolean)
  if (palabras.length >= 2) return (palabras[0][0] + palabras[1][0]).toUpperCase()
  return (palabras[0] || '?').slice(0, 2).toUpperCase()
}

// Qué se dibuja para cada hallazgo o tratamiento
type Marca = { tipo: 'endo' | 'restauracion' | 'corona' | 'provisoria' | 'implante' | 'perno' | 'sellante' | 'fractura' | 'infeccion' | 'erosion' | 'atricion' | 'movilidad' | 'etiqueta'; color: string; texto?: string; malEstado?: boolean }

export const marcaDe = (nombre: string, icono: string | null, color: string): Marca | null => {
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
  if (n.includes('movilidad')) return { tipo: 'movilidad', color }
  if (n.includes('caries') || n.includes('restaura') || n.includes('amalgama') || n.includes('resina') || n.includes('ionomero') || n.includes('obturac') || n.includes('incrust')) return { tipo: 'restauracion', color, malEstado }
  return { tipo: 'etiqueta', color, texto: etiquetaCorta(nombre, icono) }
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


export type ElementoPieza = { nombre: string; icono?: string | null; color: string }

// Pieza dibujada con sus marcas. invert: pieza inferior (raíz hacia abajo).
export function DienteDibujo({ id, invert = false, elementos = [], ausente = false, colorAusente = '#0f172a', className = '', anidado = false, sobreOscuro = false, sinEtiquetas = false }: { id: number; invert?: boolean; elementos?: ElementoPieza[]; ausente?: boolean; colorAusente?: string; className?: string; anidado?: boolean; sobreOscuro?: boolean; sinEtiquetas?: boolean }) {
  const forma = FORMA[tipoDePieza(Number(id))]
  const marcas = ausente ? [] : elementos.map(el => marcaDe(el.nombre, el.icono || null, el.color)).filter(Boolean) as Marca[]
  const dibujos = marcas.filter(m => m.tipo !== 'etiqueta')
  const etiquetas = sinEtiquetas ? [] : marcas.filter(m => m.tipo === 'etiqueta').slice(0, 2)
  const voltear = invert ? 'translate(0 120) scale(1 -1)' : undefined
  const yCorona = invert ? 26 : 94
  return (
    <svg viewBox="0 0 60 120" overflow="visible" {...(anidado ? { x: -10, y: -10, width: 120, height: 140 } : { className: `w-full h-full overflow-visible ${className}` })}>
      <g transform={voltear}>
        <path d={forma.contorno} fill={sobreOscuro ? 'none' : ausente ? '#F1F5F9' : '#FFFFFF'} stroke={sobreOscuro ? 'rgba(255,255,255,0.75)' : ausente ? '#CBD5E1' : '#94A3B8'} strokeWidth={1.3} strokeLinejoin="round" className="transition-colors group-hover:stroke-[#0596AF]" />
        {!ausente && forma.detalles.map((d, i) => <path key={i} d={d} fill="none" stroke={sobreOscuro ? 'rgba(255,255,255,0.4)' : '#CBD5E1'} strokeWidth={1} strokeLinecap="round" />)}
        {dibujos.map((m, i) => <DibujoMarca key={i} marca={m} forma={forma} idx={i} />)}
      </g>
      {ausente && (
        <g stroke={colorAusente} strokeWidth={3.5} strokeLinecap="round" opacity={0.85}>
          <line x1={10} y1={12} x2={50} y2={108} />
          <line x1={50} y1={12} x2={10} y2={108} />
        </g>
      )}
      {etiquetas.map((m, i) => (
        <g key={i} transform={`translate(30 ${yCorona + (i - (etiquetas.length - 1) / 2) * 16})`}>
          <rect x={-11} y={-7} width={22} height={14} rx={3} fill={m.color} />
          <text x={0} y={3.6} textAnchor="middle" fontSize={9.5} fontWeight={800} fill={sobreOscuro ? '#071B39' : '#FFFFFF'} style={{ fontFamily: 'inherit' }}>{m.texto}</text>
        </g>
      ))}
    </svg>
  )
}

// Los logos de una pieza en chico, para el modelo 3D: el mismo dibujo del odontograma y las siglas aparte, para que se lean.
export function LogosPieza({ id, elementos }: { id: number; elementos: ElementoPieza[] }) {
  const falta = elementos.find(e => /extrac|exodoncia|ausente/.test(`${e.icono || ''} ${e.nombre}`.toLowerCase()))
  const siglas = falta ? [] : elementos.map(e => marcaDe(e.nombre, e.icono || null, e.color)).filter((m): m is Marca => m?.tipo === 'etiqueta').filter((m, i, l) => l.findIndex(x => x.texto === m.texto && x.color === m.color) === i)
  const dibujo = !!falta || elementos.some(e => { const m = marcaDe(e.nombre, e.icono || null, e.color); return m && m.tipo !== 'etiqueta' })
  return <span className="flex items-center justify-center gap-1">
    {dibujo && <span className="block h-9 w-[18px] sm:h-11 sm:w-[22px]"><DienteDibujo id={id} invert={[3, 4, 7, 8].includes(Math.floor(id / 10))} elementos={elementos} ausente={!!falta} colorAusente={falta && /^ausente$/i.test(falta.nombre) ? '#0f172a' : falta?.color} sinEtiquetas /></span>}
    {siglas.length > 0 && <span className="flex flex-col gap-0.5">{siglas.slice(0, 2).map(m => <span key={`${m.texto}${m.color}`} className="rounded px-1 text-[11px] font-extrabold leading-4 text-white" style={{ background: m.color }}>{m.texto}</span>)}{siglas.length > 2 && <span className="text-[11px] font-bold leading-3 text-slate-600">+{siglas.length - 2}</span>}</span>}
  </span>
}

// Logo de una sola prestación o hallazgo para listas chicas. Las siglas van en grande, porque sobre el diente no se leen.
export function LogoLista({ nombre, icono, color }: ElementoPieza) {
  const m = marcaDe(nombre, icono || null, color)
  return <span className="grid h-9 w-7 shrink-0 place-items-center" aria-hidden="true">{m?.tipo === 'etiqueta' ? <span className="rounded px-1 text-[11px] font-extrabold leading-4 text-white" style={{ background: color }}>{m.texto}</span>
    : <svg viewBox="12 -12 76 144" className="h-9 w-5"><LogoTratamiento hallazgo={nombre} iconoKey={icono || ''} colorOverride={color} /></svg>}</span>
}

// Ícono de sextante o arcada: el arco completo en gris y la parte elegida destacada
export function IconoZona({ zona }: { zona: string }) {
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

// Ícono de un tratamiento o hallazgo para menús y listas: la misma marca que se dibuja en el diente,
// sobre una pieza de una sola raíz. Va dentro de un <svg viewBox="-10 -10 120 140">.
const ES_LESION = /caries|infecci|fractu|movilidad|residuo radicular|erosi|atrici|abfrac|mal estado/
export function LogoTratamiento({ hallazgo, iconoKey, colorOverride, isRealizado, isPendiente }: { hallazgo?: string; iconoKey?: string; colorOverride?: string; isRealizado?: boolean; isPendiente?: boolean }) {
  const nombre = String(hallazgo || '')
  const ico = String(iconoKey || '').toLowerCase()
  const texto = (ico + ' ' + nombre).toLowerCase()
  const color = colorOverride || (isRealizado ? '#059669' : isPendiente ? '#dc2626' : ES_LESION.test(nombre.toLowerCase()) ? '#0f172a' : '#2563eb')
  const sobreOscuro = /^#f{3}(f{3})?$/i.test(color)
  if (/\bsano\b/.test(texto)) {
    return <path d="M 25 60 L 45 80 L 80 35" stroke={color} strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" fill="none" />
  }
  const ausente = /extrac|exodoncia|ausente/.test(texto)
  return (
    <DienteDibujo id={15} anidado sobreOscuro={sobreOscuro} ausente={ausente} colorAusente={color}
      elementos={ausente ? [] : [{ nombre: nombre || ico, icono: ico || null, color }]} />
  )
}
