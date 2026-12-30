// Procedimientos explicados paso a paso. Cada paso dice cómo queda la pieza; la escena anima el cambio.
import { conImplante, falta, type BocaPaciente, type Marca } from './estado'
import type { TipoProtesis } from './protesis'
import { MAS } from './mas'

// Pieza: ver = se ve el diente · sube = mm fuera de su lugar · vidrio = transparente para ver el nervio · hoyo = cavidad preparada
// Lo que entra desde fuera (corona, implante, pilar, carilla) lleva dos valores: si se ve y a cuántos mm está
export type Pieza = { ver: number; sube: number; vidrio: number; caries: number; hoyo: number; resina: number; tallado: number; nervio: number; cicatriz: number; sangre: number; corona: number; coronaLejos: number; implante: number; implanteLejos: number; pilar: number; pilarLejos: number; carilla: number; carillaLejos: number; frente: number; lecho: number; union: number; holo: number; gel: number; ladeo: number; amalgama: number; sellante: number; grabado: number; cuello: number; cuelloRes: number; rebaje: number; gris: number; marca: number }
export type General = { encia: number; hueso: number; sarro: number; blanco: number; inflamada: number; barrido: number; protesis: number; protesisLejos: number; vuelco: number; anclas: number; capa: number; fluor: number }
// Lo que hace el doctor en cada paso (la escena sabe mover los instrumentos). Sin gesto, solo cambia la pieza.
export type Gesto = 'fresar' | 'fresarHueso' | 'atornillar' | 'cerrar' | 'apretar' | 'bajarCorona' | 'limar' | 'conos' | 'rellenar' | 'pulir' | 'tallar' | 'tallarVecinas' | 'escanear' | 'luxar' | 'sacar' | 'cicatrizar' | 'desgastar' | 'carilla' | 'barrer' | 'pulirArco' | 'gel' | 'retirarGel' | 'molde' | 'mostrarProtesis' | 'doblarProtesis' | 'ponerProtesis' | 'ponerImplantes' | 'ponerAnclas' | 'sellar' | 'grabar' | 'cepillar' | 'medicar' | 'atornillarProtesis' | 'moverProtesis' | 'ponerCapa'
export type Tiempo = [number, number] // parte en el segundo… y dura…
export type Paso = { titulo: string; texto: string; pieza?: Partial<Pieza>; vecinas?: Partial<Pieza>; general?: Partial<General>; gesto?: Gesto; dura?: number; tiempos?: Partial<Record<keyof Pieza | keyof General, Tiempo>>; camara?: 'normal' | 'lado' | 'boca' | 'arco' | 'arcoFrente' | 'atras' | 'raiz'; sitio?: 'cuello'; pilares?: Partial<Pieza> }
export type Procedimiento = { id: string; nombre: string; resumen: string; pasos: Paso[]; para: (d: number) => boolean; busca: (m: Marca) => boolean; defecto: number; sinPieza?: boolean; inicio?: Partial<Pieza>; general?: Partial<General>; protesis?: TipoProtesis; extra?: string; ninos?: boolean; defectoNinos?: number; inicioVecinas?: Partial<Pieza> }

export const PIEZA_SANA: Pieza = { ver: 1, sube: 0, vidrio: 0, caries: 0, hoyo: 0, resina: 0, tallado: 0, nervio: 0, cicatriz: 0, sangre: 0, corona: 0, coronaLejos: 16, implante: 0, implanteLejos: 22, pilar: 0, pilarLejos: 16, carilla: 0, carillaLejos: 12, frente: 0, lecho: 0, union: 0, holo: 0, gel: 0, ladeo: 0, amalgama: 0, sellante: 0, grabado: 0, cuello: 0, cuelloRes: 0, rebaje: 0, gris: 0, marca: 0 }
export const GENERAL: General = { encia: 1, hueso: 1, sarro: 0, blanco: 0, inflamada: 0, barrido: 99, protesis: 0, protesisLejos: 62, vuelco: 0, anclas: 0, capa: 0, fluor: 0 }
const n = (d: number) => d % 10, permanente = (d: number) => d < 50, delantero = (d: number) => n(d) <= 3
const VER = { encia: 0.2, hueso: 0.22 }

