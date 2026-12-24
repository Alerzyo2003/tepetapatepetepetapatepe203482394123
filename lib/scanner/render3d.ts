// Vista 3D del scanner: recorre el volumen con rayos en la tarjeta gráfica (WebGL2).
import type { Volumen } from './dicom'
import { girar } from './alinear'

export type Modo3D = 'hueso' | 'tejidos' | 'transparente'
export type Vista3D = { giro: number; inclinacion: number; zoom: number; dx: number; dy: number; modo: Modo3D; nivel: number; base?: number[] } // base: giro de "Enderezar"

const VERT = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv=p; gl_Position=vec4(p,0.,1.); }`
const FRAG = `#version 300 es
precision highp float; precision highp sampler3D;
in vec2 uv; out vec4 color;
uniform sampler3D vol; uniform vec3 caja, texel, der, arr, fre; uniform vec2 marco, corre; uniform float paso, nivel; uniform int modo;
float v(vec3 p){ return texture(vol, p).r; }
vec3 grad(vec3 p){ return vec3(v(p+vec3(texel.x,0,0))-v(p-vec3(texel.x,0,0)), v(p+vec3(0,texel.y,0))-v(p-vec3(0,texel.y,0)), v(p+vec3(0,0,texel.z))-v(p-vec3(0,0,texel.z))); }
void main(){
  vec2 q = uv*marco - corre;
  vec3 o = der*q.x + arr*q.y - fre*length(caja);
  vec3 inv = 1./(fre + vec3(1e-6)); vec3 a=(-.5*caja-o)*inv, b=(.5*caja-o)*inv; vec3 mn=min(a,b), mx=max(a,b);
  float t0=max(max(mn.x,mn.y),mn.z), t1=min(min(mx.x,mx.y),mx.z);
  if(t1<=t0){ color=vec4(0); return; }
  float azar=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
  vec4 c=vec4(0); float mip=0.; float t=t0+paso*azar;
  for(int i=0;i<1400;i++){
    if(t>=t1||c.a>.97) break;
    vec3 p=(o+fre*t)/caja+.5; float d=v(p);
    if(modo==2){ mip=max(mip,d); }
    else {
      float al=smoothstep(nivel, nivel+.10, d)*.55;
      vec3 base=mix(vec3(.80,.66,.47), vec3(1.,.98,.93), smoothstep(nivel+.05, nivel+.38, d));
      if(modo==1){ float s=smoothstep(nivel*.38, nivel*.62, d)*(1.-smoothstep(nivel*.9, nivel, d)); base=mix(base, vec3(.72,.32,.26), s); al=max(al, s*.035); }
      if(al>.003){
        vec3 g=grad(p)/texel*min(texel.x,min(texel.y,texel.z)); float m=length(g); vec3 n=m>1e-4? -g/m : -fre;
        float dif=max(dot(n, normalize(-fre*.9+arr*.45-der*.3)),0.);
        float esp=pow(max(dot(n, normalize(-fre+arr*.35)),0.), 24.);
        vec3 luz=base*(.26+.80*dif)+.16*esp;
        c.rgb+=(1.-c.a)*al*luz; c.a+=(1.-c.a)*al;
      }
    }
    t+=paso;
  }
  if(modo==2){ float x=smoothstep(nivel*.35, 1., mip); color=vec4(vec3(x),1.); } else color=vec4(c.rgb, c.a);
}`

export const ejesDeVista = (giro: number, inclinacion: number) => {
  const s = Math.sin(giro), c = Math.cos(giro), si = Math.sin(inclinacion), ci = Math.cos(inclinacion)
  return { der: [c, s, 0], arr: [-s * si, c * si, ci], fre: [-s * ci, c * ci, -si] }
}

// ---------- Medir en el 3D ----------
// Los puntos van en mm desde la esquina del volumen. Usa la misma cámara que el dibujo.
export type Punto3D = [number, number, number]
type Camara = { caja: number[]; der: number[]; arr: number[]; fre: number[]; marco: number[]; corre: number[] }

const medidasCaja = (vol: Volumen, factor: number[]) => vol.dims.map((n, i) => Math.floor(n / factor[i]) * factor[i] * vol.mm[i])
function camara(caja: number[], v: Vista3D, ancho: number, alto: number): Camara {
  const medio = (Math.hypot(...caja) / 2) * 0.82 / v.zoom, m = Math.min(ancho, alto), marco = [medio * ancho / m, medio * alto / m]
  const e = ejesDeVista(v.giro, v.inclinacion), g = (x: number[]) => v.base ? girar(v.base, x) : x
  return { caja, der: g(e.der), arr: g(e.arr), fre: g(e.fre), marco, corre: [v.dx * marco[0] * 2, -v.dy * marco[1] * 2] }
}
const por = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

export function proyectar(caja: number[], v: Vista3D, ancho: number, alto: number, p: Punto3D) {
  const c = camara(caja, v, ancho, alto), q = p.map((x, i) => x - caja[i] / 2)
  return { x: ((por(q, c.der) + c.corre[0]) / c.marco[0] + 1) / 2 * ancho, y: (1 - (por(q, c.arr) + c.corre[1]) / c.marco[1]) / 2 * alto, fondo: por(q, c.fre) }
}

// Primer punto del hueso que se ve bajo el dedo o el mouse (null si ahí no hay nada)
export function tocar(vol: Volumen, caja: number[], v: Vista3D, ancho: number, alto: number, x: number, y: number): { p: Punto3D; fondo: number } | null {
  const c = camara(caja, v, ancho, alto), qx = (x / ancho * 2 - 1) * c.marco[0] - c.corre[0], qy = (1 - y / alto * 2) * c.marco[1] - c.corre[1]
  const [nx, ny, nz] = vol.dims, d = vol.datos, [lo, hi] = vol.rango, corte = lo + Math.min(v.nivel + 0.05, 0.98) * (hi - lo)
  const en = (t: number): Punto3D => [0, 1, 2].map(i => c.der[i] * qx + c.arr[i] * qy + c.fre[i] * t + caja[i] / 2) as Punto3D
  const valor = (p: Punto3D) => {
    const f = p.map((m, i) => Math.min(vol.dims[i] - 1, Math.max(0, m / vol.mm[i] - 0.5))), b = f.map(Math.floor), r = f.map((a, i) => a - b[i])
    let s = 0
    for (let k = 0; k < 8; k++) {
      const i = k & 1, j = (k >> 1) & 1, l = k >> 2, w = (i ? r[0] : 1 - r[0]) * (j ? r[1] : 1 - r[1]) * (l ? r[2] : 1 - r[2])
      if (w) s += w * d[Math.min(nx - 1, b[0] + i) + nx * (Math.min(ny - 1, b[1] + j) + ny * Math.min(nz - 1, b[2] + l))]
    }
    return s
  }
  const largo = Math.hypot(...caja) / 2, paso = Math.min(...vol.mm) * 0.5
  for (let t = -largo; t <= largo; t += paso) {
    const p = en(t)
    if (p.some((m, i) => m < 0 || m > caja[i]) || valor(p) < corte) continue
    let a = t - paso, b = t
    for (let k = 0; k < 8; k++) { const m = (a + b) / 2, q = en(m); if (q.some((z, i) => z < 0 || z > caja[i]) || valor(q) < corte) a = m; else b = m }
    return { p: en(b), fondo: b }
  }
  return null
}

export class Render3D {
  private gl: WebGL2RenderingContext
  private prog: WebGLProgram
  private tex: WebGLTexture | null = null
  caja = [1, 1, 1]; private texel = [1, 1, 1]; private paso = 1

  constructor(private lienzo: HTMLCanvasElement) {
    const gl = lienzo.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' })
    if (!gl) throw new Error('sin-webgl')
    this.gl = gl
    const sh = (tipo: number, src: string) => { const s = gl.createShader(tipo)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader'); return s }
    const p = this.prog = gl.createProgram()!
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('shader')
    gl.useProgram(p)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const l = gl.getAttribLocation(p, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0)
  }

  cargar(vol: Volumen, maxLado: number) {
    const gl = this.gl, tope = Math.min(maxLado, gl.getParameter(gl.MAX_3D_TEXTURE_SIZE))
    const [nx, ny, nz] = vol.dims, f = vol.dims.map(n => Math.max(1, Math.ceil(n / tope))), [fx, fy, fz] = f
    const w = Math.floor(nx / fx), h = Math.floor(ny / fy), d = Math.floor(nz / fz), [lo, hi] = vol.rango, k = 255 / (hi - lo), n = fx * fy * fz
    const b = new Uint8Array(w * h * d)
    let o = 0
    for (let z = 0; z < d; z++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0
      for (let c = 0; c < fz; c++) for (let e = 0; e < fy; e++) { let i = x * fx + nx * (y * fy + e + ny * (z * fz + c)); for (let g = 0; g < fx; g++) s += vol.datos[i++] }
      const v = (s / n - lo) * k
      b[o++] = v < 0 ? 0 : v > 255 ? 255 : v
    }
    if (this.tex) gl.deleteTexture(this.tex)
    this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, this.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, w, h, d, 0, gl.RED, gl.UNSIGNED_BYTE, b)
    for (const [a, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_3D, a, v)
    this.caja = medidasCaja(vol, f)
    this.texel = [1 / w, 1 / h, 1 / d]
    this.paso = Math.max(Math.min(vol.mm[0] * fx, vol.mm[1] * fy, vol.mm[2] * fz) * 0.8, Math.hypot(...this.caja) / 1390)
  }

  dibujar(v: Vista3D, ancho: number, alto: number, rapido: boolean) {
    const gl = this.gl, e = rapido ? 0.5 : 1
    if (!this.tex || ancho < 2 || alto < 2) return
    const W = Math.round(ancho * e), H = Math.round(alto * e)
    if (this.lienzo.width !== W || this.lienzo.height !== H) { this.lienzo.width = W; this.lienzo.height = H }
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT)
    const u = (n: string) => gl.getUniformLocation(this.prog, n), { der, arr, fre, marco, corre } = camara(this.caja, v, W, H)
    gl.uniform3fv(u('caja'), this.caja); gl.uniform3fv(u('texel'), this.texel); gl.uniform3fv(u('der'), der); gl.uniform3fv(u('arr'), arr); gl.uniform3fv(u('fre'), fre)
    gl.uniform2fv(u('marco'), marco); gl.uniform2fv(u('corre'), corre)
    gl.uniform1f(u('paso'), this.paso * (rapido ? 1.6 : 1)); gl.uniform1f(u('nivel'), v.nivel); gl.uniform1i(u('modo'), v.modo === 'hueso' ? 0 : v.modo === 'tejidos' ? 1 : 2)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  soltar() { if (this.tex) this.gl.deleteTexture(this.tex); this.gl.getExtension('WEBGL_lose_context')?.loseContext() }
}
