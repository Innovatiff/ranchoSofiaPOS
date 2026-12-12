// Más: menú, reportes, cajas e inventario.
import { html, ico, montar, vacio, cargando, insignia, iniciales, confirmar, instalarApp, estaInstalada } from '../../compartido/ui.js';
import { estado, zona, tasaBp, alCambiar, consultarVentas, listarTurnos, obtenerTurno, salir, nombreCategoria } from '../../compartido/datos.js';
import {
  dinero, dineroCorto, numero, rangoPredefinido, resumirVentas, diasEntre, diaCorto, fechaHora, precioNeto, estadoStock,
} from '../../compartido/calculos.js';
import { columnas, barrasH } from '../../compartido/graficas.js';
import { abrirDetalleTurno } from '../acciones.js';

// Evita que una hora ("7:30 p.m.") se parta entre dos renglones.
const sinCorte = (texto) => String(texto).replace(/ /g, '\u00a0');

// ── Menú ────────────────────────────────────────────────────────────────────

export function vistaMas(el) {
  const p = estado.perfil || {};
  const opcion = (href, icono, tono, titulo, sub, extra = '') => html`
    <a class="lista-item" href="${href}" ${extra}>
      <span class="ico-circulo ${tono}">${ico(icono, 19)}</span>
      <div class="crece"><div class="titulo">${titulo}</div><div class="sub">${sub}</div></div>
      ${ico('chevron-right', 18, 'flecha')}
    </a>`;
  const accion = (dato, icono, tono, titulo, sub) => html`
    <button type="button" class="lista-item" ${dato}>
      <span class="ico-circulo ${tono}">${ico(icono, 19)}</span>
      <div class="crece"><div class="titulo">${titulo}</div><div class="sub">${sub}</div></div>
    </button>`;
  montar(el, html`
    <div class="tarjeta tarjeta-oscura perfil-tarjeta">
      <span class="avatar">${iniciales(p.nombre)}</span>
      <div class="crece" style="min-width:0"><strong>${p.nombre || 'Gerente'}</strong><span>${p.email || estado.usuario?.email || ''}</span></div>
      ${insignia('Gerente', 'oro')}
    </div>

    <div>
      <div class="menu-grupo-titulo">Negocio</div>
      <div class="tarjeta"><div class="lista">
        ${opcion('#/mas/reportes', 'chart-column', 't-cuero', 'Reportes', 'Ventas, utilidad y productos más vendidos')}
        ${opcion('#/mas/cajas', 'monitor', 't-info', 'Cajas', 'Estado de las cajas, turnos y cortes')}
        ${opcion('#/mas/inventario', 'boxes', 't-oro', 'Inventario', 'Valor de las existencias y faltantes')}
      </div></div>
    </div>

    <div>
      <div class="menu-grupo-titulo">Aplicación</div>
      <div class="tarjeta"><div class="lista">
        ${estaInstalada() ? '' : accion(html`data-instalar`, 'smartphone', 't-ok', 'Instalar aplicación', 'Agréguela a la pantalla de inicio de su teléfono')}
        ${opcion('/backoffice/', 'laptop', '', 'Abrir el Backoffice', 'Ajustes completos, empleados, usuarios y respaldos', html`target="_blank" rel="noopener"`)}
        ${opcion('/caja/', 'banknote', '', 'Abrir la Caja', 'Caja registradora para cobrar a los clientes', html`target="_blank" rel="noopener"`)}
      </div></div>
    </div>

    <div class="tarjeta"><div class="lista">
      ${accion(html`data-salir`, 'log-out', 't-peligro', 'Cerrar sesión', 'Salir de la app en este dispositivo')}
    </div></div>

    <p class="pie-app">${estado.config.nombre} · ${estado.config.ciudad || ''}<br>Punto de venta · versión 1.0</p>`);

  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-instalar]')) instalarApp('la App del gerente');
    else if (e.target.closest('[data-salir]')) {
      if (await confirmar({ titulo: 'Cerrar sesión', mensaje: '¿Desea salir de la app del gerente en este dispositivo?', textoSi: 'Cerrar sesión' })) salir();
    }
  });
}

// ── Reportes ────────────────────────────────────────────────────────────────

const RANGOS_REP = [
  { id: 'hoy', nombre: 'Hoy' }, { id: '7d', nombre: '7 días' }, { id: '30d', nombre: '30 días' },
  { id: 'mes', nombre: 'Este mes' }, { id: 'mes_pasado', nombre: 'Mes pasado' },
];
const memoriaRep = { rango: '7d' };

