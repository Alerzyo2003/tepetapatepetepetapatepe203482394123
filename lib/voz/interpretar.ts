// Intérprete local de órdenes dictadas ("exodoncia compleja pieza 51 cara oclusal").
// Sin costo: busca piezas, caras y la prestación más parecida del arancel. Solo si queda dudosa se usa la IA.

export type Candidato = { id: string; nombre: string; precio?: number; usos?: number }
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
  [/\bexo\b/g, 'exodoncia'], [/\bextraccion(es)?\b/g, 'exodoncia'], [/\b(sacar|saca|saque|sacale|extraer)\b/g, 'exodoncia'],
  [/\bretro\b(?! alveolar)/g, 'rx retroalveolar'], 
  [/\bendo\b/g, 'endodoncia'], [/\btratamiento de conducto\b/g, 'endodoncia'],
  [/\btapadura(s)?\b/g, 'resina'], [/\brx\b|\bradiografia\b/g, 'rx'],
  [/\blimpieza\b(?! coronaria)/g, 'limpieza destartraje'], [/\bcomplicada\b/g, 'compleja'],
  [/\bclase (uno|1)\b/g, 'clase i'], [/\bclase (dos|2)\b/g, 'clase ii'], [/\bclase (tres|3)\b/g, 'clase iii'],
]
// Palabras del nombre que no hace falta decir
const OPCIONALES = new Set(['rx', 'tratamiento', 'accion', 'clinica', 'clinico', 'unitaria', 'unitario', 'total', 'superior', 'inferior'])
// Variantes del arancel que solo se eligen si se dicen (o si el paciente es de convenio)
const VARIANTES = ['convenio', 'fonasa', 'promocion', 'particular', 'laboratorio', 'sesion', 'primera', 'segunda', 'retenido', 'pack', 'semi', 'sin', 'insumo', 'intermediario']
const RELLENO = new Set(['agregar', 'agrega', 'agregue', 'anadir', 'anade', 'poner', 'pon', 'ponle', 'haz', 'hace', 'hacer', 'marca', 'marcar', 'registra', 'a', 'la', 'el', 'las', 'los', 'en', 'de', 'del', 'y', 'e',
  'pieza', 'piezas', 'diente', 'dientes', 'cara', 'caras', 'oclusal', 'mesial', 'distal', 'vestibular', 'lingual', 'palatino', 'palatina', 'incisal', 'una', 'un', 'al', 'para',
  'numero', 'plantilla', 'plantillas', 'paquete', 'tambien', 'ademas', 'luego', 'despues', 'era', 'es', 'valor', 'precio', 'mas', 'otra', 'otro', 'quiero', 'necesito', 'por', 'favor', 'que', 'se', 'le', 'lo', 'tiene', 'ahora', 'esta', 'estan', 'hay'])

