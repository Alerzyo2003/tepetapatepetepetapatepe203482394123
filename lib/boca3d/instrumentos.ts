// Instrumentos del doctor. En todos, la punta está en el origen, +y se aleja del diente y el mango sale hacia +x.
import * as THREE from 'three'
import { triangulos } from './implante'
import type { Materiales } from './diente'

export type Instrumento = 'turbina' | 'diamante' | 'fresa' | 'llave' | 'aplicador' | 'lampara' | 'escaner' | 'forceps' | 'ultrasonido' | 'copa' | 'cureta' | 'bisturi' | 'cepillo' | 'interdental' | 'jeringa' | 'pinza'
type P = [number, number, number]

// Tubo con grosor variable a lo largo de una curva
function tubo(puntos: P[], radios: number[], lados = 20, cortes = 60) {
  const c = new THREE.CatmullRomCurve3(puntos.map(p => new THREE.Vector3(...p))), g = new THREE.TubeGeometry(c, cortes, 1, lados), a = g.getAttribute('position') as THREE.BufferAttribute, v = new THREE.Vector3(), q = new THREE.Vector3()
  for (let i = 0; i <= cortes; i++) { const u = i / cortes, f = u * (radios.length - 1), k = Math.min(radios.length - 2, Math.floor(f)), r = radios[k] + (radios[k + 1] - radios[k]) * (f - k); c.getPointAt(u, q); for (let j = 0; j <= lados; j++) { const n = i * (lados + 1) + j; v.fromBufferAttribute(a, n).sub(q).multiplyScalar(r).add(q); a.setXYZ(n, v.x, v.y, v.z) } }
  g.computeVertexNormals(); return g
}

