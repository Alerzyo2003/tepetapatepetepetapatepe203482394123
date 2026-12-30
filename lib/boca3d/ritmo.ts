// Cómo se mueven las cosas: curvas continuas, llegadas por un arco y pulso de mano
import * as THREE from 'three'

export const suave = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t) }
export const entre = (t: number, a: number, dura: number) => suave((t - a) / dura)
// Recorre valores fijados en el tiempo, [segundo, valor], sin frenar en cada punto intermedio ni pasarse de los valores (curva monótona)
export function claves(t: number, l: [number, number][]) {
  const n = l.length; if (t <= l[0][0]) return l[0][1]; if (t >= l[n - 1][0]) return l[n - 1][1]
  let i = 1; while (t > l[i][0]) i++
  const paso = (k: number) => (l[k][1] - l[k - 1][1]) / (l[k][0] - l[k - 1][0] || 1e-6), pend = (k: number) => { if (k === 0 || k === n - 1) return 0; const a = paso(k), b = paso(k + 1); return a * b <= 0 ? 0 : 2 * a * b / (a + b) }
  const h = l[i][0] - l[i - 1][0], u = (t - l[i - 1][0]) / h, u2 = u * u, u3 = u2 * u
  return (2 * u3 - 3 * u2 + 1) * l[i - 1][1] + (u3 - 2 * u2 + u) * h * pend(i - 1) + (3 * u2 - 2 * u3) * l[i][1] + (u3 - u2) * h * pend(i)
}
// Una pieza que se trae a la boca no cae derecho: viene desde afuera, ladeada, y se endereza al llegar
export const vuelo = (mm: number) => { const s = Math.max(0, mm - 3.5), k = suave(s / 9); return { sube: mm - s * 0.42, fuera: s * 0.82, giro: 0.62 * k * Math.min(1, 0.4 + s / 34) } }
const eje = new THREE.Vector3()
// El mismo movimiento como matriz, para varias piezas unidas entre sí: `g` es la matriz del diente que manda
export function viaje(g: THREE.Matrix4, oc: number, mes: THREE.Vector3, ves: THREE.Vector3, mm: number) { const o = new THREE.Object3D(); llevar(o, oc, mes, ves, mm); o.updateMatrix(); return g.clone().multiply(o.matrix).multiply(g.clone().invert()) }
// Pone una pieza, que cuelga de un diente, donde la lleva un movimiento de toda la arcada
export function unir(o: THREE.Object3D, g: THREE.Matrix4, r: THREE.Matrix4 | null) { if (!r) { if (!o.matrixAutoUpdate) { o.matrixAutoUpdate = true; o.updateMatrix() } return } o.matrixAutoUpdate = false; o.matrix.copy(g).invert().multiply(r).multiply(g); o.matrixWorldNeedsUpdate = true }
export function llevar(o: THREE.Object3D, oc: number, mes: THREE.Vector3, ves: THREE.Vector3, mm: number) { const v = vuelo(Math.max(0, mm)); o.position.set(0, oc * (mm < 0 ? mm : v.sube), 0).addScaledVector(ves, v.fuera); eje.set(0, oc, 0).cross(ves).normalize(); o.quaternion.setFromAxisAngle(eje, v.giro) }
// Temblor pequeño de una mano que sostiene el instrumento
export const pulso = (t: number, k: number) => Math.sin(t * 2.1 + k) * 0.06 + Math.sin(t * 5.3 + k * 2.7) * 0.03 + Math.sin(t * 11.7 + k * 1.3) * 0.012
// Qué tan hundido está cada punto respecto de los de alrededor (0 a 1): surcos y encuentros entre dientes se ven más oscuros
export function hundido(pos: ArrayLike<number>, nor: ArrayLike<number>, ix: ArrayLike<number>, vueltas = 2) {
  const n = pos.length / 3; let s = new Float32Array(n); const c = new Float32Array(n)
  for (let i = 0; i < ix.length; i += 3) for (let a = 0; a < 3; a++) for (const [x, y] of [[ix[i + a], ix[i + (a + 1) % 3]], [ix[i + (a + 1) % 3], ix[i + a]]]) { const dx = pos[y * 3] - pos[x * 3], dy = pos[y * 3 + 1] - pos[x * 3 + 1], dz = pos[y * 3 + 2] - pos[x * 3 + 2], l = Math.hypot(dx, dy, dz) || 1; s[x] += (dx * nor[x * 3] + dy * nor[x * 3 + 1] + dz * nor[x * 3 + 2]) / l; c[x]++ }
  for (let i = 0; i < n; i++) s[i] = c[i] ? s[i] / c[i] : 0
  for (let v = 0; v < vueltas; v++) { const q = s.slice(), k = new Float32Array(n).fill(1); for (let i = 0; i < ix.length; i += 3) for (let a = 0; a < 3; a++) { const x = ix[i + a], y = ix[i + (a + 1) % 3]; q[x] += s[y]; k[x]++; q[y] += s[x]; k[y]++ } for (let i = 0; i < n; i++) q[i] /= k[i]; s = q }
  for (let i = 0; i < n; i++) s[i] = suave((s[i] - 0.02) / 0.3)
  return s
}
// Superficie húmeda con el puntillado fino de la encía
export function mucosa<T extends THREE.Material>(m: T, fuerza = 0.09): T {
  m.onBeforeCompile = x => {
    x.vertexShader = 'attribute float alto; varying float vTope; varying vec3 vMuc;\n' + x.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vMuc = position; vTope = alto;')
    x.fragmentShader = 'varying float vTope; varying vec3 vMuc; float mucA = 0.0;\nfloat mucH(vec3 p){ p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }\nfloat mucR(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(mucH(i), mucH(i + vec3(1,0,0)), f.x), mix(mucH(i + vec3(0,1,0)), mucH(i + vec3(1,1,0)), f.x), f.y), mix(mix(mucH(i + vec3(0,0,1)), mucH(i + vec3(1,0,1)), f.x), mix(mucH(i + vec3(0,1,1)), mucH(i + vec3(1,1,1)), f.x), f.y), f.z); }\n' + x.fragmentShader
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if (vTope < -7.4) discard;') // corte parejo por arriba
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n { float a = mucA * ${(fuerza * 0.5).toFixed(3)}; vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), rx = cross(sy, normal), ry = cross(normal, sx); float d = dot(sx, rx); normal = normalize(abs(d) * normal - sign(d) * (dFdx(a) * rx + dFdy(a) * ry)); }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n mucA = mucR(vMuc * 1.7); diffuseColor.rgb *= 0.97 + 0.06 * mucA;')
  }
  return m
}