// Unifica escrituras distintas del arancel y de lo dictado ("Brakets", "3er", "e-max"...)
const CANON: [RegExp, string][] = [
  [/\bbrakets?\b/g, 'brackets'], [/\bbracket\b/g, 'brackets'], [/\bciruguia\b/g, 'cirugia'], [/\bimplente\b/g, 'implante'],
  [/\be max\b/g, 'emax'], [/\bterce(r|ro|ra)\b/g, '3er'], [/\bauto ligado\b/g, 'autoligado'], [/\bbite ?wing\b/g, 'bitewing'],
  [/\bsemi ?(incluid|impactad)[oa]s?\b/g, 'semi incluido'], [/\bimpactad[oa]s?\b/g, 'incluido'], [/\bincluid[oa]s?\b/g, 'incluido'], [/\bunirradicular(es)?\b|\buniradicular(es)?\b/g, 'unirradicular'],
  [/\bmultirradicular(es)?\b|\bmultiradicular(es)?\b/g, 'multirradicular'], [/\brestauracion(es)?\b/g, 'resina'],
  [/\bbotox\b/g, 'toxina botulinica'], [/\bblanqueamiento1era\b/g, 'blanqueamiento 1era'], [/\bexamen(es)?\b/g, 'examen'],
  [/\bprotesis\b/g, 'protesis'], [/\bsellantes\b/g, 'sellante'], [/\bcarilla\b/g, 'carillas'], [/\bcoronas\b/g, 'corona'], [/\bfour\b/g, '4'], [/\b(una|1) cara\b/g, 'unacara'], [/\b(dos|2) caras?\b/g, 'doscaras'], [/\b(tres|3) caras?\b/g, 'trescaras'], [/\bradiografia(s)?\b/g, 'rx'], [/\bsup\b/g, 'superior'], [/\binf\b/g, 'inferior'], [/\bsix\b/g, '6'], [/\bmartes y ?jueves\b|\bmartes yjueves\b/g, ''], [/\b(1era|1ra|primer)\b/g, 'primera'], [/\b(2da|segundo)\b/g, 'segunda'],
]
export const canon = (t: string) => { let s = ` ${t} `; for (const [re, r] of CANON) s = s.replace(re, r); return s.replace(/\s+/g, ' ').trim() }

export function consulta(t: string) {
  let s = canon(t)
  for (const [re, r] of SINONIMOS) s = s.replace(re, r)
  return s.split(' ').filter(w => w && (w.length > 1 || w === 'i' || /^\d$/.test(w)) && !RELLENO.has(w) && !/^\d{2,}$/.test(w))
}

// Palabras del nombre de una prestación (cacheadas)
const cacheNombres = new Map<string, string[]>()
function palabrasNombre(n: string) {
  let w = cacheNombres.get(n)
  if (!w) {
    // Aclaraciones de precio que no describen la prestación: "(no incluye insumos)", "sin costo de laboratorio"
    const limpio = n.replace(/\(\s*no incluye[^)]*\)?/gi, ' ').replace(/\bsin costo de laboratorio\b/gi, ' ').replace(/\bse debe agregar[^)]*\)?/gi, ' ').replace(/\(\s*(incluye|previa)[^)]*\)?/gi, ' ')
    w = [...new Set(canon(normalizar(limpio)).split(' ').filter(x => (x.length > 1 || x === 'i' || /^\d$/.test(x)) && !RELLENO.has(x) && !/^\d{2,}$/.test(x)))]
    cacheNombres.set(n, w)
  }
  return w
}

const raiz = (w: string) => w.slice(0, 5)
// Dos palabras "son la misma" si comparten casi todo el comienzo (molar/molares, caras/cara) pero no si una es otra palabra (corona/coronectomía)
function parecidas(a: string, b: string) {
  if (a === b) return true
  if (Math.abs(a.length - b.length) > 3) return false
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  return i >= Math.max(4, Math.min(a.length, b.length) - 1)
}

// Tipo de diente según la pieza: ayuda a elegir molar/premolar/anterior, temporal, 3er molar
function tipoPiezas(piezas: number[]): { bien: string[]; mal: string[] } | null {
  const tipos = new Set(piezas.map(n => {
    const c = Math.floor(n / 10), u = n % 10
    if (c >= 5) return u <= 3 ? 'temp-ant' : 'temp-post'
    return u <= 3 ? 'ant' : u <= 5 ? 'pm' : u <= 7 ? 'm' : '3m'
  }))
  if (tipos.size !== 1) return null
  const PERM_MAL = ['temporal', 'temporales']
  const PERM = ['permanente']
  switch ([...tipos][0]) {
    case 'ant': return { bien: ['anterior', 'unirradicular', ...PERM], mal: ['molar', 'premolar', 'posterior', 'multirradicular', 'birradicular', '3er', ...PERM_MAL] }
    case 'pm': return { bien: ['premolar', 'birradicular', ...PERM], mal: ['anterior', 'unirradicular', 'molar', 'multirradicular', '3er', ...PERM_MAL] }
    case 'm': return { bien: ['molar', 'multirradicular', 'posterior', ...PERM], mal: ['anterior', 'premolar', 'unirradicular', 'birradicular', '3er', ...PERM_MAL] }
    case '3m': return { bien: ['3er', ...PERM], mal: ['anterior', 'premolar', 'unirradicular', 'birradicular', ...PERM_MAL] }
    case 'temp-ant': return { bien: ['temporal', 'anterior'], mal: ['posterior', 'premolar', 'molar', '3er'] }
    default: return { bien: ['temporal', 'posterior'], mal: ['anterior', 'premolar', '3er'] }
  }
}

