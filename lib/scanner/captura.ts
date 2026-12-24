// Junta en una imagen los paneles marcados con data-captura, con sus letras y un pie con los datos.
export async function componerCaptura(zona: HTMLElement, pieTexto: string): Promise<HTMLCanvasElement> {
  const z = zona.getBoundingClientRect(), e = Math.min(2, 2800 / z.width), pie = 34, c = document.createElement('canvas'); c.width = Math.round(z.width * e); c.height = Math.round((z.height + pie) * e)
  const g = c.getContext('2d')!; g.scale(e, e); g.fillStyle = '#1e293b'; g.fillRect(0, 0, z.width, z.height + pie)
  for (const el of Array.from(zona.querySelectorAll<HTMLElement>('[data-captura]'))) {
    const r = el.getBoundingClientRect(), x = r.left - z.left, y = r.top - z.top
    g.save(); g.beginPath(); g.rect(x, y, r.width, r.height); g.clip(); g.fillStyle = '#000'; g.fillRect(x, y, r.width, r.height)
    const l = el.querySelector('canvas'); if (l) g.drawImage(l, x, y, r.width, r.height)
    for (const s of Array.from(el.querySelectorAll('svg[aria-hidden]')).filter(s => !s.closest('button'))) {
      const q = s.getBoundingClientRect(), k = s.cloneNode(true) as SVGElement; k.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); k.setAttribute('width', String(q.width)); k.setAttribute('height', String(q.height)); k.setAttribute('font-family', 'sans-serif')
      const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(k)); await im.decode(); g.drawImage(im, q.left - z.left, q.top - z.top, q.width, q.height)
    }
    g.font = '700 14px system-ui, sans-serif'; g.fillStyle = '#fff'; g.shadowColor = '#000'; g.shadowBlur = 4; g.fillText(el.dataset.captura || '', x + 12, y + 22)
    const [a, b, d, h] = (el.dataset.bordes || '').split(','); g.font = '700 13px system-ui, sans-serif'
    if (a) g.fillText(a, x + 8, y + r.height / 2); if (b) g.fillText(b, x + r.width - 10 - g.measureText(b).width, y + r.height / 2); if (d) g.fillText(d, x + r.width / 2 + 4, y + 50); if (h) g.fillText(h, x + r.width / 2 + 4, y + r.height - 8)
    g.restore()
  }
  g.fillStyle = '#071B39'; g.fillRect(0, z.height, z.width, pie); g.fillStyle = '#fff'; g.font = '600 13px system-ui, sans-serif'; g.fillText(pieTexto, 12, z.height + 22, z.width - 24)
  return c
}
