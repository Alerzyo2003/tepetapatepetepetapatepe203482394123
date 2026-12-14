// Intérprete local de órdenes dictadas ("exodoncia compleja pieza 51 cara oclusal").
// Sin costo: busca piezas, caras y la prestación más parecida del arancel. Solo si queda dudosa se usa la IA.

export type Candidato = { id: string; nombre: string; precio?: number }
export type Interpretacion = {
  prestacion_id: string | null
  prestacion: string | null
  precio?: number | null
  piezas: number[]
  cara: string
  via: 'local' | 'ia' | 'ninguna'
  confianza: number
}

export const normalizar = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ\s]/g, ' ').replace(/\s+/g, ' ').trim()

// Números dichos en palabras → dígitos (para piezas 11–85)
const UNIDADES: Record<string, number> = { uno: 1, un: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9 }
const ESPECIALES: Record<string, number> = { once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18,
  veintiuno: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28 }
const DECENAS: Record<string, number> = { treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80 }

export function numerosEnPalabras(t: string) {
  let s = ` ${t} `
  for (const [d, v] of Object.entries(DECENAS)) {
    for (const [u, n] of Object.entries(UNIDADES)) s = s.replace(new RegExp(` ${d} y ${u} `, 'g'), ` ${v + n} `)
  }
  for (const [w, v] of Object.entries(ESPECIALES)) s = s.replace(new RegExp(` ${w} `, 'g'), ` ${v} `)
  return s.trim()
}

const esPiezaFDI = (n: number) => {
  const c = Math.floor(n / 10), u = n % 10
  return (c >= 1 && c <= 4 && u >= 1 && u <= 8) || (c >= 5 && c <= 8 && u >= 1 && u <= 5)
}

export function extraerPiezas(t: string): number[] {
  const out: number[] = []
  // "3334" dictado junto → 33 34
  t = t.replace(/\b(\d{2})(\d{2})\b/g, (m, a, b) => (esPiezaFDI(Number(a)) && esPiezaFDI(Number(b)) ? `${a} ${b}` : m))
  for (const m of t.matchAll(/\b(\d{2})\b/g)) {
    const n = Number(m[1])
    if (esPiezaFDI(n) && !out.includes(n)) out.push(n)
  }
  return out
}

const CARAS: [RegExp, string][] = [
  [/\boclusa(l|les)\b/, 'O'], [/\bmesia(l|les)\b/, 'M'], [/\bdista(l|les)\b/, 'D'],
  [/\bvestibula(r|res)\b/, 'V'], [/\b(lingual|palatin[oa]|palatal)\b/, 'L'], [/\bincisal\b/, 'O'],
]
export function extraerCara(t: string): string {
  let c = ''
  for (const [re, letra] of CARAS) if (re.test(t) && !c.includes(letra)) c += letra
  const mod = t.match(/\bcara[s]? ([modvl]{1,5})\b/)
  if (mod) for (const l of mod[1].toUpperCase()) if (!c.includes(l)) c += l
  return c
}

// Abreviaciones y sinónimos que se usan al dictar
const SINONIMOS: [RegExp, string][] = [
  [/\bexo\b/g, 'exodoncia'], [/\bextraccion(es)?\b/g, 'exodoncia'], [/\bsacar\b/g, 'exodoncia'],
  [/\bendo\b/g, 'endodoncia'], [/\btratamiento de conducto\b/g, 'endodoncia'],
  [/\btapadura(s)?\b/g, 'restauracion resina'], [/\brx\b|\bradiografia\b/g, 'rx'],
  [/\blimpieza\b/g, 'limpieza destartraje'], [/\bcomplicada\b/g, 'compleja'],
  [/\bclase (uno|1)\b/g, 'clase i'], [/\bclase (dos|2)\b/g, 'clase ii'], [/\bclase (tres|3)\b/g, 'clase iii'],
  [/\buna cara\b/g, 'una cara'], [/\bdos caras\b/g, 'dos caras'], [/\btres caras\b/g, 'tres caras'],
]
// Variantes del arancel que solo se eligen si se dicen (o si el paciente es de convenio)
const VARIANTES = ['convenio', 'fonasa', 'promocion', 'particular', 'laboratorio', 'sesion', 'primera', 'segunda', 'retenido', 'pack', 'semi', 'sin']
const RELLENO = new Set(['agregar', 'agrega', 'agregue', 'anadir', 'anade', 'poner', 'pon', 'ponle', 'haz', 'hace', 'hacer', 'marca', 'marcar', 'registra', 'a', 'la', 'el', 'las', 'los', 'en', 'de', 'del', 'y', 'e',
  'pieza', 'piezas', 'diente', 'dientes', 'cara', 'caras', 'oclusal', 'mesial', 'distal', 'vestibular', 'lingual', 'palatino', 'palatina', 'incisal', 'una', 'un', 'al', 'para',
  'numero', 'plantilla', 'plantillas', 'paquete', 'tambien', 'ademas', 'luego', 'despues', 'era', 'es', 'valor', 'precio', 'mas', 'otra', 'otro', 'quiero', 'necesito', 'por', 'favor', 'que', 'se', 'le', 'lo', 'tiene', 'ahora'])