export function rankear(texto: string, listaOriginal: Candidato[], esConvenio = false, piezas: number[] = []) {
  // Nombres repetidos en el arancel: se queda el más usado
  // (mismas palabras aunque cambie el orden o la ortografía: "Ciruguia Implante Titanio Unitario" = "Cirugia Implante Unitario de Titanio")
  const unicos = new Map<string, Candidato>()
  for (const c of listaOriginal) {
    const k = [...new Set(palabrasNombre(c.nombre))].sort().join(' '), y = unicos.get(k)
    if (!y || (c.usos ?? 0) > (y.usos ?? 0)) unicos.set(k, c)
  }
  const lista = [...unicos.values()]
  const tipo = tipoPiezas(piezas)
  const q = consulta(texto)
  if (!q.length) return []
  const dicha = (w: string) => q.some(x => parecidas(x, w))
  const maxUsos = Math.max(1, ...lista.map(c => c.usos ?? 0))
  return lista.map(c => {
    const nw = palabrasNombre(c.nombre)
    const hit = q.filter(x => nw.some(w => parecidas(x, w))).length
    // Palabras opcionales dichas ("rx", "tratamiento") no castigan si el nombre no las trae
    const denom = q.filter(x => !OPCIONALES.has(x) || nw.some(w => parecidas(x, w))).length || 1
    const esVariante = (w: string) => VARIANTES.some(v => parecidas(v, w))
    // Precisión sobre las palabras "de fondo" (las variantes como convenio/fonasa se juzgan aparte)
    const fondo = nw.filter(w => !esVariante(w) && !OPCIONALES.has(w))
    const prec = fondo.length ? fondo.filter(dicha).length / fondo.length : 1
    // Cubre lo dicho (recall) y no le sobran muchas palabras (precisión)
    let score = hit / denom * 0.6 + prec * 0.4
    // Variantes no dichas restan (convenio suma si el paciente es de convenio)
    for (const v of VARIANTES) {
      const enNombre = nw.some(w => parecidas(v, w))
      if (!enNombre && dicha(v) && v !== 'particular') { score -= 0.08; continue } // dijo "semi"/"fonasa" y esta no lo es
      if (!enNombre || dicha(v)) continue
      if (v === 'convenio') score += esConvenio ? 0.15 : -0.15
      else if (v === 'particular') score += esConvenio ? -0.08 : 0.05 // sin convenio, "Particular" es la opción por defecto
      else if (v === 'insumo' || v === 'intermediario') score -= 0.3 // insumos y piezas sueltas solo si se dicen
      else score -= 0.08
    }
    // La pieza dice si es molar/premolar/anterior/temporal
    if (tipo && hit) {
      const bien = nw.some(w => tipo.bien.some(b => parecidas(b, w))), mal = nw.some(w => tipo.mal.some(b => parecidas(b, w)))
      if (mal && !bien) score -= 0.1
      else if (bien && !mal) score += tipo.bien.includes('temporal') ? 0.25 : 0.15
      else if (mal && bien && !nw.some(w => parecidas('permanente', w))) score -= 0.05
    }
    // Desempate por lo que más se usa en la clínica
    if (hit) score += 0.07 * Math.log10(1 + (c.usos ?? 0)) / Math.log10(1 + maxUsos)
    return { c, score, cubre: hit / denom }
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score)
}

// Decide sin IA cuando el mejor candidato es claro
export function interpretarLocal(textoOriginal: string, lista: Candidato[], esConvenio = false): { interp: Interpretacion; top: Candidato[] } {
  const t = numerosEnPalabras(normalizar(textoOriginal))
  const piezas = extraerPiezas(t)
  const cara = extraerCara(t)
  const r = rankear(t, lista, esConvenio, piezas)
  let mejor = r[0]
  const segundo = r[1]
  const margen = segundo ? mejor.score - segundo.score : 1
  // Clara si es buena y se despega del segundo (o, aunque sea regular, se despega harto)
  let clara = !!mejor && mejor.cubre >= 0.66 && ((mejor.score >= 0.7 && margen >= 0.06) || (mejor.score >= 0.55 && margen >= 0.1))
  // Empate entre parecidas: si una es la que la clínica usa casi siempre, se elige esa
  if (!clara && mejor && mejor.score >= 0.6 && consulta(t).length >= 2) {
    const empatadas = r.filter(x => x.score >= mejor.score - 0.06).sort((a, b) => (b.c.usos ?? 0) - (a.c.usos ?? 0))
    const [u1, u2] = empatadas.map(x => x.c.usos ?? 0)
    if (u1 >= 20 && u1 >= 4 * (u2 ?? 0) && empatadas[0].cubre >= 0.66) { mejor = empatadas[0]; clara = true }
  }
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
const PALABRAS_DE_HALLAZGO = /^(caries|infeccion|pulpar|fractura|fracturada|fracturado|movilidad|residuo|resto|radicular|erosion|atricion|abfraccion|ausente|ausencia|falta|perdida|sano|sana)$/
const PALABRA_HALLAZGO = /\b(preexistencia|preexistencias|lesion|lesiones|hallazgo|hallazgos)\b/

function hallazgoDe(t: string): string | null {
  for (const [re, h] of SOLO_HALLAZGO) if (re.test(t)) return h
  if (PALABRA_HALLAZGO.test(t)) {
    // Preexistencia dicha explícitamente: corona, endodoncia, etc.
    const q = consulta(t).filter(w => !PALABRA_HALLAZGO.test(w))
    for (const h of PREEXISTENCIAS) if (q.some(w => parecidas(w, canon(normalizar(h)).split(' ')[0]))) return h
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
    if (h) {
      // "caries en la 36" es hallazgo; "atención básica pie sano" o "tratamiento de fractura dentaria" son prestaciones
      const resto = consulta(seg).filter(w => !PALABRA_HALLAZGO.test(w) && !PALABRAS_DE_HALLAZGO.test(w))
      const comoPrestacion = !PALABRA_HALLAZGO.test(seg) && resto.length ? interpretarLocal(seg, lista, esConvenio).interp : null
      if (comoPrestacion?.prestacion_id) {
        acciones.push({ tipo: 'prestacion', prestacion_id: comoPrestacion.prestacion_id, prestacion: comoPrestacion.prestacion!, precio: comoPrestacion.precio, piezas: comoPrestacion.piezas, cara: comoPrestacion.cara, via: 'local' })
      } else acciones.push({ tipo: 'hallazgo', hallazgo: h, piezas })
      continue
    }
    const { interp, top } = interpretarLocal(seg, lista, esConvenio)
    if (interp.prestacion_id) acciones.push({ tipo: 'prestacion', prestacion_id: interp.prestacion_id, prestacion: interp.prestacion!, precio: interp.precio, piezas: interp.piezas, cara: interp.cara, via: 'local' })
    else dudosas.push({ segmento: seg, piezas: interp.piezas, cara: interp.cara, top, de: 'prestacion' })
  }
  return { acciones, dudosas }
}
