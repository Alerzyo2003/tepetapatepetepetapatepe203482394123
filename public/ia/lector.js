// Corre los modelos en un hilo aparte, dentro del navegador: la radiografía no sale del equipo.
/* global importScripts, ort, caches */
importScripts('/ia/ort.wasm.min.js')
ort.env.wasm.wasmPaths = '/ia/'
ort.env.wasm.numThreads = 1
const CAJA = 'ia-rx', sesiones = {}

// Baja el modelo una sola vez y lo deja guardado en el navegador
async function traer(url, avisar) {
  let guardado = null; try { guardado = await caches.open(CAJA); const r = await guardado.match(url); if (r) return new Uint8Array(await r.arrayBuffer()) } catch { guardado = null }
  const r = await fetch(url); if (!r.ok) throw new Error('descarga ' + r.status)
  const total = Number(r.headers.get('content-length')) || 0, partes = []; let n = 0, antes = -1
  for (const l = r.body.getReader(); ;) { const { done, value } = await l.read(); if (done) break; partes.push(value); n += value.length; const p = total ? Math.min(99, Math.floor(n / total * 100)) : -1; if (p !== antes) { antes = p; avisar(p) } }
  const b = new Uint8Array(n); let k = 0; for (const p of partes) { b.set(p, k); k += p.length }
  if (total && !r.headers.get('content-encoding') && n !== total) throw new Error('descarga incompleta')
  if (guardado) try { await guardado.put(url, new Response(b)) } catch { /* sin espacio: se bajará otra vez */ }
  return b
}
// Cajas [x, y, ancho, alto, seguridad, clase] sin repetidas
function cajas(d, filas, n, minimo) {
  const l = []
  for (let i = 0; i < n; i++) { let c = -1, q = minimo; for (let k = 4; k < filas; k++) if (d[k * n + i] >= q) { q = d[k * n + i]; c = k - 4 } if (c >= 0) l.push([d[i] - d[2 * n + i] / 2, d[n + i] - d[3 * n + i] / 2, d[2 * n + i], d[3 * n + i], q, c]) }
  l.sort((a, b) => b[4] - a[4]); const r = []
  const comun = (a, b) => { const w = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]), h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]); if (w <= 0 || h <= 0) return 0; return w * h / (a[2] * a[3] + b[2] * b[3] - w * h) }
  for (const x of l) if (r.length < 80 && r.every(y => comun(x, y) < (x[5] === y[5] ? 0.5 : 0.75))) r.push(x)
  return r
}
onmessage = async e => {
  const { id, url, lado, datos, minimo } = e.data
  try {
    if (!sesiones[url]) { const b = await traer(url, p => postMessage({ id, bajando: p })); postMessage({ id, leyendo: true }); sesiones[url] = await ort.InferenceSession.create(b, { executionProviders: ['wasm'] }) }
    postMessage({ id, leyendo: true })
    const s = sesiones[url], t = new ort.Tensor('float32', datos, [1, 3, lado, lado]), r = (await s.run({ [s.inputNames[0]]: t }))[s.outputNames[0]]
    postMessage({ id, cajas: cajas(r.data, r.dims[1], r.dims[2], minimo) })
  } catch (x) { postMessage({ id, error: String((x && x.message) || x) }) }
}
