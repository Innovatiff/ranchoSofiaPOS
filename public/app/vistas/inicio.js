// Inicio: ventas de hoy en vivo, estado de las cajas, alertas de existencias y movimiento.
import { html, ico, montar, insignia, vacio, instalarApp, estaInstalada, alPoderInstalar } from '../../compartido/ui.js';
import {
  estado, zona, alCambiar, observarVentasDelDia, observarActividad, consultarVentas, obtenerTurno, productoPorId,
} from '../../compartido/datos.js';
import { fotoProducto, hidratarFotos, abrirDetalleVenta } from '../../compartido/componentes.js';
import { dinero, diaLocal, sumarDias, resumirVentas, estadoStock, haceCuanto, fechaHora } from '../../compartido/calculos.js';
import { abrirHojaProducto, abrirDetalleTurno } from '../acciones.js';

const ACTIVIDAD = {
  venta: ['shopping-bag', 't-ok'], devolucion: ['undo-2', 't-peligro'], turno: ['door-open', 't-info'],
  efectivo: ['hand-coins', 't-alerta'], stock: ['boxes', ''], producto: ['tag', ''], config: ['settings', ''],
};

function saludo() {
  const h = Number(new Intl.DateTimeFormat('en-CA', { timeZone: zona(), hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
  return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
}

export function vistaInicio(el) {
  const hoy = diaLocal(new Date(), zona());
  let ventas = []; let actividad = null; let totalAyer = null;
  const turnos = new Map();
  const bajas = [];
  const nombre = String(estado.perfil?.nombre || '').split(/\s+/)[0];
  const fechaTxt = new Intl.DateTimeFormat('es-MX', { timeZone: zona(), weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  const fecha = fechaTxt.charAt(0).toUpperCase() + fechaTxt.slice(1);

  montar(el, html`
    <section class="saludo"><h1>${saludo()}${nombre ? `, ${nombre}` : ''}</h1><p>${fecha}</p></section>
    <section data-heroe></section>
    <section data-instalar hidden></section>
    <section>
      <div class="seccion-cab"><h3>${ico('monitor', 18)} Cajas</h3><a class="enlace" href="#/mas/cajas">Ver turnos</a></div>
      <div class="cajas-fila" data-cajas></div>
    </section>
    <section data-alertas hidden></section>
    <section>
      <div class="seccion-cab"><h3>Movimiento en vivo <span class="vivo" title="Se actualiza solo"></span></h3></div>
      <div class="tarjeta" data-actividad></div>
    </section>`);
  const $ = (s) => el.querySelector(s);

  const pintarHeroe = () => {
    const r = resumirVentas(ventas);
    let delta = '';
    if (totalAyer != null && totalAyer > 0) {
      const pct = Math.round(((r.ventas_netas - totalAyer) / totalAyer) * 100);
      delta = html`<span class="delta ${pct >= 0 ? 'delta-sube' : 'delta-baja'}">${ico(pct >= 0 ? 'trending-up' : 'trending-down', 13)}${pct >= 0 ? '+' : ''}${pct}%</span> vs. ayer (${dinero(totalAyer)})`;
    } else if (totalAyer === 0) delta = 'Ayer no hubo ventas';
    montar($('[data-heroe]'), html`
      <div class="tarjeta kpi kpi-heroe heroe">
        <div class="kpi-nombre"><span class="kpi-ico">${ico('banknote', 17)}</span> Ventas de hoy</div>
        <div class="kpi-valor">${dinero(r.ventas_netas)}</div>
        <div class="kpi-nota">${delta || html`&nbsp;`}</div>
        <div class="heroe-pie">
          <div><span>Ventas</span><strong>${r.transacciones}</strong></div>
          <div><span>Ticket prom.</span><strong>${dinero(r.ticket_promedio)}</strong></div>
          <div><span>Utilidad</span><strong>${dinero(r.utilidad)}</strong></div>
        </div>
      </div>`);
  };

  const pintarCajas = () => {
    const cajas = estado.cajas.filter((c) => c.activa !== false || c.turno_id);
    if (!cajas.length) { montar($('[data-cajas]'), html`<p class="chico texto-3">No hay cajas registradas.</p>`); return; }
    montar($('[data-cajas]'), cajas.map((c) => {
      const t = c.turno_id ? turnos.get(c.turno_id) : null;
      const vendido = c.turno_id ? ventas.filter((v) => v.turno_id === c.turno_id).reduce((s, v) => s + (v.total || 0), 0) : 0;
      return c.turno_id
        ? html`<button type="button" class="tarjeta caja-estado abierta" data-turno="${c.turno_id}">
            <div class="nombre"><span class="corta">${c.nombre}</span>${insignia('Abierta', 'ok')}</div>
            <div class="dato">${t ? html`<strong>${t.abierto_por?.nombre || '—'}</strong> · desde ${fechaHora(t.abierto, zona(), { soloHora: true })}` : 'Turno en curso'}</div>
            <div class="dato">Vendido hoy: <strong class="num">${dinero(vendido)}</strong></div>
          </button>`
        : html`<div class="tarjeta caja-estado">
            <div class="nombre"><span class="corta">${c.nombre}</span>${insignia('Cerrada', 'neutro')}</div>
            <div class="dato">Sin turno abierto</div>
          </div>`;
    }));
    // Carga (una vez) quién abrió cada turno.
    for (const c of cajas) {
      if (c.turno_id && !turnos.has(c.turno_id)) {
        turnos.set(c.turno_id, null);
        obtenerTurno(c.turno_id).then((t) => { if (t) { turnos.set(c.turno_id, t); pintarCajas(); } }).catch(() => turnos.delete(c.turno_id));
      }
    }
  };

  const pintarAlertas = () => {
    const sec = $('[data-alertas]');
    const lista = estado.productos.filter((p) => p.activo !== false && ['agotado', 'bajo'].includes(estadoStock(p)))
      .sort((a, b) => (a.stock || 0) - (b.stock || 0));
    sec.hidden = !lista.length;
    if (!lista.length) return;
    const agotados = lista.filter((p) => estadoStock(p) === 'agotado').length;
    montar(sec, html`
      <div class="seccion-cab">
        <h3>${ico('triangle-alert', 18)} Por surtir <span class="insignia insignia-alerta">${lista.length}</span></h3>
        <a class="enlace" href="#/productos?f=${agotados === lista.length ? 'agotado' : 'bajo'}">Ver todos</a>
      </div>
      <div class="alerta-fila">${lista.slice(0, 12).map((p) => html`
        <button type="button" class="alerta-prod" data-producto="${p.id}">
          ${fotoProducto(p, 44)}
          <div class="nom">${p.nombre}</div>
          <div class="det">${p.detalle || html`&nbsp;`}</div>
          ${estadoStock(p) === 'agotado' ? insignia('Agotado', 'peligro') : insignia(`Quedan ${p.stock}`, 'alerta')}
        </button>`)}</div>`);
    hidratarFotos(sec);
  };

  const pintarActividad = () => {
    const caja = $('[data-actividad]');
    if (actividad == null) { montar(caja, html`<div class="cargando-bloque"><span class="giro"></span><span>Cargando…</span></div>`); return; }
    if (!actividad.length) { montar(caja, vacio({ icono: 'activity', titulo: 'Sin movimientos todavía', texto: 'Aquí verá las ventas, devoluciones y cambios de la tienda al momento.' })); return; }
    montar(caja, html`<div class="lista">${actividad.map((a) => {
      const [icono, tono] = ACTIVIDAD[a.tipo] || ['activity', ''];
      const abre = (['venta', 'devolucion'].includes(a.tipo) && a.ref) || (['producto', 'stock'].includes(a.tipo) && a.ref && productoPorId(a.ref));
      const etq = abre ? 'button' : 'div';
      return html`<${etq} class="lista-item actividad-item" ${abre ? html`type="button" data-act="${a.tipo}" data-ref="${a.ref}"` : ''}>
        <span class="ico-circulo ${tono}">${ico(icono, 18)}</span>
        <div class="crece"><div class="msg">${a.mensaje}</div>
          <div class="sub">${[...new Set([a.quien, a.caja].filter(Boolean)), haceCuanto(a.fecha, zona())].join(' · ')}</div></div>
        ${a.monto != null && ['venta', 'devolucion', 'efectivo'].includes(a.tipo) ? html`<span class="monto ${a.monto < 0 ? 'negativo' : ''}">${dinero(a.monto)}</span>` : ''}
      </${etq}>`;
    })}</div>`);
  };

  const pintarInstalar = () => {
    const sec = $('[data-instalar]');
    const mostrar = !estaInstalada() && !sessionStorage.getItem('rs_sin_banner');
    sec.hidden = !mostrar;
    if (!mostrar) return;
    montar(sec, html`
      <div class="banner-instalar">
        <span class="ico-circulo t-oro">${ico('smartphone', 20)}</span>
        <div class="crece"><strong>Instale la app en su teléfono</strong><span>Ábrala desde su pantalla de inicio.</span>
          <button type="button" class="btn btn-pri btn-ch mt-1" data-instalar-ya>${ico('download', 15)} Instalar ahora</button></div>
        <button type="button" class="btn-icono" data-ocultar-banner aria-label="Ocultar">${ico('x', 18)}</button>
      </div>`);
  };

  el.addEventListener('click', (e) => {
    const prod = e.target.closest('[data-producto]');
    const turno = e.target.closest('[data-turno]');
    const act = e.target.closest('[data-act]');
    if (prod) abrirHojaProducto(prod.dataset.producto);
    else if (turno) abrirDetalleTurno(turno.dataset.turno);
    else if (act) {
      if (['venta', 'devolucion'].includes(act.dataset.act)) abrirDetalleVenta(act.dataset.ref, { devolucion: true });
      else abrirHojaProducto(act.dataset.ref);
    } else if (e.target.closest('[data-instalar-ya]')) instalarApp('la App del gerente');
    else if (e.target.closest('[data-ocultar-banner]')) { sessionStorage.setItem('rs_sin_banner', '1'); pintarInstalar(); }
  });

  pintarHeroe(); pintarCajas(); pintarAlertas(); pintarActividad(); pintarInstalar();
  bajas.push(observarVentasDelDia(hoy, (lista) => { ventas = lista; pintarHeroe(); pintarCajas(); }));
  bajas.push(observarActividad(20, (lista) => { actividad = lista; pintarActividad(); }));
  bajas.push(alCambiar('productos', pintarAlertas));
  bajas.push(alCambiar('cajas', pintarCajas));
  bajas.push(alPoderInstalar(pintarInstalar));
  const ayer = sumarDias(hoy, -1);
  consultarVentas({ desde: ayer, hasta: ayer }).then((l) => { totalAyer = l.reduce((s, v) => s + (v.total || 0), 0); pintarHeroe(); }).catch(() => {});
  const reloj = setInterval(pintarActividad, 60000);
  bajas.push(() => clearInterval(reloj));
  return () => bajas.forEach((b) => b());
}
