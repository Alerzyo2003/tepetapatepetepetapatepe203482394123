// Un diente del modelo: su forma, sus capas y cómo se ve en cada momento
import * as THREE from 'three'
import { cuerpo, pilar, triangulos } from './implante'
import { hundido, llevar, mucosa, suave, unir } from './ritmo'
import { PIEZA_SANA, esDelantero, type General, type Pieza } from './procedimientos'

type V3 = THREE.Vector3
export const lin = (h: string) => new THREE.Color(h)
export { suave }
const CUELLO = lin('#e2c592'), BORDE = lin('#c9d4de'), SURCO = lin('#b98f5a')
const ESMALTE = lin('#f8efdc'), RAIZ = lin('#dcbf8f'), AMARILLO = lin('#e2cd98'), BLANCO = lin('#ffffff'), CARIES = lin('#2b1a10'), CAFE = lin('#8f6234'), HOYO = lin('#d9b877'), SARRO = lin('#b08a3c'), RESINA = lin('#fbf5e8'), AMALGAMA = lin('#5d666e'), SELLANTE = lin('#a9dcff'), GRABADO = lin('#2f6fe0'), GRIS = lin('#9c8462'), MARCA = lin('#2348c7')
const NERVIO = ['#d8404c', '#7d1420', '#f3e3bd', '#ef8354'].map(lin)
export const ENCIA = lin('#dd8387'), INFLAMADA = lin('#c93a44')

