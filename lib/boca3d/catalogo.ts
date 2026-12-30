// Qué procedimiento en 3D explica cada prestación del arancel, y cómo se agrupan en la lista
import type { BocaPaciente } from './estado'
import { PROCEDIMIENTOS, type Procedimiento } from './procedimientos'

export const ORTODONCIA = 'ortodoncia' // la simulación con brackets tiene su propio panel
export const GRUPOS: { nombre: string; ids: string[] }[] = [
  { nombre: 'Prevención y diagnóstico', ids: ['higiene', 'limpieza', 'fluor', 'sellante', 'radiografia'] },
  { nombre: 'Tapaduras y estética', ids: ['tapadura', 'cambio', 'cuello', 'incrustacion', 'carilla', 'sonrisa', 'diastema', 'blanqueamiento', 'blancointerno', 'ajuste'] },
  { nombre: 'Nervio y raíz', ids: ['urgencia', 'recubrimiento', 'endodoncia', 'retratamiento', 'apical'] },
  { nombre: 'Coronas y puentes', ids: ['corona', 'perno', 'recementar', 'puente', 'maryland'] },
  { nombre: 'Prótesis removibles', ids: ['removible', 'valplast', 'metalica', 'total', 'cucharita', 'rebasado'] },
  { nombre: 'Implantes', ids: ['implante', 'puenteimplantes', 'sobreimplantes', 'hibrida', 'injertohueso', 'seno', 'periimplante'] },
  { nombre: 'Encías', ids: ['raspado', 'gingivectomia', 'injertoencia', 'frenillo', 'absceso'] },
  { nombre: 'Extracciones y golpes', ids: ['extraccion', 'exocompleja', 'juicio', 'alveolitis', 'ferula'] },
  { nombre: 'Ortodoncia y placas', ids: [ORTODONCIA, 'alineadores', 'microtornillo', 'disyuntor', 'mantenedor', 'contencionfija', 'contencionplaca', 'bruxismo'] },
]
export const simple = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

