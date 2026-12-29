'use client'
// Controles de la vista 3D: vistas listas, corte, zona, borrar partes y limpieza. Solo cambian lo que se ve en el 3D.
import { Eraser, FlipHorizontal2, LocateFixed, Undo2 } from 'lucide-react'
import type { Volumen } from '@/lib/scanner/dicom'
import { umbrales, type Borrado } from '@/lib/scanner/volumen3d'
import type { Ajustes3D, Corte3D, Modo3D, Vista3D, Zona3D } from '@/lib/scanner/render3d'
import type { V3 } from '@/lib/scanner/marcas'

const R = Math.PI / 2
type Previa = [string, Modo3D, (v: Volumen) => number]
const VISTAS: Previa[] = [['Hueso', 'hueso', () => 0.42], ['Dientes', 'hueso', () => 0.62], ['Con tejidos', 'tejidos', () => 0.42], ['Piel', 'piel', v => umbrales(v).piel], ['Vía aérea', 'aire', () => 0.42], ['Rayos X', 'transparente', () => 0.42]]
const CORTES: [Corte3D['cual'], string][] = [['frente', 'De frente'], ['lado', 'De lado'], ['arriba', 'De arriba']]
const ZONAS: [Zona3D['cual'] | null, string][] = [[null, 'Todo'], ['maxilar', 'Maxilar'], ['mandibula', 'Mandíbula'], ['cuadro', 'Un diente']]
const mirar = (c: Corte3D) => c.cual === 'frente' ? { giro: (c.alreves ? 2 * R : 0) + 0.3, inclinacion: 0.12 } : c.cual === 'lado' ? { giro: c.alreves ? R - 0.35 : 0.35 - R, inclinacion: 0.12 } : { giro: 0, inclinacion: c.alreves ? -1.05 : 1.05 }

export type AjustesVista = Omit<Ajustes3D, 'borrados'>
export const AJUSTES_INICIALES: AjustesVista = { zona: null, ruido: true, metal: false }