export class Diente {
  grupo = new THREE.Group(); fuera: THREE.Mesh; interior: THREE.Mesh; nervio: THREE.Mesh; corona: THREE.Mesh; carilla: THREE.Mesh | null = null; extras = new THREE.Group()
  p: Pieza = { ...PIEZA_SANA }; velo = 1; raizG = new THREE.Group(); lecho: THREE.Mesh; union: THREE.Mesh; holo: THREE.Mesh; conos?: THREE.Object3D; mes: V3; angulo: Float32Array; ladoV: Float32Array; caras = new Map<string, THREE.Color>(); todo: THREE.Color | null = null; raizColor: THREE.Color | null = null
  implante?: THREE.Object3D; pilar?: THREE.Object3D; tapon: THREE.Mesh; herida: THREE.Mesh; limas?: THREE.Object3D
  oc: number; arriba: boolean; base: Float32Array; nor: Float32Array; esCorona: Uint8Array; cara: string[] = []; pesoCara: Record<string, Float32Array> = {}; foco = new THREE.Vector3(); dir = new THREE.Vector3(); peso: Float32Array; alto: number; ancho = 4; fondo = 4; ves: V3; sucio = true; fijo?: { c: V3; oc: V3; ves: V3 }
  surco: Float32Array; sinTapon = false; corte = { value: -99 }; fondoEncia = -99; unida: THREE.Matrix4 | null = null // movimiento común de las coronas de un puente
  // Color natural del diente en cada punto: más cálido junto a la encía, translúcido en el borde y más oscuro en los surcos
  private natural(i: number, c: THREE.Color, fuerza = 1) {
    const y = this.base[i * 3 + 1] * this.oc / this.alto, del = this.d % 10 <= 3, k = (this.d * 7919 % 13) / 13; c.lerp(CUELLO, (0.34 * suave((0.42 - y) / 0.42) + 0.05 * k + (this.d % 10 === 3 ? 0.07 : 0)) * fuerza); if (del) c.lerp(BORDE, 0.42 * suave((y - 0.76) / 0.24) * fuerza)
    const s = this.surco[i]; c.lerp(SURCO, s * 0.34 * fuerza); return c.multiplyScalar(1 - s * 0.2)
  }
  constructor(public d: number, geos: THREE.BufferGeometry[], esCorona: Uint8Array, m: number[], ves: number[], mes: number[], mat: Materiales) {
    const q = Math.floor(d / 10); this.arriba = [1, 2, 5, 6].includes(q); this.oc = this.arriba ? -1 : 1; this.esCorona = esCorona; this.ves = new THREE.Vector3(...ves); this.mes = new THREE.Vector3(...mes)
    const g = geos[0], pos = g.getAttribute('position') as THREE.BufferAttribute, n = pos.count, M = new THREE.Vector3(...mes)
    this.base = pos.array as Float32Array; this.nor = g.getAttribute('normal').array as Float32Array; this.peso = new Float32Array(n)
    const propia = new THREE.BufferGeometry(); propia.setIndex(g.index); propia.setAttribute('position', new THREE.BufferAttribute(this.base.slice(), 3)); propia.setAttribute('normal', new THREE.BufferAttribute(this.nor.slice(), 3)); propia.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
    this.fuera = new THREE.Mesh(propia, mat.diente.clone()); this.interior = new THREE.Mesh(geos[1], mat.dentina.clone()); this.nervio = new THREE.Mesh(geos[2], mat.nervio.clone())
    // Caras del diente según hacia dónde mira cada punto de la corona
    let alto = 0, ax = 0, az = 0; const v = new THREE.Vector3(), nn = new THREE.Vector3()
    for (let i = 0; i < n; i++) if (esCorona[i]) { v.fromArray(this.base, i * 3); alto = Math.max(alto, v.y * this.oc); ax = Math.max(ax, Math.abs(v.dot(M))); az = Math.max(az, Math.abs(v.dot(this.ves))) }
    this.alto = alto; this.ancho = ax; this.fondo = az
    const del = esDelantero(d)
    for (let i = 0; i < n; i++) {
      if (!esCorona[i]) { this.cara.push(''); continue }
      v.fromArray(this.base, i * 3); nn.fromArray(this.nor, i * 3); const x = v.dot(M) / ax, z = v.dot(this.ves) / az, y = v.y * this.oc / alto
      this.cara.push(del ? (y > 0.86 ? 'O' : Math.abs(x) > 0.72 ? (x > 0 ? 'M' : 'D') : nn.dot(this.ves) > 0 ? 'V' : 'L') : y > 0.6 && nn.y * this.oc > 0.25 && Math.abs(x) < 0.8 && Math.abs(z) < 0.8 ? 'O' : Math.abs(x) > Math.abs(z) ? (x > 0 ? 'M' : 'D') : z > 0 ? 'V' : 'L')
    }
    this.surco = hundido(this.base, this.nor, g.index!.array)
    // Bordes suaves entre caras: cada punto se promedia con los de al lado
    const ix = g.index!.array
    for (const c of ['V', 'M', 'D', 'O', 'L']) {
      let w = new Float32Array(n); for (let i = 0; i < n; i++) if (this.cara[i] === c) w[i] = 1
      for (let v2 = 0; v2 < 2; v2++) { const s = w.slice(), k = new Float32Array(n).fill(1); for (let i = 0; i < ix.length; i += 3) for (let a = 0; a < 3; a++) { const x = ix[i + a], y = ix[i + (a + 1) % 3]; if (esCorona[x] && esCorona[y]) { s[x] += w[y]; k[x]++; s[y] += w[x]; k[y]++ } } for (let i = 0; i < n; i++) s[i] /= k[i]; w = s }
      this.pesoCara[c] = w
    }
    // Ángulo alrededor del diente (para tallarlo dando la vuelta) y cuánto mira hacia adelante (para la carilla)
    this.angulo = new Float32Array(n); this.ladoV = new Float32Array(n)
    for (let i = 0; i < n; i++) { this.angulo[i] = (Math.atan2(this.base[i * 3 + 2], this.base[i * 3]) / (2 * Math.PI) + 1) % 1; this.ladoV[i] = suave((this.nor[i * 3] * this.ves.x + this.nor[i * 3 + 1] * this.ves.y + this.nor[i * 3 + 2] * this.ves.z - 0.15) / 0.5) }
    // Dónde aparece la caries y se prepara la cavidad: al centro de la muela, o en la cara de adelante
    this.dir.copy(del ? this.ves : new THREE.Vector3(0, this.oc, 0)); let mejor = -1e9, cuenta = 0
    for (let i = 0; i < n; i++) if (esCorona[i]) { v.fromArray(this.base, i * 3); if (del) { const f = v.dot(this.ves) - Math.abs(v.y * this.oc - alto * 0.5) * 0.6 - Math.abs(v.dot(M) - ax * 0.3) * 0.6; if (f > mejor) { mejor = f; this.foco.copy(v) } } else if (Math.hypot(v.x, v.z) < 1.4 && v.y * this.oc > alto * 0.4) { this.foco.add(v); cuenta++ } }
    if (!del && cuenta) this.foco.divideScalar(cuenta)
    const r = del ? 1.9 : Math.min(ax, az) * 0.62
    for (let i = 0; i < n; i++) if (esCorona[i]) { v.fromArray(this.base, i * 3).sub(this.foco); const h = v.dot(this.dir), l = Math.sqrt(Math.max(0, v.lengthSq() - h * h)), borde = 1 + 0.16 * Math.sin(Math.atan2(v.z, v.x + v.y) * 3 + d); this.peso[i] = Math.abs(h) < 3 ? 1 - suave((l / (r * borde) - 0.5) / 0.5) : 0 }
    // Corona y carilla: la misma forma del diente, sin la raíz
    const trozo = (f: (a: number) => boolean, extra: number) => { const idx = g.index!.array, t: number[] = []; for (let i = 0; i < idx.length; i += 3) if (f(idx[i]) && f(idx[i + 1]) && f(idx[i + 2])) t.push(idx[i], idx[i + 1], idx[i + 2]); const c = new THREE.BufferGeometry(), p2 = this.base.slice(); for (let i = 0; i < p2.length; i++) p2[i] += this.nor[i] * extra; c.setAttribute('position', new THREE.BufferAttribute(p2, 3)); c.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3)); c.setIndex(t); return c }
    this.corona = new THREE.Mesh(trozo(i => !!esCorona[i], 0.06), mat.ceramica.clone())
    if (d % 10 <= 5) this.carilla = new THREE.Mesh(trozo(i => !!esCorona[i] && this.nor[i * 3] * this.ves.x + this.nor[i * 3 + 1] * this.ves.y + this.nor[i * 3 + 2] * this.ves.z > 0.3, 0.1), mat.ceramica.clone())
    // La porcelana imita el color natural
    const tono = new Float32Array(n * 3), ct = new THREE.Color(); for (let i = 0; i < n; i++) { ct.setRGB(1, 1, 1); if (esCorona[i]) this.natural(i, ct, 0.75); tono[i * 3] = ct.r; tono[i * 3 + 1] = ct.g; tono[i * 3 + 2] = ct.b }
    const colores = new THREE.BufferAttribute(tono, 3); this.corona.geometry.setAttribute('color', colores); this.carilla?.geometry.setAttribute('color', colores); for (const o of [this.corona, this.carilla]) if (o) (o.material as THREE.MeshStandardMaterial).vertexColors = true
    // Encía cerrada cuando falta el diente, y la herida recién hecha
    const bola = new THREE.SphereGeometry(1, 28, 18); this.tapon = new THREE.Mesh(bola, mat.tapon); this.tapon.scale.set(1, 1, 1); this.herida = new THREE.Mesh(bola, mat.herida)
    const giro = new THREE.Matrix4().makeBasis(M, new THREE.Vector3(0, 1, 0), this.ves.clone()); if (giro.determinant() < 0) giro.makeBasis(M.clone().negate(), new THREE.Vector3(0, 1, 0), this.ves.clone())
    for (const [o, e] of [[this.tapon, [ax * 1.16, 2.7, az * 1.18]], [this.herida, [ax * 0.8, 1.1, az * 0.8]]] as [THREE.Mesh, number[]][]) { o.quaternion.setFromRotationMatrix(giro); o.userData.e = e }
    // Lugar preparado en el hueso, hueso nuevo que abraza al implante y diseño digital de la corona
    const tubo = new THREE.CylinderGeometry(1, 0.8, 1, 32); tubo.translate(0, -0.5, 0); this.lecho = new THREE.Mesh(tubo, mat.lecho); this.union = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.86, 1, 32, 1, true).translate(0, -0.5, 0), mat.union.clone()); this.holo = new THREE.Mesh(this.corona.geometry, mat.holo.clone())
    // La raíz se dibuja solo hasta donde la tapa la encía
    const oc = this.oc; (this.fuera.material as THREE.Material).onBeforeCompile = x => { x.uniforms.uCorte = this.corte; x.uniforms.uOc = { value: oc }; x.vertexShader = 'varying float vAlto; uniform float uOc;\n' + x.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vAlto = position.y * uOc;'); x.fragmentShader = 'varying float vAlto; uniform float uCorte;\n' + x.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if (vAlto < uCorte) discard;') }
    this.raizG.add(this.fuera, this.interior, this.nervio)
    this.grupo.add(this.raizG, this.lecho, this.union, this.holo, this.corona, this.tapon, this.herida, this.extras); if (this.carilla) this.grupo.add(this.carilla)
    this.grupo.matrixAutoUpdate = false; this.grupo.matrix.set(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[10], m[11], 0, 0, 0, 1)
    for (const o of [this.fuera, this.corona]) o.userData.d = d
  }
  // El logo de lo que tiene, pegado al esmalte: al frente y, en premolares y muelas, también en la cara de masticar
  sellos = new THREE.Group(); private material?: THREE.MeshStandardMaterial
  sellar(t: THREE.Texture | null) {
    this.material?.map?.dispose(); if (!t) { this.sellos.clear(); return }
    if (!this.material) this.material = new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    this.material.map = t; this.material.needsUpdate = true; if (this.sellos.children.length) return
    this.geosSello ||= [this.trozoSello(this.ves, new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, this.oc * this.alto * 0.56, 0), Math.min(this.ancho * 1.75, this.alto * 0.86)), ...(esDelantero(this.d) ? [] : [this.trozoSello(new THREE.Vector3(0, this.oc, 0), null, new THREE.Vector3(), Math.min(this.ancho, this.fondo) * 1.5)])]
    for (const g of this.geosSello) { const m = new THREE.Mesh(g, this.material); m.renderOrder = 5; this.sellos.add(m) }
    if (!this.sellos.parent) this.grupo.add(this.sellos)
  }
  // De los dos logos se ve solo el que mira a la cámara, para que no se junten en el borde de la muela
  mirarSello(cam: V3, ver: boolean) {
    this.sellos.visible = ver; const [a, b] = this.sellos.children; if (!ver || !b) return
    const m = this.grupo.matrixWorld, c = new THREE.Vector3(0, this.oc * this.alto * 0.5, 0).applyMatrix4(m), v = cam.clone().sub(c).normalize(), frente = v.dot(this.ves.clone().transformDirection(m)), masticar = v.dot(new THREE.Vector3(0, this.oc, 0).transformDirection(m)); a.visible = frente >= masticar * 0.9; b.visible = !a.visible
  }
  private geosSello?: THREE.BufferGeometry[]
  // La parte de la corona que mira hacia "hacia", con el dibujo proyectado derecho para quien la mira de frente
  private trozoSello(hacia: V3, arriba: V3 | null, centro: V3, lado: number) {
    const m = this.grupo.matrix, inv = m.clone().invert(), n = this.cara.length, uv = new Float32Array(n * 2), v = new THREE.Vector3(), P = this.base.slice()
    const eje = arriba || new THREE.Vector3(0, 0, this.arriba ? 1 : -1).transformDirection(inv).projectOnPlane(hacia).normalize(), der = eje.clone().cross(hacia); if (m.determinant() < 0) der.negate() // los del lado izquierdo son un espejo: sin esto las letras saldrían al revés
    for (let i = 0; i < n; i++) { v.fromArray(this.base, i * 3).sub(centro); uv[i * 2] = v.dot(der) / lado + 0.5; uv[i * 2 + 1] = v.dot(eje) / lado + 0.5; for (let k = 0; k < 3; k++) P[i * 3 + k] += this.nor[i * 3 + k] * 0.12 }
    const si = (i: number) => this.esCorona[i] && this.nor[i * 3] * hacia.x + this.nor[i * 3 + 1] * hacia.y + this.nor[i * 3 + 2] * hacia.z > 0.12 && Math.abs(uv[i * 2] - 0.5) < 0.75 && Math.abs(uv[i * 2 + 1] - 0.5) < 0.75
    const ix = this.fuera.geometry.index!.array, t: number[] = []; for (let i = 0; i < ix.length; i += 3) if (si(ix[i]) && si(ix[i + 1]) && si(ix[i + 2])) t.push(ix[i], ix[i + 1], ix[i + 2])
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(t); return g
  }
  // Corre el diente de su lugar (simulación de ortodoncia): mm y grados en los ejes del propio diente
  private base0?: THREE.Matrix4
  correr(c: { mes: number; ves: number; oc: number; giro: number; inclina: number } | null) {
    this.base0 ||= this.grupo.matrix.clone(); const m = this.grupo.matrix.copy(this.base0); this.fijo = undefined; this.grupo.matrixWorldNeedsUpdate = true; if (!c) return
    const r = Math.PI / 180, y = new THREE.Vector3(0, 1, 0), p = this.mes.clone().multiplyScalar(c.mes).addScaledVector(y, this.oc * c.oc), eje = new THREE.Vector3(0, this.oc, 0).cross(this.ves).normalize()
    const q = new THREE.Quaternion().setFromAxisAngle(eje, c.inclina * r + Math.atan(c.ves / 17)).multiply(new THREE.Quaternion().setFromAxisAngle(y, c.giro * r)), piv = new THREE.Vector3(0, -this.oc * 12, 0) // se inclina desde la punta de la raíz, para que no se salga del hueso
    m.multiply(new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)).multiply(new THREE.Matrix4().makeTranslation(piv.x, piv.y, piv.z)).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(new THREE.Matrix4().makeTranslation(-piv.x, -piv.y, -piv.z))
  }
  // Centro de la cara de adelante, donde va pegado el bracket
  private frente?: V3
  puntoFrente() {
    if (this.frente) return this.frente
    const v = new THREE.Vector3(); let z = 0; for (let i = 0; i < this.cara.length; i++) if (this.esCorona[i]) { v.fromArray(this.base, i * 3); if (Math.abs(v.dot(this.mes)) < this.ancho * 0.3 && Math.abs(v.y * this.oc / this.alto - 0.52) < 0.14) z = Math.max(z, v.dot(this.ves)) }
    return this.frente = this.ves.clone().multiplyScalar(z || this.fondo).add(new THREE.Vector3(0, this.oc * this.alto * 0.52, 0))
  }
  // Piezas del implante y limas: se crean solo si hacen falta
  armarImplante(mat: Materiales) {
    if (this.implante) return
    const hacer = (t: Float32Array, m: THREE.Material) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(t, 3)); g.computeVertexNormals(); const x = new THREE.Mesh(g, m); if (this.arriba) x.rotation.x = Math.PI; const o = new THREE.Group(); o.add(x); this.extras.add(o); return o }
    const diam = Math.min(4.2, this.ancho * 1.05), largo = 10
    this.implante = hacer(triangulos(cuerpo(diam, largo), 0, 2 * Math.PI, 64), mat.titanio); this.pilar = hacer(triangulos(pilar(diam), 0, 2 * Math.PI, 48), mat.pilar)
  }
  puntas: V3[] = [] // la punta de cada raíz del nervio
  // Una lima y un cono por conducto: van de la entrada a la punta de cada raíz del nervio. Se mueven sobre su propio eje.
  armarLimas(mat: Materiales) {
    if (this.limas && this.conos) return [this.limas, this.conos] as const
    const L = this.limas = new THREE.Group(), K = this.conos = new THREE.Group(), a = this.nervio.geometry.getAttribute('position') as THREE.BufferAttribute, v = new THREE.Vector3(), puntas = this.puntas
    const orden = Array.from({ length: a.count }, (_, i) => i).sort((i, j) => a.getY(i) * this.oc - a.getY(j) * this.oc)
    for (const i of orden) { v.fromBufferAttribute(a, i); if (v.y * this.oc > -5 || puntas.length > 2) break; if (puntas.every(p => Math.hypot(p.x - v.x, p.z - v.z) > 2.2)) puntas.push(v.clone()) }
    for (const [k, p] of puntas.entries()) {
      const sale = new THREE.Vector3(p.x * 0.42, this.oc * (this.alto + 4.5), p.z * 0.42), eje = sale.clone().sub(p), largo = eje.length(); eje.normalize()
      const nuevo = (padre: THREE.Object3D) => { const o = new THREE.Group(), g = new THREE.Group(); o.position.copy(p); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), eje); o.add(g); padre.add(o); o.visible = false; return g }, poner = (g: THREE.Object3D, x: THREE.BufferGeometry, m: THREE.Material, y: number) => { const o = new THREE.Mesh(x, m); o.position.y = y; g.add(o) }
      // Lima: hoja en espiral y mango de color con estrías
      const g = nuevo(L), hoja: THREE.Vector3[] = []; for (let i = 0; i <= 90; i++) { const u = i / 90, r = 0.1 + 0.2 * u; hoja.push(new THREE.Vector3(Math.cos(u * 60) * r, u * largo * 0.8, Math.sin(u * 60) * r)) }
      poner(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hoja), 260, 0.12, 5), mat.acero, 0); poner(g, new THREE.CylinderGeometry(0.34, 0.12, largo, 10), mat.acero, largo / 2)
      const m = new THREE.MeshStandardMaterial({ color: ['#d6293e', '#2f66d0', '#eaa21a'][k], roughness: 0.45 }); poner(g, new THREE.CylinderGeometry(0.75, 0.75, 0.7, 20), mat.blanco, largo * 0.86); poner(g, new THREE.CapsuleGeometry(1.05, 4.6, 6, 18), m, largo + 3); for (let i = 0; i < 4; i++) poner(g, new THREE.TorusGeometry(1.07, 0.1, 6, 20).rotateX(Math.PI / 2), m, largo + 1.6 + i * 0.95)
      const c = nuevo(K); poner(c, new THREE.CylinderGeometry(0.5, 0.16, largo * 0.92, 14), mat.goma, largo * 0.46)
    }
    this.extras.add(L, K); return [L, K] as const
  }
  private clave = ''
  pintar(gen: General, mat: Materiales, repintar = false) {
    const q = this.p, clave = [q.caries, q.hoyo, q.resina, q.tallado, q.frente, q.amalgama, q.sellante, q.grabado, q.cuello, q.cuelloRes, q.rebaje, q.gris, q.marca, gen.sarro, gen.sarro ? gen.barrido : 0, gen.blanco].join()
    if (this.sucio || repintar || clave !== this.clave) { this.clave = clave; this.colorear(gen) }
    this.ubicar(mat, gen); this.sucio = false
  }
  private colorear(gen: General) {
    const p = this.p, pos = this.fuera.geometry.getAttribute('position') as THREE.BufferAttribute, col = this.fuera.geometry.getAttribute('color') as THREE.BufferAttribute, P = pos.array as Float32Array, C = col.array as Float32Array, c = new THREE.Color(), n = this.cara.length
    const base = gen.blanco < 0 ? ESMALTE.clone().lerp(AMARILLO, -gen.blanco) : ESMALTE.clone().lerp(BLANCO, gen.blanco * 0.9), raiz = this.raizColor ? RAIZ.clone().lerp(this.raizColor, 0.65) : RAIZ, caras = [...this.caras].map(([x, f]) => [this.pesoCara[x], f] as const).filter(x => x[0]), mueve = p.hoyo > 0.001 || p.tallado > 0.001 || p.frente > 0.001 || p.cuello > 0.001 || p.rebaje > 0.001 || this.fuera.userData.movido, tope = this.alto * (1 - 0.78 * p.rebaje), e = this.grupo.matrix.elements
    for (let i = 0; i < n; i++) {
      const k = i * 3, w = this.peso[i]
      if (this.esCorona[i]) {
        this.natural(i, c.copy(base), 1 - Math.max(0, gen.blanco) * 0.6); if (p.gris > 0) c.lerp(GRIS, p.gris * 0.92); if (this.todo) c.lerp(this.todo, 0.55); for (const [x, f] of caras) if (x[i]) c.lerp(f, x[i] * 0.88)
        if (gen.sarro > 0) { const y = this.base[k + 1] * this.oc, x = e[0] * this.base[k] + e[4] * this.base[k + 1] + e[8] * this.base[k + 2] + e[12], s = suave((gen.barrido - x) / 1.2) * suave((2.6 + 0.9 * Math.sin(this.base[k] * 2.3 + this.d) * Math.cos(this.base[k + 2] * 1.7) - y) / 1.1); c.lerp(SARRO, s * gen.sarro * 0.85) }
        const tal = p.tallado > 0 ? this.cuantoTallado(i) : 0; if (tal > 0 || p.frente > 0) c.lerp(HOYO, Math.max(tal * 0.42, p.frente * this.ladoV[i] * 0.4))
        if (w > 0) { if (p.caries > 0) { const g = Math.min(1, w * (0.4 + 0.6 * p.caries)); c.lerp(CAFE, suave(g * 1.9) * p.caries * 0.8); c.lerp(CARIES, suave((g - 0.35) / 0.6) * p.caries * 0.92) } if (p.hoyo > 0) c.lerp(HOYO, w * p.hoyo); if (p.resina > 0) c.lerp(RESINA, w * p.resina); if (p.amalgama > 0) c.lerp(AMALGAMA, suave((w - 0.25) / 0.3) * p.amalgama); if (p.grabado > 0) c.lerp(GRABADO, suave((w - 0.05) / 0.4) * p.grabado * 0.85); if (p.sellante > 0) c.lerp(SELLANTE, suave((w - 0.05) / 0.45) * p.sellante * 0.95); if (p.marca > 0) c.lerp(MARCA, suave((w - 0.55) / 0.25) * p.marca * 0.9) }
        if (p.rebaje > 0.01) c.lerp(HOYO, suave((this.base[k + 1] * this.oc - tope + 0.5) / 0.6) * 0.8)
      } else c.copy(raiz).multiplyScalar(1 - this.surco[i] * 0.28)
      const u = p.cuello > 0 || p.cuelloRes > 0 ? this.cuantoCuello(i) : 0; if (u > 0) { if (p.cuello > 0) c.lerp(CAFE, u * p.cuello * 0.55); if (p.cuelloRes > 0) c.lerp(RESINA, u * p.cuelloRes) }
      C[k] = c.r; C[k + 1] = c.g; C[k + 2] = c.b
      if (mueve) { const h = w * p.hoyo * 2.4, y = this.base[k + 1] * this.oc / this.alto, t = this.esCorona[i] ? this.cuantoTallado(i) * suave(y / 0.22) * 0.24 : 0, v = this.esCorona[i] && p.frente > 0 ? p.frente * this.ladoV[i] * suave(y / 0.2) * 0.75 : 0; P[k] = this.base[k] * (1 - t) - this.dir.x * h - this.ves.x * v; P[k + 1] = this.base[k + 1] * (1 - t * 0.9) - this.dir.y * h - this.ves.y * v; P[k + 2] = this.base[k + 2] * (1 - t) - this.dir.z * h - this.ves.z * v
        if (u > 0 && p.cuello > 0) { const x = u * p.cuello * 1.15; P[k] -= this.ves.x * x; P[k + 1] -= this.ves.y * x; P[k + 2] -= this.ves.z * x }
        if (p.rebaje > 0.001 && P[k + 1] * this.oc > tope) P[k + 1] = this.oc * (tope + 0.12 * Math.sin(this.base[k] * 1.9) * Math.cos(this.base[k + 2] * 1.6)) }
    }
    col.needsUpdate = true; if (mueve) { pos.needsUpdate = true; this.fuera.geometry.computeVertexNormals(); this.fuera.userData.movido = p.hoyo > 0.001 || p.tallado > 0.001 || p.frente > 0.001 || p.cuello > 0.001 || p.rebaje > 0.001 }
  }
  // Desgaste en el cuello del diente, por la cara de afuera
  private cuantoCuello(i: number) { const y = this.base[i * 3 + 1] * this.oc, x = (this.base[i * 3] * this.mes.x + this.base[i * 3 + 1] * this.mes.y + this.base[i * 3 + 2] * this.mes.z) / this.ancho; return this.ladoV[i] * suave(1.6 - Math.abs(y - 0.9) / 1.05) * suave((0.92 - Math.abs(x)) / 0.35) }
  // La fresa da la vuelta: cada lado se rebaja cuando ella pasa
  private cuantoTallado(i: number) { return suave((this.p.tallado * 1.14 - this.angulo[i]) / 0.14) }
  // El nervio se limpia desde arriba hacia la punta y se sella desde la punta hacia arriba
  private claveNervio = ''
  private colorearNervio() {
    const e = Math.min(2.9999, Math.max(0, this.p.nervio)), clave = e.toFixed(3); if (clave === this.claveNervio) return; this.claveNervio = clave
    let g = this.nervio.geometry; if (!g.getAttribute('color')) { const x = new THREE.BufferGeometry(); x.setIndex(g.index); x.setAttribute('position', g.getAttribute('position')); x.setAttribute('normal', g.getAttribute('normal')); x.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3), 3)); this.nervio.geometry = g = x }
    const a = g.getAttribute('position') as THREE.BufferAttribute, C = g.getAttribute('color') as THREE.BufferAttribute, c = new THREE.Color(), i0 = Math.floor(e), f = e - i0; let lo = 1e9, hi = -1e9
    for (let i = 0; i < a.count; i++) { const y = a.getY(i) * this.oc; lo = Math.min(lo, y); hi = Math.max(hi, y) }
    for (let i = 0; i < a.count; i++) { const h = (a.getY(i) * this.oc - lo) / (hi - lo), k = i0 === 0 ? f : i0 === 1 ? suave((h - 1 + f * 1.12) / 0.12) : suave((f * 1.12 - h) / 0.12); c.copy(NERVIO[i0]).lerp(NERVIO[i0 + 1], k); C.setXYZ(i, c.r, c.g, c.b) }
    C.needsUpdate = true
  }
  // Movimiento del diente al extraerlo: se ladea sobre su raíz y sube
  mover(q: THREE.Object3D) { const pivote = new THREE.Vector3(0, -this.oc * 7, 0); q.quaternion.setFromAxisAngle(this.mes, this.p.ladeo); q.position.copy(pivote).sub(pivote.clone().applyQuaternion(q.quaternion)); q.position.y += this.oc * this.p.sube; q.position.addScaledVector(this.ves, Math.max(0, this.p.sube - 9) * 0.5) }
  private ubicar(mat: Materiales, gen: General) {
    const p = this.p, V = this.velo
    const alpha = (o: THREE.Mesh, a: number, orden = 3) => { a *= V; const m = o.material as THREE.MeshStandardMaterial, t = a < 0.995; o.visible = a > 0.01; m.opacity = a; if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true } m.depthWrite = a > 0.6; o.renderOrder = t ? orden : 0 }
    const y = (o: THREE.Object3D, mm: number) => o.position.set(0, this.oc * mm, 0)
    this.mover(this.raizG); this.corte.value = gen.encia > 0.9 && p.vidrio < 0.05 ? this.fondoEncia - Math.max(0, p.sube) * 1.4 - (1 - gen.encia) * 200 : -99
    alpha(this.fuera, p.ver * (1 - 0.64 * p.vidrio)); alpha(this.interior, p.ver * p.vidrio * 0.16, 2); alpha(this.nervio, p.ver * suave(p.vidrio * 2), 1); if (this.nervio.visible) this.colorearNervio()
    alpha(this.corona, p.corona); llevar(this.corona, this.oc, this.mes, this.ves, p.coronaLejos); unir(this.corona, this.grupo.matrix, this.unida); alpha(this.holo, p.holo * 0.6); this.holo.scale.setScalar(1.015)
    if (this.carilla) { const gel = p.gel > 0.01, m = this.carilla.material as THREE.MeshStandardMaterial; m.color.set(gel ? (gen.fluor > 0 ? '#f3dc8a' : '#7cc4f2') : '#fbf4e6'); m.roughness = gel ? 0.08 : 0.16; alpha(this.carilla, gel ? p.gel * 0.62 : p.carilla); this.carilla.position.copy(this.ves).multiplyScalar(gel ? 0.25 : Math.min(5, p.carillaLejos)); if (!gel) this.carilla.position.y += this.oc * Math.max(0, p.carillaLejos - 3); this.carilla.quaternion.setFromAxisAngle(this.mes, gel ? 0 : Math.min(0.35, p.carillaLejos * 0.03)) }
    for (const [o, s, h] of [[this.tapon, this.sinTapon ? 0 : p.cicatriz, -2.1], [this.herida, p.sangre, -2.4]] as [THREE.Mesh, number, number][]) { o.visible = s > 0.01 && V > 0.5; const x = o.userData.e; o.scale.set(x[0] * (0.35 + 0.65 * s), Math.max(0.01, x[1] * s), x[2] * (0.35 + 0.65 * s)); y(o, h) }
    const r = Math.min(4.2, this.ancho * 1.05) / 2
    this.lecho.visible = p.lecho > 0.05 && V > 0.5; this.lecho.scale.set(r * 0.92, -this.oc * -p.lecho, r * 0.92); y(this.lecho, -1.9); this.lecho.renderOrder = 1
    alpha(this.union, p.union * 0.85, 2); this.union.scale.set(r * 1.24, this.oc * 10.4, r * 1.24); y(this.union, -2.2)
    if (p.implante > 0.01 || p.pilar > 0.01) this.armarImplante(mat)
    if (this.implante && this.pilar) { this.implante.visible = p.implante > 0.05 && V > 0.5; y(this.implante, p.implanteLejos - 2); this.implante.rotation.y = Math.min(10.5, p.implanteLejos) * 3.8; this.pilar.visible = p.pilar > 0.05 && V > 0.5; y(this.pilar, p.pilarLejos - 2) }
  }
}