const IMPL: Partial<Pieza> = { ver: 0, implante: 1, implanteLejos: 0 }
const BASE: Procedimiento[] = [
  { id: 'implante', nombre: 'Implante dental', resumen: 'Un tornillo de titanio reemplaza la raíz y sobre él va una corona.', para: permanente, busca: m => /ausente|implant|residuo radicular/i.test(m.nombre), defecto: 46, inicio: { ver: 0, cicatriz: 1 }, pasos: [
    { titulo: 'Evaluación', texto: 'Se revisa el espacio, la encía y el hueso con radiografía o scanner. A veces falta hueso y hay que agregar.', pieza: { ver: 0, cicatriz: 1 }, dura: 2.4 },
    { titulo: 'Preparación del hueso', texto: 'Con anestesia, se abre la encía y se prepara el lugar en el hueso con fresas, de menor a mayor.', pieza: { ver: 0, lecho: 10.5 }, general: VER, gesto: 'fresarHueso', dura: 7.6, tiempos: { cicatriz: [1.1, 0.7], encia: [0.2, 0.9], hueso: [0.2, 0.9] }, camara: 'lado' },
    { titulo: 'Colocación del implante', texto: 'El implante se atornilla en el hueso, donde estaba la raíz.', pieza: IMPL, general: VER, gesto: 'atornillar', dura: 6.6, tiempos: { lecho: [4.4, 0.5] }, camara: 'lado' },
    { titulo: 'Unión con el hueso', texto: 'La encía se cierra y el hueso se pega al implante. Suele tomar algunos meses; el doctor indica cuánto en cada caso.', pieza: { ...IMPL, cicatriz: 1, union: 1 }, general: VER, dura: 3.8, tiempos: { cicatriz: [0.3, 1.4], union: [1.5, 2] }, camara: 'lado' },
    { titulo: 'Pilar', texto: 'Se conecta una pieza que asoma por la encía y va a sostener la corona.', pieza: { ...IMPL, union: 0.6, pilar: 1, pilarLejos: 0 }, general: VER, gesto: 'apretar', dura: 6, tiempos: { cicatriz: [0.2, 0.8] }, camara: 'lado' },
    { titulo: 'Corona', texto: 'Se fabrica a medida, con la forma y el color de los otros dientes, y se fija sobre el pilar.', pieza: { ...IMPL, union: 0.6, pilar: 1, pilarLejos: 0, corona: 1, coronaLejos: 0 }, general: { encia: 0.35, hueso: 0.3 }, gesto: 'bajarCorona', dura: 3.6, camara: 'lado' },
    { titulo: 'Resultado', texto: 'Se ve y funciona como un diente. Necesita buen cepillado y controles.', pieza: { ...IMPL, pilar: 1, pilarLejos: 0, corona: 1, coronaLejos: 0 }, dura: 2.6, tiempos: { union: [0, 0.4], encia: [0.5, 1], hueso: [0.5, 1] }, camara: 'normal' } ] },
  { id: 'endodoncia', nombre: 'Endodoncia (tratamiento de conducto)', resumen: 'Limpia y sella el interior del diente cuando el nervio está dañado, para conservarlo.', para: () => true, busca: m => /endodon|pulpar|pulpec|pulpot|conducto|trepana/i.test(m.nombre), defecto: 36, pasos: [
    { titulo: 'El nervio está dañado', texto: 'La caries o un golpe llegó al nervio. Por eso puede doler o infectarse.', pieza: { vidrio: 1, nervio: 1, caries: 1 }, general: VER, dura: 4.4, tiempos: { encia: [0.2, 1], hueso: [0.2, 1], caries: [0.9, 1.3], vidrio: [0.6, 1], nervio: [2.2, 1.9] }, camara: 'lado' },
    { titulo: 'Abrir el diente', texto: 'Con anestesia, se saca la caries y se hace una entrada pequeña para llegar al nervio.', pieza: { vidrio: 1, nervio: 1, hoyo: 1 }, general: VER, gesto: 'fresar', dura: 5.4, tiempos: { hoyo: [1.7, 2.5], caries: [2, 1.8] }, camara: 'lado' },
    { titulo: 'Limpiar los conductos', texto: 'Con instrumentos muy finos se retira el nervio dañado y se limpia cada raíz.', pieza: { vidrio: 1, nervio: 2, hoyo: 1 }, general: VER, gesto: 'limar', dura: 7, camara: 'lado' },
    { titulo: 'Sellar', texto: 'Los conductos limpios se rellenan para que no vuelvan a entrar bacterias.', pieza: { vidrio: 1, nervio: 3, hoyo: 1 }, general: VER, gesto: 'conos', dura: 5, tiempos: { nervio: [2.2, 2] }, camara: 'lado' },
    { titulo: 'Cerrar el diente', texto: 'Se reconstruye la entrada. En muelas muchas veces se recomienda una corona, porque el diente queda más frágil.', pieza: { vidrio: 0.6, nervio: 3, resina: 1 }, general: { encia: 0.5, hueso: 0.5 }, gesto: 'rellenar', dura: 6.6, tiempos: { vidrio: [5.6, 0.9], encia: [5.6, 0.9], hueso: [5.6, 0.9] }, camara: 'lado' } ] },
  { id: 'tapadura', nombre: 'Tapadura (resina)', resumen: 'Saca la caries y reconstruye el diente con un material del mismo color.', para: () => true, busca: m => /caries|restaura|resina|obtura|amalgama|composite|sellante/i.test(m.nombre), defecto: 36, pasos: [
    { titulo: 'Hay una caries', texto: 'Las bacterias fueron ablandando el diente. Si no se trata, puede seguir hacia el nervio.', pieza: { caries: 1 }, dura: 3.2, tiempos: { caries: [1.1, 1.9] } },
    { titulo: 'Sacar la caries', texto: 'Con anestesia si hace falta, se retira solo la parte dañada.', pieza: { hoyo: 1 }, gesto: 'fresar', dura: 5.4, tiempos: { hoyo: [1.7, 2.5], caries: [2, 1.8] } },
    { titulo: 'Poner la resina', texto: 'Se rellena por capas y cada una se endurece con una luz azul.', pieza: { resina: 1 }, gesto: 'rellenar', dura: 6.4 },
    { titulo: 'Resultado', texto: 'Se ajusta la mordida y se pule. Queda del color del diente.', pieza: { resina: 0.2 }, gesto: 'pulir', dura: 4.8, tiempos: { resina: [1.6, 1.8] } } ] },
  { id: 'corona', nombre: 'Corona', resumen: 'Cubre y protege un diente muy dañado o frágil.', para: permanente, busca: m => /corona|fractura|perno|mu[ñn]on/i.test(m.nombre), defecto: 46, pasos: [
    { titulo: 'Diente debilitado', texto: 'Cuando queda poco diente sano, una tapadura no basta y puede quebrarse.', pieza: { caries: 1 }, dura: 3, tiempos: { caries: [1.1, 1.7] } },
    { titulo: 'Preparar el diente', texto: 'Con anestesia, se rebaja un poco por todos lados para hacerle espacio a la corona.', pieza: { tallado: 1 }, gesto: 'tallar', dura: 6.6, tiempos: { tallado: [1.7, 3.8], caries: [1.7, 1.6] } },
    { titulo: 'Tomar el molde', texto: 'Se toma una impresión o un escaneo para fabricarla a medida. Mientras tanto se usa una corona provisoria.', pieza: { tallado: 1, holo: 1 }, gesto: 'escanear', dura: 5.6, tiempos: { holo: [3.4, 1.5] } },
    { titulo: 'Colocar la corona', texto: 'Se prueba, se ajusta la mordida y se pega.', pieza: { tallado: 1, corona: 1, coronaLejos: 0 }, gesto: 'bajarCorona', dura: 3.6, tiempos: { holo: [0, 0.6] } },
    { titulo: 'Resultado', texto: 'El diente queda cubierto y protegido. Se cepilla igual que los demás, con cuidado en el borde de la encía.', pieza: { tallado: 1, corona: 1, coronaLejos: 0 }, dura: 2.2, camara: 'boca' } ] },
  { id: 'extraccion', nombre: 'Extracción', resumen: 'Retira un diente que ya no se puede conservar.', para: () => true, busca: m => /extrac|exodon|residuo|tercer molar/i.test(m.nombre), defecto: 36, pasos: [
    { titulo: 'Por qué se saca', texto: 'Se hace cuando el diente no se puede reparar, tiene mucha infección o no tiene espacio.', pieza: { caries: 1 }, general: { encia: 0.35, hueso: 0.35 }, dura: 3, tiempos: { caries: [1.1, 1.6] }, camara: 'lado' },
    { titulo: 'Soltar el diente', texto: 'Con anestesia, se separa con cuidado de la encía y del hueso. Se siente presión, no dolor.', pieza: { caries: 1, sube: 2.2 }, general: { encia: 0.35, hueso: 0.35 }, gesto: 'luxar', dura: 5.6, tiempos: { sube: [2.2, 3] }, camara: 'lado' },
    { titulo: 'Retirar', texto: 'El diente sale completo, con su raíz. A veces hay que sacarlo por partes.', pieza: { ver: 0, sangre: 1, caries: 1, sube: 60 }, gesto: 'sacar', dura: 4.4, tiempos: { sangre: [0.9, 0.6], encia: [0.2, 0.9], hueso: [0.2, 0.9] }, camara: 'lado' },
    { titulo: 'Cicatrización', texto: 'Se forma un coágulo que protege la herida y después la encía se cierra. Hay que seguir las indicaciones del doctor.', pieza: { ver: 0, cicatriz: 1 }, dura: 4.2, tiempos: { cicatriz: [1.4, 2.4], sangre: [3.2, 0.8] }, camara: 'normal' } ] },
  { id: 'puente', nombre: 'Puente fijo', resumen: 'Reemplaza un diente que falta apoyándose en los dos de al lado.', para: d => permanente(d) && n(d) >= 2 && n(d) <= 7, busca: m => /puente|ausente/i.test(m.nombre), defecto: 46, inicio: { ver: 0, cicatriz: 1 }, pasos: [
    { titulo: 'Falta un diente', texto: 'Los de al lado se pueden ir inclinando hacia el espacio y se mastica peor.', pieza: { ver: 0, cicatriz: 1 }, dura: 2.2 },
    { titulo: 'Preparar los vecinos', texto: 'Con anestesia, se rebajan los dos dientes de al lado para que sostengan el puente.', pieza: { ver: 0, cicatriz: 1 }, vecinas: { tallado: 1 }, gesto: 'tallarVecinas', dura: 9 },
    { titulo: 'Colocar el puente', texto: 'Son tres coronas unidas: las de los lados se pegan y la del medio reemplaza al diente que falta.', pieza: { ver: 0, cicatriz: 1, corona: 1, coronaLejos: 0 }, vecinas: { tallado: 1, corona: 1, coronaLejos: 0 }, gesto: 'bajarCorona', dura: 3.6 },
    { titulo: 'Resultado', texto: 'Queda fijo. Hay que limpiar por debajo con seda especial o cepillo interdental.', pieza: { ver: 0, cicatriz: 1, corona: 1, coronaLejos: 0 }, vecinas: { tallado: 1, corona: 1, coronaLejos: 0 }, dura: 2.2, camara: 'boca' } ] },
  { id: 'removible', nombre: 'Prótesis removible', resumen: 'Reemplaza varios dientes, o todos, con una pieza que se saca y se pone.', para: d => permanente(d), busca: () => false, defecto: 41, sinPieza: true, protesis: 'acrilico', pasos: [
    { titulo: 'Faltan dientes', texto: 'Cuesta más masticar y los dientes que quedan se pueden mover. En este ejemplo faltan las muelas de abajo.', dura: 2.4, camara: 'arco' },
    { titulo: 'Tomar el molde', texto: 'Con una pasta se copia la forma de los dientes y la encía, y se registra la mordida. Con eso el laboratorio fabrica la prótesis.', gesto: 'molde', dura: 6.4, camara: 'arcoFrente' },
    { titulo: 'Cómo es la prótesis', texto: 'La base de acrílico se apoya en la encía y lleva los dientes. Los ganchos de metal la sujetan a los dientes vecinos.', general: { protesis: 1, protesisLejos: 19, vuelco: 0.3 }, gesto: 'mostrarProtesis', dura: 6, camara: 'arcoFrente' },
    { titulo: 'Prueba y ajuste', texto: 'Se revisa cómo calza, el color de los dientes y la mordida. Lo que moleste se corrige.', general: { protesis: 1, protesisLejos: 7 }, dura: 3.4, tiempos: { protesisLejos: [0.4, 2.2], vuelco: [0.4, 1.6] }, camara: 'arco' },
    { titulo: 'Colocación', texto: 'Entra derecho, hasta que los ganchos abrazan los dientes.', general: { protesis: 1, protesisLejos: 0 }, gesto: 'ponerProtesis', dura: 3.4, camara: 'arco' },
    { titulo: 'Resultado y cuidados', texto: 'Al principio se siente rara y puede necesitar ajustes. Se saca para lavarla después de comer y, en general, para dormir. Necesita controles.', general: { protesis: 1, protesisLejos: 0 }, dura: 2.6, camara: 'arcoFrente' } ] },
  { id: 'valplast', nombre: 'Prótesis Valplast (flexible)', resumen: 'Prótesis removible de un material flexible, sin ganchos de metal.', para: d => permanente(d), busca: () => false, defecto: 41, sinPieza: true, protesis: 'flexible', pasos: [
    { titulo: 'Faltan dientes', texto: 'En este ejemplo falta un grupo de dientes a cada lado y quedan dientes firmes para sujetar la prótesis.', dura: 2.4, camara: 'arco' },
    { titulo: 'Tomar el molde', texto: 'Con una pasta se copia la forma de los dientes y la encía. El laboratorio la fabrica a medida.', gesto: 'molde', dura: 6.4, camara: 'arcoFrente' },
    { titulo: 'Sin ganchos de metal', texto: 'Los ganchos son del mismo material y del color de la encía, por eso casi no se notan.', general: { protesis: 1, protesisLejos: 19, vuelco: 0.3 }, gesto: 'mostrarProtesis', dura: 6, camara: 'arcoFrente' },
    { titulo: 'Es flexible', texto: 'El material se dobla un poco y vuelve a su forma. Es más liviana y delgada que la de acrílico.', general: { protesis: 1, protesisLejos: 20, vuelco: 0.12 }, gesto: 'doblarProtesis', dura: 5.6, camara: 'arcoFrente' },
    { titulo: 'Colocación', texto: 'Los ganchos ceden un poco al entrar y después abrazan los dientes.', general: { protesis: 1, protesisLejos: 0 }, gesto: 'ponerProtesis', dura: 3.4, camara: 'arco' },
    { titulo: 'Resultado y cuidados', texto: 'Se saca para lavarla con un cepillo suave y, en general, para dormir. Arreglarla o agregarle dientes es más difícil que en una de acrílico.', general: { protesis: 1, protesisLejos: 0 }, dura: 2.6, camara: 'arcoFrente' } ] },
  { id: 'sobreimplantes', nombre: 'Prótesis sobre implantes', resumen: 'Reemplaza todos los dientes de un arco con una prótesis sujeta a implantes.', para: d => permanente(d), busca: () => false, defecto: 41, sinPieza: true, protesis: 'implantes', pasos: [
    { titulo: 'Sin dientes', texto: 'Sin dientes, el hueso se va gastando y una prótesis común se puede mover, sobre todo la de abajo.', dura: 2.4, camara: 'arco' },
    { titulo: 'Colocar los implantes', texto: 'Con anestesia se ponen los implantes en el hueso. Cuántos se necesitan depende del hueso y del tipo de prótesis; aquí se muestran cuatro.', pilares: { implante: 1, implanteLejos: 0 }, general: { encia: 0.3, hueso: 0.3 }, gesto: 'ponerImplantes', dura: 8.6, tiempos: { encia: [0.2, 0.9], hueso: [0.2, 0.9] }, camara: 'arcoFrente' },
    { titulo: 'Unión con el hueso', texto: 'El hueso se pega a los implantes. Suele tomar algunos meses; el doctor indica cuánto y qué usar mientras tanto.', pilares: { implante: 1, implanteLejos: 0, union: 1 }, general: { encia: 0.3, hueso: 0.3 }, dura: 3.4, tiempos: { union: [0.6, 2] }, camara: 'arcoFrente' },
    { titulo: 'Poner los anclajes', texto: 'En cada implante se atornilla una pieza que asoma por la encía.', pilares: { implante: 1, implanteLejos: 0, union: 0.6 }, general: { encia: 0.45, hueso: 0.35, anclas: 1 }, gesto: 'ponerAnclas', dura: 5.6, camara: 'arcoFrente' },
    { titulo: 'Cómo se sujeta', texto: 'Por debajo, la prótesis lleva unos broches que calzan justo en los anclajes.', pilares: { implante: 1, implanteLejos: 0 }, general: { anclas: 1, protesis: 1, protesisLejos: 27, vuelco: -1.6 }, gesto: 'mostrarProtesis', dura: 6, camara: 'arcoFrente' },
    { titulo: 'Colocación', texto: 'Baja hasta que los broches quedan enganchados y se revisa la mordida.', pilares: { implante: 1, implanteLejos: 0 }, general: { anclas: 1, protesis: 1, protesisLejos: 0 }, gesto: 'ponerProtesis', dura: 4, camara: 'arcoFrente' },
    { titulo: 'Resultado y cuidados', texto: 'Queda más firme para comer y hablar. Según el diseño, la saca el paciente para lavarla o queda atornillada y la saca solo el dentista. Los implantes también se limpian y controlan.', pilares: { implante: 1, implanteLejos: 0 }, general: { anclas: 1, protesis: 1, protesisLejos: 0 }, dura: 2.6, camara: 'boca' } ] },
  { id: 'carilla', nombre: 'Carilla', resumen: 'Lámina delgada que mejora la forma o el color de un diente de adelante.', para: d => permanente(d) && n(d) <= 5, busca: m => /carilla/i.test(m.nombre), defecto: 11, pasos: [
    { titulo: 'Evaluación', texto: 'Se ve la forma, el color y la mordida para decidir si la carilla es buena opción.', dura: 2 },
    { titulo: 'Preparar el diente', texto: 'Se pule apenas la cara de adelante. A veces casi no hay que desgastar.', pieza: { frente: 1 }, gesto: 'desgastar', dura: 5.4, tiempos: { frente: [1.7, 2.6] } },
    { titulo: 'Pegar la carilla', texto: 'La lámina se prueba y se pega sobre el diente.', pieza: { frente: 1, carilla: 1, carillaLejos: 0 }, gesto: 'carilla', dura: 3.6 },
    { titulo: 'Resultado', texto: 'Cambia la sonrisa sin cubrir el diente completo.', pieza: { frente: 1, carilla: 1, carillaLejos: 0 }, dura: 2.2, camara: 'boca' } ] },
  { id: 'limpieza', nombre: 'Limpieza dental', resumen: 'Saca el sarro y ayuda a que la encía deje de sangrar.', para: () => true, busca: m => /limpieza|destartraje|profilaxis|pulido|periodon/i.test(m.nombre), defecto: 41, sinPieza: true, ninos: true, pasos: [
    { titulo: 'Sarro y encía inflamada', texto: 'El sarro se pega junto a la encía y el cepillo no lo saca. La encía se inflama y puede sangrar.', general: { sarro: 1, inflamada: 1 }, dura: 3.4, tiempos: { sarro: [1, 1.6], inflamada: [1.4, 1.8] } },
    { titulo: 'Sacar el sarro', texto: 'Un instrumento que vibra con agua lo va soltando.', general: { inflamada: 1 }, gesto: 'barrer', dura: 7.4, tiempos: { sarro: [6.9, 0.3] } },
    { titulo: 'Pulir', texto: 'Se pule la superficie para que la placa se pegue menos.', general: { inflamada: 0.45 }, gesto: 'pulirArco', dura: 6.4, tiempos: { inflamada: [2, 3.6] } },
    { titulo: 'Resultado', texto: 'Con buen cepillado, la encía se va desinflamando en los días siguientes.', dura: 2.4, camara: 'boca' } ] },
  { id: 'blanqueamiento', nombre: 'Blanqueamiento', resumen: 'Aclara el color de los dientes naturales.', para: d => permanente(d), busca: m => /blanquea/i.test(m.nombre), defecto: 11, sinPieza: true, general: { blanco: -1 }, pasos: [
    { titulo: 'Color inicial', texto: 'Se registra el color y se revisa que no haya caries ni encías inflamadas.', general: { blanco: -1 }, dura: 2.2 },
    { titulo: 'Aplicar el gel', texto: 'Se protege la encía y se pone un gel sobre los dientes. Puede haber sensibilidad por unos días.', general: { blanco: -1 }, gesto: 'gel', dura: 6.4 },
    { titulo: 'Resultado', texto: 'Los dientes quedan más claros; cuánto cambia depende de cada persona. No aclara coronas ni resinas.', general: { blanco: 1 }, gesto: 'retirarGel', dura: 4, tiempos: { blanco: [1.2, 2.4] }, camara: 'boca' } ] },
]
export const PROCEDIMIENTOS: Procedimiento[] = [...BASE, ...MAS]

