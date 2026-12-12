// Reportes: resultados del negocio en cualquier periodo.
import { html, ico, montar, cargando, descargar, avisarError, vacio } from '../../compartido/ui.js';
import { estado, zona, consultarVentas } from '../../compartido/datos.js';
import { dinero, dineroCorto, resumirVentas, diasEntre, diaCorto, numero, aCsv, aCampo, sumarDias, METODOS } from '../../compartido/calculos.js';
import { columnas, barrasH } from '../../compartido/graficas.js';
import { imprimir } from '../../compartido/recibo.js';
import { kpi, delta, selectorRango, textoRango } from './comun.js';

export function vista(el) {
  const rango = selectorRango('7d');
  let r = null; let previo = null; let peticion = 0;

  montar(el, html`
    <div class="herramientas" data-periodo>
      ${rango.html}
      <div class="fila separa">
        <button type="button" class="btn btn-sec" data-csv>${ico('download', 16)} Exportar</button>
        <button type="button" class="btn btn-sec" data-imprimir>${ico('printer', 16)} Imprimir</button>
      </div>
    </div>
    <div data-cuerpo>${cargando('Preparando reporte…')}</div>`);

  const pintar = () => {
    const cuerpo = el.querySelector('[data-cuerpo]');
    const per = rango.valor();
    const imp = estado.config.impuesto_nombre;
    if (!r.transacciones && !r.num_devoluciones) {
      montar(cuerpo, html`<section class="tarjeta">${vacio({ icono: 'chart-column', titulo: 'Sin ventas en este periodo', texto: `No hay transacciones registradas en ${textoRango(per)}.` })}</section>`);
      return;
    }
    montar(cuerpo, html`
      <div class="rejilla rejilla-4">
        ${kpi({ nombre: 'Ventas netas', valor: dinero(r.ventas_netas), icono: 'dollar-sign', heroe: true, nota: delta(r.ventas_netas, previo?.ventas_netas, 'vs. periodo anterior') })}
        ${kpi({ nombre: 'Ganancia bruta', valor: dinero(r.utilidad), icono: 'trending-up', nota: r.margen != null ? `Margen ${r.margen.toFixed(1)}% sobre ventas sin ${imp}` : '' })}
        ${kpi({ nombre: 'Transacciones', valor: numero(r.transacciones), icono: 'receipt', nota: `Ticket promedio ${dinero(r.ticket_promedio)}` })}
        ${kpi({ nombre: `${imp} cobrado`, valor: dinero(r.impuesto), icono: 'landmark', nota: `Ventas sin ${imp}: ${dinero(r.subtotal)}` })}
      </div>
      <div class="rejilla rejilla-4 mt-2">
        ${kpi({ nombre: 'Artículos vendidos', valor: numero(r.articulos), nota: r.transacciones ? `${(r.articulos / r.transacciones).toFixed(1)} por venta` : '' })}
        ${kpi({ nombre: 'Devoluciones', valor: dinero(Math.abs(r.devoluciones)), nota: `${r.num_devoluciones} ${r.num_devoluciones === 1 ? 'devolución' : 'devoluciones'}` })}
        ${kpi({ nombre: 'Descuentos otorgados', valor: dinero(r.descuentos) })}
        ${kpi({ nombre: 'Costo de lo vendido', valor: dinero(r.costo) })}
      </div>
      <div class="reporte-rejilla">
        <section class="tarjeta ancho">
          <div class="tarjeta-cab"><h3 data-titulo-serie></h3></div>
          <div class="tarjeta-cuerpo"><div data-serie></div></div>
        </section>
        <section class="tarjeta"><div class="tarjeta-cab"><h3>Ventas por categoría <span class="sub">sin ${imp}</span></h3></div><div class="tarjeta-cuerpo"><div data-categorias></div></div></section>
        <section class="tarjeta"><div class="tarjeta-cab"><h3>Formas de pago</h3></div><div class="tarjeta-cuerpo"><div data-metodos></div></div></section>
        <section class="tarjeta ancho">
          <div class="tarjeta-cab"><h3>Productos más vendidos</h3></div>
          <div class="tabla-caja mt-2"><table class="tabla">
            <thead><tr><th>#</th><th>Producto</th><th class="der">Piezas</th><th class="der">Ventas sin ${imp}</th><th class="der">Ganancia</th><th class="der">Margen</th></tr></thead>
            <tbody>${r.por_producto.slice(0, 15).map((p, i) => html`<tr>
              <td class="texto-3 num">${i + 1}</td>
              <td><span class="fuerte">${p.nombre}</span>${p.detalle ? html` <span class="texto-3 chico">· ${p.detalle}</span>` : ''}</td>
              <td class="der num">${p.cantidad}</td><td class="der num fuerte">${dinero(p.neto)}</td>
              <td class="der num">${dinero(p.utilidad)}</td><td class="der num texto-2">${p.neto > 0 ? `${((p.utilidad / p.neto) * 100).toFixed(0)}%` : '—'}</td>
            </tr>`)}</tbody></table></div>
        </section>
        <section class="tarjeta">
          <div class="tarjeta-cab"><h3>Por empleado</h3></div>
          <div class="tabla-caja mt-2"><table class="tabla tabla-compacta">
            <thead><tr><th>Empleado</th><th class="der">Ventas</th><th class="der">Total</th></tr></thead>
            <tbody>${r.por_empleado.map((e) => html`<tr><td class="fuerte">${e.nombre}</td><td class="der num">${e.transacciones}</td><td class="der num fuerte">${dinero(e.total)}</td></tr>`)}</tbody></table></div>
        </section>
        <section class="tarjeta">
          <div class="tarjeta-cab"><h3>Por caja</h3></div>
          <div class="tabla-caja mt-2"><table class="tabla tabla-compacta">
            <thead><tr><th>Caja</th><th class="der">Ventas</th><th class="der">Total</th></tr></thead>
            <tbody>${r.por_caja.map((c) => html`<tr><td class="fuerte">${c.nombre}</td><td class="der num">${c.transacciones}</td><td class="der num fuerte">${dinero(c.total)}</td></tr>`)}</tbody></table></div>
        </section>
      </div>`);

    const unDia = per.desde === per.hasta;
    cuerpo.querySelector('[data-titulo-serie]').innerHTML = html`${unDia ? 'Ventas por hora' : 'Ventas por día'} <span class="sub">${textoRango(per)}</span>`.toString();
    if (unDia) {
      const conVentas = r.por_hora.filter((h) => h.total !== 0).map((h) => h.hora);
      const ini = Math.min(9, ...conVentas); const fin = Math.max(19, ...conVentas);
      columnas(cuerpo.querySelector('[data-serie]'), r.por_hora.slice(ini, fin + 1).map((h) => ({
        etiqueta: `${h.hora % 12 || 12}${h.hora < 12 ? 'a' : 'p'}`, valor: h.total, titulo: `${h.hora % 12 || 12}:00 ${h.hora < 12 ? 'a. m.' : 'p. m.'} · ${h.transacciones} venta${h.transacciones === 1 ? '' : 's'}`,
      })), { formato: dinero, formatoEje: dineroCorto, alto: 240 });
    } else {
      const porDia = new Map(r.por_dia.map((d) => [d.dia, d]));
      columnas(cuerpo.querySelector('[data-serie]'), diasEntre(per.desde, per.hasta).map((dia) => {
        const d = porDia.get(dia);
        return { etiqueta: diaCorto(dia), valor: d?.total || 0, titulo: `${diaCorto(dia, { diaSemana: true })} · ${d?.transacciones || 0} venta${d?.transacciones === 1 ? '' : 's'}` };
      }), { formato: dinero, formatoEje: dineroCorto, alto: 240 });
    }
    barrasH(cuerpo.querySelector('[data-categorias]'), r.por_categoria.slice(0, 8).map((c) => ({ nombre: c.nombre, valor: c.neto, nota: `${c.cantidad} pza${c.cantidad === 1 ? '' : 's'}` })), { formato: dinero });
    barrasH(cuerpo.querySelector('[data-metodos]'), r.por_metodo.map((m) => ({ nombre: METODOS[m.metodo] || m.metodo, valor: m.total, nota: `${m.pagos} pago${m.pagos === 1 ? '' : 's'}` })), { formato: dinero });
  };

  const cargar = async () => {
    const n = ++peticion;
    const cuerpo = el.querySelector('[data-cuerpo]');
    if (r) cuerpo.classList.add('cargando-suave');
    const per = rango.valor();
    const dias = diasEntre(per.desde, per.hasta).length;
    try {
      // Una sola consulta trae el periodo y el anterior para comparar.
      const todo = await consultarVentas({ desde: sumarDias(per.desde, -dias), hasta: per.hasta, cuantos: 20000 });
      if (n !== peticion) return;
      r = resumirVentas(todo.filter((v) => v.dia >= per.desde), { categorias: estado.categorias });
      previo = resumirVentas(todo.filter((v) => v.dia < per.desde));
    } catch (e) { if (n !== peticion) return; avisarError(e); r = resumirVentas([]); previo = null; }
    cuerpo.classList.remove('cargando-suave');
    pintar();
  };

  rango.activar(el, cargar);
  el.querySelector('[data-csv]').addEventListener('click', () => {
    if (!r) return;
    const per = rango.valor(); const imp = estado.config.impuesto_nombre;
    const filas = [
      ['RESUMEN', textoRango(per)], ['Ventas netas', aCampo(r.ventas_netas)], [`Ventas sin ${imp}`, aCampo(r.subtotal)], [`${imp} cobrado`, aCampo(r.impuesto)],
      ['Costo de lo vendido', aCampo(r.costo)], ['Ganancia bruta', aCampo(r.utilidad)], ['Transacciones', r.transacciones], ['Ticket promedio', aCampo(r.ticket_promedio)],
      ['Devoluciones', aCampo(r.devoluciones)], ['Descuentos', aCampo(r.descuentos)], [],
      ['POR DÍA', 'Ventas', 'Transacciones'], ...r.por_dia.map((d) => [d.dia, aCampo(d.total), d.transacciones]), [],
      ['POR CATEGORÍA', `Ventas sin ${imp}`, 'Piezas', 'Ganancia'], ...r.por_categoria.map((c) => [c.nombre, aCampo(c.neto), c.cantidad, aCampo(c.utilidad)]), [],
      ['FORMA DE PAGO', 'Total', 'Pagos'], ...r.por_metodo.map((m) => [METODOS[m.metodo] || m.metodo, aCampo(m.total), m.pagos]), [],
      ['PRODUCTO', 'Detalle', 'Piezas', `Ventas sin ${imp}`, 'Ganancia'], ...r.por_producto.map((p) => [p.nombre, p.detalle, p.cantidad, aCampo(p.neto), aCampo(p.utilidad)]),
    ];
    descargar(`reporte_${per.desde}_a_${per.hasta}.csv`, aCsv(['Reporte de ventas', estado.config.nombre], filas));
  });
  el.querySelector('[data-imprimir]').addEventListener('click', () => {
    if (!r) return;
    const per = rango.valor(); const imp = estado.config.impuesto_nombre;
    const tabla = (titulo, cab, filas) => html`<h3 style="margin:14px 0 4px;font-size:13px">${titulo}</h3>
      <table style="width:100%;border-collapse:collapse;font-size:11px"><thead><tr>${cab.map((c, i) => html`<th style="text-align:${i ? 'right' : 'left'};border-bottom:1px solid #000;padding:3px 4px">${c}</th>`)}</tr></thead>
      <tbody>${filas.map((f) => html`<tr>${f.map((c, i) => html`<td style="text-align:${i ? 'right' : 'left'};border-bottom:1px solid #ddd;padding:3px 4px">${c}</td>`)}</tr>`)}</tbody></table>`;
    imprimir(html`<div style="font-size:12px">
      <h1 style="font-size:20px">${estado.config.nombre} · Reporte de ventas</h1><p>${textoRango(per)}</p>
      ${tabla('Resumen', ['Concepto', 'Importe'], [['Ventas netas', dinero(r.ventas_netas)], [`Ventas sin ${imp}`, dinero(r.subtotal)], [`${imp} cobrado`, dinero(r.impuesto)], ['Costo de lo vendido', dinero(r.costo)],
        ['Ganancia bruta', dinero(r.utilidad)], ['Transacciones', r.transacciones], ['Ticket promedio', dinero(r.ticket_promedio)], ['Devoluciones', dinero(r.devoluciones)], ['Descuentos otorgados', dinero(r.descuentos)]])}
      ${tabla('Ventas por día', ['Día', 'Transacciones', 'Ventas'], r.por_dia.map((d) => [diaCorto(d.dia, { diaSemana: true }), d.transacciones, dinero(d.total)]))}
      ${tabla('Formas de pago', ['Forma', 'Pagos', 'Total'], r.por_metodo.map((m) => [METODOS[m.metodo] || m.metodo, m.pagos, dinero(m.total)]))}
      ${tabla('Categorías', ['Categoría', 'Piezas', `Ventas sin ${imp}`, 'Ganancia'], r.por_categoria.map((c) => [c.nombre, c.cantidad, dinero(c.neto), dinero(c.utilidad)]))}
      ${tabla('Productos más vendidos', ['Producto', 'Piezas', `Ventas sin ${imp}`, 'Ganancia'], r.por_producto.slice(0, 25).map((p) => [`${p.nombre}${p.detalle ? ' · ' + p.detalle : ''}`, p.cantidad, dinero(p.neto), dinero(p.utilidad)]))}
    </div>`);
  });

  cargar();
  return null;
}