export function vistaReportes(el) {
  let vivo = true; let turno = 0; let hayDatos = false;
  montar(el, html`
    <div class="chips" data-rangos style="margin:0 -16px;padding:2px 16px"></div>
    <div class="col" style="gap:18px" data-cuerpo>${cargando('Calculando reporte…')}</div>`);
  const $ = (s) => el.querySelector(s);

  const pintarRangos = () => montar($('[data-rangos]'), RANGOS_REP.map((r) => html`
    <button type="button" class="chip ${memoriaRep.rango === r.id ? 'activo' : ''}" data-rango="${r.id}">${r.nombre}</button>`));

  const pintar = (ventas, rango) => {
    const r = resumirVentas(ventas, { categorias: estado.categorias });
    const imp = estado.config.impuesto_nombre || 'Impuesto';
    const unDia = rango.desde === rango.hasta;
    const periodo = unDia ? diaCorto(rango.desde, { diaSemana: true, anio: true }) : `${diaCorto(rango.desde)} – ${diaCorto(rango.hasta, { anio: true })}`;
    const cuerpo = $('[data-cuerpo]');
    // Una misma persona puede vender con su PIN (caja) o con su cuenta (devoluciones): se agrupa por nombre.
    const mapaNombres = new Map();
    for (const e of r.por_empleado) {
      const a = mapaNombres.get(e.nombre) || { nombre: e.nombre, total: 0, transacciones: 0 };
      a.total += e.total; a.transacciones += e.transacciones; mapaNombres.set(e.nombre, a);
    }
    const porNombre = [...mapaNombres.values()].sort((a, b) => b.total - a.total);
    montar(cuerpo, html`
      <div class="kpis-2">
        <div class="tarjeta kpi kpi-heroe ancho">
          <div class="kpi-nombre"><span class="kpi-ico">${ico('trending-up', 17)}</span> Ventas netas</div>
          <div class="kpi-valor">${dinero(r.ventas_netas)}</div>
          <div class="kpi-nota">${periodo} · ${r.transacciones} venta${r.transacciones === 1 ? '' : 's'} · ticket ${dinero(r.ticket_promedio)}</div>
        </div>
        <div class="tarjeta kpi"><div class="kpi-nombre">Utilidad</div><div class="kpi-valor">${dinero(r.utilidad)}</div>
          <div class="kpi-nota">Ventas sin ${imp} menos costo</div></div>
        <div class="tarjeta kpi"><div class="kpi-nombre">Margen</div><div class="kpi-valor">${r.margen == null ? '—' : `${r.margen.toFixed(1)}%`}</div>
          <div class="kpi-nota">Sobre ventas sin ${imp}</div></div>
        <div class="tarjeta kpi"><div class="kpi-nombre">${imp} cobrado</div><div class="kpi-valor">${dinero(r.impuesto)}</div>
          <div class="kpi-nota">Para su declaración</div></div>
        <div class="tarjeta kpi"><div class="kpi-nombre">Devoluciones</div><div class="kpi-valor ${r.devoluciones < 0 ? 'negativo' : ''}">${dinero(r.devoluciones)}</div>
          <div class="kpi-nota">${r.num_devoluciones} en el periodo</div></div>
      </div>

      <div class="tarjeta">
        <div class="tarjeta-cab"><h3>${unDia ? 'Ventas por hora' : 'Ventas por día'}</h3><span class="sub">${periodo}</span></div>
        <div class="tarjeta-cuerpo"><div data-grafica></div></div>
      </div>
      <div class="tarjeta">
        <div class="tarjeta-cab"><h3>Por categoría</h3><span class="sub">Sin ${imp}</span></div>
        <div class="tarjeta-cuerpo" data-categorias></div>
      </div>
      <div class="tarjeta">
        <div class="tarjeta-cab"><h3>Por forma de pago</h3></div>
        <div class="tarjeta-cuerpo" data-metodos></div>
      </div>
      <div class="tarjeta">
        <div class="tarjeta-cab"><h3>Productos más vendidos</h3><span class="sub">Sin ${imp}</span></div>
        <div class="tarjeta-cuerpo" data-top></div>
      </div>
      ${porNombre.length > 1 ? html`<div class="tarjeta">
        <div class="tarjeta-cab"><h3>Por vendedor</h3></div>
        <div class="tarjeta-cuerpo" data-empleados></div>
      </div>` : ''}
      <p class="chico texto-3 centro">Para exportar a Excel o ver más detalle, abra el <a href="/backoffice/#/reportes" target="_blank" rel="noopener">Backoffice</a>.</p>`);

    if (!ventas.length) {
      montar(cuerpo.querySelector('[data-grafica]'), html`<p class="texto-3 chico" style="padding:18px 0">Sin ventas en este periodo</p>`);
    } else if (unDia) {
      const conVenta = r.por_hora.filter((h) => h.total !== 0).map((h) => h.hora);
      const desde = Math.min(9, ...conVenta); const hasta = Math.max(19, ...conVenta);
      const datos = r.por_hora.filter((h) => h.hora >= desde && h.hora <= hasta).map((h) => ({
        etiqueta: `${h.hora % 12 || 12}${h.hora < 12 ? 'a' : 'p'}`, valor: h.total,
        titulo: `${h.hora % 12 || 12}:00 ${h.hora < 12 ? 'a. m.' : 'p. m.'} · ${h.transacciones} venta${h.transacciones === 1 ? '' : 's'}`,
      }));
      columnas(cuerpo.querySelector('[data-grafica]'), datos, { formato: dinero, formatoEje: dineroCorto, alto: 200 });
    } else {
      const porDia = new Map(r.por_dia.map((d) => [d.dia, d]));
      const datos = diasEntre(rango.desde, rango.hasta).map((dia) => ({
        etiqueta: diaCorto(dia), valor: porDia.get(dia)?.total || 0,
        titulo: `${diaCorto(dia, { diaSemana: true })} · ${porDia.get(dia)?.transacciones || 0} venta${porDia.get(dia)?.transacciones === 1 ? '' : 's'}`,
      }));
      columnas(cuerpo.querySelector('[data-grafica]'), datos, { formato: dinero, formatoEje: dineroCorto, alto: 200 });
    }
    barrasH(cuerpo.querySelector('[data-categorias]'), r.por_categoria.filter((c) => c.neto !== 0).slice(0, 8)
      .map((c) => ({ nombre: c.nombre, valor: c.neto, nota: `${c.cantidad} art.` })), { formato: dinero });
    barrasH(cuerpo.querySelector('[data-metodos]'), r.por_metodo.filter((m) => m.total !== 0)
      .map((m) => ({ nombre: m.nombre, valor: m.total, nota: `${m.pagos} pago${m.pagos === 1 ? '' : 's'}` })), { formato: dinero });
    barrasH(cuerpo.querySelector('[data-top]'), r.por_producto.filter((p) => p.cantidad > 0).slice(0, 8)
      .map((p) => ({ nombre: p.detalle ? `${p.nombre} · ${p.detalle}` : p.nombre, valor: p.neto, nota: `${p.cantidad} vend.` })), { formato: dinero });
    const emp = cuerpo.querySelector('[data-empleados]');
    if (emp) barrasH(emp, porNombre.map((e) => ({ nombre: e.nombre, valor: e.total, nota: `${e.transacciones} venta${e.transacciones === 1 ? '' : 's'}` })), { formato: dinero });
  };

  const cargar = async () => {
    const mio = ++turno;
    const rango = rangoPredefinido(memoriaRep.rango, zona());
    const cuerpo = $('[data-cuerpo]');
    if (hayDatos) cuerpo.classList.add('atenuado'); else montar(cuerpo, cargando('Calculando reporte…'));
    try {
      const ventas = await consultarVentas(rango);
      if (!vivo || mio !== turno) return;
      hayDatos = true; pintar(ventas, rango);
    } catch (e) {
      console.error(e);
      if (!vivo || mio !== turno) return;
      hayDatos = false;
      montar(cuerpo, html`<div class="tarjeta">${vacio({ icono: 'cloud-off', titulo: 'No se pudo calcular el reporte', texto: 'Revise su conexión a internet e intente de nuevo.',
        accion: html`<button type="button" class="btn btn-sec" data-reintentar>Reintentar</button>` })}</div>`);
    } finally { cuerpo.classList.remove('atenuado'); }
  };

  el.addEventListener('click', (e) => {
    const rango = e.target.closest('[data-rango]');
    if (rango) { memoriaRep.rango = rango.dataset.rango; pintarRangos(); cargar(); }
    else if (e.target.closest('[data-reintentar]')) cargar();
  });
  pintarRangos(); cargar();
  return () => { vivo = false; };
}

