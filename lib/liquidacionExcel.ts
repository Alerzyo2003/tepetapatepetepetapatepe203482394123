// Excel de liquidación (antes o después de cerrar): 3 hojas con las mismas columnas.
// 1. Pagados (a liquidar / pagados en el cierre)  2. Pagos parciales  3. Deudas
// Columnas: Fecha, Paciente, Prestación, Pieza, Convenio, Total prest., Total pagado, % pagado, y el monto de la hoja.

const esc = (v: any) => (v ?? '').toString().replace(/[<>&'"]/g, (c: string) =>
  ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' } as Record<string, string>)[c])

const fechaCL = (f: any) => (f ? new Date(String(f).replace(' ', 'T')).toLocaleDateString('es-CL') : 'S/F')
const pieza = (i: any) => (i.diente ? String(i.diente) : 'General') + (i.cara ? ` (${i.cara})` : '')

export const porcentajePagado = (i: any) => {
  const total = Number(i.costoTotalPrestacion || 0)
  if (!(total > 0)) return i.tipo === 'Atención' ? 1 : 0
  return Math.max(0, Math.min(1, Number(i.pagadoTotalPrestacion || 0) / total))
}
export const textoConvenio = (i: any) => (i.convenio && String(i.convenio).trim()) || 'Sin convenio'

type Hoja = { nombre: string; titulo: string; filas: any[]; columnaFinal: string; valorFinal: (i: any) => number; etiquetaTotal: string }

function hojaXml(h: Hoja) {
  const filas = h.filas.map(i => `
   <Row>
    <Cell><Data ss:Type="String">${esc(fechaCL(i.fecha))}</Data></Cell>
    <Cell><Data ss:Type="String">${esc(i.paciente)}</Data></Cell>
    <Cell><Data ss:Type="String">${esc(i.prestacion)}</Data></Cell>
    <Cell><Data ss:Type="String">${esc(pieza(i))}</Data></Cell>
    <Cell><Data ss:Type="String">${esc(textoConvenio(i))}</Data></Cell>
    <Cell ss:StyleID="Money"><Data ss:Type="Number">${Math.round(Number(i.costoTotalPrestacion || 0))}</Data></Cell>
    <Cell ss:StyleID="Money"><Data ss:Type="Number">${Math.round(Number(i.pagadoTotalPrestacion || 0))}</Data></Cell>
    <Cell ss:StyleID="Pct"><Data ss:Type="Number">${porcentajePagado(i).toFixed(4)}</Data></Cell>
    <Cell ss:StyleID="Money"><Data ss:Type="Number">${Math.round(h.valorFinal(i))}</Data></Cell>
   </Row>`).join('')
  const total = h.filas.reduce((acc, i) => acc + h.valorFinal(i), 0)
  const cab = ['Fecha', 'Paciente', 'Prestación', 'Pieza', 'Convenio', 'Total Prest.', 'Total Pagado', '% Pagado', h.columnaFinal]
  return `
 <Worksheet ss:Name="${esc(h.nombre)}">
  <Table>
   <Column ss:Width="75"/><Column ss:Width="180"/><Column ss:Width="250"/><Column ss:Width="90"/><Column ss:Width="140"/>
   <Column ss:Width="90"/><Column ss:Width="90"/><Column ss:Width="70"/><Column ss:Width="100"/>
   <Row><Cell ss:StyleID="Title"><Data ss:Type="String">${esc(h.titulo)}</Data></Cell></Row>
   <Row>${cab.map(c => `<Cell ss:StyleID="Header"><Data ss:Type="String">${esc(c)}</Data></Cell>`).join('')}</Row>
   ${filas}
   <Row>
    <Cell ss:Index="8" ss:StyleID="BoldRight"><Data ss:Type="String">${esc(h.etiquetaTotal)}</Data></Cell>
    <Cell ss:StyleID="BoldMoney"><Data ss:Type="Number">${Math.round(total)}</Data></Cell>
   </Row>
  </Table>
 </Worksheet>`
}

export function xmlLiquidacion(opts: {
  encabezado?: string[]          // líneas de título en la primera hoja
  pagados: any[]
  parciales: any[]
  deudas: any[]
  cerrada?: boolean              // true = cierre ya pagado
}) {
  const falta = (i: any) => Math.max(0, Number(i.costoTotalPrestacion || 0) - Number(i.pagadoTotalPrestacion || 0))
  const hojas: Hoja[] = [
    {
      nombre: opts.cerrada ? '1. Pagados en el cierre' : '1. Pagados (A Liquidar)',
      titulo: (opts.encabezado || []).join(' · ') || 'TRATAMIENTOS PAGADOS AL 100%',
      filas: opts.pagados, columnaFinal: opts.cerrada ? 'Pagado al Dr.' : 'Honorario Dr.',
      valorFinal: i => Number(i.honorario || 0), etiquetaTotal: opts.cerrada ? 'TOTAL PAGADO:' : 'TOTAL HONORARIOS:',
    },
    {
      nombre: '2. Parciales (Aun No)', titulo: 'PACIENTES CON PAGOS PARCIALES (aún no se liquidan)',
      filas: opts.parciales, columnaFinal: 'Falta Pagar', valorFinal: falta, etiquetaTotal: 'TOTAL POR PAGAR:',
    },
    {
      nombre: '3. Deudas (Sin Pago)', titulo: 'PACIENTES CON DEUDA (SIN PAGOS)',
      filas: opts.deudas, columnaFinal: 'Deuda Total', valorFinal: falta, etiquetaTotal: 'TOTAL DEUDAS:',
    },
  ]
  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:html="http://www.w3.org/TR/REC-html40">
 <Styles>
  <Style ss:ID="Header"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#0A111F" ss:Pattern="Solid"/></Style>
  <Style ss:ID="Money"><NumberFormat ss:Format="&quot;$&quot;#,##0"/></Style>
  <Style ss:ID="Pct"><NumberFormat ss:Format="0%"/></Style>
  <Style ss:ID="Title"><Font ss:Bold="1" ss:Size="14"/></Style>
  <Style ss:ID="BoldRight"><Font ss:Bold="1"/><Alignment ss:Horizontal="Right"/></Style>
  <Style ss:ID="BoldMoney"><Font ss:Bold="1"/><NumberFormat ss:Format="&quot;$&quot;#,##0"/></Style>
 </Styles>${hojas.map(hojaXml).join('')}
</Workbook>`
}
