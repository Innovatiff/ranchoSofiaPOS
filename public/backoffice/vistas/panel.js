// Panel: el resumen del día de un vistazo, actualizado en vivo.
import { html, ico, montar, vacio } from '../../compartido/ui.js';
import { estado, zona, alCambiar, observarVentasDelDia, observarActividad, nombreCategoria } from '../../compartido/datos.js';
import { dinero, dineroCorto, diaLocal, sumarDias, horaLocal, resumirVentas, estadoStock, haceCuanto, numero } from '../../compartido/calculos.js';
import { columnas, barrasH } from '../../compartido/graficas.js';
import { fotoProducto, hidratarFotos, insigniaStock, abrirAjusteStock } from '../../compartido/componentes.js';
import { kpi, delta, itemActividad } from './comun.js';

export function vista(el) {
  const hoy = diaLocal(new Date(), zona());
  const ayer = sumarDias(hoy, -1);
  let ventas = []; let actividad = [];

  montar(el, html`
    <div class="rejilla rejilla-4" data-kpis></div>
    <div class="panel-rejilla">
      <div class="col" style="gap:16px">
        <section class="tarjeta">
          <div class="tarjeta-cab"><h3>Ventas por hora <span class="sub">hoy</span></h3></div>
          <div class="tarjeta-cuerpo"><div data-horas></div></div>
        </section>
        <section class="tarjeta">
          <div class="tarjeta-cab"><h3>${ico('activity', 18)} Actividad reciente</h3><a class="enlace-tarjeta" href="#/en-vivo">Ver en vivo ${ico('chevron-right', 14)}</a></div>
          <div class="tarjeta-cuerpo"><div class="actividad" data-actividad></div></div>
        </section>
      </div>
      <div class="col" style="gap:16px">
        <section class="tarjeta">
          <div class="tarjeta-cab"><h3>${ico('monitor', 18)} Cajas</h3><a class="enlace-tarjeta" href="#/cajas">Administrar ${ico('chevron-right', 14)}</a></div>
          <div class="tarjeta-cuerpo" data-cajas></div>
        </section>
        <section class="tarjeta">
          <div class="tarjeta-cab"><h3>${ico('triangle-alert', 18)} Por surtir</h3><a class="enlace-tarjeta" href="#/inventario">Inventario ${ico('chevron-right', 14)}</a></div>
          <div class="tarjeta-cuerpo" data-stock></div>
        </section>
        <section class="tarjeta">
          <div class="tarjeta-cab"><h3>Lo más vendido <span class="sub">hoy</span></h3></div>
          <div class="tarjeta-cuerpo"><div data-top></div></div>
        </section>
      </div>
    </div>`);

  const pintarVentas = () => {
    const deHoy = ventas.filter((v) => v.dia === hoy); const deAyer = ventas.filter((v) => v.dia === ayer);
    const r = resumirVentas(deHoy, { categorias: estado.categorias }); const ra = resumirVentas(deAyer);
    montar(el.querySelector('[data-kpis]'), html`
      ${kpi({ nombre: 'Ventas de hoy', valor: dinero(r.ventas_netas), icono: 'dollar-sign', heroe: true, nota: delta(r.ventas_netas, ra.ventas_netas) })}
      ${kpi({ nombre: 'Transacciones', valor: numero(r.transacciones), icono: 'receipt', nota: html`${numero(r.articulos)} artículos${r.num_devoluciones ? ` · ${r.num_devoluciones} ${r.num_devoluciones === 1 ? 'devolución' : 'devoluciones'}` : ''}` })}
      ${kpi({ nombre: 'Ticket promedio', valor: dinero(r.ticket_promedio), icono: 'shopping-bag', nota: ra.ticket_promedio ? html`Ayer ${dinero(ra.ticket_promedio)}` : 'Por venta' })}
      ${kpi({ nombre: 'Ganancia bruta', valor: dinero(r.utilidad), icono: 'trending-up', nota: r.margen != null ? html`Margen ${r.margen.toFixed(0)}% · sin ${estado.config.impuesto_nombre}` : 'Ventas menos costo' })}`);

    const horaActual = horaLocal(new Date(), zona());
    const conVentas = r.por_hora.filter((h) => h.total !== 0).map((h) => h.hora);
    const ini = Math.min(9, ...conVentas); const fin = Math.max(19, horaActual, ...conVentas);
    const etiquetaHora = (h) => `${h % 12 || 12}${h < 12 ? 'a' : 'p'}`;
    columnas(el.querySelector('[data-horas]'), r.por_hora.slice(ini, fin + 1).map((h) => ({
      etiqueta: etiquetaHora(h.hora), valor: h.total, titulo: `${h.hora % 12 || 12}:00 ${h.hora < 12 ? 'a. m.' : 'p. m.'} · ${h.transacciones} venta${h.transacciones === 1 ? '' : 's'}`,
    })), { formato: dinero, formatoEje: dineroCorto, alto: 210, resaltar: horaActual - ini });

    barrasH(el.querySelector('[data-top]'), r.por_producto.filter((p) => p.cantidad > 0).sort((a, b) => b.cantidad - a.cantidad).slice(0, 5).map((p) => ({ nombre: p.nombre, nota: p.detalle, valor: p.cantidad })),
      { formato: (n) => `${n} pza${n === 1 ? '' : 's'}`, vacio: 'Aún no hay ventas hoy.' });
    pintarCajas();
  };

  const pintarCajas = () => {
    const deHoy = ventas.filter((v) => v.dia === hoy);
    montar(el.querySelector('[data-cajas]'), estado.cajas.filter((c) => c.activa !== false).map((c) => {
      const abierta = !!c.turno_id;
      const delTurno = abierta ? deHoy.filter((v) => v.turno_id === c.turno_id) : [];
      const total = delTurno.reduce((s, v) => s + (v.total || 0), 0);
      return html`<div class="caja-estado ${abierta ? 'abierta' : ''}">
        <div class="luz">${ico(abierta ? 'door-open' : 'lock', 19)}</div>
        <div class="crece"><div class="fuerte">${c.nombre}</div><div class="chico texto-3">${abierta ? (() => { const n = delTurno.filter((v) => v.tipo === 'venta').length; return `Abierta · ${n} venta${n === 1 ? '' : 's'} hoy`; })() : 'Cerrada'}</div></div>
        ${abierta ? html`<strong class="num">${dinero(total)}</strong>` : ''}
      </div>`;
    }));
  };

  const pintarStock = () => {
    const lista = estado.productos.filter((p) => p.activo && ['bajo', 'agotado'].includes(estadoStock(p)))
      .sort((a, b) => (a.stock || 0) - (b.stock || 0)).slice(0, 6);
    const cont = el.querySelector('[data-stock]');
    if (!lista.length) { montar(cont, html`<p class="texto-3 chico">${ico('circle-check', 16)} Todo el inventario está por encima del mínimo.</p>`); return; }
    montar(cont, html`<div class="lista" style="margin:-6px -16px">${lista.map((p) => html`
      <button type="button" class="lista-item" data-surtir="${p.id}">
        ${fotoProducto(p, 38)}
        <div class="crece"><div class="titulo corta">${p.nombre}</div><div class="sub corta">${p.detalle || nombreCategoria(p.categoria_id)}</div></div>
        ${insigniaStock(p)}
      </button>`)}</div>`);
    hidratarFotos(cont);
  };
  el.querySelector('[data-stock]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-surtir]');
    const p = b && estado.productos.find((x) => x.id === b.dataset.surtir);
    if (p) abrirAjusteStock(p);
  });

  const pintarActividad = () => {
    const cont = el.querySelector('[data-actividad]');
    if (!actividad.length) { montar(cont, vacio({ icono: 'activity', titulo: 'Sin actividad todavía', texto: 'Aquí verá las ventas, cortes y cambios conforme ocurran.' })); return; }
    montar(cont, actividad.slice(0, 7).map((a) => itemActividad(a)));
  };

  const bajas = [
    observarVentasDelDia(ayer, (lista) => { ventas = lista; pintarVentas(); }),
    observarActividad(8, (lista) => { actividad = lista; pintarActividad(); }),
    alCambiar('productos', pintarStock),
    alCambiar('cajas', pintarCajas),
  ];
  pintarVentas(); pintarStock(); pintarActividad();
  const reloj = setInterval(pintarActividad, 60000);
  return () => { bajas.forEach((b) => b()); clearInterval(reloj); };
}
