// Ventas: transacciones por periodo, con detalle y devoluciones.
import { html, ico, montar, vacio, cargando } from '../../compartido/ui.js';
import { zona, consultarVentas } from '../../compartido/datos.js';
import { abrirDetalleVenta, insigniaVenta, textoPagos } from '../../compartido/componentes.js';
import { dinero, rangoPredefinido, resumirVentas, fechaHora, diaCorto } from '../../compartido/calculos.js';

export const RANGOS = [
  { id: 'hoy', nombre: 'Hoy' }, { id: 'ayer', nombre: 'Ayer' }, { id: '7d', nombre: '7 días' }, { id: '30d', nombre: '30 días' },
];
const memoria = { rango: 'hoy' };

export function vistaVentas(el) {
  let ventas = []; let turno = 0; let vivo = true;
  montar(el, html`
    <div class="fila-entre">
      <div class="chips crece" data-rangos></div>
      <button type="button" class="btn-icono" data-recargar aria-label="Actualizar">${ico('refresh-cw', 18)}</button>
    </div>
    <div class="tarjeta" data-resumen></div>
    <div data-lista></div>`);
  const $ = (s) => el.querySelector(s);

  const pintarRangos = () => montar($('[data-rangos]'), RANGOS.map((r) => html`
    <button type="button" class="chip ${memoria.rango === r.id ? 'activo' : ''}" data-rango="${r.id}">${r.nombre}</button>`));

  const pintar = () => {
    const r = resumirVentas(ventas);
    montar($('[data-resumen]'), html`
      <div class="resumen-linea">
        <div><span>Ventas netas</span><strong>${dinero(r.ventas_netas)}</strong></div>
        <div><span>Ventas</span><strong>${r.transacciones}</strong></div>
        <div><span>Ticket prom.</span><strong>${dinero(r.ticket_promedio)}</strong></div>
      </div>`);
    const lista = $('[data-lista]');
    if (!ventas.length) {
      montar(lista, html`<div class="tarjeta">${vacio({ icono: 'receipt-text', titulo: 'Sin ventas en este periodo', texto: 'Las ventas que se registren en la caja aparecerán aquí.' })}</div>`);
      return;
    }
    const variosDias = memoria.rango !== 'hoy' && memoria.rango !== 'ayer';
    let diaPrevio = null;
    montar(lista, html`<div class="tarjeta"><div class="lista">${ventas.map((v) => {
      const esDev = v.tipo === 'devolucion';
      const separador = variosDias && v.dia !== diaPrevio ? html`<div class="dia-separador">${diaCorto(v.dia, { diaSemana: true })}</div>` : '';
      diaPrevio = v.dia;
      return html`${separador}
        <button type="button" class="lista-item" data-venta="${v.id}">
          <span class="ico-circulo ${esDev ? 't-peligro' : ''}">${ico(esDev ? 'undo-2' : 'receipt-text', 18)}</span>
          <div class="crece">
            <div class="titulo"><span class="fijo">${v.folio}</span></div>
            <div class="sub dos-lineas">${[fechaHora(v.fecha, zona(), { soloHora: true }), v.empleado_nombre, textoPagos(v)].filter(Boolean).join('\u00a0· ')}</div>
            ${v.estado !== 'completada' || esDev ? html`<div class="mt-1">${insigniaVenta(v)}</div>` : ''}
          </div>
          <div class="monto ${esDev ? 'negativo' : ''}">${dinero(v.total_cobrado ?? v.total)}<small>${Math.abs(v.articulos || 0)} art.</small></div>
        </button>`;
    })}</div></div>`);
  };

  const cargar = async ({ conservar = false } = {}) => {
    const mio = ++turno;
    if (conservar) $('[data-lista]').classList.add('atenuado');
    else montar($('[data-lista]'), html`<div class="tarjeta">${cargando('Cargando ventas…')}</div>`);
    try {
      const lista = await consultarVentas(rangoPredefinido(memoria.rango, zona()));
      if (!vivo || mio !== turno) return;
      ventas = lista; pintar();
    } catch (e) {
      console.error(e);
      if (!vivo || mio !== turno) return;
      montar($('[data-lista]'), html`<div class="tarjeta">${vacio({ icono: 'cloud-off', titulo: 'No se pudieron cargar las ventas', texto: 'Revise su conexión a internet e intente de nuevo.',
        accion: html`<button type="button" class="btn btn-sec" data-recargar>Reintentar</button>` })}</div>`);
    } finally { $('[data-lista]')?.classList.remove('atenuado'); }
  };

  el.addEventListener('click', (e) => {
    const rango = e.target.closest('[data-rango]');
    const venta = e.target.closest('[data-venta]');
    if (rango) { memoria.rango = rango.dataset.rango; pintarRangos(); cargar({ conservar: ventas.length > 0 }); }
    else if (venta) {
      const v = ventas.find((x) => x.id === venta.dataset.venta);
      if (v) abrirDetalleVenta(v, { devolucion: true, alCambiar: () => setTimeout(() => cargar({ conservar: true }), 400) });
    } else if (e.target.closest('[data-recargar]')) cargar({ conservar: ventas.length > 0 });
  });

  pintarRangos(); pintar(); cargar();
  return () => { vivo = false; };
}