export type Materiales = ReturnType<typeof materiales>
export function materiales() {
  const f = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o)
  return {
    diente: f({ vertexColors: true, roughness: 0.25 }), dentina: f({ color: '#ecd29a', roughness: 0.6, transparent: true }), nervio: f({ vertexColors: true, roughness: 0.42, transparent: true }),
    ceramica: f({ color: '#fbf4e6', roughness: 0.17, side: THREE.DoubleSide }), encia: f({ color: ENCIA, roughness: 0.33, vertexColors: true }), hueso: f({ color: '#e6dcc4', roughness: 0.82 }),
    lengua: f({ color: '#cf6f74', roughness: 0.6 }), tapon: mucosa(f({ color: ENCIA, roughness: 0.33 })), herida: f({ color: '#6e101c', roughness: 0.55 }), titanio: f({ color: '#9aa5b0', roughness: 0.36, metalness: 0.9, side: THREE.DoubleSide }), pilar: f({ color: '#cfd6dd', roughness: 0.22, metalness: 0.95, side: THREE.DoubleSide }), acero: f({ color: '#dfe5ea', roughness: 0.25, metalness: 0.9 }), satin: f({ color: '#b9c3cb', roughness: 0.38, metalness: 0.85 }), blanco: f({ color: '#f3f5f6', roughness: 0.32 }), acento: f({ color: '#0596af', roughness: 0.4 }), oscuro: f({ color: '#2a343c', roughness: 0.5 }), diamante: f({ color: '#a89a7c', roughness: 0.75, metalness: 0.5 }), goma: f({ color: '#ee7f4f', roughness: 0.6 }), caucho: f({ color: '#6f8791', roughness: 0.75, side: THREE.DoubleSide }),
    lecho: f({ color: '#7a2626', roughness: 0.8, transparent: true, opacity: 0.62, depthWrite: false, side: THREE.DoubleSide }), union: f({ color: '#f0dfb8', roughness: 0.85, transparent: true, side: THREE.DoubleSide }), holo: f({ color: '#16b4cf', emissive: '#0a6f82', roughness: 0.3, transparent: true, side: THREE.DoubleSide }),
  }
}