// Lo que no es un tratamiento que se explique en los dientes: productos, consultas, cara, podología, enfermería
const NADA = /cepillo (?!interd)|^cepillo|pasta |enjuague|hilo dental|flosser|guantes|elmex|vitis|sensodyne|corega|colutorio de|periograd|clorhexidina|^cera |crema anest|limpiador lingual|kit quir|jeringa|toxina|dysport|meditoxin|hialuron|peeling|mesolipo|vitamina|surco nasog|podolog|unas|pie sano|heloma|ortonixia|\bptf\b|durezas|fenoiz|acido nitrico|hongos|esmaltado|^curacion$|curaciones simples|inyectable|anticoncep|medicacion$|paquete de medic|sedacion|adaptacion|caja (guarda|palatina)|recargo|interconsulta|informe|colegios|^consulta|^control(es)?\b(?!.*(ortodon|autolig))|evaluacion|examen(?!.*(ortod|modelos))|microbiol|enzim|baby dedal|monotip|protector bucal/
const REGLAS: [RegExp, string][] = [
  [/reimplante|avulsion$/, 'ferula'], [/limpieza coronaria/, 'limpieza'], [/pericoronar/, 'juicio'], [/ferulizaciones de/, 'ferula'], [/microtorn/, 'microtornillo'], [/comunicacion bucosin/, 'cierre'], [/3er molar simple/, 'extraccion'], [/fractura orbit|ots de fract/, 'nada'], [/barra dolder 2/, 'sobreimplantes'], [/quimico del saco/, 'raspado'], [/control de higiene/, 'higiene'], [/modelos? (de resina|digital)|estudio de modelos/, 'nada'], [/absceso cutaneo|osteomiel|dolor facial/, 'nada'],
  // Primero lo más específico
  [/fijo? sin|cirugia apical|apicect/, 'apical'], [/retratam/, 'retratamiento'], [/blanqueam.*(desvital|intracam)|desvitaliz/, 'blancointerno'], [/cubeta.*blanqueam|blanqueam/, 'blanqueamiento'],
  [/recubrimiento.*pulp|biodentine|recubrimiento indirecto/, 'recubrimiento'], [/trepana|medicacion intracon|urgencias? del dolor|sesion de exploracion|material provisional/, 'urgencia'], [/desobturacion parcial/, 'perno'], [/endodon|pulpect|pulpot|tope apical|falsas vias|conducto/, 'endodoncia'],
  [/all on|hibrida|implantosoportada por|total implantosop|admodum|multi ?unit/, 'hibrida'], [/puente sobre impl|2 implantes|3 implantes|reh\. multi/, 'puenteimplantes'], [/atache|o ?ring|casoleta|cazoleta|barra (dolder|para protesis|provisoria sobre)|clip barra|pilar bola|locator|anclaje para protesis|gomas recambio/, 'sobreimplantes'], [/periimplantari|peri?iplantaria|mantencion de implantes|desmontaje de protesis/, 'periimplante'],
  [/seno maxilar|transalveolar/, 'seno'], [/tejido conectivo|gingival libre|mucogingival|tunelizacion para|reposicionado|zona donante|preservacion de papila/, 'injertoencia'], [/injerto|membrana|regeneracion tisular|rebordes? con|regularizacion de reborde|plastia de rebord/, 'injertohueso'],
  [/pilar de metal prov|pilares prov|implant|implente|ucla|c\.o\.c|chimenea|tornillos protes|analogo|transfer|guia (quir|radiog)|cad cam de/, 'implante'],
  [/maryland|meryland/, 'maryland'], [/recementa/, 'recementar'], [/perno|mu[nñ]on|espiga|build up|bio-?base|endocrown|corona atipica/, 'perno'], [/puente|intermediari|p\.f\.p|\bpfp\b|protesis fija plural/, 'puente'], [/inlay|onlay|incrusta|inscruta|sustitucion/, 'incrustacion'],
  [/valplast/, 'valplast'], [/cucharita|3 dientes unidos/, 'cucharita'], [/rebasado|reparacion de protesis|ajuste de protesis|acondicionador de tej|acrilizado/, 'rebasado'], [/base metalica|unilateral metalica|protesis.*metalic|esqueleto/, 'metalica'], [/protesis.*(total(?! o)|totales)|juego de protesis/, 'total'], [/protesis|cubeta indiv|enfilado|prueba en cera/, 'removible'],
  [/carillas? directas?$|convenio \d+ carillas|mock-?up|encerado|set-?up de sonr/, 'sonrisa'], [/carilla/, 'carilla'], [/diastema/, 'diastema'], [/provisori|corona|casquete|glaseado|ceramica|colado|porcelana|carga metal/, 'corona'],
  [/tercer molar|3er molar|terceros|pericoronar|coronectom|supernumerario|retenido|fenestracion|(exodoncia|muela).*(incluid|impactad)/, 'juicio'], [/exodoncia.*(comple|complic)|odontoseccion|radectomia|regularizacion/, 'exocompleja'], [/exodon|extracci/, 'extraccion'], [/alveolitis|alveolorragia/, 'alveolitis'], [/absceso|osteomiel/, 'absceso'], [/ferula|reimplante|avulsi|luxacion|traumat|extrusion|intrusion|fractura dentaria/, 'ferula'],
  [/frenectom|frenillo/, 'frenillo'], [/gingivect|ancho biolog|osea resectiva|gingivoperio/, 'gingivectomia'], [/subging|pulido radicular|periodontitis|curetaje|colgajo|saco periodontal|furca|mantencion periodontal|infeccion periodontal|periodontograma|terapia de mantencion/, 'raspado'],
  [/disyuntor|hyrax|quad|bi ?helix|schwar?tz|schwarz|mcnamara|mordida invertida/, 'disyuntor'], [/mantenedor|nance/, 'mantenedor'], [/contencion (fija|rigida|lingual|higien)|reparacion contencion|alambre trenzado/, 'contencionfija'], [/contencion|hawley/, 'contencionplaca'], [/clear aligner|invisal/, 'alineadores'], [/alivio oclusal|relajacion|plano (acrilico|estampado|depro)|desprogramador|placa de altura|placa altura|deprogramador|bruxismo/, 'bruxismo'],
  [/bracket|braket|ortodon|autolig|arco recto|aparatos fijos|reposicion de arcos|bandas? (con|sin)|pistas planas|cementacion de aditam|propulsor|higienizacion por arcada/, ORTODONCIA],
  [/interprox|cepillo interd|instruccion|motivacion|tecnicas? de higiene|adiestram|control de higiene|tecnicas de higiene/, 'higiene'], [/sellante/, 'sellante'], [/fluor|fuor|resina infiltrante|inactivacion de caries/, 'fluor'], [/cervical|sensibilidad|hipersens/, 'cuello'], [/contacto prematuro|desgaste selectivo|guia canina/, 'ajuste'], [/retiro de amalgama|reobtur|reparacion de restaur/, 'cambio'],
  [/destartraje|limpieza|profilaxis|tartrec|factores etiologicos/, 'limpieza'], [/resina|restaura|obturac|vidrio ion|pieza temporal (ant|post)/, 'tapadura'], [/^rx\b|radiograf|bite ?wing|retroalv|periapical|panoramica|telerrad/, 'radiografia'],
]
const POR_ID = new Map(PROCEDIMIENTOS.map(p => [p.id, p]))
export const procedimiento = (id: string): Procedimiento | undefined => POR_ID.get(id)
// Identificador del procedimiento que explica esta prestación, o null si no tiene
export function idPara(nombre: string): string | null { const n = simple(nombre); if (!/microtorn|quimico del saco|control de higiene|ferulizac|bracket/.test(n) && NADA.test(n)) return null; for (const [r, id] of REGLAS) if (r.test(n)) return POR_ID.has(id) || id === ORTODONCIA ? id : null; return null }
// Lo que el paciente tiene por hacer y se puede explicar en 3D
export const delPlan = (boca: BocaPaciente): string[] => [...new Set(Object.values(boca).flat().filter(m => m.condicion === 'pendiente').map(m => idPara(m.nombre)).filter(Boolean) as string[])]