export default function Controles3D({ vol, vista, alVista, ajustes, alAjustes, borrados, alBorrados, borrando, alBorrar, cruz, lineas, alLineas, conMallas, titulo, chico }: {
  vol: Volumen; vista: Vista3D; alVista: (f: (v: Vista3D) => Vista3D) => void; ajustes: AjustesVista; alAjustes: (f: (a: AjustesVista) => AjustesVista) => void; borrados: Borrado[]; alBorrados: (f: (b: Borrado[]) => Borrado[]) => void
  borrando: boolean; alBorrar: () => void; cruz: V3; lineas: boolean; alLineas: (si: boolean) => void; conMallas: boolean; titulo: string; chico: (activo: boolean) => string
}) {
  const { corte } = vista, { zona } = ajustes, ayuda = 'text-xs font-medium text-slate-600', marca = 'flex min-h-10 cursor-pointer items-center gap-2 text-sm font-semibold text-slate-700', caja = 'h-4 w-4 shrink-0 accent-[#0596AF]', barra = 'mt-1 h-8 w-full accent-[#0596AF]'
  const activa = ([, m]: Previa, nombre: string) => vista.modo === m && (m !== 'hueso' || (nombre === 'Dientes') === vista.nivel >= 0.55)
  const cortar = (c: Corte3D | undefined, girar = true) => alVista(v => ({ ...v, corte: c, ...(c && girar ? { ...mirar(c), dx: 0, dy: 0 } : {}) }))
  const elegirZona = (cual: Zona3D['cual'] | null) => { alAjustes(a => ({ ...a, zona: cual && { cual, centro: cruz, lado: a.zona?.lado || 30 } })); alVista(v => ({ ...v, zoom: cual === 'cuadro' ? 1.25 : cual ? 1.6 : 1, dx: 0, dy: 0, corte: undefined })) }
  return <>
    <div><h3 className={titulo}>Vista 3D</h3>
      <div className="grid grid-cols-3 gap-2">{VISTAS.map(p => { const si = activa(p, p[0]); return <button key={p[0]} type="button" aria-pressed={si} className={chico(si)} onClick={() => alVista(v => ({ ...v, modo: p[1], nivel: p[2](vol) }))}>{p[0]}</button> })}</div>
      {vista.modo !== 'aire' && <><label htmlFor="sc-nivel" className="mt-4 flex justify-between text-xs font-semibold text-slate-600"><span>Más tejido</span><span>Solo lo más duro</span></label>
        <input id="sc-nivel" aria-label="Qué se ve en el 3D" type="range" min={0.05} max={0.9} step={0.01} value={vista.nivel} onChange={e => { const nivel = Number(e.target.value); alVista(v => ({ ...v, nivel })) }} className={barra} /></>}
      {vista.modo === 'aire' && <p className={`mt-2 ${ayuda}`}>Aire dentro de la cabeza, calculado en forma automática. Es para mostrar, no para medir la vía aérea.</p>}
      {conMallas && <label className={marca}><input type="checkbox" className={caja} checked={!!vista.tenue} onChange={e => { const tenue = e.target.checked; alVista(v => ({ ...v, tenue })) }} /> Hueso transparente</label>}
      <label className={marca}><input type="checkbox" className={caja} checked={lineas} onChange={e => alLineas(e.target.checked)} /> Líneas de los cortes en el 3D</label></div>

    <div><h3 className={titulo}>Cortar el 3D</h3>
      <div className="grid grid-cols-3 gap-2">{CORTES.map(([c, n]) => <button key={c} type="button" aria-pressed={corte?.cual === c} className={chico(corte?.cual === c)} onClick={() => cortar(corte?.cual === c ? undefined : { cual: c, pos: c === 'frente' ? 0.3 : 0.5, alreves: false })}>{n}</button>)}</div>
      {corte && <><label className="mt-3 block text-xs font-semibold text-slate-600">Cuánto se corta<input type="range" aria-label="Cuánto se corta" min={0} max={1} step={0.005} value={corte.pos} onChange={e => cortar({ ...corte, pos: Number(e.target.value) }, false)} className={barra} /></label>
        <div className="mt-1 grid grid-cols-2 gap-2"><button type="button" className={`${chico(false)} flex items-center justify-center gap-1.5`} onClick={() => cortar({ ...corte, alreves: !corte.alreves, pos: 1 - corte.pos })}><FlipHorizontal2 size={14} /> El otro lado</button><button type="button" className={chico(false)} onClick={() => cortar(undefined)}>Quitar corte</button></div></>}</div>

    <div><h3 className={titulo}>Zona</h3>
      <div className="grid grid-cols-2 gap-2">{ZONAS.map(([z, n]) => <button key={n} type="button" aria-pressed={(zona?.cual || null) === z} className={chico((zona?.cual || null) === z)} onClick={() => elegirZona(z)}>{n}</button>)}</div>
      {zona && <>
        <p className={`mt-2 ${ayuda}`}>{zona.cual === 'cuadro' ? 'Muestra el lugar donde está la cruz de los cortes.' : 'Se separa a la altura de la cruz: ponla entre los dientes de arriba y los de abajo.'}</p>
        {zona.cual === 'cuadro'
          ? <label className="mt-2 block text-xs font-semibold text-slate-600"><span className="flex justify-between"><span>Tamaño</span><span className="text-slate-800">{zona.lado} mm</span></span><input type="range" aria-label="Tamaño de la zona" min={15} max={80} step={5} value={zona.lado} onChange={e => { const lado = Number(e.target.value); alAjustes(a => ({ ...a, zona: a.zona && { ...a.zona, lado } })) }} className={barra} /></label>
          : <label className="mt-2 block text-xs font-semibold text-slate-600">Subir o bajar la separación<input type="range" aria-label="Altura de la separación" min={0} max={vol.dims[2] * vol.mm[2]} step={0.5} value={zona.centro[2]} onChange={e => { const z = Number(e.target.value); alAjustes(a => ({ ...a, zona: a.zona && { ...a.zona, centro: [a.zona.centro[0], a.zona.centro[1], z] } })) }} className={barra} /></label>}
        <button type="button" className={`${chico(false)} mt-1 flex w-full items-center justify-center gap-1.5`} onClick={() => alAjustes(a => ({ ...a, zona: a.zona && { ...a.zona, centro: cruz } }))}><LocateFixed size={14} /> Llevar a la cruz</button></>}</div>

    <div><h3 className={titulo}>Limpiar el 3D</h3>
      <button type="button" aria-pressed={borrando} className={`${chico(borrando)} flex w-full items-center justify-center gap-1.5`} onClick={alBorrar}><Eraser size={15} /> Borrar una parte</button>
      {borrados.length > 0 && <div className="mt-2 grid grid-cols-2 gap-2"><button type="button" className={`${chico(false)} flex items-center justify-center gap-1.5`} onClick={() => alBorrados(b => b.slice(0, -1))}><Undo2 size={14} /> Deshacer</button><button type="button" className={chico(false)} onClick={() => alBorrados(() => [])}>Recuperar todo</button></div>}
      <label className={`mt-2 ${marca}`}><input type="checkbox" className={caja} checked={ajustes.ruido} onChange={e => { const ruido = e.target.checked; alAjustes(a => ({ ...a, ruido })) }} /> Quitar puntos sueltos</label>
      <label className={marca}><input type="checkbox" className={caja} checked={ajustes.metal} onChange={e => { const metal = e.target.checked; alAjustes(a => ({ ...a, metal })) }} /> Bajar rayas del metal</label>
      <p className={ayuda}>Solo cambia el 3D. Los cortes y el archivo quedan iguales, así que revisa siempre los cortes.</p></div>
  </>
}
