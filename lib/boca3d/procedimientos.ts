// Procedimientos explicados paso a paso. Cada paso dice cómo queda la pieza; la escena anima el cambio.
import { conImplante, falta, type BocaPaciente, type Marca } from './estado'

// Pieza: ver = se ve el diente · sube = mm fuera de su lugar · vidrio = transparente para ver el nervio · hoyo = cavidad preparada
// Lo que entra desde fuera (corona, implante, pilar, carilla) lleva dos valores: si se ve y a cuántos mm está
export type Pieza = { ver: number; sube: number; vidrio: number; caries: number; hoyo: number; resina: number; tallado: number; nervio: number; cicatriz: number; sangre: number; corona: number; coronaLejos: number; implante: number; implanteLejos: number; pilar: number; pilarLejos: number; carilla: number; carillaLejos: number; limas: number; limasLejos: number }
export type General = { encia: number; hueso: number; sarro: number; blanco: number; inflamada: number }
export type Util = 'turbina' | 'fresa' | 'lampara' | 'ultrasonido' | null
export type Paso = { titulo: string; texto: string; pieza?: Partial<Pieza>; vecinas?: Partial<Pieza>; general?: Partial<General>; util?: Util; camara?: 'normal' | 'lado' | 'boca' }
export type Procedimiento = { id: string; nombre: string; resumen: string; pasos: Paso[]; para: (d: number) => boolean; busca: (m: Marca) => boolean; defecto: number; sinPieza?: boolean }

export const PIEZA_SANA: Pieza = { ver: 1, sube: 0, vidrio: 0, caries: 0, hoyo: 0, resina: 0, tallado: 0, nervio: 0, cicatriz: 0, sangre: 0, corona: 0, coronaLejos: 16, implante: 0, implanteLejos: 22, pilar: 0, pilarLejos: 16, carilla: 0, carillaLejos: 12, limas: 0, limasLejos: 14 }
export const GENERAL: General = { encia: 1, hueso: 1, sarro: 0, blanco: 0, inflamada: 0 }
const n = (d: number) => d % 10, permanente = (d: number) => d < 50, delantero = (d: number) => n(d) <= 3
const VER = { encia: 0.2, hueso: 0.22 }

