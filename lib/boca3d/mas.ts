// Más procedimientos para explicar al paciente. Los textos son generales: qué se hace, para qué y qué esperar.
import type { Paso, Pieza, Procedimiento } from './procedimientos'

const n = (d: number) => d % 10, permanente = (d: number) => d < 50, nada = () => false
const VER = { encia: 0.2, hueso: 0.22 }, MEDIO = { encia: 0.35, hueso: 0.35 }, IMPL: Partial<Pieza> = { ver: 0, implante: 1, implanteLejos: 0 }, CON_CORONA: Partial<Pieza> = { ...IMPL, pilar: 1, pilarLejos: 0, corona: 1, coronaLejos: 0 }, FALTA: Partial<Pieza> = { ver: 0, cicatriz: 1 }
const MOLDE = (texto: string): Paso => ({ titulo: 'Tomar el molde', texto, gesto: 'molde', dura: 6.4, camara: 'arcoFrente' })
type Suelto = Omit<Procedimiento, 'busca'>
const LISTA: Suelto[] = [
  // ---------- Prevención ----------
  { id: 'higiene', nombre: 'Cómo cepillarse', resumen: 'La técnica para sacar la placa de los dientes y la encía.', para: () => true, defecto: 41, sinPieza: true, ninos: true, extra: 'higiene', pasos: [
    { titulo: 'La placa', texto: 'Es una capa pegajosa de bacterias que se forma todos los días, sobre todo junto a la encía.', general: { sarro: 0.55 }, dura: 3, tiempos: { sarro: [0.8, 1.6] } },
    { titulo: 'Cepillar', texto: 'Cepillo suave, inclinado hacia la encía, con movimientos cortos. Dos minutos, al menos dos veces al día.', gesto: 'cepillar', general: {}, dura: 7.6, tiempos: { sarro: [7.2, 0.3] } },
    { titulo: 'Entre los dientes', texto: 'El cepillo no llega ahí. Se usa seda o un cepillo interdental del tamaño que te indiquen.', dura: 6.8 },
    { titulo: 'Resultado', texto: 'Sin placa hay menos caries y la encía deja de sangrar. Los controles completan el cuidado.', dura: 2.2, camara: 'boca' } ] },
  { id: 'fluor', nombre: 'Flúor', resumen: 'Refuerza el esmalte y baja el riesgo de caries.', para: () => true, defecto: 11, sinPieza: true, ninos: true, defectoNinos: 51, pasos: [
    { titulo: 'Dientes limpios', texto: 'Primero se limpian y se secan los dientes.', gesto: 'pulirArco', dura: 5.6 },
    { titulo: 'Aplicar el flúor', texto: 'Se pinta una capa de barniz o gel sobre los dientes. No duele.', general: { fluor: 1 }, gesto: 'gel', dura: 6.4, tiempos: { fluor: [0, 0.1] } },
    { titulo: 'Cuidados', texto: 'El esmalte queda más resistente. Después hay que esperar lo que te indiquen para comer y cepillarte.', general: { fluor: 1 }, gesto: 'retirarGel', dura: 2.8, camara: 'boca' } ] },
  { id: 'sellante', nombre: 'Sellante', resumen: 'Tapa los surcos de las muelas para que no se forme una caries.', para: d => n(d) >= 4, defecto: 46, defectoNinos: 85, pasos: [
    { titulo: 'Surcos profundos', texto: 'La comida y las bacterias se quedan en los surcos y el cepillo no siempre llega.', dura: 2.4 },
    { titulo: 'Limpiar', texto: 'Se limpia bien la muela. No hay que desgastarla.', gesto: 'pulir', dura: 4.8 },
    { titulo: 'Preparar', texto: 'Se pone un gel por unos segundos para que el material se pegue, y se lava.', pieza: { grabado: 1 }, gesto: 'grabar', dura: 4.4, tiempos: { grabado: [1.3, 1.2] } },
    { titulo: 'Sellar', texto: 'Se pone un material líquido en los surcos y se endurece con luz.', pieza: { sellante: 1 }, gesto: 'sellar', dura: 6.4 },
    { titulo: 'Resultado', texto: 'Los surcos quedan cerrados. Se revisa en los controles, porque con el tiempo se puede gastar. Aquí se pinta celeste para que se vea.', pieza: { sellante: 1 }, dura: 2.2 } ] },
  { id: 'radiografia', nombre: 'Radiografía dental', resumen: 'Muestra lo que no se ve a simple vista: raíces, hueso y caries entre los dientes.', para: () => true, defecto: 46, extra: 'radiografia', pasos: [
    { titulo: 'El sensor', texto: 'Se pone un sensor pequeño dentro de la boca, por detrás del diente.', dura: 3.2, camara: 'lado' },
    { titulo: 'La toma', texto: 'Dura una fracción de segundo y la dosis es baja. Avisa si estás o podrías estar embarazada.', dura: 4.2, camara: 'lado' },
    { titulo: 'Qué muestra', texto: 'Se ven las raíces, el nervio y el hueso alrededor. El doctor la revisa y te explica qué encontró.', pieza: { vidrio: 1 }, general: { encia: 0.15, hueso: 0.3 }, dura: 3, camara: 'lado' } ] },

  // ---------- Tapaduras y estética ----------
  { id: 'cuello', nombre: 'Desgaste o sensibilidad en el cuello', resumen: 'Cubre la zona gastada junto a la encía, que suele doler con el frío.', para: permanente, defecto: 44, extra: 'cuello', pasos: [
    { titulo: 'Cuello gastado', texto: 'Por cepillar muy fuerte, apretar los dientes o por ácidos, el diente se gasta junto a la encía y puede doler con lo frío.', pieza: { cuello: 1 }, dura: 3.4, tiempos: { cuello: [1, 1.8] }, camara: 'lado' },
    { titulo: 'Limpiar y preparar', texto: 'Se limpia la zona. Si hay caries, se saca. A veces basta con un barniz para la sensibilidad.', pieza: { cuello: 1 }, sitio: 'cuello', gesto: 'fresar', dura: 5.2, camara: 'lado' },
    { titulo: 'Cubrir con resina', texto: 'Se pone resina del color del diente y se endurece con luz.', pieza: { cuelloRes: 1 }, sitio: 'cuello', gesto: 'rellenar', dura: 6.4, camara: 'lado' },
    { titulo: 'Resultado', texto: 'Queda protegido. Hay que cepillar suave y corregir la causa, o puede volver a gastarse.', pieza: { cuelloRes: 0.25 }, sitio: 'cuello', gesto: 'pulir', dura: 4.8, tiempos: { cuelloRes: [1.6, 1.8] }, camara: 'lado' } ] },
  { id: 'cambio', nombre: 'Cambio de una tapadura antigua', resumen: 'Saca una tapadura dañada y la reemplaza por una nueva.', para: d => n(d) >= 4, defecto: 46, defectoNinos: 85, inicio: { amalgama: 1 }, pasos: [
    { titulo: 'Tapadura dañada', texto: 'Con los años se puede quebrar, soltar o tener caries en el borde. Si está buena, no siempre hay que cambiarla.', pieza: { amalgama: 1 }, dura: 2.6 },
    { titulo: 'Retirarla', texto: 'Con anestesia si hace falta, se saca la tapadura y lo que esté dañado debajo.', pieza: { hoyo: 1 }, gesto: 'fresar', dura: 5.4, tiempos: { hoyo: [1.9, 2.3], amalgama: [1.7, 2] } },
    { titulo: 'Poner la nueva', texto: 'Se rellena con resina por capas y se endurece con luz azul.', pieza: { resina: 1 }, gesto: 'rellenar', dura: 6.4 },
    { titulo: 'Resultado', texto: 'Se ajusta la mordida y se pule.', pieza: { resina: 0.2 }, gesto: 'pulir', dura: 4.8, tiempos: { resina: [1.6, 1.8] } } ] },
  { id: 'incrustacion', nombre: 'Incrustación', resumen: 'Pieza hecha a medida para una muela con mucho daño, sin cubrirla entera como una corona.', para: d => permanente(d) && n(d) >= 4, defecto: 46, extra: 'incrustacion', pasos: [
    { titulo: 'Daño grande', texto: 'Falta demasiado diente para una tapadura común, pero todavía queda una buena parte sana.', pieza: { caries: 1 }, dura: 3, tiempos: { caries: [1, 1.7] } },
    { titulo: 'Preparar la muela', texto: 'Con anestesia, se saca lo dañado y se deja una base pareja.', pieza: { rebaje: 0.5 }, gesto: 'fresar', dura: 5.4, tiempos: { rebaje: [1.7, 2.6], caries: [1.7, 1.8] } },
    { titulo: 'Tomar el molde', texto: 'Se toma un molde o un escaneo para fabricarla a medida. Mientras tanto se deja algo provisorio.', pieza: { rebaje: 0.5 }, gesto: 'escanear', dura: 5.2 },
    { titulo: 'Pegar la incrustación', texto: 'Se prueba, se ajusta y se pega.', pieza: { rebaje: 0.5 }, dura: 3.6 },
    { titulo: 'Resultado', texto: 'La muela recupera su forma y conserva lo que estaba sano.', pieza: { rebaje: 0.5 }, dura: 2.2 } ] },
  { id: 'diastema', nombre: 'Cierre de espacio con resina', resumen: 'Junta dos dientes separados agregando material, sin moverlos.', para: d => permanente(d) && n(d) === 1, defecto: 11, extra: 'diastema', pasos: [
    { titulo: 'Espacio entre los dientes', texto: 'Se revisa el tamaño del espacio y la mordida. Si es muy grande, puede convenir ortodoncia.', dura: 2.4 },
    { titulo: 'Agregar resina', texto: 'Se da forma a cada diente con resina de su mismo color y se endurece con luz.', dura: 7.2 },
    { titulo: 'Pulir', texto: 'Se ajustan la forma y el brillo.', dura: 4.6 },
    { titulo: 'Resultado', texto: 'El espacio queda cerrado. La resina se puede manchar o quebrar con los años y se puede reparar.', dura: 2.2, camara: 'boca' } ] },
  { id: 'sonrisa', nombre: 'Carillas en varios dientes', resumen: 'Mejora la forma y el color de los dientes de adelante.', para: permanente, defecto: 11, sinPieza: true, extra: 'sonrisa', pasos: [
    { titulo: 'Evaluación', texto: 'Se toman fotos y se conversa qué te gustaría cambiar. Antes hay que tratar caries y encías.', dura: 2.2 },
    { titulo: 'Diseño y prueba', texto: 'Se diseña la forma nueva y, muchas veces, se puede probar en la boca antes de empezar.', dura: 4 },
    { titulo: 'Preparar los dientes', texto: 'Se pule la cara de adelante. Cuánto se desgasta depende de cada caso, y lo desgastado no se recupera.', dura: 5.8 },
    { titulo: 'Pegar las carillas', texto: 'Se prueban y se pegan una por una. Pueden ser de resina o de porcelana.', dura: 5.4 },
    { titulo: 'Resultado', texto: 'Hay que cuidarlas: no morder cosas duras y usar placa si aprietas los dientes. Con los años puede que haya que cambiarlas.', dura: 2.2, camara: 'boca' } ] },
  { id: 'blancointerno', nombre: 'Blanqueamiento de un diente oscuro', resumen: 'Aclara por dentro un diente que cambió de color después de un golpe o una endodoncia.', para: d => permanente(d) && n(d) <= 3, defecto: 11, extra: 'blancoInterno', inicio: { gris: 1 }, pasos: [
    { titulo: 'Diente oscuro', texto: 'Un diente sin nervio puede oscurecerse. Antes se revisa que la endodoncia esté bien.', pieza: { gris: 1 }, dura: 2.6 },
    { titulo: 'Abrir por detrás', texto: 'Se hace una entrada pequeña por la cara de atrás, donde no se ve.', pieza: { gris: 1 }, dura: 5, camara: 'atras' },
    { titulo: 'Poner el producto', texto: 'Se deja adentro un producto que aclara y se tapa por unos días. Puede necesitar varias sesiones.', pieza: { gris: 0.6 }, dura: 5.8, tiempos: { gris: [3.4, 2] }, camara: 'atras' },
    { titulo: 'Resultado', texto: 'Al llegar al color buscado se cierra con resina. Cuánto aclara depende de cada diente y con el tiempo puede volver a oscurecerse.', pieza: { gris: 0 }, dura: 3.4, tiempos: { gris: [0.8, 2] } } ] },
  { id: 'ajuste', nombre: 'Ajuste de la mordida', resumen: 'Rebaja un punto que choca antes que los demás.', para: d => n(d) >= 4, defecto: 46, defectoNinos: 85, pasos: [
    { titulo: 'Un punto choca primero', texto: 'Al morder un papel de color queda marcado dónde el diente toca de más. Puede doler o gastar.', pieza: { marca: 1 }, dura: 2.8, tiempos: { marca: [0.9, 0.9] } },
    { titulo: 'Rebajar', texto: 'Se pule solo ese punto, muy poco.', pieza: { marca: 0 }, gesto: 'fresar', dura: 5.2, tiempos: { marca: [2, 1.8] } },
    { titulo: 'Resultado', texto: 'La fuerza se reparte mejor entre los dientes. Se vuelve a revisar con el papel.', gesto: 'pulir', dura: 4.8 } ] },

  // ---------- Nervio y raíz ----------
  { id: 'recubrimiento', nombre: 'Protección del nervio', resumen: 'Cuando la caries llegó muy cerca, se pone un material que ayuda a conservar el nervio vivo.', para: () => true, defecto: 46, defectoNinos: 85, extra: 'recubrimiento', pasos: [
    { titulo: 'Caries profunda', texto: 'La caries está muy cerca del nervio, pero todavía se puede intentar salvarlo.', pieza: { vidrio: 1, caries: 1 }, general: VER, dura: 3.6, tiempos: { encia: [0.2, 1], hueso: [0.2, 1], vidrio: [0.6, 1], caries: [1.2, 1.6] }, camara: 'lado' },
    { titulo: 'Sacar la caries', texto: 'Con anestesia, se retira con cuidado para no llegar al nervio.', pieza: { vidrio: 1, hoyo: 1 }, general: VER, gesto: 'fresar', dura: 5.4, tiempos: { hoyo: [1.7, 2.5], caries: [2, 1.8] }, camara: 'lado' },
    { titulo: 'Poner el protector', texto: 'Se coloca un material que protege y ayuda al diente a formar una barrera.', pieza: { vidrio: 1, hoyo: 1 }, general: VER, dura: 4.8, camara: 'lado' },
    { titulo: 'Cerrar y controlar', texto: 'Se tapa y se controla. Si el nervio no se recupera, puede necesitar endodoncia.', pieza: { vidrio: 0.55, resina: 1 }, general: { encia: 0.5, hueso: 0.5 }, gesto: 'rellenar', dura: 6.6, tiempos: { vidrio: [5.6, 0.9], encia: [5.6, 0.9], hueso: [5.6, 0.9] }, camara: 'lado' } ] },
  { id: 'urgencia', nombre: 'Urgencia por dolor de muela', resumen: 'Abre el diente para aliviar el dolor y deja un remedio adentro.', para: () => true, defecto: 46, defectoNinos: 85, pasos: [
    { titulo: 'Nervio inflamado', texto: 'El nervio está inflamado o infectado dentro del diente y la presión causa el dolor.', pieza: { vidrio: 1, nervio: 0.6, caries: 1 }, general: VER, dura: 3.6, tiempos: { encia: [0.2, 1], hueso: [0.2, 1], vidrio: [0.6, 1], caries: [0.8, 1.2], nervio: [1.8, 1.4] }, camara: 'lado' },
    { titulo: 'Abrir el diente', texto: 'Con anestesia, se hace una entrada para bajar la presión.', pieza: { vidrio: 1, nervio: 1, hoyo: 1 }, general: VER, gesto: 'fresar', dura: 5.4, tiempos: { hoyo: [1.7, 2.5], caries: [2, 1.8] }, camara: 'lado' },
    { titulo: 'Poner el remedio', texto: 'Se limpia lo que se pueda y se deja un medicamento adentro.', pieza: { vidrio: 1, nervio: 1.45, hoyo: 1 }, general: VER, gesto: 'medicar', dura: 5, tiempos: { nervio: [1.4, 2] }, camara: 'lado' },
    { titulo: 'Tapar por ahora', texto: 'Se cierra con un material provisorio. Alivia, pero no termina el tratamiento: hay que volver para la endodoncia o lo que indique el doctor.', pieza: { vidrio: 0.6, nervio: 1.45, resina: 1 }, general: { encia: 0.5, hueso: 0.5 }, gesto: 'rellenar', dura: 6.6, tiempos: { vidrio: [5.6, 0.9], encia: [5.6, 0.9], hueso: [5.6, 0.9] }, camara: 'lado' } ] },
  { id: 'retratamiento', nombre: 'Retratamiento de endodoncia', resumen: 'Repite una endodoncia antigua que se volvió a infectar.', para: permanente, defecto: 46, extra: 'lesion', inicio: { nervio: 3 }, pasos: [
    { titulo: 'Volvió la infección', texto: 'A veces quedan bacterias o entran de nuevo, y aparece una infección en la punta de la raíz.', pieza: { vidrio: 1, nervio: 3 }, general: VER, dura: 3.8, tiempos: { encia: [0.2, 1], hueso: [0.2, 1], vidrio: [0.4, 1] }, camara: 'raiz' },
    { titulo: 'Sacar el relleno antiguo', texto: 'Se abre el diente y se retira el material que había en los conductos.', pieza: { vidrio: 1, nervio: 2, hoyo: 1 }, general: VER, gesto: 'fresar', dura: 6, tiempos: { hoyo: [1.7, 2], nervio: [3, 2.6] }, camara: 'raiz' },
    { titulo: 'Limpiar de nuevo', texto: 'Se vuelven a limpiar los conductos. Puede necesitar más de una sesión con remedio adentro.', pieza: { vidrio: 1, nervio: 2, hoyo: 1 }, general: VER, gesto: 'limar', dura: 7, camara: 'raiz' },
    { titulo: 'Sellar', texto: 'Se rellenan otra vez, bien sellados.', pieza: { vidrio: 1, nervio: 3, hoyo: 1 }, general: VER, gesto: 'conos', dura: 5, tiempos: { nervio: [2.2, 2] }, camara: 'raiz' },
    { titulo: 'Cerrar y controlar', texto: 'Se reconstruye el diente y se controla con radiografías. El hueso puede tardar meses en sanar.', pieza: { vidrio: 0.6, nervio: 3, resina: 1 }, general: MEDIO, gesto: 'rellenar', dura: 6.6, tiempos: { vidrio: [5.6, 0.9], encia: [5.6, 0.9], hueso: [5.6, 0.9] }, camara: 'raiz' } ] },
  { id: 'apical', nombre: 'Cirugía de la punta de la raíz', resumen: 'Saca la infección de la punta de la raíz cuando la endodoncia no fue suficiente.', para: d => permanente(d) && n(d) <= 6, defecto: 45, extra: 'apical', inicio: { ver: 0 }, pasos: [
    { titulo: 'Infección en la punta', texto: 'La infección sigue en la punta de la raíz a pesar de la endodoncia.', pieza: { ver: 0 }, general: MEDIO, dura: 3, tiempos: { encia: [0.2, 1], hueso: [0.2, 1] }, camara: 'raiz' },
    { titulo: 'Llegar a la raíz', texto: 'Con anestesia, se levanta la encía y se abre una ventana pequeña en el hueso.', pieza: { ver: 0 }, general: MEDIO, dura: 5, camara: 'raiz' },
    { titulo: 'Sacar la punta', texto: 'Se corta la punta de la raíz y se retira junto con la infección.', pieza: { ver: 0 }, general: MEDIO, dura: 5.8, camara: 'raiz' },
    { titulo: 'Sellar', texto: 'Se sella la raíz por ese lado para que no vuelvan a entrar bacterias.', pieza: { ver: 0 }, general: MEDIO, dura: 4, camara: 'raiz' },
    { titulo: 'Cicatrización', texto: 'Se cierra con puntos. El hueso se va rellenando en los meses siguientes y se controla con radiografías.', pieza: { ver: 0 }, general: { encia: 0.7, hueso: 0.6 }, dura: 3, camara: 'raiz' } ] },

  // ---------- Coronas y puentes ----------
  { id: 'perno', nombre: 'Perno, muñón y corona', resumen: 'Reconstruye un diente con endodoncia que quedó con muy poca estructura.', para: permanente, defecto: 45, extra: 'perno', inicio: { rebaje: 0.95, nervio: 3 }, pasos: [
    { titulo: 'Queda poco diente', texto: 'La raíz está buena y tiene endodoncia, pero falta casi toda la parte de arriba.', pieza: { rebaje: 0.95, vidrio: 0.8, nervio: 3 }, general: VER, dura: 2.8, tiempos: { vidrio: [0.5, 1], encia: [0.2, 1], hueso: [0.2, 1] }, camara: 'lado' },
    { titulo: 'Poner el perno', texto: 'Se hace espacio en el conducto y se pega un perno, casi siempre de fibra. No va en el hueso.', pieza: { rebaje: 0.95, vidrio: 0.8, nervio: 3 }, general: VER, dura: 4.6, camara: 'lado' },
    { titulo: 'Reconstruir el muñón', texto: 'Alrededor del perno se arma con resina la base que va a sostener la corona.', pieza: { rebaje: 0.95, vidrio: 0.6, nervio: 3 }, general: MEDIO, dura: 6.4, camara: 'lado' },
    { titulo: 'Colocar la corona', texto: 'Se toma un molde, se fabrica la corona a medida y se pega.', pieza: { rebaje: 0.95, vidrio: 0.6, nervio: 3, corona: 1, coronaLejos: 0 }, general: { encia: 0.5, hueso: 0.5 }, gesto: 'bajarCorona', dura: 3.6, camara: 'lado' },
    { titulo: 'Resultado', texto: 'El diente vuelve a funcionar. Es más frágil que uno sano, así que necesita controles.', pieza: { rebaje: 0.95, corona: 1, coronaLejos: 0 }, dura: 2.2, tiempos: { vidrio: [0, 0.4] } } ] },
  { id: 'recementar', nombre: 'Volver a pegar una corona', resumen: 'Limpia y vuelve a pegar una corona que se soltó.', para: permanente, defecto: 46, inicio: { tallado: 1, corona: 1, coronaLejos: 0 }, pasos: [
    { titulo: 'Corona suelta', texto: 'Guárdala y tráela. Se revisa si el diente y la corona están buenos; si hay caries o fractura, puede necesitar otra cosa.', pieza: { tallado: 1, corona: 0, coronaLejos: 18 }, dura: 3.2, tiempos: { coronaLejos: [0.8, 1.6], corona: [2, 0.5] } },
    { titulo: 'Limpiar', texto: 'Se saca el pegamento antiguo del diente y de la corona.', pieza: { tallado: 1 }, gesto: 'pulir', dura: 4.8 },
    { titulo: 'Pegar', texto: 'Se prueba, se pone pegamento nuevo y se ajusta la mordida.', pieza: { tallado: 1, corona: 1, coronaLejos: 0 }, gesto: 'bajarCorona', dura: 3.6 },
    { titulo: 'Resultado', texto: 'Evita comer duro o pegajoso el tiempo que te indiquen.', pieza: { tallado: 1, corona: 1, coronaLejos: 0 }, dura: 2.2 } ] },
  { id: 'maryland', nombre: 'Puente Maryland (pegado)', resumen: 'Reemplaza un diente de adelante pegándose por detrás a los vecinos, casi sin desgastarlos.', para: d => permanente(d) && n(d) <= 2, defecto: 12, extra: 'maryland', inicio: FALTA, pasos: [
    { titulo: 'Falta un diente', texto: 'Los dientes de al lado están sanos y conviene no desgastarlos.', pieza: FALTA, dura: 2.2 },
    { titulo: 'Tomar el molde', texto: 'Se prepara apenas la cara de atrás de los vecinos y se toma un molde o un escaneo.', pieza: FALTA, gesto: 'escanear', dura: 5.2, camara: 'atras' },
    { titulo: 'Pegar el puente', texto: 'El diente nuevo lleva aletas finas que se pegan por detrás de los vecinos y se fijan con luz.', pieza: { ...FALTA, corona: 1, coronaLejos: 0 }, dura: 6.4, camara: 'atras' },
    { titulo: 'Resultado', texto: 'Por delante no se ven las aletas. Se puede despegar si muerdes cosas duras; si pasa, se vuelve a pegar.', pieza: { ...FALTA, corona: 1, coronaLejos: 0 }, dura: 2.2, camara: 'boca' } ] },

  // ---------- Prótesis ----------
  { id: 'total', nombre: 'Prótesis total', resumen: 'Reemplaza todos los dientes con una prótesis que se saca.', para: permanente, defecto: 41, sinPieza: true, protesis: 'total', pasos: [
    { titulo: 'Sin dientes', texto: 'Cuesta masticar y hablar, y los labios pierden apoyo. Aquí se muestra la de abajo; la de arriba se hace igual y además cubre el paladar.', dura: 2.6, camara: 'arco' },
    MOLDE('Se copia la forma de la encía y se registra cómo cierra la boca.'),
    { titulo: 'Prueba', texto: 'Antes de terminarla se prueban los dientes para ver la forma, el color y la mordida.', general: { protesis: 1, protesisLejos: 19, vuelco: 0.3 }, gesto: 'mostrarProtesis', dura: 6, camara: 'arcoFrente' },
    { titulo: 'Colocación', texto: 'Se apoya en la encía. La de abajo suele moverse más que la de arriba.', general: { protesis: 1, protesisLejos: 0 }, gesto: 'ponerProtesis', dura: 3.6, camara: 'arcoFrente' },
    { titulo: 'Resultado y cuidados', texto: 'Hay que acostumbrarse y volver para los ajustes. Se saca para lavarla y, en general, para dormir.', general: { protesis: 1, protesisLejos: 0 }, dura: 2.4, camara: 'boca' } ] },
  { id: 'metalica', nombre: 'Prótesis con base metálica', resumen: 'Prótesis removible con un armazón de metal, más delgada y firme.', para: permanente, defecto: 41, sinPieza: true, protesis: 'metalica', pasos: [
    { titulo: 'Faltan dientes', texto: 'Quedan dientes firmes que pueden ayudar a sujetarla.', dura: 2.4, camara: 'arco' },
    MOLDE('Se preparan pequeños apoyos en los dientes y se toma un molde para el armazón.'),
    { titulo: 'El armazón de metal', texto: 'Una barra delgada une los dos lados y los ganchos se toman de los dientes. La parte rosada solo va donde faltan.', general: { protesis: 1, protesisLejos: 19, vuelco: 0.3 }, gesto: 'mostrarProtesis', dura: 6, camara: 'arcoFrente' },
    { titulo: 'Colocación', texto: 'Entra derecho y queda apoyada en los dientes y la encía.', general: { protesis: 1, protesisLejos: 0 }, gesto: 'ponerProtesis', dura: 3.4, camara: 'arco' },
    { titulo: 'Resultado y cuidados', texto: 'Ocupa menos espacio que la de acrílico. Se saca para lavarla y hay que cuidar mucho los dientes que la sujetan.', general: { protesis: 1, protesisLejos: 0 }, dura: 2.6, camara: 'arcoFrente' } ] },
  { id: 'cucharita', nombre: 'Prótesis pequeña (cucharita)', resumen: 'Reemplaza de uno a tres dientes con una placa pequeña que se saca.', para: permanente, defecto: 41, sinPieza: true, protesis: 'cucharita', pasos: [
    { titulo: 'Falta un diente', texto: 'Sirve como solución económica o provisoria. En este ejemplo falta uno de adelante.', dura: 2.4, camara: 'arcoFrente' },
    MOLDE('Se copia la forma de los dientes y la encía.'),
    { titulo: 'Cómo es', texto: 'Lleva el diente unido a una base pequeña que queda por dentro.', general: { protesis: 1, protesisLejos: 19, vuelco: 0.3 }, gesto: 'mostrarProtesis', dura: 6, camara: 'arcoFrente' },
    { titulo: 'Colocación', texto: 'Se pone y se saca con los dedos.', general: { protesis: 1, protesisLejos: 0 }, gesto: 'ponerProtesis', dura: 3.4, camara: 'arcoFrente' },
    { titulo: 'Resultado y cuidados', texto: 'Se saca para comer cosas duras, lavarla y dormir. Como es pequeña, cuida de no tragarla ni perderla.', general: { protesis: 1, protesisLejos: 0 }, dura: 2.4, camara: 'boca' } ] },
  { id: 'rebasado', nombre: 'Rebasado de prótesis', resumen: 'Rellena por dentro una prótesis que quedó suelta.', para: permanente, defecto: 41, sinPieza: true, protesis: 'total', general: { protesis: 1, protesisLejos: 0 }, pasos: [
    { titulo: 'Prótesis suelta', texto: 'Con el tiempo la encía y el hueso cambian, y la prótesis empieza a moverse o a doler.', general: { protesis: 1, protesisLejos: 0 }, gesto: 'moverProtesis', dura: 5, camara: 'arcoFrente' },
    { titulo: 'Material nuevo por dentro', texto: 'Se limpia y se pone material nuevo en la parte que toca la encía.', general: { protesis: 1, protesisLejos: 26, vuelco: -1.6, capa: 1 }, gesto: 'ponerCapa', dura: 7, tiempos: { capa: [1.2, 0.2] }, camara: 'arcoFrente' },
    { titulo: 'Copiar la encía', texto: 'Se pone en la boca para que tome la forma actual. Según el caso, se termina en la consulta o en el laboratorio.', general: { protesis: 1, protesisLejos: 0, capa: 1 }, gesto: 'ponerProtesis', dura: 3.8, camara: 'arcoFrente' },
    { titulo: 'Resultado', texto: 'Vuelve a calzar mejor. Si está muy gastada o quebrada, puede convenir una nueva.', general: { protesis: 1, protesisLejos: 0, capa: 1 }, dura: 2.2, camara: 'arcoFrente' } ] },
  { id: 'hibrida', nombre: 'Prótesis fija sobre implantes (All on 4 o 6)', resumen: 'Todos los dientes de un arco, atornillados a cuatro o seis implantes.', para: permanente, defecto: 41, sinPieza: true, protesis: 'hibrida', pasos: [
    { titulo: 'Sin dientes', texto: 'Se estudia el hueso con un scanner y se planifica dónde va cada implante.', dura: 2.4, camara: 'arco' },
    { titulo: 'Colocar los implantes', texto: 'Con anestesia se ponen los implantes. Aquí se muestran cuatro; pueden ser seis, según el hueso.', pilares: { implante: 1, implanteLejos: 0 }, general: { encia: 0.3, hueso: 0.3 }, gesto: 'ponerImplantes', dura: 8.6, tiempos: { encia: [0.2, 0.9], hueso: [0.2, 0.9] }, camara: 'arcoFrente' },
    { titulo: 'Poner los pilares', texto: 'Se atornillan las piezas que van a recibir la prótesis. A veces se deja una provisoria mientras el hueso se une al implante.', pilares: { implante: 1, implanteLejos: 0 }, general: { encia: 0.6, hueso: 0.5, anclas: 1 }, gesto: 'ponerAnclas', dura: 5.6, camara: 'arcoFrente' },
    { titulo: 'La prótesis', texto: 'Es una sola pieza con todos los dientes. No necesita cubrir el paladar.', pilares: { implante: 1, implanteLejos: 0 }, general: { anclas: 1, protesis: 1, protesisLejos: 19, vuelco: 0.3 }, gesto: 'mostrarProtesis', dura: 6, camara: 'arcoFrente' },
    { titulo: 'Atornillar', texto: 'Se fija con tornillos y los agujeros se tapan con resina.', pilares: { implante: 1, implanteLejos: 0 }, general: { anclas: 1, protesis: 1, protesisLejos: 0, capa: 1 }, gesto: 'atornillarProtesis', dura: 7.4, tiempos: { protesisLejos: [0, 0.6], vuelco: [0, 0.5], capa: [6.4, 0.2] }, camara: 'arcoFrente' },
    { titulo: 'Resultado y cuidados', texto: 'Queda fija: no se saca en la casa. Se limpia por debajo con cepillo e irrigador, y el dentista la retira para limpiarla en los controles.', pilares: { implante: 1, implanteLejos: 0 }, general: { anclas: 1, protesis: 1, protesisLejos: 0, capa: 1 }, dura: 2.6, camara: 'boca' } ] },

  // ---------- Encías ----------
  { id: 'raspado', nombre: 'Limpieza profunda (raspado)', resumen: 'Saca el sarro de debajo de la encía cuando hay periodontitis.', para: d => permanente(d) && n(d) >= 2 && n(d) <= 7, defecto: 45, extra: 'raspado', general: { inflamada: 1 }, pasos: [
    { titulo: 'Periodontitis', texto: 'El sarro bajó por la raíz. La encía se inflama y se va perdiendo el hueso que sujeta el diente.', general: { inflamada: 1, encia: 0.42 }, dura: 3.4, tiempos: { encia: [0.6, 1.4], inflamada: [0, 0.4] }, camara: 'lado' },
    { titulo: 'Raspar la raíz', texto: 'Con anestesia, se saca el sarro de debajo de la encía. Suele hacerse por sectores, en varias sesiones.', general: { inflamada: 1, encia: 0.42 }, dura: 7.6, camara: 'lado' },
    { titulo: 'Alisar', texto: 'Se deja la raíz lisa para que la encía se vuelva a pegar mejor.', general: { inflamada: 0.6, encia: 0.42 }, dura: 5.4, camara: 'lado' },
    { titulo: 'Resultado', texto: 'La encía se desinflama y puede verse más baja. El hueso perdido en general no vuelve, por eso son clave los controles y la higiene.', general: { encia: 1 }, dura: 3.4, tiempos: { inflamada: [0.6, 2], encia: [0.4, 1.2] }, camara: 'lado' } ] },
  { id: 'gingivectomia', nombre: 'Recorte de encía', resumen: 'Quita el exceso de encía que cubre los dientes.', para: permanente, defecto: 11, sinPieza: true, extra: 'gingivectomia', pasos: [
    { titulo: 'Encía de más', texto: 'La encía tapa parte del diente. Puede ser por inflamación, por remedios o por la forma de cada persona.', dura: 2.4 },
    { titulo: 'Recortar', texto: 'Con anestesia, se marca y se recorta el borde. A veces también hay que retocar el hueso.', dura: 6.6 },
    { titulo: 'Resultado', texto: 'Los dientes se ven más largos. La encía sana en las semanas siguientes.', dura: 2.4, camara: 'boca' } ] },
  { id: 'injertoencia', nombre: 'Injerto de encía', resumen: 'Cubre una raíz que quedó a la vista porque la encía bajó.', para: d => permanente(d) && n(d) <= 6, defecto: 33, extra: 'injertoEncia', pasos: [
    { titulo: 'La encía bajó', texto: 'La raíz quedó a la vista. Puede doler con el frío y gastarse más fácil.', dura: 2.4, camara: 'lado' },
    { titulo: 'Colocar el injerto', texto: 'Con anestesia, se pone un pedacito de encía, casi siempre del paladar, y se fija con puntos.', dura: 4.8, camara: 'lado' },
    { titulo: 'Cicatrización', texto: 'El injerto se une a la encía. Hay que cuidar la zona y no cepillarla hasta que te digan.', dura: 4, camara: 'lado' },
    { titulo: 'Resultado', texto: 'La encía queda más gruesa y firme. Cuánto cubre depende de cada caso.', dura: 2.2, camara: 'lado' } ] },
  { id: 'absceso', nombre: 'Drenaje de un absceso', resumen: 'Abre y limpia una infección con pus para aliviar el dolor.', para: () => true, defecto: 46, defectoNinos: 85, extra: 'absceso', pasos: [
    { titulo: 'Infección con pus', texto: 'La encía se hincha y duele. Si tienes fiebre, hinchazón en la cara o te cuesta tragar o respirar, anda de inmediato a un servicio de urgencia.', dura: 3.2, camara: 'lado' },
    { titulo: 'Drenar', texto: 'Con anestesia, se hace un corte pequeño para que salga el pus y baje la presión.', dura: 6, camara: 'lado' },
    { titulo: 'Tratar la causa', texto: 'Alivia, pero falta tratar el origen: puede necesitar endodoncia, limpieza profunda o extracción. Los antibióticos solo se toman si el doctor los indica.', dura: 3, camara: 'lado' } ] },
  { id: 'frenillo', nombre: 'Frenectomía', resumen: 'Suelta un frenillo que tira de la encía o separa los dientes.', para: permanente, defecto: 11, sinPieza: true, extra: 'frenillo', pasos: [
    { titulo: 'Frenillo muy bajo', texto: 'Es la tira que une el labio con la encía. Si llega muy abajo, puede separar los dientes o tirar de la encía.', dura: 2.6 },
    { titulo: 'Soltarlo', texto: 'Con anestesia, se corta y se libera. Es una cirugía corta.', dura: 4.6 },
    { titulo: 'Puntos', texto: 'Se cierra con algunos puntos.', dura: 4.4 },
    { titulo: 'Resultado', texto: 'El frenillo queda más arriba. Si había un espacio entre los dientes, muchas veces se cierra con ortodoncia.', dura: 2.2, camara: 'boca' } ] },

  // ---------- Cirugía e implantes ----------
  { id: 'exocompleja', nombre: 'Extracción por partes', resumen: 'Para muelas quebradas o con raíces difíciles.', para: d => permanente(d) && n(d) >= 4, defecto: 46, extra: 'exoCompleja', pasos: [
    { titulo: 'Muela difícil de sacar', texto: 'Está quebrada, tiene raíces separadas o muy firmes. Sacarla entera puede dañar el hueso.', pieza: { rebaje: 0.62, caries: 1 }, general: MEDIO, dura: 3, tiempos: { rebaje: [0.8, 1.2], caries: [0.8, 1.4] }, camara: 'lado' },
    { titulo: 'Dividir', texto: 'Con anestesia, se corta en partes para que salga con menos fuerza.', pieza: { rebaje: 0.62, caries: 1 }, general: MEDIO, dura: 5, camara: 'lado' },
    { titulo: 'Sacar cada parte', texto: 'Se retira una raíz a la vez. Se siente presión, no dolor.', pieza: { rebaje: 0.62 }, general: MEDIO, dura: 5.6, camara: 'lado' },
    { titulo: 'Puntos', texto: 'Se limpia la herida y se cierra con puntos. Muerde la gasa el tiempo que te indiquen.', pieza: { ver: 0 }, dura: 4.8 },
    { titulo: 'Cicatrización', texto: 'Los primeros días puede doler e hincharse. No fumes, no uses bombilla y sigue las indicaciones.', pieza: { ver: 0 }, dura: 3 } ] },
  { id: 'juicio', nombre: 'Muela del juicio atrapada', resumen: 'Saca una muela del juicio que no tiene espacio para salir.', para: d => permanente(d) && n(d) === 8, defecto: 48, extra: 'juicio', inicio: { ver: 0 }, pasos: [
    { titulo: 'Muela atrapada', texto: 'Está acostada bajo la encía y empuja a la muela de al lado. Puede doler, infectarse o no dar molestias.', pieza: { ver: 0 }, general: { encia: 0.1, hueso: 0.24 }, dura: 5, tiempos: { encia: [0.2, 1], hueso: [0.2, 1] }, camara: 'lado' },
    { titulo: 'Llegar a la muela', texto: 'Con anestesia, se abre la encía y, si hace falta, se saca un poco de hueso.', pieza: { ver: 0 }, general: { encia: 0.1, hueso: 0.24 }, dura: 7, camara: 'lado' },
    { titulo: 'Dividirla', texto: 'Muchas veces se corta en partes para sacarla por una abertura más chica.', pieza: { ver: 0 }, general: { encia: 0.1, hueso: 0.24 }, dura: 5, camara: 'lado' },
    { titulo: 'Retirarla', texto: 'Primero sale la corona y después las raíces.', pieza: { ver: 0 }, general: { encia: 0.1, hueso: 0.24 }, dura: 5.4, camara: 'lado' },
    { titulo: 'Puntos', texto: 'Se limpia y se cierra con puntos.', pieza: { ver: 0 }, dura: 5 },
    { titulo: 'Recuperación', texto: 'Es normal la hinchazón por unos días. Si el dolor aumenta, hay fiebre, no para de sangrar o el labio sigue dormido, avisa a la clínica.', pieza: { ver: 0 }, dura: 2.6 } ] },
  { id: 'alveolitis', nombre: 'Dolor después de una extracción', resumen: 'Limpia y protege la herida cuando se perdió el coágulo (alveolitis).', para: permanente, defecto: 46, extra: 'alveolitis', inicio: { ver: 0 }, pasos: [
    { titulo: 'Se perdió el coágulo', texto: 'El hueso quedó expuesto y duele bastante, muchas veces unos días después de la extracción.', pieza: { ver: 0 }, dura: 2.6 },
    { titulo: 'Lavar', texto: 'Se lava la herida con suavidad para sacar restos.', pieza: { ver: 0 }, dura: 5 },
    { titulo: 'Poner la curación', texto: 'Se deja un remedio que calma el dolor. Puede haber que cambiarlo.', pieza: { ver: 0 }, dura: 4.6 },
    { titulo: 'Cicatrización', texto: 'El dolor va bajando y la encía se cierra. No fumes y sigue las indicaciones.', pieza: { ver: 0 }, dura: 3.4 } ] },
  { id: 'injertohueso', nombre: 'Injerto de hueso', resumen: 'Rellena una zona donde falta hueso, muchas veces para poder poner un implante.', para: d => permanente(d) && n(d) <= 7, defecto: 46, extra: 'injertoHueso', inicio: { ver: 0 }, pasos: [
    { titulo: 'Falta hueso', texto: 'Después de perder un diente, el hueso se achica y puede no alcanzar para un implante.', pieza: { ver: 0 }, general: { encia: 0.22 }, dura: 2.8, tiempos: { encia: [0.4, 1] }, camara: 'lado' },
    { titulo: 'Poner el injerto', texto: 'Con anestesia, se rellena con granitos de hueso o de un material parecido.', pieza: { ver: 0 }, general: { encia: 0.22 }, dura: 5.4, camara: 'lado' },
    { titulo: 'Cubrir con una membrana', texto: 'Una lámina protege el injerto mientras se forma el hueso.', pieza: { ver: 0 }, general: { encia: 0.3 }, dura: 3.8, camara: 'lado' },
    { titulo: 'Cerrar', texto: 'Se cierra la encía con puntos.', pieza: { ver: 0 }, general: { encia: 0.6 }, dura: 4.6, camara: 'lado' },
    { titulo: 'Hueso nuevo', texto: 'Suele tomar varios meses. Después se controla con scanner para ver si alcanza para el implante.', pieza: { ver: 0 }, general: { encia: 0.3 }, dura: 4.4, tiempos: { encia: [0.8, 1.6] }, camara: 'lado' } ] },
  { id: 'seno', nombre: 'Elevación de seno maxilar', resumen: 'Gana altura de hueso arriba, en la zona de las muelas, para poner un implante.', para: d => [15, 16, 17, 25, 26, 27].includes(d), defecto: 16, extra: 'seno', inicio: FALTA, pasos: [
    { titulo: 'Poco hueso arriba', texto: 'Sobre las muelas de arriba hay una cavidad con aire, el seno maxilar. Si está muy cerca, no hay hueso suficiente.', pieza: FALTA, general: VER, dura: 3.2, tiempos: { encia: [0.2, 1], hueso: [0.2, 1] }, camara: 'lado' },
    { titulo: 'Levantar la membrana', texto: 'Con anestesia, se levanta con cuidado la membrana que cubre el seno.', pieza: { ver: 0 }, general: VER, dura: 5.4, camara: 'lado' },
    { titulo: 'Rellenar con injerto', texto: 'El espacio que queda debajo se rellena con hueso o un material parecido.', pieza: { ver: 0 }, general: VER, dura: 5, camara: 'lado' },
    { titulo: 'Implante', texto: 'Se pone en la misma cirugía o meses después, según cuánto hueso había. Evita sonarte fuerte el tiempo que te indiquen.', pieza: { ...IMPL, cicatriz: 1 }, general: VER, gesto: 'atornillar', dura: 6.6, camara: 'lado' } ] },
  { id: 'puenteimplantes', nombre: 'Puente sobre implantes', resumen: 'Dos implantes sostienen tres dientes seguidos.', para: d => permanente(d) && n(d) >= 2 && n(d) <= 6, defecto: 45, inicio: FALTA, inicioVecinas: FALTA, pasos: [
    { titulo: 'Faltan varios dientes seguidos', texto: 'No hace falta un implante por cada diente.', pieza: FALTA, vecinas: FALTA, dura: 2.2 },
    { titulo: 'Colocar los implantes', texto: 'Con anestesia, se ponen dos implantes en el hueso, uno a cada lado.', pieza: FALTA, vecinas: IMPL, general: VER, gesto: 'ponerImplantes', dura: 5.4, tiempos: { encia: [0.2, 0.8], hueso: [0.2, 0.8], cicatriz: [0.4, 0.6] }, camara: 'lado' },
    { titulo: 'Unión con el hueso', texto: 'Suele tomar algunos meses; el doctor indica cuánto.', pieza: FALTA, vecinas: { ...IMPL, union: 1 }, general: VER, dura: 3, tiempos: { union: [0.6, 1.8] }, camara: 'lado' },
    { titulo: 'Poner el puente', texto: 'Se conectan los pilares y se coloca el puente de tres dientes, atornillado o pegado.', pieza: { ...FALTA, corona: 1, coronaLejos: 0 }, vecinas: CON_CORONA, general: MEDIO, gesto: 'bajarCorona', dura: 3.6, tiempos: { pilar: [0, 0.1], pilarLejos: [0, 0.5], union: [0, 0.4] }, camara: 'lado' },
    { titulo: 'Resultado', texto: 'Queda fijo. Hay que limpiar por debajo y mantener los controles.', pieza: { ...FALTA, corona: 1, coronaLejos: 0 }, vecinas: CON_CORONA, dura: 2.2, camara: 'boca' } ] },
  { id: 'periimplante', nombre: 'Infección alrededor de un implante', resumen: 'Limpia un implante con la encía inflamada o pérdida de hueso.', para: permanente, defecto: 46, extra: 'periimplante', inicio: CON_CORONA, pasos: [
    { titulo: 'Implante con infección', texto: 'Se junta sarro, la encía sangra y se puede ir perdiendo el hueso que sujeta el implante.', pieza: CON_CORONA, general: { inflamada: 1, encia: 0.35 }, dura: 3.2, camara: 'lado' },
    { titulo: 'Limpiar', texto: 'Se limpia la superficie con instrumentos que no la dañan. Si está avanzado, puede necesitar cirugía.', pieza: CON_CORONA, general: { inflamada: 1, encia: 0.35 }, dura: 7, camara: 'lado' },
    { titulo: 'Resultado y controles', texto: 'La encía se desinflama. El hueso perdido no siempre se recupera, por eso los implantes también necesitan controles.', pieza: CON_CORONA, dura: 3.4, tiempos: { inflamada: [0.5, 2], encia: [0.5, 1.2] }, camara: 'lado' } ] },
  { id: 'ferula', nombre: 'Diente suelto por un golpe (férula)', resumen: 'Devuelve el diente a su lugar y lo sujeta a los vecinos mientras sana.', para: d => permanente(d) && n(d) <= 3, defecto: 11, extra: 'ferula', pasos: [
    { titulo: 'Diente golpeado', texto: 'Quedó suelto o corrido. Si se salió entero: tómalo por la corona, guárdalo en leche y ven de inmediato. El tiempo importa mucho.', pieza: { sangre: 0.6 }, dura: 3.6 },
    { titulo: 'Volverlo a su lugar', texto: 'Con anestesia, se acomoda con cuidado y se controla con radiografía.', dura: 3.6 },
    { titulo: 'Sujetarlo', texto: 'Se pega un alambre delgado a los dientes de al lado para que no se mueva.', dura: 7.2 },
    { titulo: 'Controles', texto: 'La férula se usa el tiempo que indique el doctor. El nervio puede dañarse más adelante, así que hay que controlarlo.', dura: 2.2 } ] },

  // ---------- Ortodoncia y placas ----------
  { id: 'alineadores', nombre: 'Alineadores transparentes', resumen: 'Placas que se cambian cada cierto tiempo y van ordenando los dientes.', para: permanente, defecto: 11, sinPieza: true, extra: 'alineadores', pasos: [
    { titulo: 'Dientes desordenados', texto: 'Se revisa si los alineadores sirven para tu caso. Algunos necesitan brackets.', dura: 2.4 },
    { titulo: 'Escaneo', texto: 'Se escanea la boca y se planifica el movimiento por etapas.', gesto: 'escanear', dura: 5.2 },
    { titulo: 'Las placas', texto: 'Cada placa mueve los dientes un poco. A veces se pegan puntitos de resina para ayudar.', dura: 3.8 },
    { titulo: 'Avance', texto: 'Se cambian según lo que indique el ortodoncista. Solo funcionan si se usan casi todo el día.', dura: 7.4 },
    { titulo: 'Resultado', texto: 'Al terminar se usa contención para que los dientes no se devuelvan. Es un ejemplo: el resultado depende de cada persona.', dura: 2.2, camara: 'boca' } ] },
  { id: 'contencionfija', nombre: 'Contención fija', resumen: 'Alambre pegado por detrás para que los dientes no se vuelvan a mover.', para: permanente, defecto: 41, sinPieza: true, extra: 'contencionFija', pasos: [
    { titulo: 'Por qué se usa', texto: 'Después de la ortodoncia los dientes tienden a volver a su lugar anterior.', dura: 4.2 },
    { titulo: 'Pegar el alambre', texto: 'Se pega por detrás con pequeños puntos de resina. No se ve al sonreír.', dura: 7.4, camara: 'atras' },
    { titulo: 'Cuidados', texto: 'Se limpia con cepillo interdental o seda especial. Si se despega, avisa pronto: los dientes se pueden mover en pocos días.', dura: 2.4, camara: 'atras' } ] },
  { id: 'contencionplaca', nombre: 'Contención transparente', resumen: 'Placa que se saca y mantiene los dientes en su lugar.', para: permanente, defecto: 11, sinPieza: true, extra: 'contencionPlaca', pasos: [
    { titulo: 'Por qué se usa', texto: 'Sin contención los dientes se pueden volver a mover.', dura: 4 },
    { titulo: 'La placa', texto: 'Se hace a medida y calza justo sobre los dientes.', dura: 4 },
    { titulo: 'Cuidados', texto: 'Úsala las horas que te indiquen. Se lava con agua fría: la caliente la deforma. Guárdala siempre en su caja.', dura: 2.2, camara: 'boca' } ] },
  { id: 'disyuntor', nombre: 'Expansor del paladar (disyuntor)', resumen: 'Ensancha de a poco el arco de arriba cuando es muy angosto.', para: permanente, defecto: 11, sinPieza: true, extra: 'disyuntor', pasos: [
    { titulo: 'Arco angosto', texto: 'No hay espacio para todos los dientes o la mordida queda cruzada. Se usa sobre todo en niños y adolescentes.', dura: 2.4, camara: 'arco' },
    { titulo: 'Colocar el aparato', texto: 'Se pega a las muelas con bandas de metal.', dura: 4, camara: 'arco' },
    { titulo: 'Activar el tornillo', texto: 'Se gira un poquito en la casa, como indique el ortodoncista. Es normal que se separen los dientes de adelante.', dura: 6, camara: 'arco' },
    { titulo: 'Se forma hueso', texto: 'El aparato se deja quieto unos meses para que se forme hueso, y el espacio de adelante se va cerrando.', dura: 4, camara: 'arco' },
    { titulo: 'Resultado', texto: 'Se retira y casi siempre se sigue con otra etapa de ortodoncia.', dura: 3, camara: 'arco' } ] },
  { id: 'microtornillo', nombre: 'Microtornillo de ortodoncia', resumen: 'Tornillo pequeño y temporal que ayuda a mover un diente.', para: d => permanente(d) && n(d) === 5, defecto: 15, extra: 'microtornillo', pasos: [
    { titulo: 'Un diente que mover', texto: 'En este ejemplo hay un espacio y hay que llevar el colmillo hacia atrás sin mover las muelas.', dura: 2.4, camara: 'lado' },
    { titulo: 'Poner el tornillo', texto: 'Con un poco de anestesia, se pone en el hueso, entre las raíces. Es rápido.', dura: 5, camara: 'lado' },
    { titulo: 'Mover el diente', texto: 'Un elástico o resorte tira desde el tornillo durante varios meses.', dura: 5.6, camara: 'lado' },
    { titulo: 'Retirarlo', texto: 'Al terminar se saca y la encía se cierra sola. Mientras lo tengas, límpialo bien; si se suelta, avisa.', dura: 3.2, camara: 'lado' } ] },
  { id: 'mantenedor', nombre: 'Mantenedor de espacio', resumen: 'Guarda el lugar cuando un diente de leche se pierde antes de tiempo.', para: d => d > 50 && n(d) === 4, defecto: 84, defectoNinos: 84, extra: 'mantenedor', inicio: FALTA, pasos: [
    { titulo: 'Se perdió antes de tiempo', texto: 'Los dientes de al lado se corren y le quitan espacio al definitivo que viene.', pieza: FALTA, dura: 4 },
    { titulo: 'Poner el mantenedor', texto: 'Una banda se pega a la muela y un alambre guarda el espacio.', pieza: FALTA, dura: 4 },
    { titulo: 'Controles', texto: 'Se deja hasta que sale el diente definitivo. Hay que evitar dulces pegajosos y avisar si se suelta.', pieza: FALTA, dura: 2.2 } ] },
  { id: 'bruxismo', nombre: 'Placa para apretar los dientes (bruxismo)', resumen: 'Protege los dientes cuando se aprietan o rechinan, sobre todo al dormir.', para: permanente, defecto: 11, sinPieza: true, extra: 'bruxismo', pasos: [
    { titulo: 'Apretar gasta', texto: 'Muchas personas aprietan o rechinan sin darse cuenta. Se gastan los dientes y puede doler la mandíbula o la cabeza.', dura: 5.4, camara: 'boca' },
    { titulo: 'Escaneo o molde', texto: 'Se toma la forma de los dientes para hacerla a medida.', gesto: 'escanear', dura: 5.2 },
    { titulo: 'La placa', texto: 'Es firme y lisa. Se ajusta en la consulta para que todos los dientes toquen parejo.', dura: 3.8 },
    { titulo: 'Cómo ayuda', texto: 'Los dientes tocan la placa y no entre ellos. Protege, pero no cura el hábito. Llévala a los controles para ajustarla.', dura: 5, camara: 'boca' } ] },
]
export const MAS: Procedimiento[] = LISTA.map(p => ({ ...p, busca: nada }))