// ── Cajas ───────────────────────────────────────────────────────────────────

export function vistaCajas(el) {
  let vivo = true; let turnos = null; let fallo = false;
  const abiertos = new Map();
  montar(el, html`
    <section><div class="seccion-cab"><h3>${ico('monitor', 18)} Estado de las cajas</h3></div><div class="col" data-cajas></div></section>
    <section><div class="seccion-cab"><h3>${ico('history', 18)} Turnos recientes</h3></div><div data-turnos></div></section>`);
  const $ = (s) => el.querySelector(s);

  const pintarCajas = () => {
    if (!estado.cajas.length) { montar($('[data-cajas]'), html`<p class="chico texto-3">No hay cajas registradas. Agréguelas desde el Backoffice.</p>`); return; }
    montar($('[data-cajas]'), estado.cajas.map((c) => {
      const t = c.turno_id ? abiertos.get(c.turno_id) : null;
      return html`
        <div class="tarjeta caja-estado ${c.turno_id ? 'abierta' : ''}">
          <div class="nombre"><span class="corta">${c.nombre}</span>
            ${c.turno_id ? insignia('Abierta', 'ok', 'door-open') : c.activa === false ? insignia('Desactivada', 'neutro') : insignia('Cerrada', 'neutro', 'lock')}</div>
          ${c.turno_id
            ? html`<div class="dato">${t ? html`Abrió <strong>${t.abierto_por?.nombre || '—'}</strong> · ${fechaHora(t.abierto, zona())}<br>Fondo inicial: <strong class="num">${dinero(t.fondo_inicial)}</strong>` : 'Turno en curso…'}</div>
                <button type="button" class="btn btn-sec" data-turno="${c.turno_id}">${ico('receipt-text', 16)} Ver corte parcial</button>`
            : html`<div class="dato">Sin turno abierto. Se abre desde la caja registradora.</div>`}
        </div>`;
    }));
    for (const c of estado.cajas) {
      if (c.turno_id && !abiertos.has(c.turno_id)) {
        abiertos.set(c.turno_id, null);
        obtenerTurno(c.turno_id).then((t) => { if (t && vivo) { abiertos.set(c.turno_id, t); pintarCajas(); } }).catch(() => abiertos.delete(c.turno_id));
      }
    }
  };

  const pintarTurnos = () => {
    const caja = $('[data-turnos]');
    if (fallo) { montar(caja, html`<div class="tarjeta">${vacio({ icono: 'cloud-off', titulo: 'No se pudieron cargar los turnos', texto: 'Revise su conexión a internet.' })}</div>`); return; }
    if (turnos == null) { montar(caja, html`<div class="tarjeta">${cargando('Cargando turnos…')}</div>`); return; }
    if (!turnos.length) { montar(caja, html`<div class="tarjeta">${vacio({ icono: 'history', titulo: 'Aún no hay turnos', texto: 'Cuando se abra una caja, su turno y su corte aparecerán aquí.' })}</div>`); return; }
    montar(caja, html`<div class="tarjeta"><div class="lista">${turnos.map((t) => {
      const cerrado = t.estado === 'cerrado'; const dif = t.diferencia || 0;
      const marca = !cerrado ? insignia('Abierto', 'ok')
        : dif === 0 ? insignia('Cuadró', 'ok', 'circle-check')
          : insignia(`${dif > 0 ? 'Sobró' : 'Faltó'} ${dinero(Math.abs(dif))}`, dif > 0 ? 'info' : 'peligro');
      return html`
        <button type="button" class="lista-item" data-turno="${t.id}">
          <span class="ico-circulo ${cerrado ? '' : 't-ok'}">${ico(cerrado ? 'lock' : 'door-open', 18)}</span>
          <div class="crece">
            <div class="titulo"><span class="corta">${t.caja_nombre} · ${t.dia ? diaCorto(t.dia, { diaSemana: true }) : fechaHora(t.abierto, zona(), { soloFecha: true })}</span></div>
            <div class="sub dos-lineas">${t.abierto_por?.nombre || ''}\u00a0· ${sinCorte(fechaHora(t.abierto, zona(), { soloHora: true }))}${cerrado ? `\u00a0–\u00a0${sinCorte(fechaHora(t.cerrado, zona(), { soloHora: true }))}` : ''}</div>
            <div class="mt-1">${marca}</div>
          </div>
          <div class="monto">${cerrado ? dinero(t.resumen?.total || 0) : '—'}<small>${cerrado ? `${t.resumen?.transacciones || 0} venta${t.resumen?.transacciones === 1 ? '' : 's'}` : 'en curso'}</small></div>
        </button>`;
    })}</div></div>`);
  };

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-turno]');
    if (!b) return;
    const t = turnos?.find((x) => x.id === b.dataset.turno);
    abrirDetalleTurno(t || b.dataset.turno);
  });

  pintarCajas(); pintarTurnos();
  const cargarTurnos = () => listarTurnos(40).then((l) => { if (vivo) { turnos = l; fallo = false; pintarTurnos(); } })
    .catch((e) => { console.error(e); if (vivo) { fallo = true; pintarTurnos(); } });
  cargarTurnos();
  const baja = alCambiar('cajas', () => { pintarCajas(); cargarTurnos(); });
  return () => { vivo = false; baja(); };
}

