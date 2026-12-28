// Vista 3D del scanner: recorre el volumen con rayos en la tarjeta gráfica (WebGL2).
import type { Volumen } from './dicom'
import { girar } from './alinear'
import { tocarMalla, type Malla } from './marcas'
import { TOPE, bajarMetal, borrar, centroVol, copiar, limpiar, mapaAire, mapaSombra, type Borrado, umbrales, type Caja3D, type Copia, type Plano3D } from './volumen3d'

export type Modo3D = 'hueso' | 'tejidos' | 'transparente' | 'piel' | 'aire'
export type Corte3D = { cual: 'frente' | 'lado' | 'arriba'; pos: number; alreves: boolean } // pos: de 0 a 1
export type Zona3D = { cual: 'maxilar' | 'mandibula' | 'cuadro'; centro: V3; lado: number } // centro en mm del estudio; lado en mm
export type Ajustes3D = { zona: Zona3D | null; borrados: Borrado[]; ruido: boolean; metal: boolean }
type V3 = [number, number, number]
export type Vista3D = { giro: number; inclinacion: number; zoom: number; dx: number; dy: number; modo: Modo3D; nivel: number; base?: number[]; tenue?: boolean; corte?: Corte3D; cruz?: number[] } // base: giro de "Enderezar"; cruz: punto donde se cruzan los cortes, para dibujar sus líneas