export const vecinas = (d: number): number[] => { const q = Math.floor(d / 10), k = n(d); return [k === 1 ? ({ 1: 21, 2: 11, 3: 41, 4: 31 } as Record<number, number>)[q] : q * 10 + k - 1, q * 10 + k + 1] }
// En qué diente conviene mostrarlo: el elegido, uno del paciente que lo necesite, o uno de ejemplo
export function dondeMostrar(p: Procedimiento, boca: BocaPaciente, elegida: number | null, temporal: boolean, busca = p.busca): number | null {
  const sirve = (d: number) => d > 10 && p.para(d) && (temporal ? d > 50 : d < 50)
  if (p.sinPieza) return temporal ? (p.ninos ? p.defectoNinos ?? 81 : null) : p.ninos && p.defecto > 50 ? null : p.defecto
  if (elegida && sirve(elegida)) return elegida
  const orden = { pendiente: 0, lesion: 1, previo: 2, realizado: 3 }
  const l = Object.entries(boca).flatMap(([d, ms]) => ms.filter(busca).map(m => ({ d: Number(d), o: orden[m.condicion] }))).filter(x => sirve(x.d) && !(p.inicio?.ver !== 0 && (falta(boca[x.d]) || conImplante(boca[x.d])))).sort((a, b) => a.o - b.o)
  if (l.length) return l[0].d
  // Para reemplazar un diente se elige uno que de verdad falta, ojalá con los dos de al lado presentes
  if (p.inicio?.cicatriz) { const no = (x: number) => falta(boca[x]), f = Object.keys(boca).map(Number).filter(x => sirve(x) && no(x)).map(x => ({ x, t: tramo(x, no) })).filter(o => o.t.ausentes.length <= 2 && o.t.lados.length === 2).sort((a, b) => a.t.ausentes.length - b.t.ausentes.length || a.x - b.x); if (f.length) return f[0].x }
  const d = temporal ? p.defectoNinos ?? 75 : p.defecto
  return sirve(d) ? d : null
}
// Dientes en que se apoya el procedimiento: si al paciente le faltan, se muestran sanos como ejemplo
export function apoyos(p: Procedimiento, d: number): number[] {
  const q = Math.floor(d / 10) * 10, del = [1, 2, 5, 6].includes(q / 10) ? [13, 12, 11, 21, 22, 23] : [43, 42, 41, 31, 32, 33]
  if (p.extra === 'ferula') return del; if (p.extra === 'diastema') return del.slice(2, 4); if (p.extra === 'mantenedor') return [q + 3, q + 5]; if (p.extra === 'microtornillo') return [q + 3, q + 5, q + 6]
  return p.pasos.some(x => x.vecinas) ? vecinas(d) : []
}
// Dientes ausentes seguidos que incluye a este, y los que quedan a cada lado para sostener un puente
export function tramo(d: number, falta: (d: number) => boolean) {
  const arr = [1, 2, 5, 6].includes(Math.floor(d / 10)), k = d > 50 ? 4 : 0, n = d > 50 ? 5 : 8, l = [...Array.from({ length: n }, (_, i) => ((arr ? 1 : 4) + k) * 10 + n - i), ...Array.from({ length: n }, (_, i) => ((arr ? 2 : 3) + k) * 10 + 1 + i)]; let a = l.indexOf(d), b = a
  while (a > 0 && falta(l[a - 1])) a--; while (b < l.length - 1 && falta(l[b + 1])) b++
  return { ausentes: l.slice(a, b + 1), lados: [l[a - 1], l[b + 1]].filter(Boolean) }
}
export const esDelantero = delantero
