// En vivo: movimiento de la tienda en tiempo real.
import { html, ico, montar, vacio } from '../../compartido/ui.js';
import { estado, zona, alCambiar, observarVentasDelDia, observarActividad } from '../../compartido/datos.js';
import { dinero, diaLocal, resumirVentas, fechaHora, numero, METODOS } from '../../compartido/calculos.js';
import { abrirDetalleVenta, insigniaVenta, textoPagos } from '../../compartido/componentes.js';
import { barrasH } from '../../compartido/graficas.js';
import { itemActividad } from './comun.js';

const FILTROS = [['todo', 'Todo'], ['venta', 'Ventas'], ['devolucion', 'Devoluciones'], ['turno', 'Cajas'], ['efectivo', 'Efectivo'], ['stock', 'Inventario'], ['producto', 'Productos']];

export function vista(el) {
  const hoy = diaLocal(new Date(), zona());
  let ventas = []; let actividad = []; let filtro = 'todo'; let vistos = null;

  montar(el, html`
    <div class="vivo-rejilla">
      <section class="tarjeta">
        <div class="tarjeta-cab">
          <h3>Movimiento de la tienda</h3>
          <span class="vivo-etiqueta"><i class="pulso"></i> En vivo</span>
        </div>
        <div class="tarjeta-cuerpo">
          <div class="chips mb-2" data-filtros>${FILTROS.map(([k, n]) => html`<button type="button" class="chip ${k === filtro ? 'activo' : ''}" data-v="${k}">${n}</button>`)}</div>
          <div class="actividad vivo-feed" data-feed></div>
        </div>
      </section>
      <div class="col" style="gap:16px">
        <section class="tarjeta kpi kpi-heroe" data-hoy></section>
        <section class="tarjeta">
          <div class="tarjeta-cab"><h3>${ico('monitor', 18)} Cajas abiertas</h3></div>
          <div class="tarjeta-cuerpo" data-cajas></div>
        </section>
        <section class="tarjeta">
          <div class="tarjeta-cab"><h3>Formas de pago <span class="sub">hoy</span></h3></div>
          <div class="tarjeta-cuerpo"><div data-metodos></div></div>
        </section>
        <section class="tarjeta">
          <div class="tarjeta-cab"><h3>Últimas ventas</h3><a class="enlace-tarjeta" href="#/ventas">Ver todas ${ico('chevron-right', 14)}</a></div>
          <div data-ultimas></div>
        </section>
      </div>
    </div>`);

  const pintarFeed = () => {
    const cont = el.querySelector('[data-feed]');
    const lista = actividad.filter((a) => filtro === 'todo' || a.tipo === filtro);
    if (!lista.length) { montar(cont, vacio({ icono: 'radio', titulo: 'Esperando movimiento…', texto: 'Las ventas, devoluciones, cortes y cambios de inventario aparecerán aquí al instante.' })); return; }
    montar(cont, lista.map((a) => itemActividad(a, vistos != null && !vistos.has(a.id))));
    vistos = new Set(actividad.map((a) => a.id));
  };

  const pintarVentas = () => {
    const r = resumirVentas(ventas);
    montar(el.querySelector('[data-hoy]'), html`
      <div class="kpi-nombre">Ventas de hoy</div>
      <div class="kpi-valor" style="font-size:2.4rem">${dinero(r.ventas_netas)}</div>
      <div class="kpi-nota">${numero(r.transacciones)} venta${r.transacciones === 1 ? '' : 's'} · ticket promedio ${dinero(r.ticket_promedio)}${r.num_devoluciones ? ` · ${r.num_devoluciones} ${r.num_devoluciones === 1 ? 'devolución' : 'devoluciones'}` : ''}</div>`);
    barrasH(el.querySelector('[data-metodos]'), r.por_metodo.map((m) => ({ nombre: METODOS[m.metodo] || m.metodo, valor: m.total, nota: `${m.pagos} pago${m.pagos === 1 ? '' : 's'}` })),
      { formato: dinero, vacio: 'Aún no hay cobros hoy.' });
    const ult = el.querySelector('[data-ultimas]');
    if (!ventas.length) montar(ult, html`<p class="texto-3 chico tarjeta-cuerpo">Aún no hay ventas hoy.</p>`);
    else {
      montar(ult, html`<div class="tabla-caja"><table class="tabla tabla-compacta"><tbody>${ventas.slice(0, 8).map((v) => html`
        <tr class="clic" data-venta="${v.id}">
          <td><div class="fuerte nowrap">${v.folio}</div><div class="mini texto-3 corta">${fechaHora(v.fecha, zona(), { soloHora: true })} · ${v.empleado_nombre}</div></td>
          <td>${v.tipo === 'devolucion' || v.estado !== 'completada' ? insigniaVenta(v) : html`<span class="chico texto-2">${textoPagos(v)}</span>`}</td>
          <td class="der num fuerte ${v.total < 0 ? 'negativo' : ''}">${dinero(v.total)}</td>
        </tr>`)}</tbody></table></div>`);
    }
    pintarCajas();
  };

  const pintarCajas = () => {
    const abiertas = estado.cajas.filter((c) => c.turno_id);
    const cont = el.querySelector('[data-cajas]');
    if (!abiertas.length) { montar(cont, html`<p class="texto-3 chico">No hay cajas abiertas en este momento.</p>`); return; }
    montar(cont, abiertas.map((c) => {
      const delTurno = ventas.filter((v) => v.turno_id === c.turno_id);
      const total = delTurno.reduce((s, v) => s + (v.total || 0), 0);
      const ultima = delTurno[0];
      const nVentas = delTurno.filter((v) => v.tipo === 'venta').length;
      return html`<div class="caja-estado abierta">
        <div class="luz">${ico('door-open', 19)}</div>
        <div class="crece"><div class="fuerte">${c.nombre}</div>
          <div class="chico texto-3">${nVentas} venta${nVentas === 1 ? '' : 's'}${ultima ? ` · última ${fechaHora(ultima.fecha, zona(), { soloHora: true })} (${ultima.empleado_nombre})` : ''}</div></div>
        <strong class="num">${dinero(total)}</strong>
      </div>`;
    }));
  };

  el.querySelector('[data-filtros]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    filtro = b.dataset.v;
    el.querySelectorAll('[data-filtros] .chip').forEach((c) => c.classList.toggle('activo', c === b));
    vistos = null; pintarFeed();
  });
  el.querySelector('[data-ultimas]').addEventListener('click', (e) => {
    const f = e.target.closest('[data-venta]');
    const v = f && ventas.find((x) => x.id === f.dataset.venta);
    if (v) abrirDetalleVenta(v);
  });

  const bajas = [
    observarVentasDelDia(hoy, (lista) => { ventas = lista; pintarVentas(); }),
    observarActividad(60, (lista) => { actividad = lista; pintarFeed(); }),
    alCambiar('cajas', pintarCajas),
  ];
  pintarVentas(); pintarFeed();
  const reloj = setInterval(() => { const v = vistos; pintarFeed(); vistos = v; }, 60000);
  return () => { bajas.forEach((b) => b()); clearInterval(reloj); };
}
