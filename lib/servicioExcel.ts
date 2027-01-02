// Excel para cobrarle al convenio: una fila por prestación, con póliza, tipo de urgencia e ID de servicio.
import { marca } from '@/lib/saas/marca'

const esc = (v: any) => (v ?? '').toString().replace(/[<>&'"]/g, (c: string) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' } as Record<string, string>)[c])
const txt = (v: any, e = '') => `<Cell${e ? ` ss:StyleID="${e}"` : ''}><Data ss:Type="String">${esc(v)}</Data></Cell>`
const num = (v: number, e = 'Money') => `<Cell ss:StyleID="${e}"><Data ss:Type="Number">${Math.round(v || 0)}</Data></Cell>`
const fila = (l: string[]) => `<Row>${l.join('')}</Row>`

export type FilaServicio = { fecha: string; paciente: string; rut: string; poliza: string; urgencia: string; servicio: string; prestacion: string; pieza: string; doctor: string; valor: number; pagado: number; boleta: string; estado: string; dias: number | null }
export function xmlServicios(o: { convenio: string; detalle: string; filas: FilaServicio[] }) {
  const suma = (k: 'valor' | 'pagado') => o.filas.reduce((a, f) => a + f[k], 0)
  const cab = ['Fecha atención', 'Paciente', 'RUT', 'Póliza', 'Tipo de urgencia', 'ID de servicio', 'Prestación', 'Pieza', 'Doctor', 'Valor', 'Pagado', 'Por cobrar', 'N° boleta o factura', 'Estado', 'Días sin pago']
  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Header"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#071B39" ss:Pattern="Solid"/></Style>
  <Style ss:ID="Money"><NumberFormat ss:Format="&quot;$&quot;#,##0"/></Style>
  <Style ss:ID="Title"><Font ss:Bold="1" ss:Size="14"/></Style>
  <Style ss:ID="Sub"><Font ss:Color="#555555"/></Style>
  <Style ss:ID="Bold"><Font ss:Bold="1"/></Style>
  <Style ss:ID="BoldMoney"><Font ss:Bold="1"/><NumberFormat ss:Format="&quot;$&quot;#,##0"/></Style>
 </Styles>
 <Worksheet ss:Name="${esc(o.convenio)}"><Table>
  ${[85, 190, 85, 90, 130, 100, 230, 50, 170, 75, 75, 80, 110, 90, 80].map(a => `<Column ss:Width="${a}"/>`).join('')}
  ${fila([txt(`${marca().nombre} · ${o.convenio}`, 'Title')])}
  ${fila([txt(o.detalle, 'Sub')])}
  <Row></Row>
  ${fila(cab.map(c => txt(c, 'Header')))}
  ${o.filas.map(f => fila([txt(f.fecha), txt(f.paciente), txt(f.rut), txt(f.poliza), txt(f.urgencia), txt(f.servicio), txt(f.prestacion), txt(f.pieza), txt(f.doctor), num(f.valor), num(f.pagado), num(f.valor - f.pagado), txt(f.boleta), txt(f.estado), f.dias === null ? txt('') : `<Cell><Data ss:Type="Number">${f.dias}</Data></Cell>`])).join('\n  ')}
  ${fila([...Array(8).fill(txt('')), txt('TOTAL', 'Bold'), num(suma('valor'), 'BoldMoney'), num(suma('pagado'), 'BoldMoney'), num(suma('valor') - suma('pagado'), 'BoldMoney')])}
 </Table></Worksheet>
</Workbook>`
}