// ── Inventario ──────────────────────────────────────────────────────────────

export function vistaInventario(el) {
  const pintar = () => {
    const prods = estado.productos.filter((p) => p.controla_stock);
    let unidades = 0; let costo = 0; let venta = 0; let sinCosto = 0;
    const porCat = new Map();
    for (const p of prods) {
      const n = Math.max(0, p.stock || 0);
      if (!n) continue;
      const vc = n * (p.costo || 0); const vv = n * precioNeto(p, tasaBp());
      unidades += n; costo += vc; venta += vv;
      if (!p.costo) sinCosto += 1;
      const c = porCat.get(p.categoria_id || '') || { nombre: nombreCategoria(p.categoria_id), costo: 0, unidades: 0 };
      c.costo += vc; c.unidades += n; porCat.set(p.categoria_id || '', c);
    }
    const activos = estado.productos.filter((p) => p.activo !== false);
    const agotados = activos.filter((p) => estadoStock(p) === 'agotado').length;
    const bajos = activos.filter((p) => estadoStock(p) === 'bajo').length;
    const imp = estado.config.impuesto_nombre || 'impuesto';
    montar(el, html`
      <div class="kpis-2">
        <div class="tarjeta kpi kpi-heroe ancho">
          <div class="kpi-nombre"><span class="kpi-ico">${ico('boxes', 17)}</span> Valor del inventario (a costo)</div>
          <div class="kpi-valor">${dinero(costo)}</div>
          <div class="kpi-nota">${numero(unidades)} unidades en ${numero(prods.filter((p) => (p.stock || 0) > 0).length)} productos</div>
        </div>
        <div class="tarjeta kpi"><div class="kpi-nombre">A precio de venta</div><div class="kpi-valor">${dinero(venta)}</div>
          <div class="kpi-nota">Sin ${imp}</div></div>
        <div class="tarjeta kpi"><div class="kpi-nombre">Ganancia potencial</div><div class="kpi-valor">${dinero(venta - costo)}</div>
          <div class="kpi-nota">Si se vende todo</div></div>
      </div>
      ${sinCosto ? html`<div class="nota-form">${ico('info', 16)}<span>${sinCosto} producto${sinCosto === 1 ? '' : 's'} con existencia no tiene${sinCosto === 1 ? '' : 'n'} costo capturado, por lo que el valor a costo puede ser mayor.</span></div>` : ''}
      <div class="tarjeta"><div class="lista">
        <a class="lista-item" href="#/productos?f=agotado">
          <span class="ico-circulo t-peligro">${ico('circle-x', 19)}</span>
          <div class="crece"><div class="titulo">Agotados</div><div class="sub">Productos sin existencia</div></div>
          <span class="monto">${agotados}</span>${ico('chevron-right', 18, 'flecha')}
        </a>
        <a class="lista-item" href="#/productos?f=bajo">
          <span class="ico-circulo t-alerta">${ico('triangle-alert', 19)}</span>
          <div class="crece"><div class="titulo">Stock bajo</div><div class="sub">En o por debajo del mínimo</div></div>
          <span class="monto">${bajos}</span>${ico('chevron-right', 18, 'flecha')}
        </a>
      </div></div>
      <div class="tarjeta">
        <div class="tarjeta-cab"><h3>Valor por categoría</h3><span class="sub">A costo</span></div>
        <div class="tarjeta-cuerpo" data-categorias></div>
      </div>`);
    barrasH(el.querySelector('[data-categorias]'), [...porCat.values()].sort((a, b) => b.costo - a.costo)
      .map((c) => ({ nombre: c.nombre, valor: c.costo, nota: `${numero(c.unidades)} u.` })), { formato: dinero, vacio: 'Sin existencias registradas' });
  };
  pintar();
  const baja = alCambiar('productos', pintar);
  return () => baja();
}