export const PROCEDIMIENTOS: Procedimiento[] = [
  { id: 'implante', nombre: 'Implante dental', resumen: 'Un tornillo de titanio reemplaza la raíz y sobre él va una corona.', para: permanente, busca: m => /ausente|implant|residuo radicular/i.test(m.nombre), defecto: 46, pasos: [
    { titulo: 'Evaluación', texto: 'Se revisa el espacio, la encía y el hueso con radiografía o scanner. A veces falta hueso y hay que agregar.', pieza: { ver: 0, cicatriz: 1 } },
    { titulo: 'Preparación del hueso', texto: 'Con anestesia, se abre la encía y se prepara el lugar en el hueso con fresas, de menor a mayor.', pieza: { ver: 0, cicatriz: 0 }, general: VER, util: 'fresa', camara: 'lado' },
    { titulo: 'Colocación del implante', texto: 'El implante se atornilla en el hueso, donde estaba la raíz.', pieza: { ver: 0, implante: 1, implanteLejos: 0 }, general: VER, camara: 'lado' },
    { titulo: 'Unión con el hueso', texto: 'La encía se cierra y el hueso se pega al implante. Suele tomar algunos meses; el doctor indica cuánto en cada caso.', pieza: { ver: 0, implante: 1, implanteLejos: 0, cicatriz: 1 }, general: VER, camara: 'lado' },
    { titulo: 'Pilar', texto: 'Se conecta una pieza que asoma por la encía y va a sostener la corona.', pieza: { ver: 0, implante: 1, implanteLejos: 0, pilar: 1, pilarLejos: 0 }, general: VER, camara: 'lado' },
    { titulo: 'Corona', texto: 'Se fabrica a medida, con la forma y el color de los otros dientes, y se fija sobre el pilar.', pieza: { ver: 0, implante: 1, implanteLejos: 0, pilar: 1, pilarLejos: 0, corona: 1, coronaLejos: 0 }, general: { encia: 0.35, hueso: 0.3 }, camara: 'lado' },
    { titulo: 'Resultado', texto: 'Se ve y funciona como un diente. Necesita buen cepillado y controles.', pieza: { ver: 0, implante: 1, implanteLejos: 0, pilar: 1, pilarLejos: 0, corona: 1, coronaLejos: 0 } } ] },
  { id: 'endodoncia', nombre: 'Endodoncia (tratamiento de conducto)', resumen: 'Limpia y sella el interior del diente cuando el nervio está dañado, para conservarlo.', para: () => true, busca: m => /endodon|pulpar|pulpec|pulpot|conducto|trepana/i.test(m.nombre), defecto: 36, pasos: [
    { titulo: 'El nervio está dañado', texto: 'La caries o un golpe llegó al nervio. Por eso puede doler o infectarse.', pieza: { vidrio: 1, nervio: 1, caries: 1 }, general: VER, camara: 'lado' },
    { titulo: 'Abrir el diente', texto: 'Con anestesia, se saca la caries y se hace una entrada pequeña para llegar al nervio.', pieza: { vidrio: 1, nervio: 1, hoyo: 1 }, general: VER, util: 'turbina', camara: 'lado' },
    { titulo: 'Limpiar los conductos', texto: 'Con instrumentos muy finos se retira el nervio dañado y se limpia cada raíz.', pieza: { vidrio: 1, nervio: 2, hoyo: 1, limas: 1, limasLejos: 0 }, general: VER, camara: 'lado' },
    { titulo: 'Sellar', texto: 'Los conductos limpios se rellenan para que no vuelvan a entrar bacterias.', pieza: { vidrio: 1, nervio: 3, hoyo: 1 }, general: VER, camara: 'lado' },
    { titulo: 'Cerrar el diente', texto: 'Se reconstruye la entrada. En muelas muchas veces se recomienda una corona, porque el diente queda más frágil.', pieza: { vidrio: 0.75, nervio: 3, resina: 1 }, general: { encia: 0.5, hueso: 0.5 }, camara: 'lado' } ] },
  { id: 'tapadura', nombre: 'Tapadura (resina)', resumen: 'Saca la caries y reconstruye el diente con un material del mismo color.', para: () => true, busca: m => /caries|restaura|resina|obtura|amalgama|composite|sellante/i.test(m.nombre), defecto: 36, pasos: [
    { titulo: 'Hay una caries', texto: 'Las bacterias fueron ablandando el diente. Si no se trata, puede seguir hacia el nervio.', pieza: { caries: 1 } },
    { titulo: 'Sacar la caries', texto: 'Con anestesia si hace falta, se retira solo la parte dañada.', pieza: { hoyo: 1 }, util: 'turbina' },
    { titulo: 'Poner la resina', texto: 'Se rellena por capas y cada una se endurece con una luz azul.', pieza: { resina: 1 }, util: 'lampara' },
    { titulo: 'Resultado', texto: 'Se ajusta la mordida y se pule. Queda del color del diente.', pieza: { resina: 0.35 } } ] },
  { id: 'corona', nombre: 'Corona', resumen: 'Cubre y protege un diente muy dañado o frágil.', para: permanente, busca: m => /corona|fractura|perno|mu[ñn]on/i.test(m.nombre), defecto: 46, pasos: [
    { titulo: 'Diente debilitado', texto: 'Cuando queda poco diente sano, una tapadura no basta y puede quebrarse.', pieza: { caries: 1 } },
    { titulo: 'Preparar el diente', texto: 'Con anestesia, se rebaja un poco por todos lados para hacerle espacio a la corona.', pieza: { tallado: 1 }, util: 'turbina' },
    { titulo: 'Tomar el molde', texto: 'Se toma una impresión o un escaneo para fabricarla a medida. Mientras tanto se usa una corona provisoria.', pieza: { tallado: 1 } },
    { titulo: 'Colocar la corona', texto: 'Se prueba, se ajusta la mordida y se pega.', pieza: { tallado: 1, corona: 1, coronaLejos: 0 } },
    { titulo: 'Resultado', texto: 'El diente queda cubierto y protegido. Se cepilla igual que los demás, con cuidado en el borde de la encía.', pieza: { tallado: 1, corona: 1, coronaLejos: 0 }, camara: 'boca' } ] },
  { id: 'extraccion', nombre: 'Extracción', resumen: 'Retira un diente que ya no se puede conservar.', para: () => true, busca: m => /extrac|exodon|residuo|tercer molar/i.test(m.nombre), defecto: 36, pasos: [
    { titulo: 'Por qué se saca', texto: 'Se hace cuando el diente no se puede reparar, tiene mucha infección o no tiene espacio.', pieza: { caries: 1 }, general: { encia: 0.35, hueso: 0.35 }, camara: 'lado' },
    { titulo: 'Soltar el diente', texto: 'Con anestesia, se separa con cuidado de la encía y del hueso. Se siente presión, no dolor.', pieza: { caries: 1, sube: 2.5 }, general: { encia: 0.35, hueso: 0.35 }, camara: 'lado' },
    { titulo: 'Retirar', texto: 'El diente sale completo, con su raíz. A veces hay que sacarlo por partes.', pieza: { caries: 1, sube: 12, sangre: 1 }, camara: 'lado' },
    { titulo: 'Cicatrización', texto: 'Se forma un coágulo que protege la herida y después la encía se cierra. Hay que seguir las indicaciones del doctor.', pieza: { ver: 0, cicatriz: 1 } } ] },
  { id: 'puente', nombre: 'Puente fijo', resumen: 'Reemplaza un diente que falta apoyándose en los dos de al lado.', para: d => permanente(d) && n(d) >= 2 && n(d) <= 7, busca: m => /puente|ausente/i.test(m.nombre), defecto: 46, pasos: [
    { titulo: 'Falta un diente', texto: 'Los de al lado se pueden ir inclinando hacia el espacio y se mastica peor.', pieza: { ver: 0, cicatriz: 1 } },
    { titulo: 'Preparar los vecinos', texto: 'Con anestesia, se rebajan los dos dientes de al lado para que sostengan el puente.', pieza: { ver: 0, cicatriz: 1 }, vecinas: { tallado: 1 } },
    { titulo: 'Colocar el puente', texto: 'Son tres coronas unidas: las de los lados se pegan y la del medio reemplaza al diente que falta.', pieza: { ver: 0, cicatriz: 1, corona: 1, coronaLejos: 0 }, vecinas: { tallado: 1, corona: 1, coronaLejos: 0 } },
    { titulo: 'Resultado', texto: 'Queda fijo. Hay que limpiar por debajo con seda especial o cepillo interdental.', pieza: { ver: 0, cicatriz: 1, corona: 1, coronaLejos: 0 }, vecinas: { tallado: 1, corona: 1, coronaLejos: 0 }, camara: 'boca' } ] },
  { id: 'carilla', nombre: 'Carilla', resumen: 'Lámina delgada que mejora la forma o el color de un diente de adelante.', para: d => permanente(d) && n(d) <= 5, busca: m => /carilla/i.test(m.nombre), defecto: 11, pasos: [
    { titulo: 'Evaluación', texto: 'Se ve la forma, el color y la mordida para decidir si la carilla es buena opción.' },
    { titulo: 'Preparar el diente', texto: 'Se pule apenas la cara de adelante. A veces casi no hay que desgastar.', pieza: { tallado: 0.35 }, util: 'turbina' },
    { titulo: 'Pegar la carilla', texto: 'La lámina se prueba y se pega sobre el diente.', pieza: { tallado: 0.35, carilla: 1, carillaLejos: 0 } },
    { titulo: 'Resultado', texto: 'Cambia la sonrisa sin cubrir el diente completo.', pieza: { tallado: 0.35, carilla: 1, carillaLejos: 0 }, camara: 'boca' } ] },
  { id: 'limpieza', nombre: 'Limpieza dental', resumen: 'Saca el sarro y ayuda a que la encía deje de sangrar.', para: d => permanente(d), busca: m => /limpieza|destartraje|profilaxis|pulido|periodon/i.test(m.nombre), defecto: 41, sinPieza: true, pasos: [
    { titulo: 'Sarro y encía inflamada', texto: 'El sarro se pega junto a la encía y el cepillo no lo saca. La encía se inflama y puede sangrar.', general: { sarro: 1, inflamada: 1 }, camara: 'normal' },
    { titulo: 'Sacar el sarro', texto: 'Un instrumento que vibra con agua lo va soltando.', general: { sarro: 0.35, inflamada: 1 }, util: 'ultrasonido', camara: 'normal' },
    { titulo: 'Pulir', texto: 'Se pule la superficie para que la placa se pegue menos.', general: { inflamada: 0.4 }, camara: 'normal' },
    { titulo: 'Resultado', texto: 'Con buen cepillado, la encía se va desinflamando en los días siguientes.', camara: 'boca' } ] },
  { id: 'blanqueamiento', nombre: 'Blanqueamiento', resumen: 'Aclara el color de los dientes naturales.', para: d => permanente(d), busca: m => /blanquea/i.test(m.nombre), defecto: 11, sinPieza: true, pasos: [
    { titulo: 'Color inicial', texto: 'Se registra el color y se revisa que no haya caries ni encías inflamadas.', general: { blanco: -1 }, camara: 'boca' },
    { titulo: 'Aplicar el gel', texto: 'Se protege la encía y se pone un gel sobre los dientes. Puede haber sensibilidad por unos días.', general: { blanco: 0 }, camara: 'boca' },
    { titulo: 'Resultado', texto: 'Los dientes quedan más claros; cuánto cambia depende de cada persona. No aclara coronas ni resinas.', general: { blanco: 1 }, camara: 'boca' } ] },
]

