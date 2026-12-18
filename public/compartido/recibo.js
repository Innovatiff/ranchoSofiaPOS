// Recibos, cortes de caja y etiquetas: generación de HTML e impresión.
import { html, crudo } from './ui.js';
import { estado, zona } from './datos.js';
import { dinero, fechaHora, METODOS } from './calculos.js';

/** Imprime un fragmento HTML usando el área oculta #impresion. */
export function imprimir(contenido) {
  let area = document.getElementById('impresion');
  if (!area) { area = document.createElement('div'); area.id = 'impresion'; document.body.appendChild(area); }
  area.innerHTML = String(contenido);
  // Recibos y cortes van en papel angosto: márgenes de página mínimos para aprovecharlo.
  let pagina = null;
  if (area.querySelector('.recibo')) {
    pagina = document.createElement('style');
    pagina.textContent = '@media print { @page { margin: 3mm; } }';
    document.head.appendChild(pagina);
  }
  const limpiar = () => { area.innerHTML = ''; pagina?.remove(); window.removeEventListener('afterprint', limpiar); };
  window.addEventListener('afterprint', limpiar);
  setTimeout(() => window.print(), 60);
}

/** HTML del recibo de una venta o devolución (80 mm). */
export function htmlRecibo(v) {
  const c = estado.config;
  const esDev = v.tipo === 'devolucion';
  const nombreImp = v.impuesto_nombre || c.impuesto_nombre || 'Impuesto';
  const tasa = ((v.impuesto_bp ?? c.impuesto_bp) / 100).toFixed(2).replace(/\.?0+$/, '');
  return html`
    <div class="recibo">
      <h1>${c.nombre}</h1>
      <div class="cen">${c.giro || ''}</div>
      ${c.direccion ? html`<div class="cen">${c.direccion}</div>` : ''}
      ${c.ciudad ? html`<div class="cen">${c.ciudad}</div>` : ''}
      ${c.telefono ? html`<div class="cen">Tel. ${c.telefono}</div>` : ''}
      ${c.num_fiscal ? html`<div class="cen peq">${nombreImp} # ${c.num_fiscal}</div>` : ''}
      <div class="sep"></div>
      <table class="enc">
        <tr><td>${esDev ? 'DEVOLUCIÓN' : 'Recibo'} <strong>${v.folio}</strong></td><td class="d">${fechaHora(v.fecha, zona())}</td></tr>
        <tr><td>${v.caja_nombre || ''}</td><td class="d">Atendió: ${v.empleado_nombre || ''}</td></tr>
        ${esDev && v.venta_origen_folio ? html`<tr><td colspan="2">De la venta ${v.venta_origen_folio}</td></tr>` : ''}
      </table>
      <div class="sep"></div>
      <table>
        ${v.items.map((it) => html`
          <tr><td colspan="2"><strong>${it.nombre}</strong>${it.detalle ? ` · ${it.detalle}` : ''}</td></tr>
          <tr>
            <td class="peq">${it.cantidad} × ${dinero(it.precio)}${it.descuento ? ` − desc. ${dinero(Math.abs(it.descuento))}` : ''}${it.gravable === false ? ' (exento)' : ''}</td>
            <td class="d">${dinero(it.incluye_impuesto ? it.total : it.neto)}</td>
          </tr>`)}
      </table>
      <div class="sep"></div>
      <table>
        <tr><td>Subtotal</td><td class="d">${dinero(v.subtotal)}</td></tr>
        ${v.descuento ? html`<tr><td class="peq">Descuentos aplicados</td><td class="d peq">${dinero(v.descuento)}</td></tr>` : ''}
        <tr><td>${nombreImp} ${tasa}%</td><td class="d">${dinero(v.impuesto)}</td></tr>
        ${v.redondeo ? html`<tr><td>Redondeo efectivo</td><td class="d">${dinero(v.redondeo)}</td></tr>` : ''}
        <tr class="total"><td>${esDev ? 'REEMBOLSO' : 'TOTAL'}</td><td class="d">${dinero(v.total_cobrado ?? v.total)}</td></tr>
      </table>
      <div class="sep"></div>
      <table>
        ${(v.pagos || []).map((p) => html`
          <tr><td>${METODOS[p.metodo] || p.metodo}</td><td class="d">${dinero(p.recibido ?? p.monto)}</td></tr>`)}
        ${v.cambio ? html`<tr><td><strong>Cambio</strong></td><td class="d"><strong>${dinero(v.cambio)}</strong></td></tr>` : ''}
      </table>
      ${esDev && v.motivo ? html`<div class="sep"></div><div class="peq">Motivo: ${v.motivo}</div>` : ''}
      <div class="sep"></div>
      ${c.recibo_pie ? html`<div class="cen"><strong>${c.recibo_pie}</strong></div>` : ''}
      ${c.recibo_politica ? html`<div class="cen peq">${c.recibo_politica}</div>` : ''}
      <div class="cen peq" style="margin-top:6px">${v.articulos ? `${Math.abs(v.articulos)} artículo${Math.abs(v.articulos) === 1 ? '' : 's'}` : ''}</div>
    </div>`;
}

export function imprimirRecibo(venta) { imprimir(htmlRecibo(venta)); }

/** HTML del corte de caja. r = resumirTurno(turno, ventas) */
export function htmlCorte(turno, r) {
  const c = estado.config;
  const cerrado = turno.estado === 'cerrado';
  const fila = (a, b, fuerte = false) => html`<tr><td>${fuerte ? html`<strong>${a}</strong>` : a}</td><td class="d">${fuerte ? html`<strong>${b}</strong>` : b}</td></tr>`;
  return html`
    <div class="recibo">
      <h1>${c.nombre}</h1>
      <div class="cen"><strong>CORTE DE CAJA</strong> · ${turno.caja_nombre}</div>
      <div class="sep"></div>
      <table class="enc">
        ${fila('Apertura', fechaHora(turno.abierto, zona()))}
        ${fila('Abrió', turno.abierto_por?.nombre || '')}
        ${cerrado ? fila('Cierre', fechaHora(turno.cerrado, zona())) : ''}
        ${cerrado ? fila('Cerró', turno.cerrado_por?.nombre || '') : ''}
      </table>
      <div class="sep"></div>
      <table>
        ${fila('Ventas (transacciones)', r.transacciones)}
        ${fila('Total vendido', dinero(r.total), true)}
        ${r.devoluciones ? fila('Devoluciones incluidas', dinero(r.devoluciones)) : ''}
        ${Object.entries(r.por_metodo).filter(([, m]) => m).map(([k, m]) => fila(`  ${METODOS[k] || k}`, dinero(m)))}
      </table>
      <div class="sep"></div>
      <table>
        ${fila('Fondo inicial', dinero(turno.fondo_inicial))}
        ${fila('+ Ventas en efectivo', dinero(r.por_metodo.efectivo || 0))}
        ${fila('+ Entradas de efectivo', dinero(r.entradas))}
        ${fila('− Salidas de efectivo', dinero(r.salidas))}
        ${fila('Efectivo esperado', dinero(r.efectivo_esperado), true)}
        ${cerrado ? fila('Efectivo contado', dinero(turno.efectivo_contado), true) : ''}
        ${cerrado ? fila(turno.diferencia === 0 ? 'Diferencia' : turno.diferencia > 0 ? 'Sobrante' : 'Faltante', dinero(Math.abs(turno.diferencia)), true) : ''}
      </table>
      ${(turno.movimientos || []).length ? html`
        <div class="sep"></div>
        <div class="peq"><strong>Movimientos de efectivo</strong></div>
        <table>${turno.movimientos.map((m) => html`<tr><td class="peq">${m.tipo === 'entrada' ? '+' : '−'} ${m.motivo}</td><td class="d peq">${dinero(m.monto)}</td></tr>`)}</table>` : ''}
      ${turno.notas ? html`<div class="sep"></div><div class="peq">Notas: ${turno.notas}</div>` : ''}
      <div class="sep"></div>
      <div class="cen peq">Impreso ${fechaHora(new Date(), zona())}</div>
    </div>`;
}

// ── Código de barras Code 128 (subconjunto B) para etiquetas ───────────────

const PATRONES = '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'.split(' ');

/** SVG de un código de barras Code 128-B para el texto dado (ASCII imprimible). */
export function codigo128(texto, { alto = 40 } = {}) {
  const limpio = String(texto).replace(/[^\x20-\x7e]/g, '');
  const codigos = [104, ...[...limpio].map((ch) => ch.charCodeAt(0) - 32)];
  const suma = codigos.reduce((s, c, i) => s + c * (i || 1), 0) % 103;
  codigos.push(suma, 106);
  let x = 10; let barras = '';
  for (const c of codigos) {
    [...PATRONES[c]].forEach((ancho, i) => {
      const w = Number(ancho);
      if (i % 2 === 0) barras += `<rect x="${x}" y="0" width="${w}" height="${alto}"/>`;
      x += w;
    });
  }
  return crudo(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x + 10} ${alto}" preserveAspectRatio="none" fill="#000" shape-rendering="crispEdges">${barras}</svg>`);
}

/** Hoja de etiquetas con precio y código (SKU o código de barras) para productos sin código de fábrica. */
export function htmlEtiquetas(productos, { copias = 1, precioDe = (p) => p.precio } = {}) {
  const lista = productos.flatMap((p) => Array.from({ length: copias }, () => p));
  return html`<div class="etiquetas">${lista.map((p) => html`
    <div class="etiqueta-prod">
      <div class="nom">${p.nombre}${p.detalle ? ` · ${p.detalle}` : ''}</div>
      <div class="pre">${dinero(precioDe(p))}</div>
      ${codigo128(p.codigo || p.sku)}
      <div>${p.codigo || p.sku}</div>
    </div>`)}</div>`;
}