const VERT = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv=p; gl_Position=vec4(p,0.,1.); }`
const FRAG = `#version 300 es
precision highp float; precision highp sampler3D;
in vec2 uv; out vec4 color;
uniform sampler3D vol, sombra, aire; uniform sampler2D malla, prof;
uniform vec3 caja, texel, der, arr, fre, escS, escA, cruz, ejeX, ejeY, ejeZ; uniform vec4 planos[2]; uniform vec2 marco, corre;
uniform float paso, nivel, fuerza, grueso; uniform int modo, volumen, cuantos, lineas; uniform bool rapido;
float v(vec3 p){ return texture(vol, p).r*${(255 / TOPE).toFixed(5)}; }
float va(vec3 p){ return texture(aire, p*escA).r; }
vec3 grad(vec3 p, vec3 e){ return vec3(v(p+vec3(e.x,0,0))-v(p-vec3(e.x,0,0)), v(p+vec3(0,e.y,0))-v(p-vec3(0,e.y,0)), v(p+vec3(0,0,e.z))-v(p-vec3(0,0,e.z))); }
vec3 gradA(vec3 p){ vec3 e=.9/caja; return vec3(va(p+vec3(e.x,0,0))-va(p-vec3(e.x,0,0)), va(p+vec3(0,e.y,0))-va(p-vec3(0,e.y,0)), va(p+vec3(0,0,e.z))-va(p-vec3(0,0,e.z))); }
// Marca donde pasan los cortes
vec3 conLineas(vec3 c, vec3 q, vec3 n){
  if(lineas==0) return c;
  vec3 d=abs(vec3(dot(q,ejeX),dot(q,ejeY),dot(q,ejeZ))-cruz), k=vec3(dot(n,ejeX),dot(n,ejeY),dot(n,ejeZ)), w=grueso*sqrt(max(vec3(0),1.-k*k)); // mismo grosor aunque la superficie vaya casi paralela al corte
  if(d.z<w.z) return vec3(.22,.74,.97); if(d.y<w.y) return vec3(.29,.87,.5); if(d.x<w.x) return vec3(.98,.8,.08);
  return c;
}
// Va de hueso a esmalte y metal según lo que hay justo bajo la superficie
vec3 tono(vec3 p, vec3 n, float d){
  float s=max(d, max(v(p-n*.5/caja), v(p-n*1./caja)));
  vec3 c=mix(vec3(.74,.57,.38), vec3(.90,.79,.62), smoothstep(nivel, .60, s));
  c=mix(c, vec3(1.,.985,.95), smoothstep(.60, .80, s));
  return mix(c, vec3(.62,.70,.80), smoothstep(1.005, 1.03, s));
}
void main(){
  vec2 q2 = uv*marco - corre;
  vec3 o = der*q2.x + arr*q2.y - fre*length(caja);
  vec3 inv = 1./(fre + vec3(1e-6)); vec3 a=(-.5*caja-o)*inv, b=(.5*caja-o)*inv; vec3 mn=min(a,b), mx=max(a,b);
  float t0=max(max(mn.x,mn.y),mn.z), t1=min(min(mx.x,mx.y),mx.z); vec3 tapa=fre; bool cortado=false;
  for(int i=0;i<cuantos;i++){
    float h=dot(planos[i].xyz,o)-planos[i].w, k=dot(planos[i].xyz,fre);
    if(abs(k)<1e-5){ if(h<0.) t1=-1e9; } else { float t=-h/k; if(k>0.){ if(t>t0){ t0=t; tapa=planos[i].xyz; cortado=true; } } else t1=min(t1,t); }
  }
  vec2 st=uv*.5+.5; vec4 ob=texture(malla, st); float tm=ob.a>.5? texture(prof, st).r*2.*length(caja) : 1e9;
  if(t1<=t0||volumen==0){ color=ob.a>.5? vec4(ob.rgb,1.) : vec4(0); return; }
  vec3 luz1=normalize(-fre*.9+arr*.55-der*.45); vec4 c=vec4(0); float mip=0.;
  // Cara del corte: se ve la imagen gris del scanner
  if(cortado && modo!=2 && modo!=4 && fuerza>.5 && tm>t0){
    vec3 q=o+fre*t0, p=q/caja+.5; float d=v(p), lim=modo==1? nivel*.42 : nivel;
    if(d>lim){ vec3 g=vec3(pow(smoothstep(0.,1.05,d),.9)); color=vec4(conLineas(g,q,tapa),1.); return; }
  }
  float ancho=modo==3? .035 : .10, azar=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453), t=t0+paso*azar, som=-1.;
  for(int i=0;i<2300;i++){
    if(t>=t1||c.a>.97) break;
    if(modo!=2 && t>=tm){ c.rgb+=(1.-c.a)*ob.rgb; c.a=1.; break; }
    vec3 q=o+fre*t, p=q/caja+.5; float d=v(p);
    if(modo==2){ mip=max(mip,d); }
    else {
      float al=smoothstep(nivel, nivel+ancho, d)*.55*fuerza, blando=0.;
      if(modo==1){ blando=smoothstep(nivel*.38, nivel*.62, d)*(1.-smoothstep(nivel*.9, nivel, d)); al=max(al, blando*.035*fuerza); }
      if(modo==4){
        float x=va(p); al*=.045; float ax=smoothstep(.42,.6,x)*.7;
        if(ax>.02){ vec3 g=gradA(p); float m=length(g); vec3 n=m>1e-4? -g/m : -fre; float dif=max(dot(n,luz1),0.), bor=pow(1.-abs(dot(n,fre)),2.);
          vec3 l=vec3(.16,.62,.86)*(.32+.75*dif)+vec3(.5,.85,1.)*bor*.25+.2*pow(max(dot(n,normalize(-fre+arr*.35)),0.),30.); c.rgb+=(1.-c.a)*ax*l; c.a+=(1.-c.a)*ax; }
      }
      if(al>.003){
        vec3 g=grad(p, texel*1.4)/texel*min(texel.x,min(texel.y,texel.z)); float m=length(g); vec3 n=m>1e-4? -g/m : -fre;
        vec3 base=modo==3? vec3(.86,.62,.50) : blando>.5? vec3(.72,.32,.26) : tono(p,n,d);
        float dif=max(dot(n,luz1),0.), rel=max(dot(n,normalize(-fre*.5+der)),0.), esp=pow(max(dot(n, normalize(-fre+arr*.35)),0.), 28.);
        float hueco=clamp(1.3-1.15*texture(sombra,(p+n*2.6/caja)*escS).r,.22,1.);
        if(som<0. && al>.2){ // sombra que cae desde la luz
          som=0.; vec3 s=q+n*1.6; float k=rapido? 2.4 : 1.2; int pasos=rapido? 9 : 22;
          for(int j=0;j<pasos;j++){ s+=luz1*k; vec3 e=s/caja+.5; if(any(lessThan(e,vec3(0)))||any(greaterThan(e,vec3(1)))) break; bool fuera=false; for(int h=0;h<cuantos;h++) if(dot(planos[h].xyz,s)<planos[h].w) fuera=true; if(fuera) break; som+=smoothstep(nivel,nivel+ancho,v(e))*k*.3; if(som>=1.) break; }
          som=min(som,1.);
        }
        float lz=1.-.62*max(som,0.);
        vec3 l=base*hueco*(.30+.78*dif*lz+.12*rel)+esp*lz*(modo==3? .05 : .14);
        c.rgb+=(1.-c.a)*al*conLineas(l,q,n); c.a+=(1.-c.a)*al;
      }
    }
    t+=paso;
  }
  if(modo==2){ float x=smoothstep(nivel*.35, 1., mip); color=vec4(ob.a>.5? mix(vec3(x),ob.rgb,.75) : vec3(x),1.); } else { if(ob.a>.5&&c.a<1.){ c.rgb+=(1.-c.a)*ob.rgb; c.a=1.; } color=vec4(c.rgb, c.a); }
}`

// Mallas (implantes, nervio, modelos): se dibujan primero con su profundidad y el hueso las tapa donde corresponde
const VERT_M = `#version 300 es
in vec3 p; uniform vec3 caja, origen, der, arr, fre; uniform vec2 marco, corre; out vec3 q;
void main(){ q=p-origen-.5*caja; float L=length(caja); gl_Position=vec4((dot(q,der)+corre.x)/marco.x,(dot(q,arr)+corre.y)/marco.y,dot(q,fre)/L,1.); }`
const FRAG_M = `#version 300 es
precision highp float; in vec3 q; out vec4 color; uniform vec3 tono, der, arr, fre, caja; uniform vec4 planos[2]; uniform int cuantos; uniform bool cortar;
void main(){ if(cortar){ if(any(greaterThan(abs(q),.5*caja+.1))) discard; for(int i=0;i<cuantos;i++) if(dot(planos[i].xyz,q)<planos[i].w) discard; } vec3 n=normalize(cross(dFdx(q),dFdy(q))); if(dot(n,fre)>0.) n=-n; color=vec4(tono*(.35+.7*max(dot(n,normalize(-fre*.9+arr*.45-der*.3)),0.)),1.); }`

export const ejesDeVista = (giro: number, inclinacion: number) => {
  const s = Math.sin(giro), c = Math.cos(giro), si = Math.sin(inclinacion), ci = Math.cos(inclinacion)
  return { der: [c, s, 0], arr: [-s * si, c * si, ci], fre: [-s * ci, c * ci, -si] }
}

// ---------- Medir en el 3D ----------
// Los puntos van en mm desde la esquina del volumen. `caja`: tamaño de lo que se muestra y, si es una zona, su esquina. Usa la misma cámara que el dibujo.
export type Punto3D = [number, number, number]
type Camara = { caja: number[]; der: number[]; arr: number[]; fre: number[]; marco: number[]; corre: number[] }

const diagonal = (c: number[]) => Math.hypot(c[0], c[1], c[2]), medioCaja = (c: number[], i: number) => (c[i + 3] || 0) + c[i] / 2
function camara(caja: number[], v: Vista3D, ancho: number, alto: number): Camara {
  const medio = (diagonal(caja) / 2) * 0.82 / v.zoom, m = Math.min(ancho, alto), marco = [medio * ancho / m, medio * alto / m]
  const e = ejesDeVista(v.giro, v.inclinacion), g = (x: number[]) => v.base ? girar(v.base, x) : x
  return { caja, der: g(e.der), arr: g(e.arr), fre: g(e.fre), marco, corre: [v.dx * marco[0] * 2, -v.dy * marco[1] * 2] }
}
// Corte del 3D como plano, en mm desde el centro de lo que se muestra
export function planoDeCorte(v: Vista3D, caja: number[]): Plano3D[] {
  if (!v.corte) return []
  const { cual, pos, alreves } = v.corte, e = cual === 'frente' ? [0, 1, 0] : cual === 'lado' ? [1, 0, 0] : [0, 0, -1], n = (v.base ? girar(v.base, e) : e).map(x => alreves ? -x : x) as V3
  return [{ n, d: (pos - 0.5) * (Math.abs(n[0]) * caja[0] + Math.abs(n[1]) * caja[1] + Math.abs(n[2]) * caja[2]) }]
}
const por = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

export function proyectar(caja: number[], v: Vista3D, ancho: number, alto: number, p: Punto3D) {
  const c = camara(caja, v, ancho, alto), q = p.map((x, i) => x - medioCaja(caja, i))
  return { x: ((por(q, c.der) + c.corre[0]) / c.marco[0] + 1) / 2 * ancho, y: (1 - (por(q, c.arr) + c.corre[1]) / c.marco[1]) / 2 * alto, fondo: por(q, c.fre) }
}

// Primer punto del hueso que se ve bajo el dedo o el mouse (null si ahí no hay nada)
export function tocar(vol: Volumen, caja: number[], v: Vista3D, ancho: number, alto: number, x: number, y: number, motor?: Render3D | null): { p: Punto3D; fondo: number } | null {
  const c = camara(caja, v, ancho, alto), qx = (x / ancho * 2 - 1) * c.marco[0] - c.corre[0], qy = (1 - y / alto * 2) * c.marco[1] - c.corre[1]
  const [nx, ny, nz] = vol.dims, d = vol.datos, [lo, hi] = vol.rango, corte = lo + Math.min(v.nivel + (v.modo === 'piel' ? 0.015 : 0.05), 0.98) * (hi - lo)
  const en = (t: number): Punto3D => [0, 1, 2].map(i => c.der[i] * qx + c.arr[i] * qy + c.fre[i] * t + medioCaja(caja, i)) as Punto3D
  const fuera = (p: Punto3D) => p.some((m, i) => m < (caja[i + 3] || 0) || m > (caja[i + 3] || 0) + caja[i]), planos = motor?.planos(v) || []
  const valor = (p: Punto3D) => {
    const f = p.map((m, i) => Math.min(vol.dims[i] - 1, Math.max(0, m / vol.mm[i] - 0.5))), b = f.map(Math.floor), r = f.map((a, i) => a - b[i])
    let s = 0
    for (let k = 0; k < 8; k++) {
      const i = k & 1, j = (k >> 1) & 1, l = k >> 2, w = (i ? r[0] : 1 - r[0]) * (j ? r[1] : 1 - r[1]) * (l ? r[2] : 1 - r[2])
      if (w) s += w * d[Math.min(nx - 1, b[0] + i) + nx * (Math.min(ny - 1, b[1] + j) + ny * Math.min(nz - 1, b[2] + l))]
    }
    return s
  }
  const largo = diagonal(caja) / 2, paso = Math.min(...vol.mm) * 0.5
  let desde = -largo, hasta = largo // el corte y la zona dejan ver solo un tramo del rayo
  for (const pl of planos) { const h = [0, 1, 2].reduce((s, i) => s + pl.n[i] * (c.der[i] * qx + c.arr[i] * qy), 0) - pl.d, k = por(pl.n, c.fre); if (Math.abs(k) < 1e-6) { if (h < 0) return null } else if (k > 0) desde = Math.max(desde, -h / k); else hasta = Math.min(hasta, -h / k) }
  for (let t = desde; t <= hasta; t += paso) {
    const p = en(t)
    if (fuera(p) || valor(p) < corte || (motor && !motor.hay(p, v.nivel))) continue
    let a = Math.max(desde, t - paso), b = t
    for (let k = 0; k < 8; k++) { const m = (a + b) / 2, q = en(m); if (fuera(q) || valor(q) < corte) a = m; else b = m }
    return { p: en(b), fondo: b }
  }
  return null
}

// Lo mismo sobre un modelo STL
export function tocarModelo(tris: Float32Array, caja: number[], v: Vista3D, ancho: number, alto: number, x: number, y: number): Punto3D | null {
  const c = camara(caja, v, ancho, alto), qx = (x / ancho * 2 - 1) * c.marco[0] - c.corre[0], qy = (1 - y / alto * 2) * c.marco[1] - c.corre[1], L = diagonal(caja)
  return tocarMalla(tris, [0, 1, 2].map(i => c.der[i] * qx + c.arr[i] * qy - c.fre[i] * L + medioCaja(caja, i)) as Punto3D, c.fre as Punto3D)
}

export class Render3D {
  private gl: WebGL2RenderingContext
  private prog: WebGLProgram
  private tex: WebGLTexture | null = null
  private progM: WebGLProgram; private fbo: WebGLFramebuffer; private texM: WebGLTexture; private texP: WebGLTexture; private tamM = ''
  private vaoV: WebGLVertexArrayObject; private bufs = new Map<Float32Array, { vao: WebGLVertexArrayObject; b: WebGLBuffer }>()
  caja = [1, 1, 1]; private texel = [1, 1, 1]; private paso = 1
  private vol: Volumen | null = null; private copia: Copia | null = null; private listo: Copia | null = null; private clave = ''; private claveLista = ''; private claveSombra = ''; private claveAire = ''
  private texS: WebGLTexture | null = null; private texA: WebGLTexture | null = null; private escS = [1, 1, 1]; private escA = [1, 1, 1]; private mordida: { zona: Zona3D; base?: number[] } | null = null; hayMetal = false

  constructor(private lienzo: HTMLCanvasElement) {
    const gl = lienzo.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
    if (!gl) throw new Error('sin-webgl')
    this.gl = gl
    const sh = (tipo: number, src: string) => { const s = gl.createShader(tipo)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader'); return s }
    const une = (v: string, f: string) => { const p = gl.createProgram()!; gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('shader'); return p }
    const p = this.prog = une(VERT, FRAG); this.progM = une(VERT_M, FRAG_M)
    gl.useProgram(p); ['vol', 'malla', 'prof', 'sombra', 'aire'].forEach((n, i) => gl.uniform1i(gl.getUniformLocation(p, n), i))
    this.fbo = gl.createFramebuffer()!; this.texM = gl.createTexture()!; this.texP = gl.createTexture()!
    this.vaoV = gl.createVertexArray()!; gl.bindVertexArray(this.vaoV)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const l = gl.getAttribLocation(p, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0)
  }

  private textura3d(unidad: number, vieja: WebGLTexture | null, w: number, h: number, d: number, b: Uint8Array) {
    const gl = this.gl; if (vieja) gl.deleteTexture(vieja)
    gl.activeTexture(gl.TEXTURE0 + unidad); const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_3D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, w, h, d, 0, gl.RED, gl.UNSIGNED_BYTE, b)
    for (const [a, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_3D, a, v)
    gl.activeTexture(gl.TEXTURE0); return t
  }

  cargar(vol: Volumen, maxLado: number) { this.preparar(vol, maxLado, { zona: null, borrados: [], ruido: false, metal: false }, { giro: 0, inclinacion: 0, zoom: 1, dx: 0, dy: 0, modo: 'hueso', nivel: 0.42 }) }

  // Rehace solo lo que cambió: la zona, lo borrado o la limpieza
  preparar(vol: Volumen, maxLado: number, a: Ajustes3D, v: Vista3D) {
    const gl = this.gl, clave = JSON.stringify([maxLado, a.zona, a.metal, a.zona && a.zona.cual !== 'cuadro' ? v.base : 0]), umbral = Math.round(v.nivel * TOPE)
    if (vol !== this.vol || clave !== this.clave) {
      this.mordida = a.zona && a.zona.cual !== 'cuadro' ? { zona: a.zona, base: v.base } : null
      this.copia = copiar(vol, Math.min(maxLado, gl.getParameter(gl.MAX_3D_TEXTURE_SIZE)), this.cajaDe(vol, a.zona, v.base))
      this.hayMetal = a.metal && bajarMetal(this.copia)
      const c = this.copia; this.vol = vol; this.clave = clave; this.claveLista = ''
      this.caja = [...c.tam, ...c.origen]; this.texel = [1 / c.w, 1 / c.h, 1 / c.d]
      this.paso = Math.max(Math.min(c.tam[0] / c.w, c.tam[1] / c.h, c.tam[2] / c.d) * 0.8, diagonal(this.caja) / 1590)
    }
    const c = this.copia!, ruido = a.ruido && v.modo !== 'transparente' && v.modo !== 'aire' ? Math.round((v.modo === 'tejidos' ? v.nivel * 0.45 : v.nivel) * TOPE) : 0, lista = JSON.stringify([a.borrados, ruido])
    if (lista !== this.claveLista) {
      const l = this.listo = a.borrados.length || ruido ? { ...c, b: c.b.slice() } : c
      for (const x of a.borrados) borrar(l, vol, x)
      if (ruido) limpiar(l, ruido, v.modo === 'piel' ? 2000 : 60)
      this.tex = this.textura3d(0, this.tex, l.w, l.h, l.d, l.b); this.claveLista = lista; this.claveSombra = this.claveAire = ''
    }
    if (this.claveSombra !== String(umbral)) { const m = mapaSombra(this.listo!, umbral); this.texS = this.textura3d(3, this.texS, m.w, m.h, m.d, m.s); this.escS = m.escala; this.claveSombra = String(umbral) }
    if (v.modo === 'aire' && this.claveAire !== this.claveLista) { const m = mapaAire(this.listo!, umbrales(vol).piel * TOPE); this.texA = this.textura3d(4, this.texA, m.w, m.h, m.d, m.a); this.escA = m.escala; this.claveAire = this.claveLista }
  }
  private cajaDe(vol: Volumen, z: Zona3D | null, base?: number[]): Caja3D | null {
    if (!z) return null
    const todo = vol.dims.map((n, i) => n * vol.mm[i]) as V3, r = z.lado / 2
    if (z.cual === 'cuadro') return { min: z.centro.map(x => x - r) as V3, max: z.centro.map(x => x + r) as V3 }
    // Media boca: 65 mm hacia el lado que corresponde, con margen si está enderezado
    const n = base ? girar(base, [0, 0, 1]) : [0, 0, 1], m = Math.abs(n[0] / n[2]) * todo[0] / 2 + Math.abs(n[1] / n[2]) * todo[1] / 2, sube = z.cual === 'maxilar'
    return { min: [0, 0, z.centro[2] - m - (sube ? 0 : 65)], max: [todo[0], todo[1], z.centro[2] + m + (sube ? 65 : 0)] }
  }
  zonaVista(): Caja3D | null { const c = this.copia; return c ? { min: c.origen, max: c.origen.map((x, i) => x + c.tam[i]) as V3 } : null }
  // Planos que limitan lo que se ve: el corte elegido y, en media boca, la altura de la mordida
  planos(v: Vista3D): Plano3D[] {
    const l = planoDeCorte(v, this.caja), m = this.mordida
    if (m) { const s = m.zona.cual === 'maxilar' ? 1 : -1, n = (m.base ? girar(m.base, [0, 0, s]) : [0, 0, s]) as V3; l.push({ n, d: por(n, m.zona.centro.map((x, i) => x - medioCaja(this.caja, i))) }) }
    return l
  }
  // Los mismos planos, medidos desde el centro del estudio (para guardarlos con lo borrado)
  planosDelEstudio(v: Vista3D): Plano3D[] { const c = centroVol(this.vol!); return this.planos(v).map(p => ({ n: p.n, d: p.d + por(p.n, c.map((x, i) => medioCaja(this.caja, i) - x)) })) }
  // ¿Se ve algo ahí, o se borró o limpió?
  hay(p: number[], nivel: number) {
    const c = this.listo; if (!c || c === this.copia) return true
    const [x, y, z] = [c.w, c.h, c.d].map((n, i) => Math.min(n - 1, Math.max(0, Math.floor((p[i] - c.origen[i]) / c.tam[i] * n)))), tope = nivel * TOPE
    for (let k = Math.max(0, z - 1); k <= Math.min(c.d - 1, z + 1); k++) for (let j = Math.max(0, y - 1); j <= Math.min(c.h - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(c.w - 1, x + 1); i++) if (c.b[i + c.w * (j + c.h * k)] > tope) return true
    return false
  }
  // Contorno dibujado en pantalla, pasado a mm para que quede fijo al paciente
  encerrar(v: Vista3D, ancho: number, alto: number, pts: [number, number][], fuera: boolean): Borrado {
    const c = camara(this.caja, v, ancho, alto), m = centroVol(this.vol!), corre = [0, 1, 2].map(i => medioCaja(this.caja, i) - m[i]), r = (x: number) => Math.round(x * 100) / 100
    return { der: c.der as V3, arr: c.arr as V3, fuera, planos: this.planosDelEstudio(v), zona: this.clave.includes('"cual"') ? this.zonaVista() : null,
      pts: pts.map(([x, y]) => [r((x / ancho * 2 - 1) * c.marco[0] - c.corre[0] + por(c.der, corre)), r((1 - y / alto * 2) * c.marco[1] - c.corre[1] + por(c.arr, corre))]) }
  }

  // Solo un modelo, sin scanner
  soloModelo(caja: number[]) { this.caja = caja }

  private ponerPlanos(p: WebGLProgram, l: Plano3D[]) { const gl = this.gl; gl.uniform1i(gl.getUniformLocation(p, 'cuantos'), l.length); if (l.length) gl.uniform4fv(gl.getUniformLocation(p, 'planos'), l.flatMap(x => [...x.n, x.d])) }

  private pintarMallas(mallas: Malla[], W: number, H: number, c: Camara, planos: Plano3D[]) {
    const gl = this.gl
    if (this.tamM !== `${W}x${H}`) {
      this.tamM = `${W}x${H}`
      const cfg = (t: WebGLTexture, u: number, a: number, f: number, k: number) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, a, W, H, 0, f, k, null); for (const [n, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, n, v) }
      cfg(this.texM, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE); cfg(this.texP, 2, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT)
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texM, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.texP, 0)
    }
    // No se puede leer una textura mientras se escribe en ella
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    const vivas = new Set(mallas.map(m => m.tris))
    for (const [t, x] of this.bufs) if (!vivas.has(t)) { gl.deleteVertexArray(x.vao); gl.deleteBuffer(x.b); this.bufs.delete(t) }
    if (mallas.length) {
      gl.useProgram(this.progM); gl.enable(gl.DEPTH_TEST)
      const u = (n: string) => gl.getUniformLocation(this.progM, n)
      gl.uniform3fv(u('caja'), c.caja.slice(0, 3)); gl.uniform3f(u('origen'), c.caja[3] || 0, c.caja[4] || 0, c.caja[5] || 0); this.ponerPlanos(this.progM, planos); gl.uniform3fv(u('der'), c.der); gl.uniform3fv(u('arr'), c.arr); gl.uniform3fv(u('fre'), c.fre); gl.uniform2fv(u('marco'), c.marco); gl.uniform2fv(u('corre'), c.corre)
      for (const m of mallas) {
        let x = this.bufs.get(m.tris)
        if (!x) { x = { vao: gl.createVertexArray()!, b: gl.createBuffer()! }; gl.bindVertexArray(x.vao); gl.bindBuffer(gl.ARRAY_BUFFER, x.b); gl.bufferData(gl.ARRAY_BUFFER, m.tris, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); this.bufs.set(m.tris, x) }
        gl.bindVertexArray(x.vao); gl.uniform3fv(u('tono'), m.color); gl.uniform1i(u('cortar'), m.cortar ? 1 : 0); gl.drawArrays(gl.TRIANGLES, 0, m.tris.length / 3)
      }
      gl.disable(gl.DEPTH_TEST)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(this.vaoV); gl.useProgram(this.prog)
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.texM); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.texP); gl.activeTexture(gl.TEXTURE0)
  }

  dibujar(v: Vista3D, ancho: number, alto: number, rapido: boolean, mallas: Malla[] = []) {
    const gl = this.gl, e = rapido ? 0.5 : 1
    if (ancho < 2 || alto < 2) return
    const W = Math.round(ancho * e), H = Math.round(alto * e)
    if (this.lienzo.width !== W || this.lienzo.height !== H) { this.lienzo.width = W; this.lienzo.height = H }
    const cam = camara(this.caja, v, W, H), planos = this.planos(v)
    this.pintarMallas(mallas, W, H, cam, planos)
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT)
    const u = (n: string) => gl.getUniformLocation(this.prog, n), { der, arr, fre, marco, corre } = cam
    gl.uniform3fv(u('caja'), this.caja.slice(0, 3)); this.ponerPlanos(this.prog, planos); gl.uniform3fv(u('texel'), this.texel); gl.uniform3fv(u('der'), der); gl.uniform3fv(u('arr'), arr); gl.uniform3fv(u('fre'), fre)
    gl.uniform2fv(u('marco'), marco); gl.uniform2fv(u('corre'), corre)
    gl.uniform1f(u('paso'), this.paso * (rapido ? 1.6 : 0.7)); gl.uniform1f(u('nivel'), v.nivel); gl.uniform1f(u('fuerza'), v.tenue ? 0.07 : 1); gl.uniform1i(u('volumen'), this.tex ? 1 : 0); gl.uniform1i(u('modo'), ['hueso', 'tejidos', 'transparente', 'piel', 'aire'].indexOf(v.modo))
    gl.uniform3fv(u('escS'), this.escS); gl.uniform3fv(u('escA'), this.escA); gl.uniform1i(u('rapido'), rapido ? 1 : 0); gl.uniform1i(u('lineas'), v.cruz ? 1 : 0)
    if (v.cruz) { // el punto de la cruz, medido en los ejes de los cortes
      const g = (x: number[]) => v.base ? girar(v.base, x) : x, ejes = [g([1, 0, 0]), g([0, 1, 0]), g([0, 0, 1])], q = v.cruz.map((x, i) => x - medioCaja(this.caja, i))
      gl.uniform3fv(u('ejeX'), ejes[0]); gl.uniform3fv(u('ejeY'), ejes[1]); gl.uniform3fv(u('ejeZ'), ejes[2]); gl.uniform3fv(u('cruz'), ejes.map(e => por(e, q))); gl.uniform1f(u('grueso'), Math.max(marco[1] / H * 1.6, 0.12))
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  soltar() { for (const t of [this.tex, this.texS, this.texA]) if (t) this.gl.deleteTexture(t); this.gl.getExtension('WEBGL_lose_context')?.loseContext() }
}