export const vecinas = (d: number): number[] => { const q = Math.floor(d / 10), k = n(d); return [k === 1 ? ({ 1: 21, 2: 11, 3: 41, 4: 31 } as Record<number, number>)[q] : q * 10 + k - 1, q * 10 + k + 1] }
// En qué diente conviene mostrarlo: el elegido, uno del paciente que lo necesite, o uno de ejemplo
export function dondeMostrar(p: Procedimiento, boca: BocaPaciente, elegida: number | null, temporal: boolean): number | null {
  const sirve = (d: number) => p.para(d) && (temporal ? d > 50 : d < 50)
  if (p.sinPieza) return temporal ? null : p.defecto
  if (elegida && sirve(elegida)) return elegida
  const orden = { pendiente: 0, lesion: 1, previo: 2, realizado: 3 }
  const l = Object.entries(boca).flatMap(([d, ms]) => ms.filter(p.busca).map(m => ({ d: Number(d), o: orden[m.condicion] }))).filter(x => sirve(x.d) && !(p.id !== 'implante' && p.id !== 'puente' && (falta(boca[x.d]) || conImplante(boca[x.d])))).sort((a, b) => a.o - b.o)
  if (l.length) return l[0].d
  const d = temporal ? 75 : p.defecto
  return sirve(d) ? d : null
}
export const esDelantero = delantero
