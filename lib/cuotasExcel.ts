// Excel de cuotas de un convenio (sindicato), para enviarle al convenio el estado de sus afiliados.
// Hojas: 1. Resumen por paciente  2. Cuotas pagadas (una fila por cuota)  3. Detalle por prestación
// Una "cuota" = todos los pagos del paciente registrados en el mismo momento (misma fecha y boleta).

import { marca } from '@/lib/saas/marca'

const esc = (v: any) => (v ?? '').toString().replace(/[<>&'"]/g, (c: string) =>
  ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' } as Record<string, string>)[c])
const fechaCL = (f: any) => (f ? new Date(String(f).replace(' ', 'T')).toLocaleDateString('es-CL') : '')
const txt = (v: any, estilo = '') => `<Cell${estilo ? ` ss:StyleID="${estilo}"` : ''}><Data ss:Type="String">${esc(v)}</Data></Cell>`
const num = (v: any, estilo = 'Money') => `<Cell ss:StyleID="${estilo}"><Data ss:Type="Number">${Math.round(Number(v || 0))}</Data></Cell>`
const fila = (celdas: string[]) => `<Row>${celdas.join('')}</Row>`

export type PacienteCuotas = {
  nombre: string; rut: string | null
  items: { presupuesto_id: string; tratamiento: string; prestacion: string; pieza: string | null; precio: number; abonado: number }[]
  pagos: { fecha: string; monto: number; boleta: string | null; metodo: string | null; tratamiento: string }[]
}

export function agruparCuotas(pagos: PacienteCuotas['pagos']) {
  const m = new Map<string, { fecha: string; monto: number; boleta: string | null; metodos: Set<string>; tratamientos: Set<string> }>()
  for (const p of pagos) {
    const clave = `${p.fecha}|${p.boleta || ''}`
    const g = m.get(clave) || { fecha: p.fecha, monto: 0, boleta: p.boleta, metodos: new Set<string>(), tratamientos: new Set<string>() }
    g.monto += Number(p.monto || 0)
    if (p.metodo) g.metodos.add(p.metodo)
    if (p.tratamiento) g.tratamientos.add(p.tratamiento)
    m.set(clave, g)
  }
  return Array.from(m.values()).filter(c => c.monto > 0).sort((a, b) => new Date(a.fecha).getTime() - new Date(b.fecha).getTime())
}

function hoja(nombre: string, anchos: number[], titulo: string[], cabecera: string[], filas: string[]) {
  return `
 <Worksheet ss:Name="${esc(nombre)}">
  <Table>
   ${anchos.map(a => `<Column ss:Width="${a}"/>`).join('')}
   ${titulo.map((t, k) => fila([txt(t, k === 0 ? 'Title' : 'Sub')])).join('\n   ')}
   <Row></Row>
   ${fila(cabecera.map(c => txt(c, 'Header')))}
   ${filas.join('\n   ')}
  </Table>
 </Worksheet>`
}

export function xmlCuotasConvenio(opts: { convenio: string; maxCuotas: number | null; pacientes: PacienteCuotas[] }) {
  const hoy = new Date().toLocaleDateString('es-CL')
  const titulo = [`${marca().nombre} · Convenio ${opts.convenio.trim()}`, `Estado de cuotas al ${hoy}`]
  const pacs = opts.pacientes.filter(p => p.items.length).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))

  // 1. Resumen
  let tTotal = 0, tPagado = 0, tSaldo = 0
  const resumen = pacs.map(p => {
    const total = p.items.reduce((a, i) => a + i.precio, 0)
    const pagado = p.items.reduce((a, i) => a + i.abonado, 0)
    const saldo = Math.max(0, total - pagado)
    const cuotas = agruparCuotas(p.pagos)
    const ultima = cuotas[cuotas.length - 1]
    tTotal += total; tPagado += pagado; tSaldo += saldo
    const tratamientos = Array.from(new Set(p.items.map(i => i.tratamiento))).join(' / ')
    const cuotaTxt = opts.maxCuotas ? `${cuotas.length} de ${opts.maxCuotas}` : String(cuotas.length)
    return fila([
      txt(p.nombre), txt(p.rut || ''), txt(tratamientos), num(total), num(pagado), num(saldo, saldo > 0 ? 'MoneyRed' : 'Money'),
      txt(cuotaTxt, 'Center'), txt(ultima ? fechaCL(ultima.fecha) : '—', 'Center'), num(ultima?.monto || 0), txt(saldo > 0 ? 'Con saldo' : 'Pagado', saldo > 0 ? 'Red' : 'Green'),
    ])
  })
  resumen.push(fila([txt(''), txt(''), txt('TOTAL', 'Bold'), num(tTotal, 'BoldMoney'), num(tPagado, 'BoldMoney'), num(tSaldo, 'BoldMoney')]))

  // 2. Cuotas pagadas
  const cuotas = pacs.flatMap(p => agruparCuotas(p.pagos).map((c, k) => fila([
    txt(p.nombre), txt(p.rut || ''), txt(opts.maxCuotas ? `${k + 1} de ${opts.maxCuotas}` : String(k + 1), 'Center'), txt(fechaCL(c.fecha), 'Center'),
    txt(Array.from(c.tratamientos).join(' / ')), num(c.monto), txt(c.boleta || ''), txt(Array.from(c.metodos).join(', ')),
  ])))

  // 3. Detalle por prestación
  const detalle = pacs.flatMap(p => p.items.map(i => fila([
    txt(p.nombre), txt(p.rut || ''), txt(i.tratamiento), txt(i.prestacion), txt(i.pieza || 'General', 'Center'),
    num(i.precio), num(i.abonado), num(Math.max(0, i.precio - i.abonado)),
  ])))

  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:html="http://www.w3.org/TR/REC-html40">
 <Styles>
  <Style ss:ID="Header"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#071B39" ss:Pattern="Solid"/></Style>
  <Style ss:ID="Money"><NumberFormat ss:Format="&quot;$&quot;#,##0"/></Style>
  <Style ss:ID="MoneyRed"><Font ss:Color="#C0262D"/><NumberFormat ss:Format="&quot;$&quot;#,##0"/></Style>
  <Style ss:ID="Title"><Font ss:Bold="1" ss:Size="14"/></Style>
  <Style ss:ID="Sub"><Font ss:Color="#555555"/></Style>
  <Style ss:ID="Center"><Alignment ss:Horizontal="Center"/></Style>
  <Style ss:ID="Bold"><Font ss:Bold="1"/><Alignment ss:Horizontal="Right"/></Style>
  <Style ss:ID="BoldMoney"><Font ss:Bold="1"/><NumberFormat ss:Format="&quot;$&quot;#,##0"/></Style>
  <Style ss:ID="Red"><Font ss:Bold="1" ss:Color="#C0262D"/></Style>
  <Style ss:ID="Green"><Font ss:Bold="1" ss:Color="#2E7D32"/></Style>
 </Styles>${hoja('Resumen por paciente', [190, 85, 230, 85, 85, 85, 70, 80, 90, 75], titulo,
    ['Paciente', 'RUT', 'Tratamiento', 'Total', 'Pagado', 'Saldo', 'Cuotas', 'Última cuota', 'Monto últ. cuota', 'Estado'], resumen)}${hoja('Cuotas pagadas', [190, 85, 60, 80, 230, 85, 80, 130], titulo,
    ['Paciente', 'RUT', 'Cuota', 'Fecha', 'Tratamiento', 'Monto', 'N° boleta', 'Medio de pago'], cuotas)}${hoja('Detalle por prestación', [190, 85, 200, 260, 70, 85, 85, 85], titulo,
    ['Paciente', 'RUT', 'Tratamiento', 'Prestación', 'Pieza', 'Precio', 'Pagado', 'Saldo'], detalle)}
</Workbook>`
}
