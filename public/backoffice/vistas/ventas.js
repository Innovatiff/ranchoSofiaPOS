// Transacciones: ventas y devoluciones con filtros y exportación.
import { html, ico, montar, vacio, cargando, descargar, avisarError, debounce } from '../../compartido/ui.js';
import { estado, zona, consultarVentas } from '../../compartido/datos.js';
import { dinero, fechaHora, aCsv, aCampo, METODOS, normalizar } from '../../compartido/calculos.js';
import { abrirDetalleVenta, insigniaVenta, textoPagos } from '../../compartido/componentes.js';
import { selectorRango, textoRango } from './comun.js';

export function vista(el) {
  const rango = selectorRango('hoy');
  let ventas = []; let peticion = 0;
  const f = { tipo: '', caja: '', metodo: '', empleado: '', q: '' };

  montar(el, html`
    <div class="herramientas" data-periodo>${rango.html}</div>
    <div class="herramientas">
      <div class="buscador"><span>${ico('search', 17)}</span><input class="entrada" type="search" placeholder="Buscar por folio o producto" data-q></div>
      <select class="entrada" data-f="tipo" aria-label="Tipo"><option value="">Ventas y devoluciones</option><option value="venta">Solo ventas</option><option value="devolucion">Solo devoluciones</option></select>
      <select class="entrada" data-f="caja" aria-label="Caja"><option value="">Todas las cajas</option>${estado.cajas.map((c) => html`<option value="${c.id}">${c.nombre}</option>`)}</select>
      <select class="entrada" data-f="metodo" aria-label="Forma de pago"><option value="">Todas las formas de pago</option>${Object.entries(METODOS).slice(0, 3).map(([k, n]) => html`<option value="${k}">${n}</option>`)}</select>
      <select class="entrada" data-f="empleado" aria-label="Empleado"><option value="">Todos los empleados</option>${estado.empleados.map((e) => html`<option value="${e.id}">${e.nombre}</option>`)}</select>
      <button type="button" class="btn btn-sec separa" data-exportar>${ico('download', 16)} Exportar CSV</button>
    </div>
    <section class="tarjeta" data-tabla></section>`);

  const filtradas = () => ventas.filter((v) => {
    if (f.tipo && v.tipo !== f.tipo) return false;
    if (f.caja && v.caja_id !== f.caja) return false;
    if (f.empleado && v.empleado_id !== f.empleado) return false;
    if (f.metodo && !(v.pagos || []).some((p) => p.metodo === f.metodo)) return false;
    if (f.q) {
      const q = normalizar(f.q);
      if (!normalizar(v.folio).includes(q) && !v.items.some((it) => normalizar(`${it.nombre} ${it.detalle || ''}`).includes(q))) return false;
    }
    return true;
  });

  const pintar = () => {
    const cont = el.querySelector('[data-tabla]');
    const lista = filtradas();
    if (!lista.length) {
      montar(cont, vacio({ icono: 'receipt-text', titulo: 'Sin transacciones', texto: ventas.length ? 'Ninguna transacción coincide con los filtros.' : `No hay ventas registradas en ${textoRango(rango.valor())}.` }));
      return;
    }
    const total = lista.reduce((s, v) => s + (v.total || 0), 0);
    const impuesto = lista.reduce((s, v) => s + (v.impuesto || 0), 0);
    montar(cont, html`<div class="tabla-caja"><table class="tabla">
      <thead><tr><th>Folio</th><th>Fecha</th><th>Caja</th><th>Atendió</th><th class="cen">Artículos</th><th>Pago</th><th>Estado</th><th class="der">${estado.config.impuesto_nombre}</th><th class="der">Total</th></tr></thead>
      <tbody>${lista.slice(0, 500).map((v) => html`
        <tr class="clic" data-venta="${v.id}">
          <td class="fuerte nowrap">${v.folio}</td>
          <td class="num">${fechaHora(v.fecha, zona())}</td>
          <td class="nowrap">${v.caja_nombre || '—'}</td>
          <td>${v.empleado_nombre || '—'}</td>
          <td class="cen num">${Math.abs(v.articulos || 0)}</td>
          <td>${textoPagos(v)}</td>
          <td>${insigniaVenta(v)}</td>
          <td class="der num texto-2">${dinero(v.impuesto)}</td>
          <td class="der num fuerte ${v.total < 0 ? 'negativo' : ''}">${dinero(v.total)}</td>
        </tr>`)}</tbody>
      <tfoot><tr><td colspan="7">${lista.length} transacci${lista.length === 1 ? 'ón' : 'ones'}${lista.length > 500 ? ' (se muestran las primeras 500)' : ''}</td><td class="der num">${dinero(impuesto)}</td><td class="der num">${dinero(total)}</td></tr></tfoot>
    </table></div>`);
  };

  const cargar = async () => {
    const n = ++peticion;
    const cont = el.querySelector('[data-tabla]');
    if (ventas.length) cont.classList.add('cargando-suave'); else montar(cont, cargando('Buscando transacciones…'));
    try {
      const lista = await consultarVentas(rango.valor());
      if (n !== peticion) return;
      ventas = lista;
    } catch (e) { if (n === peticion) { avisarError(e); ventas = []; } }
    cont.classList.remove('cargando-suave');
    pintar();
  };

  rango.activar(el, cargar);
  el.querySelectorAll('[data-f]').forEach((s) => s.addEventListener('change', () => { f[s.dataset.f] = s.value; pintar(); }));
  el.querySelector('[data-q]').addEventListener('input', debounce((e) => { f.q = e.target.value; pintar(); }, 150));
  el.querySelector('[data-tabla]').addEventListener('click', (e) => {
    const fila = e.target.closest('[data-venta]');
    const v = fila && ventas.find((x) => x.id === fila.dataset.venta);
    if (v) abrirDetalleVenta(v, { alCambiar: cargar });
  });
  el.querySelector('[data-exportar]').addEventListener('click', () => {
    const r = rango.valor();
    const filas = [];
    for (const v of filtradas()) {
      for (const it of v.items) {
        filas.push([v.folio, v.tipo === 'devolucion' ? 'Devolución' : 'Venta', fechaHora(v.fecha, zona()), v.caja_nombre, v.empleado_nombre, textoPagos(v),
          it.sku || '', it.nombre, it.detalle || '', it.cantidad, aCampo(it.precio), aCampo(it.descuento || 0), aCampo(it.neto), aCampo(it.impuesto), aCampo(it.total), aCampo(v.total)]);
      }
    }
    descargar(`ventas_${r.desde}_a_${r.hasta}.csv`, aCsv(
      ['Folio', 'Tipo', 'Fecha', 'Caja', 'Atendió', 'Pago', 'SKU', 'Producto', 'Detalle', 'Cantidad', 'Precio', 'Descuento', 'Subtotal', estado.config.impuesto_nombre, 'Total renglón', 'Total transacción'], filas));
  });

  cargar();
  return null;
}