export function consulta(t: string) {
  let s = t
  for (const [re, r] of SINONIMOS) s = s.replace(re, r)
  return s.split(' ').filter(w => w && !RELLENO.has(w) && !/^\d{2,}$/.test(w))
}

const raiz = (w: string) => w.slice(0, 5)

export function rankear(texto: string, lista: Candidato[], esConvenio = false) {
  const q = consulta(texto)
  if (!q.length) return []
  const qr = q.map(raiz)
  const dichas = new Set(qr)
  return lista.map(c => {
    const nw = normalizar(c.nombre).split(' ').filter(w => w.length > 1 || w === 'i' || /^\d$/.test(w))
    const nr = new Set(nw.map(raiz))
    const hit = qr.filter(r => nr.has(r)).length
    // Cubre lo dicho (recall) y no le sobran muchas palabras (precisión)
    let score = hit / qr.length * 0.6 + (nw.length ? nw.filter(w => dichas.has(raiz(w))).length / nw.length : 0) * 0.4
    // Variantes no dichas restan (convenio suma si el paciente es de convenio)
    for (const v of VARIANTES) {
      if (!nw.some(w => raiz(w) === raiz(v)) || dichas.has(raiz(v))) continue
      if (v === 'convenio') score += esConvenio ? 0.15 : -0.08
      else if (v === 'particular') score += esConvenio ? -0.08 : 0.05 // sin convenio, "Particular" es la opción por defecto
      else score -= 0.08
    }
    return { c, score }
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score)
}

// Decide sin IA cuando el mejor candidato es claro
export function interpretarLocal(textoOriginal: string, lista: Candidato[], esConvenio = false): { interp: Interpretacion; top: Candidato[] } {
  const t = numerosEnPalabras(normalizar(textoOriginal))
  const piezas = extraerPiezas(t)
  const cara = extraerCara(t)
  const r = rankear(t, lista, esConvenio)
  const mejor = r[0], segundo = r[1]
  const margen = segundo ? mejor.score - segundo.score : 1
  // Clara si es buena y se despega del segundo (o, aunque sea regular, se despega harto)
  const clara = !!mejor && ((mejor.score >= 0.7 && margen >= 0.06) || (mejor.score >= 0.55 && margen >= 0.1))
  return {
    interp: {
      prestacion_id: clara ? mejor.c.id : null, prestacion: clara ? mejor.c.nombre : null, precio: clara ? mejor.c.precio ?? null : null,
      piezas, cara, via: clara ? 'local' : 'ninguna', confianza: mejor ? Number(mejor.score.toFixed(2)) : 0,
    },
    top: r.slice(0, 15).map(x => x.c),
  }
}

// ---------- Hallazgos del odontograma (preexistencias y lesiones) ----------
export const PREEXISTENCIAS = ['Corona', 'Corona provisoria', 'Endodoncia', 'Restauración', 'Implante', 'Perno muñon', 'Prótesis removible', 'Amalgama', 'Sellante', 'Ausente']
export const LESIONES = ['Caries', 'Infección Pulpar', 'Fractura', 'Movilidad', 'Residuo Radicular', 'Erosión', 'Atrición', 'Abfracción']
// Palabras que solo pueden ser hallazgo (no prestación)
const SOLO_HALLAZGO: [RegExp, string][] = [
  [/\bcaries\b/, 'Caries'], [/\binfeccion pulpar\b/, 'Infección Pulpar'], [/\bfractura(da)?\b/, 'Fractura'], [/\bmovilidad\b/, 'Movilidad'],
  [/\b(residuo radicular|resto radicular)\b/, 'Residuo Radicular'], [/\berosion\b/, 'Erosión'], [/\batricion\b/, 'Atrición'], [/\babfraccion\b/, 'Abfracción'],
  [/\b(ausente|ausencia|falta la|perdida)\b/, 'Ausente'], [/\bsano\b/, 'Sano'],
]
const PALABRA_HALLAZGO = /\b(preexistencia|preexistencias|lesion|lesiones|hallazgo|hallazgos)\b/

function hallazgoDe(t: string): string | null {
  for (const [re, h] of SOLO_HALLAZGO) if (re.test(t)) return h
  if (PALABRA_HALLAZGO.test(t)) {
    // Preexistencia dicha explícitamente: corona, endodoncia, etc.
    const q = consulta(t).filter(w => !PALABRA_HALLAZGO.test(w))
    for (const h of PREEXISTENCIAS) if (q.some(w => raiz(w) === raiz(normalizar(h).split(' ')[0]))) return h
  }
  return null
}

// Una frase puede traer varias órdenes: "endodoncia premolar en 23 24 y haz una preexistencia de caries en 33 34"
export function separarOrdenes(t: string): string[] {
  return t
    .split(/\s(?:y\s+)?(?:tambien\s+)?(?=(?:agrega|agregar|agregue|anade|anadir|haz|pon|ponle|marca|marcar|registra)\b)/)
    .flatMap(x => x.split(/\sy\s+(?:a\s+)?(?:la|el|una|un|las|los)?\s*(?=(?:preexistencia|preexistencias|lesion|lesiones|hallazgo)\b)/))
    .flatMap(partirPorY)
    .map(x => x.replace(/^(y|tambien|ademas|luego)\s+/, '').trim())
    .filter(x => consulta(x).length > 0 || extraerPiezas(x).length > 0)
}

// "exodoncia compleja 51 y resina compleja 16": se parte en la "y" si ambos lados traen prestación y pieza
function partirPorY(seg: string): string[] {
  const partes = seg.split(/\s+y\s+/)
  // Una preexistencia/lesión con varias piezas ("en la 33, en la 34 y en la 35 de caries") no se parte
  if (partes.length < 2 || /\b(preexistencia|preexistencias|lesion|lesiones|hallazgo|hallazgos)\b/.test(seg)) return [seg]
  const out: string[] = []
  let actual = partes[0]
  for (const p of partes.slice(1)) {
    const tieneAmbos = (x: string) => extraerPiezas(x).length > 0 && consulta(x).length > 0
    if (tieneAmbos(actual) && tieneAmbos(p)) { out.push(actual); actual = p }
    else actual = `${actual} y ${p}`
  }
  out.push(actual)
  return out
}

export type Accion =
  | { tipo: 'prestacion'; prestacion_id: string; prestacion: string; precio?: number | null; piezas: number[]; cara: string; via: 'local' | 'ia' }
  | { tipo: 'plantilla'; plantilla_id: string; plantilla: string; piezas: number[]; via: 'local' | 'ia' }
  | { tipo: 'hallazgo'; hallazgo: string; piezas: number[] }

const PALABRA_PLANTILLA = /\b(plantilla|plantillas|pack|paquete)\b/

export function interpretarOrden(textoOriginal: string, lista: Candidato[], esConvenio = false, plantillas: Candidato[] = []) {
  const t = numerosEnPalabras(normalizar(textoOriginal))
  const acciones: Accion[] = []
  const dudosas: { segmento: string; piezas: number[]; cara: string; top: Candidato[]; de: 'prestacion' | 'plantilla' }[] = []
  for (const seg of separarOrdenes(t)) {
    const piezas = extraerPiezas(seg)
    // Plantilla / pack: "agrega la plantilla endodoncia molar en la 36"
    if (plantillas.length && PALABRA_PLANTILLA.test(seg)) {
      const r = interpretarLocal(seg, plantillas, esConvenio)
      if (r.interp.prestacion_id) acciones.push({ tipo: 'plantilla', plantilla_id: r.interp.prestacion_id, plantilla: r.interp.prestacion!, piezas, via: 'local' })
      else dudosas.push({ segmento: seg, piezas, cara: '', top: r.top, de: 'plantilla' })
      continue
    }
    const h = hallazgoDe(seg)
    if (h) { acciones.push({ tipo: 'hallazgo', hallazgo: h, piezas }); continue }
    const { interp, top } = interpretarLocal(seg, lista, esConvenio)
    if (interp.prestacion_id) acciones.push({ tipo: 'prestacion', prestacion_id: interp.prestacion_id, prestacion: interp.prestacion!, precio: interp.precio, piezas: interp.piezas, cara: interp.cara, via: 'local' })
    else dudosas.push({ segmento: seg, piezas: interp.piezas, cara: interp.cara, top, de: 'prestacion' })
  }
  return { acciones, dudosas }
}