export function crearInstrumento(u: Instrumento, m: Materiales, medida = 4): THREE.Group {
  const g = new THREE.Group(), punta = new THREE.Group(); punta.name = 'punta'; g.add(punta)
  const pon = (x: THREE.BufferGeometry, mt: THREE.Material, y = 0, padre: THREE.Object3D = g) => { const o = new THREE.Mesh(x, mt); o.position.y = y; padre.add(o); return o }
  const cil = (a: number, b: number, h: number, n = 24) => new THREE.CylinderGeometry(a, b, h, n)
  // Pieza de mano: cabezal, cuello doblado y cuerpo
  const mano = (y: number, r = 2.5) => {
    pon(cil(r, r * 0.9, 4.6, 32), m.satin, y + 2.3); pon(new THREE.SphereGeometry(r, 28, 12, 0, 2 * Math.PI, 0, Math.PI / 2).scale(1, 0.35, 1), m.satin, y + 4.6); pon(cil(r * 0.62, r * 0.5, 0.8), m.oscuro, y - 0.3)
    pon(tubo([[0.6, y + 2.6, 0], [6, y + 3.2, 0], [13, y + 5.6, 0], [22, y + 10, 0]], [1.7, 1.55, 1.7, 2.2]), m.satin); pon(tubo([[21, y + 9.5, 0], [24.5, y + 11.3, 0]], [2.5, 2.6]), m.acento); pon(tubo([[24, y + 11, 0], [45, y + 21.5, 0], [90, y + 44, 0]], [2.4, 3, 3.2]), m.blanco)
  }
  if (u === 'turbina') { pon(new THREE.SphereGeometry(0.62, 18, 14), m.acero, 0.4, punta); for (let i = 0; i < 6; i++) { const x = pon(new THREE.TorusGeometry(0.6, 0.07, 5, 18, Math.PI), m.oscuro, 0.4, punta); x.rotation.y = i * Math.PI / 6; x.rotation.z = -Math.PI / 2 } pon(cil(0.42, 0.3, 5), m.acero, 3.1, punta); mano(5.8) }
  if (u === 'diamante') { pon(cil(0.55, 0.36, 7.4, 20), m.diamante, 3.5, punta); pon(cil(0.42, 0.42, 2.6), m.acero, 8.2, punta); mano(9.6) }
  if (u === 'fresa') {
    const t = triangulos(a => { const l: P[] = [[0, 0, 0]]; for (let i = 0; i <= 70; i++) { const y = i / 70 * 13, r = Math.min(1.55, 0.2 + y * 0.75) * (0.78 + 0.22 * Math.abs(Math.cos(a - y * 0.62))); l.push([r * Math.cos(a), y, r * Math.sin(a)]) } l.push([0, 13.1, 0]); return l }, 0, 2 * Math.PI, 56), x = new THREE.BufferGeometry(); x.setAttribute('position', new THREE.BufferAttribute(t, 3)); x.computeVertexNormals()
    pon(x, m.acero, 0, punta); for (const y of [6, 8, 10]) pon(cil(1.6, 1.6, 0.28), m.oscuro, y, punta); pon(cil(0.95, 0.95, 4), m.acero, 14.8, punta); mano(16.6, 2.8)
  }
  if (u === 'llave') { pon(cil(0.62, 0.62, 5, 6), m.acero, 2.5, punta); pon(cil(1.1, 0.8, 4), m.satin, 6.6, punta); pon(cil(1.25, 1.25, 0.6), m.acento, 7.2, punta); mano(8.8) }
  if (u === 'aplicador') { pon(tubo([[0, 0, 0], [0.6, 4, 0], [3, 9, 0], [8, 14, 0]], [0.4, 0.65, 1.1, 1.8]), m.oscuro); pon(tubo([[7.4, 13.5, 0], [30, 33, 0]], [2.6, 2.6]), m.blanco); pon(tubo([[11, 16.6, 0], [13.4, 18.7, 0]], [2.75, 2.75]), m.acento); pon(tubo([[29.6, 32.6, 0], [31, 33.8, 0]], [4, 4]), m.blanco); pon(tubo([[30, 33, 0], [60, 59, 0]], [1.5, 1.5]), m.oscuro) }
  if (u === 'lampara') {
    pon(cil(3.4, 3.2, 1.2, 36), m.oscuro, 0.6); pon(new THREE.CircleGeometry(2.7, 32).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#8fd0ff' }), -0.02).name = 'foco'; pon(cil(2.6, 3.4, 2.6, 32), m.satin, 2.4)
    pon(tubo([[0, 3.2, 0], [4, 5.2, 0], [16, 8.4, 0], [40, 17, 0], [90, 40, 0]], [2.4, 2.5, 2.9, 3.8, 4.2]), m.blanco); pon(tubo([[24, 11, 0], [28, 12.6, 0]], [3.5, 3.65]), m.acento)
    // Resplandor suave, no un cono duro
    const t = document.createElement('canvas'); t.width = t.height = 128; const x = t.getContext('2d')!, d = x.createRadialGradient(64, 64, 0, 64, 64, 64); d.addColorStop(0, 'rgba(150,210,255,1)'); d.addColorStop(0.35, 'rgba(60,140,255,.55)'); d.addColorStop(1, 'rgba(30,90,255,0)'); x.fillStyle = d; x.fillRect(0, 0, 128, 128)
    const l = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(t), transparent: true, depthWrite: false, depthTest: false, opacity: 0 })); l.name = 'luz'; l.scale.setScalar(17); l.position.y = -2; l.renderOrder = 9; g.add(l)
  }
  if (u === 'escaner') {
    pon(tubo([[-3.4, 3.4, 0], [0, 3.3, 0], [10, 4.2, 0], [26, 9, 0], [80, 30, 0]], [2.6, 3.2, 3.4, 4.6, 5.4], 26), m.blanco); pon(tubo([[25, 8.6, 0], [28.5, 9.9, 0]], [4.75, 4.95], 26), m.acento); pon(new THREE.BoxGeometry(4.6, 0.3, 4), new THREE.MeshBasicMaterial({ color: '#a5f3ff' }), 0.35)
    const l = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0), new THREE.MeshBasicMaterial({ color: '#35d6f0', transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false })); l.name = 'luz'; l.scale.set(9, 8, 1); l.rotation.y = Math.PI / 2; l.renderOrder = 8; g.add(l)
  }
  if (u === 'forceps') for (const s of [1, -1]) {
    const x = new THREE.Group(); x.name = s > 0 ? 'a' : 'b'; punta.add(x)
    pon(tubo([[0, -2.4, s * medida], [0, 0.6, s * (medida + 1.3)], [0.4, 5, s * (medida + 1.5)], [2.4, 9.6, s * 1.9], [5, 13, 0]], [0.75, 1.15, 1.5, 1.7, 1.8]), m.satin, 0, x); pon(tubo([[5, 13, 0], [12, 18, -s * 2.4], [30, 28, -s * 4.6], [80, 54, -s * 6]], [1.8, 1.7, 1.9, 2]), m.satin, 0, x)
    if (s > 0) { const e = pon(cil(2, 2, 4.4, 28), m.acero, 13, punta); e.position.x = 5; e.rotation.x = Math.PI / 2 }
  }
  if (u === 'ultrasonido') { pon(tubo([[0, 0, 0], [0.5, 2, 0], [0.4, 5, 0], [2.4, 9.4, 0], [7, 13, 0]], [0.24, 0.4, 0.55, 0.75, 1]), m.acero, 0, punta); pon(tubo([[6.4, 12.6, 0], [11, 16, 0]], [1.4, 2.6]), m.satin); pon(tubo([[10.6, 15.7, 0], [13.4, 17.7, 0]], [2.8, 3]), m.acento); pon(tubo([[13, 17.4, 0], [34, 32, 0], [80, 64, 0]], [2.8, 3.3, 3.5]), m.blanco) }
  if (u === 'copa') { const l = [[0.7, 2.6], [1.3, 2.4], [1.75, 1.2], [2.05, 0], [1.75, 0.05], [1.4, 1.2], [0, 1.7]].map(([a, b]) => new THREE.Vector2(a, b)); pon(new THREE.LatheGeometry(l, 28), m.caucho, 0, punta); pon(cil(0.8, 0.8, 1.6), m.acero, 3.2, punta); mano(4.4) }
  if (u === 'cureta') { pon(tubo([[-0.9, 0.9, 0], [0, 0, 0], [0.7, 0.9, 0], [0.6, 3, 0], [-0.4, 7, 0], [3, 13, 0]], [0.16, 0.38, 0.42, 0.45, 0.6, 0.95]), m.acero, 0, punta); pon(tubo([[2.6, 12.4, 0], [6, 17, 0]], [1.2, 2.1]), m.satin); pon(tubo([[5.6, 16.5, 0], [40, 58, 0], [70, 95, 0]], [2.3, 2.5, 2.3]), m.satin); for (let i = 0; i < 6; i++) pon(tubo([[8 + i * 1.5, 19.5 + i * 1.83, 0], [8.7 + i * 1.5, 20.3 + i * 1.83, 0]], [2.65, 2.65]), i % 3 ? m.oscuro : m.acento) }
  if (u === 'bisturi') {
    const f = new THREE.Shape(); f.moveTo(0, 0); f.quadraticCurveTo(2.6, 1.2, 2.8, 5.4); f.lineTo(2.4, 11); f.lineTo(0.6, 11); f.lineTo(0, 0); pon(new THREE.ExtrudeGeometry(f, { depth: 0.22, bevelEnabled: false }).translate(0, 0, -0.11), m.acero, 0, punta)
    pon(tubo([[1.5, 9.8, 0], [4.5, 16, 0], [30, 48, 0], [60, 84, 0]], [1, 1.9, 2.1, 1.9]), m.satin); for (let i = 0; i < 5; i++) pon(tubo([[7 + i * 1.4, 19.1 + i * 1.76, 0], [7.6 + i * 1.4, 19.9 + i * 1.76, 0]], [2.15, 2.15]), m.oscuro)
  }
  if (u === 'cepillo') {
    const cerda = new THREE.CylinderGeometry(0.72, 0.6, 7.4, 8), blanca = new THREE.InstancedMesh(cerda, m.blanco, 21), azul = new THREE.InstancedMesh(cerda, m.acento, 12), M4 = new THREE.Matrix4(); let a = 0, b = 0
    for (let i = 0; i < 11; i++) for (let j = -1; j <= 1; j++) { M4.setPosition(-8 + i * 1.75, 3.7 + (i % 2) * 0.35, j * 1.9); if (i % 3 === 1) azul.setMatrixAt(b++, M4); else blanca.setMatrixAt(a++, M4) } blanca.count = a; azul.count = b; punta.add(blanca, azul)
    pon(new THREE.CapsuleGeometry(3.5, 17, 6, 20).rotateZ(Math.PI / 2).scale(1, 0.42, 1).translate(0.8, 0, 0), m.blanco, 8.4, punta); pon(tubo([[10, 8.4, 0], [22, 9.2, 0], [46, 14, 0], [100, 24, 0]], [1.7, 1.8, 3.4, 4]), m.acento)
  }
  if (u === 'interdental') { const l: P[] = []; for (let i = 0; i <= 160; i++) { const y = i / 160 * 11, r = (0.55 + y * 0.05) * (0.55 + 0.45 * Math.abs(Math.sin(i * 1.7))); l.push([Math.cos(i * 1.9) * r, y - 5.5, Math.sin(i * 1.9) * r]) } pon(tubo(l, [0.1, 0.1], 5, 640), m.acento, 0, punta); pon(cil(0.16, 0.16, 15, 8), m.acero, 1.6, punta); pon(tubo([[0, 8.5, 0], [1, 12, 0], [8, 18, 0], [40, 40, 0]], [0.9, 1.7, 2.4, 2.6]), m.acento) }
  if (u === 'jeringa') { pon(tubo([[0, 0, 0], [0.5, 4, 0], [4, 11, 0], [9, 17, 0]], [0.3, 0.34, 0.4, 0.5]), m.acero, 0, punta); pon(tubo([[8.6, 16.5, 0], [11, 19.4, 0]], [1.1, 1.6]), m.acento); pon(tubo([[10.8, 19.2, 0], [13, 21.8, 0], [36, 49, 0]], [2.2, 3.7, 3.7], 26), new THREE.MeshStandardMaterial({ color: '#dfeef5', roughness: 0.15, transparent: true, opacity: 0.6 })); pon(tubo([[14, 23, 0], [28, 39.6, 0]], [3.2, 3.2]), new THREE.MeshStandardMaterial({ color: '#7cc4f2', roughness: 0.3 })); pon(tubo([[28, 39.6, 0], [56, 72.8, 0]], [1.3, 1.3]), m.blanco) }
  if (u === 'pinza') for (const s of [1, -1]) pon(tubo([[0, 0, s * 0.35], [0.4, 3, s * 0.8], [5, 12, s * 1.9], [24, 36, s * 2.6], [60, 80, s * 0.4]], [0.3, 0.45, 0.8, 1.1, 1.3]), m.satin, 0, punta)
  return g
}
// Posición de reposo fuera de cuadro
export const LEJOS = 62
