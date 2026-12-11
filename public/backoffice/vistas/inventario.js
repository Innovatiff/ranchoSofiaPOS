// Inventario: existencias, valor del inventario y bitácora de movimientos.
import { html, ico, montar, vacio, cargando, avisarError, debounce, descargar } from '../../compartido/ui.js';
import { estado, alCambiar, zona, tasaBp, nombreCategoria, consultarMovimientos } from '../../compartido/datos.js';
import { dinero, coincide, estadoStock, precioNeto, fechaHora, numero, aCsv, aCampo } from '../../compartido/calculos.js';
import { fotoProducto, hidratarFotos, insigniaStock, abrirAjusteStock } from '../../compartido/componentes.js';
import { kpi } from './comun.js';

const TIPOS = { inicial: ['Existencia inicial', 'neutro'], entrada: ['Entrada', 'ok'], salida: ['Salida', 'alerta'], conteo: ['Conteo', 'info'], venta: ['Venta', 'neutro'], devolucion: ['Devolución', 'peligro'] };
const ORDEN = { agotado: 0, bajo: 1, ok: 2, sin_control: 3 };

export function vista(el) {
  let pestana = 'existencias'; let q = ''; let filtro = 'todos'; let movimientos = null; let tipoMov = '';

  montar(el, html`
    <div class="rejilla rejilla-4" data-kpis></div>
    <div class="pestanas mt-3 mb-3" data-pestanas>
      <button type="button" data-v="existencias" class="activo">${ico('boxes', 16)} Existencias</button>
      <button type="button" data-v="movimientos">${ico('history', 16)} Movimientos</button>
    </div>
    <div data-cuerpo></div>`);

  const pintarKpis = () => {
    const con = estado.productos.filter((p) => p.controla_stock);
    const unidades = con.reduce((s, p) => s + Math.max(0, p.stock || 0), 0);
    const costo = con.reduce((s, p) => s + Math.max(0, p.stock || 0) * (p.costo || 0), 0);
    const venta = con.reduce((s, p) => s + Math.max(0, p.stock || 0) * precioNeto(p, tasaBp()), 0);
    const bajos = con.filter((p) => p.activo && estadoStock(p) === 'bajo').length;
    const agotados = con.filter((p) => p.activo && estadoStock(p) === 'agotado').length;
    montar(el.querySelector('[data-kpis]'), html`
      ${kpi({ nombre: 'Valor a costo', valor: dinero(costo), icono: 'wallet', heroe: true, nota: 'Lo invertido en mercancía' })}
      ${kpi({ nombre: 'Valor a precio de venta', valor: dinero(venta), icono: 'tag', nota: html`Ganancia potencial ${dinero(venta - costo)}` })}
      ${kpi({ nombre: 'Piezas en existencia', valor: numero(unidades), icono: 'boxes', nota: `${con.length} productos con control` })}
      ${kpi({ nombre: 'Por surtir', valor: numero(bajos + agotados), icono: 'triangle-alert', nota: html`${agotados} agotado${agotados === 1 ? '' : 's'} · ${bajos} con stock bajo` })}`);
  };

  const listaExistencias = () => estado.productos
    .filter((p) => (filtro === 'todos' ? true : estadoStock(p) === filtro) && coincide(p, q, nombreCategoria(p.categoria_id)))
    .sort((a, b) => ORDEN[estadoStock(a)] - ORDEN[estadoStock(b)] || (a.stock || 0) - (b.stock || 0) || a.nombre.localeCompare(b.nombre, 'es'));

  const pintarExistencias = () => {
    const cont = el.querySelector('[data-tabla]'); if (!cont) return;
    const lista = listaExistencias();
    if (!lista.length) { montar(cont, vacio({ icono: 'boxes', titulo: 'Sin productos', texto: 'Ningún producto coincide con la búsqueda.' })); return; }
    montar(cont, html`<div class="tabla-caja"><table class="tabla">
      <thead><tr><th>Producto</th><th>Categoría</th><th class="der">Existencia</th><th class="der">Mínimo</th><th>Estado</th><th class="der">Costo unit.</th><th class="der">Valor a costo</th><th></th></tr></thead>
      <tbody>${lista.slice(0, 600).map((p) => html`<tr>
        <td><div class="celda-producto">${fotoProducto(p, 38)}<div><div class="nombre">${p.nombre}</div><div class="sub">${p.detalle || p.sku}</div></div></div></td>
        <td class="texto-2">${nombreCategoria(p.categoria_id)}</td>
        <td class="der num fuerte" style="font-size:1.02rem">${p.controla_stock ? p.stock ?? 0 : '—'}</td>
        <td class="der num texto-3">${p.controla_stock ? p.stock_minimo ?? 0 : '—'}</td>
        <td>${insigniaStock(p)}</td>
        <td class="der num texto-2">${p.costo ? dinero(p.costo) : '—'}</td>
        <td class="der num">${p.controla_stock ? dinero(Math.max(0, p.stock || 0) * (p.costo || 0)) : '—'}</td>
        <td class="acciones"><button type="button" class="btn btn-sec btn-ch" data-ajustar="${p.id}">${ico('sliders-horizontal', 15)} Ajustar</button></td>
      </tr>`)}</tbody></table></div>`);
    hidratarFotos(cont);
  };

  const pintarMovimientos = () => {
    const cont = el.querySelector('[data-tabla]'); if (!cont) return;
    if (!movimientos) { montar(cont, cargando('Cargando movimientos…')); return; }
    const lista = movimientos.filter((m) => !tipoMov || m.tipo === tipoMov);
    if (!lista.length) { montar(cont, vacio({ icono: 'history', titulo: 'Sin movimientos', texto: 'Aquí aparecerán las entradas, salidas, ventas y devoluciones.' })); return; }
    montar(cont, html`<div class="tabla-caja"><table class="tabla">
      <thead><tr><th>Fecha</th><th>Producto</th><th>Movimiento</th><th class="der">Cantidad</th><th>Nota</th><th>Quién</th></tr></thead>
      <tbody>${lista.map((m) => html`<tr>
        <td class="num">${fechaHora(m.fecha, zona())}</td>
        <td class="fuerte">${m.producto_nombre}</td>
        <td><span class="insignia insignia-${(TIPOS[m.tipo] || ['', 'neutro'])[1]}">${(TIPOS[m.tipo] || [m.tipo])[0]}</span></td>
        <td class="der num fuerte ${m.cantidad < 0 ? 'negativo' : 'positivo'}">${m.cantidad > 0 ? '+' : ''}${m.cantidad}</td>
        <td class="texto-2">${m.nota || '—'}</td>
        <td class="texto-2">${m.quien || '—'}</td>
      </tr>`)}</tbody>
      <tfoot><tr><td colspan="6">Últimos ${lista.length} movimientos</td></tr></tfoot></table></div>`);
  };

  const cargarMovimientos = async () => {
    try { movimientos = await consultarMovimientos({ cuantos: 300 }); } catch (e) { avisarError(e); movimientos = []; }
    if (pestana === 'movimientos') pintarMovimientos();
  };

  const pintarCuerpo = () => {
    el.querySelectorAll('[data-pestanas] button').forEach((b) => b.classList.toggle('activo', b.dataset.v === pestana));
    const cuerpo = el.querySelector('[data-cuerpo]');
    if (pestana === 'existencias') {
      montar(cuerpo, html`
        <div class="herramientas">
          <div class="buscador"><span>${ico('search', 17)}</span><input class="entrada" type="search" placeholder="Buscar producto" data-q value="${q}"></div>
          <div class="segmento" data-filtro>${[['todos', 'Todos'], ['agotado', 'Agotados'], ['bajo', 'Stock bajo'], ['ok', 'Suficiente']].map(([k, n]) => html`<button type="button" data-v="${k}" class="${k === filtro ? 'activo' : ''}">${n}</button>`)}</div>
          <button type="button" class="btn btn-sec separa" data-exportar>${ico('download', 16)} Exportar</button>
        </div>
        <section class="tarjeta" data-tabla></section>`);
      pintarExistencias();
    } else {
      montar(cuerpo, html`
        <div class="herramientas">
          <select class="entrada" data-tipo aria-label="Tipo de movimiento"><option value="">Todos los movimientos</option>${Object.entries(TIPOS).map(([k, [n]]) => html`<option value="${k}" ${k === tipoMov ? 'selected' : ''}>${n}</option>`)}</select>
          <button type="button" class="btn btn-sec" data-recargar>${ico('refresh-cw', 16)} Actualizar</button>
        </div>
        <section class="tarjeta" data-tabla></section>`);
      pintarMovimientos();
      cargarMovimientos();
    }
  };

  el.querySelector('[data-pestanas]').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { pestana = b.dataset.v; pintarCuerpo(); } });
  el.addEventListener('input', debounce((e) => { if (e.target.matches('[data-q]')) { q = e.target.value; pintarExistencias(); } }, 120));
  el.addEventListener('change', (e) => { if (e.target.matches('[data-tipo]')) { tipoMov = e.target.value; pintarMovimientos(); } });
  el.addEventListener('click', (e) => {
    const fb = e.target.closest('[data-filtro] button');
    if (fb) { filtro = fb.dataset.v; el.querySelectorAll('[data-filtro] button').forEach((b) => b.classList.toggle('activo', b === fb)); pintarExistencias(); return; }
    const aj = e.target.closest('[data-ajustar]');
    if (aj) { const p = estado.productos.find((x) => x.id === aj.dataset.ajustar); if (p) abrirAjusteStock(p); return; }
    if (e.target.closest('[data-recargar]')) { movimientos = null; pintarMovimientos(); cargarMovimientos(); return; }
    if (e.target.closest('[data-exportar]')) {
      descargar('inventario_rancho_sofia.csv', aCsv(['SKU', 'Producto', 'Detalle', 'Categoría', 'Existencia', 'Mínimo', 'Costo', 'Valor a costo', 'Precio'],
        listaExistencias().map((p) => [p.sku, p.nombre, p.detalle || '', nombreCategoria(p.categoria_id), p.controla_stock ? p.stock || 0 : '', p.stock_minimo || 0, aCampo(p.costo || 0), aCampo(Math.max(0, p.stock || 0) * (p.costo || 0)), aCampo(p.precio)])));
    }
  });

  const bajas = [alCambiar('productos', () => { pintarKpis(); if (pestana === 'existencias') pintarExistencias(); }), alCambiar('categorias', pintarExistencias)];
  pintarKpis(); pintarCuerpo();
  return () => bajas.forEach((b) => b());
}
